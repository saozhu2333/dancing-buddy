using System;
using System.Collections.Generic;
using System.Collections.Concurrent;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Windows.Forms;

sealed class LocalKeyboards : NativeWindow
{
    const int RawInput = 0x00ff;
    const int DeviceChange = 0x00fe;
    const int BrowserCommand = 0x8001;
    const uint InputData = 0x10000003;
    readonly string title;
    readonly byte[] data = new byte[128];
    readonly StringBuilder foregroundTitle = new StringBuilder(512);
    readonly HashSet<string> pressed = new HashSet<string>();
    readonly HashSet<string> shiftHeld = new HashSet<string>();
    bool foregroundActive;
    readonly ConcurrentQueue<string> commands = new ConcurrentQueue<string>();
    readonly KeyboardConfirmation confirmation = new KeyboardConfirmation();
    readonly Stopwatch clock = Stopwatch.StartNew();
    IntPtr boundWindow;
    long deadline;
    bool observing, browserActive;

    [StructLayout(LayoutKind.Sequential)]
    struct Device { public ushort Page, Usage; public uint Flags; public IntPtr Target; }
    [StructLayout(LayoutKind.Sequential)]
    struct AttachedDevice { public IntPtr Handle; public uint Type; }
    [DllImport("user32.dll", SetLastError = true)]
    static extern bool RegisterRawInputDevices(Device[] devices, uint count, uint size);
    [DllImport("user32.dll", SetLastError = true)]
    static extern uint GetRawInputDeviceList([Out] AttachedDevice[] devices, ref uint count, uint size);
    [DllImport("user32.dll")]
    static extern uint GetRawInputData(IntPtr handle, uint command, [Out] byte[] buffer, ref uint size, uint headerSize);
    [DllImport("user32.dll")]
    static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")]
    static extern bool PostMessage(IntPtr window, int message, IntPtr parameter, IntPtr data);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    static extern int GetWindowText(IntPtr window, StringBuilder text, int capacity);

    LocalKeyboards(string token)
    {
        title = "Rhythm local " + token;
        CreateHandle(new CreateParams { Parent = new IntPtr(-3) });
        var device = new Device { Page = 1, Usage = 6, Flags = 0x2100, Target = Handle };
        if (!RegisterRawInputDevices(new[] { device }, 1, (uint)Marshal.SizeOf(typeof(Device))))
            throw new InvalidOperationException("Unable to register keyboards");
    }

    void ListKeyboards()
    {
        uint count = 0;
        uint size = (uint)Marshal.SizeOf(typeof(AttachedDevice));
        if (GetRawInputDeviceList(null, ref count, size) == uint.MaxValue || count > 4096) return;
        var keyboards = new List<string>();
        if (count > 0)
        {
            var devices = new AttachedDevice[count];
            uint read = GetRawInputDeviceList(devices, ref count, size);
            if (read == uint.MaxValue || read > devices.Length) return;
            for (int index = 0; index < read; index++)
                if (devices[index].Type == 1 && devices[index].Handle != IntPtr.Zero)
                {
                    var handle = devices[index].Handle;
                    var name = WindowsKeyboardNames.GetName(handle);
                    if (WindowsKeyboardNames.IsMouseOnly(name)) continue;
                    keyboards.Add(handle.ToInt64().ToString("x") + ":" + Convert.ToBase64String(Encoding.UTF8.GetBytes(name)));
                }
        }
        keyboards.Sort(StringComparer.Ordinal);
        Console.WriteLine("devices:" + string.Join(",", keyboards));
    }

    bool IsGameForeground()
    {
        GetWindowText(GetForegroundWindow(), foregroundTitle, foregroundTitle.Capacity);
        return foregroundTitle.ToString().IndexOf(title, StringComparison.Ordinal) >= 0;
    }

    void ReportForeground()
    {
        bool active = IsGameForeground();
        if (active != foregroundActive)
        {
            foregroundActive = active;
            Console.WriteLine(active ? "focus:1" : "focus:0");
        }
        ReportBrowserFocus();
        confirmation.Prune(clock.ElapsedMilliseconds);
    }

    bool IsBoundForeground()
    {
        return boundWindow != IntPtr.Zero && GetForegroundWindow() == boundWindow && clock.ElapsedMilliseconds <= deadline;
    }

    void ReportBrowserFocus()
    {
        bool active = IsBoundForeground();
        if (active == browserActive) return;
        browserActive = active;
        if (!active) confirmation.Clear();
        Console.WriteLine(active ? "browser-focus:1" : "browser-focus:0");
    }

    void ReadCommands()
    {
        string command;
        while ((command = Console.ReadLine()) != null)
        {
            commands.Enqueue(command);
            PostMessage(Handle, BrowserCommand, IntPtr.Zero, IntPtr.Zero);
        }
    }

    void HandleCommands()
    {
        string command;
        while (commands.TryDequeue(out command))
        {
            if (command == "bind")
            {
                boundWindow = GetForegroundWindow();
                confirmation.Clear();
                observing = true;
                deadline = clock.ElapsedMilliseconds + 1000;
            }
            else if (command == "release")
            {
                deadline = -1;
                observing = false;
                confirmation.Clear();
            }
            else if ((command == "listen" || command == "hold") && boundWindow != IntPtr.Zero && GetForegroundWindow() == boundWindow)
            {
                observing = command == "listen";
                if (!observing) confirmation.Clear();
                deadline = clock.ElapsedMilliseconds + 1000;
            }
            else if (command.StartsWith("key:", StringComparison.Ordinal) && observing && IsBoundForeground())
            {
                string[] parts = command.Split(':');
                if (parts.Length == 4) EmitConfirmation(confirmation.Confirm(parts[2], parts[1], clock.ElapsedMilliseconds, parts[3] == "1", EmitConfirmation));
            }
            ReportBrowserFocus();
        }
    }

    static void EmitConfirmation(string matched)
    {
        if (matched != null) Console.WriteLine("verified:" + matched);
    }

    void HandleKeyboard(IntPtr input)
    {
        uint header = (uint)(8 + IntPtr.Size * 2);
        uint length = (uint)data.Length;
        uint read = GetRawInputData(input, InputData, data, ref length, header);
        if (read == uint.MaxValue || read < header + 16 || length > data.Length) return;
        if (BitConverter.ToUInt32(data, 0) != 1) return;
        var device = IntPtr.Size == 8 ? BitConverter.ToInt64(data, 8) : BitConverter.ToInt32(data, 8);
        if (device == 0) return;
        string id = device.ToString("x");
        int key = BitConverter.ToUInt16(data, (int)header + 6);
        bool isRightShift = key == 0xa1 || (key == 0x10 && BitConverter.ToUInt16(data, (int)header) == 0x36);
        bool released = (BitConverter.ToUInt16(data, (int)header + 2) & 1) != 0;
        string code = key == 8 ? "Backspace" : key == 32 ? "Space" : key >= 65 && key <= 90 ? ((char)key).ToString() : null;
        if (code == null && !isRightShift) return;
        string identity = id + ":" + code;
        if (released)
        {
            if (isRightShift) shiftHeld.Remove(id);
            else pressed.Remove(identity);
            return;
        }
        bool verify = observing && IsBoundForeground();
        if (!verify && !IsGameForeground()) return;
        if (isRightShift) shiftHeld.Add(id);
        else if (pressed.Add(identity))
        {
            string shift = shiftHeld.Contains(id) ? "1" : "0";
            if (verify) EmitConfirmation(confirmation.AddRaw(code, id + ":" + shift, clock.ElapsedMilliseconds, EmitConfirmation));
            else Console.WriteLine(identity + ":" + shift);
        }
    }

    protected override void WndProc(ref Message message)
    {
        if (message.Msg == RawInput) HandleKeyboard(message.LParam);
        else if (message.Msg == BrowserCommand) HandleCommands();
        else if (message.Msg == DeviceChange)
        {
            if (message.WParam.ToInt32() == 2)
            {
                var id = message.LParam.ToInt64().ToString("x");
                shiftHeld.Remove(id);
                pressed.RemoveWhere(key => key.StartsWith(id + ":", StringComparison.Ordinal));
            }
            ListKeyboards();
        }
        base.WndProc(ref message);
    }

    [STAThread]
    static void Main(string[] args)
    {
        var handler = new LocalKeyboards(args[0]);
        var parent = Process.GetProcessById(int.Parse(args[1]));
        var commandReader = new Thread(handler.ReadCommands) { IsBackground = true };
        commandReader.Start();
        var watchdog = new System.Windows.Forms.Timer { Interval = 150 };
        watchdog.Tick += (sender, e) => { if (parent.HasExited) Application.ExitThread(); else handler.ReportForeground(); };
        var simultaneous = new System.Windows.Forms.Timer { Interval = 15 };
        simultaneous.Tick += (sender, e) => {
            if (handler.observing && handler.IsBoundForeground())
                handler.confirmation.FlushSimultaneous(handler.clock.ElapsedMilliseconds, EmitConfirmation);
        };
        watchdog.Start();
        simultaneous.Start();
        Console.WriteLine("ready");
        Console.WriteLine("focus:0");
        handler.ListKeyboards();
        Application.Run();
        simultaneous.Dispose();
        watchdog.Dispose();
        parent.Dispose();
        GC.KeepAlive(handler);
    }
}

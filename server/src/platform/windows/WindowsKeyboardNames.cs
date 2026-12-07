using System;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;
using Microsoft.Win32.SafeHandles;

static class WindowsKeyboardNames
{
    const uint DeviceName = 0x20000007;
    const uint StringProperty = 0x12;
    static readonly PropertyKey InstanceId = new PropertyKey("78c34fc8-104a-4aca-9ea4-524d52996e57", 256);
    static readonly PropertyKey DisplayName = new PropertyKey("b725f130-47ef-101a-a5f1-02608c9eebac", 10);
    static readonly PropertyKey BusName = new PropertyKey("540b947e-8b40-45bc-a8a2-6a0b894cbda2", 4);
    static readonly Regex Infrastructure = new Regex(@"^(PCI\b|Bluetooth (?:LE|Low Energy) (?:Service|Generic Attribute)|USB (?:Composite Device|Input Device)|USB (?:组合设备|输入设备))", RegexOptions.IgnoreCase);
    static readonly Regex MouseName = new Regex(@"\bmouse\b|鼠标", RegexOptions.IgnoreCase);
    static readonly Regex KeyboardName = new Regex(@"\bkeyboard\b|键盘", RegexOptions.IgnoreCase);

    [StructLayout(LayoutKind.Sequential)]
    struct PropertyKey
    {
        public Guid Format; public uint Id;
        public PropertyKey(string format, uint id) { Format = new Guid(format); Id = id; }
    }

    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    static extern uint GetRawInputDeviceInfo(IntPtr device, uint command, StringBuilder buffer, ref uint count);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    static extern SafeFileHandle CreateFile(string path, uint access, uint share, IntPtr security, uint mode, uint flags, IntPtr template);
    [DllImport("hid.dll")]
    [return: MarshalAs(UnmanagedType.U1)]
    static extern bool HidD_GetProductString(SafeFileHandle device, [Out] byte[] buffer, uint length);
    [DllImport("cfgmgr32.dll", CharSet = CharSet.Unicode, ExactSpelling = true)]
    static extern uint CM_Get_Device_Interface_PropertyW(string path, ref PropertyKey key, out uint type, [Out] byte[] buffer, ref uint size, uint flags);
    [DllImport("cfgmgr32.dll", CharSet = CharSet.Unicode, ExactSpelling = true)]
    static extern uint CM_Locate_DevNodeW(out uint node, string instance, uint flags);
    [DllImport("cfgmgr32.dll", CharSet = CharSet.Unicode, ExactSpelling = true)]
    static extern uint CM_Get_DevNode_PropertyW(uint node, ref PropertyKey key, out uint type, [Out] byte[] buffer, ref uint size, uint flags);
    [DllImport("cfgmgr32.dll")]
    static extern uint CM_Get_Parent(out uint parent, uint node, uint flags);

    static string ReadNodeName(uint node, PropertyKey key)
    {
        var bytes = new byte[1024];
        uint size = (uint)bytes.Length;
        uint type;
        return CM_Get_DevNode_PropertyW(node, ref key, out type, bytes, ref size, 0) == 0 && type == StringProperty
            ? Encoding.Unicode.GetString(bytes, 0, (int)size).TrimEnd('\0').Trim() : "";
    }

    static string ReadPlugAndPlayName(string path)
    {
        var bytes = new byte[2048];
        uint size = (uint)bytes.Length;
        uint type;
        var key = InstanceId;
        if (CM_Get_Device_Interface_PropertyW(path, ref key, out type, bytes, ref size, 0) != 0 || type != StringProperty) return "";
        var instance = Encoding.Unicode.GetString(bytes, 0, (int)size).TrimEnd('\0');
        uint node;
        if (CM_Locate_DevNodeW(out node, instance, 0) != 0) return "";
        var display = ReadNodeName(node, DisplayName);
        for (int depth = 0; depth < 3; depth++)
        {
            var product = ReadNodeName(node, BusName);
            if (product.Length > 0 && !Infrastructure.IsMatch(product)) return product;
            uint parent;
            if (CM_Get_Parent(out parent, node, 0) != 0) break;
            node = parent;
        }
        return display;
    }

    public static bool IsMouseOnly(string name)
    {
        return MouseName.IsMatch(name) && !KeyboardName.IsMatch(name);
    }

    public static string GetName(IntPtr device)
    {
        uint count = 0;
        if (GetRawInputDeviceInfo(device, DeviceName, null, ref count) == uint.MaxValue || count == 0 || count > 2048) return "";
        var buffer = new StringBuilder((int)count);
        if (GetRawInputDeviceInfo(device, DeviceName, buffer, ref count) == uint.MaxValue) return "";
        var path = buffer.ToString();
        using (var handle = CreateFile(path, 0, 3, IntPtr.Zero, 3, 0, IntPtr.Zero))
        {
            var bytes = new byte[1024];
            if (!handle.IsInvalid && HidD_GetProductString(handle, bytes, (uint)bytes.Length))
            {
                var name = Encoding.Unicode.GetString(bytes).Split('\0')[0].Trim();
                if (name.Length > 0) return name;
            }
        }
        var pnp = ReadPlugAndPlayName(path);
        if (pnp.Length > 0) return pnp;
        var model = Regex.Match(path, @"VID_([0-9A-F]{4})&PID_([0-9A-F]{4})", RegexOptions.IgnoreCase);
        return model.Success ? "HID " + model.Groups[1].Value.ToUpperInvariant() + ":" + model.Groups[2].Value.ToUpperInvariant() : "";
    }
}

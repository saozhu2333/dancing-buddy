using System;
using System.Collections.Generic;

sealed class KeyboardConfirmation
{
    const long MatchWindow = 220;
    const long RepeatWindow = 45;
    const long SimultaneousWindow = 80;
    const long ConfirmationGrace = 35;
    readonly List<Key> raw = new List<Key>();
    readonly List<Key> requests = new List<Key>();
    readonly List<VerifiedKey> verified = new List<VerifiedKey>();

    sealed class Key
    {
        public string Code, Value;
        public long Time;
        public bool Repeat;
    }

    sealed class VerifiedKey
    {
        public Key Primary;
        public string RequestId;
        public bool Shared;
    }

    public void Clear() { raw.Clear(); requests.Clear(); verified.Clear(); }

    public void Prune(long now)
    {
        raw.RemoveAll(item => now - item.Time > MatchWindow);
        requests.RemoveAll(item => now - item.Time > (item.Repeat ? RepeatWindow : MatchWindow));
        verified.RemoveAll(item => now - item.Primary.Time > MatchWindow);
    }

    public string AddRaw(string code, string deviceAndShift, long now, Action<string> emit = null)
    {
        Prune(now);
        var key = new Key { Code = code, Value = deviceAndShift, Time = now };
        var request = Take(requests, code);
        if (request != null) return Record(key, request.Value, now, emit);
        Add(raw, key);
        return null;
    }

    public string Confirm(string code, string requestId, long now, bool repeat, Action<string> emit = null)
    {
        Prune(now);
        var key = Take(raw, code);
        if (key != null) return Record(key, requestId, now, emit);
        Add(requests, new Key { Code = code, Value = requestId, Time = now, Repeat = repeat });
        return null;
    }

    string Record(Key key, string requestId, long now, Action<string> emit)
    {
        // An earlier press on this device must arrive before its next confirmed letter.
        if (emit != null) FlushSimultaneous(now, emit, key);
        if (verified.Count == 32) verified.RemoveAt(0);
        verified.Add(new VerifiedKey { Primary = key, RequestId = requestId });
        return Report(key, requestId, 0);
    }

    public void FlushSimultaneous(long now, Action<string> emit)
    {
        FlushSimultaneous(now, emit, null);
    }

    void FlushSimultaneous(long now, Action<string> emit, Key next)
    {
        Prune(now);
        for (int index = 0; index < raw.Count;)
        {
            var key = raw[index];
            if (next != null && (key.Time > next.Time || Device(key) != Device(next))) { index++; continue; }
            if (next == null && now - key.Time < ConfirmationGrace) { index++; continue; }
            var primary = verified.FindLast(match => !match.Shared && match.Primary.Code == key.Code &&
                key.Time - match.Primary.Time >= 0 && key.Time - match.Primary.Time <= SimultaneousWindow &&
                Device(match.Primary) != Device(key));
            if (primary == null) { index++; continue; }
            primary.Shared = true;
            raw.RemoveAt(index);
            emit(Report(key, primary.RequestId, key.Time - primary.Primary.Time));
        }
    }

    static string Device(Key key) { return key.Value.Substring(0, key.Value.IndexOf(':')); }

    static string Report(Key key, string requestId, long offset)
    {
        return key.Value + ":" + key.Code + ":" + requestId + ":" + offset;
    }

    static Key Take(List<Key> items, string code)
    {
        int match = items.FindIndex(item => item.Code == code);
        if (match < 0) return null;
        var key = items[match];
        items.RemoveAt(match);
        return key;
    }

    static void Add(List<Key> items, Key key)
    {
        if (items.Count == 32) items.RemoveAt(0);
        items.Add(key);
    }
}

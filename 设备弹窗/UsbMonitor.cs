using System;
using System.ComponentModel;
using System.Runtime.InteropServices;
using System.Text;

internal enum UsbMode
{
    Normal,
    Diagnostic,
}

internal struct UsbDevices
{
    internal string Normal;
    internal string Diagnostic;
}

internal static class UsbMonitor
{
    private const string NormalHardwareId = @"USB\VID_35D8&PID_011D";
    private const string DiagnosticHardwareId = @"USB\VID_0666&PID_0888";
    private const uint PresentAndAllClasses = 0x02 | 0x04;
    private const int NoMoreItems = 259;

    [StructLayout(LayoutKind.Sequential)]
    private struct DeviceInfo
    {
        internal int Size;
        internal Guid ClassGuid;
        internal uint DevInst;
        internal IntPtr Reserved;
    }

    [DllImport("setupapi.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    private static extern IntPtr SetupDiGetClassDevs(IntPtr classGuid, string enumerator, IntPtr parent, uint flags);

    [DllImport("setupapi.dll", SetLastError = true)]
    private static extern bool SetupDiEnumDeviceInfo(IntPtr deviceSet, uint index, ref DeviceInfo info);

    [DllImport("setupapi.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    private static extern bool SetupDiGetDeviceInstanceId(IntPtr deviceSet, ref DeviceInfo info,
        StringBuilder instanceId, int instanceIdSize, out int needed);

    [DllImport("setupapi.dll", SetLastError = true)]
    private static extern bool SetupDiDestroyDeviceInfoList(IntPtr deviceSet);

    internal static UsbMode? Identify(string instanceId)
    {
        if (Matches(instanceId, NormalHardwareId)) return UsbMode.Normal;
        if (Matches(instanceId, DiagnosticHardwareId)) return UsbMode.Diagnostic;
        return null;
    }

    private static bool Matches(string instanceId, string hardwareId)
    {
        return instanceId.StartsWith(hardwareId + "\\", StringComparison.OrdinalIgnoreCase)
            || instanceId.StartsWith(hardwareId + "&MI_", StringComparison.OrdinalIgnoreCase);
    }

    internal static UsbDevices FindConnected()
    {
        IntPtr devices = SetupDiGetClassDevs(IntPtr.Zero, "USB", IntPtr.Zero, PresentAndAllClasses);
        if (devices == new IntPtr(-1))
            throw new Win32Exception(Marshal.GetLastWin32Error());
        var connected = new UsbDevices();
        try
        {
            for (uint index = 0; ; index++)
            {
                var info = new DeviceInfo { Size = Marshal.SizeOf(typeof(DeviceInfo)) };
                if (!SetupDiEnumDeviceInfo(devices, index, ref info))
                {
                    int code = Marshal.GetLastWin32Error();
                    if (code == NoMoreItems) return connected;
                    throw new Win32Exception(code);
                }
                int needed;
                var id = new StringBuilder(512);
                if (!SetupDiGetDeviceInstanceId(devices, ref info, id, id.Capacity, out needed)) continue;
                string instanceId = id.ToString();
                switch (Identify(instanceId))
                {
                    case UsbMode.Normal:
                        if (connected.Normal == null) connected.Normal = instanceId;
                        break;
                    case UsbMode.Diagnostic:
                        if (connected.Diagnostic == null) connected.Diagnostic = instanceId;
                        break;
                }
                if (connected.Normal != null && connected.Diagnostic != null) return connected;
            }
        }
        finally
        {
            SetupDiDestroyDeviceInfoList(devices);
        }
    }
}

internal sealed class UsbConnections
{
    private readonly UsbConnection normal = new UsbConnection();
    private readonly UsbConnection diagnostic = new UsbConnection();

    internal UsbMode? Accept(UsbDevices devices)
    {
        bool normalArrived = normal.Accept(devices.Normal != null);
        if (diagnostic.Accept(devices.Diagnostic != null)) return UsbMode.Diagnostic;
        return normalArrived ? UsbMode.Normal : (UsbMode?)null;
    }
}

internal sealed class UsbConnection
{
    private bool? stable;
    private int consecutiveMissing;

    // Return true once per insertion. The initial scan establishes a baseline.
    internal bool Accept(bool present)
    {
        if (stable == null)
        {
            stable = present;
            return false;
        }
        if (present)
        {
            consecutiveMissing = 0;
            bool arrived = !stable.Value;
            stable = true;
            return arrived;
        }
        if (stable.Value && ++consecutiveMissing >= 2)
            stable = false;
        return false;
    }
}

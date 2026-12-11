using System;
using System.ComponentModel;
using System.Runtime.InteropServices;
using System.Text;

internal static class UsbMonitor
{
    // Confirmed from the DAWN PRO2 USB audio interface on this machine.
    internal const string HardwareId = @"USB\VID_35D8&PID_011D";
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

    internal static bool Matches(string instanceId)
    {
        return instanceId.StartsWith(HardwareId + "\\", StringComparison.OrdinalIgnoreCase)
            || instanceId.StartsWith(HardwareId + "&MI_", StringComparison.OrdinalIgnoreCase);
    }

    internal static string FindConnected()
    {
        IntPtr devices = SetupDiGetClassDevs(IntPtr.Zero, "USB", IntPtr.Zero, PresentAndAllClasses);
        if (devices == new IntPtr(-1))
            throw new Win32Exception(Marshal.GetLastWin32Error());
        try
        {
            for (uint index = 0; ; index++)
            {
                var info = new DeviceInfo { Size = Marshal.SizeOf(typeof(DeviceInfo)) };
                if (!SetupDiEnumDeviceInfo(devices, index, ref info))
                {
                    int code = Marshal.GetLastWin32Error();
                    if (code == NoMoreItems) return null;
                    throw new Win32Exception(code);
                }
                int needed;
                var id = new StringBuilder(512);
                if (SetupDiGetDeviceInstanceId(devices, ref info, id, id.Capacity, out needed)
                    && Matches(id.ToString()))
                    return id.ToString();
            }
        }
        finally
        {
            SetupDiDestroyDeviceInfoList(devices);
        }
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

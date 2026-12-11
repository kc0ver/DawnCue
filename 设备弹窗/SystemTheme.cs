using System;
using System.IO;
using System.Security;
using Microsoft.Win32;

internal static class SystemTheme
{
    internal const int SettingChanged = 0x001A;
    private const string Personalize = @"HKEY_CURRENT_USER\Software\Microsoft\Windows\CurrentVersion\Themes\Personalize";

    internal static bool IsDark()
    {
        try
        {
            return Equals(Registry.GetValue(Personalize, "AppsUseLightTheme", 1), 0);
        }
        catch (UnauthorizedAccessException) { return false; }
        catch (SecurityException) { return false; }
        catch (IOException) { return false; }
    }
}

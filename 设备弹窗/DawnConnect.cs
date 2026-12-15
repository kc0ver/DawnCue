using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Reflection;
using System.Threading;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Interop;
using System.Windows.Media;
using System.Windows.Media.Imaging;
using System.Windows.Threading;
using Microsoft.Win32;
using Forms = System.Windows.Forms;

internal static class DawnConnect
{
    private const string ApplicationName = "DawnPro2Connect";
    private const string RunKey = @"Software\Microsoft\Windows\CurrentVersion\Run";
    private const string PreferencesKey = @"Software\DawnPro2Connect";
    private static readonly string Executable = Assembly.GetExecutingAssembly().Location;
    private static readonly string StartupCommand = "\"" + Executable + "\" --background";
    private static readonly string[] Corners = { "top-left", "top-right", "bottom-left", "bottom-right" };
    private static readonly string[] CornerNames = { "左上角", "右上角", "左下角", "右下角" };

    [STAThread]
    private static int Main(string[] args)
    {
        try
        {
            string command = args.Length > 0 ? args[0] : "";
            if (command == "--install-startup" || command == "--remove-startup")
            {
                SetStartup(command == "--install-startup");
                return 0;
            }
            if (command == "--diagnostics" && args.Length == 2)
            {
                File.WriteAllText(args[1], RunDiagnostics());
                return 0;
            }
            if (command == "--capture" && args.Length == 2)
                return Capture(args[1]);
            if (command == "--preview")
            {
                Preview();
                return 0;
            }
            bool varCreated;
            using (var mutex = new Mutex(true, @"Local\DawnPro2Connect", out varCreated))
            {
                if (!varCreated)
                {
                    if (command != "--background") Preview();
                    return 0;
                }
                var app = new Application { ShutdownMode = ShutdownMode.OnExplicitShutdown };
                using (var tray = new TrayHost(app))
                {
                    if (command != "--background") tray.ShowCard(true);
                    app.Run();
                }
                GC.KeepAlive(mutex);
            }
            return 0;
        }
        catch (Exception e)
        {
            if (args.Length == 2 && args[0] == "--diagnostics")
                File.WriteAllText(args[1], e.ToString());
            else if (args.Length == 0 || args[0] == "--preview")
                MessageBox.Show(e.Message, "破晓二式", MessageBoxButton.OK, MessageBoxImage.Error);
            return 1;
        }
    }

    private static string RunDiagnostics()
    {
        var initiallyConnected = new UsbConnection();
        bool baseline = !initiallyConnected.Accept(true);
        bool suppress = !initiallyConnected.Accept(true);
        bool flap = !initiallyConnected.Accept(false) && !initiallyConnected.Accept(true);
        bool reconnect = !initiallyConnected.Accept(false) && !initiallyConnected.Accept(false)
            && initiallyConnected.Accept(true) && !initiallyConnected.Accept(true);
        var initiallyDisconnected = new UsbConnection();
        bool firstInsert = !initiallyDisconnected.Accept(false) && initiallyDisconnected.Accept(true);
        var normal = new UsbDevices { Normal = @"USB\VID_35D8&PID_011D\SERIAL" };
        var diagnostic = new UsbDevices { Diagnostic = @"USB\VID_0666&PID_0888\00000" };
        var disconnected = new UsbDevices();
        bool exactMatch = UsbMonitor.Identify(normal.Normal) == UsbMode.Normal
            && UsbMonitor.Identify(@"usb\vid_35d8&pid_011d&mi_01\USB") == UsbMode.Normal
            && UsbMonitor.Identify(@"USB\VID_35D8&PID_011D1\OTHER") == null
            && UsbMonitor.Identify(diagnostic.Diagnostic) == UsbMode.Diagnostic
            && UsbMonitor.Identify(@"usb\vid_0666&pid_0888&mi_00\USB") == UsbMode.Diagnostic
            && UsbMonitor.Identify(@"USB\VID_0666&PID_08880\OTHER") == null
            && UsbMonitor.Identify(@"HID\VID_0666&PID_0888\CHILD") == null;
        var directDiagnostic = new UsbConnections();
        bool diagnosticInsert = directDiagnostic.Accept(disconnected) == null
            && directDiagnostic.Accept(diagnostic) == UsbMode.Diagnostic
            && directDiagnostic.Accept(diagnostic) == null;
        var diagnosticAtStartup = new UsbConnections();
        bool diagnosticBaseline = diagnosticAtStartup.Accept(diagnostic) == null
            && diagnosticAtStartup.Accept(disconnected) == null
            && diagnosticAtStartup.Accept(diagnostic) == null
            && diagnosticAtStartup.Accept(disconnected) == null
            && diagnosticAtStartup.Accept(disconnected) == null
            && diagnosticAtStartup.Accept(diagnostic) == UsbMode.Diagnostic;
        var transition = new UsbConnections();
        bool modeSwitch = transition.Accept(normal) == null
            && transition.Accept(diagnostic) == UsbMode.Diagnostic
            && transition.Accept(diagnostic) == null
            && transition.Accept(normal) == UsbMode.Normal;
        if (!(baseline && suppress && flap && reconnect && firstInsert && exactMatch
            && diagnosticInsert && diagnosticBaseline && modeSwitch))
            throw new InvalidOperationException("USB event state verification failed.");
        UsbDevices connected = UsbMonitor.FindConnected();
        return "Normal mode: " + (connected.Normal ?? "not connected")
            + Environment.NewLine + "Diagnostic mode: " + (connected.Diagnostic ?? "not connected")
            + Environment.NewLine + "Verified both modes: exact match, baseline, insertion, deduplication, reconnection and mode switching."
            + Environment.NewLine + "Login startup: " + StartupEnabled();
    }

    private static void Preview()
    {
        var app = new Application { ShutdownMode = ShutdownMode.OnLastWindowClose };
        using (var playback = new TurntablePlayback())
        {
            if (SystemParameters.ClientAreaAnimation) playback.Prepare(SystemTheme.IsDark());
            app.Run(new DeviceCard(true, ReadCorner(), playback: playback));
        }
    }

    private static int Capture(string output)
    {
        var app = new Application { ShutdownMode = ShutdownMode.OnLastWindowClose };
        var window = new DeviceCard(false, ReadCorner(), true);
        int result = 1;
        window.ContentRendered += delegate
        {
            window.Dispatcher.BeginInvoke(DispatcherPriority.ApplicationIdle, new Action(delegate
            {
                try
                {
                    var bitmap = new RenderTargetBitmap((int)window.ActualWidth, (int)window.ActualHeight,
                        96, 96, PixelFormats.Pbgra32);
                    bitmap.Render(window);
                    var encoder = new PngBitmapEncoder();
                    encoder.Frames.Add(BitmapFrame.Create(bitmap));
                    using (var stream = File.Create(output)) encoder.Save(stream);
                    result = 0;
                }
                finally { window.Close(); }
            }));
        };
        app.Run(window);
        return result;
    }

    private static string ReadCorner()
    {
        try
        {
            using (var settings = Registry.CurrentUser.OpenSubKey(PreferencesKey))
            {
                string saved = settings == null ? null : settings.GetValue("Corner") as string;
                if (Array.IndexOf(Corners, saved) >= 0) return saved;
            }
        }
        catch (UnauthorizedAccessException) { }
        catch (System.Security.SecurityException) { }
        return Corners[0];
    }

    private static bool StartupEnabled()
    {
        try
        {
            using (var key = Registry.CurrentUser.OpenSubKey(RunKey))
                return key != null && String.Equals(key.GetValue(ApplicationName) as string,
                    StartupCommand, StringComparison.OrdinalIgnoreCase);
        }
        catch (UnauthorizedAccessException) { return false; }
        catch (System.Security.SecurityException) { return false; }
    }

    private static void SetStartup(bool enabled)
    {
        using (var key = Registry.CurrentUser.OpenSubKey(RunKey, true))
        {
            if (key == null)
                throw new UnauthorizedAccessException("无法打开当前用户的启动设置。");
            if (enabled) key.SetValue(ApplicationName, StartupCommand, RegistryValueKind.String);
            else key.DeleteValue(ApplicationName, false);
        }
        if (StartupEnabled() != enabled)
            throw new InvalidOperationException("没有保存开机自启设置。");
    }

    private sealed class TrayHost : IDisposable
    {
        private readonly Application app;
        private readonly UsbConnections connections = new UsbConnections();
        private readonly Forms.NotifyIcon icon;
        private readonly Forms.ContextMenuStrip menu;
        private readonly Forms.ToolStripMenuItem startup;
        private readonly HwndSource changeWindow;
        private readonly DispatcherTimer poll;
        private readonly DispatcherTimer debounce;
        private readonly TurntablePlayback playback = new TurntablePlayback();
        private DeviceCard current;
        private bool? pendingPreview;
        private UsbMode pendingMode;
        private bool checking;
        private bool exiting;
        private string corner = ReadCorner();

        internal TrayHost(Application app)
        {
            this.app = app;
            menu = new Forms.ContextMenuStrip();
            var preview = new Forms.ToolStripMenuItem("弹窗预览", null, delegate { ShowCard(true); });
            menu.Items.Add(preview);
            var positions = new Forms.ToolStripMenuItem("弹出位置");
            for (int i = 0; i < Corners.Length; i++)
            {
                string selected = Corners[i];
                var choice = new Forms.ToolStripMenuItem(CornerNames[i]) { Checked = selected == corner };
                choice.Click += delegate
                {
                    corner = selected;
                    try
                    {
                        using (var settings = Registry.CurrentUser.CreateSubKey(PreferencesKey))
                            settings.SetValue("Corner", corner, RegistryValueKind.String);
                    }
                    catch (UnauthorizedAccessException) { }
                    catch (System.Security.SecurityException) { }
                    foreach (Forms.ToolStripMenuItem other in positions.DropDownItems)
                        other.Checked = other == choice;
                };
                positions.DropDownItems.Add(choice);
            }
            menu.Items.Add(positions);
            startup = new Forms.ToolStripMenuItem("登录时自动启动");
            startup.Click += delegate
            {
                try { SetStartup(!StartupEnabled()); }
                catch (Exception e) { MessageBox.Show(e.Message, "破晓二式", MessageBoxButton.OK, MessageBoxImage.Warning); }
                startup.Checked = StartupEnabled();
            };
            menu.Opening += delegate { startup.Checked = StartupEnabled(); };
            menu.Items.Add(startup);
            menu.Items.Add(new Forms.ToolStripSeparator());
            menu.Items.Add(new Forms.ToolStripMenuItem("退出", null, delegate
            {
                exiting = true;
                pendingPreview = null;
                if (current == null) app.Shutdown();
                else current.Close();
            }));
            icon = new Forms.NotifyIcon
            {
                Text = "破晓二式 · USB 设备弹窗",
                Icon = Icon.ExtractAssociatedIcon(Executable) ?? SystemIcons.Application,
                ContextMenuStrip = menu,
                Visible = true,
            };
            icon.MouseDoubleClick += delegate { ShowCard(true); };

            debounce = new DispatcherTimer { Interval = TimeSpan.FromMilliseconds(260) };
            debounce.Tick += delegate { debounce.Stop(); Scan(); };
            changeWindow = new HwndSource(new HwndSourceParameters(ApplicationName)
            {
                Width = 0, Height = 0, WindowStyle = unchecked((int)0x80000000),
            });
            changeWindow.AddHook(OnNativeMessage);
            poll = new DispatcherTimer { Interval = TimeSpan.FromMilliseconds(500) };
            poll.Tick += delegate { RefreshTheme(); Scan(); };
            poll.Start();
            app.Dispatcher.BeginInvoke(DispatcherPriority.Background, new Action(Scan));
            app.Dispatcher.BeginInvoke(DispatcherPriority.ApplicationIdle, new Action(RefreshTheme));
        }

        private IntPtr OnNativeMessage(IntPtr hwnd, int message, IntPtr kind, IntPtr data, ref bool handled)
        {
            if (message == SystemTheme.SettingChanged)
                app.Dispatcher.BeginInvoke(DispatcherPriority.Background, new Action(RefreshTheme));
            if (message != 0x0219) return IntPtr.Zero;
            long reason = kind.ToInt64();
            if (reason == 7 || reason == 0x8000 || reason == 0x8004)
            {
                Scan();
                debounce.Stop();
                debounce.Start();
            }
            return IntPtr.Zero;
        }

        private void RefreshTheme()
        {
            if (exiting) return;
            bool dark = SystemTheme.IsDark();
            if (current != null) current.ApplyTheme(dark);
            else if (SystemParameters.ClientAreaAnimation) playback.Prepare(dark);
        }

        private async void Scan()
        {
            if (exiting || checking) return;
            checking = true;
            try
            {
                UsbDevices devices = await Task.Run(new Func<UsbDevices>(UsbMonitor.FindConnected));
                if (exiting) return;
                UsbMode? arrival = connections.Accept(devices);
                if (arrival.HasValue) ShowCard(false, arrival.Value);
            }
            catch (Exception e) { Trace.WriteLine(e); }
            finally { checking = false; }
        }

        internal void ShowCard(bool preview, UsbMode mode = UsbMode.Normal)
        {
            if (exiting) return;
            if (current != null)
            {
                if (current.IsPinned && !preview)
                {
                    current.SetMode(mode);
                    return;
                }
                pendingPreview = preview;
                pendingMode = mode;
                current.Close();
                return;
            }
            try
            {
                var card = new DeviceCard(preview, corner, playback: playback, mode: mode);
                current = card;
                card.Closed += delegate
                {
                    current = null;
                    bool? next = pendingPreview;
                    UsbMode nextMode = pendingMode;
                    pendingPreview = null;
                    if (exiting) app.Dispatcher.BeginInvoke(new Action(app.Shutdown));
                    else if (next.HasValue) app.Dispatcher.BeginInvoke(new Action(() => ShowCard(next.Value, nextMode)));
                };
                card.Show();
            }
            catch (Exception e)
            {
                if (preview) MessageBox.Show(e.Message, "破晓二式", MessageBoxButton.OK, MessageBoxImage.Error);
                else Trace.WriteLine(e);
            }
        }

        public void Dispose()
        {
            exiting = true;
            poll.Stop();
            debounce.Stop();
            changeWindow.Dispose();
            playback.Dispose();
            icon.Visible = false;
            Icon used = icon.Icon;
            icon.Dispose();
            if (used != SystemIcons.Application) used.Dispose();
            menu.Dispose();
        }
    }
}

using System;
using System.ComponentModel;
using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;
using System.Windows;
using System.Windows.Automation;
using System.Windows.Controls;
using System.Windows.Input;
using System.Windows.Interop;
using System.Windows.Media;
using System.Windows.Media.Imaging;
using System.Windows.Threading;

internal sealed class DeviceCard : Window
{
    private const double CardWidth = 330;
    private const double CardHeight = 254;
    private const double CornerRadius = 27;
    private const double Inset = 19;
    private const double SlideInDuration = 460;
    private const double SlideOutDuration = 270;
    private const double MediaHeight = 205;
    private const double CropTop = 54;
    private const double VisibleMediaHeight = 124;
    private const string SurfaceBrush = "Cue.Surface";
    private const string OutlineBrush = "Cue.Outline";
    private const string TitleBrush = "Cue.Title";
    private const string SecondaryBrush = "Cue.Secondary";
    private const string StatusBrush = "Cue.Status";
    private const string ButtonBrush = "Cue.Button";
    private const string HoverBrush = "Cue.Hover";
    private readonly bool preview;
    private readonly TextBlock status;
    private readonly Image modelImage;
    private readonly Grid stage;
    private Image wrench;
    private readonly TurntablePlayback playback;
    private readonly DispatcherTimer slideTicker;
    private readonly DispatcherTimer dismiss;
    private readonly Stopwatch elapsed = new Stopwatch();
    private readonly string corner;
    private readonly bool fromRight;
    private readonly bool animate;
    private double startX;
    private double restingX;
    private double restingY;
    private double exitX;
    private double exitY;
    private Rect workArea;
    private HwndSource source;
    private double windowX;
    private double windowY;
    private bool clipAtEdge;
    private bool settled;
    private bool leaving;
    private bool allowClose;
    private double previousRender;
    private double slideElapsed;
    private Int32Rect lastWindowRegion;
    private int lastNativeWidth;
    private bool? darkTheme;
    internal bool IsPinned { get; private set; }

    internal DeviceCard(bool preview, string corner, bool keepStill = false, TurntablePlayback playback = null,
        UsbMode mode = UsbMode.Normal)
    {
        this.preview = preview;
        this.corner = corner;
        fromRight = corner.EndsWith("right", StringComparison.Ordinal);
        animate = !keepStill && SystemParameters.ClientAreaAnimation;
        this.playback = animate ? playback : null;
        settled = !animate;
        Title = "破晓二式 · 设备卡片";
        Width = CardWidth;
        Height = CardHeight;
        WindowStyle = WindowStyle.None;
        WindowStartupLocation = WindowStartupLocation.Manual;
        ResizeMode = ResizeMode.NoResize;
        SetResourceReference(BackgroundProperty, SurfaceBrush);
        ShowActivated = false;
        ShowInTaskbar = false;
        Topmost = true;
        UseLayoutRounding = true;
        FontFamily = new FontFamily("Microsoft YaHei UI, Segoe UI");
        var root = new Grid();
        var surface = new Border
        {
            BorderThickness = new Thickness(1),
            CornerRadius = new CornerRadius(CornerRadius),
            Child = root,
        };
        surface.SetResourceReference(Border.BackgroundProperty, SurfaceBrush);
        surface.SetResourceReference(Border.BorderBrushProperty, OutlineBrush);
        Content = surface;

        var title = Label("破晓二式", 26, TitleBrush, FontWeights.SemiBold);
        title.Margin = new Thickness(0, 19, 0, 0);
        root.Children.Add(title);
        var subtitle = Label("MOONDROP DAWN PRO 2", 11, SecondaryBrush, FontWeights.SemiBold);
        subtitle.Margin = new Thickness(0, 56, 0, 0);
        root.Children.Add(subtitle);

        stage = new Grid
        {
            Width = 272,
            Height = VisibleMediaHeight,
            Margin = new Thickness(0, 78, 0, 0),
            HorizontalAlignment = HorizontalAlignment.Center,
            VerticalAlignment = VerticalAlignment.Top,
            ClipToBounds = true,
        };
        // Crop the empty top and the baked shadow without resizing the animation frames.
        var media = new Canvas();
        stage.Children.Add(media);
        modelImage = new Image
        {
            Width = stage.Width,
            Height = MediaHeight,
            Stretch = Stretch.Fill,
            IsHitTestVisible = false,
        };
        RenderOptions.SetBitmapScalingMode(modelImage, BitmapScalingMode.HighQuality);
        AutomationProperties.SetName(stage, "横向缓慢旋转的破晓二式设备模型");
        Canvas.SetTop(modelImage, -CropTop);
        media.Children.Add(modelImage);
        root.Children.Add(stage);

        status = new TextBlock
        {
            FontSize = 13,
            FontWeight = FontWeights.SemiBold,
            VerticalAlignment = VerticalAlignment.Bottom,
            HorizontalAlignment = HorizontalAlignment.Center,
            Margin = new Thickness(0, 0, 0, 25),
        };
        status.SetResourceReference(TextBlock.ForegroundProperty, StatusBrush);
        root.Children.Add(status);

        var close = new Button
        {
            Content = "×", FontSize = 21, Padding = new Thickness(0, 0, 0, 3),
            Width = 29, Height = 29, Focusable = false, Cursor = Cursors.Hand,
            BorderThickness = new Thickness(0), Margin = new Thickness(0, 13, 13, 0),
            VerticalAlignment = VerticalAlignment.Top, HorizontalAlignment = HorizontalAlignment.Right,
            Template = RoundedButtonTemplate(),
        };
        close.SetResourceReference(Control.ForegroundProperty, SecondaryBrush);
        close.SetResourceReference(Control.BackgroundProperty, ButtonBrush);
        AutomationProperties.SetName(close, "关闭设备卡片");
        close.Click += delegate { Close(); };
        root.Children.Add(close);

        slideTicker = new DispatcherTimer(DispatcherPriority.Render) { Interval = TimeSpan.FromMilliseconds(15) };
        slideTicker.Tick += delegate { MoveSlide(); };
        dismiss = new DispatcherTimer { Interval = TimeSpan.FromSeconds(preview ? 22 : 10) };
        dismiss.Tick += delegate { if (!IsPinned) Close(); };
        AddHandler(Mouse.PreviewMouseDownEvent, new MouseButtonEventHandler(KeepOpen), true);
        Loaded += delegate
        {
            if (animate) Dispatcher.BeginInvoke(DispatcherPriority.Loaded, new Action(() =>
            {
                if (IsVisible && !leaving) BeginSlide();
            }));
            if (!IsPinned) dismiss.Start();
        };
        Closed += delegate
        {
            slideTicker.Stop();
            dismiss.Stop();
            if (this.playback != null)
            {
                this.playback.FrameChanged -= ShowFrame;
                this.playback.Reset();
            }
        };
        SourceInitialized += delegate
        {
            source = HwndSource.FromHwnd(new WindowInteropHelper(this).Handle);
            if (source != null) source.AddHook(OnWindowMessage);
            Place();
        };
        SetMode(mode);
        ApplyTheme(SystemTheme.IsDark());
        if (this.playback != null) this.playback.FrameChanged += ShowFrame;
    }

    internal void SetMode(UsbMode mode)
    {
        bool diagnostic = mode == UsbMode.Diagnostic;
        string connectionStatus = diagnostic ? "已连接 - 诊断模式" : "已连接";
        if (status.Text == connectionStatus) return;
        status.Text = connectionStatus;
        string accessibleStatus = preview && !diagnostic ? "弹窗预览" : connectionStatus;
        AutomationProperties.SetName(this, "破晓二式" + accessibleStatus);
        if (diagnostic && wrench == null)
        {
            wrench = DiagnosticWrench.Create();
            stage.Children.Add(wrench);
        }
        if (wrench != null) wrench.Visibility = diagnostic ? Visibility.Visible : Visibility.Collapsed;
    }

    private void KeepOpen(object sender, MouseButtonEventArgs args)
    {
        IsPinned = true;
        dismiss.Stop();
    }

    private void ShowFrame(BitmapSource frame)
    {
        modelImage.Source = frame;
    }

    internal void ApplyTheme(bool dark)
    {
        if (leaving || darkTheme == dark) return;
        darkTheme = dark;
        Resources[SurfaceBrush] = dark ? Brush(28, 30, 36) : Brush(252, 253, 255);
        Resources[OutlineBrush] = dark ? Brush(55, 58, 68) : Brush(231, 235, 241);
        Resources[TitleBrush] = dark ? Brush(244, 246, 250) : Brush(29, 37, 47);
        Resources[SecondaryBrush] = dark ? Brush(181, 190, 204) : Brush(99, 111, 127);
        Resources[StatusBrush] = dark ? Brush(244, 246, 250) : Brushes.Black;
        Resources[ButtonBrush] = dark ? Brush(47, 52, 62) : Brush(237, 241, 246);
        Resources[HoverBrush] = dark ? Brush(61, 69, 82) : Brush(220, 229, 237);
        modelImage.Source = LoadPoster(dark);
        if (playback != null) playback.Prepare(dark);
    }

    private static SolidColorBrush Brush(byte r, byte g, byte b)
    {
        return new SolidColorBrush(Color.FromRgb(r, g, b));
    }

    private static TextBlock Label(string text, double size, string foreground, FontWeight weight)
    {
        var label = new TextBlock
        {
            Text = text, FontSize = size, FontWeight = weight,
            HorizontalAlignment = HorizontalAlignment.Center,
            VerticalAlignment = VerticalAlignment.Top,
        };
        label.SetResourceReference(TextBlock.ForegroundProperty, foreground);
        return label;
    }

    private static ControlTemplate RoundedButtonTemplate()
    {
        var template = new ControlTemplate(typeof(Button));
        var border = new FrameworkElementFactory(typeof(Border), "Round");
        border.SetValue(Border.CornerRadiusProperty, new CornerRadius(15));
        border.SetBinding(Border.BackgroundProperty, new System.Windows.Data.Binding("Background")
        {
            RelativeSource = System.Windows.Data.RelativeSource.TemplatedParent
        });
        var presenter = new FrameworkElementFactory(typeof(ContentPresenter));
        presenter.SetValue(FrameworkElement.HorizontalAlignmentProperty, HorizontalAlignment.Center);
        presenter.SetValue(FrameworkElement.VerticalAlignmentProperty, VerticalAlignment.Center);
        border.AppendChild(presenter);
        var hover = new Trigger { Property = UIElement.IsMouseOverProperty, Value = true };
        hover.Setters.Add(new Setter(Border.BackgroundProperty, new DynamicResourceExtension(HoverBrush), "Round"));
        template.VisualTree = border;
        template.Triggers.Add(hover);
        return template;
    }

    private void Place()
    {
        workArea = SystemParameters.WorkArea;
        startX = fromRight ? workArea.Right : workArea.Left - Width;
        restingX = fromRight ? workArea.Right - Width - Inset : workArea.Left + Inset;
        windowX = Left = settled ? restingX : startX;
        restingY = corner.StartsWith("bottom", StringComparison.Ordinal) ? workArea.Bottom - Height - Inset : workArea.Top + Inset;
        windowY = Top = restingY + (settled ? 0 : VerticalOffset());
        clipAtEdge = NeedsEdgeClip();
        ShapeWindow();
    }

    private bool NeedsEdgeClip()
    {
        var screen = System.Windows.Forms.Screen.PrimaryScreen;
        if (screen == null || source == null || source.CompositionTarget == null) return true;
        var area = screen.WorkingArea;
        if (fromRight ? area.Right < screen.Bounds.Right : area.Left > screen.Bounds.Left) return true;
        var dpi = source.CompositionTarget.TransformToDevice;
        int travel = (int)Math.Ceiling(Width * dpi.M11);
        int y = (int)Math.Floor((restingY - 4) * dpi.M22);
        int height = (int)Math.Ceiling((Height + 8) * dpi.M22);
        var strip = new System.Drawing.Rectangle(fromRight ? area.Right : area.Left - travel, y, travel, height);
        foreach (var other in System.Windows.Forms.Screen.AllScreens)
            if (!other.Primary && other.Bounds.IntersectsWith(strip)) return true;
        return false;
    }

    private IntPtr OnWindowMessage(IntPtr hwnd, int message, IntPtr wParam, IntPtr lParam, ref bool handled)
    {
        const int DpiChanged = 0x02E0;
        if (message == DpiChanged)
            Dispatcher.BeginInvoke(DispatcherPriority.Loaded, new Action(ShapeWindow));
        else if (message == SystemTheme.SettingChanged)
            Dispatcher.BeginInvoke(DispatcherPriority.Background, new Action(() => ApplyTheme(SystemTheme.IsDark())));
        return IntPtr.Zero;
    }

    private void ShapeWindow()
    {
        if (source == null || source.IsDisposed || source.CompositionTarget == null) return;
        var dpi = source.CompositionTarget.TransformToDevice;
        int width = (int)Math.Ceiling(Width * dpi.M11);
        int height = (int)Math.Ceiling(Height * dpi.M22);
        int first = 0;
        int last = width;
        if (clipAtEdge && (!settled || leaving))
        {
            // The native window may cross onto an adjacent monitor; only paint inside the target screen.
            first = Math.Min(width, (int)Math.Ceiling(Math.Max(0, workArea.Left - windowX) * dpi.M11));
            last = Math.Max(first, Math.Min(width, (int)Math.Floor((workArea.Right - windowX) * dpi.M11)));
        }
        var bounds = new Int32Rect(first, 0, last - first, height);
        if (bounds == lastWindowRegion && width == lastNativeWidth) return;
        IntPtr region = CreateRoundRectRgn(0, 0, width, height,
            (int)Math.Round(CornerRadius * 2 * dpi.M11), (int)Math.Round(CornerRadius * 2 * dpi.M22));
        if (region == IntPtr.Zero) return;
        if (first > 0 || last < width)
        {
            IntPtr visible = CreateRectRgn(first, 0, last, height);
            if (visible != IntPtr.Zero)
            {
                CombineRgn(region, region, visible, 1);
                DeleteObject(visible);
            }
        }
        // SetWindowRgn takes ownership on success.
        if (SetWindowRgn(source.Handle, region, true) == 0) DeleteObject(region);
        else
        {
            lastWindowRegion = bounds;
            lastNativeWidth = width;
        }
    }

    private void BeginSlide()
    {
        slideElapsed = 0;
        previousRender = 0;
        elapsed.Restart();
        slideTicker.Start();
    }

    private void MoveWindow(double x, double y)
    {
        if (source != null && !source.IsDisposed && source.CompositionTarget != null)
        {
            var dpi = source.CompositionTarget.TransformToDevice;
            int pixelX = (int)Math.Round(x * dpi.M11);
            int pixelY = (int)Math.Round(y * dpi.M22);
            if (pixelX != (int)Math.Round(windowX * dpi.M11) || pixelY != (int)Math.Round(windowY * dpi.M22))
            {
                const uint MoveOnly = 0x0001 | 0x0004 | 0x0010 | 0x0400;
                if (!SetWindowPos(source.Handle, IntPtr.Zero, pixelX, pixelY, 0, 0, MoveOnly))
                {
                    Left = x;
                    Top = y;
                }
            }
        }
        else
        {
            Left = x;
            Top = y;
        }
        windowX = x;
        windowY = y;
        if (clipAtEdge) ShapeWindow();
    }

    private void MoveSlide()
    {
        double milliseconds = elapsed.Elapsed.TotalMilliseconds;
        // A delayed UI tick should lengthen the slide slightly, rather than teleporting the card.
        slideElapsed += Math.Min(24, milliseconds - previousRender);
        previousRender = milliseconds;
        if (leaving)
        {
            double exitProgress = Math.Min(1, slideElapsed / SlideOutDuration);
            double motion = EaseInOut(exitProgress);
            MoveWindow(Lerp(exitX, startX, motion), Lerp(exitY, restingY + VerticalOffset(), motion));
            if (exitProgress >= 1)
            {
                slideTicker.Stop();
                allowClose = true;
                Dispatcher.BeginInvoke(new Action(Close));
            }
            return;
        }

        double progress = Math.Min(1, slideElapsed / SlideInDuration);
        double approach = EaseInOut(progress);
        settled = progress >= 1;
        MoveWindow(Lerp(startX, restingX, approach), Lerp(restingY + VerticalOffset(), restingY, approach));
        if (!settled) return;
        slideTicker.Stop();
        if (playback != null) playback.Play();
    }

    protected override void OnClosing(CancelEventArgs args)
    {
        base.OnClosing(args);
        if (args.Cancel || !animate || allowClose || !IsLoaded) return;
        args.Cancel = true;
        if (leaving) return;
        leaving = true;
        exitX = windowX;
        exitY = windowY;
        dismiss.Stop();
        BeginSlide();
    }

    private double VerticalOffset()
    {
        return corner.StartsWith("bottom", StringComparison.Ordinal) ? 4 : -4;
    }

    private static double Lerp(double from, double to, double progress)
    {
        return from + (to - from) * progress;
    }

    private static double EaseInOut(double progress)
    {
        // Quintic smoothstep leaves both edges at rest and peaks midway.
        return progress * progress * progress * (10 + progress * (-15 + 6 * progress));
    }

    private static BitmapSource LoadPoster(bool dark)
    {
        string name = dark ? "dawn-turntable-poster-dark.png" : "dawn-turntable-poster.png";
        var path = System.IO.Path.Combine(AppDomain.CurrentDomain.BaseDirectory, name);
        var image = new BitmapImage();
        using (var stream = File.OpenRead(path))
        {
            image.BeginInit();
            image.CacheOption = BitmapCacheOption.OnLoad;
            image.StreamSource = stream;
            image.EndInit();
        }
        image.Freeze();
        return image;
    }

    [DllImport("gdi32.dll")]
    private static extern IntPtr CreateRoundRectRgn(int left, int top, int right, int bottom, int ellipseWidth, int ellipseHeight);

    [DllImport("gdi32.dll")]
    private static extern IntPtr CreateRectRgn(int left, int top, int right, int bottom);

    [DllImport("gdi32.dll")]
    private static extern int CombineRgn(IntPtr destination, IntPtr first, IntPtr second, int mode);

    [DllImport("gdi32.dll")]
    private static extern bool DeleteObject(IntPtr handle);

    [DllImport("user32.dll")]
    private static extern int SetWindowRgn(IntPtr window, IntPtr region, bool redraw);

    [DllImport("user32.dll")]
    private static extern bool SetWindowPos(IntPtr window, IntPtr after, int x, int y, int width, int height, uint flags);
}

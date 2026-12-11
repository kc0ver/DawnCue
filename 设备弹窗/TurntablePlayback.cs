using System;
using System.Diagnostics;
using System.IO;
using System.Windows;
using System.Windows.Media;
using System.Windows.Threading;

internal sealed class TurntablePlayback : IDisposable
{
    private readonly VideoDrawing drawing = new VideoDrawing { Rect = new Rect(0, 0, 544, 410) };
    private readonly DispatcherTimer primeTimer = new DispatcherTimer { Interval = TimeSpan.FromMilliseconds(25) };
    private readonly Stopwatch priming = new Stopwatch();
    private MediaPlayer player;
    private bool? darkTheme;
    private bool opened;
    private bool active;
    private bool disposed;
    private TimeSpan playbackOrigin;

    internal ImageSource Picture { get; private set; }
    internal bool HasFailed { get; private set; }
    internal bool IsMoving
    {
        get { return active && opened && !HasFailed && player.Position >= playbackOrigin + TimeSpan.FromMilliseconds(24); }
    }

    internal TurntablePlayback()
    {
        Picture = new DrawingImage(drawing);
        primeTimer.Tick += delegate
        {
            // Decode a few frames once, then park the decoder on the engraved side.
            if (player.Position < TimeSpan.FromMilliseconds(85) && priming.ElapsedMilliseconds < 1800) return;
            primeTimer.Stop();
            if (!active) Park();
        };
    }

    internal void Prepare(bool dark)
    {
        if (disposed || darkTheme == dark) return;
        darkTheme = dark;
        // The two clips have identical timing, so an open card can retain its angle.
        if (active && opened && !HasFailed)
        {
            playbackOrigin = player.Position;
            if (player.NaturalDuration.HasTimeSpan &&
                player.NaturalDuration.TimeSpan - playbackOrigin < TimeSpan.FromMilliseconds(100))
                playbackOrigin = TimeSpan.Zero;
        }
        primeTimer.Stop();
        if (player != null) player.Close();
        opened = false;
        HasFailed = false;
        var next = new MediaPlayer { IsMuted = true, Volume = 0, ScrubbingEnabled = true };
        player = next;
        drawing.Player = next;
        next.MediaOpened += delegate
        {
            if (disposed || player != next) return;
            opened = true;
            if (active && playbackOrigin > TimeSpan.Zero) next.Position = playbackOrigin;
            next.Play();
            if (!active)
            {
                priming.Restart();
                primeTimer.Start();
            }
        };
        next.MediaFailed += delegate(object sender, ExceptionEventArgs args)
        {
            if (disposed || player != next) return;
            Trace.WriteLine(args.ErrorException);
            HasFailed = true;
            primeTimer.Stop();
        };
        next.MediaEnded += delegate
        {
            if (disposed || player != next || !active) return;
            playbackOrigin = TimeSpan.Zero;
            next.Position = TimeSpan.Zero;
            next.Play();
        };
        try
        {
            string name = dark ? "dawn-turntable-dark.mp4" : "dawn-turntable.mp4";
            next.Open(new Uri(Path.Combine(AppDomain.CurrentDomain.BaseDirectory, name)));
        }
        catch (Exception e)
        {
            Trace.WriteLine(e);
            HasFailed = true;
        }
    }

    internal void Play()
    {
        if (disposed || HasFailed || active || player == null) return;
        active = true;
        if (!opened) return;
        if (primeTimer.IsEnabled)
        {
            primeTimer.Stop();
            player.Position = TimeSpan.Zero;
        }
        player.Play();
    }

    internal void Reset()
    {
        if (!active) return;
        active = false;
        playbackOrigin = TimeSpan.Zero;
        if (opened && !HasFailed && !disposed) Park();
    }

    private void Park()
    {
        player.Pause();
        player.Position = TimeSpan.Zero;
    }

    public void Dispose()
    {
        disposed = true;
        active = false;
        primeTimer.Stop();
        if (player != null) player.Close();
    }
}

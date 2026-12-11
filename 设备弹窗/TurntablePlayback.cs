using System;
using System.Diagnostics;
using System.IO;
using System.Windows;
using System.Windows.Media;
using System.Windows.Threading;

internal sealed class TurntablePlayback : IDisposable
{
    private readonly MediaPlayer player = new MediaPlayer { IsMuted = true, Volume = 0, ScrubbingEnabled = true };
    private readonly DispatcherTimer primeTimer = new DispatcherTimer { Interval = TimeSpan.FromMilliseconds(25) };
    private readonly Stopwatch priming = new Stopwatch();
    private bool opening;
    private bool opened;
    private bool active;
    private bool disposed;

    internal ImageSource Picture { get; private set; }
    internal bool HasFailed { get; private set; }
    internal bool IsMoving
    {
        get { return active && opened && !HasFailed && player.Position >= TimeSpan.FromMilliseconds(24); }
    }

    internal TurntablePlayback()
    {
        Picture = new DrawingImage(new VideoDrawing { Player = player, Rect = new Rect(0, 0, 544, 410) });
        player.MediaOpened += delegate
        {
            opened = true;
            player.Play();
            if (active) return;
            priming.Restart();
            primeTimer.Start();
        };
        primeTimer.Tick += delegate
        {
            // Decode a few frames once, then park the decoder on the engraved side.
            if (player.Position < TimeSpan.FromMilliseconds(85) && priming.ElapsedMilliseconds < 1800) return;
            primeTimer.Stop();
            if (!active) Park();
        };
        player.MediaFailed += delegate(object sender, ExceptionEventArgs args)
        {
            Trace.WriteLine(args.ErrorException);
            HasFailed = true;
            primeTimer.Stop();
        };
        player.MediaEnded += delegate
        {
            if (!active) return;
            player.Position = TimeSpan.Zero;
            player.Play();
        };
    }

    internal void Prepare()
    {
        if (opening || disposed || HasFailed) return;
        opening = true;
        try
        {
            player.Open(new Uri(Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "dawn-turntable.mp4")));
        }
        catch (Exception e)
        {
            Trace.WriteLine(e);
            HasFailed = true;
        }
    }

    internal void Play()
    {
        if (disposed || HasFailed || active) return;
        active = true;
        Prepare();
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
        player.Close();
    }
}

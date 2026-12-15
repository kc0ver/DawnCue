using System;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.IO.Compression;
using System.Threading.Tasks;
using System.Windows.Media.Imaging;
using System.Windows.Threading;

internal sealed class TurntablePlayback : IDisposable
{
    private const int FramesPerSecond = 30;
    private const int FrameCount = 18 * FramesPerSecond;
    private const int BatchSize = 12;
    private readonly DispatcherTimer timer = new DispatcherTimer(DispatcherPriority.Render)
    {
        Interval = TimeSpan.FromMilliseconds(15),
    };
    private readonly Stopwatch clock = new Stopwatch();
    private bool? darkTheme;
    private bool active;
    private int clockOrigin;
    private int firstFrame;
    private int shownFrame;
    private BitmapSource[] frames;
    private Task<BitmapSource[]> pending;

    internal event Action<BitmapSource> FrameChanged;

    internal TurntablePlayback()
    {
        timer.Tick += delegate { Advance(); };
    }

    internal void Prepare(bool dark)
    {
        if (darkTheme == dark) return;
        darkTheme = dark;
        // The light and dark sequences use the same angles.
        Seek(active ? shownFrame % FrameCount : 0);
        if (active) timer.Start();
    }

    private void Seek(int frame)
    {
        clock.Reset();
        shownFrame = frame;
        // The card already shows a lossless image of frame zero.
        firstFrame = frame == 0 ? 1 : frame;
        frames = null;
        QueueFrames(firstFrame);
    }

    internal void Play()
    {
        if (pending == null || active) return;
        active = true;
        timer.Start();
    }

    internal void Reset()
    {
        if (!active) return;
        active = false;
        timer.Stop();
        Seek(0);
    }

    private void Advance()
    {
        int desired = clock.IsRunning
            ? clockOrigin + (int)(clock.ElapsedMilliseconds * FramesPerSecond / 1000)
            : (frames == null ? firstFrame : firstFrame + BatchSize);
        bool needsBatch = frames == null || desired >= firstFrame + BatchSize;
        if (needsBatch)
        {
            if (!pending.IsCompleted)
            {
                // Keep the current image and resume from the next frame when it is ready.
                clock.Reset();
                return;
            }
            if (frames != null) firstFrame += BatchSize;
            frames = pending.Result;
            if (frames == null)
            {
                timer.Stop();
                return;
            }
            QueueFrames(firstFrame + BatchSize);
            if (!clock.IsRunning || desired >= firstFrame + BatchSize)
            {
                clockOrigin = desired = firstFrame;
                clock.Restart();
            }
        }
        if (desired == shownFrame && !needsBatch) return;
        shownFrame = desired;
        if (FrameChanged != null) FrameChanged(frames[desired - firstFrame]);
    }

    private void QueueFrames(int start)
    {
        string name = darkTheme == true ? "dawn-turntable-dark.zip" : "dawn-turntable.zip";
        string path = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, name);
        pending = Task.Run(() => ReadFrames(path, start));
    }

    private static BitmapSource[] ReadFrames(string path, int start)
    {
        try
        {
            using (var file = File.OpenRead(path))
            using (var archive = new ZipArchive(file, ZipArchiveMode.Read))
            {
                var batch = new BitmapSource[BatchSize];
                for (int i = 0; i < batch.Length; i++)
                {
                    string name = ((start + i) % FrameCount).ToString("D3", CultureInfo.InvariantCulture) + ".jpg";
                    var entry = archive.GetEntry(name);
                    if (entry == null) throw new InvalidDataException("Missing turntable frame " + name);
                    using (var stream = entry.Open())
                    using (var encoded = new MemoryStream())
                    {
                        // The WPF decoder needs a seekable stream.
                        stream.CopyTo(encoded);
                        encoded.Position = 0;
                        var bitmap = new BitmapImage();
                        bitmap.BeginInit();
                        bitmap.CacheOption = BitmapCacheOption.OnLoad;
                        bitmap.StreamSource = encoded;
                        bitmap.EndInit();
                        bitmap.Freeze();
                        batch[i] = bitmap;
                    }
                }
                return batch;
            }
        }
        catch (Exception error)
        {
            Trace.WriteLine(error);
            return null;
        }
    }

    public void Dispose()
    {
        timer.Stop();
    }
}

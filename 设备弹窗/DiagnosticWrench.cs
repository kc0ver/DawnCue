using System.Windows;
using System.Windows.Controls;
using System.Windows.Media;
using System.Windows.Media.Effects;

internal static class DiagnosticWrench
{
    internal static Image Create()
    {
        var triangle = Geometry.Parse(
            "M 38.8,7 Q 43,0 47.2,7 L 80.4,63.8 Q 84.8,71.5 76,71.5 " +
            "L 10,71.5 Q 1.2,71.5 5.6,63.8 Z");
        var yellow = new LinearGradientBrush(Color.FromRgb(255, 229, 105), Color.FromRgb(255, 195, 32), 90);
        var silhouette = Geometry.Parse(
            "M 37.7,27.2 C 33.9,29.3 31.5,33.2 31.5,37.6 C 31.5,42.1 34,45.7 37.4,47.6 " +
            "Q 38.1,48 38.1,49 L 38.1,59.5 A 4.9,4.9 0 0 0 47.9,59.5 L 47.9,49 " +
            "Q 47.9,48 48.6,47.6 C 52,45.7 54.5,42.1 54.5,37.6 C 54.5,33.2 52.1,29.3 48.3,27.2 " +
            "L 48.3,34.8 L 43,38.8 L 37.7,34.8 Z " +
            "M 43,57.1 A 1.65,1.65 0 1 1 43,60.4 A 1.65,1.65 0 1 1 43,57.1 Z");
        var steel = new LinearGradientBrush(Color.FromRgb(75, 80, 86), Color.FromRgb(38, 41, 46), 90);

        var drawing = new DrawingGroup();
        using (var context = drawing.Open())
        {
            context.DrawRectangle(Brushes.Transparent, null, new Rect(0, 0, 86, 75));
            context.DrawGeometry(yellow, Pen(23, 23, 20, 4), triangle);
            context.DrawGeometry(steel, Pen(26, 29, 32, 1), silhouette);
            context.DrawGeometry(null, Pen(150, 156, 163, .85), Geometry.Parse(
                "M 35.7,30.4 C 33.8,32.4 32.8,34.9 32.8,37.6 C 32.8,41.8 35,45 38.1,46.5 " +
                "M 39.5,49.5 L 39.5,58.6"));
        }
        var image = new DrawingImage(drawing);
        image.Freeze();
        return new Image
        {
            Source = image,
            Width = 86,
            Height = 75,
            HorizontalAlignment = HorizontalAlignment.Center,
            VerticalAlignment = VerticalAlignment.Center,
            Margin = new Thickness(0, 0, 0, 7),
            IsHitTestVisible = false,
            Effect = new DropShadowEffect
            {
                Color = Color.FromRgb(17, 25, 36), Opacity = .46, BlurRadius = 7, ShadowDepth = 3, Direction = 270,
            },
        };
    }

    private static Pen Pen(byte red, byte green, byte blue, double thickness)
    {
        return new Pen(new SolidColorBrush(Color.FromRgb(red, green, blue)), thickness)
        {
            StartLineCap = PenLineCap.Round,
            EndLineCap = PenLineCap.Round,
        };
    }
}

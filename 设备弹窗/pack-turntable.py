from base64 import b64decode
from io import BytesIO
import json
import os
from pathlib import Path
import subprocess
import sys

from imageio_ffmpeg import get_ffmpeg_exe
import numpy as np
from PIL import Image, ImageDraw

root = Path(__file__).resolve().parent
output = Path(sys.argv[1]).resolve() if len(sys.argv) > 1 else root
output.mkdir(parents=True, exist_ok=True)
temporary = root / ".turntable-frames.json"
data = json.loads(temporary.read_text())
width, height, fps, frames = (data[key] for key in ("width", "height", "fps", "frames"))
assert len(frames) == 18 * fps
assert len(set(frames)) == len(frames)

# Match the card surfaces at the video edges.
def make_background(surface, halo, shadow):
    y, x = np.mgrid[0:height, 0:width]
    x = x / (width - 1)
    y = y / (height - 1)
    color = np.zeros((height, width, 3), dtype=np.float32) + surface
    for cx, cy, sx, sy, strength, tint in [
        (.5, .47, .44, .45, .81, halo),
        (.5, .93, .23, .076, .17, shadow),
    ]:
        radius = np.hypot((x-cx) / sx, (y-cy) / sy)
        weight = (np.clip(1-radius, 0, 1) ** 2 * strength)[..., None]
        color = color * (1-weight) + np.asarray(tint) * weight
    return Image.fromarray(np.rint(color).astype(np.uint8), "RGB").convert("RGBA")


codec = os.environ.get("DAWN_VIDEO_ENCODER", "libx264")
quality = ["-rate_control", "quality", "-quality", "95"] if codec == "h264_mf" else ["-preset", "medium", "-crf", "14"]
command = [
    get_ffmpeg_exe(), "-hide_banner", "-loglevel", "error", "-y",
    "-f", "rawvideo", "-pix_fmt", "rgb24", "-s:v", f"{width}x{height}",
    "-framerate", str(fps), "-i", "-", "-an", "-vf", "scale=out_color_matrix=bt709",
    "-c:v", codec, *quality, "-pix_fmt", "yuv420p",
    "-colorspace", "bt709", "-color_trc", "bt709", "-color_primaries", "bt709",
    "-movflags", "+faststart",
]


def encode(suffix, surface, halo, shadow):
    background = make_background(surface, halo, shadow)
    with subprocess.Popen(command + [str(output / f"dawn-turntable{suffix}.mp4")], stdin=subprocess.PIPE) as encoder:
        for i, frame in enumerate(frames):
            image = Image.open(BytesIO(b64decode(frame))).convert("RGBA")
            assert image.size == (width, height)
            box = image.getchannel("A").getbbox()
            assert box and 0 < box[0] < box[2] < width and 0 < box[1] < box[3] < height
            canvas = Image.alpha_composite(background, image).convert("RGB")
            if i == 0:
                canvas.save(output / f"dawn-turntable-poster{suffix}.png")
            encoder.stdin.write(canvas.tobytes())
        encoder.stdin.close()
        if encoder.wait() != 0:
            raise RuntimeError(f"H.264 encoding failed for {suffix or 'light'}")


encode("", [252, 253, 255], [227, 239, 246], [42, 58, 73])
encode("-dark", [28, 30, 36], [45, 54, 69], [4, 5, 8])
temporary.unlink()

icon = Image.new("RGBA", (64, 64))
d = ImageDraw.Draw(icon)
d.rounded_rectangle((2, 2, 62, 62), radius=15, fill="#244052")
d.rounded_rectangle((19, 10, 46, 54), radius=6, fill="#e2eef2")
d.line((19, 16, 45, 16), fill="#97adba", width=2)
for x in (25, 31, 37):
    for y in (31, 37, 43):
        d.ellipse((x, y, x + 3, y + 3), fill="#244052")
icon.save(root / "dawn-connect.ico", sizes=[(16, 16), (24, 24), (32, 32), (48, 48), (64, 64)])

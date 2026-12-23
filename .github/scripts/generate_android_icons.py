#!/usr/bin/env python3
"""Generate Capacitor 6 Android launcher resources from public/icon-512.png."""
from collections import deque
from pathlib import Path
import sys
from PIL import Image, ImageDraw

SOURCE = Path("public/icon-512.png")
BACKGROUND = (17, 16, 13)
DENSITIES = {"mdpi": 1, "hdpi": 1.5, "xhdpi": 2, "xxhdpi": 3, "xxxhdpi": 4}


def transparent_foreground(image: Image.Image) -> Image.Image:
    """Remove only the outside-connected flat background, preserving dark artwork."""
    result = image.convert("RGBA")
    pixels = result.load()
    width, height = result.size
    visited = bytearray(width * height)
    queue = deque()

    def enqueue(x: int, y: int) -> None:
        idx = y * width + x
        if not visited[idx]:
            visited[idx] = 1
            r, g, b, _ = pixels[x, y]
            if max(abs(r - BACKGROUND[0]), abs(g - BACKGROUND[1]), abs(b - BACKGROUND[2])) <= 2:
                queue.append((x, y))

    for x in range(width):
        enqueue(x, 0)
        enqueue(x, height - 1)
    for y in range(height):
        enqueue(0, y)
        enqueue(width - 1, y)

    while queue:
        x, y = queue.popleft()
        r, g, b, _ = pixels[x, y]
        if max(abs(r - BACKGROUND[0]), abs(g - BACKGROUND[1]), abs(b - BACKGROUND[2])) > 2:
            continue
        pixels[x, y] = (r, g, b, 0)
        for nx, ny in ((x - 1, y), (x + 1, y), (x, y - 1), (x, y + 1)):
            if 0 <= nx < width and 0 <= ny < height:
                idx = ny * width + nx
                if not visited[idx]:
                    visited[idx] = 1
                    queue.append((nx, ny))
    return result


def make_round_icon(image: Image.Image, size: int) -> Image.Image:
    square = image.resize((size, size), Image.Resampling.LANCZOS).convert("RGBA")
    mask = Image.new("L", (size, size), 0)
    ImageDraw.Draw(mask).ellipse((0, 0, size - 1, size - 1), fill=255)
    square.putalpha(mask)
    return square


def make_foreground(artwork: Image.Image, size: int) -> Image.Image:
    bbox = artwork.getbbox()
    if not bbox:
        raise RuntimeError("The launcher icon artwork is empty after background removal")
    artwork = artwork.crop(bbox)
    max_size = int(size * 0.66)
    artwork.thumbnail((max_size, max_size), Image.Resampling.LANCZOS)
    canvas = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    canvas.alpha_composite(artwork, ((size - artwork.width) // 2, (size - artwork.height) // 2))
    return canvas


if not SOURCE.exists():
    raise SystemExit(f"Missing source launcher icon: {SOURCE}")
source = Image.open(SOURCE).convert("RGBA")
if source.size != (512, 512):
    raise SystemExit(f"Expected a 512x512 icon, got {source.size}")
foreground_art = transparent_foreground(source)

target = Path(sys.argv[1] if len(sys.argv) > 1 else "android/app/src/main/res")
for density, scale in DENSITIES.items():
    folder = target / f"mipmap-{density}"
    folder.mkdir(parents=True, exist_ok=True)
    icon_size = round(48 * scale)
    adaptive_size = round(108 * scale)
    source.resize((icon_size, icon_size), Image.Resampling.LANCZOS).save(folder / "ic_launcher.png", optimize=True)
    make_round_icon(source, icon_size).save(folder / "ic_launcher_round.png", optimize=True)
    make_foreground(foreground_art, adaptive_size).save(folder / "ic_launcher_foreground.png", optimize=True)

adaptive = target / "mipmap-anydpi-v26"
adaptive.mkdir(parents=True, exist_ok=True)
adaptive_xml = """<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@color/ic_launcher_background"/>
    <foreground android:drawable="@mipmap/ic_launcher_foreground"/>
</adaptive-icon>
"""
(adaptive / "ic_launcher.xml").write_text(adaptive_xml, encoding="utf-8")
(adaptive / "ic_launcher_round.xml").write_text(adaptive_xml, encoding="utf-8")
values = target / "values"
values.mkdir(parents=True, exist_ok=True)
(values / "ic_launcher_background.xml").write_text(
    """<?xml version="1.0" encoding="utf-8"?>
<resources>
    <color name="ic_launcher_background">#11100D</color>
</resources>
""",
    encoding="utf-8",
)
print(f"Generated Samsont launcher resources in {target}")

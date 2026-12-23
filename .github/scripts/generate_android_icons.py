#!/usr/bin/env python3
"""Build all Samsont PWA and Capacitor 6 icons from the supplied panther mark."""
from collections import deque
from pathlib import Path
import argparse
from PIL import Image, ImageDraw

SOURCE = Path("public/brand-master.webp")
BACKGROUND = (18, 16, 12, 255)
BACKGROUND_TOLERANCE = 10
DENSITIES = {"mdpi": 1, "hdpi": 1.5, "xhdpi": 2, "xxhdpi": 3, "xxxhdpi": 4}


def load_master(size: int = 512) -> Image.Image:
    if not SOURCE.exists():
        raise SystemExit(f"Missing brand source image: {SOURCE}")
    image = Image.open(SOURCE).convert("RGB")
    if image.width != image.height:
        raise SystemExit(f"Brand source must be square, got {image.size}")
    return image.resize((size, size), Image.Resampling.LANCZOS).convert("RGBA")


def remove_connected_background(image: Image.Image) -> Image.Image:
    """Make only the outside-connected matte background transparent."""
    result = image.copy().convert("RGBA")
    pixels = result.load()
    width, height = result.size
    background = pixels[0, 0][:3]
    visited = bytearray(width * height)
    queue = deque()

    def visit(x: int, y: int) -> None:
        index = y * width + x
        if visited[index]:
            return
        visited[index] = 1
        red, green, blue, _ = pixels[x, y]
        if max(
            abs(red - background[0]),
            abs(green - background[1]),
            abs(blue - background[2]),
        ) <= BACKGROUND_TOLERANCE:
            pixels[x, y] = (red, green, blue, 0)
            queue.append((x, y))

    for x in range(width):
        visit(x, 0)
        visit(x, height - 1)
    for y in range(height):
        visit(0, y)
        visit(width - 1, y)

    while queue:
        x, y = queue.popleft()
        if x > 0:
            visit(x - 1, y)
        if x + 1 < width:
            visit(x + 1, y)
        if y > 0:
            visit(x, y - 1)
        if y + 1 < height:
            visit(x, y + 1)

    if result.getchannel("A").getbbox() is None:
        raise RuntimeError("The supplied logo became fully transparent")
    return result


def make_square_icon(size: int) -> Image.Image:
    master = load_master(size)
    canvas = Image.new("RGBA", (size, size), BACKGROUND)
    canvas.alpha_composite(master)
    return canvas


def make_maskable_icon(size: int) -> Image.Image:
    """Place the mark inside the central adaptive-icon safe area."""
    artwork = remove_connected_background(load_master(size))
    bbox = artwork.getchannel("A").getbbox()
    if bbox is None:
        raise RuntimeError("The maskable panther artwork is empty")
    artwork = artwork.crop(bbox)
    safe_size = int(size * 0.66)
    artwork.thumbnail((safe_size, safe_size), Image.Resampling.LANCZOS)
    canvas = Image.new("RGBA", (size, size), BACKGROUND)
    canvas.alpha_composite(artwork, ((size - artwork.width) // 2, (size - artwork.height) // 2))
    return canvas


def make_round_icon(image: Image.Image, size: int) -> Image.Image:
    icon = image.resize((size, size), Image.Resampling.LANCZOS).convert("RGBA")
    mask = Image.new("L", (size, size), 0)
    ImageDraw.Draw(mask).ellipse((0, 0, size - 1, size - 1), fill=255)
    icon.putalpha(mask)
    return icon


def make_adaptive_foreground(size: int) -> Image.Image:
    artwork = remove_connected_background(load_master(512))
    alpha_bbox = artwork.getchannel("A").getbbox()
    if alpha_bbox is None:
        raise RuntimeError("The transparent panther artwork is empty")
    artwork = artwork.crop(alpha_bbox)
    max_size = int(size * 0.66)
    artwork.thumbnail((max_size, max_size), Image.Resampling.LANCZOS)
    canvas = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    canvas.alpha_composite(artwork, ((size - artwork.width) // 2, (size - artwork.height) // 2))
    return canvas


def generate_pwa_icons() -> None:
    public = Path("public")
    transparent_logo = remove_connected_background(load_master(512))
    transparent_logo.save(public / "logo-transparent.png", optimize=True)
    make_square_icon(192).save(public / "icon-192.png", optimize=True)
    make_square_icon(512).save(public / "icon-512.png", optimize=True)
    make_maskable_icon(512).save(public / "icon-512-maskable.png", optimize=True)
    print("Generated transparent brand mark and regular/maskable PWA icons")


def generate_android_icons(target: Path) -> None:
    square = make_square_icon(512)
    for density, multiplier in DENSITIES.items():
        folder = target / f"mipmap-{density}"
        folder.mkdir(parents=True, exist_ok=True)
        legacy_size = round(48 * multiplier)
        adaptive_size = round(108 * multiplier)
        square.resize((legacy_size, legacy_size), Image.Resampling.LANCZOS).save(
            folder / "ic_launcher.png", optimize=True
        )
        make_round_icon(square, legacy_size).save(
            folder / "ic_launcher_round.png", optimize=True
        )
        make_adaptive_foreground(adaptive_size).save(
            folder / "ic_launcher_foreground.png", optimize=True
        )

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
    <color name="ic_launcher_background">#12100C</color>
</resources>
""",
        encoding="utf-8",
    )
    print(f"Generated Android launcher resources in {target}")


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--android-res", type=Path, help="Generate native Android mipmap resources")
    args = parser.parse_args()
    generate_pwa_icons()
    if args.android_res:
        generate_android_icons(args.android_res)


if __name__ == "__main__":
    main()

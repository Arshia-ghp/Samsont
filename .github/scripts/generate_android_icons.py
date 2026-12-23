#!/usr/bin/env python3
"""Generate PWA and Capacitor 6 Android icons from the canonical Samsont SVG."""
from pathlib import Path
import argparse
import io
from PIL import Image, ImageDraw
import cairosvg

SOURCE = Path("public/icon.svg")
BACKGROUND = (17, 16, 13, 255)
DENSITIES = {"mdpi": 1, "hdpi": 1.5, "xhdpi": 2, "xxhdpi": 3, "xxxhdpi": 4}


def render_source(size: int) -> Image.Image:
    png = cairosvg.svg2png(url=str(SOURCE), output_width=size, output_height=size)
    return Image.open(io.BytesIO(png)).convert("RGBA")


def make_square_icon(size: int) -> Image.Image:
    canvas = Image.new("RGBA", (size, size), BACKGROUND)
    canvas.alpha_composite(render_source(size))
    return canvas


def make_round_icon(source: Image.Image, size: int) -> Image.Image:
    icon = source.resize((size, size), Image.Resampling.LANCZOS).convert("RGBA")
    mask = Image.new("L", (size, size), 0)
    ImageDraw.Draw(mask).ellipse((0, 0, size - 1, size - 1), fill=255)
    icon.putalpha(mask)
    return icon


def make_adaptive_foreground(size: int) -> Image.Image:
    artwork = render_source(512)
    bbox = artwork.getbbox()
    if not bbox:
        raise RuntimeError("The SVG contains no visible artwork")
    artwork = artwork.crop(bbox)
    maximum = int(size * 0.66)
    artwork.thumbnail((maximum, maximum), Image.Resampling.LANCZOS)
    canvas = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    canvas.alpha_composite(artwork, ((size - artwork.width) // 2, (size - artwork.height) // 2))
    return canvas


def generate_pwa_icons() -> None:
    public = Path("public")
    make_square_icon(192).save(public / "icon-192.png", optimize=True)
    make_square_icon(512).save(public / "icon-512.png", optimize=True)
    print("Generated PWA icons (192px and 512px)")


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
    <color name="ic_launcher_background">#11100D</color>
</resources>
""",
        encoding="utf-8",
    )
    print(f"Generated Android launcher resources in {target}")


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--android-res", type=Path, help="Generate native Android mipmap resources")
    args = parser.parse_args()
    if not SOURCE.exists():
        raise SystemExit(f"Missing source icon: {SOURCE}")
    generate_pwa_icons()
    if args.android_res:
        generate_android_icons(args.android_res)


if __name__ == "__main__":
    main()

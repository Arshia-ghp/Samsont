#!/usr/bin/env python3
"""Generate Samsont's PWA and Android icons from the canonical user-selected mark."""
from pathlib import Path
import argparse
import base64
import io
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[2]
ENCODED_SOURCE_PARTS = ROOT / ".github/assets"
SOURCE = ROOT / "public/brand-master.webp"
PUBLIC = ROOT / "public"
BACKGROUND = (18, 16, 12, 255)
DENSITIES = {"mdpi": 1, "hdpi": 1.5, "xhdpi": 2, "xxhdpi": 3, "xxxhdpi": 4}


def materialize_source() -> None:
    """Decode the exact uploaded transparent artwork kept as a text-safe source."""
    parts = sorted(ENCODED_SOURCE_PARTS.glob("panther-[0-9][0-9].b64"))
    if len(parts) != 20:
        raise SystemExit(f"Expected 20 canonical panther logo segments, found {len(parts)}")
    expected_lengths = [1000] * 19 + [828]
    encoded_parts = []
    for index, part_path in enumerate(parts):
        segment = part_path.read_text(encoding="ascii").strip()
        if len(segment) != expected_lengths[index]:
            raise SystemExit(
                f"Invalid logo segment {part_path.name}: expected {expected_lengths[index]} characters, got {len(segment)}"
            )
        encoded_parts.append(segment)
    encoded = "".join(encoded_parts)
    if len(encoded) != 19828:
        raise SystemExit(f"Canonical panther source has unexpected Base64 length: {len(encoded)}")
    try:
        raw = base64.b64decode(encoded, validate=True)
        with Image.open(io.BytesIO(raw)) as image:
            image.verify()
        with Image.open(io.BytesIO(raw)) as image:
            if image.format != "WEBP" or image.size != (256, 256):
                raise ValueError(f"Expected a 256x256 WebP, got {image.format} {image.size}")
            rgba = image.convert("RGBA")
            alpha_extrema = rgba.getchannel("A").getextrema()
            if alpha_extrema[0] != 0 or alpha_extrema[1] == 0:
                raise ValueError("The uploaded panther logo must preserve transparency")
        SOURCE.parent.mkdir(parents=True, exist_ok=True)
        SOURCE.write_bytes(raw)
    except Exception as error:
        raise SystemExit(f"Could not decode the canonical panther logo: {error}") from error


def load_source(size: int = 512) -> Image.Image:
    if not SOURCE.is_file():
        materialize_source()
    with Image.open(SOURCE) as image:
        if image.mode != "RGBA":
            image = image.convert("RGBA")
        return image.resize((size, size), Image.Resampling.LANCZOS)


def make_square_icon(size: int) -> Image.Image:
    """Composite the transparent artwork over the app's matte-black launcher field."""
    canvas = Image.new("RGBA", (size, size), BACKGROUND)
    canvas.alpha_composite(load_source(size))
    return canvas


def make_maskable_icon(size: int) -> Image.Image:
    """Keep the full mark, including its shadow, inside the adaptive safe area."""
    artwork = load_source(size)
    bbox = artwork.getchannel("A").getbbox()
    if bbox is None:
        raise RuntimeError("The transparent brand mark has no visible pixels")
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
    artwork = load_source(512)
    bbox = artwork.getchannel("A").getbbox()
    if bbox is None:
        raise RuntimeError("The transparent adaptive icon artwork is empty")
    artwork = artwork.crop(bbox)
    maximum = int(size * 0.66)
    artwork.thumbnail((maximum, maximum), Image.Resampling.LANCZOS)
    canvas = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    canvas.alpha_composite(artwork, ((size - artwork.width) // 2, (size - artwork.height) // 2))
    return canvas


def generate_pwa_icons() -> None:
    PUBLIC.mkdir(parents=True, exist_ok=True)
    materialize_source()
    load_source(512).save(PUBLIC / "logo-transparent.png", optimize=True)
    make_square_icon(64).save(PUBLIC / "favicon.png", optimize=True)
    make_square_icon(192).save(PUBLIC / "icon-192.png", optimize=True)
    make_square_icon(512).save(PUBLIC / "icon-512.png", optimize=True)
    make_maskable_icon(512).save(PUBLIC / "icon-512-maskable.png", optimize=True)
    print("Generated Samsont transparent logo and 192px, 512px and maskable PWA icons.")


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
    print(f"Generated native Samsont launcher resources in {target}")


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--android-res", type=Path, help="Generate native Android mipmap resources")
    args = parser.parse_args()
    generate_pwa_icons()
    if args.android_res:
        generate_android_icons(args.android_res)


if __name__ == "__main__":
    main()

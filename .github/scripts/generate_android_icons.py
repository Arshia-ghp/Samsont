#!/usr/bin/env python3
"""Generate all Samsont brand assets from the transparent mark derived from public/."""
from pathlib import Path
import argparse
import math
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parents[2]
PUBLIC = ROOT / "public"
USER_LOGO = PUBLIC / "Gemini_Generated_Image_da163e783ce1beff.png"
SOURCE = PUBLIC / "brand-master.webp"
BACKGROUND = (18, 16, 12, 255)
DENSITIES = {"mdpi": 1, "hdpi": 1.5, "xhdpi": 2, "xxhdpi": 3, "xxxhdpi": 4}


def smoothstep(value: float, lower: float, upper: float) -> int:
    """Map a measured color difference to a soft 0..255 alpha value."""
    t = max(0.0, min(1.0, (value - lower) / (upper - lower)))
    return round((t * t * (3 - 2 * t)) * 255)


def estimate_background(image: Image.Image) -> tuple[int, int, int]:
    """Estimate the paper-like background from a narrow border around the source."""
    width, height = image.size
    border = max(8, round(min(width, height) * 0.035))
    step = max(1, min(width, height) // 256)
    pixels = image.load()
    samples = []
    for y in range(0, height, step):
        for x in range(0, width, step):
            if x < border or x >= width - border or y < border or y >= height - border:
                samples.append(pixels[x, y])
    if not samples:
        raise ValueError("Could not estimate the logo image background")
    return tuple(
        sorted(pixel[channel] for pixel in samples)[len(samples) // 2]
        for channel in range(3)
    )


def isolate_logo(source: Image.Image) -> Image.Image:
    """Remove the textured beige backdrop and retain the centered gold/teal mark."""
    rgb = source.convert("RGB")
    original_width, original_height = rgb.size

    # The artwork is deliberately centered; discard distant background noise before
    # segmentation while leaving a generous margin around the full emblem.
    rgb = rgb.crop((
        round(original_width * 0.15),
        round(original_height * 0.04),
        round(original_width * 0.85),
        round(original_height * 0.96),
    ))
    width, height = rgb.size
    background = estimate_background(rgb)
    rgb_pixels = rgb.load()
    hsv = rgb.convert("HSV")
    hsv_pixels = hsv.load()

    # Adapt the chroma cutoff to the paper texture measured at the crop border.
    border = max(4, round(min(width, height) * 0.035))
    step = max(1, min(width, height) // 256)
    border_saturation = []
    for y in range(0, height, step):
        for x in range(0, width, step):
            if x < border or x >= width - border or y < border or y >= height - border:
                border_saturation.append(hsv_pixels[x, y][1])
    border_saturation.sort()
    p95 = border_saturation[min(len(border_saturation) - 1, round((len(border_saturation) - 1) * 0.95))]
    saturation_cutoff = max(36, min(68, p95 + 18))

    alpha = Image.new("L", (width, height), 0)
    alpha_pixels = alpha.load()
    for y in range(height):
        for x in range(width):
            red, green, blue = rgb_pixels[x, y]
            saturation, value = hsv_pixels[x, y][1], hsv_pixels[x, y][2]
            distance = math.sqrt(
                (red - background[0]) ** 2
                + (green - background[1]) ** 2
                + (blue - background[2]) ** 2
            )

            # Saturated teal and gold form the main mask. Color distance is used only
            # to recover very bright metallic highlights, not ordinary paper texture.
            saturation_alpha = smoothstep(saturation, saturation_cutoff, saturation_cutoff + 38)
            highlight_alpha = smoothstep(distance, 100, 150) if value > 205 else 0
            opacity = max(saturation_alpha, highlight_alpha)

            # Remove low-chroma dark shadows and paper texture around the floating mark.
            if saturation < saturation_cutoff + 26 and value < 165:
                opacity = 0
            if distance < 38 and saturation < saturation_cutoff + 8:
                opacity = 0
            alpha_pixels[x, y] = 0 if opacity < 24 else opacity

    alpha = alpha.filter(ImageFilter.GaussianBlur(radius=0.38))
    visible = alpha.point(lambda value: 255 if value > 96 else 0)
    bounds = visible.getbbox()
    if bounds is None:
        raise ValueError("Background removal left no visible Samsont logo")

    artwork = rgb.convert("RGBA")
    artwork.putalpha(alpha)
    artwork = artwork.crop(bounds)

    side = max(artwork.width, artwork.height)
    padding = max(16, round(side * 0.10))
    canvas_side = side + padding * 2
    canvas = Image.new("RGBA", (canvas_side, canvas_side), (0, 0, 0, 0))
    canvas.alpha_composite(
        artwork,
        ((canvas_side - artwork.width) // 2, (canvas_side - artwork.height) // 2),
    )
    return canvas.resize((256, 256), Image.Resampling.LANCZOS)


def materialize_source() -> None:
    """Create the canonical transparent WebP from the logo placed in public/."""
    if not USER_LOGO.is_file():
        raise SystemExit(f"Missing Samsont logo source: {USER_LOGO}")
    try:
        with Image.open(USER_LOGO) as image:
            image.verify()
        with Image.open(USER_LOGO) as image:
            if image.width < 512 or image.height < 512:
                raise ValueError(f"Logo source is too small: {image.size}; at least 512x512 is required")
            canonical = isolate_logo(image)
        alpha = canonical.getchannel("A")
        if alpha.getbbox() is None or alpha.getextrema()[0] != 0 or alpha.getextrema()[1] == 0:
            raise ValueError("Processed logo must contain visible artwork and transparent outer pixels")
        for point in ((0, 0), (255, 0), (0, 255), (255, 255)):
            if alpha.getpixel(point) != 0:
                raise ValueError("Processed logo must have transparent outer corners")
        SOURCE.parent.mkdir(parents=True, exist_ok=True)
        canonical.save(SOURCE, format="WEBP", lossless=True, method=6)
        print(f"Prepared transparent brand source from {USER_LOGO.name}")
    except Exception as error:
        raise SystemExit(f"Could not prepare the Samsont logo: {error}") from error


def load_source(size: int = 512) -> Image.Image:
    if not SOURCE.is_file():
        materialize_source()
    with Image.open(SOURCE) as image:
        if image.mode != "RGBA":
            image = image.convert("RGBA")
        return image.resize((size, size), Image.Resampling.LANCZOS)


def make_square_icon(size: int) -> Image.Image:
    """Use the transparent symbol on the matte-black icon background."""
    canvas = Image.new("RGBA", (size, size), BACKGROUND)
    canvas.alpha_composite(load_source(size))
    return canvas


def make_maskable_icon(size: int) -> Image.Image:
    """Fit the complete mark into the central Android/PWA mask-safe area."""
    artwork = load_source(size)
    bbox = artwork.getchannel("A").getbbox()
    if bbox is None:
        raise RuntimeError("The transparent Samsont finance mark has no visible pixels")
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
        raise RuntimeError("The transparent adaptive finance mark is empty")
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
    print("Generated app logo, favicon and PWA icons from the public/ brand source.")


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
    print(f"Generated native Samsont finance launcher resources in {target}")


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--android-res", type=Path, help="Generate native Android mipmap resources")
    args = parser.parse_args()
    generate_pwa_icons()
    if args.android_res:
        generate_android_icons(args.android_res)


if __name__ == "__main__":
    main()

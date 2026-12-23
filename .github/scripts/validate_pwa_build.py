#!/usr/bin/env python3
"""Verify the generated PWA bundle is installable and its offline shell is complete."""
import json
import re
from pathlib import Path
from PIL import Image

DIST = Path("dist")
ASSET_ATTRIBUTE = re.compile(r'''(?:src|href)=["']([^"']+)["']''')
REQUIRED_ICONS = {
    "favicon.png": (64, 64, "any"),
    "icon-192.png": (192, 192, "any"),
    "icon-512.png": (512, 512, "any"),
    "icon-512-maskable.png": (512, 512, "maskable"),
}


def fail(message: str) -> None:
    raise SystemExit(f"PWA validation failed: {message}")


def main() -> None:
    if not DIST.is_dir():
        fail("dist/ does not exist; run npm run build first")

    manifest_path = DIST / "manifest.webmanifest"
    service_worker_path = DIST / "sw.js"
    index_path = DIST / "index.html"
    logo_path = DIST / "logo-transparent.png"

    for path in (manifest_path, service_worker_path, index_path, logo_path):
        if not path.is_file():
            fail(f"missing required file: {path}")

    try:
        manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as error:
        fail(f"manifest is not valid JSON: {error}")

    if manifest.get("display") != "standalone":
        fail("manifest display mode must be standalone")
    if manifest.get("dir") != "rtl" or manifest.get("lang") != "fa":
        fail("manifest must declare Persian RTL metadata")

    icons = manifest.get("icons")
    if not isinstance(icons, list):
        fail("manifest icons must be an array")

    by_name = {Path(item.get("src", "")).name: item for item in icons if isinstance(item, dict)}
    for name, (width, height, purpose) in REQUIRED_ICONS.items():
        entry = by_name.get(name)
        if entry is None:
            fail(f"manifest does not declare {name}")
        image_path = DIST / name
        if not image_path.is_file():
            fail(f"manifest icon is not present in dist/: {name}")
        try:
            with Image.open(image_path) as image:
                if image.size != (width, height):
                    fail(f"{name} must be {width}x{height}, got {image.size}")
                image.verify()
        except (OSError, RuntimeError) as error:
            fail(f"{name} is not a readable image: {error}")
        if entry.get("sizes") != f"{width}x{height}" or entry.get("type") != "image/png":
            fail(f"{name} has incorrect manifest metadata")
        declared_purpose = set(str(entry.get("purpose", "any")).split())
        if purpose not in declared_purpose:
            fail(f"{name} must declare purpose={purpose}")

    try:
        with Image.open(logo_path) as logo_check:
            logo_check.verify()
        with Image.open(logo_path) as logo:
            if logo.mode != "RGBA":
                fail("logo-transparent.png must preserve an alpha channel")
            alpha = logo.getchannel("A")
            if alpha.getbbox() is None or alpha.getextrema()[0] != 0:
                fail("logo-transparent.png must contain visible artwork and transparent outer pixels")
    except (OSError, RuntimeError) as error:
        fail(f"transparent app logo is invalid: {error}")

    index_html = index_path.read_text(encoding="utf-8")
    if "manifest.webmanifest" not in index_html or "favicon.png" not in index_html:
        fail("index.html must link the PWA manifest and the new PNG favicon")

    worker = service_worker_path.read_text(encoding="utf-8")
    for asset in ("logo-transparent.png", "favicon.png", "icon-192.png", "icon-512.png", "icon-512-maskable.png"):
        if asset not in worker:
            fail(f"service worker does not precache {asset}")

    bundled_assets = set(re.findall(r'BASE\+"(assets/[^"]+)"', worker))
    for match in ASSET_ATTRIBUTE.finditer(index_html):
        url = match.group(1).split("?", 1)[0]
        if url.startswith("./assets/") or url.startswith("assets/"):
            relative = url.removeprefix("./")
            if relative not in bundled_assets:
                fail(f"service worker does not precache the built bundle {relative}")
            if not (DIST / relative).is_file():
                fail(f"built application asset is missing: {relative}")

    if not re.search(r"const CACHE='samsont-shell-[0-9a-f]{12}';", worker):
        fail("service worker cache version is missing or was not generated from the build assets")

    print("PWA validation passed: manifest, current PNG icons, transparent logo, favicon and offline cache are present.")


if __name__ == "__main__":
    main()

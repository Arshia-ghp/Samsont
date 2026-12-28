#!/usr/bin/env python3
"""Inject Vite bundles and fingerprinted shell assets into the PWA precache list."""
import hashlib
import json
import re
from pathlib import Path

DIST = Path("dist")
INDEX = DIST / "index.html"
WORKER = DIST / "sw.js"
ASSET_ATTRIBUTE = re.compile(r'''(?:src|href)=["']([^"']+)["']''')
SHELL_ASSETS = (
    "manifest.webmanifest",
    "logo-transparent.png",
    "favicon.png",
    "icon-192.png",
    "icon-512.png",
    "icon-512-maskable.png",
)


def fail(message: str) -> None:
    raise SystemExit(f"PWA finalization failed: {message}")


def main() -> None:
    for path in (INDEX, WORKER):
        if not path.is_file():
            fail(f"missing build output: {path}")

    html = INDEX.read_text(encoding="utf-8")
    worker = WORKER.read_text(encoding="utf-8")

    bundled_assets = set()
    for match in ASSET_ATTRIBUTE.finditer(html):
        url = match.group(1).split("?", 1)[0]
        if url.startswith("./assets/") or url.startswith("assets/"):
            relative = url.removeprefix("./")
            if relative.startswith("../") or relative.startswith("/"):
                fail(f"unsafe bundled asset path: {url}")
            if not (DIST / relative).is_file():
                fail(f"index references a missing bundled asset: {relative}")
            bundled_assets.add(relative)

    assets = sorted(bundled_assets)
    if not assets:
        fail("no hashed JavaScript or CSS bundles were found in index.html")

    marker = "const BUILD_ASSETS=[];"
    if worker.count(marker) != 1:
        fail("service worker must contain exactly one BUILD_ASSETS placeholder")

    build_array = "const BUILD_ASSETS=[" + ",".join(
        "BASE+" + json.dumps(path, ensure_ascii=False) for path in assets
    ) + "];"
    worker = worker.replace(marker, build_array, 1)

    fingerprint_parts = []
    for relative in [*assets, *SHELL_ASSETS]:
        asset_path = DIST / relative
        if not asset_path.is_file():
            fail(f"required shell asset is missing: {relative}")
        digest = hashlib.sha256(asset_path.read_bytes()).hexdigest()
        fingerprint_parts.append(f"{relative}:{digest}")

    digest = hashlib.sha256("\n".join(sorted(fingerprint_parts)).encode("utf-8")).hexdigest()[:12]
    cache_line = re.compile(r"const CACHE='samsont-shell-[^']+';")
    worker, count = cache_line.subn(f"const CACHE='samsont-shell-{digest}';", worker, count=1)
    if count != 1:
        fail("service worker cache version marker is missing")

    WORKER.write_text(worker, encoding="utf-8")
    print("Finalized PWA precache and shell fingerprint:")
    for asset in assets:
        print(f" - {asset}")
    print("Fingerprint also includes manifest, app logo and all PWA icons.")
    print(f"Cache version: samsont-shell-{digest}")


if __name__ == "__main__":
    main()

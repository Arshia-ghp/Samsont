#!/usr/bin/env python3
"""Inject Vite's hashed JS/CSS bundles into the PWA precache list."""
import hashlib
import json
import re
from pathlib import Path

DIST = Path("dist")
INDEX = DIST / "index.html"
WORKER = DIST / "sw.js"
ASSET_ATTRIBUTE = re.compile(r'''(?:src|href)=["']([^"']+)["']''')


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

    digest_source = "\n".join(assets).encode("utf-8")
    digest = hashlib.sha256(digest_source).hexdigest()[:12]
    cache_line = re.compile(r"const CACHE='samsont-shell-[^']+';")
    worker, count = cache_line.subn(f"const CACHE='samsont-shell-{digest}';", worker, count=1)
    if count != 1:
        fail("service worker cache version marker is missing")

    WORKER.write_text(worker, encoding="utf-8")
    print("Finalized PWA precache:")
    for asset in assets:
        print(f" - {asset}")
    print(f"Cache version: samsont-shell-{digest}")


if __name__ == "__main__":
    main()

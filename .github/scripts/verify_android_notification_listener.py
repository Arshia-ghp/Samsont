#!/usr/bin/env python3
"""Verify the Blu notification listener declaration in generated and packaged Android manifests."""
from __future__ import annotations

import argparse
import re
import subprocess
import xml.etree.ElementTree as ET
from pathlib import Path

ANDROID_NS = "{http://schemas.android.com/apk/res/android}"
EXPECTED_APP_ID = "ir.samsont.finance"
EXPECTED_SERVICE = ".notifications.BluNotificationListenerService"
EXPECTED_SERVICE_FQCN = "ir.samsont.finance.notifications.BluNotificationListenerService"
EXPECTED_PERMISSION = "android.permission.BIND_NOTIFICATION_LISTENER_SERVICE"
EXPECTED_ACTION = "android.service.notification.NotificationListenerService"


def fail(message: str) -> None:
    raise SystemExit(f"Android notification-listener verification failed: {message}")


def verify_source_manifest(manifest_path: Path, gradle_path: Path) -> None:
    if not manifest_path.is_file():
        fail(f"manifest not found: {manifest_path}")
    if not gradle_path.is_file():
        fail(f"app Gradle file not found: {gradle_path}")

    gradle = gradle_path.read_text(encoding="utf-8")
    namespace_match = re.search(r"\bnamespace\s+['\"]([^'\"]+)['\"]", gradle)
    application_id_match = re.search(r"\bapplicationId\s+['\"]([^'\"]+)['\"]", gradle)
    if not namespace_match or namespace_match.group(1) != EXPECTED_APP_ID:
        fail("Android namespace does not match the listener's Java package ir.samsont.finance")
    if application_id_match and application_id_match.group(1) != EXPECTED_APP_ID:
        fail("Android applicationId does not match ir.samsont.finance")

    try:
        root = ET.parse(manifest_path).getroot()
    except ET.ParseError as error:
        fail(f"AndroidManifest.xml is not valid XML: {error}")

    app = root.find("application")
    if app is None:
        fail("manifest does not contain an application element")

    matches = [
        item for item in app.findall("service")
        if item.get(ANDROID_NS + "name") in {EXPECTED_SERVICE, EXPECTED_SERVICE_FQCN}
    ]
    if len(matches) != 1:
        fail(f"expected exactly one service declaration for {EXPECTED_SERVICE_FQCN}, found {len(matches)}")

    service = matches[0]
    if service.get(ANDROID_NS + "permission") != EXPECTED_PERMISSION:
        fail("listener service is missing android.permission.BIND_NOTIFICATION_LISTENER_SERVICE")
    if service.get(ANDROID_NS + "exported") != "true":
        fail("listener service must be exported so Android System can bind to it")
    if service.get(ANDROID_NS + "enabled", "true").lower() != "true":
        fail("listener service is disabled")

    actions = {
        action.get(ANDROID_NS + "name")
        for intent_filter in service.findall("intent-filter")
        for action in intent_filter.findall("action")
    }
    if EXPECTED_ACTION not in actions:
        fail("listener service is missing the NotificationListenerService intent-filter action")

    print("Source manifest OK: service, BIND permission, exported=true and intent action are present.")


def verify_packaged_apk(apk_path: Path, aapt_path: Path) -> None:
    if not apk_path.is_file():
        fail(f"APK not found: {apk_path}")
    if not aapt_path.is_file():
        fail(f"aapt not found: {aapt_path}")

    result = subprocess.run(
        [str(aapt_path), "dump", "xmltree", str(apk_path), "AndroidManifest.xml"],
        check=False,
        capture_output=True,
        text=True,
    )
    if result.returncode != 0:
        fail("aapt could not read the packaged APK manifest: " + result.stderr[-1200:])

    manifest_dump = result.stdout
    if EXPECTED_SERVICE_FQCN not in manifest_dump and EXPECTED_SERVICE not in manifest_dump:
        fail("packaged APK is missing the Blu notification listener service")
    for marker, description in (
        (EXPECTED_PERMISSION, "BIND_NOTIFICATION_LISTENER_SERVICE permission"),
        (EXPECTED_ACTION, "NotificationListenerService intent-filter action"),
    ):
        if marker not in manifest_dump:
            fail("packaged APK is missing " + description)

    print("Packaged APK manifest OK: service, BIND permission and intent action are present.")


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--manifest", type=Path, default=Path("android/app/src/main/AndroidManifest.xml"))
    parser.add_argument("--gradle", type=Path, default=Path("android/app/build.gradle"))
    parser.add_argument("--apk", type=Path)
    parser.add_argument("--aapt", type=Path)
    args = parser.parse_args()

    verify_source_manifest(args.manifest, args.gradle)
    if args.apk:
        if not args.aapt:
            fail("--aapt is required when verifying a packaged APK")
        verify_packaged_apk(args.apk, args.aapt)


if __name__ == "__main__":
    main()

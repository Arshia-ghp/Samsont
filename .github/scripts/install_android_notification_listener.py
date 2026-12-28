#!/usr/bin/env python3
"""Install Samsont's local Blu notification listener into a generated Capacitor Android project."""
from pathlib import Path
import re
import shutil
import sys

ROOT = Path(__file__).resolve().parents[2]
ANDROID = ROOT / "android"
SOURCE_ROOT = ROOT / "native" / "android" / "src" / "main" / "java" / "ir" / "samsont" / "finance"
TARGET_ROOT = ANDROID / "app" / "src" / "main" / "java" / "ir" / "samsont" / "finance"
SERVICE_DECLARATION = """    <service
            android:name="ir.samsont.finance.notifications.BluNotificationListenerService"
            android:label="سامسونت - دریافت اعلان بلو"
            android:permission="android.permission.BIND_NOTIFICATION_LISTENER_SERVICE"
            android:exported="true">
            <intent-filter>
                <action android:name="android.service.notification.NotificationListenerService" />
            </intent-filter>
        </service>
"""


def fail(message: str) -> None:
    raise SystemExit(f"Android Blu listener installation failed: {message}")


def install_sources() -> None:
    files = [
        SOURCE_ROOT / "BluNotificationStore.java",
        SOURCE_ROOT / "BluNotificationsPlugin.java",
        SOURCE_ROOT / "notifications" / "BluNotificationListenerService.java",
    ]
    for source in files:
        if not source.is_file():
            fail(f"missing tracked native source: {source.relative_to(ROOT)}")
        relative = source.relative_to(SOURCE_ROOT)
        target = TARGET_ROOT / relative
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(source, target)


def register_plugin() -> None:
    candidates = list((ANDROID / "app" / "src" / "main" / "java").rglob("MainActivity.java"))
    if len(candidates) != 1:
        fail(f"expected exactly one generated MainActivity.java, found {len(candidates)}")
    path = candidates[0]
    content = path.read_text(encoding="utf-8")
    if "package ir.samsont.finance;" not in content:
        fail(f"unexpected MainActivity package in {path}")
    if "import android.os.Bundle;" not in content:
        content = content.replace(
            "package ir.samsont.finance;",
            "package ir.samsont.finance;\n\nimport android.os.Bundle;",
            1,
        )
    if "import ir.samsont.finance.BluNotificationsPlugin;" not in content:
        content = content.replace(
            "import com.getcapacitor.BridgeActivity;",
            "import com.getcapacitor.BridgeActivity;\nimport ir.samsont.finance.BluNotificationsPlugin;",
            1,
        )
    if "registerPlugin(BluNotificationsPlugin.class)" not in content:
        pattern = r"(public\s+class\s+MainActivity\s+extends\s+BridgeActivity\s*\{)"
        replacement = (
            r"\1\n"
            "    @Override\n"
            "    protected void onCreate(Bundle savedInstanceState) {\n"
            "        registerPlugin(BluNotificationsPlugin.class);\n"
            "        super.onCreate(savedInstanceState);\n"
            "    }\n"
        )
        content, count = re.subn(pattern, replacement, content, count=1)
        if count != 1:
            fail("could not register BluNotificationsPlugin in MainActivity")
    path.write_text(content, encoding="utf-8")


def register_listener_service() -> None:
    manifest = ANDROID / "app" / "src" / "main" / "AndroidManifest.xml"
    if not manifest.is_file():
        fail("generated AndroidManifest.xml was not found")
    content = manifest.read_text(encoding="utf-8")
    marker = 'android:name=".notifications.BluNotificationListenerService"'
    if marker not in content:
        if content.count("</application>") != 1:
            fail("AndroidManifest.xml must contain exactly one </application> tag")
        content = content.replace("</application>", SERVICE_DECLARATION + "    </application>", 1)
        manifest.write_text(content, encoding="utf-8")


def main() -> None:
    if not ANDROID.is_dir():
        fail("android/ does not exist; run npx cap add android first")
    install_sources()
    register_plugin()
    register_listener_service()
    print("Installed the Blu-only notification listener and Capacitor bridge.")


if __name__ == "__main__":
    main()

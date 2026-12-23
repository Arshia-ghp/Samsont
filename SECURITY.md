# Release signing and key custody

## Permanent Android release key

The Android release workflow uses one permanent PKCS#12 keystore. Never commit this file, its Base64 representation, or its password to the repository.

- Keystore file: `Samsont-Release-Private.p12`
- Type: PKCS#12
- Alias: `samsont-release`
- Certificate SHA-256: `F9:D1:17:02:7B:7B:5A:B0:8A:42:42:BD:4D:9D:9D:D6:59:49:36:0E:82:39:1B:80:6E:64:C1:10:6E:03:CF:65`
- Validity: 23 December 2026 through 17 December 2051

Add these two repository secrets under **Settings → Secrets and variables → Actions**:

1. `SAMSONT_RELEASE_KEYSTORE_BASE64`: Base64-encoded bytes of `Samsont-Release-Private.p12`.
2. `SAMSONT_RELEASE_KEYSTORE_PASSWORD`: the keystore password supplied with the keystore file.

On Windows PowerShell, copy the Base64 value from the downloaded `Samsont-Release-Private.p12` without writing it into the repository:

```powershell
[Convert]::ToBase64String([IO.File]::ReadAllBytes("$HOME\Downloads\Samsont-Release-Private.p12")) | Set-Clipboard
```

Paste the clipboard value directly into the first GitHub Secret. Open the downloaded `Samsont-Release-Password.txt` locally and paste its contents into the second Secret. The alias is configured in the workflow; the key password is the same as the store password.

Keep at least two offline backups of the `.p12` file. Keep the password in a separate password manager or other secure location. Losing this key prevents future in-place Android updates signed with it.

The companion file `Samsont-Release-Password.txt` contains the keystore password. Keep it separate from the keystore itself. A SHA-256 checksum file is provided for integrity checks; the keystore file hash is `8ee7835882d69f2cf4f20d22c95d266074ec09e349a731a4341987f5334d8279`.

## Previously exposed debug key

A debug keystore was previously committed while the repository was public. The file has been removed from the current `main` branch, but older public commits may still contain it. Treat its certificate fingerprint `8C:2B:D0:71:8C:61:82:B7:77:9D:78:D3:7E:DD:71:EB:FE:07:D3:60:7C:69:29:C0:9B:5E:DA:10:6F:73:36:A8` as compromised. It must not be used for a public or production release.

The new private release key has certificate SHA-256 `F9:D1:17:02:7B:7B:5A:B0:8A:42:42:BD:4D:9D:9D:D6:59:49:36:0E:82:39:1B:80:6E:64:C1:10:6E:03:CF:65`. The previously generated `Samsont-Release.p12` is obsolete and must not be used. APKs signed with the old debug key cannot be updated in place by an APK signed with the new release key. Before moving a phone from an old debug APK to the first private release APK:

1. Export a JSON backup from the installed app.
2. Uninstall the old debug-signed APK.
3. Install the first private release APK.
4. Restore the JSON backup and verify the data.

After the first private release is installed, later APKs signed with this same private key can be installed as updates, provided the package ID remains `ir.samsont.finance` and the version code increases.

## Release procedure

- Update `package.json` version before a new public version.
- Create a Git tag that exactly matches the package version, for example `v0.1.1`.
- Push the tag. The `Samsont Android Release APK` workflow builds the signed APK, compares the APK certificate fingerprint with the keystore certificate, and attaches `Samsont.apk` plus its SHA-256 file to a GitHub Release.
- A manual workflow dispatch creates an Actions artifact without publishing a GitHub Release.

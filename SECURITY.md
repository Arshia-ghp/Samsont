# Release signing and key custody

## Permanent Android release key

The Android release workflow uses one permanent PKCS#12 keystore. Never commit this file, its Base64 representation, or its password to the repository.

- Keystore file: `Samsont-Release.p12`
- Type: PKCS#12
- Alias: `samsont-release`
- Certificate SHA-256: `70:68:ED:50:97:28:29:21:91:69:27:14:8C:4B:A7:84:FE:E0:EB:05:88:80:2C:08:78:5D:BD:F6:04:CE:73:FA`
- Validity: 23 December 2026 through 17 December 2051

Add these two repository secrets under **Settings → Secrets and variables → Actions**:

1. `SAMSONT_RELEASE_KEYSTORE_BASE64`: Base64-encoded bytes of `Samsont-Release.p12`.
2. `SAMSONT_RELEASE_KEYSTORE_PASSWORD`: the keystore password supplied with the keystore file.

On Windows PowerShell, copy the Base64 value without writing it into the repository:

```powershell
[Convert]::ToBase64String([IO.File]::ReadAllBytes("$HOME\Downloads\Samsont-Release.p12")) | Set-Clipboard
```

Paste the clipboard value directly into the first GitHub Secret. Enter the password in the second Secret. The alias is configured in the workflow; the key password is the same as the store password.

Keep at least two offline backups of the `.p12` file. Keep the password in a separate password manager or other secure location. Losing this key prevents future in-place Android updates signed with it.

## Previously exposed debug key

A debug keystore was previously committed while the repository was public. The file has been removed from the current `main` branch, but older public commits may still contain it. Treat its certificate fingerprint `8C:2B:D0:71:8C:61:82:B7:77:9D:78:D3:7E:DD:71:EB:FE:07:D3:60:7C:69:29:C0:9B:5E:DA:10:6F:73:36:A8` as compromised. It must not be used for a public or production release.

The new private release key has a different fingerprint (listed above). APKs signed with the old debug key cannot be updated in place by an APK signed with the new release key. Before moving a phone from an old debug APK to the first private release APK:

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

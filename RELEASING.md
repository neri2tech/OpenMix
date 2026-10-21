# OpenMix Release Guide

This document explains how to release a new version of OpenMix for Windows, macOS, and Linux.

---

## 1. Release Process Overview

OpenMix uses automated multi-platform builds via GitHub Actions (`.github/workflows/release.yml`).
When a version tag (e.g., `v0.1.0`) is pushed to GitHub, builds are run across Windows, macOS, and Linux runners, SHA256 checksums are generated, and all installers are uploaded to a draft GitHub Release.

---

## 2. Step-by-Step Release Instructions

### Step 1: Verify Local Tests and Type Checks
Before tagging, verify that the test suite and type check pass cleanly:
```bash
npm run typecheck
npm test
```

### Step 2: Bump the Version Number
Update the version in `package.json`:
```bash
npm version 0.1.0 --no-git-tag-version
```

### Step 3: Commit and Tag the Release
Commit the version bump, then create an annotated git tag matching `v*`:
```bash
git add package.json
git commit -m "chore: bump version to v0.1.0"
git tag -a v0.1.0 -m "Release v0.1.0"
```

### Step 4: Push the Commit and Tag
Push the branch and the new tag to GitHub:
```bash
git push origin main
git push origin v0.1.0
```

### Step 5: Monitor the GitHub Actions Build
1. Navigate to your GitHub repository -> **Actions** tab.
2. Select the **Release Build** workflow run triggered by your tag.
3. Wait for all matrix jobs (`windows-latest`, `macos-latest`, `ubuntu-latest`) to complete.

### Step 6: Review the Draft Release & Publish
1. Go to **Releases** on GitHub.
2. Find the newly created **Draft Release** for `v0.1.0`.
3. Verify that the following files are attached:
   * **Windows:** `OpenMix Setup 0.1.0.exe`, `OpenMix-0.1.0-win.zip`
   * **macOS:** `OpenMix-0.1.0.dmg`, `OpenMix-0.1.0-mac.zip`
   * **Linux:** `OpenMix-0.1.0.AppImage`, `openmix_0.1.0_amd64.deb`, `openmix-0.1.0.x86_64.rpm`
   * **Checksums:** `SHA256SUMS.txt`
4. Review the auto-generated changelog and click **Publish release**.

---

## 3. Code Signing Configuration (Optional)

If signing certificates are omitted from GitHub Secrets, the release workflow automatically produces unsigned binaries. To sign builds:

### Windows Code Signing
Set these repository secrets in GitHub (`Settings -> Secrets and variables -> Actions`):
* `WIN_CSC_LINK`: Base64-encoded `.pfx` code-signing certificate file.
* `WIN_CSC_KEY_PASSWORD`: Password for the `.pfx` certificate.

### Apple Code Signing & Notarization (macOS)
Set these repository secrets in GitHub:
* `CSC_LINK`: Base64-encoded Developer ID Application certificate (`.p12`).
* `CSC_KEY_PASSWORD`: Password for the `.p12` file.
* `APPLE_ID`: Apple developer account email.
* `APPLE_APP_SPECIFIC_PASSWORD`: App-specific password generated via appleid.apple.com.
* `APPLE_TEAM_ID`: 10-character Apple Developer Team ID.

---

## 4. Verifying Release Checksums

Users can verify their downloaded release artifacts against `SHA256SUMS.txt`:

* **Windows (PowerShell):**
  ```powershell
  Get-FileHash -Algorithm SHA256 "OpenMix Setup 0.1.0.exe"
  ```
* **macOS / Linux:**
  ```bash
  sha256sum -c SHA256SUMS.txt
  # or
  shasum -a 256 "OpenMix-0.1.0.dmg"
  ```

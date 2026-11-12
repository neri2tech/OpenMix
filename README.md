# OpenMix
<img width="1919" height="1015" alt="Screenshot_2026-11-12_21-18-46" src="https://github.com/user-attachments/assets/6b968789-25b4-42e5-80cb-95531189eb66" />

An open-source, multi-platform live video production switcher and broadcast mixer. Built as an open-architecture desktop application powered by Electron, TypeScript, React, WebGL2, and FFmpeg.

OpenMix delivers live video switching (Preview/Program workflow), multi-camera capture, graphic overlays, multi-channel live streaming, recording, title design, audio mixing, and remote web control on port 8088.

---

## 📦 Downloads & Releases

Installers and packages for each platform are published with every release:

| Platform | Format | Description | File Name |
| :--- | :--- | :--- | :--- |
| **Windows** | Portable (.zip) | Standalone portable archive (extract and run `OpenMix.exe`) | [`OpenMix-0.1.0-win.zip`](https://github.com/neri2tech/OpenMix/releases/download/v0.1.0/OpenMix-0.1.0-win.zip) |
| **Windows** | NSIS Installer (.exe) | Full Windows installer with desktop & start menu shortcuts | [`OpenMix Setup 0.1.0.exe`](https://github.com/neri2tech/OpenMix/releases/download/v0.1.0/OpenMix%20Setup%200.1.0.exe) |
| **macOS** | DMG Installer | Universal binary for Apple Silicon (M1/M2/M3/M4) and Intel Macs | [`OpenMix-0.1.0.dmg`](https://github.com/neri2tech/OpenMix/releases/download/v0.1.0/OpenMix-0.1.0.dmg) |
| **macOS** | ZIP Archive | Standalone app bundle (.zip) | [`OpenMix-0.1.0-mac.zip`](https://github.com/neri2tech/OpenMix/releases/download/v0.1.0/OpenMix-0.1.0-mac.zip) |
| **Linux** | AppImage | Standalone universal Linux binary (executable directly) | [`OpenMix-0.1.0.AppImage`](https://github.com/neri2tech/OpenMix/releases/download/v0.1.0/OpenMix-0.1.0.AppImage) |
| **Linux** | DEB (.deb) | Debian / Ubuntu / Mint package | [`openmix_0.1.0_amd64.deb`](https://github.com/neri2tech/OpenMix/releases/download/v0.1.0/openmix_0.1.0_amd64.deb) |
| **Linux** | RPM (.rpm) | Fedora / RHEL / openSUSE package | [`openmix-0.1.0.x86_64.rpm`](https://github.com/neri2tech/OpenMix/releases/download/v0.1.0/openmix-0.1.0.x86_64.rpm) |
| **Checksums** | SHA-256 | Cryptographic integrity verification file | [`SHA256SUMS.txt`](https://github.com/neri2tech/OpenMix/releases/download/v0.1.0/SHA256SUMS.txt) |

### Verify Your Download
Every release includes a `SHA256SUMS.txt` file containing the cryptographic checksums of all release packages. Verify your download with:

* **Windows (PowerShell):**
  ```powershell
  Get-FileHash -Algorithm SHA256 "OpenMix Setup 0.1.0.exe"
  ```
* **macOS / Linux:**
  ```bash
  sha256sum -c SHA256SUMS.txt
  # or
  shasum -a 256 OpenMix-0.1.0.dmg
  ```

---

## 🌟 Key Features

### 1. Dual Monitor Broadcast Switcher
- **Preview (PVW) & Program (PGM):** 16:9 broadcast monitors with live tally indicators (Orange for Preview, Green for Program).
- **GPU-Accelerated Transitions:** Hardware-accelerated WebGL transitions including Cut, Fade, Zoom, Wipe, Slide, Fly, CrossZoom, FlyRotate, Cube, VerticalWipe, VerticalSlide, and Merge.
- **T-Bar & Auto Transition:** Tactile crossfader slider with configurable duration (ms).
- **Fade to Black (FTB):** Programmable smooth blackout with safety lock.

### 2. Multi-Channel Live Streaming
- **5 Simultaneous Independent Destinations:** Stream to YouTube Live, Facebook Live, Twitch, Kick, Vimeo, or custom RTMP/SRT endpoints concurrently.
- **Hardware Encoder Auto-Detection:** Automatically detects NVIDIA NVENC, Intel QuickSync, Apple VideoToolbox (macOS), VAAPI (Linux), AMD AMF, or falls back to software `libx264` (veryfast/ultrafast).
- **Low-End PC Mode:** Adaptive 720p30 profile, reduced preview thumbnail frame rate (5–10 FPS), and idle background input pausing to guarantee smooth 60 FPS switching on resource-constrained hardware.

### 3. Dual-Channel Broadcast Recording
- **Master Program & Clean ISO Feed:** Parallel recording of Master Program and Clean Feed without overlays.
- **Multi-Recorder:** Isolated camera capture across selected inputs with dedicated audio extraction.
- **Container Support:** MP4 (with fragmented recovery options), MKV, MOV, TS, WebM, AVI, and uncompressed broadcast WAV masters.
- **Ransomware Protection Safeguard:** Probes destination directory writability and redirects to user storage if Windows Controlled Folder Access blocks writes.

### 4. Overlays & Graphic Layers
- **Independent Overlay Channels:** Multi-tier stacking of lower-thirds, scoreboards, corner bugs, tickers, and graphics.
- **Animated In/Out Transitions:** Configurable entrance and exit animations per overlay with auto-off duration timers.

### 5. Title Designer & Scripture Engine
- **Title Designer:** Visual designer for lower-thirds, headline banners, tickers, scoreboards, and customizable font styling.
- **Integrated Scripture Engine:** Instant search and display of Bible verses across multiple translations.
- **Data Sources Binding:** Live title data binding from JSON, CSV, and text feeds.

### 6. Audio Mixer Dock & Routing
- **Multi-Bus Architecture:** Master Bus, Auxiliary Bus A, Auxiliary Bus B, and Headphones / Cue monitoring.
- **Audio Follow Video (AFV):** Dynamic AFV routing automatically manages on-air microphone and video audio.
- **DSP Processing:** Integrated 3-band Equalizer, Dynamics Compressor, Gain faders, and stereo pan controls.

### 7. MultiView & Fullscreen Projector Outputs
- **Multi-Monitor Fullscreen:** Assign Program, Preview, Clean Feed, or direct camera inputs to external monitors and projectors.
- **MultiView Composite Grid:** Live multi-camera multiview matrix with tally borders.

### 8. Remote Web Controller (Port 8088)
- Built-in HTTP and WebSocket server for wireless remote switching from mobile phones, tablets, and laptops on the local network.

### 9. Media Playback Pipeline
- Native and converted playback of all common media formats (MP4, MKV, MOV, AVI, TS, WebM, WMV, MP3, WAV, AAC, FLAC).
- Silent-audio repair: non-playable audio tracks are automatically detected and transcoded so video never plays silently.
- Graceful error handling: unreadable media surfaces clear in-app error cards with a 1-click **Relink File...** button without crashing the switcher.

---

## 🛠️ Technology Stack

- **Runtime:** Electron, Node.js, Chromium
- **UI & State:** React 19, TypeScript, Vite
- **Graphics Engine:** WebGL2 custom fragment and vertex shader pipeline
- **Media Engine:** FFmpeg & Hardware Encoders (NVENC, QuickSync, VideoToolbox, VAAPI, AMF)
- **Testing:** Vitest (458 passing unit and integration tests)

---

## 🚀 Getting Started

### Prerequisites
* **Node.js** (v20+ recommended)
* **FFmpeg** on system `PATH` (or set `OPENMIX_FFMPEG` to the executable path)

### Installation
```bash
git clone https://github.com/your-username/openmix.git
cd openmix
npm install
```

### Running Tests & Type Checking
```bash
npm run typecheck
npm test
```

### Build & Launch
```bash
# Build main, preload, and renderer
npm run build:all

# Launch application
npm run launch

# On Windows, you can also run:
run.bat
```

---

## 📄 License & Contributing

* **License:** [GNU General Public License v3.0 (GPL-3.0)](LICENSE)
* **Third-Party Licenses:** See [THIRD_PARTY_LICENSES.md](THIRD_PARTY_LICENSES.md)
* **Contributing:** See [CONTRIBUTING.md](CONTRIBUTING.md) and [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md)
* **Release Instructions:** See [RELEASING.md](RELEASING.md)

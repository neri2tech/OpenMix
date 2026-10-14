# OpenMix

An advanced, from-scratch Windows live video production switcher & broadcast mixer inspired by the workflow of **vMix 29**. Built as an open-architecture desktop application powered by Electron, TypeScript, React, WebGL2, and FFmpeg.

OpenMix delivers professional live video switching, multi-camera capture, graphic overlays, multi-channel live streaming, dual-channel recording, title design, and remote web control without requiring proprietary software licenses or external hardware switchers.

---

## 🌟 Key Features & Architecture

### 1. Dual Monitor Broadcast Switcher
- **Preview (PVW) & Program (PGM):** Full 16:9 broadcast monitors with live tally borders (Green for Preview, Red for Program).
- **Smooth Transitions:** Hardware-accelerated WebGL transitions including Cut, Fade, Zoom, Wipe, Slide, Fly, CrossZoom, FlyRotate, Cube, CubeZoom, VerticalWipe, VerticalSlide, and Merge.
- **Manual T-Bar & Auto Transition:** Intuitive T-bar slider for manual transition control with configurable transition duration (ms).
- **Quick Take & Fade to Black (FTB):** Smooth programmable fade-to-black with safety lockout.

### 2. Multi-Channel Live Streaming (Channels 1–5)
- **5 Simultaneous Independent Destinations:** Stream to YouTube Live, Facebook Live, Twitch, Kick, TikTok, Vimeo, or Custom RTMP/SRTs concurrently.
- **Per-Channel & Bulk Controls:** `Start All` / `Stop All` or individual `Start 1` through `Start 5` activation.
- **Hardware Acceleration:** Native GPU acceleration with NVIDIA NVENC (`h264_nvenc`, `hevc_nvenc`), Intel QuickSync (`h264_qsv`), AMD AMF (`h264_amf`), or optimized software `libx264`.
- **Pre-configured Quality Presets:** Optimized profiles for 4K UHD, 1080p60, 720p60, vertical 9:16 mobile streams (Reels/TikTok), and custom bitrates.

### 3. Dual-Channel Broadcast Recording Setup
- **Channels 1 & 2:** Dual independent recorders (e.g. Master Program on Ch 1, Clean Feed without overlays or Output 2 on Ch 2).
- **Comprehensive Container Matrix:**
  - **MP4:** Universal H.264 / AAC with optional fault-tolerant fragmented recording (`+frag_keyframe+empty_moov+default_base_moof`).
  - **MKV:** Matroska container resilient against power loss or unexpected crashes.
  - **MOV:** Apple ProRes or H.264 with uncompressed PCM audio for non-linear editing.
  - **TS:** Broadcast MPEG Transport Stream.
  - **WebM:** VP9 video with Opus audio.
  - **AVI / vMix AVI:** Intraframe AVI with uncompressed PCM audio (`pcm_s16le`).
  - **WMV / WMV Streaming:** Windows Media Video (`wmv2` + `wmav2`).
  - **WAV File Record:** Broadcast 48 kHz uncompressed WAV audio master recording.
- **Ransomware Protection Safeguard:** Automatic writability probing that bypasses Windows Controlled Folder Access lockouts, safely defaulting to `C:\OpenMix\Recordings`.

### 4. Overlays Engine (Channels 1–10)
- **10 Independent Overlay Channels:** Stack lower-thirds, scoreboards, corner bugs, tickers, and graphics simultaneously.
- **Animated In/Out Transitions:** Configurable entrance and exit animations per overlay (Fade, Zoom, Wipe, Slide, Fly, Cut).
- **Auto-Off Timers & Custom Geometries:** Position, crop, and scale overlays with exact pixel and percentage precision.

### 5. GT Title Designer & Scripture Engine
- **Title Designer:** Rich lower-thirds, tickers, news alerts, scoreboard templates, and custom font styling.
- **Integrated Bible / Scripture Engine:** Search and display scripture verses instantly with multi-translation support.
- **Data Sources Binding:** Live title data bindings from JSON, CSV, and text feeds.

### 6. Audio Mixer Dock & Routing
- **Multi-Bus Architecture:** Master Bus, Auxiliary Bus A, Auxiliary Bus B, and Headphones / Cue monitor.
- **Audio Follow Video (AFV):** Dynamic AFV routing unmutes sources when taken on Program and mutes them when off air.
- **DSP Processing:** Integrated 3-band Equalizer, Dynamics Compressor, Gain faders, and stereo pan controls.

### 7. MultiView & Fullscreen Projector Outputs
- **Multi-Monitor Fullscreen:** Assign Program, Preview, Clean Feed, or direct camera inputs to external monitors and projectors via WebRTC loopback.
- **MultiView Composite Grid:** Live multi-camera multiview matrix with tally status.

### 8. Remote Web Controller
- Built-in HTTP and WebSocket server for wireless remote switching from mobile phones, tablets, and laptops on the local network.

---

## 🛠️ Technology Stack

- **Runtime:** Electron 44, Node 20, Chromium 152
- **UI & State:** React 19, TypeScript 5.9, Vite 7
- **Graphics Engine:** WebGL2 custom fragment and vertex shader pipeline
- **Media Engine:** FFmpeg Static / Native GPU Hardware Encoders
- **Testing:** Vitest (356 passing unit tests)

---

## 🚀 Getting Started

### Prerequisites

1. **Windows 10 / 11** (64-bit).
2. **Node.js** (v20+ recommended).
3. **FFmpeg**:
   ```powershell
   winget install Gyan.FFmpeg
   ```
   *Or ensure `ffmpeg.exe` is available on your system `PATH`.*

### Installation

Clone the repository and install dependencies:
```powershell
git clone https://github.com/neri2tech/OpenMix.git
cd OpenMix
npm install
```

### Development Mode

Run the app with live hot reloading:
```powershell
npm run dev
```

### Running Tests & Type Checking

```powershell
# Run unit tests
npm test

# Run full TypeScript validation
npm run typecheck
```

### Production Build

Compile the main process, preload bridge, and renderer bundles:
```powershell
npm run build:all
```

Launch the production build:
```powershell
npm run launch
```

---

## ⌨️ Default Keyboard Shortcuts

| Shortcut | Action |
| --- | --- |
| `Space` | Cut Preview to Program |
| `Enter` | Auto Transition (Fade / configured effect) |
| `F1` - `F8` | Select Input 1 to 8 to Preview Bus |
| `1` - `9`, `0` | Toggle Overlay Channels 1 to 10 |
| `F11` | Toggle Fullscreen External Display |
| `F12` | Fade to Black (FTB) |
| `Ctrl + R` | Start / Stop Master Recording |
| `Ctrl + S` | Start / Stop All Streaming Destinations |
| `Ctrl + M` | Toggle Master Audio Mute |

---

## 📁 Project Structure

```
openmix/
├── src/
│   ├── main/             # Electron main process, FFmpeg management, IPC handlers, Web Controller server
│   ├── preload/          # Context bridge, secure Electron IPC API
│   ├── shared/           # Shared TypeScript interfaces, types, categories, project files
│   ├── engine/           # Switcher, scene composition, audio engine, geometry, scripture, shortcuts
│   └── renderer/         # React 19 UI: monitors, bottom bar, input cards, modals, audio dock, GT designer
├── tools/                # Smoke tests, build stamp generators, app icons
├── electron.vite.config.cjs
├── vite.renderer.config.cjs
└── package.json
```

---

## 📄 License

MIT License. Designed and built for live broadcast creators.

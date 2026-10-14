# vMix Architecture & User Guide Specification Analysis

**Source Document**: *vMix User Guide* (StudioCoast Pty Ltd, 302 pages)  
**Target System**: OpenMix Live Broadcast Production Suite

---

## 1. Executive Summary & Production Philosophy

The vMix Live Production platform is engineered around a real-time, low-latency, hardware-accelerated video mixing paradigm. Its operational workflow bridges traditional broadcast vision mixers (such as Grass Valley, Sony, and Blackmagic ATEM) with modern software-defined streaming and IP video production.

Key architectural pillars of vMix:
1. **Deterministic Preview / Program Bus Architecture**:
   - Left monitor: **Preview** with Orange status header (cued source).
   - Right monitor: **Program / Output** with Green status header (on-air source).
   - Central control column: Cut, Quick Play, transition buttons, T-Bar fader, FTB (Fade to Black), and dual Production Clocks.
2. **Category & Input Channel Organization**:
   - Color-coded Category Tabs (Red, Green, Orange, Purple, Aqua, Blue + up to 16 custom categories) organize dense multi-input productions.
   - Comprehensive multi-row input cards displaying real-time live preview, audio meters, quick overlay toggles (1..8), Loop, Audio Follow, and cog settings.
3. **Comprehensive Ingest Subsystems**:
   - Local capture: Video files, cameras, desktop capture, solid color/test patterns, PowerPoint, audio files, titles/GT graphics.
   - Network/IP video: NDI, SRT (Caller/Listener/Rendezvous), RTSP/RTMP, Web Browser CEF, Zoom, vMix Call remote guests.
4. **Input Processing Pipeline**:
   - Resolution-independent 2D/3D positioning, pan, tilt, zoom, and crop.
   - Broadcast color correction: 3-way Lift/Gamma/Gain color wheels and RGB channel bars.
   - Multi-layer compositing: 10 foreground layers + 1 background layer with layer border, crop, and Z-index reordering.
   - Chroma keying with auto color pick, spill suppression, and anti-aliasing.
   - Automated event triggers (OnTransitionIn, OnTransitionOut, OnCompletion, OnPlaybackTime).
5. **Integrated Broadcast DSP Audio Engine**:
   - Master bus, Headphones monitoring with independent solo AFL/PFL.
   - 7 auxiliary mixes (Buses A through G) supporting mix-minus for remote guests.
   - 16x16 audio routing matrix and channel faders.
   - 3-band / 10-band EQ, compressor, and noise gate.
6. **Delivery & Master Output**:
   - Multi-destination live streaming (up to 5 simultaneous CDN profiles with independent bitrates).
   - Multi-format master recording (MP4, MKV, AVI, FFMPEG, WAV audio record, and MultiCorder multi-channel ISO recording).
   - Fullscreen outputs 1 & 2 for secondary monitors/projectors with customizable MultiView layouts.
   - Wireless Web Controller, Smartphone Web Tally, and hardware Arduino GPIO tally integration.

---

## 2. Interface Hierarchy & Workspace Layout (PDF pp. 11–36)

```
┌──────────────────────────────────────────────────────────────────────────────────────────────────┐
│ TOP BAR: Preset [New, Open, Save, Save As, Last] | Fullscreen | Pause Inputs | Basic/Adv | Settings │
├─────────────────────────────────────────────────┬──────┬─────────────────────────────────────────┤
│ PREVIEW MONITOR (Orange Title Bar)             │ T-   │ PROGRAM / OUTPUT MONITOR (Green Title)  │
│ [Input Name / Number / Resolution / Safe Areas] │ BAR  │ [Input Name / Number / Resolution / Rec]│
│                                                 │ &    │                                         │
│ 16:9 Canvas                                     │ TRANS│ 16:9 Canvas                             │
│                                                 │      │                                         │
│ Video scrub bar / Play / Pause / Audio Monitor  │      │ Video scrub bar / Play / Pause / Audio  │
├─────────────────────────────────────────────────┴──────┴─────────────────────────────────────────┤
│ CATEGORIES: [All] [Red] [Green] [Orange] [Purple] [Aqua] [Blue] [Custom...] [🔍 Search Inputs]   │
├────────────────────────────────────────────────────────────────────────┬─────────────────────────┤
│ INPUT CARDS GRID (Multi-row, drag-to-reorder)                          │ DOCKED AUDIO MIXER      │
│ [Card 1: Cam 1] [Card 2: Title] [Card 3: Split MV] [Card 4: Video]...  │ Master / Bus A / Bus B  │
│ - Preview thumbnail canvas & live LED meter                            │ dB Peak meters          │
│ - Quick buttons: [1] [2] [3] [4] [Cut] [Loop] [Audio] [⚙]              │ Faders, Mute, Solo      │
├────────────────────────────────────────────────────────────────────────┴─────────────────────────┤
│ FOOTER BAR: [Add Input] [Record ⚙] [External ⚙] [Stream ⚙] [MultiCorder ⚙] [Playlist] [Overlay]│
│ Real-time Performance Telemetry: 1080p59.94 | Render: 1ms | GPU: 12% | CPU: 8% | Total: 14%     │
└──────────────────────────────────────────────────────────────────────────────────────────────────┘
```

---

## 3. Input Types & Configuration Specifications (PDF pp. 56–82)

| Input Kind | PDF Reference | Description & Required Capabilities |
| :--- | :--- | :--- |
| **Video** | pp. 57–58 | Playback of MP4, MOV, MKV, AVI; scrub bar, mark in/out, loop, auto-restart. |
| **Camera** | pp. 62–63 | Direct capture card / webcam ingest (getUserMedia / WebRTC / DeckLink). |
| **NDI / Desktop** | pp. 63–66 | Network Device Interface video streams and local screen/window capture. |
| **Stream / SRT**| pp. 66–69 | SRT Caller/Listener/Rendezvous and RTSP IP camera streams. |
| **List (Playlist)**| pp. 59–61 | Sequential media queue with Auto Next, Shuffle, Loop, and item timecode. |
| **Title / GT** | pp. 72–74 | Broadcast titles with live text, XML/CSV data mapping, countdown timer. |
| **MultiView / Layers**| pp. 93–97 | 10 foreground layers + 1 background layer; split-screen, PiP, Z-ordering. |
| **Colour / Bars** | p. 72 | Solid colors, SMPTE 75% color bars, and crosshair test patterns. |
| **Audio** | p. 72 | Audio files (WAV, MP3) and live microphone inputs with dedicated DSP. |
| **Web Browser** | pp. 76–77 | HTML5 webpage render via Chromium with transparency and interactive control. |
| **vMix Call** | pp. 206–213 | WebRTC remote guest interviews with automatic mix-minus return audio. |
| **Mix (Mini-Mixer)**| pp. 77–80 | Secondary sub-mixer with independent preview, program, and cut/fade buttons. |

---

## 4. Input Settings Specification (PDF pp. 83–101)

Every input provides a comprehensive modal settings window containing:
1. **General**: Name, Mouse Click action, GO action, aspect ratio, deinterlace, flatten layers, audio follow.
2. **Colour Adjust**: Black stretch, white stretch, R/G/B gain, alpha transparency, saturation, premultiplied alpha.
3. **Colour Key / Chroma**: Key color picker, tolerance, softness, chroma key filter, spill suppression, luma key.
4. **Colour Correction**: Segmented 3-way Lift/Gamma/Gain color wheels and RGB channel faders, Basic Auto Correct.
5. **Position & Transform**: Zoom, Pan X/Y, Rotate, Crop X1/X2/Y1/Y2, Aspect Fit (`cover`/`contain`/`stretch`), Layer Border (enable, thickness, radius, color).
6. **MultiView / Layers**: 10 layers, Z-order swap (▲/▼), enable checkboxes, per-layer fit, layout Import/Export.
7. **Triggers**: OnTransitionIn, OnTransitionOut, OnCompletion, OnPlaybackTime automated macro triggers.
8. **Tally Lights**: Tally number (1..16), live status pill, smartphone Web Tally URL, Arduino pin mapping.
9. **Virtual PTZ**: Digital zoom, pan, tilt, presets (1..4).
10. **Advanced**: Video buffer delay (frames and ms), deinterlacing modes (None, Blend, Discard, Bob), sharpening.
11. **Copy From...**: Selective copy of Triggers, MultiView, Colour, and Position from any input in the session.

---

## 5. Audio Architecture (PDF pp. 102–121)

vMix uses a multi-bus audio architecture:
- **Master Bus (M)**: Primary on-air mix sent to Recording, Streaming, and External output.
- **Headphones**: PFL (Pre-Fader Listen) or AFL (After-Fader Listen) with independent volume control.
- **Auxiliary Buses (A through G)**: Up to 7 independent stereo sub-mixes.
- **Mix-Minus**: Automatic subtraction of a remote guest's own microphone from their return audio.
- **DSP Chain**: Pre/Post peak level meters in dBFS, 16x16 routing matrix, EQ, compressor, and noise gate.

---

## 6. Remote Control & Integrations (PDF pp. 164–170, 221, 232–237)

- **Web Controller**: Lightweight HTTP web application accessible over local Wi-Fi:
  - `/switcher`: Remote touch switcher with Cut, Fade, Quick Play, FTB, and input select.
  - `/tally`: Smartphone full-screen red/green tally light.
  - `/titles`: Live title editor for graphics operators.
- **HTTP & TCP API**: XML state endpoint and `Function=<action>&Input=<id>` command interface.
- **Hardware Tally**: Arduino Firmata digital GPIO pin mapping (D2..D13).

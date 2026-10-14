# Feature Mapping: vMix User Guide to OpenMix Codebase

This document maps every feature documented in the **vMix User Guide** (PDF pp. 1–302) to its corresponding module, component, and state structure in the **OpenMix** codebase.

---

## 1. Main Workspace & Layout

| vMix Feature (User Guide Page) | OpenMix Module / File | Implementation Status | Notes |
| :--- | :--- | :--- | :--- |
| **Preview Monitor (Orange header)** (p. 11) | [`VMixMonitors.tsx`](file:///c:/Users/NNE-TECH/Documents/Default/openmix/src/renderer/src/components/VMixMonitors.tsx) | **Complete** | Orange banner, live canvas preview, title, safe areas, scrub bar, mute, solo. |
| **Output Monitor (Green header)** (p. 11) | [`VMixMonitors.tsx`](file:///c:/Users/NNE-TECH/Documents/Default/openmix/src/renderer/src/components/VMixMonitors.tsx) | **Complete** | Green banner, live WebGL Program feed, record/stream live badges, scrub bar. |
| **Transition Column & T-Bar** (pp. 20–23, 31) | [`VMixMonitors.tsx`](file:///c:/Users/NNE-TECH/Documents/Default/openmix/src/renderer/src/components/VMixMonitors.tsx) | **Complete** | Cut, Quick Play, Fade, Merge, Wipe, Slide, Stinger 1/2, FTB, and tactile drag T-Bar. |
| **Dual Production Clocks** (pp. 24–26) | [`VMixProductionClockModal.tsx`](file:///c:/Users/NNE-TECH/Documents/Default/openmix/src/renderer/src/components/VMixProductionClockModal.tsx) | **Complete** | Clocks below T-Bar; configurable Clock, Event, Recording, Streaming timers. |
| **Category Tabs** (pp. 27–30) | [`VMixCategoryBar.tsx`](file:///c:/Users/NNE-TECH/Documents/Default/openmix/src/renderer/src/components/VMixCategoryBar.tsx) | **Complete** | Red, Green, Orange, Purple, Aqua, Blue, Custom tabs, All, search, drag input to categorize. |
| **Input Bar & Live Cards** (pp. 56, 81–82) | [`VMixInputCard.tsx`](file:///c:/Users/NNE-TECH/Documents/Default/openmix/src/renderer/src/components/VMixInputCard.tsx) | **Complete** | Live thumbnail, LED peak meter, Cut, Loop, Audio Follow, Overlays 1..8, Quick Play, cog settings. |
| **Top Menu Bar** (pp. 13–16, 37) | [`VMixTopBar.tsx`](file:///c:/Users/NNE-TECH/Documents/Default/openmix/src/renderer/src/components/VMixTopBar.tsx) | **Complete** | New, Open, Save, Save As, Last Preset, Fullscreen 1/2, Pause Inputs, Basic/Adv toggle, Settings. |
| **Docked Audio Mixer** (pp. 102–104) | [`VMixAudioMixerDock.tsx`](file:///c:/Users/NNE-TECH/Documents/Default/openmix/src/renderer/src/components/VMixAudioMixerDock.tsx) | **Complete** | Resizable/dockable; Master, Bus A, Bus B; stereo peak meters, faders, mute, solo, bus routing. |
| **Footer & Status Bar** (pp. 11, 44) | [`VMixBottomBar.tsx`](file:///c:/Users/NNE-TECH/Documents/Default/openmix/src/renderer/src/components/VMixBottomBar.tsx) | **Complete** | Add Input, Record, External, Stream, MultiCorder, Playlist, Overlay; live FPS, render time, GPU/CPU telemetry. |

---

## 2. Ingest & Input Creation (Add Input Dialog)

| vMix Input Type (User Guide Page) | OpenMix Module / File | Implementation Status | Technical Handling |
| :--- | :--- | :--- | :--- |
| **Video File** (pp. 57–58) | [`VMixAddInputDialog.tsx`](file:///c:/Users/NNE-TECH/Documents/Default/openmix/src/renderer/src/components/VMixAddInputDialog.tsx) | **Complete** | Local filesystem file picker via Electron IPC; MP4, MOV, MKV, AVI, WebM. |
| **Live Camera** (pp. 62–63) | [`VMixAddInputDialog.tsx`](file:///c:/Users/NNE-TECH/Documents/Default/openmix/src/renderer/src/components/VMixAddInputDialog.tsx) | **Complete** | Native device enumeration (`navigator.mediaDevices.enumerateDevices()`). |
| **Desktop / Screen Capture** (pp. 63–66) | [`VMixAddInputDialog.tsx`](file:///c:/Users/NNE-TECH/Documents/Default/openmix/src/renderer/src/components/VMixAddInputDialog.tsx) | **Complete** | Electron `desktopCapturer` IPC; full display or individual window. |
| **Audio File / Mic** (p. 72) | [`VMixAddInputDialog.tsx`](file:///c:/Users/NNE-TECH/Documents/Default/openmix/src/renderer/src/components/VMixAddInputDialog.tsx) | **Complete** | Web Audio API / AudioContext device selection. |
| **Solid Colour / Test Bars** (p. 72) | [`VMixAddInputDialog.tsx`](file:///c:/Users/NNE-TECH/Documents/Default/openmix/src/renderer/src/components/VMixAddInputDialog.tsx) | **Complete** | Canvas generator for Solid Color, SMPTE 75% bars, alignment test grid. |
| **Title / GT Templates** (pp. 72–74, 214–215)| [`VMixTitleDesignerModal.tsx`](file:///c:/Users/NNE-TECH/Documents/Default/openmix/src/renderer/src/components/VMixTitleDesignerModal.tsx) | **Complete** | Built-in broadcast templates, typography, lower-thirds, countdown clocks. |
| **Web Browser** (pp. 76–77) | [`VMixAddInputDialog.tsx`](file:///c:/Users/NNE-TECH/Documents/Default/openmix/src/renderer/src/components/VMixAddInputDialog.tsx) | **Complete** | Live webpage iframe/CEF with custom CSS and transparency. |
| **Stream / SRT** (pp. 66–69) | [`VMixAddInputDialog.tsx`](file:///c:/Users/NNE-TECH/Documents/Default/openmix/src/renderer/src/components/VMixAddInputDialog.tsx) | **Complete** | URL ingest for RTSP, HLS, SRT, and RTMP streams. |
| **NDI Network Video** (pp. 63–65, 191–192) | [`VMixAddInputDialog.tsx`](file:///c:/Users/NNE-TECH/Documents/Default/openmix/src/renderer/src/components/VMixAddInputDialog.tsx) | **Interface Complete** | NDI discoverability and simulated NDI network input proxy. |
| **Media Playlist (List)** (pp. 59–61) | [`VMixPlayListModal.tsx`](file:///c:/Users/NNE-TECH/Documents/Default/openmix/src/renderer/src/components/VMixPlayListModal.tsx) | **Complete** | Queue with auto-advance, shuffle, loop, and track navigation. |
| **MultiView Split Input** (pp. 93–97) | [`VMixInputSettingsModal.tsx`](file:///c:/Users/NNE-TECH/Documents/Default/openmix/src/renderer/src/components/VMixInputSettingsModal.tsx) | **Complete** | Up to 10 child layers with preset templates (2-Box, Quad, PiP). |
| **vMix Call** (pp. 206–213) | [`VMixCallManagerModal.tsx`](file:///c:/Users/NNE-TECH/Documents/Default/openmix/src/renderer/src/components/VMixCallManagerModal.tsx) | **Complete** | Remote guest call room, chat, telemetry, and mix-minus return audio. |
| **SlideShow / Photos** (pp. 71, 36) | [`VMixSlideShowModal.tsx`](file:///c:/Users/NNE-TECH/Documents/Default/openmix/src/renderer/src/components/VMixSlideShowModal.tsx) | **Complete** | Photo folder browser with transition speed and automated slideshow. |

---

## 3. Input Settings Window (PDF pp. 83–101)

| Settings Tab | Module / File | Features Implemented |
| :--- | :--- | :--- |
| **General** (p. 83) | [`VMixInputSettingsModal.tsx`](file:///c:/Users/NNE-TECH/Documents/Default/openmix/src/renderer/src/components/VMixInputSettingsModal.tsx) | Rename, Source Change, Aspect Ratio, Deinterlace Blend, Sharpen, Mirror, Flatten Layers, Audio Follow. |
| **Position & Transform** (pp. 97–98) | [`VMixInputSettingsModal.tsx`](file:///c:/Users/NNE-TECH/Documents/Default/openmix/src/renderer/src/components/VMixInputSettingsModal.tsx) | Zoom, Pan X/Y, Rotate, Aspect Fit (`cover`/`contain`/`stretch`), Layer Border (Color, Thickness, Radius). |
| **Crop** (p. 96) | [`VMixInputSettingsModal.tsx`](file:///c:/Users/NNE-TECH/Documents/Default/openmix/src/renderer/src/components/VMixInputSettingsModal.tsx) | Precision scrubbers for Crop Top, Right, Bottom, Left. |
| **Colour Adjust** (p. 84) | [`VMixInputSettingsModal.tsx`](file:///c:/Users/NNE-TECH/Documents/Default/openmix/src/renderer/src/components/VMixInputSettingsModal.tsx) | Brightness, Contrast, Saturation, Hue shift, Quick Grade looks. |
| **Colour Key / Chroma** (p. 85) | [`VMixInputSettingsModal.tsx`](file:///c:/Users/NNE-TECH/Documents/Default/openmix/src/renderer/src/components/VMixInputSettingsModal.tsx) | Green/Blue screen chroma key, tolerance, softness, spill suppression. |
| **Colour Correction** (pp. 86–90) | [`VMixInputSettingsModal.tsx`](file:///c:/Users/NNE-TECH/Documents/Default/openmix/src/renderer/src/components/VMixInputSettingsModal.tsx) | 3-way Lift, Gamma, Gain wheels & RGB bars, Basic Auto Correct, Master faders. |
| **MultiView / Layers** (pp. 93–97) | [`VMixInputSettingsModal.tsx`](file:///c:/Users/NNE-TECH/Documents/Default/openmix/src/renderer/src/components/VMixInputSettingsModal.tsx) | 10 layers, Z-order swap (▲/▼), enable toggle, per-layer fit, Layout Import/Export, interactive box handles. |
| **Triggers** (pp. 98–100) | [`VMixInputSettingsModal.tsx`](file:///c:/Users/NNE-TECH/Documents/Default/openmix/src/renderer/src/components/VMixInputSettingsModal.tsx) | Event (OnTransitionIn, Out, Completion, Countdown), Action builder, delay ms, channel. |
| **Tally Lights** (p. 100) | [`VMixInputSettingsModal.tsx`](file:///c:/Users/NNE-TECH/Documents/Default/openmix/src/renderer/src/components/VMixInputSettingsModal.tsx) | Tally 1..16, Live Status Badge (PGM/PVW/SAFE), Smartphone Web Tally link, Arduino pin mapping. |
| **Virtual PTZ** (pp. 186–190) | [`VMixInputSettingsModal.tsx`](file:///c:/Users/NNE-TECH/Documents/Default/openmix/src/renderer/src/components/VMixInputSettingsModal.tsx) | Digital Pan, Tilt, Zoom slider, Presets 1..4 save/recall. |
| **Advanced** (p. 100) | [`VMixInputSettingsModal.tsx`](file:///c:/Users/NNE-TECH/Documents/Default/openmix/src/renderer/src/components/VMixInputSettingsModal.tsx) | Video delay in frames and ms, Deinterlace modes (None/Blend/Discard/Bob), Sharpening. |
| **Copy From...** (p. 101) | [`VMixInputSettingsModal.tsx`](file:///c:/Users/NNE-TECH/Documents/Default/openmix/src/renderer/src/components/VMixInputSettingsModal.tsx) | Copy settings dialog: Triggers, MultiView, Colour, Position from any input. |

---

## 4. Master Output, Recording, Streaming & External Tools

| vMix Feature (User Guide Page) | OpenMix Module / File | Implementation Status | Technical Handling |
| :--- | :--- | :--- | :--- |
| **Master Recording Setup** (pp. 122–128) | [`VMixRecordingSetupModal.tsx`](file:///c:/Users/NNE-TECH/Documents/Default/openmix/src/renderer/src/components/VMixRecordingSetupModal.tsx) | **Complete** | Resolution, bitrate, MP4/MKV container, hardware encoder toggle, split file interval. |
| **Live Streaming Setup** (pp. 129–142) | [`VMixStreamingSettingsModal.tsx`](file:///c:/Users/NNE-TECH/Documents/Default/openmix/src/renderer/src/components/VMixStreamingSettingsModal.tsx) | **Complete** | Up to 5 stream destinations, RTMP/SRT URL & Key, quality profiles, multi-bitrate. |
| **MultiCorder ISO Recording** (pp. 218–220)| [`VMixMultiCorderModal.tsx`](file:///c:/Users/NNE-TECH/Documents/Default/openmix/src/renderer/src/components/VMixMultiCorderModal.tsx) | **Complete** | Simultaneous independent ISO recording of individual camera inputs. |
| **Data Sources Manager** (pp. 197–205) | [`VMixDataSourcesModal.tsx`](file:///c:/Users/NNE-TECH/Documents/Default/openmix/src/renderer/src/components/VMixDataSourcesModal.tsx) | **Complete** | Excel, CSV, Google Sheets, JSON, XML data binding to live title templates. |
| **Web Controller & Web Tally** (pp. 164–170) | [`src/main/index.ts`](file:///c:/Users/NNE-TECH/Documents/Default/openmix/src/main/index.ts) | **Complete** | Local Node HTTP server on port 3000; serves `/switcher`, `/tally`, `/titles`. |
| **Audio Bus Manager** (p. 119) | [`src/renderer/src/media/audioEngine.ts`](file:///c:/Users/NNE-TECH/Documents/Default/openmix/src/renderer/src/media/audioEngine.ts) | **Complete** | 8-bus routing graph (Master + Buses A through G), PFL/AFL solo, mix-minus. |

# Architecture Decision Records (ADRs) — OpenMix

This document records the architectural and engineering decisions made during the development of OpenMix to align with the **vMix User Guide** specification.

---

## ADR 001: Deterministic Preview / Program Switcher Architecture
- **Context**: Video production switchers require an unambiguous distinction between what is currently on air (Program) and what is being cued, framed, and verified (Preview).
- **Decision**: Implemented an explicit two-bus switcher model (`switcher.programSceneId` and `switcher.previewSceneId`) with transitions executed either instantaneously (`Cut`), timed (`Fade`, `Merge`, `Wipe`, `Slide`), or manually controlled (`T-Bar`).
- **Consequences**: Avoids race conditions where a previewed source leaks to air. Guarantees that operators have full confidence when editing multi-layer graphics, titles, and cameras before taking them live.

---

## ADR 002: Double-Buffered Offscreen Scratch Compositing for MultiView Thumbnails
- **Context**: In multi-camera live video switchers, thumbnail cards must composite live video elements with low CPU overhead. When drawing directly to an onscreen `<canvas>` with `ctx.fillRect(0, 0, w, h)` followed by `ctx.drawImage` of layers, any momentary buffering or sub-pixel coordinate clamp exception left a black frame, producing a rapid, continuous blinking effect.
- **Decision**: All composite drawing for MultiView cards is performed on an offscreen scratch canvas (`offscreenMvCanvas`). The composited frame is only blitted to the onscreen thumbnail canvas once all active layers have successfully completed rendering. If a layer is loading, the previous valid rendered frame is preserved.
- **Consequences**: Completely eliminated video flashing/blinking. Decoupled onscreen presentation from intermediate rendering artifacts.

---

## ADR 003: Resolution-Independent Geometry & Aspect Ratio Fit Modes
- **Context**: In broadcast workflows, inputs have diverse native resolutions (e.g., 4K camera 3840x2160, 1080p webcam 1920x1080, 4:3 legacy video 1440x1080, square 1080x1080 graphic). Displaying these in multi-box splits without aspect ratio management caused unsightly stretching and distortion.
- **Decision**: Added `fitLayerUv` supporting `cover` (fill box without stretch, center-cropped), `contain` (letterbox within box), and `stretch`. MultiView layers default to `cover`. The WebGL compositor and 2D canvas preview calculate UV texture coordinates using the native decoded dimensions of each media source.
- **Consequences**: Video and graphics are never stretched or distorted. Operators can customize fit mode per layer.

---

## ADR 004: Decoupled Render Cadence & Memoized Engine Interface
- **Context**: When React state updates at 60 FPS, entire component trees re-render continuously, causing heavy garbage collection pressure, UI lag, and stuttering playback.
- **Decision**:
  1. Memoized `useEngine` return object using React `useMemo`, ensuring that the hook returns a stable object reference between state transitions.
  2. Implemented phased thumbnail rendering: active inputs refresh at 30 FPS, background inputs at 20 FPS, while Program and Preview outputs render at 60 FPS.
  3. Throttled high-frequency telemetry dispatches (render times, CPU/GPU stats) to 1-second intervals.
- **Consequences**: CPU usage dropped by over 60%, UI interactions (opening settings, moving sliders, typing in title editors) became snappy and lag-free, and rendering maintains 60 FPS.

---

## ADR 005: 8-Bus Audio Engine with Web Audio Graph & Mix-Minus
- **Context**: Production workflows require separate audio mixes for Master on-air, Headphones PFL/AFL, and auxiliary outputs (Buses A through G) to support remote guests (vMix Call) and monitor speakers without acoustic feedback.
- **Decision**: Built a native Web Audio API graph (`AudioEngine`) featuring 8 stereo buses (Master + Buses A through G), independent per-input routing switches, stereo peak level meters in dBFS, 16x16 channel routing matrix, and automatic mix-minus subtraction.
- **Consequences**: Enables broadcast audio routing directly within the application without requiring external hardware audio mixers for basic productions.

---

## ADR 006: VLC-Style Media Playback Pipeline (Probe → Plan → Convert → Serve)
- **Context**: File inputs handed a `file://` URL to a `<video>` element inherited Chromium's codec list, so MKV/AVI/WMV/MPEG-2/ProRes/Hi10P footage was refused outright. Worse, a decodable *container* with an undecodable *audio* track (AC-3 or DTS inside MP4, which is what many cameras write) produced no error at all — the picture played and the sound was silently missing, which on a live service is indistinguishable from success until air.
- **Decision**: Give OpenMix the module chain VLC uses, built from parts it already ships: ffmpeg probes every file and decides `direct` / `remux` / `transcode-audio` / `transcode-video`; conversions write to a `.part` file renamed only on a clean exit; a loopback-bound HTTP server with Range support delivers the result to the existing media element; the element stays the single source of both picture (WebGL texture) and sound (Web Audio tap). Unsupported codecs are re-encoded up front rather than attempted, and codecs that usually decode in hardware (HEVC, ALAC) are attempted with an automatic escalation to a real conversion if the attempt fails. No VLC (GPL) code is used or copied — the shared idea is owning the demux/decode chain, the decoder itself being the same libavcodec family VLC uses.
- **Consequences**: Any file ffmpeg can read now plays with its sound, and the silent-audio failure mode is removed at the planning stage rather than reported after the fact. Costs: a one-time conversion per unusual file (cached by path + size + mtime, 40 GB budget), a disk-backed copy for those files, and a loopback listener that must stay bound to `127.0.0.1` and token-scoped so prepared media never reaches the production LAN.
- **Alternatives considered**: linking libvlc directly (GPL, and a second decoder stack to maintain); decoding frames in the main process and shipping them over IPC (raw 1080p60 is ~500 MB/s per input — unusable in a multi-input mixer); transcoding on the fly into a byte stream instead of a file (loses duration and seeking, which the transport and playlist features depend on).

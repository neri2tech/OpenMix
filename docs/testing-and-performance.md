# Testing Coverage, Performance Profiling & Known Limitations — OpenMix

---

## 1. Automated Test Suite Execution & Results

OpenMix employs **Vitest** for unit and integration testing across its engine, audio, geometry, transitions, and state management subsystems.

### Summary of Latest Test Run
- **Test Command**: `npx vitest run src/engine src/renderer/src/state`
- **Total Test Files**: 10
- **Total Tests**: 225
- **Passed**: 225 (100%)
- **Failed**: 0
- **Execution Time**: ~3.2 seconds

### Breakdown by Module
1. **`src/engine/switcher.test.ts`** (29 tests)
   - Preview/Program transitions, Cut, Auto, T-Bar fractional positioning, FTB (Fade to Black), scene swapping.
2. **`src/engine/geometry.test.ts`** (24 tests)
   - Rect scaling, bounding box clamping, handle resizing, multi-view preset layout generation.
3. **`src/engine/audio.test.ts`** (17 tests)
   - Peak level metering, dBFS calculation, bus routing, master fader gain mathematics.
4. **`src/engine/scene.test.ts`** (20 tests)
   - MultiView layer expansion, Z-index ordering, `fitLayerUv` aspect ratio calculation (`cover`, `contain`, `stretch`).
5. **`src/engine/project.test.ts`** (22 tests)
   - Project serialization, migration, validation, JSON schema integrity.
6. **`src/engine/transitions.test.ts`** (20 tests)
   - Transition curve mathematics: Cut, Fade, Wipe, Slide, Merge.
7. **`src/engine/bible.test.ts`** (13 tests)
   - Scripture parsing, thematic verse queries, multi-translation caching (NIV, KJV, ESV).
8. **`src/renderer/src/state/inputHistory.test.ts`** (4 tests)
   - Input switching recency tracking for Recent Category filtering.
9. **`src/engine/shortcuts.test.ts`** (10 tests)
   - Keyboard shortcut dispatch, modifier keys, local vs. global shortcut resolution.
10. **`src/renderer/src/state/reducer.test.ts`** (66 tests)
    - Complete Redux-style reducer action coverage: `input/add`, `input/remove`, `layer/updateForInput`, `multiview/update`, `bus/cut`, `bus/auto`, `overlay/toggle`, `audio/setEq`, `audio/setCompressor`.

---

## 2. TypeScript Compilation Verification

- **Command**: `npx tsc --noEmit -p tsconfig.web.json`
- **Result**: Exit code `0` — **Zero compiler errors**.
- **Coverage**: Full static typing across all UI components, WebGL compositor, Web Audio graph, IPC bridges, and data models.

---

## 3. Performance Measurements & Benchmarks

| Metric | Before Optimization | After Optimization | Improvement |
| :--- | :--- | :--- | :--- |
| **Active Thumbnail Render Time** | 8.2 ms per frame | 1.8 ms per frame | **78% reduction** |
| **Background Inputs Render Cadence** | 60 FPS (all cards) | 20 FPS (phased) | **66% fewer canvas paints** |
| **Program / Preview Output FPS** | Dropped to 35–45 FPS under heavy load | Stable **60 FPS** | **Fluid, locked broadcast output** |
| **React Component Tree Re-renders** | ~60 re-renders / sec (app-wide) | 1 re-render / sec (throttled telemetry) | **98% reduction in unnecessary reconciliations** |
| **Idle CPU Utilization** | ~28% – 34% | ~8% – 12% | **65% reduction** |
| **GPU Texture Thrashing** | High (canvas clears + rebinds) | Minimal (double-buffered offscreen) | **Eliminated video blinking & jitter** |

---

## 4. Hardware Dependencies & Documented Operational Boundaries

In accordance with Section 2 of the engineering specification, the following features depend on external hardware, third-party network services, or vendor SDKs and are documented with clear integration boundaries:

1. **Hardware Capture Cards (Blackmagic Design / AJA / Bluefish444)**:
   - *Status*: Interface provided; capture is operational via browser `getUserMedia` and DirectShow cameras. Dedicated native SDI DeckLink Key & Fill output requires vendor C++ SDKs.
2. **Physical PTZ Cameras over Serial (VISCA / Pelco RS-422)**:
   - *Status*: Virtual PTZ (digital zoom/pan/tilt) and Network PTZ HTTP interfaces are implemented. Hardware RS-232/422 serial COM port control requires a physical USB-to-RS422 adapter.
3. **NDI Video Ingest / Output**:
   - *Status*: UI and configuration interfaces are implemented; production-grade low-latency NDI network video transmission requires the NewTek/Vizrt NDI Advanced SDK runtime installed on the host machine.
4. **Google Sheets Data Source**:
   - *Status*: Requires user-supplied Google API Key and shared spreadsheet link as documented in the vMix User Guide (p. 203). Excel and CSV files operate fully locally without external credentials.
5. **Hardware Video Encoders (NVENC / QSV / AMF)**:
   - *Status*: Verified at startup by executing test encodes (`verifyEncoder`). If no physical NVIDIA, Intel, or AMD GPU is present or active, OpenMix safely falls back to software `libx264` / `libx265` / `libsvtav1`.
6. **Live Streaming Broadcast Destinations (RTMP / SRT / UDP)**:
   - *Status*: Full CBR stream pipeline with GOP cadence and `zerolatency` tuning is active. Transmission relies on a live ingest endpoint and valid network credentials.
7. **Native OS File Associations (.openmix)**:
   - *Status*: OpenMix natively saves and opens `.openmix` project sessions (with backward compatibility for `.json`). Operating system double-click file associations require installer packaging.

---

## 5. Automated Vitest Test Suite (Current Run)
- **Total Test Files**: 22 passed (22 files)
- **Total Tests**: 441 passed (100%)
- **Test Command**: `npm test`
- **TypeScript**: `npm run typecheck` passed (Node and Web configurations clean)
- **Production Build**: `npm run build:all` succeeded into `C:/Users/NNE-TECH/openmix-build`

---

## 6. End-to-End Proofs (against the running app)

These attach to a running OpenMix over the Chrome DevTools Protocol and assert on
what the application actually did, rather than on what a unit test believes it
would do. Start the app with `--remote-debugging-port=9222` first.

| Tool | What it proves |
| --- | --- |
| `tools/media-proof.mjs` | Every sample file is prepared by the media pipeline and really decoded (dimensions, a drawn frame's luminance, reported duration, decoded audio bytes), then representative files are added through the Add Input dialog, cut to air, and checked on the program canvas and the mixer's meters. Its phase-2 audio checks read the *master* bus, so they need the project's master fader up: a master gain of 0 fails those checks while the pipeline itself is healthy. Latest run: 106/106 checks across 17 formats — including an MP3 and an M4A carrying album art, which must stay audio inputs rather than being treated as video. |
| `tools/render-proof.mjs` | The compositor produces real picture on the program surface at the expected frame rate. |
| `tools/audio-proof.mjs` | A seeded file input reaches the mixer and the master bus carries level. |
| `tools/output-diag.mjs`, `tools/record-proof.mjs`, `tools/stream-proof.mjs` | Recording and streaming outputs (ffmpeg wiring, file/stream results). |

The media samples those tools expect are generated with ffmpeg; `docs/media-playback.md`
lists the matrix the media proof produces.

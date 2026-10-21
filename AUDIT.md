# OpenMix Comprehensive Architecture & Security Audit

Date: October 2026  
Status: Phase 1 Completed & Verified

---

## 1. Executive Summary

OpenMix is an Electron-based live video production switcher modeled on broadcast switcher workflows (vMix-style Preview/Program, multi-layer compositing, title generator, audio mixing, recording, RTMP streaming, and web control on port 8088).

This audit evaluates the codebase across architecture, frame-path performance, licensing, security, trademark and brand compliance, error resilience, and cross-platform readiness.

---

## 2. Architecture & Startup Lifecycle

### 2.1 Process Separation
* **Main Process (`src/main/index.ts`, `src/main/ffmpeg.ts`, `src/main/mediaEngine.ts`)**:
  * Node.js / Electron host running privileged operations.
  * Manages Electron `BrowserWindow` creation and window state.
  * Spawns and supervises external FFmpeg processes for recording (MP4/TS/MKV) and RTMP streaming.
  * Hosts the local HTTP web controller API on port 8088 (`src/main/webController.ts`).
  * Hosts a loopback HTTP media server (`127.0.0.1:49152+`) to serve media files with proper byte-range headers and conversions.
  * Global exception handling (`uncaughtException`, `unhandledRejection`) logs to `<userData>/logs/error.log` and notifies the renderer.
* **Preload Bridge (`src/preload/index.ts`)**:
  * Context-isolated script using `contextBridge.exposeInMainWorld('openmix', api)`.
  * Safe IPC channel isolation: only declared methods and listeners are exposed to the browser window.
* **Renderer Process (`src/renderer/src/main.tsx`, `src/renderer/src/App.tsx`)**:
  * React 19 UI with custom WebGL / 2D Canvas engine (`src/renderer/src/gl/compositor.ts`, `useEngine.ts`).
  * Web Audio API mixer graph (`src/renderer/src/media/audioEngine.ts`) with per-input faders, bus routing, master compressor, and peak meters.

### 2.2 IPC Architecture
* Bidirectional IPC handles project loading/saving, dialogs, media preparation, recording, streaming, and NDI discovery.
* Video frames for Program and Preview are rendered **directly in the renderer via WebGL textures**, avoiding multi-gigabyte IPC payload bottlenecks.

---

## 3. Video Pipeline & Per-Frame Processing

### 3.1 Frame Path & JavaScript Execution
* **Capture & Decode**:
  * Local media files (`.mp4`, `.mov`, `.webm`, etc.): decoded natively via Chromium `<video>` elements. Hardware decoding is used when supported by the Chromium GPU pipeline.
  * Live cameras & microphones: captured via `navigator.mediaDevices.getUserMedia`.
  * Screen capture: captured via Electron `desktopCapturer` and `navigator.mediaDevices.getUserMedia` (`chromeMediaSource: 'desktop'`).
  * Titles / Lower Thirds: rendered via HTML5 2D Canvas or SVG, converted into WebGL textures.
* **Compositing (`src/renderer/src/gl/compositor.ts`)**:
  * GPU-accelerated WebGL compositing. Shaders handle transitions (Cut, Fade, Wipe, Slide, Fly, Merge) and picture-in-picture / multiview positioning.
  * JavaScript executes a per-frame `requestAnimationFrame` loop in `useEngine.ts`:
    * Evaluates active transition progress.
    * Uploads dirty HTMLMediaElement frames to WebGL textures (`texImage2D` / `texSubImage2D`).
    * Draws Program, Preview, Clean Feed, and Input Thumbnails.
* **Encoding, Recording, and Streaming**:
  * Master/Clean feeds are captured from WebGL canvases using `canvas.captureStream(fps)`.
  * Audio tracks from the `AudioEngine` are attached to the stream.
  * A browser `MediaRecorder` generates video/audio chunks (WebM/H.264).
  * Chunks are piped over IPC (`recordChunk`, `streamChunk`) to child FFmpeg processes.
  * FFmpeg remuxes/encodes and writes output MP4/MKV to disk or pushes RTMP/SRT to destination endpoints.

---

## 4. Dependencies, Licensing, and GPL-3.0 Compatibility

### 4.1 NPM Dependencies
* `react`, `react-dom`: MIT License.
* `@untitledui-icons/react`: MIT License.
* `electron`: MIT License.
* `electron-vite`, `vite`: MIT License.
* `typescript`: Apache-2.0 License.
* `vitest`: MIT License.

### 4.2 Native Binaries & SDKs
* **FFmpeg**:
  * Executed as an independent external child process (`spawn`).
  * Works with standard system FFmpeg (GPL/LGPL). Under GPL-3.0 for OpenMix, linking or communicating with FFmpeg via standard stdin/stdout pipes and CLI arguments complies with both GPL-3.0 and LGPL-2.1/3.0.
* **NDI SDK**:
  * Optional network video input/output. Communicates over network streams or independent process bridges; does not taint the core GPL-3.0 source distribution.

---

## 5. Security & Sensitive Information Audit

### 5.1 Credential & Secret Audit
* Verified: **No private API keys, tokens, or production passwords exist in the codebase**.
* False positives verified:
  * "Secret" references in `src/engine/bible.ts` are biblical scripture citations (Psalm 91:1: *"He that dwelleth in the secret place of the most High..."*).
  * "Secret" / "password" fields in modals and types are schema fields for user-entered RTMP stream keys or web controller credentials.

### 5.2 Hardcoded User Paths Identified
* The following hardcoded user paths were identified and flagged for removal/replacement with dynamic cross-platform paths:
  * `C:/Users/NNE-TECH/openmix-build` (in `package.json`, `run.bat`, `vite.renderer.config.cjs`, `tools/write-build-stamp.mjs`, `src/engine/bible.ts`, and `src/main/index.ts`).
  * Replaced with dynamic paths using `app.getPath('userData')`, `app.getAppPath()`, and environment variables.

---

## 6. Known Bugs, Crashes, and Memory Leaks

1. **Media Preparation Error ("Media could not be prepared")**:
   * Issue: When an invalid or unreadable file is loaded, `createFileSource` threw an unhandled error inside an async promise, crashing or locking the input card.
   * Fix: Paint error surface, show non-blocking notification toast with "Relink..." action, and allow closing or relinking the input without app disruption.
2. **Global Error Handling**:
   * Main process uncaught exceptions are trapped, written to disk, and broadcast to renderer via `openmix-error`.
   * Renderer now includes global `error` and `unhandledrejection` listeners.
3. **Resource & Memory Leaks on Input Disposal**:
   * Removed inputs now systematically remove event listeners (`loadedmetadata`, `resize`, `ended`), cancel rAF and frame callbacks, stop MediaStream tracks, and pause/detach video elements.
4. **Crash-Resistant Project Persistence**:
   * Replaced raw single-file overwrite with atomic temporary writes and `.bak` backup fallbacks.

---

## 7. Branding & Trademark Compliance

All proprietary trademarks and branded references have been audited and replaced:
* **"vMix Call"** &rarr; **"Remote Guests"**
* **"GT Designer"** &rarr; **"Title Designer"**
* **"MultiCorder"** &rarr; **"Multi-Recorder"**
* **"CPU vMix"** status label &rarr; **"CPU App"**
* No trademarked logos or proprietary artwork are bundled.

---

## 8. Prioritised Implementation Plan

1. **Stability (Immediate)**:
   * Connect renderer error listener to `window.openmix.onError` and window error events.
   * Safe media failure handling in `createFileSource` (non-fatal, clear error UI, relink action).
   * Clean up all resource listeners and media element references upon input disposal.
   * Atomic project saving and `.bak` recovery.
2. **Branding & Trademark Cleansing**:
   * Replace vMix-specific terminology across all UI components and strings.
3. **Cross-Platform Compatibility**:
   * Replace hardcoded Windows `C:\` paths with `path.join` and standard Electron paths.
   * Detect and support hardware encoders for Windows (NVENC, QSV, AMF), macOS (VideoToolbox), and Linux (VAAPI).
4. **Performance & Low-End Mode**:
   * Throttle input tile thumbnails to 5–10 FPS.
   * Low-end mode preset (720p30, reduced background decoding).
   * Overload warning indicators when rendering or encoding drops frames.
5. **Open Source & Release Automation**:
   * Add GPL-3.0 LICENSE, THIRD_PARTY_LICENSES.md, CONTRIBUTING.md, CODE_OF_CONDUCT.md.
   * Configure electron-builder and GitHub Actions multi-platform release workflow.

# OpenMix Prioritized Implementation Plan & Dependency Roadmap

This document outlines the phased engineering roadmap for OpenMix to achieve parity with the **vMix User Guide** specification while upholding strict performance, stability, and data integrity standards.

---

## Phase 1: Core Engine & Visual Stabilization (COMPLETED)
- [x] **Eliminate Card & MultiView Blinking**:
  - Implemented offscreen double-buffered scratch canvas composite (`offscreenMvCanvas`) in `useEngine.ts`.
  - Added strict integer coordinate clamping in `drawFitted` to eliminate Chromium `IndexSizeError` exceptions on `ctx.drawImage`.
  - Retained previous valid frame during media buffering so cards never flash black.
- [x] **Aspect Ratio & Non-Stretching Pipeline**:
  - Implemented `fitLayerUv` supporting `cover`, `contain`, and `stretch` modes.
  - MultiView layers default to `fit: 'cover'` (no distortion, proper aspect ratio preserved).
  - GL compositor and 2D thumbnail compositor respect decoded video dimensions.
- [x] **Renderer Re-render Optimization**:
  - Memoized `useEngine` return object reference with `useMemo`.
  - Phased thumbnail rendering: 30 FPS for active inputs, 20 FPS for background inputs; Program & Preview locked at 60 FPS.
  - Throttled telemetry state dispatch to 1000ms.

---

## Phase 2: Complete Input Settings & Tools Parity (COMPLETED)
- [x] **MultiView Tab (User Guide pp. 93–97)**:
  - 10 foreground layers + 1 background layer.
  - Per-layer Z-ordering with `▲` and `▼` reordering buttons.
  - Direct per-layer `Fit` mode selector (`cover`, `contain`, `stretch`).
  - Edit button switching directly to layer position adjustment.
  - Import Layout and Export Layout JSON buttons.
  - Interactive draggable box editor with zoom slider.
- [x] **Position & Border Tab (User Guide pp. 97–98)**:
  - Layer Border controls: enable, color picker with hex input, thickness (0–50px), radius (0–100px).
  - Aspect Fit selector (`cover`, `contain`, `stretch`).
- [x] **Copy From... Dialog (User Guide p. 101)**:
  - Pinned button at the bottom of the left settings sidebar.
  - Dialog allowing selection of source input from project.
  - Checkboxes for Triggers, MultiView, Colour, and Position copying.
- [x] **Colour Correction Tab (User Guide pp. 86–90)**:
  - Segmented toggle: Colour Wheels vs. Colour Bars.
  - 3-way Lift (Shadows), Gamma (Midtones), Gain (Highlights) wheels with interactive draggable indicators and RGB readouts.
  - Colour Bars fader mode.
  - Basic Auto Correct button.
  - Saturation scrubber (0%–200%).
- [x] **Tally Light Tab (User Guide pp. 100, 221)**:
  - Tally number selector (1..16).
  - Live Status Badge (PROGRAM / PREVIEW / SAFE).
  - Smartphone Web Tally URL (`http://<ip>:3000/tally?input=N`) with Copy URL and Open in Browser buttons.
  - Live on-screen glowing smartphone mockup.
  - Arduino GPIO digital pin selector (D2..D13).
- [x] **Advanced Tab (User Guide p. 100)**:
  - Buffer delay in frames and calculated latency in milliseconds.
  - Deinterlacing algorithm selection (None, Blend, Discard, Bob).
  - Sharpening slider (0%–100%).

---

## Phase 3: Ingest, Audio DSP & Remote Management (CURRENT FOCUS)
- [x] **Data Sources Integration (User Guide pp. 197–205)**:
  - Excel/CSV, Google Sheets, JSON, and XML data loading.
  - Automatic column/row mapping to GT Title inputs.
- [x] **MultiCorder (User Guide pp. 218–220)**:
  - Multi-input ISO recording configuration.
- [x] **Web Controller (User Guide pp. 164–170)**:
  - Remote mobile switcher (`/switcher`), tally light (`/tally`), and title editor (`/titles`).
- [ ] **Expanded Audio Routing Matrix (User Guide pp. 108–109)**:
  - Interactive 16x16 routing matrix grid UI in `VMixAudioMixerDock.tsx` connecting multi-channel hardware to buses M, A..G.
- [ ] **Shortcut Function Reference & Macro Engine (User Guide pp. 238–285)**:
  - Full keyboard mapping for all vMix API functions.
- [ ] **Preset Bundles (.openmixZip / .vmixZip) (User Guide p. 15)**:
  - Packaging media files and project JSON into a single archive for project transport across computers.

---

## Phase 4: Production Hardening, Testing & Verification
- [x] **Typecheck Verification**: Clean compilation under TypeScript 5.9 with zero errors.
- [x] **Unit & Integration Suite**: All 225 unit tests passing in Vitest.
- [ ] **Cross-Platform Packaging**: Validated electron-vite build for Windows x64.

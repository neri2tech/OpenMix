# OpenMix Third-Party Licenses & Attributions

OpenMix is licensed under the **GNU General Public License v3.0 (GPL-3.0)**.
This document details the open-source dependencies, libraries, and tools used by OpenMix.

---

## 1. Direct NPM Dependencies

### `@untitledui-icons/react`
* **License:** MIT
* **Copyright:** Untitled UI
* **Source:** https://github.com/untitledui/untitledui-icons

### `electron`
* **License:** MIT
* **Copyright:** OpenJS Foundation and Electron contributors
* **Source:** https://github.com/electron/electron

### `react` & `react-dom`
* **License:** MIT
* **Copyright:** Meta Platforms, Inc. and affiliates
* **Source:** https://github.com/facebook/react

### `typescript`
* **License:** Apache-2.0
* **Copyright:** Microsoft Corporation
* **Source:** https://github.com/microsoft/TypeScript

### `vite` & `@vitejs/plugin-react`
* **License:** MIT
* **Copyright:** Evan You and Vite contributors
* **Source:** https://github.com/vitejs/vite

### `electron-vite`
* **License:** MIT
* **Copyright:** Alex Wei and electron-vite contributors
* **Source:** https://github.com/alex8088/electron-vite

### `vitest`
* **License:** MIT
* **Copyright:** Vitest contributors
* **Source:** https://github.com/vitest-dev/vitest

---

## 2. External Tools & Runtime Binaries

### FFmpeg
* **License:** LGPL v2.1+ / GPL v2/v3 (depending on build configurations and enabled external codecs such as `libx264`).
* **Source:** https://ffmpeg.org
* **Usage:** OpenMix executes FFmpeg as an independent child process via standard pipes and CLI flags. OpenMix does not statically link FFmpeg libraries into its binary.

### NDI (Network Device Interface)
* **License:** NDI SDK is a proprietary technology and trademark of Vizrt NDI AB.
* **Usage:** Optional network discovery and streaming interface. OpenMix uses network bridge protocols and does not bundle proprietary NDI runtimes.

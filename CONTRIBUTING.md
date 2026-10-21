# Contributing to OpenMix

Thank you for your interest in contributing to OpenMix! We welcome contributions to make live video production fast, accessible, and stable across Windows, macOS, and Linux.

---

## 1. Code of Conduct

By participating in this project, you agree to abide by our [Code of Conduct](CODE_OF_CONDUCT.md). Please treat all contributors with respect.

---

## 2. Development Setup

### Prerequisites
* **Node.js** (v20 or v22 recommended)
* **npm** (v10+)
* **FFmpeg** installed and accessible on your `PATH` (or set `OPENMIX_FFMPEG` to the full path to the binary).

### Getting Started
1. Clone the repository:
   ```bash
   git clone https://github.com/your-username/openmix.git
   cd openmix
   ```
2. Install dependencies:
   ```bash
   npm install
   ```
3. Run tests and type checks:
   ```bash
   npm run typecheck
   npm test
   ```
4. Build all processes (main, preload, renderer):
   ```bash
   npm run build:all
   ```
5. Launch the application:
   ```bash
   npm run launch
   # or on Windows:
   run.bat
   ```

---

## 3. Submitting Pull Requests

1. Create a feature branch:
   ```bash
   git checkout -b feature/my-improvement
   ```
2. Keep changes scoped and modular.
3. Add unit or integration tests for new business logic under `src/engine/` or `src/renderer/`.
4. Ensure all tests and type checks pass:
   ```bash
   npm run typecheck
   npm test
   ```
5. Open a Pull Request with a clear description of what changed, why, and how it was tested.

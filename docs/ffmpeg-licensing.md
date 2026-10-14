# FFmpeg Licensing, Compliance, and Compilation Specifications

OpenMix uses and interfaces with **FFmpeg** for high-efficiency media muxing, hardware-accelerated encoding (NVENC), multi-destination RTMP/SRT streaming, and multi-track recording.

In alignment with broadcast standards and the vMix specification, the licensing and compilation flags for FFmpeg are documented below:

---

## 1. FFmpeg Shared Libraries (LGPLv2.1)

This software uses code of [FFmpeg](http://ffmpeg.org/) licensed under the [LGPLv2.1](http://www.gnu.org/licenses/old-licenses/lgpl-2.1.html) and its source can be downloaded [here](https://www.vmix.com/source/ffmpeglgpl.zip).

### Compilation Flags:
```bash
./configure --toolchain=msvc --enable-shared --disable-static --arch=amd64 --enable-zlib
./make
```

---

## 2. FFmpeg Command Line Utility (GPLv3)

This software utilises the [FFmpeg](http://ffmpeg.org/) command line software licensed under the [GPLv3](http://www.gnu.org/licenses/gpl.html). Its source can be downloaded [here](https://www.vmix.com/source/ffmpeggpl.zip). The command line software incorporates x264; the source code and licenses can be found in the download above.

### Compilation Flags:
```bash
./configure --enable-gpl --enable-version3 --enable-libx264 --enable-zlib --enable-nvenc --cpu=i686
./make
```

---

## 3. OpenMix Engine Integration

In OpenMix:
- Process management is handled via `src/main/ffmpeg.ts` (`FfmpegProcess`).
- Hardware encoding detects NVIDIA NVENC (`h264_nvenc`, `hevc_nvenc`) and falls back cleanly to software `libx264`.
- Streaming feeds are piped directly through `stdin` using fragmented MP4/MPEG-TS transport containers without intermediate disk writes, ensuring lowest possible latency.

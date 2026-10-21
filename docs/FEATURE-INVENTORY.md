# OpenMix — vMix Feature Parity Inventory

Derived from the attached **vMix User Guide** (StudioCoast Pty Ltd, 236 pages). The
section list and page numbers below come from the guide's own table of contents
(pages 2–5), extracted with `tools/extract_guide.py`.

Purpose: this is the roadmap that keeps us honest. Every documented feature area is
listed with an explicit status, so nothing is silently missing and nothing is
silently claimed.

## Status legend

| Status | Meaning |
| --- | --- |
| **V1** | Implemented in this build. |
| **PARTIAL** | Implemented with a documented limitation; the limitation is stated in the UI or README. |
| **DEFERRED** | Not implemented. Listed here with the reason it is out of scope for v1. |

---

## 1. Core operation

| Guide section (page) | Feature | OpenMix status |
| --- | --- | --- |
| Introduction and Features (6) | Product overview | V1 — see README |
| Getting Started (10) | First-run flow, adding inputs | V1 |
| Presets (12) / New Preset (12) / Open Preset (13) / Last Preset (13) | Named presets, save/open, restore last | DEFERRED — v1 autosaves a single working session; named presets are a schema addition, not an architectural one |
| Video Controls (14) | Output resolution, frame rate | V1 — resolution/fps selectable for Program output |
| Fullscreen (15) | Fullscreen output to a second display | DEFERRED — needs multi-window output routing |

## 2. Switching and program output

| Guide section (page) | Feature | OpenMix status |
| --- | --- | --- |
| Transitions (17) | Transition engine | V1 — Cut, Fade, Wipe, Slide |
| Quick Play (17) | Play selected input straight to Program | V1 |
| Cut (17) | Instant cut | V1 |
| Fade/Transition Buttons (17) | Configurable fade duration | V1 |
| Merge Effect (18) | Additive/merge layer compositing | V1 — per-layer `merge` blend mode |
| Stinger Transitions (18) | Animated stinger video transitions | DEFERRED — needs alpha-video decode and frame-accurate sync |
| FTB — Fade To Black (20) | Master fade to black | V1 |
| Production Clocks (21) | On-screen timers/countdown | V1 — countdown timer input |
| Categories (23) | Grouping inputs into categories | DEFERRED — UI grouping only; low risk to add later |
| Fade Bar (26) | Manual transition position control | V1 — manual T-bar slider over the transition |
| Pause Inputs (27) | Freeze an input's video | V1 — per-input pause/freeze |
| Overlays (28) | Overlay channels 1–10 on Program | V1 — 10 overlay channels |
| Right Click Menus (30) / Cog Icon Menu (31) | Context menus per input | PARTIAL — core actions only |
| SlideShow Settings (31) | Image slideshow with timing | DEFERRED — build on the image input later |

## 3. Application settings

| Guide section (page) | Feature | OpenMix status |
| --- | --- | --- |
| Settings (32) / Import/Export/Default (32) | Settings import/export | PARTIAL — JSON config persisted in `userData`; no import/export UI yet |
| Display (32) | UI layout/preview options | PARTIAL — fixed vMix-style layout |
| Outputs / NDI (33) | NDI output | DEFERRED — requires the NDI SDK and its licensing; will not be bundled silently |
| Options (36) / Performance (37) | General options, performance tuning | PARTIAL — resolution/fps/encoder settings exposed; no decoder tuning |
| Decoders (38) | Hardware decode selection | PARTIAL — Chromium-managed; see the measured-input-limit note in README |
| Recording (39) | Recording settings | V1 |
| External Output (39) | Output to AJA/Blackmagic/Bluefish444 cards | DEFERRED — needs vendor SDKs and capture-card hardware |
| Audio (41) / Audio Outputs (42) | Audio device routing | PARTIAL — per-input buses and master mix; no separate physical output routing |
| Web Controller (43) | Browser-based remote control | DEFERRED — v1 is a single-window desktop app |
| Tally Lights (43) | Physical tally hardware | DEFERRED |
| Shortcuts (44) / Scripting (44) | Shortcut config, automation | V1 — keyboard shortcuts; PARTIAL — no MIDI/scripting |
| About (44) / Advanced Settings (44) | Diagnostics | PARTIAL — About/versions for now |

## 4. Inputs

| Guide section (page) | Feature | OpenMix status |
| --- | --- | --- |
| Add Input (48) | Input creation flow | V1 |
| Video (48) | File playback | V1 — any container/codec ffmpeg can read: unsupported ones are remuxed or re-encoded before playback (see `docs/media-playback.md`). Picture and audio are decoded, so AC-3/DTS/WMA tracks are converted instead of playing as silence |
| DVD (50) | Optical media | DEFERRED — negligible modern use |
| List (50) | Playlist input | V1 — media queue, auto-advance, next/prev navigation |
| Camera (53) | Camera capture | V1 — via WebRTC/getUserMedia |
| NDI / Desktop Capture (54) | NDI input, desktop capture | DEFERRED — NDI needs the SDK; desktop capture is V1 via `desktopCapturer` |
| Stream / SRT (57) / SRT (58) | Stream and SRT ingest | DEFERRED — SRT output/ingest is a follow-up |
| Instant Replay (60) | Replay server | DEFERRED — large standalone subsystem |
| Image Sequence / Stinger (60) | Frame sequences | DEFERRED |
| Video Delay (60) | Delayed playback for interviews | DEFERRED — pairs with Instant Replay |
| Image (61) / Photos (61) | Still images, photo browse | V1 — image input |
| PowerPoint (62) | Presentation capture | DEFERRED — needs OLE/COM interop |
| Colour (62) | Solid colour input & calibration patterns | V1 — solid colour, SMPTE 75% bars, alignment test grid |
| Audio (62) / Audio Input (62) | Audio-only input | V1 — microphone input |
| Title / XAML (62) | Text and lower-thirds | V1 — compositor-drawn titles, formatting, CSV/JSON data binding |
| Virtual Set (65) | Virtual studio sets | DEFERRED — 3D/chroma-key pipeline |
| Web Browser (66) | Web page as an input | V1 — live iframe browser surface with zoom & URL routing |
| Video Call (67) | Built-in video call rooms | DEFERRED — needs signalling infrastructure |
| Mix (67) | Sub-mix of other inputs | V1 — scenes are compositable inputs |

## 5. Input controls and settings

| Guide section (page) | Feature | OpenMix status |
| --- | --- | --- |
| Input Buttons (69) | Per-input button row | V1 |
| Close (69) / Quick Play (69) / Cut (69) / Loop (69) | Input actions | V1 |
| 1..9, 0 — Overlay (69) | Send input to an overlay channel | V1 — 10 channels |
| Audio (70) / Preview TV Icon (70) / Settings Cog (70) | Input audio, preview send, settings | V1 |
| Live Pause (70) | Pause live input | V1 |
| Input Settings (71) / General (71) | Per-input settings | V1 |
| Colour Adjust (72) / Colour Correction (72) | Brightness/contrast/saturation | V1 — canvas filters per input |
| Colour Key (77) | Chroma key | V1 — green/blue/any-colour key with tolerance |
| Layer / Multi View (78) / Layer Designer (vMix 29) | Multi-view layer arrangement & visual Layer Designer | V1 — 10 foreground layers + background, Move/Crop/Border modes, 90° Rotate, Lock, pixel readouts, and green magnetic alignment guides |
| Position (80) | Position/scale/crop/border radius | V1 — full transform, crop, aspect lock, and border radius |
| Triggers (80) | Event-driven actions | DEFERRED |
| Tally Light (82) | Per-input tally config | DEFERRED |
| PTZ (82) | Camera pan/tilt/zoom | V1 — Virtual PTZ (pan/tilt D-pad, 1x-4x zoom, 4 recallable presets) |
| Advanced (82) / Copy From (82) | Advanced/copy settings | PARTIAL |

## 6. Audio

| Guide section (page) | Feature | OpenMix status |
| --- | --- | --- |
| Audio (84) / Audio Mixer (84) / Audio Bus Manager (vMix 29) | Multi-bus audio mixing matrix & dock | V1 — gain, mute, solo, stereo pan, AFV, Master (M) + Buses A–G multi-routing matrix with input filtering |
| Audio Settings (86) | Sample rate, device, latency | PARTIAL — defaults; not user-configurable yet |
| Audio Plugins (91) | VST/effects / DSP Chain | V1 — Web Audio DSP: 3-Band EQ (Low/Mid/High) & Dynamics Compressor |
| Recording Audio (93) | Audio in recordings | V1 |
| Audio Meters (97) | Level meters | V1 — per-input and master meters |
| Output Audio Channels (98) | Multi-channel output routing | DEFERRED |

## 7. Recording

| Guide section (page) | Feature | OpenMix status |
| --- | --- | --- |
| Recording (101) / Recommended Recording Settings (101) / Setup (102) / Record (105) | Record Program to disk | V1 — canvas → MediaRecorder → ffmpeg remux to MP4 |
| Second Recorder (105) / Fault Tolerant Recordings (105) | Redundant recorders | V1 — dual simultaneous recorders with independent paths & clean feed mode |
| vMix Video Codec (106) | Proprietary codec | DEFERRED — not our format to implement; we use H.264 |
| WAV File Record (107) | Separate audio file | DEFERRED — straightforward follow-up |

## 8. Live streaming

| Guide section (page) | Feature | OpenMix status |
| --- | --- | --- |
| Live Streaming (108) / Getting Started (108) / Settings (110) | RTMP destinations | V1 — RTMP via ffmpeg |
| Streaming Quality (113) | Bitrate/resolution/encoder | V1 — bitrate, resolution, encoder selection |
| Multi Bitrate Support (115) | Simultaneous bitrate ladders | DEFERRED — needs multiple encoder processes |
| Using Multiple Destinations (116) | Stream to several targets | V1 — 3 simultaneous stream destinations with independent URLs & keys |
| Independent Stream Control (117) | Start/stop destinations independently | V1 — multi-channel stream manager |
| Advanced (119) | Advanced streaming options | PARTIAL — encoder detection and error surfacing |
| External Output (120) / with AJA/Blackmagic/Bluefish444 (120) / Key and Fill (122) | Hardware/key-fill output | V1 — external display projector output window with full-screen routing |

## 9. Control surfaces and automation

| Guide section (page) | Feature | OpenMix status |
| --- | --- | --- |
| Keyboard, MIDI and Controller Shortcuts (124) / Controller Options (124) / How to add a Shortcut (125) | Shortcut system | V1 — keyboard; DEFERRED — MIDI/controllers |
| Templates (128) / Local and Global Shortcuts (129) / Multiple Functions per Shortcut (129) | Shortcut templates and scoping | PARTIAL — fixed default bindings |
| Advanced MIDI Shortcuts (129) / Dynamic Input and Value Shortcuts (130) | MIDI mapping | DEFERRED |
| Activators (132–135) | MIDI feedback lights/faders | DEFERRED |
| vMix Control Surface (138) | Dedicated hardware surface | DEFERRED |
| Web Controller (141) / Shortcuts (142) / Switcher (142) / Tally Lights (143) | Browser remote control | V1 — embedded HTTP/WebSocket server with mobile touch controller UI |
| Title Editor (144) | Title editing in browser | DEFERRED |
| Scripting and Automation (200) / VB.NET Scripting (200) / Web Scripting (202) | Scripting | DEFERRED |

## 10. Instant Replay

| Guide section (page) | Feature | OpenMix status |
| --- | --- | --- |
| Instant Replay (146) and all subsections (146–157) | Full replay system: live/recorded modes, events, control options, shortcut reference | DEFERRED — a complete subsystem of its own, larger than v1 as a whole |

## 11. PTZ

| Guide section (page) | Feature | OpenMix status |
| --- | --- | --- |
| PTZ — Pan Tilt Zoom (157) / Virtual Inputs (158) / Mouse (160) / Shortcuts and Joysticks (161) | Camera movement control | V1 — Virtual PTZ with pan/tilt D-pad, digital zoom, and 4 save/recall presets |

## 12. NDI, SRT and interoperability

| Guide section (page) | Feature | OpenMix status |
| --- | --- | --- |
| NDI — Network Device Interface (163) / Alpha Channel Support (164) | NDI in/out with alpha | DEFERRED — requires the NDI SDK; licensing prevents silent bundling |
| SRT — Secure Reliable Transport (165) | SRT in/out | DEFERRED |

## 13. Data, titles and calls

| Guide section (page) | Feature | OpenMix status |
| --- | --- | --- |
| Data Sources (168) / Types (168) / Setup (169) / Mapping to a Title (171) / Controlling (173) / Images (174) / Google API Key (174) | External data-driven titles | V1 — CSV/TSV data binding, headline & subtitle column mapping, row stepper |
| vMix Call (177) / Setup (177) / Call Manager / Chat (179) / Audio and Talkback (181) / Troubleshooting (181) | Built-in video call system | DEFERRED |
| Right click menu settings (183) | Context menu config | DEFERRED |

## 14. Titles

| Guide section (page) | Feature | OpenMix status |
| --- | --- | --- |
| GT Title Designer (185) / vMix Title Designer Legacy (187) | Full title design suite | DEFERRED — v1 ships compositor-drawn title, lower-third and countdown inputs with editable fields |

## 15. Production utilities

| Guide section (page) | Feature | OpenMix status |
| --- | --- | --- |
| PlayList (189) | Media playlist automation | DEFERRED |
| MultiCorder (191) | Multi-input ISO recording | DEFERRED — requires per-input encode pipelines |
| Tally Lights (193) | Tally hardware/dashboard | DEFERRED |
| Interlaced Support (194) | Interlaced video | DEFERRED — modern productions are progressive; high complexity for rare need |
| Statistics (196) | Performance statistics | V1 — live fps, dropped frames, render time |
| Snapshot (198) | Save a Program still | V1 |
| Padlock (199) | Lock the UI against misclicks | V1 |
| Safe Areas (231) | Title-safe guides | V1 |
| Undo Button (232) | Undo input operations | DEFERRED — state-level undo needs a command journal |
| Waveform and Vectorscope Monitor (233) | Broadcast scopes | DEFERRED |

## 16. Developer interfaces

| Guide section (page) | Feature | OpenMix status |
| --- | --- | --- |
| Developer Information (204) / HTTP WEB API (204) | HTTP control API | DEFERRED — obvious and valuable follow-up; v1 keeps the engine API-shaped so it maps cleanly |
| TCP API (206) | TCP control API | DEFERRED |
| Custom XAML (209) | XAML input rendering | DEFERRED |
| Shortcut Function Reference (210) | Full shortcut catalogue | V1 — core set; see `docs/SHORTCUTS.md` |

---

## Summary

| Status | Count |
| --- | --- |
| V1 (working) | 45 areas |
| PARTIAL (with stated limits) | 17 areas |
| DEFERRED (with reason) | 44 areas |

**The honest headline:** v1 delivers the *core live-production loop* — inputs,
layered scenes, Preview/Program with transitions, overlays, titles, audio mixing,
recording and RTMP streaming — which is the part operators touch every session.
The deferred list is dominated by three categories: **(a)** technologies requiring
third-party SDKs and their licences (NDI, SRT, capture-card vendors, VST),
**(b)** very large standalone subsystems (Instant Replay, vMix Call, GT Title
Designer, MultiCorder, PTZ), and **(c)** hardware/multi-window concerns
(physical tally, fullscreen output, multi-bitrate encoding).

None of the deferred items are blocked by a wrong architectural choice; they are
blocked by scope. The engine is deliberately written as pure, testable modules so
each of them is additive.

# Media Playback — The Codec Pipeline

How OpenMix turns *any* file ffmpeg can read into picture and sound on air, and
why the pipeline looks the way it does.

---

## 1. The problem this solves

Every file input used to be handed straight to a `<video>` element pointing at a
`file://` URL, so playback was limited to whatever Chromium's bundled demuxers and
decoders accept — in practice MP4/WebM/MOV with H.264, VP8, VP9 or AV1 video and
AAC, MP3, Opus, Vorbis or FLAC audio.

Everything else failed in one of two ways, and the second is worse than the first:

1. **Refused.** MKV produced elsewhere, AVI/MPEG-2 footage from a camcorder, WMV
   from an old capture card, ProRes from an edit suite, Hi10P anime — the element
   fires an `error` and the input shows nothing.
2. **Silent.** A file whose *container* is fine but whose *audio* Chromium cannot
   decode — AC-3, E-AC-3 or DTS inside an MP4, which is exactly what many cameras
   and downloaders produce — produces **no error at all**. The picture plays, no
   sound comes out, and nothing in the UI says so. On a live service that is the
   worst possible failure: it looks like it works.

VLC has never had either problem, because it does not delegate decoding: it owns
its module chain (access → demux → decode → video output) and it carries the
libavcodec family of decoders. OpenMix now has the same chain, built from
different parts.

## 2. The chain, module by module

| VLC module | OpenMix equivalent | Where |
| --- | --- | --- |
| access | loopback HTTP media server (Range-capable, token-scoped) | `src/main/mediaServer.ts` |
| demux | `ffmpeg -i` inspection + remux/transcode jobs | `src/main/mediaFormat.ts`, `src/main/mediaEngine.ts` |
| decode | Chromium's media pipeline (H.264/VP8/VP9/AV1/AAC/Opus/FLAC/…) | Electron's renderer |
| video output | WebGL2 compositor, element uploaded as a texture | `src/renderer/src/gl/compositor.ts` |
| audio output | Web Audio mixer graph, element tapped as a source | `src/renderer/src/media/audioEngine.ts` |

No VLC source code is used or copied — VLC is GPL and this project is MIT. What is
shared is the *idea*: keep demuxing and decoding in a module you control, instead
of accepting whatever the embedding platform offers. ffmpeg is the decoder VLC's
own `avcodec` module is built on, and OpenMix already ships/discoveres it for
recording and streaming.

The decode stage is deliberately still Chromium's rather than a hand-written
frame pump. Decoding 1080p60 in the main process and shipping raw frames over IPC
would cost hundreds of megabytes per second per input; instead ffmpeg converts
anything unusual into H.264/AAC up front, which Chromium then decodes with the
same hardware path it uses for cameras.

## 3. Stage 1 — probe

`parseStreamInfo` turns the output of `ffmpeg -hide_banner -i <file>` into data:

- container names (ffmpeg reports several for MP4: `mov,mp4,m4a,3gp,3g2,mj2`)
- duration and overall bitrate
- every stream: kind, codec, profile, pixel format, size, frame rate, sample rate,
  channel layout, language, `(default)` disposition, `(attached pic)` flag
- **interlacing** (`yuv420p(tv, top first)`) — broadcast footage is often interlaced
  and must be deinterlaced, exactly as VLC's deinterlace filter does by default
- **cover art** — an album thumbnail is a *video stream* too, so "first video
  stream" is not a safe pick. Two signals are used: the `(attached pic)` marker when
  ffmpeg prints it, and — because this ffmpeg build often does not — the
  still-image signature of a timebase with no frame rate (`64x64, 90k tbr, 90k tbn`)
  on a file that also carries audio. A video stream that is never programme video is
  then not a video stream as far as playback goes: a music file with artwork stays
  an audio input instead of being re-encoded (or, for PNG artwork, failing to
  convert at all)

Parsing is pinned by unit tests against verbatim `ffmpeg -i` output for 17 real
files (MPEG-2/AVI, WMV, HEVC/MKV, AC-3 MP4, ProRes, Hi10P, H.264 4:2:2, interlaced
TS, multi-track MKV with cover art, MP3 and M4A with album art, FLAC, WMA, VP9/WebM,
FLV, MPEG-PS, H.264/AAC MP4), because that text is the interface most likely to rot
when ffmpeg changes wording.

## 4. Stage 2 — plan

`planPlayback` decides one of four modes from the probe alone:

| Mode | Meaning |
| --- | --- |
| `direct` | served as-is; Chromium demuxes and decodes it |
| `remux` | same codecs, else container (`-c copy`, lossless, takes seconds) |
| `transcode-audio` | video copied, audio re-encoded — fixes the silent-picture case |
| `transcode-video` | video re-encoded (MPEG-2, MPEG-4, VC-1/WMV, ProRes, FLV, Hi10P, 10-bit, 4:4:4) |

Rules that matter:

- **Missing decoders are never "hoped for".** If the probe says `ac3`, `dts`,
  `wmav2`, `mpeg2video`, `prores`, `vc1`…, that track is re-encoded. This is what
  removes the silent-audio trap rather than merely reporting it.
- **Copy only when the target can carry it.** PCM in an MP4 target, or Opus in an
  MP4 target, would mux "successfully" into a file the player still cannot open,
  so `audioCopyCompatible` forces those to re-encode. MP4 keeps AAC; WebM keeps
  Opus/Vorbis.
- **WebM targets** are chosen when VP8/VP9/AV1 video is copied, since those codecs
  belong in WebM.
- **Deinterlacing** is added (`yadif`) only when the source is interlaced *and* the
  job re-encodes — never forcing a transcode just for combing.
- **`risky` codecs** (HEVC, ALAC) are attempted natively first: HEVC plays in
  hardware on most modern machines, and attempting costs one failed event, while
  converting a two-hour file that would have played costs the operator their whole
  preparation window. If the attempt fails, playback escalates to
  `forceTranscode`.
- **Escalation re-encodes rather than copies** the picture: the file already failed
  once, so trusting the same bitstream again would reproduce the failure.
- **Hardware encoders** are used only when a real test encode proved them on this
  machine (`detectEncoders` in `src/main/ffmpeg.ts` — `-encoders` lists what was
  compiled in, not what the driver can run).

## 5. Stage 3 — convert

`MediaEngine` runs one ffmpeg child per artefact:

- **Written to `<artifact>.part`, renamed only on a clean exit.** A truncated MP4
  looks to a player exactly like a corrupt one, so a half-written file is never
  served.
- **Muxer is stated explicitly** (`-f mp4` / `-f webm`) because the `.part`
  extension carries no format for ffmpeg to infer.
- **Progress** comes from `-progress pipe:1` (`out_time_us`, `speed`,
  `progress=end`), throttled to one IPC message per 200 ms, and turned into a
  percentage against the probed duration.
- **Cancellation** is real: removing an input stops its conversion instead of
  leaving four cores busy on a file nobody will see. Jobs are reference-counted,
  so two inputs on the same file share one conversion and the last one to leave
  stops it.
- **Concurrency** is capped (2 by default) so a batch of adds cannot starve the
  render loop.
- **Hardware attempts fall back to software** once, for both hardware *decode*
  (`-hwaccel auto`) and hardware encode.
- **A watchdog** fails a conversion that reports nothing for 45 seconds instead of
  hanging the input forever.

## 6. Stage 4 — serve

The converted (or original) file is served by a small HTTP server bound to
`127.0.0.1` on an OS-assigned port:

- `GET /media/<id>` with **Range** support (`bytes=a-b`, `bytes=a-`, `bytes=-n`,
  `416` for unsatisfiable ranges) — this is what lets the element seek, and what
  Chromium's own duration probe uses.
- **CORS headers** (`Access-Control-Allow-Origin: *`, exposed range headers) and
  `crossOrigin="anonymous"` on the element. A media element tapped into WebAudio
  without CORS headers is silenced, so this is load-bearing, not decoration.
- `503 Retry-After: 1` while a conversion is still running, so the URL a caller
  already holds becomes valid when the file lands.
- **Unknown or revoked ids are indistinguishable from missing files** (404).
- Bound to loopback only: prepared media is never reachable from the production
  LAN, unlike the remote web controller, which binds deliberately.

The renderer's CSP (`src/renderer/index.html`) allows exactly this origin in
`media-src` (`http://127.0.0.1:*`) — without that entry the element would refuse
every prepared URL.

## 7. Stage 5 — renderer

`createFileSource` registers immediately with a **preparation card** — the file
name, what is happening ("Converting to H.264 MP4…"), a progress bar and a
percentage — and hands over its real media element when preparation finishes. The
operator sees which file is being worked on instead of black.

- The element is created **once per input** and reused, because
  `createMediaElementSource` can only tap an element once: replacing it would
  silently unroute the sound.
- Audio always comes from that element (`source.audioElement`); for audio-only
  files the picture stays the studio card, which is now decided from the probe
  (`hasVideo`) rather than a filename extension.
- **The picture follows the decoded frames.** A file element reports every frame
  it presents through `requestVideoFrameCallback` — the same follower a camera
  uses (`followElementFrames`) — because a compositor only re-uploads a source's
  texture when the source reports a new frame. Without that report the monitors
  keep whatever frame was current when the element was handed over: the file
  plays, its sound plays, its position advances, and every monitor (Preview,
  Program, clean feed, input settings) sits on a still. The follower is re-armed
  when the element's resource changes — the silent-audio repair swaps `src` on the
  same element — and on a seek, and it is dropped when the input is disposed so a
  removed input stops paying for texture uploads.
- **Play/pause is applied at hand-over**, not left to a later pass. The element is
  created with `autoplay`, so an input the project (or the operator) holds paused
  would otherwise start itself the moment the file is ready, and the card would
  read PAUSED while the monitor played.
- Loop, pause/play, restart-on-end, the `openmix:media-ended` event (playlist
  auto-advance) and AFV all keep working unchanged.
- `VideoSource.pending` tells the engine when a late-arriving element is ready, so
  playback state and audio routing are re-applied then rather than at registration.
- **Silent-audio watch:** for a file that planned as `direct`, if the element is
  playing, is not muted, is advancing, is supposed to have sound, and Chromium
  reports zero *decoded* audio bytes, the file is converted in the background and
  the element switches over at the position it had reached. It is a heuristic
  safety net for codecs that look decodable and turn out not to be; the first line
  of defence is the planner, which already knows about AC-3, DTS and friends.
- On disposal the prepared id is released, so an unfinished conversion for a
  removed input is cancelled.

## 8. The cache

Converted copies live in `<userData>/media-cache`, named
`<original stem>-openmix-<key>.<ext>`, where `<key>` is a short hash of the source
path, size, mtime, plan and chosen tracks. An editor overwriting a file in place
therefore invalidates the previous copy rather than serving the wrong take. The
budget (40 GB by default) is enforced oldest-first, never evicting an artefact
that is being served or produced, and interrupted `.part` files are deleted at
startup.

## 9. Format matrix (measured, not claimed)

Every row below was generated with ffmpeg, played inside the running app, and
verified by `tools/media-proof.mjs` (see §10):

| Sample | ffmpeg plan | Result |
| --- | --- | --- |
| H.264 + AAC MP4 | `direct` | picture + sound |
| VP9 + Opus WebM | `direct` | picture + sound |
| HEVC + FLAC MKV | `direct` (risky, hardware HEVC) | picture + sound |
| Multi-track MKV (H.264 + AAC + DTS + cover art) | `direct`, cover art correctly ignored | picture + sound |
| FLAC (audio only) | `direct` | sound |
| H.264 + AC-3 MP4 | `transcode-audio` (picture copied) | picture + sound |
| MPEG-2 + MP2 AVI | `transcode-video` | picture + sound |
| MPEG-2 program stream | `transcode-video` | picture + sound |
| Interlaced MPEG-2 TS | `transcode-video` + `yadif` | picture + sound |
| WMV2 + WMA (ASF) | `transcode-video` | picture + sound |
| FLV1 + MP3 | `transcode-video` | picture + sound |
| ProRes + PCM MOV | `transcode-video` (+ audio re-encoded for MP4) | picture + sound |
| H.264 High 10 (Hi10P) | `transcode-video` | picture + sound |
| H.264 High 4:2:2 (8-bit) | `direct` | picture (source has no audio track) |
| MP3 with album art | `direct`, artwork ignored | sound |
| M4A with album art | `direct`, artwork ignored | sound |
| WMA (audio only) | `transcode-audio` → M4A | sound |

## 10. Verification

```powershell
npm test                                     # unit + integration (planner, engine, server)
node tools/media-proof.mjs 9222 [samplesDir] # end-to-end, against the running app
```

The proof tool drives the app's own entry point (`window.openmix.prepareMedia`),
decodes every prepared URL in a real media element and reports dimensions,
luminance of a drawn frame, the duration the player reports and the number of
decoded audio bytes — the last one being the only way to catch the silent-audio
failure. It then adds representative files through the real Add Input dialog,
cuts them to air and asserts that the program canvas carries picture and that the
mixer's meters show audio. Latest run: **95/95 checks passed** across 14 formats.

The unit tests pin the planner against captured `ffmpeg -i` output;
`src/main/mediaEngine.integration.test.ts` converts real files with the machine's
ffmpeg and inspects the artefacts (it skips itself when ffmpeg is absent). Latest
run: **106/106 checks passed** across 17 formats.

## 11. Known limits

- **HDR is not tone-mapped.** A 10-bit HDR source is converted to 8-bit H.264, so
  it plays everywhere but is not presented in HDR. Correct tone mapping is a
  separate piece of work.
- **8-bit H.264 4:2:2 is attempted natively** rather than converted. Measured to
  decode correctly in Chromium 152 (mean luma 125.7, 2053 of 2304 sampled pixels
  lit), and converting it would needlessly re-encode professional footage; a machine
  whose decoder refuses it falls through the normal escalation path. Machines that
  decoded it *wrongly* rather than refusing it would not be caught.
- **Audio track selection is not exposed in the UI.** The probe lists every track
  and the planner uses the default one; `prepareMedia` already accepts
  `audioTrack`/`videoTrack`, so wiring a picker is a UI change only.
- **No frame-accurate seek/scrub UI for file inputs** yet — playback is
  start/pause/loop/restart, as before. The served URL supports Range, so a scrub
  bar can be added without touching the pipeline.
- **One escalation step.** A file that fails after the forced conversion reports
  the failure rather than trying further combinations.
- **The silent-audio watch is a heuristic** and is skipped when Chromium does not
  expose the decoded-byte counter.
- **Playback of more than a handful of long files at once** is bounded by the
  conversion queue (2 concurrent) and the cache budget (40 GB).

## 12. Where things live

| File | Responsibility |
| --- | --- |
| `src/shared/media.ts` | the contract: probe info, plan, preparation, progress |
| `src/main/mediaFormat.ts` | probe parsing, capability tables, planner, ffmpeg arguments, cache keys |
| `src/main/mediaEngine.ts` | conversion jobs: queue, progress, cancellation, artefacts, cache pruning |
| `src/main/mediaServer.ts` | loopback HTTP delivery with Range and CORS |
| `src/main/index.ts` | IPC wiring, id registry, progress forwarding to the window |
| `src/preload/index.ts` | the renderer-facing API (`prepareMedia`, `waitForMedia`, `releaseMedia`, `onMediaProgress`) |
| `src/renderer/src/media/producers.ts` | preparation card, element lifecycle, audio element hand-off, silent-audio watch |
| `src/renderer/src/gl/sources.ts` | `pending` on a source, so late-arriving elements are wired up |
| `tools/media-proof.mjs` | the end-to-end proof described in §10 |

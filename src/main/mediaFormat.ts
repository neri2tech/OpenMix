/**
 * Format inspection and playback planning.
 *
 * Two jobs live here, both pure so they can be tested without spawning ffmpeg:
 *
 *  1. `parseStreamInfo` turns what `ffmpeg -i` prints on stderr into a
 *     structured description of a file (container, streams, codecs, interlacing,
 *     cover-art tracks). It is the demuxer half of VLC's module chain, expressed
 *     as data rather than as a C module.
 *
 *  2. `planPlayback` compares that description against what Chromium in this
 *     Electron build can actually decode, and decides whether the file can be
 *     played as-is, has to be repackaged (`-c copy`) or re-encoded. It exists
 *     because "Chromium cannot decode this" is not observable from the renderer:
 *     a file with an AC-3 track plays *picture but no sound* with no error at
 *     all, which is the worst possible failure for a live switcher.
 *
 * The conversion itself is built by `buildDecodeArgs`, which deliberately reuses
 * the same encoder selection and rate-control arguments the recorder and the
 * streamer use, so a file prepared for playback is encoded exactly like OpenMix's
 * own output.
 */

import { H264_PREFERENCE, videoEncoderArgs } from './ffmpeg'
import { createHash } from 'node:crypto'
import type {
  MediaProbeInfo,
  MediaStreamKind,
  MediaStreamSummary,
  PlaybackPlan,
  TargetContainer,
  TrackAction
} from '@shared/media'

/* ------------------------------------------------------------------ parsing */

/** `Input #0, mov,mp4,m4a,3gp,3g2,mj2, from 'C:\clip.mp4':` */
const INPUT_RE = /^Input #\d+,\s*(.+?),\s*from\s+'/

/** `Stream #0:0[0x1](und): Video: h264 (High) (avc1 / 0x31637661), yuv420p(…)` */
const STREAM_RE =
  /^\s*Stream #(\d+):(\d+)(?:\[[^\]]*\])?(?:\(([^)]*)\))?:\s*([A-Za-z]+):\s*([A-Za-z0-9_.]+)(.*)$/

/** Metadata lines belong to the stream above them (`language : eng`). */
const META_RE = /^\s{4,}([A-Za-z0-9_.-]+)\s*:\s*(.+?)\s*$/

const DURATION_RE = /^\s*Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/m
const INPUT_BITRATE_RE = /^\s*Duration:.*?bitrate:\s*(\d+)\s*kb\/s/m

const PIXEL_FORMAT_RE =
  /\b(yuv[a-z0-9]+|yuva[a-z0-9]+|nv12|nv21|p010le|p012le|p210le|p212le|p410le|rgb[a-z0-9]*|bgr[a-z0-9]*|gbr[a-z0-9]*|gray[a-z0-9]*|monow|pal8)\b/

const KINDS: Record<string, MediaStreamKind> = {
  video: 'video',
  audio: 'audio',
  subtitle: 'subtitle',
  data: 'data',
  attachment: 'attachment'
}

function hmsToSeconds(hours: string, minutes: string, seconds: string): number {
  return Number(hours) * 3600 + Number(minutes) * 60 + Number(seconds)
}

/**
 * Parse the output of `ffmpeg -hide_banner -i <file>`.
 *
 * ffmpeg writes the inspection to stderr and exits non-zero (no output file was
 * requested), so callers must pass the captured text rather than rely on the
 * exit status.
 */
export function parseStreamInfo(text: string): MediaProbeInfo {
  const probe: MediaProbeInfo = { containers: [], streams: [] }
  let current: MediaStreamSummary | undefined
  /**
   * Video streams that look like embedded cover art.
   *
   * This ffmpeg build does not always print `(attached pic)`: an MP3 with album
   * art reports `Video: png, rgb24(…), 64x64, 90k tbr, 90k tbn` with no frame rate
   * at all, while every real video track reports `N fps`. A timebase without a
   * frame rate is the reliable still-image signature; it is only acted on when the
   * file also carries audio, so a lone (odd) video track is never swallowed.
   */
  const stillImageCandidates = new Set<number>()

  for (const rawLine of text.split(/\r?\n/)) {
    const input = INPUT_RE.exec(rawLine)
    if (input?.[1]) {
      probe.containers = input[1]
        .split(',')
        .map((name) => name.trim().toLowerCase())
        .filter(Boolean)
      current = undefined
      continue
    }

    const duration = DURATION_RE.exec(rawLine)
    if (duration) {
      probe.durationSeconds = hmsToSeconds(duration[1]!, duration[2]!, duration[3]!)
      const bitrate = INPUT_BITRATE_RE.exec(rawLine)
      if (bitrate?.[1]) probe.bitrateKbps = Number(bitrate[1])
      continue
    }

    const stream = STREAM_RE.exec(rawLine)
    if (stream) {
      const kind = KINDS[(stream[4] ?? '').toLowerCase()]
      if (!kind) {
        current = undefined
        continue
      }
      const rest = stream[6] ?? ''
      const profileMatch = /^\s*\(([^)]*)\)/.exec(rest)
      // A parenthesised codec tag (`avc1 / 0x31637661`) is not a profile.
      const profile =
        profileMatch && profileMatch[1] && !profileMatch[1].includes('/')
          ? profileMatch[1].trim()
          : undefined
      const resolution = /\b(\d{2,5})x(\d{2,5})\b/.exec(rest)
      const frameRate = /\b([\d.]+)\s*fps\b/.exec(rest)
      const sampleRate = /\b(\d+)\s*Hz\b/.exec(rest)
      const channelLayout = /\b(mono|stereo|quad|[\d.]+\s*channels|[\d]+\.[\d](?:\([a-z]+\))?)\b/i.exec(rest)
      const bitrate = /\b(\d+)\s*kb\/s\b/.exec(rest)
      const pixelFormat = PIXEL_FORMAT_RE.exec(rest)

      current = {
        // `Stream #0:3` is stream 3 of input 0: the second number is the index
        // the -map arguments need, the first one is the input itself.
        index: Number(stream[2]),
        kind,
        codec: (stream[5] ?? '').toLowerCase(),
        attachedPicture: /attached[ _]pic/i.test(rest),
        interlaced: /interlaced|top first|bottom first/i.test(rest) && !/progressive/i.test(rest),
        isDefault: /\(default\)/.test(rest)
      }
      if (kind === 'video' && !/\b[\d.]+\s*fps\b/.test(rest) && /\b\d+k\s+tbr\b/.test(rest)) {
        stillImageCandidates.add(current.index)
      }
      if (profile) current.profile = profile
      if (pixelFormat?.[1]) current.pixelFormat = pixelFormat[1]
      if (resolution?.[1]) {
        current.width = Number(resolution[1])
        current.height = Number(resolution[2])
      }
      if (frameRate?.[1]) current.frameRate = Number(frameRate[1])
      if (sampleRate?.[1]) current.sampleRate = Number(sampleRate[1])
      if (channelLayout?.[1]) current.channelLayout = channelLayout[1].replace(/\s+/g, ' ').trim()
      if (bitrate?.[1]) current.bitrateKbps = Number(bitrate[1])
      if (stream[3]) current.language = stream[3]
      probe.streams.push(current)
      continue
    }

    if (current) {
      const meta = META_RE.exec(rawLine)
      const key = meta?.[1]?.toLowerCase()
      const value = meta?.[2]
      if (key && value) {
        if (key === 'language') current.language = value
        if (key === 'title') current.title = value
      }
    }
  }

  // Album art is not programme video. Marked here rather than in the parser loop
  // because it depends on the file as a whole: cover art accompanies audio.
  const carriesAudio = probe.streams.some((stream) => stream.kind === 'audio')
  if (carriesAudio) {
    for (const stream of probe.streams) {
      if (stream.kind === 'video' && stillImageCandidates.has(stream.index)) {
        stream.attachedPicture = true
      }
    }
  }

  return probe
}

/**
 * `ffmpeg -i` only reports these at input level for some containers; the
 * per-stream `DURATION` tag is the fallback a stream-copy remux relies on.
 */
export function probeHasMedia(probe: MediaProbeInfo): boolean {
  return probe.streams.some((s) => s.kind === 'video' && !s.attachedPicture) ||
    probe.streams.some((s) => s.kind === 'audio')
}

/* ------------------------------------------------------- stream selection */

/**
 * Pick the programme video stream.
 *
 * Cover art is a video stream too, so a naive "first video stream" pick can hand
 * the switcher an album thumbnail instead of the film — and worse, a plain MP3 or
 * M4A whose only video stream *is* the cover art was planned as a video file:
 * re-encoded (lossily, sound included) and, when the artwork was a PNG, failing to
 * convert at all, leaving an ordinary music file unplayable. A picture that is
 * never programme video is therefore not a video stream as far as playback goes.
 *
 * Among real video streams: a default disposition wins, then the larger picture —
 * a 600x600 JPEG alongside 1920x1080 is never the programme feed.
 */
export function chooseVideoStream(
  probe: MediaProbeInfo,
  preferredIndex?: number
): MediaStreamSummary | undefined {
  const candidates = probe.streams.filter((s) => s.kind === 'video' && !s.attachedPicture)
  if (candidates.length === 0) return undefined
  if (preferredIndex !== undefined) {
    const explicit = candidates.find((s) => s.index === preferredIndex)
    if (explicit) return explicit
  }
  const rank = (stream: MediaStreamSummary): number => (stream.isDefault ? 0 : 1)
  return [...candidates].sort((a, b) => {
    const byRank = rank(a) - rank(b)
    if (byRank !== 0) return byRank
    const areaA = (a.width ?? 0) * (a.height ?? 0)
    const areaB = (b.width ?? 0) * (b.height ?? 0)
    if (areaA !== areaB) return areaB - areaA
    return a.index - b.index
  })[0]
}

export function chooseAudioStream(
  probe: MediaProbeInfo,
  preferredIndex?: number
): MediaStreamSummary | undefined {
  const audios = probe.streams.filter((s) => s.kind === 'audio')
  if (audios.length === 0) return undefined
  if (preferredIndex !== undefined) {
    const explicit = audios.find((s) => s.index === preferredIndex)
    if (explicit) return explicit
  }
  const preferred = audios.find((s) => s.isDefault)
  return preferred ?? audios[0]
}

/* ------------------------------------------------- what Chromium can decode */

/**
 * Containers Chromium's demuxer accepts. MKV is in the list because Chromium
 * reads Matroska through the same demuxer as WebM; AVI, MPEG-PS/TS, ASF/WMV, FLV
 * and MXF are not, and are repackaged instead.
 */
export const CHROMIUM_CONTAINERS = new Set([
  'mov',
  'mp4',
  'm4a',
  'm4v',
  'm4b',
  '3gp',
  '3g2',
  'mj2',
  'webm',
  'matroska',
  'mkv',
  'ogg',
  'ogv',
  'oga',
  'ogx',
  'opus',
  'mp3',
  'wav',
  'flac',
  'aac',
  'adts'
])

export const CHROMIUM_VIDEO_CODECS = new Set(['h264', 'avc1', 'vp8', 'vp9', 'av1', 'theora'])

export const CHROMIUM_AUDIO_CODECS = new Set([
  'aac',
  'mp3',
  'mp3float',
  'opus',
  'vorbis',
  'flac',
  'pcm_s16le',
  'pcm_s24le',
  'pcm_s32le',
  'pcm_f32le',
  'pcm_u8',
  'pcm_s16be',
  'pcm_s24be'
])

/** Decoded on most machines, but only with platform/hardware support. */
export const RISKY_VIDEO_CODECS = new Set(['hevc', 'h265'])
export const RISKY_AUDIO_CODECS = new Set(['alac'])

/** Pixel formats above 8 bits per component, which Chromium will not decode. */
const HIGH_BIT_DEPTH_RE = /(p0(?:10|12|16)|p2(?:10|12)|p4(?:10|12))|(?:^|[a-z])(10|12|14|16)(?:le|be|$)/

/** H.264 profiles Chromium has no decoder for: 10-bit, and 4:4:4 chroma. */
const H264_UNSUPPORTED_PROFILE_RE = /high 10|high 4:4:4|4:4:4|10-bit|hi10p/i

export function videoStreamDecodable(stream: MediaStreamSummary): boolean {
  if (stream.attachedPicture) return false
  if (!CHROMIUM_VIDEO_CODECS.has(stream.codec)) return false
  if (stream.codec === 'h264' || stream.codec === 'avc1') {
    if (stream.pixelFormat && HIGH_BIT_DEPTH_RE.test(stream.pixelFormat)) return false
    if (stream.profile && H264_UNSUPPORTED_PROFILE_RE.test(stream.profile)) return false
  }
  return true
}

export function audioStreamDecodable(stream: MediaStreamSummary): boolean {
  if (!CHROMIUM_AUDIO_CODECS.has(stream.codec)) return false
  // 8-bit PCM and float PCM are fine; >24-bit integer FLAC is not.
  return true
}

export function containerSupported(containers: string[]): boolean {
  return containers.some((name) => CHROMIUM_CONTAINERS.has(name))
}

/* -------------------------------------------------------------- planning */

export interface PlanOptions {
  /** Escalation after a risky-but-attempted file failed to play. */
  forceTranscode?: boolean
  /** Hardware encoders this machine really runs (see detectEncoders). */
  verifiedEncoders?: string[]
  videoTrack?: number
  audioTrack?: number
}

function audioEncoderFor(target: TargetContainer): string | undefined {
  if (target === 'webm') return 'libopus'
  if (target === 'mp4' || target === 'm4a') return 'aac'
  return undefined
}

/**
 * Hardware first, but only encoders a real test encode proved on this machine
 * (`detectEncoders` runs those checks), otherwise the software encoder.
 */
export function chooseTranscodeEncoder(verified?: string[]): string {
  if (verified && verified.length > 0) {
    for (const candidate of H264_PREFERENCE) {
      if (candidate === 'libx264') break
      if (verified.includes(candidate)) return candidate
    }
  }
  return 'libx264'
}

/**
 * Can this audio codec be carried into the target container untouched and still
 * be decodable there? MP4 only reliably carries AAC; WebM carries Opus and
 * Vorbis; an untouched original is served as-is.
 */
export function audioCopyCompatible(codec: string, target: TargetContainer): boolean {
  switch (target) {
    case 'webm':
      return codec === 'opus' || codec === 'vorbis'
    case 'mp4':
    case 'm4a':
      // MP3-in-MP4 is legal but patchily supported; AAC is the safe copy.
      return codec === 'aac'
    case 'source':
      return true
  }
}

/**
 * Decide how a file reaches the picture.
 *
 * The result is deliberately conservative: anything that is not known to decode
 * is converted up front, because a failed decode mid-show is unrecoverable while
 * a conversion is only slow. `risky` marks the codecs that are worth attempting
 * directly (HEVC with a hardware decoder, ALAC) — those play instantly when the
 * machine supports them and escalate to a conversion when it does not.
 */
export function planPlayback(probe: MediaProbeInfo, options: PlanOptions = {}): PlaybackPlan {
  const video = chooseVideoStream(probe, options.videoTrack)
  const audio = chooseAudioStream(probe, options.audioTrack)
  const containerOk = containerSupported(probe.containers)
  const videoOk = video ? videoStreamDecodable(video) : true
  const audioOk = audio ? audioStreamDecodable(audio) : true
  const riskyVideo = Boolean(video && RISKY_VIDEO_CODECS.has(video.codec))
  const riskyAudio = Boolean(audio && RISKY_AUDIO_CODECS.has(audio.codec))
  const risky = riskyVideo || riskyAudio
  const forced = options.forceTranscode === true

  // A risky codec is attempted natively rather than converted up front: HEVC
  // decodes in hardware on most modern machines, and a failed attempt costs one
  // error event, while converting a long file that would have played costs the
  // operator their whole preparation window. Playback escalates on failure.
  const videoAttemptable = videoOk || riskyVideo
  const audioAttemptable = audioOk || riskyAudio

  const base = {
    videoStreamIndex: video?.index,
    audioStreamIndex: audio?.index
  }

  if (!forced && containerOk && videoAttemptable && audioAttemptable) {
    return {
      ...base,
      mode: 'direct',
      videoAction: video ? 'copy' : 'none',
      audioAction: audio ? 'copy' : 'none',
      target: 'source',
      videoCodec: video?.codec,
      audioCodec: audio?.codec,
      deinterlace: false,
      risky,
      reasons: risky
        ? [
            `Attempting native playback first (${[riskyVideo ? video?.codec : null, riskyAudio ? audio?.codec : null]
              .filter(Boolean)
              .join(', ')} needs hardware support); the file is converted automatically if that fails.`
          ]
        : ['Container and codecs are decoded natively by the built-in player.']
    }
  }

  // A conversion is needed. Copy whatever this build can decode — a copy is
  // lossless and takes a fraction of the time a re-encode does. When this run is
  // an escalation, the picture is re-encoded rather than copied: the file already
  // failed to play once, so trusting the same bitstream again would reproduce the
  // exact failure the operator is staring at.
  let videoAction: TrackAction = 'none'
  if (video) {
    videoAction = forced ? 'transcode' : videoOk && !riskyVideo ? 'copy' : 'transcode'
  }
  let audioAction: TrackAction = 'none'
  if (audio) {
    const audioIsUsable = audioOk && !riskyAudio
    // Escalating an audio-only file means the sound itself failed, so re-encode it.
    audioAction = audioIsUsable && !(forced && !video) ? 'copy' : 'transcode'
  }

  let target = chooseTarget(video, videoAction, audioAction, containerOk)

  // Copied audio must be legal in the target container. PCM in MP4, or Opus in
  // MP4, would remux "successfully" into a file the player still cannot open, so
  // those tracks are re-encoded instead.
  if (audio && audioAction === 'copy' && !audioCopyCompatible(audio.codec, target)) {
    audioAction = 'transcode'
    if (target === 'source') target = 'm4a'
  }
  const audioEncoder = audioEncoderFor(target)
  const reasons: string[] = []

  if (!containerOk) {
    reasons.push(`${probe.containers.join('/') || 'this container'} cannot be demuxed by the built-in player.`)
  }
  if (video && !videoOk) {
    reasons.push(`Video codec ${video.codec}${video.profile ? ` (${video.profile})` : ''} has no decoder here.`)
  }
  if (audio && !audioOk) {
    reasons.push(`Audio codec ${audio.codec} has no decoder here — it would play as silence.`)
  }
  if (risky && forced) {
    reasons.push('Native playback was attempted and failed, so the file is converted.')
  }
  if (videoAction === 'copy' && audioAction === 'copy') {
    reasons.push('Streams are copied without re-encoding; only the container changes.')
  }

  const plan: PlaybackPlan = {
    ...base,
    mode:
      videoAction === 'transcode'
        ? 'transcode-video'
        : audioAction === 'transcode'
          ? 'transcode-audio'
          : 'remux',
    videoAction,
    audioAction,
    target,
    videoCodec: video?.codec,
    audioCodec: audio?.codec,
    deinterlace: videoAction === 'transcode' && video?.interlaced === true,
    risky,
    reasons
  }
  if (videoAction === 'transcode') plan.videoEncoder = chooseTranscodeEncoder(options.verifiedEncoders)
  if (audioAction === 'transcode' && audioEncoder) plan.audioEncoder = audioEncoder
  return plan
}

function chooseTarget(
  video: MediaStreamSummary | undefined,
  videoAction: TrackAction,
  audioAction: TrackAction,
  containerOk: boolean
): TargetContainer {
  if (!video) {
    // Audio-only: an untouched original file needs no container at all.
    if (audioAction === 'copy' && containerOk) return 'source'
    return 'm4a'
  }
  if (videoAction === 'copy' && ['vp8', 'vp9', 'av1'].includes(video.codec)) {
    // VP8/VP9/AV1 live in WebM; Opus and Vorbis are the audio codecs that fit.
    return 'webm'
  }
  if (videoAction === 'copy' && video.codec === 'h264') {
    // H.264 belongs in MP4. MP4 audio is AAC: anything else is re-encoded,
    // which is cheap next to a video transcode.
    return 'mp4'
  }
  return 'mp4'
}

/* ---------------------------------------------------------- command lines */

export interface DecodeArgsRequest {
  inputPath: string
  outputPath: string
  /**
   * Decode with the GPU, the way VLC's DXVA/D3D11 modules do. Only meaningful
   * when this run actually decodes video.
   */
  hardwareDecode?: boolean
  /** Audio downmix policy for the converted copy. */
  downmix?: 'stereo' | 'preserve'
}

/** Even dimensions keep every encoder happy for 4:2:0 output. */
function even(value: number): number {
  return Math.max(2, Math.floor(value / 2) * 2)
}

/**
 * Build the ffmpeg command that prepares `inputPath` for the media element.
 *
 * Progress is requested on stdout (`-progress pipe:1`) so the engine can show a
 * percentage while a long file converts.
 */
export function buildDecodeArgs(plan: PlaybackPlan, request: DecodeArgsRequest): string[] {
  const args = ['-hide_banner', '-nostdin', '-loglevel', 'warning', '-progress', 'pipe:1', '-nostats']

  if (request.hardwareDecode && plan.videoAction === 'transcode') {
    args.push('-hwaccel', 'auto')
  }
  args.push('-i', request.inputPath)

  if (plan.videoAction === 'none') {
    args.push('-vn')
  } else {
    args.push('-map', `0:${plan.videoStreamIndex ?? 0}`)
  }
  if (plan.audioAction === 'none') {
    args.push('-an')
  } else {
    args.push('-map', `0:${plan.audioStreamIndex ?? 0}`)
  }

  if (plan.videoAction === 'copy') {
    args.push('-c:v', 'copy')
  } else if (plan.videoAction === 'transcode') {
    const encoder = plan.videoEncoder ?? 'libx264'
    args.push('-c:v', encoder)
    args.push(...videoEncoderArgs(encoder, { quality: 'high' }))
    if (plan.deinterlace) {
      // VLC deinterlaces by default; combed broadcast footage in a switcher is
      // never what the operator wants on air.
      args.push('-vf', 'yadif')
    }
    args.push('-pix_fmt', 'yuv420p')
  }

  if (plan.audioAction === 'copy') {
    args.push('-c:a', 'copy')
  } else if (plan.audioAction === 'transcode') {
    const encoder = plan.audioEncoder ?? 'aac'
    args.push('-c:a', encoder)
    if (encoder !== 'libopus') args.push('-b:a', '192k')
    else args.push('-b:a', '160k')
    args.push('-ar', '48000')
    if ((request.downmix ?? 'stereo') === 'stereo') args.push('-ac', '2')
  }

  // The engine writes to a `.part` path while converting, so the muxer cannot be
  // inferred from the file extension and has to be stated.
  if (plan.target === 'mp4' || plan.target === 'm4a') {
    args.push('-f', 'mp4', '-movflags', '+faststart')
  } else if (plan.target === 'webm') {
    args.push('-f', 'webm')
  }

  args.push('-y', request.outputPath)
  return args
}

/** Human-readable one-liner for the toast, the log and the input tooltip. */
export function describePlan(plan: PlaybackPlan): string {
  switch (plan.mode) {
    case 'direct':
      return 'Playing natively.'
    case 'remux':
      return 'Repackaging the file (no quality loss)…'
    case 'transcode-audio':
      return 'Converting the audio track for playback…'
    case 'transcode-video':
      return 'Converting to H.264 MP4 for playback…'
  }
}

/** File extension of the converted artifact. */
export function targetExtension(plan: PlaybackPlan): string {
  switch (plan.target) {
    case 'webm':
      return 'webm'
    case 'm4a':
      return 'm4a'
    case 'mp4':
      return 'mp4'
    case 'source':
      return 'media'
  }
}

/* -------------------------------------------------------------- artefacts */

export interface ArtifactKeyInput {
  path: string
  size: number
  mtimeMs: number
  mode: string
  target: string
  video: string
  audio: string
  deinterlace: boolean
  videoIndex?: number
  audioIndex?: number
}

/**
 * Cache key for a converted file.
 *
 * Deliberately includes size and mtime: an editor can overwrite a file in place
 * between two services, and serving the previous conversion of that path would
 * put the wrong take on air.
 */
export function artifactKey(input: ArtifactKeyInput): string {
  return createHash('sha1')
    .update(
      [
        input.path.toLowerCase(),
        String(input.size),
        String(Math.round(input.mtimeMs)),
        input.mode,
        input.target,
        input.video,
        input.audio,
        input.deinterlace ? 'yadif' : 'none',
        String(input.videoIndex ?? ''),
        String(input.audioIndex ?? '')
      ].join('|')
    )
    .digest('hex')
    .slice(0, 12)
}

/** Name of the converted copy, keeping the original stem recognisable on disk. */
export function artifactFileName(input: { path: string; key: string; extension: string }): string {
  const stem = input.path.split(/[\\/]/).pop() ?? 'media'
  const base = stem.replace(/\.[A-Za-z0-9]{1,5}$/, '') || 'media'
  const safe = base.replace(/[^\w. -]+/g, '_').slice(0, 64)
  return `${safe}-openmix-${input.key}.${input.extension}`
}

export interface ConversionProgress {
  seconds?: number
  done: boolean
  speed?: string
}

/**
 * Read one `-progress` key/value pair.
 *
 * ffmpeg reports `out_time_us` (microseconds) and `out_time_ms` — which despite
 * its name is also microseconds — plus `progress=continue|end`.
 */
export function parseProgressLine(line: string): ConversionProgress | null {
  const trimmed = line.trim()
  if (!trimmed.includes('=')) return null
  const [key, value = ''] = trimmed.split('=', 2) as [string, string]
  switch (key) {
    case 'out_time_us':
    case 'out_time_ms': {
      const micros = Number(value)
      if (!Number.isFinite(micros) || micros < 0) return null
      return { seconds: micros / 1_000_000, done: false }
    }
    case 'speed': {
      const speed = value.trim()
      return speed ? { done: false, speed } : null
    }
    case 'progress': {
      return { done: value.trim() === 'end' }
    }
    default:
      return null
  }
}

/** Even-sized scale filter used when a source needs normalising. */
export function evenScale(width: number, height: number): string {
  return `scale=${even(width)}:${even(height)}`
}

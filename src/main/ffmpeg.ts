/**
 * ffmpeg integration.
 *
 * The renderer produces a WebM/Matroska stream via MediaRecorder; this module
 * owns the ffmpeg child processes that remux it to MP4 and push it to RTMP.
 *
 * The pure helpers (argument construction, encoder parsing) are exported so they
 * can be unit-tested without spawning anything.
 */

import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdir, stat } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import type { EncoderInfo, ProcessStatus } from '@shared/types'

export type { EncoderInfo, ProcessStatus }

/** Hardware encoders, best first. `libx264` is the software fallback. */
export const H264_PREFERENCE = ['h264_nvenc', 'h264_qsv', 'h264_amf', 'libx264'] as const

/** Parse `ffmpeg -encoders` output. */
export function parseEncoders(output: string): string[] {
  const names: string[] = []
  for (const line of output.split(/\r?\n/)) {
    // Rows look like: " V....D h264_nvenc           NVIDIA NVENC H.264 encoder"
    // The header legend (" V..... = Video") also matches a naive pattern, so the
    // captured token must look like an encoder name.
    const match = /^\s*[A-Z.]{6}\s+(\S+)\s/.exec(line)
    const name = match?.[1]
    if (name && /^[A-Za-z0-9_]+$/.test(name)) names.push(name)
  }
  return names
}

export function chooseEncoder(available: string[]): { name: string; hardware: boolean } {
  for (const candidate of H264_PREFERENCE) {
    if (available.includes(candidate)) {
      return { name: candidate, hardware: candidate !== 'libx264' }
    }
  }
  return { name: 'libx264', hardware: false }
}

/* ------------------------------------------------------------ command lines */

export interface RecordCommandOptions {
  outputPath: string
  /** Report whether the incoming stream is already H.264. */
  videoIsH264: boolean
  encoder?: string
  audioBitrateKbps?: number
  /** Track recording mode */
  trackMode?: 'video_audio' | 'video_only' | 'video_audio_separate' | 'audio_only'
  /** Companion audio file path when recording separate audio */
  separateAudioPath?: string
  width?: number
  height?: number
  fps?: number
  videoCodec?: string | null
  encoderPreset?: string
  quality?: 'high' | 'medium' | 'low' | 'lossless'
  customBitrateKbps?: number
  audioCodec?: string
  audioSampleRate?: number
  useHardwareEncoder?: boolean
  faultTolerant?: boolean
  profile?: string
  /** Hardware encoders proven by a real test encode; others fall back to software. */
  verifiedEncoders?: string[]
}

/** Encoder families the argument builders know how to drive. */
export type EncoderFamily =
  | 'x264'
  | 'x265'
  | 'nvenc'
  | 'qsv'
  | 'amf'
  | 'vp9'
  | 'vp8'
  | 'svtav1'
  | 'prores'
  | 'wmv'
  | 'mpeg4'
  | 'other'

export function encoderFamily(enc: string): EncoderFamily {
  const e = enc.toLowerCase()
  if (e === 'libx264') return 'x264'
  if (e === 'libx265') return 'x265'
  if (e.endsWith('_nvenc')) return 'nvenc'
  if (e.endsWith('_qsv')) return 'qsv'
  if (e.endsWith('_amf')) return 'amf'
  if (e === 'libvpx-vp9') return 'vp9'
  if (e === 'libvpx') return 'vp8'
  if (e === 'libsvtav1' || e === 'libaom-av1') return 'svtav1'
  if (e.startsWith('prores')) return 'prores'
  if (e === 'wmv2' || e === 'wmv1') return 'wmv'
  if (e === 'mpeg4') return 'mpeg4'
  return 'other'
}

/** Lower-cased container extension of an output path (without the dot). */
export function containerOf(path: string): string {
  const match = /\.([A-Za-z0-9]+)$/.exec(path.trim())
  return (match?.[1] ?? '').toLowerCase()
}

const X264_PRESETS = [
  'ultrafast',
  'superfast',
  'veryfast',
  'faster',
  'fast',
  'medium',
  'slow',
  'slower',
  'veryslow',
  'placebo'
]

function nvencPreset(preset?: string): string {
  if (!preset) return 'p4'
  if (/^p[1-7]$/i.test(preset)) return preset.toLowerCase()
  const map: Record<string, string> = {
    ultrafast: 'p1',
    superfast: 'p2',
    veryfast: 'p3',
    faster: 'p3',
    fast: 'p4',
    medium: 'p4',
    slow: 'p5',
    slower: 'p6',
    veryslow: 'p7',
    placebo: 'p7'
  }
  return map[preset.toLowerCase()] ?? 'p4'
}

function x264Preset(preset?: string): string {
  if (preset && X264_PRESETS.includes(preset.toLowerCase())) return preset.toLowerCase()
  return 'veryfast'
}

function svtPreset(preset?: string): string {
  if (preset && /^\d+$/.test(preset)) return String(Math.min(13, Number(preset)))
  const idx = preset ? X264_PRESETS.indexOf(preset.toLowerCase()) : -1
  // ultrafast..placebo -> 12..4
  return String(idx < 0 ? 8 : Math.max(4, 12 - idx))
}

type Quality = 'high' | 'medium' | 'low' | 'lossless'

export interface VideoEncoderArgOptions {
  kbps?: number
  quality?: Quality
  preset?: string
  /** Live streaming wants CBR; recording wants quality-driven or capped VBR. */
  live?: boolean
}

/** Rate-control and compatibility arguments for one video encoder. */
export function videoEncoderArgs(enc: string, options: VideoEncoderArgOptions = {}): string[] {
  const family = encoderFamily(enc)
  const quality = options.quality ?? 'high'
  const kbps = options.kbps && options.kbps > 0 ? Math.round(options.kbps) : undefined
  const crfMap = { lossless: 14, high: 18, medium: 23, low: 28 }
  const crf = crfMap[quality] ?? 20
  const live = options.live === true
  const cap = kbps ? (live ? kbps : Math.round(kbps * 1.5)) : 0
  const rate = (): string[] => [
    '-b:v',
    `${kbps}k`,
    '-maxrate',
    `${cap}k`,
    '-bufsize',
    `${(kbps ?? 0) * 2}k`
  ]

  switch (family) {
    case 'prores': {
      const profile = quality === 'lossless' ? '3' : quality === 'high' ? '2' : '1'
      return ['-profile:v', profile, '-vendor', 'apl0', '-pix_fmt', 'yuv422p10le']
    }
    case 'x264':
    case 'x265':
      return [
        '-preset',
        x264Preset(options.preset),
        ...(kbps ? rate() : ['-crf', String(crf)]),
        ...(live && family === 'x264' ? ['-tune', 'zerolatency', '-bf', '0'] : []),
        '-pix_fmt',
        'yuv420p'
      ]
    case 'nvenc':
      return [
        '-preset',
        nvencPreset(options.preset),
        ...(kbps
          ? ['-rc', live ? 'cbr' : 'vbr', ...rate()]
          : ['-rc', 'vbr', '-cq', String(crf), '-b:v', '0']),
        '-pix_fmt',
        'yuv420p'
      ]
    case 'qsv':
      return kbps
        ? [...rate(), '-look_ahead', '0']
        : ['-global_quality', String(crf), '-look_ahead', '0']
    case 'amf':
      return kbps
        ? ['-quality', 'balanced', '-rc', live ? 'cbr' : 'vbr_peak', ...rate()]
        : ['-quality', 'balanced', '-rc', 'cqp', '-qp_i', String(crf), '-qp_p', String(crf + 2)]
    case 'vp9':
      return [
        '-deadline',
        'realtime',
        '-cpu-used',
        '6',
        '-row-mt',
        '1',
        ...(kbps ? ['-b:v', `${kbps}k`] : ['-crf', String(crf + 12), '-b:v', '0']),
        '-pix_fmt',
        'yuv420p'
      ]
    case 'vp8':
      return [
        '-deadline',
        'realtime',
        '-cpu-used',
        '5',
        ...(kbps ? ['-b:v', `${kbps}k`] : ['-crf', String(crf + 6), '-b:v', '12M']),
        '-pix_fmt',
        'yuv420p'
      ]
    case 'svtav1':
      return [
        '-preset',
        svtPreset(options.preset),
        ...(kbps ? ['-b:v', `${kbps}k`] : ['-crf', String(crf + 12)]),
        '-pix_fmt',
        'yuv420p'
      ]
    case 'wmv':
    case 'mpeg4': {
      const fallbackRate = { lossless: 20000, high: 12000, medium: 6000, low: 3000 }[quality]
      return ['-b:v', `${kbps ?? fallbackRate}k`, '-pix_fmt', 'yuv420p']
    }
    default:
      return kbps ? ['-b:v', `${kbps}k`] : []
  }
}

type AudioName = 'aac' | 'libopus' | 'libmp3lame' | 'pcm_s16le' | 'pcm_s24le' | 'wmav2'

function normaliseAudio(codec?: string): AudioName {
  switch ((codec ?? '').toLowerCase()) {
    case 'opus':
    case 'libopus':
      return 'libopus'
    case 'mp3':
    case 'libmp3lame':
      return 'libmp3lame'
    case 'pcm_s16le':
    case 'pcm':
      return 'pcm_s16le'
    case 'pcm_s24le':
      return 'pcm_s24le'
    case 'wmav2':
      return 'wmav2'
    default:
      return 'aac'
  }
}

/** Pick an audio codec the target container can actually hold. */
export function audioCodecFor(container: string, requested?: string): AudioName {
  const codec = normaliseAudio(requested)
  switch (container) {
    case 'webm':
      return 'libopus'
    case 'wmv':
    case 'asf':
      return 'wmav2'
    case 'wav':
      return codec === 'pcm_s24le' ? 'pcm_s24le' : 'pcm_s16le'
    case 'avi':
      return codec === 'aac' || codec === 'libopus' ? 'libmp3lame' : codec
    case 'mp4':
    case 'm4v':
    case 'ts':
      // AAC or MP3 only; Opus/PCM/WMA are not reliably muxable here.
      return codec === 'libmp3lame' ? codec : 'aac'
    case 'mov':
    case 'flv':
      return codec === 'aac' || codec === 'libmp3lame' ? (container === 'mov' ? 'aac' : codec) : 'aac'
    case 'mkv':
    case 'mka':
      return codec === 'wmav2' ? 'aac' : codec
    default:
      return codec === 'wmav2' ? 'aac' : codec
  }
}

/** Audio encoder arguments for a given container. */
export function audioArgs(
  container: string,
  requested: string | undefined,
  bitrateKbps: number,
  sampleRate?: number,
  stereo = false
): string[] {
  const codec = audioCodecFor(container, requested)
  const out = ['-c:a', codec]
  if (!codec.startsWith('pcm')) out.push('-b:a', `${bitrateKbps}k`)
  if (sampleRate) out.push('-ar', String(sampleRate))
  if (stereo) out.push('-ac', '2')
  return out
}

/** Every real encoder named in an argument list (copy excluded). */
export function collectEncoders(args: string[]): string[] {
  const names = new Set<string>()
  for (let i = 0; i < args.length - 1; i++) {
    if (args[i] === '-c:v' || args[i] === '-c:a') {
      const value = args[i + 1]
      if (value && value !== 'copy') names.add(value)
    }
  }
  return [...names]
}

const COPY_CONTAINERS = ['mp4', 'mov', 'mkv', 'ts', 'avi']

/** Hardware encoders are only used when a real test encode proved they work. */
const isHardware = (name: string): boolean => /_(nvenc|qsv|amf)$/.test(name)

export function resolveEncoder(
  requestedCodec: string | null | undefined,
  fallback?: string,
  verifiedHw?: string[]
): string {
  const usable = (name: string, soft: string): string =>
    !isHardware(name) || !verifiedHw || verifiedHw.includes(name) ? name : soft
  const fb = usable(fallback || 'libx264', 'libx264')
  if (!requestedCodec || requestedCodec === 'auto') return fb
  const c = requestedCodec.toLowerCase()
  switch (c) {
    case 'h264':
    case 'avc':
      return fb.includes('h264') ? fb : 'libx264'
    case 'hevc':
    case 'h265':
      if (fb.includes('nvenc')) return usable('hevc_nvenc', 'libx265')
      if (fb.includes('qsv')) return usable('hevc_qsv', 'libx265')
      if (fb.includes('amf')) return usable('hevc_amf', 'libx265')
      return 'libx265'
    case 'av1':
      if (fb.includes('nvenc')) return usable('av1_nvenc', 'libsvtav1')
      if (fb.includes('qsv')) return usable('av1_qsv', 'libsvtav1')
      if (fb.includes('amf')) return usable('av1_amf', 'libsvtav1')
      return 'libsvtav1'
    case 'prores':
      return 'prores_ks'
    case 'vp9':
      return 'libvpx-vp9'
    case 'vp8':
      return 'libvpx'
    case 'wmv':
    case 'wmv2':
      return 'wmv2'
    default:
      return requestedCodec
  }
}

/** Pick a video encoder that is valid inside the target container. */
function recordVideoEncoder(container: string, options: RecordCommandOptions): string {
  const raw = options.useHardwareEncoder === false ? 'libx264' : options.encoder
  const wanted = resolveEncoder(options.videoCodec, raw, options.verifiedEncoders)
  const family = encoderFamily(wanted)
  switch (container) {
    case 'webm':
      return ['vp9', 'vp8', 'svtav1'].includes(family) ? wanted : 'libvpx-vp9'
    case 'wmv':
    case 'asf':
      return 'wmv2'
    case 'avi':
      return family === 'prores' || family === 'vp9' || family === 'vp8' ? 'libx264' : wanted
    case 'mkv':
      return wanted
    case 'mov':
      return family === 'vp9' || family === 'vp8' ? 'libx264' : wanted
    default:
      // mp4, ts and anything else: ProRes and VPx do not belong here.
      return family === 'prores' || family === 'vp9' || family === 'vp8' ? 'libx264' : wanted
  }
}

/** ffmpeg needs even dimensions for 4:2:0 output. */
function evenScale(width: number, height: number): string {
  const w = Math.max(2, Math.floor(width / 2) * 2)
  const h = Math.max(2, Math.floor(height / 2) * 2)
  return `scale=${w}:${h}`
}

function h264Profile(enc: string, profile?: string): string[] {
  if (!profile) return []
  const family = encoderFamily(enc)
  const isH264 = enc === 'libx264' || enc.startsWith('h264_')
  if (!isH264 || family === 'other') return []
  let prof = profile.toLowerCase().replace('h264', '')
  if (!['baseline', 'main', 'high'].includes(prof)) return []
  if (family === 'nvenc' && prof === 'baseline') prof = 'main'
  return ['-profile:v', prof]
}

/**
 * Build the ffmpeg args that turn the incoming MediaRecorder stream into an MP4/MKV/MOV/TS/AVI/WebM/WMV.
 *
 * When the recorder already produced H.264 and no resolution scaling or transcoding is requested,
 * the video is copied rather than re-encoded to save CPU. Copy is only used for containers that
 * can hold the stream; the codec and audio choices are always validated against the container.
 */
export function buildRecordArgs(options: RecordCommandOptions): string[] {
  const args = [
    '-hide_banner',
    '-loglevel',
    'error',
    '-fflags',
    '+genpts',
    '-probesize',
    '10M',
    '-analyzeduration',
    '5M',
    '-f',
    'matroska',
    '-i',
    'pipe:0'
  ]
  const trackMode = options.trackMode ?? 'video_audio'
  const isVideoOnly = trackMode === 'video_only'
  const isAudioOnly = trackMode === 'audio_only'
  const container = containerOf(options.outputPath)

  if (isAudioOnly) {
    args.push('-vn')
    const requested = options.audioCodec ?? (container === 'wav' ? 'pcm_s16le' : 'aac')
    args.push(...audioArgs(container, requested, options.audioBitrateKbps ?? 192, options.audioSampleRate))
    args.push('-y', options.outputPath)
    return args
  }

  // Check if resolution or fps transformation or non-copy codec was requested
  const hasScaling = Boolean(options.width && options.height)
  const hasFpsChange = Boolean(options.fps && options.fps > 0)
  const isExplicitTranscode = Boolean(
    options.videoCodec && options.videoCodec !== 'auto' && options.videoCodec !== 'copy'
  )
  const canCopy = COPY_CONTAINERS.includes(container)
  const requiresReencode =
    hasScaling || hasFpsChange || isExplicitTranscode || !options.videoIsH264 || !canCopy

  if (hasScaling) {
    args.push('-vf', evenScale(options.width as number, options.height as number))
  }
  if (hasFpsChange) {
    args.push('-r', String(options.fps))
  }

  if (!requiresReencode && options.videoIsH264) {
    args.push('-c:v', 'copy')
  } else {
    const chosen = recordVideoEncoder(container, options)
    args.push(
      '-c:v',
      chosen,
      ...videoEncoderArgs(chosen, {
        kbps: options.customBitrateKbps,
        quality: options.quality,
        preset: options.encoderPreset
      }),
      ...h264Profile(chosen, options.profile)
    )
    if (encoderFamily(chosen) === 'x265' || chosen.startsWith('hevc_')) {
      if (container === 'mp4' || container === 'mov') args.push('-tag:v', 'hvc1')
    }
    if ((encoderFamily(chosen) === 'x264' || chosen.startsWith('h264_')) && container === 'avi') {
      args.push('-tag:v', 'H264')
    }
  }

  if (isVideoOnly) {
    args.push('-an')
  } else {
    const requested = options.audioCodec ?? (container === 'wav' ? 'pcm_s16le' : 'aac')
    args.push(...audioArgs(container, requested, options.audioBitrateKbps ?? 192, options.audioSampleRate))
  }

  if (container === 'mp4' || container === 'mov') {
    if (options.faultTolerant) {
      args.push('-movflags', '+frag_keyframe+empty_moov+default_base_moof')
    } else {
      args.push('-movflags', '+faststart')
    }
  }

  args.push('-y', options.outputPath)

  if (trackMode === 'video_audio_separate' && options.separateAudioPath) {
    args.push('-vn')
    const sepContainer = containerOf(options.separateAudioPath)
    const requested = sepContainer === 'wav' ? 'pcm_s16le' : 'aac'
    args.push(
      ...audioArgs(sepContainer, requested, options.audioBitrateKbps ?? 192, options.audioSampleRate)
    )
    args.push('-y', options.separateAudioPath)
  }

  return args
}

export interface StreamCommandOptions {
  url: string
  streamKey: string
  videoIsH264: boolean
  encoder?: string
  videoBitrateKbps?: number
  audioBitrateKbps?: number
  width?: number
  height?: number
  fps?: number
  videoCodec?: string | null
  encoderPreset?: string
  keyframeIntervalSec?: number
  audioCodec?: string
  audioSampleRate?: number
  useHardwareEncoder?: boolean
  profile?: string
  /** Hardware encoders proven by a real test encode; others fall back to software. */
  verifiedEncoders?: string[]
}

/** Schemes the streaming pipeline can push to. */
export const STREAM_SCHEMES = ['rtmp://', 'rtmps://', 'srt://', 'udp://'] as const

export function isSupportedStreamUrl(url: string): boolean {
  const lower = url.trim().toLowerCase()
  return STREAM_SCHEMES.some((scheme) => lower.startsWith(scheme))
}

/**
 * Streaming always re-encodes: MediaRecorder keyframes are not aligned to the ingest's
 * expected GOP, so copying the stream produces rejected or choppy broadcasts.
 */
export function buildStreamArgs(options: StreamCommandOptions): string[] {
  const args = [
    '-hide_banner',
    '-loglevel',
    'warning',
    '-fflags',
    '+genpts',
    '-probesize',
    '5M',
    '-analyzeduration',
    '2M',
    '-f',
    'matroska',
    '-i',
    'pipe:0'
  ]

  const lowerUrl = options.url.trim().toLowerCase()
  const isMpegTs = lowerUrl.startsWith('srt://') || lowerUrl.startsWith('udp://')
  const fps = options.fps && options.fps > 0 ? options.fps : 30

  if (options.width && options.height) {
    args.push('-vf', evenScale(options.width, options.height))
  }
  args.push('-r', String(fps))

  const raw = options.useHardwareEncoder === false ? 'libx264' : options.encoder
  let chosen = resolveEncoder(options.videoCodec, raw, options.verifiedEncoders)
  const family = encoderFamily(chosen)
  const isH264Enc = chosen === 'libx264' || chosen.startsWith('h264_')
  const isHevcEnc = family === 'x265' || chosen.startsWith('hevc_')
  if (!(isH264Enc || (isMpegTs && isHevcEnc))) {
    // RTMP/FLV only carries H.264 reliably; other codecs are not valid ingest formats.
    chosen = resolveEncoder('h264', raw, options.verifiedEncoders)
  }
  const vBitrate = options.videoBitrateKbps ?? 4500
  args.push(
    '-c:v',
    chosen,
    ...videoEncoderArgs(chosen, { kbps: vBitrate, preset: options.encoderPreset, live: true }),
    ...h264Profile(chosen, options.profile)
  )

  // Enforce regular Keyframe Interval (GOP) for broadcast streaming services
  const keyframeIntervalSec = options.keyframeIntervalSec ?? 2
  const gop = Math.max(1, Math.round(fps * keyframeIntervalSec))
  args.push('-g', String(gop), '-keyint_min', String(gop))

  args.push(
    ...audioArgs(
      isMpegTs ? 'mpegts' : 'flv',
      options.audioCodec ?? 'aac',
      options.audioBitrateKbps ?? 160,
      options.audioSampleRate ?? 48000,
      true
    )
  )

  if (isMpegTs) {
    args.push('-f', 'mpegts')
  } else {
    args.push('-flvflags', 'no_duration_filesize', '-f', 'flv')
  }

  args.push(destination(options.url, options.streamKey))
  return args
}

/** Join an ingest URL and stream key the way streaming services expect. */
export function destination(url: string, streamKey: string): string {
  const base = url.trim().replace(/\/+$/, '')
  const key = streamKey.trim().replace(/^\/+/, '')
  if (!key) return base
  const lower = base.toLowerCase()
  if (lower.startsWith('srt://')) {
    // SRT has no path component; carry the key as the stream id.
    return `${base}${base.includes('?') ? '&' : '?'}streamid=${encodeURIComponent(key)}`
  }
  if (lower.startsWith('udp://')) return base
  return `${base}/${key}`
}

/* ------------------------------------------------------------ process runner */

export type ProcessState = 'idle' | 'running' | 'failed'

/**
 * A long-lived ffmpeg process fed from the renderer.
 *
 * Two behaviours matter here and are easy to get wrong:
 *  - a failed spawn must surface immediately, not on the first write;
 *  - backpressure from `stdin.write` must be awaited, or ffmpeg's buffer grows
 *    without bound and the process is killed by the OS mid-recording.
 */
export class FfmpegProcess {
  private child: ChildProcessWithoutNullStreams | null = null
  private status: ProcessStatus = { state: 'idle', log: [] }
  private stderrBuffer = ''
  private exitHandlers: Array<(code: number | null, error?: string) => void> = []
  private bytesWritten = 0
  private chunksCount = 0

  constructor(
    private readonly ffmpegPath: string,
    private readonly args: string[],
    private readonly label: string
  ) {}

  get totalBytesWritten(): number {
    return this.bytesWritten
  }

  get totalChunks(): number {
    return this.chunksCount
  }

  start(): void {
    if (this.child) return
    this.bytesWritten = 0
    this.chunksCount = 0
    this.child = spawn(this.ffmpegPath, this.args, { windowsHide: true })
    this.status = { state: 'running', log: [], startedAt: Date.now() }

    // Prevent unhandled EPIPE on stdin if ffmpeg closes early
    this.child.stdin.on('error', (err: NodeJS.ErrnoException) => {
      if (err.code !== 'EPIPE' && err.code !== 'ERR_STREAM_DESTROYED') {
        this.status.log.push(`stdin error: ${err.message}`)
      }
    })

    this.child.stderr.setEncoding('utf8')
    this.child.stderr.on('data', (chunk: string) => {
      this.stderrBuffer += chunk
      const lines = this.stderrBuffer.split(/\r?\n/)
      this.stderrBuffer = lines.pop() ?? ''
      for (const line of lines) {
        if (!line.trim()) continue
        this.status.log.push(line)
        if (this.status.log.length > 200) this.status.log.shift()
      }
    })

    this.child.on('error', (error) => {
      this.status = {
        ...this.status,
        state: 'failed',
        error: `${this.label} could not start: ${error.message}`
      }
      this.emitExit(null, this.status.error)
    })

    this.child.on('close', (code) => {
      // Flush a trailing partial stderr line so the final error is not lost.
      if (this.stderrBuffer.trim()) this.status.log.push(this.stderrBuffer.trim())
      this.stderrBuffer = ''
      const abnormal = code !== 0 && this.status.state === 'running'
      let errorMessage = this.status.error
      if (abnormal) {
        // Detect AVERROR_INVALIDDATA (3199971767 / -1094995529) or early EOF on pipe:0
        const isInvalidData =
          code === 3199971767 ||
          code === -1094995529 ||
          this.status.log.some(
            (l) => l.includes('Invalid data found') || l.includes('EBML header parsing failed')
          )
        if (isInvalidData && this.bytesWritten < 2048) {
          errorMessage = `${this.label} was stopped before sufficient data was received (${this.bytesWritten} bytes). Please record for at least 1-2 seconds.`
        } else {
          errorMessage = `${this.label} exited with code ${code}. ${this.status.log.slice(-6).join(' ')}`.trim()
        }
      }
      this.status = {
        ...this.status,
        state: abnormal ? 'failed' : 'idle',
        error: errorMessage
      }
      this.emitExit(code, this.status.error)
    })
  }

  private emitExit(code: number | null, error?: string): void {
    const handlers = this.exitHandlers
    this.exitHandlers = []
    for (const handler of handlers) handler(code, error)
  }

  onExit(handler: (code: number | null, error?: string) => void): void {
    this.exitHandlers.push(handler)
  }

  /** Write a MediaRecorder chunk, respecting backpressure. */
  async write(chunk: Uint8Array): Promise<void> {
    const child = this.child
    if (!child || child.stdin.destroyed) return
    const buffer = Buffer.isBuffer(chunk)
      ? chunk
      : Buffer.from(chunk.buffer, chunk.byteOffset, chunk.byteLength)
    this.bytesWritten += buffer.byteLength
    this.chunksCount += 1
    if (!child.stdin.write(buffer)) {
      await new Promise<void>((resolve) => {
        const done = (): void => {
          child.stdin.off('drain', done)
          child.off('close', done)
          resolve()
        }
        child.stdin.once('drain', done)
        // If ffmpeg dies while we wait, do not hang forever.
        child.once('close', done)
      })
    }
  }

  /** Close stdin and wait for ffmpeg to finish writing the file. */
  async stop(timeoutMs = 20000): Promise<{ code: number | null; error?: string; bytesWritten: number }> {
    const child = this.child
    if (!child) return { code: null, bytesWritten: this.bytesWritten }
    const bytesAtStop = this.bytesWritten
    const finished = new Promise<{ code: number | null; error?: string; bytesWritten: number }>((resolve) => {
      this.onExit((code, error) => resolve({ code, error, bytesWritten: bytesAtStop }))
    })
    try {
      if (!child.stdin.destroyed) {
        child.stdin.end()
      }
    } catch {
      // Already closed.
    }
    const timeout = new Promise<{ code: number | null; error?: string; bytesWritten: number }>((resolve) =>
      setTimeout(() => {
        try {
          child.kill()
        } catch {
          // Already gone.
        }
        resolve({ code: null, error: `${this.label} did not exit within ${timeoutMs}ms.`, bytesWritten: bytesAtStop })
      }, timeoutMs)
    )
    const result = await Promise.race([finished, timeout])
    this.child = null
    return result
  }

  getStatus(): ProcessStatus {
    return { ...this.status, log: [...this.status.log] }
  }

  kill(): void {
    if (!this.child) return
    try {
      this.child.kill()
    } catch {
      // Already gone.
    }
    this.child = null
    this.status = { ...this.status, state: 'idle' }
  }
}

/* --------------------------------------------------------------- discovery */

export function candidateFfmpegPaths(): string[] {
  const candidates: string[] = []
  if (process.env['OPENMIX_FFMPEG']) candidates.push(process.env['OPENMIX_FFMPEG'])
  candidates.push('ffmpeg')
  if (process.platform === 'win32') {
    const localAppData = process.env['LOCALAPPDATA']
    if (localAppData) {
      candidates.push(join(localAppData, 'Microsoft', 'WinGet', 'Links', 'ffmpeg.exe'))
    }
  }
  return candidates
}

/**
 * Prove a hardware encoder works by encoding a few frames. `ffmpeg -encoders` only lists
 * what was compiled in, not what the machine's GPU can run.
 */
export async function verifyEncoder(ffmpegPath: string, encoder: string): Promise<boolean> {
  const result = await runCapture(
    ffmpegPath,
    [
      '-hide_banner',
      '-loglevel',
      'error',
      '-f',
      'lavfi',
      '-i',
      'color=c=black:s=320x240:r=10:d=0.5',
      '-frames:v',
      '5',
      '-c:v',
      encoder,
      '-f',
      'null',
      '-'
    ],
    8000
  )
  return result.ok
}

/** Locate ffmpeg and interrogate its encoders. */
export async function detectEncoders(): Promise<EncoderInfo> {
  for (const candidate of candidateFfmpegPaths()) {
    const path = candidate === 'ffmpeg' ? candidate : existsSync(candidate) ? candidate : null
    if (!path) continue
    const result = await runCapture(path, ['-hide_banner', '-encoders'])
    if (!result.ok) continue
    const version = await runCapture(path, ['-hide_banner', '-version'])
    const available = parseEncoders(result.stdout)
    const hardwareCandidates = available.filter((name) =>
      /^(h264|hevc|av1)_(nvenc|qsv|amf)$/.test(name)
    )
    const checks = await Promise.all(
      hardwareCandidates.map(async (name) => ((await verifyEncoder(path, name)) ? name : null))
    )
    const verified = checks.filter((name): name is string => name !== null)
    const usable = available.filter((name) => !isHardware(name) || verified.includes(name))
    const chosen = chooseEncoder(usable)
    return {
      available,
      verified,
      preferred: chosen.name,
      hardware: chosen.hardware,
      ffmpegPath: path,
      version: version.ok ? (version.stdout.split(/\r?\n/)[0] ?? null) : null
    }
  }
  return { available: [], verified: [], preferred: 'libx264', hardware: false, ffmpegPath: null, version: null }
}

interface CaptureResult {
  ok: boolean
  stdout: string
  stderr: string
  code: number | null
}

export function runCapture(command: string, args: string[], timeoutMs = 10000): Promise<CaptureResult> {
  return new Promise((resolve) => {
    let stdout = ''
    let stderr = ''
    let settled = false
    const child = spawn(command, args, { windowsHide: true })
    const timer = setTimeout(() => {
      if (settled) return
      settled = true
      try {
        child.kill()
      } catch {
        // Already gone.
      }
      resolve({ ok: false, stdout, stderr: `${command} timed out`, code: null })
    }, timeoutMs)

    child.stdout?.setEncoding('utf8')
    child.stderr?.setEncoding('utf8')
    child.stdout?.on('data', (chunk: string) => {
      stdout += chunk
    })
    child.stderr?.on('data', (chunk: string) => {
      stderr += chunk
    })
    child.on('error', (error) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      resolve({ ok: false, stdout, stderr: error.message, code: null })
    })
    child.on('close', (code) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      resolve({ ok: code === 0, stdout, stderr, code })
    })
  })
}

/** Probe a media file for duration and dimensions, used to size file inputs. */
export async function probeMedia(
  ffmpegPath: string,
  filePath: string
): Promise<{ durationSeconds?: number; width?: number; height?: number }> {
  const result = await runCapture(
    ffmpegPath,
    ['-hide_banner', '-i', filePath],
    12000
  )
  // ffmpeg prints stream info to stderr and exits non-zero without an output.
  const text = `${result.stdout}\n${result.stderr}`
  const duration = /Duration:\s*(\d+):(\d+):(\d+\.\d+)/.exec(text)
  const video = /Stream #\d+:\d+.*?Video:.*?(\d{2,5})x(\d{2,5})/.exec(text)
  const parsed: { durationSeconds?: number; width?: number; height?: number } = {}
  if (duration) {
    parsed.durationSeconds =
      Number(duration[1]) * 3600 + Number(duration[2]) * 60 + Number(duration[3])
  }
  if (video) {
    parsed.width = Number(video[1])
    parsed.height = Number(video[2])
  }
  return parsed
}

export async function ensureDirectory(dir: string): Promise<void> {
  if (!existsSync(dir)) await mkdir(dir, { recursive: true })
}

export async function fileSizeBytes(path: string): Promise<number | null> {
  try {
    const info = await stat(path)
    return info.size
  } catch {
    return null
  }
}

export function ensureParentDirectory(filePath: string): Promise<void> {
  return ensureDirectory(dirname(filePath))
}

import { describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync, writeFileSync, chmodSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  FfmpegProcess,
  buildRecordArgs,
  buildStreamArgs,
  chooseEncoder,
  destination,
  parseEncoders,
  probeDirectoryWritable,
  summariseStreamFailure
} from './ffmpeg'

const SAMPLE_ENCODERS = `
Encoders:
 V..... = Video
 ------
 V....D libx264              libx264 H.264 / AVC / MPEG-4 AVC / MPEG-4 part 10 (codec h264)
 V....D libx265              libx265 H.265 / HEVC (codec hevc)
 V....D h264_amf             AMD AMF H.264 Encoder (codec h264)
 V....D h264_nvenc           NVIDIA NVENC H.264 encoder (codec h264)
 V....D h264_qsv             H.264 (Intel Quick Sync Video) (codec h264)
 A....D aac                  AAC (Advanced Audio Coding)
`

describe('parseEncoders', () => {
  it('extracts encoder names from the listing', () => {
    const names = parseEncoders(SAMPLE_ENCODERS)
    expect(names).toContain('libx264')
    expect(names).toContain('h264_nvenc')
    expect(names).toContain('h264_qsv')
    expect(names).toContain('h264_amf')
  })

  it('ignores headers and separators', () => {
    const names = parseEncoders(SAMPLE_ENCODERS)
    expect(names).not.toContain('Encoders:')
    expect(names).not.toContain('=')
  })

  it('returns nothing for unrelated output', () => {
    expect(parseEncoders('ffmpeg version 7.0\n')).toEqual([])
  })

  it('keeps encoder names that contain a hyphen', () => {
    // Regression: an earlier `[A-Za-z0-9_]+` filter dropped every hyphenated
    // encoder, so the app told operators their ffmpeg "lacks libvpx-vp9" and
    // refused to record WebM on a build that has it.
    const listing = `
Encoders:
 V..... = Video
 ------
 V..... libvpx               libvpx VP8 (codec vp8)
 V....D libvpx-vp9           libvpx VP9 (codec vp9)
 V....D libaom-av1           libaom AV1 (codec av1)
 V..... vp9_qsv              VP9 video (Intel Quick Sync Video acceleration) (codec vp9)
`
    const names = parseEncoders(listing)
    expect(names).toContain('libvpx-vp9')
    expect(names).toContain('libaom-av1')
    expect(names).toContain('libvpx')
    expect(names).toContain('vp9_qsv')
    // Dots and slashes are still not encoder names.
    expect(parseEncoders(' V..... = Video\n')[0]).toBeUndefined()
  })
})

describe('chooseEncoder', () => {
  it('prefers NVENC when available', () => {
    const chosen = chooseEncoder(['libx264', 'h264_nvenc', 'h264_qsv'])
    expect(chosen).toEqual({ name: 'h264_nvenc', hardware: true })
  })

  it('falls back through the preference order', () => {
    expect(chooseEncoder(['libx264', 'h264_qsv']).name).toBe('h264_qsv')
    expect(chooseEncoder(['libx264', 'h264_amf']).name).toBe('h264_amf')
  })

  it('uses libx264 when no hardware encoder exists', () => {
    expect(chooseEncoder(['libx264', 'libx265'])).toEqual({ name: 'libx264', hardware: false })
  })

  it('still returns a usable encoder when nothing matched', () => {
    // ffmpeg builds effectively always ship libx264; this asserts we never
    // return undefined and leave the caller to crash.
    expect(chooseEncoder([]).name).toBe('libx264')
  })
})

describe('destination', () => {
  it('joins URL and key with a single slash', () => {
    expect(destination('rtmp://a.example/live', 'key')).toBe('rtmp://a.example/live/key')
    expect(destination('rtmp://a.example/live/', '/key')).toBe('rtmp://a.example/live/key')
  })

  it('returns the bare url when there is no key', () => {
    expect(destination('rtmp://a.example/live', '')).toBe('rtmp://a.example/live')
  })
})

describe('buildRecordArgs', () => {
  it('copies already-H.264 video instead of re-encoding it', () => {
    const args = buildRecordArgs({
      outputPath: 'C:/out/clip.mp4',
      videoIsH264: true,
      encoder: 'libx264',
      audioBitrateKbps: 192
    })
    expect(args).toContain('-c:v')
    expect(args[args.indexOf('-c:v') + 1]).toBe('copy')
    expect(args.join(' ')).not.toContain('-crf')
  })

  it('re-encodes non-H.264 video with the chosen encoder', () => {
    const args = buildRecordArgs({
      outputPath: 'C:/out/clip.mp4',
      videoIsH264: false,
      encoder: 'h264_nvenc',
      audioBitrateKbps: 192
    })
    expect(args[args.indexOf('-c:v') + 1]).toBe('h264_nvenc')
    expect(args.join(' ')).toContain('p4')
  })

  it('reads the container from stdin and always writes faststart MP4', () => {
    const args = buildRecordArgs({
      outputPath: 'C:/out/clip.mp4',
      videoIsH264: false,
      encoder: 'libx264',
      audioBitrateKbps: 160
    })
    expect(args.join(' ')).toContain('-f matroska -i pipe:0')
    expect(args.join(' ')).toContain('-movflags +faststart')
    expect(args.at(-1)).toBe('C:/out/clip.mp4')
  })

  it('encodes audio to AAC at the requested bitrate', () => {
    const args = buildRecordArgs({
      outputPath: 'o.mp4',
      videoIsH264: true,
      encoder: 'libx264',
      audioBitrateKbps: 128
    })
    expect(args[args.indexOf('-c:a') + 1]).toBe('aac')
    expect(args.join(' ')).toContain('-b:a 128k')
  })
})

describe('buildStreamArgs', () => {
  it('outputs FLV to the joined destination', () => {
    const args = buildStreamArgs({
      url: 'rtmp://localhost:1935/live',
      streamKey: 'openmix',
      videoIsH264: true,
      encoder: 'libx264',
      videoBitrateKbps: 6000,
      audioBitrateKbps: 160
    })
    // The output format is the last -f (the first one selects the input demuxer).
    expect(args[args.lastIndexOf('-f') + 1]).toBe('flv')
    expect(args.at(-1)).toBe('rtmp://localhost:1935/live/openmix')
  })

  it('caps the encoder bitrate to keep a CBR-ish stream', () => {
    const args = buildStreamArgs({
      url: 'rtmp://a/b',
      streamKey: 'k',
      videoIsH264: false,
      encoder: 'h264_nvenc',
      videoBitrateKbps: 4500,
      audioBitrateKbps: 160
    })
    expect(args.join(' ')).toContain('-b:v 4500k')
    expect(args.join(' ')).toContain('-maxrate 4500k')
  })

  it('always re-encodes live streams to enforce keyframe cadence and CBR bitrate', () => {
    const args = buildStreamArgs({
      url: 'rtmp://a/b',
      streamKey: 'k',
      videoIsH264: true,
      encoder: 'libx264',
      videoBitrateKbps: 6000,
      audioBitrateKbps: 160
    })
    expect(args[args.indexOf('-c:v') + 1]).toBe('libx264')
    expect(args.join(' ')).toContain('-b:v 6000k')
    expect(args.join(' ')).toContain('-tune zerolatency')
  })

  it('re-encodes video with scaling filter when width and height are provided even if videoIsH264 is true', () => {
    const args = buildRecordArgs({
      outputPath: 'out.mp4',
      videoIsH264: true,
      encoder: 'libx264',
      width: 1280,
      height: 720,
      fps: 30
    })
    expect(args.join(' ')).toContain('-vf scale=1280:720')
    expect(args.join(' ')).toContain('-r 30')
    expect(args[args.indexOf('-c:v') + 1]).not.toBe('copy')
    expect(args[args.indexOf('-c:v') + 1]).toBe('libx264')
  })

  it('configures ProRes video encoder with 10-bit 422 pixel format', () => {
    const args = buildRecordArgs({
      outputPath: 'out.mov',
      videoIsH264: false,
      videoCodec: 'prores',
      encoder: 'libx264'
    })
    expect(args[args.indexOf('-c:v') + 1]).toBe('prores_ks')
    expect(args.join(' ')).toContain('-profile:v 2')
    expect(args.join(' ')).toContain('-pix_fmt yuv422p10le')
  })

  it('supports uncompressed PCM audio and custom sample rates', () => {
    const args = buildRecordArgs({
      outputPath: 'out.wav',
      videoIsH264: false,
      audioCodec: 'pcm_s16le',
      audioSampleRate: 48000
    })
    expect(args[args.indexOf('-c:a') + 1]).toBe('pcm_s16le')
    expect(args.join(' ')).toContain('-ar 48000')
    expect(args.join(' ')).not.toContain('-b:a')
  })
})

describe('buildStreamArgs extended settings', () => {
  it('applies resolution scaling, framerate and GOP keyframe interval', () => {
    const args = buildStreamArgs({
      url: 'rtmp://live.stream.com/app',
      streamKey: 'live_key_1',
      videoIsH264: true,
      encoder: 'libx264',
      width: 1280,
      height: 720,
      fps: 60,
      keyframeIntervalSec: 2,
      videoBitrateKbps: 4500,
      audioBitrateKbps: 160
    })
    expect(args.join(' ')).toContain('-vf scale=1280:720')
    expect(args.join(' ')).toContain('-r 60')
    expect(args.join(' ')).toContain('-g 120')
    expect(args.join(' ')).toContain('-keyint_min 120')
    expect(args[args.indexOf('-c:v') + 1]).toBe('libx264')
  })

  it('supports custom audio codec and sample rate for streaming', () => {
    const args = buildStreamArgs({
      url: 'srt://127.0.0.1:9000',
      streamKey: '',
      videoIsH264: false,
      encoder: 'libx264',
      audioCodec: 'opus',
      audioSampleRate: 48000,
      videoBitrateKbps: 3000,
      audioBitrateKbps: 128
    })
    expect(args[args.indexOf('-c:a') + 1]).toBe('libopus')
    expect(args.join(' ')).toContain('-ar 48000')
    expect(args.join(' ')).toContain('-f mpegts')
  })
})

describe('Recording formats and container compatibility', () => {
  it('timestamps a live recorder feed by arrival time, and normalises its rate', () => {
    // MediaRecorder delivers bursts and can repeat timestamps; muxers reject that
    // ("non monotonically increasing dts") and ASF turned a WMV take into a
    // 0.02-second file because of it.
    const args = buildRecordArgs({
      outputPath: 'C:/out/show.wmv',
      videoIsH264: false,
      encoder: 'libx264',
      audioBitrateKbps: 128
    })
    expect(args[args.indexOf('-use_wallclock_as_timestamps') + 1]).toBe('1')
    expect(args[args.indexOf('-fps_mode') + 1]).toBe('cfr')
    // The option must stay an input option: it has to precede -i pipe:0.
    expect(args.indexOf('-use_wallclock_as_timestamps')).toBeLessThan(args.indexOf('-i'))
  })

  it('sets the recording frame rate when one was requested', () => {
    const args = buildRecordArgs({
      outputPath: 'C:/out/show.mp4',
      videoIsH264: false,
      encoder: 'libx264',
      fps: 30
    })
    expect(args[args.indexOf('-r') + 1]).toBe('30')
    expect(args[args.indexOf('-fps_mode') + 1]).toBe('cfr')
  })

  it('keeps uncompressed PCM for MOV, which the UI promises', () => {
    const args = buildRecordArgs({
      outputPath: 'C:/out/take.mov',
      videoIsH264: true,
      encoder: 'libx264',
      audioCodec: 'pcm_s16le',
      audioBitrateKbps: 192
    })
    expect(args[args.indexOf('-c:a') + 1]).toBe('pcm_s16le')
  })

  it('never asks FLV to carry Opus or PCM', () => {
    const stream = buildStreamArgs({
      url: 'rtmp://a.example/live',
      streamKey: 'k',
      videoIsH264: false,
      encoder: 'libx264',
      audioCodec: 'opus'
    })
    expect(stream[stream.indexOf('-c:a') + 1]).toBe('aac')
    const pcm = buildStreamArgs({
      url: 'rtmp://a.example/live',
      streamKey: 'k',
      videoIsH264: false,
      encoder: 'libx264',
      audioCodec: 'pcm_s16le'
    })
    expect(pcm[pcm.indexOf('-c:a') + 1]).toBe('aac')
  })

  it('chooses libvpx-vp9 and libopus for WebM recording', () => {
    const args = buildRecordArgs({
      outputPath: 'C:/out/show.webm',
      videoIsH264: true,
      encoder: 'libx264',
      videoCodec: 'vp9',
      audioCodec: 'opus',
      audioBitrateKbps: 160
    })
    expect(args[args.indexOf('-c:v') + 1]).toBe('libvpx-vp9')
    expect(args[args.indexOf('-c:a') + 1]).toBe('libopus')
    expect(args.join(' ')).toContain('-b:a 160k')
    expect(args.join(' ')).not.toContain('-c:v copy')
  })

  it('forces wmv2 and wmav2 for WMV recording', () => {
    const args = buildRecordArgs({
      outputPath: 'C:/out/show.wmv',
      videoIsH264: true,
      encoder: 'libx264',
      audioBitrateKbps: 128
    })
    expect(args[args.indexOf('-c:v') + 1]).toBe('wmv2')
    expect(args[args.indexOf('-c:a') + 1]).toBe('wmav2')
  })

  it('falls back unverified hardware encoder to software libx264', () => {
    const args = buildRecordArgs({
      outputPath: 'C:/out/show.mp4',
      videoIsH264: false,
      videoCodec: 'h264',
      encoder: 'h264_nvenc',
      // No verified encoders supplied
      verifiedEncoders: []
    })
    expect(args[args.indexOf('-c:v') + 1]).toBe('libx264')
  })

  it('uses hardware encoder when verified', () => {
    const args = buildRecordArgs({
      outputPath: 'C:/out/show.mp4',
      videoIsH264: false,
      videoCodec: 'h264',
      encoder: 'h264_nvenc',
      verifiedEncoders: ['h264_nvenc']
    })
    expect(args[args.indexOf('-c:v') + 1]).toBe('h264_nvenc')
  })

  it('formats SRT destination with streamid parameter instead of path slash', () => {
    expect(destination('srt://stream.live:9000', 'channel1')).toBe(
      'srt://stream.live:9000?streamid=channel1'
    )
    expect(destination('udp://192.168.1.50:5000', 'ignored')).toBe(
      'udp://192.168.1.50:5000'
    )
  })
})

describe('FfmpegProcess byte and chunk metrics', () => {
  it('initializes with 0 bytes and 0 chunks and handles empty stops cleanly', async () => {
    const proc = new FfmpegProcess('ffmpeg', ['-version'], 'TestProc')
    expect(proc.totalBytesWritten).toBe(0)
    expect(proc.totalChunks).toBe(0)
    const res = await proc.stop()
    expect(res.code).toBeNull()
    expect(res.bytesWritten).toBe(0)
  })
})

describe('probeDirectoryWritable', () => {
  // Each test gets its own scratch directory under the OS temp dir, so they
  // never collide and the suite cleans up after itself even on failure.
  function freshDir(): string {
    return mkdtempSync(join(tmpdir(), 'openmix-probe-'))
  }

  it('returns writable=true for a normal directory', async () => {
    const dir = freshDir()
    try {
      const probe = await probeDirectoryWritable(dir)
      expect(probe.writable).toBe(true)
      expect(probe.existed).toBe(true)
      expect(probe.error).toBeUndefined()
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('returns writable=false for a non-existent path', async () => {
    const dir = freshDir()
    const missing = join(dir, 'does-not-exist')
    const probe = await probeDirectoryWritable(missing)
    expect(probe.writable).toBe(false)
    expect(probe.existed).toBe(false)
    expect(probe.error).toMatch(/does not exist/i)
  })

  it('returns writable=false when the path is a file, not a folder', async () => {
    const dir = freshDir()
    const filePath = join(dir, 'a-file.txt')
    writeFileSync(filePath, 'x')
    try {
      const probe = await probeDirectoryWritable(filePath)
      expect(probe.writable).toBe(false)
      expect(probe.error).toMatch(/not a folder/i)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('rejects an empty string without touching the file system', async () => {
    const probe = await probeDirectoryWritable('')
    expect(probe.writable).toBe(false)
    expect(probe.error).toMatch(/no folder/i)
  })

  it('returns writable=false and a cause for a read-only directory', async () => {
    if (process.platform === 'win32') {
      // Windows honours read-only flags only on files, not on directories; the
      // OS denies directory writes via ACLs instead. Skip — the file-system
      // level chmod is portable enough to exercise the catch path on POSIX.
      return
    }
    const dir = freshDir()
    try {
      chmodSync(dir, 0o555)
      const probe = await probeDirectoryWritable(dir)
      expect(probe.writable).toBe(false)
      expect(probe.cause).toBeDefined()
    } finally {
      chmodSync(dir, 0o755)
      rmSync(dir, { recursive: true, force: true })
    }
  })
})

describe('summariseStreamFailure', () => {
  it('translates "Connection refused" into an ingest-unreachable hint', () => {
    const summary = summariseStreamFailure([
      'rtmp://live.twitch.tv/app/key: Connection refused'
    ])
    expect(summary.title).toMatch(/refused/i)
    expect(summary.hint).toMatch(/server/i)
  })

  it('translates DNS / no-route failures into a network hint', () => {
    const summary = summariseStreamFailure([
      'Could not resolve host: live.example.com: Name or service not known'
    ])
    expect(summary.title).toMatch(/cannot reach/i)
    expect(summary.hint.toLowerCase()).toContain('hostname')
  })

  it('translates SSL / TLS failures into a certificate hint', () => {
    const summary = summariseStreamFailure([
      'SSL_connect: certificate verify failed (self signed certificate)'
    ])
    expect(summary.title).toMatch(/tls|handshake/i)
  })

  it('translates auth / stream-key failures into a key hint', () => {
    const summary = summariseStreamFailure([
      'Server error: Publish rejected for stream key.'
    ])
    expect(summary.title).toMatch(/rejected/i)
    expect(summary.hint).toMatch(/stream key/i)
  })

  it('falls back to the raw stderr tail when nothing matches', () => {
    const tail = [
      'Some weird warning',
      '[rtmp @ 0x55] Handshake completed',
      '[flv @ 0x55] Something obscure happened here'
    ]
    const summary = summariseStreamFailure(tail)
    expect(summary.title).toMatch(/ffmpeg could not start the stream/i)
    expect(summary.hint).toContain('Some weird warning')
  })

  it('truncates a very long raw tail to keep toasts readable', () => {
    const long = 'x'.repeat(500)
    const summary = summariseStreamFailure([long, long, long])
    // The fallback joins the last 3 lines, so the hint is at most ~240 + ellipsis
    expect(summary.hint.length).toBeLessThanOrEqual(241)
  })
})


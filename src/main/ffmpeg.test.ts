import { describe, expect, it } from 'vitest'
import {
  FfmpegProcess,
  buildRecordArgs,
  buildStreamArgs,
  chooseEncoder,
  destination,
  parseEncoders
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


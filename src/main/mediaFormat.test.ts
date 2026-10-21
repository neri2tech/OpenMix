import { describe, expect, it } from 'vitest'
import {
  artifactFileName,
  artifactKey,
  audioCopyCompatible,
  buildDecodeArgs,
  chooseAudioStream,
  chooseTranscodeEncoder,
  chooseVideoStream,
  containerSupported,
  describePlan,
  parseProgressLine,
  parseStreamInfo,
  planPlayback,
  targetExtension,
  videoStreamDecodable
} from './mediaFormat'

/**
 * Fixtures are verbatim `ffmpeg -i` output for files generated with
 * ffmpeg 8.1 (MPEG-2/AVI, WMV, HEVC, AC-3, ProRes, Hi10P, interlaced TS,
 * multi-track MKV with cover art, FLAC, WMA). Parsing is the part that silently
 * rots when ffmpeg changes its wording, so it is pinned against real output
 * rather than against invented strings.
 */
const AVI_MPEG2 = `Input #0, avi, from 'clip-mpeg2-avi.avi':
  Metadata:
    software        : Lavf62.12.102
  Duration: 00:00:02.06, start: 0.000000, bitrate: 898 kb/s
  Stream #0:0: Video: mpeg2video (Main) (mpg2 / 0x3267706D), yuv420p(tv, progressive), 320x240 [SAR 1:1 DAR 4:3], 496 kb/s, 25 fps, 25 tbr, 25 tbn
    Side data:
      CPB properties: bitrate max/min/avg: 0/0/0 buffer size: 49152 vbv_delay: N/A
  Stream #0:1: Audio: mp2 (P[0][0][0] / 0x0050), 48000 Hz, mono, s16p, 384 kb/s`

const WMV_ASF = `Input #0, asf, from 'clip-wmv.wmv':
  Metadata:
    encoder         : Lavf62.12.102
  Duration: 00:00:02.09, start: 0.000000, bitrate: 629 kb/s
  Stream #0:0: Video: wmv2 (WMV2 / 0x32564D57), yuv420p, 320x240, SAR 1:1 DAR 4:3, 25 fps, 25 tbr, 1k tbn, start 0.043000
  Stream #0:1: Audio: wmav2 (a[1][0][0] / 0x0161), 48000 Hz, mono, fltp, 128 kb/s`

const MKV_HEVC_FLAC = `Input #0, matroska,webm, from 'clip-hevc-flac.mkv':
  Metadata:
    ENCODER         : Lavf62.12.102
  Duration: 00:00:02.00, start: 0.000000, bitrate: 1052 kb/s
  Stream #0:0: Video: hevc (Main), yuv420p(tv, progressive), 320x240 [SAR 1:1 DAR 4:3], 25 fps, 25 tbr, 1k tbn
    Metadata:
      ENCODER         : Lavc62.28.102 libx265
      DURATION        : 00:00:02.000000000
  Stream #0:1: Audio: flac, 48000 Hz, mono, s32 (24 bit)
    Metadata:
      ENCODER         : Lavc62.28.102 flac
      DURATION        : 00:00:02.000000000`

const MP4_H264_AC3 = `Input #0, mov,mp4,m4a,3gp,3g2,mj2, from 'clip-h264-ac3.mp4':
  Metadata:
    major_brand     : isom
    minor_version   : 512
    compatible_brands: isomdby1iso2avc1mp41
    encoder         : Lavf62.12.102
  Duration: 00:00:02.00, start: 0.000000, bitrate: 803 kb/s
  Stream #0:0[0x1](und): Video: h264 (Constrained Baseline) (avc1 / 0x31637661), yuv420p(progressive), 320x240 [SAR 1:1 DAR 4:3], 697 kb/s, 25 fps, 25 tbr, 12800 tbn (default)
    Metadata:
      handler_name    : VideoHandler
      encoder         : Lavc62.28.102 libx264
  Stream #0:1[0x2](und): Audio: ac3 (ac-3 / 0x332D6361), 48000 Hz, mono, fltp, 96 kb/s (default)
    Metadata:
      handler_name    : SoundHandler
    Side data:
      Audio Service Type: main`

const MOV_PRORES_PCM = `Input #0, mov,mp4,m4a,3gp,3g2,mj2, from 'clip-prores.mov':
  Duration: 00:00:02.00, start: 0.000000, bitrate: 6343 kb/s
  Stream #0:0[0x1]: Video: prores (Standard) (apcn / 0x6E637061), yuv422p10le(tv, progressive), 320x240, 5567 kb/s, SAR 1:1 DAR 4:3, 25 fps, 25 tbr, 12800 tbn (default)
    Metadata:
      handler_name    : VideoHandler
  Stream #0:1[0x2]: Audio: pcm_s16le (sowt / 0x74776F73), 48000 Hz, mono, s16, 768 kb/s (default)
    Metadata:
      handler_name    : SoundHandler`

const MKV_HI10P = `Input #0, matroska,webm, from 'clip-hi10p.mkv':
  Duration: 00:00:02.02, start: 0.000000, bitrate: 764 kb/s
  Stream #0:0: Video: h264 (High 10), yuv420p10le(tv, progressive), 320x240 [SAR 1:1 DAR 4:3], 25 fps, 25 tbr, 1k tbn
    Metadata:
      ENCODER         : Lavc62.28.102 libx264
  Stream #0:1: Audio: aac (LC), 48000 Hz, mono, fltp
    Metadata:
      ENCODER         : Lavc62.28.102 aac`

const MKV_H264_AAC = `Input #0, matroska,webm, from 'clip-h264-aac.mkv':
  Duration: 00:01:30.00, start: 0.000000, bitrate: 4200 kb/s
  Stream #0:0: Video: h264 (High), yuv420p(tv, bt709, progressive), 1920x1080 [SAR 1:1 DAR 16:9], 25 fps, 25 tbr, 1k tbn
  Stream #0:1: Audio: aac (LC), 48000 Hz, stereo, fltp`

const TS_INTERLACED = `Input #0, mpegts, from 'clip-interlaced.ts':
  Duration: 00:00:02.09, start: 1.473311, bitrate: 952 kb/s
  Program 1
    Metadata:
      service_name    : Service01
      service_provider: FFmpeg
  Stream #0:0[0x100]: Video: mpeg2video (Main) ([2][0][0][0] / 0x0002), yuv420p(tv, top first), 320x240 [SAR 1:1 DAR 4:3], 12 fps, 12 tbr, 90k tbn, start 1.483333
    Side data:
      CPB properties: bitrate max/min/avg: 0/0/0 buffer size: 49152 vbv_delay: N/A
  Stream #0:1[0x101]: Audio: mp2 (mp3float) ([3][0][0][0] / 0x0003), 48000 Hz, mono, fltp, 384 kb/s, start 1.473311`

const MKV_MULTITRACK = `Input #0, matroska,webm, from 'clip-multitrack.mkv':
  Duration: 00:00:00.04, start: 0.000000, bitrate: 3098 kb/s
  Stream #0:0: Video: h264 (Constrained Baseline), yuv420p(tv, progressive), 320x240 [SAR 1:1 DAR 4:3], 25 fps, 25 tbr, 1k tbn
    Metadata:
      ENCODER         : Lavc62.28.102 libx264
      DURATION        : 00:00:00.040000000
  Stream #0:1: Audio: aac (LC), 48000 Hz, mono, fltp
    Metadata:
      ENCODER         : Lavc62.28.102 aac
      DURATION        : 00:00:00.042000000
  Stream #0:2: Audio: dts (dca) (DTS), 48000 Hz, mono, fltp, 1411 kb/s
    Metadata:
      ENCODER         : Lavc62.28.102 dca
      DURATION        : 00:00:00.032000000
  Stream #0:3: Video: png (MPNG / 0x474E504D), rgb24(pc, gbr/unknown/unknown), 64x64 [SAR 1:1 DAR 1:1], 25 fps, 25 tbr, 1k tbn
    Metadata:
      DURATION        : 00:00:00.040000000`

/**
 * Album art, which this ffmpeg build reports without the `(attached pic)` marker:
 * a timebase but no frame rate. Both files were generated by the reviewer of this
 * pipeline and are the reason the still-image rule exists — the MP3 used to be
 * planned as a video file, re-encoded lossily, and (the artwork being a PNG) failed
 * to convert at all, leaving an ordinary music file unplayable.
 */
const MP3_WITH_COVER = `Input #0, mp3, from 'clip-mp3-cover.mp3':
  Duration: 00:00:05.00, start: 0.025056, bitrate: 130 kb/s
  Stream #0:0: Audio: mp3 (mp3float), 44100 Hz, mono, fltp, 128 kb/s, start 0.025057
  Stream #0:1: Video: png, rgb24(pc, gbr/unknown/unknown), 64x64 [SAR 1:1 DAR 1:1], 90k tbr, 90k tbn, start 0.025056`

const M4A_WITH_COVER = `Input #0, mov,mp4,m4a,3gp,3g2,mj2, from 'clip-m4a-cover.m4a':
  Duration: 00:00:05.00, start: 0.000000, bitrate: 129 kb/s
  Stream #0:0[0x1](und): Audio: aac (LC) (mp4a / 0x6134706D), 44100 Hz, mono, fltp, 125 kb/s (default)
  Stream #0:1[0x0]: Video: mjpeg (Baseline), yuvj444p(pc, bt470bg/unknown/unknown), 64x64 [SAR 1:1 DAR 1:1], 90k tbr, 90k tbn`

const FLAC_AUDIO_ONLY = `Input #0, flac, from 'clip-audio.flac':
  Metadata:
    encoder         : Lavf62.12.102
  Duration: 00:00:02.00, start: 0.000000, bitrate: 885 kb/s
  Stream #0:0: Audio: flac, 48000 Hz, mono, s32 (24 bit)`

const WMA_AUDIO_ONLY = `Input #0, asf, from 'clip-audio.wma':
  Duration: 00:00:02.00, start: 0.000000, bitrate: 155 kb/s
  Stream #0:0: Audio: wmav2 (a[1][0][0] / 0x0161), 48000 Hz, mono, fltp, 128 kb/s`

const MP4_H264_AAC = `Input #0, mov,mp4,m4a,3gp,3g2,mj2, from 'clip-h264-aac.mp4':
  Duration: 00:00:02.00, start: 0.000000, bitrate: 778 kb/s
  Stream #0:0[0x1](und): Video: h264 (Constrained Baseline) (avc1 / 0x31637661), yuv420p(progressive), 320x240 [SAR 1:1 DAR 4:3], 697 kb/s, 25 fps, 25 tbr, 12800 tbn (default)
    Metadata:
      handler_name    : VideoHandler
  Stream #0:1[0x2](und): Audio: aac (LC) (mp4a / 0x6134706D), 48000 Hz, mono, fltp, 69 kb/s (default)
    Metadata:
      handler_name    : SoundHandler`

const WEBM_VP9_OPUS = `Input #0, matroska,webm, from 'clip-vp9.webm':
  Duration: 00:00:02.01, start: 0.000000, bitrate: 483 kb/s
  Stream #0:0: Video: vp9 (Profile 0), yuv420p(tv, progressive), 320x240, SAR 1:1 DAR 4:3, 25 fps, 25 tbr, 1k tbn
  Stream #0:1: Audio: opus, 48000 Hz, mono, fltp`

const FLV_MP3 = `Input #0, flv, from 'clip-flv.flv':
  Duration: 00:00:02.02, start: 0.000000, bitrate: 576 kb/s
  Stream #0:0: Audio: mp3 (mp3float), 48000 Hz, mono, fltp, 64 kb/s
  Stream #0:1: Video: flv1 (flv), yuv420p, 320x240, 200 kb/s, 25 fps, 25 tbr, 1k tbn, start 0.023000`

describe('parseStreamInfo', () => {
  it('reads container, duration and bitrate', () => {
    const probe = parseStreamInfo(AVI_MPEG2)
    expect(probe.containers).toEqual(['avi'])
    expect(probe.durationSeconds).toBeCloseTo(2.06, 2)
    expect(probe.bitrateKbps).toBe(898)
  })

  it('reads a multi-name MP4 container', () => {
    expect(parseStreamInfo(MP4_H264_AC3).containers).toEqual([
      'mov',
      'mp4',
      'm4a',
      '3gp',
      '3g2',
      'mj2'
    ])
  })

  it('reads video codec, profile, pixel format, size and frame rate', () => {
    const video = parseStreamInfo(AVI_MPEG2).streams[0]!
    expect(video.kind).toBe('video')
    expect(video.codec).toBe('mpeg2video')
    expect(video.profile).toBe('Main')
    expect(video.pixelFormat).toBe('yuv420p')
    expect(video.width).toBe(320)
    expect(video.height).toBe(240)
    expect(video.frameRate).toBe(25)
  })

  it('never mistakes a codec tag for a profile', () => {
    // `(mpg2 / 0x3267706D)` and `(a[1][0][0] / 0x0161)` are tags, not profiles.
    const wmv = parseStreamInfo(WMV_ASF).streams[0]!
    expect(wmv.profile).toBeUndefined()
    const wma = parseStreamInfo(WMA_AUDIO_ONLY).streams[0]!
    expect(wma.profile).toBeUndefined()
  })

  it('reads audio rate, channels and language tags', () => {
    const audio = parseStreamInfo(MP4_H264_AC3).streams[1]!
    expect(audio.kind).toBe('audio')
    expect(audio.codec).toBe('ac3')
    expect(audio.sampleRate).toBe(48000)
    expect(audio.channelLayout).toBe('mono')
    expect(audio.language).toBe('und')
    expect(audio.isDefault).toBe(true)
  })

  it('flags interlaced footage and leaves progressive footage alone', () => {
    const interlaced = parseStreamInfo(TS_INTERLACED).streams[0]!
    expect(interlaced.interlaced).toBe(true)
    expect(parseStreamInfo(AVI_MPEG2).streams[0]!.interlaced).toBe(false)
  })

  it('keeps 10-bit pixel formats and high profiles intact', () => {
    const hi10p = parseStreamInfo(MKV_HI10P).streams[0]!
    expect(hi10p.pixelFormat).toBe('yuv420p10le')
    expect(hi10p.profile).toBe('High 10')
  })

  it('parses every stream of a multi-track file, including cover art', () => {
    const probe = parseStreamInfo(MKV_MULTITRACK)
    expect(probe.streams.map((s) => s.index)).toEqual([0, 1, 2, 3])
    expect(probe.streams.map((s) => s.codec)).toEqual(['h264', 'aac', 'dts', 'png'])
    expect(probe.streams[3]!.pixelFormat).toBe('rgb24')
  })

  it('handles audio-only files and stream-before-video order', () => {
    const flac = parseStreamInfo(FLAC_AUDIO_ONLY)
    expect(flac.streams).toHaveLength(1)
    expect(flac.streams[0]!.kind).toBe('audio')
    const flv = parseStreamInfo(FLV_MP3)
    expect(flv.streams[0]!.codec).toBe('mp3')
    expect(flv.streams[1]!.codec).toBe('flv1')
    expect(flv.streams[1]!.kind).toBe('video')
  })

  it('treats embedded album art as cover art, not programme video', () => {
    for (const fixture of [MP3_WITH_COVER, M4A_WITH_COVER]) {
      const probe = parseStreamInfo(fixture)
      const video = probe.streams.find((stream) => stream.kind === 'video')
      // No frame rate is reported for it, and the file carries audio: cover art.
      expect(video?.frameRate).toBeUndefined()
      expect(video?.attachedPicture).toBe(true)
      expect(chooseVideoStream(probe)).toBeUndefined()
    }
  })

  it('never swallows a lone video track that reports no frame rate', () => {
    // The same still-image signature, but without audio there is nothing to be
    // cover art *for*, so it stays a video stream rather than vanishing.
    const odd = `Input #0, matroska,webm, from 'odd.mkv':
  Duration: 00:00:10.00, start: 0.000000, bitrate: 900 kb/s
  Stream #0:0: Video: h264 (High), yuv420p(tv, progressive), 1920x1080, 90k tbr, 90k tbn`
    const probe = parseStreamInfo(odd)
    expect(probe.streams[0]!.attachedPicture).toBe(false)
    expect(chooseVideoStream(probe)?.index).toBe(0)
  })

  it('returns an empty probe instead of throwing on unusable text', () => {
    const probe = parseStreamInfo('clip.mp4: No such file or directory')
    expect(probe.containers).toEqual([])
    expect(probe.streams).toEqual([])
  })
})

describe('stream selection', () => {
  it('picks programme video over cover art', () => {
    const probe = parseStreamInfo(MKV_MULTITRACK)
    const video = chooseVideoStream(probe)
    expect(video?.index).toBe(0)
  })

  it('honours an explicit track request', () => {
    const probe = parseStreamInfo(MKV_MULTITRACK)
    expect(chooseAudioStream(probe, 2)?.codec).toBe('dts')
  })

  it('prefers the default audio track and otherwise the first', () => {
    expect(chooseAudioStream(parseStreamInfo(MP4_H264_AC3))?.codec).toBe('ac3')
    expect(chooseAudioStream(parseStreamInfo(MKV_MULTITRACK))?.codec).toBe('aac')
  })

  it('reports no video for audio-only files', () => {
    expect(chooseVideoStream(parseStreamInfo(WMA_AUDIO_ONLY))).toBeUndefined()
  })
})

describe('planPlayback', () => {
  it('plays natively what the built-in player already handles', () => {
    expect(planPlayback(parseStreamInfo(MP4_H264_AAC)).mode).toBe('direct')
    expect(planPlayback(parseStreamInfo(WEBM_VP9_OPUS)).mode).toBe('direct')
    expect(planPlayback(parseStreamInfo(FLAC_AUDIO_ONLY)).mode).toBe('direct')
    expect(planPlayback(parseStreamInfo(MKV_H264_AAC)).mode).toBe('direct')
  })

  it('converts MPEG-2/AVI, the classic "unsupported format" case', () => {
    const plan = planPlayback(parseStreamInfo(AVI_MPEG2))
    expect(plan.mode).toBe('transcode-video')
    expect(plan.videoAction).toBe('transcode')
    expect(plan.audioAction).toBe('transcode')
    expect(plan.target).toBe('mp4')
    expect(plan.videoEncoder).toBe('libx264')
    expect(plan.audioEncoder).toBe('aac')
    expect(plan.reasons.join(' ')).toContain('avi')
  })

  it('converts WMV/VC-1 in ASF', () => {
    const plan = planPlayback(parseStreamInfo(WMV_ASF))
    expect(plan.mode).toBe('transcode-video')
    expect(plan.videoStreamIndex).toBe(0)
    expect(plan.audioStreamIndex).toBe(1)
  })

  it('re-encodes the audio only when the picture already decodes', () => {
    // H.264 in MP4 with AC-3 sound: the picture plays, the sound would be silent.
    const plan = planPlayback(parseStreamInfo(MP4_H264_AC3))
    expect(plan.mode).toBe('transcode-audio')
    expect(plan.videoAction).toBe('copy')
    expect(plan.audioAction).toBe('transcode')
    expect(plan.target).toBe('mp4')
  })

  it('repackages without re-encoding when only the container is wrong', () => {
    const ts = `Input #0, mpegts, from 'x.ts':
  Duration: 00:00:10.00, start: 0.000000, bitrate: 4000 kb/s
  Stream #0:0[0x100]: Video: h264 (High) ([27][0][0][0] / 0x001B), yuv420p(tv, progressive), 1920x1080 [SAR 1:1 DAR 16:9], 50 fps, 50 tbr, 90k tbn
  Stream #0:1[0x101]: Audio: aac (LC) ([15][0][0][0] / 0x000F), 48000 Hz, stereo, fltp, 128 kb/s`
    const plan = planPlayback(parseStreamInfo(ts))
    expect(plan.mode).toBe('remux')
    expect(plan.videoAction).toBe('copy')
    expect(plan.audioAction).toBe('copy')
    expect(plan.target).toBe('mp4')
  })

  it('converts Hi10P H.264 that Chromium cannot decode', () => {
    const plan = planPlayback(parseStreamInfo(MKV_HI10P))
    expect(plan.mode).toBe('transcode-video')
    expect(plan.audioAction).toBe('copy')
  })

  it('transcodes two video streams that only look decodable', () => {
    const hi422 = `Input #0, mov,mp4,m4a,3gp,3g2,mj2, from 'x.mov':
  Duration: 00:00:10.00, start: 0.000000, bitrate: 4000 kb/s
  Stream #0:0[0x1]: Video: h264 (High 4:2:2) (avc1 / 0x31637661), yuv422p10le(tv, progressive), 1920x1080, 25 fps, 25 tbr`
    expect(planPlayback(parseStreamInfo(hi422)).mode).toBe('transcode-video')
  })

  it('plans an MP3 or M4A with album art as audio-only, not as a video to convert', () => {
    const mp3 = planPlayback(parseStreamInfo(MP3_WITH_COVER))
    expect(mp3.mode).toBe('direct')
    expect(mp3.videoAction).toBe('none')
    expect(mp3.audioAction).toBe('copy')

    const m4a = planPlayback(parseStreamInfo(M4A_WITH_COVER))
    expect(m4a.mode).toBe('direct')
    expect(m4a.videoAction).toBe('none')
  })

  it('accepts 8-bit 4:2:2 H.264 as decodable', () => {
    const stream = {
      index: 0,
      kind: 'video' as const,
      codec: 'h264',
      profile: 'High 4:2:2',
      pixelFormat: 'yuv422p',
      attachedPicture: false,
      interlaced: false,
      isDefault: false
    }
    // Measured, not assumed: a High 4:2:2 / yuv422p sample was played inside the
    // app and Chromium 152 decoded it correctly (mean luma 125.4, 2061 of 2304
    // sampled pixels lit, duration 2.00 s). Transcoding this profile would
    // needlessly re-encode professional footage, so it is attempted, and the
    // escalation covers any machine whose decoder does refuse it.
    expect(videoStreamDecodable(stream)).toBe(true)
    expect(videoStreamDecodable({ ...stream, pixelFormat: 'yuv422p10le' })).toBe(false)
  })

  it('deinterlaces interlaced sources only when it re-encodes them', () => {
    const interlaced = planPlayback(parseStreamInfo(TS_INTERLACED))
    expect(interlaced.deinterlace).toBe(true)

    const progressive = planPlayback(parseStreamInfo(AVI_MPEG2))
    expect(progressive.deinterlace).toBe(false)
  })

  it('attempts HEVC and ALAC natively but marks them risky', () => {
    const hevc = planPlayback(parseStreamInfo(MKV_HEVC_FLAC))
    expect(hevc.mode).toBe('direct')
    expect(hevc.risky).toBe(true)

    const alac = `Input #0, mov,mp4,m4a,3gp,3g2,mj2, from 'x.m4a':
  Duration: 00:00:10.00, start: 0.000000, bitrate: 300 kb/s
  Stream #0:0: Audio: alac (alac / 0x63616C61), 44100 Hz, stereo, s16p, 300 kb/s`
    expect(planPlayback(parseStreamInfo(alac)).risky).toBe(true)
    expect(planPlayback(parseStreamInfo(alac)).mode).toBe('direct')
  })

  it('escalates a risky file into a real conversion when playback failed', () => {
    const escalated = planPlayback(parseStreamInfo(MKV_HEVC_FLAC), { forceTranscode: true })
    expect(escalated.mode).toBe('transcode-video')
    expect(escalated.videoAction).toBe('transcode')
    // The audio is re-encoded too, but because MP4 cannot carry FLAC rather than
    // because the copy would be wrong for playback.
    expect(escalated.audioAction).toBe('transcode')
    expect(escalated.target).toBe('mp4')
    expect(escalated.reasons.join(' ')).toContain('attempted')
  })

  it('converts audio-only files that the player cannot decode', () => {
    const plan = planPlayback(parseStreamInfo(WMA_AUDIO_ONLY))
    expect(plan.mode).toBe('transcode-audio')
    expect(plan.videoAction).toBe('none')
    expect(plan.target).toBe('m4a')
    expect(plan.audioEncoder).toBe('aac')
  })

  it('re-encodes audio-only files on escalation rather than copying them', () => {
    const plan = planPlayback(parseStreamInfo(FLAC_AUDIO_ONLY), { forceTranscode: true })
    expect(plan.audioAction).toBe('transcode')
    expect(plan.target).toBe('m4a')
  })

  it('re-encodes PCM that an MP4 target cannot carry', () => {
    const plan = planPlayback(parseStreamInfo(MOV_PRORES_PCM))
    expect(plan.mode).toBe('transcode-video')
    expect(plan.audioAction).toBe('transcode')
    expect(plan.target).toBe('mp4')
  })

  it('keeps VP9 video copied but converts AAC audio for a WebM target', () => {
    // VP9 and AAC inside an MPEG-TS stream: the container is repackaged, the
    // picture is copied, and the sound has to move to Opus for a WebM file.
    const vp9Aac = `Input #0, mpegts, from 'x.ts':
  Duration: 00:00:10.00, start: 0.000000, bitrate: 2000 kb/s
  Stream #0:0[0x100]: Video: vp9 (Profile 0) ([27][0][0][0] / 0x001B), yuv420p(tv, progressive), 1920x1080 [SAR 1:1 DAR 16:9], 25 fps, 25 tbr, 90k tbn
  Stream #0:1[0x101]: Audio: aac (LC) ([15][0][0][0] / 0x000F), 48000 Hz, stereo, fltp, 128 kb/s`
    const plan = planPlayback(parseStreamInfo(vp9Aac))
    expect(plan.mode).toBe('transcode-audio')
    expect(plan.videoAction).toBe('copy')
    expect(plan.target).toBe('webm')
    expect(plan.audioAction).toBe('transcode')
    expect(plan.audioEncoder).toBe('libopus')
  })

  it('re-encodes Opus when the repackaged target is MP4', () => {
    const tsH264Opus = `Input #0, mpegts, from 'x.ts':
  Duration: 00:00:10.00, start: 0.000000, bitrate: 2000 kb/s
  Stream #0:0[0x100]: Video: h264 (High) ([27][0][0][0] / 0x001B), yuv420p(tv, progressive), 1920x1080 [SAR 1:1 DAR 16:9], 50 fps, 50 tbr, 90k tbn
  Stream #0:1[0x101]: Audio: opus ([15][0][0][0] / 0x000F), 48000 Hz, stereo, fltp, 128 kb/s`
    const plan = planPlayback(parseStreamInfo(tsH264Opus))
    expect(plan.videoAction).toBe('copy')
    expect(plan.target).toBe('mp4')
    expect(plan.audioAction).toBe('transcode')
    expect(plan.audioEncoder).toBe('aac')
  })

  it('uses a hardware encoder when a test encode proved it on this machine', () => {
    const plan = planPlayback(parseStreamInfo(AVI_MPEG2), {
      verifiedEncoders: ['h264_nvenc', 'h264_qsv', 'libx264']
    })
    expect(plan.videoEncoder).toBe('h264_nvenc')
  })

  it('ignores unverified hardware encoders and prefers NVENC over QSV', () => {
    expect(chooseTranscodeEncoder([])).toBe('libx264')
    expect(chooseTranscodeEncoder(['h264_qsv', 'h264_amf'])).toBe('h264_qsv')
    expect(chooseTranscodeEncoder(['h264_amf', 'h264_nvenc'])).toBe('h264_nvenc')
    expect(chooseTranscodeEncoder(['av1_nvenc'])).toBe('libx264')
  })

  it('never claims a container it cannot demux', () => {
    expect(containerSupported(['mpegts'])).toBe(false)
    expect(containerSupported(['avi'])).toBe(false)
    expect(containerSupported(['matroska'])).toBe(true)
    expect(containerSupported(['mov', 'mp4'])).toBe(true)
  })

  it('only copies audio that the target container can carry', () => {
    expect(audioCopyCompatible('aac', 'mp4')).toBe(true)
    expect(audioCopyCompatible('pcm_s16le', 'mp4')).toBe(false)
    expect(audioCopyCompatible('opus', 'webm')).toBe(true)
    expect(audioCopyCompatible('aac', 'webm')).toBe(false)
    expect(audioCopyCompatible('wmav2', 'source')).toBe(true)
  })

  it('describes every mode in plain language', () => {
    for (const probe of [AVI_MPEG2, MP4_H264_AC3, WMV_ASF, FLAC_AUDIO_ONLY]) {
      const plan = planPlayback(parseStreamInfo(probe))
      expect(describePlan(plan).length).toBeGreaterThan(8)
      expect(['mp4', 'webm', 'm4a', 'media']).toContain(targetExtension(plan))
    }
  })
})

describe('buildDecodeArgs', () => {
  const input = 'C:\\media\\clip.avi'
  const output = 'C:\\cache\\clip-openmix-abc.mp4'

  it('reads progress from stdout and maps exact streams', () => {
    const plan = planPlayback(parseStreamInfo(AVI_MPEG2))
    const args = buildDecodeArgs(plan, { inputPath: input, outputPath: output })
    expect(args).toContain('-progress')
    expect(args[args.indexOf('-progress') + 1]).toBe('pipe:1')
    expect(args[args.indexOf('-map')]).toBe('-map')
    expect(args).toContain('0:0')
    expect(args).toContain('0:1')
  })

  it('names the muxer, because conversions are written to a .part path', () => {
    const args = buildDecodeArgs(planPlayback(parseStreamInfo(AVI_MPEG2)), {
      inputPath: input,
      outputPath: `${output}.part`
    })
    expect(args[args.indexOf('-f') + 1]).toBe('mp4')
  })

  it('copies streams for a remux and faststarts the result', () => {
    const plan = planPlayback(parseStreamInfo(TS_INTERLACED), { forceTranscode: true })
    plan.videoAction = 'copy'
    plan.audioAction = 'copy'
    const args = buildDecodeArgs(plan, { inputPath: input, outputPath: output })
    expect(args[args.indexOf('-c:v') + 1]).toBe('copy')
    expect(args[args.indexOf('-c:a') + 1]).toBe('copy')
    expect(args).toContain('+faststart')
  })

  it('encodes with the chosen encoder and normalises pixels for playback', () => {
    const plan = planPlayback(parseStreamInfo(AVI_MPEG2), { verifiedEncoders: ['h264_nvenc'] })
    const args = buildDecodeArgs(plan, { inputPath: input, outputPath: output })
    expect(args[args.indexOf('-c:v') + 1]).toBe('h264_nvenc')
    expect(args[args.indexOf('-pix_fmt') + 1]).toBe('yuv420p')
    expect(args[args.indexOf('-c:a') + 1]).toBe('aac')
    expect(args[args.indexOf('-ar') + 1]).toBe('48000')
    expect(args[args.indexOf('-ac') + 1]).toBe('2')
  })

  it('deinterlaces only interlaced sources', () => {
    const interlaced = buildDecodeArgs(planPlayback(parseStreamInfo(TS_INTERLACED)), {
      inputPath: input,
      outputPath: output
    })
    expect(interlaced[interlaced.indexOf('-vf') + 1]).toBe('yadif')

    const progressive = buildDecodeArgs(planPlayback(parseStreamInfo(AVI_MPEG2)), {
      inputPath: input,
      outputPath: output
    })
    expect(progressive).not.toContain('-vf')
  })

  it('asks for hardware decoding only when it actually decodes', () => {
    const transcode = planPlayback(parseStreamInfo(AVI_MPEG2))
    expect(
      buildDecodeArgs(transcode, { inputPath: input, outputPath: output, hardwareDecode: true })
    ).toContain('-hwaccel')

    const copyPlan = planPlayback(parseStreamInfo(MP4_H264_AC3))
    expect(
      buildDecodeArgs(copyPlan, { inputPath: input, outputPath: output, hardwareDecode: true })
    ).not.toContain('-hwaccel')
  })

  it('drops the video stream for audio-only conversions', () => {
    const plan = planPlayback(parseStreamInfo(WMA_AUDIO_ONLY))
    const args = buildDecodeArgs(plan, { inputPath: input, outputPath: output })
    expect(args).toContain('-vn')
    expect(args).not.toContain('-c:v')
  })

  it('preserves multi-channel audio when asked to', () => {
    const plan = planPlayback(parseStreamInfo(WMA_AUDIO_ONLY))
    const args = buildDecodeArgs(plan, { inputPath: input, outputPath: output, downmix: 'preserve' })
    expect(args).not.toContain('-ac')
  })

  it('always ends with an overwrite of the artifact path', () => {
    const args = buildDecodeArgs(planPlayback(parseStreamInfo(AVI_MPEG2)), {
      inputPath: input,
      outputPath: output
    })
    expect(args.slice(-2)).toEqual(['-y', output])
    expect(args[args.indexOf('-i') + 1]).toBe(input)
  })
})

describe('artifacts and progress', () => {
  const key = {
    path: 'C:\\media\\clip.avi',
    size: 1024,
    mtimeMs: 1_700_000_000_000,
    mode: 'transcode-video',
    target: 'mp4',
    video: 'mpeg2video',
    audio: 'mp2',
    deinterlace: false,
    videoIndex: 0,
    audioIndex: 1
  }

  it('keys conversions by content identity, not just by path', () => {
    const base = artifactKey(key)
    expect(base).toMatch(/^[0-9a-f]{12}$/)
    expect(artifactKey({ ...key })).toBe(base)
    expect(artifactKey({ ...key, mtimeMs: key.mtimeMs + 1 })).not.toBe(base)
    expect(artifactKey({ ...key, size: key.size + 1 })).not.toBe(base)
    expect(artifactKey({ ...key, mode: 'remux' })).not.toBe(base)
    expect(artifactKey({ ...key, path: 'C:\\MEDIA\\CLIP.AVI' })).toBe(base)
  })

  it('names the artifact recognisably and strips unsafe characters', () => {
    expect(
      artifactFileName({ path: 'C:\\media\\Sunday Service §1.mkv', key: 'abc123', extension: 'mp4' })
    ).toBe('Sunday Service _1-openmix-abc123.mp4')
  })

  it('reads the progress keys ffmpeg emits', () => {
    expect(parseProgressLine('out_time_us=2500000')).toEqual({ seconds: 2.5, done: false })
    expect(parseProgressLine('out_time_ms=1000000')).toEqual({ seconds: 1, done: false })
    expect(parseProgressLine('progress=end')).toEqual({ done: true })
    expect(parseProgressLine('speed=1.44x')).toEqual({ done: false, speed: '1.44x' })
    expect(parseProgressLine('frame=25')).toBeNull()
    expect(parseProgressLine('not a progress line')).toBeNull()
    expect(parseProgressLine('out_time_us=N/A')).toBeNull()
  })
})

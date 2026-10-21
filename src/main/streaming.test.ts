import { describe, it, expect } from 'vitest'
import {
  buildStreamArgs,
  buildMultiStreamArgs,
  estimateStreamingBandwidth,
  type StreamCommandOptions
} from './ffmpeg'
import { StreamingHub } from './services/streamingHub'

describe('Area B: Streaming (Multi-Channel, Encode Once, Send Many)', () => {
  const baseOptions: StreamCommandOptions = {
    url: 'rtmp://a.rtmp.youtube.com/live2',
    streamKey: 'live_test_key_123',
    videoIsH264: true,
    encoder: 'libx264',
    videoBitrateKbps: 4500,
    audioBitrateKbps: 160,
    width: 1920,
    height: 1080,
    fps: 30,
    keyframeIntervalSec: 2,
    audioCodec: 'aac',
    audioSampleRate: 48000,
    useHardwareEncoder: false
  }

  describe('Single-destination arguments (RTMP, RTMPS, SRT)', () => {
    it('builds standard RTMP arguments with correct GOP and FLV flags', () => {
      const args = buildStreamArgs(baseOptions)

      expect(args).toContain('-f')
      expect(args).toContain('flv')
      expect(args).toContain('-flvflags')
      expect(args).toContain('no_duration_filesize')
      // GOP = fps (30) * keyframeInterval (2) = 60
      expect(args).toContain('-g')
      expect(args).toContain('60')
      expect(args).toContain('-keyint_min')
      expect(args).toContain('60')
      // Full destination URL
      expect(args[args.length - 1]).toBe('rtmp://a.rtmp.youtube.com/live2/live_test_key_123')
    })

    it('formats SRT destination with streamid parameter and mpegts container', () => {
      const srtOptions: StreamCommandOptions = {
        ...baseOptions,
        url: 'srt://127.0.0.1:9000?latency=200000',
        streamKey: 'live_srt_feed_01'
      }
      const args = buildStreamArgs(srtOptions)

      expect(args).toContain('-f')
      expect(args).toContain('mpegts')
      const targetUrl = args[args.length - 1]
      expect(targetUrl).toContain('srt://127.0.0.1:9000')
      expect(targetUrl).toContain('streamid=live_srt_feed_01')
    })
  })

  describe('Encode Once, Send Many (Tee Muxer)', () => {
    it('fans out to multiple RTMP destinations via tee muxer with onfail=ignore', () => {
      const targets = [
        { id: 1, url: 'rtmp://a.rtmp.youtube.com/live2', streamKey: 'yt_key' },
        { id: 2, url: 'rtmps://live-api-s.facebook.com:443/rtmp/', streamKey: 'fb_key' },
        { id: 3, url: 'rtmp://live.twitch.tv/app/', streamKey: 'twitch_key' }
      ]

      const args = buildMultiStreamArgs(baseOptions, targets)

      expect(args).toContain('-f')
      expect(args).toContain('tee')
      expect(args).toContain('-map')
      expect(args).toContain('0:v')
      expect(args).toContain('0:a')

      const teeArg = args[args.length - 1]!
      expect(teeArg).toContain('[f=flv:onfail=ignore:flvflags=no_duration_filesize]rtmp://a.rtmp.youtube.com/live2/yt_key')
      expect(teeArg).toContain('[f=flv:onfail=ignore:flvflags=no_duration_filesize]rtmps://live-api-s.facebook.com:443/rtmp/fb_key')
      expect(teeArg).toContain('[f=flv:onfail=ignore:flvflags=no_duration_filesize]rtmp://live.twitch.tv/app/twitch_key')
    })

    it('handles mixed RTMP and SRT destinations in tee muxer output', () => {
      const targets = [
        { id: 1, url: 'rtmp://a.rtmp.youtube.com/live2', streamKey: 'yt_key' },
        { id: 2, url: 'srt://edge.datacenter.com:9998', streamKey: 'srt_token' }
      ]

      const args = buildMultiStreamArgs(baseOptions, targets)
      const teeArg = args[args.length - 1]!

      expect(teeArg).toContain('[f=flv:onfail=ignore')
      expect(teeArg).toContain('[f=mpegts:onfail=ignore]srt://edge.datacenter.com:9998?streamid=srt_token')
    })

    it('delegates to single stream args when exactly 1 target is supplied', () => {
      const targets = [{ id: 1, url: 'rtmp://a.rtmp.youtube.com/live2', streamKey: 'single_key' }]
      const args = buildMultiStreamArgs(baseOptions, targets)

      expect(args).not.toContain('tee')
      expect(args).toContain('flv')
      expect(args[args.length - 1]).toBe('rtmp://a.rtmp.youtube.com/live2/single_key')
    })
  })

  describe('Bandwidth Estimator', () => {
    it('estimates bandwidth for a single 1080p stream as safe', () => {
      const channels = [{ videoBitrate: 4500, audioBitrate: 128, enabled: true }]
      const est = estimateStreamingBandwidth(channels)

      expect(est.totalBitrateKbps).toBe(4628)
      expect(est.totalBitrateMbps).toBeCloseTo(4.6, 1)
      expect(est.recommendedUploadMbps).toBeGreaterThan(6)
      expect(est.status).toBe('safe')
    })

    it('detects high bandwidth requirement when multi-streaming to 4 high-bitrate destinations', () => {
      const channels = [
        { videoBitrate: 6000, audioBitrate: 160, enabled: true },
        { videoBitrate: 6000, audioBitrate: 160, enabled: true },
        { videoBitrate: 6000, audioBitrate: 160, enabled: true },
        { videoBitrate: 6000, audioBitrate: 160, enabled: true }
      ]
      const est = estimateStreamingBandwidth(channels)

      expect(est.totalBitrateMbps).toBeGreaterThan(24)
      expect(est.status).toBe('critical')
      expect(est.warningNote).toContain('gigabit uplink')
    })

    it('ignores disabled streaming destinations in calculation', () => {
      const channels = [
        { videoBitrate: 4000, audioBitrate: 128, enabled: true },
        { videoBitrate: 8000, audioBitrate: 256, enabled: false }
      ]
      const est = estimateStreamingBandwidth(channels)

      expect(est.totalBitrateKbps).toBe(4128)
      expect(est.totalBitrateMbps).toBeCloseTo(4.1, 1)
    })
  })

  describe('StreamingHub Multi-Channel Supervision', () => {
    it('manages channel statuses and reports idle initially', () => {
      const hub = new StreamingHub()
      expect(hub.isStreaming()).toBe(false)
      expect(hub.getAllStatus().length).toBe(0)
    })

    it('estimates bandwidth via hub method', () => {
      const hub = new StreamingHub()
      const est = hub.estimateBandwidth([
        { videoBitrate: 2500, audioBitrate: 128, enabled: true }
      ])
      expect(est.totalBitrateMbps).toBeCloseTo(2.6, 1)
      expect(est.status).toBe('safe')
    })
  })
})

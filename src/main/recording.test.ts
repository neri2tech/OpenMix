import { describe, expect, it, vi } from 'vitest'
import { buildRecordArgs } from './ffmpeg'
import { buildRemuxArgs, resolveRemuxTarget } from './services/remuxService'
import { RecordingWatchdog } from './services/recordingWatchdog'

describe('Area C: Professional Recording & Containers', () => {
  describe('buildRecordArgs container support', () => {
    it('configures MKV (Matroska) container for crash-proof stream recording', () => {
      const args = buildRecordArgs({
        outputPath: 'C:/Recordings/Service.mkv',
        videoIsH264: true,
        encoder: 'libx264',
        audioBitrateKbps: 192
      })

      expect(args).toContain('-c:v')
      expect(args).toContain('copy')
      expect(args.at(-1)).toBe('C:/Recordings/Service.mkv')
    })

    it('enables fragmented keyframe flags for fault-tolerant MP4', () => {
      const args = buildRecordArgs({
        outputPath: 'C:/Recordings/Take.mp4',
        videoIsH264: false,
        encoder: 'libx264',
        faultTolerant: true,
        audioBitrateKbps: 192
      })

      expect(args).toContain('-movflags')
      expect(args).toContain('+frag_keyframe+empty_moov+default_base_moof')
    })

    it('enables faststart by default for standard MP4 and MOV', () => {
      const args = buildRecordArgs({
        outputPath: 'C:/Recordings/Standard.mp4',
        videoIsH264: false,
        encoder: 'libx264',
        faultTolerant: false,
        audioBitrateKbps: 192
      })

      expect(args).toContain('-movflags')
      expect(args).toContain('+faststart')
    })

    it('applies segment splitting when splitMinutes is specified', () => {
      const args = buildRecordArgs({
        outputPath: 'C:/Recordings/LongTake.mp4',
        videoIsH264: false,
        encoder: 'libx264',
        splitMinutes: 30,
        audioBitrateKbps: 192
      })

      expect(args).toContain('-f')
      expect(args).toContain('segment')
      expect(args).toContain('-segment_time')
      expect(args).toContain('1800')
      expect(args).toContain('-reset_timestamps')
      expect(args.at(-1)).toBe('C:/Recordings/LongTake_%03d.mp4')
    })

    it('maps multi-track audio when multiTrackAudio is enabled', () => {
      const args = buildRecordArgs({
        outputPath: 'C:/Recordings/MultiTrack.mkv',
        videoIsH264: true,
        encoder: 'libx264',
        multiTrackAudio: true,
        audioBitrateKbps: 192
      })

      expect(args).toContain('-map')
      expect(args).toContain('0:v')
      expect(args).toContain('0:a:0')
    })

    it('supports broadcast MPEG-TS container output', () => {
      const args = buildRecordArgs({
        outputPath: 'C:/Recordings/BroadcastFeed.ts',
        videoIsH264: true,
        encoder: 'libx264',
        audioBitrateKbps: 192
      })

      expect(args.at(-1)).toBe('C:/Recordings/BroadcastFeed.ts')
    })
  })

  describe('Remux Service', () => {
    it('constructs correct lossless stream-copy arguments for MP4 remuxing', () => {
      const args = buildRemuxArgs('C:/Recordings/Take.mkv', 'C:/Recordings/Take.mp4')

      expect(args).toEqual([
        '-hide_banner',
        '-loglevel',
        'error',
        '-y',
        '-i',
        'C:/Recordings/Take.mkv',
        '-c',
        'copy',
        '-movflags',
        '+faststart',
        'C:/Recordings/Take.mp4'
      ])
    })

    it('resolves default remux target MP4 filename correctly', () => {
      const target1 = resolveRemuxTarget('C:/Recordings/Take.mkv')
      expect(target1.replace(/\\/g, '/')).toContain('/Recordings/Take.mp4')

      const target2 = resolveRemuxTarget('C:/Recordings/Broadcast.ts')
      expect(target2.replace(/\\/g, '/')).toContain('/Recordings/Broadcast.mp4')

      const target3 = resolveRemuxTarget('C:/Recordings/Already.mp4')
      expect(target3.replace(/\\/g, '/')).toContain('/Recordings/Already_faststart.mp4')
    })
  })

  describe('Recording Watchdog & Disk Quota', () => {
    it('correctly calculates free gigabytes and estimated recording minutes', () => {
      const watchdog = new RecordingWatchdog({ warningMb: 5000, emergencyMb: 1000 })
      const mockDir = process.cwd()
      const diskInfo = watchdog.checkDisk(mockDir)

      expect(diskInfo).not.toBeNull()
      if (diskInfo) {
        expect(diskInfo.freeGb).toBeGreaterThanOrEqual(0)
        expect(diskInfo.totalGb).toBeGreaterThan(0)
        expect(diskInfo.percentFree).toBeGreaterThanOrEqual(0)
        expect(diskInfo.percentFree).toBeLessThanOrEqual(100)
        expect(diskInfo.estimatedRecordMinutes).toBeGreaterThanOrEqual(0)
      }
    })

    it('stops active polling cleanly', () => {
      const watchdog = new RecordingWatchdog()
      watchdog.start(process.cwd(), {
        onWarning: vi.fn(),
        onEmergencyStop: vi.fn()
      })
      expect(watchdog.isRunning()).toBe(true)

      watchdog.stop()
      expect(watchdog.isRunning()).toBe(false)
    })
  })
})

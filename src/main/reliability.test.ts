import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { join } from 'node:path'
import * as os from 'node:os'
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { logger } from './services/logger'
import { CredentialStore } from './services/credentialStore'
import { ProcessSupervisor } from './services/processSupervisor'
import { CrashRecoveryService } from './services/crashRecovery'
import type { ProjectState } from '../shared/types'

describe('Area A: Reliability and Crash Hardening', () => {
  const tempTestDir = join(os.tmpdir(), `openmix_test_reliability_${process.pid}`)

  beforeEach(() => {
    if (existsSync(tempTestDir)) {
      rmSync(tempTestDir, { recursive: true, force: true })
    }
    mkdirSync(tempTestDir, { recursive: true })
  })

  afterEach(() => {
    if (existsSync(tempTestDir)) {
      rmSync(tempTestDir, { recursive: true, force: true })
    }
  })

  describe('RotatingLogger & Redaction', () => {
    it('redacts RTMP stream keys, auth tokens and passwords', () => {
      const sensitive =
        'Connecting to rtmp://live.twitch.tv/app/live_user_123456789 with key=secret_token_abc and password="myPassword123"'
      const redacted = logger.redact(sensitive)

      expect(redacted).not.toContain('live_user_123456789')
      expect(redacted).not.toContain('secret_token_abc')
      expect(redacted).not.toContain('myPassword123')
      expect(redacted).toContain('[REDACTED')
    })

    it('redacts user home directory paths on Windows and UNIX', () => {
      const winPath = 'Loaded file from C:\\Users\\Administrator\\Videos\\show.mp4'
      const unixPath = 'Loaded file from /home/johndoe/videos/show.mp4'
      const macPath = 'Loaded file from /Users/alice/videos/show.mp4'

      expect(logger.redact(winPath)).toBe('Loaded file from C:\\Users\\[USER]\\Videos\\show.mp4')
      expect(logger.redact(unixPath)).toBe('Loaded file from /home/[USER]/videos/show.mp4')
      expect(logger.redact(macPath)).toBe('Loaded file from /Users/[USER]/videos/show.mp4')
    })

    it('retains recent log lines in memory for diagnostics export', () => {
      logger.init(tempTestDir)
      logger.info('Test', 'System startup complete')
      logger.warn('Test', 'Minor jitter detected')

      const recent = logger.getRecentLogs()
      expect(recent.length).toBeGreaterThanOrEqual(2)
      expect(recent.some((l) => l.includes('System startup complete'))).toBe(true)
      expect(recent.some((l) => l.includes('Minor jitter detected'))).toBe(true)
    })
  })

  describe('CredentialStore & Project Sanitization', () => {
    const sampleProject: ProjectState = {
      version: 1,
      output: { width: 1920, height: 1080, fps: 30 },
      inputs: [
        {
          id: 'inp1',
          name: 'Video File',
          kind: 'file',
          source: { filePath: 'C:\\Users\\Broadcaster\\Videos\\intro.mp4' } as any
        } as any
      ],
      scenes: [],
      switcher: { programSceneId: '', previewSceneId: '' } as any,
      transition: {} as any,
      overlays: [],
      audio: {} as any,
      stream: {
        url: 'rtmp://a.rtmp.youtube.com/live2',
        streamKey: 'live_yt_super_secret_stream_key'
      } as any,
      streams: [
        {
          id: 1,
          name: 'Facebook Live',
          enabled: true,
          url: 'rtmps://live-api-s.facebook.com:443/rtmp/',
          streamKey: 'FB-9876543210-abcdef',
          videoBitrate: 4500,
          audioBitrate: 128,
          encoderPreset: 'veryfast',
          videoCodec: 'h264'
        }
      ],
      record: {} as any,
      safeAreas: true,
      locked: false
    }

    it('encrypts and decrypts project state credentials', () => {
      const secured = CredentialStore.secureProjectState(sampleProject)
      const restored = CredentialStore.unsecureProjectState(secured)

      expect(restored.stream.streamKey).toBe(sampleProject.stream.streamKey)
      expect(restored.streams?.[0]?.streamKey).toBe(sampleProject.streams?.[0]?.streamKey)
    })

    it('strips all secrets and personal file paths when exporting for sharing', () => {
      const exported = CredentialStore.stripSecretsForExport(sampleProject)

      expect(exported.stream.streamKey).toBe('')
      expect(exported.streams?.[0]?.streamKey).toBe('')
      const filePath = (exported.inputs[0]?.source as any).filePath
      expect(filePath).toBe('intro.mp4')
      expect(filePath).not.toContain('Broadcaster')
    })
  })

  describe('ProcessSupervisor & Watchdogs', () => {
    it('tracks process lifecycle from idle to running and clean stop', () => {
      const sup = new ProcessSupervisor({
        id: 'test_stream',
        type: 'stream',
        name: 'Test Streamer',
        autoRestart: false
      })

      expect(sup.getState().status).toBe('idle')

      sup.onStarted()
      expect(sup.getState().status).toBe('running')
      expect(sup.getState().uptimeMs).toBeGreaterThanOrEqual(0)

      sup.heartbeat()
      expect(sup.getState().status).toBe('running')

      sup.stop()
      expect(sup.getState().status).toBe('idle')
      sup.destroy()
    })

    it('detects stalls when heartbeat times out', () => {
      vi.useFakeTimers()
      const sup = new ProcessSupervisor({
        id: 'test_stall',
        type: 'stream',
        name: 'Stall Test',
        heartbeatTimeoutMs: 100,
        autoRestart: false
      })

      sup.onStarted()
      vi.advanceTimersByTime(2000)
      expect(sup.getState().status).toBe('stalled')

      sup.heartbeat()
      expect(sup.getState().status).toBe('running')
      sup.destroy()
      vi.useRealTimers()
    })

    it('applies exponential backoff for stream reconnections', () => {
      vi.useFakeTimers()
      const sup = new ProcessSupervisor({
        id: 'test_reconnect',
        type: 'stream',
        name: 'Backoff Test',
        maxRestarts: 3,
        autoRestart: true
      })

      sup.onStarted()
      sup.onError('Connection refused by remote host', true)

      expect(sup.getState().status).toBe('reconnecting')
      expect(sup.getState().restartCount).toBe(1)

      sup.destroy()
      vi.useRealTimers()
    })
  })

  describe('CrashRecoveryService', () => {
    it('manages session lockfile and cleans up on clean shutdown', () => {
      const crash = new CrashRecoveryService()
      crash.init(tempTestDir)

      const lockPath = join(tempTestDir, 'session.active')
      expect(existsSync(lockPath)).toBe(true)

      crash.cleanShutdown()
      expect(existsSync(lockPath)).toBe(false)
    })

    it('autosaves project atomically and can restore it', () => {
      const crash = new CrashRecoveryService()
      crash.init(tempTestDir)

      const testProj: ProjectState = {
        version: 1,
        output: { width: 1920, height: 1080, fps: 30 },
        inputs: [],
        scenes: [],
        switcher: { programSceneId: '', previewSceneId: '' } as any,
        transition: {} as any,
        overlays: [],
        audio: {} as any,
        stream: {} as any,
        record: {} as any,
        safeAreas: true,
        locked: false
      }

      const ok = crash.autosave(testProj)
      expect(ok).toBe(true)

      const recovery = crash.checkCrashRecovery()
      expect(recovery.hasCrash).toBe(true)
      expect(recovery.project?.version).toBe(1)

      crash.cleanShutdown()
    })

    it('scans and identifies incomplete recording files (.part and .tmp)', () => {
      const crash = new CrashRecoveryService()
      const recDir = join(tempTestDir, 'recordings')
      mkdirSync(recDir, { recursive: true })

      writeFileSync(join(recDir, 'Show-2026-10-21.mp4.part'), 'test-data-part')
      writeFileSync(join(recDir, 'ISO-Cam1-2026-10-21.mkv.tmp'), 'test-data-tmp')
      writeFileSync(join(recDir, 'Final-Take.mp4'), 'finished-video-data')

      const incomplete = crash.scanIncompleteRecordings(recDir)
      expect(incomplete.length).toBe(2)
      expect(incomplete.some((f) => f.fileName.includes('.part'))).toBe(true)
      expect(incomplete.some((f) => f.fileName.includes('.tmp'))).toBe(true)
      expect(incomplete.some((f) => f.fileName === 'Final-Take.mp4')).toBe(false)
    })
  })
})

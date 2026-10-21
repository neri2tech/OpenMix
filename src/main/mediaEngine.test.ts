import { describe, expect, it } from 'vitest'
import {
  conversionProgress,
  isHardwareEncoder,
  selectCacheEvictions,
  softwareFallbackPlan,
  type CacheEntry
} from './mediaEngine'
import { parseStreamInfo, planPlayback } from './mediaFormat'

const entry = (path: string, size: number, mtimeMs: number): CacheEntry => ({ path, size, mtimeMs })

describe('selectCacheEvictions', () => {
  it('deletes nothing while the cache is inside its budget', () => {
    const entries = [entry('a.mp4', 100, 3), entry('b.mp4', 100, 2)]
    expect(selectCacheEvictions(entries, 1000)).toEqual([])
  })

  it('evicts oldest first until the budget is met', () => {
    const entries = [entry('newest.mp4', 100, 300), entry('oldest.mp4', 100, 100), entry('middle.mp4', 100, 200)]
    // 300 bytes total, budget 150: the two oldest go, the newest stays.
    expect(selectCacheEvictions(entries, 150)).toEqual(['oldest.mp4', 'middle.mp4'])
  })

  it('never evicts an artefact that is being served or converted right now', () => {
    const entries = [entry('in-use.mp4', 100, 100), entry('idle.mp4', 100, 200), entry('newest.mp4', 100, 300)]
    expect(selectCacheEvictions(entries, 50, ['IN-USE.MP4'])).toEqual(['idle.mp4', 'newest.mp4'])
  })

  it('can empty a cache smaller than one file', () => {
    const entries = [entry('only.mp4', 5000, 1)]
    expect(selectCacheEvictions(entries, 0)).toEqual(['only.mp4'])
  })
})

describe('conversionProgress', () => {
  it('reports a fraction once ffmpeg knows how far it has read', () => {
    expect(conversionProgress(30, 120)).toBeCloseTo(0.25)
    expect(conversionProgress(120, 120)).toBe(1)
  })

  it('never runs past 100% or below zero, and copes with unknown duration', () => {
    expect(conversionProgress(300, 120)).toBe(1)
    expect(conversionProgress(-5, 120)).toBe(0)
    expect(conversionProgress(30, undefined)).toBe(0)
    expect(conversionProgress(undefined, 120)).toBe(0)
    expect(conversionProgress(30, 0)).toBe(0)
  })
})

describe('softwareFallbackPlan', () => {
  const avi = `Input #0, avi, from 'clip.avi':
  Duration: 00:00:10.00, start: 0.000000, bitrate: 4000 kb/s
  Stream #0:0: Video: mpeg2video (Main), yuv420p(tv, progressive), 1920x1080, 25 fps, 25 tbr, 25 tbn
  Stream #0:1: Audio: mp2, 48000 Hz, stereo, s16p, 384 kb/s`

  it('retries a hardware encode on the CPU', () => {
    const plan = planPlayback(parseStreamInfo(avi), { verifiedEncoders: ['h264_nvenc', 'h264_qsv'] })
    expect(plan.videoEncoder).toBe('h264_nvenc')
    const fallback = softwareFallbackPlan(plan, true)
    expect(fallback?.videoEncoder).toBe('libx264')
    expect(fallback?.videoAction).toBe('transcode')
    // The audio decision is untouched: only the encoder was the problem.
    expect(fallback?.audioAction).toBe(plan.audioAction)
  })

  it('retries when hardware *decoding* was the only hardware in play', () => {
    // A software encoder is still paired with `-hwaccel auto` on the first try,
    // so a hardware decode failure must be retryable on its own.
    const plan = planPlayback(parseStreamInfo(avi))
    expect(plan.videoEncoder).toBe('libx264')
    expect(softwareFallbackPlan(plan, true)?.videoEncoder).toBe('libx264')
  })

  it('has nothing to retry when the run used no hardware at all', () => {
    const plan = planPlayback(parseStreamInfo(avi))
    expect(softwareFallbackPlan(plan, false)).toBeNull()
  })

  it('recognises the hardware encoder families', () => {
    expect(isHardwareEncoder('h264_nvenc')).toBe(true)
    expect(isHardwareEncoder('hevc_qsv')).toBe(true)
    expect(isHardwareEncoder('av1_amf')).toBe(true)
    expect(isHardwareEncoder('h264_vaapi')).toBe(true)
    expect(isHardwareEncoder('libx264')).toBe(false)
    expect(isHardwareEncoder(undefined)).toBe(false)
  })

  it('has nothing to retry when no video is decoded at all', () => {
    const audioOnly = `Input #0, asf, from 'clip.wma':
  Duration: 00:00:10.00, start: 0.000000, bitrate: 300 kb/s
  Stream #0:0: Audio: wmav2, 48000 Hz, stereo, fltp, 300 kb/s`
    const plan = planPlayback(parseStreamInfo(audioOnly))
    expect(plan.videoAction).toBe('none')
    expect(softwareFallbackPlan(plan, true)).toBeNull()
  })
})

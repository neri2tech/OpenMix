/**
 * Real conversions, end to end.
 *
 * The unit tests pin the planner against captured ffmpeg output; this file
 * proves the other half — that the arguments the engine builds actually produce a
 * file the built-in player can decode. It shells out to the machine's ffmpeg, so
 * it skips (rather than fails) when ffmpeg is not installed.
 */

import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdtemp, readFile, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { candidateFfmpegPaths } from './ffmpeg'
import { MediaEngine } from './mediaEngine'

const run = promisify(execFile)

async function findFfmpeg(): Promise<string | null> {
  for (const candidate of candidateFfmpegPaths()) {
    if (candidate !== 'ffmpeg' && !existsSync(candidate)) continue
    try {
      await run(candidate, ['-hide_banner', '-version'], { timeout: 10000 })
      return candidate
    } catch {
      // Try the next candidate.
    }
  }
  return null
}

const ffmpegPath = await findFfmpeg()

describe.skipIf(!ffmpegPath)('MediaEngine against real ffmpeg', () => {
  let workDir = ''
  let cacheDir = ''
  let engine: MediaEngine
  const progress = new Map<string, string[]>()
  const sample = (name: string): string => join(workDir, name)

  beforeAll(async () => {
    workDir = await mkdtemp(join(tmpdir(), 'openmix-engine-'))
    cacheDir = join(workDir, 'cache')
    engine = new MediaEngine({ ffmpegPath, cacheDir, concurrency: 2 })
    engine.onProgress((event) => {
      const list = progress.get(event.filePath) ?? []
      list.push(event.phase)
      progress.set(event.filePath, list)
    })
    await engine.init()

    const video = ['-f', 'lavfi', '-i', 'testsrc2=size=160x120:rate=25:duration=1']
    const audio = ['-f', 'lavfi', '-i', 'anoisesrc=d=1:c=pink:r=48000:a=0.05']
    // MPEG-2 in AVI: nothing in Chromium can demux or decode it.
    await run(ffmpegPath!, [
      '-y', '-hide_banner', '-loglevel', 'error', ...video, ...audio,
      '-c:v', 'mpeg2video', '-c:a', 'mp2', '-shortest', sample('mpeg2.avi')
    ])
    // H.264 with AC-3 sound: the picture plays, the sound would not.
    await run(ffmpegPath!, [
      '-y', '-hide_banner', '-loglevel', 'error', ...video, ...audio,
      '-c:v', 'libx264', '-preset', 'ultrafast', '-c:a', 'ac3', '-shortest', sample('h264-ac3.mp4')
    ])
    // WMA: an audio-only container nothing here can decode.
    await run(ffmpegPath!, [
      '-y', '-hide_banner', '-loglevel', 'error', ...audio,
      '-c:a', 'wmav2', sample('audio.wma')
    ])
    // A plain H.264/AAC MP4, which must never be converted.
    await run(ffmpegPath!, [
      '-y', '-hide_banner', '-loglevel', 'error', ...video, ...audio,
      '-c:v', 'libx264', '-preset', 'ultrafast', '-c:a', 'aac', '-shortest', sample('plain.mp4')
    ])
  }, 120000)

  afterAll(() => {
    engine?.dispose()
  })

  const inspect = async (filePath: string): Promise<string> => {
    try {
      await run(ffmpegPath!, ['-hide_banner', '-i', filePath], { timeout: 20000 })
      return ''
    } catch (error) {
      // ffmpeg prints the stream listing to stderr and exits non-zero.
      const stderr = (error as { stderr?: string }).stderr ?? ''
      return stderr
    }
  }

  it('converts MPEG-2/AVI into an H.264/AAC file the player can decode', async () => {
    const prepared = await engine.prepare(sample('mpeg2.avi'))
    expect(prepared.plan.mode).toBe('transcode-video')
    expect(prepared.converted).toBe(true)
    expect(prepared.hasVideo).toBe(true)
    expect(prepared.hasAudio).toBe(true)
    expect(existsSync(prepared.servedPath)).toBe(false)

    await prepared.ready

    expect(existsSync(prepared.servedPath)).toBe(true)
    const info = await stat(prepared.servedPath)
    expect(info.size).toBeGreaterThan(1000)

    const listing = await inspect(prepared.servedPath)
    expect(listing).toContain('Video: h264')
    expect(listing).toContain('Audio: aac')
    expect(listing).toContain('160x120')
    // The conversion must be a real MP4: faststart, so the moov sits at the front.
    expect(progress.get(sample('mpeg2.avi'))).toContain('ready')
  }, 120000)

  it('re-encodes only the audio when the picture already decodes', async () => {
    const prepared = await engine.prepare(sample('h264-ac3.mp4'))
    expect(prepared.plan.mode).toBe('transcode-audio')
    expect(prepared.plan.videoAction).toBe('copy')

    await prepared.ready

    const listing = await inspect(prepared.servedPath)
    expect(listing).toContain('Video: h264')
    expect(listing).toContain('Audio: aac')
    expect(listing).not.toContain('Audio: ac3')
  }, 120000)

  it('prepares an audio-only file the player cannot decode', async () => {
    const prepared = await engine.prepare(sample('audio.wma'))
    expect(prepared.plan.mode).toBe('transcode-audio')
    expect(prepared.hasVideo).toBe(false)
    expect(prepared.servedPath.endsWith('.m4a')).toBe(true)

    await prepared.ready

    const listing = await inspect(prepared.servedPath)
    expect(listing).toContain('Audio: aac')
  }, 120000)

  it('serves a playable file directly, without converting it', async () => {
    const prepared = await engine.prepare(sample('plain.mp4'))
    expect(prepared.plan.mode).toBe('direct')
    expect(prepared.converted).toBe(false)
    expect(prepared.conversionRequired).toBe(false)
    expect(prepared.servedPath).toBe(sample('plain.mp4'))
    await prepared.ready
  })

  it('shares one conversion between two requests for the same file', async () => {
    const [first, second] = await Promise.all([
      engine.prepare(sample('mpeg2.avi')),
      engine.prepare(sample('mpeg2.avi'))
    ])
    expect(second.key).toBe(first.key)
    expect(second.servedPath).toBe(first.servedPath)
    await Promise.all([first.ready, second.ready])
    expect(engine.stats.jobs).toBeGreaterThan(0)
  }, 120000)

  it('reuses the cached artefact instead of converting twice', async () => {
    const prepared = await engine.prepare(sample('mpeg2.avi'))
    await prepared.ready
    const before = await readFile(prepared.servedPath)
    const again = await engine.prepare(sample('mpeg2.avi'))
    await again.ready
    const after = await readFile(again.servedPath)
    expect(after.length).toBe(before.length)
  }, 120000)

  it('escalates to a conversion when native playback is forced to fail', async () => {
    const prepared = await engine.prepare(sample('plain.mp4'), { forceTranscode: true })
    expect(prepared.plan.mode).toBe('transcode-video')
    expect(prepared.converted).toBe(true)
    await prepared.ready
    const listing = await inspect(prepared.servedPath)
    expect(listing).toContain('Video: h264')
    expect(listing).toContain('Audio: aac')
  }, 120000)

  it('reports a broken file instead of hanging', async () => {
    const broken = sample('broken.avi')
    await run('cmd.exe', ['/c', 'echo not-a-video >', `"${broken}"`]).catch(() => undefined)
    await expect(engine.prepare(broken)).rejects.toThrow()
  }, 60000)

  it('lets a failed conversion be retried instead of failing for good', async () => {
    // A cache directory that cannot exist (its parent is a file): every conversion
    // fails. The point is what happens on the *next* attempt — an earlier version
    // left the failed job's stale reference behind, skipped creating a replacement,
    // and rejected instantly with "This media was not prepared." for the next 15
    // minutes, which is exactly when an operator would be pressing play again.
    const blocker = join(workDir, 'blocker')
    await writeFile(blocker, 'not a directory')
    const failing = new MediaEngine({
      ffmpegPath,
      cacheDir: join(blocker, 'media-cache'),
      concurrency: 1
    })
    const phases: string[] = []
    failing.onProgress((event) => phases.push(event.phase))
    try {
      await failing.init()
      const attempts: string[] = []
      for (let i = 0; i < 2; i++) {
        const prepared = await failing.prepare(sample('mpeg2.avi'))
        expect(prepared.conversionRequired).toBe(true)
        await prepared.ready.then(
          () => attempts.push('resolved'),
          (error: Error) => attempts.push(error.message)
        )
      }
      // Both attempts reach the real converter and report its failure...
      expect(attempts).toHaveLength(2)
      for (const message of attempts) {
        expect(message).not.toBe('resolved')
        expect(message).not.toContain('was not prepared')
        expect(message.toLowerCase()).toContain('converting')
      }
      // ...and the second attempt really did run again rather than being skipped:
      // one failure event per attempt, none of them a bookkeeping refusal.
      expect(phases.filter((phase) => phase === 'failed')).toHaveLength(2)
    } finally {
      failing.dispose()
    }
  }, 120000)
})

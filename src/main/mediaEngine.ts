/**
 * The conversion engine: the demux/decode half of playback.
 *
 * A file that Chromium cannot demux or decode is prepared here before the
 * renderer ever sees a URL. The engine owns one ffmpeg child process per distinct
 * artefact (not per input), so two inputs opening the same file share one
 * conversion, and it writes to a `.part` file that is renamed only on a clean
 * exit — a half-written MP4 is therefore never served, which matters because a
 * truncated file looks to the player exactly like a corrupt one.
 *
 * Everything here is main-process only: it spawns processes and touches the file
 * system, so the sandboxed renderer asks for it through IPC.
 */

import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdir, readFile, readdir, rename, stat, unlink, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import {
  artifactFileName,
  artifactKey,
  buildDecodeArgs,
  chooseAudioStream,
  chooseVideoStream,
  describePlan,
  parseProgressLine,
  parseStreamInfo,
  planPlayback,
  targetExtension,
  type PlanOptions
} from './mediaFormat'
import { runCapture } from './ffmpeg'
import type { MediaProbeInfo, PlaybackPlan } from '@shared/media'

/**
 * Progress report from a running conversion. The main process turns this into a
 * {@link import('@shared/media').MediaProgressEvent} once it knows which prepared
 * token is waiting on the job.
 */
export interface MediaJobProgress {
  key: string
  filePath: string
  phase: 'planning' | 'converting' | 'ready' | 'failed' | 'cancelled'
  progress: number
  seconds?: number
  totalSeconds?: number
  speed?: string
  message: string
  mode?: PlaybackPlan['mode']
}

export interface MediaEngineOptions {
  /** Discovered ffmpeg binary; the engine is inert without one. */
  ffmpegPath: string | null
  /** Directory holding converted copies. */
  cacheDir: string
  /** Cache budget in bytes; oldest artefacts are evicted beyond it. */
  cacheMaxBytes?: number
  /** How many conversions may run at once. */
  concurrency?: number
  /** Hardware encoders a real test encode proved on this machine. */
  verifiedEncoders?: () => string[]
  /** Injected for tests. */
  now?: () => number
}

export interface PrepareOptions {
  /** Escalation: the file failed to play natively, so re-encode the picture. */
  forceTranscode?: boolean
  videoTrack?: number
  audioTrack?: number
}

export interface PreparedMedia {
  /** Cache identity; two inputs on the same file share it. */
  key: string
  sourcePath: string
  /** File to serve: the original for a direct play, else the converted copy. */
  servedPath: string
  converted: boolean
  conversionRequired: boolean
  plan: PlaybackPlan
  probe: MediaProbeInfo
  durationSeconds?: number
  width?: number
  height?: number
  hasVideo: boolean
  hasAudio: boolean
  /** Resolves when `servedPath` is playable, rejects with a reason otherwise. */
  ready: Promise<void>
}

export interface CacheEntry {
  path: string
  size: number
  mtimeMs: number
}

/** One conversion, shared by every input that asks for the same artefact. */
interface ConversionJob {
  key: string
  sourcePath: string
  artifactPath: string
  partialPath: string
  plan: PlaybackPlan
  durationSeconds?: number
  status: 'queued' | 'running' | 'done' | 'failed' | 'cancelled'
  progress: number
  seconds?: number
  speed?: string
  error?: string
  child: ChildProcessWithoutNullStreams | null
  /** Marks the current run as intentionally stopped, so its exit is not a failure. */
  cancelCurrentRun?: () => void
  /**
   * Account for the current child process. Returns false when this run was
   * already accounted for (a failed spawn emits both `error` and `close`).
   */
  settleCurrentRun?: () => boolean
  waiters: Array<{ resolve: () => void; reject: (error: Error) => void }>
  refs: number
  attempts: number
  lastActivity: number
  completedBytes: number
  /** Set when the job reaches a terminal state, so old entries can be dropped. */
  finishedAt?: number
  /** Whether the run that just exited asked the GPU for anything. */
  lastRunUsedHardware: boolean
}

const DEFAULT_CACHE_BYTES = 40 * 1024 * 1024 * 1024
const DEFAULT_CONCURRENCY = 2
/** A conversion that reports nothing for this long is considered wedged. */
const STALL_TIMEOUT_MS = 45_000
const PROGRESS_THROTTLE_MS = 200

/**
 * Which cached artefacts to delete to get back under the budget.
 *
 * Pure so the policy is testable: oldest first, never touching a file that is
 * being served or produced right now.
 */
export function selectCacheEvictions(
  entries: CacheEntry[],
  maxBytes: number,
  protectedPaths: Iterable<string> = []
): string[] {
  const keep = new Set([...protectedPaths].map((path) => path.toLowerCase()))
  const candidates = entries
    .filter((entry) => !keep.has(entry.path.toLowerCase()))
    .sort((a, b) => a.mtimeMs - b.mtimeMs)
  let total = entries.reduce((sum, entry) => sum + entry.size, 0)
  const evicted: string[] = []
  for (const candidate of candidates) {
    if (total <= maxBytes) break
    evicted.push(candidate.path)
    total -= candidate.size
  }
  return evicted
}

/** Fraction of a conversion that has completed, clamped to 0..1. */
export function conversionProgress(seconds: number | undefined, duration: number | undefined): number {
  if (seconds === undefined || !duration || duration <= 0) return 0
  return Math.min(1, Math.max(0, seconds / duration))
}

/**
 * Software fallback for a plan whose hardware attempt failed.
 *
 * Hardware encode and hardware decode both fail on machines whose driver,
 * session or codec support differs from what `-encoders` advertised. Retrying
 * once in software turns "this file will not play" into "this file takes a little
 * longer", which is the trade a live production wants.
 */
export function softwareFallbackPlan(plan: PlaybackPlan, hardwareAttempted: boolean): PlaybackPlan | null {
  if (!hardwareAttempted) return null
  if (plan.videoAction !== 'transcode') return null
  return {
    ...plan,
    videoEncoder: 'libx264',
    reasons: [...plan.reasons, 'Hardware decoding or encoding was unavailable, so the conversion ran on the CPU.']
  }
}

/** Encoders that run on the GPU, and therefore can fail at runtime. */
export function isHardwareEncoder(name: string | undefined): boolean {
  return typeof name === 'string' && /_(nvenc|qsv|amf|vaapi|videotoolbox)$/.test(name)
}

export class MediaEngine {
  private readonly jobs = new Map<string, ConversionJob>()
  private readonly probes = new Map<string, { size: number; mtimeMs: number; probe: MediaProbeInfo }>()
  private readonly inFlightProbes = new Map<string, Promise<MediaProbeInfo>>()
  private readonly listeners = new Set<(event: MediaJobProgress) => void>()
  private readonly now: () => number
  private watchdog: NodeJS.Timeout | null = null
  private running = 0
  private disposed = false
  private lastEmit = new Map<string, number>()
  private probeSaveTimer: NodeJS.Timeout | null = null

  constructor(private readonly options: MediaEngineOptions) {
    this.now = options.now ?? (() => Date.now())
  }

  /* ------------------------------------------------------------ lifecycle */

  /** Create the cache directory, drop leftovers, load persistent probe cache, and enforce the budget. */
  async init(): Promise<void> {
    const { cacheDir } = this.options
    if (!existsSync(cacheDir)) {
      await mkdir(cacheDir, { recursive: true }).catch(() => undefined)
    }
    // Load persisted media probe cache to make startup playback instantaneous
    const probeCacheFile = join(cacheDir, 'probes-cache.json')
    try {
      if (existsSync(probeCacheFile)) {
        const raw = await readFile(probeCacheFile, 'utf8')
        const entries = JSON.parse(raw) as Record<string, { size: number; mtimeMs: number; probe: MediaProbeInfo }>
        if (entries && typeof entries === 'object') {
          for (const [p, val] of Object.entries(entries)) {
            if (val && typeof val.size === 'number' && val.probe) {
              this.probes.set(p, val)
            }
          }
        }
      }
    } catch {
      // Non-fatal if probe cache is missing or corrupt
    }

    // `.part` files are conversions that were interrupted by a crash or a kill;
    // nothing can finish them, so they are removed rather than resumed.
    try {
      for (const name of await readdir(cacheDir)) {
        if (name.endsWith('.part')) {
          await unlink(join(cacheDir, name)).catch(() => undefined)
        }
      }
    } catch {
      // A missing or unreadable cache directory is not fatal.
    }
    await this.prune()
  }

  private scheduleProbeCacheSave(): void {
    if (this.probeSaveTimer) return
    this.probeSaveTimer = setTimeout(async () => {
      this.probeSaveTimer = null
      try {
        const obj: Record<string, { size: number; mtimeMs: number; probe: MediaProbeInfo }> = {}
        for (const [k, v] of this.probes.entries()) {
          obj[k] = v
        }
        await writeFile(join(this.options.cacheDir, 'probes-cache.json'), JSON.stringify(obj, null, 2), 'utf8')
      } catch {
        // Non-fatal
      }
    }, 500)
  }

  dispose(): void {
    this.disposed = true
    if (this.probeSaveTimer) {
      clearTimeout(this.probeSaveTimer)
      this.probeSaveTimer = null
    }
    if (this.watchdog) {
      clearInterval(this.watchdog)
      this.watchdog = null
    }
    for (const job of this.jobs.values()) {
      if (job.child) {
        try {
          job.child.kill()
        } catch {
          // Already gone.
        }
      }
    }
  }

  onProgress(listener: (event: MediaJobProgress) => void): () => void {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  get stats(): { jobs: number; running: number; cached: number } {
    return {
      jobs: this.jobs.size,
      running: this.running,
      cached: [...this.jobs.values()].filter((job) => job.status === 'done').length
    }
  }

  /* --------------------------------------------------------------- probing */

  /** Inspect a file, reusing the previous inspection while it stays unchanged. */
  async probe(filePath: string): Promise<MediaProbeInfo> {
    const ffmpegPath = this.options.ffmpegPath
    if (!ffmpegPath) {
      throw new Error('ffmpeg was not found, so this file cannot be inspected for playback.')
    }
    const cleanPath = (filePath || '').trim().replace(/^["']|["']$/g, '')
    let size = 0
    let mtimeMs = 0
    try {
      const info = await stat(cleanPath)
      size = info.size
      mtimeMs = info.mtimeMs
    } catch {
      throw new Error(`The media file could not be read: ${cleanPath}`)
    }
    const cached = this.probes.get(cleanPath)
    if (cached && cached.size === size && cached.mtimeMs === mtimeMs) return cached.probe

    // Deduplicate in-flight probes so multiple inputs opening the same file don't spawn duplicate ffmpeg instances
    const inFlight = this.inFlightProbes.get(cleanPath)
    if (inFlight) return inFlight

    const probePromise = (async (): Promise<MediaProbeInfo> => {
      // Use constrained analyzeduration and probesize to probe fast headers in ~100ms instead of scanning gigabytes
      const result = await runCapture(
        ffmpegPath,
        ['-hide_banner', '-analyzeduration', '2000000', '-probesize', '2000000', '-i', cleanPath],
        15000
      )
      const probe = parseStreamInfo(`${result.stdout}\n${result.stderr}`)
      if (probe.streams.length === 0) {
        throw new Error(
          `"${filePath.split(/[\\/]/).pop()}" could not be opened: ${result.stderr.trim().split(/\r?\n/).slice(-3).join(' ').slice(0, 300)}`
        )
      }
      this.probes.set(filePath, { size, mtimeMs, probe })
      this.scheduleProbeCacheSave()
      return probe
    })().finally(() => {
      this.inFlightProbes.delete(filePath)
    })

    this.inFlightProbes.set(filePath, probePromise)
    return probePromise
  }

  /* ------------------------------------------------------------- preparing */

  /**
   * Work out how a file will play and, when a conversion is needed, start it.
   *
   * Resolves as soon as the plan is known — long before a long conversion has
   * finished — because the operator may remove the input again, and the renderer
   * needs the token to be able to cancel. `PreparedMedia.ready` carries the
   * waiting part.
   */
  async prepare(filePath: string, options: PrepareOptions = {}): Promise<PreparedMedia> {
    const probe = await this.probe(filePath)
    const planOptions: PlanOptions = {}
    if (options.forceTranscode) planOptions.forceTranscode = true
    if (options.videoTrack !== undefined) planOptions.videoTrack = options.videoTrack
    if (options.audioTrack !== undefined) planOptions.audioTrack = options.audioTrack
    const verified = this.options.verifiedEncoders?.()
    if (verified && verified.length > 0) planOptions.verifiedEncoders = verified
    const plan = planPlayback(probe, planOptions)

    const video = chooseVideoStream(probe, options.videoTrack)
    const audio = chooseAudioStream(probe, options.audioTrack)
    const info = await stat(filePath)
    const key = artifactKey({
      path: filePath,
      size: info.size,
      mtimeMs: info.mtimeMs,
      mode: plan.mode,
      target: plan.target,
      video: plan.videoCodec ?? 'none',
      audio: plan.audioCodec ?? 'none',
      deinterlace: plan.deinterlace,
      videoIndex: plan.videoStreamIndex,
      audioIndex: plan.audioStreamIndex
    })

    const base: Omit<PreparedMedia, 'servedPath' | 'converted' | 'conversionRequired' | 'ready'> = {
      key,
      sourcePath: filePath,
      plan,
      probe,
      hasVideo: Boolean(video),
      hasAudio: Boolean(audio)
    }
    if (probe.durationSeconds !== undefined) base.durationSeconds = probe.durationSeconds
    if (video?.width !== undefined) base.width = video.width
    if (video?.height !== undefined) base.height = video.height

    if (plan.mode === 'direct') {
      return {
        ...base,
        servedPath: filePath,
        converted: false,
        conversionRequired: false,
        ready: Promise.resolve()
      }
    }

    const artifactPath = join(
      this.options.cacheDir,
      artifactFileName({ path: filePath, key, extension: targetExtension(plan) })
    )
    this.emit({
      key,
      filePath,
      phase: 'planning',
      progress: 0,
      message: describePlan(plan),
      mode: plan.mode
    })
    // Reuse a finished artefact, otherwise queue the work. A previous failure is
    // forgotten here: the operator pressing play again deserves a fresh attempt.
    // The decision reads the job map only — an earlier version kept a stale
    // reference to the job it had just deleted, skipped both branches, and left a
    // failed conversion permanently unrepeatable.
    const previous = this.jobs.get(artifactPath)
    if (previous && (previous.status === 'failed' || previous.status === 'cancelled')) {
      this.jobs.delete(artifactPath)
    }
    if (!this.jobs.has(artifactPath)) {
      if (existsSync(artifactPath)) {
        this.jobs.set(
          artifactPath,
          this.createJob(key, filePath, artifactPath, plan, probe.durationSeconds, 'done')
        )
      } else {
        this.jobs.set(
          artifactPath,
          this.createJob(key, filePath, artifactPath, plan, probe.durationSeconds, 'queued')
        )
        this.pump()
      }
    }

    return {
      ...base,
      servedPath: artifactPath,
      converted: true,
      conversionRequired: true,
      ready: this.whenReady(artifactPath)
    }
  }

  private createJob(
    key: string,
    sourcePath: string,
    artifactPath: string,
    plan: PlaybackPlan,
    durationSeconds: number | undefined,
    status: ConversionJob['status']
  ): ConversionJob {
    const job: ConversionJob = {
      key,
      sourcePath,
      artifactPath,
      partialPath: `${artifactPath}.part`,
      plan,
      status,
      progress: status === 'done' ? 1 : 0,
      child: null,
      waiters: [],
      refs: 0,
      attempts: 0,
      lastActivity: this.now(),
      completedBytes: 0,
      lastRunUsedHardware: false
    }
    if (durationSeconds !== undefined) job.durationSeconds = durationSeconds
    return job
  }

  /** Wait until an artefact exists and is playable. */
  whenReady(artifactPath: string): Promise<void> {
    const job = this.jobs.get(artifactPath)
    if (!job) return Promise.reject(new Error('This media was not prepared.'))
    if (job.status === 'done') return Promise.resolve()
    if (job.status === 'failed') return Promise.reject(new Error(job.error ?? 'The conversion failed.'))
    if (job.status === 'cancelled') return Promise.reject(new Error('The conversion was cancelled.'))
    return new Promise<void>((resolve, reject) => {
      job.waiters.push({ resolve, reject })
    })
  }

  /**
   * Record that another input is using this artefact. The conversion survives
   * until the last holder lets go.
   */
  retain(key: string): void {
    const job = [...this.jobs.values()].find((entry) => entry.key === key)
    if (job) job.refs += 1
  }

  /**
   * Drop one holder. When nobody wants the artefact any more, a conversion that
   * is still running is stopped: leaving four cores converting a file no input
   * will ever show is exactly how a mixer misses frames elsewhere.
   */
  release(key: string): void {
    for (const job of [...this.jobs.values()]) {
      if (job.key !== key) continue
      job.refs = Math.max(0, job.refs - 1)
      if (job.refs === 0 && (job.status === 'running' || job.status === 'queued')) {
        this.cancel(job, 'The input was removed before the conversion finished.')
      }
    }
  }

  /* ---------------------------------------------------------------- queue */

  private pump(): void {
    const limit = this.options.concurrency ?? DEFAULT_CONCURRENCY
    if (this.running >= limit || this.disposed) return
    for (const job of this.jobs.values()) {
      if (this.running >= limit) return
      if (job.status === 'queued') this.start(job)
    }
  }

  private start(job: ConversionJob): void {
    const ffmpegPath = this.options.ffmpegPath
    if (!ffmpegPath) {
      this.fail(job, 'ffmpeg was not found, so this file cannot be converted for playback.')
      return
    }
    job.status = 'running'
    job.attempts += 1
    job.lastActivity = this.now()
    this.running += 1
    this.startWatchdog()

    const hardware = job.attempts === 1
    const hardwareDecode = hardware && job.plan.videoAction === 'transcode'
    job.lastRunUsedHardware = hardwareDecode || isHardwareEncoder(job.plan.videoEncoder)
    const args = buildDecodeArgs(job.plan, {
      inputPath: job.sourcePath,
      outputPath: job.partialPath,
      hardwareDecode,
      downmix: 'stereo'
    })

    let stderrTail: string[] = []
    let stdoutBuffer = ''
    let cancelled = false
    job.child = spawn(ffmpegPath, args, { windowsHide: true })

    /**
     * One run settles exactly once.
     *
     * A failed spawn emits `error` *and then* `close` (verified on Node 24: a
     * bogus binary gives error=ENOENT followed by close with code -4058), and a
     * killed process still emits `close`. Without this guard the concurrency
     * counter was decremented twice, the watchdog cleared itself while work was
     * still running, and a late `close` could fail a job that was already being
     * retried.
     */
    let settled = false
    const settleRun = (): boolean => {
      if (settled) return false
      settled = true
      this.running = Math.max(0, this.running - 1)
      job.child = null
      return true
    }
    job.settleCurrentRun = settleRun

    job.child.stdout.setEncoding('utf8')
    job.child.stdout.on('data', (chunk: string) => {
      job.lastActivity = this.now()
      stdoutBuffer += chunk
      const lines = stdoutBuffer.split(/\r?\n/)
      stdoutBuffer = lines.pop() ?? ''
      for (const line of lines) {
        const update = parseProgressLine(line)
        if (!update) continue
        if (update.seconds !== undefined) {
          job.seconds = update.seconds
          job.progress = conversionProgress(update.seconds, job.durationSeconds)
        }
        if (update.speed) job.speed = update.speed
        this.emitConversion(job)
      }
    })

    job.child.stderr.setEncoding('utf8')
    job.child.stderr.on('data', (chunk: string) => {
      job.lastActivity = this.now()
      stderrTail = [...stderrTail, ...chunk.split(/\r?\n/).filter((line) => line.trim())].slice(-12)
    })

    job.child.on('error', (error) => {
      if (!settleRun()) return
      this.handleExit(job, null, `ffmpeg could not start: ${error.message}`, false)
    })

    job.child.on('close', (code) => {
      // A run already accounted for by `error` or by the watchdog must not be
      // settled again when the process finally reaps.
      if (!settleRun()) return
      if (cancelled) return
      this.handleExit(job, code, stderrTail.join(' '), cancelled)
    })

    // `cancel` needs a way to mark this run as intentionally stopped.
    job.cancelCurrentRun = (): void => {
      cancelled = true
    }
  }

  private handleExit(
    job: ConversionJob,
    code: number | null,
    stderr: string,
    cancelled: boolean
  ): void {
    if (cancelled || job.status === 'cancelled') return
    if (code === 0) {
      void this.finish(job)
      return
    }
    // A hardware attempt that fails is retried in software: `-encoders` lists
    // what was compiled in, not what this GPU, driver and session can run.
    const fallback = softwareFallbackPlan(job.plan, job.lastRunUsedHardware)
    if (job.attempts === 1 && fallback) {
      job.plan = fallback
      job.status = 'queued'
      job.progress = 0
      job.lastRunUsedHardware = false
      void unlink(job.partialPath).catch(() => undefined)
      this.emit({
        key: job.key,
        filePath: job.sourcePath,
        phase: 'planning',
        progress: 0,
        message: 'Hardware encoding failed; retrying on the CPU…',
        mode: job.plan.mode
      })
      this.pump()
      return
    }
    const detail = stderr.trim().slice(-400)
    this.fail(
      job,
      `${descriptionFor(job)} failed${detail ? `: ${detail}` : ' (no output from ffmpeg).'}`
    )
  }

  private async finish(job: ConversionJob): Promise<void> {
    try {
      const info = await stat(job.partialPath)
      if (info.size === 0) {
        this.fail(job, `${descriptionFor(job)} produced an empty file.`)
        return
      }
      job.completedBytes = info.size
      await rename(job.partialPath, job.artifactPath)
    } catch (error) {
      this.fail(
        job,
        `${descriptionFor(job)} could not be saved: ${error instanceof Error ? error.message : String(error)}`
      )
      return
    }
    job.status = 'done'
    job.progress = 1
    this.emit({
      key: job.key,
      filePath: job.sourcePath,
      phase: 'ready',
      progress: 1,
      message: 'Ready to play.',
      mode: job.plan.mode,
      ...(job.durationSeconds !== undefined ? { totalSeconds: job.durationSeconds } : {})
    })
    for (const waiter of job.waiters.splice(0)) waiter.resolve()
    void this.prune()
  }

  private fail(job: ConversionJob, message: string): void {
    job.status = 'failed'
    job.error = message
    job.finishedAt = this.now()
    this.emit({
      key: job.key,
      filePath: job.sourcePath,
      phase: 'failed',
      progress: job.progress,
      message,
      mode: job.plan.mode
    })
    for (const waiter of job.waiters.splice(0)) waiter.reject(new Error(message))
  }

  private cancel(job: ConversionJob, reason: string): void {
    job.cancelCurrentRun?.()
    job.status = 'cancelled'
    job.finishedAt = this.now()
    this.emit({
      key: job.key,
      filePath: job.sourcePath,
      phase: 'cancelled',
      progress: job.progress,
      message: reason,
      mode: job.plan.mode
    })
    if (job.child) {
      try {
        job.child.kill()
      } catch {
        // Already gone.
      }
    }
    for (const waiter of job.waiters.splice(0)) waiter.reject(new Error(reason))
    void unlink(job.partialPath).catch(() => undefined)
  }

  /* -------------------------------------------------------------- emitting */

  private emitConversion(job: ConversionJob): void {
    const now = this.now()
    const last = this.lastEmit.get(job.key) ?? 0
    // Progress lines arrive faster than any UI can use; throttle to spare the IPC
    // channel and the render loop.
    if (now - last < PROGRESS_THROTTLE_MS) return
    this.lastEmit.set(job.key, now)
    const emit: MediaJobProgress = {
      key: job.key,
      filePath: job.sourcePath,
      phase: 'converting',
      progress: job.progress,
      message: describePlan(job.plan),
      mode: job.plan.mode
    }
    if (job.seconds !== undefined) emit.seconds = job.seconds
    if (job.durationSeconds !== undefined) emit.totalSeconds = job.durationSeconds
    if (job.speed) emit.speed = job.speed
    this.emit(emit)
  }

  private emit(event: MediaJobProgress): void {
    for (const listener of this.listeners) {
      try {
        listener(event)
      } catch {
        // A broken listener must not stop a conversion.
      }
    }
  }

  /* --------------------------------------------------------------- upkeep */

  private startWatchdog(): void {
    if (this.watchdog) return
    this.watchdog = setInterval(() => {
      const now = this.now()
      for (const job of this.jobs.values()) {
        if (job.status !== 'running' || !job.child) continue
        if (now - job.lastActivity > STALL_TIMEOUT_MS) {
          const stalled = job.child
          // Account for the run before failing it, so the process's own `close`
          // does not settle the same run a second time.
          if (job.settleCurrentRun && !job.settleCurrentRun()) continue
          try {
            stalled.kill()
          } catch {
            // Already gone.
          }
          this.fail(job, `${descriptionFor(job)} stopped responding and was cancelled.`)
        }
      }
      if (this.running === 0 && this.watchdog) {
        clearInterval(this.watchdog)
        this.watchdog = null
      }
    }, 5000)
    // Do not hold the process open for the watchdog alone.
    this.watchdog.unref?.()
  }

  /** Keep the cache inside its budget, never evicting anything in use now. */
  async prune(): Promise<string[]> {
    const { cacheDir, cacheMaxBytes = DEFAULT_CACHE_BYTES } = this.options
    let names: string[]
    try {
      names = await readdir(cacheDir)
    } catch {
      return []
    }
    const entries: CacheEntry[] = []
    for (const name of names) {
      const path = join(cacheDir, name)
      try {
        const info = await stat(path)
        if (info.isFile()) entries.push({ path, size: info.size, mtimeMs: info.mtimeMs })
      } catch {
        // Vanished between listing and stat.
      }
    }
    const inUse = new Set(
      [...this.jobs.values()].flatMap((job) => [job.artifactPath, job.partialPath])
    )
    const evicted = selectCacheEvictions(entries, cacheMaxBytes, inUse)
    for (const path of evicted) {
      await unlink(path).catch(() => undefined)
    }
    // Terminal job records are kept only long enough for a late waiter to learn
    // what happened, then dropped so the map cannot grow without bound.
    const cutoff = this.now() - 15 * 60_000
    for (const [artifactPath, job] of [...this.jobs.entries()]) {
      if (job.finishedAt !== undefined && job.finishedAt < cutoff && job.refs === 0) {
        this.jobs.delete(artifactPath)
      }
    }
    return evicted
  }
}

function descriptionFor(job: ConversionJob): string {
  const name = job.sourcePath.split(/[\\/]/).pop() ?? job.sourcePath
  return `Converting "${name}"`
}

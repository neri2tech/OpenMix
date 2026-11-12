import { app, BrowserWindow, desktopCapturer, dialog, ipcMain, screen, session, shell } from 'electron'
import { readFile, writeFile, mkdir, readdir, unlink, copyFile, rename } from 'node:fs/promises'
import { existsSync, readFileSync, writeFileSync, statSync, mkdirSync, statfsSync, unlinkSync } from 'node:fs'
import { join, extname, dirname, basename } from 'node:path'
import * as os from 'node:os'
import type { FullscreenDisplay, FullscreenSource, PresetInfo, ProjectState } from '../shared/types'
import {
  IPC,
  type AppInfo,
  type AppPaths,
  type DeviceListing,
  type DiagnosticsReport,
  type DiskSpaceInfo,
  type IncompleteRecording,
  type MediaPrepareResult,
  type MediaProgressEvent,
  type MediaWaitResult,
  type OutputPathValidation,
  type OutputResult,
  type PrepareMediaRequest,
  type PresetLoadResult,
  type PresetSaveRequest,
  type ProbeResult,
  type ProcessStatus,
  type SnapshotRequest,
  type StartRecordRequest,
  type StartStreamRequest
} from '../shared/bridge'
import type { MediaPreparation } from '../shared/media'
import {
  FfmpegProcess,
  buildRecordArgs,
  buildStreamArgs,
  collectEncoders,
  containerOf,
  detectEncoders,
  ensureDirectory,
  ensureParentDirectory,
  findFfmpeg,
  isSupportedStreamUrl,
  probeDirectoryWritable,
  probeMedia,
  runCapture,
  summariseStreamFailure
} from './ffmpeg'
import {
  PROJECT_EXTENSION,
  isLegacyProjectFile,
  isOpenableProjectFile,
  isProjectFile,
  projectStem
} from '../shared/projectFile'
import { normaliseProject } from '../engine/project'
import { bookNameToIndex, indexToBookName } from '../engine/bible'
import { WebControllerServer } from './webServer'
import { MediaEngine, type PrepareOptions } from './mediaEngine'
import { MediaServer, mimeTypeFor } from './mediaServer'
import { logger } from './services/logger'
import { CredentialStore } from './services/credentialStore'
import { crashRecovery } from './services/crashRecovery'
import { ProcessSupervisor } from './services/processSupervisor'
import { streamingHub } from './services/streamingHub'
import { remuxToMp4 } from './services/remuxService'
import { recordingWatchdog } from './services/recordingWatchdog'
import { bibleApiService } from './services/bibleApiService'
import { ndiService } from './services/ndiService'
import { ptzService } from './services/ptzService'
import {
  checkApplicationUpdates,
  initStoreCompliantAutoUpdates,
  getDistributionChannel,
  isStoreDistribution
} from './services/storeAutoUpdater'

const isDev = !app.isPackaged

/* ------------------------------------------------------------- build stamp */

interface BuildInfo {
  /** Local build time, e.g. "2026-10-10 17:05". */
  buildTime: string
}

/**
 * The launcher (run.bat -> tools/write-build-stamp.mjs) writes build-info.json
 * next to this bundle on every launch. Showing that stamp in the window title
 * and in the status strip is what lets an operator confirm that the window they
 * are looking at is the build that was just produced, rather than an older
 * instance still running old code.
 */
function readBuildInfo(): BuildInfo | null {
  try {
    const raw = readFileSync(join(__dirname, '../build-info.json'), 'utf8')
    const parsed = JSON.parse(raw) as { buildTime?: unknown }
    if (typeof parsed.buildTime !== 'string') return null
    const buildTime = parsed.buildTime.trim()
    return buildTime.length > 0 ? { buildTime } : null
  } catch {
    // Development runs (electron-vite dev) have no stamp; the UI then omits it.
    return null
  }
}

const BUILD_INFO = readBuildInfo()

/** Window title carrying the build stamp, when the launcher wrote one. */
const WINDOW_TITLE = BUILD_INFO ? `OpenMix — build ${BUILD_INFO.buildTime}` : 'OpenMix'

/**
 * Chromium throttles requestAnimationFrame when a window is unfocused, occluded
 * or backgrounded. That is right for a normal app, but OpenMix's render loop *is*
 * the program output: when it stalls, a recording under-runs and a stream drops
 * frames. An operator who alt-tabs during a show would silently get a 1 fps
 * output.
 *
 * Measured before this fix: rAF fired at exactly 1 Hz (1011 ms between frames)
 * with the window visible but not focused. `CalculateNativeWinOcclusion` is the
 * Windows-specific culprit and must be disabled by name in --disable-features;
 * the occlusion/backgrounding switches alone do not cover it.
 */
const existingDisabledFeatures = app.commandLine.getSwitchValue('disable-features')
const disabledFeatures = existingDisabledFeatures
  ? `${existingDisabledFeatures},CalculateNativeWinOcclusion`
  : 'CalculateNativeWinOcclusion'
app.commandLine.appendSwitch('disable-features', disabledFeatures)
app.commandLine.appendSwitch('disable-backgrounding-occluded-windows')
app.commandLine.appendSwitch('disable-renderer-backgrounding')
app.commandLine.appendSwitch('disable-background-timer-throttling')
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required')

/* ------------------------------------------------------------ ffmpeg state */

interface OutputSlot {
  process: FfmpegProcess | null
  status: ProcessStatus
  outputPath?: string
  /** Set while an intentional stop is in progress so the exit watcher stays quiet. */
  stopping?: boolean
  supervisor?: ProcessSupervisor
  autoRemuxMp4?: boolean
  targetDir?: string
}

const recorders = new Map<string, OutputSlot>()
recorders.set('master', { process: null, status: { state: 'idle', log: [] } })
recorders.set('clean', { process: null, status: { state: 'idle', log: [] } })
recorders.set('multicorder', { process: null, status: { state: 'idle', log: [] } })

const streamers = new Map<number, OutputSlot>()
for (let i = 1; i <= 5; i++) {
  streamers.set(i, { process: null, status: { state: 'idle', log: [] } })
}

let ffmpegPath: string | null = null
let encoderCache: Awaited<ReturnType<typeof detectEncoders>> | null = null

function encoderCachePath(): string {
  return join(app.getPath('userData'), 'encoder-cache.json')
}

async function resolveFfmpeg(): Promise<string | null> {
  if (ffmpegPath) return ffmpegPath
  // Fast path: find ffmpeg binary in <50ms without waiting for hardware tests
  const fast = await findFfmpeg()
  if (fast) {
    ffmpegPath = fast
    if (!encoderCache) {
      void detectEncoders(encoderCachePath()).then((info) => {
        encoderCache = info
        streamingHub.setEncoderCache(info ? { verified: info.verified ?? [] } : null)
        streamingHub.setFfmpegResolver(resolveFfmpeg)
        streamingHub.setEncoderValidator(missingEncoders)
      })
    }
    return fast
  }
  if (!encoderCache) encoderCache = await detectEncoders(encoderCachePath())
  ffmpegPath = encoderCache.ffmpegPath
  return ffmpegPath
}

/* ------------------------------------------------------ media playback state */

/**
 * One prepared file, as the renderer sees it: a handle on the loopback media
 * server plus the cache identity of the conversion behind it.
 */
interface PreparedMediaEntry {
  /** Cache identity shared with the conversion engine. */
  key: string
  sourcePath: string
  /** Original file, or the converted copy once it exists. */
  servedPath: string
  /** Opaque handle the renderer holds on to. */
  mediaId: string
  url: string
  conversionRequired: boolean
}

let mediaEngine: MediaEngine | null = null
let mediaServer: MediaServer | null = null
const preparedMedia = new Map<string, PreparedMediaEntry>()

/**
 * The media engine is built on first use so a machine without ffmpeg still
 * starts OpenMix: cameras, titles and colour sources need no decoder at all.
 */
async function ensureMediaEngine(): Promise<MediaEngine | null> {
  const binary = await resolveFfmpeg()
  if (!binary || !mediaServer?.listening) return null
  if (mediaEngine) return mediaEngine
  const engine = new MediaEngine({
    ffmpegPath: binary,
    cacheDir: join(app.getPath('userData'), 'media-cache'),
    verifiedEncoders: () => encoderCache?.verified ?? []
  })
  // Progress is matched to a handle by cache key, so two inputs opening the same
  // file both show the conversion they are waiting on.
  engine.onProgress((event) => {
    if (!mainWindow || mainWindow.isDestroyed()) return
    const match = [...preparedMedia.values()].find((entry) => entry.key === event.key)
    const payload: MediaProgressEvent = { ...event, ...(match ? { mediaId: match.mediaId } : {}) }
    mainWindow.webContents.send(IPC.mediaProgress, payload)
  })
  await engine.init()
  mediaEngine = engine
  return engine
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

/* ------------------------------------------------------------------- paths */

/**
 * Machine-level preferences.
 *
 * A recordings folder is a property of the machine and its disks, not of one
 * show: the operator chooses it once and expects the next session to start there.
 * Before this existed the only memory of that choice was the project file, and
 * the default was a hard-coded `C:\\OpenMix\\Recordings`.
 */
interface Preferences {
  recordingsDir?: string
}

function preferencesFile(): string {
  return join(app.getPath('userData'), 'preferences.json')
}

function readPreferences(): Preferences {
  try {
    const raw = readFileSync(preferencesFile(), 'utf8')
    const parsed = JSON.parse(raw) as Preferences
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch {
    return {}
  }
}

function writePreferences(patch: Preferences): void {
  try {
    const next = { ...readPreferences(), ...patch }
    mkdirSync(dirname(preferencesFile()), { recursive: true })
    writeFileSync(preferencesFile(), JSON.stringify(next, null, 2), 'utf8')
  } catch (error) {
    console.warn('[prefs] could not be saved:', error)
  }
}

function paths(): AppPaths {
  const userData = app.getPath('userData')
  const configured = readPreferences().recordingsDir?.trim()

  const legacy = 'C:\\OpenMix\\Recordings'

  // If a recordingsDir was configured in preferences, verify it exists and is writable.
  // If it was pointed to a CFA-blocked folder (like user Videos/Documents), ignore it and fall back.
  let validConfigured: string | undefined
  if (configured && configured.length > 0 && existsSync(configured)) {
    try {
      const probeFile = join(configured, `.openmix_probe_path_${Date.now()}.tmp`)
      writeFileSync(probeFile, 'ok')
      unlinkSync(probeFile)
      validConfigured = configured
    } catch {
      console.warn(`[paths] Configured recordings folder "${configured}" is not writable. Falling back.`)
    }
  }

  const recordings =
    validConfigured
      ? validConfigured
      : existsSync(legacy)
        ? legacy
        : join(userData, 'Recordings')

  return {
    userData,
    recordings,
    snapshots: join(userData, 'Snapshots'),
    projectFile: join(userData, `project.${PROJECT_EXTENSION}`),
    presetsDir: join(userData, 'Presets'),
    lastSessionFile: join(userData, 'Presets', '.last-session.json')
  }
}

/* --------------------------------------------------------------- presets */

/**
 * Sanitise a free-form name into a portable, filesystem-safe stem. We accept
 * most printable characters but reject path separators and reserved Windows
 * names so a preset saved with a "name" like "Sunday/Service" cannot escape
 * the presets directory.
 */
function presetSlug(name: string): string {
  const trimmed = name.trim().replace(/\s+/g, ' ').slice(0, 80)
  const replaced = trimmed
    .replace(/[<>:"/\\|?*\u0000-\u001f]+/g, '_')
    .replace(/^\.+/, '')
    .trim()
  return replaced || 'Untitled Preset'
}

/** Resolve the on-disk path of a preset given its operator-facing name. */
function presetPathFor(name: string): string {
  const slug = presetSlug(name)
  return join(paths().presetsDir, `${slug}.${PROJECT_EXTENSION}`)
}

async function ensurePresetsDir(): Promise<string> {
  const dir = paths().presetsDir
  await mkdir(dir, { recursive: true })
  return dir
}

function presetDisplayName(project: ProjectState, fallbackName: string): string {
  const raw = project.name?.trim()
  if (raw) return raw
  // Fall back to the file stem (which the slug function already trimmed).
  return fallbackName
}

async function listPresets(): Promise<PresetInfo[]> {
  const dir = paths().presetsDir
  if (!existsSync(dir)) return []
  let entries: string[]
  try {
    entries = await readdir(dir)
  } catch {
    return []
  }
  const out: PresetInfo[] = []
  // When both `Name.openmix` and a legacy `Name.json` exist, only the new file is listed.
  const modern = new Set(entries.filter(isProjectFile).map((e) => projectStem(e).toLowerCase()))
  for (const entry of entries) {
    if (!isOpenableProjectFile(entry)) continue
    if (entry.startsWith('.')) continue
    if (isLegacyProjectFile(entry) && modern.has(projectStem(entry).toLowerCase())) continue
    const fullPath = join(dir, entry)
    let stat
    try {
      stat = statSync(fullPath)
    } catch {
      continue
    }
    if (!stat.isFile()) continue
    const stem = projectStem(entry)
    let displayName = stem
    try {
      const raw = JSON.parse(await readFile(fullPath, 'utf8'))
      if (raw && typeof raw === 'object' && typeof raw.name === 'string' && raw.name.trim()) {
        displayName = raw.name
      }
    } catch {
      // A corrupt preset still shows in the list (so the operator can delete or
      // overwrite it) but the display name falls back to the file stem.
    }
    out.push({
      name: stem,
      displayName,
      path: fullPath,
      modifiedAt: stat.mtimeMs,
      size: stat.size
    })
  }
  // Most recently edited first — that's the order the operator will scan.
  out.sort((a, b) => b.modifiedAt - a.modifiedAt)
  return out
}

async function loadPresetByPath(file: string): Promise<PresetLoadResult> {
  try {
    const raw = JSON.parse(await readFile(file, 'utf8'))
    const { project, repairs } = normaliseProject(raw)
    const stem = projectStem(file)
    return {
      ok: true,
      path: file,
      name: presetDisplayName(project, stem),
      project,
      repairs
    }
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : String(err),
      repairs: []
    }
  }
}

async function readLastSession(): Promise<{ name: string; path: string } | null> {
  const file = paths().lastSessionFile
  if (!existsSync(file)) return null
  try {
    const raw = JSON.parse(await readFile(file, 'utf8'))
    if (raw && typeof raw.path === 'string' && existsSync(raw.path)) {
      return { name: typeof raw.name === 'string' ? raw.name : '', path: raw.path }
    }
  } catch {
    // A stale or unreadable entry is treated as "no last session"; the file
    // is removed so a future save does not point at a missing preset again.
    try {
      await unlink(file)
    } catch {
      /* best effort */
    }
  }
  return null
}

async function writeLastSession(name: string, path: string): Promise<void> {
  try {
    await ensurePresetsDir()
    await writeFile(
      paths().lastSessionFile,
      JSON.stringify({ name, path, savedAt: Date.now() }, null, 2),
      'utf8'
    )
  } catch {
    // Last-session tracking is a nice-to-have; failing to persist it must not
    // interrupt the operator's save flow.
  }
}

/* --------------------------------------------------------------- recording */

/** Extensions that identify an explicit output *file* rather than a folder. */
const KNOWN_MEDIA_EXTENSIONS = ['mp4', 'mkv', 'mov', 'ts', 'avi', 'webm', 'wmv', 'wav', 'flv']

/**
 * Check that this ffmpeg build actually contains every encoder the command needs.
 * Returns a human-readable error, or null when everything is present.
 */
function missingEncoders(args: string[]): string | null {
  const available = encoderCache?.available ?? []
  if (available.length === 0) return null
  const missing = collectEncoders(args).filter((name) => !available.includes(name))
  if (missing.length === 0) return null
  return `This ffmpeg build lacks the "${missing.join('", "')}" encoder. Pick another format/codec or install a full ffmpeg build.`
}

/**
 * ffmpeg only fails after it has received data (probe, encoder init, network connect), so a
 * crash cannot be reported by start(). Watch the process and tell the renderer when it dies
 * on its own, so the UI never keeps showing REC/LIVE for a pipeline that no longer exists.
 */
function watchForUnexpectedExit(
  slot: OutputSlot,
  process: FfmpegProcess,
  kind: 'record' | 'stream',
  id: string | number
): void {
  process.onExit((_code, error) => {
    if (slot.stopping || slot.process !== process) return
    slot.process = null
    const status = process.getStatus()
    let message = error ?? 'The encoder stopped unexpectedly.'
    // For streams, ffmpeg's raw stderr is the worst possible user-facing
    // error. Translate the most common failure modes into a one-line summary
    // and an actionable hint.
    if (kind === 'stream') {
      const summary = summariseStreamFailure(status.log)
      message = `${summary.title} — ${summary.hint}`
    }
    slot.status = { state: 'failed', log: status.log, error: message }
    slot.supervisor?.onError(message, true)
    logger.error('Output', `${kind} (${id}) failed unexpectedly: ${message}`)
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send(IPC.outputEnded, { kind, id, error: message })
    }
  })
}

async function startRecording(request: StartRecordRequest): Promise<OutputResult> {
  try {
  const slotId = request.slotId ?? 'master'
  const slot = recorders.get(slotId) ?? { process: null, status: { state: 'idle', log: [] } }
  recorders.set(slotId, slot)

  if (slot.process) return { ok: false, error: `Recording (${slotId}) is already running.` }

  const binary = await resolveFfmpeg()
  if (!binary) {
    return {
      ok: false,
      error:
        'ffmpeg was not found. Install it (winget install Gyan.FFmpeg) or set OPENMIX_FFMPEG to its full path.'
    }
  }

  const base = paths()
  await ensureDirectory(base.recordings)

  const prefix = request.filenamePrefix?.trim() || 'OpenMix'
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)
  const suffix = slotId === 'clean' ? '-Clean' : ''
  const format = request.format || 'mp4'
  const trackMode = request.trackMode ?? 'video_audio'

  let targetDir = base.recordings
  let outputPath = request.outputPath?.trim() ?? ''

  // A folder name may contain dots ("My.Show"), so only a known media extension marks a file.
  const isDirectory = Boolean(outputPath) && existsSync(outputPath) && statSync(outputPath).isDirectory()
  const isExplicitFile =
    Boolean(outputPath) && !isDirectory && KNOWN_MEDIA_EXTENSIONS.includes(containerOf(outputPath))
  if (!outputPath) {
    outputPath = join(base.recordings, `${prefix}-${stamp}${suffix}.${format}`)
  } else if (!isExplicitFile) {
    targetDir = outputPath
    try {
      await ensureDirectory(targetDir)
    } catch (error) {
      return {
        ok: false,
        error: `Cannot create recording folder "${targetDir}": ${error instanceof Error ? error.message : String(error)}`
      }
    }
    outputPath = join(targetDir, `${prefix}-${stamp}${suffix}.${format}`)
  } else if (slotId === 'clean' && !outputPath.includes('Clean')) {
    const ext = extname(outputPath)
    const baseName = outputPath.slice(0, outputPath.length - ext.length)
    outputPath = `${baseName}-Clean${ext}`
  }

  let separateAudioPath: string | undefined
  if (trackMode === 'video_audio_separate') {
    const ext = extname(outputPath)
    const baseName = outputPath.slice(0, outputPath.length - ext.length)
    separateAudioPath = `${baseName}_Audio.wav`
  } else if (trackMode === 'audio_only' && !outputPath.toLowerCase().endsWith('.wav')) {
    const ext = extname(outputPath)
    const baseName = outputPath.slice(0, outputPath.length - ext.length)
    outputPath = `${baseName}.wav`
  }

  try {
    await ensureParentDirectory(outputPath)
  } catch (error) {
    return {
      ok: false,
      error: `Cannot create the folder for "${outputPath}": ${error instanceof Error ? error.message : String(error)}`
    }
  }

  // Probe parent folder writability: Windows Defender Controlled Folder Access locks down
  // user profile folders (Videos, Documents, Desktop) against external binaries like ffmpeg,
  // causing code 4294967294 (ENOENT / ERROR_FILE_NOT_FOUND).
  //
  // When the operator explicitly picked `outputPath`, a silent redirect is the
  // worst possible failure mode: they will look in the folder they chose, find
  // nothing, and waste a recording. Fail loudly so they can pick a different
  // folder, or remove the path and fall back to the configured recordings dir.
  const parentFolder = dirname(outputPath)
  const operatorPickedFolder = targetDir !== base.recordings
  const probe = await probeDirectoryWritable(parentFolder)
  let redirectNote: string | undefined
  if (!probe.writable) {
    // Automatically redirect to a proven safe recordings folder so recording NEVER fails on air
    const safeDir = existsSync('C:\\OpenMix\\Recordings')
      ? 'C:\\OpenMix\\Recordings'
      : join(base.userData, 'Recordings')
    await ensureDirectory(safeDir).catch(() => undefined)
    const oldFileName = basename(outputPath)
    const originalFolder = parentFolder
    outputPath = join(safeDir, oldFileName)
    if (separateAudioPath) {
      separateAudioPath = join(safeDir, basename(separateAudioPath))
    }
    targetDir = safeDir
    redirectNote = operatorPickedFolder
      ? `"${originalFolder}" cannot be written to (Windows Ransomware Protection / Read-Only). Recording was safely redirected to "${safeDir}".`
      : `Default folder "${originalFolder}" was not writable. Recording to "${safeDir}" instead.`
    console.warn(`[record] ${redirectNote}`)
  }

  const args = buildRecordArgs({
    outputPath,
    videoIsH264: request.videoIsH264,
    encoder: request.encoder,
    audioBitrateKbps: request.audioBitrateKbps,
    trackMode,
    separateAudioPath,
    width: request.width,
    height: request.height,
    fps: request.fps,
    videoCodec: request.videoCodec,
    encoderPreset: request.encoderPreset,
    quality: request.quality,
    customBitrateKbps: request.customBitrateKbps,
    audioCodec: request.audioCodec,
    audioSampleRate: request.audioSampleRate,
    useHardwareEncoder: request.useHardwareEncoder,
    faultTolerant: request.faultTolerant,
    profile: request.profile,
    splitMinutes: request.splitMinutes,
    multiTrackAudio: request.multiTrackAudio,
    autoRemuxMp4: request.autoRemuxMp4,
    verifiedEncoders: encoderCache?.verified
  })

  const missing = missingEncoders(args)
  if (missing) return { ok: false, error: missing }

  const process = new FfmpegProcess(binary, args, `Recorder-${slotId}`)
  process.start()
  const status = process.getStatus()
  if (status.state === 'failed') {
    return { ok: false, error: status.error ?? `Recorder (${slotId}) failed to start.` }
  }

  slot.process = process
  slot.stopping = false
  slot.outputPath = separateAudioPath ? `${outputPath} (+ audio: ${separateAudioPath})` : outputPath
  slot.status = process.getStatus()
  slot.autoRemuxMp4 = request.autoRemuxMp4
  slot.targetDir = parentFolder
  slot.supervisor = new ProcessSupervisor({
    id: `rec_${slotId}`,
    type: 'record',
    name: `Recorder-${slotId}`,
    autoRestart: false
  })
  slot.supervisor.onStarted()
  watchForUnexpectedExit(slot, process, 'record', slotId)

  // Start continuous disk space watchdog during recording
  if (!recordingWatchdog.isRunning()) {
    recordingWatchdog.start(parentFolder, {
      onWarning: (info) => {
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send(IPC.outputDiskWarning, info)
        }
      },
      onEmergencyStop: async (info) => {
        logger.error('Recording', `Critical low disk space (< 1GB)! Executing emergency stop.`)
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send(IPC.outputDiskEmergency, info)
        }
        await stopAllRecordings()
      }
    })
  }

  return redirectNote
    ? { ok: true, path: slot.outputPath, note: redirectNote }
    : { ok: true, path: slot.outputPath }
  } catch (error) {
    return { ok: false, error: `Recording failed to start: ${error instanceof Error ? error.message : String(error)}` }
  }
}

async function stopRecording(slotId: string = 'master'): Promise<OutputResult> {
  const slot = recorders.get(slotId)
  if (!slot || !slot.process) {
    // If recording is already stopped or idle (e.g. finalized by disk watchdog or prior stop),
    // return success idempotently so UI state synchronizes without false alarm error toasts.
    return { ok: true, path: slot?.outputPath }
  }
  const path = slot.outputPath
  const shouldRemux = slot.autoRemuxMp4
  slot.stopping = true
  slot.supervisor?.stop()
  const result = await slot.process.stop()
  slot.process = null
  // Keep the reason: the UI reads this status back to tell the operator why a
  // recording ended, and an error that is dropped here can never be shown.
  slot.status = result.error
    ? { state: 'failed', log: [], error: result.error }
    : { state: 'idle', log: [] }

  // Stop watchdog if no other recording is active
  let anyRunning = false
  for (const s of recorders.values()) {
    if (s.process) {
      anyRunning = true
      break
    }
  }
  if (!anyRunning) {
    recordingWatchdog.stop()
  }

  if (result.error) {
    if (path) {
      const cleanPath = path.split(' (+ audio: ')[0]
      if (cleanPath && existsSync(cleanPath)) {
        try {
          const s = statSync(cleanPath)
          if (s.size < 4096) {
            await unlink(cleanPath).catch(() => undefined)
          }
        } catch {
          // Ignore unlink errors
        }
      }
    }
    return { ok: false, error: result.error, path }
  }

  // Auto-remux to MP4 if enabled and source is not already MP4
  if (shouldRemux && path) {
    const cleanPath = path.split(' (+ audio: ')[0]!
    const ext = extname(cleanPath).toLowerCase()
    if (ext !== '.mp4' && existsSync(cleanPath)) {
      void remuxToMp4(cleanPath).then((remuxRes) => {
        if (remuxRes.ok && remuxRes.path) {
          logger.info('Recording', `Auto-remuxed recording output to "${remuxRes.path}" (${remuxRes.durationMs}ms)`)
        }
      }).catch((e) => {
        logger.error('Recording', `Auto-remux failed: ${e instanceof Error ? e.message : String(e)}`)
      })
    }
  }

  return { ok: true, path }
}

async function stopAllRecordings(): Promise<{ ok: boolean; paths: string[]; errors: string[] }> {
  const paths: string[] = []
  const errors: string[] = []
  for (const [slotId, slot] of recorders.entries()) {
    if (slot.process) {
      const res = await stopRecording(slotId)
      if (res.ok && res.path) paths.push(res.path)
      else if (!res.ok && res.error) errors.push(`${slotId}: ${res.error}`)
    }
  }
  recordingWatchdog.stop()
  return { ok: errors.length === 0, paths, errors }
}

/* -------------------------------------------------------------- streaming */

async function startStreaming(request: StartStreamRequest): Promise<OutputResult> {
  try {
  const channelId = request.channelId ?? 1
  const slot = streamers.get(channelId) ?? { process: null, status: { state: 'idle', log: [] } }
  streamers.set(channelId, slot)

  if (slot.process) return { ok: false, error: `Streaming channel ${channelId} is already running.` }

  const binary = await resolveFfmpeg()
  if (!binary) {
    return { ok: false, error: 'ffmpeg was not found; streaming needs it to encode and push.' }
  }
  if (!request.url.trim()) return { ok: false, error: `No stream URL was configured for channel ${channelId}.` }
  if (!isSupportedStreamUrl(request.url)) {
    return {
      ok: false,
      error: `Unsupported stream URL "${request.url.trim()}". Use rtmp://, rtmps://, srt:// or udp://.`
    }
  }

  const args = buildStreamArgs({
    url: request.url,
    streamKey: request.streamKey,
    videoIsH264: request.videoIsH264,
    encoder: request.encoder,
    videoBitrateKbps: request.videoBitrateKbps,
    audioBitrateKbps: request.audioBitrateKbps,
    width: request.width,
    height: request.height,
    fps: request.fps,
    videoCodec: request.videoCodec,
    encoderPreset: request.encoderPreset,
    keyframeIntervalSec: request.keyframeIntervalSec,
    audioCodec: request.audioCodec,
    audioSampleRate: request.audioSampleRate,
    useHardwareEncoder: request.useHardwareEncoder,
    profile: request.profile,
    verifiedEncoders: encoderCache?.verified
  })

  const missing = missingEncoders(args)
  if (missing) return { ok: false, error: missing }

  const process = new FfmpegProcess(binary, args, `Streamer-Ch${channelId}`)
  process.start()
  const status = process.getStatus()
  if (status.state === 'failed') {
    return { ok: false, error: status.error ?? `Streamer channel ${channelId} failed to start.` }
  }
  slot.process = process
  slot.stopping = false
  slot.status = process.getStatus()
  slot.supervisor = new ProcessSupervisor({
    id: `stream_${channelId}`,
    type: 'stream',
    name: `Streamer-Ch${channelId}`,
    // A restarted encoder cannot recover on its own: the renderer's recorder
    // keeps feeding the new pipe with mid-stream bytes (a MediaRecorder only
    // carries its Matroska header in the first chunk), so ffmpeg dies again
    // with "Invalid data found when processing input". The operator restarts
    // the stream from the UI, which now starts a fresh producer for it.
    autoRestart: false,
    // MediaRecorder delivers in bursts and can pause while the program canvas
    // is not painting, so the old 5s window logged a stall every few seconds.
    heartbeatTimeoutMs: 15000
  })
  slot.supervisor.onStarted()
  watchForUnexpectedExit(slot, process, 'stream', channelId)
  return { ok: true }
  } catch (error) {
    return { ok: false, error: `Streamer failed to start: ${error instanceof Error ? error.message : String(error)}` }
  }
}

async function stopStreaming(channelId: number = 1): Promise<OutputResult> {
  const slot = streamers.get(channelId)
  if (!slot || !slot.process) return { ok: false, error: `No stream running on channel ${channelId}.` }
  slot.stopping = true
  slot.supervisor?.stop()
  const result = await slot.process.stop(8000)
  slot.process = null
  slot.status = { state: result.error ? 'failed' : 'idle', log: [] }
  return result.error ? { ok: false, error: result.error } : { ok: true }
}


/* ------------------------------------------------------------------- setup */

function registerHandlers(): void {
  ipcMain.handle(IPC.appInfo, (): AppInfo => ({
    appVersion: app.getVersion(),
    buildTime: BUILD_INFO?.buildTime ?? null,
    electron: process.versions.electron,
    chrome: process.versions.chrome,
    node: process.versions.node,
    platform: process.platform,
    distribution: getDistributionChannel(),
    isStoreManaged: isStoreDistribution()
  }))

  ipcMain.handle(IPC.appPaths, (): AppPaths => paths())

  ipcMain.handle(IPC.checkUpdates, async (): Promise<import('../shared/bridge').UpdateCheckResult> => {
    return checkApplicationUpdates()
  })

  /**
   * Pre-flight check: can ffmpeg write to this directory? Called by the
   * Recording Setup modal when the operator chooses a folder, and again when
   * they press Save, so a CFA-blocked path is rejected *before* the take.
   */
  ipcMain.handle(
    IPC.validateOutputPath,
    async (_event, dir: string): Promise<OutputPathValidation> => {
      const trimmed = typeof dir === 'string' ? dir.trim() : ''
      if (!trimmed) {
        return { ok: false, writable: false, existed: false, error: 'No folder was given.' }
      }
      const probe = await probeDirectoryWritable(trimmed)
      return {
        ok: probe.writable,
        writable: probe.writable,
        existed: probe.existed,
        ...(probe.error ? { error: probe.error } : {}),
        ...(probe.cause ? { cause: probe.cause } : {})
      }
    }
  )

  /** Remember the recordings folder the operator chose, for future sessions. */
  ipcMain.handle(IPC.prefsSetRecordingsDir, async (_event, dir: string): Promise<OutputResult> => {
    const trimmed = typeof dir === 'string' ? dir.trim() : ''
    if (!trimmed) return { ok: false, error: 'No folder was given.' }
    try {
      await ensureDirectory(trimmed)
      const info = statSync(trimmed)
      if (!info.isDirectory()) return { ok: false, error: `"${trimmed}" is not a folder.` }
      // Probe writability: saving a preference for a folder that ffmpeg cannot
      // touch just defers the failure to the next recording. Reject up front so
      // the operator picks a usable location the first time.
      const probe = await probeDirectoryWritable(trimmed)
      if (!probe.writable) {
        return {
          ok: false,
          error: probe.error ?? `Cannot use "${trimmed}" as the recordings folder.`
        }
      }
      writePreferences({ recordingsDir: trimmed })
      return { ok: true, path: trimmed }
    } catch (error) {
      return {
        ok: false,
        error: `Cannot use "${trimmed}" as the recordings folder: ${error instanceof Error ? error.message : String(error)}`
      }
    }
  })

  /**
   * Device enumeration happens in the main process because it needs the screen
   * thumbnails, which are only available from `desktopCapturer` here.
   */
  ipcMain.handle(IPC.listDevices, async (): Promise<DeviceListing> => {
    let screens: DeviceListing['screens'] = []
    try {
      const sources = await desktopCapturer.getSources({
        types: ['screen', 'window'],
        thumbnailSize: { width: 320, height: 180 },
        fetchWindowIcons: true
      })
      screens = sources.map((source) => ({
        id: source.id,
        name: source.name,
        thumbnailDataUrl: source.thumbnail.isEmpty() ? '' : source.thumbnail.toDataURL(),
        width: 0,
        height: 0,
        // Electron prefixes screen sources as `screen:INDEX:DISPLAY` and window
        // sources as `window:HWND:OWNER`. The vMix-style picker uses that to
        // group displays and per-app windows separately.
        kind: source.id.startsWith('window:') ? 'window' : 'screen'
      }))
    } catch {
      // Screen enumeration can fail under some group policies; cameras still work.
      screens = []
    }
    // Camera/microphone labels require renderer-side permission, so the renderer
    // enumerates those itself. Only displays are reported from here.
    return { cameras: [], microphones: [], screens }
  })

  ipcMain.handle(
    IPC.pickFile,
    async (_event, options: { title: string; filters: Array<{ name: string; extensions: string[] }> }) => {
      const result = await dialog.showOpenDialog({
        title: options.title,
        properties: ['openFile'],
        filters: options.filters
      })
      return result.canceled || result.filePaths.length === 0 ? null : result.filePaths[0]
    }
  )

  ipcMain.handle(
    IPC.pickSaveFile,
    async (
      _event,
      options: { title: string; defaultPath: string; filters: Array<{ name: string; extensions: string[] }> }
    ) => {
      const result = await dialog.showSaveDialog({
        title: options.title,
        defaultPath: options.defaultPath,
        filters: options.filters
      })
      return result.canceled || !result.filePath ? null : result.filePath
    }
  )

  ipcMain.handle(
    IPC.pickDirectory,
    async (_event, options: { title: string; defaultPath: string }) => {
      const result = await dialog.showOpenDialog({
        title: options.title,
        defaultPath: options.defaultPath,
        properties: ['openDirectory', 'createDirectory']
      })
      return result.canceled || result.filePaths.length === 0 ? null : result.filePaths[0]
    }
  )

  ipcMain.handle(IPC.probeMedia, async (_event, filePath: string): Promise<ProbeResult> => {
    const binary = await resolveFfmpeg()
    if (!binary) return { error: 'ffmpeg was not found, so media files cannot be inspected.' }
    try {
      return await probeMedia(binary, filePath)
    } catch (error) {
      return { error: error instanceof Error ? error.message : String(error) }
    }
  })

  /**
   * Prepare a media file for playback.
   *
   * Everything the built-in player cannot demux or decode is converted here,
   * before the renderer is handed a URL — which is also why a file whose audio
   * track has no decoder no longer plays as silent picture.
   */
  ipcMain.handle(
    IPC.mediaPrepare,
    async (_event, request: PrepareMediaRequest): Promise<MediaPrepareResult> => {
      const engine = await ensureMediaEngine()
      if (!engine || !mediaServer) {
        return {
          ok: false,
          error: 'ffmpeg was not found, so this file cannot be prepared for playback.'
        }
      }
      if (!request?.filePath) return { ok: false, error: 'No media file was given.' }
      try {
        const options: PrepareOptions = { forceTranscode: request.forceTranscode === true }
        if (request.videoTrack !== undefined) options.videoTrack = request.videoTrack
        if (request.audioTrack !== undefined) options.audioTrack = request.audioTrack
        const prepared = await engine.prepare(request.filePath, options)

        const mediaId = mediaServer.register(
          prepared.servedPath,
          mimeTypeFor(prepared.servedPath)
        )
        engine.retain(prepared.key)
        const url = mediaServer.urlFor(mediaId)
        preparedMedia.set(mediaId, {
          key: prepared.key,
          sourcePath: prepared.sourcePath,
          servedPath: prepared.servedPath,
          mediaId,
          url,
          conversionRequired: prepared.conversionRequired
        })

        const preparation: MediaPreparation = {
          mediaId,
          url,
          mode: prepared.plan.mode,
          converted: prepared.converted,
          conversionRequired: prepared.conversionRequired,
          probe: prepared.probe,
          hasVideo: prepared.hasVideo,
          hasAudio: prepared.hasAudio,
          servedPath: prepared.servedPath
        }
        if (prepared.durationSeconds !== undefined) preparation.durationSeconds = prepared.durationSeconds
        if (prepared.width !== undefined) preparation.width = prepared.width
        if (prepared.height !== undefined) preparation.height = prepared.height
        return { ok: true, preparation }
      } catch (error) {
        return { ok: false, error: errorMessage(error) }
      }
    }
  )

  /** Block until a required conversion has finished, or report why it did not. */
  ipcMain.handle(IPC.mediaWait, async (_event, mediaId: string): Promise<MediaWaitResult> => {
    const entry = preparedMedia.get(mediaId)
    if (!entry) return { ok: false, error: 'This media is no longer prepared for playback.' }
    if (!entry.conversionRequired) return { ok: true }
    if (!mediaEngine) return { ok: false, error: 'The media engine is not running.' }
    try {
      await mediaEngine.whenReady(entry.servedPath)
      return { ok: true }
    } catch (error) {
      return { ok: false, error: errorMessage(error) }
    }
  })

  /** Drop a prepared file; an unfinished conversion for it is stopped. */
  ipcMain.handle(IPC.mediaRelease, (_event, mediaId: string): void => {
    const entry = preparedMedia.get(mediaId)
    if (!entry) return
    mediaEngine?.release(entry.key)
    mediaServer?.revoke(mediaId)
    preparedMedia.delete(mediaId)
  })

  ipcMain.handle(IPC.readTextFile, async (_event, filePath: string): Promise<string | null> => {
    try {
      return await readFile(filePath, 'utf-8')
    } catch (err) {
      console.error('Failed to read text file:', err)
      return null
    }
  })

  ipcMain.handle(IPC.detectEncoders, async () => {
    if (!encoderCache) encoderCache = await detectEncoders()
    return encoderCache
  })

  ipcMain.handle(IPC.recordStart, (_event, request: StartRecordRequest) => startRecording(request))
  ipcMain.handle(IPC.recordChunk, async (_event, chunk: Uint8Array, slotId?: string) => {
    const slot = recorders.get(slotId ?? 'master')
    if (slot?.process) {
      slot.supervisor?.heartbeat()
      await slot.process.write(chunk)
    }
  })
  ipcMain.handle(IPC.recordStop, (_event, slotId?: string) => stopRecording(slotId ?? 'master'))
  ipcMain.handle(IPC.recordStopAll, async () => stopAllRecordings())
  ipcMain.handle(
    IPC.recordRemuxToMp4,
    async (_event, inputPath: string, outputPath?: string) => {
      return remuxToMp4(inputPath, outputPath)
    }
  )
  ipcMain.handle(
    IPC.recordStatus,
    (_event, slotId?: string): ProcessStatus => {
      const slot = recorders.get(slotId ?? 'master')
      return slot?.process ? slot.process.getStatus() : (slot?.status ?? { state: 'idle', log: [] })
    }
  )
  ipcMain.handle(IPC.recordScanIncomplete, async (): Promise<IncompleteRecording[]> => {
    return crashRecovery.scanIncompleteRecordings(paths().recordings)
  })
  ipcMain.handle(
    IPC.recordRepair,
    async (_event, args: { sourcePath: string; destinationPath: string }): Promise<{ ok: boolean; error?: string }> => {
      const binary = await resolveFfmpeg()
      if (!binary) return { ok: false, error: 'FFmpeg binary not available' }
      return crashRecovery.repairRecording(binary, args.sourcePath, args.destinationPath)
    }
  )

  ipcMain.handle(IPC.streamStart, (_event, request: StartStreamRequest) => startStreaming(request))
  ipcMain.handle(
    IPC.streamStartMulti,
    async (_event, req: { channels: StartStreamRequest[] }): Promise<OutputResult> => {
      return streamingHub.startMulti(req.channels)
    }
  )
  ipcMain.handle(IPC.streamChunk, async (_event, chunk: Uint8Array, feed?: 'program' | 'clean') => {
    void streamingHub.writeChunk(chunk, feed)
    // Legacy single-channel streamers (scene triggers / shortcuts) have no feed
    // routing: they always take Program.
    if (!feed || feed === 'program') {
      for (const slot of streamers.values()) {
        if (slot.process) {
          slot.supervisor?.heartbeat()
          await slot.process.write(chunk)
        }
      }
    }
  })
  ipcMain.handle(IPC.streamStop, async (_event, channelId?: number) => {
    const id = channelId ?? 1
    // Prefer the hub (encode-once groups). Fall back to the legacy single-channel
    // streamer used by scene triggers that bypass the production controls.
    const hubResult = await streamingHub.stopChannel(id).catch(() => null)
    const legacy = await stopStreaming(id)
    if (hubResult?.ok) return { ok: true }
    if (legacy.ok) return legacy
    return {
      ok: false,
      error: hubResult?.error ?? legacy.error ?? `Channel ${id} is not currently streaming.`
    }
  })
  ipcMain.handle(IPC.streamStopAll, async (): Promise<OutputResult> => {
    for (const [id] of streamers) {
      await stopStreaming(id)
    }
    return streamingHub.stopAll()
  })
  ipcMain.handle(
    IPC.streamStatus,
    (_event, channelId?: number): ProcessStatus => {
      const hub = streamingHub.getProcessStatus(channelId ?? 1)
      if (hub) return hub
      const slot = streamers.get(channelId ?? 1)
      return slot?.process ? slot.process.getStatus() : (slot?.status ?? { state: 'idle', log: [] })
    }
  )
  ipcMain.handle(IPC.streamAllStatus, async () => {
    return streamingHub.getAllStatus()
  })
  ipcMain.handle(
    IPC.streamEstimateBandwidth,
    async (_event, req: { channels: Array<{ videoBitrate: number; audioBitrate: number; enabled?: boolean }> }) => {
      return streamingHub.estimateBandwidth(req.channels)
    }
  )

  ipcMain.handle(IPC.getDiskSpace, async (_event, dirPath?: string): Promise<DiskSpaceInfo> => {
    const targetDir = dirPath && existsSync(dirPath) ? dirPath : paths().recordings
    try {
      await ensureDirectory(targetDir)
      const stat = statfsSync(targetDir)
      const freeBytes = stat.bavail * stat.bsize
      const totalBytes = stat.blocks * stat.bsize
      const freeGb = Math.round((freeBytes / (1024 * 1024 * 1024)) * 10) / 10
      const totalGb = Math.round((totalBytes / (1024 * 1024 * 1024)) * 10) / 10
      const percentFree = totalBytes > 0 ? Math.round((freeBytes / totalBytes) * 100) : 0
      const estimatedRecordMinutes = Math.floor(freeBytes / (75 * 1024 * 1024))
      return { freeBytes, totalBytes, freeGb, totalGb, percentFree, estimatedRecordMinutes }
    } catch {
      return { freeBytes: 0, totalBytes: 0, freeGb: 0, totalGb: 0, percentFree: 0, estimatedRecordMinutes: 0 }
    }
  })

  ipcMain.handle(IPC.getDiagnostics, async (): Promise<DiagnosticsReport> => {
    const totalMem = Math.round((os.totalmem() / (1024 * 1024 * 1024)) * 10) / 10
    const freeMem = Math.round((os.freemem() / (1024 * 1024 * 1024)) * 10) / 10
    const cpus = os.cpus()
    const cpuModel = cpus.length > 0 ? cpus[0]!.model : 'Unknown'
    const activeEncoders = encoderCache?.verified ? [...encoderCache.verified] : []
    return {
      appVersion: app.getVersion(),
      os: `${os.type()} ${os.release()}`,
      platform: process.platform,
      arch: process.arch,
      cpuModel,
      totalMemoryGb: totalMem,
      freeMemoryGb: freeMem,
      uptimeSeconds: Math.floor(process.uptime()),
      activeEncoders,
      recentErrors: [],
      recentLogs: logger.getRecentLogs()
    }
  })

  ipcMain.handle(IPC.snapshot, async (_event, request: SnapshotRequest): Promise<OutputResult> => {
    const base = paths()
    const directory = request.directory?.trim() || base.snapshots
    try {
      await ensureDirectory(directory)
      const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)
      const target = join(directory, `OpenMix-Snapshot-${stamp}.png`)
      await writeFile(target, Buffer.from(request.data))
      return { ok: true, path: target }
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : String(error) }
    }
  })

  ipcMain.handle(IPC.projectLoad, async () => {
    // Prefer the current .openmix autosave, then the legacy project.json.
    const file = existsSync(paths().projectFile)
      ? paths().projectFile
      : join(paths().userData, 'project.json')
    if (!existsSync(file)) return { project: null, repairs: [] }
    try {
      const raw = JSON.parse(await readFile(file, 'utf8'))
      const { project, repairs } = normaliseProject(raw)
      const decrypted = CredentialStore.unsecureProjectState(project)
      return { project: decrypted, repairs }
    } catch (error) {
      // Crash recovery: if primary file is corrupted, restore from .bak backup
      const bakFile = `${file}.bak`
      if (existsSync(bakFile)) {
        try {
          const rawBak = JSON.parse(await readFile(bakFile, 'utf8'))
          const { project, repairs } = normaliseProject(rawBak)
          repairs.push('Project recovered from autosave backup after an unexpected shutdown.')
          const decrypted = CredentialStore.unsecureProjectState(project)
          return { project: decrypted, repairs }
        } catch {
          // Both failed
        }
      }
      return {
        project: null,
        repairs: [`stored project could not be read: ${error instanceof Error ? error.message : String(error)}`]
      }
    }
  })

  ipcMain.handle(IPC.projectSave, async (_event, project: ProjectState): Promise<OutputResult> => {
    const base = paths()
    try {
      await mkdir(base.userData, { recursive: true })
      const tempFile = `${base.projectFile}.tmp`
      const bakFile = `${base.projectFile}.bak`
      const secured = CredentialStore.secureProjectState(project)
      await writeFile(tempFile, JSON.stringify(secured, null, 2), 'utf8')
      if (existsSync(base.projectFile)) {
        try {
          await copyFile(base.projectFile, bakFile)
        } catch {
          // Ignore copy failure
        }
      }
      await rename(tempFile, base.projectFile)
      return { ok: true, path: base.projectFile }
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : String(error) }
    }
  })

  ipcMain.handle(IPC.projectAutosave, async (_event, project: ProjectState): Promise<boolean> => {
    return crashRecovery.autosave(project)
  })

  ipcMain.handle(IPC.projectCheckCrash, async () => {
    return crashRecovery.checkCrashRecovery()
  })

  ipcMain.handle(IPC.projectExportClean, async (_event, project: ProjectState): Promise<OutputResult> => {
    try {
      const cleaned = CredentialStore.stripSecretsForExport(project)
      const base = paths()
      const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)
      const exportPath = join(base.userData, `OpenMix-Export-${stamp}.${PROJECT_EXTENSION}`)
      await writeFile(exportPath, JSON.stringify(cleaned, null, 2), 'utf8')
      return { ok: true, path: exportPath }
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : String(error) }
    }
  })

  /* ------------------------------------------------------ named presets */

  ipcMain.handle(IPC.presetsList, async (): Promise<PresetInfo[]> => listPresets())

  ipcMain.handle(
    IPC.presetsLoad,
    async (_event, filePath?: string): Promise<PresetLoadResult> => {
      if (filePath && typeof filePath === 'string') {
        if (!existsSync(filePath)) {
          return { ok: false, error: 'That preset file no longer exists.', repairs: [] }
        }
        return loadPresetByPath(filePath)
      }
      // No path → fall back to the remembered last session.
      const last = await readLastSession()
      if (!last) {
        return {
          ok: false,
          error: 'No previous session is remembered yet. Use Save As to create one first.',
          repairs: []
        }
      }
      const result = await loadPresetByPath(last.path)
      if (result.ok && result.project) {
        await writeLastSession(presetDisplayName(result.project, last.name), result.path!)
      }
      return result
    }
  )

  ipcMain.handle(
    IPC.presetsSave,
    async (_event, request: PresetSaveRequest): Promise<OutputResult & { name?: string }> => {
      const displayName = (request?.displayName ?? '').trim()
      if (!displayName) {
        return { ok: false, error: 'Preset name cannot be empty.' }
      }
      const filePath = presetPathFor(displayName)
      const exists = existsSync(filePath)
      if (exists && !request.overwrite) {
        return {
          ok: false,
          error: `A preset named "${displayName}" already exists. Confirm to overwrite it.`,
          path: filePath,
          name: displayName
        }
      }
      try {
        await ensurePresetsDir()
        // Stamp the name onto the document so reloading it shows the same name
        // in the title bar, even if the operator dragged the file to another
        // location or renamed it on disk.
        const project: ProjectState = { ...request.project, name: displayName }
        await writeFile(filePath, JSON.stringify(project, null, 2), 'utf8')
        await writeLastSession(displayName, filePath)
        return { ok: true, path: filePath, name: displayName }
      } catch (err) {
        return {
          ok: false,
          error: err instanceof Error ? err.message : String(err)
        }
      }
    }
  )

  ipcMain.handle(
    IPC.presetsLast,
    async (): Promise<{ name: string; path: string } | null> => readLastSession()
  )

  ipcMain.handle(
    IPC.presetsSetLast,
    async (_event, payload: { name?: string; path?: string }): Promise<OutputResult> => {
      if (!payload || typeof payload.path !== 'string' || !payload.path) {
        return { ok: false, error: 'A preset path is required.' }
      }
      await writeLastSession(payload.name ?? '', payload.path)
      return { ok: true }
    }
  )

  ipcMain.handle(IPC.revealInFolder, (_event, path: string) => {
    shell.showItemInFolder(path)
  })

  ipcMain.handle(IPC.fullscreenListDisplays, (): FullscreenDisplay[] => {
    const displays = screen.getAllDisplays()
    const primary = screen.getPrimaryDisplay()
    return displays.map((d, index) => {
      const isPrimary = d.id === primary.id
      const label = isPrimary
        ? `Display ${index + 1} (Primary - ${d.bounds.width}x${d.bounds.height})`
        : `Display ${index + 1} (External Screen / Projector - ${d.bounds.width}x${d.bounds.height})`
      return {
        id: d.id,
        name: label,
        bounds: d.bounds,
        primary: isPrimary
      }
    })
  })

  ipcMain.handle(
    IPC.fullscreenOpen,
    (
      _event,
      options: { displayId?: number | null; source?: FullscreenSource }
    ): { ok: boolean; displayId: number; error?: string } => {
      try {
        const displays = screen.getAllDisplays()
        const primary = screen.getPrimaryDisplay()
        
        // Target display: specified displayId or first non-primary display, or primary as fallback
        let targetDisplay = options.displayId
          ? displays.find((d) => d.id === options.displayId)
          : displays.find((d) => d.id !== primary.id) || primary

        if (!targetDisplay) targetDisplay = primary

        if (fullscreenWindow && !fullscreenWindow.isDestroyed()) {
          fullscreenWindow.setBounds(targetDisplay.bounds)
          fullscreenWindow.setFullScreen(true)
          fullscreenWindow.show()
          fullscreenTargetDisplayId = targetDisplay.id
          if (options.source) {
            fullscreenWindow.webContents.send('fullscreen:source-change', options.source)
          }
          return { ok: true, displayId: targetDisplay.id }
        }

        const win = new BrowserWindow({
          x: targetDisplay.bounds.x,
          y: targetDisplay.bounds.y,
          width: targetDisplay.bounds.width,
          height: targetDisplay.bounds.height,
          frame: false,
          fullscreen: true,
          show: false,
          backgroundColor: '#000000',
          autoHideMenuBar: true,
          title: 'OpenMix - External Output',
          webPreferences: {
            preload: join(__dirname, '../preload/index.js'),
            sandbox: false,
            contextIsolation: true,
            nodeIntegration: false,
            backgroundThrottling: false,
            webSecurity: false
          }
        })

        win.once('ready-to-show', () => {
          win.setFullScreen(true)
          win.show()
        })

        win.webContents.setWindowOpenHandler(({ url }) => {
          void shell.openExternal(url)
          return { action: 'deny' }
        })

        win.webContents.session.setPermissionRequestHandler((_wc, permission, callback) => {
          const allowed = permission === 'media' || permission === 'display-capture'
          callback(allowed)
        })

        const src = options.source ?? 'program'
        if (isDev && process.env['ELECTRON_RENDERER_URL']) {
          void win.loadURL(`${process.env['ELECTRON_RENDERER_URL']}?fullscreen=1&source=${src}`)
        } else {
          void win.loadFile(join(__dirname, '../renderer/index.html'), {
            query: { fullscreen: '1', source: src }
          })
        }

        win.on('closed', () => {
          fullscreenWindow = null
          fullscreenTargetDisplayId = null
          mainWindow?.webContents.send('fullscreen:did-close')
        })

        fullscreenWindow = win
        fullscreenTargetDisplayId = targetDisplay.id
        return { ok: true, displayId: targetDisplay.id }
      } catch (err) {
        return { ok: false, displayId: 0, error: err instanceof Error ? err.message : String(err) }
      }
    }
  )

  ipcMain.handle(IPC.fullscreenClose, (): { ok: boolean } => {
    if (fullscreenWindow && !fullscreenWindow.isDestroyed()) {
      fullscreenWindow.close()
      fullscreenWindow = null
      fullscreenTargetDisplayId = null
      mainWindow?.webContents.send('fullscreen:did-close')
    }
    return { ok: true }
  })

  ipcMain.handle(IPC.fullscreenStatus, (): { active: boolean; displayId: number | null } => {
    const active = Boolean(fullscreenWindow && !fullscreenWindow.isDestroyed())
    return { active, displayId: active ? fullscreenTargetDisplayId : null }
  })

  ipcMain.handle(IPC.webStatus, () => {
    return webServer ? webServer.getStatus() : { enabled: false, port: 8088, addresses: [], url: '' }
  })

  ipcMain.handle(IPC.webToggle, async (_event, enabled?: boolean, port?: number) => {
    if (!webServer) return { enabled: false, port: 8088, addresses: [], url: '' }
    const status = webServer.getStatus()
    const targetEnabled = enabled ?? !status.enabled
    if (targetEnabled) {
      try {
        await webServer.start(port ?? 8088)
      } catch (err) {
        console.error('[WebController] Failed to start:', err)
      }
    } else {
      webServer.stop()
    }
    return webServer.getStatus()
  })

  ipcMain.handle(IPC.webSync, (_event, state: unknown) => {
    if (webServer && typeof state === 'object' && state !== null) {
      webServer.updateState(state as Parameters<WebControllerServer['updateState']>[0])
    }
  })

  /* ----------------------------------------------------------------- NDI handlers */
  ndiService.startDiscovery()
  ipcMain.handle(IPC.ndiDiscover, async () => {
    const live = ndiService.getDiscoveredSources()
    // Nsm only presents sources that are actually broadcasting. Do not show
    // fabricated devices: they make a failed connection look like a player bug.
    return live.map((s) => ({ name: s.name, ip: s.ip, port: s.port }))
  })

  ipcMain.handle(
    IPC.ndiStartStream,
    async (
      _event,
      { sourceName, ip, port }: { sourceName: string; ip?: string; port?: number }
    ): Promise<{ ok: boolean; streamUrl?: string; error?: string }> => {
      try {
        ndiService.registerOutput(sourceName)
        const streamUrl = `ndi://${ip ?? '127.0.0.1'}:${port ?? 5961}/${encodeURIComponent(sourceName)}`
        return { ok: true, streamUrl }
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : String(err) }
      }
    }
  )

  ipcMain.handle(
    IPC.ndiStopStream,
    async (_event, params: { sourceName: string }): Promise<{ ok: boolean }> => {
      if (params?.sourceName) {
        ndiService.unregisterOutput(params.sourceName)
      }
      return { ok: true }
    }
  )

  /* ----------------------------------------------------------------- PTZ handlers */
  ipcMain.handle(
    IPC.ptzDrive,
    async (
      _event,
      {
        cameraIp,
        direction,
        panSpeed,
        tiltSpeed,
        port
      }: { cameraIp: string; direction: any; panSpeed?: number; tiltSpeed?: number; port?: number }
    ) => {
      return ptzService.drivePanTilt(cameraIp, direction, panSpeed, tiltSpeed, port)
    }
  )

  ipcMain.handle(
    IPC.ptzZoom,
    async (
      _event,
      {
        cameraIp,
        zoom,
        speed,
        port
      }: { cameraIp: string; zoom: 'in' | 'out' | 'stop'; speed?: number; port?: number }
    ) => {
      return ptzService.driveZoom(cameraIp, zoom, speed, port)
    }
  )

  ipcMain.handle(
    IPC.ptzFocus,
    async (
      _event,
      {
        cameraIp,
        focus,
        port
      }: { cameraIp: string; focus: 'near' | 'far' | 'auto' | 'stop'; port?: number }
    ) => {
      return ptzService.driveFocus(cameraIp, focus, port)
    }
  )

  ipcMain.handle(
    IPC.ptzRecallPreset,
    async (
      _event,
      { cameraIp, presetNumber, port }: { cameraIp: string; presetNumber: number; port?: number }
    ) => {
      return ptzService.recallPreset(cameraIp, presetNumber, port)
    }
  )

  ipcMain.handle(
    IPC.ptzSavePreset,
    async (
      _event,
      { cameraIp, presetNumber, port }: { cameraIp: string; presetNumber: number; port?: number }
    ) => {
      return ptzService.savePreset(cameraIp, presetNumber, port)
    }
  )

  /* ----------------------------------------------------------------- Bible handlers */
  const bibleDataCache = new Map<string, any[]>()

  async function resolveBibleData(translation: string): Promise<any[] | null> {
    const code = (translation || 'NIV').toLowerCase()
    if (bibleDataCache.has(code)) return bibleDataCache.get(code)!

    const buildDir = process.env.OPENMIX_BUILD_DIR || join(paths().userData, 'build')
    const candidates = [
      join(buildDir, `bible/en_${code}.json`),
      join(__dirname, `../bible/en_${code}.json`),
      join(app.getAppPath(), `bible/en_${code}.json`),
      join(app.getPath('userData'), `bible/en_${code}.json`)
    ]

    for (const c of candidates) {
      if (existsSync(c)) {
        try {
          const raw = await readFile(c, 'utf8')
          const parsed = JSON.parse(raw)
          if (Array.isArray(parsed) && parsed.length > 0) {
            bibleDataCache.set(code, parsed)
            return parsed
          }
        } catch (e) {
          console.warn(`[Bible] Failed to parse ${c}:`, e)
        }
      }
    }

    // Attempt online download fallback from official thiagobodruk repository
    try {
      const url = `https://raw.githubusercontent.com/thiagobodruk/bible/master/json/en_${code}.json`
      const res = await fetch(url)
      if (res.ok) {
        const text = await res.text()
        const parsed = JSON.parse(text)
        if (Array.isArray(parsed) && parsed.length > 0) {
          bibleDataCache.set(code, parsed)
          try {
            const cacheDir = join(app.getPath('userData'), 'bible')
            await mkdir(cacheDir, { recursive: true })
            await writeFile(join(cacheDir, `en_${code}.json`), text, 'utf8')
          } catch {
            // Ignore cache write error
          }
          return parsed
        }
      }
    } catch (err) {
      console.warn(`[Bible] Failed to fetch online translation en_${code}:`, err)
    }

    return null
  }

  ipcMain.handle(IPC.bibleLoad, async (_event, translation: string) => {
    try {
      const books = await resolveBibleData(translation)
      return { ok: Boolean(books), translation, books: books ?? [] }
    } catch (err) {
      return { ok: false, translation, error: err instanceof Error ? err.message : String(err) }
    }
  })

  ipcMain.handle(
    IPC.bibleGetVerse,
    async (
      _event,
      { book, chapter, verse, translation }: { book: string; chapter: number; verse: number; translation?: string }
    ) => {
      try {
        const books = await resolveBibleData(translation ?? 'KJV')
        if (!books) return { ok: false, error: 'Bible translation not loaded' }
        const bIdx = bookNameToIndex(book)
        if (bIdx === null || bIdx < 0 || bIdx >= books.length) {
          return { ok: false, error: `Invalid book: ${book}` }
        }
        const b = books[bIdx]
        const ch = b?.chapters?.[chapter - 1]
        const text = ch?.[verse - 1]
        if (typeof text === 'string') {
          return { ok: true, text }
        }
        return { ok: false, error: `Verse not found: ${book} ${chapter}:${verse}` }
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : String(err) }
      }
    }
  )

  ipcMain.handle(
    IPC.bibleSearch,
    async (
      _event,
      { search, translation, limit = 10 }: { search: string; translation?: string; limit?: number }
    ) => {
      try {
        const books = await resolveBibleData(translation ?? 'KJV')
        if (!books || !search.trim()) return { ok: true, results: [] }
        const terms = search.toLowerCase().trim().split(/\s+/).filter((t) => t.length > 2)
        if (terms.length === 0) return { ok: true, results: [] }

        const results: Array<{ book: string; chapter: number; verse: number; ref: string; text: string; score: number }> = []
        for (let bIdx = 0; bIdx < books.length; bIdx++) {
          const b = books[bIdx]
          const bookName = indexToBookName(bIdx)
          if (!b?.chapters) continue
          for (let cIdx = 0; cIdx < b.chapters.length; cIdx++) {
            const ch = b.chapters[cIdx]
            if (!Array.isArray(ch)) continue
            for (let vIdx = 0; vIdx < ch.length; vIdx++) {
              const text = ch[vIdx]
              if (typeof text !== 'string') continue
              const textLower = text.toLowerCase()
              let matches = 0
              for (const term of terms) {
                if (textLower.includes(term)) matches++
              }
              if (matches === terms.length || (terms.length > 1 && matches >= terms.length - 1)) {
                results.push({
                  book: bookName,
                  chapter: cIdx + 1,
                  verse: vIdx + 1,
                  ref: `${bookName} ${cIdx + 1}:${vIdx + 1}`,
                  text,
                  score: matches
                })
                if (results.length >= limit * 2) break
              }
            }
            if (results.length >= limit * 2) break
          }
          if (results.length >= limit * 2) break
        }
        results.sort((a, b) => b.score - a.score)
        return { ok: true, results: results.slice(0, limit) }
      } catch (err) {
        return { ok: false, results: [], error: err instanceof Error ? err.message : String(err) }
      }
    }
  )

  ipcMain.handle(IPC.bibleGetApiKey, async () => {
    return bibleApiService.getApiKey()
  })

  ipcMain.handle(IPC.bibleSetApiKey, async (_event, apiKey: string) => {
    return bibleApiService.saveApiKey(apiKey)
  })

  ipcMain.handle(IPC.bibleListRemote, async (_event, language?: string) => {
    return bibleApiService.listRemoteBibles(language)
  })

  ipcMain.handle(IPC.bibleFetchRemote, async (_event, bibleId: string, verseId: string) => {
    return bibleApiService.fetchRemoteVerse(bibleId, verseId)
  })

  ipcMain.handle(IPC.bibleImportFile, async (_event, filePath: string) => {
    try {
      if (!existsSync(filePath)) return { ok: false, error: `File not found: ${filePath}` }
      const content = await readFile(filePath, 'utf8')
      const books = bibleApiService.parseBibleFileContent(content)
      if (!books || books.length === 0) {
        return { ok: false, error: 'Could not parse scripture data from file (supported: JSON, USFM).' }
      }
      const code = basename(filePath, extname(filePath)).toLowerCase().replace(/[^a-z0-9]/g, '_')
      bibleDataCache.set(code, books)
      return { ok: true, booksCount: books.length }
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) }
    }
  })

  ipcMain.handle(IPC.confirmClose, () => {
    isConfirmedClose = true
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.close()
    }
  })
}

let isConfirmedClose = false
let mainWindow: BrowserWindow | null = null
let fullscreenWindow: BrowserWindow | null = null
let fullscreenTargetDisplayId: number | null = null
let webServer: WebControllerServer | null = null

/* --------------------------------------------------------------- app icon */

/**
 * The window and taskbar icon is the OpenMix logo, and that logo lives in a
 * single place: the renderer's `public/` folder, written by
 * `tools/make-app-icon.py` (`npm run icons`). A production build copies that
 * folder next to the built renderer, and `npm run dev` serves the same files
 * straight out of src — hence the candidate list rather than a single path.
 *
 * Both files the generator writes are tried, every PNG candidate before any
 * `.ico`: Electron renders the PNG for the window and Windows prefers the ICO
 * for shell integration, but either beats the fallback — which is Electron's
 * own icon, shown whenever the PNG is missing because `npm run icons` has not
 * been run since the last checkout. The ICO is the second chance. When nothing
 * is found Windows keeps the Electron icon: a missing asset must never stop the
 * app from starting.
 */
const ICON_FILES = ['app-icon.png', 'favicon.ico'] as const

const APP_ICON_CANDIDATES = ICON_FILES.flatMap((file) => [
  join(__dirname, '../renderer/', file), // built app: openmix-build/renderer
  join(__dirname, '../../src/renderer/public/', file), // dev: electron-vite out/main
  join(process.cwd(), 'src/renderer/public/', file) // dev: run from the repo root
])

function resolveAppIcon(): string | undefined {
  return APP_ICON_CANDIDATES.find((candidate) => existsSync(candidate))
}

/* ------------------------------------------------------------------ window */

function createWindow(): void {
  const win = new BrowserWindow({
    width: 1440,
    height: 820,
    minWidth: 1100,
    minHeight: 650,
    show: true,
    backgroundColor: '#12151a',
    autoHideMenuBar: true,
    title: WINDOW_TITLE,
    icon: resolveAppIcon(),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: false,
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false,
      webSecurity: false
    }
  })

  /**
   * The renderer document carries its own <title> (OpenMix) and Electron would
   * copy it over the window title as soon as the page loads, hiding the build
   * stamp. Keep our title instead; document.title itself stays untouched.
   */
  win.on('page-title-updated', (event) => {
    event.preventDefault()
    win.setTitle(WINDOW_TITLE)
  })

  win.webContents.on('console-message', (_e, _level, message) => {
    console.log('[Renderer]:', message)
  })

  win.webContents.on('did-fail-load', (_e, code, desc, url) => {
    console.error('[Load Error]:', code, desc, url)
  })

  win.webContents.on('render-process-gone', (_e, details) => {
    logger.error('Diag', `render-process-gone: ${JSON.stringify(details)}`)
  })

  win.webContents.on('unresponsive', () => {
    logger.warn('Diag', 'renderer unresponsive')
  })

  win.webContents.on('destroyed', () => {
    logger.info('Diag', 'webContents destroyed')
  })

  win.on('ready-to-show', () => {
    win.maximize()
    win.show()
    win.focus()
    win.moveTop()
  })

  win.on('close', (event) => {
    logger.info('Diag', `win.close fired (isConfirmedClose=${isConfirmedClose})`)
    if (isConfirmedClose) return
    event.preventDefault()
    logger.info('Diag', 'win.close prevented -> asking renderer to confirm')
    if (!win.isDestroyed()) {
      win.webContents.send(IPC.requestClose)
    }
  })

  win.on('closed', () => {
    logger.info('Diag', 'win.closed fired')
    mainWindow = null
    if (fullscreenWindow && !fullscreenWindow.isDestroyed()) {
      fullscreenWindow.close()
      fullscreenWindow = null
    }
  })

  mainWindow = win

  win.webContents.setWindowOpenHandler(({ url }) => {
    void shell.openExternal(url)
    return { action: 'deny' }
  })

  /**
   * Media permissions are granted only for capture, and only to our own window.
   * Electron denies everything here by default; leaving it implicit would make
   * camera access fail with a confusing NotAllowedError.
   */
  win.webContents.session.setPermissionRequestHandler((_wc, permission, callback) => {
    const allowed = permission === 'media' || permission === 'display-capture'
    callback(allowed)
  })

  win.webContents.session.setPermissionCheckHandler((_wc, permission) => {
    return permission === 'media' || permission === 'display-capture'
  })

  if (isDev && process.env['ELECTRON_RENDERER_URL']) {
    void win.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    void win.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

app.whenReady().then(async () => {
  logger.init(app.getPath('userData'))
  crashRecovery.init(app.getPath('userData'))

  app.setAppUserModelId('com.openmix.app')
  registerHandlers()

  session.defaultSession.setDisplayMediaRequestHandler((_request, callback) => {
    desktopCapturer
      .getSources({ types: ['screen', 'window'] })
      .then((sources) => {
        if (sources.length > 0 && sources[0]) {
          callback({ video: sources[0] })
        } else {
          callback({})
        }
      })
      .catch((err) => {
        console.error('[DisplayMedia] Error acquiring sources:', err)
        callback({})
      })
  })

  // Warm the ffmpeg probe so the first record/stream does not stall.
  void detectEncoders(encoderCachePath()).then((info) => {
    encoderCache = info
    ffmpegPath = info.ffmpegPath
    streamingHub.setEncoderCache(info ? { verified: info.verified ?? [] } : null)
    streamingHub.setFfmpegResolver(resolveFfmpeg)
    streamingHub.setEncoderValidator(missingEncoders)
  })

  webServer = new WebControllerServer((action, data) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('web:action', { action, ...data })
    }
  })
  webServer.start(8088).catch(() => undefined)

  // Loopback media server: the access/output module of the playback pipeline.
  // Bound to 127.0.0.1 only, so a prepared recording is never exposed on the
  // production network the way the remote web controller deliberately is.
  mediaServer = new MediaServer()
  try {
    await mediaServer.start(0)
  } catch (error) {
    console.error('[media] loopback media server could not start:', error)
    mediaServer = null
  }

  createWindow()
  initStoreCompliantAutoUpdates(mainWindow)

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })

  app.on('before-quit', (e) => {
    logger.info('Diag', `app before-quit (isConfirmedClose=${isConfirmedClose})`)
    if (!isConfirmedClose && mainWindow && !mainWindow.isDestroyed()) {
      e.preventDefault()
      mainWindow.webContents.send(IPC.requestClose)
    }
  })

  app.on('will-quit', () => {
    logger.info('Diag', 'app will-quit')
  })

  app.on('quit', () => {
    logger.info('Diag', 'app quit')
  })
})

app.on('window-all-closed', () => {
  crashRecovery.cleanShutdown()
  // Stopping the encoders and web server before exit.
  webServer?.stop()
  mediaEngine?.dispose()
  void mediaServer?.stop()
  for (const slot of recorders.values()) {
    slot.supervisor?.stop()
    slot.process?.kill()
  }
  for (const slot of streamers.values()) {
    slot.supervisor?.stop()
    slot.process?.kill()
  }
  if (process.platform !== 'darwin') app.quit()
})

process.on('exit', () => {
  crashRecovery.cleanShutdown()
  webServer?.stop()
  mediaEngine?.dispose()
  for (const slot of recorders.values()) {
    slot.supervisor?.stop()
    slot.process?.kill()
  }
  for (const slot of streamers.values()) {
    slot.supervisor?.stop()
    slot.process?.kill()
  }
})

export { runCapture }

// ==== Global error handling (stability) ====
process.on('uncaughtException', (error) => {
  logger.error('System', `uncaughtException: ${error.stack || error}`)
  try {
    const win = BrowserWindow.getAllWindows()[0]
    win?.webContents.send('openmix-error', { title: 'Unexpected error', message: error.message ?? String(error) })
  } catch {}
})

process.on('unhandledRejection', (reason) => {
  const msg = reason instanceof Error ? reason.stack || reason.message : String(reason)
  logger.error('System', `unhandledRejection: ${msg}`)
  try {
    const win = BrowserWindow.getAllWindows()[0]
    win?.webContents.send('openmix-error', { title: 'Unhandled rejection', message: reason instanceof Error ? reason.message : String(reason) })
  } catch {}
})

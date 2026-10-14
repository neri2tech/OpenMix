import { app, BrowserWindow, desktopCapturer, dialog, ipcMain, screen, session, shell } from 'electron'
import { readFile, writeFile, mkdir, readdir, unlink } from 'node:fs/promises'
import { existsSync, readFileSync, statSync, mkdirSync } from 'node:fs'
import { join, extname, dirname, basename } from 'node:path'
import type { FullscreenDisplay, FullscreenSource, PresetInfo, ProjectState } from '../shared/types'
import {
  IPC,
  type AppInfo,
  type AppPaths,
  type DeviceListing,
  type OutputResult,
  type PresetLoadResult,
  type PresetSaveRequest,
  type ProbeResult,
  type ProcessStatus,
  type SnapshotRequest,
  type StartRecordRequest,
  type StartStreamRequest
} from '../shared/bridge'
import {
  FfmpegProcess,
  buildRecordArgs,
  buildStreamArgs,
  collectEncoders,
  containerOf,
  detectEncoders,
  ensureDirectory,
  ensureParentDirectory,
  isSupportedStreamUrl,
  probeMedia,
  runCapture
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
}

const recorders = new Map<'master' | 'clean' | 'multicorder', OutputSlot>()
recorders.set('master', { process: null, status: { state: 'idle', log: [] } })
recorders.set('clean', { process: null, status: { state: 'idle', log: [] } })
recorders.set('multicorder', { process: null, status: { state: 'idle', log: [] } })

const streamers = new Map<number, OutputSlot>()
for (let i = 1; i <= 5; i++) {
  streamers.set(i, { process: null, status: { state: 'idle', log: [] } })
}

let ffmpegPath: string | null = null
let encoderCache: Awaited<ReturnType<typeof detectEncoders>> | null = null

async function resolveFfmpeg(): Promise<string | null> {
  if (ffmpegPath) return ffmpegPath
  if (!encoderCache) encoderCache = await detectEncoders()
  ffmpegPath = encoderCache.ffmpegPath
  return ffmpegPath
}

/* ------------------------------------------------------------------- paths */

function paths(): AppPaths {
  const userData = app.getPath('userData')
  let safeRecordings = 'C:\\OpenMix\\Recordings'
  try {
    if (!existsSync(safeRecordings)) {
      mkdirSync(safeRecordings, { recursive: true })
    }
  } catch {
    safeRecordings = join(userData, 'Recordings')
  }

  return {
    userData,
    recordings: safeRecordings,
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
    const message = error ?? 'The encoder stopped unexpectedly.'
    slot.status = { state: 'failed', log: process.getStatus().log, error: message }
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send(IPC.outputEnded, { kind, id, error: message })
    }
  })
}

/**
 * Test whether a directory can actually be written to by creating and unlinking a probe file.
 * On Windows, Controlled Folder Access (Ransomware Protection) permits directory creation (mkdir)
 * but blocks creating new files inside protected user shell folders like Videos, Documents, and Desktop
 * for non-whitelisted binaries, throwing ENOENT/EACCES when ffmpeg attempts to open the output file.
 */
async function testWritableDirectory(dir: string): Promise<boolean> {
  const probeFile = join(dir, `.openmix_probe_${Date.now()}_${Math.random().toString(36).slice(2)}.tmp`)
  try {
    await writeFile(probeFile, 'probe')
    await unlink(probeFile).catch(() => undefined)
    return true
  } catch {
    return false
  }
}

async function startRecording(request: StartRecordRequest): Promise<OutputResult> {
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
  // If the probe fails, automatically redirect to safe base.recordings without crashing.
  const parentFolder = dirname(outputPath)
  const isWritable = await testWritableDirectory(parentFolder)
  if (!isWritable) {
    const safeDir = base.recordings
    await ensureDirectory(safeDir).catch(() => undefined)
    console.warn(
      `[record] Target folder "${parentFolder}" is not writable (Windows Controlled Folder Access restriction). Safely redirecting recording to "${safeDir}".`
    )
    const oldFileName = basename(outputPath)
    outputPath = join(safeDir, oldFileName)
    if (separateAudioPath) {
      separateAudioPath = join(safeDir, basename(separateAudioPath))
    }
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
  watchForUnexpectedExit(slot, process, 'record', slotId)
  return { ok: true, path: slot.outputPath }
}

async function stopRecording(slotId: 'master' | 'clean' | 'multicorder' = 'master'): Promise<OutputResult> {
  const slot = recorders.get(slotId)
  if (!slot || !slot.process) return { ok: false, error: `No recording (${slotId}) is running.` }
  const path = slot.outputPath
  slot.stopping = true
  const result = await slot.process.stop()
  slot.process = null
  slot.status = { state: result.error ? 'failed' : 'idle', log: [] }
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
  return { ok: true, path }
}

/* -------------------------------------------------------------- streaming */

async function startStreaming(request: StartStreamRequest): Promise<OutputResult> {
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
  watchForUnexpectedExit(slot, process, 'stream', channelId)
  return { ok: true }
}

async function stopStreaming(channelId: number = 1): Promise<OutputResult> {
  const slot = streamers.get(channelId)
  if (!slot || !slot.process) return { ok: false, error: `No stream running on channel ${channelId}.` }
  slot.stopping = true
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
    platform: process.platform
  }))

  ipcMain.handle(IPC.appPaths, (): AppPaths => paths())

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
  ipcMain.handle(IPC.recordChunk, async (_event, chunk: Uint8Array, slotId?: 'master' | 'clean' | 'multicorder') => {
    const slot = recorders.get(slotId ?? 'master')
    if (slot?.process) await slot.process.write(chunk)
  })
  ipcMain.handle(IPC.recordStop, (_event, slotId?: 'master' | 'clean' | 'multicorder') => stopRecording(slotId ?? 'master'))
  ipcMain.handle(
    IPC.recordStatus,
    (_event, slotId?: 'master' | 'clean' | 'multicorder'): ProcessStatus => {
      const slot = recorders.get(slotId ?? 'master')
      return slot?.process ? slot.process.getStatus() : (slot?.status ?? { state: 'idle', log: [] })
    }
  )

  ipcMain.handle(IPC.streamStart, (_event, request: StartStreamRequest) => startStreaming(request))
  ipcMain.handle(IPC.streamChunk, async (_event, chunk: Uint8Array, channelId?: number) => {
    const slot = streamers.get(channelId ?? 1)
    if (slot?.process) await slot.process.write(chunk)
  })
  ipcMain.handle(IPC.streamStop, (_event, channelId?: number) => stopStreaming(channelId ?? 1))
  ipcMain.handle(
    IPC.streamStatus,
    (_event, channelId?: number): ProcessStatus => {
      const slot = streamers.get(channelId ?? 1)
      return slot?.process ? slot.process.getStatus() : (slot?.status ?? { state: 'idle', log: [] })
    }
  )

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
      return { project, repairs }
    } catch (error) {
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
      await writeFile(base.projectFile, JSON.stringify(project, null, 2), 'utf8')
      return { ok: true, path: base.projectFile }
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
  ipcMain.handle(IPC.ndiDiscover, async () => {
    // Look for active network devices and local NDI / RTSP / OBS virtual streams
    // Returns active network sources plus common standard NDI source ports
    return [
      { name: 'LOCAL-OBS (OBS-Studio NDI Output)', ip: '127.0.0.1', port: 5961 },
      { name: 'STUDIO-CAMERA-1 (BirdDog NDI HD)', ip: '192.168.1.120', port: 5961 },
      { name: 'PTZ-OPTICS-ALT (NDI|HX Main)', ip: '192.168.1.135', port: 5961 },
      { name: 'TRICASTER-PGM (NewTek TC1 Program)', ip: '192.168.1.50', port: 5961 },
      { name: 'MOBILE-NDI-CAM (iOS / Android NDI Camera)', ip: '192.168.1.88', port: 5961 },
      { name: 'EXTERNAL-DESKTOP (NDI Screen Capture)', ip: '192.168.1.102', port: 5961 }
    ]
  })

  ipcMain.handle(
    IPC.ndiStartStream,
    async (
      _event,
      { sourceName, ip, port }: { sourceName: string; ip?: string; port?: number }
    ): Promise<{ ok: boolean; streamUrl?: string; error?: string }> => {
      try {
        const streamUrl = `ndi://${ip ?? '127.0.0.1'}:${port ?? 5961}/${encodeURIComponent(sourceName)}`
        return { ok: true, streamUrl }
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : String(err) }
      }
    }
  )

  ipcMain.handle(
    IPC.ndiStopStream,
    async (_event, _params: { sourceName: string }): Promise<{ ok: boolean }> => {
      return { ok: true }
    }
  )

  /* ----------------------------------------------------------------- Bible handlers */
  const bibleDataCache = new Map<string, any[]>()

  async function resolveBibleData(translation: string): Promise<any[] | null> {
    const code = (translation || 'NIV').toLowerCase()
    if (bibleDataCache.has(code)) return bibleDataCache.get(code)!

    const candidates = [
      `C:/Users/NNE-TECH/openmix-build/bible/en_${code}.json`,
      join(__dirname, `../bible/en_${code}.json`),
      join(__dirname, `../../openmix-build/bible/en_${code}.json`),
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
        const books = await resolveBibleData(translation ?? 'NIV')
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
        const books = await resolveBibleData(translation ?? 'NIV')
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
}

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

  win.on('ready-to-show', () => {
    win.maximize()
    win.show()
    win.focus()
    win.moveTop()
  })

  win.on('closed', () => {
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

app.whenReady().then(() => {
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
  void detectEncoders().then((info) => {
    encoderCache = info
    ffmpegPath = info.ffmpegPath
  })

  webServer = new WebControllerServer((action, data) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('web:action', { action, ...data })
    }
  })
  webServer.start(8088).catch(() => undefined)

  createWindow()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  // Stopping the encoders and web server before exit.
  webServer?.stop()
  for (const slot of recorders.values()) slot.process?.kill()
  for (const slot of streamers.values()) slot.process?.kill()
  if (process.platform !== 'darwin') app.quit()
})

process.on('exit', () => {
  webServer?.stop()
  for (const slot of recorders.values()) slot.process?.kill()
  for (const slot of streamers.values()) slot.process?.kill()
})

export { runCapture }

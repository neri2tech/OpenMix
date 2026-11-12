/**
 * The contract between the renderer and the main process.
 *
 * The renderer is sandboxed and has no direct access to the file system, child
 * processes or dialogs; everything privileged is requested through these typed
 * channels. Keeping the contract in one place means a channel name can never
 * drift between the two sides.
 */

import type {
  EncoderInfo,
  PresetInfo,
  ProcessStatus,
  ProjectState,
  RecordFormat,
  RecordTrackMode
} from './types'
import type { MediaPreparation, MediaProgressEvent, PlaybackMode } from './media'

export type { MediaPreparation, MediaProgressEvent, PlaybackMode }

export interface DeviceListing {
  cameras: MediaDeviceSummary[]
  microphones: MediaDeviceSummary[]
  screens: DisplaySummary[]
}

export interface MediaDeviceSummary {
  deviceId: string
  label: string
  kind: 'videoinput' | 'audioinput'
}

export interface DisplaySummary {
  id: string
  name: string
  /** Thumbnail as a data URL, for the source picker. */
  thumbnailDataUrl: string
  width: number
  height: number
  /** `screen` = full monitor/desktop, `window` = a single application window. */
  kind: 'screen' | 'window'
}

export type StoreDistributionType =
  | 'windows-store'
  | 'mac-app-store'
  | 'snap-store'
  | 'flathub'
  | 'standalone'

export interface UpdateCheckResult {
  hasUpdate: boolean
  currentVersion: string
  latestVersion?: string
  releaseUrl?: string
  releaseNotes?: string
  error?: string
  isStoreManaged?: boolean
  storeType?: StoreDistributionType
  message?: string
}

export interface NdiSourceSummary {
  name: string
  ip: string
  port?: number
  url?: string
}

export interface CodecChoice {
  mimeType: string
  videoIsH264: boolean
  note: string
}

export interface StartRecordRequest {
  /** 'master' (with overlays), 'clean' (clean feed without overlays), 'multicorder' (parallel ISO capture), or custom slot. */
  slotId?: 'master' | 'clean' | 'multicorder' | (string & {})
  /** Explicit file path, or empty to auto-name inside the recordings folder. */
  outputPath: string
  format: RecordFormat
  videoIsH264: boolean
  encoder: string
  audioBitrateKbps: number
  /** Base filename prefix (defaults to 'OpenMix'). */
  filenamePrefix?: string
  /** Audio/Video track recording configuration. */
  trackMode?: RecordTrackMode
  width?: number
  height?: number
  fps?: number
  videoCodec?: string | null
  encoderPreset?: string
  quality?: 'high' | 'medium' | 'low' | 'lossless'
  customBitrateKbps?: number
  audioCodec?: string
  audioSampleRate?: number
  useHardwareEncoder?: boolean
  faultTolerant?: boolean
  profile?: string
  /** Auto-remux to MP4 when recording completes */
  autoRemuxMp4?: boolean
  /** Roll / split recording every N minutes (0 or undefined = disabled) */
  splitMinutes?: number
  /** Record multi-track isolated audio into the container */
  multiTrackAudio?: boolean
}

export interface StartStreamRequest {
  /** 1..5 streaming channel ID. Defaults to 1. */
  channelId?: number
  name?: string
  url: string
  streamKey: string
  videoIsH264: boolean
  encoder: string
  videoBitrateKbps: number
  audioBitrateKbps: number
  width?: number
  height?: number
  fps?: number
  videoCodec?: string | null
  encoderPreset?: string
  keyframeIntervalSec?: number
  audioCodec?: string
  audioSampleRate?: number
  useHardwareEncoder?: boolean
  profile?: string
  /** Which Program picture this destination encodes. Default: program (with overlays). */
  feed?: 'program' | 'clean'
}

export interface DestinationStatus {
  channelId: number
  name: string
  url: string
  status: 'idle' | 'starting' | 'streaming' | 'reconnecting' | 'failed'
  bitrateKbps: number
  uptimeSec: number
  droppedFrames: number
  error?: string
}

export interface BandwidthEstimate {
  totalVideoBitrateKbps: number
  totalAudioBitrateKbps: number
  totalBitrateKbps: number
  totalBitrateMbps: number
  recommendedUploadMbps: number
  status: 'safe' | 'warning' | 'critical'
  warningNote?: string
}

export interface OutputResult {
  ok: boolean
  /** Resolved destination for a recording. */
  path?: string
  error?: string
  /**
   * Something the operator must know about a successful start — that the chosen
   * folder was not usable and where the take is being written instead.
   */
  note?: string
}

/**
 * Pre-flight check on a folder the operator is about to record into. Returned
 * by the `output:validatePath` IPC so the UI can show a clear error in the
 * Recording Setup modal before the operator presses Record.
 */
export interface OutputPathValidation {
  ok: boolean
  /** True when the folder is writable by ffmpeg. */
  writable: boolean
  /** Stable English reason the folder is unusable; undefined when ok. */
  error?: string
  /** True when the directory already existed before the probe. */
  existed: boolean
  /** OS-level cause for support (no localisation, no UI). */
  cause?: string
}

export interface ProbeResult {
  durationSeconds?: number
  width?: number
  height?: number
  error?: string
}

/**
 * Ask the main process to make a media file playable.
 *
 * A file the built-in player can decode is answered immediately with a loopback
 * URL. Anything else starts a conversion, and `conversionRequired` says so while
 * the renderer shows progress.
 */
export interface PrepareMediaRequest {
  filePath: string
  /**
   * Re-encode the picture even if it looked decodable. Set after a native
   * playback attempt failed, which is the only way to know that this machine's
   * decoder cannot handle the stream after all.
   */
  forceTranscode?: boolean
  videoTrack?: number
  audioTrack?: number
}

export interface MediaPrepareResult {
  ok: boolean
  error?: string
  preparation?: MediaPreparation
}

export interface MediaWaitResult {
  ok: boolean
  error?: string
}

export interface SnapshotRequest {
  /** PNG bytes from the program canvas. */
  data: Uint8Array
  /** Directory to write into; empty means the default snapshots folder. */
  directory: string
}

export interface AppPaths {
  userData: string
  recordings: string
  snapshots: string
  projectFile: string
  presetsDir: string
  lastSessionFile: string
}

export interface AppInfo {
  appVersion: string
  /**
   * Stamp of the build this window is running, e.g. "2026-10-10 17:05", written
   * by the launcher (run.bat -> tools/write-build-stamp.mjs). The UI shows it so
   * an operator can tell the newest window from one left open by an older
   * launch. Null for development runs that were never stamped.
   */
  buildTime: string | null
  electron: string
  chrome: string
  node: string
  platform: string
  distribution?: StoreDistributionType
  isStoreManaged?: boolean
}

export interface WebControllerStatus {
  enabled: boolean
  port: number
  addresses: string[]
  url: string
}

export interface DiskSpaceInfo {
  freeBytes: number
  totalBytes: number
  freeGb: number
  totalGb: number
  percentFree: number
  estimatedRecordMinutes: number
}

export interface DiagnosticsReport {
  appVersion: string
  os: string
  platform: string
  arch: string
  cpuModel: string
  totalMemoryGb: number
  freeMemoryGb: number
  uptimeSeconds: number
  activeEncoders: string[]
  recentErrors: string[]
  recentLogs: string[]
}

export interface CrashSessionInfo {
  hasCrash: boolean
  lastCrashTime?: string
  autosaveTime?: string
  project?: ProjectState
}

export interface IncompleteRecording {
  filePath: string
  fileName: string
  sizeBytes: number
  modifiedTime: string
  suggestedRepairPath: string
}

/** IPC channel names, shared so both sides cannot disagree. */
export const IPC = {
  appInfo: 'app:info',
  appPaths: 'app:paths',
  checkUpdates: 'app:checkUpdates',
  getDiagnostics: 'app:getDiagnostics',
  getDiskSpace: 'app:getDiskSpace',
  listDevices: 'devices:list',
  pickFile: 'dialog:pickFile',
  pickSaveFile: 'dialog:pickSaveFile',
  pickDirectory: 'dialog:pickDirectory',
  probeMedia: 'media:probe',
  /** Machine-level preferences (the recordings folder the operator chose). */
  prefsSetRecordingsDir: 'prefs:setRecordingsDir',
  /** Pre-flight check that a path is a writable directory before recording starts. */
  validateOutputPath: 'output:validatePath',
  // Playback preparation: probe the file, convert it when the built-in decoder
  // cannot read it, and serve it from the loopback media server.
  mediaPrepare: 'media:prepare',
  mediaWait: 'media:wait',
  mediaRelease: 'media:release',
  mediaProgress: 'media:progress',
  detectEncoders: 'ffmpeg:detect',
  recordStart: 'record:start',
  recordChunk: 'record:chunk',
  recordStop: 'record:stop',
  recordStopAll: 'record:stopAll',
  recordStatus: 'record:status',
  recordScanIncomplete: 'record:scanIncomplete',
  recordRepair: 'record:repair',
  recordRemuxToMp4: 'record:remuxToMp4',
  streamStart: 'stream:start',
  streamStartMulti: 'stream:startMulti',
  streamChunk: 'stream:chunk',
  streamStop: 'stream:stop',
  streamStopAll: 'stream:stopAll',
  streamStatus: 'stream:status',
  streamAllStatus: 'stream:allStatus',
  streamEstimateBandwidth: 'stream:estimateBandwidth',
  snapshot: 'output:snapshot',
  projectLoad: 'project:load',
  projectSave: 'project:save',
  projectAutosave: 'project:autosave',
  projectCheckCrash: 'project:checkCrash',
  projectExportClean: 'project:exportClean',
  revealInFolder: 'shell:reveal',
  fullscreenListDisplays: 'fullscreen:listDisplays',
  fullscreenOpen: 'fullscreen:open',
  fullscreenClose: 'fullscreen:close',
  fullscreenStatus: 'fullscreen:status',
  webStatus: 'web:status',
  webToggle: 'web:toggle',
  webSync: 'web:sync',
  readTextFile: 'file:readText',
  ndiDiscover: 'ndi:discover',
  ndiStartStream: 'ndi:startStream',
  ndiStopStream: 'ndi:stopStream',
  ptzDrive: 'ptz:drive',
  ptzZoom: 'ptz:zoom',
  ptzFocus: 'ptz:focus',
  ptzRecallPreset: 'ptz:recallPreset',
  ptzSavePreset: 'ptz:savePreset',
  // Named presets (sessions) — each lives as its own JSON file so the operator
  // can save, reopen, and switch between several sessions without overwriting
  // the auto-saved `project.json`.
  presetsList: 'presets:list',
  presetsLoad: 'presets:load',
  presetsSave: 'presets:save',
  presetsLast: 'presets:last',
  presetsSetLast: 'presets:setLast',
  outputEnded: 'output:ended',
  outputDiskWarning: 'output:diskWarning',
  outputDiskEmergency: 'output:diskEmergency',
  bibleLoad: 'bible:load',
  bibleGetVerse: 'bible:getVerse',
  bibleSearch: 'bible:search',
  bibleGetApiKey: 'bible:getApiKey',
  bibleSetApiKey: 'bible:setApiKey',
  bibleListRemote: 'bible:listRemote',
  bibleFetchRemote: 'bible:fetchRemote',
  bibleImportFile: 'bible:importFile',
  requestClose: 'openmix:request-close',
  confirmClose: 'app:confirm-close'
} as const

export interface OutputEndedEvent {
  kind: 'record' | 'stream'
  id: string | number
  error: string
}

/** Request payload for saving a session. */
export interface PresetSaveRequest {
  /** Operator-facing display name (e.g. "Sunday Service"). */
  displayName: string
  /** Persisted state. */
  project: ProjectState
  /**
   * If true and a preset with the same name already exists, overwrite it. If
   * false and the name is taken, the main process returns ok=false.
   */
  overwrite: boolean
}

export interface PresetLoadResult {
  ok: boolean
  /** Absolute path of the loaded preset, when ok=true. */
  path?: string
  /** Display name of the loaded preset. */
  name?: string
  /** Repairs applied during normalisation, for a one-time notice. */
  repairs: string[]
  project?: ProjectState
  error?: string
}

export type { EncoderInfo, PresetInfo, ProcessStatus, ProjectState }

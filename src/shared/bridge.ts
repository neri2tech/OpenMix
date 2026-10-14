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
  /** 'master' (with overlays), 'clean' (clean feed without overlays), or 'multicorder' (parallel ISO capture). */
  slotId?: 'master' | 'clean' | 'multicorder'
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
}

export interface StartStreamRequest {
  /** 1..5 streaming channel ID. Defaults to 1. */
  channelId?: number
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
}

export interface OutputResult {
  ok: boolean
  /** Resolved destination for a recording. */
  path?: string
  error?: string
}

export interface ProbeResult {
  durationSeconds?: number
  width?: number
  height?: number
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
}

export interface WebControllerStatus {
  enabled: boolean
  port: number
  addresses: string[]
  url: string
}

/** IPC channel names, shared so both sides cannot disagree. */
export const IPC = {
  appInfo: 'app:info',
  appPaths: 'app:paths',
  listDevices: 'devices:list',
  pickFile: 'dialog:pickFile',
  pickSaveFile: 'dialog:pickSaveFile',
  pickDirectory: 'dialog:pickDirectory',
  probeMedia: 'media:probe',
  detectEncoders: 'ffmpeg:detect',
  recordStart: 'record:start',
  recordChunk: 'record:chunk',
  recordStop: 'record:stop',
  recordStatus: 'record:status',
  streamStart: 'stream:start',
  streamChunk: 'stream:chunk',
  streamStop: 'stream:stop',
  streamStatus: 'stream:status',
  snapshot: 'output:snapshot',
  projectLoad: 'project:load',
  projectSave: 'project:save',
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
  // Named presets (sessions) — each lives as its own JSON file so the operator
  // can save, reopen, and switch between several sessions without overwriting
  // the auto-saved `project.json`.
  presetsList: 'presets:list',
  presetsLoad: 'presets:load',
  presetsSave: 'presets:save',
  presetsLast: 'presets:last',
  presetsSetLast: 'presets:setLast',
  outputEnded: 'output:ended',
  bibleLoad: 'bible:load',
  bibleGetVerse: 'bible:getVerse',
  bibleSearch: 'bible:search'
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

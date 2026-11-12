import { contextBridge, ipcRenderer } from 'electron'
import {
  IPC,
  type AppInfo,
  type AppPaths,
  type DeviceListing,
  type EncoderInfo,
  type MediaPrepareResult,
  type MediaProgressEvent,
  type MediaWaitResult,
  type OutputPathValidation,
  type OutputResult,
  type PrepareMediaRequest,
  type PresetInfo,
  type PresetLoadResult,
  type PresetSaveRequest,
  type ProbeResult,
  type ProcessStatus,
  type ProjectState,
  type SnapshotRequest,
  type StartRecordRequest,
  type StartStreamRequest
} from '../shared/bridge'

/**
 * The renderer's only route to privileged capabilities.
 *
 * Every method is a thin, named wrapper over one IPC channel: no generic
 * "invoke anything" escape hatch exists, so the renderer cannot reach a channel
 * that was not deliberately exposed here.
 */
const api = {
  getAppInfo: (): Promise<AppInfo> => ipcRenderer.invoke(IPC.appInfo),
  getAppPaths: (): Promise<AppPaths> => ipcRenderer.invoke(IPC.appPaths),
  checkUpdates: (): Promise<import('../shared/bridge').UpdateCheckResult> =>
    ipcRenderer.invoke(IPC.checkUpdates),
  getDiagnostics: (): Promise<import('../shared/bridge').DiagnosticsReport> =>
    ipcRenderer.invoke(IPC.getDiagnostics),
  getDiskSpace: (dirPath?: string): Promise<import('../shared/bridge').DiskSpaceInfo> =>
    ipcRenderer.invoke(IPC.getDiskSpace, dirPath),

  listDevices: (): Promise<DeviceListing> => ipcRenderer.invoke(IPC.listDevices),

  pickFile: (options: {
    title: string
    filters: Array<{ name: string; extensions: string[] }>
  }): Promise<string | null> => ipcRenderer.invoke(IPC.pickFile, options),

  pickSaveFile: (options: {
    title: string
    defaultPath: string
    filters: Array<{ name: string; extensions: string[] }>
  }): Promise<string | null> => ipcRenderer.invoke(IPC.pickSaveFile, options),

  pickDirectory: (options: { title: string; defaultPath: string }): Promise<string | null> =>
    ipcRenderer.invoke(IPC.pickDirectory, options),

  probeMedia: (filePath: string): Promise<ProbeResult> =>
    ipcRenderer.invoke(IPC.probeMedia, filePath),

  /** Remember the recordings folder, so the next session starts there. */
  setRecordingsDir: (dir: string): Promise<OutputResult> =>
    ipcRenderer.invoke(IPC.prefsSetRecordingsDir, dir),

  /**
   * Pre-flight check that a folder is writable by ffmpeg before recording
   * starts. Surfaces CFA-protected and permission-denied paths so the UI can
   * show a clear error before the operator hits Record.
   */
  validateOutputPath: (dir: string): Promise<OutputPathValidation> =>
    ipcRenderer.invoke(IPC.validateOutputPath, dir),

  /**
   * Ask the main process to make a media file playable and return the loopback
   * URL to hand the media element. Files the built-in player cannot decode are
   * converted first; `preparation.conversionRequired` says so, and the progress
   * subscription below reports how far along that is.
   */
  prepareMedia: (request: PrepareMediaRequest): Promise<MediaPrepareResult> =>
    ipcRenderer.invoke(IPC.mediaPrepare, request),

  /** Resolve once a required conversion has finished (or failed). */
  waitForMedia: (mediaId: string): Promise<MediaWaitResult> =>
    ipcRenderer.invoke(IPC.mediaWait, mediaId),

  /** Give up a prepared file so an unfinished conversion can be stopped. */
  releaseMedia: (mediaId: string): Promise<void> =>
    ipcRenderer.invoke(IPC.mediaRelease, mediaId),

  onMediaProgress: (callback: (event: MediaProgressEvent) => void): (() => void) => {
    const handler = (_event: Electron.IpcRendererEvent, progress: MediaProgressEvent): void =>
      callback(progress)
    ipcRenderer.on(IPC.mediaProgress, handler)
    return () => ipcRenderer.removeListener(IPC.mediaProgress, handler)
  },

  readTextFile: (filePath: string): Promise<string | null> =>
    ipcRenderer.invoke(IPC.readTextFile, filePath),

  detectEncoders: (): Promise<EncoderInfo> => ipcRenderer.invoke(IPC.detectEncoders),

  recordStart: (request: StartRecordRequest): Promise<OutputResult> =>
    ipcRenderer.invoke(IPC.recordStart, request),
  recordChunk: (chunk: Uint8Array, slotId?: 'master' | 'clean' | 'multicorder' | string): Promise<void> =>
    ipcRenderer.invoke(IPC.recordChunk, chunk, slotId),
  recordStop: (slotId?: 'master' | 'clean' | 'multicorder' | string): Promise<OutputResult> =>
    ipcRenderer.invoke(IPC.recordStop, slotId),
  recordStopAll: (): Promise<{ ok: boolean; paths?: string[]; errors?: string[] }> =>
    ipcRenderer.invoke(IPC.recordStopAll),
  recordStatus: (slotId?: 'master' | 'clean' | 'multicorder' | string): Promise<ProcessStatus> =>
    ipcRenderer.invoke(IPC.recordStatus, slotId),
  recordRemuxToMp4: (inputPath: string, outputPath?: string): Promise<{ ok: boolean; path?: string; durationMs?: number; error?: string }> =>
    ipcRenderer.invoke(IPC.recordRemuxToMp4, inputPath, outputPath),

  streamStart: (request: StartStreamRequest): Promise<OutputResult> =>
    ipcRenderer.invoke(IPC.streamStart, request),
  streamStartMulti: (channels: StartStreamRequest[]): Promise<OutputResult> =>
    ipcRenderer.invoke(IPC.streamStartMulti, { channels }),
  streamChunk: (chunk: Uint8Array, feed?: 'program' | 'clean'): Promise<void> =>
    ipcRenderer.invoke(IPC.streamChunk, chunk, feed),
  streamStop: (channelId?: number): Promise<OutputResult> =>
    ipcRenderer.invoke(IPC.streamStop, channelId),
  streamStopAll: (): Promise<OutputResult> =>
    ipcRenderer.invoke(IPC.streamStopAll),
  streamStatus: (channelId?: number): Promise<ProcessStatus> =>
    ipcRenderer.invoke(IPC.streamStatus, channelId),
  streamAllStatus: (): Promise<import('../shared/bridge').DestinationStatus[]> =>
    ipcRenderer.invoke(IPC.streamAllStatus),
  estimateStreamingBandwidth: (
    channels: Array<{ videoBitrate: number; audioBitrate: number; enabled?: boolean }>
  ): Promise<import('../shared/bridge').BandwidthEstimate> =>
    ipcRenderer.invoke(IPC.streamEstimateBandwidth, { channels }),

  saveSnapshot: (request: SnapshotRequest): Promise<OutputResult> =>
    ipcRenderer.invoke(IPC.snapshot, request),

  loadProject: (): Promise<{ project: ProjectState | null; repairs: string[] }> =>
    ipcRenderer.invoke(IPC.projectLoad),
  saveProject: (project: ProjectState): Promise<OutputResult> =>
    ipcRenderer.invoke(IPC.projectSave, project),
  autosaveProject: (project: ProjectState): Promise<boolean> =>
    ipcRenderer.invoke(IPC.projectAutosave, project),
  checkCrashRecovery: (): Promise<import('../shared/bridge').CrashSessionInfo> =>
    ipcRenderer.invoke(IPC.projectCheckCrash),
  exportCleanProject: (project: ProjectState): Promise<OutputResult> =>
    ipcRenderer.invoke(IPC.projectExportClean, project),
  scanIncompleteRecordings: (): Promise<import('../shared/bridge').IncompleteRecording[]> =>
    ipcRenderer.invoke(IPC.recordScanIncomplete),
  repairRecording: (sourcePath: string, destinationPath: string): Promise<{ ok: boolean; error?: string }> =>
    ipcRenderer.invoke(IPC.recordRepair, { sourcePath, destinationPath }),

  /** Named session / preset APIs — each preset is its own JSON file. */
  listPresets: (): Promise<PresetInfo[]> => ipcRenderer.invoke(IPC.presetsList),
  loadPreset: (filePath?: string): Promise<PresetLoadResult> =>
    ipcRenderer.invoke(IPC.presetsLoad, filePath),
  savePreset: (request: PresetSaveRequest): Promise<OutputResult & { name?: string }> =>
    ipcRenderer.invoke(IPC.presetsSave, request),
  getLastPreset: (): Promise<{ name: string; path: string } | null> =>
    ipcRenderer.invoke(IPC.presetsLast),
  setLastPreset: (name: string, path: string): Promise<OutputResult> =>
    ipcRenderer.invoke(IPC.presetsSetLast, { name, path }),

  revealInFolder: (path: string): Promise<void> => ipcRenderer.invoke(IPC.revealInFolder, path),

  fullscreenListDisplays: (): Promise<import('@shared/types').FullscreenDisplay[]> =>
    ipcRenderer.invoke(IPC.fullscreenListDisplays),
  fullscreenOpen: (options: {
    displayId?: number | null
    source?: import('@shared/types').FullscreenSource
  }): Promise<{ ok: boolean; displayId: number; error?: string }> =>
    ipcRenderer.invoke(IPC.fullscreenOpen, options),
  fullscreenClose: (): Promise<{ ok: boolean }> => ipcRenderer.invoke(IPC.fullscreenClose),
  fullscreenStatus: (): Promise<{ active: boolean; displayId: number | null }> =>
    ipcRenderer.invoke(IPC.fullscreenStatus),
  onFullscreenDidClose: (callback: () => void): (() => void) => {
    const handler = (): void => callback()
    ipcRenderer.on('fullscreen:did-close', handler)
    return () => ipcRenderer.removeListener('fullscreen:did-close', handler)
  },
  onFullscreenSourceChange: (
    callback: (source: import('@shared/types').FullscreenSource) => void
  ): (() => void) => {
    const handler = (_event: Electron.IpcRendererEvent, source: import('@shared/types').FullscreenSource): void =>
      callback(source)
    ipcRenderer.on('fullscreen:source-change', handler)
    return () => ipcRenderer.removeListener('fullscreen:source-change', handler)
  },

  getWebControllerStatus: (): Promise<import('@shared/bridge').WebControllerStatus> =>
    ipcRenderer.invoke(IPC.webStatus),
  toggleWebController: (
    enabled?: boolean,
    port?: number
  ): Promise<import('@shared/bridge').WebControllerStatus> =>
    ipcRenderer.invoke(IPC.webToggle, enabled, port),
  syncWebController: (state: unknown): Promise<void> =>
    ipcRenderer.invoke(IPC.webSync, state),
  onWebControllerAction: (callback: (data: { action: string; [key: string]: unknown }) => void): (() => void) => {
    const handler = (_event: Electron.IpcRendererEvent, data: { action: string; [key: string]: unknown }): void =>
      callback(data)
    ipcRenderer.on('web:action', handler)
    return () => ipcRenderer.removeListener('web:action', handler)
  },
  onOutputEnded: (callback: (data: import('@shared/bridge').OutputEndedEvent) => void): (() => void) => {
    const handler = (_event: Electron.IpcRendererEvent, data: import('@shared/bridge').OutputEndedEvent): void =>
      callback(data)
    ipcRenderer.on(IPC.outputEnded, handler)
    return () => ipcRenderer.removeListener(IPC.outputEnded, handler)
  },
  onDiskWarning: (callback: (info: import('@shared/bridge').DiskSpaceInfo) => void): (() => void) => {
    const handler = (_event: Electron.IpcRendererEvent, info: import('@shared/bridge').DiskSpaceInfo): void =>
      callback(info)
    ipcRenderer.on(IPC.outputDiskWarning, handler)
    return () => ipcRenderer.removeListener(IPC.outputDiskWarning, handler)
  },
  onDiskEmergency: (callback: (info: import('@shared/bridge').DiskSpaceInfo) => void): (() => void) => {
    const handler = (_event: Electron.IpcRendererEvent, info: import('@shared/bridge').DiskSpaceInfo): void =>
      callback(info)
    ipcRenderer.on(IPC.outputDiskEmergency, handler)
    return () => ipcRenderer.removeListener(IPC.outputDiskEmergency, handler)
  },
  // Listener for generic error notifications from the main process
  onError: (callback: (error: { title: string; message: string }) => void): (() => void) => {
    const handler = (_event: Electron.IpcRendererEvent, data: { title: string; message: string }) =>
      callback(data)
    ipcRenderer.on('openmix-error', handler)
    return () => ipcRenderer.removeListener('openmix-error', handler)
  },

  discoverNdiSources: (): Promise<import('@shared/bridge').NdiSourceSummary[]> =>
    ipcRenderer.invoke(IPC.ndiDiscover),
  startNdiStream: (sourceName: string, ip?: string, port?: number): Promise<{ ok: boolean; streamUrl?: string; error?: string }> =>
    ipcRenderer.invoke(IPC.ndiStartStream, { sourceName, ip, port }),
  stopNdiStream: (sourceName: string): Promise<{ ok: boolean }> =>
    ipcRenderer.invoke(IPC.ndiStopStream, { sourceName }),

  ptzDrive: (options: { cameraIp: string; direction: any; panSpeed?: number; tiltSpeed?: number; port?: number }): Promise<boolean> =>
    ipcRenderer.invoke(IPC.ptzDrive, options),
  ptzZoom: (options: { cameraIp: string; zoom: 'in' | 'out' | 'stop'; speed?: number; port?: number }): Promise<boolean> =>
    ipcRenderer.invoke(IPC.ptzZoom, options),
  ptzFocus: (options: { cameraIp: string; focus: 'near' | 'far' | 'auto' | 'stop'; port?: number }): Promise<boolean> =>
    ipcRenderer.invoke(IPC.ptzFocus, options),
  ptzRecallPreset: (options: { cameraIp: string; presetNumber: number; port?: number }): Promise<boolean> =>
    ipcRenderer.invoke(IPC.ptzRecallPreset, options),
  ptzSavePreset: (options: { cameraIp: string; presetNumber: number; port?: number }): Promise<boolean> =>
    ipcRenderer.invoke(IPC.ptzSavePreset, options),

  bibleLoad: (translation: string): Promise<{ ok: boolean; translation: string; books?: any[]; error?: string }> =>
    ipcRenderer.invoke(IPC.bibleLoad, translation),
  bibleGetVerse: (query: { book: string; chapter: number; verse: number; translation?: string }): Promise<{ ok: boolean; text?: string; error?: string }> =>
    ipcRenderer.invoke(IPC.bibleGetVerse, query),
  bibleSearch: (query: { search: string; translation?: string; limit?: number }): Promise<{ ok: boolean; results: any[]; error?: string }> =>
    ipcRenderer.invoke(IPC.bibleSearch, query),
  bibleGetApiKey: (): Promise<string | null> =>
    ipcRenderer.invoke(IPC.bibleGetApiKey),
  bibleSetApiKey: (apiKey: string): Promise<boolean> =>
    ipcRenderer.invoke(IPC.bibleSetApiKey, apiKey),
  bibleListRemote: (language?: string): Promise<any[]> =>
    ipcRenderer.invoke(IPC.bibleListRemote, language),
  bibleFetchRemote: (bibleId: string, verseId: string): Promise<any> =>
    ipcRenderer.invoke(IPC.bibleFetchRemote, bibleId, verseId),
  bibleImportFile: (filePath: string): Promise<{ ok: boolean; booksCount?: number; versesCount?: number; error?: string }> =>
    ipcRenderer.invoke(IPC.bibleImportFile, filePath),

  onRequestClose: (callback: () => void): (() => void) => {
    const handler = (): void => callback()
    ipcRenderer.on(IPC.requestClose, handler)
    return () => ipcRenderer.removeListener(IPC.requestClose, handler)
  },
  confirmClose: (): Promise<void> => ipcRenderer.invoke(IPC.confirmClose)
}

export type OpenMixApi = typeof api

contextBridge.exposeInMainWorld('openmix', api)

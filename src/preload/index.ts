import { contextBridge, ipcRenderer } from 'electron'
import {
  IPC,
  type AppInfo,
  type AppPaths,
  type DeviceListing,
  type EncoderInfo,
  type OutputResult,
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

  readTextFile: (filePath: string): Promise<string | null> =>
    ipcRenderer.invoke(IPC.readTextFile, filePath),

  detectEncoders: (): Promise<EncoderInfo> => ipcRenderer.invoke(IPC.detectEncoders),

  recordStart: (request: StartRecordRequest): Promise<OutputResult> =>
    ipcRenderer.invoke(IPC.recordStart, request),
  recordChunk: (chunk: Uint8Array, slotId?: 'master' | 'clean' | 'multicorder'): Promise<void> =>
    ipcRenderer.invoke(IPC.recordChunk, chunk, slotId),
  recordStop: (slotId?: 'master' | 'clean' | 'multicorder'): Promise<OutputResult> =>
    ipcRenderer.invoke(IPC.recordStop, slotId),
  recordStatus: (slotId?: 'master' | 'clean' | 'multicorder'): Promise<ProcessStatus> =>
    ipcRenderer.invoke(IPC.recordStatus, slotId),

  streamStart: (request: StartStreamRequest): Promise<OutputResult> =>
    ipcRenderer.invoke(IPC.streamStart, request),
  streamChunk: (chunk: Uint8Array, channelId?: number): Promise<void> =>
    ipcRenderer.invoke(IPC.streamChunk, chunk, channelId),
  streamStop: (channelId?: number): Promise<OutputResult> =>
    ipcRenderer.invoke(IPC.streamStop, channelId),
  streamStatus: (channelId?: number): Promise<ProcessStatus> =>
    ipcRenderer.invoke(IPC.streamStatus, channelId),

  saveSnapshot: (request: SnapshotRequest): Promise<OutputResult> =>
    ipcRenderer.invoke(IPC.snapshot, request),

  loadProject: (): Promise<{ project: ProjectState | null; repairs: string[] }> =>
    ipcRenderer.invoke(IPC.projectLoad),
  saveProject: (project: ProjectState): Promise<OutputResult> =>
    ipcRenderer.invoke(IPC.projectSave, project),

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

  discoverNdiSources: (): Promise<import('@shared/bridge').NdiSourceSummary[]> =>
    ipcRenderer.invoke(IPC.ndiDiscover),
  startNdiStream: (sourceName: string, ip?: string, port?: number): Promise<{ ok: boolean; streamUrl?: string; error?: string }> =>
    ipcRenderer.invoke(IPC.ndiStartStream, { sourceName, ip, port }),
  stopNdiStream: (sourceName: string): Promise<{ ok: boolean }> =>
    ipcRenderer.invoke(IPC.ndiStopStream, { sourceName }),

  bibleLoad: (translation: string): Promise<{ ok: boolean; translation: string; books?: any[]; error?: string }> =>
    ipcRenderer.invoke(IPC.bibleLoad, translation),
  bibleGetVerse: (query: { book: string; chapter: number; verse: number; translation?: string }): Promise<{ ok: boolean; text?: string; error?: string }> =>
    ipcRenderer.invoke(IPC.bibleGetVerse, query),
  bibleSearch: (query: { search: string; translation?: string; limit?: number }): Promise<{ ok: boolean; results: any[]; error?: string }> =>
    ipcRenderer.invoke(IPC.bibleSearch, query)
}

export type OpenMixApi = typeof api

contextBridge.exposeInMainWorld('openmix', api)

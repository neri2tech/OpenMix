import type { ProjectState, EncoderInfo } from '@shared/types'
import type { AppInfo, AppPaths, DeviceListing, ProbeResult, OutputResult, ProcessStatus } from '@shared/bridge'

export function ensureMockBridge(): void {
  if (typeof window === 'undefined') return
  if (window.openmix) return

  const PROJECT_STORAGE_KEY = 'openmix_browser_project_state'

  const mockApi = {
    getAppInfo: async (): Promise<AppInfo> => ({
      appVersion: '0.1.0',
      buildTime: null,
      electron: 'browser',
      chrome: navigator.userAgent,
      node: 'n/a',
      platform: navigator.platform
    }),

    getAppPaths: async (): Promise<AppPaths> => ({
      userData: '/openmix',
      recordings: '/openmix/recordings',
      snapshots: '/openmix/snapshots',
      projectFile: '/openmix/project.json',
      presetsDir: '/openmix/Presets',
      lastSessionFile: '/openmix/Presets/.last-session.json'
    }),

    listDevices: async (): Promise<DeviceListing> => {
      try {
        const devices = await navigator.mediaDevices.enumerateDevices()
        return {
          cameras: devices
            .filter((d) => d.kind === 'videoinput')
            .map((d) => ({ deviceId: d.deviceId, label: d.label || 'Webcam', kind: 'videoinput' as const })),
          microphones: devices
            .filter((d) => d.kind === 'audioinput')
            .map((d) => ({ deviceId: d.deviceId, label: d.label || 'Microphone', kind: 'audioinput' as const })),
          screens: []
        }
      } catch {
        return { cameras: [], microphones: [], screens: [] }
      }
    },
    // Returns a sample list of window/desktop sources so the vMix-style picker
    // has something to render in test environments where Electron's
    // desktopCapturer is unavailable.
    getDesktopMock: async (): Promise<DeviceListing['screens']> => [
      { id: 'screen:0:0', name: 'Display 1', thumbnailDataUrl: '', width: 0, height: 0, kind: 'screen' },
      { id: 'window:1:1', name: 'vMix', thumbnailDataUrl: '', width: 0, height: 0, kind: 'window' },
      { id: 'window:2:2', name: 'vMix 2', thumbnailDataUrl: '', width: 0, height: 0, kind: 'window' },
      { id: 'window:3:3', name: 'Antigravity', thumbnailDataUrl: '', width: 0, height: 0, kind: 'window' },
      { id: 'window:4:4', name: 'CapCut', thumbnailDataUrl: '', width: 0, height: 0, kind: 'window' },
      { id: 'window:5:5', name: 'Google Chrome', thumbnailDataUrl: '', width: 0, height: 0, kind: 'window' },
      { id: 'window:6:6', name: 'Windows Terminal', thumbnailDataUrl: '', width: 0, height: 0, kind: 'window' },
      { id: 'window:7:7', name: 'VLC media player', thumbnailDataUrl: '', width: 0, height: 0, kind: 'window' }
    ],

    pickFile: async (): Promise<string | null> => null,
    pickSaveFile: async (): Promise<string | null> => null,
    pickDirectory: async (): Promise<string | null> => null,

    probeMedia: async (): Promise<ProbeResult> => ({
      width: 1920,
      height: 1080,
      durationSeconds: 60
    }),

    setRecordingsDir: async (): Promise<OutputResult> => ({ ok: true }),

    // Browser-only development has no main process to convert anything, so files
    // are handed straight to the element and play whenever the browser can.
    prepareMedia: async (
      request: import('@shared/bridge').PrepareMediaRequest
    ): Promise<import('@shared/bridge').MediaPrepareResult> => ({
      ok: true,
      preparation: {
        mediaId: 'mock-media',
        url: `file://${request.filePath.replace(/\\/g, '/')}`,
        mode: 'direct' as const,
        converted: false,
        conversionRequired: false,
        probe: {
          containers: ['mp4'],
          streams: [
            {
              index: 0,
              kind: 'video' as const,
              codec: 'h264',
              attachedPicture: false,
              interlaced: false,
              isDefault: true
            }
          ]
        },
        hasVideo: true,
        hasAudio: true,
        servedPath: request.filePath
      }
    }),

    waitForMedia: async (): Promise<import('@shared/bridge').MediaWaitResult> => ({ ok: true }),
    releaseMedia: async (): Promise<void> => undefined,
    onMediaProgress: (): (() => void) => () => undefined,

    detectEncoders: async (): Promise<EncoderInfo> => ({
      ffmpegPath: null,
      available: ['libx264', 'aac'],
      preferred: 'libx264',
      hardware: false,
      version: null
    }),

    recordStart: async (): Promise<OutputResult> => ({ ok: true, path: 'recording.webm' }),
    recordChunk: async (): Promise<void> => undefined,
    recordStop: async (): Promise<OutputResult> => ({ ok: true, path: 'recording.webm' }),
    recordStatus: async (): Promise<ProcessStatus> => ({ state: 'idle', log: [] }),

    streamStart: async (): Promise<OutputResult> => ({ ok: true }),
    streamStartMulti: async (): Promise<OutputResult> => ({ ok: true }),
    streamChunk: async (): Promise<void> => undefined,
    streamStop: async (): Promise<OutputResult> => ({ ok: true }),
    streamStopAll: async (): Promise<OutputResult> => ({ ok: true }),
    streamStatus: async (): Promise<ProcessStatus> => ({ state: 'idle', log: [] }),
    streamAllStatus: async (): Promise<never[]> => [],
    estimateStreamingBandwidth: async () => ({
      totalVideoBitrateKbps: 0,
      totalAudioBitrateKbps: 0,
      totalBitrateKbps: 0,
      totalBitrateMbps: 0,
      recommendedUploadMbps: 0,
      status: 'safe' as const
    }),

    saveSnapshot: async (): Promise<OutputResult> => ({ ok: true, path: 'snapshot.png' }),

    loadProject: async (): Promise<{ project: ProjectState | null; repairs: string[] }> => {
      try {
        const raw = localStorage.getItem(PROJECT_STORAGE_KEY)
        if (raw) {
          const parsed = JSON.parse(raw)
          return { project: parsed as ProjectState, repairs: [] }
        }
      } catch {
        // ignore
      }
      return { project: null, repairs: [] }
    },

    saveProject: async (project: ProjectState): Promise<OutputResult> => {
      try {
        localStorage.setItem(PROJECT_STORAGE_KEY, JSON.stringify(project))
        return { ok: true }
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : String(err) }
      }
    },

    revealInFolder: async (): Promise<void> => undefined,

    fullscreenListDisplays: async (): Promise<import('@shared/types').FullscreenDisplay[]> => [
      { id: 1, name: 'Primary Display (1920x1080)', bounds: { x: 0, y: 0, width: 1920, height: 1080 }, primary: true },
      { id: 2, name: 'External Screen / Projector (1920x1080)', bounds: { x: 1920, y: 0, width: 1920, height: 1080 }, primary: false }
    ],

    fullscreenOpen: async (options: { displayId?: number | null; source?: import('@shared/types').FullscreenSource }): Promise<{ ok: boolean; displayId: number }> => {
      return { ok: true, displayId: options.displayId ?? 2 }
    },

    fullscreenClose: async (): Promise<{ ok: boolean }> => ({ ok: true }),
    fullscreenStatus: async (): Promise<{ active: boolean; displayId: number | null }> => ({
      active: false,
      displayId: null
    }),
    onFullscreenDidClose: (): (() => void) => () => undefined,
    onFullscreenSourceChange: (): (() => void) => () => undefined,

    getWebControllerStatus: async (): Promise<import('@shared/bridge').WebControllerStatus> => ({
      enabled: true,
      port: 8088,
      addresses: ['http://localhost:8088'],
      url: 'http://localhost:8088'
    }),

    toggleWebController: async (): Promise<import('@shared/bridge').WebControllerStatus> => ({
      enabled: true,
      port: 8088,
      addresses: ['http://localhost:8088'],
      url: 'http://localhost:8088'
    }),

    syncWebController: async (): Promise<void> => undefined,

    onWebControllerAction: (): (() => void) => () => undefined,
    onOutputEnded: (): (() => void) => () => undefined,

    discoverNdiSources: async (): Promise<import('@shared/bridge').NdiSourceSummary[]> => [
      { name: 'BIRDDOG-P200 (CAM-1)', ip: '192.168.1.120', port: 5961 },
      { name: 'NEWTEK-TRICASTER (PROGRAM)', ip: '192.168.1.50', port: 5961 },
      { name: 'OBS-STUDIO-OUTPUT (NDI)', ip: '192.168.1.105', port: 5961 },
      { name: 'IPHONE-NDI-CAMERA (FRONT)', ip: '192.168.1.88', port: 5961 }
    ],

    startNdiStream: async (sourceName: string, ip?: string, port?: number): Promise<{ ok: boolean; streamUrl?: string }> => ({
      ok: true,
      streamUrl: `ndi://${ip ?? '127.0.0.1'}:${port ?? 5961}/${encodeURIComponent(sourceName)}`
    }),

    stopNdiStream: async (): Promise<{ ok: boolean }> => ({ ok: true }),

    onRequestClose: (_callback: () => void): (() => void) => () => undefined,
    confirmClose: async (): Promise<void> => {
      console.log('[MockBridge] confirmClose invoked')
    }
  }

  window.openmix = mockApi as unknown as Window['openmix']
}

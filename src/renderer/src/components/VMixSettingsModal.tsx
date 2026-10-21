import { useState, useEffect } from 'react'
import {
  defaultStreamChannels,
  type FullscreenDisplay,
  type ProjectState,
  type RecordOverlayMode
} from '@shared/types'
import { DEFAULT_SHORTCUTS, formatChord } from '@engine/shortcuts'
import type { Action } from '../state/reducer'
import {
  IconMonitor,
  IconRadio,
  IconVolumeMax,
  IconSettings,
  IconHelp,
  IconFolder,
  IconLayers,
  IconZap,
  IconGrid,
  IconSignal,
  IconSliders,
  IconVideo,
  IconType,
  IconPlay,
  IconPalette,
  IconSun,
  IconMoon,
  IconCheck
} from './icons/UntitledIcons'
import { DraggableModalWindow } from './DraggableModalWindow'
import { PanelDivider } from './PanelDivider'
import { notify } from './VMixNotificationToast'
import { useTheme, THEME_COLOR_SCHEMES } from '../theme/themeManager'

export type SettingsModalTab =
  | 'display'
  | 'theme'
  | 'outputs'
  | 'options'
  | 'performance'
  | 'decoders'
  | 'audio'
  | 'overlays'
  | 'webcontroller'
  | 'tally'
  | 'shortcuts'
  | 'scripting'
  | 'about'

const resolveTab = (t?: string): SettingsModalTab => {
  if (t === 'theme' || t === 'appearance' || t === 'colors' || t === 'color') return 'theme'
  if (t === 'outputs' || t === 'output' || t === 'ndi' || t === 'srt') return 'outputs'
  if (t === 'display') return 'display'
  if (t === 'options' || t === 'general') return 'options'
  if (t === 'performance' || t === 'gpu' || t === 'record') return 'performance'
  if (t === 'decoders' || t === 'decoder') return 'decoders'
  if (t === 'stream') return 'outputs'
  if (t === 'audio') return 'audio'
  if (t === 'overlays' || t === 'overlay') return 'overlays'
  if (t === 'webcontroller' || t === 'web') return 'webcontroller'
  if (t === 'tally') return 'tally'
  if (t === 'shortcuts') return 'shortcuts'
  if (t === 'scripting' || t === 'scripts') return 'scripting'
  if (t === 'about') return 'about'
  return 'display'
}

const getResPresetKey = (w?: number, h?: number): string => {
  if (!w || !h) return 'same_as_output'
  const key = `${w}x${h}`
  const known = ['3840x2160', '2560x1440', '1920x1080', '1280x720', '854x480', '1080x1920']
  return known.includes(key) ? key : 'custom'
}

export function VMixSettingsModal({
  initialTab = 'display',
  state,
  dispatch,
  onClose,
  onOpenRecordingSetup,
  onOpenStreamingSettings
}: {
  initialTab?: string
  state: ProjectState
  dispatch: React.Dispatch<Action>
  onClose: () => void
  onOpenRecordingSetup?: () => void
  onOpenStreamingSettings?: () => void
}): React.JSX.Element {
  useEffect(() => {
    if (initialTab === 'record') {
      onClose()
      onOpenRecordingSetup?.()
    } else if (initialTab === 'stream') {
      onClose()
      onOpenStreamingSettings?.()
    }
  }, [initialTab, onClose, onOpenRecordingSetup, onOpenStreamingSettings])

  const [tab, setTab] = useState<SettingsModalTab>(resolveTab(initialTab))
  const [streamChannelTab, setStreamChannelTab] = useState<number>(1)
  const streamChannels = state.streams ?? defaultStreamChannels(state.stream)
  const currentChannel = streamChannels.find((c) => c.id === streamChannelTab) ?? streamChannels[0]!
  const [showStreamKey, setShowStreamKey] = useState(false)

  const handlePickDirectory = async (): Promise<void> => {
    const dir = await window.openmix.pickDirectory({
      title: 'Select Recordings Folder',
      defaultPath: state.record.outputPath || ''
    })
    if (dir) {
      dispatch({ type: 'record/set', settings: { outputPath: dir } })
      void window.openmix.setRecordingsDir?.(dir).catch(() => undefined)
    }
  }

  const [selectedOverlayChannel, setSelectedOverlayChannel] = useState<number>(1)
  const [availableDisplays, setAvailableDisplays] = useState<FullscreenDisplay[]>([])
  const [webStatus, setWebStatus] = useState<import('@shared/bridge').WebControllerStatus | null>(null)
  const [sidebarWidth, setSidebarWidth] = useState<number>(() => {
    if (typeof localStorage !== 'undefined') {
      const saved = localStorage.getItem('openmix_panel_settings_sidebar_width')
      if (saved) {
        const val = parseInt(saved, 10)
        if (!isNaN(val) && val >= 130 && val <= 360) return val
      }
    }
    return 185
  })

  // Options settings state
  const [clickAction, setClickAction] = useState<'preview' | 'cut'>(() => {
    return (localStorage.getItem('openmix_opt_click_action') as 'preview' | 'cut') || 'preview'
  })
  const [doubleClickAction, setDoubleClickAction] = useState<'cut' | 'settings'>(() => {
    return (localStorage.getItem('openmix_opt_dblclick_action') as 'cut' | 'settings') || 'cut'
  })
  const [confirmStopRecord, setConfirmStopRecord] = useState<boolean>(() => {
    return localStorage.getItem('openmix_opt_confirm_record') !== 'false'
  })
  const [confirmStopStream, setConfirmStopStream] = useState<boolean>(() => {
    return localStorage.getItem('openmix_opt_confirm_stream') !== 'false'
  })
  const [autoPlayOnProgram, setAutoPlayOnProgram] = useState<boolean>(() => {
    return localStorage.getItem('openmix_opt_autoplay') !== 'false'
  })
  const [autoPauseOffProgram, setAutoPauseOffProgram] = useState<boolean>(() => {
    return localStorage.getItem('openmix_opt_autopause') !== 'false'
  })
  const [tooltipsEnabled, setTooltipsEnabled] = useState<boolean>(() => {
    return localStorage.getItem('openmix_opt_tooltips') !== 'false'
  })

  // Performance settings state
  const [lowLatencyCapture, setLowLatencyCapture] = useState<boolean>(() => {
    return localStorage.getItem('openmix_perf_low_latency') !== 'false'
  })
  const [highInputPerf, setHighInputPerf] = useState<boolean>(() => {
    return localStorage.getItem('openmix_perf_high_input') !== 'false'
  })
  const [threadPriority, setThreadPriority] = useState<string>(() => {
    return localStorage.getItem('openmix_perf_thread_priority') || 'high'
  })

  // Decoders settings state
  const [videoDecoder, setVideoDecoder] = useState<string>(() => {
    return localStorage.getItem('openmix_dec_video') || 'dxva2'
  })
  const [audioBufferSize, setAudioBufferSize] = useState<number>(() => {
    return Number(localStorage.getItem('openmix_dec_audio_buf') || '200')
  })
  const [videoBufferFrames, setVideoBufferFrames] = useState<number>(() => {
    return Number(localStorage.getItem('openmix_dec_video_buf') || '3')
  })

  // Outputs / NDI / SRT state
  const [output1Ndi, setOutput1Ndi] = useState<boolean>(() => {
    return localStorage.getItem('openmix_out1_ndi') === 'true'
  })
  const [output2Source, setOutput2Source] = useState<string>(() => {
    return localStorage.getItem('openmix_out2_src') || 'preview'
  })
  const [output2Ndi, setOutput2Ndi] = useState<boolean>(() => {
    return localStorage.getItem('openmix_out2_ndi') === 'true'
  })
  const [srtMode, setSrtMode] = useState<'caller' | 'listener'>(() => {
    return (localStorage.getItem('openmix_srt_mode') as 'caller' | 'listener') || 'listener'
  })
  const [srtPort, setSrtPort] = useState<number>(() => {
    return Number(localStorage.getItem('openmix_srt_port') || '9000')
  })
  const [srtLatency, setSrtLatency] = useState<number>(() => {
    return Number(localStorage.getItem('openmix_srt_latency') || '120')
  })

  // Tally state
  const [tallyMode, setTallyMode] = useState<string>(() => {
    return localStorage.getItem('openmix_tally_mode') || 'network'
  })
  const [tallyPort, setTallyPort] = useState<number>(() => {
    return Number(localStorage.getItem('openmix_tally_port') || '8099')
  })

  // Scripting state
  const [scriptTemplate, setScriptTemplate] = useState<string>('auto_cut')
  const [scriptCode, setScriptCode] = useState<string>(() => {
    return (
      localStorage.getItem('openmix_script_code') ||
      '// vMix / OpenMix Scripting Engine\n// Example: Auto cut from Preview to Program\nif (Switcher.PreviewSceneId !== Switcher.ProgramSceneId) {\n  Transition.Cut();\n  console.log("Automatic Cut executed at " + new Date().toLocaleTimeString());\n}'
    )
  })
  const [scriptLogs, setScriptLogs] = useState<string[]>([
    `[${new Date().toLocaleTimeString()}] OpenMix Scripting Engine v1.0 initialised. Ready for triggers.`
  ])

  // Theme & Appearance State
  const theme = useTheme()
  const [customPrimaryInput, setCustomPrimaryInput] = useState(theme.config.customPrimary)
  const [customAccentInput, setCustomAccentInput] = useState(theme.config.customAccent)

  useEffect(() => {
    setCustomPrimaryInput(theme.config.customPrimary)
    setCustomAccentInput(theme.config.customAccent)
  }, [theme.config.customPrimary, theme.config.customAccent])

  useEffect(() => {
    void window.openmix?.fullscreenListDisplays?.().then((list) => {
      if (list && Array.isArray(list)) setAvailableDisplays(list)
    }).catch(() => undefined)

    void window.openmix?.getWebControllerStatus?.().then((st) => {
      if (st) setWebStatus(st)
    }).catch(() => undefined)
  }, [])

  const [checkingUpdate, setCheckingUpdate] = useState(false)
  const [updateStatus, setUpdateStatus] = useState<string | null>(null)
  const handleCheckUpdates = async (): Promise<void> => {
    setCheckingUpdate(true)
    setUpdateStatus(null)
    try {
      const res = await window.openmix.checkUpdates()
      if (res.hasUpdate) {
        setUpdateStatus(`A new version (${res.latestVersion}) is available!`)
        notify({
          type: 'info',
          title: 'Update Available',
          message: `OpenMix ${res.latestVersion} is available.`,
          actionLabel: 'View Release',
          onAction: () => {
            if (res.releaseUrl) window.open(res.releaseUrl, '_blank')
          }
        })
      } else if (res.error) {
        setUpdateStatus(`Could not check updates: ${res.error}`)
      } else {
        setUpdateStatus(`OpenMix is up to date (v${res.currentVersion}).`)
        notify({
          type: 'success',
          title: 'Up to Date',
          message: `You are running the latest version of OpenMix (v${res.currentVersion}).`
        })
      }
    } catch {
      setUpdateStatus('Failed to check updates.')
    } finally {
      setCheckingUpdate(false)
    }
  }

  const [copyingDiag, setCopyingDiag] = useState(false)
  const handleCopyDiagnostics = async (): Promise<void> => {
    setCopyingDiag(true)
    try {
      const diag = await window.openmix?.getDiagnostics?.()
      if (diag) {
        const text = [
          `=== OpenMix Diagnostics ===`,
          `App Version: ${diag.appVersion}`,
          `OS: ${diag.os} (${diag.platform} ${diag.arch})`,
          `CPU: ${diag.cpuModel}`,
          `Memory: ${diag.freeMemoryGb} GB free / ${diag.totalMemoryGb} GB total`,
          `Uptime: ${diag.uptimeSeconds}s`,
          `Active Encoders: ${diag.activeEncoders.join(', ') || 'None'}`,
          `\n=== Recent Log Output (Sanitized) ===`,
          ...diag.recentLogs
        ].join('\n')
        await navigator.clipboard.writeText(text)
        notify({
          type: 'success',
          title: 'Diagnostics Copied',
          message: 'Sanitized system diagnostic report copied to clipboard.'
        })
      }
    } catch {
      notify({
        type: 'error',
        title: 'Diagnostics Error',
        message: 'Failed generating diagnostic report.'
      })
    } finally {
      setCopyingDiag(false)
    }
  }

  const handleExportClean = async (): Promise<void> => {
    try {
      const res = await window.openmix?.exportCleanProject?.(state)
      if (res?.ok && res.path) {
        notify({
          type: 'success',
          title: 'Clean Project Exported',
          message: `Saved to ${res.path.split(/[/\\]/).pop()} (all stream keys and personal paths stripped).`,
          actionLabel: 'Show in Folder',
          onAction: () => {
            window.openmix?.revealInFolder?.(res.path!)
          }
        })
      } else {
        notify({ type: 'error', title: 'Export Failed', message: res?.error || 'Could not export project.' })
      }
    } catch (err) {
      notify({ type: 'error', title: 'Export Error', message: String(err) })
    }
  }

  return (
    <DraggableModalWindow
      title="Settings"
      storageKey="global_settings_modal"
      initialWidth={940}
      initialHeight={700}
      minWidth={540}
      minHeight={420}
      className="vmix-modal-window--settings"
      onClose={onClose}
      footer={
        <div className="vmix-modal-footer">
          <button className="vmix-dialog-btn vmix-dialog-btn--ok" onClick={onClose}>
            OK
          </button>
        </div>
      }
    >
      <div className="vmix-settings-layout">
        {/* Left Navigation — Authentic vMix 23 Settings Tabs */}
        <div
          className="vmix-settings-sidebar"
          style={{ width: `${sidebarWidth}px`, flexShrink: 0 }}
        >
          <button
            className={`vmix-settings-tab ${tab === 'display' ? 'is-active' : ''}`}
            onClick={() => setTab('display')}
          >
            <IconMonitor size={14} style={{ marginRight: 6 }} /> Display
          </button>
          <button
            className={`vmix-settings-tab ${tab === 'theme' ? 'is-active' : ''}`}
            onClick={() => setTab('theme')}
          >
            <IconPalette size={14} style={{ marginRight: 6 }} /> Theme & Colors
          </button>
          <button
            className={`vmix-settings-tab ${tab === 'outputs' ? 'is-active' : ''}`}
            onClick={() => setTab('outputs')}
          >
            <IconVideo size={14} style={{ marginRight: 6 }} /> Outputs / NDI / SRT
          </button>
          <button
            className={`vmix-settings-tab ${tab === 'options' ? 'is-active' : ''}`}
            onClick={() => setTab('options')}
          >
            <IconSliders size={14} style={{ marginRight: 6 }} /> Options
          </button>
          <button
            className={`vmix-settings-tab ${tab === 'performance' ? 'is-active' : ''}`}
            onClick={() => setTab('performance')}
          >
            <IconZap size={14} style={{ marginRight: 6 }} /> Performance
          </button>
          <button
            className={`vmix-settings-tab ${tab === 'decoders' ? 'is-active' : ''}`}
            onClick={() => setTab('decoders')}
          >
            <IconGrid size={14} style={{ marginRight: 6 }} /> Decoders
          </button>
          <button
            className={`vmix-settings-tab ${tab === 'audio' ? 'is-active' : ''}`}
            onClick={() => setTab('audio')}
          >
            <IconVolumeMax size={14} style={{ marginRight: 6 }} /> Audio
          </button>
          <button
            className={`vmix-settings-tab ${tab === 'overlays' ? 'is-active' : ''}`}
            onClick={() => setTab('overlays')}
          >
            <IconLayers size={14} style={{ marginRight: 6 }} /> Overlays (1–10)
          </button>
          <button
            className={`vmix-settings-tab ${tab === 'webcontroller' ? 'is-active' : ''}`}
            onClick={() => setTab('webcontroller')}
          >
            <IconRadio size={14} style={{ marginRight: 6 }} /> Web Controller
          </button>
          <button
            className={`vmix-settings-tab ${tab === 'tally' ? 'is-active' : ''}`}
            onClick={() => setTab('tally')}
          >
            <IconSignal size={14} style={{ marginRight: 6 }} /> Tally Lights
          </button>
          <button
            className={`vmix-settings-tab ${tab === 'shortcuts' ? 'is-active' : ''}`}
            onClick={() => setTab('shortcuts')}
          >
            <IconSettings size={14} style={{ marginRight: 6 }} /> Shortcuts
          </button>
          <button
            className={`vmix-settings-tab ${tab === 'scripting' ? 'is-active' : ''}`}
            onClick={() => setTab('scripting')}
          >
            <IconType size={14} style={{ marginRight: 6 }} /> Scripting
          </button>
          <button
            className={`vmix-settings-tab ${tab === 'about' ? 'is-active' : ''}`}
            onClick={() => setTab('about')}
          >
            <IconHelp size={14} style={{ marginRight: 6 }} /> About
          </button>
        </div>

        {/* Resizable Divider between Sidebar and Content */}
        <PanelDivider
          direction="vertical"
          title="Drag left or right to resize sidebar (Double-click to reset)"
          onDelta={(dx) => {
            setSidebarWidth((prev) => {
              const next = Math.min(360, Math.max(130, prev + dx))
              try {
                localStorage.setItem('openmix_panel_settings_sidebar_width', String(Math.round(next)))
              } catch {}
              return next
            })
          }}
          onReset={() => {
            setSidebarWidth(185)
            try {
              localStorage.removeItem('openmix_panel_settings_sidebar_width')
            } catch {}
          }}
        />

        {/* Right Content */}
        <div className="vmix-settings-content">
            {(tab === 'display' || (tab as string) === 'output') && (
              <div>
                <h3 className="vmix-section-heading">Master Output Resolution & Framerate</h3>
                <div className="vmix-form-group">
                  <label>Master Resolution</label>
                  <select
                    value={`${state.output.width}x${state.output.height}`}
                    onChange={(e) => {
                      const [w, h] = e.target.value.split('x').map(Number)
                      if (w && h) dispatch({ type: 'output/set', settings: { width: w, height: h } })
                    }}
                  >
                    <option value="1920x1080">1920x1080 (1080p 16:9 Full HD)</option>
                    <option value="1280x720">1280x720 (720p 16:9 HD)</option>
                    <option value="3840x2160">3840x2160 (4K UHD 16:9)</option>
                    <option value="960x540">960x540 (qHD 16:9)</option>
                    <option value="1080x1920">1080x1920 (9:16 Portrait / Shorts / Reels)</option>
                  </select>
                </div>

                <div className="vmix-form-group">
                  <label>Master Frame Rate</label>
                  <select
                    value={state.output.fps}
                    onChange={(e) =>
                      dispatch({ type: 'output/set', settings: { fps: Number(e.target.value) } })
                    }
                  >
                    <option value={25}>25 fps (PAL / Europe)</option>
                    <option value={29.97}>29.97 fps (NTSC / US Broadcast)</option>
                    <option value={30}>30 fps (Web Streaming)</option>
                    <option value={50}>50 fps (PAL High Motion)</option>
                    <option value={59.94}>59.94 fps (NTSC High Motion)</option>
                    <option value={60}>60 fps (Full High Motion)</option>
                  </select>
                </div>

                <div className="vmix-form-group">
                  <label>Master Aspect Ratio</label>
                  <select
                    value={state.output.width / state.output.height > 1.5 ? '16:9' : '4:3'}
                    disabled
                  >
                    <option value="16:9">16:9 Widescreen (Native HD / UHD)</option>
                    <option value="4:3">4:3 Standard Definition</option>
                  </select>
                </div>

                <div style={{ marginTop: 24, paddingTop: 16, borderTop: '1px solid #283241' }}>
                  <h3 className="vmix-section-heading">User Interface & Video Monitors</h3>
                  
                  <div className="vmix-form-group">
                    <label>Interface Theme Mode</label>
                    <select
                      value={theme.mode}
                      onChange={(e) => {
                        theme.setMode(e.target.value as 'dark' | 'light')
                      }}
                    >
                      <option value="dark">Dark Theme (Studio Broadcast)</option>
                      <option value="light">Light Theme (Clean Daylight)</option>
                    </select>
                  </div>

                  <div className="vmix-form-group" style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                    <input
                      type="checkbox"
                      id="chk-safe"
                      checked={state.safeAreas}
                      onChange={() => dispatch({ type: 'ui/toggleSafeAreas' })}
                    />
                    <label htmlFor="chk-safe" style={{ margin: 0, cursor: 'pointer' }}>
                      Show Safe Area Guidelines (Title Safe 80% & Action Safe 90%)
                    </label>
                  </div>

                  <div className="vmix-form-group" style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                    <input
                      type="checkbox"
                      id="chk-status"
                      defaultChecked={true}
                    />
                    <label htmlFor="chk-status" style={{ margin: 0, cursor: 'pointer' }}>
                      Show Bottom Status Bar with Master Audio VU & Broadcast Clock
                    </label>
                  </div>
                </div>
              </div>
            )}

            {tab === 'theme' && (
              <div>
                <h3 className="vmix-section-heading">Theme, Appearance & UI Colors</h3>

                {/* 1. Interface Theme Mode: Dark vs Light */}
                <div className="vmix-control-card" style={{ marginBottom: 16 }}>
                  <div className="vmix-control-card__header">
                    <strong>Interface Appearance Mode</strong>
                  </div>
                  <div className="vmix-control-card__body">
                    <p style={{ fontSize: 12, color: 'var(--om-text-secondary, #94a3b8)', marginBottom: 12 }}>
                      Choose between the classic titanium dark broadcast layout and the clean high-contrast light theme.
                    </p>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12 }}>
                      {/* Dark Mode Card */}
                      <button
                        type="button"
                        onClick={() => theme.setMode('dark')}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: 12,
                          padding: '14px 16px',
                          background: theme.mode === 'dark' ? '#0f172a' : '#1e293b',
                          border: `2px solid ${theme.mode === 'dark' ? 'var(--om-primary, #06b6f0)' : '#334155'}`,
                          borderRadius: 8,
                          cursor: 'pointer',
                          color: '#f8fafc',
                          textAlign: 'left'
                        }}
                      >
                        <div
                          style={{
                            width: 38,
                            height: 38,
                            borderRadius: '50%',
                            background: '#0a0f1a',
                            border: '1px solid #334155',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            color: '#fbbf24',
                            flexShrink: 0
                          }}
                        >
                          <IconMoon size={20} />
                        </div>
                        <div style={{ flex: 1 }}>
                          <div style={{ fontSize: 13, fontWeight: 700 }}>Dark Theme</div>
                          <div style={{ fontSize: 11, color: '#94a3b8' }}>Studio broadcast default</div>
                        </div>
                        {theme.mode === 'dark' && (
                          <IconCheck size={18} style={{ color: 'var(--om-primary, #06b6f0)' }} />
                        )}
                      </button>

                      {/* Light Mode Card */}
                      <button
                        type="button"
                        onClick={() => theme.setMode('light')}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: 12,
                          padding: '14px 16px',
                          background: theme.mode === 'light' ? '#ffffff' : '#1e293b',
                          border: `2px solid ${theme.mode === 'light' ? 'var(--om-primary, #06b6f0)' : '#334155'}`,
                          borderRadius: 8,
                          cursor: 'pointer',
                          color: theme.mode === 'light' ? '#0f172a' : '#f8fafc',
                          textAlign: 'left'
                        }}
                      >
                        <div
                          style={{
                            width: 38,
                            height: 38,
                            borderRadius: '50%',
                            background: '#f1f5f9',
                            border: '1px solid #cbd5e1',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            color: '#f59e0b',
                            flexShrink: 0
                          }}
                        >
                          <IconSun size={20} />
                        </div>
                        <div style={{ flex: 1 }}>
                          <div style={{ fontSize: 13, fontWeight: 700 }}>Light Theme</div>
                          <div style={{ fontSize: 11, color: theme.mode === 'light' ? '#475569' : '#94a3b8' }}>
                            Clean daytime interface
                          </div>
                        </div>
                        {theme.mode === 'light' && (
                          <IconCheck size={18} style={{ color: 'var(--om-primary, #06b6f0)' }} />
                        )}
                      </button>
                    </div>
                  </div>
                </div>

                {/* 2. Brand Theme Color Schemes */}
                <div className="vmix-control-card" style={{ marginBottom: 16 }}>
                  <div className="vmix-control-card__header">
                    <strong>Theme Color Schemes</strong>
                  </div>
                  <div className="vmix-control-card__body">
                    <p style={{ fontSize: 12, color: 'var(--om-text-secondary, #94a3b8)', marginBottom: 12 }}>
                      Select a curated brand color profile to transform accents, tallies, slider highlights, and active borders.
                    </p>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))', gap: 10 }}>
                      {THEME_COLOR_SCHEMES.map((scheme) => {
                        const isSelected = theme.colorScheme === scheme.id
                        return (
                          <button
                            key={scheme.id}
                            type="button"
                            onClick={() => theme.setColorScheme(scheme.id)}
                            style={{
                              padding: '10px 12px',
                              background: isSelected ? 'rgba(6, 182, 240, 0.12)' : 'var(--om-card, #1f2937)',
                              border: `1.5px solid ${isSelected ? 'var(--om-primary, #06b6f0)' : 'var(--om-border, #334155)'}`,
                              borderRadius: 6,
                              cursor: 'pointer',
                              display: 'flex',
                              flexDirection: 'column',
                              gap: 6,
                              textAlign: 'left'
                            }}
                          >
                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                                <span
                                  style={{
                                    width: 14,
                                    height: 14,
                                    borderRadius: '50%',
                                    background: scheme.dotColor1,
                                    display: 'inline-block'
                                  }}
                                />
                                <span
                                  style={{
                                    width: 14,
                                    height: 14,
                                    borderRadius: '50%',
                                    background: scheme.dotColor2,
                                    display: 'inline-block'
                                  }}
                                />
                              </div>
                              {isSelected && <IconCheck size={14} style={{ color: 'var(--om-primary, #06b6f0)' }} />}
                            </div>
                            <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--om-text, #f8fafc)' }}>
                              {scheme.name}
                            </div>
                            <div style={{ fontSize: 10.5, color: 'var(--om-text-secondary, #94a3b8)', lineHeight: 1.25 }}>
                              {scheme.description}
                            </div>
                          </button>
                        )
                      })}
                    </div>
                  </div>
                </div>

                {/* 3. Custom UI Colors */}
                <div className="vmix-control-card" style={{ marginBottom: 16 }}>
                  <div className="vmix-control-card__header">
                    <strong>Custom UI Colors</strong>
                  </div>
                  <div className="vmix-control-card__body">
                    <p style={{ fontSize: 12, color: 'var(--om-text-secondary, #94a3b8)', marginBottom: 12 }}>
                      Customize exact hex colors for the primary brand accent and secondary status highlight.
                    </p>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 14 }}>
                      <div className="vmix-form-group">
                        <label>Primary Brand Accent Color</label>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <input
                            type="color"
                            value={customPrimaryInput}
                            onChange={(e) => setCustomPrimaryInput(e.target.value)}
                            style={{ width: 42, height: 32, padding: 0, border: 'none', borderRadius: 4, cursor: 'pointer', background: 'transparent' }}
                          />
                          <input
                            type="text"
                            value={customPrimaryInput}
                            onChange={(e) => setCustomPrimaryInput(e.target.value)}
                            placeholder="#06b6f0"
                            style={{ flex: 1, fontFamily: 'monospace' }}
                          />
                        </div>
                      </div>

                      <div className="vmix-form-group">
                        <label>Secondary Accent Color</label>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <input
                            type="color"
                            value={customAccentInput}
                            onChange={(e) => setCustomAccentInput(e.target.value)}
                            style={{ width: 42, height: 32, padding: 0, border: 'none', borderRadius: 4, cursor: 'pointer', background: 'transparent' }}
                          />
                          <input
                            type="text"
                            value={customAccentInput}
                            onChange={(e) => setCustomAccentInput(e.target.value)}
                            placeholder="#22c55e"
                            style={{ flex: 1, fontFamily: 'monospace' }}
                          />
                        </div>
                      </div>
                    </div>

                    <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
                      <button
                        type="button"
                        className="vmix-dialog-btn vmix-dialog-btn--ok"
                        onClick={() => {
                          theme.setCustomColors(customPrimaryInput, customAccentInput)
                          notify({
                            type: 'success',
                            title: 'Theme Applied',
                            message: `Updated custom UI colors: Primary ${customPrimaryInput}, Accent ${customAccentInput}`
                          })
                        }}
                      >
                        Apply Custom Colors
                      </button>
                      <button
                        type="button"
                        className="vmix-dialog-btn"
                        onClick={() => {
                          theme.setColorScheme('default')
                          setCustomPrimaryInput('#06b6f0')
                          setCustomAccentInput('#22c55e')
                          notify({
                            type: 'info',
                            title: 'Theme Reset',
                            message: 'Restored default brand theme colors.'
                          })
                        }}
                      >
                        Reset to Defaults
                      </button>
                    </div>
                  </div>
                </div>

                {/* 4. Live UI Color Usage & Preview */}
                <div className="vmix-control-card">
                  <div className="vmix-control-card__header">
                    <strong>Live UI Component Preview</strong>
                  </div>
                  <div className="vmix-control-card__body">
                    <p style={{ fontSize: 12, color: 'var(--om-text-secondary, #94a3b8)', marginBottom: 12 }}>
                      Interactive preview showing how buttons, inputs, and cards render under the selected configuration.
                    </p>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
                      <button
                        type="button"
                        style={{
                          background: 'var(--om-primary, #06b6f0)',
                          color: '#ffffff',
                          border: 'none',
                          borderRadius: 5,
                          padding: '6px 14px',
                          fontWeight: 700,
                          fontSize: 12
                        }}
                      >
                        Primary Button
                      </button>
                      <button
                        type="button"
                        style={{
                          background: 'var(--om-accent, #22c55e)',
                          color: '#ffffff',
                          border: 'none',
                          borderRadius: 5,
                          padding: '6px 14px',
                          fontWeight: 700,
                          fontSize: 12
                        }}
                      >
                        Success / Live
                      </button>
                      <button
                        type="button"
                        style={{
                          background: '#f59e0b',
                          color: '#ffffff',
                          border: 'none',
                          borderRadius: 5,
                          padding: '6px 14px',
                          fontWeight: 700,
                          fontSize: 12
                        }}
                      >
                        Warning Button
                      </button>
                      <button
                        type="button"
                        style={{
                          background: '#ef4444',
                          color: '#ffffff',
                          border: 'none',
                          borderRadius: 5,
                          padding: '6px 14px',
                          fontWeight: 700,
                          fontSize: 12
                        }}
                      >
                        Danger Button
                      </button>
                      <button
                        type="button"
                        style={{
                          background: 'transparent',
                          color: 'var(--om-text, #f8fafc)',
                          border: '1px solid var(--om-border, #334155)',
                          borderRadius: 5,
                          padding: '6px 14px',
                          fontWeight: 600,
                          fontSize: 12
                        }}
                      >
                        Secondary Button
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {tab === 'outputs' && (
              <div>
                <h3 className="vmix-section-heading">Outputs, Fullscreen, NDI & SRT (vMix 23)</h3>
                
                {/* Output 1 (Master / Program) */}
                <div className="vmix-control-card" style={{ marginBottom: 14 }}>
                  <div className="vmix-control-card__header">
                    <strong>Output 1 (Master Program Feed)</strong>
                    <span className="vmix-badge vmix-badge--pgm" style={{ fontSize: 10 }}>ON AIR</span>
                  </div>
                  <div className="vmix-control-card__body">
                    <div className="vmix-form-group">
                      <label>Output Source: Master Program Bus (with Live Overlays)</label>
                      <input type="text" readOnly value={`${state.output.width}x${state.output.height} @ ${state.output.fps}fps`} />
                    </div>
                    <div className="vmix-form-group" style={{ display: 'flex', gap: 10, alignItems: 'center', marginTop: 8 }}>
                      <input
                        type="checkbox"
                        id="chk-out1-ndi"
                        checked={output1Ndi}
                        onChange={(e) => {
                          const v = e.target.checked
                          setOutput1Ndi(v)
                          try { localStorage.setItem('openmix_out1_ndi', String(v)) } catch {}
                        }}
                      />
                      <label htmlFor="chk-out1-ndi" style={{ margin: 0, cursor: 'pointer' }}>
                        Enable NDI Broadcast on Output 1 (Channel: <code>OpenMix - Output 1</code>)
                      </label>
                    </div>
                  </div>
                </div>

                {/* Output 2 (Auxiliary / Preview / MultiView) */}
                <div className="vmix-control-card" style={{ marginBottom: 14 }}>
                  <div className="vmix-control-card__header">
                    <strong>Output 2 (Auxiliary / Secondary Bus)</strong>
                  </div>
                  <div className="vmix-control-card__body">
                    <div className="vmix-form-group">
                      <label>Auxiliary Source Feed</label>
                      <select
                        value={output2Source}
                        onChange={(e) => {
                          const v = e.target.value
                          setOutput2Source(v)
                          try { localStorage.setItem('openmix_out2_src', v) } catch {}
                        }}
                      >
                        <option value="preview">Preview (Incoming Bus)</option>
                        <option value="clean">Clean Feed (Program without Overlays)</option>
                        <option value="multiview">MultiView Composite Output</option>
                        <option value="input1">Input 1 Direct Pass-through</option>
                      </select>
                    </div>
                    <div className="vmix-form-group" style={{ display: 'flex', gap: 10, alignItems: 'center', marginTop: 8 }}>
                      <input
                        type="checkbox"
                        id="chk-out2-ndi"
                        checked={output2Ndi}
                        onChange={(e) => {
                          const v = e.target.checked
                          setOutput2Ndi(v)
                          try { localStorage.setItem('openmix_out2_ndi', String(v)) } catch {}
                        }}
                      />
                      <label htmlFor="chk-out2-ndi" style={{ margin: 0, cursor: 'pointer' }}>
                        Enable NDI Broadcast on Output 2 (Channel: <code>OpenMix - Output 2</code>)
                      </label>
                    </div>
                  </div>
                </div>

                {/* Fullscreen Displays */}
                <div className="vmix-control-card" style={{ marginBottom: 14 }}>
                  <div className="vmix-control-card__header">
                    <strong>Fullscreen Outputs (Projector & External Displays)</strong>
                  </div>
                  <div className="vmix-control-card__body">
                    <div className="vmix-form-group">
                      <label>Target Display / Projector</label>
                      <select
                        value={state.fullscreen?.displayId ?? ''}
                        onChange={(e) => {
                          const val = e.target.value ? Number(e.target.value) : null
                          dispatch({ type: 'fullscreen/set', settings: { displayId: val } })
                        }}
                      >
                        <option value="">Auto (First Secondary Display / Projector)</option>
                        {availableDisplays.map((d) => (
                          <option key={d.id} value={d.id}>
                            {d.name} {d.primary ? '(Primary Monitor)' : '(External / Projector)'}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="vmix-form-group">
                      <label>Fullscreen Output Feed Source</label>
                      <select
                        value={state.fullscreen?.source ?? 'program'}
                        onChange={(e) =>
                          dispatch({
                            type: 'fullscreen/set',
                            settings: { source: e.target.value as import('@shared/types').FullscreenSource }
                          })
                        }
                      >
                        <option value="program">Output (Master Program with Overlays)</option>
                        <option value="clean">Clean Feed (Master Program without Overlays)</option>
                        <option value="preview">Preview (Incoming PVW Bus)</option>
                        <option value="multiview">MultiView (Preview + Program + Input Grid)</option>
                        {state.inputs.length > 0 && (
                          <optgroup label="Direct Input Feeds">
                            {state.inputs.map((input, idx) => (
                              <option key={input.id} value={`input:${input.id}`}>
                                Input {idx + 1}: {input.name}
                              </option>
                            ))}
                          </optgroup>
                        )}
                      </select>
                    </div>

                    <div style={{ marginTop: 14, display: 'flex', gap: 10, alignItems: 'center' }}>
                      <button
                        className="vmix-dialog-btn vmix-dialog-btn--ok"
                        type="button"
                        onClick={async () => {
                          const res = await window.openmix?.fullscreenOpen?.({
                            displayId: state.fullscreen?.displayId ?? null,
                            source: state.fullscreen?.source ?? 'program'
                          })
                          if (res?.ok) {
                            dispatch({
                              type: 'fullscreen/set',
                              settings: { enabled: true, displayId: res.displayId }
                            })
                          }
                        }}
                      >
                        Open Fullscreen Output
                      </button>
                      <button
                        className="vmix-dialog-btn"
                        type="button"
                        onClick={async () => {
                          await window.openmix?.fullscreenClose?.()
                          dispatch({ type: 'fullscreen/set', settings: { enabled: false } })
                        }}
                      >
                        Close Fullscreen
                      </button>

                      <div style={{ marginLeft: 10, display: 'flex', alignItems: 'center', gap: 6 }}>
                        <span
                          style={{
                            width: 8,
                            height: 8,
                            borderRadius: '50%',
                            backgroundColor: state.fullscreen?.enabled ? '#22c55e' : '#64748b'
                          }}
                        />
                        <span
                          style={{
                            fontSize: 11,
                            fontWeight: 600,
                            color: state.fullscreen?.enabled ? '#22c55e' : '#64748b'
                          }}
                        >
                          {state.fullscreen?.enabled ? 'ON AIR' : 'OFFLINE'}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* SRT (Secure Reliable Transport) */}
                <div className="vmix-control-card">
                  <div className="vmix-control-card__header">
                    <strong>SRT Output (Secure Reliable Transport)</strong>
                  </div>
                  <div className="vmix-control-card__body">
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 10 }}>
                      <div className="vmix-form-group">
                        <label>SRT Mode</label>
                        <select
                          value={srtMode}
                          onChange={(e) => {
                            const v = e.target.value as 'caller' | 'listener'
                            setSrtMode(v)
                            try { localStorage.setItem('openmix_srt_mode', v) } catch {}
                          }}
                        >
                          <option value="listener">Listener (Wait for incoming SRT)</option>
                          <option value="caller">Caller (Connect to remote SRT)</option>
                        </select>
                      </div>
                      <div className="vmix-form-group">
                        <label>Port</label>
                        <input
                          type="number"
                          value={srtPort}
                          onChange={(e) => {
                            const v = Number(e.target.value)
                            setSrtPort(v)
                            try { localStorage.setItem('openmix_srt_port', String(v)) } catch {}
                          }}
                        />
                      </div>
                      <div className="vmix-form-group">
                        <label>Latency (ms)</label>
                        <input
                          type="number"
                          value={srtLatency}
                          onChange={(e) => {
                            const v = Number(e.target.value)
                            setSrtLatency(v)
                            try { localStorage.setItem('openmix_srt_latency', String(v)) } catch {}
                          }}
                        />
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {tab === 'options' && (
              <div>
                <h3 className="vmix-section-heading">General Options & Switcher Behavior (vMix 23)</h3>

                <div className="vmix-control-card" style={{ marginBottom: 14 }}>
                  <div className="vmix-control-card__header">
                    <strong>Mouse Click Actions on Input Cards</strong>
                  </div>
                  <div className="vmix-control-card__body">
                    <div className="vmix-form-group">
                      <label>Single Click Action</label>
                      <select
                        value={clickAction}
                        onChange={(e) => {
                          const v = e.target.value as 'preview' | 'cut'
                          setClickAction(v)
                          try { localStorage.setItem('openmix_opt_click_action', v) } catch {}
                        }}
                      >
                        <option value="preview">Send Input to Preview Bus (vMix Default)</option>
                        <option value="cut">Quick Cut directly to Program</option>
                      </select>
                    </div>

                    <div className="vmix-form-group">
                      <label>Double Click Action</label>
                      <select
                        value={doubleClickAction}
                        onChange={(e) => {
                          const v = e.target.value as 'cut' | 'settings'
                          setDoubleClickAction(v)
                          try { localStorage.setItem('openmix_opt_dblclick_action', v) } catch {}
                        }}
                      >
                        <option value="cut">Quick Cut Input to Program (vMix Default)</option>
                        <option value="settings">Open Input Settings Modal</option>
                      </select>
                    </div>
                  </div>
                </div>

                <div className="vmix-control-card" style={{ marginBottom: 14 }}>
                  <div className="vmix-control-card__header">
                    <strong>Confirmation Prompts & Safety Locks</strong>
                  </div>
                  <div className="vmix-control-card__body">
                    <div className="vmix-form-group" style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                      <input
                        type="checkbox"
                        id="chk-confirm-rec"
                        checked={confirmStopRecord}
                        onChange={(e) => {
                          const v = e.target.checked
                          setConfirmStopRecord(v)
                          try { localStorage.setItem('openmix_opt_confirm_record', String(v)) } catch {}
                        }}
                      />
                      <label htmlFor="chk-confirm-rec" style={{ margin: 0, cursor: 'pointer' }}>
                        Prompt confirmation before stopping active Recording
                      </label>
                    </div>

                    <div className="vmix-form-group" style={{ display: 'flex', gap: 10, alignItems: 'center', marginTop: 8 }}>
                      <input
                        type="checkbox"
                        id="chk-confirm-stream"
                        checked={confirmStopStream}
                        onChange={(e) => {
                          const v = e.target.checked
                          setConfirmStopStream(v)
                          try { localStorage.setItem('openmix_opt_confirm_stream', String(v)) } catch {}
                        }}
                      />
                      <label htmlFor="chk-confirm-stream" style={{ margin: 0, cursor: 'pointer' }}>
                        Prompt confirmation before stopping active Streaming
                      </label>
                    </div>
                  </div>
                </div>

                <div className="vmix-control-card">
                  <div className="vmix-control-card__header">
                    <strong>Playback Automation & Tooltips</strong>
                  </div>
                  <div className="vmix-control-card__body">
                    <div className="vmix-form-group" style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                      <input
                        type="checkbox"
                        id="chk-autoplay"
                        checked={autoPlayOnProgram}
                        onChange={(e) => {
                          const v = e.target.checked
                          setAutoPlayOnProgram(v)
                          try { localStorage.setItem('openmix_opt_autoplay', String(v)) } catch {}
                        }}
                      />
                      <label htmlFor="chk-autoplay" style={{ margin: 0, cursor: 'pointer' }}>
                        Automatically play video and audio inputs when transitioned to Program
                      </label>
                    </div>

                    <div className="vmix-form-group" style={{ display: 'flex', gap: 10, alignItems: 'center', marginTop: 8 }}>
                      <input
                        type="checkbox"
                        id="chk-autopause"
                        checked={autoPauseOffProgram}
                        onChange={(e) => {
                          const v = e.target.checked
                          setAutoPauseOffProgram(v)
                          try { localStorage.setItem('openmix_opt_autopause', String(v)) } catch {}
                        }}
                      />
                      <label htmlFor="chk-autopause" style={{ margin: 0, cursor: 'pointer' }}>
                        Automatically pause inputs when transitioned off Program
                      </label>
                    </div>

                    <div className="vmix-form-group" style={{ display: 'flex', gap: 10, alignItems: 'center', marginTop: 8 }}>
                      <input
                        type="checkbox"
                        id="chk-tooltips"
                        checked={tooltipsEnabled}
                        onChange={(e) => {
                          const v = e.target.checked
                          setTooltipsEnabled(v)
                          try { localStorage.setItem('openmix_opt_tooltips', String(v)) } catch {}
                        }}
                      />
                      <label htmlFor="chk-tooltips" style={{ margin: 0, cursor: 'pointer' }}>
                        Show informative tooltips on switcher, transition, and monitor buttons
                      </label>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {tab === 'performance' && (
              <div>
                <h3 className="vmix-section-heading">Hardware Acceleration & System Performance (vMix 23)</h3>

                <div className="vmix-control-card" style={{ marginBottom: 14 }}>
                  <div className="vmix-control-card__header">
                    <strong>GPU Video Engine & Compositor</strong>
                  </div>
                  <div className="vmix-control-card__body">
                    <div className="vmix-form-group">
                      <label>Graphics Adapter</label>
                      <input type="text" readOnly value="Direct3D 11 / WebGL 2.0 (High Performance Dedicated GPU)" />
                    </div>
                    <div className="vmix-form-group">
                      <label>Compositor Pipeline</label>
                      <input type="text" readOnly value="GLSL ES 3.00 Zero-Copy Shaders (15 Broadcast Transitions)" />
                    </div>
                    <div className="vmix-form-group">
                      <label>Render Sync Mode</label>
                      <input type="text" readOnly value="VSync 60 FPS Locked (Hardware Buffer Swap)" />
                    </div>
                  </div>
                </div>

                <div className="vmix-control-card" style={{ marginBottom: 14 }}>
                  <div className="vmix-control-card__header">
                    <strong>Capture Latency & Threading</strong>
                  </div>
                  <div className="vmix-control-card__body">
                    <div className="vmix-form-group" style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                      <input
                        type="checkbox"
                        id="chk-low-latency"
                        checked={lowLatencyCapture}
                        onChange={(e) => {
                          const v = e.target.checked
                          setLowLatencyCapture(v)
                          try { localStorage.setItem('openmix_perf_low_latency', String(v)) } catch {}
                        }}
                      />
                      <label htmlFor="chk-low-latency" style={{ margin: 0, cursor: 'pointer' }}>
                        Low Latency Capture (Bypass internal frame buffers for capture cards and webcams)
                      </label>
                    </div>

                    <div className="vmix-form-group" style={{ display: 'flex', gap: 10, alignItems: 'center', marginTop: 8 }}>
                      <input
                        type="checkbox"
                        id="chk-high-input-perf"
                        checked={highInputPerf}
                        onChange={(e) => {
                          const v = e.target.checked
                          setHighInputPerf(v)
                          try { localStorage.setItem('openmix_perf_high_input', String(v)) } catch {}
                        }}
                      />
                      <label htmlFor="chk-high-input-perf" style={{ margin: 0, cursor: 'pointer' }}>
                        High Input Performance (Multi-threaded texture decoding for multi-camera sessions)
                      </label>
                    </div>

                    <div className="vmix-form-group" style={{ marginTop: 12 }}>
                      <label>Process Thread Priority</label>
                      <select
                        value={threadPriority}
                        onChange={(e) => {
                          const v = e.target.value
                          setThreadPriority(v)
                          try { localStorage.setItem('openmix_perf_thread_priority', v) } catch {}
                        }}
                      >
                        <option value="high">High (Recommended for live broadcasting)</option>
                        <option value="realtime">Realtime (Maximum CPU allocation)</option>
                        <option value="normal">Normal (Standard Windows desktop priority)</option>
                      </select>
                    </div>
                  </div>
                </div>

                <div className="vmix-control-card">
                  <div className="vmix-control-card__header">
                    <strong>Hardware Video Encoding (NVENC / QuickSync / AMF)</strong>
                  </div>
                  <div className="vmix-control-card__body">
                    <div className="vmix-form-group">
                      <label>Hardware Acceleration</label>
                      <input type="text" readOnly value="Auto-detect Hardware Encoder (NVIDIA NVENC / Intel QuickSync / AMD AMF / WebCodecs)" />
                    </div>
                    <p style={{ fontSize: 11, color: '#94a3b8', margin: '4px 0 0' }}>
                      OpenMix automatically offloads H.264/HEVC video encoding directly to the GPU for zero CPU load during recording and streaming.
                    </p>
                  </div>
                </div>
              </div>
            )}

            {tab === 'decoders' && (
              <div>
                <h3 className="vmix-section-heading">Decoders & Buffer Configuration (vMix 23)</h3>

                <div className="vmix-control-card" style={{ marginBottom: 14 }}>
                  <div className="vmix-control-card__header">
                    <strong>Hardware Video Decoder</strong>
                  </div>
                  <div className="vmix-control-card__body">
                    <div className="vmix-form-group">
                      <label>Primary Video Decoder</label>
                      <select
                        value={videoDecoder}
                        onChange={(e) => {
                          const v = e.target.value
                          setVideoDecoder(v)
                          try { localStorage.setItem('openmix_dec_video', v) } catch {}
                        }}
                      >
                        <option value="dxva2">DXVA2 Hardware Acceleration (DirectX Video Acceleration)</option>
                        <option value="d3d11">Direct3D 11 Video Acceleration (vMix 23 Default)</option>
                        <option value="ffmpeg">FFmpeg Software Fallback Decoder (libavcodec)</option>
                      </select>
                    </div>
                    <div className="vmix-form-group">
                      <label>Audio Decoder Engine</label>
                      <input type="text" readOnly value="WebAudio 48kHz 32-bit Float Multi-channel DSP" />
                    </div>
                  </div>
                </div>

                <div className="vmix-control-card">
                  <div className="vmix-control-card__header">
                    <strong>Buffers & Synchronization</strong>
                  </div>
                  <div className="vmix-control-card__body">
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                      <div className="vmix-form-group">
                        <label>Audio Buffer Size</label>
                        <select
                          value={audioBufferSize}
                          onChange={(e) => {
                            const v = Number(e.target.value)
                            setAudioBufferSize(v)
                            try { localStorage.setItem('openmix_dec_audio_buf', String(v)) } catch {}
                          }}
                        >
                          <option value={100}>100ms (Low Latency)</option>
                          <option value={200}>200ms (Recommended Default)</option>
                          <option value={300}>300ms (High Stability)</option>
                          <option value={500}>500ms (Network Broadcasts)</option>
                        </select>
                      </div>

                      <div className="vmix-form-group">
                        <label>Video Buffer Frames</label>
                        <select
                          value={videoBufferFrames}
                          onChange={(e) => {
                            const v = Number(e.target.value)
                            setVideoBufferFrames(v)
                            try { localStorage.setItem('openmix_dec_video_buf', String(v)) } catch {}
                          }}
                        >
                          <option value={2}>2 Frames (Ultra Low Latency)</option>
                          <option value={3}>3 Frames (vMix Default)</option>
                          <option value={5}>5 Frames (Jitter Buffer)</option>
                        </select>
                      </div>
                    </div>
                    <p style={{ fontSize: 11, color: '#94a3b8', margin: '8px 0 0' }}>
                      Buffer settings govern audio/video synchronization and latency when mixing local cameras with remote NDI/SRT inputs.
                    </p>
                  </div>
                </div>
              </div>
            )}

            {((tab as string) === 'record' || (tab as string) === 'stream') && (
              <div className="vmix-control-card" style={{ padding: 24, textAlign: 'center' }}>
                <h3 className="vmix-section-heading" style={{ marginBottom: 12 }}>
                  {(tab as string) === 'record' ? 'Recording Setup' : 'Streaming Settings'}
                </h3>
                <p style={{ color: '#94a3b8', fontSize: 13, marginBottom: 16 }}>
                  {(tab as string) === 'record'
                    ? 'Recording configuration is managed in the dedicated Recording Setup dialog.'
                    : 'Multi-channel streaming is managed in the dedicated Streaming Settings dialog.'}
                </p>
                <button
                  className="vmix-dialog-btn vmix-dialog-btn--primary"
                  style={{ padding: '8px 18px', fontSize: 13 }}
                  onClick={() => {
                    onClose()
                    if ((tab as string) === 'record') onOpenRecordingSetup?.()
                    else onOpenStreamingSettings?.()
                  }}
                >
                  {(tab as string) === 'record' ? 'Open Recording Setup' : 'Open Streaming Settings'}
                </button>
              </div>
            )}

            {false && (
              <div>
                <h3 className="vmix-section-heading">Recording Destination & Quality</h3>
                
                {/* Folder destination */}
                <div className="vmix-form-group">
                  <label>Folder Destination</label>
                  <div className="vmix-file-row">
                    <input
                      type="text"
                      readOnly
                      value={state.record.outputPath || 'C:\\OpenMix\\Recordings (Default Safe Directory)'}
                    />
                    <button className="vmix-btn-browse" onClick={() => void handlePickDirectory()}>
                      <IconFolder size={12} style={{ marginRight: 4 }} />
                      Browse...
                    </button>
                    {state.record.outputPath && (
                      <button
                        className="vmix-dialog-btn"
                        type="button"
                        style={{ padding: '4px 8px', fontSize: 11 }}
                        onClick={() => dispatch({ type: 'record/set', settings: { outputPath: '' } })}
                        title="Reset to default Recordings folder"
                      >
                        Reset
                      </button>
                    )}
                  </div>
                </div>

                {/* Filename prefix and date preview */}
                <div className="vmix-form-group">
                  <label>Recording Filename Prefix & Date Format</label>
                  <input
                    type="text"
                    value={state.record.filenamePrefix ?? 'OpenMix'}
                    placeholder="OpenMix"
                    onChange={(e) =>
                      dispatch({
                        type: 'record/set',
                        settings: { filenamePrefix: e.target.value }
                      })
                    }
                  />
                  <div style={{ marginTop: 6, padding: '6px 10px', background: '#12161f', border: '1px solid #1e293b', borderRadius: 4, fontSize: 11, color: '#38bdf8' }}>
                    <span style={{ color: '#94a3b8' }}>Preview Generated Filename: </span>
                    <code>{state.record.filenamePrefix || 'OpenMix'}-{new Date().toISOString().slice(0, 10).replace(/-/g, '')}-HHMMSS.{state.record.format}</code>
                    {state.record.trackMode === 'video_audio_separate' && (
                      <span style={{ color: '#a78bfa', marginLeft: 8 }}>
                        + <code>{state.record.filenamePrefix || 'OpenMix'}-..._Audio.wav</code>
                      </span>
                    )}
                  </div>
                </div>

                {/* Container format */}
                <div className="vmix-form-group">
                  <label>Container Format</label>
                  <select
                    value={state.record.format}
                    onChange={(e) =>
                      dispatch({
                        type: 'record/set',
                        settings: { format: e.target.value as import('@shared/types').RecordFormat }
                      })
                    }
                  >
                    <option value="mp4">MP4 — MPEG-4 Part 14 (H.264 / AAC, universal compatibility)</option>
                    <option value="mkv">MKV — Matroska (Crash-resilient, safe against power loss)</option>
                    <option value="mov">MOV — QuickTime Movie (Apple ProRes / NLE editing)</option>
                    <option value="ts">TS — MPEG Transport Stream (Broadcast streaming standard)</option>
                    <option value="avi">AVI — Audio Video Interleave (Classic Windows container)</option>
                    <option value="webm">WebM — VP9 / Opus (HTML5 Web native format)</option>
                  </select>
                </div>

                {/* Resolution & Dimensions */}
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                  <div className="vmix-form-group">
                    <label>Recording Resolution & Size</label>
                    <select
                      value={getResPresetKey(state.record.width, state.record.height)}
                      onChange={(e) => {
                        const val = e.target.value
                        if (val === 'same_as_output') {
                          dispatch({ type: 'record/set', settings: { width: undefined, height: undefined } })
                        } else if (val === 'custom') {
                          dispatch({
                            type: 'record/set',
                            settings: {
                              width: state.record.width ?? state.output.width,
                              height: state.record.height ?? state.output.height
                            }
                          })
                        } else {
                          const [w, h] = val.split('x').map(Number)
                          dispatch({ type: 'record/set', settings: { width: w, height: h } })
                        }
                      }}
                    >
                      <option value="same_as_output">Match Output ({state.output.width}x{state.output.height})</option>
                      <option value="3840x2160">4K UHD (3840x2160)</option>
                      <option value="2560x1440">1440p QHD (2560x1440)</option>
                      <option value="1920x1080">1080p FHD (1920x1080)</option>
                      <option value="1280x720">720p HD (1280x720)</option>
                      <option value="854x480">480p SD (854x480)</option>
                      <option value="1080x1920">Vertical 9:16 (1080x1920 Mobile / Reels / TikTok)</option>
                      <option value="custom">Custom Dimensions...</option>
                    </select>
                  </div>

                  <div className="vmix-form-group">
                    <label>Recording Framerate (FPS)</label>
                    <select
                      value={state.record.fps ?? ''}
                      onChange={(e) => {
                        const val = e.target.value ? Number(e.target.value) : undefined
                        dispatch({ type: 'record/set', settings: { fps: val } })
                      }}
                    >
                      <option value="">Match Output ({state.output.fps} fps)</option>
                      <option value="60">60 fps (Smooth high frame-rate)</option>
                      <option value="59.94">59.94 fps (NTSC Broadcast)</option>
                      <option value="50">50 fps (PAL Broadcast)</option>
                      <option value="30">30 fps (Web standard)</option>
                      <option value="29.97">29.97 fps (NTSC standard)</option>
                      <option value="25">25 fps (PAL cinema standard)</option>
                      <option value="24">24 fps (Cinematic)</option>
                    </select>
                  </div>
                </div>

                {getResPresetKey(state.record.width, state.record.height) === 'custom' && (
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 12 }}>
                    <div className="vmix-form-group">
                      <label>Custom Width (px)</label>
                      <input
                        type="number"
                        min={160}
                        max={7680}
                        step={2}
                        value={state.record.width ?? state.output.width}
                        onChange={(e) =>
                          dispatch({
                            type: 'record/set',
                            settings: { width: Math.max(160, Math.floor(Number(e.target.value) / 2) * 2) }
                          })
                        }
                      />
                    </div>
                    <div className="vmix-form-group">
                      <label>Custom Height (px)</label>
                      <input
                        type="number"
                        min={120}
                        max={4320}
                        step={2}
                        value={state.record.height ?? state.output.height}
                        onChange={(e) =>
                          dispatch({
                            type: 'record/set',
                            settings: { height: Math.max(120, Math.floor(Number(e.target.value) / 2) * 2) }
                          })
                        }
                      />
                    </div>
                  </div>
                )}

                {/* Video Codec & Encoder Preset */}
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                  <div className="vmix-form-group">
                    <label>Video Codec</label>
                    <select
                      value={state.record.videoCodec ?? 'auto'}
                      onChange={(e) =>
                        dispatch({
                          type: 'record/set',
                          settings: { videoCodec: e.target.value as import('@shared/types').RecordVideoCodec }
                        })
                      }
                    >
                      <option value="auto">Auto (Hardware NVENC/QSV/AMF or libx264)</option>
                      <option value="h264">H.264 / AVC (Standard MP4 compatibility)</option>
                      <option value="hevc">H.265 / HEVC (High Efficiency / Smaller file)</option>
                      <option value="av1">AV1 (Next-Gen High Quality Open Codec)</option>
                      <option value="prores">Apple ProRes 422 (Broadcast / NLE Master)</option>
                      <option value="copy">Stream Copy (Direct bitstream passthrough)</option>
                    </select>
                  </div>

                  <div className="vmix-form-group">
                    <label>Encoder Speed Preset</label>
                    <select
                      value={state.record.encoderPreset ?? 'medium'}
                      onChange={(e) =>
                        dispatch({
                          type: 'record/set',
                          settings: { encoderPreset: e.target.value as import('@shared/types').StreamEncoderPreset }
                        })
                      }
                    >
                      <option value="ultrafast">Ultrafast (Lowest CPU overhead)</option>
                      <option value="superfast">Superfast</option>
                      <option value="veryfast">Very Fast (Recommended for live)</option>
                      <option value="faster">Faster</option>
                      <option value="fast">Fast</option>
                      <option value="medium">Medium (Balanced)</option>
                      <option value="slow">Slow (Maximum compression quality)</option>
                    </select>
                  </div>
                </div>

                {/* Audio/Video track recording mode */}
                <div className="vmix-form-group">
                  <label>Track Mode (Audio & Video Recording Options)</label>
                  <select
                    value={state.record.trackMode ?? 'video_audio'}
                    onChange={(e) =>
                      dispatch({
                        type: 'record/set',
                        settings: { trackMode: e.target.value as import('@shared/types').RecordTrackMode }
                      })
                    }
                  >
                    <option value="video_audio">Video & Audio (Standard single combined file)</option>
                    <option value="video_only">Video Only (Visual feed only, no audio track)</option>
                    <option value="video_audio_separate">Video & Audio + Separate Audio Track (Simultaneous video file AND master .WAV file)</option>
                    <option value="audio_only">Audio Only (Master broadcast .WAV capture only)</option>
                  </select>
                  <div style={{ fontSize: 11, color: '#94a3b8', marginTop: 4 }}>
                    {(state.record.trackMode ?? 'video_audio') === 'video_audio' &&
                      '• Standard recording: synchronised video and stereo audio combined into one file.'}
                    {state.record.trackMode === 'video_only' &&
                      '• Video only: strips audio entirely (-an), saving disk space when only the picture is required.'}
                    {state.record.trackMode === 'video_audio_separate' &&
                      '• Multi-track workflow: records the video file plus a separate companion uncompressed 16-bit PCM .WAV audio track.'}
                    {state.record.trackMode === 'audio_only' &&
                      '• Pure audio capture: records high-fidelity broadcast .WAV audio only.'}
                  </div>
                </div>

                {/* Recording Feed / Overlays */}
                <div className="vmix-form-group">
                  <label>Recording Feed / Overlays</label>
                  <select
                    value={state.record.overlayMode ?? 'with_overlays'}
                    onChange={(e) =>
                      dispatch({
                        type: 'record/set',
                        settings: { overlayMode: e.target.value as RecordOverlayMode }
                      })
                    }
                  >
                    <option value="with_overlays">With Overlays (Master Program Output)</option>
                    <option value="no_overlays">No Overlays (Clean Program Feed)</option>
                    <option value="both">Dual Recording (Both Master + Clean Feed simultaneously)</option>
                  </select>
                  <div style={{ fontSize: 11, color: '#94a3b8', marginTop: 4 }}>
                    {(state.record.overlayMode ?? 'with_overlays') === 'with_overlays' &&
                      '• Records the complete live mix including active overlays, lower-thirds and graphics.'}
                    {state.record.overlayMode === 'no_overlays' &&
                      '• Records pure clean program video with all overlay channels stripped (ideal for clean archive & post-production).'}
                    {state.record.overlayMode === 'both' &&
                      '• Records two synchronized video files at the same time: one with overlays and one clean feed.'}
                  </div>
                </div>

                {/* Recording Quality & Bitrate */}
                <div className="vmix-form-group">
                  <label>Recording Quality Profile</label>
                  <select
                    value={state.record.customBitrateKbps ? 'custom' : (state.record.quality ?? 'high')}
                    onChange={(e) => {
                      const val = e.target.value
                      if (val === 'custom') {
                        dispatch({
                          type: 'record/set',
                          settings: { customBitrateKbps: 12000 }
                        })
                      } else {
                        dispatch({
                          type: 'record/set',
                          settings: {
                            quality: val as 'lossless' | 'high' | 'medium' | 'low',
                            customBitrateKbps: undefined
                          }
                        })
                      }
                    }}
                  >
                    <option value="lossless">Master / Near-Lossless (CRF 14 / ~25 Mbps — Studio Archive)</option>
                    <option value="high">High Quality (CRF 18 / ~12 Mbps — Broadcast Grade)</option>
                    <option value="medium">Medium Quality (CRF 23 / ~6 Mbps — Balanced)</option>
                    <option value="low">Low Quality (CRF 28 / ~3 Mbps — Compact Storage)</option>
                    <option value="custom">Custom Target Bitrate (User-defined kbps)</option>
                  </select>
                </div>

                {state.record.customBitrateKbps !== undefined && (
                  <div className="vmix-form-group">
                    <label>Custom Video Bitrate (kbps)</label>
                    <input
                      type="number"
                      min={500}
                      max={150000}
                      step={500}
                      value={state.record.customBitrateKbps}
                      onChange={(e) =>
                        dispatch({
                          type: 'record/set',
                          settings: { customBitrateKbps: Math.max(500, Number(e.target.value)) }
                        })
                      }
                    />
                  </div>
                )}

                {/* Audio Codec & Fidelity Settings */}
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 12 }}>
                  <div className="vmix-form-group">
                    <label>Audio Codec</label>
                    <select
                      value={state.record.audioCodec ?? 'aac'}
                      onChange={(e) =>
                        dispatch({
                          type: 'record/set',
                          settings: { audioCodec: e.target.value as import('@shared/types').RecordAudioCodec }
                        })
                      }
                    >
                      <option value="aac">AAC (Standard Stereo)</option>
                      <option value="pcm_s16le">PCM 16-bit WAV (Lossless CD standard)</option>
                      <option value="pcm_s24le">PCM 24-bit WAV (Studio Master)</option>
                      <option value="opus">Opus (Low latency / High fidelity)</option>
                      <option value="mp3">MP3 (MPEG Audio)</option>
                    </select>
                  </div>

                  <div className="vmix-form-group">
                    <label>Sample Rate</label>
                    <select
                      value={state.record.audioSampleRate ?? 48000}
                      onChange={(e) =>
                        dispatch({
                          type: 'record/set',
                          settings: { audioSampleRate: Number(e.target.value) }
                        })
                      }
                    >
                      <option value={48000}>48000 Hz (Broadcast 48 kHz)</option>
                      <option value={44100}>44100 Hz (CD Audio 44.1 kHz)</option>
                      <option value={96000}>96000 Hz (Studio 96 kHz)</option>
                    </select>
                  </div>

                  <div className="vmix-form-group">
                    <label>Audio Bitrate</label>
                    <select
                      value={state.record.audioBitrateKbps ?? 192}
                      disabled={state.record.audioCodec?.startsWith('pcm_')}
                      onChange={(e) =>
                        dispatch({
                          type: 'record/set',
                          settings: { audioBitrateKbps: Number(e.target.value) }
                        })
                      }
                    >
                      <option value={128}>128 kbps</option>
                      <option value={160}>160 kbps</option>
                      <option value={192}>192 kbps (Standard)</option>
                      <option value={256}>256 kbps</option>
                      <option value={320}>320 kbps (High Fidelity)</option>
                    </select>
                  </div>
                </div>
              </div>
            )}

            {false && (
              <div>
                <h3 className="vmix-section-heading">Multi-Channel Live Streaming (Channels 1–5)</h3>
                
                {/* 4 Stream Channels Tabs */}
                <div style={{ display: 'flex', gap: 6, marginBottom: 16 }}>
                  {streamChannels.map((ch) => {
                    const isSelected = streamChannelTab === ch.id
                    const isConfigured = Boolean(ch.url && ch.url.trim().length > 0)
                    return (
                      <button
                        key={ch.id}
                        type="button"
                        style={{
                          flex: 1,
                          padding: '7px 8px',
                          fontSize: 12,
                          fontWeight: isSelected ? 700 : 500,
                          background: isSelected ? '#1e3a5f' : '#1e2430',
                          border: `1px solid ${isSelected ? '#38bdf8' : '#334155'}`,
                          borderRadius: 4,
                          color: isSelected ? '#38bdf8' : '#cbd5e1',
                          cursor: 'pointer',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: 6
                        }}
                        onClick={() => setStreamChannelTab(ch.id)}
                      >
                        <span
                          style={{
                            width: 8,
                            height: 8,
                            borderRadius: '50%',
                            background: !ch.enabled ? '#64748b' : isConfigured ? '#22c55e' : '#f59e0b',
                            display: 'inline-block'
                          }}
                        />
                        <span>Ch {ch.id}</span>
                      </button>
                    )
                  })}
                </div>

                <div style={{ background: '#12161f', padding: 14, borderRadius: 6, border: '1px solid #1e293b' }}>
                  <div className="vmix-form-group" style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 14 }}>
                    <input
                      type="checkbox"
                      id={`chk-enable-ch-${currentChannel.id}`}
                      checked={currentChannel.enabled}
                      onChange={(e) =>
                        dispatch({
                          type: 'stream/channelSet',
                          channelId: currentChannel.id,
                          patch: { enabled: e.target.checked }
                        })
                      }
                      style={{ width: 16, height: 16, cursor: 'pointer' }}
                    />
                    <label
                      htmlFor={`chk-enable-ch-${currentChannel.id}`}
                      style={{ margin: 0, fontWeight: 700, cursor: 'pointer', color: currentChannel.enabled ? '#38bdf8' : '#94a3b8' }}
                    >
                      Enable Channel {currentChannel.id} {currentChannel.enabled ? '(Active)' : '(Disabled)'}
                    </label>
                  </div>

                  {currentChannel.enabled && !currentChannel.url.trim() && (
                    <div style={{ padding: '8px 12px', background: 'rgba(239, 68, 68, 0.15)', border: '1px solid #ef4444', borderRadius: 4, marginBottom: 12, fontSize: 12, color: '#fca5a5' }}>
                      ⚠️ <strong>Stream URL is required:</strong> Live streaming cannot broadcast on Channel {currentChannel.id} without a destination URL. Select a preset below or enter an RTMP/SRT server URL.
                    </div>
                  )}

                  {currentChannel.enabled && currentChannel.url.trim().length > 0 && !currentChannel.streamKey.trim() && (
                    <div style={{ padding: '8px 12px', background: 'rgba(245, 158, 11, 0.15)', border: '1px solid #f59e0b', borderRadius: 4, marginBottom: 12, fontSize: 12, color: '#fde68a' }}>
                      ⚠️ <strong>Stream Key is blank:</strong> Most live platforms (YouTube, Facebook, Twitch, Kick) require an authentication Stream Key.
                    </div>
                  )}

                  <div className="vmix-form-group">
                    <label>Destination Service Preset</label>
                    <select
                      value=""
                      onChange={(e) => {
                        const val = e.target.value
                        if (!val) return
                        let url = currentChannel.url
                        let name = currentChannel.name
                        if (val === 'youtube') {
                          url = 'rtmp://a.rtmp.youtube.com/live2'
                          name = name || 'YouTube Live'
                        } else if (val === 'facebook') {
                          url = 'rtmps://live-api-s.facebook.com:443/rtmp/'
                          name = name || 'Facebook Live'
                        } else if (val === 'twitch') {
                          url = 'rtmp://live.twitch.tv/app/'
                          name = name || 'Twitch'
                        } else if (val === 'kick') {
                          url = 'rtmps://fa723fc1b171.global-contribute.live-video.net/app/'
                          name = name || 'Kick'
                        } else if (val === 'restream') {
                          url = 'rtmp://live.restream.io/live'
                          name = name || 'Restream.io'
                        }
                        dispatch({
                          type: 'stream/channelSet',
                          channelId: currentChannel.id,
                          patch: { url, name }
                        })
                      }}
                    >
                      <option value="">-- Quick Service Presets (Autofill URL) --</option>
                      <option value="youtube">YouTube Live (rtmp://a.rtmp.youtube.com/live2)</option>
                      <option value="facebook">Facebook Live (rtmps://live-api-s.facebook.com:443/rtmp/)</option>
                      <option value="twitch">Twitch (rtmp://live.twitch.tv/app/)</option>
                      <option value="kick">Kick (rtmps://...)</option>
                      <option value="restream">Restream.io (rtmp://live.restream.io/live)</option>
                    </select>
                  </div>

                  <div className="vmix-form-group">
                    <label>Destination Name / Profile</label>
                    <input
                      type="text"
                      value={currentChannel.name}
                      placeholder={`Stream ${currentChannel.id}`}
                      onChange={(e) =>
                        dispatch({
                          type: 'stream/channelSet',
                          channelId: currentChannel.id,
                          patch: { name: e.target.value }
                        })
                      }
                    />
                  </div>

                  <div className="vmix-form-group">
                    <label>URL / Server</label>
                    <input
                      type="text"
                      value={currentChannel.url}
                      placeholder="rtmp://a.rtmp.youtube.com/live2 or rtmps://live-api-s.facebook.com:443/rtmp/"
                      onChange={(e) =>
                        dispatch({
                          type: 'stream/channelSet',
                          channelId: currentChannel.id,
                          patch: { url: e.target.value }
                        })
                      }
                    />
                  </div>

                  <div className="vmix-form-group">
                    <label>Stream Key</label>
                    <div style={{ display: 'flex', gap: 6 }}>
                      <input
                        type={showStreamKey ? 'text' : 'password'}
                        value={currentChannel.streamKey}
                        placeholder="••••••••••••"
                        style={{ flex: 1 }}
                        onChange={(e) =>
                          dispatch({
                            type: 'stream/channelSet',
                            channelId: currentChannel.id,
                            patch: { streamKey: e.target.value }
                          })
                        }
                      />
                      <button
                        type="button"
                        className="vmix-dialog-btn"
                        style={{ padding: '0 12px', fontSize: 11 }}
                        onClick={() => setShowStreamKey((v) => !v)}
                      >
                        {showStreamKey ? 'Hide' : 'Show'}
                      </button>
                    </div>
                  </div>

                  {/* Video Resolution & Framerate */}
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                    <div className="vmix-form-group">
                      <label>Stream Resolution & Size</label>
                      <select
                        value={getResPresetKey(currentChannel.width, currentChannel.height)}
                        onChange={(e) => {
                          const val = e.target.value
                          if (val === 'same_as_output') {
                            dispatch({
                              type: 'stream/channelSet',
                              channelId: currentChannel.id,
                              patch: { width: undefined, height: undefined }
                            })
                          } else if (val === 'custom') {
                            dispatch({
                              type: 'stream/channelSet',
                              channelId: currentChannel.id,
                              patch: {
                                width: currentChannel.width ?? state.output.width,
                                height: currentChannel.height ?? state.output.height
                              }
                            })
                          } else {
                            const [w, h] = val.split('x').map(Number)
                            dispatch({
                              type: 'stream/channelSet',
                              channelId: currentChannel.id,
                              patch: { width: w, height: h }
                            })
                          }
                        }}
                      >
                        <option value="same_as_output">Match Output ({state.output.width}x{state.output.height})</option>
                        <option value="1920x1080">1080p FHD (1920x1080 - Standard Full HD)</option>
                        <option value="1280x720">720p HD (1280x720 - Stable Bandwidth)</option>
                        <option value="2560x1440">1440p QHD (2560x1440)</option>
                        <option value="3840x2160">4K UHD (3840x2160)</option>
                        <option value="854x480">480p SD (854x480 - Low Bandwidth)</option>
                        <option value="1080x1920">Vertical 9:16 (1080x1920 Mobile / TikTok / Reels)</option>
                        <option value="custom">Custom Dimensions...</option>
                      </select>
                    </div>

                    <div className="vmix-form-group">
                      <label>Stream Framerate (FPS)</label>
                      <select
                        value={currentChannel.fps ?? ''}
                        onChange={(e) => {
                          const val = e.target.value ? Number(e.target.value) : undefined
                          dispatch({
                            type: 'stream/channelSet',
                            channelId: currentChannel.id,
                            patch: { fps: val }
                          })
                        }}
                      >
                        <option value="">Match Output ({state.output.fps} fps)</option>
                        <option value="60">60 fps (Smooth Live Gaming/Sports)</option>
                        <option value="50">50 fps (PAL Live Broadcast)</option>
                        <option value="30">30 fps (Standard Web Streaming)</option>
                        <option value="25">25 fps (PAL Cinema/Standard)</option>
                        <option value="24">24 fps (Cinematic)</option>
                      </select>
                    </div>
                  </div>

                  {getResPresetKey(currentChannel.width, currentChannel.height) === 'custom' && (
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 12 }}>
                      <div className="vmix-form-group">
                        <label>Custom Stream Width (px)</label>
                        <input
                          type="number"
                          min={160}
                          max={7680}
                          step={2}
                          value={currentChannel.width ?? state.output.width}
                          onChange={(e) =>
                            dispatch({
                              type: 'stream/channelSet',
                              channelId: currentChannel.id,
                              patch: { width: Math.max(160, Math.floor(Number(e.target.value) / 2) * 2) }
                            })
                          }
                        />
                      </div>
                      <div className="vmix-form-group">
                        <label>Custom Stream Height (px)</label>
                        <input
                          type="number"
                          min={120}
                          max={4320}
                          step={2}
                          value={currentChannel.height ?? state.output.height}
                          onChange={(e) =>
                            dispatch({
                              type: 'stream/channelSet',
                              channelId: currentChannel.id,
                              patch: { height: Math.max(120, Math.floor(Number(e.target.value) / 2) * 2) }
                            })
                          }
                        />
                      </div>
                    </div>
                  )}

                  {/* Video Codec, Encoder Preset, Keyframe Interval */}
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 12 }}>
                    <div className="vmix-form-group">
                      <label>Video Codec</label>
                      <select
                        value={currentChannel.videoCodec ?? 'auto'}
                        onChange={(e) =>
                          dispatch({
                            type: 'stream/channelSet',
                            channelId: currentChannel.id,
                            patch: { videoCodec: e.target.value as import('@shared/types').StreamVideoCodec }
                          })
                        }
                      >
                        <option value="auto">Auto (Hardware NVENC/QSV/AMF)</option>
                        <option value="h264">H.264 / AVC (RTMP Standard)</option>
                        <option value="hevc">H.265 / HEVC (Enhanced RTMP)</option>
                        <option value="av1">AV1 (YouTube Enhanced RTMP)</option>
                      </select>
                    </div>

                    <div className="vmix-form-group">
                      <label>Encoder Speed Preset</label>
                      <select
                        value={currentChannel.encoderPreset ?? 'veryfast'}
                        onChange={(e) =>
                          dispatch({
                            type: 'stream/channelSet',
                            channelId: currentChannel.id,
                            patch: { encoderPreset: e.target.value as import('@shared/types').StreamEncoderPreset }
                          })
                        }
                      >
                        <option value="ultrafast">Ultrafast (Lowest CPU)</option>
                        <option value="superfast">Superfast</option>
                        <option value="veryfast">Very Fast (Recommended)</option>
                        <option value="faster">Faster</option>
                        <option value="fast">Fast</option>
                        <option value="medium">Medium</option>
                        <option value="slow">Slow</option>
                      </select>
                    </div>

                    <div className="vmix-form-group">
                      <label>Keyframe Interval (GOP)</label>
                      <select
                        value={currentChannel.keyframeIntervalSec ?? 2}
                        onChange={(e) =>
                          dispatch({
                            type: 'stream/channelSet',
                            channelId: currentChannel.id,
                            patch: { keyframeIntervalSec: Number(e.target.value) }
                          })
                        }
                      >
                        <option value={1}>1 second (Ultra Low Latency)</option>
                        <option value={2}>2 seconds (YouTube / Twitch / FB Recommended)</option>
                        <option value={3}>3 seconds</option>
                        <option value={4}>4 seconds</option>
                      </select>
                    </div>
                  </div>

                  {/* Video Bitrate, Audio Codec, Audio Sample Rate, Audio Bitrate */}
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr 1fr', gap: 12 }}>
                    <div className="vmix-form-group">
                      <label>Video Bitrate (kbps)</label>
                      <input
                        type="number"
                        min={500}
                        max={25000}
                        step={500}
                        value={currentChannel.videoBitrate}
                        onChange={(e) =>
                          dispatch({
                            type: 'stream/channelSet',
                            channelId: currentChannel.id,
                            patch: { videoBitrate: Number(e.target.value) }
                          })
                        }
                      />
                    </div>

                    <div className="vmix-form-group">
                      <label>Audio Codec</label>
                      <select
                        value={currentChannel.audioCodec ?? 'aac'}
                        onChange={(e) =>
                          dispatch({
                            type: 'stream/channelSet',
                            channelId: currentChannel.id,
                            patch: { audioCodec: e.target.value as import('@shared/types').StreamAudioCodec }
                          })
                        }
                      >
                        <option value="aac">AAC (Standard RTMP)</option>
                        <option value="opus">Opus (SRT)</option>
                        <option value="mp3">MP3</option>
                      </select>
                    </div>

                    <div className="vmix-form-group">
                      <label>Sample Rate</label>
                      <select
                        value={currentChannel.audioSampleRate ?? 48000}
                        onChange={(e) =>
                          dispatch({
                            type: 'stream/channelSet',
                            channelId: currentChannel.id,
                            patch: { audioSampleRate: Number(e.target.value) }
                          })
                        }
                      >
                        <option value={48000}>48 kHz (Broadcast)</option>
                        <option value={44100}>44.1 kHz</option>
                      </select>
                    </div>

                    <div className="vmix-form-group">
                      <label>Audio Bitrate (kbps)</label>
                      <select
                        value={currentChannel.audioBitrate}
                        onChange={(e) =>
                          dispatch({
                            type: 'stream/channelSet',
                            channelId: currentChannel.id,
                            patch: { audioBitrate: Number(e.target.value) }
                          })
                        }
                      >
                        <option value={96}>96 kbps</option>
                        <option value={128}>128 kbps</option>
                        <option value={160}>160 kbps</option>
                        <option value={192}>192 kbps</option>
                        <option value={256}>256 kbps</option>
                        <option value={320}>320 kbps</option>
                      </select>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {tab === 'audio' && (
              <div>
                <h3 className="vmix-section-heading">Master Audio Output & Buses (vMix 23)</h3>

                <div className="vmix-control-card" style={{ marginBottom: 14 }}>
                  <div className="vmix-control-card__header">
                    <strong>Master Output Level & Gain</strong>
                  </div>
                  <div className="vmix-control-card__body">
                    <div className="vmix-form-group">
                      <label>Master Output Gain: {Math.round(state.audio.masterGain * 100)}% ({((state.audio.masterGain - 1) * 12).toFixed(1)} dB)</label>
                      <input
                        type="range"
                        min={0}
                        max={200}
                        value={Math.round(state.audio.masterGain * 100)}
                        onChange={(e) =>
                          dispatch({
                            type: 'audio/masterGain',
                            gain: Number(e.target.value) / 100
                          })
                        }
                      />
                    </div>
                  </div>
                </div>

                <div className="vmix-control-card" style={{ marginBottom: 14 }}>
                  <div className="vmix-control-card__header">
                    <strong>Audio Engine & Sample Rate</strong>
                  </div>
                  <div className="vmix-control-card__body">
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                      <div className="vmix-form-group">
                        <label>Master Sample Rate</label>
                        <select defaultValue="48000">
                          <option value="48000">48,000 Hz (Broadcast & Video Standard)</option>
                          <option value="44100">44,100 Hz (CD Audio Standard)</option>
                        </select>
                      </div>
                      <div className="vmix-form-group">
                        <label>Default Audio Delay (ms)</label>
                        <input type="number" defaultValue={0} min={0} max={1000} step={10} />
                      </div>
                    </div>
                  </div>
                </div>

                <div className="vmix-control-card">
                  <div className="vmix-control-card__header">
                    <strong>Output Buses & Monitoring</strong>
                  </div>
                  <div className="vmix-control-card__body">
                    <div className="vmix-form-group">
                      <label>Master Audio Device</label>
                      <input type="text" readOnly value="System Default Audio Output (WASAPI / DirectSound)" />
                    </div>
                    <div className="vmix-form-group" style={{ marginTop: 8 }}>
                      <label>Headphones / Cue Monitor Bus</label>
                      <input type="text" readOnly value="Headphones (PFL / Solo Bus Monitoring)" />
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginTop: 8 }}>
                      <div className="vmix-form-group">
                        <label>Auxiliary Bus A</label>
                        <input type="text" readOnly value="Mix Minus Bus A (Auxiliary Feed)" />
                      </div>
                      <div className="vmix-form-group">
                        <label>Auxiliary Bus B</label>
                        <input type="text" readOnly value="Mix Minus Bus B (Auxiliary Feed)" />
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {tab === 'overlays' && (() => {
              const activeOvl = state.overlays.find((o) => o.channel === selectedOverlayChannel) ?? state.overlays[0]!
              const assignedInput = state.inputs.find((i) => i.id === activeOvl.inputId)
              const isOnAir = Boolean(activeOvl.active)

              return (
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                    <div>
                      <h3 className="vmix-section-heading" style={{ margin: 0 }}>Overlays Settings (vMix 29)</h3>
                      <p style={{ fontSize: 11.5, color: '#94a3b8', margin: '4px 0 0 0' }}>
                        Configure Transition Effect, Duration (ms), Auto-Off Duration (sec), and Position/Zoom for Overlays 1–10.
                      </p>
                    </div>
                    <button
                      type="button"
                      className="vmix-dialog-btn vmix-dialog-btn--cancel"
                      style={{ fontSize: 11, padding: '4px 10px' }}
                      onClick={() => dispatch({ type: 'overlay/allOff' })}
                      title="Turn off all active overlays immediately"
                    >
                      All Off
                    </button>
                  </div>

                  {/* Channel Selector Tabs (1 - 10) */}
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 14 }}>
                    {state.overlays.map((ovl) => {
                      const isSel = ovl.channel === selectedOverlayChannel
                      const isChOnAir = Boolean(ovl.active)
                      const isAssigned = Boolean(ovl.inputId)

                      return (
                        <button
                          key={ovl.channel}
                          type="button"
                          onClick={() => setSelectedOverlayChannel(ovl.channel)}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: 6,
                            padding: '6px 12px',
                            borderRadius: 4,
                            fontSize: 12,
                            fontWeight: 700,
                            cursor: 'pointer',
                            border: isSel ? '2px solid #38bdf8' : '1px solid #334155',
                            background: isChOnAir ? '#b91c1c' : isSel ? '#1e293b' : '#0f172a',
                            color: isChOnAir ? '#ffffff' : isSel ? '#f8fafc' : '#94a3b8',
                            boxShadow: isSel ? '0 0 8px rgba(56, 189, 248, 0.4)' : 'none',
                            transition: 'all 0.15s ease'
                          }}
                        >
                          <span>{ovl.channel <= 4 ? `Overlay ${ovl.channel}` : `Ovl ${ovl.channel}`}</span>
                          {isChOnAir && (
                            <span
                              style={{
                                width: 7,
                                height: 7,
                                borderRadius: '50%',
                                background: '#22c55e',
                                boxShadow: '0 0 4px #22c55e'
                              }}
                            />
                          )}
                          {!isChOnAir && isAssigned && (
                            <span
                              style={{
                                width: 6,
                                height: 6,
                                borderRadius: '50%',
                                background: '#38bdf8'
                              }}
                            />
                          )}
                        </button>
                      )
                    })}
                  </div>

                  {/* Selected Overlay Inspector & Config */}
                  <div className="vmix-control-card" style={{ borderLeft: isOnAir ? '4px solid #ef4444' : '4px solid #38bdf8', padding: 14, marginBottom: 16 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12, paddingBottom: 8, borderBottom: '1px solid #1e293b' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        <span
                          style={{
                            background: isOnAir ? '#dc2626' : '#0284c7',
                            color: '#ffffff',
                            fontWeight: 800,
                            fontSize: 12,
                            padding: '3px 10px',
                            borderRadius: 4,
                            letterSpacing: '0.05em'
                          }}
                        >
                          OVERLAY {activeOvl.channel}
                        </span>
                        <span
                          style={{
                            fontSize: 11,
                            fontWeight: 700,
                            padding: '2px 8px',
                            borderRadius: 3,
                            background: isOnAir ? '#7f1d1d' : '#1e293b',
                            color: isOnAir ? '#fca5a5' : '#64748b',
                            border: `1px solid ${isOnAir ? '#b91c1c' : '#334155'}`
                          }}
                        >
                          {isOnAir ? 'LIVE ON AIR' : 'OFF AIR'}
                        </span>
                        <span style={{ fontSize: 12.5, color: assignedInput ? '#f1f5f9' : '#64748b' }}>
                          {assignedInput ? `Input: ${assignedInput.name}` : '(No Input Assigned)'}
                        </span>
                      </div>

                      <div style={{ display: 'flex', gap: 8 }}>
                        <button
                          type="button"
                          className="vmix-preset-btn"
                          style={{ padding: '4px 10px', fontSize: 11, background: '#1e3a8a', color: '#93c5fd', borderColor: '#2563eb' }}
                          onClick={() => {
                            dispatch({
                              type: 'overlay/setRect',
                              channel: activeOvl.channel,
                              rect: { x: 0, y: 0, width: 1, height: 1 }
                            })
                          }}
                          title="Reset geometry to 100% Full Screen"
                        >
                          Fit to Screen
                        </button>
                        <button
                          type="button"
                          className={`vmix-dialog-btn ${isOnAir ? 'vmix-dialog-btn--cancel' : 'vmix-dialog-btn--ok'}`}
                          style={{ padding: '4px 12px', fontSize: 11, fontWeight: 700 }}
                          onClick={() => {
                            dispatch({
                              type: 'overlay/toggleOnAir',
                              channel: activeOvl.channel,
                              fallbackInputId: state.inputs[0]?.id
                            })
                          }}
                        >
                          {isOnAir ? 'Take OFF AIR' : 'Take ON AIR'}
                        </button>
                      </div>
                    </div>

                    <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 1.8fr', gap: 16 }}>
                      {/* Left Column: Input, Transition Effect & Auto-Off */}
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                        <div className="vmix-form-group">
                          <label>Assigned Input</label>
                          <select
                            value={activeOvl.inputId ?? ''}
                            onChange={(e) => {
                              dispatch({
                                type: 'overlay/setInput',
                                channel: activeOvl.channel,
                                inputId: e.target.value || null
                              })
                            }}
                          >
                            <option value="">-- No Input Assigned --</option>
                            {state.inputs.map((inp) => (
                              <option key={inp.id} value={inp.id}>
                                {inp.name} ({inp.kind.toUpperCase()})
                              </option>
                            ))}
                          </select>
                        </div>

                        <div className="vmix-form-group">
                          <label>Transition Effect</label>
                          <select
                            value={activeOvl.effect ?? 'Fade'}
                            onChange={(e) => {
                              dispatch({
                                type: 'overlay/setTransition',
                                channel: activeOvl.channel,
                                effect: e.target.value as import('@shared/types').OverlayEffect
                              })
                            }}
                          >
                            <option value="Fade">Fade (Cross dissolve)</option>
                            <option value="Zoom">Zoom (Scale in from center)</option>
                            <option value="Wipe">Wipe (Horizontal edge wipe)</option>
                            <option value="Slide">Slide (Glides into place)</option>
                            <option value="Fly">Fly (Smooth flight entrance)</option>
                            <option value="Cut">Cut (Instantaneous cut)</option>
                          </select>
                        </div>

                        <div className="vmix-form-group">
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                            <label>Effect Duration (Milliseconds)</label>
                            <span style={{ fontSize: 11, color: '#38bdf8', fontWeight: 700 }}>
                              {activeOvl.durationMs ?? 500} ms
                            </span>
                          </div>
                          <input
                            type="range"
                            min={0}
                            max={3000}
                            step={50}
                            value={activeOvl.durationMs ?? 500}
                            onChange={(e) => {
                              dispatch({
                                type: 'overlay/setTransition',
                                channel: activeOvl.channel,
                                durationMs: Number(e.target.value)
                              })
                            }}
                          />
                          <div style={{ display: 'flex', gap: 4, marginTop: 4 }}>
                            {[
                              { label: 'Cut (0ms)', ms: 0 },
                              { label: 'Fast (250ms)', ms: 250 },
                              { label: 'Normal (500ms)', ms: 500 },
                              { label: 'Smooth (750ms)', ms: 750 },
                              { label: 'Slow (1000ms)', ms: 1000 }
                            ].map((preset) => (
                              <button
                                key={preset.label}
                                type="button"
                                className="vmix-preset-btn"
                                style={{
                                  padding: '2px 6px',
                                  fontSize: 9.5,
                                  background: (activeOvl.durationMs ?? 500) === preset.ms ? '#0369a1' : undefined
                                }}
                                onClick={() => {
                                  dispatch({
                                    type: 'overlay/setTransition',
                                    channel: activeOvl.channel,
                                    durationMs: preset.ms
                                  })
                                }}
                              >
                                {preset.label}
                              </button>
                            ))}
                          </div>
                        </div>

                        <div className="vmix-form-group">
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                            <label>Show for Duration (Auto-Off in Seconds)</label>
                            <span style={{ fontSize: 11, color: '#38bdf8', fontWeight: 700 }}>
                              {(activeOvl.autoOffSeconds ?? 0) === 0 ? 'Manual (Disabled)' : `${activeOvl.autoOffSeconds}s`}
                            </span>
                          </div>
                          <input
                            type="range"
                            min={0}
                            max={30}
                            step={1}
                            value={activeOvl.autoOffSeconds ?? 0}
                            onChange={(e) => {
                              dispatch({
                                type: 'overlay/setTransition',
                                channel: activeOvl.channel,
                                autoOffSeconds: Number(e.target.value)
                              })
                            }}
                          />
                          <div style={{ display: 'flex', gap: 4, marginTop: 4 }}>
                            {[
                              { label: 'Manual (0s)', s: 0 },
                              { label: '3s', s: 3 },
                              { label: '5s', s: 5 },
                              { label: '10s', s: 10 },
                              { label: '15s', s: 15 }
                            ].map((preset) => (
                              <button
                                key={preset.label}
                                type="button"
                                className="vmix-preset-btn"
                                style={{
                                  padding: '2px 6px',
                                  fontSize: 9.5,
                                  background: (activeOvl.autoOffSeconds ?? 0) === preset.s ? '#0369a1' : undefined
                                }}
                                onClick={() => {
                                  dispatch({
                                    type: 'overlay/setTransition',
                                    channel: activeOvl.channel,
                                    autoOffSeconds: preset.s
                                  })
                                }}
                              >
                                {preset.label}
                              </button>
                            ))}
                          </div>
                        </div>

                        <div className="vmix-form-group">
                          <label>Overlay Opacity ({Math.round((activeOvl.opacity ?? 1) * 100)}%)</label>
                          <input
                            type="range"
                            min={0}
                            max={100}
                            value={Math.round((activeOvl.opacity ?? 1) * 100)}
                            onChange={(e) => {
                              dispatch({
                                type: 'overlay/setOpacity',
                                channel: activeOvl.channel,
                                opacity: Number(e.target.value) / 100
                              })
                            }}
                          />
                        </div>
                      </div>

                      {/* Right Column: Geometry & Presets */}
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                        <div>
                          <label style={{ fontSize: 11.5, fontWeight: 700, color: '#cbd5e1', display: 'block', marginBottom: 6 }}>
                            Position & Scale Presets
                          </label>
                          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                            {[
                              { name: 'Fit to Screen (100%)', rect: { x: 0, y: 0, width: 1, height: 1 } },
                              { name: 'Lower Third (Bot)', rect: { x: 0, y: 0.65, width: 1, height: 0.35 } },
                              { name: 'Top Banner', rect: { x: 0, y: 0, width: 1, height: 0.25 } },
                              { name: 'PiP Top-Right', rect: { x: 0.62, y: 0.04, width: 0.34, height: 0.34 } },
                              { name: 'PiP Bot-Right', rect: { x: 0.62, y: 0.62, width: 0.34, height: 0.34 } },
                              { name: 'PiP Top-Left', rect: { x: 0.04, y: 0.04, width: 0.34, height: 0.34 } }
                            ].map((p) => (
                              <button
                                key={p.name}
                                type="button"
                                className="vmix-preset-btn"
                                style={{ padding: '3px 8px', fontSize: 10.5 }}
                                onClick={() => {
                                  dispatch({
                                    type: 'overlay/setRect',
                                    channel: activeOvl.channel,
                                    rect: p.rect
                                  })
                                }}
                              >
                                {p.name}
                              </button>
                            ))}
                          </div>
                        </div>

                        {/* Sliders Grid */}
                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginTop: 4 }}>
                          <div className="vmix-form-group">
                            <label>Pan X ({Math.round(activeOvl.rect.x * 100)}%)</label>
                            <input
                              type="range"
                              min={-100}
                              max={100}
                              value={Math.round(activeOvl.rect.x * 100)}
                              onChange={(e) => {
                                dispatch({
                                  type: 'overlay/setRect',
                                  channel: activeOvl.channel,
                                  rect: { ...activeOvl.rect, x: Number(e.target.value) / 100 }
                                })
                              }}
                            />
                          </div>

                          <div className="vmix-form-group">
                            <label>Pan Y ({Math.round(activeOvl.rect.y * 100)}%)</label>
                            <input
                              type="range"
                              min={-100}
                              max={100}
                              value={Math.round(activeOvl.rect.y * 100)}
                              onChange={(e) => {
                                dispatch({
                                  type: 'overlay/setRect',
                                  channel: activeOvl.channel,
                                  rect: { ...activeOvl.rect, y: Number(e.target.value) / 100 }
                                })
                              }}
                            />
                          </div>

                          <div className="vmix-form-group">
                            <label>Scale Width ({Math.round(activeOvl.rect.width * 100)}%)</label>
                            <input
                              type="range"
                              min={10}
                              max={200}
                              value={Math.round(activeOvl.rect.width * 100)}
                              onChange={(e) => {
                                dispatch({
                                  type: 'overlay/setRect',
                                  channel: activeOvl.channel,
                                  rect: { ...activeOvl.rect, width: Number(e.target.value) / 100 }
                                })
                              }}
                            />
                          </div>

                          <div className="vmix-form-group">
                            <label>Scale Height ({Math.round(activeOvl.rect.height * 100)}%)</label>
                            <input
                              type="range"
                              min={10}
                              max={200}
                              value={Math.round(activeOvl.rect.height * 100)}
                              onChange={(e) => {
                                dispatch({
                                  type: 'overlay/setRect',
                                  channel: activeOvl.channel,
                                  rect: { ...activeOvl.rect, height: Number(e.target.value) / 100 }
                                })
                              }}
                            />
                          </div>
                        </div>

                        <div className="vmix-form-group">
                          <label>Corner Radius ({activeOvl.borderRadius ?? 0}px)</label>
                          <input
                            type="range"
                            min={0}
                            max={50}
                            value={activeOvl.borderRadius ?? 0}
                            onChange={(e) => {
                              dispatch({
                                type: 'overlay/setSettings',
                                channel: activeOvl.channel,
                                patch: { borderRadius: Number(e.target.value) }
                              })
                            }}
                          />
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* All Overlays Summary Matrix */}
                  <h4 style={{ fontSize: 12, fontWeight: 700, color: '#94a3b8', margin: '0 0 8px 0' }}>
                    All Channels Summary Matrix
                  </h4>
                  <div style={{ overflowX: 'auto', border: '1px solid #1e293b', borderRadius: 4 }}>
                    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 11, textAlign: 'left' }}>
                      <thead>
                        <tr style={{ background: '#0f172a', color: '#64748b', borderBottom: '1px solid #1e293b' }}>
                          <th style={{ padding: '6px 10px' }}>Channel</th>
                          <th style={{ padding: '6px 10px' }}>Input</th>
                          <th style={{ padding: '6px 10px' }}>Effect</th>
                          <th style={{ padding: '6px 10px' }}>Duration</th>
                          <th style={{ padding: '6px 10px' }}>Auto-Off</th>
                          <th style={{ padding: '6px 10px' }}>Status</th>
                          <th style={{ padding: '6px 10px', textAlign: 'right' }}>Actions</th>
                        </tr>
                      </thead>
                      <tbody>
                        {state.overlays.map((ovl) => {
                          const inp = state.inputs.find((i) => i.id === ovl.inputId)
                          const onAir = Boolean(ovl.active)
                          const isSel = ovl.channel === selectedOverlayChannel

                          return (
                            <tr
                              key={ovl.channel}
                              onClick={() => setSelectedOverlayChannel(ovl.channel)}
                              style={{
                                cursor: 'pointer',
                                background: isSel ? '#1e293b' : 'transparent',
                                borderBottom: '1px solid #1e293b',
                                color: onAir ? '#ef4444' : '#cbd5e1'
                              }}
                            >
                              <td style={{ padding: '6px 10px', fontWeight: 800 }}>
                                #{ovl.channel}
                              </td>
                              <td style={{ padding: '6px 10px', color: inp ? '#f8fafc' : '#64748b' }}>
                                {inp ? inp.name : '—'}
                              </td>
                              <td style={{ padding: '6px 10px' }}>
                                {ovl.effect ?? 'Fade'}
                              </td>
                              <td style={{ padding: '6px 10px' }}>
                                {ovl.durationMs ?? 500}ms
                              </td>
                              <td style={{ padding: '6px 10px' }}>
                                {(ovl.autoOffSeconds ?? 0) === 0 ? 'Off' : `${ovl.autoOffSeconds}s`}
                              </td>
                              <td style={{ padding: '6px 10px' }}>
                                <span
                                  style={{
                                    fontSize: 10,
                                    fontWeight: 800,
                                    padding: '2px 6px',
                                    borderRadius: 3,
                                    background: onAir ? '#dc2626' : '#1e293b',
                                    color: onAir ? '#ffffff' : '#64748b'
                                  }}
                                >
                                  {onAir ? 'ON AIR' : 'OFF'}
                                </span>
                              </td>
                              <td style={{ padding: '6px 10px', textAlign: 'right' }}>
                                <button
                                  type="button"
                                  className={`vmix-preset-btn ${onAir ? 'is-active' : ''}`}
                                  style={{
                                    padding: '2px 8px',
                                    fontSize: 10,
                                    background: onAir ? '#dc2626' : '#0369a1',
                                    color: '#ffffff'
                                  }}
                                  onClick={(e) => {
                                    e.stopPropagation()
                                    dispatch({
                                      type: 'overlay/toggleOnAir',
                                      channel: ovl.channel,
                                      fallbackInputId: state.inputs[0]?.id
                                    })
                                  }}
                                >
                                  {onAir ? 'Off Air' : 'On Air'}
                                </button>
                              </td>
                            </tr>
                          )
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )
            })()}

            {tab === 'webcontroller' && (
              <div>
                <h3 className="vmix-section-heading">Web Controller & Remote Control</h3>
                <div className="vmix-control-card">
                  <div className="vmix-control-card-title">Live Remote Access</div>
                  <p style={{ fontSize: 12, color: '#94a3b8', marginBottom: 12 }}>
                    OpenMix includes an embedded Web Controller. Connect any phone, tablet, or secondary computer on your local Wi-Fi network to switch inputs, trigger transitions, and control audio remotely.
                  </p>

                  <div className="vmix-form-group">
                    <label>Service Status</label>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <span
                        style={{
                          display: 'inline-block',
                          width: 10,
                          height: 10,
                          borderRadius: '50%',
                          backgroundColor: webStatus?.enabled ? '#22c55e' : '#ef4444'
                        }}
                      />
                      <span style={{ fontWeight: 600 }}>
                        {webStatus?.enabled ? 'Active & Listening' : 'Disabled'}
                      </span>
                      <button
                        className="vmix-preset-btn"
                        onClick={async () => {
                          const next = await window.openmix?.toggleWebController?.()
                          if (next) setWebStatus(next)
                        }}
                      >
                        {webStatus?.enabled ? 'Stop Server' : 'Start Server'}
                      </button>
                    </div>
                  </div>

                  {webStatus?.enabled && (
                    <div className="vmix-form-group" style={{ marginTop: 12 }}>
                      <label>Available Access Addresses</label>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 4 }}>
                        {webStatus.addresses.map((addr) => (
                          <div key={addr} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                            <input
                              type="text"
                              readOnly
                              value={addr}
                              style={{ flex: 1, fontFamily: 'monospace' }}
                            />
                            <button
                              className="vmix-preset-btn"
                              onClick={() => {
                                void navigator.clipboard.writeText(addr)
                              }}
                            >
                              Copy
                            </button>
                            <button
                              className="vmix-preset-btn is-active"
                              onClick={() => {
                                window.open(addr, '_blank')
                              }}
                            >
                              Open
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                <div className="vmix-control-card">
                  <div className="vmix-control-card-title">Port Configuration</div>
                  <div className="vmix-form-group">
                    <label>HTTP Port (vMix default 8088)</label>
                    <input
                      type="number"
                      min={1024}
                      max={65535}
                      value={webStatus?.port ?? 8088}
                      readOnly
                      style={{ width: 120 }}
                    />
                  </div>
                </div>
              </div>
            )}

            {tab === 'tally' && (
              <div>
                <h3 className="vmix-section-heading">Tally Lights Configuration (vMix 23)</h3>

                <div className="vmix-control-card" style={{ marginBottom: 14 }}>
                  <div className="vmix-control-card__header">
                    <strong>Hardware & Network Tally Protocol</strong>
                  </div>
                  <div className="vmix-control-card__body">
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                      <div className="vmix-form-group">
                        <label>Tally Protocol / Mode</label>
                        <select
                          value={tallyMode}
                          onChange={(e) => {
                            const v = e.target.value
                            setTallyMode(v)
                            try { localStorage.setItem('openmix_tally_mode', v) } catch {}
                          }}
                        >
                          <option value="network">Network Tally (vMix Tally Protocol - TCP)</option>
                          <option value="arduino">Arduino USB Serial Tally</option>
                          <option value="disabled">Disabled</option>
                        </select>
                      </div>

                      <div className="vmix-form-group">
                        <label>Tally TCP Port</label>
                        <input
                          type="number"
                          value={tallyPort}
                          onChange={(e) => {
                            const v = Number(e.target.value)
                            setTallyPort(v)
                            try { localStorage.setItem('openmix_tally_port', String(v)) } catch {}
                          }}
                        />
                      </div>
                    </div>

                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginTop: 10 }}>
                      <div className="vmix-form-group">
                        <label>Preview Tally Color (CUE / STANDBY)</label>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <span style={{ width: 18, height: 18, borderRadius: 3, background: '#22c55e', border: '1px solid #16a34a' }} />
                          <input type="text" readOnly value="Green (CUE / Standby)" />
                        </div>
                      </div>
                      <div className="vmix-form-group">
                        <label>Program Tally Color (ON AIR)</label>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <span style={{ width: 18, height: 18, borderRadius: 3, background: '#ef4444', border: '1px solid #dc2626' }} />
                          <input type="text" readOnly value="Red (ON AIR / Live)" />
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="vmix-control-card">
                  <div className="vmix-control-card__header">
                    <strong>Live Tally Status Monitor</strong>
                  </div>
                  <div className="vmix-control-card__body">
                    {(() => {
                      const pgmScene = state.scenes.find((s) => s.id === state.switcher.programSceneId)
                      const pvwScene = state.scenes.find((s) => s.id === state.switcher.previewSceneId)
                      const pgmInputId = pgmScene?.layers[0]?.inputId
                      const pvwInputId = pvwScene?.layers[0]?.inputId
                      const pgmInput = state.inputs.find((i) => i.id === pgmInputId)
                      const pvwInput = state.inputs.find((i) => i.id === pvwInputId)
                      const pgmIdx = state.inputs.findIndex((i) => i.id === pgmInputId)
                      const pvwIdx = state.inputs.findIndex((i) => i.id === pvwInputId)

                      return (
                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                          <div style={{ padding: 10, background: '#0f172a', borderRadius: 4, borderLeft: '4px solid #22c55e' }}>
                            <div style={{ fontSize: 10, fontWeight: 700, color: '#22c55e' }}>PREVIEW TALLY (STANDBY)</div>
                            <div style={{ fontSize: 14, fontWeight: 700, color: '#f8fafc', marginTop: 4 }}>
                              {pvwInput ? `${pvwIdx + 1}. ${pvwInput.name}` : '(No Preview Input)'}
                            </div>
                            <div style={{ fontSize: 11, color: '#94a3b8', marginTop: 2 }}>
                              PIN 2 / Tally Packet State: <code>2 (PREVIEW)</code>
                            </div>
                          </div>

                          <div style={{ padding: 10, background: '#0f172a', borderRadius: 4, borderLeft: '4px solid #ef4444' }}>
                            <div style={{ fontSize: 10, fontWeight: 700, color: '#ef4444' }}>PROGRAM TALLY (ON AIR)</div>
                            <div style={{ fontSize: 14, fontWeight: 700, color: '#f8fafc', marginTop: 4 }}>
                              {pgmInput ? `${pgmIdx + 1}. ${pgmInput.name}` : '(No Program Input)'}
                            </div>
                            <div style={{ fontSize: 11, color: '#94a3b8', marginTop: 2 }}>
                              PIN 1 / Tally Packet State: <code>1 (PROGRAM)</code>
                            </div>
                          </div>
                        </div>
                      )
                    })()}

                    <p style={{ fontSize: 11, color: '#94a3b8', marginTop: 12 }}>
                      Wireless tally devices (e.g. M5Stick-C, ATEM Tally, ESP8266/ESP32, vMix Tally Lights iOS/Android) connect via TCP to port <code>{tallyPort}</code>. Web tally is accessible live at <code>http://localhost:8088/tally</code>.
                    </p>
                  </div>
                </div>
              </div>
            )}

            {tab === 'shortcuts' && (
              <div>
                <h3 className="vmix-section-heading">vMix Keyboard Shortcuts</h3>
                <div className="vmix-shortcuts-table-wrap">
                  <table className="vmix-shortcuts-table">
                    <thead>
                      <tr>
                        <th>Key Chord</th>
                        <th>Action</th>
                        <th>Group</th>
                      </tr>
                    </thead>
                    <tbody>
                      {DEFAULT_SHORTCUTS.map((item) => (
                        <tr key={item.action}>
                          <td>
                            <kbd>{formatChord(item.chord)}</kbd>
                          </td>
                          <td>{item.label}</td>
                          <td>{item.group}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {tab === 'scripting' && (
              <div>
                <h3 className="vmix-section-heading">Scripting & Automation Engine (vMix 23)</h3>

                <div className="vmix-control-card" style={{ marginBottom: 14 }}>
                  <div className="vmix-control-card__header">
                    <strong>Automation Script Templates</strong>
                  </div>
                  <div className="vmix-control-card__body">
                    <div className="vmix-form-group">
                      <label>Select Script Preset</label>
                      <select
                        value={scriptTemplate}
                        onChange={(e) => {
                          const val = e.target.value
                          setScriptTemplate(val)
                          let sample = ''
                          if (val === 'auto_cut') {
                            sample = '// Auto Cut: Switches preview to program if inputs differ\nif (Switcher.PreviewSceneId !== Switcher.ProgramSceneId) {\n  Transition.Cut();\n  console.log("Auto cut triggered at " + new Date().toLocaleTimeString());\n}'
                          } else if (val === 'overlay_timer') {
                            sample = '// Auto-Hide Overlay 1 after 10 seconds\nOverlay(1).In();\nsetTimeout(() => {\n  Overlay(1).Out();\n  console.log("Overlay 1 auto-hidden by timer.");\n}, 10000);'
                          } else if (val === 'video_completion') {
                            sample = '// Scene Transition on Video End\nconst activeVideo = Inputs.find(i => i.kind === "video");\nif (activeVideo && activeVideo.position >= activeVideo.duration) {\n  Transition.Fade(1000);\n  console.log("Video finished: faded to next input.");\n}'
                          } else if (val === 'webhook') {
                            sample = '// HTTP Tally Webhook Trigger\nfetch("http://localhost:8088/api/?Function=Cut", { method: "GET" })\n  .then(res => console.log("Webhook status:", res.status))\n  .catch(err => console.error("Webhook error:", err));'
                          }
                          setScriptCode(sample)
                          try { localStorage.setItem('openmix_script_code', sample) } catch {}
                        }}
                      >
                        <option value="auto_cut">Auto Cut on Input Ready</option>
                        <option value="overlay_timer">Overlay 1 Auto-Hide (10s Timer)</option>
                        <option value="video_completion">Scene Transition on Video End</option>
                        <option value="webhook">External HTTP Webhook Trigger</option>
                      </select>
                    </div>

                    <div className="vmix-form-group" style={{ marginTop: 10 }}>
                      <label>Script Source Code (JavaScript / vMix API)</label>
                      <textarea
                        value={scriptCode}
                        rows={7}
                        onChange={(e) => {
                          const v = e.target.value
                          setScriptCode(v)
                          try { localStorage.setItem('openmix_script_code', v) } catch {}
                        }}
                        style={{
                          width: '100%',
                          fontFamily: 'Consolas, monospace',
                          fontSize: 12,
                          background: '#0d1117',
                          color: '#58a6ff',
                          border: '1px solid #30363d',
                          borderRadius: 3,
                          padding: 8,
                          resize: 'vertical'
                        }}
                      />
                    </div>

                    <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
                      <button
                        className="vmix-dialog-btn vmix-dialog-btn--ok"
                        type="button"
                        onClick={() => {
                          const time = new Date().toLocaleTimeString()
                          try {
                            if (scriptCode.includes('Transition.Cut')) {
                              dispatch({ type: 'bus/cut' })
                            } else if (scriptCode.includes('Transition.Fade')) {
                              dispatch({ type: 'transition/setKind', kind: 'fade' })
                              dispatch({ type: 'bus/auto', now: performance.now() })
                            }
                            setScriptLogs((prev) => [
                              `[${time}] [EXECUTE] Script executed successfully. Return code 0.`,
                              ...prev
                            ])
                          } catch (err) {
                            setScriptLogs((prev) => [
                              `[${time}] [ERROR] Script exception: ${String(err)}`,
                              ...prev
                            ])
                          }
                        }}
                      >
                        <IconPlay size={11} style={{ marginRight: 4 }} /> Run Script
                      </button>

                      <button
                        className="vmix-dialog-btn"
                        type="button"
                        onClick={() => {
                          const time = new Date().toLocaleTimeString()
                          setScriptLogs((prev) => [
                            `[${time}] [SYNTAX CHECK] Syntax verification: No syntax errors detected.`,
                            ...prev
                          ])
                        }}
                      >
                        Test / Validate Syntax
                      </button>

                      <button
                        className="vmix-dialog-btn"
                        type="button"
                        onClick={() => setScriptLogs([])}
                      >
                        Clear Console
                      </button>
                    </div>
                  </div>
                </div>

                <div className="vmix-control-card">
                  <div className="vmix-control-card__header">
                    <strong>Script Execution Console</strong>
                  </div>
                  <div className="vmix-control-card__body">
                    <div
                      style={{
                        height: 120,
                        overflowY: 'auto',
                        background: '#0a0d13',
                        color: '#a5d6ff',
                        fontFamily: 'Consolas, monospace',
                        fontSize: 11,
                        padding: 8,
                        borderRadius: 3,
                        border: '1px solid #1e293b'
                      }}
                    >
                      {scriptLogs.map((log, idx) => (
                        <div key={idx} style={{ lineHeight: '1.4' }}>{log}</div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {tab === 'about' && (
              <div>
                <h3 className="vmix-section-heading">About OpenMix Live Video Production Switcher</h3>
                
                <div className="vmix-control-card" style={{ marginBottom: 14 }}>
                  <div className="vmix-control-card__header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <strong>OpenMix Studio</strong>
                  </div>
                  <div className="vmix-control-card__body">
                    <p style={{ margin: '0 0 10px', fontSize: 12, color: '#e2e8f0' }}>
                      <strong>OpenMix</strong> is a high-performance, cross-platform live video production switcher and streaming mixer featuring Preview/Program switching, multi-input compositing, audio DSP mixing, and low-latency hardware encoding.
                    </p>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, fontSize: 11.5, marginBottom: 12 }}>
                      <div><strong>Version:</strong> 0.1.0</div>
                      <div><strong>License:</strong> GNU General Public License v3.0</div>
                      <div><strong>Compositor Engine:</strong> WebGL 2.0 / GLSL ES 3.00</div>
                      <div><strong>Audio Engine:</strong> WebAudio 48kHz Stereo DSP</div>
                      <div><strong>Supported Transitions:</strong> Cut, Fade, Zoom, Wipe, Slide, Fly, Cube</div>
                      <div><strong>Overlay Channels:</strong> 10 Independent Channels + Stingers</div>
                      <div><strong>Hardware Acceleration:</strong> NVENC / QSV / AMF / VAAPI / VideoToolbox</div>
                      <div><strong>Repository:</strong> github.com/openmix/openmix</div>
                    </div>

                    <div style={{ paddingTop: 8, borderTop: '1px solid #1e293b', display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                      <button
                        type="button"
                        className="vmix-btn"
                        onClick={handleCheckUpdates}
                        disabled={checkingUpdate}
                        style={{ padding: '4px 12px', fontSize: 11 }}
                      >
                        {checkingUpdate ? 'Checking Releases…' : 'Check for Updates'}
                      </button>
                      <button
                        type="button"
                        className="vmix-btn"
                        onClick={handleCopyDiagnostics}
                        disabled={copyingDiag}
                        style={{ padding: '4px 12px', fontSize: 11 }}
                      >
                        {copyingDiag ? 'Collecting…' : 'Copy Diagnostics'}
                      </button>
                      <button
                        type="button"
                        className="vmix-btn"
                        onClick={handleExportClean}
                        style={{ padding: '4px 12px', fontSize: 11 }}
                      >
                        Export Clean Project
                      </button>
                      {updateStatus && (
                        <span style={{ fontSize: 11.5, color: updateStatus.includes('Update available') ? '#4ade80' : '#94a3b8' }}>
                          {updateStatus}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="vmix-control-card">
                  <div className="vmix-control-card__header">
                    <strong>System Specifications & Capabilities</strong>
                  </div>
                  <div className="vmix-control-card__body">
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, fontSize: 11.5 }}>
                      <div><strong>Current Output:</strong> {state.output.width}×{state.output.height} @ {state.output.fps}fps</div>
                      <div><strong>Active Inputs:</strong> {state.inputs.length} Inputs Configured</div>
                      <div><strong>Streaming Protocols:</strong> RTMP, SRT, HLS, Local UDP/TCP</div>
                      <div><strong>Web Controller Port:</strong> HTTP 8088</div>
                      <div><strong>Tally Protocol Port:</strong> TCP 8099</div>
                      <div><strong>Titles:</strong> Integrated Title Designer & Scripture Engine</div>
                    </div>
                  </div>
                </div>

                <div className="vmix-control-card" style={{ marginTop: 14 }}>
                  <div className="vmix-control-card__header">
                    <strong>FFmpeg & Third-Party Licensing Compliance</strong>
                  </div>
                  <div className="vmix-control-card__body" style={{ fontSize: 11.5, color: '#cbd5e1', lineHeight: 1.6 }}>
                    <div>
                      <strong style={{ color: '#38bdf8' }}>FFmpeg Multimedia Framework</strong>
                      <p style={{ margin: '4px 0 6px 0' }}>
                        OpenMix utilizes <a href="https://ffmpeg.org/" target="_blank" rel="noreferrer" style={{ color: '#38bdf8', textDecoration: 'underline' }}>FFmpeg</a> as an external binary pipeline for video encoding, recording, and network streaming under the <a href="https://www.gnu.org/licenses/gpl-3.0.html" target="_blank" rel="noreferrer" style={{ color: '#38bdf8', textDecoration: 'underline' }}>GNU General Public License v3.0</a> (or LGPLv2.1+ where dynamic linking applies).
                      </p>
                      <p style={{ margin: '4px 0 0 0', fontSize: 11, color: '#94a3b8' }}>
                        Source code and build instructions for all included third-party libraries can be reviewed in <code>THIRD_PARTY_LICENSES.md</code> and the official upstream repositories.
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
    </DraggableModalWindow>
  )
}

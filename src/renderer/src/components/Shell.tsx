import { useEffect, useMemo, useRef, useState } from 'react'
import type { InputDefinition, ProjectState, Scene } from '@shared/types'
import { resolveCategories, matchesCategory } from '@shared/categories'
import { useEngineMedia, type Engine } from '../state/useEngine'
import { useStore } from '../state/store'
import { VMixTopBar } from './VMixTopBar'
import { VMixMonitors } from './VMixMonitors'
import { VMixCategoryBar } from './VMixCategoryBar'
import { VMixInputCard } from './VMixInputCard'
import { VMixAudioMixerDock } from './VMixAudioMixerDock'
import { VMixBottomBar } from './VMixBottomBar'
import { VMixAddInputDialog } from './VMixAddInputDialog'
import { VMixInputSettingsModal } from './VMixInputSettingsModal'
import { VMixSettingsModal } from './VMixSettingsModal'
import { VMixRecordingSetupModal } from './VMixRecordingSetupModal'
import { VMixStreamingSettingsModal } from './VMixStreamingSettingsModal'
import { VMixCategoryManagerModal } from './VMixCategoryManagerModal'
import { VMixTitleEditorModal } from './VMixTitleEditorModal'
import { VMixTitleDesignerModal } from './VMixTitleDesignerModal'
import { VMixProductionClockModal } from './VMixProductionClockModal'
import { VMixPlayListModal } from './VMixPlayListModal'
import { VMixMultiCorderModal } from './VMixMultiCorderModal'
import { VMixDataSourcesModal } from './VMixDataSourcesModal'
import { VMixCallManagerModal } from './VMixCallManagerModal'
import { VMixSlideShowModal } from './VMixSlideShowModal'
import { VMixAudioBusManagerModal } from './VMixAudioBusManagerModal'
import { VMixMultiviewWindow } from './VMixMultiviewWindow'
import { DraggableModalWindow } from './DraggableModalWindow'
import { ShortcutReference } from './ShortcutReference'
import { useShortcuts } from './useShortcuts'
import { useSceneTriggers } from '../state/useSceneTriggers'
import { getInputSwitchHistory } from '../state/inputHistory'
import { IconPlus } from './icons/UntitledIcons'
import { VMixNotificationContainer, notify } from './VMixNotificationToast'
import { VMixCloseWarningModal } from './VMixCloseWarningModal'
import { OpenMixSidebar } from './OpenMixSidebar'
import { PanelDivider } from './PanelDivider'
import { addBibleLoadedListener, loadFullBible } from '@engine/bible'

/**
 * vMix Application Shell.
 *
 * Provides the authentic, high-efficiency vMix broadcast layout & user experience:
 * - Top Bar with Preset manager (New, Open, Save, Save As, Last), Fullscreen, Pause Inputs, Settings, Help.
 * - Dual 16:9 Operator Monitors (Preview in Orange, Program in Green) flanking a central Transition Column.
 * - Vertical T-Bar slider with tactile crossfade and snap-to-take behavior.
 * - Color-coded Category Tabs (ALL, CAMERAS, MIC, CONTENT, LOWERTHIRDS, PROJECTOR/NDI, BIBLE SHOW, NEW ASSETS, 🔍 search).
 * - Live Input Cards grid with green (PGM), orange (PVW), and charcoal tallies.
 * - Docked Audio Mixer on the right side with Master LED meters, dB faders, mute, and solo.
 * - Action & Status Bar with Add Input, Record, External, Stream, MultiCorder, Playlist, Overlay, and broadcast stats.
 */
function isInputOnScene(scene: Scene | undefined, inputId: string, inputs: InputDefinition[]): boolean {
  if (!scene) return false
  return scene.layers.some((l) => {
    if (!l.visible) return false
    if (l.inputId === inputId) return true
    const parentInp = inputs.find((i) => i.id === l.inputId)
    if (parentInp?.source.multiview?.enabled && parentInp.source.multiview.layers) {
      return parentInp.source.multiview.layers.some((m) => m.enabled && m.inputId === inputId)
    }
    return false
  })
}

export function Shell({
  state,
  engine,
  dispatch
}: {
  state: ProjectState
  engine: Engine
  dispatch: React.Dispatch<import('../state/reducer').Action>
}): React.JSX.Element {
  const { repairs, dismissRepairs, currentPreset, isProjectDirty, markClean } = useStore()
  // Source failures arrive on the engine's media channel. Subscribing here
  // keeps the failure badges on the input cards in step with acquisition
  // errors without re-rendering the whole shell on every telemetry tick.
  const { failures } = useEngineMedia(engine)
  const [showShortcuts, setShowShortcuts] = useState(false)
  const [showSettings, setShowSettings] = useState(false)
  const [settingsTab, setSettingsTab] = useState('output')
  const [showAddInput, setShowAddInput] = useState(false)
  const [addInputCategory, setAddInputCategory] = useState<string | undefined>(undefined)
  const [activeSettingsInputId, setActiveSettingsInputId] = useState<string | null>(null)
  const [audioMixerOpen, setAudioMixerOpen] = useState(true)
  const [activeCategory, setActiveCategory] = useState('all')
  const [searchQuery, setSearchQuery] = useState('')
  const [isDraggingOver, setIsDraggingOver] = useState(false)
  const [showCategoryManager, setShowCategoryManager] = useState(false)
  const [selectedCategoryToEdit, setSelectedCategoryToEdit] = useState<string | null>(null)
  const [showRecordingSetup, setShowRecordingSetup] = useState(false)
  const [showStreamingSettings, setShowStreamingSettings] = useState(false)
  const [showGtDesigner, setShowGtDesigner] = useState(false)
  const [activeTitleEditorInputId, setActiveTitleEditorInputId] = useState<string | null>(null)
  const [gtDesignerTargetInputId, setGtDesignerTargetInputId] = useState<string | null>(null)
  const [showProductionClock, setShowProductionClock] = useState(false)
  const [showPlayList, setShowPlayList] = useState(false)
  const [showMultiCorder, setShowMultiCorder] = useState(false)
  const [showDataSources, setShowDataSources] = useState(false)
  const [showCallManager, setShowCallManager] = useState(false)
  const [activeSlideShowInputId, setActiveSlideShowInputId] = useState<string | null>(null)
  const [showAudioBusManager, setShowAudioBusManager] = useState(false)
  const [showMultiview, setShowMultiview] = useState(false)
  const [showCloseWarning, setShowCloseWarning] = useState(false)

  // Preload complete public-domain Bible translations and refresh inputs reactively
  useEffect(() => {
    void loadFullBible('KJV')
    void loadFullBible('WEB')

    const unsub = addBibleLoadedListener((tr) => {
      dispatch({ type: 'scripture/refreshAll', translation: tr })
    })
    return unsub
  }, [dispatch])

  // Golden default ratio for Dual Monitors vs Bottom Inputs section (58% / 42%)
  // Matches the broadcast studio layout: full 16:9 monitors on top with zero letterbox,
  // and visible category bar + full input cards grid + docked mixer below.
  const DEFAULT_TOP_RATIO = 0.58

  // Resizable panels state — fixed on startup to 0.58, but fully resizable during session
  const workspaceRef = useRef<HTMLDivElement | null>(null)
  const [topRatio, setTopRatio] = useState<number>(DEFAULT_TOP_RATIO)

  useEffect(() => {
    // Clear any legacy absolute height so startup is always clean and consistent
    try {
      localStorage.removeItem('openmix_panel_top_height')
      localStorage.removeItem('openmix_panel_top_ratio')
    } catch {}
  }, [])

  const [mixerWidth, setMixerWidth] = useState<number>(() => {
    if (typeof localStorage !== 'undefined') {
      const saved = localStorage.getItem('openmix_panel_mixer_width')
      if (saved) {
        const val = parseInt(saved, 10)
        if (!isNaN(val) && val >= 160 && val <= 800) return val
      }
    }
    return 260
  })

  const [sidebarWidth, setSidebarWidth] = useState<number>(() => {
    if (typeof localStorage !== 'undefined') {
      const saved = localStorage.getItem('openmix_panel_sidebar_width')
      if (saved) {
        const val = parseInt(saved, 10)
        if (!isNaN(val) && val >= 50 && val <= 320) return val
      }
    }
    return 68
  })

  const [sidebarVisible, setSidebarVisible] = useState<boolean>(() => {
    if (typeof localStorage !== 'undefined') {
      const saved = localStorage.getItem('openmix_panel_sidebar_visible')
      if (saved !== null) return saved === 'true'
    }
    return true
  })

  const [streamControls, setStreamControls] = useState<{
    start: (channelId?: number) => Promise<void>
    stop: (channelId?: number) => Promise<void>
    isStreaming: boolean
    activeChannels: number[]
  } | null>(null)

  const [recordControls, setRecordControls] = useState<{
    start: (overrideSettings?: Partial<import('@shared/types').RecordSettings>) => Promise<void>
    stop: () => Promise<void>
    isRecording: boolean
  } | null>(null)

  // Listen for window close requests from Electron (Alt+F4, X button, Cmd+Q, or quit)
  useEffect(() => {
    if (!window.openmix?.onRequestClose) return
    const unsub = window.openmix.onRequestClose(() => {
      const isRecording = Boolean(recordControls?.isRecording)
      const isStreaming = Boolean(streamControls?.isStreaming)
      if (!isProjectDirty && !isRecording && !isStreaming) {
        void window.openmix?.confirmClose?.()
        return
      }
      setShowCloseWarning(true)
    })
    return () => {
      if (typeof unsub === 'function') unsub()
    }
  }, [isProjectDirty, recordControls?.isRecording, streamControls?.isStreaming])

  const handleSaveAndClose = async (): Promise<void> => {
    try {
      const saveName = (currentPreset.name || state.name || 'Session').trim()
      const res = await window.openmix.savePreset({
        displayName: saveName,
        project: state,
        overwrite: true
      })
      if (res.ok) {
        markClean()
        notify({
          type: 'success',
          title: 'Session Saved',
          message: `Saved "${res.name ?? saveName}" before closing.`
        })
        setShowCloseWarning(false)
        await window.openmix.confirmClose?.()
      } else {
        notify({
          type: 'error',
          title: 'Save Failed',
          message: res.error ?? 'Could not save session before closing.'
        })
      }
    } catch (err) {
      notify({
        type: 'error',
        title: 'Save Failed',
        message: err instanceof Error ? err.message : String(err)
      })
    }
  }

  const handleCloseWithoutSaving = (): void => {
    setShowCloseWarning(false)
    void window.openmix?.confirmClose?.()
  }

  useShortcuts(state, dispatch, {
    toggleShortcuts: () => setShowShortcuts((v) => !v)
  })

  const handleOpenAddInput = (category?: string): void => {
    setAddInputCategory(category)
    setShowAddInput(true)
  }

  // WebRTC Loopback Transmitter for Fullscreen Output Window
  useEffect(() => {
    // Direct synchronous canvas getter for same-process fallback
    ;(window as unknown as { __openmixGetProgramCanvas?: (src: string) => HTMLCanvasElement | null }).__openmixGetProgramCanvas = (
      src: string
    ) => {
      if (src === 'preview') return engine.getPreviewCanvas()
      if (src === 'clean') return engine.getCleanCanvas()
      return engine.getProgramCanvas()
    }

    const channel = new BroadcastChannel('openmix-fullscreen-output')
    let peerConn: RTCPeerConnection | null = null

    channel.onmessage = async (e: MessageEvent) => {
      const data = e.data
      if (data?.type === 'request-feed') {
        const src = data.source || state.fullscreen?.source || 'program'
        let canvas: HTMLCanvasElement | null = null
        if (src === 'preview') canvas = engine.getPreviewCanvas()
        else if (src === 'clean') canvas = engine.getCleanCanvas()
        else canvas = engine.getProgramCanvas()

        if (!canvas) return

        try {
          if (peerConn) {
            peerConn.close()
            peerConn = null
          }
          const stream = canvas.captureStream(60)
          const pc = new RTCPeerConnection({ iceServers: [] })
          peerConn = pc

          stream.getTracks().forEach((track) => pc.addTrack(track, stream))

          pc.onicecandidate = (evt) => {
            if (evt.candidate) {
              channel.postMessage({
                type: 'ice-candidate',
                // BroadcastChannel uses structured cloning; RTCIceCandidate
                // instances are not cloneable in Chromium/Electron.
                candidate: evt.candidate.toJSON(),
                target: 'fullscreen'
              })
            }
          }

          const offer = await pc.createOffer()
          await pc.setLocalDescription(offer)
          channel.postMessage({ type: 'offer', offer: pc.localDescription, source: src })
        } catch (err) {
          console.warn('[FullscreenTx] Failed to create WebRTC loopback offer:', err)
        }
      } else if (data?.type === 'answer' && peerConn) {
        try {
          await peerConn.setRemoteDescription(new RTCSessionDescription(data.answer))
        } catch (err) {
          console.warn('[FullscreenTx] Remote description error:', err)
        }
      } else if (data?.type === 'ice-candidate' && data.target === 'main' && peerConn) {
        try {
          await peerConn.addIceCandidate(new RTCIceCandidate(data.candidate))
        } catch {
          // Ignore candidate race
        }
      }
    }

    return () => {
      delete (window as unknown as { __openmixGetProgramCanvas?: unknown }).__openmixGetProgramCanvas
      if (peerConn) {
        peerConn.close()
        peerConn = null
      }
      channel.close()
    }
  }, [engine, state.fullscreen?.source])

  // Execute configured triggers whenever scenes/inputs transition or activate
  useSceneTriggers(state, dispatch, streamControls ?? undefined)

  // Resolve all categories (defaults + customs)
  const categories = useMemo(
    () => resolveCategories(state.customCategories),
    [state.customCategories]
  )
  const activeCat = useMemo(
    () => categories.find((c) => c.id === activeCategory),
    [categories, activeCategory]
  )

  // Ensure activeCategory stays valid if a category was deleted
  useEffect(() => {
    if (categories.length > 0 && !categories.some((c) => c.id === activeCategory)) {
      setActiveCategory(categories[0]!.id)
    }
  }, [categories, activeCategory])

  // Filter inputs by category and search
  const filteredInputs = useMemo(() => {
    let list = state.inputs.filter((input) => {
      if (activeCat && !matchesCategory(activeCat, input)) {
        return false
      }

      // Search query filter
      if (searchQuery.trim()) {
        const query = searchQuery.toLowerCase()
        return (
          input.name.toLowerCase().includes(query) ||
          input.kind.toLowerCase().includes(query)
        )
      }

      return true
    })

    if (activeCategory === 'recent' || activeCat?.builtinType === 'recent') {
      const history = getInputSwitchHistory()
      list = [...list].sort((a, b) => {
        const timeA = history[a.id] ?? 0
        const timeB = history[b.id] ?? 0
        return timeB - timeA
      })
    }

    return list
  }, [state.inputs, activeCat, activeCategory, searchQuery])

  // Web Controller: Listen for incoming remote commands (from phones, tablets, browsers)
  useEffect(() => {
    if (!window.openmix?.onWebControllerAction) return
    return window.openmix.onWebControllerAction((data) => {
      const action = data.action
      if (action === 'cut') {
        dispatch({ type: 'bus/cut' })
      } else if (action === 'auto') {
        dispatch({ type: 'bus/auto', now: performance.now() })
      } else if (action === 'ftb') {
        dispatch({ type: 'bus/ftb' })
      } else if (action === 'preview' && typeof data.inputId === 'string') {
        dispatch({ type: 'layer/sendToPreview', inputId: data.inputId })
      } else if (action === 'program' && typeof data.inputId === 'string') {
        dispatch({ type: 'layer/sendToProgram', inputId: data.inputId })
      } else if (action === 'overlay' && typeof data.channel === 'number') {
        const inputId = typeof data.inputId === 'string' ? data.inputId : (state.inputs[0]?.id ?? '')
        if (inputId) dispatch({ type: 'overlay/toggle', channel: data.channel, inputId })
      } else if (action === 'audioMute' && typeof data.inputId === 'string') {
        dispatch({ type: 'audio/toggleMute', inputId: data.inputId })
      }
    })
  }, [state.inputs, dispatch])

  // Media Playlist auto-advance event from HTMLMediaElement 'ended'
  useEffect(() => {
    const onPlaylistNext = (e: Event): void => {
      const customEvent = e as CustomEvent<{ inputId: string }>
      if (customEvent.detail?.inputId) {
        dispatch({ type: 'playlist/next', inputId: customEvent.detail.inputId })
      }
    }
    window.addEventListener('openmix:playlist-next', onPlaylistNext)
    return () => window.removeEventListener('openmix:playlist-next', onPlaylistNext)
  }, [dispatch])

  // Media playback ended event (marks non-looping video/audio as paused so UI reflects it)
  useEffect(() => {
    const onMediaEnded = (e: Event): void => {
      const customEvent = e as CustomEvent<{ inputId: string }>
      if (customEvent.detail?.inputId) {
        dispatch({
          type: 'input/patch',
          inputId: customEvent.detail.inputId,
          patch: { paused: true }
        })
      }
    }
    window.addEventListener('openmix:media-ended', onMediaEnded)
    return () => window.removeEventListener('openmix:media-ended', onMediaEnded)
  }, [dispatch])

  // Web Controller: Push real-time switcher state for remote clients (throttled to avoid IPC flooding)
  const syncTimerRef = useRef<number | null>(null)
  useEffect(() => {
    if (!window.openmix?.syncWebController) return
    if (syncTimerRef.current !== null) return

    syncTimerRef.current = window.setTimeout(() => {
      syncTimerRef.current = null
      const progScene = state.scenes.find((s) => s.id === state.switcher.programSceneId)
      const prevScene = state.scenes.find((s) => s.id === state.switcher.previewSceneId)
      window.openmix.syncWebController({
        programSceneId: state.switcher.programSceneId,
        previewSceneId: state.switcher.previewSceneId,
        ftb: state.switcher.ftb,
        inputs: state.inputs.map((i) => {
          const ch = state.audio.channels.find((c) => c.inputId === i.id)
          return {
            id: i.id,
            name: i.name,
            kind: i.kind,
            isProgram: isInputOnScene(progScene, i.id, state.inputs),
            isPreview: isInputOnScene(prevScene, i.id, state.inputs),
            audioMuted: ch?.muted ?? true
          }
        }),
        overlays: state.overlays.map((o) => ({ channel: o.channel, inputId: o.inputId }))
      })
    }, 200)

    return () => {
      if (syncTimerRef.current !== null) {
        window.clearTimeout(syncTimerRef.current)
        syncTimerRef.current = null
      }
    }
  }, [state])

  const programScene = state.scenes.find((s) => s.id === state.switcher.programSceneId)
  const previewScene = state.scenes.find((s) => s.id === state.switcher.previewSceneId)

  const handleOpenSettings = (tab = 'output'): void => {
    setSettingsTab(tab)
    setShowSettings(true)
  }

  return (
    <div className="vmix-app">
      {/* 1. vMix Top Title Bar */}
      <VMixTopBar
        state={state}
        dispatch={dispatch}
        onOpenSettings={handleOpenSettings}
        onOpenHelp={() => setShowShortcuts(true)}
        onOpenGtDesigner={() => {
          setGtDesignerTargetInputId(null)
          setShowGtDesigner(true)
        }}
        onOpenDataSources={() => setShowDataSources(true)}
        onOpenCallManager={() => setShowCallManager(true)}
        onOpenMultiview={() => setShowMultiview(true)}
      />

      {/* System notices if any */}
      {engine.initError && (
        <div className="vmix-banner vmix-banner--error">
          <strong>Compositor unavailable:</strong> {engine.initError}
        </div>
      )}

      {repairs.length > 0 && (
        <div className="vmix-banner vmix-banner--warn">
          <span>Project repaired on load ({repairs.length} items).</span>
          <button className="vmix-btn-small" onClick={dismissRepairs}>
            Dismiss
          </button>
        </div>
      )}

      {/* 2. Main Broadcast Body: Left Sidebar + Resizable Workspace */}
      <div className="vmix-app-body">
        {sidebarVisible ? (
          <>
            <OpenMixSidebar
              state={state}
              dispatch={dispatch}
              width={sidebarWidth}
              visible={sidebarVisible}
              onToggleVisible={() => {
                setSidebarVisible(false)
                try {
                  localStorage.setItem('openmix_panel_sidebar_visible', 'false')
                } catch {}
              }}
              onOpenAddInput={handleOpenAddInput}
              onOpenInputSettings={(id) => setActiveSettingsInputId(id)}
              onOpenAudioMixer={() => setAudioMixerOpen((v) => !v)}
              onOpenGraphics={() => setShowGtDesigner(true)}
              onOpenMedia={() => handleOpenAddInput('video')}
              onOpenPlaylists={() => setShowPlayList(true)}
              onOpenSettings={(tab) => handleOpenSettings(tab || 'output')}
              onOpenHelp={() => setShowShortcuts(true)}
            />
            <PanelDivider
              direction="vertical"
              title="Drag left or right to resize Left Sidebar (Double-click to reset)"
              onDelta={(dx) => {
                setSidebarWidth((prev) => {
                  const next = Math.min(320, Math.max(50, prev + dx))
                  try {
                    localStorage.setItem('openmix_panel_sidebar_width', String(Math.round(next)))
                  } catch {}
                  return next
                })
              }}
              onReset={() => {
                setSidebarWidth(68)
                try {
                  localStorage.removeItem('openmix_panel_sidebar_width')
                } catch {}
              }}
            />
          </>
        ) : (
          <button
            type="button"
            className="om-sidebar-restore-btn"
            onClick={() => {
              setSidebarVisible(true)
              try {
                localStorage.setItem('openmix_panel_sidebar_visible', 'true')
              } catch {}
            }}
            title="Show Left Navigation Panel"
            aria-label="Show Left Navigation Panel"
          >
            »
          </button>
        )}

        <div className="vmix-main-workspace" ref={workspaceRef}>
          {/* Top: OpenMix Dual Monitors, Center Transition Column & Stream/Record Dock */}
          <div
            className="vmix-workspace-top"
            style={{
              flex: `${topRatio * 100} 1 0%`
            }}
          >
            <VMixMonitors
              state={state}
              dispatch={dispatch}
              engine={engine}
              onOpenInputSettings={(id) => setActiveSettingsInputId(id)}
              onOpenProductionClock={() => setShowProductionClock(true)}
              streamControls={streamControls}
              recordControls={recordControls}
              onOpenStreamingSettings={() => setShowStreamingSettings(true)}
              onOpenRecordingSettings={() => setShowRecordingSetup(true)}
              onToggleExternalOutput={async () => {
                if (state.fullscreen?.enabled) {
                  await window.openmix?.fullscreenClose?.()
                  dispatch({ type: 'fullscreen/set', settings: { enabled: false } })
                } else {
                  const res = await window.openmix?.fullscreenOpen?.({
                    displayId: state.fullscreen?.displayId ?? null,
                    source: state.fullscreen?.source ?? 'program'
                  })
                  if (res?.ok) {
                    dispatch({
                      type: 'fullscreen/set',
                      settings: { enabled: true, displayId: res.displayId, source: state.fullscreen?.source ?? 'program' }
                    })
                  }
                }
              }}
              isExternalActive={Boolean(state.fullscreen?.enabled)}
              onOpenMultiview={() => setShowMultiview(true)}
            />
          </div>

        {/* Horizontal Divider between Monitors & Inputs Area */}
        <PanelDivider
          direction="horizontal"
          title="Drag up or down to resize Monitors vs Inputs panel (Double-click to reset layout)"
          onDelta={(dy) => {
            const totalH = workspaceRef.current?.clientHeight || (typeof window !== 'undefined' ? window.innerHeight - 80 : 600)
            setTopRatio((prev) => Math.min(0.78, Math.max(0.22, prev + dy / totalH)))
          }}
          onReset={() => {
            setTopRatio(DEFAULT_TOP_RATIO)
          }}
        />

        {/* Bottom Section: Category Bar (tabs) + Inputs Grid + Docked Audio Mixer + Relocated Bottom Action Bar */}
        <div
          className="vmix-workspace-bottom-section"
          style={{
            flex: `${(1 - topRatio) * 100} 1 0%`
          }}
        >
          {/* 3. vMix Category Bar directly below preview monitors */}
          <VMixCategoryBar
            activeCategory={activeCategory}
            onSelectCategory={setActiveCategory}
            searchQuery={searchQuery}
            onSearchChange={setSearchQuery}
            audioMixerOpen={audioMixerOpen}
            onToggleAudioMixer={() => setAudioMixerOpen((v) => !v)}
            customCategories={state.customCategories}
            onOpenCategoryManager={() => {
              setSelectedCategoryToEdit(null)
              setShowCategoryManager(true)
            }}
            onEditCategory={(id) => {
              setSelectedCategoryToEdit(id)
              setShowCategoryManager(true)
            }}
            dispatch={dispatch}
          />

      {/* 4. Bottom Area: Input Cards Grid + Docked Audio Mixer */}
      <div className="vmix-workspace-bottom">
        <div
          className={`vmix-inputs-area ${isDraggingOver ? 'is-drag-over' : ''}`}
          onDragOver={(e) => {
            e.preventDefault()
            e.stopPropagation()
            setIsDraggingOver(true)
          }}
          onDragLeave={(e) => {
            e.preventDefault()
            e.stopPropagation()
            setIsDraggingOver(false)
          }}
          onDrop={(e) => {
            e.preventDefault()
            e.stopPropagation()
            setIsDraggingOver(false)
            if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
              Array.from(e.dataTransfer.files).forEach((file) => {
                const path = (file as unknown as { path?: string }).path || URL.createObjectURL(file)
                const isImage = /\.(png|jpe?g|webp|gif|bmp|svg)$/i.test(file.name)
                const isAudio = /\.(mp3|wav|ogg|aac|flac|m4a|wma)$/i.test(file.name)
                const kind = isImage ? 'image' : isAudio ? 'file' : 'file'
                dispatch({
                  type: 'input/add',
                  kind,
                  name: file.name,
                  source: { filePath: path }
                })
              })
            }
          }}
        >
          {filteredInputs.length === 0 && (
            <div className="vmix-inputs-empty">
              {state.inputs.length === 0 ? (
                <div>
                  <p>No inputs added yet.</p>
                  <p style={{ fontSize: 11, color: '#64748b', marginBottom: 12 }}>
                    Click below or drag & drop media files directly here to import.
                  </p>
                  <button
                    className="vmix-dialog-btn vmix-dialog-btn--ok"
                    onClick={() => handleOpenAddInput()}
                  >
                    <IconPlus size={12} style={{ marginRight: 4 }} /> Add Input
                  </button>
                </div>
              ) : (
                <p>No inputs match category "{activeCategory}" or search filter.</p>
              )}
            </div>
          )}

          <div className="vmix-inputs-grid">
            {filteredInputs.map((input) => {
              const globalIdx = state.inputs.findIndex((i) => i.id === input.id)
              const isProgram = isInputOnScene(programScene, input.id, state.inputs)
              const isPreview = isInputOnScene(previewScene, input.id, state.inputs)
              const audioChannel = state.audio.channels.find((c) => c.inputId === input.id)
              const assignedOverlays: number[] = []
              const activeOverlays: number[] = []
              for (const o of state.overlays) {
                if (o.inputId === input.id) {
                  assignedOverlays.push(o.channel)
                  if (o.active) activeOverlays.push(o.channel)
                }
              }

              return (
                <VMixInputCard
                  key={input.id}
                  input={input}
                  index={globalIdx >= 0 ? globalIdx : 0}
                  totalInputs={state.inputs.length}
                  audioChannel={audioChannel}
                  assignedOverlays={assignedOverlays}
                  activeOverlays={activeOverlays}
                  dispatch={dispatch}
                  engine={engine}
                  isProgram={isProgram}
                  isPreview={isPreview}
                  failure={failures.get(input.id)}
                  onOpenSettings={(id) => setActiveSettingsInputId(id)}
                  onOpenTitleEditor={(id) => setActiveTitleEditorInputId(id)}
                  onOpenSlideShowSettings={(id) => setActiveSlideShowInputId(id)}
                />
              )
            })}
          </div>
        </div>

        {/* Vertical Divider between Inputs Area & Audio Mixer Dock */}
        {audioMixerOpen && (
          <PanelDivider
            direction="vertical"
            title="Drag left or right to resize Audio Mixer (Double-click to reset)"
            onDelta={(dx) => {
              // Dragging left (negative dx) expands mixer on the right (increases width)
              setMixerWidth((prev) => {
                const vw = typeof window !== 'undefined' ? window.innerWidth : 1280
                const minW = 160
                const maxW = Math.max(minW, Math.min(700, vw - 280))
                const next = Math.min(maxW, Math.max(minW, prev - dx))
                try {
                  localStorage.setItem('openmix_panel_mixer_width', String(Math.round(next)))
                } catch {}
                return next
              })
            }}
            onReset={() => {
              const defW = 260
              setMixerWidth(defW)
              try {
                localStorage.removeItem('openmix_panel_mixer_width')
              } catch {}
            }}
          />
        )}

        {/* Docked Audio Mixer on the right */}
        <VMixAudioMixerDock
          state={state}
          dispatch={dispatch}
          engine={engine}
          isOpen={audioMixerOpen}
          width={mixerWidth}
          onClose={() => setAudioMixerOpen(false)}
          onOpen={() => setAudioMixerOpen(true)}
          onOpenSettings={handleOpenSettings}
          onOpenInputSettings={(id) => setActiveSettingsInputId(id)}
          onOpenBusManager={() => setShowAudioBusManager(true)}
        />
      </div>

      {/* Action Bar (Add Input, Record, Stream, etc.) positioned at the bottom above analytics */}
      <VMixBottomBar
        state={state}
        engine={engine}
        onOpenAddInput={() => handleOpenAddInput()}
        onOpenSettings={handleOpenSettings}
        onOpenOverlaySettings={() => handleOpenSettings('overlays')}
        onOpenRecordingSetup={() => setShowRecordingSetup(true)}
        onOpenStreamingSettings={() => setShowStreamingSettings(true)}
        onOpenMultiCorderSetup={() => setShowMultiCorder(true)}
        onOpenPlayList={() => setShowPlayList(true)}
        onOpenAudioBusManager={() => setShowAudioBusManager(true)}
        onRegisterStreamControls={setStreamControls}
        onRegisterRecordControls={setRecordControls}
      />
    </div>
  </div>
</div>

      {/* Dialog Modals */}
      {showRecordingSetup && (
        <VMixRecordingSetupModal
          state={state}
          dispatch={dispatch}
          onClose={() => setShowRecordingSetup(false)}
          isRecording={recordControls?.isRecording}
          onStartRecording={(overrideSettings) => void recordControls?.start(overrideSettings)}
          onStopRecording={() => void recordControls?.stop()}
          onOpenSettings={() => handleOpenSettings('performance')}
        />
      )}

      {showStreamingSettings && (
        <VMixStreamingSettingsModal
          state={state}
          dispatch={dispatch}
          onClose={() => setShowStreamingSettings(false)}
          isStreaming={streamControls?.isStreaming}
          onStartStreaming={(ch) => void streamControls?.start(ch)}
          onStopStreaming={(ch) => void streamControls?.stop(ch)}
        />
      )}

      {showCategoryManager && (
        <VMixCategoryManagerModal
          state={state}
          dispatch={dispatch}
          initialSelectedId={selectedCategoryToEdit}
          onClose={() => {
            setShowCategoryManager(false)
            setSelectedCategoryToEdit(null)
          }}
        />
      )}

      {showAddInput && (
        <VMixAddInputDialog
          state={state}
          dispatch={dispatch}
          engine={engine}
          initialCategory={addInputCategory}
          onClose={() => {
            setShowAddInput(false)
            setAddInputCategory(undefined)
          }}
          onOpenGtDesigner={() => {
            setShowAddInput(false)
            setAddInputCategory(undefined)
            setShowGtDesigner(true)
          }}
        />
      )}

      {activeSettingsInputId && (
        <VMixInputSettingsModal
          inputId={activeSettingsInputId}
          state={state}
          dispatch={dispatch}
          engine={engine}
          onClose={() => setActiveSettingsInputId(null)}
          onOpenTitleEditor={(id) => setActiveTitleEditorInputId(id)}
          onOpenGtDesigner={(id) => {
            setGtDesignerTargetInputId(id ?? null)
            setShowGtDesigner(true)
          }}
        />
      )}

      {activeTitleEditorInputId && (
        <VMixTitleEditorModal
          inputId={activeTitleEditorInputId}
          state={state}
          dispatch={dispatch}
          onClose={() => setActiveTitleEditorInputId(null)}
          onOpenGtDesigner={() => {
            setGtDesignerTargetInputId(activeTitleEditorInputId)
            setShowGtDesigner(true)
          }}
        />
      )}

      {showGtDesigner && (
        <VMixTitleDesignerModal
          state={state}
          dispatch={dispatch}
          targetInputId={gtDesignerTargetInputId}
          onClose={() => {
            setShowGtDesigner(false)
            setGtDesignerTargetInputId(null)
          }}
        />
      )}

      {showSettings && (
        <VMixSettingsModal
          initialTab={settingsTab}
          state={state}
          dispatch={dispatch}
          onClose={() => setShowSettings(false)}
          onOpenRecordingSetup={() => setShowRecordingSetup(true)}
          onOpenStreamingSettings={() => setShowStreamingSettings(true)}
        />
      )}

      {showProductionClock && (
        <VMixProductionClockModal
          state={state}
          dispatch={dispatch}
          onClose={() => setShowProductionClock(false)}
        />
      )}

      {showPlayList && (
        <VMixPlayListModal
          state={state}
          dispatch={dispatch}
          onClose={() => setShowPlayList(false)}
        />
      )}

      {showMultiCorder && (
        <VMixMultiCorderModal
          state={state}
          dispatch={dispatch}
          onClose={() => setShowMultiCorder(false)}
        />
      )}

      {showDataSources && (
        <VMixDataSourcesModal
          state={state}
          dispatch={dispatch}
          onClose={() => setShowDataSources(false)}
        />
      )}

      {showCallManager && (
        <VMixCallManagerModal
          state={state}
          dispatch={dispatch}
          onClose={() => setShowCallManager(false)}
        />
      )}

      {activeSlideShowInputId && (
        <VMixSlideShowModal
          inputId={activeSlideShowInputId}
          state={state}
          dispatch={dispatch}
          onClose={() => setActiveSlideShowInputId(null)}
        />
      )}

      {showAudioBusManager && (
        <VMixAudioBusManagerModal
          state={state}
          dispatch={dispatch}
          onClose={() => setShowAudioBusManager(false)}
          onOpenInputSettings={(id) => {
            setShowAudioBusManager(false)
            setActiveSettingsInputId(id)
          }}
        />
      )}

      {showMultiview && (
        <DraggableModalWindow
          title="Studio Multiview & Confidence Monitor"
          initialWidth={960}
          initialHeight={600}
          minWidth={540}
          minHeight={360}
          onClose={() => setShowMultiview(false)}
          storageKey="openmix_modal_multiview"
          className="vmix-modal-window--multiview"
        >
          <VMixMultiviewWindow
            state={state}
            engine={engine}
            dispatch={dispatch}
            onClose={() => setShowMultiview(false)}
            onOpenShortcuts={() => setShowShortcuts(true)}
            isPopup
            isRecording={recordControls?.isRecording}
            isStreaming={streamControls?.isStreaming}
          />
        </DraggableModalWindow>
      )}

      {showShortcuts && <ShortcutReference onClose={() => setShowShortcuts(false)} />}

      {/* Unsaved Changes Close Warning Modal */}
      {showCloseWarning && (
        <VMixCloseWarningModal
          isOpen={showCloseWarning}
          sessionName={currentPreset.name || state.name || 'Untitled Session'}
          hasPresetPath={Boolean(currentPreset.path)}
          activeInputsCount={state.inputs.length}
          isRecording={recordControls?.isRecording}
          isStreaming={streamControls?.isStreaming}
          onSaveAndClose={handleSaveAndClose}
          onCloseWithoutSaving={handleCloseWithoutSaving}
          onCancel={() => setShowCloseWarning(false)}
        />
      )}

      {/* Floating Notification Toasts */}
      <VMixNotificationContainer />
    </div>
  )
}

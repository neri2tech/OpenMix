import { useState, useRef, useEffect } from 'react'
import type { FullscreenDisplay, FullscreenSource, PresetInfo, ProjectState } from '@shared/types'
import { createProject } from '@engine/project'
import type { Action } from '../state/reducer'
import { useStore } from '../state/store'
import {
  IconPlus,
  IconFolder,
  IconSave,
  IconMaximize,
  IconPause,
  IconPlay,
  IconSettings,
  IconHelp,
  IconUndo,
  IconRadio,
  IconClose,
  IconCheck,
  IconLock,
  IconUnlock,
  IconGrid,
  IconSun,
  IconMoon
} from './icons/UntitledIcons'
import { hasClosedInput, popClosedInput, subscribeUndo } from '../state/inputHistory'
import { VMixSaveAsModal } from './VMixSaveAsModal'
import { notify } from './VMixNotificationToast'
import { useTheme } from '../theme/themeManager'

export function VMixTopBar({
  state,
  dispatch,
  onOpenSettings,
  onOpenHelp,
  onOpenGtDesigner,
  onOpenDataSources,
  onOpenCallManager,
  onOpenMultiview
}: {
  state: ProjectState
  dispatch: React.Dispatch<Action>
  onOpenSettings: (tab?: string) => void
  onOpenHelp: () => void
  onOpenGtDesigner?: () => void
  onOpenDataSources?: () => void
  onOpenCallManager?: () => void
  onOpenMultiview?: () => void
}): React.JSX.Element {
  const { currentPreset, adoptProject, setCurrentPreset, clearCurrentPreset, markClean } = useStore()
  const { mode: themeMode, toggleMode: toggleThemeMode } = useTheme()
  const [presetMenuOpen, setPresetMenuOpen] = useState(false)
  const [canUndo, setCanUndo] = useState(hasClosedInput())
  const menuRef = useRef<HTMLDivElement | null>(null)

  // State for the Save-As modal. `pendingInitial` is the name we pre-fill the
  // input with — usually the current preset name so re-saving is a one-click
  // confirmation.
  const [saveAsOpen, setSaveAsOpen] = useState<{ initial: string } | null>(null)
  const [saveFlash, setSaveFlash] = useState<string | null>(null)
  const [recentPresets, setRecentPresets] = useState<PresetInfo[]>([])
  const [loadError, setLoadError] = useState<string | null>(null)

  const [fullscreenMenuOpen, setFullscreenMenuOpen] = useState(false)
  const fullscreenMenuRef = useRef<HTMLDivElement | null>(null)
  const [displays, setDisplays] = useState<FullscreenDisplay[]>([])
  const [isFullscreenActive, setIsFullscreenActive] = useState(Boolean(state.fullscreen?.enabled))

  const fsSource: FullscreenSource = state.fullscreen?.source ?? 'program'
  const selectedDisplayId = state.fullscreen?.displayId ?? null

  // Fetch displays from main process on mount & menu open
  useEffect(() => {
    void window.openmix?.fullscreenListDisplays?.().then((list) => {
      if (list && Array.isArray(list)) setDisplays(list)
    }).catch(() => undefined)

    void window.openmix?.fullscreenStatus?.().then((status) => {
      if (status) setIsFullscreenActive(status.active)
    }).catch(() => undefined)

    const unbindFsClose = window.openmix?.onFullscreenDidClose?.(() => {
      setIsFullscreenActive(false)
      dispatch({ type: 'fullscreen/set', settings: { enabled: false } })
    })

    return () => {
      unbindFsClose?.()
    }
  }, [dispatch])

  // Sync undo availability
  useEffect(() => {
    setCanUndo(hasClosedInput())
    return subscribeUndo(() => {
      setCanUndo(hasClosedInput())
    })
  }, [])

  // Refresh the preset list every time the Preset dropdown opens so the
  // operator always sees the latest state of the presets folder.
  useEffect(() => {
    if (!presetMenuOpen) return
    void window.openmix.listPresets().then(setRecentPresets).catch(() => setRecentPresets([]))
  }, [presetMenuOpen])

  // Close dropdown when clicking outside
  useEffect(() => {
    const handleDocClick = (e: MouseEvent): void => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setPresetMenuOpen(false)
      }
      if (fullscreenMenuRef.current && !fullscreenMenuRef.current.contains(e.target as Node)) {
        setFullscreenMenuOpen(false)
      }
    }
    document.addEventListener('click', handleDocClick)
    return () => document.removeEventListener('click', handleDocClick)
  }, [])

  // Auto-clear the load-error toast so the message does not linger.
  useEffect(() => {
    if (!loadError) return
    const id = window.setTimeout(() => setLoadError(null), 4000)
    return () => window.clearTimeout(id)
  }, [loadError])

  const handleToggleFullscreen = async (): Promise<void> => {
    setFullscreenMenuOpen(false)
    if (isFullscreenActive) {
      await window.openmix?.fullscreenClose?.()
      setIsFullscreenActive(false)
      dispatch({ type: 'fullscreen/set', settings: { enabled: false } })
    } else {
      const res = await window.openmix?.fullscreenOpen?.({
        displayId: selectedDisplayId,
        source: fsSource
      })
      if (res?.ok) {
        setIsFullscreenActive(true)
        dispatch({
          type: 'fullscreen/set',
          settings: { enabled: true, displayId: res.displayId, source: fsSource }
        })
      }
    }
  }

  const handleSelectSource = async (source: FullscreenSource): Promise<void> => {
    dispatch({ type: 'fullscreen/set', settings: { source } })
    if (isFullscreenActive) {
      await window.openmix?.fullscreenOpen?.({ displayId: selectedDisplayId, source })
    }
  }

  const handleSelectDisplay = async (displayId: number): Promise<void> => {
    dispatch({ type: 'fullscreen/set', settings: { displayId } })
    if (isFullscreenActive) {
      await window.openmix?.fullscreenOpen?.({ displayId, source: fsSource })
    }
  }

  const activeDisplayName =
    displays.find((d) => d.id === selectedDisplayId)?.name ?? 'External Screen / Projector'

  const handleUndo = (): void => {
    const restored = popClosedInput()
    if (restored) {
      dispatch({ type: 'input/addExisting', input: restored })
    }
  }

  const handleNewPreset = (): void => {
    setPresetMenuOpen(false)
    const ok = window.confirm(
      'Create a new blank session? Any unsaved changes will be cleared.'
    )
    if (!ok) return
    dispatch({ type: 'project/replace', project: createProject() })
    clearCurrentPreset()
    markClean()
    notify({
      type: 'info',
      title: 'New Session',
      message: 'Created a new blank production session.'
    })
  }

  /**
   * Save the entire current session.
   *
   * If the document is already tied to a named preset (the operator pressed
   * Save As earlier), Save writes back to that same file silently — every
   * subsequent Save is an in-place update. If the document is Untitled, Save
   * opens the Save-As modal so the operator can give it a name first.
   */
  const handleSavePreset = async (): Promise<void> => {
    setPresetMenuOpen(false)
    if (!currentPreset.path) {
      setSaveAsOpen({ initial: state.name ?? '' })
      return
    }
    const res = await window.openmix.savePreset({
      displayName: currentPreset.name,
      project: state,
      overwrite: true
    })
    if (res.ok) {
      markClean()
      const title = res.name ?? currentPreset.name
      setSaveFlash(`Saved “${title}”`)
      window.setTimeout(() => setSaveFlash(null), 2000)
      notify({
        type: 'success',
        title: 'Session Saved',
        message: `Successfully saved "${title}".`
      })
    } else {
      setLoadError(res.error ?? 'Failed to save preset.')
      notify({
        type: 'error',
        title: 'Save Failed',
        message: res.error ?? 'Failed to save preset.'
      })
    }
  }

  const handleSaveAsPreset = (): void => {
    setPresetMenuOpen(false)
    setSaveAsOpen({ initial: state.name ?? currentPreset.name ?? '' })
  }

  /**
   * "Last" re-opens the most recently saved or loaded named session. The main
   * process keeps a small `.last-session.json` pointer in the presets folder;
   * if the operator has never saved, this surfaces an explanatory toast
   * instead of silently doing nothing.
   */
  const handleReloadLast = async (): Promise<void> => {
    setPresetMenuOpen(false)
    const res = await window.openmix.loadPreset()
    if (res.ok && res.project) {
      adoptProject(res.project, { path: res.path ?? null, name: res.name ?? 'Session' })
      notify({
        type: 'info',
        title: 'Session Restored',
        message: `Restored last session "${res.name ?? 'Session'}".`
      })
    } else {
      setLoadError(res.error ?? 'No previous session found.')
      notify({
        type: 'warning',
        title: 'No Previous Session',
        message: res.error ?? 'No previous session found on disk.'
      })
    }
  }

  /**
   * Open a preset the operator picks out of the dropdown — the same control
   * used to be a free-form file picker, which conflicted with the named
   * workflow. The picker dialog remains available via the "Browse…" row so
   * the operator can still load arbitrary JSON.
   */
  const handleOpenNamedPreset = async (path: string): Promise<void> => {
    setPresetMenuOpen(false)
    const res = await window.openmix.loadPreset(path)
    if (res.ok && res.project) {
      adoptProject(res.project, { path: res.path ?? path, name: res.name ?? 'Session' })
      notify({
        type: 'success',
        title: 'Session Loaded',
        message: `Loaded session "${res.name ?? 'Session'}".`
      })
    } else {
      setLoadError(res.error ?? 'Failed to load preset.')
      notify({
        type: 'error',
        title: 'Load Failed',
        message: res.error ?? 'Failed to load preset.'
      })
    }
  }

  const handleOpenPresetFromFile = async (): Promise<void> => {
    setPresetMenuOpen(false)
    const file = await window.openmix.pickFile({
      title: 'Open OpenMix Session',
      filters: [
        { name: 'OpenMix Session (*.openmix, *.json)', extensions: ['openmix', 'json'] },
        { name: 'All Files (*.*)', extensions: ['*'] }
      ]
    })
    if (!file) return
    const res = await window.openmix.loadPreset(file)
    if (res.ok && res.project) {
      adoptProject(res.project, { path: res.path ?? file, name: res.name ?? 'Session' })
      notify({
        type: 'success',
        title: 'Session Loaded',
        message: `Loaded session "${res.name ?? 'Session'}".`
      })
    } else {
      setLoadError(res.error ?? 'Failed to load preset.')
      notify({
        type: 'error',
        title: 'Load Failed',
        message: res.error ?? 'Failed to load preset.'
      })
    }
  }

  /**
   * Wire the Save-As modal success back into the store so the title bar
   * immediately reflects the new name and subsequent Saves write into the
   * preset file rather than re-prompting.
   */
  const handleSavedFromModal = (info: { name: string; path: string }): void => {
    setCurrentPreset({ path: info.path, name: info.name })
    markClean()
    setSaveFlash(`Saved “${info.name}”`)
    window.setTimeout(() => setSaveFlash(null), 2000)
    notify({
      type: 'success',
      title: 'Session Saved',
      message: `Saved session as "${info.name}".`
    })
    // Close after a short delay so the success message is briefly visible.
    window.setTimeout(() => setSaveAsOpen(null), 350)
  }

  const handleTogglePauseInputs = (): void => {
    // If any input is unpaused, pause all; otherwise resume all
    const anyUnpaused = state.inputs.some((i) => !i.paused)
    for (const input of state.inputs) {
      if (anyUnpaused && !input.paused) {
        dispatch({ type: 'input/togglePause', inputId: input.id })
      } else if (!anyUnpaused && input.paused) {
        dispatch({ type: 'input/togglePause', inputId: input.id })
      }
    }
  }

  const areAllPaused = state.inputs.length > 0 && state.inputs.every((i) => i.paused)

  const projectName = currentPreset.name
  const isUntitled = !currentPreset.path

  return (
    <>
      <div className="vmix-titlebar">
        {/* Top Left: Preset Commands */}
        <div className="vmix-titlebar__left" ref={menuRef}>
          <div className="vmix-preset-group">
            <button
              className={`vmix-top-btn vmix-top-btn--preset ${presetMenuOpen ? 'is-active' : ''}`}
              onClick={(e) => {
                e.stopPropagation()
                setPresetMenuOpen((v) => !v)
              }}
              title="Save, open, and switch sessions"
            >
              Preset ▾
            </button>
            {presetMenuOpen && (
              <div className="vmix-dropdown-menu vmix-preset-dropdown">
                <button onClick={handleNewPreset}>
                  <IconPlus size={12} style={{ marginRight: 6 }} /> New Session
                </button>
                <button onClick={() => void handleOpenPresetFromFile()}>
                  <IconFolder size={12} style={{ marginRight: 6 }} /> Open From File…
                </button>
                <button onClick={() => void handleReloadLast()}>
                  ↺ Last Session
                </button>
                <button onClick={() => void handleSavePreset()}>
                  <IconSave size={12} style={{ marginRight: 6 }} /> Save
                  {!isUntitled && (
                    <span className="vmix-preset-dropdown-hint"> → {projectName}</span>
                  )}
                </button>
                <button onClick={handleSaveAsPreset}>
                  <IconSave size={12} style={{ marginRight: 6 }} /> Save As…
                </button>
                {recentPresets.length > 0 && (
                  <div className="vmix-preset-dropdown-sep">
                    <div className="vmix-preset-dropdown-title">RECENT SESSIONS</div>
                    {recentPresets.map((preset) => (
                      <button
                        key={preset.path}
                        onClick={() => void handleOpenNamedPreset(preset.path)}
                        title={`Open "${preset.displayName}"`}
                      >
                        <IconFolder size={11} style={{ marginRight: 6 }} />
                        <span className="vmix-preset-dropdown-name">{preset.displayName}</span>
                        <span className="vmix-preset-dropdown-meta">
                          {new Date(preset.modifiedAt).toLocaleDateString()}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            <button className="vmix-top-btn" onClick={handleNewPreset} title="New Session">
              <IconPlus size={11} style={{ marginRight: 3 }} /> New
            </button>
            <button
              className="vmix-top-btn"
              onClick={() => void handleOpenPresetFromFile()}
              title="Open a saved session from a file"
            >
              <IconFolder size={11} style={{ marginRight: 3 }} /> Open
            </button>
            <button
              className="vmix-top-btn"
              onClick={() => void handleSavePreset()}
              title={isUntitled ? 'Save As… (no name yet)' : `Save → ${projectName}`}
            >
              <IconSave size={11} style={{ marginRight: 3 }} /> Save
            </button>
            <button
              className="vmix-top-btn"
              onClick={handleSaveAsPreset}
              title="Save this session under a new name"
            >
              Save As ▾
            </button>
            <button
              className="vmix-top-btn"
              onClick={() => void handleReloadLast()}
              title="Reload the most recently saved session"
            >
              Last
            </button>
            <button
              className={`vmix-top-btn ${canUndo ? 'is-highlight' : ''}`}
              onClick={handleUndo}
              disabled={!canUndo}
              title={canUndo ? 'Undo: Restore closed input (Ctrl+Z)' : 'Undo (No closed inputs to restore)'}
              style={{ opacity: canUndo ? 1 : 0.5, cursor: canUndo ? 'pointer' : 'default' }}
            >
              <IconUndo size={11} style={{ marginRight: 3 }} /> Undo
            </button>
            {/* Padlock — matches the vMix behaviour: when locked, the close
                input button, open preset, last session, record/stop,
                stream/stop and external output/stop are all gated. Every
                input control in the app reads `state.locked` already. */}
            <button
              className={`vmix-top-btn ${state.locked ? 'is-locked' : ''}`}
              onClick={() => dispatch({ type: 'ui/toggleLock' })}
              title={
                state.locked
                  ? 'Padlock ENGAGED — inputs and editing actions are disabled. Click to unlock.'
                  : 'Padlock OPEN — click to lock inputs and prevent accidental changes.'
              }
              style={{
                color: state.locked ? '#f59e0b' : undefined,
                borderColor: state.locked ? '#f59e0b' : undefined,
                background: state.locked ? 'rgba(245, 158, 11, 0.15)' : undefined
              }}
            >
              {state.locked ? (
                <IconLock size={11} style={{ marginRight: 3 }} />
              ) : (
                <IconUnlock size={11} style={{ marginRight: 3 }} />
              )}
              {state.locked ? 'Locked' : 'Unlocked'}
            </button>
          </div>
        </div>

        {/* Top Center: Session name + Fullscreen controls */}
        <div className="vmix-titlebar__center">
          <div
            className={`vmix-session-badge ${isUntitled ? 'is-untitled' : ''}`}
            title={
              isUntitled
                ? 'Untitled session — click Save As to name it.'
                : `Session: ${projectName}`
            }
          >
            {isUntitled && <span className="vmix-session-badge-tag">UNSAVED</span>}
            <span className="vmix-session-badge-name">{projectName}</span>
            {saveFlash && (
              <span className="vmix-session-badge-flash">
                <IconCheck size={10} style={{ marginRight: 3, verticalAlign: '-1px' }} />
                {saveFlash}
              </span>
            )}
          </div>
          <div ref={fullscreenMenuRef} style={{ position: 'relative', marginLeft: 8 }}>
            <button
              className={`vmix-top-btn vmix-top-btn--fullscreen ${isFullscreenActive ? 'is-active' : ''}`}
              onClick={handleToggleFullscreen}
              title={
                isFullscreenActive
                  ? `Fullscreen Active: Outputting ${fsSource.toUpperCase()} to ${activeDisplayName}`
                  : `Click to Output ${fsSource.toUpperCase()} to External Screen / Projector (Right click or click arrow for options)`
              }
              style={{
                background: isFullscreenActive
                  ? 'linear-gradient(180deg, #15803d 0%, #166534 100%)'
                  : undefined,
                borderColor: isFullscreenActive ? '#22c55e' : undefined,
                color: isFullscreenActive ? '#ffffff' : undefined
              }}
            >
              <IconMaximize size={12} style={{ marginRight: 4 }} />
              <span>Fullscreen</span>
              <span
                style={{ marginLeft: 5, padding: '0 2px', cursor: 'pointer' }}
                onClick={(e) => {
                  e.stopPropagation()
                  setFullscreenMenuOpen((v) => !v)
                }}
              >
                ▾
              </span>
            </button>

            {fullscreenMenuOpen && (
              <div
                className="vmix-dropdown-menu"
                style={{
                  position: 'absolute',
                  top: '100%',
                  left: '50%',
                  transform: 'translateX(-50%)',
                  minWidth: 260,
                  zIndex: 1000,
                  marginTop: 4
                }}
              >
                <div
                  style={{
                    padding: '6px 10px',
                    fontSize: 10,
                    fontWeight: 700,
                    color: 'var(--om-text-secondary, #64748b)',
                    borderBottom: '1px solid var(--om-border, #334155)'
                  }}
                >
                  EXTERNAL SCREEN / PROJECTOR
                </div>

                <button
                  onClick={handleToggleFullscreen}
                  style={{
                    fontWeight: 600,
                    color: isFullscreenActive ? '#22c55e' : 'var(--om-text, inherit)',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center'
                  }}
                >
                  <span>{isFullscreenActive ? '■ Stop Fullscreen' : '▶ Start Fullscreen'}</span>
                  <span
                    style={{
                      fontSize: 10,
                      padding: '1px 6px',
                      borderRadius: 3,
                      backgroundColor: isFullscreenActive ? '#15803d' : 'var(--om-surface, #334155)',
                      color: isFullscreenActive ? '#ffffff' : 'var(--om-text, #ffffff)'
                    }}
                  >
                    {isFullscreenActive ? 'ON' : 'OFF'}
                  </span>
                </button>

                <div
                  style={{
                    padding: '4px 10px',
                    fontSize: 10,
                    fontWeight: 700,
                    color: 'var(--om-text-secondary, #64748b)',
                    borderTop: '1px solid var(--om-border, #334155)',
                    borderBottom: '1px solid var(--om-border, #334155)',
                    marginTop: 2
                  }}
                >
                  OUTPUT SOURCE
                </div>

                <button
                  onClick={() => handleSelectSource('program')}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    color: fsSource === 'program' ? '#38bdf8' : 'inherit',
                    fontWeight: fsSource === 'program' ? 600 : 400
                  }}
                >
                  <span>Output (Master Program)</span>
                  {fsSource === 'program' && <span>✓</span>}
                </button>

                <button
                  onClick={() => handleSelectSource('clean')}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    color: fsSource === 'clean' ? '#38bdf8' : 'inherit',
                    fontWeight: fsSource === 'clean' ? 600 : 400
                  }}
                >
                  <span>Clean Feed (Program without Overlays)</span>
                  {fsSource === 'clean' && <span>✓</span>}
                </button>

                <button
                  onClick={() => handleSelectSource('preview')}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    color: fsSource === 'preview' ? '#38bdf8' : 'inherit',
                    fontWeight: fsSource === 'preview' ? 600 : 400
                  }}
                >
                  <span>Preview (Incoming PVW Bus)</span>
                  {fsSource === 'preview' && <span>✓</span>}
                </button>

                <button
                  onClick={() => handleSelectSource('multiview')}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    color: fsSource === 'multiview' ? '#38bdf8' : 'inherit',
                    fontWeight: fsSource === 'multiview' ? 600 : 400
                  }}
                >
                  <span>MultiView (Preview + Program + Inputs)</span>
                  {fsSource === 'multiview' && <span>✓</span>}
                </button>

                {state.inputs.length > 0 && (
                  <>
                    <div
                      style={{
                        padding: '4px 10px',
                        fontSize: 10,
                        fontWeight: 700,
                        color: 'var(--om-text-secondary, #64748b)',
                        borderTop: '1px solid var(--om-border, #334155)',
                        borderBottom: '1px solid var(--om-border, #334155)',
                        marginTop: 2
                      }}
                    >
                      DIRECT INPUT BUS
                    </div>
                    {state.inputs.slice(0, 8).map((input, idx) => {
                      const inputKey = `input:${input.id}`
                      const isSel = fsSource === inputKey
                      return (
                        <button
                          key={input.id}
                          onClick={() => handleSelectSource(inputKey as FullscreenSource)}
                          style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            color: isSel ? '#0284c7' : 'inherit',
                            fontWeight: isSel ? 600 : 400
                          }}
                        >
                          <span style={{ fontSize: 11 }}>Input {idx + 1}: {input.name}</span>
                          {isSel && <span>✓</span>}
                        </button>
                      )
                    })}
                  </>
                )}

                {displays.length > 0 && (
                  <>
                    <div
                      style={{
                        padding: '4px 10px',
                        fontSize: 10,
                        fontWeight: 700,
                        color: 'var(--om-text-secondary, #64748b)',
                        borderTop: '1px solid var(--om-border, #334155)',
                        borderBottom: '1px solid var(--om-border, #334155)',
                        marginTop: 2
                      }}
                    >
                      TARGET DISPLAY / PROJECTOR
                    </div>
                    {displays.map((d) => {
                      const isSelected = selectedDisplayId === d.id
                      return (
                        <button
                          key={d.id}
                          onClick={() => handleSelectDisplay(d.id)}
                          style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            color: isSelected ? '#0284c7' : 'inherit',
                            fontWeight: isSelected ? 600 : 400
                          }}
                        >
                          <span style={{ fontSize: 11 }}>{d.name}</span>
                          {isSelected && <span>✓</span>}
                        </button>
                      )
                    })}
                  </>
                )}

                <div style={{ borderTop: '1px solid var(--om-border, #334155)', marginTop: 2 }}>
                  <button
                    onClick={() => {
                      setFullscreenMenuOpen(false)
                      onOpenSettings('display')
                    }}
                  >
                    <IconSettings size={11} style={{ marginRight: 5 }} /> Display & Fullscreen Settings...
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Top Right: System Buttons */}
        <div className="vmix-titlebar__right">
          <button
            className={`vmix-top-btn ${areAllPaused ? 'is-warning' : ''}`}
            onClick={handleTogglePauseInputs}
            title="Live Pause all active inputs"
          >
            {areAllPaused ? (
              <IconPlay size={11} style={{ marginRight: 4 }} />
            ) : (
              <IconPause size={11} style={{ marginRight: 4 }} />
            )}
            {areAllPaused ? 'Resume Inputs' : 'Pause Inputs'}
          </button>

          <button
            className="vmix-top-btn"
            style={{ color: '#38bdf8', borderColor: '#0284c7', background: 'rgba(2, 132, 199, 0.15)', fontWeight: 700 }}
            onClick={onOpenGtDesigner}
            title="Title Designer — Visual WYSIWYG authoring tool for animated titles, tickers, scoreboards, and HTML5 graphics"
          >
            <span style={{ display: 'inline-block', width: 9, height: 9, transform: 'rotate(45deg)', background: '#0284c7', border: '1px solid #38bdf8', marginRight: 5, verticalAlign: 'baseline' }} />
            Title Designer
          </button>

          {onOpenDataSources && (
            <button
              className="vmix-top-btn"
              onClick={onOpenDataSources}
              title="Data Sources Manager (Excel, Google Sheets, CSV, RSS, JSON)"
            >
              Data Sources
            </button>
          )}

          {onOpenCallManager && (
            <button
              className="vmix-top-btn"
              onClick={onOpenCallManager}
              title="Remote Guests Manager (Mix-Minus)"
            >
              Remote Guests
            </button>
          )}

          {onOpenMultiview && (
            <button
              className="vmix-top-btn"
              onClick={onOpenMultiview}
              title="Studio Multiview (Grid of Program, Preview, and Input cameras)"
            >
              <IconGrid size={11} style={{ marginRight: 4 }} /> Multiview
            </button>
          )}

          <button
            className="vmix-top-btn"
            onClick={() => onOpenSettings('output')}
            title="Switch between Compact and Advanced workspace layouts"
          >
            Layout
          </button>

          <button
            className="vmix-top-btn"
            onClick={() => onOpenSettings('webcontroller')}
            title="Connect mobile devices on the same Wi-Fi network"
          >
            <IconRadio size={11} style={{ marginRight: 4 }} /> Connect
          </button>

          {/* One-icon Light / Dark Theme Toggle */}
          <button
            type="button"
            className="vmix-top-btn vmix-top-btn--theme-toggle"
            onClick={toggleThemeMode}
            title={themeMode === 'dark' ? 'Switch to Light Theme (One-Click)' : 'Switch to Dark Theme (One-Click)'}
            aria-label="Toggle Light / Dark Mode"
            style={{
              padding: '0 8px',
              color: themeMode === 'dark' ? '#fbbf24' : '#6366f1',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center'
            }}
          >
            {themeMode === 'dark' ? <IconSun size={13} /> : <IconMoon size={13} />}
          </button>

          <button
            className="vmix-top-btn vmix-top-btn--settings"
            onClick={() => onOpenSettings()}
            title="Settings"
          >
            <IconSettings size={12} style={{ marginRight: 4 }} /> Settings ▾
          </button>

          <button
            className="vmix-top-btn vmix-top-btn--help"
            onClick={onOpenHelp}
            title="Help & Shortcuts"
          >
            <IconHelp size={13} />
          </button>
        </div>
      </div>

      {loadError && (
        <div className="vmix-banner vmix-banner--error">
          <span>{loadError}</span>
          <button
            className="vmix-btn-small"
            onClick={() => setLoadError(null)}
            aria-label="Dismiss"
          >
            <IconClose size={11} />
          </button>
        </div>
      )}

      {saveAsOpen && (
        <VMixSaveAsModal
          project={state}
          initialName={saveAsOpen.initial}
          onSaved={handleSavedFromModal}
          onClose={() => setSaveAsOpen(null)}
        />
      )}
    </>
  )
}

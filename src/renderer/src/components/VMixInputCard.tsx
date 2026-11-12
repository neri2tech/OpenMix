import { memo, useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { AudioChannelState, InputDefinition, ProjectState } from '@shared/types'
import { OVERLAY_CHANNELS } from '@shared/types'
import type { Action } from '../state/reducer'
import { useEngineMedia, type Engine } from '../state/useEngine'
import { getInputUsageHistory, recordInputSwitch, recordInputUsage, pushClosedInput } from '../state/inputHistory'
import {
  IconSettings,
  IconClose,
  IconCut,
  IconPlay,
  IconPause,
  IconLoop,
  IconVolumeMax,
  IconVolumeMute,
  IconCamera,
  IconMonitor,
  IconVideo,
  IconImage,
  IconPalette,
  IconType,
  IconRecent,
  IconMic,
  IconLayers,
  IconStar
} from './icons/UntitledIcons'
import { isFavorite, toggleFavorite, subscribeFavorites } from '../state/favorites'
import { BIBLE_CANON, getMaxChapters, getMaxVerses, getVerseText, parseReference } from '@engine/bible'

export interface VMixInputCardProps {
  input: InputDefinition
  index: number
  state?: ProjectState
  totalInputs?: number
  audioChannel?: AudioChannelState
  assignedOverlays?: number[]
  activeOverlays?: number[]
  dispatch: React.Dispatch<Action>
  engine: Engine
  isProgram: boolean
  isPreview: boolean
  failure?: string
  onOpenSettings: (inputId: string) => void
  onOpenTitleEditor?: (inputId: string) => void
  onOpenSlideShowSettings?: (inputId: string) => void
}

function VMixInputCardComponent({
  input,
  index,
  state,
  totalInputs,
  audioChannel,
  assignedOverlays,
  activeOverlays,
  dispatch,
  engine,
  isProgram,
  isPreview,
  failure,
  onOpenSettings,
  onOpenTitleEditor,
  onOpenSlideShowSettings
}: VMixInputCardProps): React.JSX.Element {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const { failures } = useEngineMedia(engine)
  const failureMsg = failure ?? failures.get(input.id)
  const [showVersePicker, setShowVersePicker] = useState(false)
  const [popoverCoords, setPopoverCoords] = useState<{ top: number; left: number } | null>(null)
  const verseBtnRef = useRef<HTMLButtonElement | null>(null)
  const [quickJumpText, setQuickJumpText] = useState('')
  const [usageHistoryOpen, setUsageHistoryOpen] = useState(false)
  const [, setUsageHistoryRevision] = useState(0)
  const hasUsageHistory = input.kind === 'file' || input.kind === 'audio' || input.kind === 'image' || input.kind === 'photos'
  const usageHistory = hasUsageHistory ? getInputUsageHistory(input.id) : []
  const [, setFavTick] = useState(0)

  useEffect(() => {
    return subscribeFavorites(() => setFavTick((v) => v + 1))
  }, [])

  const recordUsage = (): void => {
    if (hasUsageHistory) {
      recordInputUsage({ id: input.id, name: input.name, kind: input.kind, source: input.source })
      // The history is persisted outside React; bump this card so a switch is
      // visible immediately without changing the reducer or engine lifecycle.
      setUsageHistoryRevision((revision) => revision + 1)
    }
  }

  const attach = useCallback(
    (node: HTMLCanvasElement | null) => {
      canvasRef.current = node
      engine.registerThumbnail(input.id, node)
    },
    [engine, input.id]
  )

  const activeChannel = audioChannel ?? state?.audio.channels.find((c) => c.inputId === input.id)
  // Audible means neither the operator's mute nor AFV's off-air silence is on.
  const isAudioActive = Boolean(
    activeChannel && !activeChannel.muted && !activeChannel.afvMuted
  )
  const audioSilencedByAfv = Boolean(activeChannel?.afvMuted && !activeChannel?.muted)
  const isMedia = input.kind === 'file' || input.kind === 'audio'
  const isPlayable = isMedia || input.kind === 'playlist'
  const total = totalInputs ?? state?.inputs.length ?? 0

  const handleCardClick = (): void => {
    recordInputSwitch(input.id)
    recordUsage()
    const optClick = (typeof localStorage !== 'undefined' ? localStorage.getItem('openmix_opt_click_action') : null) || 'preview'
    if (optClick === 'cut') {
      dispatch({ type: 'layer/sendToProgram', inputId: input.id })
    } else {
      dispatch({ type: 'layer/sendToPreview', inputId: input.id })
    }
  }

  const handleCardDoubleClick = (): void => {
    recordInputSwitch(input.id)
    recordUsage()
    const optDbl = (typeof localStorage !== 'undefined' ? localStorage.getItem('openmix_opt_dblclick_action') : null) || 'cut'
    if (optDbl === 'settings') {
      onOpenSettings(input.id)
    } else {
      dispatch({ type: 'layer/sendToProgram', inputId: input.id })
    }
  }

  const handlePreview = (e: React.MouseEvent): void => {
    e.stopPropagation()
    recordInputSwitch(input.id)
    recordUsage()
    // Explicitly send input to Preview monitor
    dispatch({ type: 'layer/sendToPreview', inputId: input.id })
  }

  const handleCut = (e: React.MouseEvent): void => {
    e.stopPropagation()
    recordInputSwitch(input.id)
    recordUsage()
    // Explicitly cut input directly to Program monitor
    dispatch({ type: 'layer/sendToProgram', inputId: input.id })
  }

  const handleQuickPlay = (e: React.MouseEvent): void => {
    e.stopPropagation()
    recordInputSwitch(input.id)
    recordUsage()
    if (input.paused) {
      dispatch({ type: 'input/togglePause', inputId: input.id })
    }
    dispatch({ type: 'layer/sendToPreview', inputId: input.id })
    dispatch({ type: 'bus/auto', now: performance.now() })
  }

  const handleClose = (e: React.MouseEvent): void => {
    e.stopPropagation()
    pushClosedInput(input)
    dispatch({ type: 'input/remove', inputId: input.id })
  }

  const handleTogglePause = (e: React.MouseEvent): void => {
    e.stopPropagation()
    dispatch({ type: 'input/togglePause', inputId: input.id })
  }

  const handleToggleLoop = (e: React.MouseEvent): void => {
    e.stopPropagation()
    dispatch({ type: 'input/toggleLoop', inputId: input.id })
  }

  const handleAssignOverlay = (e: React.MouseEvent, channel: number): void => {
    e.stopPropagation()
    dispatch({ type: 'overlay/toggle', channel, inputId: input.id })
  }

  const handleToggleAudio = (e: React.MouseEvent): void => {
    e.stopPropagation()
    if (!activeChannel) {
      dispatch({ type: 'audio/addChannel', inputId: input.id })
    } else {
      dispatch({ type: 'audio/toggleMute', inputId: input.id })
    }
  }

  const headerClass = isProgram
    ? 'vmix-card__header--program'
    : isPreview
      ? 'vmix-card__header--preview'
      : 'vmix-card__header--idle'

  // Right-click context menu (vMix-style: Send Preview/Program, Open
  // Settings, Take Snapshot, Reset, Close, Quick Play). State lives here
  // and is dismissed on outside-click or Escape.
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number } | null>(null)
  useEffect(() => {
    if (!contextMenu) return
    const close = (): void => setContextMenu(null)
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') close()
    }
    document.addEventListener('mousedown', close)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', close)
      document.removeEventListener('keydown', onKey)
    }
  }, [contextMenu])

  const openContextMenu = (e: React.MouseEvent): void => {
    e.preventDefault()
    e.stopPropagation()
    setContextMenu({ x: e.clientX, y: e.clientY })
  }

  const takeSnapshot = (): void => {
    if (!canvasRef.current) return
    try {
      const dataUrl = canvasRef.current.toDataURL('image/png')
      const a = document.createElement('a')
      a.href = dataUrl
      a.download = `${input.name.replace(/[^a-z0-9_-]+/gi, '_') || 'input'}-snapshot.png`
      document.body.appendChild(a)
      a.click()
      document.body.removeChild(a)
    } catch {
      // canvas may be tainted by cross-origin frames; nothing we can do here
    }
    setContextMenu(null)
  }

  if (input.collapsed) {
    return (
      <div
        className={`vmix-card vmix-card--collapsed ${isProgram ? 'is-program' : ''} ${isPreview ? 'is-preview' : ''}`}
        onContextMenu={openContextMenu}
        onClick={handleCardClick}
        onDoubleClick={handleCardDoubleClick}
        title={`${index + 1}: ${input.name} — Right click for menu or double click to expand`}
      >
        <div className={`vmix-card__header ${headerClass}`} style={{ height: '100%', padding: '0 8px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div className="vmix-card__title" style={{ display: 'flex', alignItems: 'center', gap: 6, flex: 1, minWidth: 0 }}>
            <span className="vmix-card__num">{index + 1}</span>
            <span className="vmix-card__kind-badge" title={input.kind}>
              {renderInputKindIcon(input.kind)}
            </span>
            <span className="vmix-card__name" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {input.name} {input.isVirtual ? '(Virtual)' : ''}
            </span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
            <button
              className="vmix-card-btn vmix-card-btn--cut"
              style={{ padding: '2px 8px', fontSize: 10, height: 20 }}
              onClick={handleCut}
              title="Cut to Program"
            >
              Cut
            </button>
            <button
              className="vmix-card-btn vmix-card-btn--pvw"
              style={{ padding: '2px 8px', fontSize: 10, height: 20 }}
              onClick={handlePreview}
              title="Send to Preview"
            >
              PVW
            </button>
            <button
              className="vmix-card__header-cog"
              title="Expand Input"
              onClick={(e) => {
                e.stopPropagation()
                dispatch({ type: 'input/toggleCollapse', inputId: input.id })
              }}
            >
              ▼
            </button>
          </div>
        </div>
        {contextMenu && typeof document !== 'undefined' && createPortal(
          <div
            style={{ position: 'fixed', inset: 0, zIndex: 99998 }}
            onClick={(e) => { e.stopPropagation(); setContextMenu(null) }}
            onContextMenu={(e) => { e.preventDefault(); e.stopPropagation(); setContextMenu(null) }}
          >
            <div
              className="vmix-input-context-menu"
              style={{
                position: 'fixed',
                left: Math.min(contextMenu.x, window.innerWidth - 190),
                top: Math.min(contextMenu.y, window.innerHeight - 250),
                zIndex: 99999
              }}
              onClick={(e) => e.stopPropagation()}
              onMouseDown={(e) => e.stopPropagation()}
            >
              <button onClick={() => { handleCardClick(); setContextMenu(null) }}>
                Send to Preview
              </button>
              <button onClick={() => { handleCardDoubleClick(); setContextMenu(null) }}>
                Cut to Program
              </button>
              <button onClick={() => {
                dispatch({ type: 'input/toggleCollapse', inputId: input.id })
                setContextMenu(null)
              }}>
                Expand Input
              </button>
              <button onClick={() => {
                dispatch({ type: 'input/createVirtual', inputId: input.id })
                setContextMenu(null)
              }}>
                Create Virtual Input
              </button>
              <div className="vmix-input-context-menu__sep" />
              <button onClick={() => { onOpenSettings(input.id); setContextMenu(null) }}>
                Input Settings…
              </button>
              <button onClick={() => { pushClosedInput(input); dispatch({ type: 'input/remove', inputId: input.id }); setContextMenu(null) }}>
                Close Input
              </button>
            </div>
          </div>,
          document.body
        )}
      </div>
    )
  }

  return (
    <div
      className={`vmix-card ${isProgram ? 'is-program' : ''} ${isPreview ? 'is-preview' : ''}`}
      onContextMenu={openContextMenu}
      onClick={handleCardClick}
      onDoubleClick={handleCardDoubleClick}
    >
      {/* Top Banner Header */}
      <div className={`vmix-card__header ${headerClass}`}>
        <div className="vmix-card__title" title={`${index + 1}: ${input.name} (${input.kind})`}>
          <span className="vmix-card__num">{index + 1}</span>
          <span className="vmix-card__kind-badge" title={input.kind}>
            {renderInputKindIcon(input.kind)}
          </span>
          <span className="vmix-card__name">{input.name}</span>
        </div>
        <div className="vmix-card__header-actions">
          {index > 0 && (
            <button
              className="vmix-card__header-move"
              title="Move Left"
              onClick={(e) => {
                e.stopPropagation()
                dispatch({ type: 'input/move', inputId: input.id, direction: 'left' })
              }}
            >
              ‹
            </button>
          )}
          {index < total - 1 && (
            <button
              className="vmix-card__header-move"
              title="Move Right"
              onClick={(e) => {
                e.stopPropagation()
                dispatch({ type: 'input/move', inputId: input.id, direction: 'right' })
              }}
            >
              ›
            </button>
          )}
          {input.kind === 'title' && (
            <button
              className="vmix-card__header-cog"
              title="Title Editor (Edit Headline, Subtitle, Timers, Scores)"
              onClick={(e) => {
                e.stopPropagation()
                onOpenTitleEditor?.(input.id)
              }}
            >
              <IconType size={12} />
            </button>
          )}
          <button
            type="button"
            className={`vmix-card__header-cog vmix-card__header-fav ${isFavorite(`input:${input.id}`) ? 'is-favorited' : ''}`}
            title={
              isFavorite(`input:${input.id}`)
                ? 'Favorited to Left Panel (Click to unpin)'
                : 'Pin this input to Left Panel favorites'
            }
            onClick={(e) => {
              e.stopPropagation()
              toggleFavorite({
                id: `input:${input.id}`,
                type: 'project-input',
                title: input.name || `Input ${index + 1}`,
                refId: input.id,
                badge: input.kind.toUpperCase()
              })
            }}
          >
            <IconStar size={12} filled={isFavorite(`input:${input.id}`)} />
          </button>
          <button
            className="vmix-card__header-cog"
            title="Input Settings (Right click for Menu)"
            onClick={(e) => {
              e.stopPropagation()
              onOpenSettings(input.id)
            }}
            onContextMenu={(e) => {
              e.preventDefault()
              e.stopPropagation()
              setContextMenu({ x: e.clientX, y: e.clientY })
            }}
          >
            <IconSettings size={12} />
          </button>
          <button
            className="vmix-card__header-close"
            title="Close Input"
            onClick={handleClose}
          >
            <IconClose size={12} />
          </button>
        </div>
      </div>

      {/* Video Preview Thumbnail (supports drag & drop replacement) */}
      <div
        className="vmix-card__thumb"
        onDragOver={(e) => {
          e.preventDefault()
          e.stopPropagation()
        }}
        onDrop={(e) => {
          e.preventDefault()
          e.stopPropagation()
          if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
            const file = e.dataTransfer.files[0]
            const path = (file as unknown as { path?: string }).path || URL.createObjectURL(file)
            dispatch({
              type: 'input/patch',
              inputId: input.id,
              patch: { source: { ...input.source, filePath: path }, name: file.name }
            })
          }
        }}
      >
        <canvas ref={attach} width={480} height={270} />
        {failureMsg && (
          <div className="vmix-card__error" style={{ display: 'flex', flexDirection: 'column', gap: '6px', alignItems: 'center', zIndex: 10 }}>
            <span>{failureMsg}</span>
            {input.source.filePath && (
              <button
                type="button"
                className="vmix-card-btn"
                style={{ fontSize: '11px', padding: '2px 8px', background: '#dc2626', color: '#fff', border: 'none', borderRadius: '3px', cursor: 'pointer' }}
                onClick={async (e) => {
                  e.stopPropagation()
                  try {
                    const newPath = await window.openmix?.pickFile?.({
                      title: `Relink ${input.name}`,
                      filters: [{ name: 'Media Files', extensions: ['mp4', 'mov', 'mkv', 'avi', 'webm', 'ts', 'mp3', 'wav', 'aac', 'flac', 'png', 'jpg'] }]
                    })
                    if (newPath) {
                      const fileName = newPath.split(/[/\\]/).pop() || input.name
                      dispatch({
                        type: 'input/patch',
                        inputId: input.id,
                        patch: { source: { ...input.source, filePath: newPath }, name: fileName }
                      })
                    }
                  } catch {
                    // Cancelled
                  }
                }}
              >
                Relink File…
              </button>
            )}
          </div>
        )}
        {isPlayable && (
          <button
            type="button"
            className={`vmix-card__thumb-transport ${input.paused ? 'is-paused' : 'is-playing'}`}
            onClick={handleTogglePause}
            title={input.paused ? 'Click to Play' : 'Click to Pause'}
            aria-label={input.paused ? 'Play' : 'Pause'}
          >
            {input.paused ? <IconPlay size={18} /> : <IconPause size={18} />}
          </button>
        )}
        {input.paused && <div className="vmix-card__paused-badge">PAUSED</div>}
        {input.loop && isPlayable && <div className="vmix-card__loop-badge">LOOP</div>}
        {input.source.scripture && (
          <div className="vmix-card__scripture-badge" title={input.source.scripture.reference}>
            {input.source.scripture.book?.slice(0, 4)} {input.source.scripture.chapter}:{input.source.scripture.verse}
          </div>
        )}
        {input.source.song && (
          <div className="vmix-card__song-badge" title={input.source.song.title}>
            Slide {(input.source.song.activeSlideIndex ?? 0) + 1}/{(input.source.song.lyrics?.length ?? 1)}
          </div>
        )}
      </div>

      {hasUsageHistory && (
        <div className="vmix-card__history">
          <button
            type="button"
            className="vmix-card__history-toggle"
            onClick={(e) => {
              e.stopPropagation()
              setUsageHistoryOpen((open) => !open)
            }}
            aria-expanded={usageHistoryOpen}
          >
            <IconRecent size={11} />
            <span>{usageHistory.length ? `${usageHistory.length} recent source${usageHistory.length === 1 ? '' : 's'}` : 'Recent sources'}</span>
            <span className="vmix-card__history-chevron">{usageHistoryOpen ? '▴' : '▾'}</span>
          </button>
          {usageHistoryOpen && (
            <div className="vmix-card__history-list">
              {usageHistory.length === 0 ? (
                <span className="vmix-card__history-empty">No previous source used yet.</span>
              ) : usageHistory.map((item) => (
                <div className="vmix-card__history-item" key={item.id} title={item.name}>
                  <span className="vmix-card__history-name">{item.name}</span>
                  <time dateTime={new Date(item.addedAt).toISOString()}>{new Date(item.addedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</time>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Control Buttons: Row 1 */}
      <div className="vmix-card__btn-row vmix-card__btn-row--top">
        <button
          className={`vmix-card-btn vmix-card-btn--preview ${isPreview ? 'is-active' : ''}`}
          onClick={handlePreview}
          title="Send to Live Preview"
        >
          PVW
        </button>
        <button
          className={`vmix-card-btn vmix-card-btn--cut ${isProgram ? 'is-active' : ''}`}
          onClick={handleCut}
          title="Cut to Program"
        >
          <IconCut size={10} style={{ flexShrink: 0 }} />
          <span>Cut</span>
        </button>

        {isMedia ? (
          <>
            <button
              className={`vmix-card-btn vmix-card-btn--play ${input.paused ? 'is-paused' : 'is-playing'}`}
              onClick={handleTogglePause}
              title={input.paused ? 'Play / Resume playback' : 'Pause playback'}
            >
              {input.paused ? (
                <>
                  <IconPlay size={10} style={{ flexShrink: 0 }} />
                  <span>Play</span>
                </>
              ) : (
                <>
                  <IconPause size={10} style={{ flexShrink: 0 }} />
                  <span>Pause</span>
                </>
              )}
            </button>
            <button
              className={`vmix-card-btn vmix-card-btn--loop ${input.loop ? 'is-active' : ''}`}
              onClick={handleToggleLoop}
              title={input.loop ? 'Loop ON (click for Once)' : 'Loop OFF (click to enable Loop)'}
            >
              <IconLoop size={10} style={{ flexShrink: 0 }} />
              <span>{input.loop ? 'Loop' : 'Once'}</span>
            </button>
          </>
        ) : input.kind === 'playlist' ? (
          <>
            <button
              className={`vmix-card-btn vmix-card-btn--play ${input.paused ? 'is-paused' : 'is-playing'}`}
              onClick={handleTogglePause}
              title={input.paused ? 'Play / Resume playback' : 'Pause playback'}
            >
              {input.paused ? (
                <>
                  <IconPlay size={10} style={{ flexShrink: 0 }} />
                  <span>Play</span>
                </>
              ) : (
                <>
                  <IconPause size={10} style={{ flexShrink: 0 }} />
                  <span>Pause</span>
                </>
              )}
            </button>
            <div className="vmix-card-nav-group">
              <button
                className="vmix-card-btn vmix-card-btn--nav"
                title="Previous Playlist Track"
                onClick={(e) => {
                  e.stopPropagation()
                  dispatch({ type: 'playlist/prev', inputId: input.id })
                }}
              >
                ‹
              </button>
              <span
                className="vmix-card-nav-label"
                title={`Track ${(input.source.playlistIndex ?? 0) + 1} of ${input.source.playlistItems?.length ?? 0}`}
              >
                {(input.source.playlistIndex ?? 0) + 1}/{input.source.playlistItems?.length ?? 0}
              </span>
              <button
                className="vmix-card-btn vmix-card-btn--nav"
                title="Next Playlist Track"
                onClick={(e) => {
                  e.stopPropagation()
                  dispatch({ type: 'playlist/next', inputId: input.id })
                }}
              >
                ›
              </button>
            </div>
          </>
        ) : (
          <>
            <button
              className="vmix-card-btn vmix-card-btn--quick"
              onClick={handleQuickPlay}
              title="Quick Play to Program"
            >
              <IconPlay size={10} style={{ flexShrink: 0 }} />
              <span>Quick</span>
            </button>
            {input.kind === 'title' && input.source.titleData ? (() => {
              const cur = input.source.titleData.currentRow ?? input.source.titleData.rowIndex ?? 0
              return (
                <div className="vmix-card-nav-group">
                  <button
                    className="vmix-card-btn vmix-card-btn--nav"
                    title="Previous Data Row"
                    disabled={cur <= 0}
                    onClick={(e) => {
                      e.stopPropagation()
                      dispatch({ type: 'title/prevDataRow', inputId: input.id })
                    }}
                  >
                    ‹
                  </button>
                  <span
                    className="vmix-card-nav-label"
                    style={{ color: '#f59e0b' }}
                    title={`Data Row ${cur + 1} of ${input.source.titleData.rows.length}`}
                  >
                    R{cur + 1}
                  </span>
                  <button
                    className="vmix-card-btn vmix-card-btn--nav"
                    title="Next Data Row"
                    disabled={cur >= input.source.titleData.rows.length - 1}
                    onClick={(e) => {
                      e.stopPropagation()
                      dispatch({ type: 'title/nextDataRow', inputId: input.id })
                    }}
                  >
                    ›
                  </button>
                </div>
              )
            })() : input.source.scripture ? (() => {
              const sc = input.source.scripture
              const rawBook = sc.book ?? 'John'
              const bookShort = rawBook.length > 5 ? rawBook.slice(0, 4) + '.' : rawBook
              const refLabel = `${bookShort} ${sc.chapter ?? 1}:${sc.verse ?? 1}`
              const translation = sc.translation ?? 'NIV'
              const maxCh = getMaxChapters(rawBook)
              const curCh = sc.chapter ?? 1
              const maxV = getMaxVerses(rawBook, curCh)
              const curV = sc.verse ?? 1
              const versePreview = getVerseText(rawBook, curCh, curV, translation)

              return (
                <div style={{ position: 'relative' }}>
                  <div className="vmix-card-nav-group vmix-card-nav-group--scripture">
                    <button
                      type="button"
                      className="vmix-card-btn vmix-card-btn--nav"
                      title="Previous Chapter («)"
                      onClick={(e) => {
                        e.stopPropagation()
                        dispatch({ type: 'scripture/prevChapter', inputId: input.id })
                      }}
                    >
                      «
                    </button>
                    <button
                      type="button"
                      className="vmix-card-btn vmix-card-btn--nav"
                      title="Previous Verse (‹)"
                      onClick={(e) => {
                        e.stopPropagation()
                        dispatch({ type: 'scripture/prevVerse', inputId: input.id })
                      }}
                    >
                      ‹
                    </button>
                    <button
                      ref={verseBtnRef}
                      type="button"
                      className={`vmix-card-nav-label vmix-card-nav-label--btn ${showVersePicker ? 'is-active' : ''}`}
                      style={{ color: '#38bdf8', fontWeight: 700 }}
                      title={`${sc.book} ${sc.chapter}:${sc.verse} [${translation}] (Click to open Quick Bible Navigator)`}
                      onClick={(e) => {
                        e.stopPropagation()
                        if (!showVersePicker && verseBtnRef.current) {
                          const rect = verseBtnRef.current.getBoundingClientRect()
                          const popoverWidth = 320
                          const popoverHeight = 310
                          let left = rect.left
                          if (left + popoverWidth > window.innerWidth - 10) {
                            left = window.innerWidth - popoverWidth - 10
                          }
                          if (left < 10) left = 10
                          let top = rect.top - popoverHeight - 8
                          if (top < 10) {
                            top = Math.min(rect.bottom + 8, window.innerHeight - popoverHeight - 10)
                          }
                          setPopoverCoords({ top, left })
                        }
                        setShowVersePicker((v) => !v)
                      }}
                    >
                      {refLabel}
                    </button>
                    <button
                      type="button"
                      className="vmix-card-btn vmix-card-btn--nav"
                      title="Next Verse (›)"
                      onClick={(e) => {
                        e.stopPropagation()
                        dispatch({ type: 'scripture/nextVerse', inputId: input.id })
                      }}
                    >
                      ›
                    </button>
                    <button
                      type="button"
                      className="vmix-card-btn vmix-card-btn--nav"
                      title="Next Chapter (»)"
                      onClick={(e) => {
                        e.stopPropagation()
                        dispatch({ type: 'scripture/nextChapter', inputId: input.id })
                      }}
                    >
                      »
                    </button>
                  </div>

                  {/* Inline Quick Bible Navigator Popover (Portaled to break out of card overflow) */}
                  {showVersePicker && typeof document !== 'undefined' && createPortal(
                    <div
                      style={{ position: 'fixed', inset: 0, zIndex: 99998 }}
                      onClick={(e) => { e.stopPropagation(); setShowVersePicker(false) }}
                      onContextMenu={(e) => { e.preventDefault(); e.stopPropagation(); setShowVersePicker(false) }}
                    >
                      <div
                        className="vmix-verse-popover"
                        onClick={(e) => e.stopPropagation()}
                        style={{
                          position: 'fixed',
                          top: popoverCoords?.top ?? 100,
                          left: popoverCoords?.left ?? 100,
                          width: 320,
                          background: '#0f172a',
                          border: '1px solid #0284c7',
                          borderRadius: 6,
                          boxShadow: '0 10px 25px -5px rgba(0,0,0,0.8), 0 0 10px rgba(2,132,199,0.3)',
                          padding: 10,
                          zIndex: 99999,
                          color: '#f8fafc',
                          fontSize: 11
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8, borderBottom: '1px solid #1e293b', paddingBottom: 6 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 700, color: '#38bdf8', fontSize: 12 }}>
                            <span>📖</span>
                            <span>{rawBook} {curCh}:{curV}</span>
                            <span style={{ fontSize: 10, color: '#94a3b8', background: '#1e293b', padding: '1px 5px', borderRadius: 3 }}>
                              {translation}
                            </span>
                          </div>
                          <button
                            type="button"
                            className="vmix-btn-close"
                            style={{ background: 'transparent', border: 'none', color: '#94a3b8', cursor: 'pointer', fontSize: 14 }}
                            onClick={() => setShowVersePicker(false)}
                          >
                            ✕
                          </button>
                        </div>

                        {/* Quick Citation Jump */}
                        <div style={{ marginBottom: 8 }}>
                          <div style={{ display: 'flex', gap: 4 }}>
                            <input
                              type="text"
                              placeholder="Jump e.g. Rom 8:28..."
                              value={quickJumpText}
                              onChange={(e) => setQuickJumpText(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault()
                                  const ref = parseReference(quickJumpText)
                                  if (ref) {
                                    dispatch({
                                      type: 'scripture/setVerse',
                                      inputId: input.id,
                                      book: ref.book,
                                      chapter: ref.chapter,
                                      verse: ref.verse,
                                      translation
                                    })
                                    setQuickJumpText('')
                                  }
                                }
                              }}
                              style={{
                                flex: 1,
                                background: '#1e293b',
                                border: '1px solid #334155',
                                borderRadius: 3,
                                color: '#fff',
                                padding: '4px 6px',
                                fontSize: 11
                              }}
                            />
                            <button
                              type="button"
                              className="vmix-preset-btn"
                              style={{ padding: '3px 8px', fontSize: 10, whiteSpace: 'nowrap' }}
                              onClick={() => {
                                const ref = parseReference(quickJumpText)
                                if (ref) {
                                  dispatch({
                                    type: 'scripture/setVerse',
                                    inputId: input.id,
                                    book: ref.book,
                                    chapter: ref.chapter,
                                    verse: ref.verse,
                                    translation
                                  })
                                  setQuickJumpText('')
                                }
                              }}
                            >
                              Go
                            </button>
                          </div>
                        </div>

                        {/* Book & Translation Row */}
                        <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: 6, marginBottom: 8 }}>
                          <div>
                            <label style={{ display: 'block', fontSize: 9, color: '#94a3b8', marginBottom: 2 }}>BOOK</label>
                            <select
                              value={rawBook}
                              onChange={(e) => {
                                const newBook = e.target.value
                                const maxC = getMaxChapters(newBook)
                                const safeC = Math.min(curCh, maxC)
                                const maxVers = getMaxVerses(newBook, safeC)
                                const safeV = Math.min(curV, maxVers)
                                dispatch({
                                  type: 'scripture/setVerse',
                                  inputId: input.id,
                                  book: newBook,
                                  chapter: safeC,
                                  verse: safeV,
                                  translation
                                })
                              }}
                              style={{ width: '100%', background: '#1e293b', border: '1px solid #334155', color: '#fff', padding: '3px 4px', borderRadius: 3, fontSize: 11 }}
                            >
                              <optgroup label="New Testament">
                                {BIBLE_CANON.NT.map((b) => (
                                  <option key={b} value={b}>{b}</option>
                                ))}
                              </optgroup>
                              <optgroup label="Old Testament">
                                {BIBLE_CANON.OT.map((b) => (
                                  <option key={b} value={b}>{b}</option>
                                ))}
                              </optgroup>
                            </select>
                          </div>

                          <div>
                            <label style={{ display: 'block', fontSize: 9, color: '#94a3b8', marginBottom: 2 }}>VERSION</label>
                            <select
                              value={translation}
                              onChange={(e) => {
                                dispatch({
                                  type: 'scripture/setVerse',
                                  inputId: input.id,
                                  book: rawBook,
                                  chapter: curCh,
                                  verse: curV,
                                  translation: e.target.value
                                })
                              }}
                              style={{ width: '100%', background: '#1e293b', border: '1px solid #334155', color: '#fff', padding: '3px 4px', borderRadius: 3, fontSize: 11 }}
                            >
                              <option value="NIV">NIV</option>
                              <option value="KJV">KJV</option>
                              <option value="ESV">ESV</option>
                              <option value="NKJV">NKJV</option>
                            </select>
                          </div>
                        </div>

                        {/* Chapter & Verse Steppers */}
                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6, marginBottom: 8 }}>
                          <div>
                            <label style={{ display: 'block', fontSize: 9, color: '#94a3b8', marginBottom: 2 }}>
                              CHAPTER (1–{maxCh})
                            </label>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 2 }}>
                              <button
                                type="button"
                                className="vmix-card-btn vmix-card-btn--nav"
                                disabled={curCh <= 1}
                                onClick={() => {
                                  dispatch({
                                    type: 'scripture/setVerse',
                                    inputId: input.id,
                                    book: rawBook,
                                    chapter: Math.max(1, curCh - 1),
                                    verse: 1,
                                    translation
                                  })
                                }}
                                style={{ width: 22, height: 22 }}
                              >
                                ‹
                              </button>
                              <input
                                type="number"
                                min={1}
                                max={maxCh}
                                value={curCh}
                                onChange={(e) => {
                                  const val = Math.max(1, Math.min(maxCh, Number(e.target.value) || 1))
                                  const maxVers = getMaxVerses(rawBook, val)
                                  dispatch({
                                    type: 'scripture/setVerse',
                                    inputId: input.id,
                                    book: rawBook,
                                    chapter: val,
                                    verse: Math.min(curV, maxVers),
                                    translation
                                  })
                                }}
                                style={{ flex: 1, width: 36, textAlign: 'center', background: '#1e293b', border: '1px solid #334155', color: '#fff', borderRadius: 3, fontSize: 11, padding: 2 }}
                              />
                              <button
                                type="button"
                                className="vmix-card-btn vmix-card-btn--nav"
                                disabled={curCh >= maxCh}
                                onClick={() => {
                                  dispatch({
                                    type: 'scripture/setVerse',
                                    inputId: input.id,
                                    book: rawBook,
                                    chapter: Math.min(maxCh, curCh + 1),
                                    verse: 1,
                                    translation
                                  })
                                }}
                                style={{ width: 22, height: 22 }}
                              >
                                ›
                              </button>
                            </div>
                          </div>

                          <div>
                            <label style={{ display: 'block', fontSize: 9, color: '#94a3b8', marginBottom: 2 }}>
                              VERSE (1–{maxV})
                            </label>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 2 }}>
                              <button
                                type="button"
                                className="vmix-card-btn vmix-card-btn--nav"
                                disabled={curV <= 1}
                                onClick={() => {
                                  dispatch({
                                    type: 'scripture/setVerse',
                                    inputId: input.id,
                                    book: rawBook,
                                    chapter: curCh,
                                    verse: Math.max(1, curV - 1),
                                    translation
                                  })
                                }}
                                style={{ width: 22, height: 22 }}
                              >
                                ‹
                              </button>
                              <input
                                type="number"
                                min={1}
                                max={maxV}
                                value={curV}
                                onChange={(e) => {
                                  const val = Math.max(1, Math.min(maxV, Number(e.target.value) || 1))
                                  dispatch({
                                    type: 'scripture/setVerse',
                                    inputId: input.id,
                                    book: rawBook,
                                    chapter: curCh,
                                    verse: val,
                                    translation
                                  })
                                }}
                                style={{ flex: 1, width: 36, textAlign: 'center', background: '#1e293b', border: '1px solid #334155', color: '#fff', borderRadius: 3, fontSize: 11, padding: 2 }}
                              />
                              <button
                                type="button"
                                className="vmix-card-btn vmix-card-btn--nav"
                                disabled={curV >= maxV}
                                onClick={() => {
                                  dispatch({
                                    type: 'scripture/setVerse',
                                    inputId: input.id,
                                    book: rawBook,
                                    chapter: curCh,
                                    verse: Math.min(maxV, curV + 1),
                                    translation
                                  })
                                }}
                                style={{ width: 22, height: 22 }}
                              >
                                ›
                              </button>
                            </div>
                          </div>
                        </div>

                        {/* Live Verse Text Preview */}
                        <div
                          style={{
                            background: '#090d16',
                            border: '1px solid #1e293b',
                            borderRadius: 4,
                            padding: 6,
                            maxHeight: 70,
                            overflowY: 'auto',
                            fontStyle: 'italic',
                            color: '#cbd5e1',
                            fontSize: 10,
                            lineHeight: 1.4,
                            marginBottom: 8
                          }}
                        >
                          &ldquo;{versePreview}&rdquo;
                        </div>

                        {/* Bottom Footer Actions */}
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderTop: '1px solid #1e293b', paddingTop: 6 }}>
                          <button
                            type="button"
                            className="vmix-preset-btn"
                            style={{ padding: '3px 8px', fontSize: 10 }}
                            onClick={() => {
                              setShowVersePicker(false)
                              onOpenSettings(input.id)
                            }}
                          >
                            ⚙ Bible Settings...
                          </button>
                          <button
                            type="button"
                            className="vmix-preset-btn"
                            style={{ padding: '3px 8px', fontSize: 10 }}
                            onClick={() => setShowVersePicker(false)}
                          >
                            Done
                          </button>
                        </div>
                      </div>
                    </div>,
                    document.body
                  )}
                </div>
              )
            })() : input.kind === 'title' && input.source.song ? (() => {
              const song = input.source.song
              const total = song.lyrics?.length ?? 1
              const cur = (song.activeSlideIndex ?? 0) + 1
              return (
                <div className="vmix-card-nav-group">
                  <button
                    type="button"
                    className="vmix-card-btn vmix-card-btn--nav"
                    title="Previous Song Verse / Slide"
                    onClick={(e) => {
                      e.stopPropagation()
                      dispatch({ type: 'song/prevSlide', inputId: input.id })
                    }}
                  >
                    ‹
                  </button>
                  <button
                    type="button"
                    className="vmix-card-nav-label vmix-card-nav-label--btn"
                    style={{ color: '#10b981' }}
                    title={`Song Slide ${cur} of ${total} (Click for Song Settings)`}
                    onClick={(e) => {
                      e.stopPropagation()
                      onOpenSettings(input.id)
                    }}
                  >
                    S{cur}/{total}
                  </button>
                  <button
                    type="button"
                    className="vmix-card-btn vmix-card-btn--nav"
                    title="Next Song Verse / Slide"
                    onClick={(e) => {
                      e.stopPropagation()
                      dispatch({ type: 'song/nextSlide', inputId: input.id })
                    }}
                  >
                    ›
                  </button>
                </div>
              )
            })() : input.kind === 'title' ? (
              <button
                type="button"
                className="vmix-card-btn vmix-card-btn--title-edit"
                onClick={(e) => {
                  e.stopPropagation()
                  onOpenTitleEditor?.(input.id)
                }}
                title="Title Editor — Edit Headline, Subtitle, Scores, and Timers"
              >
                <IconType size={10} style={{ flexShrink: 0 }} />
                <span>Edit</span>
              </button>
            ) : (
              <button
                className={`vmix-card-btn ${input.paused ? 'is-paused' : ''}`}
                onClick={handleTogglePause}
                title={input.paused ? 'Live Freeze ON (click to unfreeze)' : 'Live Freeze (click to freeze)'}
              >
                {input.paused ? (
                  <>
                    <IconPlay size={10} style={{ flexShrink: 0 }} />
                    <span>Live</span>
                  </>
                ) : (
                  <>
                    <IconPause size={10} style={{ flexShrink: 0 }} />
                    <span>Freeze</span>
                  </>
                )}
              </button>
            )}
          </>
        )}
      </div>

      {/* Control Buttons: Row 2 */}
      <div className="vmix-card__btn-row vmix-card__btn-row--bottom">
        {/* Left: All ten overlay channels, 5x2 compact grid */}
        <div className="vmix-card-ovl-grid">
          {OVERLAY_CHANNELS.map((ch) => {
            let isAssigned = false
            let isOnAir = false
            if (assignedOverlays && activeOverlays) {
              isAssigned = assignedOverlays.includes(ch)
              isOnAir = activeOverlays.includes(ch)
            } else if (state) {
              const overlay = state.overlays.find((o) => o.channel === ch)
              isAssigned = overlay?.inputId === input.id
              isOnAir = isAssigned && Boolean(overlay?.active)
            }
            return (
              <button
                key={ch}
                className={`vmix-card-ovl-btn ${isOnAir ? 'is-active' : isAssigned ? 'is-assigned' : ''}`}
                onClick={(e) => handleAssignOverlay(e, ch)}
                title={
                  isOnAir
                    ? `Overlay ${ch}: ON AIR on Program (Click to take OFF AIR)`
                    : isAssigned
                    ? `Overlay ${ch}: Assigned (Click to toggle)`
                    : `Overlay ${ch}: Take ON AIR on Program`
                }
              >
                {ch}
              </button>
            )
          })}
        </div>

        {/* Right: Dedicated Audio & Transport Controls Stack */}
        <div className="vmix-card-ctrl-stack">
          {/* Top row of stack: Audio toggle */}
          <button
            className={`vmix-card-audio-btn ${isAudioActive ? 'is-active' : 'is-muted'}`}
            onClick={handleToggleAudio}
            title={
              !activeChannel
                ? 'No audio track active (Click to enable audio channel)'
                : activeChannel.muted
                ? 'Muted (manual) — click to unmute'
                : audioSilencedByAfv
                  ? 'Silent while off air (AFV) — click to mute manually'
                  : 'Audio ON (click to mute)'
            }
          >
            {isAudioActive ? <IconVolumeMax size={11} style={{ flexShrink: 0 }} /> : <IconVolumeMute size={11} style={{ flexShrink: 0 }} />}
            <span>{!activeChannel ? 'NO AUDIO' : isAudioActive ? 'AUDIO' : 'MUTED'}</span>
          </button>

          {/* Bottom row of stack: AFV and Pause/Play */}
          <div className="vmix-card-ctrl-subrow">
            {activeChannel ? (
              <button
                className={`vmix-card-afv-btn ${activeChannel.afv ? 'is-active' : ''}`}
                onClick={(e) => {
                  e.stopPropagation()
                  dispatch({ type: 'audio/toggleAfv', inputId: input.id })
                }}
                title={
                  activeChannel.afv
                    ? 'Audio Follow Video ON (auto-mutes when off-air)'
                    : 'Audio Follow Video OFF (click to enable)'
                }
              >
                AFV
              </button>
            ) : null}

            <button
              className={`vmix-card-pause-btn ${input.paused ? 'is-paused' : 'is-playing'}`}
              onClick={handleTogglePause}
              title={input.paused ? 'Resume playback' : 'Pause playback'}
              aria-label={input.paused ? 'Play' : 'Pause'}
            >
              {input.paused ? <IconPlay size={12} style={{ flexShrink: 0 }} /> : <IconPause size={12} style={{ flexShrink: 0 }} />}
            </button>
          </div>
        </div>
      </div>
      {contextMenu && typeof document !== 'undefined' && createPortal(
        <div
          style={{ position: 'fixed', inset: 0, zIndex: 99998 }}
          onClick={(e) => { e.stopPropagation(); setContextMenu(null) }}
          onContextMenu={(e) => { e.preventDefault(); e.stopPropagation(); setContextMenu(null) }}
        >
          <div
            className="vmix-input-context-menu"
            style={{
              position: 'fixed',
              left: Math.min(contextMenu.x, window.innerWidth - 200),
              top: Math.min(contextMenu.y, window.innerHeight - 300),
              zIndex: 99999
            }}
            onClick={(e) => e.stopPropagation()}
            onMouseDown={(e) => e.stopPropagation()}
          >
            <button onClick={() => { handleCardClick(); setContextMenu(null) }}>
              Send to Preview
            </button>
            <button onClick={() => { handleCardDoubleClick(); setContextMenu(null) }}>
              Cut to Program
            </button>
            <button onClick={() => { handleQuickPlay({ stopPropagation: () => undefined } as React.MouseEvent); setContextMenu(null) }}>
              Quick Play
            </button>
            <div className="vmix-input-context-menu__sep" />
            {input.kind === 'title' && (
              <button
                onClick={() => {
                  onOpenTitleEditor?.(input.id)
                  setContextMenu(null)
                }}
              >
                Title Editor…
              </button>
            )}
            {(input.kind === 'photos' || Boolean(input.source.photos)) && (
              <button
                onClick={() => {
                  onOpenSlideShowSettings?.(input.id)
                  setContextMenu(null)
                }}
              >
                SlideShow Settings…
              </button>
            )}
            <button
              onClick={() => {
                dispatch({ type: 'input/createVirtual', inputId: input.id })
                setContextMenu(null)
              }}
            >
              Create Virtual Input
            </button>
            <button
              onClick={() => {
                dispatch({ type: 'input/toggleCollapse', inputId: input.id })
                setContextMenu(null)
              }}
            >
              {input.collapsed ? 'Expand Input' : 'Collapse Input'}
            </button>
            <div className="vmix-input-context-menu__sep" />
            {input.source.filePath && (
              <button
                onClick={async () => {
                  setContextMenu(null)
                  try {
                    const newPath = await window.openmix?.pickFile?.({
                      title: `Relink ${input.name}`,
                      filters: [{ name: 'Media Files', extensions: ['mp4', 'mov', 'mkv', 'avi', 'webm', 'ts', 'mp3', 'wav', 'aac', 'flac', 'png', 'jpg'] }]
                    })
                    if (newPath) {
                      const fileName = newPath.split(/[/\\]/).pop() || input.name
                      dispatch({
                        type: 'input/patch',
                        inputId: input.id,
                        patch: { source: { ...input.source, filePath: newPath }, name: fileName }
                      })
                    }
                  } catch {
                    // Cancelled
                  }
                }}
              >
                Relink File…
              </button>
            )}
            <button onClick={() => { onOpenSettings(input.id); setContextMenu(null) }}>
              Input Settings…
            </button>
            <button onClick={takeSnapshot} disabled={!canvasRef.current}>
              Take Snapshot (PNG)
            </button>
            <button onClick={() => { pushClosedInput(input); dispatch({ type: 'input/remove', inputId: input.id }); setContextMenu(null) }}>
              Close Input
            </button>
          </div>
        </div>,
        document.body
      )}
    </div>
  )
}

function renderInputKindIcon(kind: string): React.JSX.Element {
  switch (kind) {
    case 'camera':
      return <IconCamera size={12} />
    case 'screen':
      return <IconMonitor size={12} />
    case 'file':
      return <IconVideo size={12} />
    case 'image':
      return <IconImage size={12} />
    case 'colour':
      return <IconPalette size={12} />
    case 'title':
      return <IconType size={12} />
    case 'countdown':
      return <IconRecent size={12} />
    case 'audio':
      return <IconMic size={12} />
    case 'playlist':
      return <IconLayers size={12} />
    case 'browser':
      return <IconMonitor size={12} />
    case 'stream':
      return <IconMonitor size={12} />
    case 'videodelay':
      return <IconVideo size={12} />
    case 'virtualset':
      return <IconLayers size={12} />
    case 'call':
      return <IconCamera size={12} />
    case 'mix':
      return <IconLayers size={12} />
    case 'photos':
      return <IconImage size={12} />
    default:
      return <IconMonitor size={12} />
  }
}

function vMixInputCardPropsAreEqual(prev: VMixInputCardProps, next: VMixInputCardProps): boolean {
  if (prev.input !== next.input) return false
  if (prev.index !== next.index) return false
  if (prev.isProgram !== next.isProgram) return false
  if (prev.isPreview !== next.isPreview) return false
  if (prev.totalInputs !== next.totalInputs) return false
  if (prev.failure !== next.failure) return false
  if (prev.audioChannel !== next.audioChannel) return false

  if (prev.assignedOverlays && next.assignedOverlays) {
    if (prev.assignedOverlays.length !== next.assignedOverlays.length) return false
    for (let i = 0; i < prev.assignedOverlays.length; i++) {
      if (prev.assignedOverlays[i] !== next.assignedOverlays[i]) return false
    }
  }
  if (prev.activeOverlays && next.activeOverlays) {
    if (prev.activeOverlays.length !== next.activeOverlays.length) return false
    for (let i = 0; i < prev.activeOverlays.length; i++) {
      if (prev.activeOverlays[i] !== next.activeOverlays[i]) return false
    }
  }

  if (prev.state !== next.state) {
    if (!prev.audioChannel && prev.state && next.state) {
      const prevCh = prev.state.audio.channels.find((c) => c.inputId === prev.input.id)
      const nextCh = next.state.audio.channels.find((c) => c.inputId === next.input.id)
      if (prevCh !== nextCh) return false
    }
    if (prev.totalInputs === undefined && prev.state && next.state) {
      if (prev.state.inputs.length !== next.state.inputs.length) return false
    }
    if (!prev.assignedOverlays && prev.state && next.state) {
      const prevOvl = prev.state.overlays.filter((o) => o.inputId === prev.input.id)
      const nextOvl = next.state.overlays.filter((o) => o.inputId === next.input.id)
      if (prevOvl.length !== nextOvl.length) return false
      for (let i = 0; i < prevOvl.length; i++) {
        if (prevOvl[i]?.channel !== nextOvl[i]?.channel || prevOvl[i]?.active !== nextOvl[i]?.active) return false
      }
    }
  }

  return true
}

export const VMixInputCard = memo(VMixInputCardComponent, vMixInputCardPropsAreEqual)

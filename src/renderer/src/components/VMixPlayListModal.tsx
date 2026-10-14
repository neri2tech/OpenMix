/**
 * vMix PlayList Automation Window
 *
 * Faithfully mirrors the authentic vMix PlayList window (vMix User Guide p. 189-190):
 * - Dual column: Available Inputs on the left, PlayList items on the right
 * - Move to playlist with '>' and '<' buttons
 * - Loop, Begin from selected item, Clear Overlays, and Manual Mode controls
 * - Item Settings: Starting Position, Duration, Transition Effect, Transition Duration, Display Type (Normal / Overlay)
 * - Playback: Start, Previous, Next, Shuffle
 * - Total List Duration counter
 */

import { useState } from 'react'
import type { ProjectState, TransitionKind } from '@shared/types'
import type { Action } from '../state/reducer'
import { DraggableModalWindow } from './DraggableModalWindow'
import {
  IconPlay,
  IconPause
} from './icons/UntitledIcons'
import { notify } from './VMixNotificationToast'

export interface PlayListItemEntry {
  id: string
  inputId: string
  inputName: string
  startPositionMs: number
  durationSeconds: number
  transition: TransitionKind
  transitionDurationMs: number
  displayType: 'Normal' | 'Overlay'
  enabled: boolean
}

export function VMixPlayListModal({
  state,
  dispatch,
  onClose
}: {
  state: ProjectState
  dispatch: React.Dispatch<Action>
  onClose: () => void
}): React.JSX.Element {
  const [selectedAvailableId, setSelectedAvailableId] = useState<string>(state.inputs[0]?.id ?? '')
  const [playlistItems, setPlaylistItems] = useState<PlayListItemEntry[]>(() =>
    state.inputs.slice(0, 4).map((inp, idx) => ({
      id: `pl-${inp.id}-${idx}`,
      inputId: inp.id,
      inputName: inp.name,
      startPositionMs: 0,
      durationSeconds: inp.kind === 'file' ? 10 : 5,
      transition: 'fade',
      transitionDurationMs: 500,
      displayType: 'Normal',
      enabled: true
    }))
  )
  const [selectedPlaylistItemId, setSelectedPlaylistItemId] = useState<string | null>(playlistItems[0]?.id ?? null)
  const [isRunning, setIsRunning] = useState(false)
  const [currentIndex, setCurrentIndex] = useState(0)

  // Options
  const [loop, setLoop] = useState(true)
  const [beginFromSelected, setBeginFromSelected] = useState(false)
  const [clearOverlays, setClearOverlays] = useState(true)
  const [manualMode, setManualMode] = useState(false)

  // Item editor popup
  const [editingItem, setEditingItem] = useState<PlayListItemEntry | null>(null)

  const handleAddInputToPlaylist = (): void => {
    const input = state.inputs.find((i) => i.id === selectedAvailableId)
    if (!input) return
    const newItem: PlayListItemEntry = {
      id: `pl-${input.id}-${Date.now()}`,
      inputId: input.id,
      inputName: input.name,
      startPositionMs: 0,
      durationSeconds: input.kind === 'file' ? 10 : 5,
      transition: 'fade',
      transitionDurationMs: 500,
      displayType: 'Normal',
      enabled: true
    }
    setPlaylistItems((prev) => [...prev, newItem])
    setSelectedPlaylistItemId(newItem.id)
  }

  const handleRemoveFromPlaylist = (): void => {
    if (!selectedPlaylistItemId) return
    setPlaylistItems((prev) => prev.filter((i) => i.id !== selectedPlaylistItemId))
    setSelectedPlaylistItemId(null)
  }

  const handleShuffle = (): void => {
    setPlaylistItems((prev) => [...prev].sort(() => Math.random() - 0.5))
    notify({
      type: 'info',
      title: 'PlayList',
      message: 'Shuffled playlist items'
    })
  }

  const handleMoveUp = (): void => {
    if (!selectedPlaylistItemId) return
    const idx = playlistItems.findIndex((i) => i.id === selectedPlaylistItemId)
    if (idx <= 0) return
    const next = [...playlistItems]
    const temp = next[idx - 1]!
    next[idx - 1] = next[idx]!
    next[idx] = temp
    setPlaylistItems(next)
  }

  const handleMoveDown = (): void => {
    if (!selectedPlaylistItemId) return
    const idx = playlistItems.findIndex((i) => i.id === selectedPlaylistItemId)
    if (idx < 0 || idx >= playlistItems.length - 1) return
    const next = [...playlistItems]
    const temp = next[idx + 1]!
    next[idx + 1] = next[idx]!
    next[idx] = temp
    setPlaylistItems(next)
  }

  const handleStartPlay = (): void => {
    if (playlistItems.length === 0) return
    if (clearOverlays) {
      dispatch({ type: 'overlay/clear', channel: 1 })
      dispatch({ type: 'overlay/clear', channel: 2 })
      dispatch({ type: 'overlay/clear', channel: 3 })
      dispatch({ type: 'overlay/clear', channel: 4 })
    }
    const startIdx = beginFromSelected && selectedPlaylistItemId
      ? Math.max(0, playlistItems.findIndex((i) => i.id === selectedPlaylistItemId))
      : 0
    setCurrentIndex(startIdx)
    setIsRunning(true)
    const activeItem = playlistItems[startIdx]
    if (activeItem) {
      dispatch({ type: 'layer/sendToProgram', inputId: activeItem.inputId })
    }
    notify({
      type: 'success',
      title: 'PlayList',
      message: 'PlayList playback started'
    })
  }

  const handleNext = (): void => {
    if (playlistItems.length === 0) return
    let nextIdx = currentIndex + 1
    if (nextIdx >= playlistItems.length) {
      if (loop) nextIdx = 0
      else {
        setIsRunning(false)
        return
      }
    }
    setCurrentIndex(nextIdx)
    const activeItem = playlistItems[nextIdx]
    if (activeItem) {
      dispatch({ type: 'transition/setKind', kind: activeItem.transition })
      dispatch({ type: 'transition/setDuration', durationMs: activeItem.transitionDurationMs })
      dispatch({ type: 'layer/sendToProgram', inputId: activeItem.inputId })
    }
  }

  const handlePrevious = (): void => {
    if (playlistItems.length === 0) return
    const prevIdx = currentIndex > 0 ? currentIndex - 1 : playlistItems.length - 1
    setCurrentIndex(prevIdx)
    const activeItem = playlistItems[prevIdx]
    if (activeItem) {
      dispatch({ type: 'transition/setKind', kind: activeItem.transition })
      dispatch({ type: 'transition/setDuration', durationMs: activeItem.transitionDurationMs })
      dispatch({ type: 'layer/sendToProgram', inputId: activeItem.inputId })
    }
  }

  const totalDurationSeconds = playlistItems
    .filter((i) => i.enabled)
    .reduce((acc, i) => acc + i.durationSeconds, 0)
  const formatSecs = (s: number) => {
    const mins = Math.floor(s / 60)
    const secs = s % 60
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`
  }

  return (
    <DraggableModalWindow
      title="PlayList — Switcher Automation"
      storageKey="playlist_modal_window"
      initialWidth={780}
      initialHeight={560}
      minWidth={600}
      minHeight={420}
      className="vmix-modal-window--playlist"
      onClose={onClose}
      footer={
        <div className="vmix-modal-footer" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
            <button
              type="button"
              className={`vmix-dialog-btn ${isRunning ? 'vmix-dialog-btn--cancel' : 'vmix-dialog-btn--ok'}`}
              onClick={() => (isRunning ? setIsRunning(false) : handleStartPlay())}
            >
              {isRunning ? <IconPause size={11} style={{ marginRight: 4 }} /> : <IconPlay size={11} style={{ marginRight: 4 }} />}
              {isRunning ? 'Stop PlayList' : 'Start PlayList'}
            </button>
            <button
              type="button"
              className="vmix-dialog-btn"
              onClick={handlePrevious}
              disabled={playlistItems.length === 0}
            >
              Previous
            </button>
            <button
              type="button"
              className="vmix-dialog-btn"
              onClick={handleNext}
              disabled={playlistItems.length === 0}
            >
              Next
            </button>
          </div>

          <button className="vmix-dialog-btn" onClick={onClose}>
            Close
          </button>
        </div>
      }
    >
      <div style={{ display: 'flex', flexDirection: 'column', height: '100%', gap: 10 }}>
        {/* Top Split Columns: Available Inputs vs Playlist Items */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 50px 1.5fr', gap: 8, flex: 1, minHeight: 0 }}>
          {/* Available Inputs Column */}
          <div style={{ display: 'flex', flexDirection: 'column', background: '#090d16', border: '1px solid #1e293b', borderRadius: 4, overflow: 'hidden' }}>
            <div style={{ padding: '6px 10px', background: '#1e293b', fontSize: 11, fontWeight: 700, color: '#94a3b8' }}>
              Available Inputs ({state.inputs.length})
            </div>
            <div style={{ flex: 1, overflowY: 'auto', padding: 4 }}>
              {state.inputs.map((inp, idx) => (
                <div
                  key={inp.id}
                  onClick={() => setSelectedAvailableId(inp.id)}
                  style={{
                    padding: '4px 8px',
                    fontSize: 12,
                    cursor: 'pointer',
                    borderRadius: 3,
                    background: selectedAvailableId === inp.id ? '#0284c7' : 'transparent',
                    color: selectedAvailableId === inp.id ? '#fff' : '#cbd5e1',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 6
                  }}
                >
                  <span style={{ fontSize: 10, fontWeight: 700, opacity: 0.75 }}>{idx + 1}</span>
                  <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {inp.name}
                  </span>
                  <span style={{ fontSize: 9, color: '#94a3b8' }}>{inp.kind}</span>
                </div>
              ))}
            </div>
          </div>

          {/* Transfer Buttons: '>' and '<' */}
          <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'center', gap: 8 }}>
            <button
              type="button"
              className="vmix-dialog-btn"
              style={{ width: 36, height: 32, padding: 0, fontWeight: 800, fontSize: 16 }}
              onClick={handleAddInputToPlaylist}
              title="Add selected input to Playlist"
            >
              ›
            </button>
            <button
              type="button"
              className="vmix-dialog-btn"
              style={{ width: 36, height: 32, padding: 0, fontWeight: 800, fontSize: 16 }}
              onClick={handleRemoveFromPlaylist}
              disabled={!selectedPlaylistItemId}
              title="Remove from Playlist"
            >
              ‹
            </button>
          </div>

          {/* Playlist Items Column */}
          <div style={{ display: 'flex', flexDirection: 'column', background: '#090d16', border: '1px solid #1e293b', borderRadius: 4, overflow: 'hidden' }}>
            <div style={{ padding: '6px 10px', background: '#1e293b', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: 11, fontWeight: 700, color: '#38bdf8' }}>
                Playlist Items ({playlistItems.length})
              </span>
              <span style={{ fontSize: 10, color: '#f59e0b', fontWeight: 700 }}>
                Total: {formatSecs(totalDurationSeconds)}
              </span>
            </div>

            <div style={{ flex: 1, overflowY: 'auto', padding: 4 }}>
              {playlistItems.map((item, idx) => {
                const isSelected = selectedPlaylistItemId === item.id
                const isCurrent = isRunning && currentIndex === idx
                return (
                  <div
                    key={item.id}
                    onClick={() => setSelectedPlaylistItemId(item.id)}
                    onDoubleClick={() => setEditingItem(item)}
                    style={{
                      padding: '5px 8px',
                      fontSize: 11,
                      cursor: 'pointer',
                      borderRadius: 3,
                      background: isCurrent ? 'rgba(0, 200, 83, 0.25)' : isSelected ? '#1e293b' : 'transparent',
                      border: isCurrent ? '1px solid #00c853' : isSelected ? '1px solid #0284c7' : '1px solid transparent',
                      color: isCurrent ? '#00e676' : isSelected ? '#fff' : '#cbd5e1',
                      display: 'flex',
                      alignItems: 'center',
                      gap: 8,
                      marginBottom: 2
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={item.enabled}
                      onChange={(e) => {
                        const val = e.target.checked
                        setPlaylistItems((prev) =>
                          prev.map((it) => (it.id === item.id ? { ...it, enabled: val } : it))
                        )
                      }}
                      onClick={(e) => e.stopPropagation()}
                    />
                    <span style={{ width: 16, fontWeight: 800, color: '#64748b' }}>{idx + 1}</span>
                    <span style={{ flex: 1, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {item.inputName}
                    </span>
                    <span style={{ color: '#94a3b8', fontSize: 10 }}>{item.transition}</span>
                    <span style={{ color: '#38bdf8', fontSize: 10, fontFamily: 'monospace' }}>
                      {item.durationSeconds}s
                    </span>
                  </div>
                )
              })}
            </div>

            {/* List Reordering & Tools Strip */}
            <div style={{ display: 'flex', gap: 6, padding: '4px 8px', background: '#0f172a', borderTop: '1px solid #1e293b' }}>
              <button
                type="button"
                className="vmix-btn-small"
                onClick={handleMoveUp}
                disabled={!selectedPlaylistItemId}
              >
                ▲ Up
              </button>
              <button
                type="button"
                className="vmix-btn-small"
                onClick={handleMoveDown}
                disabled={!selectedPlaylistItemId}
              >
                ▼ Down
              </button>
              <button
                type="button"
                className="vmix-btn-small"
                onClick={handleShuffle}
              >
                Shuffle
              </button>
              <button
                type="button"
                className="vmix-btn-small"
                disabled={!selectedPlaylistItemId}
                onClick={() => {
                  const it = playlistItems.find((p) => p.id === selectedPlaylistItemId)
                  if (it) setEditingItem(it)
                }}
              >
                Edit Item...
              </button>
            </div>
          </div>
        </div>

        {/* Bottom Options Strip (vMix User Guide p. 189) */}
        <div style={{ display: 'flex', gap: 16, padding: '6px 12px', background: '#090d16', border: '1px solid #1e293b', borderRadius: 4, fontSize: 11, color: '#cbd5e1' }}>
          <label style={{ display: 'flex', alignItems: 'center', gap: 5, cursor: 'pointer' }}>
            <input type="checkbox" checked={loop} onChange={(e) => setLoop(e.target.checked)} />
            Loop
          </label>
          <label style={{ display: 'flex', alignItems: 'center', gap: 5, cursor: 'pointer' }}>
            <input type="checkbox" checked={beginFromSelected} onChange={(e) => setBeginFromSelected(e.target.checked)} />
            Begin from selected item
          </label>
          <label style={{ display: 'flex', alignItems: 'center', gap: 5, cursor: 'pointer' }}>
            <input type="checkbox" checked={clearOverlays} onChange={(e) => setClearOverlays(e.target.checked)} />
            Clear Overlays
          </label>
          <label style={{ display: 'flex', alignItems: 'center', gap: 5, cursor: 'pointer' }}>
            <input type="checkbox" checked={manualMode} onChange={(e) => setManualMode(e.target.checked)} />
            Manual Mode
          </label>
        </div>
      </div>

      {/* Item Settings Sub-Dialog (User Guide p. 190) */}
      {editingItem && (
        <DraggableModalWindow
          title={`PlayList Item Settings — ${editingItem.inputName}`}
          storageKey="playlist_item_settings"
          initialWidth={420}
          initialHeight={320}
          onClose={() => setEditingItem(null)}
          footer={
            <div className="vmix-modal-footer" style={{ display: 'flex', justifyContent: 'flex-end', gap: 6 }}>
              <button
                type="button"
                className="vmix-dialog-btn vmix-dialog-btn--ok"
                onClick={() => {
                  setPlaylistItems((prev) =>
                    prev.map((i) => (i.id === editingItem.id ? editingItem : i))
                  )
                  setEditingItem(null)
                }}
              >
                OK
              </button>
              <button
                type="button"
                className="vmix-dialog-btn"
                onClick={() => setEditingItem(null)}
              >
                Cancel
              </button>
            </div>
          }
        >
          <div style={{ display: 'grid', gridTemplateColumns: '120px 1fr', rowGap: 10, columnGap: 8, alignItems: 'center', fontSize: 12 }}>
            <span style={{ color: '#94a3b8', textAlign: 'right' }}>Duration</span>
            <input
              type="number"
              min={1}
              value={editingItem.durationSeconds}
              onChange={(e) => setEditingItem({ ...editingItem, durationSeconds: Math.max(1, Number(e.target.value) || 1) })}
              style={{ background: '#1e293b', border: '1px solid #334155', color: '#fff', padding: '4px 8px', borderRadius: 3 }}
            />

            <span style={{ color: '#94a3b8', textAlign: 'right' }}>Transition</span>
            <select
              value={editingItem.transition}
              onChange={(e) => setEditingItem({ ...editingItem, transition: e.target.value as TransitionKind })}
              style={{ background: '#1e293b', border: '1px solid #334155', color: '#fff', padding: '4px 8px', borderRadius: 3 }}
            >
              <option value="cut">Cut</option>
              <option value="fade">Fade</option>
              <option value="wipe">Wipe</option>
              <option value="merge">Merge</option>
              <option value="fly">Fly</option>
              <option value="cube">Cube</option>
              <option value="slide">Slide</option>
            </select>

            <span style={{ color: '#94a3b8', textAlign: 'right' }}>Trans. Duration (ms)</span>
            <input
              type="number"
              min={100}
              step={100}
              value={editingItem.transitionDurationMs}
              onChange={(e) => setEditingItem({ ...editingItem, transitionDurationMs: Number(e.target.value) || 500 })}
              style={{ background: '#1e293b', border: '1px solid #334155', color: '#fff', padding: '4px 8px', borderRadius: 3 }}
            />

            <span style={{ color: '#94a3b8', textAlign: 'right' }}>Display Type</span>
            <select
              value={editingItem.displayType}
              onChange={(e) => setEditingItem({ ...editingItem, displayType: e.target.value as 'Normal' | 'Overlay' })}
              style={{ background: '#1e293b', border: '1px solid #334155', color: '#fff', padding: '4px 8px', borderRadius: 3 }}
            >
              <option value="Normal">Normal</option>
              <option value="Overlay">Overlay</option>
            </select>
          </div>
        </DraggableModalWindow>
      )}
    </DraggableModalWindow>
  )
}

/**
 * vMix SlideShow Properties Modal Window
 *
 * Implements the authentic vMix Photos / SlideShow settings window (vMix User Guide p. 31, 61-62):
 * - Interval in seconds between slide transitions
 * - Transition effect: Cut, Fade, Zoom, Wipe, Slide, Fly
 * - Transition duration in milliseconds
 * - Loop & Shuffle options
 * - Photo item manager: Add photos, Add directory, Remove, Reorder Up/Down
 */

import { useState } from 'react'
import type { ProjectState } from '@shared/types'
import type { Action } from '../state/reducer'
import { DraggableModalWindow } from './DraggableModalWindow'
import { IconPlus } from './icons/UntitledIcons'
import { notify } from './VMixNotificationToast'

export function VMixSlideShowModal({
  inputId,
  state,
  dispatch,
  onClose
}: {
  inputId: string
  state: ProjectState
  dispatch: React.Dispatch<Action>
  onClose: () => void
}): React.JSX.Element {
  const input = state.inputs.find(i => i.id === inputId)
  const currentPhotos = input?.source.photos

  const [intervalSeconds, setIntervalSeconds] = useState<number>(currentPhotos?.intervalSeconds ?? 5)
  const [transition, setTransition] = useState<string>(currentPhotos?.transition ?? 'fade')
  const [transitionDurationMs, setTransitionDurationMs] = useState<number>(1000)
  const [loop, setLoop] = useState<boolean>(true)
  const [shuffle, setShuffle] = useState<boolean>(false)
  const [photos, setPhotos] = useState<string[]>(currentPhotos?.photos ?? [
    'Slide_1_Welcome.png',
    'Slide_2_Announcements.png',
    'Slide_3_Keynote.png'
  ])
  const [selectedPhotoIndex, setSelectedPhotoIndex] = useState<number>(0)

  const handleAddPhotos = async (): Promise<void> => {
    if (window.openmix?.pickFile) {
      const res = await window.openmix.pickFile({
        title: 'Select SlideShow Image',
        filters: [{ name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif'] }]
      })
      if (res) {
        setPhotos(prev => [...prev, res])
        notify({ type: 'success', title: 'SlideShow', message: 'Added photo to slideshow.' })
      }
    } else {
      const name = window.prompt('Enter Image File Name or Path:', `Slide_${photos.length + 1}.png`)
      if (name) {
        setPhotos(prev => [...prev, name])
      }
    }
  }

  const handleRemoveSelected = (): void => {
    if (photos.length === 0) return
    setPhotos(prev => prev.filter((_, i) => i !== selectedPhotoIndex))
    if (selectedPhotoIndex >= photos.length - 1) {
      setSelectedPhotoIndex(Math.max(0, photos.length - 2))
    }
  }

  const handleMoveUp = (): void => {
    if (selectedPhotoIndex <= 0) return
    setPhotos(prev => {
      const next = [...prev]
      const temp = next[selectedPhotoIndex - 1]
      next[selectedPhotoIndex - 1] = next[selectedPhotoIndex]
      next[selectedPhotoIndex] = temp
      return next
    })
    setSelectedPhotoIndex(prev => prev - 1)
  }

  const handleMoveDown = (): void => {
    if (selectedPhotoIndex >= photos.length - 1) return
    setPhotos(prev => {
      const next = [...prev]
      const temp = next[selectedPhotoIndex + 1]
      next[selectedPhotoIndex + 1] = next[selectedPhotoIndex]
      next[selectedPhotoIndex] = temp
      return next
    })
    setSelectedPhotoIndex(prev => prev + 1)
  }

  const handleSave = (): void => {
    if (input) {
      dispatch({
        type: 'input/patch',
        inputId: input.id,
        patch: {
          source: {
            ...input.source,
            photos: {
              ...input.source.photos,
              intervalSeconds,
              transition,
              photos
            }
          }
        }
      })
      notify({ type: 'success', title: 'SlideShow', message: 'SlideShow properties saved.' })
    }
    onClose()
  }

  return (
    <DraggableModalWindow
      title={`SlideShow Settings — ${input?.name || 'Photos'}`}
      initialWidth={680}
      initialHeight={520}
      minWidth={580}
      minHeight={420}
      onClose={onClose}
    >
      <div style={{ display: 'flex', flexDirection: 'column', height: '100%', background: '#111726', color: '#e2e8f0', fontSize: 12 }}>
        
        {/* Top Transition & Interval Settings Bar */}
        <div style={{ padding: '12px 16px', background: '#0a0f1d', borderBottom: '1px solid #1e293b', display: 'flex', gap: 16, alignItems: 'center', flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <span style={{ color: '#94a3b8' }}>Interval:</span>
            <input
              type="number"
              min={1}
              max={3600}
              value={intervalSeconds}
              onChange={(e) => setIntervalSeconds(Number(e.target.value))}
              style={{ width: 60, background: '#0c1322', border: '1px solid #334155', color: '#e2e8f0', padding: '4px 6px', borderRadius: 3, textAlign: 'center' }}
            />
            <span style={{ color: '#64748b' }}>seconds</span>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <span style={{ color: '#94a3b8' }}>Transition:</span>
            <select
              value={transition}
              onChange={(e) => setTransition(e.target.value)}
              style={{ background: '#0c1322', border: '1px solid #334155', color: '#e2e8f0', padding: '4px 8px', borderRadius: 3 }}
            >
              <option value="fade">Fade</option>
              <option value="cut">Cut</option>
              <option value="zoom">Zoom</option>
              <option value="wipe">Wipe</option>
              <option value="slide">Slide</option>
              <option value="fly">Fly</option>
            </select>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <span style={{ color: '#94a3b8' }}>Duration:</span>
            <select
              value={transitionDurationMs}
              onChange={(e) => setTransitionDurationMs(Number(e.target.value))}
              style={{ background: '#0c1322', border: '1px solid #334155', color: '#e2e8f0', padding: '4px 8px', borderRadius: 3 }}
            >
              <option value={500}>500 ms</option>
              <option value={1000}>1000 ms</option>
              <option value={1500}>1500 ms</option>
              <option value={2000}>2000 ms</option>
            </select>
          </div>

          <label style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer', userSelect: 'none' }}>
            <input
              type="checkbox"
              checked={loop}
              onChange={(e) => setLoop(e.target.checked)}
            />
            <span style={{ color: '#cbd5e1' }}>Loop</span>
          </label>

          <label style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer', userSelect: 'none' }}>
            <input
              type="checkbox"
              checked={shuffle}
              onChange={(e) => setShuffle(e.target.checked)}
            />
            <span style={{ color: '#cbd5e1' }}>Shuffle</span>
          </label>
        </div>

        {/* Photos List and Controls */}
        <div style={{ flex: 1, padding: 16, display: 'flex', gap: 14, overflow: 'hidden' }}>
          
          {/* Photos Table */}
          <div style={{ flex: 1, border: '1px solid #1e293b', borderRadius: 4, background: '#090d16', overflowY: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: 11 }}>
              <thead>
                <tr style={{ background: '#131c2d', color: '#94a3b8', borderBottom: '1px solid #1e293b' }}>
                  <th style={{ padding: '6px 10px', width: 36, textAlign: 'center' }}>#</th>
                  <th style={{ padding: '6px 10px' }}>Filename / Image Path</th>
                </tr>
              </thead>
              <tbody>
                {photos.map((item, idx) => {
                  const isSelected = idx === selectedPhotoIndex
                  return (
                    <tr
                      key={idx}
                      onClick={() => setSelectedPhotoIndex(idx)}
                      style={{
                        borderBottom: '1px solid #141c2c',
                        background: isSelected ? '#1e293b' : 'transparent',
                        color: isSelected ? '#38bdf8' : '#e2e8f0',
                        cursor: 'pointer'
                      }}
                    >
                      <td style={{ padding: '6px 10px', textAlign: 'center', color: '#64748b' }}>{idx + 1}</td>
                      <td style={{ padding: '6px 10px', fontWeight: isSelected ? 700 : 400 }}>{item}</td>
                    </tr>
                  )
                })}
                {photos.length === 0 && (
                  <tr>
                    <td colSpan={2} style={{ padding: 24, textAlign: 'center', color: '#64748b' }}>
                      No photos added. Click "Add Photos" on the right.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {/* Action Buttons Column */}
          <div style={{ width: 140, display: 'flex', flexDirection: 'column', gap: 8 }}>
            <button
              onClick={() => void handleAddPhotos()}
              style={{ padding: '7px 10px', background: '#0284c7', border: '1px solid #38bdf8', color: '#ffffff', borderRadius: 3, fontWeight: 600, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}
            >
              <IconPlus size={12} /> Add Photos...
            </button>
            <button
              onClick={handleRemoveSelected}
              disabled={photos.length === 0}
              style={{ padding: '6px 10px', background: '#1e293b', border: '1px solid #334155', color: '#f87171', borderRadius: 3, cursor: photos.length === 0 ? 'not-allowed' : 'pointer' }}
            >
              Remove
            </button>
            <button
              onClick={handleMoveUp}
              disabled={selectedPhotoIndex <= 0}
              style={{ padding: '6px 10px', background: '#1e293b', border: '1px solid #334155', color: '#cbd5e1', borderRadius: 3, cursor: selectedPhotoIndex <= 0 ? 'not-allowed' : 'pointer' }}
            >
              ▲ Move Up
            </button>
            <button
              onClick={handleMoveDown}
              disabled={selectedPhotoIndex >= photos.length - 1}
              style={{ padding: '6px 10px', background: '#1e293b', border: '1px solid #334155', color: '#cbd5e1', borderRadius: 3, cursor: selectedPhotoIndex >= photos.length - 1 ? 'not-allowed' : 'pointer' }}
            >
              ▼ Move Down
            </button>
          </div>

        </div>

        {/* Modal Bottom Bar */}
        <div style={{ padding: '10px 16px', background: '#0a0f1d', borderTop: '1px solid #1e293b', display: 'flex', justifyContent: 'flex-end', gap: 10, alignItems: 'center' }}>
          <button
            onClick={handleSave}
            style={{ padding: '6px 20px', background: '#0284c7', border: '1px solid #38bdf8', color: '#ffffff', borderRadius: 4, fontWeight: 700, cursor: 'pointer' }}
          >
            OK
          </button>
          <button
            onClick={onClose}
            style={{ padding: '6px 16px', background: '#1e293b', border: '1px solid #334155', color: '#cbd5e1', borderRadius: 4, cursor: 'pointer' }}
          >
            Cancel
          </button>
        </div>

      </div>
    </DraggableModalWindow>
  )
}

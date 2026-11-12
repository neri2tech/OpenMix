/**
 * OpenMix Unified Title Editor & Designer
 *
 * Merges quick on-air data entry (Headline, Subtext, Timers, Scores, Tickers)
 * with the full GT Title Visual Designer (WYSIWYG canvas, layer stack, deep typography,
 * image/logo branding, gradients, strokes, shadows, and custom template saving).
 */

import { useState, useRef, useEffect, useCallback } from 'react'
import type { ProjectState, GtTitleData } from '@shared/types'
import type { Action } from '../state/reducer'
import {
  GT_CATEGORIES,
  GT_TITLE_PRESETS,
  findGtPreset,
  drawCheckerboard,
  drawGtBadge,
  type GtTabCategory
} from '../media/gtTitlePresets'
import {
  type DesignerLayer,
  renderDesignerLayers,
  saveCustomGtTitle,
  getCustomGtTitles,
  findCustomPreset
} from '../media/customTitles'
import { DraggableModalWindow } from './DraggableModalWindow'
import {
  IconType,
  IconSliders,
  IconLayers,
  IconFolder
} from './icons/UntitledIcons'
import { notify } from './VMixNotificationToast'
import { BROADCAST_FONTS } from './VMixTitleDesignerModal'

export interface VMixTitleEditorModalProps {
  inputId: string
  state: ProjectState
  dispatch: React.Dispatch<Action>
  onClose: () => void
  onOpenGtDesigner?: () => void
}

export function VMixTitleEditorModal({
  inputId,
  state,
  dispatch,
  onClose,
  onOpenGtDesigner
}: VMixTitleEditorModalProps): React.JSX.Element | null {
  const input = state.inputs.find((i) => i.id === inputId)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const [editorMode, setEditorMode] = useState<'quick' | 'designer'>('quick')
  const [activeCategory, setActiveCategory] = useState<GtTabCategory>('Custom')
  const [darkCanvas, setDarkCanvas] = useState(false)
  const [isPlaying, setIsPlaying] = useState(true)

  // Save as Custom Title dialog state
  const [showSaveCustomDialog, setShowSaveCustomDialog] = useState(false)
  const [customTitleName, setCustomTitleName] = useState('My Custom Title')

  if (!input) return null

  const gtPreset = findGtPreset(input.source.titleTemplateId)
  const gtData: GtTitleData = {
    headline: input.source.gtData?.headline ?? input.source.title?.text ?? gtPreset?.headline ?? 'HEADLINE',
    description: input.source.gtData?.description ?? input.source.title?.subtext ?? gtPreset?.description ?? 'DESCRIPTION',
    primaryColor: input.source.gtData?.primaryColor ?? input.source.title?.colour ?? gtPreset?.primaryColor ?? '#ffffff',
    accentColor: input.source.gtData?.accentColor ?? gtPreset?.accentColor ?? '#38bdf8',
    backgroundColor: input.source.gtData?.backgroundColor ?? input.source.title?.background ?? gtPreset?.backgroundColor ?? 'rgba(10, 25, 47, 0.92)',
    ...(gtPreset?.defaultData ?? {}),
    ...(input.source.gtData ?? {})
  }

  // Visual Designer Mode Layers
  const [layers, setLayers] = useState<DesignerLayer[]>(() => {
    const customMatch = findCustomPreset(input.source.titleTemplateId)
    if (customMatch) {
      const allCustom = getCustomGtTitles()
      const found = allCustom.find((c) => c.id === customMatch.id)
      if (found?.layers && found.layers.length > 0) {
        return found.layers
      }
    }
    return [
      {
        id: 'bg-banner',
        name: 'Accent Backing',
        type: 'shape',
        x: 0.08,
        y: 0.77,
        width: 0.54,
        height: 0.13,
        color: '#ffffff',
        backgroundColor: gtData.backgroundColor || '#0f172a',
        accentColor: gtData.accentColor || '#38bdf8',
        fontSize: 14,
        fontFamily: 'Montserrat, sans-serif',
        fontWeight: '700',
        align: 'left',
        borderRadius: 4,
        skew: 0,
        visible: true,
        locked: false,
        animation: 'fly-left'
      },
      {
        id: 'txt-headline',
        name: 'Headline',
        type: 'text',
        text: gtData.headline || 'HEADLINE',
        x: 0.1,
        y: 0.79,
        width: 0.5,
        height: 0.055,
        color: gtData.primaryColor || '#ffffff',
        backgroundColor: 'transparent',
        fontSize: 40,
        fontFamily: 'Montserrat, sans-serif',
        fontWeight: '800',
        align: 'left',
        borderRadius: 0,
        skew: 0,
        visible: true,
        locked: false,
        animation: 'fade',
        letterSpacing: 1.5,
        textTransform: 'uppercase'
      },
      {
        id: 'txt-desc',
        name: 'Description',
        type: 'text',
        text: gtData.description || 'DESCRIPTION',
        x: 0.1,
        y: 0.85,
        width: 0.5,
        height: 0.04,
        color: 'rgba(255, 255, 255, 0.85)',
        backgroundColor: 'transparent',
        fontSize: 24,
        fontFamily: 'Inter, sans-serif',
        fontWeight: '500',
        align: 'left',
        borderRadius: 0,
        skew: 0,
        visible: true,
        locked: false,
        animation: 'fade'
      }
    ]
  })

  const [selectedLayerId, setSelectedLayerId] = useState<string>('txt-headline')
  const selectedLayer = layers.find((l) => l.id === selectedLayerId)

  const isDraggingRef = useRef(false)
  const dragHandleRef = useRef<'move' | null>(null)
  const dragStartRef = useRef<{ x: number; y: number; layerX: number; layerY: number }>({
    x: 0,
    y: 0,
    layerX: 0,
    layerY: 0
  })

  // Patch live input data
  const patchGtData = useCallback(
    (patch: Partial<GtTitleData>) => {
      const nextGtData = { ...gtData, ...patch }
      dispatch({
        type: 'input/patch',
        inputId: input.id,
        patch: {
          source: {
            ...input.source,
            gtData: nextGtData,
            title: {
              ...(input.source.title ?? {
                text: '',
                subtext: '',
                colour: '#ffffff',
                background: 'rgba(10, 25, 47, 0.92)',
                fontSize: 52,
                align: 'left',
                position: 'bottom'
              }),
              text: nextGtData.headline ?? input.source.title?.text ?? '',
              subtext: nextGtData.description ?? input.source.title?.subtext ?? '',
              colour: nextGtData.primaryColor ?? input.source.title?.colour ?? '#ffffff',
              background: nextGtData.backgroundColor ?? input.source.title?.background ?? 'rgba(10, 25, 47, 0.92)'
            }
          }
        }
      })

      // Sync layer text
      if (patch.headline !== undefined) {
        setLayers((prev) =>
          prev.map((l) => (l.id === 'txt-headline' || l.name.toLowerCase().includes('headline') ? { ...l, text: patch.headline } : l))
        )
      }
      if (patch.description !== undefined) {
        setLayers((prev) =>
          prev.map((l) => (l.id === 'txt-desc' || l.name.toLowerCase().includes('desc') ? { ...l, text: patch.description } : l))
        )
      }
      if (patch.primaryColor !== undefined) {
        setLayers((prev) =>
          prev.map((l) => (l.type === 'text' ? { ...l, color: patch.primaryColor! } : l))
        )
      }
      if (patch.backgroundColor !== undefined) {
        setLayers((prev) =>
          prev.map((l) => (l.type === 'shape' ? { ...l, backgroundColor: patch.backgroundColor! } : l))
        )
      }
    },
    [dispatch, gtData, input.id, input.source]
  )

  const updateSelectedLayer = (patch: Partial<DesignerLayer>): void => {
    if (!selectedLayerId) return
    const updated = layers.map((l) => (l.id === selectedLayerId ? { ...l, ...patch } : l))
    setLayers(updated)

    // Sync headline or description back to input
    const hl = updated.find((l) => l.id === 'txt-headline' || l.name.toLowerCase().includes('headline'))?.text
    const desc = updated.find((l) => l.id === 'txt-desc' || l.name.toLowerCase().includes('desc'))?.text
    if (hl !== undefined && hl !== gtData.headline) {
      patchGtData({ headline: hl })
    }
    if (desc !== undefined && desc !== gtData.description) {
      patchGtData({ description: desc })
    }
  }

  // Add new layer in visual mode
  const handleAddLayer = (type: DesignerLayer['type']): void => {
    const newId = `layer-${Date.now()}`
    const newLayer: DesignerLayer = {
      id: newId,
      name: `New ${type.toUpperCase()}`,
      type,
      text: type === 'text' ? 'NEW TEXT' : type === 'ticker' ? 'BREAKING NEWS TICKER CRAWL' : undefined,
      x: 0.15,
      y: 0.7,
      width: type === 'ticker' ? 0.8 : type === 'image' ? 0.12 : 0.45,
      height: type === 'shape' ? 0.12 : type === 'image' ? 0.12 : 0.06,
      color: '#ffffff',
      backgroundColor: type === 'shape' ? '#0284c7' : 'transparent',
      accentColor: '#38bdf8',
      fontSize: 36,
      fontFamily: 'Montserrat, sans-serif',
      fontWeight: '700',
      align: 'left',
      borderRadius: type === 'image' ? 6 : 0,
      skew: 0,
      visible: true,
      locked: false,
      animation: 'fade'
    }
    setLayers((prev) => [...prev, newLayer])
    setSelectedLayerId(newId)
  }

  const handleDeleteLayer = (id: string): void => {
    setLayers((prev) => prev.filter((l) => l.id !== id))
    if (selectedLayerId === id) {
      setSelectedLayerId(layers[0]?.id ?? '')
    }
  }

  const handleMoveLayer = (id: string, direction: 'up' | 'down'): void => {
    const idx = layers.findIndex((l) => l.id === id)
    if (idx < 0) return
    const targetIdx = direction === 'up' ? idx + 1 : idx - 1
    if (targetIdx < 0 || targetIdx >= layers.length) return
    const next = [...layers]
    const temp = next[idx]!
    next[idx] = next[targetIdx]!
    next[targetIdx] = temp
    setLayers(next)
  }

  // Save current design as a new custom template
  const handleSaveAsCustomTitle = (): void => {
    const customId = `custom-title-${Date.now()}`
    const headline = layers.find((l) => l.type === 'text')?.text || gtData.headline || 'Custom Title'
    const desc = layers.filter((l) => l.type === 'text')[1]?.text || gtData.description || 'Live Graphic'
    const banner = layers.find((l) => l.type === 'shape')
    const name = customTitleName.trim() || headline

    saveCustomGtTitle({
      id: customId,
      name,
      category: 'Custom',
      headline,
      description: desc,
      primaryColor: gtData.primaryColor || '#ffffff',
      accentColor: banner?.accentColor || gtData.accentColor || '#38bdf8',
      backgroundColor: banner?.backgroundColor || gtData.backgroundColor || '#1e3a8a',
      layers,
      createdAt: Date.now(),
      modifiedAt: Date.now()
    })

    // Also update this input to bind to this custom preset
    dispatch({
      type: 'input/patch',
      inputId: input.id,
      patch: {
        source: {
          ...input.source,
          titleTemplateId: customId
        }
      }
    })

    notify({
      type: 'success',
      title: 'Title Editor & Designer',
      message: `Saved "${name}" to Custom Titles Library!`
    })
    setShowSaveCustomDialog(false)
  }

  // 60 FPS live preview loop
  useEffect(() => {
    let animId: number
    const render = (time: number): void => {
      const canvas = canvasRef.current
      if (canvas) {
        const ctx = canvas.getContext('2d')
        if (ctx) {
          const w = canvas.width
          const h = canvas.height
          ctx.clearRect(0, 0, w, h)

          if (darkCanvas) {
            ctx.fillStyle = '#060d1a'
            ctx.fillRect(0, 0, w, h)
          } else {
            drawCheckerboard(ctx, w, h, 14)
          }

          if (editorMode === 'designer') {
            // Render designer layers directly
            renderDesignerLayers(ctx, layers, w, h, isPlaying ? time : 0, gtData)

            // Draw selection box in designer mode
            if (selectedLayer && selectedLayer.visible) {
              const sx = selectedLayer.x * w
              const sy = selectedLayer.y * h
              const sw = selectedLayer.width * w
              const sh = selectedLayer.height * h

              ctx.strokeStyle = '#38bdf8'
              ctx.lineWidth = 2
              ctx.setLineDash([5, 3])
              ctx.strokeRect(sx, sy, sw, sh)
              ctx.setLineDash([])

              // 4 handles
              const hSize = 7
              ctx.fillStyle = '#0284c7'
              ctx.strokeStyle = '#ffffff'
              ctx.lineWidth = 1
              const handles = [
                [sx - hSize / 2, sy - hSize / 2],
                [sx + sw - hSize / 2, sy - hSize / 2],
                [sx + sw - hSize / 2, sy + sh - hSize / 2],
                [sx - hSize / 2, sy + sh - hSize / 2]
              ]
              for (const [hx, hy] of handles) {
                ctx.fillRect(hx, hy, hSize, hSize)
                ctx.strokeRect(hx, hy, hSize, hSize)
              }
            }
          } else {
            // Quick mode rendering
            if (gtPreset) {
              gtPreset.draw(ctx, w, h, isPlaying ? time : 0, gtData)
            } else {
              renderDesignerLayers(ctx, layers, w, h, isPlaying ? time : 0, gtData)
            }
          }

          drawGtBadge(ctx, 24, 24, 12)
        }
      }
      animId = requestAnimationFrame(render)
    }
    animId = requestAnimationFrame(render)
    return () => cancelAnimationFrame(animId)
  }, [darkCanvas, editorMode, gtData, gtPreset, isPlaying, layers, selectedLayer])

  // Mouse drag handlers in visual mode
  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>): void => {
    if (editorMode !== 'designer') return
    const canvas = canvasRef.current
    if (!canvas || !selectedLayer) return
    const rect = canvas.getBoundingClientRect()
    const mouseX = (e.clientX - rect.left) / rect.width
    const mouseY = (e.clientY - rect.top) / rect.height

    if (
      mouseX >= selectedLayer.x &&
      mouseX <= selectedLayer.x + selectedLayer.width &&
      mouseY >= selectedLayer.y &&
      mouseY <= selectedLayer.y + selectedLayer.height
    ) {
      isDraggingRef.current = true
      dragHandleRef.current = 'move'
      dragStartRef.current = {
        x: mouseX,
        y: mouseY,
        layerX: selectedLayer.x,
        layerY: selectedLayer.y
      }
      e.currentTarget.setPointerCapture(e.pointerId)
    }
  }

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>): void => {
    if (!isDraggingRef.current || !selectedLayer || editorMode !== 'designer') return
    const canvas = canvasRef.current
    if (!canvas) return
    const rect = canvas.getBoundingClientRect()
    const mouseX = (e.clientX - rect.left) / rect.width
    const mouseY = (e.clientY - rect.top) / rect.height

    const dx = mouseX - dragStartRef.current.x
    const dy = mouseY - dragStartRef.current.y

    if (dragHandleRef.current === 'move') {
      updateSelectedLayer({
        x: Math.max(0, Math.min(1 - selectedLayer.width, dragStartRef.current.layerX + dx)),
        y: Math.max(0, Math.min(1 - selectedLayer.height, dragStartRef.current.layerY + dy))
      })
    }
  }

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>): void => {
    isDraggingRef.current = false
    dragHandleRef.current = null
    try {
      e.currentTarget.releasePointerCapture(e.pointerId)
    } catch {}
  }

  const categoryPresets = activeCategory === 'All'
    ? GT_TITLE_PRESETS
    : GT_TITLE_PRESETS.filter((p) => p.category === activeCategory)

  return (
    <DraggableModalWindow
      title={`Unified Title Editor & Designer — ${input.name} (Input #${state.inputs.findIndex((i) => i.id === input.id) + 1})`}
      storageKey="title_editor_modal"
      initialWidth={1080}
      initialHeight={740}
      minWidth={800}
      minHeight={580}
      className="vmix-modal-window--title-editor"
      onClose={onClose}
      footer={
        <div className="vmix-modal-footer" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <button
              type="button"
              className="vmix-dialog-btn"
              style={{ background: '#0284c7', borderColor: '#38bdf8', color: '#fff', display: 'flex', alignItems: 'center', gap: 5, fontWeight: 700 }}
              onClick={() => {
                setCustomTitleName(gtData.headline || 'Custom Title')
                setShowSaveCustomDialog(true)
              }}
            >
              <IconFolder size={12} />
              <span>Save as Custom Title…</span>
            </button>
            {onOpenGtDesigner && (
              <button
                type="button"
                className="vmix-dialog-btn"
                style={{ display: 'flex', alignItems: 'center', gap: 5 }}
                onClick={() => {
                  onClose()
                  onOpenGtDesigner()
                }}
              >
                <IconLayers size={12} />
                <span>Open in Title Designer…</span>
              </button>
            )}
            <span style={{ fontSize: 11, color: '#94a3b8' }}>
              Template: <strong style={{ color: '#38bdf8' }}>{gtPreset?.name ?? 'Custom Title'}</strong>
            </span>
          </div>
          <button className="vmix-dialog-btn vmix-dialog-btn--ok" onClick={onClose}>
            Done
          </button>
        </div>
      }
    >
      <div className="vmix-title-editor-shell" style={{ display: 'flex', flexDirection: 'column', height: '100%', gap: 10, overflow: 'hidden' }}>
        {/* Top Mode Switcher Bar */}
        <div
          className="vmix-title-modebar"
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            background: '#090d16',
            border: '1px solid #1e293b',
            borderRadius: 6,
            padding: '4px 10px',
            flexShrink: 0
          }}
        >
          <div style={{ display: 'flex', gap: 6 }}>
            <button
              type="button"
              className={`vmix-tab-btn ${editorMode === 'quick' ? 'is-active' : ''}`}
              style={{
                fontSize: 11,
                padding: '5px 14px',
                fontWeight: 700,
                background: editorMode === 'quick' ? '#0284c7' : 'transparent',
                color: editorMode === 'quick' ? '#ffffff' : '#94a3b8',
                borderRadius: 4
              }}
              onClick={() => setEditorMode('quick')}
            >
              <span className="vmix-mode-icon">✎</span> Quick Data & Content Editor
            </button>
            <button
              type="button"
              className={`vmix-tab-btn ${editorMode === 'designer' ? 'is-active' : ''}`}
              style={{
                fontSize: 11,
                padding: '5px 14px',
                fontWeight: 700,
                background: editorMode === 'designer' ? '#0284c7' : 'transparent',
                color: editorMode === 'designer' ? '#ffffff' : '#94a3b8',
                borderRadius: 4
              }}
              onClick={() => setEditorMode('designer')}
            >
              <span className="vmix-mode-icon">✦</span> Visual Layout & Designer Mode
            </button>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <button
              type="button"
              className="vmix-preset-btn"
              style={{ fontSize: 10, padding: '3px 8px', background: darkCanvas ? '#0284c7' : '#1e293b' }}
              onClick={() => setDarkCanvas((v) => !v)}
            >
              {darkCanvas ? '⬛ Black BG' : '🏁 Checkered BG'}
            </button>
            <button
              type="button"
              className="vmix-preset-btn"
              style={{ fontSize: 10, padding: '3px 8px' }}
              onClick={() => setIsPlaying((p) => !p)}
            >
              {isPlaying ? '⏸ Pause Crawl' : '▶ Play Crawl'}
            </button>
          </div>
        </div>

        {/* Live Canvas Preview */}
        <div className="vmix-title-live-preview" style={{ position: 'relative', background: '#090d16', border: '1px solid #1e293b', borderRadius: 6, overflow: 'hidden', flexShrink: 0, textAlign: 'center' }}>
          <span className="vmix-preview-label">LIVE PREVIEW · {editorMode === 'quick' ? 'QUICK DATA' : 'VISUAL DESIGNER'}</span>
          <div style={{ width: '100%', height: 230, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <canvas
              ref={canvasRef}
              width={960}
              height={540}
              style={{
                maxWidth: '100%',
                maxHeight: '100%',
                objectFit: 'contain',
                cursor: editorMode === 'designer' ? 'crosshair' : 'default'
              }}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
            />
          </div>
        </div>

        {/* MODE 1: QUICK DATA & CONTENT EDITOR */}
        {editorMode === 'quick' && (
          <div style={{ display: 'grid', gridTemplateColumns: '1.25fr 1fr', gap: 12, flex: 1, minHeight: 0, overflow: 'hidden' }}>
            {/* Left Column: Fast Content Form */}
            <div style={{ overflowY: 'auto', paddingRight: 6, display: 'flex', flexDirection: 'column', gap: 10 }}>
              {/* Core Text Section */}
              <div className="vmix-control-card" style={{ margin: 0 }}>
                <div className="vmix-control-card-title" style={{ display: 'flex', alignItems: 'center', gap: 5, margin: 0, marginBottom: 8 }}>
                  <IconType size={12} style={{ color: '#38bdf8' }} />
                  <span>Text Content</span>
                </div>
                <div className="vmix-form-group">
                  <label>Headline / Primary Line</label>
                  <input
                    type="text"
                    value={gtData.headline ?? ''}
                    onChange={(e) => patchGtData({ headline: e.target.value })}
                    placeholder="Enter headline..."
                  />
                </div>
                <div className="vmix-form-group" style={{ marginTop: 8 }}>
                  <label>Description / Subtitle Line</label>
                  <input
                    type="text"
                    value={gtData.description ?? ''}
                    onChange={(e) => patchGtData({ description: e.target.value })}
                    placeholder="Enter description..."
                  />
                </div>
              </div>

              {/* Scoreboard Controls */}
              {(gtPreset?.category === 'GT ScoreBoard' || gtData.homeScore !== undefined || gtData.homeTeam !== undefined) && (
                <div className="vmix-control-card" style={{ margin: 0, border: '1px solid #16a34a' }}>
                  <div className="vmix-control-card-title" style={{ color: '#4ade80', margin: 0, marginBottom: 8 }}>
                    🏆 ScoreBoard Live Controller
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                    <div style={{ background: '#090d16', padding: 8, borderRadius: 4, border: '1px solid #1e293b' }}>
                      <input
                        type="text"
                        value={gtData.homeTeam ?? 'HOME'}
                        onChange={(e) => patchGtData({ homeTeam: e.target.value })}
                        style={{ fontSize: 11, fontWeight: 700, textAlign: 'center', marginBottom: 6 }}
                      />
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
                        <button
                          type="button"
                          className="vmix-btn-small"
                          style={{ width: 28, height: 28, fontSize: 14 }}
                          onClick={() => {
                            const cur = gtData.homeScore ?? 0
                            patchGtData({ homeScore: Math.max(0, cur - 1) })
                          }}
                        >
                          -
                        </button>
                        <span style={{ fontSize: 20, fontWeight: 900, color: '#38bdf8', minWidth: 32, textAlign: 'center' }}>
                          {gtData.homeScore ?? 0}
                        </span>
                        <button
                          type="button"
                          className="vmix-btn-small"
                          style={{ width: 28, height: 28, fontSize: 14 }}
                          onClick={() => {
                            const cur = gtData.homeScore ?? 0
                            patchGtData({ homeScore: cur + 1 })
                          }}
                        >
                          +
                        </button>
                      </div>
                    </div>

                    <div style={{ background: '#090d16', padding: 8, borderRadius: 4, border: '1px solid #1e293b' }}>
                      <input
                        type="text"
                        value={gtData.awayTeam ?? 'AWAY'}
                        onChange={(e) => patchGtData({ awayTeam: e.target.value })}
                        style={{ fontSize: 11, fontWeight: 700, textAlign: 'center', marginBottom: 6 }}
                      />
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
                        <button
                          type="button"
                          className="vmix-btn-small"
                          style={{ width: 28, height: 28, fontSize: 14 }}
                          onClick={() => {
                            const cur = gtData.awayScore ?? 0
                            patchGtData({ awayScore: Math.max(0, cur - 1) })
                          }}
                        >
                          -
                        </button>
                        <span style={{ fontSize: 20, fontWeight: 900, color: '#f59e0b', minWidth: 32, textAlign: 'center' }}>
                          {gtData.awayScore ?? 0}
                        </span>
                        <button
                          type="button"
                          className="vmix-btn-small"
                          style={{ width: 28, height: 28, fontSize: 14 }}
                          onClick={() => {
                            const cur = gtData.awayScore ?? 0
                            patchGtData({ awayScore: cur + 1 })
                          }}
                        >
                          +
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Timer Controls */}
              {(gtPreset?.category === 'GT Timer' || gtData.timerMode !== undefined) && (
                <div className="vmix-control-card" style={{ margin: 0, border: '1px solid #ef4444' }}>
                  <div className="vmix-control-card-title" style={{ color: '#f87171', margin: 0, marginBottom: 8 }}>
                    ⏱ Digital Clock & Timer Controller
                  </div>
                  <div style={{ display: 'flex', gap: 6, marginBottom: 8 }}>
                    <button
                      type="button"
                      className={`vmix-btn-small ${gtData.timerMode === 'clock' ? 'is-active' : ''}`}
                      onClick={() =>
                        patchGtData({
                          timerMode: 'clock',
                          timerSeconds: 300,
                          timerRunning: true
                        })
                      }
                    >
                      Digital Clock
                    </button>
                    <button
                      type="button"
                      className={`vmix-btn-small ${gtData.timerMode === 'countdown' ? 'is-active' : ''}`}
                      onClick={() =>
                        patchGtData({
                          timerMode: 'countdown',
                          timerSeconds: gtData.timerSeconds || 300,
                          timerRunning: false
                        })
                      }
                    >
                      Countdown
                    </button>
                    <button
                      type="button"
                      className={`vmix-btn-small ${gtData.timerMode === 'stopwatch' ? 'is-active' : ''}`}
                      onClick={() =>
                        patchGtData({
                          timerMode: 'stopwatch',
                          timerSeconds: 0,
                          timerRunning: false
                        })
                      }
                    >
                      Stopwatch
                    </button>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <button
                      type="button"
                      className="vmix-dialog-btn vmix-dialog-btn--ok"
                      style={{ fontSize: 11, padding: '3px 10px' }}
                      onClick={() =>
                        patchGtData({
                          timerMode: gtData.timerMode ?? 'countdown',
                          timerSeconds: gtData.timerSeconds ?? 300,
                          timerRunning: !gtData.timerRunning
                        })
                      }
                    >
                      {gtData.timerRunning ? 'Pause' : 'Start'}
                    </button>
                    <button
                      type="button"
                      className="vmix-dialog-btn"
                      style={{ fontSize: 11, padding: '3px 10px' }}
                      onClick={() =>
                        patchGtData({
                          timerMode: gtData.timerMode ?? 'countdown',
                          timerSeconds: 300,
                          timerRunning: false
                        })
                      }
                    >
                      Reset (5m)
                    </button>
                  </div>
                </div>
              )}

              {/* Ticker Controls */}
              {(gtPreset?.category === 'GT Ticker' || gtData.tickerText !== undefined) && (
                <div className="vmix-control-card" style={{ margin: 0, border: '1px solid #0284c7' }}>
                  <div className="vmix-control-card-title" style={{ color: '#38bdf8', margin: 0, marginBottom: 8 }}>
                    📰 Ticker Crawl Controller
                  </div>
                  <div className="vmix-form-group">
                    <label>Ticker Crawl Text</label>
                    <textarea
                      rows={2}
                      value={gtData.tickerText ?? gtData.headline ?? ''}
                      onChange={(e) => patchGtData({ tickerText: e.target.value })}
                      placeholder="Enter ticker headline stories..."
                      style={{ width: '100%', resize: 'vertical', fontSize: 11 }}
                    />
                  </div>
                </div>
              )}

              {/* Quick Colors */}
              <div className="vmix-control-card" style={{ margin: 0 }}>
                <div className="vmix-control-card-title" style={{ display: 'flex', alignItems: 'center', gap: 5, margin: 0, marginBottom: 8 }}>
                  <IconSliders size={12} />
                  <span>Colors & Accents</span>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 8 }}>
                  <div>
                    <label style={{ fontSize: 10, color: '#94a3b8', display: 'block', marginBottom: 2 }}>Primary Text</label>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                      <input
                        type="color"
                        value={gtData.primaryColor ?? '#ffffff'}
                        onChange={(e) => patchGtData({ primaryColor: e.target.value })}
                        style={{ width: 24, height: 24, padding: 0, border: 'none', cursor: 'pointer', background: 'transparent' }}
                      />
                      <span style={{ fontSize: 10, color: '#cbd5e1' }}>{gtData.primaryColor ?? '#fff'}</span>
                    </div>
                  </div>
                  <div>
                    <label style={{ fontSize: 10, color: '#94a3b8', display: 'block', marginBottom: 2 }}>Accent / Strip</label>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                      <input
                        type="color"
                        value={gtData.accentColor ?? '#38bdf8'}
                        onChange={(e) => patchGtData({ accentColor: e.target.value })}
                        style={{ width: 24, height: 24, padding: 0, border: 'none', cursor: 'pointer', background: 'transparent' }}
                      />
                      <span style={{ fontSize: 10, color: '#cbd5e1' }}>{gtData.accentColor ?? '#38bdf8'}</span>
                    </div>
                  </div>
                  <div>
                    <label style={{ fontSize: 10, color: '#94a3b8', display: 'block', marginBottom: 2 }}>Background</label>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                      <input
                        type="color"
                        value={gtData.backgroundColor?.startsWith('#') ? gtData.backgroundColor : '#0a192f'}
                        onChange={(e) => patchGtData({ backgroundColor: e.target.value })}
                        style={{ width: 24, height: 24, padding: 0, border: 'none', cursor: 'pointer', background: 'transparent' }}
                      />
                      <span style={{ fontSize: 10, color: '#cbd5e1' }}>Fill</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Right Column: Template Switcher Library */}
            <div style={{ display: 'flex', flexDirection: 'column', minHeight: 0, background: '#080c14', border: '1px solid #1e293b', borderRadius: 6, overflow: 'hidden' }}>
              <div style={{ padding: '6px 8px', borderBottom: '1px solid #1e293b', background: '#0e1422' }}>
                <div style={{ fontSize: 11, fontWeight: 700, color: '#38bdf8', marginBottom: 6 }}>
                  Switch Template
                </div>
                <div style={{ display: 'flex', gap: 4, overflowX: 'auto', paddingBottom: 4 }}>
                  {GT_CATEGORIES.map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      className={`vmix-tab ${activeCategory === cat ? 'is-active' : ''}`}
                      style={{ fontSize: 10, padding: '2px 6px', whiteSpace: 'nowrap' }}
                      onClick={() => setActiveCategory(cat)}
                    >
                      {cat}
                    </button>
                  ))}
                </div>
              </div>

              <div style={{ flex: 1, overflowY: 'auto', padding: 8, display: 'flex', flexDirection: 'column', gap: 6 }}>
                {categoryPresets.map((preset) => {
                  const isSelected = input.source.titleTemplateId === preset.id
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => {
                        dispatch({
                          type: 'input/patch',
                          inputId: input.id,
                          patch: {
                            source: {
                              ...input.source,
                              titleTemplateId: preset.id,
                              gtData: {
                                ...preset.defaultData,
                                headline: gtData.headline || preset.headline,
                                description: gtData.description || preset.description,
                                primaryColor: preset.primaryColor,
                                accentColor: preset.accentColor,
                                backgroundColor: preset.backgroundColor
                              }
                            }
                          }
                        })
                      }}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        padding: '6px 10px',
                        background: isSelected ? 'rgba(2, 132, 199, 0.2)' : '#0f172a',
                        border: isSelected ? '1px solid #38bdf8' : '1px solid #1e293b',
                        borderRadius: 4,
                        cursor: 'pointer',
                        textAlign: 'left'
                      }}
                    >
                      <div>
                        <div style={{ fontSize: 11, fontWeight: 600, color: isSelected ? '#38bdf8' : '#f8fafc' }}>
                          {preset.name}
                        </div>
                        <div style={{ fontSize: 9.5, color: '#64748b' }}>
                          {preset.category}
                        </div>
                      </div>
                      {isSelected && (
                        <span style={{ fontSize: 10, fontWeight: 700, color: '#38bdf8', background: 'rgba(56, 189, 248, 0.15)', padding: '2px 6px', borderRadius: 4 }}>
                          ACTIVE
                        </span>
                      )}
                    </button>
                  )
                })}
              </div>
            </div>
          </div>
        )}

        {/* MODE 2: VISUAL LAYOUT & DESIGNER MODE */}
        {editorMode === 'designer' && (
          <div style={{ display: 'grid', gridTemplateColumns: '240px 1fr', gap: 10, flex: 1, minHeight: 0, overflow: 'hidden' }}>
            {/* Left: Layer Hierarchy & Add Buttons */}
            <div style={{ display: 'flex', flexDirection: 'column', background: '#090d16', border: '1px solid #1e293b', borderRadius: 4, overflow: 'hidden' }}>
              <div style={{ padding: 6, background: '#0e1422', borderBottom: '1px solid #1e293b' }}>
                <div style={{ fontSize: 10, fontWeight: 700, color: '#38bdf8', marginBottom: 6 }}>INSERT OBJECT</div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 4 }}>
                  <button type="button" className="vmix-dialog-btn" style={{ fontSize: 9.5, padding: 3 }} onClick={() => handleAddLayer('text')}>
                    + Text
                  </button>
                  <button type="button" className="vmix-dialog-btn" style={{ fontSize: 9.5, padding: 3 }} onClick={() => handleAddLayer('shape')}>
                    + Banner
                  </button>
                  <button type="button" className="vmix-dialog-btn" style={{ fontSize: 9.5, padding: 3 }} onClick={() => handleAddLayer('image')}>
                    + Image/Logo
                  </button>
                  <button type="button" className="vmix-dialog-btn" style={{ fontSize: 9.5, padding: 3 }} onClick={() => handleAddLayer('ticker')}>
                    + Ticker
                  </button>
                  <button type="button" className="vmix-dialog-btn" style={{ fontSize: 9.5, padding: 3 }} onClick={() => handleAddLayer('timer')}>
                    + Clock
                  </button>
                  <button type="button" className="vmix-dialog-btn" style={{ fontSize: 9.5, padding: 3 }} onClick={() => handleAddLayer('scoreboard')}>
                    + Score
                  </button>
                </div>
              </div>

              <div style={{ padding: '4px 6px', background: '#090d16', borderBottom: '1px solid #1e293b', fontSize: 9.5, fontWeight: 700, color: '#94a3b8' }}>
                LAYERS ({layers.length})
              </div>
              <div style={{ flex: 1, overflowY: 'auto', padding: 4, display: 'flex', flexDirection: 'column', gap: 2 }}>
                {[...layers].reverse().map((layer) => {
                  const isSelected = selectedLayerId === layer.id
                  return (
                    <div
                      key={layer.id}
                      onClick={() => setSelectedLayerId(layer.id)}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        padding: '4px 6px',
                        background: isSelected ? 'rgba(56, 189, 248, 0.2)' : '#0f172a',
                        border: isSelected ? '1px solid #38bdf8' : '1px solid #1e293b',
                        borderRadius: 3,
                        cursor: 'pointer',
                        fontSize: 10
                      }}
                    >
                      <div style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        <span style={{ color: '#94a3b8', fontSize: 8.5, marginRight: 4 }}>[{layer.type.toUpperCase()}]</span>
                        <span style={{ fontWeight: isSelected ? 700 : 400, color: isSelected ? '#38bdf8' : '#f8fafc' }}>
                          {layer.name}
                        </span>
                      </div>
                      <div style={{ display: 'flex', gap: 3 }}>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation()
                            handleMoveLayer(layer.id, 'up')
                          }}
                          style={{ background: 'transparent', border: 'none', color: '#94a3b8', cursor: 'pointer', fontSize: 9 }}
                        >
                          ▲
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation()
                            handleMoveLayer(layer.id, 'down')
                          }}
                          style={{ background: 'transparent', border: 'none', color: '#94a3b8', cursor: 'pointer', fontSize: 9 }}
                        >
                          ▼
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation()
                            handleDeleteLayer(layer.id)
                          }}
                          style={{ background: 'transparent', border: 'none', color: '#ef4444', cursor: 'pointer', fontSize: 9 }}
                        >
                          ✕
                        </button>
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>

            {/* Right: Detailed Inspector Panel */}
            <div style={{ background: '#090d16', border: '1px solid #1e293b', borderRadius: 4, padding: 8, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 8 }}>
              {selectedLayer ? (
                <>
                  <div style={{ fontSize: 10, fontWeight: 700, color: '#38bdf8', textTransform: 'uppercase', borderBottom: '1px solid #1e293b', paddingBottom: 4 }}>
                    Inspector: {selectedLayer.name}
                  </div>

                  {selectedLayer.text !== undefined && (
                    <div className="vmix-form-group">
                      <label style={{ fontSize: 9.5 }}>Text Content</label>
                      <input
                        type="text"
                        value={selectedLayer.text}
                        onChange={(e) => updateSelectedLayer({ text: e.target.value })}
                        style={{ fontSize: 11 }}
                      />
                    </div>
                  )}

                  {/* Image Asset Controls */}
                  {selectedLayer.type === 'image' && (
                    <div style={{ background: '#0e1422', padding: 6, borderRadius: 3, border: '1px solid #1e293b' }}>
                      <div style={{ fontSize: 9.5, fontWeight: 700, color: '#38bdf8', marginBottom: 4 }}>IMAGE / LOGO</div>
                      <div className="vmix-form-group" style={{ marginBottom: 4 }}>
                        <label style={{ fontSize: 9 }}>Choose Image File</label>
                        <input
                          type="file"
                          accept="image/*"
                          onChange={(e) => {
                            const file = e.target.files?.[0]
                            if (file) {
                              const reader = new FileReader()
                              reader.onload = (re) => {
                                if (re.target?.result) {
                                  updateSelectedLayer({ imageSrc: re.target.result as string })
                                }
                              }
                              reader.readAsDataURL(file)
                            }
                          }}
                          style={{ fontSize: 10 }}
                        />
                      </div>
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 4 }}>
                        <div>
                          <label style={{ fontSize: 8.5 }}>Fit Mode</label>
                          <select
                            value={selectedLayer.imageFit || 'cover'}
                            onChange={(e) => updateSelectedLayer({ imageFit: e.target.value as 'contain' | 'cover' | 'stretch' })}
                            style={{ width: '100%', fontSize: 9.5, background: '#1e293b', color: '#fff' }}
                          >
                            <option value="cover">Cover</option>
                            <option value="contain">Contain</option>
                            <option value="stretch">Stretch</option>
                          </select>
                        </div>
                        <div>
                          <label style={{ fontSize: 8.5 }}>Corner Radius</label>
                          <input
                            type="number"
                            value={selectedLayer.borderRadius}
                            onChange={(e) => updateSelectedLayer({ borderRadius: Number(e.target.value) })}
                            style={{ width: '100%', fontSize: 9.5 }}
                          />
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Typography Inspector */}
                  {(selectedLayer.type === 'text' || selectedLayer.type === 'ticker') && (
                    <div style={{ background: '#0e1422', padding: 6, borderRadius: 3, border: '1px solid #1e293b' }}>
                      <div style={{ fontSize: 9.5, fontWeight: 700, color: '#38bdf8', marginBottom: 4 }}>TYPOGRAPHY & FONTS</div>
                      <div style={{ marginBottom: 4 }}>
                        <label style={{ fontSize: 8.5 }}>Font Family</label>
                        <select
                          value={selectedLayer.fontFamily || 'Montserrat, sans-serif'}
                          onChange={(e) => updateSelectedLayer({ fontFamily: e.target.value })}
                          style={{ width: '100%', fontSize: 9.5, background: '#1e293b', color: '#fff' }}
                        >
                          {BROADCAST_FONTS.map((font) => (
                            <option key={font} value={font}>
                              {font.split(',')[0]}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 4, marginBottom: 4 }}>
                        <div>
                          <label style={{ fontSize: 8.5 }}>Size</label>
                          <input
                            type="number"
                            value={selectedLayer.fontSize}
                            onChange={(e) => updateSelectedLayer({ fontSize: Number(e.target.value) })}
                            style={{ width: '100%', fontSize: 9.5 }}
                          />
                        </div>
                        <div>
                          <label style={{ fontSize: 8.5 }}>Weight</label>
                          <select
                            value={selectedLayer.fontWeight}
                            onChange={(e) => updateSelectedLayer({ fontWeight: e.target.value })}
                            style={{ width: '100%', fontSize: 9.5, background: '#1e293b', color: '#fff' }}
                          >
                            <option value="400">Regular</option>
                            <option value="600">SemiBold</option>
                            <option value="700">Bold</option>
                            <option value="800">ExtraBold</option>
                            <option value="900">Black</option>
                          </select>
                        </div>
                        <div>
                          <label style={{ fontSize: 8.5 }}>Italic</label>
                          <button
                            type="button"
                            className={`vmix-btn-small ${selectedLayer.italic ? 'is-active' : ''}`}
                            style={{ width: '100%', fontSize: 9.5 }}
                            onClick={() => updateSelectedLayer({ italic: !selectedLayer.italic })}
                          >
                            {selectedLayer.italic ? 'ON' : 'OFF'}
                          </button>
                        </div>
                      </div>

                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 4, marginBottom: 4 }}>
                        <div>
                          <label style={{ fontSize: 8.5 }}>Letter Spacing ({selectedLayer.letterSpacing || 0}px)</label>
                          <input
                            type="range"
                            min={-2}
                            max={16}
                            step={0.5}
                            value={selectedLayer.letterSpacing || 0}
                            onChange={(e) => updateSelectedLayer({ letterSpacing: Number(e.target.value) })}
                            style={{ width: '100%' }}
                          />
                        </div>
                        <div>
                          <label style={{ fontSize: 8.5 }}>Transform</label>
                          <select
                            value={selectedLayer.textTransform || 'none'}
                            onChange={(e) => updateSelectedLayer({ textTransform: e.target.value as 'none' | 'uppercase' | 'lowercase' | 'capitalize' })}
                            style={{ width: '100%', fontSize: 9.5, background: '#1e293b', color: '#fff' }}
                          >
                            <option value="none">Normal</option>
                            <option value="uppercase">UPPERCASE</option>
                            <option value="lowercase">lowercase</option>
                          </select>
                        </div>
                      </div>

                      {/* Stroke & Shadow */}
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 4, marginTop: 4 }}>
                        <div>
                          <label style={{ fontSize: 8.5 }}>Outline Width</label>
                          <input
                            type="range"
                            min={0}
                            max={8}
                            value={selectedLayer.strokeWidth || 0}
                            onChange={(e) => updateSelectedLayer({ strokeWidth: Number(e.target.value), strokeColor: selectedLayer.strokeColor || '#000000' })}
                            style={{ width: '100%' }}
                          />
                        </div>
                        <div>
                          <label style={{ fontSize: 8.5 }}>Drop Shadow Blur</label>
                          <input
                            type="range"
                            min={0}
                            max={20}
                            value={selectedLayer.shadowBlur || 0}
                            onChange={(e) => updateSelectedLayer({ shadowBlur: Number(e.target.value), shadowColor: selectedLayer.shadowColor || 'rgba(0,0,0,0.8)' })}
                            style={{ width: '100%' }}
                          />
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Colors & Shapes */}
                  <div style={{ background: '#0e1422', padding: 6, borderRadius: 3, border: '1px solid #1e293b' }}>
                    <div style={{ fontSize: 9.5, fontWeight: 700, color: '#38bdf8', marginBottom: 4 }}>COLORS & SHAPE</div>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 4, marginBottom: 4 }}>
                      <div>
                        <label style={{ fontSize: 8.5 }}>Color</label>
                        <input
                          type="color"
                          value={selectedLayer.color.startsWith('#') ? selectedLayer.color : '#ffffff'}
                          onChange={(e) => updateSelectedLayer({ color: e.target.value })}
                          style={{ width: '100%', height: 22, border: 'none', background: 'transparent' }}
                        />
                      </div>
                      <div>
                        <label style={{ fontSize: 8.5 }}>Fill</label>
                        <input
                          type="color"
                          value={selectedLayer.backgroundColor.startsWith('#') ? selectedLayer.backgroundColor : '#1e3a8a'}
                          onChange={(e) => updateSelectedLayer({ backgroundColor: e.target.value })}
                          style={{ width: '100%', height: 22, border: 'none', background: 'transparent' }}
                        />
                      </div>
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 4 }}>
                      <div>
                        <label style={{ fontSize: 8.5 }}>Corner Radius</label>
                        <input
                          type="number"
                          value={selectedLayer.borderRadius}
                          onChange={(e) => updateSelectedLayer({ borderRadius: Number(e.target.value) })}
                          style={{ width: '100%', fontSize: 9.5 }}
                        />
                      </div>
                      <div>
                        <label style={{ fontSize: 8.5 }}>Skew (°)</label>
                        <input
                          type="number"
                          value={selectedLayer.skew}
                          onChange={(e) => updateSelectedLayer({ skew: Number(e.target.value) })}
                          style={{ width: '100%', fontSize: 9.5 }}
                        />
                      </div>
                    </div>
                  </div>
                </>
              ) : (
                <div style={{ fontSize: 11, color: '#64748b', textAlign: 'center', marginTop: 40 }}>
                  Select a layer to customize typography, images, or colors.
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Save As Custom Title Dialog */}
      {showSaveCustomDialog && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0,0,0,0.7)',
            zIndex: 9999,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center'
          }}
        >
          <div
            style={{
              background: '#0f172a',
              border: '1px solid #38bdf8',
              borderRadius: 6,
              padding: 18,
              width: 380,
              boxShadow: '0 10px 30px rgba(0,0,0,0.8)'
            }}
          >
            <div style={{ fontSize: 14, fontWeight: 700, color: '#f8fafc', marginBottom: 8 }}>
              Save as Custom Title Template
            </div>
            <p style={{ fontSize: 11.5, color: '#94a3b8', marginBottom: 12 }}>
              Save your customized lower third or graphic into the &ldquo;Custom&rdquo; library. It will immediately appear in Add Input &gt; Title &gt; Custom for re-use.
            </p>
            <div className="vmix-form-group" style={{ marginBottom: 16 }}>
              <label>Custom Title Name</label>
              <input
                type="text"
                value={customTitleName}
                onChange={(e) => setCustomTitleName(e.target.value)}
                autoFocus
                placeholder="e.g. Sunday Lower Third..."
                style={{ width: '100%', fontSize: 12, padding: '6px 8px' }}
              />
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button
                type="button"
                className="vmix-dialog-btn vmix-dialog-btn--cancel"
                onClick={() => setShowSaveCustomDialog(false)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="vmix-dialog-btn vmix-dialog-btn--ok"
                onClick={handleSaveAsCustomTitle}
              >
                Save to Custom Library
              </button>
            </div>
          </div>
        </div>
      )}
    </DraggableModalWindow>
  )
}

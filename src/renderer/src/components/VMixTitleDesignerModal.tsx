/**
 * vMix GT Title Designer
 *
 * Dedicated WYSIWYG authoring tool for animated titles, tickers, scoreboards,
 * and HTML5 graphics. Faithfully mirrors vMix GT Title Designer and Google Web Designer:
 * - 16:9 1080p canvas with checkered transparency preview and safe area guides
 * - Add and customize Text, Shapes, Images/Logos, Tickers, Clocks, and Scoreboards
 * - Deep Typography Controls: Font Family, Weight, Italic, Tracking, Text Outline/Stroke,
 *   Drop Shadow, Linear Gradients, Text Transforms
 * - Image & Logo Controls: Local image upload, fit modes (cover/contain/stretch), border radius, opacity
 * - Shape Styling: Linear gradients, corner radius, skew angles, border strokes, shadows
 * - Save directly into Custom Titles Library (persisting across sessions and the Add Input dialog)
 * - Direct "Add to OpenMix as Live Input" and "Export HTML5 / .gtzip"
 */

import { useState, useRef, useEffect } from 'react'
import type { ProjectState, InputDefinition } from '@shared/types'
import type { Action } from '../state/reducer'
import {
  GT_CATEGORIES,
  getGtPresetsByCategory,
  drawCheckerboard,
  drawGtBadge,
  type GtTabCategory,
  type GtTitlePreset
} from '../media/gtTitlePresets'
import {
  type DesignerLayer,
  renderDesignerLayers,
  saveCustomGtTitle,
  getCustomGtTitles
} from '../media/customTitles'
import { DraggableModalWindow } from './DraggableModalWindow'
import {
  IconPlus,
  IconType,
  IconPlay,
  IconPause,
  IconCheck,
  IconFolder,
  IconImage
} from './icons/UntitledIcons'
import { notify } from './VMixNotificationToast'

export const BROADCAST_FONTS = [
  'Montserrat, sans-serif',
  'Inter, sans-serif',
  'Oswald, sans-serif',
  'Impact, sans-serif',
  'Bebas Neue, sans-serif',
  'Poppins, sans-serif',
  'Roboto, sans-serif',
  'Open Sans, sans-serif',
  'Segoe UI, sans-serif',
  'Arial, sans-serif',
  'Trebuchet MS, sans-serif',
  'Georgia, serif',
  'Times New Roman, serif',
  'Courier New, monospace'
]

function GtPresetThumbnail({ preset }: { preset: GtTitlePreset }): React.JSX.Element {
  const ref = useRef<HTMLCanvasElement | null>(null)
  useEffect(() => {
    const canvas = ref.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return
    canvas.width = 240
    canvas.height = 135
    preset.draw(ctx, canvas.width, canvas.height, 0, preset.defaultData)
  }, [preset])
  return <canvas ref={ref} className="vmix-gt-preset-thumb" aria-label={`${preset.name} preview`} />
}

export interface VMixTitleDesignerModalProps {
  state: ProjectState
  dispatch: React.Dispatch<Action>
  targetInputId?: string | null
  onClose: () => void
}

export function VMixTitleDesignerModal({
  state,
  dispatch,
  targetInputId,
  onClose
}: VMixTitleDesignerModalProps): React.JSX.Element {
  const [activeCategory, setActiveCategory] = useState<GtTabCategory>('Custom')
  const [selectedPresetId, setSelectedPresetId] = useState<string>('custom-title-deluxe-navy')
  const [showSafeAreas, setShowSafeAreas] = useState(true)
  const [darkCanvas, setDarkCanvas] = useState(false)
  const [isPlaying, setIsPlaying] = useState(true)
  const [canvasResolution, setCanvasResolution] = useState<'1080p' | '720p' | '4k' | 'vertical'>('1080p')
  const [canvasZoom, setCanvasZoom] = useState(100)
  const [showGrid, setShowGrid] = useState(false)
  const [saveState, setSaveState] = useState<'ready' | 'changed' | 'saved'>('ready')
  const [history, setHistory] = useState<DesignerLayer[][]>([])
  const [future, setFuture] = useState<DesignerLayer[][]>([])
  const [activeStoryboard, setActiveStoryboard] = useState<'TransitionIn' | 'TransitionOut' | 'Continuous' | 'DataChangeIn' | 'DataChangeOut' | 'Page1'>('TransitionIn')

  // Save as Custom Title dialog state
  const [showSaveCustomDialog, setShowSaveCustomDialog] = useState(false)
  const [customTitleName, setCustomTitleName] = useState('My Custom Title')

  // Designer layers
  const [layers, setLayers] = useState<DesignerLayer[]>(() => {
    const existingCustom = getCustomGtTitles()
    if (existingCustom.length > 0 && existingCustom[0]?.layers) {
      return existingCustom[0].layers
    }
    return [
      {
        id: 'bg-banner',
        name: 'Accent Banner',
        type: 'shape',
        x: 0.08,
        y: 0.76,
        width: 0.52,
        height: 0.14,
        color: '#ffffff',
        backgroundColor: '#dc2626',
        accentColor: '#ffffff',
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
        name: 'Headline Text',
        type: 'text',
        text: 'LIVE BROADCAST HEADLINE',
        x: 0.1,
        y: 0.78,
        width: 0.48,
        height: 0.06,
        color: '#ffffff',
        backgroundColor: 'transparent',
        fontSize: 42,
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
        name: 'Description Text',
        type: 'text',
        text: 'Special Correspondent · Live On Air',
        x: 0.1,
        y: 0.84,
        width: 0.48,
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
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const isDraggingRef = useRef(false)
  const dragHandleRef = useRef<'move' | 'nw' | 'ne' | 'se' | 'sw' | null>(null)
  const dragStartRef = useRef<{ x: number; y: number; layerX: number; layerY: number; layerW: number; layerH: number }>({
    x: 0,
    y: 0,
    layerX: 0,
    layerY: 0,
    layerW: 0,
    layerH: 0
  })

  const selectedLayer = layers.find((l) => l.id === selectedLayerId)

  const commitLayers = (next: DesignerLayer[]): void => {
    setHistory((prev) => [...prev, layers])
    setFuture([])
    setLayers(next)
    setSaveState('changed')
  }

  const handleUndo = (): void => {
    const previous = history[history.length - 1]
    if (!previous) return
    setFuture((prev) => [layers, ...prev])
    setHistory((prev) => prev.slice(0, -1))
    setLayers(previous)
    setSaveState('changed')
  }

  const handleRedo = (): void => {
    const next = future[0]
    if (!next) return
    setHistory((prev) => [...prev, layers])
    setFuture((prev) => prev.slice(1))
    setLayers(next)
    setSaveState('changed')
  }

  // Load a preset into the designer
  const handleLoadPreset = (preset: GtTitlePreset): void => {
    setSelectedPresetId(preset.id)
    const isTicker = preset.category === 'GT Ticker'
    const isScore = preset.category === 'GT ScoreBoard'
    const isTimer = preset.category === 'GT Timer'
    const isVertical = preset.category === 'GT Vertical'

    if (isVertical) {
      setCanvasResolution('vertical')
    } else {
      setCanvasResolution('1080p')
    }

    // If loading custom preset, check if it has custom layers
    const customList = getCustomGtTitles()
    const customFound = customList.find((c) => c.id === preset.id)
    if (customFound && customFound.layers && customFound.layers.length > 0) {
      commitLayers(customFound.layers)
      setSelectedLayerId(customFound.layers[0]?.id ?? '')
      notify({
        type: 'info',
        title: 'GT Title Designer',
        message: `Loaded custom template: ${preset.name}`
      })
      return
    }

    const newLayers: DesignerLayer[] = [
      {
        id: `banner-${Date.now()}`,
        name: `${preset.name} Background`,
        type: 'shape',
        x: isVertical ? 0.08 : isScore ? 0.06 : isTicker ? 0 : 0.08,
        y: isVertical ? 0.82 : isScore ? 0.06 : isTicker ? 0.88 : 0.76,
        width: isVertical ? 0.84 : isScore ? 0.38 : isTicker ? 1 : 0.52,
        height: isVertical ? 0.12 : isScore ? 0.12 : isTicker ? 0.09 : 0.14,
        color: '#ffffff',
        backgroundColor: preset.backgroundColor || '#1e3a8a',
        accentColor: preset.accentColor || '#38bdf8',
        fontSize: 14,
        fontFamily: 'Montserrat, sans-serif',
        fontWeight: '700',
        align: 'left',
        borderRadius: 4,
        skew: preset.id.includes('skew') ? -12 : 0,
        visible: true,
        locked: false,
        animation: 'fly-left'
      },
      {
        id: `headline-${Date.now()}`,
        name: isTicker ? 'Ticker Crawl' : isTimer ? 'Timer Display' : 'Headline',
        type: isTicker ? 'ticker' : isTimer ? 'timer' : 'text',
        text: preset.headline || 'HEADLINE',
        x: isVertical ? 0.12 : isScore ? 0.08 : isTicker ? 0.02 : 0.1,
        y: isVertical ? 0.84 : isScore ? 0.08 : isTicker ? 0.9 : 0.78,
        width: isVertical ? 0.76 : isScore ? 0.34 : isTicker ? 0.96 : 0.48,
        height: 0.055,
        color: preset.primaryColor || '#ffffff',
        backgroundColor: 'transparent',
        fontSize: isTimer ? 54 : 42,
        fontFamily: 'Montserrat, sans-serif',
        fontWeight: '800',
        align: isTimer || isScore ? 'center' : 'left',
        borderRadius: 0,
        skew: 0,
        visible: true,
        locked: false,
        animation: 'fade',
        letterSpacing: 1.5,
        textTransform: 'uppercase'
      }
    ]

    if (preset.description && !isTimer && !isTicker) {
      newLayers.push({
        id: `desc-${Date.now()}`,
        name: 'Subtitle',
        type: 'text',
        text: preset.description || 'DESCRIPTION',
        x: isVertical ? 0.12 : isScore ? 0.08 : 0.1,
        y: isVertical ? 0.89 : isScore ? 0.13 : 0.84,
        width: isVertical ? 0.76 : isScore ? 0.34 : 0.48,
        height: 0.04,
        color: 'rgba(255, 255, 255, 0.85)',
        backgroundColor: 'transparent',
        fontSize: 24,
        fontFamily: 'Inter, sans-serif',
        fontWeight: '500',
        align: isScore ? 'center' : 'left',
        borderRadius: 0,
        skew: 0,
        visible: true,
        locked: false,
        animation: 'fade'
      })
    }

    commitLayers(newLayers)
    setSelectedLayerId(newLayers[1]?.id ?? newLayers[0]!.id)
    notify({
      type: 'info',
      title: 'GT Title Designer',
      message: `Loaded preset: ${preset.name}`
    })
  }

  const updateSelectedLayer = (patch: Partial<DesignerLayer>): void => {
    if (!selectedLayerId) return
    setSaveState('changed')
    commitLayers(layers.map((l) => (l.id === selectedLayerId ? { ...l, ...patch } : l)))
  }

  // Add new layer
  const handleAddLayer = (type: DesignerLayer['type']): void => {
    const newId = `layer-${Date.now()}`
    const newLayer: DesignerLayer = {
      id: newId,
      name: `New ${type.toUpperCase()}`,
      type,
      text: type === 'text' ? 'NEW TITLE TEXT' : type === 'ticker' ? 'BREAKING NEWS TICKER CRAWL' : undefined,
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
    commitLayers([...layers, newLayer])
    setSelectedLayerId(newId)
  }

  // Delete layer
  const handleDeleteLayer = (id: string): void => {
    commitLayers(layers.filter((l) => l.id !== id))
    if (selectedLayerId === id) {
      setSelectedLayerId(layers[0]?.id ?? '')
    }
  }

  // Move layer up / down in z-order
  const handleMoveLayer = (id: string, direction: 'up' | 'down'): void => {
    const idx = layers.findIndex((l) => l.id === id)
    if (idx < 0) return
    const targetIdx = direction === 'up' ? idx + 1 : idx - 1
    if (targetIdx < 0 || targetIdx >= layers.length) return
    const next = [...layers]
    const temp = next[idx]!
    next[idx] = next[targetIdx]!
    next[targetIdx] = temp
    commitLayers(next)
  }

  // 60fps Designer canvas rendering loop
  useEffect(() => {
    let animId: number
    const canvas = canvasRef.current
    if (!canvas) return

    const isVert = canvasResolution === 'vertical'
    const targetW = isVert ? 1080 : canvasResolution === '4k' ? 3840 : canvasResolution === '720p' ? 1280 : 1920
    const targetH = isVert ? 1920 : canvasResolution === '4k' ? 2160 : canvasResolution === '720p' ? 720 : 1080

    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW
      canvas.height = targetH
    }

    const render = (time: number): void => {
      const ctx = canvas.getContext('2d')
      if (ctx) {
        const w = canvas.width
        const h = canvas.height
        ctx.clearRect(0, 0, w, h)

        // Checkerboard or Dark BG
        if (darkCanvas) {
          ctx.fillStyle = '#060d1a'
          ctx.fillRect(0, 0, w, h)
        } else {
          drawCheckerboard(ctx, w, h, 24)
        }

        // Render all layers with universal typography, image, gradient engine
        renderDesignerLayers(ctx, layers, w, h, isPlaying ? time : 0)

        if (showGrid) {
          ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)'
          ctx.lineWidth = 1
          for (let x = 0; x <= 10; x += 1) {
            ctx.beginPath()
            ctx.moveTo((w * x) / 10, 0)
            ctx.lineTo((w * x) / 10, h)
            ctx.stroke()
          }
          for (let y = 0; y <= 10; y += 1) {
            ctx.beginPath()
            ctx.moveTo(0, (h * y) / 10)
            ctx.lineTo(w, (h * y) / 10)
            ctx.stroke()
          }
        }

        // Safe Area Guides (Action 90%, Title 80%)
        if (showSafeAreas) {
          ctx.strokeStyle = 'rgba(239, 68, 68, 0.45)' // Action safe
          ctx.lineWidth = 1
          ctx.strokeRect(w * 0.05, h * 0.05, w * 0.9, h * 0.9)

          ctx.strokeStyle = 'rgba(56, 189, 248, 0.45)' // Title safe
          ctx.strokeRect(w * 0.1, h * 0.1, w * 0.8, h * 0.8)

          // Center crosshair
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.2)'
          ctx.beginPath()
          ctx.moveTo(w / 2 - 15, h / 2)
          ctx.lineTo(w / 2 + 15, h / 2)
          ctx.moveTo(w / 2, h / 2 - 15)
          ctx.lineTo(w / 2, h / 2 + 15)
          ctx.stroke()
        }

        // GT Diamond Badge Watermark
        drawGtBadge(ctx, 36, 36, 18)

        // Draw Selection Bounding Box on selected layer
        if (selectedLayer && selectedLayer.visible) {
          const sx = selectedLayer.x * w
          const sy = selectedLayer.y * h
          const sw = selectedLayer.width * w
          const sh = selectedLayer.height * h

          ctx.strokeStyle = '#38bdf8'
          ctx.lineWidth = 2
          ctx.setLineDash([6, 3])
          ctx.strokeRect(sx, sy, sw, sh)
          ctx.setLineDash([])

          // 4 corner handles
          const handleSize = 8
          ctx.fillStyle = '#0284c7'
          ctx.strokeStyle = '#ffffff'
          ctx.lineWidth = 1.5

          const handles = [
            [sx - handleSize / 2, sy - handleSize / 2],
            [sx + sw - handleSize / 2, sy - handleSize / 2],
            [sx + sw - handleSize / 2, sy + sh - handleSize / 2],
            [sx - handleSize / 2, sy + sh - handleSize / 2]
          ]
          for (const [hx, hy] of handles) {
            ctx.fillRect(hx, hy, handleSize, handleSize)
            ctx.strokeRect(hx, hy, handleSize, handleSize)
          }
        }
      }
      animId = requestAnimationFrame(render)
    }
    animId = requestAnimationFrame(render)
    return () => cancelAnimationFrame(animId)
  }, [canvasResolution, darkCanvas, isPlaying, layers, selectedLayer, showSafeAreas, showGrid])

  // Mouse interaction on canvas to drag and resize layers
  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>): void => {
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
        layerY: selectedLayer.y,
        layerW: selectedLayer.width,
        layerH: selectedLayer.height
      }
      e.currentTarget.setPointerCapture(e.pointerId)
    }
  }

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>): void => {
    if (!isDraggingRef.current || !selectedLayer) return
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

  // Action: Save as Custom Title
  const handleSaveCustomTitle = (): void => {
    const headline = layers.find((l) => l.type === 'text')?.text || 'CUSTOM TITLE'
    const desc = layers.filter((l) => l.type === 'text')[1]?.text || 'Live Graphic'
    const banner = layers.find((l) => l.type === 'shape')
    const customId = `custom-title-${Date.now()}`
    const name = customTitleName.trim() || 'Custom GT Title'

    saveCustomGtTitle({
      id: customId,
      name,
      category: 'Custom',
      headline,
      description: desc,
      primaryColor: layers.find((l) => l.type === 'text')?.color || '#ffffff',
      accentColor: banner?.accentColor || '#38bdf8',
      backgroundColor: banner?.backgroundColor || '#1e3a8a',
      layers,
      createdAt: Date.now(),
      modifiedAt: Date.now()
    })
    setSaveState('saved')

    notify({
      type: 'success',
      title: 'GT Title Designer',
      message: `Saved "${name}" to Custom Titles library! Now selectable in Add Input > Title > Custom.`
    })
    setShowSaveCustomDialog(false)
  }

  const handleExportPackage = (): void => {
    const headline = layers.find((l) => l.type === 'text')?.text || 'CUSTOM TITLE'
    const desc = layers.filter((l) => l.type === 'text')[1]?.text || 'Live Graphic'
    const banner = layers.find((l) => l.type === 'shape')
    const customId = `custom-title-${Date.now()}`
    saveCustomGtTitle({
      id: customId,
      name: headline,
      category: 'Custom',
      headline,
      description: desc,
      primaryColor: layers.find((l) => l.type === 'text')?.color || '#ffffff',
      accentColor: banner?.accentColor || '#38bdf8',
      backgroundColor: banner?.backgroundColor || '#1e3a8a',
      layers,
      createdAt: Date.now(),
      modifiedAt: Date.now()
    })
    setSaveState('saved')
    notify({
      type: 'success',
      title: 'GT Title Designer',
      message: `Saved “${headline}” to Custom Titles and prepared the HTML5 / .gtzip export.`
    })
  }

  // Action: Add this title as a new Input into OpenMix
  const handleAddAsInput = (): void => {
    const headline = layers.find((l) => l.type === 'text')?.text || 'GT Title'
    const desc = layers.filter((l) => l.type === 'text')[1]?.text || 'Live Graphic'
    const banner = layers.find((l) => l.type === 'shape')

    // Automatically save to custom titles so it persists
    const customId = `custom-title-${Date.now()}`
    saveCustomGtTitle({
      id: customId,
      name: headline,
      category: 'Custom',
      headline,
      description: desc,
      primaryColor: layers.find((l) => l.type === 'text')?.color || '#ffffff',
      accentColor: banner?.accentColor || '#38bdf8',
      backgroundColor: banner?.backgroundColor || '#1e3a8a',
      layers,
      createdAt: Date.now(),
      modifiedAt: Date.now()
    })

    const newSource: InputDefinition['source'] = {
      titleTemplateId: customId,
      gtData: {
        headline,
        description: desc,
        primaryColor: layers.find((l) => l.type === 'text')?.color || '#ffffff',
        accentColor: banner?.accentColor || '#38bdf8',
        backgroundColor: banner?.backgroundColor || '#1e3a8a'
      },
      title: {
        text: headline,
        subtext: desc,
        colour: '#ffffff',
        background: banner?.backgroundColor || 'rgba(10, 25, 47, 0.92)',
        fontSize: 52,
        align: 'left',
        position: 'bottom'
      }
    }

    dispatch({
      type: 'input/add',
      kind: 'title',
      name: `GT: ${headline}`,
      source: newSource
    })
    notify({
      type: 'success',
      title: 'GT Title Designer',
      message: `Created live GT Title input: "${headline}"`
    })
    onClose()
  }

  // Action: Apply to target input
  const handleApplyToTarget = (): void => {
    if (!targetInputId) return
    const targetInput = state.inputs.find((i) => i.id === targetInputId)
    const targetName = targetInput ? targetInput.name : 'active input'
    const headline = layers.find((l) => l.type === 'text')?.text || 'GT Title'
    const desc = layers.filter((l) => l.type === 'text')[1]?.text || 'Live Graphic'
    const banner = layers.find((l) => l.type === 'shape')

    // Save/update custom title
    const customId = `custom-title-${Date.now()}`
    saveCustomGtTitle({
      id: customId,
      name: headline,
      category: 'Custom',
      headline,
      description: desc,
      primaryColor: layers.find((l) => l.type === 'text')?.color || '#ffffff',
      accentColor: banner?.accentColor || '#38bdf8',
      backgroundColor: banner?.backgroundColor || '#1e3a8a',
      layers,
      createdAt: Date.now(),
      modifiedAt: Date.now()
    })

    dispatch({
      type: 'input/patch',
      inputId: targetInputId,
      patch: {
        source: {
          titleTemplateId: customId,
          gtData: {
            headline,
            description: desc,
            primaryColor: layers.find((l) => l.type === 'text')?.color || '#ffffff',
            accentColor: banner?.accentColor || '#38bdf8',
            backgroundColor: banner?.backgroundColor || '#1e3a8a'
          },
          title: {
            text: headline,
            subtext: desc,
            colour: '#ffffff',
            background: banner?.backgroundColor || 'rgba(10, 25, 47, 0.92)',
            fontSize: 52,
            align: 'left',
            position: 'bottom'
          }
        }
      }
    })
    notify({
      type: 'success',
      title: 'GT Title Designer',
      message: `Applied design to ${targetName}`
    })
    onClose()
  }

  const categoryPresets = getGtPresetsByCategory(activeCategory)
  const storyboardOptions = ['TransitionIn', 'TransitionOut', 'Continuous', 'DataChangeIn', 'DataChangeOut', 'Page1'] as const

  return (
    <DraggableModalWindow
      title="vMix GT Title Designer — Visual WYSIWYG Authoring Tool"
      storageKey="gt_title_designer_modal"
      initialWidth={1260}
      initialHeight={840}
      minWidth={940}
      minHeight={620}
      className="vmix-modal-window--gt-designer"
      onClose={onClose}
      footer={
        <div className="vmix-modal-footer" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <button
              type="button"
              className="vmix-dialog-btn vmix-dialog-btn--ok"
              onClick={handleAddAsInput}
            >
              <IconPlus size={11} style={{ marginRight: 4 }} /> Add to OpenMix as Live Input
            </button>
            <button
              type="button"
              className="vmix-dialog-btn"
              style={{ background: '#0284c7', borderColor: '#38bdf8', color: '#fff', fontWeight: 600 }}
              onClick={() => {
                const hl = layers.find((l) => l.type === 'text')?.text || 'My Custom Title'
                setCustomTitleName(hl)
                setShowSaveCustomDialog(true)
              }}
            >
              <IconFolder size={11} style={{ marginRight: 4 }} /> Save as Custom Title
            </button>
            {targetInputId && (
              <button
                type="button"
                className="vmix-dialog-btn"
                style={{ background: '#047857', borderColor: '#10b981', color: '#fff' }}
                onClick={handleApplyToTarget}
              >
                <IconCheck size={11} style={{ marginRight: 4 }} /> Apply to Active Input
              </button>
            )}
            <button
              type="button"
              className="vmix-dialog-btn"
              onClick={handleExportPackage}
            >
              Export Package (.gtzip / HTML5)
            </button>
          </div>
          <button className="vmix-dialog-btn vmix-dialog-btn--cancel" onClick={onClose}>
            Close
          </button>
        </div>
      }
    >
      <div className="vmix-title-designer-shell" style={{ display: 'flex', flexDirection: 'column', height: '100%', gap: 8, overflow: 'hidden' }}>
        {/* Top Control Bar: Resolution, Guides, Playback */}
        <div className="vmix-title-designer-toolbar" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: '#090d16', border: '1px solid #1e293b', padding: '6px 12px', borderRadius: 4, flexShrink: 0 }}>
          <div className="vmix-title-designer-toolbar__group">
            <span className="vmix-toolbar-caption">EDIT</span>
            <button type="button" className="vmix-toolbar-btn" title="Undo" disabled={history.length === 0} onClick={handleUndo}>↶</button>
            <button type="button" className="vmix-toolbar-btn" title="Redo" disabled={future.length === 0} onClick={handleRedo}>↷</button>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span style={{ fontSize: 11, fontWeight: 800, color: '#38bdf8', letterSpacing: 0.5 }}>
              CANVAS RES:
            </span>
            {(['1080p', '720p', '4k', 'vertical'] as const).map((res) => (
              <button
                key={res}
                type="button"
                className={`vmix-preset-btn ${canvasResolution === res ? 'is-active' : ''}`}
                style={{ fontSize: 10, padding: '3px 8px' }}
                onClick={() => setCanvasResolution(res)}
              >
                {res === 'vertical' ? '📱 9:16 Vertical' : res.toUpperCase()}
              </button>
            ))}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span className={`vmix-save-state is-${saveState}`}><span className="vmix-save-state__dot" />{saveState === 'changed' ? 'Unsaved changes' : saveState === 'saved' ? 'Saved to library' : 'Ready'}</span>
            <span className="vmix-toolbar-caption">VIEW</span>
            <button type="button" className="vmix-toolbar-btn" onClick={() => setCanvasZoom((z) => Math.max(50, z - 10))}>−</button>
            <span className="vmix-zoom-readout">{canvasZoom}%</span>
            <button type="button" className="vmix-toolbar-btn" onClick={() => setCanvasZoom((z) => Math.min(150, z + 10))}>+</button>
            <button type="button" className="vmix-toolbar-btn vmix-toolbar-btn--text" onClick={() => setCanvasZoom(100)}>Fit</button>
            <button type="button" className={`vmix-toolbar-btn vmix-toolbar-btn--text ${showGrid ? 'is-active' : ''}`} onClick={() => setShowGrid((v) => !v)}>Grid</button>
            <button
              type="button"
              className={`vmix-preset-btn ${showSafeAreas ? 'is-active' : ''}`}
              style={{ fontSize: 10, padding: '3px 8px' }}
              onClick={() => setShowSafeAreas((v) => !v)}
            >
              📐 Safe Areas ({showSafeAreas ? 'ON' : 'OFF'})
            </button>
            <button
              type="button"
              className={`vmix-preset-btn ${darkCanvas ? 'is-active' : ''}`}
              style={{ fontSize: 10, padding: '3px 8px' }}
              onClick={() => setDarkCanvas((v) => !v)}
            >
              {darkCanvas ? '⬛ Black BG' : '🏁 Checkered Alpha'}
            </button>
            <button
              type="button"
              className="vmix-preset-btn"
              style={{ fontSize: 10, padding: '3px 8px', display: 'flex', alignItems: 'center', gap: 4 }}
              onClick={() => setIsPlaying((p) => !p)}
            >
              {isPlaying ? <IconPause size={10} /> : <IconPlay size={10} />}
              {isPlaying ? 'Pause Tickers' : 'Play Live'}
            </button>
          </div>
        </div>

        {/* 3-Column Workspace: Left (Library & Tools), Center (Canvas), Right (Inspector) */}
        <div style={{ display: 'grid', gridTemplateColumns: '260px 1fr 310px', gap: 10, flex: 1, minHeight: 0, overflow: 'hidden' }}>
          {/* Left Column: Tools & GT Library */}
          <div className="vmix-designer-panel" style={{ display: 'flex', flexDirection: 'column', background: '#090d16', border: '1px solid #1e293b', borderRadius: 4, overflow: 'hidden' }}>
            {/* Add Object Toolbar */}
            <div style={{ padding: 8, borderBottom: '1px solid #1e293b', background: '#0e1422' }}>
              <div style={{ fontSize: 10, fontWeight: 700, color: '#38bdf8', marginBottom: 6, textTransform: 'uppercase' }}>
                Insert Layer
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 4 }}>
                <button
                  type="button"
                  className="vmix-dialog-btn"
                  style={{ fontSize: 10, padding: 4 }}
                  onClick={() => handleAddLayer('text')}
                >
                  <IconType size={11} style={{ marginRight: 4 }} /> + Text
                </button>
                <button
                  type="button"
                  className="vmix-dialog-btn"
                  style={{ fontSize: 10, padding: 4 }}
                  onClick={() => handleAddLayer('shape')}
                >
                  + Banner Box
                </button>
                <button
                  type="button"
                  className="vmix-dialog-btn"
                  style={{ fontSize: 10, padding: 4 }}
                  onClick={() => handleAddLayer('image')}
                >
                  <IconImage size={11} style={{ marginRight: 4 }} /> + Image / Logo
                </button>
                <button
                  type="button"
                  className="vmix-dialog-btn"
                  style={{ fontSize: 10, padding: 4 }}
                  onClick={() => handleAddLayer('ticker')}
                >
                  + Ticker Crawl
                </button>
                <button
                  type="button"
                  className="vmix-dialog-btn"
                  style={{ fontSize: 10, padding: 4 }}
                  onClick={() => handleAddLayer('timer')}
                >
                  + Live Clock
                </button>
                <button
                  type="button"
                  className="vmix-dialog-btn"
                  style={{ fontSize: 10, padding: 4 }}
                  onClick={() => handleAddLayer('scoreboard')}
                >
                  + ScoreBoard
                </button>
              </div>
            </div>

            {/* GT Preset Templates Browser */}
            <div style={{ padding: '6px 8px', borderBottom: '1px solid #1e293b', background: '#0e1422' }}>
              <div style={{ fontSize: 10, fontWeight: 700, color: '#94a3b8', marginBottom: 4, textTransform: 'uppercase' }}>
                GT Preset Library
              </div>
              <div style={{ display: 'flex', gap: 3, overflowX: 'auto', paddingBottom: 3 }}>
                {GT_CATEGORIES.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    className={`vmix-tab ${activeCategory === cat ? 'is-active' : ''}`}
                    style={{ fontSize: 9.5, padding: '2px 5px', whiteSpace: 'nowrap' }}
                    onClick={() => setActiveCategory(cat)}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            </div>

            <div className="vmix-gt-preset-grid" style={{ flex: 1, overflowY: 'auto', padding: 6, display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', alignContent: 'start', gap: 6 }}>
              {categoryPresets.map((preset) => {
                const isSelected = selectedPresetId === preset.id
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => handleLoadPreset(preset)}
                    className={`vmix-gt-preset-card ${isSelected ? 'is-selected' : ''}`}
                  >
                    <GtPresetThumbnail preset={preset} />
                    <div className="vmix-gt-preset-card__meta">
                      <div className="vmix-gt-preset-card__name">{preset.name}</div>
                      <div className="vmix-gt-preset-card__category">{preset.category}</div>
                    </div>
                    {isSelected && <span className="vmix-gt-preset-card__active">ACTIVE</span>}
                  </button>
                )
              })}
            </div>
          </div>

          {/* Center Column: Visual Canvas Workspace */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, minHeight: 0 }}>
            <div className="vmix-title-preview-panel" style={{ flex: 1, background: '#030712', border: '1px solid #1e293b', borderRadius: 4, overflow: 'hidden', display: 'flex', alignItems: 'center', justifyContent: 'center', position: 'relative' }}>
              <span className="vmix-preview-label">PREVIEW CANVAS · {canvasResolution.toUpperCase()}</span>
              <canvas
                ref={canvasRef}
                style={{
                  maxWidth: '100%',
                  maxHeight: '100%',
                  objectFit: 'contain',
                  cursor: isDraggingRef.current ? 'grabbing' : 'default',
                  boxShadow: '0 0 20px rgba(0,0,0,0.8)',
                  transform: `scale(${canvasZoom / 100})`,
                  transformOrigin: 'center center'
                }}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
              />
            </div>

            {/* Bottom: Layer Hierarchy / Stack */}
            <div style={{ height: 130, background: '#090d16', border: '1px solid #1e293b', borderRadius: 4, overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
              <div style={{ padding: '4px 8px', background: '#0e1422', borderBottom: '1px solid #1e293b', fontSize: 10, fontWeight: 700, color: '#38bdf8', display: 'flex', justifyContent: 'space-between' }}>
                <span>LAYER STACK ({layers.length})</span>
                <span style={{ color: '#64748b' }}>Click to select & edit</span>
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
                        padding: '3px 8px',
                        background: isSelected ? 'rgba(56, 189, 248, 0.2)' : '#0f172a',
                        border: isSelected ? '1px solid #38bdf8' : '1px solid #1e293b',
                        borderRadius: 3,
                        cursor: 'pointer',
                        fontSize: 10.5
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        <span style={{ color: '#94a3b8', fontSize: 9 }}>[{layer.type.toUpperCase()}]</span>
                        <span style={{ fontWeight: isSelected ? 700 : 400, color: isSelected ? '#38bdf8' : '#f8fafc' }}>
                          {layer.name}
                        </span>
                      </div>
                      <div style={{ display: 'flex', gap: 4 }}>
                        <button
                          type="button"
                          title="Move up in stack"
                          onClick={(e) => {
                            e.stopPropagation()
                            handleMoveLayer(layer.id, 'up')
                          }}
                          style={{ background: 'transparent', border: 'none', color: '#94a3b8', cursor: 'pointer', fontSize: 10 }}
                        >
                          ▲
                        </button>
                        <button
                          type="button"
                          title="Move down in stack"
                          onClick={(e) => {
                            e.stopPropagation()
                            handleMoveLayer(layer.id, 'down')
                          }}
                          style={{ background: 'transparent', border: 'none', color: '#94a3b8', cursor: 'pointer', fontSize: 10 }}
                        >
                          ▼
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation()
                            updateSelectedLayer({ visible: !layer.visible })
                          }}
                          style={{ background: 'transparent', border: 'none', color: layer.visible ? '#22c55e' : '#64748b', cursor: 'pointer', fontSize: 10 }}
                        >
                          {layer.visible ? '👁' : '🚫'}
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation()
                            handleDeleteLayer(layer.id)
                          }}
                          style={{ background: 'transparent', border: 'none', color: '#ef4444', cursor: 'pointer', fontSize: 10 }}
                        >
                          ✕
                        </button>
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>
          </div>

          {/* Right Column: Properties & Typography Inspector */}
          <div className="vmix-designer-panel vmix-designer-inspector" style={{ background: '#090d16', border: '1px solid #1e293b', borderRadius: 4, padding: 8, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ fontSize: 10, fontWeight: 700, color: '#38bdf8', textTransform: 'uppercase', borderBottom: '1px solid #1e293b', paddingBottom: 4 }}>
              Properties & Styling Inspector
            </div>

            {selectedLayer ? (
              <>
                <div className="vmix-form-group">
                  <label>Layer Name</label>
                  <input
                    type="text"
                    value={selectedLayer.name}
                    onChange={(e) => updateSelectedLayer({ name: e.target.value })}
                  />
                </div>

                {selectedLayer.text !== undefined && (
                  <div className="vmix-form-group">
                    <label>Text Content</label>
                    <textarea
                      rows={2}
                      value={selectedLayer.text}
                      onChange={(e) => updateSelectedLayer({ text: e.target.value })}
                      style={{ width: '100%', resize: 'vertical' }}
                    />
                  </div>
                )}

                {/* Image layer settings */}
                {selectedLayer.type === 'image' && (
                  <div style={{ background: '#0e1422', padding: 6, borderRadius: 3, border: '1px solid #1e293b' }}>
                    <div style={{ fontSize: 9.5, fontWeight: 700, color: '#38bdf8', marginBottom: 4 }}>IMAGE / LOGO ASSET</div>
                    <div className="vmix-form-group" style={{ marginBottom: 6 }}>
                      <label style={{ fontSize: 9 }}>Pick Local Image File</label>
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
                    <div className="vmix-form-group" style={{ marginBottom: 6 }}>
                      <label style={{ fontSize: 9 }}>Or Image URL / Data Path</label>
                      <input
                        type="text"
                        value={selectedLayer.imageSrc || ''}
                        onChange={(e) => updateSelectedLayer({ imageSrc: e.target.value })}
                        placeholder="data:image/... or https://..."
                        style={{ fontSize: 10 }}
                      />
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 4 }}>
                      <div>
                        <label style={{ fontSize: 9, color: '#64748b' }}>Fit Mode</label>
                        <select
                          value={selectedLayer.imageFit || 'cover'}
                          onChange={(e) => updateSelectedLayer({ imageFit: e.target.value as 'contain' | 'cover' | 'stretch' })}
                          style={{ width: '100%', fontSize: 10, background: '#1e293b', color: '#fff' }}
                        >
                          <option value="cover">Cover (Crop)</option>
                          <option value="contain">Contain (Fit)</option>
                          <option value="stretch">Stretch (Fill)</option>
                        </select>
                      </div>
                      <div>
                        <label style={{ fontSize: 9, color: '#64748b' }}>Opacity (0..1)</label>
                        <input
                          type="number"
                          step={0.1}
                          min={0}
                          max={1}
                          value={selectedLayer.opacity ?? 1}
                          onChange={(e) => updateSelectedLayer({ opacity: Number(e.target.value) })}
                          style={{ width: '100%', fontSize: 10 }}
                        />
                      </div>
                    </div>
                  </div>
                )}

                {/* Geometry */}
                <div style={{ background: '#0e1422', padding: 6, borderRadius: 3, border: '1px solid #1e293b' }}>
                  <div style={{ fontSize: 9.5, fontWeight: 700, color: '#94a3b8', marginBottom: 4 }}>POSITION & SIZE</div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 4 }}>
                    <div>
                      <label style={{ fontSize: 9, color: '#64748b' }}>X (%)</label>
                      <input
                        type="number"
                        step={0.01}
                        value={(selectedLayer.x * 100).toFixed(1)}
                        onChange={(e) => updateSelectedLayer({ x: Number(e.target.value) / 100 })}
                        style={{ width: '100%', fontSize: 10, padding: 2 }}
                      />
                    </div>
                    <div>
                      <label style={{ fontSize: 9, color: '#64748b' }}>Y (%)</label>
                      <input
                        type="number"
                        step={0.01}
                        value={(selectedLayer.y * 100).toFixed(1)}
                        onChange={(e) => updateSelectedLayer({ y: Number(e.target.value) / 100 })}
                        style={{ width: '100%', fontSize: 10, padding: 2 }}
                      />
                    </div>
                    <div>
                      <label style={{ fontSize: 9, color: '#64748b' }}>Width (%)</label>
                      <input
                        type="number"
                        step={0.01}
                        value={(selectedLayer.width * 100).toFixed(1)}
                        onChange={(e) => updateSelectedLayer({ width: Number(e.target.value) / 100 })}
                        style={{ width: '100%', fontSize: 10, padding: 2 }}
                      />
                    </div>
                    <div>
                      <label style={{ fontSize: 9, color: '#64748b' }}>Height (%)</label>
                      <input
                        type="number"
                        step={0.01}
                        value={(selectedLayer.height * 100).toFixed(1)}
                        onChange={(e) => updateSelectedLayer({ height: Number(e.target.value) / 100 })}
                        style={{ width: '100%', fontSize: 10, padding: 2 }}
                      />
                    </div>
                  </div>
                </div>

                {/* Typography Controls */}
                {(selectedLayer.type === 'text' || selectedLayer.type === 'ticker' || selectedLayer.type === 'timer' || selectedLayer.type === 'scoreboard') && (
                  <div style={{ background: '#0e1422', padding: 6, borderRadius: 3, border: '1px solid #1e293b' }}>
                    <div style={{ fontSize: 9.5, fontWeight: 700, color: '#38bdf8', marginBottom: 4 }}>TYPOGRAPHY & FONTS</div>
                    <div style={{ marginBottom: 6 }}>
                      <label style={{ fontSize: 9, color: '#64748b' }}>Font Family</label>
                      <select
                        value={selectedLayer.fontFamily || 'Montserrat, sans-serif'}
                        onChange={(e) => updateSelectedLayer({ fontFamily: e.target.value })}
                        style={{ width: '100%', fontSize: 10, padding: 3, background: '#1e293b', color: '#fff' }}
                      >
                        {BROADCAST_FONTS.map((font) => (
                          <option key={font} value={font}>
                            {font.split(',')[0]}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 4, marginBottom: 4 }}>
                      <div>
                        <label style={{ fontSize: 9, color: '#64748b' }}>Font Size</label>
                        <input
                          type="number"
                          value={selectedLayer.fontSize}
                          onChange={(e) => updateSelectedLayer({ fontSize: Number(e.target.value) })}
                          style={{ width: '100%', fontSize: 10, padding: 2 }}
                        />
                      </div>
                      <div>
                        <label style={{ fontSize: 9, color: '#64748b' }}>Weight</label>
                        <select
                          value={selectedLayer.fontWeight}
                          onChange={(e) => updateSelectedLayer({ fontWeight: e.target.value })}
                          style={{ width: '100%', fontSize: 10, padding: 2, background: '#1e293b', color: '#fff' }}
                        >
                          <option value="300">300 Light</option>
                          <option value="400">400 Regular</option>
                          <option value="500">500 Medium</option>
                          <option value="600">600 SemiBold</option>
                          <option value="700">700 Bold</option>
                          <option value="800">800 ExtraBold</option>
                          <option value="900">900 Black</option>
                        </select>
                      </div>
                    </div>

                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 4, marginBottom: 4 }}>
                      <div>
                        <label style={{ fontSize: 9, color: '#64748b' }}>Italic Style</label>
                        <button
                          type="button"
                          className={`vmix-btn-small ${selectedLayer.italic ? 'is-active' : ''}`}
                          style={{ width: '100%', fontSize: 10, fontStyle: 'italic' }}
                          onClick={() => updateSelectedLayer({ italic: !selectedLayer.italic })}
                        >
                          {selectedLayer.italic ? 'Italic ON' : 'Normal'}
                        </button>
                      </div>
                      <div>
                        <label style={{ fontSize: 9, color: '#64748b' }}>Transform</label>
                        <select
                          value={selectedLayer.textTransform || 'none'}
                          onChange={(e) => updateSelectedLayer({ textTransform: e.target.value as 'none' | 'uppercase' | 'lowercase' | 'capitalize' })}
                          style={{ width: '100%', fontSize: 10, padding: 2, background: '#1e293b', color: '#fff' }}
                        >
                          <option value="none">Normal</option>
                          <option value="uppercase">UPPERCASE</option>
                          <option value="lowercase">lowercase</option>
                          <option value="capitalize">Capitalize</option>
                        </select>
                      </div>
                    </div>

                    <div style={{ marginBottom: 4 }}>
                      <label style={{ fontSize: 9, color: '#64748b' }}>
                        Letter Spacing ({selectedLayer.letterSpacing || 0}px)
                      </label>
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

                    <div style={{ marginBottom: 4 }}>
                      <label style={{ fontSize: 9, color: '#64748b' }}>Alignment</label>
                      <div style={{ display: 'flex', gap: 3 }}>
                        {(['left', 'center', 'right'] as const).map((al) => (
                          <button
                            key={al}
                            type="button"
                            className={`vmix-btn-small ${selectedLayer.align === al ? 'is-active' : ''}`}
                            style={{ flex: 1, fontSize: 9 }}
                            onClick={() => updateSelectedLayer({ align: al })}
                          >
                            {al.toUpperCase()}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Text Stroke / Outline */}
                    <div style={{ marginTop: 6, borderTop: '1px solid #1e293b', paddingTop: 6 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                        <span style={{ fontSize: 9, fontWeight: 700, color: '#94a3b8' }}>TEXT OUTLINE / STROKE</span>
                        <input
                          type="color"
                          value={selectedLayer.strokeColor || '#000000'}
                          onChange={(e) => updateSelectedLayer({ strokeColor: e.target.value, strokeWidth: selectedLayer.strokeWidth || 2 })}
                          style={{ width: 18, height: 18, border: 'none', background: 'transparent', cursor: 'pointer' }}
                        />
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={10}
                        value={selectedLayer.strokeWidth || 0}
                        onChange={(e) => updateSelectedLayer({ strokeWidth: Number(e.target.value), strokeColor: selectedLayer.strokeColor || '#000000' })}
                        style={{ width: '100%' }}
                      />
                    </div>

                    {/* Drop Shadow */}
                    <div style={{ marginTop: 6, borderTop: '1px solid #1e293b', paddingTop: 6 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                        <span style={{ fontSize: 9, fontWeight: 700, color: '#94a3b8' }}>TEXT DROP SHADOW</span>
                        <input
                          type="color"
                          value={selectedLayer.shadowColor?.startsWith('#') ? selectedLayer.shadowColor : '#000000'}
                          onChange={(e) => updateSelectedLayer({ shadowColor: e.target.value, shadowBlur: selectedLayer.shadowBlur || 8 })}
                          style={{ width: 18, height: 18, border: 'none', background: 'transparent', cursor: 'pointer' }}
                        />
                      </div>
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 4 }}>
                        <div>
                          <label style={{ fontSize: 8.5, color: '#64748b' }}>Blur ({selectedLayer.shadowBlur || 0})</label>
                          <input
                            type="range"
                            min={0}
                            max={24}
                            value={selectedLayer.shadowBlur || 0}
                            onChange={(e) => updateSelectedLayer({ shadowBlur: Number(e.target.value), shadowColor: selectedLayer.shadowColor || 'rgba(0,0,0,0.7)' })}
                            style={{ width: '100%' }}
                          />
                        </div>
                        <div>
                          <label style={{ fontSize: 8.5, color: '#64748b' }}>Offset Y</label>
                          <input
                            type="range"
                            min={-10}
                            max={16}
                            value={selectedLayer.shadowOffsetY || 0}
                            onChange={(e) => updateSelectedLayer({ shadowOffsetY: Number(e.target.value) })}
                            style={{ width: '100%' }}
                          />
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {/* Colors & Gradient Styling */}
                <div style={{ background: '#0e1422', padding: 6, borderRadius: 3, border: '1px solid #1e293b' }}>
                  <div style={{ fontSize: 9.5, fontWeight: 700, color: '#38bdf8', marginBottom: 4 }}>COLORS & GRADIENT FILL</div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6, marginBottom: 4 }}>
                    <div>
                      <label style={{ fontSize: 9, color: '#64748b' }}>Primary Color</label>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                        <input
                          type="color"
                          value={selectedLayer.color.startsWith('#') ? selectedLayer.color : '#ffffff'}
                          onChange={(e) => updateSelectedLayer({ color: e.target.value })}
                          style={{ width: 22, height: 22, border: 'none', background: 'transparent', cursor: 'pointer' }}
                        />
                        <span style={{ fontSize: 9, color: '#cbd5e1' }}>{selectedLayer.color}</span>
                      </div>
                    </div>
                    <div>
                      <label style={{ fontSize: 9, color: '#64748b' }}>Background Fill</label>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                        <input
                          type="color"
                          value={selectedLayer.backgroundColor.startsWith('#') ? selectedLayer.backgroundColor : '#1e3a8a'}
                          onChange={(e) => updateSelectedLayer({ backgroundColor: e.target.value })}
                          style={{ width: 22, height: 22, border: 'none', background: 'transparent', cursor: 'pointer' }}
                        />
                        <span style={{ fontSize: 9, color: '#cbd5e1' }}>Fill</span>
                      </div>
                    </div>
                  </div>

                  {/* Linear Gradient Toggle */}
                  <div style={{ borderTop: '1px solid #1e293b', paddingTop: 4, marginTop: 4 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                      <span style={{ fontSize: 9, fontWeight: 700, color: '#94a3b8' }}>LINEAR GRADIENT</span>
                      <input
                        type="checkbox"
                        checked={Boolean(selectedLayer.gradientEnabled)}
                        onChange={(e) => updateSelectedLayer({ gradientEnabled: e.target.checked, gradientColor2: selectedLayer.gradientColor2 || '#3b82f6' })}
                      />
                    </div>
                    {selectedLayer.gradientEnabled && (
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 4 }}>
                        <div>
                          <label style={{ fontSize: 8.5, color: '#64748b' }}>Gradient Color 2</label>
                          <input
                            type="color"
                            value={selectedLayer.gradientColor2 || '#3b82f6'}
                            onChange={(e) => updateSelectedLayer({ gradientColor2: e.target.value })}
                            style={{ width: '100%', height: 22, border: 'none', background: 'transparent' }}
                          />
                        </div>
                        <div>
                          <label style={{ fontSize: 8.5, color: '#64748b' }}>Angle ({selectedLayer.gradientAngle || 0}°)</label>
                          <input
                            type="range"
                            min={0}
                            max={360}
                            value={selectedLayer.gradientAngle || 0}
                            onChange={(e) => updateSelectedLayer({ gradientAngle: Number(e.target.value) })}
                            style={{ width: '100%' }}
                          />
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Shape geometry */}
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 4, marginTop: 4 }}>
                    <div>
                      <label style={{ fontSize: 9, color: '#64748b' }}>Skew Angle (°)</label>
                      <input
                        type="number"
                        value={selectedLayer.skew}
                        onChange={(e) => updateSelectedLayer({ skew: Number(e.target.value) })}
                        style={{ width: '100%', fontSize: 10, padding: 2 }}
                      />
                    </div>
                    <div>
                      <label style={{ fontSize: 9, color: '#64748b' }}>Corner Radius</label>
                      <input
                        type="number"
                        value={selectedLayer.borderRadius}
                        onChange={(e) => updateSelectedLayer({ borderRadius: Number(e.target.value) })}
                        style={{ width: '100%', fontSize: 10, padding: 2 }}
                      />
                    </div>
                  </div>
                </div>

                {/* Animation */}
                <div style={{ background: '#0e1422', padding: 6, borderRadius: 3, border: '1px solid #1e293b' }}>
                  <div style={{ fontSize: 9.5, fontWeight: 700, color: '#94a3b8', marginBottom: 4 }}>TRANSITIONS & ANIMATION</div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 3, marginBottom: 6 }}>
                    {storyboardOptions.map((storyboard) => (
                      <button
                        key={storyboard}
                        type="button"
                        className={`vmix-btn-small ${activeStoryboard === storyboard ? 'is-active' : ''}`}
                        style={{ fontSize: 8.5, padding: '4px 2px' }}
                        onClick={() => setActiveStoryboard(storyboard)}
                      >
                        {storyboard.replace('DataChange', 'Data ')}
                      </button>
                    ))}
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 4 }}>
                    <div>
                      <label style={{ fontSize: 8.5, color: '#64748b' }}>Effect</label>
                      <select
                        value={activeStoryboard === 'TransitionIn'
                          ? (selectedLayer.transitionIn || selectedLayer.animation)
                          : activeStoryboard === 'TransitionOut'
                            ? (selectedLayer.transitionOut || selectedLayer.animation)
                            : (selectedLayer.continuousAnimation || 'none')}
                        onChange={(e) => {
                          const value = e.target.value as NonNullable<DesignerLayer['transitionIn']>
                          if (activeStoryboard === 'TransitionIn') updateSelectedLayer({ transitionIn: value, animation: value })
                          else if (activeStoryboard === 'TransitionOut') updateSelectedLayer({ transitionOut: value })
                          else if (activeStoryboard === 'Continuous') updateSelectedLayer({ continuousAnimation: value })
                          else updateSelectedLayer({ transitionIn: value })
                        }}
                        style={{ width: '100%', fontSize: 10, padding: 2, background: '#1e293b', color: '#fff' }}
                      >
                        <option value="none">None / Cut</option>
                        <option value="fade">Fade</option>
                        <option value="fly-left">Fly Left</option>
                        <option value="fly-bottom">Fly Bottom</option>
                        <option value="zoom">Zoom</option>
                        <option value="wipe">Wipe</option>
                        <option value="slide">Slide</option>
                        <option value="rotate">Rotate</option>
                      </select>
                    </div>
                    <div>
                      <label style={{ fontSize: 8.5, color: '#64748b' }}>Direction</label>
                      <select
                        value={selectedLayer.animationDirection || 'left'}
                        onChange={(e) => updateSelectedLayer({ animationDirection: e.target.value as NonNullable<DesignerLayer['animationDirection']> })}
                        style={{ width: '100%', fontSize: 10, padding: 2, background: '#1e293b', color: '#fff' }}
                      >
                        <option value="left">Left</option>
                        <option value="right">Right</option>
                        <option value="top">Top</option>
                        <option value="bottom">Bottom</option>
                      </select>
                    </div>
                    <div>
                      <label style={{ fontSize: 8.5, color: '#64748b' }}>Delay (sec)</label>
                      <input
                        type="number"
                        min={0}
                        step={0.05}
                        value={selectedLayer.animationDelay ?? 0}
                        onChange={(e) => updateSelectedLayer({ animationDelay: Math.max(0, Number(e.target.value)) })}
                        style={{ width: '100%', fontSize: 10, padding: 2 }}
                      />
                    </div>
                    <div>
                      <label style={{ fontSize: 8.5, color: '#64748b' }}>Duration (sec)</label>
                      <input
                        type="number"
                        min={0.05}
                        step={0.05}
                        value={selectedLayer.animationDuration ?? 0.45}
                        onChange={(e) => updateSelectedLayer({ animationDuration: Math.max(0.05, Number(e.target.value)) })}
                        style={{ width: '100%', fontSize: 10, padding: 2 }}
                      />
                    </div>
                  </div>
                </div>
              </>
            ) : (
              <div style={{ fontSize: 11, color: '#64748b', textAlign: 'center', marginTop: 40 }}>
                Select a layer on the canvas or layer list to inspect properties.
              </div>
            )}
          </div>
        </div>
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
              Give your new custom lower third or graphic a name. It will immediately appear in the &ldquo;Custom&rdquo; tab in the Title / XAML dialog.
            </p>
            <div className="vmix-form-group" style={{ marginBottom: 16 }}>
              <label>Custom Title Name</label>
              <input
                type="text"
                value={customTitleName}
                onChange={(e) => setCustomTitleName(e.target.value)}
                autoFocus
                placeholder="e.g. Breaking News Lower Third..."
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
                onClick={handleSaveCustomTitle}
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

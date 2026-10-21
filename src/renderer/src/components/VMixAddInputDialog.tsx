import { useCallback, useEffect, useRef, useState } from 'react'
import type { InputDefinition, InputKind, LayerFit, MultiViewLayerConfig, ProjectState, Rect } from '@shared/types'
import type { DisplaySummary, MediaDeviceSummary } from '@shared/bridge'
import {
  calculateCustomGridLayout,
  getMultiViewPreset,
  moveRect,
  resizeRectHandle,
  type ResizeHandle
} from '@engine/geometry'
import { MV_PRESETS, renderTemplateThumbnail } from './multiviewPresets'
import { isDrawable, drawFitted, type Engine } from '../state/useEngine'
import { createInput } from '@engine/project'
import type { Action } from '../state/reducer'
import { suggestInputName } from '../state/reducer'
import { getRecentInputs, addRecentInput, clearRecentInputs, type RecentInputItem } from '../state/inputHistory'
import {
  GT_CATEGORIES,
  GT_TITLE_PRESETS,
  type GtTabCategory,
  type GtTitlePreset,
  getGtPresetsByCategory,
  findGtPreset,
  drawCheckerboard,
  drawGtBadge
} from '../media/gtTitlePresets'
import { deleteCustomGtTitle, subscribeCustomGtTitles } from '../media/customTitles'
import { toFileUrl } from '../media/producers'
import {
  IconCamera,
  IconMonitor,
  IconVideo,
  IconVolumeMax,
  IconImage,
  IconPalette,
  IconType,
  IconMic,
  IconRecent,
  IconFolder,
  IconClose,
  IconBook,
  IconMusic,
  IconLayers
} from './icons/UntitledIcons'
import { DraggableModalWindow } from './DraggableModalWindow'
import { PanelDivider } from './PanelDivider'
import {
  BIBLE_CANON,
  BUILTIN_WORSHIP_SONGS,
  THEMATIC_TOPICS,
  addBibleLoadedListener,
  detectBibleVerses,
  findScripturesByTopicOrPrompt,
  generateWorshipSong,
  getAdjacentVerse,
  getMaxChapters,
  getMaxVerses,
  getTopicVerses,
  getVerseText,
  parseReference,
  type ThematicScripture
} from '@engine/bible'

interface CategoryItem {
  id: string
  kind: InputKind
  label: string
  icon: React.ComponentType<{ size?: number; className?: string }>
}

const CATEGORIES: CategoryItem[] = [
  { id: 'recent', kind: 'file', label: 'Recent', icon: IconRecent },
  { id: 'camera', kind: 'camera', label: 'Camera', icon: IconCamera },
  { id: 'ndi-desktop', kind: 'ndi', label: 'NDI / Desktop Capture', icon: IconMonitor },
  { id: 'stream', kind: 'stream', label: 'Stream / SRT', icon: IconMonitor },
  { id: 'videodelay', kind: 'videodelay', label: 'Video Delay', icon: IconVideo },
  { id: 'video', kind: 'file', label: 'Video', icon: IconVideo },
  { id: 'audio-file', kind: 'file', label: 'Audio File', icon: IconVolumeMax },
  { id: 'image', kind: 'image', label: 'Image', icon: IconImage },
  { id: 'photos', kind: 'photos', label: 'Photos / SlideShow', icon: IconImage },
  { id: 'virtualset', kind: 'virtualset', label: 'Virtual Set', icon: IconLayers },
  { id: 'call', kind: 'call', label: 'Video Call', icon: IconCamera },
  { id: 'multiview', kind: 'multiview', label: 'MultiView / Split', icon: IconLayers },
  { id: 'bible', kind: 'title', label: 'Bible / Scripture', icon: IconBook },
  { id: 'song', kind: 'title', label: 'Song / Worship', icon: IconMusic },
  { id: 'playlist', kind: 'playlist', label: 'List / Playlist', icon: IconFolder },
  { id: 'colour', kind: 'colour', label: 'Colour / Bars', icon: IconPalette },
  { id: 'title', kind: 'title', label: 'Title / XAML', icon: IconType },
  { id: 'browser', kind: 'browser', label: 'Web Browser', icon: IconMonitor },
  { id: 'audio', kind: 'audio', label: 'Audio Input', icon: IconMic },
  { id: 'countdown', kind: 'countdown', label: 'Countdown', icon: IconRecent }
]

function GtCardThumbnail({
  preset,
  isSelected,
  onClick,
  onDoubleClick,
  onDelete
}: {
  preset: GtTitlePreset
  isSelected: boolean
  onClick: () => void
  onDoubleClick: () => void
  onDelete?: () => void
}): React.JSX.Element {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    drawCheckerboard(ctx, canvas.width, canvas.height, 8)
    preset.draw(ctx, canvas.width, canvas.height, 0, preset.defaultData)
    drawGtBadge(ctx, 16, 16, 11)
  }, [preset])

  const isCustom = preset.category === 'Custom'

  return (
    <div
      onClick={onClick}
      onDoubleClick={onDoubleClick}
      style={{
        position: 'relative',
        cursor: 'pointer',
        background: isSelected ? '#1e293b' : '#0c1322',
        border: isSelected ? '2px solid #00e5ff' : isCustom ? '1px solid #0284c7' : '1px solid #1e293b',
        borderRadius: 4,
        padding: 6,
        display: 'flex',
        flexDirection: 'column',
        gap: 6,
        boxShadow: isSelected ? '0 0 10px rgba(0, 229, 255, 0.45)' : 'none',
        transition: 'all 0.15s ease',
        userSelect: 'none'
      }}
    >
      <div
        style={{
          position: 'relative',
          width: '100%',
          aspectRatio: '16/9',
          overflow: 'hidden',
          borderRadius: 3,
          background: '#090d16'
        }}
      >
        <canvas
          ref={canvasRef}
          width={280}
          height={158}
          style={{ width: '100%', height: '100%', display: 'block', objectFit: 'contain' }}
        />
        {isCustom && (
          <span
            style={{
              position: 'absolute',
              top: 4,
              left: 4,
              fontSize: 8.5,
              fontWeight: 800,
              color: '#ffffff',
              background: 'linear-gradient(135deg, #0284c7 0%, #0369a1 100%)',
              padding: '1px 5px',
              borderRadius: 2,
              letterSpacing: 0.5,
              boxShadow: '0 1px 3px rgba(0,0,0,0.5)'
            }}
          >
            CUSTOM
          </span>
        )}
        {isCustom && onDelete && (
          <button
            type="button"
            title={`Delete custom title "${preset.name}"`}
            onClick={(e) => {
              e.stopPropagation()
              onDelete()
            }}
            style={{
              position: 'absolute',
              top: 4,
              right: 4,
              background: 'rgba(239, 68, 68, 0.9)',
              color: '#ffffff',
              border: 'none',
              borderRadius: 3,
              width: 18,
              height: 18,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: 10,
              fontWeight: 700,
              cursor: 'pointer'
            }}
          >
            ✕
          </button>
        )}
      </div>
      <span
        style={{
          fontSize: 11,
          fontWeight: isSelected ? 700 : 500,
          color: isSelected ? '#38bdf8' : isCustom ? '#7dd3fc' : '#e2e8f0',
          textAlign: 'center',
          overflow: 'hidden',
          textOverflow: 'ellipsis',
          whiteSpace: 'nowrap',
          padding: '0 2px'
        }}
        title={preset.name}
      >
        {preset.name}
      </span>
    </div>
  )
}

export function VMixAddInputDialog({
  state,
  dispatch,
  onClose,
  onOpenGtDesigner,
  engine
}: {
  state: ProjectState
  dispatch: React.Dispatch<Action>
  onClose: () => void
  onOpenGtDesigner?: () => void
  engine?: Engine
}): React.JSX.Element {
  const [activeCategoryId, setActiveCategoryId] = useState<string>('camera')
  const [sidebarWidth, setSidebarWidth] = useState<number>(() => {
    if (typeof localStorage !== 'undefined') {
      const saved = localStorage.getItem('openmix_panel_add_input_sidebar_width')
      if (saved) {
        const val = parseInt(saved, 10)
        if (!isNaN(val) && val >= 130 && val <= 340) return val
      }
    }
    return 170
  })
  const [name, setName] = useState('')
  const [deviceId, setDeviceId] = useState('')
  const [filePath, setFilePath] = useState('')
  const [colour, setColour] = useState('#1e6fd9')
  const [colourPattern, setColourPattern] = useState<'solid' | 'bars' | 'grid'>('solid')
  const [playlistItems, setPlaylistItems] = useState<import('@shared/types').PlaylistItem[]>([])
  const [playlistAutoAdvance, setPlaylistAutoAdvance] = useState(true)
  const [browserUrl, setBrowserUrl] = useState('https://openmix.live')
  const [countdownMinutes, setCountdownMinutes] = useState(5)
  const [gtCategory, setGtCategory] = useState<GtTabCategory>('GT Title')
  const [gtSearchQuery, setGtSearchQuery] = useState('')
  const [selectedGtPresetId, setSelectedGtPresetId] = useState<string>('gt-title-action-red')
  const [gtOverlayNumber, setGtOverlayNumber] = useState<number>(1)
  const [gtCustomFilePath, setGtCustomFilePath] = useState<string>('')
  const [titleText, setTitleText] = useState('ALEXANDER SMITH')
  const [titleSubtext, setTitleSubtext] = useState('Executive Producer · Live Broadcast')
  const [titleColour, setTitleColour] = useState('#ffffff')
  const [titleBackground, setTitleBackground] = useState('rgba(10, 25, 47, 0.92)')
  const [, setCustomTitlesTick] = useState(0)

  useEffect(() => {
    return subscribeCustomGtTitles(() => {
      setCustomTitlesTick((t) => t + 1)
    })
  }, [])

  // Bible / Scripture input state
  const [bibleSubMode, setBibleSubMode] = useState<'manual' | 'ai'>('manual')
  const [bibleBook, setBibleBook] = useState('John')
  const [bibleChapter, setBibleChapter] = useState(3)
  const [bibleVerse, setBibleVerse] = useState(16)
  const [bibleTranslation, setBibleTranslation] = useState('KJV')
  const [bibleDisplayMode, setBibleDisplayMode] = useState<'lower-third' | 'full-screen' | 'split-screen'>('lower-third')
  const [bibleTheme, setBibleTheme] = useState<'sanctuary' | 'modern-dark' | 'broadcast-blue' | 'warm-gold'>('sanctuary')
  const [bibleAutoDetect, setBibleAutoDetect] = useState(true)
  const [bibleSearchQuery, setBibleSearchQuery] = useState('')
  const [bibleAiTopic, setBibleAiTopic] = useState('Faith & Trust')
  const [bibleAiPrompt, setBibleAiPrompt] = useState('')
  const [bibleAiResults, setBibleAiResults] = useState<ThematicScripture[]>(() =>
    getTopicVerses('faith', 'KJV')
  )
  const [, setBibleUpdateTick] = useState(0)

  useEffect(() => {
    return addBibleLoadedListener(() => {
      setBibleUpdateTick((t) => t + 1)
    })
  }, [])

  // Worship Song input state
  const [songSubMode, setSongSubMode] = useState<'library' | 'ai'>('library')
  const [songSearchFilter, setSongSearchFilter] = useState('')
  const [songSelectedId, setSongSelectedId] = useState(BUILTIN_WORSHIP_SONGS[0]?.id ?? 'amazing-grace')
  const [songTitle, setSongTitle] = useState(BUILTIN_WORSHIP_SONGS[0]?.title ?? 'Amazing Grace')
  const [songAuthor, setSongAuthor] = useState(BUILTIN_WORSHIP_SONGS[0]?.author ?? 'John Newton')
  const [songLyricsText, setSongLyricsText] = useState((BUILTIN_WORSHIP_SONGS[0]?.slides ?? []).join('\n---\n'))
  const [songDisplayMode, setSongDisplayMode] = useState<'lower-third' | 'full-screen' | 'split-screen'>('lower-third')
  const [songTheme, setSongTheme] = useState<'sanctuary' | 'modern-dark' | 'broadcast-blue' | 'warm-gold'>('sanctuary')
  const [songAiTheme, setSongAiTheme] = useState('Grace & Redemption')
  const [songAiStyle, setSongAiStyle] = useState('contemporary')

  // NDI / Local Desktop Capture category state.
  // The category id is `ndi-desktop`; the sub-tab picks what gets created on
  // Add — `ndi` builds an ndi input, `desktop` builds a screen input.
  const [ndiSubTab, setNdiSubTab] = useState<'ndi' | 'desktop'>('ndi')
  const [ndiSources, setNdiSources] = useState<import('@shared/bridge').NdiSourceSummary[]>([])
  const [selectedNdiSource, setSelectedNdiSource] = useState<string>('')
  const [ndiCustomIp, setNdiCustomIp] = useState<string>('192.168.1.120')
  const [ndiCustomPort, setNdiCustomPort] = useState<number>(5961)
  const [ndiScanning, setNdiScanning] = useState(false)
  // vMix-style NDI options (low-bandwidth mode, audio-only, PsF, larger
  // buffer, FEIM) and a "Number" field for assigning the next input slot.
  const [ndiLowBandwidth, setNdiLowBandwidth] = useState(false)
  const [ndiAudioOnly, setNdiAudioOnly] = useState(false)
  const [ndiPsf, setNdiPsf] = useState(false)
  const [ndiIncreaseBuffer, setNdiIncreaseBuffer] = useState(false)
  const [ndiFeim, setNdiFeim] = useState(false)
  // Local desktop capture: window capture method + assigned number.
  const [windowCaptureMethod, setWindowCaptureMethod] = useState<'default' | 'gdi' | 'wgc' | 'dwm' | 'magnifier' | 'printwindow'>('default')
  const [selectedDesktopSourceId, setSelectedDesktopSourceId] = useState<string>('')
  const [inputNumber, setInputNumber] = useState<number>(() => state.inputs.length + 1)

  // MultiView composite input state
  const [mvTemplate, setMvTemplate] = useState<string>('2-box')
  const [mvCustomRows, setMvCustomRows] = useState<number>(2)
  const [mvCustomCols, setMvCustomCols] = useState<number>(2)
  const [mvGap, setMvGap] = useState<number>(0.015)
  const [mvMargin, setMvMargin] = useState<number>(0.02)
  const [mvBorderRadius, setMvBorderRadius] = useState<number>(0)
  const [selectedMvLayerIndex, setSelectedMvLayerIndex] = useState<number>(1)
  const [mvZoom, setMvZoom] = useState<number>(1.0)
  const [mvLayers, setMvLayers] = useState<MultiViewLayerConfig[]>(() => {
    const rects = getMultiViewPreset('2-box')
    return Array.from({ length: 10 }, (_, i) => {
      const idx = i + 1
      const rect = rects[i] ?? { x: 0, y: 0, width: 1, height: 1 }
      const assignedInputId = idx <= rects.length ? (state.inputs[i]?.id ?? null) : null
      return {
        id: `mv-layer-${idx}`,
        index: idx,
        enabled: Boolean(assignedInputId),
        inputId: assignedInputId,
        rect: { ...rect },
        crop: { top: 0, right: 0, bottom: 0, left: 0 },
        opacity: 1,
        borderRadius: 0,
        fit: 'cover' as LayerFit
      }
    })
  })

  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null)
  const previewFrameRef = useRef<HTMLDivElement | null>(null)
  const sliderTrackRef = useRef<HTMLDivElement | null>(null)
  const dragRef = useRef<{
    mode: 'move' | 'resize'
    handle?: ResizeHandle
    pointerId: number
    startX: number
    startY: number
    rect: Rect
  } | null>(null)

  const handleApplyTemplate = useCallback((tpl: string) => {
    setMvTemplate(tpl)
    const rects =
      tpl === 'custom-grid'
        ? calculateCustomGridLayout(mvCustomRows, mvCustomCols, mvGap, mvMargin)
        : getMultiViewPreset(tpl)
    setMvLayers((prev) =>
      Array.from({ length: 10 }, (_, i) => {
        const idx = i + 1
        const existing = prev.find((l) => l.index === idx) ?? {
          id: `mv-layer-${idx}`,
          index: idx,
          enabled: false,
          inputId: null,
          rect: { x: 0, y: 0, width: 1, height: 1 },
          crop: { top: 0, right: 0, bottom: 0, left: 0 },
          opacity: 1,
          borderRadius: 0,
          fit: 'cover' as LayerFit
        }
        if (i < rects.length) {
          const assigned = existing.inputId ?? (state.inputs[i]?.id ?? null)
          return {
            ...existing,
            enabled: Boolean(assigned),
            inputId: assigned,
            rect: { ...rects[i]! },
            borderRadius: mvBorderRadius
          }
        }
        return {
          ...existing,
          enabled: false
        }
      })
    )
  }, [mvCustomRows, mvCustomCols, mvGap, mvMargin, mvBorderRadius, state.inputs])

  const selectedMvLayer = mvLayers.find((l) => l.index === selectedMvLayerIndex) ?? mvLayers[0]!

  const beginDrag =
    (mode: 'move' | 'resize', handle: ResizeHandle = 'se') =>
    (event: React.PointerEvent<HTMLElement>): void => {
      event.preventDefault()
      event.stopPropagation()
      if (!previewFrameRef.current) return
      event.currentTarget.setPointerCapture(event.pointerId)
      dragRef.current = {
        mode,
        handle,
        pointerId: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        rect: { ...selectedMvLayer.rect }
      }
    }

  const moveDrag = (event: React.PointerEvent<HTMLElement>): void => {
    const drag = dragRef.current
    const frame = previewFrameRef.current
    if (!drag || !frame || drag.pointerId !== event.pointerId) return
    const bounds = frame.getBoundingClientRect()
    if (bounds.width <= 0 || bounds.height <= 0) return
    const dx = (event.clientX - drag.startX) / bounds.width
    const dy = (event.clientY - drag.startY) / bounds.height
    const nextRect =
      drag.mode === 'move'
        ? moveRect(drag.rect, dx, dy)
        : resizeRectHandle(drag.rect, dx, dy, drag.handle ?? 'se', false)

    setMvLayers((prev) =>
      prev.map((l) => (l.index === selectedMvLayerIndex ? { ...l, rect: nextRect } : l))
    )
  }

  const endDrag = (event: React.PointerEvent<HTMLElement>): void => {
    if (dragRef.current?.pointerId !== event.pointerId) return
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId)
    }
    dragRef.current = null
  }

  const handleTrackPointerDown = (event: React.PointerEvent<HTMLDivElement>): void => {
    const track = sliderTrackRef.current
    if (!track) return
    const bounds = track.getBoundingClientRect()
    const updateZoom = (clientY: number): void => {
      const frac = 1 - Math.max(0, Math.min(1, (clientY - bounds.top) / bounds.height))
      setMvZoom(0.5 + frac * 2.0)
    }
    updateZoom(event.clientY)
    const onPointerMove = (e: PointerEvent): void => updateZoom(e.clientY)
    const onPointerUp = (): void => {
      window.removeEventListener('pointermove', onPointerMove)
      window.removeEventListener('pointerup', onPointerUp)
    }
    window.addEventListener('pointermove', onPointerMove)
    window.addEventListener('pointerup', onPointerUp)
  }

  // Live render loop for MultiView canvas
  useEffect(() => {
    if (activeCategoryId !== 'multiview') return
    let animId = 0

    const renderLoop = (): void => {
      const canvas = previewCanvasRef.current
      if (canvas) {
        const ctx = canvas.getContext('2d')
        if (ctx) {
          const width = canvas.width || 640
          const height = canvas.height || 360

          ctx.fillStyle = '#040711'
          ctx.fillRect(0, 0, width, height)

          // Background grid guide
          ctx.strokeStyle = '#111827'
          ctx.lineWidth = 1
          ctx.beginPath()
          ctx.moveTo(width / 2, 0)
          ctx.lineTo(width / 2, height)
          ctx.moveTo(0, height / 2)
          ctx.lineTo(width, height / 2)
          ctx.stroke()

          for (const layer of mvLayers) {
            if (!layer.enabled || !layer.inputId) continue
            const targetInput = state.inputs.find((i) => i.id === layer.inputId)
            const source = engine?.sources.get(layer.inputId)
            const dx = layer.rect.x * width
            const dy = layer.rect.y * height
            const dw = layer.rect.width * width
            const dh = layer.rect.height * height

            if (source?.element && isDrawable(source.element)) {
              try {
                drawFitted(ctx, source, layer, width, height)
              } catch {
                ctx.fillStyle = '#1e293b'
                ctx.fillRect(dx, dy, dw, dh)
              }
            } else if (targetInput?.source.colour) {
              ctx.save()
              const rad = layer.borderRadius ?? mvBorderRadius
              if (rad > 0 && typeof ctx.roundRect === 'function') {
                ctx.beginPath()
                ctx.roundRect(dx, dy, dw, dh, rad * (width / 1920))
                ctx.clip()
              }
              ctx.fillStyle = targetInput.source.colour
              ctx.fillRect(dx, dy, dw, dh)
              ctx.restore()
            } else {
              ctx.save()
              const rad = layer.borderRadius ?? mvBorderRadius
              if (rad > 0 && typeof ctx.roundRect === 'function') {
                ctx.beginPath()
                ctx.roundRect(dx, dy, dw, dh, rad * (width / 1920))
                ctx.clip()
              }
              ctx.fillStyle = '#0f172a'
              ctx.fillRect(dx, dy, dw, dh)
              ctx.fillStyle = '#94a3b8'
              ctx.font = 'bold 12px sans-serif'
              ctx.textAlign = 'center'
              ctx.textBaseline = 'middle'
              ctx.fillText(targetInput?.name ?? `Input ${layer.index}`, dx + dw / 2, dy + dh / 2)
              ctx.restore()
            }

            // Box number badge
            ctx.save()
            ctx.fillStyle = 'rgba(15, 23, 42, 0.85)'
            ctx.fillRect(dx + 4, dy + 4, 22, 17)
            ctx.strokeStyle = '#38bdf8'
            ctx.lineWidth = 1
            ctx.strokeRect(dx + 4, dy + 4, 22, 17)
            ctx.fillStyle = '#38bdf8'
            ctx.font = 'bold 11px sans-serif'
            ctx.textAlign = 'center'
            ctx.textBaseline = 'middle'
            ctx.fillText(String(layer.index), dx + 15, dy + 12.5)
            ctx.restore()
          }
        }
      }
      animId = requestAnimationFrame(renderLoop)
    }

    animId = requestAnimationFrame(renderLoop)
    return () => cancelAnimationFrame(animId)
  }, [activeCategoryId, mvLayers, state.inputs, engine, mvBorderRadius])

  const [cameras, setCameras] = useState<MediaDeviceSummary[]>([])
  const [microphones, setMicrophones] = useState<MediaDeviceSummary[]>([])
  const [screens, setScreens] = useState<DisplaySummary[]>([])
  const [error, setError] = useState<string | null>(null)
  const [recentItems, setRecentItems] = useState<RecentInputItem[]>([])
  const [selectedRecentId, setSelectedRecentId] = useState<string | null>(null)

  // Stream / SRT state
  const [streamType, setStreamType] = useState<'srt' | 'rtsp' | 'rtmp' | 'udp'>('srt')
  const [streamUrl, setStreamUrl] = useState<string>('srt://127.0.0.1:9000')
  const [srtMode, setSrtMode] = useState<'caller' | 'listener' | 'rendezvous'>('caller')
  const [srtPort, setSrtPort] = useState<number>(9000)
  const [srtLatency, setSrtLatency] = useState<number>(120)
  const [srtPassphrase, setSrtPassphrase] = useState<string>('')
  const [streamLowLatency, setStreamLowLatency] = useState<boolean>(true)

  // Video Delay state
  const [delayDuration, setDelayDuration] = useState<number>(10)
  const [delaySpeed, setDelaySpeed] = useState<number>(100)
  const [delaySaveSeconds, setDelaySaveSeconds] = useState<number>(10)

  // Virtual Set state
  const [virtualSetPreset, setVirtualSetPreset] = useState<string>('Studio 1 — Newsroom')
  const [virtualSetAngle, setVirtualSetAngle] = useState<'A' | 'B' | 'C' | 'D'>('A')
  const [virtualSetTalentInput, setVirtualSetTalentInput] = useState<string>(state.inputs[0]?.id ?? '')
  const [virtualSetScreenInput, setVirtualSetScreenInput] = useState<string>(state.inputs[1]?.id ?? '')

  // Video Call state
  const [callPassword, setCallPassword] = useState<string>(() => Math.floor(10000000 + Math.random() * 90000000).toString())
  const [callGuestName, setCallGuestName] = useState<string>('Remote Guest')
  const [callReturnVideo, setCallReturnVideo] = useState<string>('Output 1 (Program)')
  const [callReturnAudio, setCallReturnAudio] = useState<string>('Master (Mix-Minus)')
  const [callBandwidth, setCallBandwidth] = useState<string>('Medium (2.5 Mbps)')

  // Photos / SlideShow state
  const [photosFolderPath, setPhotosFolderPath] = useState<string>('C:\\Photos\\SlideShow')
  const [photosInterval, setPhotosInterval] = useState<number>(5)
  const [photosTransition, setPhotosTransition] = useState<string>('fade')

  const activeCategory = CATEGORIES.find((c) => c.id === activeCategoryId) ?? CATEGORIES[0]!
  const selectedKind = activeCategory.kind

  useEffect(() => {
    if (activeCategoryId === 'recent') {
      setRecentItems(getRecentInputs())
    } else if (activeCategoryId === 'audio-file') {
      setName(`Audio ${state.inputs.filter((i) => i.kind === 'file' || i.kind === 'audio').length + 1}`)
    } else if (activeCategoryId === 'stream') {
      setName(`Stream [${streamType.toUpperCase()}]`)
    } else if (activeCategoryId === 'videodelay') {
      setName(`Video Delay (${delayDuration}s)`)
    } else if (activeCategoryId === 'virtualset') {
      setName(`Virtual Set — ${virtualSetPreset}`)
    } else if (activeCategoryId === 'call') {
      setName(`Call — ${callGuestName}`)
    } else if (activeCategoryId === 'photos') {
      setName('SlideShow / Photos')
    } else if (activeCategoryId === 'title') {
      if (gtCustomFilePath) {
        const base = gtCustomFilePath.split(/[/|\\]/).pop() ?? 'Custom Title'
        setName(base)
      } else {
        const preset = findGtPreset(selectedGtPresetId)
        setName(preset?.name ?? 'GT Title')
      }
    } else if (activeCategoryId === 'bible') {
      setName(`Bible — ${bibleBook} ${bibleChapter}:${bibleVerse} (${bibleTranslation})`)
    } else if (activeCategoryId === 'song') {
      setName(`Song — ${songTitle}`)
    } else if (activeCategoryId === 'ndi-desktop') {
      if (ndiSubTab === 'ndi') {
        setName(selectedNdiSource ? `NDI — ${selectedNdiSource}` : 'NDI Video Feed')
      } else {
        const sel = screens.find((s) => s.id === selectedDesktopSourceId)
        setName(sel ? `Capture — ${sel.name}` : 'Desktop Capture')
      }
    } else if (activeCategoryId === 'multiview') {
      setName(`MultiView Split — ${mvTemplate.toUpperCase()}`)
    } else {
      setName(suggestInputName(state, selectedKind))
    }
  }, [activeCategoryId, selectedKind, state, selectedGtPresetId, gtCustomFilePath, bibleBook, bibleChapter, bibleVerse, bibleTranslation, songTitle, selectedNdiSource, mvTemplate, ndiSubTab, selectedDesktopSourceId, screens, streamType, delayDuration, virtualSetPreset, callGuestName])

  useEffect(() => {
    if (activeCategoryId === 'title' && !gtCustomFilePath) {
      const preset = findGtPreset(selectedGtPresetId)
      if (preset) {
        setName(preset.name)
        setTitleText(preset.headline)
        setTitleSubtext(preset.description)
        setTitleColour(preset.primaryColor)
        setTitleBackground(preset.backgroundColor)
      }
    }
  }, [selectedGtPresetId, activeCategoryId, gtCustomFilePath])

  const browseGtTemplate = async (): Promise<void> => {
    const result = await window.openmix?.pickFile({
      title: 'Browse Title Template',
      filters: [
        { name: 'vMix Title Files (*.gtzip, *.xaml, *.html)', extensions: ['gtzip', 'xaml', 'html', 'htm'] },
        { name: 'All Files', extensions: ['*'] }
      ]
    })
    if (!result) return
    setGtCustomFilePath(result)
    const base = result.split(/[/|\\]/).pop() ?? 'Custom Title'
    setName(base)
  }

  // Discover NDI sources on local network
  const scanNdiSources = async (): Promise<void> => {
    setNdiScanning(true)
    try {
      if (window.openmix?.discoverNdiSources) {
        const found = await window.openmix.discoverNdiSources()
        setNdiSources(found)
        if (found.length > 0 && !selectedNdiSource) {
          setSelectedNdiSource(found[0]?.name ?? '')
          setNdiCustomIp(found[0]?.ip ?? '192.168.1.120')
          setNdiCustomPort(found[0]?.port ?? 5961)
        }
      }
    } catch (e) {
      console.warn('[NDI] Scan failed:', e)
    } finally {
      setNdiScanning(false)
    }
  }

  useEffect(() => {
    if (activeCategoryId === 'ndi-desktop' && ndiSubTab === 'ndi') {
      void scanNdiSources()
    } else if (activeCategoryId === 'ndi-desktop' && ndiSubTab === 'desktop') {
      // Ensure desktop sources are listed when the user switches to the
      // Local Desktop Capture tab. The actual capture still goes through
      // getUserMedia/getDisplayMedia at acquisition time.
      void window.openmix?.listDevices?.()
        .then((listing) => {
          if (listing?.screens) setScreens(listing.screens)
        })
        .catch(() => undefined)
    }
  }, [activeCategoryId, ndiSubTab])

  useEffect(() => {
    void (async () => {
      try {
        const devices = await navigator.mediaDevices.enumerateDevices()
        setCameras(
          devices
            .filter((d) => d.kind === 'videoinput')
            .map((d, index) => ({
              deviceId: d.deviceId,
              label: d.label || `Camera ${index + 1}`,
              kind: 'videoinput' as const
            }))
        )
        setMicrophones(
          devices
            .filter((d) => d.kind === 'audioinput')
            .map((d, index) => ({
              deviceId: d.deviceId,
              label: d.label || `Microphone ${index + 1}`,
              kind: 'audioinput' as const
            }))
        )
      } catch {
        setError('Device enumeration failed.')
      }

      try {
        const listing = await window.openmix.listDevices()
        setScreens(listing.screens)
      } catch {
        setScreens([])
      }
    })()
  }, [])

  const chooseFile = async (categoryId: string): Promise<void> => {
    let title = 'Choose File'
    let filters: Array<{ name: string; extensions: string[] }> = []

    if (categoryId === 'audio-file') {
      title = 'Choose Audio File'
      filters = [
        { name: 'Audio Files', extensions: ['mp3', 'wav', 'aac', 'flac', 'm4a', 'ogg', 'wma'] },
        { name: 'All Media Files', extensions: ['mp3', 'wav', 'aac', 'flac', 'm4a', 'ogg', 'mp4', 'webm', 'mkv', 'mov'] }
      ]
    } else if (categoryId === 'image') {
      title = 'Choose Image File'
      filters = [{ name: 'Image', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp'] }]
    } else {
      title = 'Choose Video File'
      filters = [
        { name: 'Video Files', extensions: ['mp4', 'webm', 'mkv', 'mov', 'm4v', 'avi', 'wmv'] },
        { name: 'All Media Files', extensions: ['mp4', 'webm', 'mkv', 'mov', 'mp3', 'wav', 'aac', 'flac', 'm4a'] }
      ]
    }

    const result = await window.openmix.pickFile({ title, filters })
    if (!result) return
    setFilePath(result)
    const base = result.split(/[/|\\]/).pop() ?? ''
    if (base) setName(base)
  }

  const handleCreate = (): void => {
    if (activeCategoryId === 'recent') {
      const selectedItem = recentItems.find((i) => i.id === selectedRecentId) ?? recentItems[0]
      if (selectedItem) {
        dispatch({ type: 'input/add', kind: selectedItem.kind, name: selectedItem.name, source: selectedItem.source })
        addRecentInput({ name: selectedItem.name, kind: selectedItem.kind, source: selectedItem.source })
        onClose()
      }
      return
    }

    const source: InputDefinition['source'] = {}
    // The merged NDI / Desktop Capture category routes to either an ndi
    // input (sub-tab "NDI") or a screen input (sub-tab "Local Desktop
    // Capture"). Compute the effective kind up front and short-circuit before
    // the per-kind switch below.
    let effectiveKind: InputDefinition['kind'] =
      activeCategoryId === 'ndi-desktop'
        ? ndiSubTab === 'ndi'
          ? 'ndi'
          : 'screen'
        : selectedKind
    switch (effectiveKind) {
      case 'camera':
      case 'audio':
        source.deviceId = deviceId || undefined
        break
      case 'screen':
        // Persist the chosen desktop source (full display or single window)
        // plus the requested capture method. The producer falls back to
        // getDisplayMedia if no specific source was selected.
        source.displaySourceId = selectedDesktopSourceId || undefined
        source.captureMethod = windowCaptureMethod
        break
      case 'file':
      case 'image':
        if (!filePath) {
          setError('Please select a file.')
          return
        }
        source.filePath = filePath
        break
      case 'colour':
        source.colour = colour
        source.colourPattern = colourPattern
        break
      case 'playlist':
        source.playlistItems = playlistItems
        source.playlistIndex = 0
        source.playlistAutoAdvance = playlistAutoAdvance
        break
      case 'browser':
        source.url = browserUrl.trim() || 'https://openmix.live'
        break
      case 'title':
        if (activeCategoryId === 'bible') {
          const verseText = getVerseText(bibleBook, bibleChapter, bibleVerse, bibleTranslation) ??
            'Thy word is a lamp unto my feet, and a light unto my path. (Psalms 119:105)'
          const themeBg =
            bibleTheme === 'sanctuary'
              ? 'rgba(15, 23, 42, 0.94)'
              : bibleTheme === 'warm-gold'
                ? 'rgba(40, 24, 5, 0.94)'
                : bibleTheme === 'modern-dark'
                  ? 'rgba(10, 10, 10, 0.96)'
                  : 'rgba(10, 25, 47, 0.94)'
          source.scripture = {
            book: bibleBook,
            chapter: bibleChapter,
            verse: bibleVerse,
            translation: bibleTranslation,
            reference: `${bibleBook} ${bibleChapter}:${bibleVerse}`,
            verseText,
            displayMode: bibleDisplayMode,
            theme: bibleTheme,
            autoDetectSpeech: bibleAutoDetect
          }
          source.title = {
            text: verseText,
            subtext: `${bibleBook} ${bibleChapter}:${bibleVerse} [${bibleTranslation}]`,
            colour: '#ffffff',
            background: themeBg,
            fontSize: bibleDisplayMode === 'full-screen' ? 64 : 48,
            align: bibleDisplayMode === 'full-screen' ? 'center' : 'left',
            position: bibleDisplayMode === 'full-screen' ? 'middle' : 'bottom'
          }
        } else if (activeCategoryId === 'song') {
          const slides = songLyricsText
            .split(/\n---+\n|\n\n\n+/)
            .map((s) => s.trim())
            .filter(Boolean)
          const validSlides = slides.length > 0 ? slides : ['Amazing grace! How sweet the sound']
          const themeBg =
            songTheme === 'sanctuary'
              ? 'rgba(15, 23, 42, 0.94)'
              : songTheme === 'warm-gold'
                ? 'rgba(40, 24, 5, 0.94)'
                : songTheme === 'modern-dark'
                  ? 'rgba(10, 10, 10, 0.96)'
                  : 'rgba(10, 25, 47, 0.94)'
          source.song = {
            title: songTitle,
            author: songAuthor,
            lyrics: validSlides,
            activeSlideIndex: 0,
            displayMode: songDisplayMode,
            theme: songTheme
          }
          source.title = {
            text: validSlides[0] ?? '',
            subtext: `${songTitle.toUpperCase()}${songAuthor ? ` · ${songAuthor}` : ''}`,
            colour: '#ffffff',
            background: themeBg,
            fontSize: songDisplayMode === 'full-screen' ? 68 : 50,
            align: 'center',
            position: songDisplayMode === 'full-screen' ? 'middle' : 'bottom'
          }
        } else {
          if (gtCustomFilePath) {
            source.filePath = gtCustomFilePath
            if (gtCustomFilePath.endsWith('.html') || gtCustomFilePath.endsWith('.htm')) {
              effectiveKind = 'browser'
              source.url = toFileUrl(gtCustomFilePath)
            } else {
              source.titleTemplateId = 'custom-title'
            }
          } else {
            const gtPreset = findGtPreset(selectedGtPresetId)
            if (gtPreset) {
              source.titleTemplateId = gtPreset.id
              source.gtData = {
                headline: titleText || gtPreset.headline,
                description: titleSubtext || gtPreset.description,
                primaryColor: titleColour || gtPreset.primaryColor,
                accentColor: gtPreset.accentColor,
                backgroundColor: titleBackground || gtPreset.backgroundColor,
                ...(gtPreset.defaultData ?? {})
              }
              source.title = {
                text: titleText || gtPreset.headline,
                subtext: titleSubtext || gtPreset.description,
                colour: titleColour || gtPreset.primaryColor,
                background: titleBackground || gtPreset.backgroundColor,
                fontSize: 52,
                align: 'left',
                position: 'bottom',
                ticker: gtPreset.category === 'GT Ticker',
                tickerSpeed: 4
              }
            } else {
              source.title = {
                text: titleText,
                subtext: titleSubtext,
                colour: titleColour,
                background: titleBackground,
                fontSize: 52,
                align: 'left',
                position: 'bottom',
                ticker: false,
                tickerSpeed: 4,
                roll: false,
                rollSpeed: 4
              }
              source.titleTemplateId = selectedGtPresetId || 'title-2-action-red'
              source.titleBindings = {
                text: titleText,
                subtext: titleSubtext,
                tag: '',
                logoFilePath: '',
                imageFilePath: '',
                color: titleColour,
                color2: titleColour,
                background: titleBackground,
                fontSize: 52
              }
            }
          }
        }
        break
      case 'countdown':
        source.countdownSeconds = countdownMinutes * 60
        break
      case 'ndi': {
        const found = ndiSources.find((s) => s.name === selectedNdiSource)
        source.ndi = {
          sourceName: selectedNdiSource || 'NDI Video Feed',
          ipAddress: found?.ip || ndiCustomIp || '127.0.0.1',
          port: found?.port || ndiCustomPort || 5961,
          bandwidth: ndiLowBandwidth ? 'lowest' : ndiAudioOnly ? 'audio-only' : 'highest',
          lowLatency: !ndiLowBandwidth,
          colorFormat: 'UYVY',
          // vMix-style options exposed in the picker footer.
          lowBandwidth: ndiLowBandwidth,
          audioOnly: ndiAudioOnly,
          psf: ndiPsf,
          increaseBufferSize: ndiIncreaseBuffer,
          feim: ndiFeim
        }
        break
      }
      case 'multiview': {
        source.colour = '#000000'
        source.multiview = {
          enabled: true,
          template: mvTemplate,
          gridRows: mvCustomRows,
          gridCols: mvCustomCols,
          gap: mvGap,
          margin: mvMargin,
          layers: mvLayers
        }
        break
      }
      case 'stream': {
        effectiveKind = 'stream'
        source.stream = {
          type: streamType,
          url: streamUrl,
          srtMode,
          port: srtPort,
          latency: srtLatency,
          passphrase: srtPassphrase,
          lowLatency: streamLowLatency
        }
        break
      }
      case 'videodelay': {
        effectiveKind = 'videodelay'
        source.videoDelay = {
          durationSeconds: delayDuration,
          speed: delaySpeed,
          saveSeconds: delaySaveSeconds
        }
        break
      }
      case 'virtualset': {
        effectiveKind = 'virtualset'
        source.virtualSet = {
          presetId: virtualSetPreset,
          cameraAngle: virtualSetAngle,
          zoomSpeed: 'medium',
          talentInputId: virtualSetTalentInput,
          screenInputId: virtualSetScreenInput
        }
        break
      }
      case 'call': {
        effectiveKind = 'call'
        source.call = {
          callPassword,
          guestName: callGuestName,
          returnVideoSource: callReturnVideo,
          returnAudioSource: callReturnAudio,
          bandwidth: callBandwidth
        }
        break
      }
      case 'photos': {
        effectiveKind = 'photos'
        source.photos = {
          folderPath: photosFolderPath,
          intervalSeconds: photosInterval,
          transition: photosTransition,
          photos: ['Slide_1.png', 'Slide_2.png', 'Slide_3.png']
        }
        break
      }
    }

    const finalName =
      name.trim() || (activeCategoryId === 'multiview' ? `MultiView — ${mvTemplate.toUpperCase()}` : 'Input')
    const newInput = createInput(effectiveKind, finalName, source)
    dispatch({ type: 'input/addExisting', input: newInput })
    addRecentInput({ name: finalName, kind: effectiveKind, source })
    if (activeCategoryId === 'title' && gtOverlayNumber) {
      dispatch({ type: 'overlay/setInput', channel: gtOverlayNumber, inputId: newInput.id })
    }
    onClose()
  }

  return (
    <DraggableModalWindow
      title="Input Select"
      storageKey="add_input_dialog"
      initialWidth={740}
      initialHeight={580}
      minWidth={540}
      minHeight={420}
      className="vmix-modal-window--add-input"
      onClose={onClose}
      footer={
        <div className="vmix-modal-footer">
          {/* vMix-style options strip. The NDI tab exposes the receiver
              flags from the NDI SDK; the desktop tab exposes the capture
              method picker. Both show the same Number field + OK/Cancel. */}
          {activeCategoryId === 'ndi-desktop' && (
            <div className="vmix-ndi-desktop__footer">
              {ndiSubTab === 'ndi' ? (
                <div className="vmix-ndi-desktop__options">
                  <label className="vmix-ndi-desktop__check">
                    <input
                      type="checkbox"
                      checked={ndiLowBandwidth}
                      onChange={(e) => setNdiLowBandwidth(e.target.checked)}
                    />
                    Low Bandwidth Mode
                  </label>
                  <label className="vmix-ndi-desktop__check">
                    <input
                      type="checkbox"
                      checked={ndiAudioOnly}
                      onChange={(e) => setNdiAudioOnly(e.target.checked)}
                    />
                    Audio Only
                  </label>
                  <label className="vmix-ndi-desktop__check">
                    <input
                      type="checkbox"
                      checked={ndiPsf}
                      onChange={(e) => setNdiPsf(e.target.checked)}
                    />
                    PsF
                  </label>
                  <label className="vmix-ndi-desktop__check">
                    <input
                      type="checkbox"
                      checked={ndiIncreaseBuffer}
                      onChange={(e) => setNdiIncreaseBuffer(e.target.checked)}
                    />
                    Increase Buffer Size
                  </label>
                  <label className="vmix-ndi-desktop__check">
                    <input
                      type="checkbox"
                      checked={ndiFeim}
                      onChange={(e) => setNdiFeim(e.target.checked)}
                    />
                    FEIM
                  </label>
                </div>
              ) : (
                <div className="vmix-ndi-desktop__window-method">
                  <span>Window Capture Method</span>
                  <select
                    value={windowCaptureMethod}
                    onChange={(e) =>
                      setWindowCaptureMethod(e.target.value as typeof windowCaptureMethod)
                    }
                  >
                    <option value="default">Default (recommended — OS-picks the best method)</option>
                    <option value="gdi">GDI — works on most systems, except UWP apps and some browsers</option>
                    <option value="wgc">WindowsGraphicsCapture — Windows 10 1809+, captures UWP/browsers</option>
                    <option value="dwm">DWM — Windows 7 / older Windows 10, lower CPU/GPU than GDI</option>
                    <option value="magnifier">Magnification API — slow but works on stubborn UWP windows</option>
                    <option value="printwindow">PrintWindow — last-resort fallback for legacy apps</option>
                  </select>
                </div>
              )}
            </div>
          )}
          <div className="vmix-ndi-desktop__cta">
            {activeCategoryId === 'ndi-desktop' && (
              <label className="vmix-ndi-desktop__number">
                <span>Number</span>
                <input
                  type="number"
                  min={1}
                  max={9999}
                  value={inputNumber}
                  onChange={(e) => setInputNumber(Math.max(1, Number(e.target.value) || 1))}
                />
              </label>
            )}
            {activeCategoryId === 'title' && (
              <label className="vmix-ndi-desktop__number" style={{ display: 'flex', alignItems: 'center', gap: 6, marginRight: 8 }}>
                <span style={{ fontSize: 11, color: '#94a3b8', fontWeight: 600 }}>Number</span>
                <select
                  value={gtOverlayNumber}
                  onChange={(e) => setGtOverlayNumber(Number(e.target.value))}
                  style={{
                    background: '#0f172a',
                    color: '#f8fafc',
                    border: '1px solid #334155',
                    borderRadius: 3,
                    padding: '3px 8px',
                    fontSize: 11
                  }}
                >
                  {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((num) => (
                    <option key={num} value={num}>
                      {num}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <button className="vmix-dialog-btn vmix-dialog-btn--ok" onClick={handleCreate}>
              OK
            </button>
            <button className="vmix-dialog-btn vmix-dialog-btn--cancel" onClick={onClose}>
              Cancel
            </button>
          </div>
        </div>
      }
    >
      <div className="vmix-add-input-layout">
          {/* Left Category Sidebar */}
          <div
            className="vmix-add-input-sidebar"
            style={{ width: `${sidebarWidth}px`, flexShrink: 0 }}
          >
            {CATEGORIES.map((cat) => {
              const IconComp = cat.icon
              return (
                <button
                  key={cat.id}
                  className={`vmix-add-cat-btn ${activeCategoryId === cat.id ? 'is-active' : ''}`}
                  onClick={() => {
                    setActiveCategoryId(cat.id)
                    setError(null)
                  }}
                >
                  <span className="vmix-add-cat-icon">
                    <IconComp size={15} />
                  </span>
                  <span className="vmix-add-cat-label">{cat.label}</span>
                </button>
              )
            })}
          </div>

          {/* Resizable Divider between Sidebar and Content */}
          <PanelDivider
            direction="vertical"
            title="Drag left or right to resize sidebar (Double-click to reset)"
            onDelta={(dx) => {
              setSidebarWidth((prev) => {
                const next = Math.min(340, Math.max(130, prev + dx))
                try {
                  localStorage.setItem('openmix_panel_add_input_sidebar_width', String(Math.round(next)))
                } catch {}
                return next
              })
            }}
            onReset={() => {
              setSidebarWidth(170)
              try {
                localStorage.removeItem('openmix_panel_add_input_sidebar_width')
              } catch {}
            }}
          />

          {/* Right Configuration Area */}
          <div className="vmix-add-input-content">
            <h3 className="vmix-section-heading">{activeCategory.label} Settings</h3>

            {error && <div className="vmix-alert vmix-alert--error">{error}</div>}

            {activeCategoryId === 'recent' ? (
              <div className="vmix-recent-inputs-panel">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                  <span style={{ fontSize: 12, color: '#94a3b8' }}>
                    {recentItems.length} recent {recentItems.length === 1 ? 'input' : 'inputs'} available
                  </span>
                  {recentItems.length > 0 && (
                    <button
                      type="button"
                      className="vmix-btn-browse"
                      style={{ fontSize: 11, padding: '2px 8px' }}
                      onClick={() => {
                        clearRecentInputs()
                        setRecentItems([])
                      }}
                    >
                      <IconClose size={11} style={{ marginRight: 3 }} />
                      Clear History
                    </button>
                  )}
                </div>

                {recentItems.length === 0 ? (
                  <div style={{ padding: '36px 16px', textAlign: 'center', color: '#64748b' }}>
                    <div style={{ marginBottom: 8 }}>
                      <IconRecent size={36} color="#64748b" />
                    </div>
                    <div style={{ fontSize: 14, fontWeight: 500, color: '#94a3b8' }}>No recent inputs in history</div>
                    <div style={{ fontSize: 12, marginTop: 4, color: '#64748b' }}>
                      Inputs you add to your project will automatically appear here for quick 1-click re-use.
                    </div>
                  </div>
                ) : (
                  <div className="vmix-recent-list" style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 380, overflowY: 'auto' }}>
                    {recentItems.map((item) => {
                      const isSelected = selectedRecentId === item.id
                      const timeStr = new Date(item.addedAt).toLocaleDateString(undefined, {
                        month: 'short',
                        day: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit'
                      })
                      let detail = ''
                      if (item.source.filePath) detail = item.source.filePath
                      else if (item.source.deviceId) detail = `Device: ${item.source.deviceId.slice(0, 16)}...`
                      else if (item.source.displaySourceId) detail = `Display: ${item.source.displaySourceId}`
                      else if (item.source.colour) detail = `Colour: ${item.source.colour}`

                      return (
                        <div
                          key={item.id}
                          className={`vmix-recent-item ${isSelected ? 'is-selected' : ''}`}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            padding: '8px 12px',
                            background: isSelected ? '#1e3a5f' : '#1e2430',
                            border: `1px solid ${isSelected ? '#38bdf8' : '#334155'}`,
                            borderRadius: 4,
                            cursor: 'pointer'
                          }}
                          onClick={() => setSelectedRecentId(item.id)}
                          onDoubleClick={() => {
                            dispatch({ type: 'input/add', kind: item.kind, name: item.name, source: item.source })
                            addRecentInput({ name: item.name, kind: item.kind, source: item.source })
                            onClose()
                          }}
                        >
                          <div style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0, flex: 1, marginRight: 10 }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                              <span style={{ fontWeight: 600, color: '#f8fafc', fontSize: 13 }}>{item.name}</span>
                              <span
                                style={{
                                  fontSize: 10,
                                  textTransform: 'uppercase',
                                  padding: '1px 6px',
                                  borderRadius: 3,
                                  background: '#0f172a',
                                  color: '#38bdf8',
                                  fontWeight: 700
                                }}
                              >
                                {item.kind}
                              </span>
                            </div>
                            {detail && (
                              <div
                                style={{
                                  fontSize: 11,
                                  color: '#94a3b8',
                                  overflow: 'hidden',
                                  textOverflow: 'ellipsis',
                                  whiteSpace: 'nowrap'
                                }}
                              >
                                {detail}
                              </div>
                            )}
                          </div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                            <span style={{ fontSize: 11, color: '#64748b' }}>{timeStr}</span>
                            <button
                              type="button"
                              className="vmix-dialog-btn vmix-dialog-btn--ok"
                              style={{ padding: '3px 10px', fontSize: 11 }}
                              onClick={(e) => {
                                e.stopPropagation()
                                dispatch({ type: 'input/add', kind: item.kind, name: item.name, source: item.source })
                                addRecentInput({ name: item.name, kind: item.kind, source: item.source })
                                onClose()
                              }}
                            >
                              Add
                            </button>
                          </div>
                        </div>
                      )
                    })}
                  </div>
                )}
              </div>
            ) : (
              <>
                <div className="vmix-form-group">
                  <label>Input Name</label>
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Input name..."
                  />
                </div>

            {selectedKind === 'camera' && (
              <>
                <div className="vmix-form-group">
                  <label>Camera Device</label>
                  <select value={deviceId} onChange={(e) => setDeviceId(e.target.value)}>
                    <option value="">Default Camera</option>
                    {cameras.map((cam) => (
                      <option key={cam.deviceId} value={cam.deviceId}>
                        {cam.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="vmix-form-group">
                  <label>Resolution</label>
                  <select defaultValue="1920x1080">
                    <option value="1920x1080">1920x1080 (16:9)</option>
                    <option value="1280x720">1280x720 (16:9)</option>
                    <option value="3840x2160">3840x2160 (4K)</option>
                  </select>
                </div>
              </>
            )}

            {activeCategoryId === 'ndi-desktop' && (
              <div className="vmix-ndi-desktop">
                {/* Sub-tab strip mirrors vMix's Input Select dialog: a single
                    category exposes NDI and Local Desktop Capture side-by-side
                    so the operator doesn't have to bounce between two separate
                    pickers. */}
                <div className="vmix-ndi-desktop__tabs" role="tablist">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={ndiSubTab === 'ndi'}
                    className={`vmix-ndi-desktop__tab ${ndiSubTab === 'ndi' ? 'is-active' : ''}`}
                    onClick={() => setNdiSubTab('ndi')}
                  >
                    NDI
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={ndiSubTab === 'desktop'}
                    className={`vmix-ndi-desktop__tab ${ndiSubTab === 'desktop' ? 'is-active' : ''}`}
                    onClick={() => setNdiSubTab('desktop')}
                  >
                    Local Desktop Capture
                  </button>
                </div>

                {ndiSubTab === 'ndi' ? (
                  <div className="vmix-ndi-desktop__pane">
                    <div className="vmix-ndi-desktop__brand">
                      <span className="vmix-ndi-desktop__brand-mark">NDI</span>
                      <span className="vmix-ndi-desktop__brand-spin" />
                      <a
                        className="vmix-ndi-desktop__brand-link"
                        href="https://ndi.video/for-developers/"
                        target="_blank"
                        rel="noreferrer noopener"
                      >
                        https://ndi.video
                      </a>
                    </div>

                    {ndiSources.length === 0 ? (
                      <div className="vmix-ndi-desktop__empty">
                        {ndiScanning
                          ? 'Broadcasting mDNS query across subnet for NDI® senders...'
                          : 'No NDI senders discovered on the network yet. Click Refresh to scan again.'}
                      </div>
                    ) : (
                      <div className="vmix-ndi-desktop__groups">
                        {Object.entries(
                          ndiSources.reduce<Record<string, typeof ndiSources>>((acc, src) => {
                            // vMix groups by the sender machine, which is encoded
                            // as the segment before `(` in the NDI source name
                            // (e.g. "BIRDDOG-P200 (CAM-1)"). Falls back to the
                            // discovery IP when the name is bare.
                            const match = src.name.match(/^([^(]+?)\s*\(/)
                            const host = (match?.[1] ?? src.ip ?? 'Unknown Host').trim()
                            acc[host] = acc[host] ?? []
                            acc[host].push(src)
                            return acc
                          }, {})
                        ).map(([host, group]) => (
                          <div key={host} className="vmix-ndi-desktop__group">
                            <div className="vmix-ndi-desktop__group-label">{host}</div>
                            <div className="vmix-ndi-desktop__grid">
                              {group.map((src) => {
                                const active = selectedNdiSource === src.name
                                // Strip the host prefix so each card shows just
                                // the source label (e.g. "CAM-1"), not the
                                // redundant "BIRDDOG-P200 (CAM-1)".
                                const shortName = src.name.replace(/^[^()]+?\s*\(/, '').replace(/\)\s*$/, '').trim() || src.name
                                return (
                                  <button
                                    type="button"
                                    key={src.name}
                                    className={`vmix-ndi-source ${active ? 'is-active' : ''}`}
                                    onClick={() => {
                                      setSelectedNdiSource(src.name)
                                      setNdiCustomIp(src.ip)
                                      setNdiCustomPort(src.port ?? 5961)
                                    }}
                                  >
                                    <div className="vmix-ndi-source__thumb">
                                      <span className="vmix-ndi-source__thumb-label">NDI</span>
                                    </div>
                                    <div className="vmix-ndi-source__name">{shortName}</div>
                                  </button>
                                )
                              })}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                    <div className="vmix-ndi-desktop__actions">
                      <button
                        type="button"
                        className="vmix-preset-btn"
                        onClick={() => void scanNdiSources()}
                        disabled={ndiScanning}
                      >
                        {ndiScanning ? 'Scanning…' : 'Refresh Sources'}
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="vmix-ndi-desktop__pane">
                    {screens.length === 0 ? (
                      <div className="vmix-ndi-desktop__empty">
                        No displays or windows were reported by the OS. Make sure the
                        renderer has screen-capture permission and that the OpenMix
                        window isn't blocked by a privacy guard.
                      </div>
                    ) : (
                      <div className="vmix-ndi-desktop__grid">
                        {screens.map((s) => {
                          const active = selectedDesktopSourceId === s.id
                          return (
                            <button
                              type="button"
                              key={s.id}
                              className={`vmix-ndi-source ${active ? 'is-active' : ''}`}
                              onClick={() => setSelectedDesktopSourceId(s.id)}
                              title={`${s.name} • ${s.id}`}
                            >
                              <div className="vmix-ndi-source__thumb">
                                {s.thumbnailDataUrl ? (
                                  <img
                                    src={s.thumbnailDataUrl}
                                    alt={s.name}
                                    draggable={false}
                                  />
                                ) : (
                                  <span className="vmix-ndi-source__thumb-label">
                                    {s.kind === 'screen' ? 'Display' : 'App'}
                                  </span>
                                )}
                              </div>
                              <div className="vmix-ndi-source__name">{s.name}</div>
                            </button>
                          )
                        })}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {(selectedKind === 'file' || selectedKind === 'image') && (
              <div className="vmix-form-group">
                <label>File Path or URL</label>
                <div className="vmix-file-row">
                  <input
                    type="text"
                    value={filePath}
                    onChange={(e) => {
                      const val = e.target.value
                      setFilePath(val)
                      const base = val.split(/[/|\\]/).pop() ?? ''
                      if (base && !name) setName(base)
                    }}
                    placeholder="Enter, paste file path, or click Browse..."
                  />
                  <button
                    type="button"
                    className="vmix-btn-browse"
                    onClick={() => void chooseFile(activeCategoryId)}
                  >
                    <IconFolder size={12} style={{ marginRight: 4 }} />
                    Browse...
                  </button>
                </div>
              </div>
            )}

            {selectedKind === 'colour' && (
              <>
                <div className="vmix-form-group">
                  <label>Pattern Type</label>
                  <select
                    value={colourPattern}
                    onChange={(e) => setColourPattern(e.target.value as 'solid' | 'bars' | 'grid')}
                  >
                    <option value="solid">Solid Background Colour</option>
                    <option value="bars">SMPTE 75% Broadcast Color Bars</option>
                    <option value="grid">1080p Alignment Crosshatch Grid</option>
                  </select>
                </div>
                {colourPattern === 'solid' && (
                  <div className="vmix-form-group">
                    <label>Select Colour</label>
                    <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                      <input
                        type="color"
                        value={colour}
                        onChange={(e) => setColour(e.target.value)}
                        style={{ width: 60, height: 36, padding: 0, cursor: 'pointer' }}
                      />
                      <span>{colour}</span>
                    </div>
                  </div>
                )}
              </>
            )}

            {selectedKind === 'playlist' && (
              <>
                <div className="vmix-form-group">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                    <label style={{ margin: 0 }}>Media Queue ({playlistItems.length} items)</label>
                    <button
                      type="button"
                      className="vmix-btn-browse"
                      onClick={() => void (async () => {
                        const result = await window.openmix.pickFile({
                          title: 'Add File to Playlist',
                          filters: [
                            { name: 'All Media Files', extensions: ['mp4', 'webm', 'mkv', 'mov', 'mp3', 'wav', 'aac', 'flac', 'png', 'jpg'] },
                            { name: 'Video Files', extensions: ['mp4', 'webm', 'mkv', 'mov'] },
                            { name: 'Audio Files', extensions: ['mp3', 'wav', 'aac', 'flac'] }
                          ]
                        })
                        if (!result) return
                        const base = result.split(/[/|\\]/).pop() ?? 'Track'
                        const newItem = { id: Math.random().toString(36).slice(2, 9), name: base, filePath: result }
                        setPlaylistItems((prev) => [...prev, newItem])
                        if (!name || name === 'List' || name.startsWith('Playlist')) {
                          setName(`Playlist (${playlistItems.length + 1} items)`)
                        }
                      })()}
                    >
                      <IconFolder size={12} style={{ marginRight: 4 }} />
                      Add Media File...
                    </button>
                  </div>

                  {playlistItems.length === 0 ? (
                    <div style={{ padding: '24px 12px', textAlign: 'center', background: '#141820', border: '1px dashed #334155', borderRadius: 4, color: '#64748b', fontSize: 12 }}>
                      No items in playlist. Click &quot;Add Media File...&quot; to queue videos or audio clips.
                    </div>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 4, maxHeight: 180, overflowY: 'auto', background: '#141820', padding: 6, borderRadius: 4, border: '1px solid #334155' }}>
                      {playlistItems.map((item, idx) => (
                        <div key={item.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '4px 8px', background: '#1e2430', borderRadius: 3, fontSize: 11 }}>
                          <span style={{ color: '#f1f5f9', fontWeight: 600 }}>{idx + 1}. {item.name}</span>
                          <button
                            type="button"
                            onClick={() => setPlaylistItems((prev) => prev.filter((_, i) => i !== idx))}
                            style={{ background: 'transparent', border: 'none', color: '#ef4444', cursor: 'pointer', fontSize: 10 }}
                          >
                            Remove
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="vmix-form-group" style={{ marginTop: 8 }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={playlistAutoAdvance}
                      onChange={(e) => setPlaylistAutoAdvance(e.target.checked)}
                    />
                    <span>Auto-advance to next track when playback finishes</span>
                  </label>
                </div>
              </>
            )}

            {selectedKind === 'browser' && (
              <>
                <div className="vmix-form-group">
                  <label>Webpage URL</label>
                  <input
                    type="url"
                    value={browserUrl}
                    onChange={(e) => setBrowserUrl(e.target.value)}
                    placeholder="https://example.com"
                  />
                </div>
                <div className="vmix-form-group">
                  <label>Quick Presets</label>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    {[
                      { name: 'OpenMix Live', url: 'https://openmix.live' },
                      { name: 'Studio Clock', url: 'https://clock.zone' },
                      { name: 'Live Graphics', url: 'https://ticker.tv' }
                    ].map((p) => (
                      <button
                        key={p.name}
                        type="button"
                        className="vmix-preset-btn"
                        style={{ padding: '3px 8px', fontSize: 10 }}
                        onClick={() => {
                          setBrowserUrl(p.url)
                          if (!name || name === 'Web') setName(`Web - ${p.name}`)
                        }}
                      >
                        {p.name}
                      </button>
                    ))}
                  </div>
                </div>
              </>
            )}

            {activeCategoryId === 'multiview' && (
              <div className="vmix-mv-workspace" style={{ borderRadius: 4, overflow: 'hidden', height: '100%', minHeight: 480 }}>
                {/* Top Half: Layers List (Left) and Templates (Right) */}
                <div className="vmix-mv-top-half" style={{ minHeight: 220, maxHeight: 240, padding: '8px 10px' }}>
                  {/* Left Column: Layers 1 to 10 */}
                  <div className="vmix-mv-layers-col" style={{ overflowY: 'auto' }}>
                    {Array.from({ length: 10 }, (_, i) => {
                      const idx = i + 1
                      const lyr = mvLayers.find((l) => l.index === idx) ?? {
                        id: `mv-layer-${idx}`,
                        index: idx,
                        enabled: false,
                        inputId: null,
                        rect: { x: 0, y: 0, width: 1, height: 1 },
                        crop: { top: 0, right: 0, bottom: 0, left: 0 },
                        opacity: 1,
                        borderRadius: 0,
                        fit: 'cover' as LayerFit
                      }
                      const isSelected = selectedMvLayerIndex === idx

                      return (
                        <div
                          key={idx}
                          className="vmix-mv-row"
                          style={{
                            background: isSelected ? 'rgba(56, 189, 248, 0.15)' : 'transparent',
                            borderRadius: 3,
                            padding: '1px 4px',
                            cursor: 'pointer'
                          }}
                          onClick={() => setSelectedMvLayerIndex(idx)}
                        >
                          <div style={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
                            <button
                              type="button"
                              style={{ border: 'none', background: 'transparent', color: '#94a3b8', fontSize: 8, cursor: 'pointer', padding: 0, lineHeight: 1 }}
                              onClick={(e) => {
                                e.stopPropagation()
                                if (idx > 1) {
                                  setMvLayers((prev) => {
                                    const copy = [...prev]
                                    const curr = copy.find((l) => l.index === idx)!
                                    const prevL = copy.find((l) => l.index === idx - 1)!
                                    const tRect = { ...curr.rect }
                                    const tInp = curr.inputId
                                    const tEn = curr.enabled
                                    curr.rect = { ...prevL.rect }
                                    curr.inputId = prevL.inputId
                                    curr.enabled = prevL.enabled
                                    prevL.rect = tRect
                                    prevL.inputId = tInp
                                    prevL.enabled = tEn
                                    return copy
                                  })
                                }
                              }}
                              title="Move layer up (z-index)"
                            >
                              ▲
                            </button>
                            <button
                              type="button"
                              style={{ border: 'none', background: 'transparent', color: '#94a3b8', fontSize: 8, cursor: 'pointer', padding: 0, lineHeight: 1 }}
                              onClick={(e) => {
                                e.stopPropagation()
                                if (idx < 10) {
                                  setMvLayers((prev) => {
                                    const copy = [...prev]
                                    const curr = copy.find((l) => l.index === idx)!
                                    const nextL = copy.find((l) => l.index === idx + 1)!
                                    const tRect = { ...curr.rect }
                                    const tInp = curr.inputId
                                    const tEn = curr.enabled
                                    curr.rect = { ...nextL.rect }
                                    curr.inputId = nextL.inputId
                                    curr.enabled = nextL.enabled
                                    nextL.rect = tRect
                                    nextL.inputId = tInp
                                    nextL.enabled = tEn
                                    return copy
                                  })
                                }
                              }}
                              title="Move layer down (z-index)"
                            >
                              ▼
                            </button>
                          </div>
                          <span className="vmix-mv-row-num" title={`Layer ${idx}`}>
                            {idx}
                          </span>
                          <input
                            type="checkbox"
                            className="vmix-mv-row-check"
                            checked={lyr.enabled}
                            onChange={(e) => {
                              e.stopPropagation()
                              setMvLayers((prev) =>
                                prev.map((l) => (l.index === idx ? { ...l, enabled: e.target.checked } : l))
                              )
                            }}
                            title={lyr.enabled ? `Disable Layer ${idx}` : `Enable Layer ${idx}`}
                          />
                          <select
                            className="vmix-mv-row-select"
                            value={lyr.inputId ?? ''}
                            onClick={(e) => e.stopPropagation()}
                            onChange={(e) => {
                              const val = e.target.value || null
                              setMvLayers((prev) =>
                                prev.map((l) =>
                                  l.index === idx ? { ...l, inputId: val, enabled: Boolean(val) } : l
                                )
                              )
                            }}
                          >
                            <option value="">None</option>
                            {state.inputs.map((inp, inpIdx) => (
                              <option key={inp.id} value={inp.id}>
                                {inpIdx + 1} - {inp.name}
                              </option>
                            ))}
                          </select>
                          <select
                            className="vmix-mv-row-select"
                            style={{ width: 80, flexShrink: 0, fontSize: 10, padding: '1px 3px' }}
                            value={lyr.fit ?? 'cover'}
                            onClick={(e) => e.stopPropagation()}
                            onChange={(e) => {
                              setMvLayers((prev) =>
                                prev.map((l) => (l.index === idx ? { ...l, fit: e.target.value as LayerFit } : l))
                              )
                            }}
                            title="Aspect fit mode: Cover (Fill/No Stretch), Contain (Letterbox), Stretch"
                          >
                            <option value="cover">Cover (Fill)</option>
                            <option value="contain">Contain</option>
                            <option value="stretch">Stretch</option>
                          </select>
                          <button
                            type="button"
                            className="vmix-mv-row-btn"
                            style={{ padding: '0 8px', fontSize: 10 }}
                            onClick={(e) => {
                              e.stopPropagation()
                              setSelectedMvLayerIndex(idx)
                            }}
                            title={`Select Layer ${idx} for fine-tuning`}
                          >
                            Edit
                          </button>
                        </div>
                      )
                    })}
                  </div>

                  {/* Right Column: Templates Box + Action Buttons */}
                  <div className="vmix-mv-templates-col">
                    <div className="vmix-mv-templates-box" style={{ height: 165 }}>
                      <div className="vmix-mv-templates-grid">
                        {MV_PRESETS.map((tpl) => (
                          <button
                            key={tpl.id}
                            type="button"
                            className={`vmix-mv-template-card ${mvTemplate === tpl.id ? 'is-active' : ''}`}
                            onClick={() => handleApplyTemplate(tpl.id)}
                            title={tpl.label}
                          >
                            {renderTemplateThumbnail(tpl.id)}
                          </button>
                        ))}
                      </div>
                    </div>

                    {mvTemplate === 'custom-grid' && (
                      <div
                        style={{
                          background: '#090d16',
                          padding: '4px 8px',
                          borderRadius: 4,
                          border: '1px solid #1e293b',
                          marginTop: 4,
                          display: 'grid',
                          gridTemplateColumns: 'repeat(5, 1fr)',
                          gap: 4
                        }}
                      >
                        <div>
                          <label style={{ fontSize: 9.5, color: '#94a3b8', display: 'block' }}>Rows</label>
                          <input
                            type="number"
                            min={1}
                            max={5}
                            value={mvCustomRows}
                            onChange={(e) => {
                              const r = Math.max(1, Math.min(5, Number(e.target.value)))
                              setMvCustomRows(r)
                              const rects = calculateCustomGridLayout(r, mvCustomCols, mvGap, mvMargin)
                              setMvLayers((prev) =>
                                prev.map((l, i) => (i < rects.length ? { ...l, rect: { ...rects[i]! }, enabled: Boolean(l.inputId) } : { ...l, enabled: false }))
                              )
                            }}
                            style={{ width: '100%', fontSize: 10, padding: 2 }}
                          />
                        </div>
                        <div>
                          <label style={{ fontSize: 9.5, color: '#94a3b8', display: 'block' }}>Cols</label>
                          <input
                            type="number"
                            min={1}
                            max={5}
                            value={mvCustomCols}
                            onChange={(e) => {
                              const c = Math.max(1, Math.min(5, Number(e.target.value)))
                              setMvCustomCols(c)
                              const rects = calculateCustomGridLayout(mvCustomRows, c, mvGap, mvMargin)
                              setMvLayers((prev) =>
                                prev.map((l, i) => (i < rects.length ? { ...l, rect: { ...rects[i]! }, enabled: Boolean(l.inputId) } : { ...l, enabled: false }))
                              )
                            }}
                            style={{ width: '100%', fontSize: 10, padding: 2 }}
                          />
                        </div>
                        <div>
                          <label style={{ fontSize: 9.5, color: '#94a3b8', display: 'block' }}>Gap ({Math.round(mvGap * 100)}%)</label>
                          <input
                            type="range"
                            min={0}
                            max={8}
                            step={0.5}
                            value={mvGap * 100}
                            onChange={(e) => {
                              const g = Number(e.target.value) / 100
                              setMvGap(g)
                              const rects = calculateCustomGridLayout(mvCustomRows, mvCustomCols, g, mvMargin)
                              setMvLayers((prev) =>
                                prev.map((l, i) => (i < rects.length ? { ...l, rect: { ...rects[i]! } } : l))
                              )
                            }}
                            style={{ width: '100%' }}
                          />
                        </div>
                        <div>
                          <label style={{ fontSize: 9.5, color: '#94a3b8', display: 'block' }}>Margin ({Math.round(mvMargin * 100)}%)</label>
                          <input
                            type="range"
                            min={0}
                            max={15}
                            step={0.5}
                            value={mvMargin * 100}
                            onChange={(e) => {
                              const m = Number(e.target.value) / 100
                              setMvMargin(m)
                              const rects = calculateCustomGridLayout(mvCustomRows, mvCustomCols, mvGap, m)
                              setMvLayers((prev) =>
                                prev.map((l, i) => (i < rects.length ? { ...l, rect: { ...rects[i]! } } : l))
                              )
                            }}
                            style={{ width: '100%' }}
                          />
                        </div>
                        <div>
                          <label style={{ fontSize: 9.5, color: '#94a3b8', display: 'block' }}>Radius ({mvBorderRadius}px)</label>
                          <input
                            type="range"
                            min={0}
                            max={40}
                            step={2}
                            value={mvBorderRadius}
                            onChange={(e) => {
                              const rad = Number(e.target.value)
                              setMvBorderRadius(rad)
                              setMvLayers((prev) => prev.map((l) => ({ ...l, borderRadius: rad })))
                            }}
                            style={{ width: '100%' }}
                          />
                        </div>
                      </div>
                    )}

                    <div className="vmix-mv-actions-row" style={{ marginTop: 6, display: 'flex', gap: 6 }}>
                      <button
                        type="button"
                        className="vmix-dialog-btn"
                        style={{ padding: '2px 8px', fontSize: 10 }}
                        onClick={() => {
                          setMvLayers((prev) =>
                            prev.map((l, i) => {
                              const inp = state.inputs[i]
                              return {
                                ...l,
                                inputId: inp?.id ?? l.inputId,
                                enabled: Boolean(inp?.id ?? l.inputId)
                              }
                            })
                          )
                        }}
                        title="Auto-assign first available inputs to layers"
                      >
                        Auto-Fill
                      </button>
                      <button
                        type="button"
                        className="vmix-dialog-btn"
                        style={{ padding: '2px 8px', fontSize: 10 }}
                        onClick={() => handleApplyTemplate(mvTemplate)}
                        title="Reset all layer positions to current template defaults"
                      >
                        Reset Layout
                      </button>
                      <button
                        type="button"
                        className="vmix-dialog-btn"
                        style={{ padding: '2px 8px', fontSize: 10 }}
                        onClick={() => {
                          setMvLayers((prev) =>
                            prev.map((l) => ({ ...l, inputId: null, enabled: false }))
                          )
                        }}
                        title="Clear all assigned inputs"
                      >
                        Clear All
                      </button>
                    </div>
                  </div>
                </div>

                {/* Selected Layer Quick Inspector Bar */}
                <div
                  style={{
                    background: '#0d1117',
                    padding: '4px 10px',
                    borderTop: '1px solid #1e242e',
                    borderBottom: '1px solid #1e242e',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 12,
                    fontSize: 10.5,
                    flexShrink: 0
                  }}
                >
                  <span style={{ fontWeight: 700, color: '#38bdf8' }}>
                    Layer {selectedMvLayerIndex} Controls:
                  </span>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 4, color: '#94a3b8' }}>
                    Zoom:
                    <input
                      type="range"
                      min={0.2}
                      max={2.5}
                      step={0.05}
                      value={selectedMvLayer.rect.width}
                      onChange={(e) => {
                        const val = Number(e.target.value)
                        const aspect = selectedMvLayer.rect.width / (selectedMvLayer.rect.height || 1)
                        setMvLayers((prev) =>
                          prev.map((l) =>
                            l.index === selectedMvLayerIndex
                              ? {
                                  ...l,
                                  rect: {
                                    ...l.rect,
                                    width: Number(val.toFixed(3)),
                                    height: Number((val / (aspect || 1.777)).toFixed(3))
                                  }
                                }
                              : l
                          )
                        )
                      }}
                      style={{ width: 65 }}
                    />
                    <span>{Math.round(selectedMvLayer.rect.width * 100)}%</span>
                  </label>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 4, color: '#94a3b8' }}>
                    Pan X:
                    <input
                      type="range"
                      min={-0.5}
                      max={1.5}
                      step={0.01}
                      value={selectedMvLayer.rect.x}
                      onChange={(e) => {
                        const val = Number(e.target.value)
                        setMvLayers((prev) =>
                          prev.map((l) =>
                            l.index === selectedMvLayerIndex ? { ...l, rect: { ...l.rect, x: val } } : l
                          )
                        )
                      }}
                      style={{ width: 65 }}
                    />
                    <span>{Math.round(selectedMvLayer.rect.x * 100)}%</span>
                  </label>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 4, color: '#94a3b8' }}>
                    Pan Y:
                    <input
                      type="range"
                      min={-0.5}
                      max={1.5}
                      step={0.01}
                      value={selectedMvLayer.rect.y}
                      onChange={(e) => {
                        const val = Number(e.target.value)
                        setMvLayers((prev) =>
                          prev.map((l) =>
                            l.index === selectedMvLayerIndex ? { ...l, rect: { ...l.rect, y: val } } : l
                          )
                        )
                      }}
                      style={{ width: 65 }}
                    />
                    <span>{Math.round(selectedMvLayer.rect.y * 100)}%</span>
                  </label>
                  <button
                    type="button"
                    className="vmix-dialog-btn"
                    style={{ padding: '1px 6px', fontSize: 10, marginLeft: 'auto' }}
                    onClick={() => {
                      const rects =
                        mvTemplate === 'custom-grid'
                          ? calculateCustomGridLayout(mvCustomRows, mvCustomCols, mvGap, mvMargin)
                          : getMultiViewPreset(mvTemplate)
                      const defRect = rects[selectedMvLayerIndex - 1] ?? { x: 0, y: 0, width: 1, height: 1 }
                      setMvLayers((prev) =>
                        prev.map((l) =>
                          l.index === selectedMvLayerIndex
                            ? { ...l, rect: { ...defRect }, crop: { top: 0, right: 0, bottom: 0, left: 0 } }
                            : l
                        )
                      )
                    }}
                    title="Reset selected layer to template default"
                  >
                    Reset Box
                  </button>
                </div>

                {/* Bottom Half: Live Composite Video Preview & Far Right Vertical Zoom Slider */}
                <div className="vmix-mv-bottom-half" style={{ minHeight: 220 }}>
                  <div
                    className="vmix-mv-preview-container"
                    onClick={(e) => {
                      if (!previewFrameRef.current) return
                      const bounds = previewFrameRef.current.getBoundingClientRect()
                      const clickX = (e.clientX - bounds.left) / bounds.width
                      const clickY = (e.clientY - bounds.top) / bounds.height
                      for (let i = 10; i >= 1; i--) {
                        const l = mvLayers.find((layer) => layer.index === i)
                        if (l && l.enabled && l.inputId) {
                          const r = l.rect
                          if (clickX >= r.x && clickX <= r.x + r.width && clickY >= r.y && clickY <= r.y + r.height) {
                            setSelectedMvLayerIndex(i)
                            break
                          }
                        }
                      }
                    }}
                  >
                    <div
                      className="vmix-mv-preview-frame"
                      ref={previewFrameRef}
                      style={{
                        width: 640,
                        height: 360,
                        transform: `scale(${mvZoom})`,
                        transformOrigin: 'center center'
                      }}
                    >
                      <canvas
                        ref={previewCanvasRef}
                        width={640}
                        height={360}
                        style={{ width: '100%', height: '100%', display: 'block', objectFit: 'contain' }}
                      />
                      {/* Interactive Bounding Box for Selected Layer */}
                      {selectedMvLayer.enabled && selectedMvLayer.inputId && (
                        <div
                          className="vmix-input-preview__box"
                          style={{
                            position: 'absolute',
                            left: `${selectedMvLayer.rect.x * 100}%`,
                            top: `${selectedMvLayer.rect.y * 100}%`,
                            width: `${selectedMvLayer.rect.width * 100}%`,
                            height: `${selectedMvLayer.rect.height * 100}%`
                          }}
                          title={`Drag to position MultiView Layer ${selectedMvLayerIndex}`}
                          onPointerDown={beginDrag('move')}
                          onPointerMove={moveDrag}
                          onPointerUp={endDrag}
                          onPointerCancel={endDrag}
                        >
                          <div className="vmix-input-preview__crosshair" />
                          <div
                            style={{
                              position: 'absolute',
                              top: 3,
                              left: 4,
                              background: '#0284c7',
                              color: '#ffffff',
                              fontSize: 10,
                              fontWeight: 700,
                              padding: '1px 5px',
                              borderRadius: 2,
                              pointerEvents: 'none',
                              userSelect: 'none',
                              boxShadow: '0 1px 3px rgba(0,0,0,0.4)'
                            }}
                          >
                            Layer {selectedMvLayerIndex}
                          </div>
                          {(['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'] as const).map((handle) => (
                            <span
                              key={handle}
                              className={`vmix-input-preview__handle vmix-input-preview__handle--${handle}`}
                              title={`Resize ${handle.toUpperCase()}`}
                              onPointerDown={beginDrag('resize', handle)}
                              onPointerMove={moveDrag}
                              onPointerUp={endDrag}
                              onPointerCancel={endDrag}
                            />
                          ))}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Far Right: Vertical Zoom Slider Strip */}
                  <div className="vmix-mv-slider-strip">
                    <button
                      type="button"
                      className="vmix-mv-slider-toggle-btn"
                      onClick={() => setMvZoom((prev) => (prev > 1.05 ? 1.0 : 1.5))}
                      title="Toggle Fit / Zoom"
                    >
                      <svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
                        <rect x="1.5" y="1.5" width="13" height="13" rx="1" />
                        <rect x="5" y="5" width="6" height="6" fill="currentColor" />
                      </svg>
                    </button>
                    <div
                      className="vmix-mv-slider-track-wrap"
                      ref={sliderTrackRef}
                      onPointerDown={handleTrackPointerDown}
                      title={`Zoom: ${Math.round(mvZoom * 100)}% (Drag up/down to zoom)`}
                    >
                      <div className="vmix-mv-slider-track-line" />
                      <div className="vmix-mv-slider-ticks">
                        {Array.from({ length: 9 }).map((_, i) => (
                          <div key={i} className="vmix-mv-slider-tick" />
                        ))}
                      </div>
                      <div
                        className="vmix-mv-slider-thumb"
                        style={{
                          top: `${Math.max(6, Math.min(94, (1 - (mvZoom - 0.5) / 2.0) * 100))}%`
                        }}
                      />
                    </div>
                  </div>
                </div>
              </div>
            )}

            {activeCategoryId === 'bible' && (
              <>
                <div style={{ display: 'flex', gap: 6, marginBottom: 12, borderBottom: '1px solid #334155', paddingBottom: 8 }}>
                  <button
                    type="button"
                    className={`vmix-tab-btn ${bibleSubMode === 'manual' ? 'is-active' : ''}`}
                    onClick={() => setBibleSubMode('manual')}
                  >
                    📖 Manual Bible Navigator
                  </button>
                  <button
                    type="button"
                    className={`vmix-tab-btn ${bibleSubMode === 'ai' ? 'is-active' : ''}`}
                    onClick={() => setBibleSubMode('ai')}
                  >
                    ✨ AI Scripture Assistant & Topics
                  </button>
                </div>

                {bibleSubMode === 'manual' ? (
                  <>
                    <div className="vmix-form-group">
                      <label>Quick Reference Search / Voice Transcript</label>
                      <div style={{ display: 'flex', gap: 6 }}>
                        <input
                          type="text"
                          value={bibleSearchQuery}
                          onChange={(e) => setBibleSearchQuery(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault()
                              if (!bibleSearchQuery.trim()) return
                              const detected = detectBibleVerses(bibleSearchQuery)
                              if (detected.length > 0 && detected[0]) {
                                const d = detected[0]
                                setBibleBook(d.book)
                                setBibleChapter(d.chapter)
                                setBibleVerse(d.verse)
                                setName(`Bible — ${d.book} ${d.chapter}:${d.verse} (${bibleTranslation})`)
                              } else {
                                const parsed = parseReference(bibleSearchQuery)
                                if (parsed) {
                                  setBibleBook(parsed.book)
                                  setBibleChapter(parsed.chapter)
                                  setBibleVerse(parsed.verse)
                                  setName(`Bible — ${parsed.book} ${parsed.chapter}:${parsed.verse} (${bibleTranslation})`)
                                }
                              }
                            }
                          }}
                          placeholder="e.g. John 3:16, Romans 8:28, or spoken text..."
                        />
                        <button
                          type="button"
                          className="vmix-preset-btn"
                          style={{ padding: '0 12px', whiteSpace: 'nowrap' }}
                          onClick={() => {
                            if (!bibleSearchQuery.trim()) return
                            const detected = detectBibleVerses(bibleSearchQuery)
                            if (detected.length > 0 && detected[0]) {
                              const d = detected[0]
                              setBibleBook(d.book)
                              setBibleChapter(d.chapter)
                              setBibleVerse(d.verse)
                              setName(`Bible — ${d.book} ${d.chapter}:${d.verse} (${bibleTranslation})`)
                            } else {
                              const parsed = parseReference(bibleSearchQuery)
                              if (parsed) {
                                setBibleBook(parsed.book)
                                setBibleChapter(parsed.chapter)
                                setBibleVerse(parsed.verse)
                                setName(`Bible — ${parsed.book} ${parsed.chapter}:${parsed.verse} (${bibleTranslation})`)
                              }
                            }
                          }}
                        >
                          Find Verse
                        </button>
                      </div>
                    </div>

                    <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr 1fr', gap: 10 }}>
                      <div className="vmix-form-group">
                        <label>Book of the Bible</label>
                        <select
                          value={bibleBook}
                          onChange={(e) => {
                            const newBook = e.target.value
                            setBibleBook(newBook)
                            const maxCh = getMaxChapters(newBook)
                            const safeCh = Math.min(bibleChapter, maxCh)
                            const maxV = getMaxVerses(newBook, safeCh)
                            const safeV = Math.min(bibleVerse, maxV)
                            setBibleChapter(safeCh)
                            setBibleVerse(safeV)
                            setName(`Bible — ${newBook} ${safeCh}:${safeV} (${bibleTranslation})`)
                          }}
                        >
                          <optgroup label="New Testament (27 Books)">
                            {BIBLE_CANON.NT.map((b) => (
                              <option key={b} value={b}>{b}</option>
                            ))}
                          </optgroup>
                          <optgroup label="Old Testament (39 Books)">
                            {BIBLE_CANON.OT.map((b) => (
                              <option key={b} value={b}>{b}</option>
                            ))}
                          </optgroup>
                        </select>
                      </div>

                      <div className="vmix-form-group">
                        <label>Chapter (1–{getMaxChapters(bibleBook)})</label>
                        <input
                          type="number"
                          min={1}
                          max={getMaxChapters(bibleBook)}
                          value={bibleChapter}
                          onChange={(e) => {
                            const val = Math.max(1, Math.min(getMaxChapters(bibleBook), Number(e.target.value) || 1))
                            setBibleChapter(val)
                            const maxV = getMaxVerses(bibleBook, val)
                            const safeV = Math.min(bibleVerse, maxV)
                            setBibleVerse(safeV)
                            setName(`Bible — ${bibleBook} ${val}:${safeV} (${bibleTranslation})`)
                          }}
                        />
                      </div>

                      <div className="vmix-form-group">
                        <label>Verse (1–{getMaxVerses(bibleBook, bibleChapter)})</label>
                        <input
                          type="number"
                          min={1}
                          max={getMaxVerses(bibleBook, bibleChapter)}
                          value={bibleVerse}
                          onChange={(e) => {
                            const val = Math.max(1, Math.min(getMaxVerses(bibleBook, bibleChapter), Number(e.target.value) || 1))
                            setBibleVerse(val)
                            setName(`Bible — ${bibleBook} ${bibleChapter}:${val} (${bibleTranslation})`)
                          }}
                        />
                      </div>
                    </div>

                    {/* Quick navigation stepper bar */}
                    <div style={{ display: 'flex', gap: 6, marginBottom: 12 }}>
                      <button
                        type="button"
                        className="vmix-preset-btn"
                        style={{ flex: 1, padding: '4px 8px', fontSize: 11 }}
                        onClick={() => {
                          const prev = getAdjacentVerse(bibleBook, bibleChapter, bibleVerse, 'prev')
                          setBibleBook(prev.book)
                          setBibleChapter(prev.chapter)
                          setBibleVerse(prev.verse)
                          setName(`Bible — ${prev.book} ${prev.chapter}:${prev.verse} (${bibleTranslation})`)
                        }}
                      >
                        ‹ Prev Verse
                      </button>
                      <button
                        type="button"
                        className="vmix-preset-btn"
                        style={{ flex: 1, padding: '4px 8px', fontSize: 11 }}
                        onClick={() => {
                          const next = getAdjacentVerse(bibleBook, bibleChapter, bibleVerse, 'next')
                          setBibleBook(next.book)
                          setBibleChapter(next.chapter)
                          setBibleVerse(next.verse)
                          setName(`Bible — ${next.book} ${next.chapter}:${next.verse} (${bibleTranslation})`)
                        }}
                      >
                        Next Verse ›
                      </button>
                      <button
                        type="button"
                        className="vmix-preset-btn"
                        style={{ flex: 1, padding: '4px 8px', fontSize: 11 }}
                        onClick={() => {
                          const prevCh = getAdjacentVerse(bibleBook, bibleChapter, 1, 'prevChapter')
                          setBibleBook(prevCh.book)
                          setBibleChapter(prevCh.chapter)
                          setBibleVerse(1)
                          setName(`Bible — ${prevCh.book} ${prevCh.chapter}:1 (${bibleTranslation})`)
                        }}
                      >
                        ‹ Prev Chapter
                      </button>
                      <button
                        type="button"
                        className="vmix-preset-btn"
                        style={{ flex: 1, padding: '4px 8px', fontSize: 11 }}
                        onClick={() => {
                          const nextCh = getAdjacentVerse(bibleBook, bibleChapter, 1, 'nextChapter')
                          setBibleBook(nextCh.book)
                          setBibleChapter(nextCh.chapter)
                          setBibleVerse(1)
                          setName(`Bible — ${nextCh.book} ${nextCh.chapter}:1 (${bibleTranslation})`)
                        }}
                      >
                        Next Chapter ›
                      </button>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="vmix-form-group">
                      <label>AI Topic / Sermon Theme Search</label>
                      <div style={{ display: 'flex', gap: 6 }}>
                        <input
                          type="text"
                          value={bibleAiPrompt}
                          onChange={(e) => setBibleAiPrompt(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault()
                              if (!bibleAiPrompt.trim()) return
                              const found = findScripturesByTopicOrPrompt(bibleAiPrompt, bibleTranslation, 8)
                              setBibleAiResults(found)
                            }
                          }}
                          placeholder="e.g. facing life storms, overcoming fear, healing, faith..."
                        />
                        <button
                          type="button"
                          className="vmix-preset-btn"
                          style={{ padding: '0 12px', whiteSpace: 'nowrap' }}
                          onClick={() => {
                            if (!bibleAiPrompt.trim()) return
                            const found = findScripturesByTopicOrPrompt(bibleAiPrompt, bibleTranslation, 8)
                            setBibleAiResults(found)
                          }}
                        >
                          Search AI
                        </button>
                      </div>
                    </div>

                    <div className="vmix-form-group">
                      <label>Sermon Theme Quick Tags</label>
                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 8 }}>
                        {THEMATIC_TOPICS.map((top) => {
                          const isSel = bibleAiTopic === top.name
                          return (
                            <button
                              key={top.id}
                              type="button"
                              className={`vmix-preset-btn ${isSel ? 'is-active' : ''}`}
                              style={{ padding: '3px 8px', fontSize: 11 }}
                              onClick={() => {
                                setBibleAiTopic(top.name)
                                setBibleAiResults(getTopicVerses(top.id, bibleTranslation))
                              }}
                            >
                              {top.icon} {top.name}
                            </button>
                          )
                        })}
                      </div>
                    </div>

                    <div className="vmix-form-group">
                      <label>Curated Theme Scriptures (Click to Select)</label>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 160, overflowY: 'auto', marginBottom: 10 }}>
                        {bibleAiResults.map((item, idx) => {
                          const isCur = bibleBook === item.book && bibleChapter === item.chapter && bibleVerse === item.verse
                          const previewSnippet = getVerseText(item.book, item.chapter, item.verse, bibleTranslation) ?? ''
                          return (
                            <button
                              key={idx}
                              type="button"
                              style={{
                                textAlign: 'left',
                                padding: '6px 10px',
                                borderRadius: 4,
                                background: isCur ? '#0284c7' : '#1e293b',
                                color: isCur ? '#ffffff' : '#cbd5e1',
                                border: isCur ? '1px solid #38bdf8' : '1px solid #334155',
                                cursor: 'pointer',
                                fontSize: 11
                              }}
                              onClick={() => {
                                setBibleBook(item.book)
                                setBibleChapter(item.chapter)
                                setBibleVerse(item.verse)
                                setName(`Bible — ${item.book} ${item.chapter}:${item.verse} (${bibleTranslation})`)
                              }}
                            >
                              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 2 }}>
                                <span style={{ fontWeight: 700, color: isCur ? '#ffffff' : '#38bdf8' }}>{item.ref}</span>
                                <span style={{ opacity: 0.7, fontSize: 10 }}>{item.theme}</span>
                              </div>
                              <div style={{ fontSize: 11, fontStyle: 'italic', opacity: 0.9, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                &ldquo;{previewSnippet}&rdquo;
                              </div>
                            </button>
                          )
                        })}
                      </div>
                    </div>
                  </>
                )}

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 10 }}>
                  <div className="vmix-form-group">
                    <label>Translation</label>
                    <select
                      value={bibleTranslation}
                      onChange={(e) => {
                        const tr = e.target.value
                        setBibleTranslation(tr)
                        setName(`Bible — ${bibleBook} ${bibleChapter}:${bibleVerse} (${tr})`)
                      }}
                    >
                      <option value="KJV">KJV (King James Version - Public Domain)</option>
                      <option value="WEB">WEB (World English Bible - Public Domain)</option>
                      <option value="NIV">NIV (Requires User API.Bible Key / License)</option>
                      <option value="ESV">ESV (Requires User API.Bible Key / License)</option>
                      <option value="NKJV">NKJV (User Custom Import / License)</option>
                    </select>
                  </div>

                  <div className="vmix-form-group">
                    <label>Display Layout</label>
                    <select
                      value={bibleDisplayMode}
                      onChange={(e) => setBibleDisplayMode(e.target.value as 'lower-third' | 'full-screen' | 'split-screen')}
                    >
                      <option value="lower-third">Lower Third Graphic (Overlay)</option>
                      <option value="full-screen">Full Screen Projection Slide</option>
                      <option value="split-screen">Split Screen / Side Panel</option>
                    </select>
                  </div>

                  <div className="vmix-form-group">
                    <label>Visual Sanctuary Theme</label>
                    <select
                      value={bibleTheme}
                      onChange={(e) => setBibleTheme(e.target.value as 'sanctuary' | 'modern-dark' | 'broadcast-blue' | 'warm-gold')}
                    >
                      <option value="sanctuary">Sanctuary Navy (#0f172a)</option>
                      <option value="modern-dark">Modern Dark (#0a0a0a)</option>
                      <option value="broadcast-blue">Broadcast Blue (#0a192f)</option>
                      <option value="warm-gold">Warm Gold (#281805)</option>
                    </select>
                  </div>
                </div>

                <div className="vmix-form-group">
                  <label style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer', fontSize: 12 }}>
                    <input
                      type="checkbox"
                      checked={bibleAutoDetect}
                      onChange={(e) => setBibleAutoDetect(e.target.checked)}
                    />
                    <span>Auto-detect Scripture from Live Preacher Audio / Speech Worklet (Offline)</span>
                  </label>
                </div>

                {/* Live Verse Text Preview Card */}
                <div
                  style={{
                    padding: 12,
                    background: '#090d14',
                    border: '1px solid #334155',
                    borderRadius: 4,
                    marginBottom: 12
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                    <span style={{ fontSize: 12, fontWeight: 700, color: '#38bdf8' }}>
                      {bibleBook} {bibleChapter}:{bibleVerse} [{bibleTranslation}]
                    </span>
                    <span style={{ fontSize: 10, color: '#94a3b8' }}>{bibleDisplayMode} · {bibleTheme}</span>
                  </div>
                  <div style={{ fontSize: 13, color: '#e2e8f0', lineHeight: 1.5, fontStyle: 'italic' }}>
                    &ldquo;{getVerseText(bibleBook, bibleChapter, bibleVerse, bibleTranslation) || 'Thy word is a lamp unto my feet, and a light unto my path. (Psalms 119:105)'}&rdquo;
                  </div>
                </div>
              </>
            )}

            {activeCategoryId === 'song' && (
              <>
                <div style={{ display: 'flex', gap: 6, marginBottom: 12, borderBottom: '1px solid #334155', paddingBottom: 8 }}>
                  <button
                    type="button"
                    className={`vmix-tab-btn ${songSubMode === 'library' ? 'is-active' : ''}`}
                    onClick={() => setSongSubMode('library')}
                  >
                    🎵 Hymn & Song Library ({BUILTIN_WORSHIP_SONGS.length} Classics)
                  </button>
                  <button
                    type="button"
                    className={`vmix-tab-btn ${songSubMode === 'ai' ? 'is-active' : ''}`}
                    onClick={() => setSongSubMode('ai')}
                  >
                    ✨ AI Worship Song Generator
                  </button>
                </div>

                {songSubMode === 'library' ? (
                  <>
                    <div className="vmix-form-group">
                      <label>Preset Hymns & Worship Songs</label>
                      <div style={{ display: 'flex', gap: 6, marginBottom: 6 }}>
                        <input
                          type="text"
                          value={songSearchFilter}
                          onChange={(e) => setSongSearchFilter(e.target.value)}
                          placeholder="Filter hymns by title, lyrics, author..."
                          style={{ fontSize: 11 }}
                        />
                      </div>
                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', maxHeight: 110, overflowY: 'auto', marginBottom: 8, padding: 4, background: '#0b101b', borderRadius: 4 }}>
                        {BUILTIN_WORSHIP_SONGS.filter((s) => {
                          if (!songSearchFilter.trim()) return true
                          const q = songSearchFilter.toLowerCase()
                          return s.title.toLowerCase().includes(q) || (s.author ?? '').toLowerCase().includes(q) || s.slides.some((sl) => sl.toLowerCase().includes(q))
                        }).map((song) => {
                          const isSel = songSelectedId === song.id
                          return (
                            <button
                              key={song.id}
                              type="button"
                              className={`vmix-preset-btn ${isSel ? 'is-active' : ''}`}
                              style={{ padding: '4px 10px', fontSize: 11 }}
                              onClick={() => {
                                setSongSelectedId(song.id)
                                setSongTitle(song.title)
                                setSongAuthor(song.author ?? '')
                                setSongLyricsText(song.slides.join('\n---\n'))
                                setName(`Song — ${song.title}`)
                              }}
                            >
                              {song.title} ({song.slides.length} slides)
                            </button>
                          )
                        })}
                      </div>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="vmix-form-group">
                      <label>AI Worship Song Generation Prompt</label>
                      <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr auto', gap: 6, marginBottom: 8 }}>
                        <input
                          type="text"
                          value={songAiTheme}
                          onChange={(e) => setSongAiTheme(e.target.value)}
                          placeholder="Theme: e.g. Holy Spirit, Grace & Cross, Morning Surrender..."
                        />
                        <select
                          value={songAiStyle}
                          onChange={(e) => setSongAiStyle(e.target.value)}
                        >
                          <option value="contemporary">Contemporary Worship</option>
                          <option value="traditional">Traditional Hymnal</option>
                          <option value="gospel">Gospel & Soul</option>
                          <option value="acoustic">Acoustic / Meditative</option>
                        </select>
                        <button
                          type="button"
                          className="vmix-preset-btn"
                          style={{ padding: '0 14px', whiteSpace: 'nowrap' }}
                          onClick={() => {
                            const generated = generateWorshipSong(songAiTheme, songAiStyle)
                            setSongTitle(generated.title)
                            setSongAuthor(generated.author ?? 'AI Worship Assistant')
                            setSongLyricsText(generated.slides.join('\n---\n'))
                            setName(`Song — ${generated.title}`)
                          }}
                        >
                          Generate Song
                        </button>
                      </div>
                    </div>
                  </>
                )}

                <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: 10 }}>
                  <div className="vmix-form-group">
                    <label>Song Title</label>
                    <input
                      type="text"
                      value={songTitle}
                      onChange={(e) => {
                        setSongTitle(e.target.value)
                        setName(`Song — ${e.target.value}`)
                      }}
                      placeholder="e.g. Amazing Grace, 10,000 Reasons..."
                    />
                  </div>

                  <div className="vmix-form-group">
                    <label>Author / Composer</label>
                    <input
                      type="text"
                      value={songAuthor}
                      onChange={(e) => setSongAuthor(e.target.value)}
                      placeholder="e.g. John Newton"
                    />
                  </div>
                </div>

                <div className="vmix-form-group">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                    <label>Lyrics Verses & Slides (Separate slides with &apos;---&apos;)</label>
                    <span style={{ fontSize: 10, color: '#10b981', fontWeight: 700 }}>
                      {songLyricsText.split(/\n---+\n|\n\n\n+/).filter((s) => s.trim()).length} Slides Detected
                    </span>
                  </div>
                  <textarea
                    rows={5}
                    value={songLyricsText}
                    onChange={(e) => setSongLyricsText(e.target.value)}
                    placeholder="Enter lyrics. Separate slide chunks using '---' line..."
                    style={{ width: '100%', resize: 'vertical' }}
                  />
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                  <div className="vmix-form-group">
                    <label>Display Presentation Layout</label>
                    <select
                      value={songDisplayMode}
                      onChange={(e) => setSongDisplayMode(e.target.value as 'lower-third' | 'full-screen' | 'split-screen')}
                    >
                      <option value="lower-third">Lower Third Graphic (Overlay)</option>
                      <option value="full-screen">Full Screen Projection Slides</option>
                      <option value="split-screen">Split Screen / Side Panel</option>
                    </select>
                  </div>

                  <div className="vmix-form-group">
                    <label>Worship Visual Theme</label>
                    <select
                      value={songTheme}
                      onChange={(e) => setSongTheme(e.target.value as 'sanctuary' | 'modern-dark' | 'broadcast-blue' | 'warm-gold')}
                    >
                      <option value="sanctuary">Sanctuary Navy (#0f172a)</option>
                      <option value="modern-dark">Modern Dark (#0a0a0a)</option>
                      <option value="broadcast-blue">Broadcast Blue (#0a192f)</option>
                      <option value="warm-gold">Warm Gold (#281805)</option>
                    </select>
                  </div>
                </div>
              </>
            )}

            {selectedKind === 'title' && activeCategoryId !== 'bible' && activeCategoryId !== 'song' && (
              <div style={{ display: 'flex', flexDirection: 'column', height: '100%', gap: 8 }}>
                {/* 12 Category Tab Strip */}
                <div
                  style={{
                    display: 'flex',
                    gap: 2,
                    overflowX: 'auto',
                    borderBottom: '1px solid #1e293b',
                    paddingBottom: 2,
                    scrollbarWidth: 'thin'
                  }}
                >
                  {GT_CATEGORIES.map((cat) => {
                    const isTabActive = gtCategory === cat
                    return (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => {
                          setGtCategory(cat)
                          const presets = getGtPresetsByCategory(cat)
                          if (presets.length > 0 && presets[0]) {
                            setSelectedGtPresetId(presets[0].id)
                          }
                        }}
                        style={{
                          background: isTabActive ? '#0284c7' : 'transparent',
                          color: isTabActive ? '#ffffff' : '#94a3b8',
                          border: 'none',
                          borderBottom: isTabActive ? '2px solid #38bdf8' : '2px solid transparent',
                          borderRadius: '4px 4px 0 0',
                          padding: '6px 10px',
                          fontSize: 11,
                          fontWeight: isTabActive ? 700 : 500,
                          cursor: 'pointer',
                          whiteSpace: 'nowrap',
                          transition: 'all 0.12s ease'
                        }}
                      >
                        {cat}
                      </button>
                    )
                  })}
                </div>

                {/* Search Bar, Browse Button & GT Title Designer Button */}
                <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                  <div style={{ position: 'relative', flex: 1 }}>
                    <input
                      type="text"
                      value={gtSearchQuery}
                      onChange={(e) => setGtSearchQuery(e.target.value)}
                      placeholder="Search title templates (e.g. Action Red, Wafer, Scoreboard)..."
                      style={{
                        width: '100%',
                        background: '#090d16',
                        border: '1px solid #334155',
                        borderRadius: 4,
                        padding: '6px 10px',
                        color: '#f8fafc',
                        fontSize: 11.5
                      }}
                    />
                    {gtSearchQuery && (
                      <button
                        type="button"
                        onClick={() => setGtSearchQuery('')}
                        style={{
                          position: 'absolute',
                          right: 8,
                          top: '50%',
                          transform: 'translateY(-50%)',
                          background: 'none',
                          border: 'none',
                          color: '#64748b',
                          cursor: 'pointer',
                          fontSize: 12
                        }}
                      >
                        ✕
                      </button>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => void browseGtTemplate()}
                    className="vmix-dialog-btn"
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 6,
                      padding: '6px 14px',
                      fontSize: 11.5,
                      fontWeight: 600,
                      background: '#1e293b',
                      color: '#f8fafc',
                      border: '1px solid #38bdf8',
                      borderRadius: 4,
                      cursor: 'pointer',
                      whiteSpace: 'nowrap'
                    }}
                    title="Browse local title file (*.gtzip, *.xaml, *.html)"
                  >
                    <IconFolder size={13} />
                    Browse
                  </button>
                  {onOpenGtDesigner && (
                    <button
                      type="button"
                      onClick={onOpenGtDesigner}
                      className="vmix-dialog-btn"
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 6,
                        padding: '6px 14px',
                        fontSize: 11.5,
                        fontWeight: 700,
                        background: 'linear-gradient(135deg, #0284c7 0%, #0369a1 100%)',
                        color: '#ffffff',
                        border: '1px solid #38bdf8',
                        borderRadius: 4,
                        cursor: 'pointer',
                        whiteSpace: 'nowrap',
                        boxShadow: '0 2px 8px rgba(2, 132, 199, 0.4)'
                      }}
                      title="Open vMix GT Title Designer to build custom animated titles, tickers, and scoreboards"
                    >
                      <IconType size={13} />
                      GT Title Designer
                    </button>
                  )}
                </div>

                {gtCustomFilePath && (
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      background: '#1e3a5f',
                      border: '1px solid #38bdf8',
                      padding: '6px 10px',
                      borderRadius: 4,
                      fontSize: 11
                    }}
                  >
                    <span style={{ color: '#bae6fd', fontWeight: 600 }}>
                      Selected File: <strong style={{ color: '#ffffff' }}>{gtCustomFilePath}</strong>
                    </span>
                    <button
                      type="button"
                      onClick={() => setGtCustomFilePath('')}
                      style={{ background: 'none', border: 'none', color: '#f87171', cursor: 'pointer', fontWeight: 700 }}
                    >
                      Clear
                    </button>
                  </div>
                )}

                {/* 3-Column Card Grid */}
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(3, 1fr)',
                    gap: 10,
                    overflowY: 'auto',
                    maxHeight: 330,
                    paddingRight: 4,
                    paddingBottom: 8
                  }}
                >
                  {(() => {
                    const presetsToFilter = gtSearchQuery.trim()
                      ? GT_TITLE_PRESETS
                      : getGtPresetsByCategory(gtCategory)
                    const q = gtSearchQuery.trim().toLowerCase()
                    const filtered = q
                      ? presetsToFilter.filter(
                          (p) =>
                            p.name.toLowerCase().includes(q) ||
                            p.headline.toLowerCase().includes(q) ||
                            p.category.toLowerCase().includes(q) ||
                            p.description.toLowerCase().includes(q)
                        )
                      : presetsToFilter

                    if (filtered.length === 0) {
                      if (gtCategory === 'Custom') {
                        return (
                          <div
                            style={{
                              gridColumn: '1 / -1',
                              textAlign: 'center',
                              padding: '36px 16px',
                              background: '#090d16',
                              border: '1px dashed #334155',
                              borderRadius: 6,
                              color: '#94a3b8'
                            }}
                          >
                            <div style={{ fontSize: 15, fontWeight: 700, color: '#f8fafc', marginBottom: 6 }}>
                              No Custom Titles Yet
                            </div>
                            <p style={{ maxWidth: 440, margin: '0 auto 16px', fontSize: 11.5, lineHeight: 1.5, color: '#94a3b8' }}>
                              Build personalized lower thirds, ticker crawls, scoreboards, and animated graphics with custom typography, fonts, colors, and images.
                            </p>
                            {onOpenGtDesigner && (
                              <button
                                type="button"
                                onClick={onOpenGtDesigner}
                                className="vmix-dialog-btn"
                                style={{
                                  padding: '7px 18px',
                                  fontSize: 12,
                                  fontWeight: 700,
                                  background: '#0284c7',
                                  color: '#ffffff',
                                  border: '1px solid #38bdf8',
                                  borderRadius: 4,
                                  cursor: 'pointer'
                                }}
                              >
                                Launch GT Title Designer
                              </button>
                            )}
                          </div>
                        )
                      }
                      return (
                        <div
                          style={{
                            gridColumn: '1 / -1',
                            textAlign: 'center',
                            padding: '40px 10px',
                            color: '#64748b',
                            fontSize: 12
                          }}
                        >
                          No templates found matching &ldquo;{gtSearchQuery}&rdquo; in this category.
                        </div>
                      )
                    }

                    return filtered.map((preset) => (
                      <GtCardThumbnail
                        key={preset.id}
                        preset={preset}
                        isSelected={selectedGtPresetId === preset.id && !gtCustomFilePath}
                        onDelete={
                          preset.category === 'Custom'
                            ? () => {
                                if (confirm(`Delete custom title "${preset.name}"?`)) {
                                  deleteCustomGtTitle(preset.id)
                                }
                              }
                            : undefined
                        }
                        onClick={() => {
                          setGtCustomFilePath('')
                          setSelectedGtPresetId(preset.id)
                          setName(preset.name)
                          setTitleText(preset.headline)
                          setTitleSubtext(preset.description)
                          setTitleColour(preset.primaryColor)
                          setTitleBackground(preset.backgroundColor)
                        }}
                        onDoubleClick={() => {
                          setGtCustomFilePath('')
                          setSelectedGtPresetId(preset.id)
                          setName(preset.name)
                          setTitleText(preset.headline)
                          setTitleSubtext(preset.description)
                          setTitleColour(preset.primaryColor)
                          setTitleBackground(preset.backgroundColor)
                          handleCreate()
                        }}
                      />
                    ))
                  })()}
                </div>

                {/* Live Preset Preview & Quick Settings Bar */}
                {(() => {
                  const currentPreset = findGtPreset(selectedGtPresetId)
                  if (!currentPreset) return null
                  return (
                    <div
                      style={{
                        background: '#090d16',
                        border: '1px solid #1e293b',
                        borderRadius: 4,
                        padding: '8px 10px',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 6
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <span style={{ fontSize: 11, fontWeight: 700, color: '#38bdf8' }}>
                          Selected: {currentPreset.name} ({currentPreset.category})
                        </span>
                        <span style={{ fontSize: 10, color: '#64748b' }}>
                          Double-click card to insert instantly
                        </span>
                      </div>
                      <div style={{ display: 'grid', gridTemplateColumns: '2fr 2fr 1fr', gap: 8 }}>
                        <input
                          type="text"
                          value={titleText}
                          onChange={(e) => setTitleText(e.target.value)}
                          placeholder="Headline / Text"
                          style={{ fontSize: 11, padding: '4px 8px' }}
                        />
                        <input
                          type="text"
                          value={titleSubtext}
                          onChange={(e) => setTitleSubtext(e.target.value)}
                          placeholder="Subtitle / Description"
                          style={{ fontSize: 11, padding: '4px 8px' }}
                        />
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          <input
                            type="color"
                            value={titleColour}
                            onChange={(e) => setTitleColour(e.target.value)}
                            style={{ width: 28, height: 24, padding: 0, cursor: 'pointer' }}
                            title="Primary Color"
                          />
                          <span style={{ fontSize: 10, color: '#94a3b8' }}>Color</span>
                        </div>
                      </div>
                    </div>
                  )
                })()}
              </div>
            )}

            {selectedKind === 'audio' && (
              <div className="vmix-form-group">
                <label>Audio Device</label>
                <select value={deviceId} onChange={(e) => setDeviceId(e.target.value)}>
                  <option value="">Default Microphone</option>
                  {microphones.map((mic) => (
                    <option key={mic.deviceId} value={mic.deviceId}>
                      {mic.label}
                    </option>
                  ))}
                </select>
              </div>
            )}

                {selectedKind === 'stream' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div className="vmix-form-group">
                  <label>Stream Protocol</label>
                  <select value={streamType} onChange={(e) => setStreamType(e.target.value as any)}>
                    <option value="srt">SRT (Secure Reliable Transport)</option>
                    <option value="rtsp">RTSP (Real Time Streaming Protocol)</option>
                    <option value="rtmp">RTMP (Real Time Messaging Protocol)</option>
                    <option value="udp">UDP Transport Stream</option>
                  </select>
                </div>

                <div className="vmix-form-group">
                  <label>Stream URL / Host</label>
                  <input
                    type="text"
                    value={streamUrl}
                    onChange={(e) => setStreamUrl(e.target.value)}
                    placeholder="srt://127.0.0.1:9000 or rtsp://192.168.1.100:554/live"
                  />
                </div>

                {streamType === 'srt' && (
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 10 }}>
                    <div className="vmix-form-group">
                      <label>SRT Mode</label>
                      <select value={srtMode} onChange={(e) => setSrtMode(e.target.value as any)}>
                        <option value="caller">Caller (Connect to remote listener)</option>
                        <option value="listener">Listener (Wait for incoming SRT)</option>
                        <option value="rendezvous">Rendezvous (Peer to peer)</option>
                      </select>
                    </div>
                    <div className="vmix-form-group">
                      <label>Port</label>
                      <input
                        type="number"
                        min={1024}
                        max={65535}
                        value={srtPort}
                        onChange={(e) => setSrtPort(Number(e.target.value))}
                      />
                    </div>
                    <div className="vmix-form-group">
                      <label>Latency (ms)</label>
                      <input
                        type="number"
                        min={20}
                        max={8000}
                        value={srtLatency}
                        onChange={(e) => setSrtLatency(Number(e.target.value))}
                      />
                    </div>
                    <div className="vmix-form-group" style={{ gridColumn: 'span 3' }}>
                      <label>Passphrase (Optional Encryption)</label>
                      <input
                        type="password"
                        value={srtPassphrase}
                        onChange={(e) => setSrtPassphrase(e.target.value)}
                        placeholder="Leave blank for unencrypted stream"
                      />
                    </div>
                  </div>
                )}

                <label style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer', marginTop: 4 }}>
                  <input
                    type="checkbox"
                    checked={streamLowLatency}
                    onChange={(e) => setStreamLowLatency(e.target.checked)}
                  />
                  <span>Low Latency Mode (Sub-second broadcast synchronization)</span>
                </label>
              </div>
            )}

            {selectedKind === 'videodelay' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div className="vmix-form-group">
                  <label>Buffer Duration (Seconds)</label>
                  <select value={delayDuration} onChange={(e) => setDelayDuration(Number(e.target.value))}>
                    <option value={5}>5 Seconds (Quick Replay)</option>
                    <option value={10}>10 Seconds (Standard Action)</option>
                    <option value={15}>15 Seconds (Long Play)</option>
                    <option value={30}>30 Seconds (Extended)</option>
                    <option value={60}>60 Seconds (Full Minute Buffer)</option>
                  </select>
                </div>

                <div className="vmix-form-group">
                  <label>Playback Speed</label>
                  <select value={delaySpeed} onChange={(e) => setDelaySpeed(Number(e.target.value))}>
                    <option value={100}>100% (Real Time)</option>
                    <option value={75}>75% Slow Motion</option>
                    <option value={50}>50% Slow Motion</option>
                    <option value={25}>25% Ultra Slow Motion</option>
                  </select>
                </div>

                <div className="vmix-form-group">
                  <label>Save Clip Length (Seconds)</label>
                  <input
                    type="number"
                    min={1}
                    max={60}
                    value={delaySaveSeconds}
                    onChange={(e) => setDelaySaveSeconds(Number(e.target.value))}
                  />
                  <span style={{ fontSize: 10, color: '#64748b', marginTop: 2 }}>
                    Pressing save or mark in/out saves a clip of this duration to the events list.
                  </span>
                </div>
              </div>
            )}

            {selectedKind === 'virtualset' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div className="vmix-form-group">
                  <label>Virtual Set Preset</label>
                  <select value={virtualSetPreset} onChange={(e) => setVirtualSetPreset(e.target.value)}>
                    <option value="Studio 1 — Newsroom">Studio 1 — Newsroom (High-tech curved screens)</option>
                    <option value="Studio 2 — Talk Show">Studio 2 — Talk Show (Warm lounge with city backdrop)</option>
                    <option value="Studio 3 — Modern Loft">Studio 3 — Modern Loft (Brick interior with monitor wall)</option>
                    <option value="Studio 4 — Tech Stage">Studio 4 — Tech Stage (Keynote presentation podium)</option>
                  </select>
                </div>

                <div className="vmix-form-group">
                  <label>Starting Camera Angle</label>
                  <div style={{ display: 'flex', gap: 8 }}>
                    {(['A', 'B', 'C', 'D'] as const).map(angle => (
                      <button
                        key={angle}
                        type="button"
                        onClick={() => setVirtualSetAngle(angle)}
                        style={{
                          flex: 1,
                          padding: '6px 12px',
                          borderRadius: 3,
                          background: virtualSetAngle === angle ? '#0284c7' : '#1e293b',
                          border: virtualSetAngle === angle ? '1px solid #38bdf8' : '1px solid #334155',
                          color: virtualSetAngle === angle ? '#fff' : '#94a3b8',
                          fontWeight: 700,
                          cursor: 'pointer'
                        }}
                      >
                        Angle {angle} {angle === 'A' ? '(Wide)' : angle === 'B' ? '(Medium)' : angle === 'C' ? '(Close)' : '(Screen)'}
                      </button>
                    ))}
                  </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                  <div className="vmix-form-group">
                    <label>Talent Input (Chroma Key)</label>
                    <select value={virtualSetTalentInput} onChange={(e) => setVirtualSetTalentInput(e.target.value)}>
                      <option value="">None</option>
                      {state.inputs.map(i => (
                        <option key={i.id} value={i.id}>{i.name}</option>
                      ))}
                    </select>
                  </div>
                  <div className="vmix-form-group">
                    <label>Screen / Graphic Input</label>
                    <select value={virtualSetScreenInput} onChange={(e) => setVirtualSetScreenInput(e.target.value)}>
                      <option value="">None</option>
                      {state.inputs.map(i => (
                        <option key={i.id} value={i.id}>{i.name}</option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>
            )}

            {selectedKind === 'call' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div style={{ background: '#0a0f1d', border: '1px solid #1e293b', borderRadius: 4, padding: '10px 14px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span style={{ fontWeight: 700, color: '#38bdf8' }}>Remote Guest Credentials</span>
                    <span style={{ fontSize: 10, color: '#10b981' }}>● Ready to connect</span>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 6 }}>
                    <span style={{ color: '#94a3b8', fontSize: 11 }}>Call Password:</span>
                    <span style={{ fontFamily: 'monospace', fontWeight: 800, fontSize: 13, color: '#4ade80', background: '#062817', padding: '2px 8px', borderRadius: 3, border: '1px solid #16a34a' }}>
                      {callPassword}
                    </span>
                    <button
                      type="button"
                      onClick={() => setCallPassword(Math.floor(10000000 + Math.random() * 90000000).toString())}
                      style={{ padding: '2px 8px', fontSize: 10, background: '#1e293b', border: '1px solid #334155', color: '#cbd5e1', borderRadius: 3, cursor: 'pointer' }}
                    >
                      Regenerate
                    </button>
                  </div>
                </div>

                <div className="vmix-form-group">
                  <label>Guest Name / Title</label>
                  <input
                    type="text"
                    value={callGuestName}
                    onChange={(e) => setCallGuestName(e.target.value)}
                    placeholder="e.g. John Doe (Correspondent)"
                  />
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                  <div className="vmix-form-group">
                    <label>Return Video (What Guest Sees)</label>
                    <select value={callReturnVideo} onChange={(e) => setCallReturnVideo(e.target.value)}>
                      <option value="Output 1 (Program)">Output 1 (Program Clean)</option>
                      <option value="Preview">Preview Monitor</option>
                      <option value="Output 2">Output 2</option>
                    </select>
                  </div>

                  <div className="vmix-form-group">
                    <label>Return Audio (Mix-Minus)</label>
                    <select value={callReturnAudio} onChange={(e) => setCallReturnAudio(e.target.value)}>
                      <option value="Master (Mix-Minus)">Master (Auto Mix-Minus)</option>
                      <option value="Headphones">Headphones</option>
                      <option value="Bus A">Bus A</option>
                    </select>
                  </div>
                </div>

                <div className="vmix-form-group">
                  <label>Bandwidth Preset</label>
                  <select value={callBandwidth} onChange={(e) => setCallBandwidth(e.target.value)}>
                    <option value="Medium (2.5 Mbps)">Medium / 1080p 30fps (2.5 Mbps)</option>
                    <option value="High (4.5 Mbps)">High / 1080p 60fps (4.5 Mbps)</option>
                    <option value="Low (1.2 Mbps)">Low / 720p 30fps (1.2 Mbps)</option>
                  </select>
                </div>
              </div>
            )}

            {selectedKind === 'photos' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div className="vmix-form-group">
                  <label>Photos Folder</label>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <input
                      type="text"
                      value={photosFolderPath}
                      onChange={(e) => setPhotosFolderPath(e.target.value)}
                      placeholder="C:\Photos\SlideShow"
                      style={{ flex: 1 }}
                    />
                    <button
                      type="button"
                      className="vmix-btn-browse"
                      onClick={async () => {
                        if (window.openmix?.pickDirectory) {
                          const res = await window.openmix.pickDirectory({
                            title: 'Select SlideShow Folder',
                            defaultPath: photosFolderPath || ''
                          })
                          if (res) setPhotosFolderPath(res)
                        } else {
                          const custom = window.prompt('Enter SlideShow Folder:', photosFolderPath)
                          if (custom) setPhotosFolderPath(custom)
                        }
                      }}
                    >
                      Browse...
                    </button>
                  </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                  <div className="vmix-form-group">
                    <label>Slide Interval (Seconds)</label>
                    <input
                      type="number"
                      min={1}
                      max={3600}
                      value={photosInterval}
                      onChange={(e) => setPhotosInterval(Number(e.target.value))}
                    />
                  </div>

                  <div className="vmix-form-group">
                    <label>Transition Effect</label>
                    <select value={photosTransition} onChange={(e) => setPhotosTransition(e.target.value)}>
                      <option value="fade">Fade</option>
                      <option value="cut">Cut</option>
                      <option value="zoom">Zoom</option>
                      <option value="wipe">Wipe</option>
                      <option value="slide">Slide</option>
                    </select>
                  </div>
                </div>
              </div>
            )}

            {selectedKind === 'countdown' && (
                  <div className="vmix-form-group">
                    <label>Minutes</label>
                    <input
                      type="number"
                      min={1}
                      max={120}
                      value={countdownMinutes}
                      onChange={(e) => setCountdownMinutes(Number(e.target.value))}
                    />
                  </div>
                )}
              </>
            )}
          </div>
        </div>
    </DraggableModalWindow>
  )
}

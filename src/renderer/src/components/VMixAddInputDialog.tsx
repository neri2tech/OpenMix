import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { InputDefinition, InputKind, MultiViewLayerConfig, PlaylistItem, ProjectState } from '@shared/types'
import type { DisplaySummary, MediaDeviceSummary, NdiSourceSummary } from '@shared/bridge'
import { createInput } from '@engine/project'
import type { Action } from '../state/reducer'
import { suggestInputName } from '../state/reducer'
import { getRecentInputs, addRecentInput, clearRecentInputs, type RecentInputItem } from '../state/inputHistory'
import { getInputPresets, saveInputPreset, deleteInputPreset, type InputPresetItem } from '../sources/inputPresets'
import {
  SOURCE_CATEGORIES,
  SOURCE_GROUPS,
  getCategoryById
} from '../sources/sourceRegistry'
import {
  GT_CATEGORIES,
  getGtPresetsByCategory,
  findGtPreset,
  drawCheckerboard,
  drawGtBadge
} from '../media/gtTitlePresets'
import type { GtTabCategory } from '../media/gtTitlePresets'
import { toFileUrl } from '../media/producers'
import {
  ALL_BIBLE_BOOKS,
  BUILTIN_WORSHIP_SONGS,
  getMaxChapters,
  getMaxVerses,
  getVerseText
} from '@engine/bible'
import { getMultiViewPreset } from '@engine/geometry'
import { MV_PRESETS } from './multiviewPresets'
import {
  IconFolder,
  IconSearch,
  IconClose,
  IconCheck,
  IconAlert,
  IconMic,
  IconMonitor,
  IconStar
} from './icons/UntitledIcons'
import { isFavorite, toggleFavorite, subscribeFavorites } from '../state/favorites'

export interface VMixAddInputDialogProps {
  state: ProjectState
  dispatch: React.Dispatch<Action>
  engine?: unknown
  onClose: () => void
  onOpenGtDesigner?: () => void
  initialCategory?: string
  initialKind?: InputKind
}

interface ChoiceGridOption {
  value: string
  label: string
  meta?: string
}

function ChoiceGrid({
  options,
  value,
  onChange,
  emptyLabel = 'No choices available'
}: {
  options: ChoiceGridOption[]
  value: string
  onChange: (value: string) => void
  emptyLabel?: string
}): React.JSX.Element {
  if (options.length === 0) {
    return (
      <div className="om-choice-grid om-choice-grid--empty">
        <span>{emptyLabel}</span>
      </div>
    )
  }

  return (
    <div className="om-choice-grid" role="listbox" aria-label="Available input sources">
      {options.map((option) => {
        const selected = option.value === value
        return (
          <button
            key={option.value || '__none__'}
            type="button"
            className={`om-choice-grid__item ${selected ? 'is-selected' : ''}`}
            onClick={() => onChange(option.value)}
            role="option"
            aria-selected={selected}
          >
            <span className="om-choice-grid__indicator">{selected ? '✓' : '•'}</span>
            <span className="om-choice-grid__copy">
              <strong>{option.label}</strong>
              {option.meta && <small>{option.meta}</small>}
            </span>
          </button>
        )
      })}
    </div>
  )
}

const BIBLE_TEMPLATE_OPTIONS = [
  { id: 'full-sanctuary', label: 'Sanctuary', mode: 'full-screen' as const, accent: '#fbbf24', bg: 'linear-gradient(135deg,#160d3d,#34206f 55%,#0f4c74)' },
  { id: 'full-midnight', label: 'Midnight', mode: 'full-screen' as const, accent: '#67e8f9', bg: 'linear-gradient(135deg,#07111f,#0b253b)' },
  { id: 'lower-broadcast', label: 'Broadcast bar', mode: 'lower-third' as const, accent: '#f97316', bg: 'linear-gradient(135deg,#421313,#a63827)' },
  { id: 'lower-pill', label: 'Soft pill', mode: 'lower-third' as const, accent: '#a7f3d0', bg: 'linear-gradient(135deg,#073b3a,#147d79)' },
  { id: 'split-live', label: 'Live split', mode: 'split-screen' as const, accent: '#38bdf8', bg: 'linear-gradient(135deg,#111827,#1e3a5f)' },
  { id: 'split-editorial', label: 'Editorial split', mode: 'split-screen' as const, accent: '#f0abfc', bg: 'linear-gradient(135deg,#3b0764,#701a75)' }
] as const

export function VMixAddInputDialog({
  state,
  dispatch,
  onClose,
  onOpenGtDesigner,
  initialCategory,
  initialKind
}: VMixAddInputDialogProps): React.JSX.Element {
  // ---------------------------------------------------------------- Navigation State
  const defaultCategory = initialCategory || (initialKind === 'camera' ? 'camera' : 'video')
  const [activeCategoryId, setActiveCategoryId] = useState<string>(defaultCategory)
  const [searchQuery, setSearchQuery] = useState('')
  const [name, setName] = useState('')
  const [, setFavTick] = useState(0)

  useEffect(() => {
    if (initialCategory) {
      setActiveCategoryId(initialCategory)
    }
  }, [initialCategory])

  useEffect(() => {
    return subscribeFavorites(() => setFavTick((v) => v + 1))
  }, [])

  // ---------------------------------------------------------------- Hardware & System State
  const [devices, setDevices] = useState<MediaDeviceSummary[]>([])
  const [displays, setDisplays] = useState<DisplaySummary[]>([])
  const [ndiSources, setNdiSources] = useState<NdiSourceSummary[]>([])
  const [ndiRefreshing, setNdiRefreshing] = useState(false)
  const [toastMessage, setToastMessage] = useState<string | null>(null)

  // ---------------------------------------------------------------- Form State per Category
  // Camera
  const [deviceId, setDeviceId] = useState('')
  const [cameraResolution, setCameraResolution] = useState('1920x1080')
  const [cameraFrameRate, setCameraFrameRate] = useState('60p')
  const [cameraFormat, setCameraFormat] = useState('Default')
  const [cameraAudioDevice, setCameraAudioDevice] = useState('')

  // NDI / Desktop
  const [ndiSubTab, setNdiSubTab] = useState<'ndi' | 'desktop' | 'window'>('desktop')
  const [selectedNdiSource, setSelectedNdiSource] = useState('')
  const [ndiCustomIp, setNdiCustomIp] = useState('')
  const [ndiCustomPort, setNdiCustomPort] = useState(5961)
  const [ndiLowBandwidth, setNdiLowBandwidth] = useState(false)
  const [ndiAudioOnly, setNdiAudioOnly] = useState(false)
  const [selectedDesktopSourceId, setSelectedDesktopSourceId] = useState('')
  const [windowCaptureMethod, setWindowCaptureMethod] = useState<'default' | 'gdi' | 'wgc' | 'dwm'>('wgc')

  // Stream / SRT
  const [streamType, setStreamType] = useState<'rtmp' | 'rtsp' | 'srt' | 'udp' | 'tcp'>('srt')
  const [srtMode, setSrtMode] = useState<'caller' | 'listener' | 'rendezvous'>('caller')
  const [streamUrl, setStreamUrl] = useState('')
  const [srtPort, setSrtPort] = useState(9000)
  const [srtLatency, setSrtLatency] = useState(120)
  const [srtPassphrase, setSrtPassphrase] = useState('')
  const [streamLowLatency, setStreamLowLatency] = useState(true)

  // Video Delay
  const [delayInputId, setDelayInputId] = useState('')
  const [delayDuration, setDelayDuration] = useState(5)
  const [delaySpeed, setDelaySpeed] = useState(1.0)
  const [delaySaveSeconds, setDelaySaveSeconds] = useState(15)

  // Video / Audio Files
  const [filePath, setFilePath] = useState('')
  const [fileLoop, setFileLoop] = useState(true)
  const [fileAudioMute, setFileAudioMute] = useState(false)
  const [fileAudioVolume, setFileAudioVolume] = useState(100)
  const [fileAudioBus, setFileAudioBus] = useState<'M' | 'A' | 'B'>('M')

  // Image & Photos
  const [imageSizingMode, setImageSizingMode] = useState<'contain' | 'cover' | 'fill' | 'none'>('contain')
  const [photosFolderPath, setPhotosFolderPath] = useState('')
  const [photosInterval, setPhotosInterval] = useState(5)
  const [photosTransition, setPhotosTransition] = useState<'fade' | 'cut' | 'slide' | 'zoom'>('fade')

  // Virtual Set
  const [virtualSetPreset, setVirtualSetPreset] = useState('modern-studio')
  const [virtualSetAngle, setVirtualSetAngle] = useState<'A' | 'B' | 'C' | 'D'>('A')
  const [virtualSetTalentInput, setVirtualSetTalentInput] = useState('')
  const [virtualSetScreenInput, setVirtualSetScreenInput] = useState('')

  // Video Call
  const [callGuestName, setCallGuestName] = useState('Remote Guest')
  const [callPassword, setCallPassword] = useState('openmix-call-9284')
  const [callReturnVideo, setCallReturnVideo] = useState<'pgm' | 'pvw' | 'clean'>('pgm')
  const [callReturnAudio, setCallReturnAudio] = useState<'master' | 'auxA'>('master')
  const [callBandwidth, setCallBandwidth] = useState<'high' | 'standard' | 'low'>('high')

  // MultiView
  const [mvTemplate, setMvTemplate] = useState('2-box-pip')
  const [mvGap, setMvGap] = useState(12)
  const [mvMargin, setMvMargin] = useState(24)
  const [mvLayers, setMvLayers] = useState<MultiViewLayerConfig[]>([
    {
      id: 'layer-1',
      index: 1,
      enabled: true,
      inputId: null,
      rect: { x: 0, y: 0, width: 1, height: 1 },
      crop: { top: 0, bottom: 0, left: 0, right: 0 },
      opacity: 1
    },
    {
      id: 'layer-2',
      index: 2,
      enabled: true,
      inputId: null,
      rect: { x: 0.65, y: 0.65, width: 0.32, height: 0.32 },
      crop: { top: 0, bottom: 0, left: 0, right: 0 },
      opacity: 1
    }
  ])

  // Bible / Scripture
  const [bibleTranslation, setBibleTranslation] = useState('KJV')
  const [bibleBook, setBibleBook] = useState('John')
  const [bibleChapter, setBibleChapter] = useState(3)
  const [bibleVerse, setBibleVerse] = useState(16)
  const [bibleDisplayMode, setBibleDisplayMode] = useState<'lower-third' | 'full-screen' | 'split-screen'>('lower-third')
  const [bibleTheme, setBibleTheme] = useState<'sanctuary' | 'warm-gold' | 'modern-dark' | 'broadcast-blue'>('sanctuary')
  const [bibleBackgroundPreset, setBibleBackgroundPreset] = useState<'nebula' | 'midnight' | 'emerald' | 'warm-paper' | 'royal'>('nebula')
  const [bibleBackgroundImagePath, setBibleBackgroundImagePath] = useState('')
  const [bibleBackgroundColor, setBibleBackgroundColor] = useState('#1e0c4c')
  const [bibleAccentColor, setBibleAccentColor] = useState('#f59e0b')
  const [bibleTextColor, setBibleTextColor] = useState('#ffffff')
  const [bibleFontFamily, setBibleFontFamily] = useState('Segoe UI')
  const [bibleFontWeight, setBibleFontWeight] = useState(700)
  const [bibleFontSize, setBibleFontSize] = useState(0)
  const [bibleShowReference, setBibleShowReference] = useState(true)
  const [bibleShowTranslation, setBibleShowTranslation] = useState(true)
  const [bibleLowerThirdStyle, setBibleLowerThirdStyle] = useState<'scripture-card' | 'broadcast-bar' | 'pill' | 'minimal' | 'split-accent'>('scripture-card')
  const [bibleTemplateId, setBibleTemplateId] = useState('full-sanctuary')
  const [bibleSplitInputId, setBibleSplitInputId] = useState('')
  const [bibleSplitX, setBibleSplitX] = useState(58)
  const [bibleSplitY, setBibleSplitY] = useState(50)
  const [bibleSplitScale, setBibleSplitScale] = useState(100)
  const [bibleSplitCrop, setBibleSplitCrop] = useState({ top: 0, right: 0, bottom: 0, left: 0 })
  const [bibleBackgroundBytes, setBibleBackgroundBytes] = useState<number | null>(null)
  const [bibleBackgroundWarning, setBibleBackgroundWarning] = useState('')

  // Song / Worship
  const [selectedHymn, setSelectedHymn] = useState(BUILTIN_WORSHIP_SONGS[0]?.title || 'Amazing Grace')
  const [songTitle, setSongTitle] = useState(BUILTIN_WORSHIP_SONGS[0]?.title || 'Amazing Grace')
  const [songAuthor, setSongAuthor] = useState(BUILTIN_WORSHIP_SONGS[0]?.author || 'John Newton')
  const [songLyricsText, setSongLyricsText] = useState(
    BUILTIN_WORSHIP_SONGS[0]?.slides.join('\n\n---\n\n') ||
      'Amazing grace! How sweet the sound\nThat saved a wretch like me!\nI once was lost, but now am found;\nWas blind, but now I see.\n\n---\n\nThrough many dangers, toils and snares,\nI have already come;\n’Tis grace hath brought me safe thus far,\nAnd grace will lead me home.'
  )
  const [songDisplayMode, setSongDisplayMode] = useState<'lower-third' | 'full-screen' | 'split-screen'>('full-screen')
  const [songTheme, setSongTheme] = useState<'sanctuary' | 'warm-gold' | 'modern-dark' | 'broadcast-blue'>('sanctuary')

  // Playlist
  const [playlistItems, setPlaylistItems] = useState<PlaylistItem[]>([])
  const [playlistAutoAdvance, setPlaylistAutoAdvance] = useState(true)

  // Colour / Bars
  const [colour, setColour] = useState('#000000')
  const [colourPattern, setColourPattern] = useState<'solid' | 'bars' | 'grid' | 'gradient'>('solid')
  const [gradientColor2, setGradientColor2] = useState('#06b6f0')
  const [gradientType, setGradientType] = useState<'linear-h' | 'linear-v' | 'radial'>('linear-h')

  // Title / XAML
  const [selectedGtCategory, setSelectedGtCategory] = useState<string>('All')
  const [selectedGtPresetId, setSelectedGtPresetId] = useState('title-2-action-red')
  const [titleText, setTitleText] = useState('OPENMIX BROADCAST')
  const [titleSubtext, setTitleSubtext] = useState('LIVE VIDEO MIXER')
  const [titleColour, setTitleColour] = useState('#ffffff')
  const [titleBackground, setTitleBackground] = useState('#1e293b')
  const [gtOverlayNumber, setGtOverlayNumber] = useState<number | null>(1)

  // Web Browser
  const [browserUrl, setBrowserUrl] = useState('https://openmix.live')
  const [browserWidth, setBrowserWidth] = useState(1920)
  const [browserHeight, setBrowserHeight] = useState(1080)
  const [browserTransparent, setBrowserTransparent] = useState(true)

  // Audio Input (Mic)
  const [audioDeviceId, setAudioDeviceId] = useState('')
  const [audioInputGain, setAudioInputGain] = useState(0)
  const [audioInputMute, setAudioInputMute] = useState(false)
  const [audioInputChannels, setAudioInputChannels] = useState<'stereo' | 'mono-left' | 'mono-right'>('stereo')

  // Countdown
  const [countdownMode, setCountdownMode] = useState<'countdown' | 'countup' | 'time'>('countdown')
  const [countdownMinutes, setCountdownMinutes] = useState(5)
  const [countdownSeconds, setCountdownSeconds] = useState(0)
  const [countdownTitle, setCountdownTitle] = useState('BROADCAST STARTS IN')
  const [countdownOnComplete, setCountdownOnComplete] = useState<'stop' | 'loop' | 'ftb'>('stop')

  // Presets & History
  const [recentItems, setRecentItems] = useState<RecentInputItem[]>([])
  const [userPresets, setUserPresets] = useState<InputPresetItem[]>([])

  // ---------------------------------------------------------------- Preview Refs
  const cameraVideoRef = useRef<HTMLVideoElement | null>(null)
  const colourCanvasRef = useRef<HTMLCanvasElement | null>(null)
  const gtCanvasRef = useRef<HTMLCanvasElement | null>(null)
  const countdownCanvasRef = useRef<HTMLCanvasElement | null>(null)
  const mvCanvasRef = useRef<HTMLCanvasElement | null>(null)

  // ---------------------------------------------------------------- Device Discovery Effect
  useEffect(() => {
    let cancelled = false

    async function loadHardware() {
      // 1. Direct WebRTC MediaDevices enumeration for real physical cameras, microphones & USB sound cards
      try {
        if (typeof navigator !== 'undefined' && navigator.mediaDevices?.enumerateDevices) {
          let rawDevs = await navigator.mediaDevices.enumerateDevices()
          const needsPermission = rawDevs.some(
            (d) => (d.kind === 'videoinput' || d.kind === 'audioinput') && !d.label
          )
          if (needsPermission && navigator.mediaDevices.getUserMedia) {
            try {
              const probeStream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true })
              probeStream.getTracks().forEach((t) => t.stop())
              rawDevs = await navigator.mediaDevices.enumerateDevices()
            } catch {
              // Permission prompt rejected or devices busy; continue with enumerated devices
            }
          }

          if (cancelled) return

          const realMedia: MediaDeviceSummary[] = rawDevs
            .filter((d) => d.kind === 'videoinput' || d.kind === 'audioinput')
            .map((d, idx) => ({
              deviceId: d.deviceId,
              label:
                d.label ||
                (d.kind === 'videoinput'
                  ? `Integrated / USB Camera ${idx + 1}`
                  : `Microphone / Sound Card ${idx + 1}`),
              kind: d.kind as 'videoinput' | 'audioinput'
            }))

          const hasCameras = realMedia.some((d) => d.kind === 'videoinput')
          const hasMics = realMedia.some((d) => d.kind === 'audioinput')

          const fallbackDevices: MediaDeviceSummary[] = []
          if (!hasCameras) {
            fallbackDevices.push(
              { deviceId: 'default-webcam', label: 'Default Integrated Camera / Webcam', kind: 'videoinput' },
              { deviceId: 'usb-capture-card', label: 'USB HDMI Video Capture Device', kind: 'videoinput' },
              { deviceId: 'virtual-cam', label: 'OpenMix Virtual Camera / Test Bars', kind: 'videoinput' }
            )
          }
          if (!hasMics) {
            fallbackDevices.push(
              { deviceId: 'default-audio', label: 'Default Audio Input / Microphone', kind: 'audioinput' },
              { deviceId: 'usb-soundcard', label: 'External USB Sound Card / Audio Interface', kind: 'audioinput' },
              { deviceId: 'line-in', label: 'Line In / Stereo Mix (Internal Sound Card)', kind: 'audioinput' }
            )
          }

          const combined = [...realMedia, ...fallbackDevices]
          setDevices(combined)

          const firstCam = combined.find((d) => d.kind === 'videoinput')
          if (firstCam && !deviceId) setDeviceId(firstCam.deviceId)
          const firstMic = combined.find((d) => d.kind === 'audioinput')
          if (firstMic && !audioDeviceId) setAudioDeviceId(firstMic.deviceId)
        }
      } catch (err) {
        console.warn('[AddInput] Failed to enumerate media devices:', err)
      }

      // 2. Main Process Display & Screen Capture discovery
      try {
        if (typeof window !== 'undefined' && window.openmix?.listDevices) {
          const listing = await window.openmix.listDevices()
          if (!cancelled && listing.screens && listing.screens.length > 0) {
            setDisplays(listing.screens)
            if (!selectedDesktopSourceId) {
              setSelectedDesktopSourceId(listing.screens[0].id)
            }
          }
        }
      } catch (err) {
        console.warn('[AddInput] Failed to list screen devices:', err)
      }

      // 3. NDI Source discovery
      try {
        if (typeof window !== 'undefined' && window.openmix?.discoverNdiSources) {
          const sources = await window.openmix.discoverNdiSources()
          if (!cancelled) {
            setNdiSources(sources)
            if (sources.length > 0 && !selectedNdiSource) {
              setSelectedNdiSource(sources[0].name)
            }
          }
        }
      } catch {
        // ignore
      }
    }

    void loadHardware()
    setRecentItems(getRecentInputs())
    setUserPresets(getInputPresets())

    // Listen for USB connection changes (plugged/unplugged mic or webcam)
    const onDeviceChange = (): void => {
      void loadHardware()
    }
    navigator.mediaDevices?.addEventListener?.('devicechange', onDeviceChange)

    return () => {
      cancelled = true
      navigator.mediaDevices?.removeEventListener?.('devicechange', onDeviceChange)
    }
  }, [])

  // ---------------------------------------------------------------- Camera Stream Hook
  useEffect(() => {
    let stream: MediaStream | null = null
    let cancelled = false

    if (activeCategoryId === 'camera' && deviceId) {
      const constraints: MediaStreamConstraints = {
        video: { deviceId: { exact: deviceId } },
        audio: false
      }
      navigator.mediaDevices
        ?.getUserMedia(constraints)
        .then((s) => {
          if (cancelled) {
            s.getTracks().forEach((t) => t.stop())
            return
          }
          stream = s
          if (cameraVideoRef.current) {
            cameraVideoRef.current.srcObject = s
          }
        })
        .catch((err) => {
          console.warn('[CameraPreview] Live feed error:', err)
        })
    }

    return () => {
      cancelled = true
      if (stream) {
        stream.getTracks().forEach((t) => t.stop())
      }
      if (cameraVideoRef.current) {
        cameraVideoRef.current.srcObject = null
      }
    }
  }, [activeCategoryId, deviceId])

  // ---------------------------------------------------------------- Colour / Bars Preview Hook
  useEffect(() => {
    if (activeCategoryId !== 'colour') return
    const canvas = colourCanvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    const w = canvas.width
    const h = canvas.height

    ctx.clearRect(0, 0, w, h)

    if (colourPattern === 'solid') {
      ctx.fillStyle = colour || '#000000'
      ctx.fillRect(0, 0, w, h)
    } else if (colourPattern === 'bars') {
      const bars = ['#c0c0c0', '#c0c000', '#00c0c0', '#00c000', '#c000c0', '#c00000', '#0000c0']
      const barW = w / bars.length
      bars.forEach((c, i) => {
        ctx.fillStyle = c
        ctx.fillRect(i * barW, 0, barW, h * 0.75)
      })
      // Lower test signals
      const lower = ['#0000c0', '#131313', '#c000c0', '#131313', '#00c0c0', '#131313', '#c0c0c0']
      lower.forEach((c, i) => {
        ctx.fillStyle = c
        ctx.fillRect(i * barW, h * 0.75, barW, h * 0.25)
      })
    } else if (colourPattern === 'grid') {
      ctx.fillStyle = '#0f172a'
      ctx.fillRect(0, 0, w, h)
      ctx.strokeStyle = '#334155'
      ctx.lineWidth = 1
      for (let x = 0; x <= w; x += 32) {
        ctx.beginPath()
        ctx.moveTo(x, 0)
        ctx.lineTo(x, h)
        ctx.stroke()
      }
      for (let y = 0; y <= h; y += 32) {
        ctx.beginPath()
        ctx.moveTo(0, y)
        ctx.lineTo(w, y)
        ctx.stroke()
      }
      ctx.strokeStyle = '#06b6f0'
      ctx.lineWidth = 2
      ctx.strokeRect(w * 0.1, h * 0.1, w * 0.8, h * 0.8)
    } else if (colourPattern === 'gradient') {
      let grad: CanvasGradient
      if (gradientType === 'linear-h') {
        grad = ctx.createLinearGradient(0, 0, w, 0)
      } else if (gradientType === 'linear-v') {
        grad = ctx.createLinearGradient(0, 0, 0, h)
      } else {
        grad = ctx.createRadialGradient(w / 2, h / 2, 10, w / 2, h / 2, w / 2)
      }
      grad.addColorStop(0, colour || '#000000')
      grad.addColorStop(1, gradientColor2 || '#06b6f0')
      ctx.fillStyle = grad
      ctx.fillRect(0, 0, w, h)
    }
  }, [activeCategoryId, colour, colourPattern, gradientColor2, gradientType])

  // ---------------------------------------------------------------- Title Preview Hook
  useEffect(() => {
    if (activeCategoryId !== 'title') return
    const canvas = gtCanvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    const w = canvas.width
    const h = canvas.height

    ctx.clearRect(0, 0, w, h)
    drawCheckerboard(ctx, w, h, 8)

    const preset = findGtPreset(selectedGtPresetId)
    if (preset) {
      preset.draw(ctx, w, h, 0, {
        headline: titleText || preset.headline,
        description: titleSubtext || preset.description,
        primaryColor: titleColour || preset.primaryColor,
        backgroundColor: titleBackground || preset.backgroundColor
      })
      drawGtBadge(ctx, 16, 16, 11)
    } else {
      ctx.fillStyle = titleBackground || '#1e293b'
      ctx.fillRect(20, h - 70, w - 40, 50)
      ctx.fillStyle = titleColour || '#ffffff'
      ctx.font = 'bold 18px Segoe UI, sans-serif'
      ctx.fillText(titleText || 'TITLE HEADLINE', 32, h - 45)
      ctx.font = '12px Segoe UI, sans-serif'
      ctx.fillStyle = '#94a3b8'
      ctx.fillText(titleSubtext || 'Subtitle description text', 32, h - 28)
    }
  }, [activeCategoryId, selectedGtPresetId, titleText, titleSubtext, titleColour, titleBackground])

  // ---------------------------------------------------------------- Countdown Preview Hook
  useEffect(() => {
    if (activeCategoryId !== 'countdown') return
    const canvas = countdownCanvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    const w = canvas.width
    const h = canvas.height

    ctx.fillStyle = '#0b1120'
    ctx.fillRect(0, 0, w, h)

    ctx.fillStyle = '#64748b'
    ctx.font = 'bold 13px ui-sans-serif, system-ui'
    ctx.textAlign = 'center'
    ctx.fillText(countdownTitle.toUpperCase(), w / 2, h / 2 - 24)

    const mm = String(countdownMinutes).padStart(2, '0')
    const ss = String(countdownSeconds).padStart(2, '0')
    ctx.fillStyle = '#06b6f0'
    ctx.font = 'bold 52px ui-monospace, SFMono-Regular, monospace'
    ctx.fillText(`${mm}:${ss}`, w / 2, h / 2 + 28)
  }, [activeCategoryId, countdownMinutes, countdownSeconds, countdownTitle])

  // ---------------------------------------------------------------- MultiView Preview Hook
  useEffect(() => {
    if (activeCategoryId !== 'multiview') return
    const canvas = mvCanvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    const w = canvas.width
    const h = canvas.height

    ctx.fillStyle = '#060b13'
    ctx.fillRect(0, 0, w, h)

    const rects = getMultiViewPreset(mvTemplate)
    rects.forEach((rect, idx) => {
      const rx = rect.x * w
      const ry = rect.y * h
      const rw = rect.width * w
      const rh = rect.height * h

      ctx.fillStyle = '#1e293b'
      ctx.fillRect(rx + 2, ry + 2, rw - 4, rh - 4)
      ctx.strokeStyle = idx === 0 ? '#06b6f0' : '#475569'
      ctx.lineWidth = 1.5
      ctx.strokeRect(rx + 2, ry + 2, rw - 4, rh - 4)

      ctx.fillStyle = '#94a3b8'
      ctx.font = 'bold 11px system-ui'
      ctx.textAlign = 'center'
      ctx.fillText(`BOX ${idx + 1}`, rx + rw / 2, ry + rh / 2 + 4)
    })
  }, [activeCategoryId, mvTemplate, mvLayers])

  // ---------------------------------------------------------------- Filtered Categories
  const filteredCategories = useMemo(() => {
    if (!searchQuery.trim()) return SOURCE_CATEGORIES
    const q = searchQuery.toLowerCase().trim()
    return SOURCE_CATEGORIES.filter(
      (c) =>
        c.label.toLowerCase().includes(q) ||
        c.description.toLowerCase().includes(q) ||
        c.group.toLowerCase().includes(q) ||
        (c.badge && c.badge.toLowerCase().includes(q))
    )
  }, [searchQuery])

  const visibleGtPresets = useMemo(
    () => getGtPresetsByCategory(selectedGtCategory as GtTabCategory),
    [selectedGtCategory]
  )

  // ---------------------------------------------------------------- Active Category Metadata
  const activeMeta = useMemo(() => getCategoryById(activeCategoryId), [activeCategoryId])

  // ---------------------------------------------------------------- Form Validation
  const validation = useMemo(() => {
    const errors: string[] = []
    const warnings: string[] = []

    if (activeCategoryId === 'bible' && bibleBackgroundBytes !== null) {
      if (bibleBackgroundBytes > 8 * 1024 * 1024) errors.push('Bible background image must be 8 MB or smaller for fast preview.')
      else if (bibleBackgroundBytes > 6 * 1024 * 1024) warnings.push('Large background image: keep it under 8 MB for smooth preview.')
    }

    switch (activeCategoryId) {
      case 'camera':
        if (!deviceId && devices.filter((d) => d.kind === 'videoinput').length === 0) {
          errors.push('No video capture device selected.')
        }
        break
      case 'video':
      case 'audio-file':
      case 'image':
        if (!filePath.trim()) errors.push('Please select a media file.')
        break
      case 'photos':
        if (!photosFolderPath) errors.push('Please choose a photos directory.')
        break
      case 'stream':
        if (!streamUrl.trim()) errors.push('Please enter a valid network stream URL or SRT address.')
        break
      case 'browser':
        if (!browserUrl.trim()) errors.push('Please enter a website URL.')
        break
      case 'audio':
        if (!audioDeviceId && devices.filter((d) => d.kind === 'audioinput').length === 0) {
          errors.push('No audio input interface selected.')
        }
        break
      case 'playlist':
        if (playlistItems.length === 0) errors.push('Playlist requires at least one media item.')
        break
      case 'videodelay':
        if (!delayInputId && state.inputs.length === 0) {
          errors.push('Video Delay requires at least one existing video input in the project.')
        }
        break
    }

    return {
      valid: errors.length === 0,
      errors,
      warnings
    }
  }, [
    activeCategoryId,
    deviceId,
    filePath,
    photosFolderPath,
    streamUrl,
    browserUrl,
    audioDeviceId,
    playlistItems,
    delayInputId,
    state.inputs.length,
    bibleBackgroundBytes
  ])

  // ---------------------------------------------------------------- Add Input Handler
  const handleAddInput = useCallback(() => {
    if (!validation.valid) return

    const source: InputDefinition['source'] = {}
    let effectiveKind: InputKind = activeMeta.defaultKind

    switch (activeCategoryId) {
      case 'camera':
        effectiveKind = 'camera'
        source.deviceId = deviceId || devices.find((d) => d.kind === 'videoinput')?.deviceId || 'default-webcam'
        break

      case 'ndi-desktop':
        if (ndiSubTab === 'ndi') {
          effectiveKind = 'ndi'
          const found = ndiSources.find((s) => s.name === selectedNdiSource)
          source.ndi = {
            sourceName: selectedNdiSource || 'NDI Video Feed',
            ipAddress: found?.ip || ndiCustomIp || '127.0.0.1',
            port: found?.port || ndiCustomPort || 5961,
            bandwidth: ndiLowBandwidth ? 'lowest' : ndiAudioOnly ? 'audio-only' : 'highest',
            lowLatency: !ndiLowBandwidth,
            colorFormat: 'UYVY',
            lowBandwidth: ndiLowBandwidth,
            audioOnly: ndiAudioOnly
          }
        } else {
          effectiveKind = 'screen'
          source.displaySourceId = selectedDesktopSourceId || undefined
          source.captureMethod = windowCaptureMethod
        }
        break

      case 'stream':
        effectiveKind = 'stream'
        source.stream = {
          type: streamType,
          url: streamUrl.trim(),
          srtMode: srtMode,
          port: srtPort,
          latency: srtLatency,
          passphrase: srtPassphrase,
          lowLatency: streamLowLatency
        }
        break

      case 'videodelay':
        effectiveKind = 'videodelay'
        source.videoDelay = {
          durationSeconds: delayDuration,
          speed: delaySpeed,
          saveSeconds: delaySaveSeconds
        }
        break

      case 'video':
      case 'audio-file':
      case 'image':
        effectiveKind = activeCategoryId === 'image' ? 'image' : activeCategoryId === 'audio-file' ? 'audio' : 'file'
        source.filePath = filePath.trim().replace(/^["']|["']$/g, '')
        break

      case 'photos':
        effectiveKind = 'photos'
        source.photos = {
          folderPath: photosFolderPath,
          intervalSeconds: photosInterval,
          transition: photosTransition,
          photos: ['Slide_1.png', 'Slide_2.png', 'Slide_3.png']
        }
        break

      case 'virtualset':
        effectiveKind = 'virtualset'
        source.virtualSet = {
          presetId: virtualSetPreset,
          cameraAngle: virtualSetAngle,
          zoomSpeed: 'medium',
          talentInputId: virtualSetTalentInput,
          screenInputId: virtualSetScreenInput
        }
        break

      case 'call':
        effectiveKind = 'call'
        source.call = {
          callPassword,
          guestName: callGuestName,
          returnVideoSource: callReturnVideo,
          returnAudioSource: callReturnAudio,
          bandwidth: callBandwidth
        }
        break

      case 'multiview': {
        effectiveKind = 'multiview'
        const rects = getMultiViewPreset(mvTemplate)
        const computedLayers: MultiViewLayerConfig[] = rects.map((rect, idx) => ({
          id: `layer-${idx + 1}`,
          index: idx + 1,
          enabled: true,
          inputId: state.inputs[idx]?.id ?? null,
          rect: { ...rect },
          crop: { top: 0, bottom: 0, left: 0, right: 0 },
          opacity: 1
        }))
        source.colour = '#000000'
        source.multiview = {
          enabled: true,
          template: mvTemplate,
          gridRows: 2,
          gridCols: 2,
          gap: mvGap,
          margin: mvMargin,
          layers: computedLayers
        }
        break
      }

      case 'bible': {
        effectiveKind = 'title'
        const verseText =
          getVerseText(bibleBook, bibleChapter, bibleVerse, bibleTranslation) ||
          'Thy word is a lamp unto my feet, and a light unto my path. (Psalms 119:105)'
        source.scripture = {
          book: bibleBook,
          chapter: bibleChapter,
          verse: bibleVerse,
          translation: bibleTranslation,
          reference: `${bibleBook} ${bibleChapter}:${bibleVerse}`,
          verseText,
          displayMode: bibleDisplayMode,
          theme: bibleTheme,
          backgroundPreset: bibleBackgroundPreset,
          backgroundImagePath: bibleBackgroundImagePath || undefined,
          backgroundColor: bibleBackgroundColor || undefined,
          accentColor: bibleAccentColor || undefined,
          textColor: bibleTextColor || undefined,
          fontFamily: bibleFontFamily,
          fontWeight: bibleFontWeight,
          fontSize: bibleFontSize || undefined,
          showReference: bibleShowReference,
          showTranslation: bibleShowTranslation,
          lowerThirdStyle: bibleLowerThirdStyle,
          templateId: bibleTemplateId,
          splitInputId: bibleSplitInputId || undefined,
          splitInputRect: { x: bibleSplitX / 100, y: bibleSplitY / 100, width: Math.min(0.8, 0.4 * (bibleSplitScale / 100)), height: Math.min(0.9, 0.72 * (bibleSplitScale / 100)) },
          splitInputCrop: bibleSplitCrop
        }
        source.title = {
          text: verseText,
          subtext: `${bibleBook} ${bibleChapter}:${bibleVerse} [${bibleTranslation}]`,
          colour: '#ffffff',
          background:
            bibleTheme === 'sanctuary'
              ? 'rgba(15, 23, 42, 0.94)'
              : bibleTheme === 'warm-gold'
                ? 'rgba(40, 24, 5, 0.94)'
                : 'rgba(10, 10, 10, 0.96)',
          fontSize: bibleDisplayMode === 'full-screen' ? 64 : 48,
          align: bibleDisplayMode === 'full-screen' ? 'center' : 'left',
          position: bibleDisplayMode === 'full-screen' ? 'middle' : 'bottom'
        }
        break
      }

      case 'song': {
        effectiveKind = 'title'
        const slides = songLyricsText
          .split(/\n---+\n|\n\n\n+/)
          .map((s: string) => s.trim())
          .filter(Boolean)
        const validSlides = slides.length > 0 ? slides : ['Amazing grace! How sweet the sound']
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
          background: 'rgba(15, 23, 42, 0.94)',
          fontSize: songDisplayMode === 'full-screen' ? 68 : 50,
          align: 'center',
          position: songDisplayMode === 'full-screen' ? 'middle' : 'bottom'
        }
        break
      }

      case 'playlist':
        effectiveKind = 'playlist'
        source.playlistItems = playlistItems
        source.playlistIndex = 0
        source.playlistAutoAdvance = playlistAutoAdvance
        break

      case 'colour':
        effectiveKind = 'colour'
        source.colour = colour
        source.colourPattern = colourPattern === 'gradient' ? 'solid' : colourPattern
        break

      case 'title': {
        effectiveKind = 'title'
        const gtPreset = findGtPreset(selectedGtPresetId)
        source.titleTemplateId = gtPreset?.id || 'title-2-action-red'
        source.title = {
          text: titleText || gtPreset?.headline || 'OPENMIX',
          subtext: titleSubtext || gtPreset?.description || 'BROADCAST',
          colour: titleColour || gtPreset?.primaryColor || '#ffffff',
          background: titleBackground || gtPreset?.backgroundColor || '#1e293b',
          fontSize: 52,
          align: 'left',
          position: 'bottom'
        }
        break
      }

      case 'browser':
        effectiveKind = 'browser'
        source.url = browserUrl.trim() || 'https://openmix.live'
        break

      case 'audio':
        effectiveKind = 'audio'
        source.deviceId = audioDeviceId || devices.find((d) => d.kind === 'audioinput')?.deviceId || 'default-audio'
        break

      case 'countdown':
        effectiveKind = 'countdown'
        source.countdownSeconds = countdownMinutes * 60 + countdownSeconds
        break

      case 'recent':
        // handled directly in recent item list
        return
    }

    const sanitizedFilePath = filePath.trim().replace(/^["']|["']$/g, '')
    const finalName =
      name.trim() ||
      (activeCategoryId === 'camera'
        ? devices.find((d) => d.deviceId === deviceId)?.label || 'Camera Input'
        : activeCategoryId === 'audio'
          ? devices.find((d) => d.deviceId === audioDeviceId)?.label || 'Microphone / USB Sound Card'
        : activeCategoryId === 'video' || activeCategoryId === 'audio-file' || activeCategoryId === 'image'
          ? sanitizedFilePath.split(/[/\\]/).pop() || 'Media File'
          : activeCategoryId === 'multiview'
            ? `MultiView — ${mvTemplate.toUpperCase()}`
            : activeMeta.label)

    const newInput = createInput(effectiveKind, finalName, source)
    dispatch({ type: 'input/addExisting', input: newInput })
    addRecentInput({ name: finalName, kind: effectiveKind, source })

    if (activeCategoryId === 'title' && gtOverlayNumber) {
      dispatch({ type: 'overlay/setInput', channel: gtOverlayNumber, inputId: newInput.id })
    }

    onClose()
  }, [
    validation.valid,
    activeMeta,
    activeCategoryId,
    deviceId,
    devices,
    ndiSubTab,
    selectedNdiSource,
    ndiCustomIp,
    ndiCustomPort,
    ndiLowBandwidth,
    ndiAudioOnly,
    selectedDesktopSourceId,
    windowCaptureMethod,
    streamType,
    streamUrl,
    srtPort,
    srtLatency,
    srtPassphrase,
    streamLowLatency,
    delayDuration,
    delaySpeed,
    delaySaveSeconds,
    filePath,
    photosFolderPath,
    photosInterval,
    photosTransition,
    virtualSetPreset,
    virtualSetAngle,
    virtualSetTalentInput,
    virtualSetScreenInput,
    callPassword,
    callGuestName,
    callReturnVideo,
    callReturnAudio,
    callBandwidth,
    mvTemplate,
    mvGap,
    mvMargin,
    mvLayers,
    bibleBook,
    bibleChapter,
    bibleVerse,
    bibleTranslation,
    bibleDisplayMode,
    bibleTheme,
    bibleBackgroundPreset,
    bibleBackgroundImagePath,
    bibleBackgroundColor,
    bibleAccentColor,
    bibleTextColor,
    bibleFontFamily,
    bibleFontWeight,
    bibleFontSize,
    bibleShowReference,
    bibleShowTranslation,
    bibleLowerThirdStyle,
    bibleTemplateId,
    bibleSplitInputId,
    bibleSplitX,
    bibleSplitY,
    bibleSplitScale,
    bibleSplitCrop,
    bibleBackgroundBytes,
    bibleBackgroundWarning,
    songLyricsText,
    songTitle,
    songAuthor,
    songDisplayMode,
    songTheme,
    playlistItems,
    playlistAutoAdvance,
    colour,
    colourPattern,
    selectedGtPresetId,
    titleText,
    titleSubtext,
    titleColour,
    titleBackground,
    gtOverlayNumber,
    browserUrl,
    audioDeviceId,
    countdownMinutes,
    countdownSeconds,
    name,
    dispatch,
    onClose
  ])

  // ---------------------------------------------------------------- Save as Preset Handler
  const handleSavePreset = useCallback(() => {
    const presetName =
      name.trim() || `${activeMeta.label} Preset ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
    const source: InputDefinition['source'] = {
      colour,
      filePath,
      url: browserUrl,
      deviceId
    }
    const saved = saveInputPreset({
      name: presetName,
      categoryId: activeCategoryId,
      kind: activeMeta.defaultKind,
      source
    })
    setUserPresets(getInputPresets())
    setToastMessage(`Saved preset "${saved.name}"`)
    setTimeout(() => setToastMessage(null), 3000)
  }, [name, activeMeta, colour, filePath, browserUrl, deviceId, activeCategoryId])

  // ---------------------------------------------------------------- Keyboard Shortcuts
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.preventDefault()
        onClose()
      } else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey || document.activeElement?.tagName !== 'TEXTAREA')) {
        if (validation.valid) {
          e.preventDefault()
          handleAddInput()
        }
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [onClose, handleAddInput, validation.valid])

  // Floating draggable positioning
  const [winPos, setWinPos] = useState<{ x: number; y: number } | null>(() => {
    if (typeof localStorage !== 'undefined') {
      try {
        const saved = localStorage.getItem('openmix_window_add_input')
        if (saved) {
          const parsed = JSON.parse(saved)
          if (typeof parsed.x === 'number' && typeof parsed.y === 'number') {
            return { x: parsed.x, y: parsed.y }
          }
        }
      } catch {}
    }
    return null
  })

  // Center on mount if no position saved
  useEffect(() => {
    if (winPos === null && typeof window !== 'undefined') {
      const w = Math.min(1280, Math.round(window.innerWidth * 0.92))
      const h = Math.min(840, Math.round(window.innerHeight * 0.90))
      const x = Math.max(10, Math.round((window.innerWidth - w) / 2))
      const y = Math.max(10, Math.round((window.innerHeight - h) / 2))
      setWinPos({ x, y })
    }
  }, [winPos])

  const dragRef = useRef<{
    startX: number
    startY: number
    originX: number
    originY: number
    pointerId: number
  } | null>(null)

  const handleHeaderPointerDown = (e: React.PointerEvent<HTMLDivElement>): void => {
    if (e.button !== 0) return
    const target = e.target as HTMLElement
    if (target.closest('button') || target.closest('input') || target.closest('select') || target.closest('a')) {
      return
    }
    e.preventDefault()
    e.stopPropagation()
    const currentX = winPos?.x ?? Math.max(10, Math.round((window.innerWidth - 1200) / 2))
    const currentY = winPos?.y ?? Math.max(10, Math.round((window.innerHeight - 800) / 2))

    dragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      originX: currentX,
      originY: currentY,
      pointerId: e.pointerId
    }
    e.currentTarget.setPointerCapture(e.pointerId)
  }

  const handleHeaderPointerMove = (e: React.PointerEvent<HTMLDivElement>): void => {
    if (!dragRef.current || dragRef.current.pointerId !== e.pointerId) return
    const dx = e.clientX - dragRef.current.startX
    const dy = e.clientY - dragRef.current.startY
    setWinPos({
      x: dragRef.current.originX + dx,
      y: dragRef.current.originY + dy
    })
  }

  const handleHeaderPointerUp = (e: React.PointerEvent<HTMLDivElement>): void => {
    if (dragRef.current && dragRef.current.pointerId === e.pointerId) {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId)
      }
      dragRef.current = null
      if (winPos && typeof localStorage !== 'undefined') {
        try {
          localStorage.setItem('openmix_window_add_input', JSON.stringify(winPos))
        } catch {}
      }
    }
  }

  // ================================================================ RENDER
  return (
    <div className="om-modal-backdrop">
      <div
        className="om-input-select-window"
        style={{
          position: 'fixed',
          left: winPos ? `${winPos.x}px` : undefined,
          top: winPos ? `${winPos.y}px` : undefined,
          zIndex: 10001
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* ============================================================== HEADER */}
        <div
          className="om-input-header"
          onPointerDown={handleHeaderPointerDown}
          onPointerMove={handleHeaderPointerMove}
          onPointerUp={handleHeaderPointerUp}
          onPointerCancel={handleHeaderPointerUp}
          title="Drag header to move window anywhere on screen"
        >
          <div className="om-header-brand">
            <div className="om-brand-logo-mark">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
                <rect x="3" y="3" width="7" height="7" rx="2" fill="white" fillOpacity="0.9" />
                <rect x="3" y="14" width="7" height="7" rx="2" fill="white" fillOpacity="0.9" />
                <rect x="14" y="14" width="7" height="7" rx="2" fill="white" fillOpacity="0.9" />
                <path d="M14 6.5L20 10L14 13.5V6.5Z" fill="white" />
              </svg>
            </div>
            <div className="om-header-title-wrap">
              <span className="om-header-title">Add Input</span>
              <span className="om-header-subtitle">
                <span>{activeMeta.label}</span>
              </span>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <div className="om-header-search-wrap">
              <IconSearch size={14} className="om-header-search-icon" />
              <input
                type="text"
                className="om-header-search-input"
                placeholder="Search categories (e.g. Camera, NDI, Bible)..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
              {searchQuery && (
                <button
                  type="button"
                  className="om-header-search-clear"
                  onClick={() => setSearchQuery('')}
                  title="Clear search"
                >
                  ✕
                </button>
              )}
            </div>

            <button
              type="button"
              className="om-header-close-btn"
              onClick={onClose}
              title="Close (Esc)"
            >
              <IconClose size={16} />
            </button>
          </div>
        </div>

        {/* ============================================================== 3-REGION BODY */}
        <div className="om-input-body">
          {/* ------------------------------------------------------------ REGION 1: NAV */}
          <div className="om-region-nav">
            {SOURCE_GROUPS.map((group) => {
              const items = filteredCategories.filter((c) => c.group === group.id)
              if (items.length === 0) return null

              return (
                <div key={group.id} className="om-source-category-group">
                  <div className="om-nav-section-title">{group.title}</div>
                  <div className="om-source-category-grid">
                    {items.map((cat) => {
                    const IconComp = cat.icon
                    const isActive = activeCategoryId === cat.id
                    const isFav = isFavorite(`type:${cat.id}`)

                    return (
                      <div key={cat.id} className="om-nav-item-wrap">
                        <button
                          type="button"
                          className={`om-nav-item ${isActive ? 'active' : ''}`}
                          onClick={() => {
                            setActiveCategoryId(cat.id)
                            setName(suggestInputName(state, cat.defaultKind))
                          }}
                          title={cat.description}
                        >
                          <IconComp size={16} className="om-nav-icon" />
                          <span className="om-nav-copy">
                            <span className="om-nav-label">{cat.label}</span>
                            <span className="om-nav-badge">{cat.badge || 'Input'}</span>
                          </span>
                        </button>
                        <button
                          type="button"
                          className={`om-nav-fav-star ${isFav ? 'is-favorited' : ''}`}
                          onClick={(e) => {
                            e.stopPropagation()
                            toggleFavorite({
                              id: `type:${cat.id}`,
                              type: 'input-type',
                              title: cat.label,
                              refId: cat.id,
                              badge: cat.badge
                            })
                          }}
                          title={isFav ? 'Favorited to Left Panel (Click to unpin)' : 'Pin to Left Panel favorites'}
                          aria-label={`Favorite ${cat.label}`}
                        >
                          <IconStar size={13} filled={isFav} />
                        </button>
                      </div>
                    )
                    })}
                  </div>
                </div>
              )
            })}
          </div>

          {/* ------------------------------------------------------------ REGION 2: CONFIG */}
          <div className="om-region-config">
            <div className="om-config-header">
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                <div className="om-config-title">
                  {activeMeta.label}
                </div>
                <button
                  type="button"
                  className={`om-config-fav-pill ${isFavorite(`type:${activeMeta.id}`) ? 'is-favorited' : ''}`}
                  onClick={() => {
                    toggleFavorite({
                      id: `type:${activeMeta.id}`,
                      type: 'input-type',
                      title: activeMeta.label,
                      refId: activeMeta.id,
                      badge: activeMeta.badge
                    })
                  }}
                  title={
                    isFavorite(`type:${activeMeta.id}`)
                      ? 'Favorited to Left Panel (Click to unpin)'
                      : 'Pin to Left Panel favorites'
                  }
                >
                  <IconStar size={13} filled={isFavorite(`type:${activeMeta.id}`)} />
                  <span>{isFavorite(`type:${activeMeta.id}`) ? 'Favorited to Left Panel' : 'Favorite to Left Panel'}</span>
                </button>
              </div>
              <div className="om-config-desc">{activeMeta.description}</div>
            </div>

            {/* Input Name field */}
            <div className="om-form-group">
              <label className="om-form-label">
                <span>Input Display Name</span>
                <span className="om-form-label-hint">Shown on broadcast monitor & switcher strip</span>
              </label>
              <input
                type="text"
                className="om-form-input"
                placeholder={suggestInputName(state, activeMeta.defaultKind)}
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </div>

            {/* DYNAMIC CATEGORY FORMS */}
            {activeCategoryId === 'recent' && (
              <div className="om-form-group">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <label className="om-form-label">Recently Added Inputs</label>
                  {recentItems.length > 0 && (
                    <button
                      type="button"
                      className="om-btn-secondary"
                      style={{ height: 26, fontSize: 11, padding: '0 8px' }}
                      onClick={() => {
                        clearRecentInputs()
                        setRecentItems([])
                      }}
                    >
                      Clear History
                    </button>
                  )}
                </div>

                {recentItems.length === 0 ? (
                  <div
                    style={{
                      padding: 32,
                      textAlign: 'center',
                      color: '#64748b',
                      background: '#151f30',
                      borderRadius: 8,
                      border: '1px dashed #334155'
                    }}
                  >
                    No recent inputs yet. Inputs added to your switcher will appear here for 1-click reuse.
                  </div>
                ) : (
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: 8 }}>
                    {recentItems.map((item) => (
                      <div
                        key={item.id}
                        style={{
                          background: '#151f30',
                          border: '1px solid #334155',
                          borderRadius: 8,
                          padding: 10,
                          cursor: 'pointer',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between'
                        }}
                        onClick={() => {
                          const input = createInput(item.kind, item.name, item.source)
                          dispatch({ type: 'input/addExisting', input })
                          onClose()
                        }}
                      >
                        <div>
                          <div style={{ fontSize: 12, fontWeight: 600, color: '#f3f7fc' }}>{item.name}</div>
                          <div style={{ fontSize: 10, color: '#94a3b8' }}>
                            {item.kind.toUpperCase()} • {new Date(item.addedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                          </div>
                        </div>
                        <button
                          type="button"
                          className="om-btn-primary"
                          style={{ height: 26, fontSize: 11, padding: '0 10px' }}
                        >
                          Add
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                {userPresets.length > 0 && (
                  <div style={{ marginTop: 20 }}>
                    <div style={{ fontSize: 12, fontWeight: 700, color: '#f3f7fc', marginBottom: 8 }}>
                      Saved Configuration Presets
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: 8 }}>
                      {userPresets.map((preset) => (
                        <div
                          key={preset.id}
                          style={{
                            background: '#151f30',
                            border: '1px solid #334155',
                            borderRadius: 8,
                            padding: 10,
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between'
                          }}
                        >
                          <div>
                            <div style={{ fontSize: 12, fontWeight: 600, color: '#f3f7fc' }}>{preset.name}</div>
                            <div style={{ fontSize: 10, color: '#94a3b8' }}>
                              {preset.kind.toUpperCase()} • Preset
                            </div>
                          </div>
                          <div style={{ display: 'flex', gap: 6 }}>
                            <button
                              type="button"
                              className="om-btn-primary"
                              style={{ height: 26, fontSize: 11, padding: '0 10px' }}
                              onClick={() => {
                                const input = createInput(preset.kind, preset.name, preset.source)
                                dispatch({ type: 'input/addExisting', input })
                                onClose()
                              }}
                            >
                              Load
                            </button>
                            <button
                              type="button"
                              className="om-btn-secondary"
                              style={{ height: 26, fontSize: 11, padding: '0 8px', color: '#ef4444' }}
                              onClick={() => {
                                deleteInputPreset(preset.id)
                                setUserPresets(getInputPresets())
                              }}
                              title="Delete Preset"
                            >
                              ✕
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {activeCategoryId === 'camera' && (
              <>
                <div className="om-form-group">
                  <label className="om-form-label">
                    <span>Camera / Capture Device</span>
                    <span className="om-form-label-hint">DirectShow / MediaFoundation</span>
                  </label>
                  <ChoiceGrid
                    value={deviceId}
                    onChange={setDeviceId}
                    emptyLabel="No cameras detected"
                    options={devices.filter((d) => d.kind === 'videoinput').map((d) => ({
                      value: d.deviceId,
                      label: d.label || `Camera (${d.deviceId.slice(0, 8)})`,
                      meta: 'Video input'
                    }))}
                  />
                </div>

                <div className="om-form-row">
                  <div className="om-form-group">
                    <label className="om-form-label">Resolution</label>
                    <select
                      className="om-form-select"
                      value={cameraResolution}
                      onChange={(e) => setCameraResolution(e.target.value)}
                    >
                      <option value="1920x1080">1920 × 1080 (Full HD 1080p)</option>
                      <option value="1280x720">1280 × 720 (HD 720p)</option>
                      <option value="3840x2160">3840 × 2160 (Ultra HD 4K)</option>
                      <option value="854x480">854 × 480 (SD 480p)</option>
                    </select>
                  </div>

                  <div className="om-form-group">
                    <label className="om-form-label">Frame Rate</label>
                    <select
                      className="om-form-select"
                      value={cameraFrameRate}
                      onChange={(e) => setCameraFrameRate(e.target.value)}
                    >
                      <option value="60p">60.00 fps (Smooth Broadcast)</option>
                      <option value="59.94p">59.94 fps (NTSC Broadcast)</option>
                      <option value="50p">50.00 fps (PAL Broadcast)</option>
                      <option value="30p">30.00 fps (Web Streaming)</option>
                      <option value="25p">25.00 fps (Cinema / PAL)</option>
                    </select>
                  </div>
                </div>

                <div className="om-form-row">
                  <div className="om-form-group">
                    <label className="om-form-label">Video Format</label>
                    <select
                      className="om-form-select"
                      value={cameraFormat}
                      onChange={(e) => setCameraFormat(e.target.value)}
                    >
                      <option value="Default">Default (Auto-Negotiate)</option>
                      <option value="NV12">NV12 (Hardware YUV)</option>
                      <option value="YUY2">YUY2 (Uncompressed)</option>
                      <option value="MJPEG">MJPEG (Compressed USB)</option>
                    </select>
                  </div>

                  <div className="om-form-group">
                    <label className="om-form-label">Associated Audio Device</label>
                    <ChoiceGrid
                      value={cameraAudioDevice}
                      onChange={setCameraAudioDevice}
                      options={[
                        { value: '', label: 'None / Camera Microphone', meta: 'No audio link' },
                        ...devices.filter((d) => d.kind === 'audioinput').map((d) => ({
                          value: d.deviceId,
                          label: d.label || `Audio (${d.deviceId.slice(0, 8)})`,
                          meta: 'Audio input'
                        }))
                      ]}
                    />
                  </div>
                </div>
              </>
            )}

            {activeCategoryId === 'ndi-desktop' && (
              <>
                <div className="om-pill-tabs">
                  <button
                    type="button"
                    className={`om-pill-tab ${ndiSubTab === 'desktop' ? 'active' : ''}`}
                    onClick={() => setNdiSubTab('desktop')}
                  >
                    Screen Record
                  </button>
                  <button
                    type="button"
                    className={`om-pill-tab ${ndiSubTab === 'window' ? 'active' : ''}`}
                    onClick={() => setNdiSubTab('window')}
                  >
                    Application Window
                  </button>
                  <button
                    type="button"
                    className={`om-pill-tab ${ndiSubTab === 'ndi' ? 'active' : ''}`}
                    onClick={() => setNdiSubTab('ndi')}
                  >
                    NDI® Network Feed
                  </button>
                </div>

                {ndiSubTab === 'desktop' && (
                  <div className="om-form-group">
                    <label className="om-form-label">Select Monitor</label>
                    <ChoiceGrid
                      value={selectedDesktopSourceId}
                      onChange={setSelectedDesktopSourceId}
                      emptyLabel="Primary Display"
                      options={displays.filter((d) => d.kind === 'screen').map((d) => ({
                        value: d.id,
                        label: d.name,
                        meta: 'Display screen'
                      }))}
                    />
                  </div>
                )}

                {ndiSubTab === 'window' && (
                  <>
                    <div className="om-form-group">
                      <label className="om-form-label">Select Application Window</label>
                      <ChoiceGrid
                        value={selectedDesktopSourceId}
                        onChange={setSelectedDesktopSourceId}
                        emptyLabel="No open windows detected"
                        options={displays.filter((d) => d.kind === 'window').map((d) => ({
                          value: d.id,
                          label: d.name,
                          meta: 'Application window'
                        }))}
                      />
                    </div>

                    <div className="om-form-group">
                      <label className="om-form-label">Capture Method</label>
                      <select
                        className="om-form-select"
                        value={windowCaptureMethod}
                        onChange={(e) => setWindowCaptureMethod(e.target.value as any)}
                      >
                        <option value="wgc">WindowsGraphicsCapture (Modern Win 10/11 GPU)</option>
                        <option value="gdi">GDI (Standard GDI Compatibility)</option>
                        <option value="dwm">Desktop Window Manager (DWM)</option>
                      </select>
                    </div>
                  </>
                )}

                {ndiSubTab === 'ndi' && (
                  <>
                    <div className="om-form-group">
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                        <label className="om-form-label">Live NDI® Sources (LAN)</label>
                        <button
                          type="button"
                          className="om-btn om-btn-secondary"
                          disabled={ndiRefreshing}
                          onClick={() => {
                            if (!window.openmix?.discoverNdiSources) return
                            setNdiRefreshing(true)
                            void window.openmix.discoverNdiSources()
                              .then((sources) => {
                                setNdiSources(sources)
                                if (sources.length > 0) setSelectedNdiSource(sources[0]!.name)
                              })
                              .finally(() => setNdiRefreshing(false))
                          }}
                          style={{ padding: '3px 8px', fontSize: 10 }}
                        >
                          {ndiRefreshing ? 'Scanning…' : 'Refresh'}
                        </button>
                      </div>
                      <ChoiceGrid
                        value={selectedNdiSource}
                        onChange={setSelectedNdiSource}
                        emptyLabel="No live NDI sources found"
                        options={ndiSources.map((s) => ({
                          value: s.name,
                          label: s.name.includes(s.ip) || !s.ip ? s.name : `${s.name} (${s.ip})`,
                          meta: `${s.ip}${s.port ? ` · Port ${s.port}` : ''}`
                        }))}
                      />
                      <div style={{ marginTop: 4, color: '#64748b', fontSize: 10 }}>
                        Only currently broadcasting sources are listed. Use the custom IP fields below for a manually configured source.
                      </div>
                    </div>

                    <div className="om-form-row">
                      <div className="om-form-group">
                        <label className="om-form-label">Custom IP Address</label>
                        <input
                          type="text"
                          className="om-form-input"
                          placeholder="192.168.1.100"
                          value={ndiCustomIp}
                          onChange={(e) => setNdiCustomIp(e.target.value)}
                        />
                      </div>
                      <div className="om-form-group">
                        <label className="om-form-label">Port</label>
                        <input
                          type="number"
                          className="om-form-input"
                          value={ndiCustomPort}
                          onChange={(e) => setNdiCustomPort(Number(e.target.value))}
                        />
                      </div>
                    </div>

                    <div style={{ display: 'flex', gap: 16 }}>
                      <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, cursor: 'pointer' }}>
                        <input
                          type="checkbox"
                          checked={ndiLowBandwidth}
                          onChange={(e) => setNdiLowBandwidth(e.target.checked)}
                        />
                        Low Bandwidth Mode (Proxy)
                      </label>
                      <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, cursor: 'pointer' }}>
                        <input
                          type="checkbox"
                          checked={ndiAudioOnly}
                          onChange={(e) => setNdiAudioOnly(e.target.checked)}
                        />
                        Audio Only
                      </label>
                    </div>
                  </>
                )}
              </>
            )}

            {activeCategoryId === 'stream' && (
              <>
                <div className="om-form-row">
                  <div className="om-form-group">
                    <label className="om-form-label">Protocol</label>
                    <select
                      className="om-form-select"
                      value={streamType === 'srt' ? `srt-${srtMode}` : streamType}
                      onChange={(e) => {
                        const val = e.target.value
                        if (val === 'srt-caller') {
                          setStreamType('srt')
                          setSrtMode('caller')
                        } else if (val === 'srt-listener') {
                          setStreamType('srt')
                          setSrtMode('listener')
                        } else if (val === 'srt-rendezvous') {
                          setStreamType('srt')
                          setSrtMode('rendezvous')
                        } else {
                          setStreamType(val as 'rtmp' | 'rtsp' | 'udp' | 'tcp')
                        }
                      }}
                    >
                      <option value="srt-caller">SRT (Caller / Low Latency)</option>
                      <option value="srt-listener">SRT (Listener Server)</option>
                      <option value="srt-rendezvous">SRT (Rendezvous)</option>
                      <option value="rtmp">RTMP (Live Feed)</option>
                      <option value="rtsp">RTSP (IP Camera / Security)</option>
                      <option value="udp">UDP (MPEG-TS)</option>
                      <option value="tcp">TCP (MPEG-TS)</option>
                    </select>
                  </div>
                  <div className="om-form-group">
                    <label className="om-form-label">Latency Buffer (ms)</label>
                    <input
                      type="number"
                      className="om-form-input"
                      value={srtLatency}
                      onChange={(e) => setSrtLatency(Number(e.target.value))}
                    />
                  </div>
                </div>

                <div className="om-form-group">
                  <label className="om-form-label">Stream URL / Host</label>
                  <input
                    type="text"
                    className="om-form-input"
                    placeholder="srt://192.168.1.50:9000 or rtmp://live.stream/live"
                    value={streamUrl}
                    onChange={(e) => setStreamUrl(e.target.value)}
                  />
                </div>

                {streamType === 'srt' && (
                  <div className="om-form-row">
                    <div className="om-form-group">
                      <label className="om-form-label">Passphrase (Encryption)</label>
                      <input
                        type="password"
                        className="om-form-input"
                        placeholder="AES-128/256 passphrase"
                        value={srtPassphrase}
                        onChange={(e) => setSrtPassphrase(e.target.value)}
                      />
                    </div>
                    <div className="om-form-group">
                      <label className="om-form-label">Port</label>
                      <input
                        type="number"
                        className="om-form-input"
                        value={srtPort}
                        onChange={(e) => setSrtPort(Number(e.target.value))}
                      />
                    </div>
                  </div>
                )}

                <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, cursor: 'pointer', marginTop: 8 }}>
                  <input
                    type="checkbox"
                    checked={streamLowLatency}
                    onChange={(e) => setStreamLowLatency(e.target.checked)}
                  />
                  <span>Low Latency / Zero-Delay Mode</span>
                </label>
              </>
            )}

            {activeCategoryId === 'videodelay' && (
              <>
                <div className="om-form-group">
                  <label className="om-form-label">Source Input to Delay</label>
                  <ChoiceGrid
                    value={delayInputId}
                    onChange={setDelayInputId}
                    options={[
                      { value: '', label: 'Select Video Input', meta: 'No source selected' },
                      ...state.inputs.map((inp) => ({ value: inp.id, label: inp.name, meta: inp.kind }))
                    ]}
                  />
                </div>

                <div className="om-form-row">
                  <div className="om-form-group">
                    <label className="om-form-label">
                      <span>Delay Buffer (Seconds)</span>
                      <span className="om-form-label-hint">{delayDuration}s</span>
                    </label>
                    <input
                      type="range"
                      min={1}
                      max={60}
                      step={1}
                      value={delayDuration}
                      onChange={(e) => setDelayDuration(Number(e.target.value))}
                    />
                  </div>
                  <div className="om-form-group">
                    <label className="om-form-label">Playback Speed</label>
                    <select
                      className="om-form-select"
                      value={delaySpeed}
                      onChange={(e) => setDelaySpeed(Number(e.target.value))}
                    >
                      <option value={1.0}>1.0× (Real-time)</option>
                      <option value={0.75}>0.75× (Slow Motion)</option>
                      <option value={0.5}>0.5× (Half Speed)</option>
                      <option value={0.25}>0.25× (Quarter Speed)</option>
                    </select>
                  </div>
                </div>

                <div className="om-form-group">
                  <label className="om-form-label">
                    <span>Replay Clip Save Length</span>
                    <span className="om-form-label-hint">{delaySaveSeconds}s</span>
                  </label>
                  <input
                    type="range"
                    min={5}
                    max={60}
                    step={1}
                    value={delaySaveSeconds}
                    onChange={(e) => setDelaySaveSeconds(Number(e.target.value))}
                  />
                </div>

                <div
                  style={{
                    background: '#151f30',
                    border: '1px solid #202d40',
                    borderRadius: 8,
                    padding: 12,
                    fontSize: 12,
                    color: '#94a3b8'
                  }}
                >
                  <div style={{ fontWeight: 600, color: '#f3f7fc', marginBottom: 4 }}>Memory Allocation Estimate:</div>
                  <div>
                    Estimated buffer RAM:{' '}
                    <span style={{ color: '#06b6f0', fontWeight: 600 }}>
                      {((1920 * 1080 * 4 * 60 * delayDuration) / (1024 * 1024)).toFixed(0)} MB
                    </span>
                  </div>
                </div>
              </>
            )}

            {(activeCategoryId === 'video' || activeCategoryId === 'audio-file' || activeCategoryId === 'image') && (
              <>
                <div className="om-form-group">
                  <label className="om-form-label">File Path</label>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <input
                      type="text"
                      className="om-form-input"
                      style={{ flex: 1 }}
                      placeholder="C:\Media\file.mp4"
                      value={filePath}
                      onChange={(e) => setFilePath(e.target.value)}
                    />
                    <button
                      type="button"
                      className="om-file-picker-btn"
                      onClick={async () => {
                        if (typeof window !== 'undefined' && window.openmix?.pickFile) {
                          const ext =
                            activeCategoryId === 'image'
                              ? ['png', 'jpg', 'jpeg', 'webp', 'svg', 'bmp']
                              : activeCategoryId === 'audio-file'
                                ? ['mp3', 'wav', 'aac', 'flac', 'm4a', 'ogg']
                                : ['mp4', 'mkv', 'mov', 'ts', 'avi', 'webm']
                          const res = await window.openmix.pickFile({
                            title: `Select ${activeMeta.label}`,
                            filters: [{ name: activeMeta.label, extensions: ext }]
                          })
                          if (res) {
                            setFilePath(res)
                            const stem = res.split(/[/\\]/).pop() || ''
                            if (!name) setName(stem)
                          }
                        }
                      }}
                    >
                      <IconFolder size={16} /> Browse...
                    </button>
                  </div>
                </div>

                {activeCategoryId === 'video' && (
                  <div style={{ display: 'flex', gap: 18, marginTop: 6 }}>
                    <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, cursor: 'pointer' }}>
                      <input
                        type="checkbox"
                        checked={fileLoop}
                        onChange={(e) => setFileLoop(e.target.checked)}
                      />
                      Loop Video Playback
                    </label>
                    <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, cursor: 'pointer' }}>
                      <input
                        type="checkbox"
                        checked={fileAudioMute}
                        onChange={(e) => setFileAudioMute(e.target.checked)}
                      />
                      Mute Embedded Audio
                    </label>
                  </div>
                )}

                {activeCategoryId === 'audio-file' && (
                  <div className="om-form-row">
                    <div className="om-form-group">
                      <label className="om-form-label">
                        <span>Audio Volume</span>
                        <span className="om-form-label-hint">{fileAudioVolume}%</span>
                      </label>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        value={fileAudioVolume}
                        onChange={(e) => setFileAudioVolume(Number(e.target.value))}
                      />
                    </div>
                    <div className="om-form-group">
                      <label className="om-form-label">Audio Bus</label>
                      <select
                        className="om-form-select"
                        value={fileAudioBus}
                        onChange={(e) => setFileAudioBus(e.target.value as any)}
                      >
                        <option value="M">Master Bus (PGM)</option>
                        <option value="A">Auxiliary Bus A</option>
                        <option value="B">Auxiliary Bus B</option>
                      </select>
                    </div>
                  </div>
                )}

                {activeCategoryId === 'image' && (
                  <div className="om-form-group">
                    <label className="om-form-label">Sizing & Aspect Ratio Mode</label>
                    <select
                      className="om-form-select"
                      value={imageSizingMode}
                      onChange={(e) => setImageSizingMode(e.target.value as any)}
                    >
                      <option value="contain">Fit / Contain (Preserve Aspect Ratio)</option>
                      <option value="cover">Fill / Cover (Crop Edges)</option>
                      <option value="fill">Stretch to Fill 16:9 Frame</option>
                      <option value="none">Center (1:1 Native Resolution)</option>
                    </select>
                  </div>
                )}
              </>
            )}

            {activeCategoryId === 'photos' && (
              <>
                <div className="om-form-group">
                  <label className="om-form-label">Photos Directory</label>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <input
                      type="text"
                      className="om-form-input"
                      style={{ flex: 1 }}
                      placeholder="C:\Pictures\Slideshow"
                      value={photosFolderPath}
                      onChange={(e) => setPhotosFolderPath(e.target.value)}
                    />
                    <button
                      type="button"
                      className="om-file-picker-btn"
                      onClick={async () => {
                        if (typeof window !== 'undefined' && window.openmix?.pickDirectory) {
                          const dir = await window.openmix.pickDirectory({
                            title: 'Select Photos Directory',
                            defaultPath: photosFolderPath || ''
                          })
                          if (dir) {
                            setPhotosFolderPath(dir)
                            if (!name) setName('Photo SlideShow')
                          }
                        }
                      }}
                    >
                      <IconFolder size={16} /> Choose Folder...
                    </button>
                  </div>
                </div>

                <div className="om-form-row">
                  <div className="om-form-group">
                    <label className="om-form-label">
                      <span>Duration per Slide</span>
                      <span className="om-form-label-hint">{photosInterval}s</span>
                    </label>
                    <input
                      type="range"
                      min={1}
                      max={30}
                      value={photosInterval}
                      onChange={(e) => setPhotosInterval(Number(e.target.value))}
                    />
                  </div>
                  <div className="om-form-group">
                    <label className="om-form-label">Slide Transition</label>
                    <select
                      className="om-form-select"
                      value={photosTransition}
                      onChange={(e) => setPhotosTransition(e.target.value as any)}
                    >
                      <option value="fade">Fade (Dissolve)</option>
                      <option value="cut">Cut (Instant)</option>
                      <option value="slide">Slide Left</option>
                      <option value="zoom">Zoom Crossfade</option>
                    </select>
                  </div>
                </div>
              </>
            )}

            {activeCategoryId === 'virtualset' && (
              <>
                <div className="om-form-row">
                  <div className="om-form-group">
                    <label className="om-form-label">2D Studio Environment Preset</label>
                    <select
                      className="om-form-select"
                      value={virtualSetPreset}
                      onChange={(e) => setVirtualSetPreset(e.target.value)}
                    >
                      <option value="modern-studio">Modern Broadcast Studio</option>
                      <option value="news-desk">Late Night News Desk</option>
                      <option value="interview-warm">Warm Interview Lounge</option>
                      <option value="tech-cyberspace">Tech & Gaming Set</option>
                    </select>
                  </div>
                  <div className="om-form-group">
                    <label className="om-form-label">Camera Angle</label>
                    <select
                      className="om-form-select"
                      value={virtualSetAngle}
                      onChange={(e) => setVirtualSetAngle(e.target.value as 'A' | 'B' | 'C' | 'D')}
                    >
                      <option value="A">Angle A (Wide Set Master)</option>
                      <option value="B">Angle B (Medium Waist-up)</option>
                      <option value="C">Angle C (Close-up Solo)</option>
                      <option value="D">Angle D (Side Profile)</option>
                    </select>
                  </div>
                </div>

                <div className="om-form-row">
                  <div className="om-form-group">
                    <label className="om-form-label">Talent Camera (Chroma Key)</label>
                    <ChoiceGrid
                      value={virtualSetTalentInput}
                      onChange={setVirtualSetTalentInput}
                      options={[{ value: '', label: 'Select Talent Input', meta: 'No source selected' }, ...state.inputs.map((inp) => ({ value: inp.id, label: inp.name, meta: inp.kind }))]}
                    />
                  </div>
                  <div className="om-form-group">
                    <label className="om-form-label">In-Studio Screen Feed</label>
                    <ChoiceGrid
                      value={virtualSetScreenInput}
                      onChange={setVirtualSetScreenInput}
                      options={[{ value: '', label: 'Select Screen Input', meta: 'No source selected' }, ...state.inputs.map((inp) => ({ value: inp.id, label: inp.name, meta: inp.kind }))]}
                    />
                  </div>
                </div>
              </>
            )}

            {activeCategoryId === 'call' && (
              <>
                <div className="om-form-row">
                  <div className="om-form-group">
                    <label className="om-form-label">Guest Display Name</label>
                    <input
                      type="text"
                      className="om-form-input"
                      value={callGuestName}
                      onChange={(e) => setCallGuestName(e.target.value)}
                    />
                  </div>
                  <div className="om-form-group">
                    <label className="om-form-label">Call Password / Room PIN</label>
                    <input
                      type="text"
                      className="om-form-input"
                      value={callPassword}
                      onChange={(e) => setCallPassword(e.target.value)}
                    />
                  </div>
                </div>

                <div className="om-form-row">
                  <div className="om-form-group">
                    <label className="om-form-label">Return Video Feed (to Guest)</label>
                    <select
                      className="om-form-select"
                      value={callReturnVideo}
                      onChange={(e) => setCallReturnVideo(e.target.value as any)}
                    >
                      <option value="pgm">Program Output (On Air)</option>
                      <option value="pvw">Preview Monitor (PVW)</option>
                      <option value="clean">Clean Feed (No Overlays)</option>
                    </select>
                  </div>
                  <div className="om-form-group">
                    <label className="om-form-label">Return Audio Feed</label>
                    <select
                      className="om-form-select"
                      value={callReturnAudio}
                      onChange={(e) => setCallReturnAudio(e.target.value as any)}
                    >
                      <option value="master">Master Bus (Mix-Minus)</option>
                      <option value="auxA">Auxiliary Bus A</option>
                    </select>
                  </div>
                </div>

                <div className="om-form-group">
                  <label className="om-form-label">Bandwidth Profile</label>
                  <select
                    className="om-form-select"
                    value={callBandwidth}
                    onChange={(e) => setCallBandwidth(e.target.value as 'high' | 'standard' | 'low')}
                  >
                    <option value="high">High (1080p · 4 Mbps)</option>
                    <option value="standard">Standard (720p · 2 Mbps)</option>
                    <option value="low">Low (480p · 800 kbps)</option>
                  </select>
                </div>

              </>
            )}

            {activeCategoryId === 'multiview' && (
              <>
                <div className="om-form-group">
                  <label className="om-form-label">MultiView Layout Preset</label>
                  <select
                    className="om-form-select"
                    value={mvTemplate}
                    onChange={(e) => {
                      setMvTemplate(e.target.value)
                      const rects = getMultiViewPreset(e.target.value)
                      setMvLayers(
                        rects.map((r, idx) => ({
                          id: `layer-${idx + 1}`,
                          index: idx + 1,
                          enabled: true,
                          inputId: state.inputs[idx]?.id ?? null,
                          rect: { ...r },
                          crop: { top: 0, bottom: 0, left: 0, right: 0 },
                          opacity: 1
                        }))
                      )
                    }}
                  >
                    {MV_PRESETS.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="om-form-row">
                  <div className="om-form-group">
                    <label className="om-form-label">
                      <span>Border Gap</span>
                      <span className="om-form-label-hint">{mvGap}px</span>
                    </label>
                    <input
                      type="range"
                      min={0}
                      max={48}
                      value={mvGap}
                      onChange={(e) => setMvGap(Number(e.target.value))}
                    />
                  </div>
                  <div className="om-form-group">
                    <label className="om-form-label">
                      <span>Outer Margin</span>
                      <span className="om-form-label-hint">{mvMargin}px</span>
                    </label>
                    <input
                      type="range"
                      min={0}
                      max={64}
                      value={mvMargin}
                      onChange={(e) => setMvMargin(Number(e.target.value))}
                    />
                  </div>
                </div>
              </>
            )}

            {activeCategoryId === 'bible' && (
              <>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'end', marginBottom: 10 }}>
                  <div>
                    <div className="om-form-label" style={{ marginBottom: 3 }}>Presentation template</div>
                    <div style={{ color: '#64748b', fontSize: 11 }}>Choose a visual starting point, then tune it below.</div>
                  </div>
                  <span style={{ color: '#38bdf8', fontSize: 11, fontWeight: 700 }}>{bibleDisplayMode.replace('-', ' ')}</span>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 8, marginBottom: 14 }}>
                  {BIBLE_TEMPLATE_OPTIONS.map((template) => {
                    const selected = bibleTemplateId === template.id
                    return (
                      <button
                        key={template.id}
                        type="button"
                        onClick={() => {
                          setBibleTemplateId(template.id)
                          setBibleDisplayMode(template.mode)
                          if (template.mode === 'lower-third') setBibleLowerThirdStyle(template.id.includes('pill') ? 'pill' : 'broadcast-bar')
                        }}
                        style={{ background: '#111b2d', border: `1px solid ${selected ? template.accent : '#263750'}`, borderRadius: 7, padding: 6, textAlign: 'left', color: '#dbeafe', cursor: 'pointer', boxShadow: selected ? `0 0 0 1px ${template.accent}55` : 'none' }}
                      >
                        <span style={{ display: 'block', height: 48, borderRadius: 4, background: template.bg, position: 'relative', overflow: 'hidden' }}>
                          {template.mode === 'split-screen' && <span style={{ position: 'absolute', right: 5, top: 5, bottom: 5, width: '35%', background: 'rgba(255,255,255,.2)', borderRadius: 3 }} />}
                          <span style={{ position: 'absolute', left: 7, right: template.mode === 'split-screen' ? '40%' : 7, bottom: template.mode === 'lower-third' ? 7 : 'auto', top: template.mode === 'lower-third' ? 'auto' : 13, height: template.mode === 'lower-third' ? 10 : 6, background: template.accent, opacity: .9, borderRadius: 2 }} />
                          <span style={{ position: 'absolute', left: 8, bottom: template.mode === 'lower-third' ? 20 : 20, width: '45%', height: 4, background: 'rgba(255,255,255,.75)', borderRadius: 2 }} />
                        </span>
                        <span style={{ display: 'block', marginTop: 5, fontSize: 10, fontWeight: 700 }}>{template.label}</span>
                        <span style={{ display: 'block', color: '#64748b', fontSize: 9, textTransform: 'capitalize' }}>{template.mode.replace('-', ' ')}</span>
                      </button>
                    )
                  })}
                </div>

                <div className="om-form-row">
                  <div className="om-form-group">
                    <label className="om-form-label">Translation</label>
                    <select
                      className="om-form-select"
                      value={bibleTranslation}
                      onChange={(e) => setBibleTranslation(e.target.value)}
                    >
                      <option value="KJV">King James Version (KJV)</option>
                      <option value="ESV">English Standard Version (ESV)</option>
                      <option value="NIV">New International Version (NIV)</option>
                      <option value="BBE">Bible in Basic English (BBE)</option>
                      <option value="WEB">World English Bible (WEB)</option>
                    </select>
                  </div>
                  <div className="om-form-group">
                    <label className="om-form-label">Layout Mode</label>
                    <select
                      className="om-form-select"
                      value={bibleDisplayMode}
                      onChange={(e) => setBibleDisplayMode(e.target.value as 'lower-third' | 'full-screen' | 'split-screen')}
                    >
                      <option value="lower-third">Lower Third (Live Broadcast)</option>
                      <option value="full-screen">Full Screen (Sanctuary Projector)</option>
                      <option value="split-screen">Split Screen (Side Card)</option>
                    </select>
                  </div>
                </div>

                <div className="om-form-row">
                  <div className="om-form-group">
                    <label className="om-form-label">Book</label>
                    <select
                      className="om-form-select"
                      value={bibleBook}
                      onChange={(e) => {
                        setBibleBook(e.target.value)
                        setBibleChapter(1)
                        setBibleVerse(1)
                      }}
                    >
                      {ALL_BIBLE_BOOKS.map((b) => (
                        <option key={b} value={b}>
                          {b}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="om-form-group">
                    <label className="om-form-label">Chapter</label>
                    <input
                      type="number"
                      className="om-form-input"
                      min={1}
                      max={getMaxChapters(bibleBook)}
                      value={bibleChapter}
                      onChange={(e) => setBibleChapter(Number(e.target.value))}
                    />
                  </div>
                  <div className="om-form-group">
                    <label className="om-form-label">Verse</label>
                    <input
                      type="number"
                      className="om-form-input"
                      min={1}
                      max={getMaxVerses(bibleBook, bibleChapter)}
                      value={bibleVerse}
                      onChange={(e) => setBibleVerse(Number(e.target.value))}
                    />
                  </div>
                </div>

                <div className="om-form-group">
                  <label className="om-form-label">Theme Background</label>
                  <select
                    className="om-form-select"
                    value={bibleTheme}
                    onChange={(e) => setBibleTheme(e.target.value as 'sanctuary' | 'warm-gold' | 'modern-dark' | 'broadcast-blue')}
                  >
                    <option value="sanctuary">Sanctuary (Deep Navy & Cyan)</option>
                    <option value="warm-gold">Warm Gold (Majestic Gold & Amber)</option>
                    <option value="modern-dark">Modern Dark (Clean Broadcast)</option>
                    <option value="broadcast-blue">Broadcast Blue (Vibrant Accent)</option>
                  </select>
                </div>

                <div style={{ border: '1px solid #20324b', background: 'rgba(15,23,42,.55)', borderRadius: 8, padding: 10, marginTop: 10 }}>
                  <div style={{ color: '#e2e8f0', fontSize: 12, fontWeight: 800, marginBottom: 8 }}>Template customization</div>
                  <div className="om-form-row">
                    <div className="om-form-group">
                      <label className="om-form-label">Background preset</label>
                      <select className="om-form-select" value={bibleBackgroundPreset} onChange={(e) => setBibleBackgroundPreset(e.target.value as typeof bibleBackgroundPreset)}>
                        <option value="nebula">Nebula Purple</option><option value="midnight">Midnight Navy</option><option value="emerald">Emerald Sanctuary</option><option value="warm-paper">Warm Parchment</option><option value="royal">Royal Violet</option>
                      </select>
                    </div>
                    <div className="om-form-group">
                      <label className="om-form-label">Background image <span className="om-form-label-hint">max 8 MB</span></label>
                      <div style={{ display: 'flex', gap: 6 }}>
                        <input className="om-form-input" value={bibleBackgroundImagePath} onChange={(e) => { setBibleBackgroundImagePath(e.target.value); setBibleBackgroundBytes(null); setBibleBackgroundWarning('') }} placeholder="Optional image path" />
                        <button type="button" className="om-file-picker-btn" onClick={async () => {
                          const file = await window.openmix?.pickFile?.({ title: 'Choose Bible Background', filters: [{ name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'webp', 'avif'] }] })
                          if (!file) return
                          try {
                            const response = await fetch(toFileUrl(file))
                            const size = Number(response.headers.get('content-length') || 0) || (await response.blob()).size
                            setBibleBackgroundBytes(size || null)
                            if (size > 8 * 1024 * 1024) {
                              setBibleBackgroundWarning('This image is over 8 MB and cannot be used.')
                              setBibleBackgroundImagePath('')
                              return
                            }
                            setBibleBackgroundWarning(size > 6 * 1024 * 1024 ? 'Large image; keep it under 8 MB for smooth preview.' : '')
                          } catch { setBibleBackgroundBytes(null); setBibleBackgroundWarning('Size could not be read; keep the file under 8 MB.') }
                          setBibleBackgroundImagePath(file)
                        }}>Browse</button>
                      </div>
                      {(bibleBackgroundWarning || bibleBackgroundBytes) && <div style={{ color: bibleBackgroundBytes && bibleBackgroundBytes > 8 * 1024 * 1024 ? '#f87171' : '#fbbf24', fontSize: 10, marginTop: 4 }}>{bibleBackgroundWarning || `${(bibleBackgroundBytes! / 1024 / 1024).toFixed(1)} MB`}</div>}
                    </div>
                  </div>
                  <div className="om-form-row">
                    <div className="om-form-group"><label className="om-form-label">Background color</label><input type="color" value={bibleBackgroundColor} onChange={(e) => setBibleBackgroundColor(e.target.value)} /></div>
                    <div className="om-form-group"><label className="om-form-label">Accent color</label><input type="color" value={bibleAccentColor} onChange={(e) => setBibleAccentColor(e.target.value)} /></div>
                    <div className="om-form-group"><label className="om-form-label">Text color</label><input type="color" value={bibleTextColor} onChange={(e) => setBibleTextColor(e.target.value)} /></div>
                  </div>
                  <div className="om-form-row">
                    <div className="om-form-group"><label className="om-form-label">Typeface</label><select className="om-form-select" value={bibleFontFamily} onChange={(e) => setBibleFontFamily(e.target.value)}><option>Segoe UI</option><option>Arial</option><option>Inter</option><option>Georgia</option><option>system-ui</option></select></div>
                    <div className="om-form-group"><label className="om-form-label">Weight</label><select className="om-form-select" value={bibleFontWeight} onChange={(e) => setBibleFontWeight(Number(e.target.value))}><option value={600}>Semibold</option><option value={700}>Bold</option><option value={800}>Extra Bold</option></select></div>
                    <div className="om-form-group"><label className="om-form-label">Size <span className="om-form-label-hint">0 = Auto</span></label><input type="number" className="om-form-input" min={0} max={120} value={bibleFontSize} onChange={(e) => setBibleFontSize(Number(e.target.value))} /></div>
                  </div>
                  <div className="om-form-row" style={{ gap: 16 }}>
                    <label className="om-checkbox-label"><input type="checkbox" checked={bibleShowReference} onChange={(e) => setBibleShowReference(e.target.checked)} /> Show reference</label>
                    <label className="om-checkbox-label"><input type="checkbox" checked={bibleShowTranslation} onChange={(e) => setBibleShowTranslation(e.target.checked)} /> Show version</label>
                  </div>

                  {bibleDisplayMode === 'lower-third' && <div className="om-form-group"><label className="om-form-label">Lower-third footer</label><select className="om-form-select" value={bibleLowerThirdStyle} onChange={(e) => setBibleLowerThirdStyle(e.target.value as typeof bibleLowerThirdStyle)}><option value="scripture-card">Scripture Card</option><option value="broadcast-bar">Broadcast Bar</option><option value="pill">Soft Pill</option><option value="minimal">Minimal Text</option><option value="split-accent">Split Accent</option></select></div>}

                  {bibleDisplayMode === 'split-screen' && <div style={{ marginTop: 4 }}>
                    <div className="om-form-label" style={{ marginBottom: 6 }}>Split media setup</div>
                    <div className="om-form-group">
                      <label className="om-form-label">Camera / media input</label>
                      <ChoiceGrid
                        value={bibleSplitInputId}
                        onChange={setBibleSplitInputId}
                        options={[{ value: '', label: 'No input selected', meta: 'No split source' }, ...state.inputs.map((input) => ({ value: input.id, label: input.name, meta: input.kind }))]}
                      />
                    </div>
                    <div className="om-form-row">
                      <div className="om-form-group"><label className="om-form-label">Position X <span className="om-form-label-hint">{bibleSplitX}%</span></label><input type="range" min={0} max={100} value={bibleSplitX} onChange={(e) => setBibleSplitX(Number(e.target.value))} /></div>
                      <div className="om-form-group"><label className="om-form-label">Position Y <span className="om-form-label-hint">{bibleSplitY}%</span></label><input type="range" min={0} max={100} value={bibleSplitY} onChange={(e) => setBibleSplitY(Number(e.target.value))} /></div>
                      <div className="om-form-group"><label className="om-form-label">Scale <span className="om-form-label-hint">{bibleSplitScale}%</span></label><input type="range" min={50} max={180} value={bibleSplitScale} onChange={(e) => setBibleSplitScale(Number(e.target.value))} /></div>
                    </div>
                    <div className="om-form-row">
                      {(['top', 'right', 'bottom', 'left'] as const).map((edge) => <div className="om-form-group" key={edge}><label className="om-form-label">Crop {edge}</label><input type="number" className="om-form-input" min={0} max={45} value={bibleSplitCrop[edge]} onChange={(e) => setBibleSplitCrop((prev) => ({ ...prev, [edge]: Number(e.target.value) }))} /></div>)}
                    </div>
                  </div>}
                </div>
              </>
            )}

            {activeCategoryId === 'song' && (
              <>
                <div className="om-form-row">
                  <div className="om-form-group">
                    <label className="om-form-label">Built-in Hymn Library</label>
                    <select
                      className="om-form-select"
                      value={selectedHymn}
                      onChange={(e) => {
                        const h = BUILTIN_WORSHIP_SONGS.find((s) => s.title === e.target.value)
                        if (h) {
                          setSelectedHymn(h.title)
                          setSongTitle(h.title)
                          setSongAuthor(h.author ?? '')
                          setSongLyricsText(h.slides.join('\n\n---\n\n'))
                          if (!name) setName(h.title)
                        }
                      }}
                    >
                      {BUILTIN_WORSHIP_SONGS.map((h) => (
                        <option key={h.title} value={h.title}>
                          {h.title} — {h.author}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="om-form-group">
                    <label className="om-form-label">Theme</label>
                    <select
                      className="om-form-select"
                      value={songTheme}
                      onChange={(e) => setSongTheme(e.target.value as 'sanctuary' | 'warm-gold' | 'modern-dark' | 'broadcast-blue')}
                    >
                      <option value="sanctuary">Sanctuary</option>
                      <option value="warm-gold">Warm Gold</option>
                      <option value="modern-dark">Modern Dark</option>
                      <option value="broadcast-blue">Broadcast Blue</option>
                    </select>
                  </div>
                  <div className="om-form-group">
                    <label className="om-form-label">Display Mode</label>
                    <select
                      className="om-form-select"
                      value={songDisplayMode}
                      onChange={(e) => setSongDisplayMode(e.target.value as 'lower-third' | 'full-screen' | 'split-screen')}
                    >
                      <option value="full-screen">Full Screen (Sanctuary Projection)</option>
                      <option value="lower-third">Lower Third (Live Broadcast)</option>
                      <option value="split-screen">Split Screen (Side Card)</option>
                    </select>
                  </div>
                </div>

                <div className="om-form-group">
                  <label className="om-form-label">
                    <span>Lyrics (Use --- to separate slides)</span>
                    <span className="om-form-label-hint">Slide 1 previewed on right</span>
                  </label>
                  <textarea
                    className="om-form-input"
                    style={{ height: 120, padding: 10, fontFamily: 'inherit', resize: 'vertical' }}
                    value={songLyricsText}
                    onChange={(e) => setSongLyricsText(e.target.value)}
                  />
                </div>
              </>
            )}

            {activeCategoryId === 'playlist' && (
              <div className="om-form-group">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <label className="om-form-label">Playlist Clips & Media</label>
                  <button
                    type="button"
                    className="om-file-picker-btn"
                    onClick={async () => {
                      if (typeof window !== 'undefined' && window.openmix?.pickFile) {
                        const file = await window.openmix.pickFile({
                          title: 'Add Media File to Playlist',
                          filters: [{ name: 'Media Files', extensions: ['mp4', 'mkv', 'mov', 'mp3', 'wav', 'png', 'jpg'] }]
                        })
                        if (file) {
                          const fileName = file.split(/[/\\]/).pop() || 'Clip'
                          setPlaylistItems((prev) => [
                            ...prev,
                            {
                              id: `item-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                              name: fileName,
                              filePath: file
                            }
                          ])
                        }
                      }
                    }}
                  >
                    <IconFolder size={14} /> Add Clip...
                  </button>
                </div>

                <div
                  style={{
                    background: '#151f30',
                    border: '1px solid #334155',
                    borderRadius: 8,
                    maxHeight: 180,
                    overflowY: 'auto'
                  }}
                >
                  {playlistItems.length === 0 ? (
                    <div style={{ padding: 24, textAlign: 'center', color: '#64748b', fontSize: 12 }}>
                      No clips added to playlist yet. Click "Add Clip..." to select videos or music.
                    </div>
                  ) : (
                    playlistItems.map((item, idx) => (
                      <div
                        key={item.id}
                        style={{
                          padding: '8px 12px',
                          borderBottom: '1px solid #202d40',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          fontSize: 12
                        }}
                      >
                        <span style={{ color: '#f3f7fc', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                          {idx + 1}. {item.name}
                        </span>
                        <button
                          type="button"
                          style={{ background: 'transparent', border: 'none', color: '#ef4444', cursor: 'pointer' }}
                          onClick={() => setPlaylistItems((prev) => prev.filter((_, i) => i !== idx))}
                        >
                          ✕
                        </button>
                      </div>
                    ))
                  )}
                </div>

                <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, cursor: 'pointer', marginTop: 8 }}>
                  <input
                    type="checkbox"
                    checked={playlistAutoAdvance}
                    onChange={(e) => setPlaylistAutoAdvance(e.target.checked)}
                  />
                  Auto-Advance to next clip on completion
                </label>
              </div>
            )}

            {activeCategoryId === 'colour' && (
              <>
                <div className="om-form-group">
                  <label className="om-form-label">Generator Mode</label>
                  <select
                    className="om-form-select"
                    value={colourPattern}
                    onChange={(e) => setColourPattern(e.target.value as any)}
                  >
                    <option value="solid">Solid Color Matte</option>
                    <option value="bars">SMPTE Broadcast Color Bars</option>
                    <option value="grid">Alignment & Safe Area Grid</option>
                    <option value="gradient">Color Gradient (Dual-Tone)</option>
                  </select>
                </div>

                {colourPattern === 'solid' && (
                  <div className="om-form-row">
                    <div className="om-form-group">
                      <label className="om-form-label">Color Swatch</label>
                      <div style={{ display: 'flex', gap: 8 }}>
                        <input
                          type="color"
                          style={{ width: 44, height: 36, padding: 0, border: 'none', borderRadius: 6, cursor: 'pointer' }}
                          value={colour}
                          onChange={(e) => setColour(e.target.value)}
                        />
                        <input
                          type="text"
                          className="om-form-input"
                          style={{ flex: 1 }}
                          value={colour}
                          onChange={(e) => setColour(e.target.value)}
                        />
                      </div>
                    </div>
                  </div>
                )}

                {colourPattern === 'gradient' && (
                  <>
                    <div className="om-form-row">
                      <div className="om-form-group">
                        <label className="om-form-label">Start Color</label>
                        <input
                          type="color"
                          style={{ width: '100%', height: 36, padding: 0, border: 'none', borderRadius: 6, cursor: 'pointer' }}
                          value={colour}
                          onChange={(e) => setColour(e.target.value)}
                        />
                      </div>
                      <div className="om-form-group">
                        <label className="om-form-label">End Color</label>
                        <input
                          type="color"
                          style={{ width: '100%', height: 36, padding: 0, border: 'none', borderRadius: 6, cursor: 'pointer' }}
                          value={gradientColor2}
                          onChange={(e) => setGradientColor2(e.target.value)}
                        />
                      </div>
                      <div className="om-form-group">
                        <label className="om-form-label">Gradient Type</label>
                        <select
                          className="om-form-select"
                          value={gradientType}
                          onChange={(e) => setGradientType(e.target.value as any)}
                        >
                          <option value="linear-h">Linear Horizontal</option>
                          <option value="linear-v">Linear Vertical</option>
                          <option value="radial">Radial Center</option>
                        </select>
                      </div>
                    </div>
                  </>
                )}
              </>
            )}

            {activeCategoryId === 'title' && (
              <>
                <div className="om-title-category-toolbar">
                  <div className="om-title-category-grid" role="tablist" aria-label="Title groups">
                    {GT_CATEGORIES.map((cat) => (
                      <button
                        key={cat}
                        type="button"
                        className={`om-title-category-tile ${selectedGtCategory === cat ? 'is-active' : ''}`}
                        onClick={() => setSelectedGtCategory(cat)}
                        role="tab"
                        aria-selected={selectedGtCategory === cat}
                      >
                        <span className="om-title-category-dot" aria-hidden="true" />
                        <span>{cat}</span>
                      </button>
                    ))}
                  </div>
                  {onOpenGtDesigner && (
                    <button
                      type="button"
                      className="om-btn-secondary"
                      style={{ height: 28, fontSize: 11, padding: '0 10px', whiteSpace: 'nowrap' }}
                      onClick={onOpenGtDesigner}
                    >
                      GT Designer...
                    </button>
                  )}
                </div>

                <div className="om-form-row">
                  <div className="om-form-group">
                    <label className="om-form-label">Title Template</label>
                    <div className="om-title-template-grid" role="listbox" aria-label="Available title templates">
                      {visibleGtPresets.length === 0 ? (
                        <div className="om-choice-grid om-choice-grid--empty">No templates in this group</div>
                      ) : (
                        visibleGtPresets.map((preset) => {
                          const selected = selectedGtPresetId === preset.id
                          return (
                            <button
                              key={preset.id}
                              type="button"
                              className={`om-title-template-tile ${selected ? 'is-selected' : ''}`}
                              onClick={() => {
                                setSelectedGtPresetId(preset.id)
                                setTitleText(preset.headline)
                                setTitleSubtext(preset.description)
                              }}
                              role="option"
                              aria-selected={selected}
                            >
                              <span
                                className="om-title-template-swatch"
                                style={{ background: preset.accentColor }}
                                aria-hidden="true"
                              />
                              <span className="om-title-template-copy">
                                <strong>{preset.name}</strong>
                                <small>{preset.category}</small>
                              </span>
                              {selected && <span className="om-title-template-check">✓</span>}
                            </button>
                          )
                        })
                      )}
                    </div>
                  </div>
                  <div className="om-form-group">
                    <label className="om-form-label">Auto-Assign Overlay</label>
                    <div className="om-overlay-choice-grid" role="radiogroup" aria-label="Auto-assign overlay">
                      {[null, 1, 2, 3, 4].map((overlay) => (
                        <button
                          key={overlay ?? 'none'}
                          type="button"
                          className={`om-overlay-choice ${gtOverlayNumber === overlay ? 'is-selected' : ''}`}
                          onClick={() => setGtOverlayNumber(overlay)}
                          role="radio"
                          aria-checked={gtOverlayNumber === overlay}
                        >
                          {overlay === null ? 'None' : `Overlay ${overlay}`}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="om-form-row">
                  <div className="om-form-group">
                    <label className="om-form-label">Headline Text</label>
                    <input
                      type="text"
                      className="om-form-input"
                      value={titleText}
                      onChange={(e) => setTitleText(e.target.value)}
                    />
                  </div>
                  <div className="om-form-group">
                    <label className="om-form-label">Description / Subtext</label>
                    <input
                      type="text"
                      className="om-form-input"
                      value={titleSubtext}
                      onChange={(e) => setTitleSubtext(e.target.value)}
                    />
                  </div>
                </div>

                <div className="om-form-row">
                  <div className="om-form-group">
                    <label className="om-form-label">Text Color</label>
                    <input
                      type="color"
                      style={{ width: '100%', height: 36, border: 'none', borderRadius: 6, cursor: 'pointer' }}
                      value={titleColour}
                      onChange={(e) => setTitleColour(e.target.value)}
                    />
                  </div>
                  <div className="om-form-group">
                    <label className="om-form-label">Background Color</label>
                    <input
                      type="color"
                      style={{ width: '100%', height: 36, border: 'none', borderRadius: 6, cursor: 'pointer' }}
                      value={titleBackground}
                      onChange={(e) => setTitleBackground(e.target.value)}
                    />
                  </div>
                </div>
              </>
            )}

            {activeCategoryId === 'browser' && (
              <>
                <div className="om-form-group">
                  <label className="om-form-label">Website URL</label>
                  <input
                    type="text"
                    className="om-form-input"
                    placeholder="https://openmix.live or http://localhost:8088"
                    value={browserUrl}
                    onChange={(e) => setBrowserUrl(e.target.value)}
                  />
                </div>

                <div className="om-form-row">
                  <div className="om-form-group">
                    <label className="om-form-label">Width (px)</label>
                    <input
                      type="number"
                      className="om-form-input"
                      value={browserWidth}
                      onChange={(e) => setBrowserWidth(Number(e.target.value))}
                    />
                  </div>
                  <div className="om-form-group">
                    <label className="om-form-label">Height (px)</label>
                    <input
                      type="number"
                      className="om-form-input"
                      value={browserHeight}
                      onChange={(e) => setBrowserHeight(Number(e.target.value))}
                    />
                  </div>
                </div>

                <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={browserTransparent}
                    onChange={(e) => setBrowserTransparent(e.target.checked)}
                  />
                  Transparent Background (for Web Overlays & Graphics)
                </label>
              </>
            )}

            {activeCategoryId === 'audio' && (
              <>
                <div className="om-form-group">
                  <label className="om-form-label">Microphone / USB Interface</label>
                  <select
                    className="om-form-select"
                    value={audioDeviceId}
                    onChange={(e) => setAudioDeviceId(e.target.value)}
                  >
                    {devices
                      .filter((d) => d.kind === 'audioinput')
                      .map((d) => (
                        <option key={d.deviceId} value={d.deviceId}>
                          {d.label || `Microphone (${d.deviceId.slice(0, 8)})`}
                        </option>
                      ))}
                    {devices.filter((d) => d.kind === 'audioinput').length === 0 && (
                      <option value="">No audio interfaces detected</option>
                    )}
                  </select>
                </div>

                <div className="om-form-row">
                  <div className="om-form-group">
                    <label className="om-form-label">Channel Routing</label>
                    <select
                      className="om-form-select"
                      value={audioInputChannels}
                      onChange={(e) => setAudioInputChannels(e.target.value as any)}
                    >
                      <option value="stereo">Stereo (Left & Right)</option>
                      <option value="mono-left">Mono (Left Channel 1 to Both)</option>
                      <option value="mono-right">Mono (Right Channel 2 to Both)</option>
                    </select>
                  </div>
                  <div className="om-form-group">
                    <label className="om-form-label">
                      <span>Gain Level</span>
                      <span className="om-form-label-hint">{audioInputGain > 0 ? `+${audioInputGain}` : audioInputGain} dB</span>
                    </label>
                    <input
                      type="range"
                      min={-24}
                      max={12}
                      value={audioInputGain}
                      onChange={(e) => setAudioInputGain(Number(e.target.value))}
                    />
                  </div>
                </div>

                <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, cursor: 'pointer', marginTop: 8 }}>
                  <input
                    type="checkbox"
                    checked={audioInputMute}
                    onChange={(e) => setAudioInputMute(e.target.checked)}
                  />
                  <span>Mute on Add</span>
                </label>
              </>
            )}

            {activeCategoryId === 'countdown' && (
              <>
                <div className="om-form-row">
                  <div className="om-form-group">
                    <label className="om-form-label">Timer Mode</label>
                    <select
                      className="om-form-select"
                      value={countdownMode}
                      onChange={(e) => setCountdownMode(e.target.value as any)}
                    >
                      <option value="countdown">Countdown to Zero</option>
                      <option value="countup">Count Up (Stopwatch)</option>
                      <option value="time">Time of Day Clock</option>
                    </select>
                  </div>
                  <div className="om-form-group">
                    <label className="om-form-label">Completion Action</label>
                    <select
                      className="om-form-select"
                      value={countdownOnComplete}
                      onChange={(e) => setCountdownOnComplete(e.target.value as any)}
                    >
                      <option value="stop">Stop Timer at 00:00</option>
                      <option value="loop">Loop Countdown</option>
                      <option value="ftb">Fade to Black (FTB)</option>
                    </select>
                  </div>
                </div>

                <div className="om-form-row">
                  <div className="om-form-group">
                    <label className="om-form-label">Minutes</label>
                    <input
                      type="number"
                      className="om-form-input"
                      min={0}
                      max={180}
                      value={countdownMinutes}
                      onChange={(e) => setCountdownMinutes(Number(e.target.value))}
                    />
                  </div>
                  <div className="om-form-group">
                    <label className="om-form-label">Seconds</label>
                    <input
                      type="number"
                      className="om-form-input"
                      min={0}
                      max={59}
                      value={countdownSeconds}
                      onChange={(e) => setCountdownSeconds(Number(e.target.value))}
                    />
                  </div>
                </div>

                <div className="om-form-group">
                  <label className="om-form-label">Headline Banner Text</label>
                  <input
                    type="text"
                    className="om-form-input"
                    value={countdownTitle}
                    onChange={(e) => setCountdownTitle(e.target.value)}
                  />
                </div>
              </>
            )}

            {/* Validation Message Banner */}
            {!validation.valid && (
              <div
                style={{
                  background: 'rgba(239, 68, 68, 0.12)',
                  border: '1px solid rgba(239, 68, 68, 0.4)',
                  borderRadius: 8,
                  padding: '10px 14px',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 10,
                  fontSize: 12,
                  color: '#f87171'
                }}
              >
                <IconAlert size={16} />
                <span>{validation.errors[0]}</span>
              </div>
            )}

            {toastMessage && (
              <div
                style={{
                  background: 'rgba(34, 197, 94, 0.15)',
                  border: '1px solid rgba(34, 197, 94, 0.4)',
                  borderRadius: 8,
                  padding: '10px 14px',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 10,
                  fontSize: 12,
                  color: '#4ade80'
                }}
              >
                <IconCheck size={16} />
                <span>{toastMessage}</span>
              </div>
            )}
          </div>

          {/* ------------------------------------------------------------ REGION 3: PREVIEW */}
          <div className="om-region-preview">
            <div className="om-preview-header">
              <span className="om-preview-label">Live Source Preview</span>
              <span className={`om-preview-status-pill ${validation.valid ? 'ready' : 'warning'}`}>
                <span className="om-preview-status-dot" />
                {validation.valid ? 'Ready' : 'Incomplete'}
              </span>
            </div>

            {/* 16:9 Live Preview Monitor */}
            <div className="om-preview-monitor-frame">
              {activeCategoryId === 'camera' && (
                <video
                  ref={cameraVideoRef}
                  autoPlay
                  playsInline
                  muted
                  className="om-preview-video-el"
                />
              )}

              {activeCategoryId === 'colour' && (
                <canvas
                  ref={colourCanvasRef}
                  width={320}
                  height={180}
                  style={{ width: '100%', height: '100%', display: 'block', objectFit: 'contain' }}
                />
              )}

              {activeCategoryId === 'title' && (
                <canvas
                  ref={gtCanvasRef}
                  width={320}
                  height={180}
                  style={{ width: '100%', height: '100%', display: 'block', objectFit: 'contain' }}
                />
              )}

              {activeCategoryId === 'countdown' && (
                <canvas
                  ref={countdownCanvasRef}
                  width={320}
                  height={180}
                  style={{ width: '100%', height: '100%', display: 'block', objectFit: 'contain' }}
                />
              )}

              {activeCategoryId === 'multiview' && (
                <canvas
                  ref={mvCanvasRef}
                  width={320}
                  height={180}
                  style={{ width: '100%', height: '100%', display: 'block', objectFit: 'contain' }}
                />
              )}

              {activeCategoryId === 'video' && filePath && (
                <video
                  src={toFileUrl(filePath)}
                  autoPlay
                  muted
                  loop
                  className="om-preview-video-el"
                />
              )}

              {activeCategoryId === 'image' && filePath && (
                <img
                  src={toFileUrl(filePath)}
                  alt="Preview"
                  className="om-preview-video-el"
                  style={{ objectFit: imageSizingMode }}
                />
              )}

              {activeCategoryId === 'bible' && (
                <div
                  style={{
                    width: '100%',
                    height: '100%',
                    padding: 16,
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'center',
                    background: bibleBackgroundImagePath
                      ? `linear-gradient(rgba(6, 13, 28, .48), rgba(6, 13, 28, .72)), url(${toFileUrl(bibleBackgroundImagePath)}) center/cover`
                      : bibleBackgroundColor,
                    color: bibleTextColor,
                    textAlign: bibleDisplayMode === 'full-screen' ? 'center' : 'left',
                    fontFamily: bibleFontFamily,
                    fontWeight: bibleFontWeight,
                    borderTop: `3px solid ${bibleAccentColor}`,
                    position: 'relative',
                    overflow: 'hidden'
                  }}
                >
                  {bibleShowReference && <div style={{ fontSize: 13, fontWeight: 800, marginBottom: 6, color: bibleAccentColor }}>
                    {bibleBook} {bibleChapter}:{bibleVerse}{bibleShowTranslation ? ` [${bibleTranslation}]` : ''}
                  </div>}
                  <div style={{ fontSize: bibleFontSize ? Math.max(10, bibleFontSize / 4) : 11, lineHeight: 1.4, opacity: 0.95 }}>
                    "{getVerseText(bibleBook, bibleChapter, bibleVerse, bibleTranslation) || 'In the beginning was the Word...'}"
                  </div>
                  {bibleDisplayMode === 'split-screen' && bibleSplitInputId && (() => {
                    const splitInput = state.inputs.find((input) => input.id === bibleSplitInputId)
                    const splitPath = splitInput?.source.filePath
                    return (
                      <div style={{ position: 'absolute', left: `${Math.min(82, Math.max(4, bibleSplitX))}%`, top: `${Math.min(82, Math.max(8, bibleSplitY))}%`, width: '34%', height: '62%', transform: `translate(-50%, -50%) scale(${bibleSplitScale / 100})`, transformOrigin: 'center', border: `2px solid ${bibleAccentColor}`, borderRadius: 5, overflow: 'hidden', background: '#0f172a', boxShadow: '0 8px 20px rgba(0,0,0,.35)' }}>
                        {splitPath && (splitInput?.kind === 'file' || splitInput?.kind === 'image') ? <img src={toFileUrl(splitPath)} alt="Selected split input" style={{ width: '100%', height: '100%', objectFit: 'cover', clipPath: `inset(${bibleSplitCrop.top}% ${bibleSplitCrop.right}% ${bibleSplitCrop.bottom}% ${bibleSplitCrop.left}%)` }} /> : <div style={{ height: '100%', display: 'grid', placeItems: 'center', color: '#cbd5e1', fontSize: 10, textAlign: 'center', padding: 8 }}>{splitInput?.name || 'Selected input'}<br /><span style={{ color: '#64748b' }}>setup preview</span></div>}
                      </div>
                    )
                  })()}
                </div>
              )}

              {activeCategoryId === 'song' && (
                <div
                  style={{
                    width: '100%',
                    height: '100%',
                    padding: 16,
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'center',
                    background:
                      songTheme === 'sanctuary'
                        ? 'linear-gradient(135deg, #0f172a 0%, #1e1b4b 100%)'
                        : songTheme === 'warm-gold'
                          ? 'linear-gradient(135deg, #451a03 0%, #78350f 100%)'
                          : '#0a0a0a',
                    color: '#ffffff',
                    textAlign: 'center'
                  }}
                >
                  <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 8, color: '#38bdf8' }}>
                    {songTitle.toUpperCase()}
                  </div>
                  <div style={{ fontSize: 11, lineHeight: 1.4, whiteSpace: 'pre-line', opacity: 0.9 }}>
                    {songLyricsText.split(/\n---+\n|\n\n\n+/)[0] || 'Amazing grace! How sweet the sound'}
                  </div>
                </div>
              )}

              {activeCategoryId === 'audio' || activeCategoryId === 'audio-file' ? (
                <div
                  style={{
                    width: '100%',
                    height: '100%',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    padding: 24,
                    gap: 12
                  }}
                >
                  <IconMic size={32} color="#06b6f0" />
                  <div style={{ width: '80%' }}>
                    <div style={{ fontSize: 10, color: '#94a3b8', marginBottom: 4, display: 'flex', justifyContent: 'space-between' }}>
                      <span>STEREO L/R</span>
                      <span>-12 dB</span>
                    </div>
                    <div className="om-audio-meter-bar-track">
                      <div className="om-audio-meter-bar-fill" style={{ width: '68%' }} />
                    </div>
                  </div>
                </div>
              ) : null}

              {/* Placeholder when no live preview element is active */}
              {activeCategoryId !== 'camera' &&
                activeCategoryId !== 'colour' &&
                activeCategoryId !== 'title' &&
                activeCategoryId !== 'countdown' &&
                activeCategoryId !== 'multiview' &&
                activeCategoryId !== 'bible' &&
                activeCategoryId !== 'song' &&
                activeCategoryId !== 'audio' &&
                activeCategoryId !== 'audio-file' &&
                !(activeCategoryId === 'video' && filePath) &&
                !(activeCategoryId === 'image' && filePath) && (
                  <div className="om-preview-placeholder">
                    <IconMonitor size={36} />
                    <span className="om-preview-placeholder-text">
                      {activeMeta.label}
                    </span>
                    <span style={{ fontSize: 10, color: '#64748b' }}>
                      {validation.valid ? 'Ready to insert into production engine' : 'Complete required options to preview'}
                    </span>
                  </div>
                )}
            </div>

            {/* Metadata Card */}
            <div className="om-preview-metadata-card">
              <div className="om-meta-row">
                <span className="om-meta-key">Source Type</span>
                <span className="om-meta-val">{activeMeta.label}</span>
              </div>
              <div className="om-meta-row">
                <span className="om-meta-key">Resolution</span>
                <span className="om-meta-val">
                  {activeCategoryId === 'camera'
                    ? cameraResolution
                    : activeCategoryId === 'browser'
                      ? `${browserWidth}×${browserHeight}`
                      : '1920 × 1080 (16:9)'}
                </span>
              </div>
              <div className="om-meta-row">
                <span className="om-meta-key">Framerate</span>
                <span className="om-meta-val">{activeCategoryId === 'camera' ? cameraFrameRate : '60.00 FPS'}</span>
              </div>
              <div className="om-meta-row">
                <span className="om-meta-key">Pipeline</span>
                <span className="om-meta-val">{activeMeta.badge || 'WebGL2'}</span>
              </div>
            </div>
          </div>
        </div>

        {/* ============================================================== FOOTER */}
        <div className="om-input-footer">
          <div className="om-footer-left">
            <button
              type="button"
              className="om-btn om-btn-secondary"
              onClick={() => {
                setName('')
                setFilePath('')
                setStreamUrl('')
              }}
            >
              Reset
            </button>
            <button
              type="button"
              className="om-btn om-btn-secondary"
              onClick={handleSavePreset}
              title="Save current configuration as a reusable preset"
            >
              Save as Preset
            </button>
          </div>

          <div className="om-footer-right">
            <button
              type="button"
              className="om-btn om-btn-secondary"
              onClick={onClose}
            >
              Cancel
            </button>
            <button
              type="button"
              className="om-btn om-btn-primary"
              disabled={!validation.valid}
              onClick={handleAddInput}
              title={validation.valid ? 'Add this input to OpenMix (Enter)' : validation.errors[0]}
            >
              Add Input
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

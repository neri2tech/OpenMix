import { useCallback, useEffect, useRef, useState } from 'react'
import type {
  BlendMode,
  Layer,
  LayerFit,
  MultiViewLayerConfig,
  ProjectState,
  Rect,
  SceneTrigger,
  SceneTriggerActionType,
  SceneTriggerEvent
} from '@shared/types'
import { FULL_FRAME, NO_CROP, DISABLED_CHROMA, NEUTRAL_ADJUST } from '@shared/types'
import { formatDb } from '@engine/audio'
import {
  getMultiViewPreset,
  moveRect,
  resizeRectHandle,
  type ResizeHandle
} from '@engine/geometry'
import { MV_PRESETS, renderTemplateThumbnail } from './multiviewPresets'
import { defaultTitlePayload, type Action } from '../state/reducer'
import type { Engine } from '../state/useEngine'
import { executeSceneTrigger } from '../state/useSceneTriggers'
import {
  BIBLE_CANON,
  THEMATIC_TOPICS,
  findScripturesByTopicOrPrompt,
  generateWorshipSong,
  getMaxChapters,
  getMaxVerses,
  getTopicVerses,
  getVerseText,
  parseReference,
  type ThematicScripture
} from '@engine/bible'
import {
  IconSettings,
  IconMaximize,
  IconCut,
  IconPalette,
  IconSliders,
  IconVolumeMax,
  IconType,
  IconCamera,
  IconFolder,
  IconBook,
  IconMusic,
  IconSignal,
  IconLayers,
  IconZap,
  IconPlus,
  IconClose,
  IconPlay,
  IconLock,
  IconUnlock
} from './icons/UntitledIcons'
import { DraggableModalWindow } from './DraggableModalWindow'
import { PanelDivider } from './PanelDivider'
import { findGtPreset, GT_CATEGORIES, getGtPresetsByCategory } from '../media/gtTitlePresets'
import type { GtTabCategory } from '../media/gtTitlePresets'

type SettingsTab =
  | 'general'
  | 'position'
  | 'crop'
  | 'adjust'
  | 'colourcorrection'
  | 'colourkey'
  | 'multiview'
  | 'triggers'
  | 'tally'
  | 'ptz'
  | 'advanced'
  | 'ndi'
  | 'bible'
  | 'title'
  | 'playlist'
  | 'audio'

type SettingsProfile = 'audio' | 'text' | 'scripture' | 'visual'
type SettingsSection = 'source' | 'appearance' | 'behavior' | 'output'

type SettingsTabDefinition = {
  tab: SettingsTab
  label: string
  icon: React.JSX.Element
}

const AUDIO_FILE_EXTENSION = /\.(aac|aiff|flac|m4a|mp3|ogg|wav|wma)(?:[?#].*)?$/i

const isVisualMediaKind = (kind: string): boolean =>
  ['camera', 'screen', 'file', 'image', 'colour', 'browser', 'ndi', 'multiview', 'stream', 'videodelay', 'virtualset', 'call', 'mix', 'playlist', 'photos'].includes(kind)

const getSettingsProfile = (input: ProjectState['inputs'][number] | undefined): SettingsProfile => {
  if (!input) return 'visual'

  const audioOnly =
    input.kind === 'audio' ||
    (input.kind === 'file' && AUDIO_FILE_EXTENSION.test(input.source.filePath ?? '')) ||
    input.source.ndi?.audioOnly === true ||
    input.source.ndi?.bandwidth === 'audio-only'
  if (audioOnly) return 'audio'

  if (input.source.scripture || input.source.song) return 'scripture'
  if (input.kind === 'title' || input.source.title || input.source.gtData) return 'text'
  return 'visual'
}

const getDefaultSettingsTab = (profile: SettingsProfile): SettingsTab => {
  if (profile === 'scripture') return 'bible'
  if (profile === 'audio') return 'audio'
  if (profile === 'text') return 'title'
  return 'general'
}

const isInitialSettingsTabValid = (
  input: ProjectState['inputs'][number] | undefined,
  tab: SettingsTab
): boolean => {
  if (!input) return false
  const profile = getSettingsProfile(input)
  if (tab === 'general' || tab === 'audio' || tab === 'tally' || tab === 'advanced' || tab === 'triggers') return true
  if (tab === 'bible') return profile === 'scripture'
  if (tab === 'title') return profile === 'text'
  if (tab === 'position') return profile === 'scripture' || profile === 'visual'
  if (tab === 'ndi') return profile === 'visual' && (input.kind === 'ndi' || Boolean(input.source.ndi))
  if (tab === 'playlist') return profile === 'visual' && input.kind === 'playlist'
  if (tab === 'ptz') return profile === 'visual' && (input.kind === 'camera' || Boolean(input.source.ptz))
  return profile === 'visual'
}

/** Precision Scrubber for broadcast settings: numeric direct input, rubbery range slider, and quick reset */
function PrecisionScrubber({
  label,
  value,
  min,
  max,
  step = 1,
  unit = '',
  displayMultiplier = 1,
  defaultValue,
  onChange,
  onReset,
  hint
}: {
  label: string
  value: number
  min: number
  max: number
  step?: number
  unit?: string
  displayMultiplier?: number
  defaultValue?: number
  onChange: (val: number) => void
  onReset?: () => void
  hint?: string
}): React.JSX.Element {
  const displayVal = Math.round(value * displayMultiplier * 100) / 100
  const isDefault = defaultValue !== undefined && Math.abs(value - defaultValue) < 0.001

  return (
    <div className="vmix-form-group vmix-precision-scrubber-group">
      <div className="vmix-precision-scrubber-header">
        <label className="vmix-precision-scrubber-label">
          {label} {hint && <span className="vmix-precision-scrubber-hint">({hint})</span>}
        </label>
        <div className="vmix-precision-scrubber-numeric-wrap">
          <input
            type="number"
            className="vmix-precision-scrubber-number"
            min={min * displayMultiplier}
            max={max * displayMultiplier}
            step={step * displayMultiplier}
            value={displayVal}
            onChange={(e) => {
              const num = parseFloat(e.target.value)
              if (!isNaN(num)) {
                onChange(num / displayMultiplier)
              }
            }}
          />
          {unit && <span className="vmix-precision-scrubber-unit">{unit}</span>}
          {onReset && (
            <button
              type="button"
              className={`vmix-precision-scrubber-reset-btn ${isDefault ? 'is-disabled' : ''}`}
              onClick={onReset}
              disabled={isDefault}
              title={`Reset to default (${(defaultValue ?? 0) * displayMultiplier}${unit})`}
            >
              ↺
            </button>
          )}
        </div>
      </div>
      <div className="vmix-slider-row vmix-precision-slider-row">
        <input
          type="range"
          className="vmix-precision-range"
          min={min}
          max={max}
          step={step}
          value={value}
          onChange={(e) => onChange(parseFloat(e.target.value))}
        />
      </div>
    </div>
  )
}

/** Precision Broadcast Colour Wheel (vMix User Guide p. 77) */
function ColourWheel({
  label,
  value,
  minLum = -1,
  maxLum = 1,
  onChange,
  onReset
}: {
  label: string
  value: { r: number; g: number; b: number; lum: number }
  minLum?: number
  maxLum?: number
  onChange: (val: { r: number; g: number; b: number; lum: number }) => void
  onReset: () => void
}) {
  const wheelRef = useRef<HTMLDivElement | null>(null)
  const [isDragging, setIsDragging] = useState(false)

  const updateFromPointer = (clientX: number, clientY: number) => {
    if (!wheelRef.current) return
    const rect = wheelRef.current.getBoundingClientRect()
    const cx = rect.left + rect.width / 2
    const cy = rect.top + rect.height / 2
    const radius = rect.width / 2
    let dx = (clientX - cx) / radius
    let dy = (clientY - cy) / radius
    const dist = Math.sqrt(dx * dx + dy * dy)
    if (dist > 1) {
      dx /= dist
      dy /= dist
    }
    const r = Math.round(dx * 100) / 100
    const g = Math.round(-dy * 100) / 100
    const b = Math.round((-dx - dy) * 50) / 100
    onChange({ ...value, r, g, b })
  }

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId)
    setIsDragging(true)
    updateFromPointer(e.clientX, e.clientY)
  }

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (isDragging) updateFromPointer(e.clientX, e.clientY)
  }

  const handlePointerUp = () => setIsDragging(false)

  const posX = 50 + (value.r - value.b * 0.5) * 40
  const posY = 50 - (value.g - value.b * 0.5) * 40

  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, flex: 1, minWidth: 150 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%', padding: '0 4px' }}>
        <span style={{ fontSize: 12, fontWeight: 700, color: '#f8fafc' }}>{label}</span>
        <button
          type="button"
          className="vmix-dialog-btn"
          style={{ padding: '1px 6px', fontSize: 10 }}
          onClick={onReset}
          title="Reset wheel to neutral"
        >
          ↺
        </button>
      </div>

      <div
        ref={wheelRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        style={{
          width: 124,
          height: 124,
          borderRadius: '50%',
          position: 'relative',
          cursor: 'crosshair',
          background: 'radial-gradient(circle, #555 0%, #1e293b 80%, #0f172a 100%), conic-gradient(red, yellow, lime, cyan, blue, magenta, red)',
          backgroundBlendMode: 'soft-light',
          border: '2px solid #334155',
          boxShadow: 'inset 0 0 10px rgba(0,0,0,0.8)'
        }}
      >
        <div
          style={{
            position: 'absolute',
            left: `${Math.max(10, Math.min(90, posX))}%`,
            top: `${Math.max(10, Math.min(90, posY))}%`,
            width: 10,
            height: 10,
            borderRadius: '50%',
            border: '2px solid #fff',
            backgroundColor: '#000',
            transform: 'translate(-50%, -50%)',
            pointerEvents: 'none',
            boxShadow: '0 0 4px rgba(0,0,0,0.8)'
          }}
        />
        <div
          style={{
            position: 'absolute',
            left: '50%',
            top: '50%',
            width: 4,
            height: 4,
            borderRadius: '50%',
            backgroundColor: 'rgba(255,255,255,0.4)',
            transform: 'translate(-50%, -50%)',
            pointerEvents: 'none'
          }}
        />
      </div>

      <div style={{ display: 'flex', gap: 6, fontSize: 10, fontFamily: 'monospace' }}>
        <span style={{ color: '#f87171' }}>R:{value.r > 0 ? `+${value.r.toFixed(2)}` : value.r.toFixed(2)}</span>
        <span style={{ color: '#4ade80' }}>G:{value.g > 0 ? `+${value.g.toFixed(2)}` : value.g.toFixed(2)}</span>
        <span style={{ color: '#60a5fa' }}>B:{value.b > 0 ? `+${value.b.toFixed(2)}` : value.b.toFixed(2)}</span>
      </div>

      <div style={{ width: '100%', padding: '0 4px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10, color: '#94a3b8', marginBottom: 2 }}>
          <span>Master</span>
          <span>{value.lum.toFixed(2)}</span>
        </div>
        <input
          type="range"
          min={minLum}
          max={maxLum}
          step={0.01}
          value={value.lum}
          onChange={(e) => onChange({ ...value, lum: parseFloat(e.target.value) })}
          style={{ width: '100%' }}
        />
      </div>
    </div>
  )
}



export function VMixInputSettingsModal({
  inputId,
  state,
  dispatch,
  engine,
  initialTab,
  onClose,
  onOpenTitleEditor,
  onOpenGtDesigner
}: {
  inputId: string
  state: ProjectState
  dispatch: React.Dispatch<Action>
  engine: Engine
  initialTab?: SettingsTab
  onClose: () => void
  onOpenTitleEditor?: (inputId: string) => void
  onOpenGtDesigner?: (targetInputId?: string) => void
}): React.JSX.Element | null {
  const input = state.inputs.find((i) => i.id === inputId)
  const settingsProfile = getSettingsProfile(input)
  const [activeTab, setActiveTab] = useState<SettingsTab>(() => {
    const profile = getSettingsProfile(input)
    return initialTab && isInitialSettingsTabValid(input, initialTab)
      ? initialTab
      : getDefaultSettingsTab(profile)
  })
  const [titleCategory, setTitleCategory] = useState<GtTabCategory>('All')
  const [aspectLocked, setAspectLocked] = useState(true)
  const [sidebarWidth, setSidebarWidth] = useState<number>(() => {
    if (typeof localStorage !== 'undefined') {
      const saved = localStorage.getItem('openmix_panel_input_settings_sidebar_width')
      if (saved) {
        const val = parseInt(saved, 10)
        if (!isNaN(val) && val >= 160 && val <= 420) return val
      }
    }
    return 220
  })
  const [previewWidth, setPreviewWidth] = useState<number>(() => {
    if (typeof localStorage !== 'undefined') {
      const saved = localStorage.getItem('openmix_input_settings_preview_width')
      if (saved) {
        const val = parseInt(saved, 10)
        if (!isNaN(val) && val >= 260 && val <= 750) return val
      }
    }
    return 440
  })
  const [previewHeight, setPreviewHeight] = useState<number>(() => {
    if (typeof localStorage !== 'undefined') {
      const saved = localStorage.getItem('openmix_input_settings_preview_height')
      if (saved) {
        const val = parseInt(saved, 10)
        if (!isNaN(val) && val >= 140 && val <= 600) return val
      }
    }
    return 260
  })
  const [previewLayout, setPreviewLayout] = useState<'columns' | 'stacked'>(() => {
    if (typeof localStorage !== 'undefined') {
      const saved = localStorage.getItem('openmix_input_settings_layout')
      if (saved === 'columns' || saved === 'stacked') return saved
    }
    return 'columns'
  })

  const handleSetPreviewLayout = (layout: 'columns' | 'stacked'): void => {
    setPreviewLayout(layout)
    try {
      localStorage.setItem('openmix_input_settings_layout', layout)
    } catch {}
  }
  const [mvTemplate, setMvTemplate] = useState<string>('2-box')
  const [selectedMvLayerIndex, setSelectedMvLayerIndex] = useState<number>(1)
  const [positionTarget, setPositionLayerTarget] = useState<'main' | number>('main')
  const [mvZoom, setMvZoom] = useState<number>(1.0)
  const sliderTrackRef = useRef<HTMLDivElement | null>(null)

  // vMix 29 Layer Designer state
  const [designerMode, setDesignerMode] = useState<'move' | 'crop' | 'border'>('move')
  const [lockedLayers, setLockedLayers] = useState<Set<number>>(new Set())
  const [snapLines, setSnapLines] = useState<{ vertical: number | null; horizontal: number | null }>({
    vertical: null,
    horizontal: null
  })

  // Copy From modal state (vMix User Guide p. 82-83)
  const [showCopyFromModal, setShowCopyFromModal] = useState(false)
  const [copyFromSourceId, setCopyFromSourceId] = useState<string>('')
  const [copyOptionTriggers, setCopyOptionTriggers] = useState(true)
  const [copyOptionMultiView, setCopyOptionMultiView] = useState(true)
  const [copyOptionColour, setCopyOptionColour] = useState(true)
  const [copyOptionPosition, setCopyOptionPosition] = useState(true)

  // Colour Correction state (vMix User Guide p. 77-80)
  const [ccDisplayMode, setCcDisplayMode] = useState<'wheels' | 'bars'>(input?.colourCorrection?.mode ?? 'wheels')
  const [ccLift, setCcLift] = useState<{ r: number; g: number; b: number; lum: number }>(
    input?.colourCorrection?.lift ?? { r: 0, g: 0, b: 0, lum: 0 }
  )
  const [ccGamma, setCcGamma] = useState<{ r: number; g: number; b: number; lum: number }>(
    input?.colourCorrection?.gamma ?? { r: 0, g: 0, b: 0, lum: 0 }
  )
  const [ccGain, setCcGain] = useState<{ r: number; g: number; b: number; lum: number }>(
    input?.colourCorrection?.gain ?? { r: 1, g: 1, b: 1, lum: 1 }
  )
  const [ccSat, setCcSat] = useState<number>(input?.colourCorrection?.saturation ?? 1)

  // Tally Light state (vMix User Guide p. 81)
  const [tallyNumber, setTallyNumber] = useState<number>(() => {
    if (input?.tally?.tallyNumber) return input.tally.tallyNumber
    const idx = state.inputs.findIndex((i) => i.id === inputId)
    return idx >= 0 ? idx + 1 : 1
  })
  const [tallyPin, setTallyPin] = useState<number>(input?.tally?.arduinoPin ?? 2)

  // Advanced tab state (vMix User Guide p. 82)
  const [videoDelayFrames, setVideoDelayFrames] = useState<number>(input?.advanced?.delayFrames ?? 0)
  const [deinterlaceMode, setDeinterlaceMode] = useState<'none' | 'blend' | 'discard' | 'bob'>(
    input?.advanced?.deinterlace ?? 'none'
  )
  const [sharpenValue, setSharpenValue] = useState<number>(input?.advanced?.sharpen ?? 0)

  // Trigger form state
  const [newTriggerEvent, setNewTriggerEvent] = useState<SceneTriggerEvent>('onTransitionIn')
  const [newTriggerAction, setNewTriggerAction] = useState<SceneTriggerActionType>('overlay')
  const [newTriggerDelay, setNewTriggerDelay] = useState<number>(0)
  const [newTriggerChannel, setNewTriggerChannel] = useState<number>(1)
  const [newTriggerTarget, setNewTriggerTarget] = useState<string>(state.inputs[0]?.id ?? '')
  const [newTriggerValue, setNewTriggerValue] = useState<string>('')

  // Bible & Worship AI and editing state
  const [bibleSettingsAiTopic, setBibleSettingsAiTopic] = useState('Faith & Trust')
  const [bibleSettingsAiPrompt, setBibleSettingsAiPrompt] = useState('')
  const [bibleSettingsAiResults, setBibleSettingsAiResults] = useState<ThematicScripture[]>(() =>
    getTopicVerses('faith')
  )
  const [songSettingsAiTheme, setSongSettingsAiTheme] = useState('Grace & Redemption')
  const [songSettingsAiStyle, setSongSettingsAiStyle] = useState('contemporary')
  const [songSettingsLyricsDraft, setSongSettingsLyricsDraft] = useState('')
  const [songSettingsEditMode, setSongSettingsEditMode] = useState(false)

  // A source can change profile while this modal is open (for example, an NDI
  // stream can be switched to audio-only). Never leave a hidden tab selected.
  useEffect(() => {
    if (!input) return
    if (!isInitialSettingsTabValid(input, activeTab)) {
      setActiveTab(getDefaultSettingsTab(settingsProfile))
    }
  }, [input, activeTab, settingsProfile])

  if (!input) return null

  const hasVisualMediaSource = isVisualMediaKind(input.kind) && settingsProfile !== 'audio'
  const isBibleInput = settingsProfile === 'scripture'
  const isTextInput = settingsProfile === 'text'

  const settingsTabGroups = ([
    {
      label: 'Source',
      section: 'source',
      tabs: [
        { tab: 'general', label: 'General', icon: <IconSettings size={14} /> },
        ...(isBibleInput
          ? [{ tab: 'bible' as const, label: input.source.song ? 'Song / Worship' : 'Bible / Scripture', icon: input.source.song ? <IconMusic size={14} /> : <IconBook size={14} /> }]
          : []),
        ...(isTextInput ? [{ tab: 'title' as const, label: 'Title Text & Data', icon: <IconType size={14} /> }] : []),
        ...(hasVisualMediaSource && (input.kind === 'ndi' || Boolean(input.source.ndi))
          ? [{ tab: 'ndi' as const, label: 'NDI® Stream', icon: <IconSignal size={14} /> }]
          : []),
        ...(hasVisualMediaSource && input.kind === 'playlist'
          ? [{ tab: 'playlist' as const, label: 'Media Playlist', icon: <IconFolder size={14} /> }]
          : [])
      ]
    },
    {
      label: 'Appearance',
      section: 'appearance',
      tabs: [
        ...(hasVisualMediaSource || isBibleInput
          ? [{ tab: 'position' as const, label: 'Position & Transform', icon: <IconMaximize size={14} /> }]
          : []),
        ...(hasVisualMediaSource
          ? [
              { tab: 'crop' as const, label: 'Crop', icon: <IconCut size={14} /> },
              { tab: 'adjust' as const, label: 'Colour Adjust', icon: <IconSliders size={14} /> },
              { tab: 'colourkey' as const, label: 'Colour Key / Chroma', icon: <IconPalette size={14} /> },
              { tab: 'colourcorrection' as const, label: 'Colour Correction', icon: <IconSliders size={14} /> },
              { tab: 'multiview' as const, label: 'Multi View', icon: <IconLayers size={14} /> }
            ]
          : [])
      ]
    },
    {
      label: 'Behavior',
      section: 'behavior',
      tabs: [
        { tab: 'triggers', label: 'Triggers / Actions', icon: <IconZap size={14} /> },
        ...(hasVisualMediaSource && (input.kind === 'camera' || Boolean(input.source.ptz))
          ? [{ tab: 'ptz' as const, label: 'Virtual PTZ', icon: <IconCamera size={14} /> }]
          : [])
      ]
    },
    {
      label: 'Output',
      section: 'output',
      tabs: [
        { tab: 'audio', label: 'Audio & DSP', icon: <IconVolumeMax size={14} /> },
        { tab: 'tally', label: 'Tally Light', icon: <IconSignal size={14} /> },
        { tab: 'advanced', label: 'Advanced', icon: <IconSettings size={14} /> }
      ]
    }
  ].filter((group) => group.tabs.length > 0) as Array<{
    label: string
    section: SettingsSection
    tabs: SettingsTabDefinition[]
  }>)

  const renderSettingsTab = (definition: SettingsTabDefinition): React.JSX.Element => (
    <button
      key={definition.tab}
      className={`vmix-settings-tab ${activeTab === definition.tab ? 'is-active' : ''}`}
      onClick={() => setActiveTab(definition.tab)}
    >
      {definition.icon}
      <span style={{ marginLeft: 6 }}>{definition.label}</span>
      {definition.tab === 'multiview' && (input.source.multiview?.layers.filter((l) => l.enabled && l.inputId).length ?? 0) > 0 && (
        <span style={{ marginLeft: 'auto', fontSize: 10, background: '#2563eb', color: '#fff', fontWeight: 700, padding: '1px 5px', borderRadius: 99 }}>
          {input.source.multiview?.layers.filter((l) => l.enabled && l.inputId).length}
        </span>
      )}
      {definition.tab === 'triggers' && inputTriggers.length > 0 && (
        <span style={{ marginLeft: 'auto', fontSize: 10, background: '#10b981', color: '#000', fontWeight: 700, padding: '1px 5px', borderRadius: 99 }}>
          {inputTriggers.length}
        </span>
      )}
      {definition.tab === 'tally' && (isLiveOnProgram || isLiveOnPreview) && (
        <span style={{ marginLeft: 'auto', width: 8, height: 8, borderRadius: '50%', background: isLiveOnProgram ? '#ef4444' : '#10b981' }} />
      )}
    </button>
  )

  // Find layer for this input in preview scene, or first scene
  const previewScene = state.scenes.find((s) => s.id === state.switcher.previewSceneId)
  const programScene = state.scenes.find((s) => s.id === state.switcher.programSceneId)
  const targetSceneId = previewScene?.id ?? state.scenes[0]?.id
  const targetScene = state.scenes.find((s) => s.id === targetSceneId)

  const existingLayer =
    targetScene?.layers.find((l) => l.inputId === input.id) ??
    state.scenes.find((s) => s.layers.some((l) => l.inputId === input.id))?.layers.find((l) => l.inputId === input.id)

  const isLiveOnProgram = Boolean(programScene?.layers.some((l) => l.inputId === input.id))
  const isLiveOnPreview = Boolean(previewScene?.layers.some((l) => l.inputId === input.id))

  /**
   * Overlay channels this input is on. An overlay keeps its own geometry, so when
   * an input runs *only* as an overlay there is no scene layer to read — the
   * sliders have to start from the channel's rect/crop or they would open at
   * 100% full frame while the graphic on air was somewhere else entirely.
   * Edits land on the channel through the reducer, which is why this modal needs
   * no separate overlay code path.
   */
  const overlayChannels = state.overlays.filter((o) => o.inputId === input.id)
  const overlay = overlayChannels[0]

  // Fallback layer so ALL inputs can be positioned, cropped, and colour adjusted immediately
  const effectiveLayer: Layer = existingLayer ?? {
    id: `temp-${input.id}`,
    inputId: input.id,
    rect: overlay ? { ...overlay.rect } : { ...FULL_FRAME },
    opacity: overlay?.opacity ?? 1,
    crop: { ...(overlay?.crop ?? NO_CROP) },
    blend: 'normal',
    chromaKey: { ...DISABLED_CHROMA },
    adjust: { ...NEUTRAL_ADJUST },
    visible: true,
    borderRadius: overlay?.borderRadius ?? 0
  }

  const mvConfig = input.source.multiview ?? {
    enabled: false,
    template: mvTemplate,
    layers: [],
    gridRows: 2,
    gridCols: 2,
    gap: 0.015,
    margin: 0.02
  }
  const mvLayers = mvConfig.layers ?? []

  const getLayer = useCallback(
    (index: number): MultiViewLayerConfig => {
      const found = mvLayers.find((l) => l.index === index)
      if (found) return found
      return {
        id: `mv-${input.id}-${index}`,
        index,
        enabled: false,
        inputId: null,
        rect: { ...FULL_FRAME },
        crop: { top: 0, right: 0, bottom: 0, left: 0 },
        opacity: 1,
        borderRadius: 0
      }
    },
    [mvLayers, input.id]
  )

  const isMultiViewTab = activeTab === 'multiview'
  const activeEditingLayerIndex = isMultiViewTab
    ? selectedMvLayerIndex
    : typeof positionTarget === 'number'
      ? positionTarget
      : null

  const activeMvLayer = activeEditingLayerIndex ? getLayer(activeEditingLayerIndex) : null
  const activeRect: Rect = activeMvLayer ? activeMvLayer.rect : effectiveLayer.rect

  const currentEditingLayer: Layer =
    typeof positionTarget === 'number'
      ? (() => {
          const lyr = getLayer(positionTarget)
          return {
            id: lyr.id,
            inputId: lyr.inputId ?? input.id,
            rect: lyr.rect,
            opacity: lyr.opacity,
            crop: lyr.crop,
            blend: 'normal' as BlendMode,
            chromaKey: { ...DISABLED_CHROMA },
            adjust: { ...NEUTRAL_ADJUST },
            visible: lyr.enabled,
            borderRadius: lyr.borderRadius ?? 0,
            fit: lyr.fit ?? 'cover',
            border: lyr.border
          }
        })()
      : effectiveLayer

  const pendingPatchRef = useRef<Partial<Layer> | null>(null)
  const rafIdRef = useRef<number | null>(null)

  const updateLayer = useCallback(
    (patch: Partial<Layer>) => {
      pendingPatchRef.current = { ...(pendingPatchRef.current ?? {}), ...patch }
      if (rafIdRef.current === null) {
        rafIdRef.current = requestAnimationFrame(() => {
          if (pendingPatchRef.current) {
            dispatch({
              type: 'layer/updateForInput',
              inputId: input.id,
              patch: pendingPatchRef.current
            })
            pendingPatchRef.current = null
          }
          rafIdRef.current = null
        })
      }
    },
    [dispatch, input.id]
  )

  const updateCurrentEditingLayer = useCallback(
    (patch: Partial<Layer>) => {
      if (typeof positionTarget === 'number') {
        dispatch({
          type: 'multiview/setLayer',
          inputId: input.id,
          layerIndex: positionTarget,
          patch: {
            ...(patch.rect ? { rect: patch.rect } : {}),
            ...(patch.crop ? { crop: patch.crop } : {}),
            ...(patch.opacity !== undefined ? { opacity: patch.opacity } : {}),
            ...(patch.borderRadius !== undefined ? { borderRadius: patch.borderRadius } : {}),
            ...(patch.fit ? { fit: patch.fit } : {}),
            ...(patch.border ? { border: patch.border } : {})
          }
        })
      } else {
        updateLayer(patch)
      }
    },
    [positionTarget, dispatch, input.id, updateLayer]
  )

  useEffect(() => {
    return () => {
      if (rafIdRef.current !== null) {
        cancelAnimationFrame(rafIdRef.current)
        if (pendingPatchRef.current) {
          dispatch({
            type: 'layer/updateForInput',
            inputId: input.id,
            patch: pendingPatchRef.current
          })
        }
      }
    }
  }, [dispatch, input.id])

  /* --------------------------------------------------- live preview & dragging */

  const previewFrameRef = useRef<HTMLDivElement | null>(null)
  const dragRef = useRef<{
    mode: 'move' | 'resize'
    handle?: ResizeHandle
    pointerId: number
    startX: number
    startY: number
    rect: Rect
  } | null>(null)

  /**
   * The dialog owns the preview canvas while it is open: the engine renders the
   * layer being edited into it every frame, so a drag, a slider or a preset shows
   * up immediately — position, crop, colour grade and chroma key included.
   *
   * The callback depends on `registerInputPreview` and not on the engine
   * object, because React re-runs a canvas callback ref whenever the function
   * identity changes. Depending on the whole engine meant the ref was detached
   * and re-attached on every telemetry tick, which tore down and rebuilt the
   * preview's WebGL compositor several times a second — the preview stuttered
   * and flickered while every other surface stayed smooth.
   */
  const { registerInputPreview } = engine
  const attachPreview = useCallback(
    (canvas: HTMLCanvasElement | null): void => {
      registerInputPreview(canvas ? input.id : null, canvas)
    },
    [registerInputPreview, input.id]
  )
  useEffect(() => () => registerInputPreview(null, null), [registerInputPreview])

  const beginDrag =
    (mode: 'move' | 'resize', handle: ResizeHandle = 'se') =>
    (event: React.PointerEvent<HTMLElement>): void => {
      event.preventDefault()
      event.stopPropagation()
      if (!previewFrameRef.current) return
      // If layer is locked in Layer Designer, prevent mouse displacement
      if (isMultiViewTab && activeEditingLayerIndex !== null && lockedLayers.has(activeEditingLayerIndex)) {
        return
      }
      event.currentTarget.setPointerCapture(event.pointerId)
      dragRef.current = {
        mode,
        handle,
        pointerId: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        rect: { ...activeRect }
      }
    }

  /** Pointer pixels → frame fractions, so a drag is resolution independent. */
  const moveDrag = (event: React.PointerEvent<HTMLElement>): void => {
    const drag = dragRef.current
    const frame = previewFrameRef.current
    if (!drag || !frame || drag.pointerId !== event.pointerId) return
    if (isMultiViewTab && activeEditingLayerIndex !== null && lockedLayers.has(activeEditingLayerIndex)) {
      return
    }
    const bounds = frame.getBoundingClientRect()
    if (bounds.width <= 0 || bounds.height <= 0) return
    const dx = (event.clientX - drag.startX) / bounds.width
    const dy = (event.clientY - drag.startY) / bounds.height

    let nextRect =
      drag.mode === 'move'
        ? moveRect(drag.rect, dx, dy)
        : resizeRectHandle(drag.rect, dx, dy, drag.handle ?? 'se', aspectLocked)

    // Magnetic Snapping & Alignment Guides (vMix 29 Layer Designer)
    if (isMultiViewTab && drag.mode === 'move') {
      const outW = state.output.width || 1920
      const outH = state.output.height || 1080
      const snapThresholdX = 14 / outW
      const snapThresholdY = 14 / outH
      const w = nextRect.width
      const h = nextRect.height

      let snappedX = nextRect.x
      let snappedY = nextRect.y
      let activeSnapV: number | null = null
      let activeSnapH: number | null = null

      // Horizontal snap targets (Screen center, edges, safe areas, other layers)
      const xTargets: { target: number; line: number }[] = [
        { target: 0.5 - w / 2, line: 0.5 },
        { target: 0, line: 0 },
        { target: 1 - w, line: 1 },
        { target: 0.05, line: 0.05 },
        { target: 0.95 - w, line: 0.95 },
        { target: 0.1, line: 0.1 },
        { target: 0.9 - w, line: 0.9 }
      ]

      for (let idx = 1; idx <= 10; idx++) {
        if (idx === activeEditingLayerIndex) continue
        const other = getLayer(idx)
        if (!other.enabled || !other.inputId) continue
        const ow = other.rect.width
        const ox = other.rect.x
        xTargets.push(
          { target: ox, line: ox },
          { target: ox + ow - w, line: ox + ow },
          { target: ox + ow / 2 - w / 2, line: ox + ow / 2 }
        )
      }

      for (const cand of xTargets) {
        if (Math.abs(snappedX - cand.target) < snapThresholdX) {
          snappedX = cand.target
          activeSnapV = cand.line
          break
        }
      }

      // Vertical snap targets (Screen center, edges, safe areas, other layers)
      const yTargets: { target: number; line: number }[] = [
        { target: 0.5 - h / 2, line: 0.5 },
        { target: 0, line: 0 },
        { target: 1 - h, line: 1 },
        { target: 0.05, line: 0.05 },
        { target: 0.95 - h, line: 0.95 },
        { target: 0.1, line: 0.1 },
        { target: 0.9 - h, line: 0.9 }
      ]

      for (let idx = 1; idx <= 10; idx++) {
        if (idx === activeEditingLayerIndex) continue
        const other = getLayer(idx)
        if (!other.enabled || !other.inputId) continue
        const oh = other.rect.height
        const oy = other.rect.y
        yTargets.push(
          { target: oy, line: oy },
          { target: oy + oh - h, line: oy + oh },
          { target: oy + oh / 2 - h / 2, line: oy + oh / 2 }
        )
      }

      for (const cand of yTargets) {
        if (Math.abs(snappedY - cand.target) < snapThresholdY) {
          snappedY = cand.target
          activeSnapH = cand.line
          break
        }
      }

      nextRect = { ...nextRect, x: snappedX, y: snappedY }
      setSnapLines({ vertical: activeSnapV, horizontal: activeSnapH })
    }

    if (activeEditingLayerIndex !== null) {
      dispatch({
        type: 'multiview/setLayer',
        inputId: input.id,
        layerIndex: activeEditingLayerIndex,
        patch: { rect: nextRect }
      })
    } else {
      updateLayer({ rect: nextRect })
    }
  }

  const endDrag = (event: React.PointerEvent<HTMLElement>): void => {
    if (dragRef.current?.pointerId !== event.pointerId) return
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId)
    }
    dragRef.current = null
    setSnapLines({ vertical: null, horizontal: null })
  }

  const audioChannel = state.audio.channels.find((c) => c.inputId === input.id)
  const titlePayload = input.source.title ?? defaultTitlePayload()
  const inputTriggers: SceneTrigger[] = input.triggers ?? input.source.triggers ?? []

  const renderPreview = (): React.JSX.Element => (
    <div className="vmix-input-preview">
      {/* Header with Title, Mode Toggle & Aspect Ratio */}
      <div
        className="vmix-input-preview-header"
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '2px 4px 6px',
          borderBottom: '1px solid #1e293b',
          marginBottom: 6
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <span style={{ fontSize: 11, fontWeight: 700, color: '#f1f5f9', letterSpacing: 0.3 }}>
            Interactive Monitor
          </span>
          <span
            style={{
              fontSize: 9.5,
              color: '#38bdf8',
              background: '#0f172a',
              padding: '1px 5px',
              borderRadius: 3,
              border: '1px solid #1e293b'
            }}
          >
            {state.output.width}×{state.output.height}
          </span>
        </div>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 2,
            background: '#0f141d',
            padding: 1,
            borderRadius: 3,
            border: '1px solid #283446'
          }}
        >
          <button
            type="button"
            className={`vmix-input-preview-layout-btn ${previewLayout === 'columns' ? 'is-active' : ''}`}
            onClick={() => handleSetPreviewLayout('columns')}
            title="Side-by-side columns view"
            style={{
              background: previewLayout === 'columns' ? '#2563eb' : 'transparent',
              color: previewLayout === 'columns' ? '#fff' : '#94a3b8',
              border: 'none',
              borderRadius: 2,
              padding: '2px 6px',
              fontSize: 10,
              fontWeight: 600,
              cursor: 'pointer'
            }}
          >
            Columns
          </button>
          <button
            type="button"
            className={`vmix-input-preview-layout-btn ${previewLayout === 'stacked' ? 'is-active' : ''}`}
            onClick={() => handleSetPreviewLayout('stacked')}
            title="Stacked top-and-bottom view"
            style={{
              background: previewLayout === 'stacked' ? '#2563eb' : 'transparent',
              color: previewLayout === 'stacked' ? '#fff' : '#94a3b8',
              border: 'none',
              borderRadius: 2,
              padding: '2px 6px',
              fontSize: 10,
              fontWeight: 600,
              cursor: 'pointer'
            }}
          >
            Stacked
          </button>
        </div>
      </div>

      {/* When in MultiView tab, show layer pills right above canvas */}
      {isMultiViewTab && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 4, overflowX: 'auto', padding: '2px 0 6px' }}>
          <span style={{ fontSize: 10, color: '#94a3b8', fontWeight: 600, marginRight: 2 }}>Edit Layer:</span>
          {Array.from({ length: 10 }, (_, i) => i + 1).map((idx) => {
            const layerCfg = input.source.multiview?.layers.find((l) => l.index === idx)
            const isAssigned = Boolean(layerCfg?.enabled && layerCfg?.inputId)
            return (
              <button
                key={idx}
                type="button"
                onClick={() => setSelectedMvLayerIndex(idx)}
                style={{
                  padding: '2px 6px',
                  fontSize: 10,
                  fontWeight: selectedMvLayerIndex === idx ? 700 : 500,
                  borderRadius: 3,
                  border: selectedMvLayerIndex === idx ? '1px solid #38bdf8' : '1px solid #283444',
                  background: selectedMvLayerIndex === idx ? '#0284c7' : isAssigned ? '#1e293b' : '#0f141d',
                  color: selectedMvLayerIndex === idx ? '#fff' : isAssigned ? '#e2e8f0' : '#64748b',
                  cursor: 'pointer'
                }}
                title={isAssigned ? `Layer ${idx} (Assigned)` : `Layer ${idx} (Empty)`}
              >
                {idx}
              </button>
            )
          })}
        </div>
      )}

      {/* Live interactive frame */}
      <div
        className="vmix-input-preview__frame"
        ref={previewFrameRef}
        // Keep the preview compositor at a stable native 16:9 surface. The
        // output resolution remains the project setting; only this editor
        // canvas is intentionally fixed for smooth interaction.
        style={{ aspectRatio: '16 / 9' }}
      >
        <canvas
          ref={attachPreview}
          // Keep the interactive settings preview lightweight; the CSS frame
          // scales this native 16:9 surface while the engine uploads far fewer
          // pixels per decoded video frame.
          width={320}
          height={180}
          className="vmix-input-preview__canvas"
        />
        <div
          className="vmix-input-preview__box"
          style={{
            left: `${activeRect.x * 100}%`,
            top: `${activeRect.y * 100}%`,
            width: `${activeRect.width * 100}%`,
            height: `${activeRect.height * 100}%`
          }}
          title={
            isMultiViewTab
              ? `Drag to position MultiView Layer ${selectedMvLayerIndex}`
              : 'Drag to position this input in the frame'
          }
          onPointerDown={beginDrag('move')}
          onPointerMove={moveDrag}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
        >
          <div className="vmix-input-preview__crosshair" />
          {/* 8 resize handles for precision framing */}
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
      </div>
      <div className="vmix-input-preview__toolbar">
        <span className="vmix-input-preview__coords">
          {activeEditingLayerIndex !== null ? `[Layer ${activeEditingLayerIndex}] ` : ''}
          X: {(activeRect.x * 100).toFixed(1)}% Y: {(activeRect.y * 100).toFixed(1)}% | W: {(activeRect.width * 100).toFixed(1)}% H: {(activeRect.height * 100).toFixed(1)}%
        </span>
        <div className="vmix-input-preview__actions">
          <button
            type="button"
            className="vmix-input-preview__btn"
            onClick={() => {
              const centeredRect = {
                ...activeRect,
                x: Math.max(0, (1 - activeRect.width) / 2),
                y: Math.max(0, (1 - activeRect.height) / 2)
              }
              if (activeEditingLayerIndex !== null) {
                dispatch({
                  type: 'multiview/setLayer',
                  inputId: input.id,
                  layerIndex: activeEditingLayerIndex,
                  patch: { rect: centeredRect }
                })
              } else {
                updateLayer({ rect: centeredRect })
              }
            }}
          >
            Center
          </button>
          <button
            type="button"
            className="vmix-input-preview__btn"
            onClick={() => {
              if (activeEditingLayerIndex !== null) {
                dispatch({
                  type: 'multiview/setLayer',
                  inputId: input.id,
                  layerIndex: activeEditingLayerIndex,
                  patch: { rect: { ...FULL_FRAME } }
                })
              } else {
                updateLayer({ rect: { ...FULL_FRAME } })
              }
            }}
          >
            Fit 100%
          </button>
          <button
            type="button"
            className="vmix-input-preview__btn"
            onClick={() => {
              if (activeEditingLayerIndex !== null) {
                dispatch({
                  type: 'multiview/setLayer',
                  inputId: input.id,
                  layerIndex: activeEditingLayerIndex,
                  patch: {
                    rect: { ...FULL_FRAME },
                    crop: { top: 0, right: 0, bottom: 0, left: 0 },
                    opacity: 1,
                    borderRadius: 0
                  }
                })
              } else {
                updateLayer({
                  rect: { ...FULL_FRAME },
                  crop: { ...NO_CROP },
                  adjust: { ...NEUTRAL_ADJUST },
                  chromaKey: { ...DISABLED_CHROMA },
                  opacity: 1,
                  borderRadius: 0
                })
              }
            }}
          >
            Reset All
          </button>
        </div>
      </div>
      <div className="vmix-input-preview__caption">
        {activeEditingLayerIndex !== null
          ? `MultiView Layer ${activeEditingLayerIndex}: Drag frame to move • Drag handles to resize • Stacks Layer 1 (bottom) to Layer 10 (top)`
          : `Drag frame to move • Drag corner/edges to resize${aspectLocked ? ' (Aspect locked)' : ''}`}
      </div>
    </div>
  )

  const renderMultiViewWorkspace = (): React.JSX.Element => {
    const handleApplyTemplate = (tpl: string) => {
      setMvTemplate(tpl)
      const rects = getMultiViewPreset(tpl)
      const newLayers: MultiViewLayerConfig[] = []
      for (let idx = 1; idx <= 10; idx++) {
        const existing = getLayer(idx)
        if (idx <= rects.length) {
          const rect = rects[idx - 1]!
          const assignedInputId = existing.inputId ?? (state.inputs[idx - 1]?.id ?? null)
          newLayers.push({
            ...existing,
            enabled: Boolean(assignedInputId),
            inputId: assignedInputId,
            rect: { ...rect },
            borderRadius: 0
          })
        } else {
          newLayers.push({
            ...existing,
            enabled: existing.inputId ? existing.enabled : false
          })
        }
      }
      dispatch({
        type: 'multiview/update',
        inputId: input.id,
        config: {
          ...mvConfig,
          enabled: true,
          template: tpl,
          layers: newLayers
        }
      })
    }

    const handleAddLayer = () => {
      const targetIdx =
        Array.from({ length: 10 }, (_, i) => i + 1).find((idx) => {
          const lyr = mvLayers.find((l) => l.index === idx)
          return !lyr || !lyr.enabled || !lyr.inputId
        }) ?? 1

      const assignedIds = new Set(
        mvLayers.filter((l) => l.enabled && l.inputId).map((l) => l.inputId!)
      )
      const nextInput = state.inputs.find((inp) => !assignedIds.has(inp.id)) ?? state.inputs[0]

      dispatch({
        type: 'multiview/setLayer',
        inputId: input.id,
        layerIndex: targetIdx,
        patch: {
          inputId: nextInput?.id ?? null,
          enabled: true
        }
      })
      setSelectedMvLayerIndex(targetIdx)
    }

    const handleRemoveLayer = () => {
      dispatch({
        type: 'multiview/setLayer',
        inputId: input.id,
        layerIndex: selectedMvLayerIndex,
        patch: {
          inputId: null,
          enabled: false
        }
      })
    }

    const handleTrackPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
      e.preventDefault()
      e.currentTarget.setPointerCapture(e.pointerId)
      const updateZoom = (clientY: number) => {
        if (!sliderTrackRef.current) return
        const trackBounds = sliderTrackRef.current.getBoundingClientRect()
        if (trackBounds.height <= 0) return
        const frac = 1 - Math.max(0, Math.min(1, (clientY - trackBounds.top) / trackBounds.height))
        const nextZoom = 0.5 + frac * 2.0
        setMvZoom(Number(nextZoom.toFixed(2)))
      }
      updateZoom(e.clientY)

      const onMove = (ev: PointerEvent) => updateZoom(ev.clientY)
      const onUp = () => {
        window.removeEventListener('pointermove', onMove)
        window.removeEventListener('pointerup', onUp)
      }
      window.addEventListener('pointermove', onMove)
      window.addEventListener('pointerup', onUp)
    }

    const outW = state.output.width || 1920
    const outH = state.output.height || 1080

    const handleRotate90 = () => {
      const lyr = getLayer(selectedMvLayerIndex)
      if (!lyr.enabled || !lyr.inputId) return
      const cx = lyr.rect.x + lyr.rect.width / 2
      const cy = lyr.rect.y + lyr.rect.height / 2
      const newPixelW = lyr.rect.height * outH
      const newPixelH = lyr.rect.width * outW
      const newW = Math.min(1, newPixelW / outW)
      const newH = Math.min(1, newPixelH / outH)
      const newX = Math.max(0, Math.min(1 - newW, cx - newW / 2))
      const newY = Math.max(0, Math.min(1 - newH, cy - newH / 2))
      dispatch({
        type: 'multiview/setLayer',
        inputId: input.id,
        layerIndex: selectedMvLayerIndex,
        patch: { rect: { x: newX, y: newY, width: newW, height: newH } }
      })
    }

    const handleToggleLock = () => {
      setLockedLayers((prev) => {
        const next = new Set(prev)
        if (next.has(selectedMvLayerIndex)) next.delete(selectedMvLayerIndex)
        else next.add(selectedMvLayerIndex)
        return next
      })
    }

    const handlePixelChange = (prop: 'x' | 'y' | 'w' | 'h', pxValue: number) => {
      const lyr = getLayer(selectedMvLayerIndex)
      const nextRect = { ...lyr.rect }
      if (prop === 'x') nextRect.x = pxValue / outW
      if (prop === 'y') nextRect.y = pxValue / outH
      if (prop === 'w') nextRect.width = Math.max(0.01, pxValue / outW)
      if (prop === 'h') nextRect.height = Math.max(0.01, pxValue / outH)
      dispatch({
        type: 'multiview/setLayer',
        inputId: input.id,
        layerIndex: selectedMvLayerIndex,
        patch: { rect: nextRect }
      })
    }

    const handleCropPixelChange = (edge: 'left' | 'top' | 'right' | 'bottom', pxValue: number) => {
      const lyr = getLayer(selectedMvLayerIndex)
      const isH = edge === 'left' || edge === 'right'
      const norm = Math.max(0, Math.min(0.5, pxValue / (isH ? outW : outH)))
      dispatch({
        type: 'multiview/setLayer',
        inputId: input.id,
        layerIndex: selectedMvLayerIndex,
        patch: { crop: { ...lyr.crop, [edge]: norm } }
      })
    }

    const handleBorderChange = (
      borderPatch: Partial<{ enabled: boolean; thickness: number; radius: number; color: string }>
    ) => {
      const lyr = getLayer(selectedMvLayerIndex)
      const currentBorder = lyr.border ?? { enabled: false, color: '#ffffff', thickness: 2, radius: 0 }
      const nextBorder = { ...currentBorder, ...borderPatch }
      dispatch({
        type: 'multiview/setLayer',
        inputId: input.id,
        layerIndex: selectedMvLayerIndex,
        patch: {
          border: nextBorder,
          borderRadius: nextBorder.radius
        }
      })
    }

    const handleMoveLayer = (fromIdx: number, direction: 'up' | 'down') => {
      const toIdx = direction === 'up' ? fromIdx + 1 : fromIdx - 1
      if (toIdx < 1 || toIdx > 10) return
      const layerA = getLayer(fromIdx)
      const layerB = getLayer(toIdx)
      const nextLayers: MultiViewLayerConfig[] = []
      for (let idx = 1; idx <= 10; idx++) {
        if (idx === fromIdx) {
          nextLayers.push({ ...layerB, index: fromIdx, id: `mv-${input.id}-${fromIdx}` })
        } else if (idx === toIdx) {
          nextLayers.push({ ...layerA, index: toIdx, id: `mv-${input.id}-${toIdx}` })
        } else {
          nextLayers.push(getLayer(idx))
        }
      }
      dispatch({
        type: 'multiview/update',
        inputId: input.id,
        config: {
          ...mvConfig,
          layers: nextLayers
        }
      })
      setSelectedMvLayerIndex(toIdx)
    }

    const handleExportLayout = () => {
      const data = JSON.stringify(
        {
          version: 1,
          name: `${input.name} MultiView Layout`,
          layers: Array.from({ length: 10 }, (_, i) => getLayer(i + 1))
        },
        null,
        2
      )
      const blob = new Blob([data], { type: 'application/json' })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `openmix-multiview-${input.name.toLowerCase().replace(/[^a-z0-9]/g, '_')}.json`
      a.click()
      URL.revokeObjectURL(url)
    }

    const handleImportLayout = () => {
      const inputEl = document.createElement('input')
      inputEl.type = 'file'
      inputEl.accept = '.json'
      inputEl.onchange = (e) => {
        const file = (e.target as HTMLInputElement).files?.[0]
        if (!file) return
        const reader = new FileReader()
        reader.onload = (re) => {
          try {
            const parsed = JSON.parse(String(re.target?.result))
            if (Array.isArray(parsed.layers)) {
              const newLayers: MultiViewLayerConfig[] = []
              for (let idx = 1; idx <= 10; idx++) {
                const imported =
                  parsed.layers.find((l: MultiViewLayerConfig) => l.index === idx) ||
                  parsed.layers[idx - 1]
                if (imported) {
                  newLayers.push({
                    ...getLayer(idx),
                    ...imported,
                    index: idx,
                    id: `mv-${input.id}-${idx}`
                  })
                } else {
                  newLayers.push(getLayer(idx))
                }
              }
              dispatch({
                type: 'multiview/update',
                inputId: input.id,
                config: {
                  ...mvConfig,
                  enabled: true,
                  layers: newLayers
                }
              })
            }
          } catch (err) {
            console.error('Failed to import MultiView layout:', err)
          }
        }
        reader.readAsText(file)
      }
      inputEl.click()
    }

    const selectedLayer = getLayer(selectedMvLayerIndex)
    const thumbPercent = Math.max(0, Math.min(100, ((mvZoom - 0.5) / 2.0) * 100))

    return (
      <div className="vmix-mv-workspace">
        {/* Top Half: 10 Layer Rows (Left) & Templates Presets Container (Right) */}
        <div className="vmix-mv-top-half">
          {/* Left Column: 10 Layer rows */}
          <div className="vmix-mv-layers-col">
            {Array.from({ length: 10 }, (_, i) => i + 1).map((idx) => {
              const lyr = getLayer(idx)
              const isSelected = selectedMvLayerIndex === idx
              return (
                <div
                  key={idx}
                  className={`vmix-mv-row ${isSelected ? 'is-selected' : ''}`}
                  onClick={() => setSelectedMvLayerIndex(idx)}
                >
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 1, marginRight: 2 }}>
                    <button
                      type="button"
                      disabled={idx === 10}
                      onClick={(e) => {
                        e.stopPropagation()
                        handleMoveLayer(idx, 'up')
                      }}
                      style={{
                        background: 'none',
                        border: 'none',
                        color: idx === 10 ? '#475569' : '#38bdf8',
                        fontSize: 9,
                        cursor: idx === 10 ? 'default' : 'pointer',
                        padding: 0,
                        lineHeight: 1
                      }}
                      title={`Move Layer ${idx} up in Z-order`}
                    >
                      ▲
                    </button>
                    <button
                      type="button"
                      disabled={idx === 1}
                      onClick={(e) => {
                        e.stopPropagation()
                        handleMoveLayer(idx, 'down')
                      }}
                      style={{
                        background: 'none',
                        border: 'none',
                        color: idx === 1 ? '#475569' : '#38bdf8',
                        fontSize: 9,
                        cursor: idx === 1 ? 'default' : 'pointer',
                        padding: 0,
                        lineHeight: 1
                      }}
                      title={`Move Layer ${idx} down in Z-order`}
                    >
                      ▼
                    </button>
                  </div>
                  <span className="vmix-mv-row-num" title={`Layer ${idx} (Z-Index ${idx})`}>
                    {idx}
                  </span>
                  <input
                    type="checkbox"
                    className="vmix-mv-row-check"
                    checked={lyr.enabled}
                    onChange={(e) => {
                      e.stopPropagation()
                      dispatch({
                        type: 'multiview/setLayer',
                        inputId: input.id,
                        layerIndex: idx,
                        patch: { enabled: e.target.checked }
                      })
                    }}
                    title={lyr.enabled ? `Disable Layer ${idx}` : `Enable Layer ${idx}`}
                  />
                  <select
                    className="vmix-mv-row-select"
                    value={lyr.inputId ?? ''}
                    onClick={(e) => e.stopPropagation()}
                    onChange={(e) => {
                      const val = e.target.value || null
                      dispatch({
                        type: 'multiview/setLayer',
                        inputId: input.id,
                        layerIndex: idx,
                        patch: {
                          inputId: val,
                          enabled: Boolean(val)
                        }
                      })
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
                    style={{ width: 84, flexShrink: 0, fontSize: 10.5, padding: '2px 4px' }}
                    value={lyr.fit ?? 'cover'}
                    onClick={(e) => e.stopPropagation()}
                    onChange={(e) => {
                      dispatch({
                        type: 'multiview/setLayer',
                        inputId: input.id,
                        layerIndex: idx,
                        patch: { fit: e.target.value as LayerFit }
                      })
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
                    onClick={(e) => {
                      e.stopPropagation()
                      setSelectedMvLayerIndex(idx)
                      setPositionLayerTarget(idx)
                      setActiveTab('position')
                    }}
                    title={`Edit position, scale, crop and border for Layer ${idx} (vMix User Guide p. 78-80)`}
                  >
                    Edit
                  </button>
                </div>
              )
            })}
          </div>

          {/* Right Column: Templates Box + Add / Remove / Import / Export */}
          <div className="vmix-mv-templates-col">
            <div className="vmix-mv-templates-box">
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
            <div className="vmix-mv-actions-row" style={{ display: 'flex', gap: 6 }}>
              <button
                type="button"
                className="vmix-dialog-btn"
                style={{ padding: '3px 12px', fontSize: 11 }}
                onClick={handleImportLayout}
                title="Import layout from file (vMix User Guide p. 79)"
              >
                Import
              </button>
              <button
                type="button"
                className="vmix-dialog-btn"
                style={{ padding: '3px 12px', fontSize: 11 }}
                onClick={handleExportLayout}
                title="Export layout to file (vMix User Guide p. 79)"
              >
                Export
              </button>
              <button
                type="button"
                className="vmix-dialog-btn"
                style={{ padding: '3px 12px', fontSize: 11 }}
                onClick={handleAddLayer}
                title="Add next input to next available layer slot"
              >
                Add
              </button>
              <button
                type="button"
                className="vmix-dialog-btn"
                style={{ padding: '3px 12px', fontSize: 11 }}
                onClick={handleRemoveLayer}
                title={`Clear Layer ${selectedMvLayerIndex}`}
              >
                Remove
              </button>
            </div>
          </div>
        </div>

        {/* Bottom Half: Large Live Preview & Far Right Vertical Zoom Slider */}
        <div className="vmix-mv-bottom-half">
          {/* vMix 29 Layer Designer Toolbar */}
          <div
            className="vmix-layer-designer-toolbar"
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '6px 12px',
              background: '#0f172a',
              borderTop: '1px solid #1e293b',
              borderBottom: '1px solid #1e293b',
              fontSize: 11,
              gap: 8,
              flexWrap: 'wrap'
            }}
          >
            {/* Mode selection: Move, Crop, Border */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
              <span style={{ fontWeight: 700, color: '#94a3b8', marginRight: 2, fontSize: 10 }}>MODE:</span>
              <button
                type="button"
                className={`vmix-designer-tab-btn ${designerMode === 'move' ? 'is-active' : ''}`}
                onClick={() => setDesignerMode('move')}
                style={{
                  padding: '2px 8px',
                  background: designerMode === 'move' ? '#0284c7' : '#1e293b',
                  color: designerMode === 'move' ? '#ffffff' : '#94a3b8',
                  border: '1px solid #334155',
                  borderRadius: 3,
                  cursor: 'pointer',
                  fontWeight: designerMode === 'move' ? 700 : 500,
                  fontSize: 11
                }}
              >
                Move
              </button>
              <button
                type="button"
                className={`vmix-designer-tab-btn ${designerMode === 'crop' ? 'is-active' : ''}`}
                onClick={() => setDesignerMode('crop')}
                style={{
                  padding: '2px 8px',
                  background: designerMode === 'crop' ? '#0284c7' : '#1e293b',
                  color: designerMode === 'crop' ? '#ffffff' : '#94a3b8',
                  border: '1px solid #334155',
                  borderRadius: 3,
                  cursor: 'pointer',
                  fontWeight: designerMode === 'crop' ? 700 : 500,
                  fontSize: 11
                }}
              >
                Crop
              </button>
              <button
                type="button"
                className={`vmix-designer-tab-btn ${designerMode === 'border' ? 'is-active' : ''}`}
                onClick={() => setDesignerMode('border')}
                style={{
                  padding: '2px 8px',
                  background: designerMode === 'border' ? '#0284c7' : '#1e293b',
                  color: designerMode === 'border' ? '#ffffff' : '#94a3b8',
                  border: '1px solid #334155',
                  borderRadius: 3,
                  cursor: 'pointer',
                  fontWeight: designerMode === 'border' ? 700 : 500,
                  fontSize: 11
                }}
              >
                Border
              </button>
            </div>

            {/* Mode Specific Direct Numeric Inputs in Pixels */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              {designerMode === 'move' && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                  <label style={{ color: '#94a3b8', fontSize: 10.5 }}>X:</label>
                  <input
                    type="number"
                    style={{ width: 50, background: '#0b1118', border: '1px solid #334155', color: '#fff', padding: '2px 4px', borderRadius: 3, fontSize: 11 }}
                    value={Math.round(selectedLayer.rect.x * outW)}
                    onChange={(e) => handlePixelChange('x', parseFloat(e.target.value) || 0)}
                  />
                  <label style={{ color: '#94a3b8', fontSize: 10.5 }}>Y:</label>
                  <input
                    type="number"
                    style={{ width: 50, background: '#0b1118', border: '1px solid #334155', color: '#fff', padding: '2px 4px', borderRadius: 3, fontSize: 11 }}
                    value={Math.round(selectedLayer.rect.y * outH)}
                    onChange={(e) => handlePixelChange('y', parseFloat(e.target.value) || 0)}
                  />
                  <label style={{ color: '#94a3b8', fontSize: 10.5 }}>W:</label>
                  <input
                    type="number"
                    style={{ width: 50, background: '#0b1118', border: '1px solid #334155', color: '#fff', padding: '2px 4px', borderRadius: 3, fontSize: 11 }}
                    value={Math.round(selectedLayer.rect.width * outW)}
                    onChange={(e) => handlePixelChange('w', parseFloat(e.target.value) || 1)}
                  />
                  <label style={{ color: '#94a3b8', fontSize: 10.5 }}>H:</label>
                  <input
                    type="number"
                    style={{ width: 50, background: '#0b1118', border: '1px solid #334155', color: '#fff', padding: '2px 4px', borderRadius: 3, fontSize: 11 }}
                    value={Math.round(selectedLayer.rect.height * outH)}
                    onChange={(e) => handlePixelChange('h', parseFloat(e.target.value) || 1)}
                  />
                  <span style={{ color: '#64748b', fontSize: 10 }}>px</span>
                </div>
              )}

              {designerMode === 'crop' && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                  <label style={{ color: '#94a3b8', fontSize: 10.5 }}>Left:</label>
                  <input
                    type="number"
                    style={{ width: 44, background: '#0b1118', border: '1px solid #334155', color: '#fff', padding: '2px 4px', borderRadius: 3, fontSize: 11 }}
                    value={Math.round(selectedLayer.crop.left * outW)}
                    onChange={(e) => handleCropPixelChange('left', parseFloat(e.target.value) || 0)}
                  />
                  <label style={{ color: '#94a3b8', fontSize: 10.5 }}>Top:</label>
                  <input
                    type="number"
                    style={{ width: 44, background: '#0b1118', border: '1px solid #334155', color: '#fff', padding: '2px 4px', borderRadius: 3, fontSize: 11 }}
                    value={Math.round(selectedLayer.crop.top * outH)}
                    onChange={(e) => handleCropPixelChange('top', parseFloat(e.target.value) || 0)}
                  />
                  <label style={{ color: '#94a3b8', fontSize: 10.5 }}>Right:</label>
                  <input
                    type="number"
                    style={{ width: 44, background: '#0b1118', border: '1px solid #334155', color: '#fff', padding: '2px 4px', borderRadius: 3, fontSize: 11 }}
                    value={Math.round(selectedLayer.crop.right * outW)}
                    onChange={(e) => handleCropPixelChange('right', parseFloat(e.target.value) || 0)}
                  />
                  <label style={{ color: '#94a3b8', fontSize: 10.5 }}>Bottom:</label>
                  <input
                    type="number"
                    style={{ width: 44, background: '#0b1118', border: '1px solid #334155', color: '#fff', padding: '2px 4px', borderRadius: 3, fontSize: 11 }}
                    value={Math.round(selectedLayer.crop.bottom * outH)}
                    onChange={(e) => handleCropPixelChange('bottom', parseFloat(e.target.value) || 0)}
                  />
                  <span style={{ color: '#64748b', fontSize: 10 }}>px</span>
                </div>
              )}

              {designerMode === 'border' && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 4, cursor: 'pointer', fontSize: 11 }}>
                    <input
                      type="checkbox"
                      checked={Boolean(selectedLayer.border?.enabled)}
                      onChange={(e) => handleBorderChange({ enabled: e.target.checked })}
                    />
                    <span style={{ color: '#94a3b8' }}>On</span>
                  </label>
                  <label style={{ color: '#94a3b8', fontSize: 10.5 }}>Thick:</label>
                  <input
                    type="number"
                    min={0}
                    max={50}
                    style={{ width: 42, background: '#0b1118', border: '1px solid #334155', color: '#fff', padding: '2px 4px', borderRadius: 3, fontSize: 11 }}
                    value={selectedLayer.border?.thickness ?? 2}
                    onChange={(e) => handleBorderChange({ thickness: parseFloat(e.target.value) || 0 })}
                  />
                  <label style={{ color: '#94a3b8', fontSize: 10.5 }}>Radius:</label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    style={{ width: 42, background: '#0b1118', border: '1px solid #334155', color: '#fff', padding: '2px 4px', borderRadius: 3, fontSize: 11 }}
                    value={selectedLayer.border?.radius ?? selectedLayer.borderRadius ?? 0}
                    onChange={(e) => handleBorderChange({ radius: parseFloat(e.target.value) || 0 })}
                  />
                  <input
                    type="color"
                    value={selectedLayer.border?.color ?? '#ffffff'}
                    onChange={(e) => handleBorderChange({ color: e.target.value })}
                    style={{ width: 24, height: 20, border: 'none', background: 'none', cursor: 'pointer' }}
                    title="Border Color"
                  />
                </div>
              )}
            </div>

            {/* Actions: Rotate 90, Lock */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <button
                type="button"
                className="vmix-dialog-btn"
                onClick={handleRotate90}
                title="Rotate selected layer 90 degrees clockwise (vMix 29 Layer Designer)"
                style={{ padding: '2px 8px', fontSize: 11 }}
              >
                Rotate 90
              </button>
              <button
                type="button"
                className={`vmix-dialog-btn ${lockedLayers.has(selectedMvLayerIndex) ? 'is-active' : ''}`}
                onClick={handleToggleLock}
                title={lockedLayers.has(selectedMvLayerIndex) ? 'Unlock layer movement' : 'Lock layer from mouse dragging'}
                style={{
                  padding: '2px 8px',
                  fontSize: 11,
                  background: lockedLayers.has(selectedMvLayerIndex) ? '#eab308' : undefined,
                  color: lockedLayers.has(selectedMvLayerIndex) ? '#000000' : undefined
                }}
              >
                {lockedLayers.has(selectedMvLayerIndex) ? <IconLock size={12} /> : <IconUnlock size={12} />}
                <span style={{ marginLeft: 4 }}>{lockedLayers.has(selectedMvLayerIndex) ? 'Locked' : 'Lock'}</span>
              </button>
            </div>
          </div>

          <div
            className="vmix-mv-preview-container"
            onClick={(e) => {
              if (!previewFrameRef.current) return
              const bounds = previewFrameRef.current.getBoundingClientRect()
              const clickX = (e.clientX - bounds.left) / bounds.width
              const clickY = (e.clientY - bounds.top) / bounds.height
              for (let i = 10; i >= 1; i--) {
                const l = getLayer(i)
                if (l.enabled && l.inputId) {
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
                ref={attachPreview}
                width={640}
                height={360}
                style={{ width: '100%', height: '100%', display: 'block', objectFit: 'contain' }}
              />
              {/* Magnetic Alignment Green Guide Lines (vMix 29 Layer Designer) */}
              {snapLines.vertical !== null && (
                <div
                  style={{
                    position: 'absolute',
                    left: `${snapLines.vertical * 100}%`,
                    top: 0,
                    bottom: 0,
                    width: 1.5,
                    background: '#22c55e',
                    boxShadow: '0 0 6px #22c55e',
                    zIndex: 40,
                    pointerEvents: 'none'
                  }}
                />
              )}
              {snapLines.horizontal !== null && (
                <div
                  style={{
                    position: 'absolute',
                    top: `${snapLines.horizontal * 100}%`,
                    left: 0,
                    right: 0,
                    height: 1.5,
                    background: '#22c55e',
                    boxShadow: '0 0 6px #22c55e',
                    zIndex: 40,
                    pointerEvents: 'none'
                  }}
                />
              )}
              {/* Interactive Bounding Box for Selected Layer */}
              {selectedLayer.enabled && selectedLayer.inputId && (
                <div
                  className="vmix-input-preview__box"
                  style={{
                    position: 'absolute',
                    left: `${selectedLayer.rect.x * 100}%`,
                    top: `${selectedLayer.rect.y * 100}%`,
                    width: `${selectedLayer.rect.width * 100}%`,
                    height: `${selectedLayer.rect.height * 100}%`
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
                {Array.from({ length: 21 }).map((_, i) => (
                  <div key={i} className="vmix-mv-slider-tick" />
                ))}
              </div>
              <div
                className="vmix-mv-slider-thumb"
                style={{ top: `${100 - thumbPercent}%` }}
              />
            </div>
          </div>
        </div>
      </div>
    )
  }

  return (
    <DraggableModalWindow
        title={`Input Settings — ${input.name}`}
        titleExtra={
          <>
            {isLiveOnProgram && <span className="vmix-badge-live">PROGRAM</span>}
            {isLiveOnPreview && <span className="vmix-badge-preview">PREVIEW</span>}
          </>
        }
        storageKey="input_settings_modal"
        initialWidth={1120}
        initialHeight={740}
        minWidth={720}
        minHeight={500}
        className="vmix-modal-window--input-settings"
        onClose={onClose}
        footer={
          <div className="vmix-modal-footer">
            <button className="vmix-dialog-btn vmix-dialog-btn--ok" onClick={onClose}>
              Close
            </button>
          </div>
        }
      >
        <div className="vmix-settings-layout">
          {/* Settings Tabs Sidebar */}
          <div
            className="vmix-settings-sidebar"
            style={{ width: `${sidebarWidth}px`, flexShrink: 0 }}
          >
            {/* Input Header at top of sidebar */}
            <div
              style={{
                padding: '10px 12px',
                borderBottom: '1px solid #283444',
                background: '#0e121a',
                display: 'flex',
                flexDirection: 'column',
                gap: 3,
                flexShrink: 0
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <span style={{ fontSize: 10, fontWeight: 800, color: '#38bdf8', letterSpacing: 0.5, textTransform: 'uppercase' }}>
                  Input #{state.inputs.findIndex((i) => i.id === input.id) + 1}
                </span>
                <div style={{ display: 'flex', gap: 4 }}>
                  {isLiveOnProgram && <span className="vmix-badge-live" style={{ fontSize: 9, padding: '1px 4px' }}>PGM</span>}
                  {isLiveOnPreview && <span className="vmix-badge-preview" style={{ fontSize: 9, padding: '1px 4px' }}>PVW</span>}
                </div>
              </div>
              <div
                style={{
                  fontSize: 12,
                  fontWeight: 700,
                  color: '#f8fafc',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis'
                }}
                title={input.name}
              >
                {input.name}
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 9.5, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: 0.3 }}>
                <span>{input.kind} Source</span>
                <span style={{ color: '#38bdf8', fontWeight: 800, letterSpacing: 0.5 }}>•</span>
                <span style={{ color: '#e2e8f0', fontWeight: 800 }}>
                  Settings profile: {settingsProfile === 'audio' ? 'Audio' : settingsProfile === 'text' ? 'Text/Graphics' : settingsProfile === 'scripture' ? 'Scripture' : 'Visual Media'}
                </span>
              </div>
            </div>
            {settingsTabGroups.map((group) => (
              <div key={group.section} style={{ paddingTop: 8 }}>
                <div style={{ padding: '0 12px 4px', color: '#64748b', fontSize: 9, fontWeight: 800, letterSpacing: 0.8, textTransform: 'uppercase' }}>
                  {group.label}
                </div>
                {group.tabs.map(renderSettingsTab)}
              </div>
            ))}

            {/* Copy From button pinned at bottom of sidebar (vMix User Guide p. 82-83) */}
            <div style={{ marginTop: 'auto', paddingTop: 10, borderTop: '1px solid #1f2937' }}>
              <button
                type="button"
                className="vmix-dialog-btn"
                style={{
                  width: '100%',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 6,
                  padding: '6px 10px',
                  fontSize: 11,
                  fontWeight: 600,
                  backgroundColor: '#1f2937',
                  borderColor: '#374151'
                }}
                onClick={() => {
                  const defaultSource = state.inputs.find((i) => i.id !== input.id)?.id ?? ''
                  setCopyFromSourceId(defaultSource)
                  setShowCopyFromModal(true)
                }}
                title="Copy settings from another input (Triggers, MultiView, Colour, Position)"
              >
                Copy From...
              </button>
            </div>
          </div>

          {/* Resizable Divider between Sidebar and Right Area */}
          <PanelDivider
            direction="vertical"
            title="Drag left or right to resize sidebar (Double-click to reset)"
            onDelta={(dx) => {
              setSidebarWidth((prev) => {
                const next = Math.min(420, Math.max(160, prev + dx))
                try {
                  localStorage.setItem('openmix_panel_input_settings_sidebar_width', String(Math.round(next)))
                } catch {}
                return next
              })
            }}
            onReset={() => {
              setSidebarWidth(220)
              try {
                localStorage.removeItem('openmix_panel_input_settings_sidebar_width')
              } catch {}
            }}
          />

          {/* Right Area: Dedicated MultiView Workspace OR Preview Panel + Settings Content */}
          {activeTab === 'multiview' ? (
            renderMultiViewWorkspace()
          ) : (
            <div
              className="vmix-input-settings-right-area"
              style={{
                flex: 1,
                minWidth: 0,
                minHeight: 0,
                display: 'flex',
                flexDirection: previewLayout === 'columns' ? 'row' : 'column',
                overflow: 'hidden'
              }}
            >
            {/* Live Preview Panel */}
            <div
              className="vmix-input-preview-panel"
              style={{
                ...(previewLayout === 'columns'
                  ? { width: `${previewWidth}px`, flexShrink: 0, borderRight: '1px solid #283241' }
                  : { height: `${previewHeight}px`, flexShrink: 0, borderBottom: '1px solid #283241' }),
                display: 'flex',
                flexDirection: 'column'
              }}
            >
              {renderPreview()}
            </div>

            {/* Resizable Divider between Preview Panel and Settings Content */}
            <PanelDivider
              direction={previewLayout === 'columns' ? 'vertical' : 'horizontal'}
              title={
                previewLayout === 'columns'
                  ? 'Drag to resize preview width (Double-click to reset)'
                  : 'Drag to resize preview height (Double-click to reset)'
              }
              onDelta={(delta) => {
                if (previewLayout === 'columns') {
                  setPreviewWidth((prev) => {
                    const next = Math.min(750, Math.max(260, prev + delta))
                    try {
                      localStorage.setItem('openmix_input_settings_preview_width', String(Math.round(next)))
                    } catch {}
                    return next
                  })
                } else {
                  setPreviewHeight((prev) => {
                    const next = Math.min(550, Math.max(160, prev + delta))
                    try {
                      localStorage.setItem('openmix_input_settings_preview_height', String(Math.round(next)))
                    } catch {}
                    return next
                  })
                }
              }}
              onReset={() => {
                if (previewLayout === 'columns') {
                  setPreviewWidth(440)
                  try {
                    localStorage.removeItem('openmix_input_settings_preview_width')
                  } catch {}
                } else {
                  setPreviewHeight(260)
                  try {
                    localStorage.removeItem('openmix_input_settings_preview_height')
                  } catch {}
                }
              }}
            />

            {/* Settings Tab Content */}
            <div className="vmix-settings-content" style={{ flex: 1, minWidth: 0, minHeight: 0, overflowY: 'auto' }}>
            {/* ---------------------------------------------------- GENERAL TAB */}
            {activeTab === 'general' && (
              <div>
                <h3 className="vmix-section-heading">General Settings</h3>

                <div className="vmix-control-card">
                  <div className="vmix-control-card-title">Input Properties</div>
                  <div className="vmix-form-group">
                    <label>Name</label>
                    <input
                      type="text"
                      value={input.name}
                      onChange={(e) =>
                        dispatch({ type: 'input/rename', inputId: input.id, name: e.target.value })
                      }
                    />
                  </div>
                  <div className="vmix-form-group">
                    <label>Input Type</label>
                    <input type="text" readOnly value={input.kind.toUpperCase()} />
                  </div>
                  {input.source.filePath && (
                    <div className="vmix-form-group">
                      <label>Source File</label>
                      <input type="text" readOnly value={input.source.filePath} />
                    </div>
                  )}
                  {input.source.deviceId && (
                    <div className="vmix-form-group">
                      <label>Device ID</label>
                      <input type="text" readOnly value={input.source.deviceId} />
                    </div>
                  )}
                  {input.source.displaySourceId && (
                    <div className="vmix-form-group">
                      <label>Screen / Window Source</label>
                      <input type="text" readOnly value={input.source.displaySourceId} />
                    </div>
                  )}
                </div>

                {input.kind === 'colour' && (
                  <div className="vmix-control-card">
                    <div className="vmix-control-card-title">Colour Solid</div>
                    <div className="vmix-form-group">
                      <label>Background Colour</label>
                      <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                        <input
                          type="color"
                          value={input.source.colour ?? '#000000'}
                          onChange={(e) =>
                            dispatch({
                              type: 'input/patch',
                              inputId: input.id,
                              patch: { source: { ...input.source, colour: e.target.value } }
                            })
                          }
                          style={{ width: 44, height: 32, cursor: 'pointer', padding: 0 }}
                        />
                        <span style={{ fontFamily: 'monospace' }}>
                          {input.source.colour ?? '#000000'}
                        </span>
                      </div>
                    </div>
                  </div>
                )}

                {input.kind === 'countdown' && (
                  <div className="vmix-control-card">
                    <div className="vmix-control-card-title">Countdown Timer</div>
                    <div className="vmix-form-group">
                      <label>Duration: {input.source.countdownSeconds ?? 300} seconds</label>
                      <div className="vmix-preset-grid">
                        {[60, 120, 300, 600, 900, 1800].map((sec) => (
                          <button
                            key={sec}
                            className={`vmix-preset-btn ${
                              (input.source.countdownSeconds ?? 300) === sec ? 'is-active' : ''
                            }`}
                            onClick={() =>
                              dispatch({
                                type: 'input/patch',
                                inputId: input.id,
                                patch: { source: { ...input.source, countdownSeconds: sec } }
                              })
                            }
                          >
                            {sec / 60} min
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                )}

                <div className="vmix-control-card">
                  <div className="vmix-control-card-title">Playback & Bus Actions</div>
                  <div className="vmix-button-row" style={{ flexWrap: 'wrap' }}>
                    <button
                      className={`vmix-dialog-btn ${input.paused ? 'is-active' : ''}`}
                      onClick={() => dispatch({ type: 'input/togglePause', inputId: input.id })}
                    >
                      {input.paused ? 'Resume Playback' : 'Live Pause'}
                    </button>
                    {(input.kind === 'file' || input.kind === 'audio') && (
                      <button
                        className={`vmix-dialog-btn ${input.loop ? 'is-active' : ''}`}
                        onClick={() => dispatch({ type: 'input/toggleLoop', inputId: input.id })}
                      >
                        {input.loop ? 'Loop: ON' : 'Loop: OFF'}
                      </button>
                    )}
                    <button
                      className="vmix-dialog-btn"
                      onClick={() => dispatch({ type: 'layer/sendToPreview', inputId: input.id })}
                    >
                      Send to Preview
                    </button>
                    <button
                      className="vmix-dialog-btn"
                      onClick={() => dispatch({ type: 'layer/sendToProgram', inputId: input.id })}
                    >
                      Send to Program
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* ------------------------------------------- POSITION & TRANSFORM TAB */}
            {activeTab === 'position' && (
              <div>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
                  <h3 className="vmix-section-heading" style={{ margin: 0 }}>Position & Transform</h3>
                  {typeof positionTarget === 'number' && (
                    <button
                      type="button"
                      className="vmix-dialog-btn"
                      style={{ fontSize: 11, background: '#0284c7', borderColor: '#38bdf8', color: '#fff', padding: '3px 10px' }}
                      onClick={() => setActiveTab('multiview')}
                    >
                      ◄ Return to Multi View
                    </button>
                  )}
                </div>

                {/* Target Selector Bar */}
                <div className="vmix-control-card" style={{ marginBottom: 12 }}>
                  <div className="vmix-form-group" style={{ display: 'flex', alignItems: 'center', gap: 10, margin: 0 }}>
                    <label style={{ margin: 0, fontWeight: 700, whiteSpace: 'nowrap' }}>Editing Target:</label>
                    <select
                      value={positionTarget === 'main' ? 'main' : String(positionTarget)}
                      onChange={(e) => {
                        const val = e.target.value
                        if (val === 'main') {
                          setPositionLayerTarget('main')
                        } else {
                          const num = parseInt(val, 10)
                          setPositionLayerTarget(num)
                          setSelectedMvLayerIndex(num)
                        }
                      }}
                      style={{
                        background: '#0f172a',
                        color: '#f8fafc',
                        border: '1px solid #38bdf8',
                        borderRadius: 3,
                        padding: '4px 10px',
                        fontWeight: 600,
                        flex: 1
                      }}
                    >
                      <option value="main">Main Input ({input.name})</option>
                      {Array.from({ length: 10 }, (_, i) => i + 1).map((idx) => {
                        const lyr = getLayer(idx)
                        const assignedInp = state.inputs.find((inp) => inp.id === lyr.inputId)
                        return (
                          <option key={idx} value={String(idx)}>
                            Layer {idx}: {assignedInp ? assignedInp.name : lyr.inputId ? 'Input' : '(Empty)'} {lyr.enabled ? '✓' : '(Disabled)'}
                          </option>
                        )
                      })}
                    </select>
                  </div>
                </div>

                {/* Aspect ratio lock & Zoom / Scale */}
                <div className="vmix-control-card">
                  <div className="vmix-control-card-title">
                    <span>Scale & Zoom</span>
                    <label
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 6,
                        cursor: 'pointer',
                        textTransform: 'none',
                        color: '#94a3b8',
                        fontWeight: 500
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={aspectLocked}
                        onChange={(e) => setAspectLocked(e.target.checked)}
                      />
                      Lock Aspect Ratio
                    </label>
                  </div>

                  {aspectLocked ? (
                    <PrecisionScrubber
                      label="Zoom"
                      value={currentEditingLayer.rect.width}
                      min={0.1} max={3} step={0.01}
                      unit="%" displayMultiplier={100} defaultValue={1}
                      onChange={(val) => updateCurrentEditingLayer({ rect: { ...currentEditingLayer.rect, width: val, height: val } })}
                      onReset={() => updateCurrentEditingLayer({ rect: { ...currentEditingLayer.rect, width: 1, height: 1 } })}
                    />
                  ) : (
                    <>
                      <PrecisionScrubber
                        label="Scale X"
                        value={currentEditingLayer.rect.width}
                        min={0.1} max={3} step={0.01}
                        unit="%" displayMultiplier={100} defaultValue={1}
                        onChange={(val) => updateCurrentEditingLayer({ rect: { ...currentEditingLayer.rect, width: val } })}
                        onReset={() => updateCurrentEditingLayer({ rect: { ...currentEditingLayer.rect, width: 1 } })}
                      />
                      <PrecisionScrubber
                        label="Scale Y"
                        value={currentEditingLayer.rect.height}
                        min={0.1} max={3} step={0.01}
                        unit="%" displayMultiplier={100} defaultValue={1}
                        onChange={(val) => updateCurrentEditingLayer({ rect: { ...currentEditingLayer.rect, height: val } })}
                        onReset={() => updateCurrentEditingLayer({ rect: { ...currentEditingLayer.rect, height: 1 } })}
                      />
                    </>
                  )}

                  {/* Quick Zoom Buttons */}
                  <div className="vmix-preset-grid">
                    {[50, 75, 100, 125, 150, 200].map((pct) => (
                      <button
                        key={pct}
                        className={`vmix-preset-btn ${
                          Math.round(currentEditingLayer.rect.width * 100) === pct ? 'is-active' : ''
                        }`}
                        onClick={() =>
                          updateCurrentEditingLayer({
                            rect: {
                              ...currentEditingLayer.rect,
                              width: pct / 100,
                              height: aspectLocked ? pct / 100 : currentEditingLayer.rect.height
                            }
                          })
                        }
                      >
                        {pct}%
                      </button>
                    ))}
                  </div>
                </div>

                {/* Pan / Position */}
                <div className="vmix-control-card">
                  <div className="vmix-control-card-title">
                    <span>Position / Pan</span>
                    <button
                      className="vmix-preset-btn"
                      onClick={() =>
                        updateCurrentEditingLayer({
                          rect: {
                            ...currentEditingLayer.rect,
                            x: 0,
                            y: 0
                          }
                        })
                      }
                    >
                      Center (0, 0)
                    </button>
                  </div>

                  <PrecisionScrubber
                    label="Pan X"
                    value={currentEditingLayer.rect.x}
                    min={-1} max={1} step={0.01}
                    unit="%" displayMultiplier={100} defaultValue={0}
                    onChange={(val) => updateCurrentEditingLayer({ rect: { ...currentEditingLayer.rect, x: val } })}
                    onReset={() => updateCurrentEditingLayer({ rect: { ...currentEditingLayer.rect, x: 0 } })}
                  />

                  <PrecisionScrubber
                    label="Pan Y"
                    value={currentEditingLayer.rect.y}
                    min={-1} max={1} step={0.01}
                    unit="%" displayMultiplier={100} defaultValue={0}
                    onChange={(val) => updateCurrentEditingLayer({ rect: { ...currentEditingLayer.rect, y: val } })}
                    onReset={() => updateCurrentEditingLayer({ rect: { ...currentEditingLayer.rect, y: 0 } })}
                  />
                </div>

                {/* Opacity, Blend Mode & Border Radius */}
                <div className="vmix-control-card">
                  <div className="vmix-control-card-title">Opacity & Blend & Corner Rounding</div>

                  <PrecisionScrubber
                    label="Opacity"
                    value={currentEditingLayer.opacity}
                    min={0} max={1} step={0.01}
                    unit="%" displayMultiplier={100} defaultValue={1}
                    onChange={(val) => updateCurrentEditingLayer({ opacity: val })}
                    onReset={() => updateCurrentEditingLayer({ opacity: 1 })}
                  />

                  <div className="vmix-form-group">
                    <label>Blend Mode</label>
                    <select
                      value={currentEditingLayer.blend}
                      onChange={(e) =>
                        updateCurrentEditingLayer({
                          blend: e.target.value as BlendMode
                        })
                      }
                      style={{
                        background: '#1a2230',
                        color: '#f8fafc',
                        border: '1px solid #334155',
                        borderRadius: 3,
                        padding: '6px 10px'
                      }}
                    >
                      <option value="normal">Normal</option>
                      <option value="add">Add (Linear Dodge / Glow)</option>
                      <option value="screen">Screen</option>
                      <option value="multiply">Multiply</option>
                    </select>
                  </div>

                  <PrecisionScrubber
                    label="Corner Rounding"
                    value={currentEditingLayer.borderRadius ?? 0}
                    min={0} max={120} step={1}
                    unit="px" displayMultiplier={1} defaultValue={0}
                    onChange={(val) => updateCurrentEditingLayer({ borderRadius: Math.round(val) })}
                    onReset={() => updateCurrentEditingLayer({ borderRadius: 0 })}
                  />
                  <div className="vmix-preset-grid">
                    {[0, 8, 16, 32, 64, 100].map((r) => (
                      <button
                        key={r}
                        className={`vmix-preset-btn ${
                          (currentEditingLayer.borderRadius ?? 0) === r ? 'is-active' : ''
                        }`}
                        onClick={() => updateCurrentEditingLayer({ borderRadius: r })}
                      >
                        {r === 0 ? 'Square (0)' : r === 100 ? 'Pill (100)' : `${r}px`}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Aspect Fit & Scaling Mode */}
                <div className="vmix-control-card">
                  <div className="vmix-control-card-title">Aspect Fit & Scaling (No Stretch)</div>
                  <div style={{ display: 'flex', gap: 8, marginTop: 6 }}>
                    {(['cover', 'contain', 'stretch'] as const).map((mode) => (
                      <button
                        key={mode}
                        type="button"
                        className={`vmix-preset-btn ${(currentEditingLayer.fit || 'cover') === mode ? 'is-active' : ''}`}
                        style={{ flex: 1, textTransform: 'capitalize' }}
                        onClick={() => updateCurrentEditingLayer({ fit: mode })}
                      >
                        {mode === 'cover' ? 'Cover (Fill / No Stretch)' : mode === 'contain' ? 'Contain (Letterbox)' : 'Stretch'}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Layer Borders (vMix User Guide p. 80) */}
                <div className="vmix-control-card">
                  <div className="vmix-control-card-title">
                    <span>Layer Border</span>
                    <label style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer', color: '#94a3b8', fontSize: 11 }}>
                      <input
                        type="checkbox"
                        checked={Boolean(currentEditingLayer.border?.enabled)}
                        onChange={(e) =>
                          updateCurrentEditingLayer({
                            border: {
                              enabled: e.target.checked,
                              color: currentEditingLayer.border?.color || '#ffffff',
                              thickness: currentEditingLayer.border?.thickness || 4,
                              radius: currentEditingLayer.border?.radius ?? currentEditingLayer.borderRadius ?? 0
                            }
                          })
                        }
                      />
                      Enable Border
                    </label>
                  </div>

                  {currentEditingLayer.border?.enabled && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 8 }}>
                      <div className="vmix-form-group" style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                        <label style={{ width: 80, margin: 0 }}>Colour:</label>
                        <input
                          type="color"
                          value={currentEditingLayer.border?.color || '#ffffff'}
                          onChange={(e) =>
                            updateCurrentEditingLayer({
                              border: {
                                ...currentEditingLayer.border,
                                enabled: true,
                                color: e.target.value,
                                thickness: currentEditingLayer.border?.thickness || 4
                              }
                            })
                          }
                          style={{ width: 44, height: 26, padding: 0, border: '1px solid #38bdf8', borderRadius: 3, cursor: 'pointer', background: '#0f172a' }}
                        />
                        <input
                          type="text"
                          value={currentEditingLayer.border?.color || '#ffffff'}
                          onChange={(e) =>
                            updateCurrentEditingLayer({
                              border: {
                                ...currentEditingLayer.border,
                                enabled: true,
                                color: e.target.value,
                                thickness: currentEditingLayer.border?.thickness || 4
                              }
                            })
                          }
                          style={{ width: 90, padding: '3px 8px', fontSize: 11 }}
                        />
                      </div>

                      <PrecisionScrubber
                        label="Thickness"
                        value={currentEditingLayer.border?.thickness || 4}
                        min={1}
                        max={30}
                        step={1}
                        unit="px"
                        defaultValue={4}
                        onChange={(val) =>
                          updateCurrentEditingLayer({
                            border: {
                              ...currentEditingLayer.border,
                              enabled: true,
                              color: currentEditingLayer.border?.color || '#ffffff',
                              thickness: Math.round(val)
                            }
                          })
                        }
                        onReset={() =>
                          updateCurrentEditingLayer({
                            border: {
                              ...currentEditingLayer.border,
                              enabled: true,
                              color: currentEditingLayer.border?.color || '#ffffff',
                              thickness: 4
                            }
                          })
                        }
                      />

                      <PrecisionScrubber
                        label="Border Radius"
                        value={currentEditingLayer.border?.radius ?? currentEditingLayer.borderRadius ?? 0}
                        min={0}
                        max={100}
                        step={1}
                        unit="px"
                        defaultValue={0}
                        onChange={(val) =>
                          updateCurrentEditingLayer({
                            border: {
                              ...currentEditingLayer.border,
                              enabled: true,
                              color: currentEditingLayer.border?.color || '#ffffff',
                              thickness: currentEditingLayer.border?.thickness || 4,
                              radius: Math.round(val)
                            }
                          })
                        }
                        onReset={() =>
                          updateCurrentEditingLayer({
                            border: {
                              ...currentEditingLayer.border,
                              enabled: true,
                              color: currentEditingLayer.border?.color || '#ffffff',
                              thickness: currentEditingLayer.border?.thickness || 4,
                              radius: 0
                            }
                          })
                        }
                      />
                    </div>
                  )}
                </div>

                {/* Quick Transform Presets */}
                <div className="vmix-control-card">
                  <div className="vmix-control-card-title">Quick Layout & Overlay Presets</div>
                  <div className="vmix-preset-grid">
                    <button
                      className="vmix-preset-btn is-active"
                      style={{ background: '#0369a1', borderColor: '#38bdf8', color: '#fff', fontWeight: 700 }}
                      onClick={() =>
                        updateCurrentEditingLayer({
                          rect: { x: 0, y: 0, width: 1, height: 1 },
                          crop: { top: 0, bottom: 0, left: 0, right: 0 }
                        })
                      }
                      title="Fit to Screen (100% Full Frame) — ensure graphic is fully visible across entire production view"
                    >
                      Fit to Screen (100%)
                    </button>
                    <button
                      className="vmix-preset-btn"
                      style={{ background: '#047857', borderColor: '#34d399', color: '#fff', fontWeight: 700 }}
                      onClick={() =>
                        updateCurrentEditingLayer({
                          rect: { x: 0, y: 0, width: 1, height: 1 },
                          crop: { top: 0, bottom: 0, left: 0, right: 0 }
                        })
                      }
                      title="Fill Frame (100%) — fills entire broadcast canvas without stretch"
                    >
                      Fill Frame (100%)
                    </button>
                    <button
                      className="vmix-preset-btn"
                      onClick={() =>
                        updateCurrentEditingLayer({
                          rect: { x: 0.25, y: 0.25, width: 0.5, height: 0.5 }
                        })
                      }
                    >
                      Center 50%
                    </button>
                    <button
                      className="vmix-preset-btn"
                      onClick={() =>
                        updateCurrentEditingLayer({
                          rect: { x: 0.04, y: 0.04, width: 0.35, height: 0.35 }
                        })
                      }
                    >
                      PiP Top-Left
                    </button>
                    <button
                      className="vmix-preset-btn"
                      onClick={() =>
                        updateCurrentEditingLayer({
                          rect: { x: 0.61, y: 0.04, width: 0.35, height: 0.35 }
                        })
                      }
                    >
                      PiP Top-Right
                    </button>
                    <button
                      className="vmix-preset-btn"
                      onClick={() =>
                        updateCurrentEditingLayer({
                          rect: { x: 0.04, y: 0.61, width: 0.35, height: 0.35 }
                        })
                      }
                    >
                      PiP Bot-Left
                    </button>
                    <button
                      className="vmix-preset-btn"
                      onClick={() =>
                        updateCurrentEditingLayer({
                          rect: { x: 0.61, y: 0.61, width: 0.35, height: 0.35 }
                        })
                      }
                    >
                      PiP Bot-Right
                    </button>
                    <button
                      className="vmix-preset-btn"
                      onClick={() =>
                        updateCurrentEditingLayer({
                          rect: { x: 0, y: 0, width: 0.5, height: 1 }
                        })
                      }
                    >
                      Split Left
                    </button>
                    <button
                      className="vmix-preset-btn"
                      onClick={() =>
                        updateCurrentEditingLayer({
                          rect: { x: 0.5, y: 0, width: 0.5, height: 1 }
                        })
                      }
                    >
                      Split Right
                    </button>
                  </div>
                </div>

                <div className="vmix-button-row">
                  <button
                    className="vmix-dialog-btn"
                    onClick={() =>
                      updateCurrentEditingLayer({
                        rect: { x: 0, y: 0, width: 1, height: 1 },
                        opacity: 1,
                        blend: 'normal',
                        borderRadius: 0
                      })
                    }
                  >
                    Reset Position & Transform
                  </button>
                </div>
              </div>
            )}

            {/* -------------------------------------------------------- CROP TAB */}
            {activeTab === 'crop' && (
              <div>
                <h3 className="vmix-section-heading">Edge Crop Controls</h3>

                {/* Symmetrical Dual-Axis Crop */}
                <div className="vmix-control-card">
                  <div className="vmix-control-card-title">Symmetrical Quick Crop</div>
                  <PrecisionScrubber
                    label="Horizontal Crop X"
                    value={effectiveLayer.crop.left}
                    min={0} max={0.45} step={0.01}
                    unit="%" displayMultiplier={100} defaultValue={0}
                    onChange={(val) =>
                      updateLayer({
                        crop: { ...effectiveLayer.crop, left: val, right: val }
                      })
                    }
                    onReset={() =>
                      updateLayer({
                        crop: { ...effectiveLayer.crop, left: 0, right: 0 }
                      })
                    }
                  />

                  <PrecisionScrubber
                    label="Vertical Crop Y"
                    value={effectiveLayer.crop.top}
                    min={0} max={0.45} step={0.01}
                    unit="%" displayMultiplier={100} defaultValue={0}
                    onChange={(val) =>
                      updateLayer({
                        crop: { ...effectiveLayer.crop, top: val, bottom: val }
                      })
                    }
                    onReset={() =>
                      updateLayer({
                        crop: { ...effectiveLayer.crop, top: 0, bottom: 0 }
                      })
                    }
                  />
                </div>

                {/* Individual 4 Edge Sliders */}
                <div className="vmix-control-card">
                  <div className="vmix-control-card-title">Individual Edge Sliders</div>

                  <PrecisionScrubber
                    label="Top Crop"
                    value={effectiveLayer.crop.top}
                    min={0} max={0.9} step={0.01}
                    unit="%" displayMultiplier={100} defaultValue={0}
                    onChange={(val) =>
                      updateLayer({
                        crop: { ...effectiveLayer.crop, top: val }
                      })
                    }
                    onReset={() =>
                      updateLayer({
                        crop: { ...effectiveLayer.crop, top: 0 }
                      })
                    }
                  />

                  <PrecisionScrubber
                    label="Bottom Crop"
                    value={effectiveLayer.crop.bottom}
                    min={0} max={0.9} step={0.01}
                    unit="%" displayMultiplier={100} defaultValue={0}
                    onChange={(val) =>
                      updateLayer({
                        crop: { ...effectiveLayer.crop, bottom: val }
                      })
                    }
                    onReset={() =>
                      updateLayer({
                        crop: { ...effectiveLayer.crop, bottom: 0 }
                      })
                    }
                  />

                  <PrecisionScrubber
                    label="Left Crop"
                    value={effectiveLayer.crop.left}
                    min={0} max={0.9} step={0.01}
                    unit="%" displayMultiplier={100} defaultValue={0}
                    onChange={(val) =>
                      updateLayer({
                        crop: { ...effectiveLayer.crop, left: val }
                      })
                    }
                    onReset={() =>
                      updateLayer({
                        crop: { ...effectiveLayer.crop, left: 0 }
                      })
                    }
                  />

                  <PrecisionScrubber
                    label="Right Crop"
                    value={effectiveLayer.crop.right}
                    min={0} max={0.9} step={0.01}
                    unit="%" displayMultiplier={100} defaultValue={0}
                    onChange={(val) =>
                      updateLayer({
                        crop: { ...effectiveLayer.crop, right: val }
                      })
                    }
                    onReset={() =>
                      updateLayer({
                        crop: { ...effectiveLayer.crop, right: 0 }
                      })
                    }
                  />
                </div>

                {/* Crop Aspect Presets */}
                <div className="vmix-control-card">
                  <div className="vmix-control-card-title">Aspect Ratio Crop Presets</div>
                  <div className="vmix-preset-grid">
                    <button
                      className="vmix-preset-btn"
                      onClick={() =>
                        updateLayer({
                          crop: { top: 0, bottom: 0, left: 0, right: 0 }
                        })
                      }
                    >
                      No Crop (Full)
                    </button>
                    <button
                      className="vmix-preset-btn"
                      onClick={() =>
                        updateLayer({
                          crop: { top: 0.125, bottom: 0.125, left: 0, right: 0 }
                        })
                      }
                    >
                      16:9 Cinema
                    </button>
                    <button
                      className="vmix-preset-btn"
                      onClick={() =>
                        updateLayer({
                          crop: { top: 0, bottom: 0, left: 0.125, right: 0.125 }
                        })
                      }
                    >
                      4:3 Pillar
                    </button>
                    <button
                      className="vmix-preset-btn"
                      onClick={() =>
                        updateLayer({
                          crop: { top: 0, bottom: 0, left: 0.22, right: 0.22 }
                        })
                      }
                    >
                      1:1 Square
                    </button>
                    <button
                      className="vmix-preset-btn"
                      onClick={() =>
                        updateLayer({
                          crop: { top: 0, bottom: 0, left: 0.36, right: 0.36 }
                        })
                      }
                    >
                      9:16 Mobile
                    </button>
                  </div>
                </div>

                <div className="vmix-button-row">
                  <button
                    className="vmix-dialog-btn"
                    onClick={() =>
                      updateLayer({
                        crop: { top: 0, bottom: 0, left: 0, right: 0 }
                      })
                    }
                  >
                    Reset Crop
                  </button>
                </div>
              </div>
            )}

            {/* ----------------------------------------------- COLOUR ADJUST TAB */}
            {activeTab === 'adjust' && (
              <div>
                <h3 className="vmix-section-heading">Colour Adjustments & Grading</h3>

                <div className="vmix-control-card">
                  <div className="vmix-control-card-title">Adjustments</div>

                  <PrecisionScrubber
                    label="Brightness"
                    value={effectiveLayer.adjust.brightness}
                    min={0} max={2} step={0.01}
                    unit="%" displayMultiplier={100} defaultValue={1}
                    onChange={(val) =>
                      updateLayer({
                        adjust: { ...effectiveLayer.adjust, brightness: val }
                      })
                    }
                    onReset={() =>
                      updateLayer({
                        adjust: { ...effectiveLayer.adjust, brightness: 1 }
                      })
                    }
                  />

                  <PrecisionScrubber
                    label="Contrast"
                    value={effectiveLayer.adjust.contrast}
                    min={0} max={2} step={0.01}
                    unit="%" displayMultiplier={100} defaultValue={1}
                    onChange={(val) =>
                      updateLayer({
                        adjust: { ...effectiveLayer.adjust, contrast: val }
                      })
                    }
                    onReset={() =>
                      updateLayer({
                        adjust: { ...effectiveLayer.adjust, contrast: 1 }
                      })
                    }
                  />

                  <PrecisionScrubber
                    label="Saturation"
                    value={effectiveLayer.adjust.saturation}
                    min={0} max={2} step={0.01}
                    unit="%" displayMultiplier={100} defaultValue={1}
                    onChange={(val) =>
                      updateLayer({
                        adjust: { ...effectiveLayer.adjust, saturation: val }
                      })
                    }
                    onReset={() =>
                      updateLayer({
                        adjust: { ...effectiveLayer.adjust, saturation: 1 }
                      })
                    }
                  />

                  <PrecisionScrubber
                    label="Hue Shift"
                    value={effectiveLayer.adjust.hue}
                    min={-180} max={180} step={1}
                    unit="°" displayMultiplier={1} defaultValue={0}
                    onChange={(val) =>
                      updateLayer({
                        adjust: { ...effectiveLayer.adjust, hue: val }
                      })
                    }
                    onReset={() =>
                      updateLayer({
                        adjust: { ...effectiveLayer.adjust, hue: 0 }
                      })
                    }
                  />
                </div>

                {/* Color Grade Looks */}
                <div className="vmix-control-card">
                  <div className="vmix-control-card-title">Quick Looks & Grades</div>
                  <div className="vmix-preset-grid">
                    <button
                      className="vmix-preset-btn"
                      onClick={() =>
                        updateLayer({
                          adjust: { brightness: 1, contrast: 1, saturation: 1, hue: 0 }
                        })
                      }
                    >
                      Neutral
                    </button>
                    <button
                      className="vmix-preset-btn"
                      onClick={() =>
                        updateLayer({
                          adjust: { brightness: 1.05, contrast: 1.25, saturation: 1.3, hue: 0 }
                        })
                      }
                    >
                      Punchy / Vivid
                    </button>
                    <button
                      className="vmix-preset-btn"
                      onClick={() =>
                        updateLayer({
                          adjust: { brightness: 1, contrast: 1.2, saturation: 0, hue: 0 }
                        })
                      }
                    >
                      Black & White
                    </button>
                    <button
                      className="vmix-preset-btn"
                      onClick={() =>
                        updateLayer({
                          adjust: { brightness: 1.05, contrast: 1.05, saturation: 1.2, hue: 15 }
                        })
                      }
                    >
                      Warm Sun
                    </button>
                    <button
                      className="vmix-preset-btn"
                      onClick={() =>
                        updateLayer({
                          adjust: { brightness: 1.02, contrast: 1.05, saturation: 1.1, hue: -15 }
                        })
                      }
                    >
                      Cool Tone
                    </button>
                    <button
                      className="vmix-preset-btn"
                      onClick={() =>
                        updateLayer({
                          adjust: { brightness: 0.95, contrast: 1.15, saturation: 0.4, hue: 30 }
                        })
                      }
                    >
                      Vintage Sepia
                    </button>
                  </div>
                </div>

                <div className="vmix-button-row">
                  <button
                    className="vmix-dialog-btn"
                    onClick={() =>
                      updateLayer({
                        adjust: { brightness: 1, contrast: 1, saturation: 1, hue: 0 }
                      })
                    }
                  >
                    Reset Colours
                  </button>
                </div>
              </div>
            )}

            {/* -------------------------------------------------- CHROMA KEY TAB */}
            {activeTab === 'colourkey' && (
              <div>
                <h3 className="vmix-section-heading">Chroma Key / Green Screen</h3>

                <div className="vmix-control-card">
                  <div className="vmix-control-card-title">Key Configuration</div>

                  <div
                    className="vmix-form-group"
                    style={{ display: 'flex', gap: 10, alignItems: 'center' }}
                  >
                    <input
                      type="checkbox"
                      id="chk-chroma"
                      checked={effectiveLayer.chromaKey.enabled}
                      onChange={(e) =>
                        updateLayer({
                          chromaKey: { ...effectiveLayer.chromaKey, enabled: e.target.checked }
                        })
                      }
                    />
                    <label htmlFor="chk-chroma" style={{ cursor: 'pointer', margin: 0 }}>
                      Enable Chroma Key
                    </label>
                  </div>

                  <div className="vmix-form-group">
                    <label>Key Colour</label>
                    <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                      <input
                        type="color"
                        value={effectiveLayer.chromaKey.keyColour}
                        onChange={(e) =>
                          updateLayer({
                            chromaKey: { ...effectiveLayer.chromaKey, keyColour: e.target.value }
                          })
                        }
                        style={{ width: 44, height: 32, cursor: 'pointer', padding: 0 }}
                      />
                      <span style={{ fontFamily: 'monospace' }}>
                        {effectiveLayer.chromaKey.keyColour}
                      </span>
                    </div>

                    {/* Quick Color Chips */}
                    <div className="vmix-color-presets">
                      {[
                        { label: 'Green', color: '#00ff00' },
                        { label: 'Studio Green', color: '#00b050' },
                        { label: 'Blue', color: '#0000ff' },
                        { label: 'Cyan', color: '#00ffff' },
                        { label: 'Magenta', color: '#ff00ff' },
                        { label: 'Black', color: '#000000' },
                        { label: 'White', color: '#ffffff' }
                      ].map((chip) => (
                        <button
                          key={chip.color}
                          title={chip.label}
                          className="vmix-color-chip"
                          style={{ backgroundColor: chip.color }}
                          onClick={() =>
                            updateLayer({
                              chromaKey: {
                                ...effectiveLayer.chromaKey,
                                keyColour: chip.color,
                                enabled: true
                              }
                            })
                          }
                        />
                      ))}
                    </div>
                  </div>

                  <PrecisionScrubber
                    label="Tolerance"
                    value={effectiveLayer.chromaKey.tolerance}
                    min={0} max={1} step={0.01}
                    unit="%" displayMultiplier={100} defaultValue={0.4}
                    onChange={(val) =>
                      updateLayer({
                        chromaKey: { ...effectiveLayer.chromaKey, tolerance: val }
                      })
                    }
                    onReset={() =>
                      updateLayer({
                        chromaKey: { ...effectiveLayer.chromaKey, tolerance: 0.4 }
                      })
                    }
                  />

                  <PrecisionScrubber
                    label="Softness / Edge Feather"
                    value={effectiveLayer.chromaKey.softness}
                    min={0} max={1} step={0.01}
                    unit="%" displayMultiplier={100} defaultValue={0.1}
                    onChange={(val) =>
                      updateLayer({
                        chromaKey: { ...effectiveLayer.chromaKey, softness: val }
                      })
                    }
                    onReset={() =>
                      updateLayer({
                        chromaKey: { ...effectiveLayer.chromaKey, softness: 0.1 }
                      })
                    }
                  />

                  <PrecisionScrubber
                    label="Spill Suppression"
                    value={effectiveLayer.chromaKey.spill}
                    min={0} max={1} step={0.01}
                    unit="%" displayMultiplier={100} defaultValue={0.2}
                    onChange={(val) =>
                      updateLayer({
                        chromaKey: { ...effectiveLayer.chromaKey, spill: val }
                      })
                    }
                    onReset={() =>
                      updateLayer({
                        chromaKey: { ...effectiveLayer.chromaKey, spill: 0.2 }
                      })
                    }
                  />
                </div>

                <div className="vmix-button-row">
                  <button
                    className="vmix-dialog-btn"
                    onClick={() =>
                      updateLayer({
                        chromaKey: { ...DISABLED_CHROMA }
                      })
                    }
                  >
                    Reset Chroma Key
                  </button>
                </div>
              </div>
            )}

            {/* ------------------------------------------------ COLOUR CORRECTION TAB */}
            {activeTab === 'colourcorrection' && (
              <div>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
                  <div>
                    <h3 className="vmix-section-heading" style={{ margin: 0 }}>Colour Correction</h3>
                    <p className="vmix-note" style={{ margin: '2px 0 0 0' }}>
                      Primary 3-way color grading with broadcast lift, gamma, and gain.
                    </p>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <div className="vmix-button-group" style={{ display: 'flex', background: '#0f172a', padding: 2, borderRadius: 4, border: '1px solid #334155' }}>
                      <button
                        type="button"
                        className={`vmix-dialog-btn ${ccDisplayMode === 'wheels' ? 'is-active' : ''}`}
                        style={{ fontSize: 11, padding: '3px 8px' }}
                        onClick={() => {
                          setCcDisplayMode('wheels')
                          dispatch({
                            type: 'input/patch',
                            inputId: input.id,
                            patch: { colourCorrection: { mode: 'wheels', lift: ccLift, gamma: ccGamma, gain: ccGain, saturation: ccSat } }
                          })
                        }}
                      >
                        Colour Wheels
                      </button>
                      <button
                        type="button"
                        className={`vmix-dialog-btn ${ccDisplayMode === 'bars' ? 'is-active' : ''}`}
                        style={{ fontSize: 11, padding: '3px 8px' }}
                        onClick={() => {
                          setCcDisplayMode('bars')
                          dispatch({
                            type: 'input/patch',
                            inputId: input.id,
                            patch: { colourCorrection: { mode: 'bars', lift: ccLift, gamma: ccGamma, gain: ccGain, saturation: ccSat } }
                          })
                        }}
                      >
                        Colour Bars
                      </button>
                    </div>

                    <button
                      type="button"
                      className="vmix-dialog-btn"
                      style={{ fontSize: 11, padding: '4px 10px', background: '#1e3a5f', borderColor: '#38bdf8', color: '#e0f2fe' }}
                      title="Automatically balance blacks and whites for clean broadcast video"
                      onClick={() => {
                        const newLift = { r: -0.04, g: -0.04, b: -0.04, lum: -0.04 }
                        const newGamma = { r: 0.01, g: 0.01, b: 0.0, lum: 0.01 }
                        const newGain = { r: 1.12, g: 1.10, b: 1.08, lum: 1.10 }
                        setCcLift(newLift)
                        setCcGamma(newGamma)
                        setCcGain(newGain)
                        updateLayer({
                          adjust: {
                            ...effectiveLayer.adjust,
                            brightness: 1.05,
                            contrast: 1.12,
                            saturation: ccSat
                          }
                        })
                        dispatch({
                          type: 'input/patch',
                          inputId: input.id,
                          patch: { colourCorrection: { mode: ccDisplayMode, lift: newLift, gamma: newGamma, gain: newGain, saturation: ccSat } }
                        })
                      }}
                    >
                      Basic Auto Correct
                    </button>

                    <button
                      type="button"
                      className="vmix-dialog-btn"
                      style={{ fontSize: 11, padding: '4px 10px' }}
                      onClick={() => {
                        const newLift = { r: 0, g: 0, b: 0, lum: 0 }
                        const newGamma = { r: 0, g: 0, b: 0, lum: 0 }
                        const newGain = { r: 1, g: 1, b: 1, lum: 1 }
                        setCcLift(newLift)
                        setCcGamma(newGamma)
                        setCcGain(newGain)
                        setCcSat(1)
                        updateLayer({
                          adjust: {
                            brightness: 1,
                            contrast: 1,
                            saturation: 1,
                            hue: effectiveLayer.adjust.hue
                          }
                        })
                        dispatch({
                          type: 'input/patch',
                          inputId: input.id,
                          patch: { colourCorrection: { mode: ccDisplayMode, lift: newLift, gamma: newGamma, gain: newGain, saturation: 1 } }
                        })
                      }}
                    >
                      Reset All
                    </button>
                  </div>
                </div>

                {/* Main Wheels or Bars Display */}
                <div className="vmix-control-card" style={{ padding: 14 }}>
                  {ccDisplayMode === 'wheels' ? (
                    <div style={{ display: 'flex', gap: 16, justifyContent: 'space-around', flexWrap: 'wrap' }}>
                      <ColourWheel
                        label="Lift (Shadows)"
                        value={ccLift}
                        minLum={-1}
                        maxLum={1}
                        onChange={(val) => {
                          setCcLift(val)
                          updateLayer({
                            adjust: {
                              ...effectiveLayer.adjust,
                              brightness: 1 + (ccGain.lum - 1) + val.lum * 0.5,
                              contrast: 1 + (ccGain.lum - val.lum - 1) * 0.4
                            }
                          })
                          dispatch({
                            type: 'input/patch',
                            inputId: input.id,
                            patch: { colourCorrection: { mode: ccDisplayMode, lift: val, gamma: ccGamma, gain: ccGain, saturation: ccSat } }
                          })
                        }}
                        onReset={() => {
                          const resetLift = { r: 0, g: 0, b: 0, lum: 0 }
                          setCcLift(resetLift)
                          dispatch({
                            type: 'input/patch',
                            inputId: input.id,
                            patch: { colourCorrection: { mode: ccDisplayMode, lift: resetLift, gamma: ccGamma, gain: ccGain, saturation: ccSat } }
                          })
                        }}
                      />

                      <ColourWheel
                        label="Gamma (Midtones)"
                        value={ccGamma}
                        minLum={-1}
                        maxLum={1}
                        onChange={(val) => {
                          setCcGamma(val)
                          updateLayer({
                            adjust: {
                              ...effectiveLayer.adjust,
                              brightness: 1 + val.lum * 0.3
                            }
                          })
                          dispatch({
                            type: 'input/patch',
                            inputId: input.id,
                            patch: { colourCorrection: { mode: ccDisplayMode, lift: ccLift, gamma: val, gain: ccGain, saturation: ccSat } }
                          })
                        }}
                        onReset={() => {
                          const resetGamma = { r: 0, g: 0, b: 0, lum: 0 }
                          setCcGamma(resetGamma)
                          dispatch({
                            type: 'input/patch',
                            inputId: input.id,
                            patch: { colourCorrection: { mode: ccDisplayMode, lift: ccLift, gamma: resetGamma, gain: ccGain, saturation: ccSat } }
                          })
                        }}
                      />

                      <ColourWheel
                        label="Gain (Highlights)"
                        value={ccGain}
                        minLum={0}
                        maxLum={2}
                        onChange={(val) => {
                          setCcGain(val)
                          updateLayer({
                            adjust: {
                              ...effectiveLayer.adjust,
                              brightness: val.lum,
                              contrast: 1 + (val.lum - ccLift.lum - 1) * 0.4
                            }
                          })
                          dispatch({
                            type: 'input/patch',
                            inputId: input.id,
                            patch: { colourCorrection: { mode: ccDisplayMode, lift: ccLift, gamma: ccGamma, gain: val, saturation: ccSat } }
                          })
                        }}
                        onReset={() => {
                          const resetGain = { r: 1, g: 1, b: 1, lum: 1 }
                          setCcGain(resetGain)
                          dispatch({
                            type: 'input/patch',
                            inputId: input.id,
                            patch: { colourCorrection: { mode: ccDisplayMode, lift: ccLift, gamma: ccGamma, gain: resetGain, saturation: ccSat } }
                          })
                        }}
                      />
                    </div>
                  ) : (
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 14 }}>
                      {/* Lift Bars */}
                      <div style={{ background: '#0f172a', padding: 10, borderRadius: 4, border: '1px solid #1e293b' }}>
                        <div style={{ fontSize: 11, fontWeight: 700, color: '#f8fafc', marginBottom: 8 }}>Lift (Shadows)</div>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                          {(['r', 'g', 'b', 'lum'] as const).map((ch) => (
                            <div key={ch} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                              <span style={{ width: 14, fontSize: 10, fontWeight: 700, color: ch === 'r' ? '#f87171' : ch === 'g' ? '#4ade80' : ch === 'b' ? '#60a5fa' : '#94a3b8' }}>
                                {ch.toUpperCase()}
                              </span>
                              <input
                                type="range"
                                min={-1}
                                max={1}
                                step={0.01}
                                value={ccLift[ch]}
                                onChange={(e) => {
                                  const updated = { ...ccLift, [ch]: parseFloat(e.target.value) }
                                  setCcLift(updated)
                                  dispatch({
                                    type: 'input/patch',
                                    inputId: input.id,
                                    patch: { colourCorrection: { mode: ccDisplayMode, lift: updated, gamma: ccGamma, gain: ccGain, saturation: ccSat } }
                                  })
                                }}
                                style={{ flex: 1 }}
                              />
                              <span style={{ width: 34, fontSize: 10, textAlign: 'right', fontFamily: 'monospace' }}>
                                {ccLift[ch].toFixed(2)}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>

                      {/* Gamma Bars */}
                      <div style={{ background: '#0f172a', padding: 10, borderRadius: 4, border: '1px solid #1e293b' }}>
                        <div style={{ fontSize: 11, fontWeight: 700, color: '#f8fafc', marginBottom: 8 }}>Gamma (Midtones)</div>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                          {(['r', 'g', 'b', 'lum'] as const).map((ch) => (
                            <div key={ch} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                              <span style={{ width: 14, fontSize: 10, fontWeight: 700, color: ch === 'r' ? '#f87171' : ch === 'g' ? '#4ade80' : ch === 'b' ? '#60a5fa' : '#94a3b8' }}>
                                {ch.toUpperCase()}
                              </span>
                              <input
                                type="range"
                                min={-1}
                                max={1}
                                step={0.01}
                                value={ccGamma[ch]}
                                onChange={(e) => {
                                  const updated = { ...ccGamma, [ch]: parseFloat(e.target.value) }
                                  setCcGamma(updated)
                                  dispatch({
                                    type: 'input/patch',
                                    inputId: input.id,
                                    patch: { colourCorrection: { mode: ccDisplayMode, lift: ccLift, gamma: updated, gain: ccGain, saturation: ccSat } }
                                  })
                                }}
                                style={{ flex: 1 }}
                              />
                              <span style={{ width: 34, fontSize: 10, textAlign: 'right', fontFamily: 'monospace' }}>
                                {ccGamma[ch].toFixed(2)}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>

                      {/* Gain Bars */}
                      <div style={{ background: '#0f172a', padding: 10, borderRadius: 4, border: '1px solid #1e293b' }}>
                        <div style={{ fontSize: 11, fontWeight: 700, color: '#f8fafc', marginBottom: 8 }}>Gain (Highlights)</div>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                          {(['r', 'g', 'b', 'lum'] as const).map((ch) => (
                            <div key={ch} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                              <span style={{ width: 14, fontSize: 10, fontWeight: 700, color: ch === 'r' ? '#f87171' : ch === 'g' ? '#4ade80' : ch === 'b' ? '#60a5fa' : '#94a3b8' }}>
                                {ch.toUpperCase()}
                              </span>
                              <input
                                type="range"
                                min={0}
                                max={2}
                                step={0.01}
                                value={ccGain[ch]}
                                onChange={(e) => {
                                  const updated = { ...ccGain, [ch]: parseFloat(e.target.value) }
                                  setCcGain(updated)
                                  dispatch({
                                    type: 'input/patch',
                                    inputId: input.id,
                                    patch: { colourCorrection: { mode: ccDisplayMode, lift: ccLift, gamma: ccGamma, gain: updated, saturation: ccSat } }
                                  })
                                }}
                                style={{ flex: 1 }}
                              />
                              <span style={{ width: 34, fontSize: 10, textAlign: 'right', fontFamily: 'monospace' }}>
                                {ccGain[ch].toFixed(2)}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                {/* Saturation Scrubber */}
                <div className="vmix-control-card">
                  <div className="vmix-control-card-title">Saturation Control</div>
                  <PrecisionScrubber
                    label="Saturation"
                    value={ccSat}
                    min={0}
                    max={2}
                    step={0.01}
                    unit="%"
                    displayMultiplier={100}
                    defaultValue={1}
                    onChange={(val) => {
                      setCcSat(val)
                      updateLayer({
                        adjust: {
                          ...effectiveLayer.adjust,
                          saturation: val
                        }
                      })
                      dispatch({
                        type: 'input/patch',
                        inputId: input.id,
                        patch: {
                          colourCorrection: { mode: ccDisplayMode, lift: ccLift, gamma: ccGamma, gain: ccGain, saturation: val }
                        }
                      })
                    }}
                    onReset={() => {
                      setCcSat(1)
                      updateLayer({
                        adjust: {
                          ...effectiveLayer.adjust,
                          saturation: 1
                        }
                      })
                      dispatch({
                        type: 'input/patch',
                        inputId: input.id,
                        patch: {
                          colourCorrection: { mode: ccDisplayMode, lift: ccLift, gamma: ccGamma, gain: ccGain, saturation: 1 }
                        }
                      })
                    }}
                  />
                </div>
              </div>
            )}

            {/* ------------------------------------------------ TRIGGERS TAB */}
            {activeTab === 'triggers' && (
              <div>
                <h3 className="vmix-section-heading">Scene & Input Triggers</h3>
                <p className="vmix-note" style={{ marginBottom: 12 }}>
                  Execute automated actions (overlays, audio mixing, playback, streaming, recording, transitions) when this input transitions in, out, or cues on preview.
                </p>

                {/* Existing Triggers List */}
                <div className="vmix-control-card">
                  <div className="vmix-control-card-title">Configured Actions ({inputTriggers.length})</div>

                  {inputTriggers.length === 0 ? (
                    <div style={{ textAlign: 'center', padding: '24px 12px', color: '#94a3b8' }}>
                      <p style={{ margin: '0 0 6px 0', fontSize: 13 }}>No triggers configured for this input.</p>
                      <p style={{ margin: 0, fontSize: 11, opacity: 0.7 }}>
                        Use the builder below to add automated actions triggered on transition or preview.
                      </p>
                    </div>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                      {inputTriggers.map((trig) => {
                        const eventLabels: Record<SceneTriggerEvent, { label: string; color: string }> = {
                          onTransitionIn: { label: 'ON TRANSITION IN (TAKE)', color: '#10b981' },
                          onTransitionOut: { label: 'ON TRANSITION OUT', color: '#ef4444' },
                          onPreview: { label: 'ON PREVIEW (CUE)', color: '#f59e0b' }
                        }
                        const evInfo = eventLabels[trig.event] ?? { label: trig.event, color: '#64748b' }
                        const targetInput = state.inputs.find((i) => i.id === trig.targetInputId)

                        return (
                          <div
                            key={trig.id}
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              background: '#090d16',
                              padding: '8px 12px',
                              borderRadius: 6,
                              border: '1px solid #1e293b'
                            }}
                          >
                            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flex: 1, minWidth: 0 }}>
                              <span
                                style={{
                                  fontSize: 9.5,
                                  fontWeight: 800,
                                  background: `${evInfo.color}22`,
                                  color: evInfo.color,
                                  border: `1px solid ${evInfo.color}66`,
                                  padding: '2px 6px',
                                  borderRadius: 4,
                                  whiteSpace: 'nowrap'
                                }}
                              >
                                {evInfo.label}
                              </span>

                              <div style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 }}>
                                <span style={{ fontWeight: 600, fontSize: 12, color: '#f8fafc' }}>
                                  {trig.action === 'overlay' && `Overlay Channel ${trig.channel ?? 1} → ${targetInput?.name ?? 'Input'}`}
                                  {trig.action === 'audioMute' && `Mute Audio → ${targetInput?.name ?? 'Master'}`}
                                  {trig.action === 'audioUnmute' && `Unmute Audio → ${targetInput?.name ?? 'Master'}`}
                                  {trig.action === 'audioGain' && `Set Audio Gain: ${trig.value ?? 1.0} → ${targetInput?.name ?? 'Master'}`}
                                  {trig.action === 'mediaPlay' && `Play Media → ${targetInput?.name ?? input.name}`}
                                  {trig.action === 'mediaPause' && `Pause Media → ${targetInput?.name ?? input.name}`}
                                  {trig.action === 'mediaRestart' && `Restart Media → ${targetInput?.name ?? input.name}`}
                                  {trig.action === 'transition' && `Auto Transition: ${String(trig.value ?? 'fade').toUpperCase()}`}
                                  {trig.action === 'startRecording' && 'Start Output Recording'}
                                  {trig.action === 'stopRecording' && 'Stop Output Recording'}
                                  {trig.action === 'startStream' && 'Start Live Stream'}
                                  {trig.action === 'stopStream' && 'Stop Live Stream'}
                                  {trig.action === 'titleText' && `Update Title Text: "${trig.value ?? ''}"`}
                                </span>
                                <span style={{ fontSize: 10.5, color: '#94a3b8' }}>
                                  Delay: +{trig.delayMs}ms {trig.enabled === false ? '· [DISABLED]' : '· [ACTIVE]'}
                                </span>
                              </div>
                            </div>

                            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                              <button
                                type="button"
                                className="vmix-dialog-btn"
                                style={{ padding: '4px 8px', fontSize: 11, display: 'flex', alignItems: 'center', gap: 4 }}
                                onClick={() => executeSceneTrigger(trig, state, dispatch)}
                                title="Test run this trigger action now"
                              >
                                <IconPlay size={11} /> Test Run
                              </button>
                              <button
                                type="button"
                                className="vmix-dialog-btn"
                                style={{
                                  padding: '4px 8px',
                                  fontSize: 11,
                                  color: trig.enabled ? '#10b981' : '#64748b'
                                }}
                                onClick={() => dispatch({ type: 'trigger/toggle', inputId: input.id, triggerId: trig.id })}
                              >
                                {trig.enabled ? 'Enabled' : 'Disabled'}
                              </button>
                              <button
                                type="button"
                                className="vmix-dialog-btn vmix-dialog-btn--cancel"
                                style={{ padding: '4px 8px', fontSize: 11, color: '#ef4444' }}
                                onClick={() => dispatch({ type: 'trigger/remove', inputId: input.id, triggerId: trig.id })}
                                title="Delete trigger"
                              >
                                <IconClose size={11} />
                              </button>
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  )}
                </div>

                {/* Add Trigger Builder Form */}
                <div className="vmix-control-card">
                  <div className="vmix-control-card-title">Add New Trigger Action</div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 10 }}>
                    <div className="vmix-form-group">
                      <label>Trigger Event</label>
                      <select
                        value={newTriggerEvent}
                        onChange={(e) => setNewTriggerEvent(e.target.value as SceneTriggerEvent)}
                      >
                        <option value="onTransitionIn">On Transition In (Take Program)</option>
                        <option value="onTransitionOut">On Transition Out (Off Air)</option>
                        <option value="onPreview">On Preview (Cue Input)</option>
                      </select>
                    </div>

                    <div className="vmix-form-group">
                      <label>Action to Execute</label>
                      <select
                        value={newTriggerAction}
                        onChange={(e) => setNewTriggerAction(e.target.value as SceneTriggerActionType)}
                      >
                        <option value="overlay">Overlay Channel (1-10)</option>
                        <option value="transition">Auto Transition</option>
                        <option value="audioMute">Mute Audio</option>
                        <option value="audioUnmute">Unmute Audio</option>
                        <option value="audioGain">Set Audio Gain / Volume</option>
                        <option value="mediaPlay">Play Media</option>
                        <option value="mediaPause">Pause Media</option>
                        <option value="mediaRestart">Restart Media to 0s</option>
                        <option value="startRecording">Start Recording</option>
                        <option value="stopRecording">Stop Recording</option>
                        <option value="startStream">Start Streaming</option>
                        <option value="stopStream">Stop Streaming</option>
                        <option value="titleText">Set Title / Ticker Text</option>
                      </select>
                    </div>

                    {newTriggerAction === 'overlay' && (
                      <div className="vmix-form-group">
                        <label>Overlay Channel (1-10)</label>
                        <input
                          type="number"
                          min={1}
                          max={10}
                          value={newTriggerChannel}
                          onChange={(e) => setNewTriggerChannel(Math.max(1, Math.min(10, Number(e.target.value))))}
                        />
                      </div>
                    )}

                    {(newTriggerAction === 'overlay' ||
                      newTriggerAction === 'audioMute' ||
                      newTriggerAction === 'audioUnmute' ||
                      newTriggerAction === 'audioGain' ||
                      newTriggerAction === 'mediaPlay' ||
                      newTriggerAction === 'mediaPause' ||
                      newTriggerAction === 'mediaRestart' ||
                      newTriggerAction === 'titleText') && (
                      <div className="vmix-form-group">
                        <label>Target Input</label>
                        <select
                          value={newTriggerTarget}
                          onChange={(e) => setNewTriggerTarget(e.target.value)}
                        >
                          {state.inputs.map((inp) => (
                            <option key={inp.id} value={inp.id}>
                              {inp.name} ({inp.kind.toUpperCase()})
                            </option>
                          ))}
                        </select>
                      </div>
                    )}

                    {newTriggerAction === 'transition' && (
                      <div className="vmix-form-group">
                        <label>Transition Effect</label>
                        <select
                          value={newTriggerValue || 'fade'}
                          onChange={(e) => setNewTriggerValue(e.target.value)}
                        >
                          <option value="cut">Cut</option>
                          <option value="fade">Fade</option>
                          <option value="merge">Merge</option>
                          <option value="wipe">Wipe</option>
                        </select>
                      </div>
                    )}

                    {newTriggerAction === 'audioGain' && (
                      <div className="vmix-form-group">
                        <label>Gain Level (0.0 to 2.0)</label>
                        <input
                          type="number"
                          step="0.05"
                          min={0}
                          max={2}
                          value={newTriggerValue || '1.0'}
                          onChange={(e) => setNewTriggerValue(e.target.value)}
                        />
                      </div>
                    )}

                    {newTriggerAction === 'titleText' && (
                      <div className="vmix-form-group">
                        <label>Text Content</label>
                        <input
                          type="text"
                          placeholder="Headline or ticker message"
                          value={newTriggerValue}
                          onChange={(e) => setNewTriggerValue(e.target.value)}
                        />
                      </div>
                    )}

                    <div className="vmix-form-group">
                      <label>Execution Delay (ms)</label>
                      <input
                        type="number"
                        min={0}
                        max={10000}
                        step={50}
                        value={newTriggerDelay}
                        onChange={(e) => setNewTriggerDelay(Math.max(0, Number(e.target.value)))}
                      />
                    </div>
                  </div>

                  <div className="vmix-button-row" style={{ marginTop: 14 }}>
                    <button
                      type="button"
                      className="vmix-dialog-btn vmix-dialog-btn--ok"
                      onClick={() => {
                        const newTrig: SceneTrigger = {
                          id: `trig-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                          event: newTriggerEvent,
                          action: newTriggerAction,
                          delayMs: newTriggerDelay,
                          channel: newTriggerAction === 'overlay' ? newTriggerChannel : undefined,
                          targetInputId: newTriggerTarget || input.id,
                          value: newTriggerValue || (newTriggerAction === 'transition' ? 'fade' : undefined),
                          enabled: true
                        }
                        dispatch({
                          type: 'trigger/add',
                          inputId: input.id,
                          trigger: newTrig
                        })
                        setNewTriggerValue('')
                      }}
                    >
                      <IconPlus size={12} style={{ marginRight: 4 }} /> Add Trigger
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* ---------------------------------------------------- PTZ TAB */}
            {activeTab === 'ptz' && (() => {
              const ptz = input.source.ptz ?? { pan: 0, tilt: 0, zoom: 1, presets: [] }
              const movePtz = (dPan: number, dTilt: number): void => {
                const newPan = Math.max(-100, Math.min(100, ptz.pan + dPan))
                const newTilt = Math.max(-100, Math.min(100, ptz.tilt + dTilt))
                const newPtz = { ...ptz, pan: newPan, tilt: newTilt }
                dispatch({ type: 'input/setPtz', inputId: input.id, ptz: newPtz })
                const w = 1 / newPtz.zoom
                const h = 1 / newPtz.zoom
                const x = Math.max(0, Math.min(1 - w, 0.5 - w / 2 + (newPan / 100) * 0.3))
                const y = Math.max(0, Math.min(1 - h, 0.5 - h / 2 + (newTilt / 100) * 0.3))
                updateLayer({ rect: { x, y, width: w, height: h } })
              }
              const setZoom = (z: number): void => {
                const newPtz = { ...ptz, zoom: z }
                dispatch({ type: 'input/setPtz', inputId: input.id, ptz: newPtz })
                const w = 1 / z
                const h = 1 / z
                const x = Math.max(0, Math.min(1 - w, 0.5 - w / 2 + (newPtz.pan / 100) * 0.3))
                const y = Math.max(0, Math.min(1 - h, 0.5 - h / 2 + (newPtz.tilt / 100) * 0.3))
                updateLayer({ rect: { x, y, width: w, height: h } })
              }
              const savePreset = (id: number): void => {
                const presets = ptz.presets.filter((p) => p.id !== id)
                presets.push({ id, name: `Preset ${id}`, pan: ptz.pan, tilt: ptz.tilt, zoom: ptz.zoom })
                dispatch({ type: 'input/setPtz', inputId: input.id, ptz: { ...ptz, presets } })
              }
              const recallPreset = (id: number): void => {
                const preset = ptz.presets.find((p) => p.id === id)
                if (!preset) return
                dispatch({ type: 'input/setPtz', inputId: input.id, ptz: { ...ptz, pan: preset.pan, tilt: preset.tilt, zoom: preset.zoom } })
                const w = 1 / preset.zoom
                const h = 1 / preset.zoom
                const x = Math.max(0, Math.min(1 - w, 0.5 - w / 2 + (preset.pan / 100) * 0.3))
                const y = Math.max(0, Math.min(1 - h, 0.5 - h / 2 + (preset.tilt / 100) * 0.3))
                updateLayer({ rect: { x, y, width: w, height: h } })
              }
              const resetPtz = (): void => {
                const newPtz = { ...ptz, pan: 0, tilt: 0, zoom: 1 }
                dispatch({ type: 'input/setPtz', inputId: input.id, ptz: newPtz })
                updateLayer({ rect: { ...FULL_FRAME } })
              }

              return (
                <div>
                  <h3 className="vmix-section-heading">Virtual PTZ & Camera Framing</h3>
                  <div className="vmix-control-card">
                    <div className="vmix-control-card-title">Direction Pad & Framing</div>
                    <div style={{ display: 'flex', gap: 20, alignItems: 'center', justifyContent: 'center', padding: '10px 0' }}>
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 44px)', gap: 4 }}>
                        <div />
                        <button type="button" className="vmix-dialog-btn" onClick={() => movePtz(0, -5)} title="Tilt Up">▲</button>
                        <div />
                        <button type="button" className="vmix-dialog-btn" onClick={() => movePtz(-5, 0)} title="Pan Left">◄</button>
                        <button type="button" className="vmix-dialog-btn" onClick={resetPtz} title="Center" style={{ fontSize: 10, fontWeight: 700 }}>CTR</button>
                        <button type="button" className="vmix-dialog-btn" onClick={() => movePtz(5, 0)} title="Pan Right">►</button>
                        <div />
                        <button type="button" className="vmix-dialog-btn" onClick={() => movePtz(0, 5)} title="Tilt Down">▼</button>
                        <div />
                      </div>
                      <div style={{ fontSize: 11, color: '#94a3b8' }}>
                        <div>Pan: <strong>{ptz.pan}%</strong></div>
                        <div>Tilt: <strong>{ptz.tilt}%</strong></div>
                        <div>Zoom: <strong>{ptz.zoom.toFixed(2)}x</strong></div>
                      </div>
                    </div>
                  </div>

                  <div className="vmix-control-card">
                    <div className="vmix-control-card-title">Digital Zoom ({ptz.zoom.toFixed(2)}x)</div>
                    <div className="vmix-slider-row">
                      <input
                        type="range"
                        min={1}
                        max={4}
                        step={0.05}
                        value={ptz.zoom}
                        onChange={(e) => setZoom(Number(e.target.value))}
                      />
                      <span className="vmix-slider-value">{ptz.zoom.toFixed(2)}x</span>
                    </div>
                  </div>

                  <div className="vmix-control-card">
                    <div className="vmix-control-card-title">PTZ Presets</div>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 8 }}>
                      {[1, 2, 3, 4].map((id) => {
                        const hasPreset = ptz.presets.some((p) => p.id === id)
                        return (
                          <div key={id} style={{ display: 'flex', flexDirection: 'column', gap: 4, background: '#141820', padding: 6, borderRadius: 4, border: '1px solid #334155' }}>
                            <span style={{ fontSize: 10, fontWeight: 700, color: hasPreset ? '#38bdf8' : '#64748b', textAlign: 'center' }}>
                              Preset {id}
                            </span>
                            <button
                              type="button"
                              className={`vmix-dialog-btn ${hasPreset ? 'is-active' : ''}`}
                              style={{ fontSize: 10, padding: '3px 0' }}
                              onClick={() => recallPreset(id)}
                              disabled={!hasPreset}
                            >
                              Recall
                            </button>
                            <button
                              type="button"
                              className="vmix-dialog-btn"
                              style={{ fontSize: 10, padding: '3px 0' }}
                              onClick={() => savePreset(id)}
                            >
                              Save
                            </button>
                          </div>
                        )
                      })}
                    </div>
                  </div>
                </div>
              )
            })()}

            {/* ------------------------------------------------ TALLY LIGHT TAB */}
            {activeTab === 'tally' && (
              <div>
                <div style={{ marginBottom: 12 }}>
                  <h3 className="vmix-section-heading" style={{ margin: 0 }}>Tally Light</h3>
                  <p className="vmix-note" style={{ margin: '2px 0 0 0' }}>
                    Configure hardware tally pin mapping and smartphone wireless Web Tally for this camera/input.
                  </p>
                </div>

                {/* Tally Number and On-Air Status */}
                <div className="vmix-control-card">
                  <div className="vmix-control-card-title">Tally Assignment & Live State</div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16, alignItems: 'center' }}>
                    <div>
                      <label style={{ display: 'block', fontSize: 11, fontWeight: 600, color: '#94a3b8', marginBottom: 6 }}>
                        Tally Number (1 - 16)
                      </label>
                      <input
                        type="number"
                        className="vmix-input"
                        min={1}
                        max={16}
                        value={tallyNumber}
                        onChange={(e) => {
                          const num = Math.max(1, Math.min(16, parseInt(e.target.value) || 1))
                          setTallyNumber(num)
                          dispatch({
                            type: 'input/patch',
                            inputId: input.id,
                            patch: { tally: { tallyNumber: num, arduinoPin: tallyPin } }
                          })
                        }}
                        style={{ width: 120, fontSize: 14, fontWeight: 700 }}
                      />
                      <div style={{ fontSize: 10, color: '#64748b', marginTop: 4 }}>
                        Matches camera tally indicator number on switcher and web tally.
                      </div>
                    </div>

                    {/* High-visibility tally indicator */}
                    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: 14, background: '#0a0f1d', borderRadius: 6, border: '1px solid #1e293b' }}>
                      <div style={{ fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: 0.5, color: '#94a3b8', marginBottom: 6 }}>
                        Current Live Status
                      </div>
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: 8,
                          padding: '8px 16px',
                          borderRadius: 4,
                          fontSize: 13,
                          fontWeight: 800,
                          letterSpacing: 0.5,
                          backgroundColor: isLiveOnProgram ? '#dc2626' : isLiveOnPreview ? '#16a34a' : '#1e293b',
                          color: isLiveOnProgram ? '#fff' : isLiveOnPreview ? '#fff' : '#64748b',
                          boxShadow: isLiveOnProgram ? '0 0 16px rgba(220, 38, 38, 0.6)' : isLiveOnPreview ? '0 0 16px rgba(22, 163, 74, 0.4)' : 'none'
                        }}
                      >
                        <span
                          style={{
                            width: 10,
                            height: 10,
                            borderRadius: '50%',
                            backgroundColor: isLiveOnProgram ? '#fff' : isLiveOnPreview ? '#fff' : '#475569'
                          }}
                        />
                        {isLiveOnProgram ? 'PROGRAM (ON AIR)' : isLiveOnPreview ? 'PREVIEW (CUED)' : 'SAFE / OFF AIR'}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Smartphone Web Tally */}
                <div className="vmix-control-card">
                  <div className="vmix-control-card-title">Smartphone & Tablet Web Tally</div>
                  <p style={{ fontSize: 11, color: '#94a3b8', margin: '0 0 10px 0' }}>
                    Any phone or tablet browser connected to your local Wi-Fi can act as an on-camera tally light.
                  </p>
                  <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginBottom: 12 }}>
                    <input
                      type="text"
                      className="vmix-input"
                      readOnly
                      value={`http://${window.location.hostname || '127.0.0.1'}:3000/tally?input=${tallyNumber}`}
                      style={{ flex: 1, fontFamily: 'monospace', fontSize: 12, backgroundColor: '#0f172a' }}
                    />
                    <button
                      type="button"
                      className="vmix-dialog-btn"
                      onClick={() => {
                        const url = `http://${window.location.hostname || '127.0.0.1'}:3000/tally?input=${tallyNumber}`
                        navigator.clipboard?.writeText(url)
                      }}
                    >
                      Copy URL
                    </button>
                    <button
                      type="button"
                      className="vmix-dialog-btn"
                      onClick={() => {
                        const url = `http://${window.location.hostname || '127.0.0.1'}:3000/tally?input=${tallyNumber}`
                        window.open(url, '_blank')
                      }}
                    >
                      Open in Browser
                    </button>
                  </div>

                  {/* Smartphone Mockup */}
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px 0', background: '#0a0f1d', borderRadius: 6 }}>
                    <div
                      style={{
                        width: 140,
                        height: 90,
                        borderRadius: 8,
                        border: '3px solid #334155',
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        justifyContent: 'center',
                        backgroundColor: isLiveOnProgram ? '#dc2626' : isLiveOnPreview ? '#16a34a' : '#020617',
                        transition: 'background-color 0.2s ease',
                        boxShadow: isLiveOnProgram ? '0 0 24px rgba(220,38,38,0.5)' : isLiveOnPreview ? '0 0 24px rgba(22,163,74,0.4)' : 'none'
                      }}
                    >
                      <span style={{ fontSize: 26, fontWeight: 900, color: '#fff' }}>
                        {tallyNumber}
                      </span>
                      <span style={{ fontSize: 9, fontWeight: 700, color: 'rgba(255,255,255,0.8)', textTransform: 'uppercase', letterSpacing: 0.5 }}>
                        {isLiveOnProgram ? 'PROGRAM' : isLiveOnPreview ? 'PREVIEW' : 'STANDBY'}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Arduino / Hardware GPIO Pin */}
                <div className="vmix-control-card">
                  <div className="vmix-control-card-title">Arduino & Hardware GPIO Interface</div>
                  <div style={{ display: 'flex', gap: 16, alignItems: 'center' }}>
                    <div>
                      <label style={{ display: 'block', fontSize: 11, fontWeight: 600, color: '#94a3b8', marginBottom: 6 }}>
                        Digital Output Pin
                      </label>
                      <select
                        className="vmix-select"
                        value={tallyPin}
                        onChange={(e) => {
                          const pin = parseInt(e.target.value) || 2
                          setTallyPin(pin)
                          dispatch({
                            type: 'input/patch',
                            inputId: input.id,
                            patch: { tally: { tallyNumber, arduinoPin: pin } }
                          })
                        }}
                        style={{ width: 140 }}
                      >
                        {Array.from({ length: 12 }).map((_, i) => (
                          <option key={i + 2} value={i + 2}>
                            {`Pin D${i + 2}`}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div style={{ flex: 1, fontSize: 11, color: '#94a3b8' }}>
                      Sends a +5V logic HIGH trigger on pin D{tallyPin} when this input is live on Program, and low (0V) otherwise.
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* ------------------------------------------------ ADVANCED TAB */}
            {activeTab === 'advanced' && (
              <div>
                <div style={{ marginBottom: 12 }}>
                  <h3 className="vmix-section-heading" style={{ margin: 0 }}>Advanced Input Settings</h3>
                  <p className="vmix-note" style={{ margin: '2px 0 0 0' }}>
                    Configure hardware buffer delay, deinterlace algorithms, and image enhancement.
                  </p>
                </div>

                {/* Video & Audio Delay */}
                <div className="vmix-control-card">
                  <div className="vmix-control-card-title">Buffer Delay & Sync (vMix User Guide p. 82)</div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                    <PrecisionScrubber
                      label="Video Delay (Frames)"
                      value={videoDelayFrames}
                      min={0}
                      max={150}
                      step={1}
                      unit="f"
                      defaultValue={0}
                      onChange={(val) => {
                        setVideoDelayFrames(val)
                        dispatch({
                          type: 'input/patch',
                          inputId: input.id,
                          patch: {
                            advanced: {
                              delayFrames: val,
                              delayMs: Math.round(val * 33.33),
                              deinterlace: deinterlaceMode,
                              sharpen: sharpenValue
                            }
                          }
                        })
                      }}
                      onReset={() => {
                        setVideoDelayFrames(0)
                        dispatch({
                          type: 'input/patch',
                          inputId: input.id,
                          patch: {
                            advanced: {
                              delayFrames: 0,
                              delayMs: 0,
                              deinterlace: deinterlaceMode,
                              sharpen: sharpenValue
                            }
                          }
                        })
                      }}
                    />

                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '6px 10px', background: '#0f172a', borderRadius: 4, border: '1px solid #1e293b' }}>
                      <span style={{ fontSize: 11, color: '#94a3b8' }}>Equivalent Latency:</span>
                      <span style={{ fontSize: 12, fontWeight: 700, color: '#38bdf8', fontFamily: 'monospace' }}>
                        {Math.round(videoDelayFrames * 33.33)} ms (at 30 fps)
                      </span>
                    </div>
                  </div>
                </div>

                {/* Deinterlacing */}
                <div className="vmix-control-card">
                  <div className="vmix-control-card-title">Deinterlacing Algorithm</div>
                  <p style={{ fontSize: 11, color: '#94a3b8', margin: '0 0 8px 0' }}>
                    Select how interlaced video sources (1080i, 576i, 480i) are converted to progressive frames.
                  </p>
                  <div className="vmix-preset-grid">
                    {[
                      { id: 'none', label: 'None (Progressive / Pass-through)' },
                      { id: 'blend', label: 'Blend (Smooth / Interpolate fields)' },
                      { id: 'discard', label: 'Discard (Lower latency, drops field)' },
                      { id: 'bob', label: 'Bob (Doubles rate, adaptive scan)' }
                    ].map((mode) => (
                      <button
                        key={mode.id}
                        type="button"
                        className={`vmix-preset-btn ${deinterlaceMode === mode.id ? 'is-active' : ''}`}
                        onClick={() => {
                          setDeinterlaceMode(mode.id as any)
                          dispatch({
                            type: 'input/patch',
                            inputId: input.id,
                            patch: {
                              advanced: {
                                delayFrames: videoDelayFrames,
                                delayMs: Math.round(videoDelayFrames * 33.33),
                                deinterlace: mode.id as any,
                                sharpen: sharpenValue
                              }
                            }
                          })
                        }}
                      >
                        {mode.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Sharpening & Picture Enhancement */}
                <div className="vmix-control-card">
                  <div className="vmix-control-card-title">Image Enhancement</div>
                  <PrecisionScrubber
                    label="Sharpening"
                    value={sharpenValue}
                    min={0}
                    max={100}
                    step={1}
                    unit="%"
                    defaultValue={0}
                    onChange={(val) => {
                      setSharpenValue(val)
                      dispatch({
                        type: 'input/patch',
                        inputId: input.id,
                        patch: {
                          advanced: {
                            delayFrames: videoDelayFrames,
                            delayMs: Math.round(videoDelayFrames * 33.33),
                            deinterlace: deinterlaceMode,
                            sharpen: val
                          }
                        }
                      })
                    }}
                    onReset={() => {
                      setSharpenValue(0)
                      dispatch({
                        type: 'input/patch',
                        inputId: input.id,
                        patch: {
                          advanced: {
                            delayFrames: videoDelayFrames,
                            delayMs: Math.round(videoDelayFrames * 33.33),
                            deinterlace: deinterlaceMode,
                            sharpen: 0
                          }
                        }
                      })
                    }}
                  />
                </div>

                <div className="vmix-button-row">
                  <button
                    type="button"
                    className="vmix-dialog-btn"
                    onClick={() => {
                      setVideoDelayFrames(0)
                      setDeinterlaceMode('none')
                      setSharpenValue(0)
                      dispatch({
                        type: 'input/patch',
                        inputId: input.id,
                        patch: {
                          advanced: {
                            delayFrames: 0,
                            delayMs: 0,
                            deinterlace: 'none',
                            sharpen: 0
                          }
                        }
                      })
                    }}
                  >
                    Reset Advanced Settings
                  </button>
                </div>
              </div>
            )}

            {/* -------------------------------------------------- PLAYLIST TAB */}
            {activeTab === 'playlist' && (
              <div>
                <h3 className="vmix-section-heading">Media Playlist Queue</h3>
                <div className="vmix-control-card">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                    <div className="vmix-control-card-title" style={{ margin: 0 }}>
                      Queue ({input.source.playlistItems?.length ?? 0} items)
                    </div>
                    <button
                      type="button"
                      className="vmix-btn-browse"
                      onClick={() => void (async () => {
                        const res = await window.openmix.pickFile({
                          title: 'Add Track to Playlist',
                          filters: [
                            { name: 'All Media Files', extensions: ['mp4', 'webm', 'mkv', 'mov', 'mp3', 'wav', 'aac', 'flac', 'png', 'jpg'] },
                            { name: 'Video Files', extensions: ['mp4', 'webm', 'mkv', 'mov'] },
                            { name: 'Audio Files', extensions: ['mp3', 'wav', 'aac', 'flac'] }
                          ]
                        })
                        if (!res) return
                        const base = res.split(/[/|\\]/).pop() ?? 'Track'
                        const item = { id: Math.random().toString(36).slice(2, 9), name: base, filePath: res }
                        dispatch({ type: 'playlist/addItem', inputId: input.id, item })
                      })()}
                    >
                      <IconFolder size={12} style={{ marginRight: 4 }} />
                      Add Media File...
                    </button>
                  </div>

                  {(input.source.playlistItems?.length ?? 0) === 0 ? (
                    <div style={{ padding: '24px 12px', textAlign: 'center', color: '#64748b', fontSize: 12 }}>
                      Playlist is empty. Add video or audio files above.
                    </div>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 4, maxHeight: 220, overflowY: 'auto' }}>
                      {input.source.playlistItems?.map((it, idx) => {
                        const isPlaying = (input.source.playlistIndex ?? 0) === idx
                        return (
                          <div
                            key={it.id}
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              padding: '6px 10px',
                              background: isPlaying ? '#1e3a5f' : '#141820',
                              border: `1px solid ${isPlaying ? '#38bdf8' : '#334155'}`,
                              borderRadius: 4
                            }}
                          >
                            <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0, flex: 1 }}>
                              <span style={{ fontSize: 11, fontWeight: 700, color: isPlaying ? '#38bdf8' : '#94a3b8' }}>
                                #{idx + 1}
                              </span>
                              <span style={{ fontSize: 12, fontWeight: 600, color: '#f1f5f9', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                {it.name}
                              </span>
                              {isPlaying && (
                                <span style={{ fontSize: 9.5, fontWeight: 700, background: '#0284c7', color: '#fff', padding: '1px 5px', borderRadius: 2 }}>
                                  PLAYING
                                </span>
                              )}
                            </div>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                              <button
                                type="button"
                                className="vmix-dialog-btn"
                                style={{ padding: '2px 8px', fontSize: 10 }}
                                onClick={() => dispatch({ type: 'playlist/setIndex', inputId: input.id, index: idx })}
                              >
                                Play Now
                              </button>
                              <button
                                type="button"
                                style={{ background: 'transparent', border: 'none', color: '#ef4444', cursor: 'pointer', fontSize: 11 }}
                                onClick={() => dispatch({ type: 'playlist/removeItem', inputId: input.id, itemId: it.id })}
                              >
                                ✕
                              </button>
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  )}
                </div>

                <div className="vmix-control-card">
                  <div className="vmix-control-card-title">Playlist Controls</div>
                  <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                    <button
                      type="button"
                      className="vmix-dialog-btn"
                      onClick={() => dispatch({ type: 'playlist/prev', inputId: input.id })}
                    >
                      ‹ Previous Track
                    </button>
                    <button
                      type="button"
                      className="vmix-dialog-btn"
                      onClick={() => dispatch({ type: 'playlist/next', inputId: input.id })}
                    >
                      Next Track ›
                    </button>
                    <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11, color: '#cbd5e1', cursor: 'pointer', marginLeft: 10 }}>
                      <input
                        type="checkbox"
                        checked={input.source.playlistAutoAdvance !== false}
                        onChange={() => dispatch({ type: 'playlist/toggleAutoAdvance', inputId: input.id })}
                      />
                      Auto-advance
                    </label>
                  </div>
                </div>
              </div>
            )}

            {/* ---------------------------------------------------- TITLE TAB */}
            {activeTab === 'title' && (() => {
              const gtPreset = input.source.titleTemplateId ? findGtPreset(input.source.titleTemplateId) : undefined
              const gtData = input.source.gtData ?? {}

              const updateGt = (patch: Partial<import('@shared/types').GtTitleData>): void => {
                const nextGtData = { ...gtData, ...patch }
                dispatch({
                  type: 'input/patch',
                  inputId: input.id,
                  patch: {
                    source: {
                      ...input.source,
                      gtData: nextGtData,
                      title: {
                        ...(input.source.title ?? defaultTitlePayload()),
                        text: nextGtData.headline ?? input.source.title?.text ?? '',
                        subtext: nextGtData.description ?? input.source.title?.subtext ?? ''
                      }
                    }
                  }
                })
              }

              return (
              <div>
                <h3 className="vmix-section-heading">
                  {gtPreset ? `vMix GT Title Editor — ${gtPreset.name}` : 'Title / Lower Third Typography'}
                </h3>

                {gtPreset && (
                  <div className="vmix-control-card" style={{ border: '1px solid #0284c7', background: 'rgba(2, 132, 199, 0.08)' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                      <div className="vmix-control-card-title" style={{ margin: 0, color: '#38bdf8' }}>
                        ⚡ GT Title: {gtPreset.name} ({gtPreset.category})
                      </div>
                      <span style={{ fontSize: 10, color: '#64748b' }}>Choose a template below</span>
                    </div>

                    <div className="vmix-title-settings-category-grid" role="tablist" aria-label="Title categories">
                      {GT_CATEGORIES.map((category) => (
                        <button
                          key={category}
                          type="button"
                          className={`vmix-btn-small ${titleCategory === category ? 'is-active' : ''}`}
                          onClick={() => setTitleCategory(category)}
                          role="tab"
                          aria-selected={titleCategory === category}
                        >
                          {category.replace('GT ', '')}
                        </button>
                      ))}
                    </div>

                    <div className="vmix-title-settings-template-grid" role="listbox" aria-label="Title templates">
                      {getGtPresetsByCategory(titleCategory).map((preset) => {
                        const isSelected = gtPreset.id === preset.id
                        return (
                          <button
                            key={preset.id}
                            type="button"
                            className={`vmix-title-settings-template ${isSelected ? 'is-selected' : ''}`}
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
                            role="option"
                            aria-selected={isSelected}
                          >
                            <span className="vmix-title-settings-template__swatch" style={{ background: preset.accentColor }} />
                            <span>
                              <strong>{preset.name}</strong>
                              <small>{preset.category}</small>
                            </span>
                            {isSelected && <b>✓</b>}
                          </button>
                        )
                      })}
                    </div>

                    {/* Content Fields: Headline & Subtitle */}
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 10 }}>
                      <div className="vmix-form-group">
                        <label>Headline / Main Title</label>
                        <input
                          type="text"
                          value={gtData.headline ?? gtPreset.headline}
                          onChange={(e) => updateGt({ headline: e.target.value })}
                          placeholder="Enter headline..."
                        />
                      </div>
                      <div className="vmix-form-group">
                        <label>Subtitle / Description</label>
                        <input
                          type="text"
                          value={gtData.description ?? gtPreset.description}
                          onChange={(e) => updateGt({ description: e.target.value })}
                          placeholder="Enter subtitle..."
                        />
                      </div>
                    </div>

                    {/* ScoreBoard Controls */}
                    {(gtPreset.category === 'GT ScoreBoard' || gtData.homeScore !== undefined || gtPreset.id.includes('score')) && (
                      <div style={{ background: '#0b1322', padding: 10, borderRadius: 6, border: '1px solid #1e293b', marginBottom: 12 }}>
                        <div style={{ fontSize: 11, fontWeight: 700, color: '#38bdf8', marginBottom: 8, textTransform: 'uppercase' }}>
                          🏆 Scoreboard Live Controller
                        </div>
                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 10 }}>
                          {/* Home Team */}
                          <div style={{ background: '#0f172a', padding: 8, borderRadius: 4, border: '1px solid #334155' }}>
                            <label style={{ fontSize: 10.5, fontWeight: 700, color: '#94a3b8', display: 'block', marginBottom: 4 }}>
                              Home Team
                            </label>
                            <input
                              type="text"
                              value={gtData.homeTeam ?? 'HOME'}
                              onChange={(e) => updateGt({ homeTeam: e.target.value })}
                              style={{ width: '100%', marginBottom: 6 }}
                            />
                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                              <span style={{ fontSize: 24, fontWeight: 900, color: '#38bdf8', minWidth: 40 }}>
                                {gtData.homeScore ?? 0}
                              </span>
                              <div style={{ display: 'flex', gap: 3 }}>
                                <button
                                  type="button"
                                  className="vmix-dialog-btn"
                                  style={{ padding: '2px 7px', fontSize: 11 }}
                                  onClick={() => updateGt({ homeScore: Math.max(0, (gtData.homeScore ?? 0) - 1) })}
                                >
                                  -1
                                </button>
                                <button
                                  type="button"
                                  className="vmix-dialog-btn"
                                  style={{ padding: '2px 7px', fontSize: 11, color: '#22c55e' }}
                                  onClick={() => updateGt({ homeScore: (gtData.homeScore ?? 0) + 1 })}
                                >
                                  +1
                                </button>
                                <button
                                  type="button"
                                  className="vmix-dialog-btn"
                                  style={{ padding: '2px 7px', fontSize: 11, color: '#38bdf8' }}
                                  onClick={() => updateGt({ homeScore: (gtData.homeScore ?? 0) + 2 })}
                                >
                                  +2
                                </button>
                                <button
                                  type="button"
                                  className="vmix-dialog-btn"
                                  style={{ padding: '2px 7px', fontSize: 11, color: '#f59e0b' }}
                                  onClick={() => updateGt({ homeScore: (gtData.homeScore ?? 0) + 3 })}
                                >
                                  +3
                                </button>
                                <button
                                  type="button"
                                  className="vmix-dialog-btn"
                                  style={{ padding: '2px 7px', fontSize: 11, color: '#ef4444' }}
                                  onClick={() => updateGt({ homeScore: 0 })}
                                  title="Reset score to 0"
                                >
                                  0
                                </button>
                              </div>
                            </div>
                          </div>

                          {/* Away Team */}
                          <div style={{ background: '#0f172a', padding: 8, borderRadius: 4, border: '1px solid #334155' }}>
                            <label style={{ fontSize: 10.5, fontWeight: 700, color: '#94a3b8', display: 'block', marginBottom: 4 }}>
                              Away Team
                            </label>
                            <input
                              type="text"
                              value={gtData.awayTeam ?? 'AWAY'}
                              onChange={(e) => updateGt({ awayTeam: e.target.value })}
                              style={{ width: '100%', marginBottom: 6 }}
                            />
                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                              <span style={{ fontSize: 24, fontWeight: 900, color: '#f43f5e', minWidth: 40 }}>
                                {gtData.awayScore ?? 0}
                              </span>
                              <div style={{ display: 'flex', gap: 3 }}>
                                <button
                                  type="button"
                                  className="vmix-dialog-btn"
                                  style={{ padding: '2px 7px', fontSize: 11 }}
                                  onClick={() => updateGt({ awayScore: Math.max(0, (gtData.awayScore ?? 0) - 1) })}
                                >
                                  -1
                                </button>
                                <button
                                  type="button"
                                  className="vmix-dialog-btn"
                                  style={{ padding: '2px 7px', fontSize: 11, color: '#22c55e' }}
                                  onClick={() => updateGt({ awayScore: (gtData.awayScore ?? 0) + 1 })}
                                >
                                  +1
                                </button>
                                <button
                                  type="button"
                                  className="vmix-dialog-btn"
                                  style={{ padding: '2px 7px', fontSize: 11, color: '#38bdf8' }}
                                  onClick={() => updateGt({ awayScore: (gtData.awayScore ?? 0) + 2 })}
                                >
                                  +2
                                </button>
                                <button
                                  type="button"
                                  className="vmix-dialog-btn"
                                  style={{ padding: '2px 7px', fontSize: 11, color: '#f59e0b' }}
                                  onClick={() => updateGt({ awayScore: (gtData.awayScore ?? 0) + 3 })}
                                >
                                  +3
                                </button>
                                <button
                                  type="button"
                                  className="vmix-dialog-btn"
                                  style={{ padding: '2px 7px', fontSize: 11, color: '#ef4444' }}
                                  onClick={() => updateGt({ awayScore: 0 })}
                                  title="Reset score to 0"
                                >
                                  0
                                </button>
                              </div>
                            </div>
                          </div>
                        </div>

                        {/* Period & Game Clock */}
                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                          <div className="vmix-form-group">
                            <label>Period / Quarter / Half</label>
                            <input
                              type="text"
                              value={gtData.period ?? '1ST HALF'}
                              onChange={(e) => updateGt({ period: e.target.value })}
                              placeholder="e.g. 1st, 2nd, OT, Final"
                            />
                          </div>
                          <div className="vmix-form-group">
                            <label>Game Clock / Status</label>
                            <input
                              type="text"
                              value={gtData.gameClock ?? '12:00'}
                              onChange={(e) => updateGt({ gameClock: e.target.value })}
                              placeholder="e.g. 12:00, 74:20"
                            />
                          </div>
                        </div>
                      </div>
                    )}

                    {/* Timer Controls */}
                    {(gtPreset.category === 'GT Timer' || gtData.timerMode !== undefined || gtPreset.id.includes('timer')) && (
                      <div style={{ background: '#0b1322', padding: 10, borderRadius: 6, border: '1px solid #1e293b', marginBottom: 12 }}>
                        <div style={{ fontSize: 11, fontWeight: 700, color: '#38bdf8', marginBottom: 8, textTransform: 'uppercase' }}>
                          ⏱ GT Live Digital Clock / Timer
                        </div>
                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 8 }}>
                          <div className="vmix-form-group">
                            <label>Timer Mode</label>
                            <select
                              value={gtData.timerMode ?? 'clock'}
                              onChange={(e) => updateGt({ timerMode: e.target.value as 'clock' | 'countdown' | 'stopwatch' })}
                            >
                              <option value="clock">Live Broadcast Digital Clock</option>
                              <option value="countdown">Countdown Timer</option>
                              <option value="stopwatch">Stopwatch / Count Up</option>
                            </select>
                          </div>
                          <div className="vmix-form-group">
                            <label>Format / Initial Seconds</label>
                            {gtData.timerMode === 'countdown' ? (
                              <input
                                type="number"
                                min={0}
                                value={gtData.timerSeconds ?? 300}
                                onChange={(e) => updateGt({ timerSeconds: Number(e.target.value) })}
                                placeholder="Seconds (e.g. 300 for 5m)"
                              />
                            ) : (
                              <select
                                value={gtData.timerFormat ?? '12h'}
                                onChange={(e) => updateGt({ timerFormat: e.target.value as '12h' | '24h' })}
                              >
                                <option value="12h">12-Hour (AM/PM)</option>
                                <option value="24h">24-Hour Military</option>
                              </select>
                            )}
                          </div>
                        </div>
                        {gtData.timerMode === 'countdown' && (
                          <div style={{ display: 'flex', gap: 6 }}>
                            <button
                              type="button"
                              className={`vmix-dialog-btn ${gtData.timerRunning ? 'is-active' : ''}`}
                              onClick={() => updateGt({ timerRunning: !gtData.timerRunning })}
                            >
                              {gtData.timerRunning ? '⏸ Pause Timer' : '▶ Start Timer'}
                            </button>
                            <button
                              type="button"
                              className="vmix-dialog-btn"
                              onClick={() => updateGt({ timerSeconds: (gtData.timerSeconds ?? 300) + 60 })}
                            >
                              +1 Min
                            </button>
                            <button
                              type="button"
                              className="vmix-dialog-btn"
                              onClick={() => updateGt({ timerSeconds: (gtData.timerSeconds ?? 300) + 300 })}
                            >
                              +5 Min
                            </button>
                            <button
                              type="button"
                              className="vmix-dialog-btn vmix-dialog-btn--cancel"
                              onClick={() => updateGt({ timerSeconds: 300, timerRunning: false })}
                            >
                              Reset (5m)
                            </button>
                          </div>
                        )}
                      </div>
                    )}

                    {/* Ticker Controls */}
                    {(gtPreset.category === 'GT Ticker' || gtData.tickerText !== undefined || gtPreset.id.includes('ticker')) && (
                      <div style={{ background: '#0b1322', padding: 10, borderRadius: 6, border: '1px solid #1e293b', marginBottom: 12 }}>
                        <div style={{ fontSize: 11, fontWeight: 700, color: '#38bdf8', marginBottom: 8, textTransform: 'uppercase' }}>
                          📢 Ticker Crawl Content & Speed
                        </div>
                        <div className="vmix-form-group">
                          <label>Continuous Crawl Text (Items separated by +++ or •)</label>
                          <textarea
                            rows={3}
                            value={gtData.tickerText ?? gtPreset.defaultData?.tickerText ?? gtData.headline ?? 'BREAKING NEWS: Live stream update'}
                            onChange={(e) => updateGt({ tickerText: e.target.value })}
                            style={{ width: '100%', resize: 'vertical', fontSize: 11 }}
                          />
                        </div>
                        <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: 10 }}>
                          <div className="vmix-form-group">
                            <label>Crawl Speed ({gtData.tickerSpeed ?? 120} px/s)</label>
                            <input
                              type="range"
                              min={40}
                              max={360}
                              step={10}
                              value={gtData.tickerSpeed ?? 120}
                              onChange={(e) => updateGt({ tickerSpeed: Number(e.target.value) })}
                            />
                          </div>
                          <div className="vmix-form-group">
                            <label>Category Tag / Badge</label>
                            <input
                              type="text"
                              value={gtData.tag ?? gtPreset.defaultData?.tag ?? 'NEWS'}
                              onChange={(e) => updateGt({ tag: e.target.value })}
                            />
                          </div>
                        </div>
                      </div>
                    )}

                    {/* Color Customization */}
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 10 }}>
                      <div className="vmix-form-group">
                        <label>Primary Color</label>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          <input
                            type="color"
                            value={gtData.primaryColor ?? gtPreset.primaryColor}
                            onChange={(e) => updateGt({ primaryColor: e.target.value })}
                            style={{ width: 36, height: 26, padding: 0, cursor: 'pointer' }}
                          />
                          <span style={{ fontSize: 10, color: '#94a3b8' }}>{gtData.primaryColor ?? gtPreset.primaryColor}</span>
                        </div>
                      </div>
                      <div className="vmix-form-group">
                        <label>Accent Color</label>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          <input
                            type="color"
                            value={gtData.accentColor ?? gtPreset.accentColor}
                            onChange={(e) => updateGt({ accentColor: e.target.value })}
                            style={{ width: 36, height: 26, padding: 0, cursor: 'pointer' }}
                          />
                          <span style={{ fontSize: 10, color: '#94a3b8' }}>{gtData.accentColor ?? gtPreset.accentColor}</span>
                        </div>
                      </div>
                      <div className="vmix-form-group">
                        <label>Reset Colors</label>
                        <button
                          type="button"
                          className="vmix-dialog-btn"
                          style={{ padding: '4px 8px', fontSize: 11 }}
                          onClick={() => updateGt({
                            primaryColor: gtPreset.primaryColor,
                            accentColor: gtPreset.accentColor,
                            backgroundColor: gtPreset.backgroundColor
                          })}
                        >
                          Reset Defaults
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                {/* Title Editor / GT Designer quick links */}
                <div className="vmix-control-card" style={{ marginBottom: 12, border: '1px solid #1e293b', background: '#0e1422' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <div>
                      <div className="vmix-control-card-title" style={{ margin: 0, display: 'flex', alignItems: 'center', gap: 6, color: '#38bdf8' }}>
                        <IconType size={13} />
                        <span>Title Editor & Title Designer</span>
                      </div>
                      <p className="vmix-control-card-desc" style={{ margin: '4px 0 0 0' }}>
                        {gtPreset ? `Active Title Template: ${gtPreset.name} (${gtPreset.category})` : 'Standard Title / Lower Third'}
                      </p>
                    </div>
                    <div style={{ display: 'flex', gap: 8 }}>
                      <button
                        type="button"
                        className="vmix-dialog-btn vmix-dialog-btn--ok"
                        onClick={() => {
                          onClose()
                          onOpenTitleEditor?.(input.id)
                        }}
                      >
                        <IconType size={11} style={{ marginRight: 4 }} />
                        Open Title Editor…
                      </button>
                      <button
                        type="button"
                        className="vmix-dialog-btn"
                        style={{ background: '#0284c7', borderColor: '#38bdf8', color: '#fff' }}
                        onClick={() => {
                          onClose()
                          onOpenGtDesigner?.(input.id)
                        }}
                      >
                        <IconLayers size={11} style={{ marginRight: 4 }} />
                        Title Designer…
                      </button>
                    </div>
                  </div>
                </div>

                <div className="vmix-control-card">
                  <div className="vmix-control-card-title">Content & Text Rolls</div>
                  <div className="vmix-form-group">
                    <label>{titlePayload.ticker ? 'Ticker Crawl Text' : titlePayload.roll ? 'Rolling Credits / Text' : 'Headline Text'}</label>
                    {titlePayload.ticker || titlePayload.roll ? (
                      <textarea
                        rows={3}
                        value={titlePayload.text}
                        style={{ width: '100%', resize: 'vertical' }}
                        onChange={(e) =>
                          dispatch({
                            type: 'input/patch',
                            inputId: input.id,
                            patch: {
                              source: {
                                ...input.source,
                                title: {
                                  ...titlePayload,
                                  text: e.target.value
                                }
                              }
                            }
                          })
                        }
                      />
                    ) : (
                      <input
                        type="text"
                        value={titlePayload.text}
                        onChange={(e) =>
                          dispatch({
                            type: 'input/patch',
                            inputId: input.id,
                            patch: {
                              source: {
                                ...input.source,
                                title: {
                                  ...titlePayload,
                                  text: e.target.value
                                }
                              }
                            }
                          })
                        }
                      />
                    )}
                  </div>
                  <div className="vmix-form-group">
                    <label>{titlePayload.ticker ? 'Ticker Badge / Category' : 'Subtitle / Description'}</label>
                    <input
                      type="text"
                      value={titlePayload.subtext}
                      onChange={(e) =>
                        dispatch({
                          type: 'input/patch',
                          inputId: input.id,
                          patch: {
                            source: {
                              ...input.source,
                              title: {
                                ...titlePayload,
                                subtext: e.target.value
                              }
                            }
                          }
                        })
                      }
                    />
                  </div>

                  {/* Ticker & Rolling Animation Modes */}
                  <div style={{ marginTop: 12, paddingTop: 10, borderTop: '1px solid #283241' }}>
                    <div style={{ display: 'flex', gap: 16, alignItems: 'center', marginBottom: 10 }}>
                      <label style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer', fontSize: 12, color: '#e2e8f0' }}>
                        <input
                          type="checkbox"
                          checked={Boolean(titlePayload.ticker)}
                          onChange={(e) =>
                            dispatch({
                              type: 'input/patch',
                              inputId: input.id,
                              patch: {
                                source: {
                                ...input.source,
                                title: {
                                  ...titlePayload,
                                  ticker: e.target.checked,
                                  roll: e.target.checked ? false : titlePayload.roll,
                                  tickerSpeed: titlePayload.tickerSpeed ?? 120
                                }
                              }
                            }
                          })
                        }
                      />
                      Horizontal Ticker Crawl
                    </label>

                    <label style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer', fontSize: 12, color: '#e2e8f0' }}>
                      <input
                        type="checkbox"
                        checked={Boolean(titlePayload.roll)}
                        onChange={(e) =>
                          dispatch({
                            type: 'input/patch',
                            inputId: input.id,
                            patch: {
                              source: {
                                ...input.source,
                                title: {
                                  ...titlePayload,
                                  roll: e.target.checked,
                                  ticker: e.target.checked ? false : titlePayload.ticker,
                                  rollSpeed: titlePayload.rollSpeed ?? 60
                                }
                              }
                            }
                          })
                        }
                      />
                      Vertical Credits Roll
                    </label>
                  </div>

                  {(titlePayload.ticker || titlePayload.roll) && (
                    <div className="vmix-form-group" style={{ marginTop: 8 }}>
                      <label>
                        {titlePayload.ticker ? 'Ticker Crawl Speed' : 'Vertical Roll Speed'} ({titlePayload.ticker ? (titlePayload.tickerSpeed ?? 120) : (titlePayload.rollSpeed ?? 60)} px/sec)
                      </label>
                      <div className="vmix-slider-row">
                        <input
                          type="range"
                          min={20}
                          max={350}
                          step={5}
                          value={titlePayload.ticker ? (titlePayload.tickerSpeed ?? 120) : (titlePayload.rollSpeed ?? 60)}
                          onChange={(e) =>
                            dispatch({
                              type: 'input/patch',
                              inputId: input.id,
                              patch: {
                                source: {
                                  ...input.source,
                                  title: {
                                    ...titlePayload,
                                    tickerSpeed: titlePayload.ticker ? Number(e.target.value) : titlePayload.tickerSpeed,
                                    rollSpeed: titlePayload.roll ? Number(e.target.value) : titlePayload.rollSpeed
                                  }
                                }
                              }
                            })
                          }
                        />
                        <span className="vmix-slider-value">
                          {titlePayload.ticker ? (titlePayload.tickerSpeed ?? 120) : (titlePayload.rollSpeed ?? 60)} px/s
                        </span>
                      </div>
                    </div>
                  )}
                </div>

                <div className="vmix-control-card">
                  <div className="vmix-control-card-title">Typography & Colors</div>
                  <div className="vmix-form-group">
                    <label>Font Size ({titlePayload.fontSize}px)</label>
                    <div className="vmix-slider-row">
                      <input
                        type="range"
                        min={16}
                        max={160}
                        value={titlePayload.fontSize}
                        onChange={(e) =>
                          dispatch({
                            type: 'input/patch',
                            inputId: input.id,
                            patch: {
                              source: {
                                ...input.source,
                                title: {
                                  ...titlePayload,
                                  fontSize: Number(e.target.value)
                                }
                              }
                            }
                          })
                        }
                      />
                      <span className="vmix-slider-value">{titlePayload.fontSize}px</span>
                    </div>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                    <div className="vmix-form-group">
                      <label>Text Colour</label>
                      <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                        <input
                          type="color"
                          value={titlePayload.colour || '#ffffff'}
                          onChange={(e) =>
                            dispatch({
                              type: 'input/patch',
                              inputId: input.id,
                              patch: {
                                source: {
                                  ...input.source,
                                  title: {
                                    ...titlePayload,
                                    colour: e.target.value
                                  }
                                }
                              }
                            })
                          }
                          style={{ width: 40, height: 30, cursor: 'pointer', padding: 0 }}
                        />
                        <span style={{ fontFamily: 'monospace' }}>
                          {titlePayload.colour || '#ffffff'}
                        </span>
                      </div>
                    </div>

                    <div className="vmix-form-group">
                      <label>Banner Background</label>
                      <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                        <input
                          type="color"
                          value={
                            titlePayload.background?.startsWith('#')
                              ? titlePayload.background.substring(0, 7)
                              : '#000000'
                          }
                          onChange={(e) =>
                            dispatch({
                              type: 'input/patch',
                              inputId: input.id,
                              patch: {
                                source: {
                                  ...input.source,
                                  title: {
                                    ...titlePayload,
                                    background: `${e.target.value}cc`
                                  }
                                }
                              }
                            })
                          }
                          style={{ width: 40, height: 30, cursor: 'pointer', padding: 0 }}
                        />
                        <span style={{ fontFamily: 'monospace' }}>
                          {titlePayload.background || 'Transparent'}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="vmix-control-card">
                  <div className="vmix-control-card-title">Alignment & Placement</div>
                  <div className="vmix-form-group">
                    <label>Horizontal Alignment</label>
                    <div className="vmix-preset-grid">
                      {(['left', 'center', 'right'] as const).map((align) => (
                        <button
                          key={align}
                          className={`vmix-preset-btn ${
                            titlePayload.align === align ? 'is-active' : ''
                          }`}
                          onClick={() =>
                            dispatch({
                              type: 'input/patch',
                              inputId: input.id,
                              patch: {
                                source: {
                                  ...input.source,
                                  title: {
                                    ...titlePayload,
                                    align
                                  }
                                }
                              }
                            })
                          }
                        >
                          {align.toUpperCase()}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="vmix-form-group">
                    <label>Vertical Position</label>
                    <div className="vmix-preset-grid">
                      {(['top', 'middle', 'bottom'] as const).map((pos) => (
                        <button
                          key={pos}
                          className={`vmix-preset-btn ${
                            titlePayload.position === pos ? 'is-active' : ''
                          }`}
                          onClick={() =>
                            dispatch({
                              type: 'input/patch',
                              inputId: input.id,
                              patch: {
                                source: {
                                  ...input.source,
                                  title: {
                                    ...titlePayload,
                                    position: pos
                                  }
                                }
                              }
                            })
                          }
                        >
                          {pos.toUpperCase()}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Data Source Binding (CSV / Excel / JSON) */}
                <div className="vmix-control-card">
                  <div className="vmix-control-card-title">Data Source Binding (CSV / JSON)</div>
                  <p className="vmix-note" style={{ marginBottom: 10 }}>
                    Bind dynamic CSV/JSON tabular data to this title to step through names, scores, or lower-third entries.
                  </p>
                  <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
                    <button
                      type="button"
                      className="vmix-btn-browse"
                      onClick={() => void (async () => {
                        const res = await window.openmix.pickFile({
                          title: 'Load Title Data Source (CSV)',
                          filters: [{ name: 'CSV / Delimited Files', extensions: ['csv', 'tsv', 'txt'] }]
                        })
                        if (!res) return
                        try {
                          const content = await window.openmix.readTextFile?.(res)
                          if (!content) return
                          const lines: string[] = content.split(/\r?\n/).map((l: string) => l.trim()).filter(Boolean)
                          if (lines.length === 0) return
                          const delimiter = lines[0].includes('\t') ? '\t' : lines[0].includes(';') ? ';' : ','
                          const headers: string[] = lines[0].split(delimiter).map((h: string) => h.replace(/^["']|["']$/g, '').trim())
                          const rows: Array<Record<string, string>> = lines.slice(1).map((line: string) => {
                            const cells = line.split(delimiter).map((c: string) => c.replace(/^["']|["']$/g, '').trim())
                            const rowObj: Record<string, string> = {}
                            headers.forEach((h: string, i: number) => { rowObj[h] = cells[i] ?? '' })
                            return rowObj
                          })
                          dispatch({
                            type: 'title/setData',
                            inputId: input.id,
                            data: {
                              sourceType: 'csv',
                              sourcePath: res,
                              headers,
                              rows,
                              rowIndex: 0,
                              currentRow: 0,
                              fieldMappings: {
                                headline: headers[0] || 'headline',
                                subtitle: headers[1] || 'subtitle'
                              }
                            }
                          })
                        } catch (e) {
                          console.error('Failed to parse CSV:', e)
                        }
                      })()}
                    >
                      <IconFolder size={12} style={{ marginRight: 4 }} />
                      Load CSV Data File...
                    </button>

                    {input.source.titleData && (
                      <button
                        type="button"
                        className="vmix-dialog-btn"
                        onClick={() => dispatch({ type: 'title/setData', inputId: input.id, data: undefined })}
                      >
                        Clear Data Binding
                      </button>
                    )}
                  </div>

                  {input.source.titleData && (() => {
                    const td = input.source.titleData
                    const curRow = td.currentRow ?? td.rowIndex ?? 0
                    const headers = td.headers ?? []
                    const headline = td.fieldMappings?.headline ?? td.textKey ?? ''
                    const subtitle = td.fieldMappings?.subtitle ?? td.subtextKey ?? ''
                    return (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                          <div className="vmix-form-group">
                            <label>Headline Field</label>
                            <select
                              value={headline}
                              onChange={(e) => {
                                dispatch({
                                  type: 'title/setData',
                                  inputId: input.id,
                                  data: {
                                    ...td,
                                    textKey: e.target.value,
                                    fieldMappings: { ...td.fieldMappings, headline: e.target.value, subtitle }
                                  }
                                })
                              }}
                            >
                              {headers.map((h: string) => (
                                <option key={h} value={h}>{h}</option>
                              ))}
                            </select>
                          </div>
                          <div className="vmix-form-group">
                            <label>Subtitle Field</label>
                            <select
                              value={subtitle}
                              onChange={(e) => {
                                dispatch({
                                  type: 'title/setData',
                                  inputId: input.id,
                                  data: {
                                    ...td,
                                    subtextKey: e.target.value,
                                    fieldMappings: { headline, subtitle: e.target.value }
                                  }
                                })
                              }}
                            >
                              <option value="">(None)</option>
                              {headers.map((h: string) => (
                                <option key={h} value={h}>{h}</option>
                              ))}
                            </select>
                          </div>
                        </div>

                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', background: '#141820', padding: '8px 12px', borderRadius: 4, border: '1px solid #334155' }}>
                          <div style={{ fontSize: 11, fontWeight: 700, color: '#38bdf8' }}>
                            Row {curRow + 1} of {td.rows.length}
                          </div>
                          <div style={{ display: 'flex', gap: 6 }}>
                            <button
                              type="button"
                              className="vmix-dialog-btn"
                              disabled={curRow <= 0}
                              onClick={() => dispatch({ type: 'title/prevDataRow', inputId: input.id })}
                            >
                              ‹ Prev Row
                            </button>
                            <button
                              type="button"
                              className="vmix-dialog-btn"
                              disabled={curRow >= td.rows.length - 1}
                              onClick={() => dispatch({ type: 'title/nextDataRow', inputId: input.id })}
                            >
                              Next Row ›
                            </button>
                          </div>
                        </div>
                      </div>
                    )
                  })()}
                </div>
              </div>
            </div>
            )
            })()}

            {/* ---------------------------------------------------- BIBLE & WORSHIP TAB */}
            {activeTab === 'bible' && (
              <div>
                <h3 className="vmix-section-heading">
                  {input.source.song ? 'Worship Song & Hymn Settings' : 'Bible Scripture Settings'}
                </h3>

                {input.source.scripture && (
                  <>
                    <div className="vmix-control-card">
                      <div className="vmix-control-card-title">Scripture Fast Navigation Stepper</div>
                      <div style={{ display: 'flex', gap: 6, marginBottom: 12 }}>
                        <button
                          type="button"
                          className="vmix-preset-btn"
                          style={{ flex: 1, padding: '6px 10px', fontSize: 11 }}
                          onClick={() => dispatch({ type: 'scripture/prevVerse', inputId: input.id })}
                        >
                          ‹ Previous Verse
                        </button>
                        <button
                          type="button"
                          className="vmix-preset-btn"
                          style={{ flex: 1, padding: '6px 10px', fontSize: 11 }}
                          onClick={() => dispatch({ type: 'scripture/nextVerse', inputId: input.id })}
                        >
                          Next Verse ›
                        </button>
                        <button
                          type="button"
                          className="vmix-preset-btn"
                          style={{ flex: 1, padding: '6px 10px', fontSize: 11 }}
                          onClick={() => dispatch({ type: 'scripture/prevChapter', inputId: input.id })}
                        >
                          ‹ Prev Chapter
                        </button>
                        <button
                          type="button"
                          className="vmix-preset-btn"
                          style={{ flex: 1, padding: '6px 10px', fontSize: 11 }}
                          onClick={() => dispatch({ type: 'scripture/nextChapter', inputId: input.id })}
                        >
                          Next Chapter ›
                        </button>
                      </div>

                      <div className="vmix-form-group" style={{ marginBottom: 10 }}>
                        <label style={{ fontSize: 11, fontWeight: 600, color: '#38bdf8' }}>
                          ⚡ Quick Citation Jump (Type citation e.g. Romans 8:28, John 3:16, Psalm 23:1 and press Enter)
                        </label>
                        <input
                          type="text"
                          className="vmix-input"
                          placeholder="e.g. Rom 8:28, John 14:6, Matthew 28:19..."
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault()
                              const val = (e.target as HTMLInputElement).value.trim()
                              if (!val) return
                              const ref = parseReference(val)
                              if (ref) {
                                dispatch({
                                  type: 'scripture/setVerse',
                                  inputId: input.id,
                                  book: ref.book,
                                  chapter: ref.chapter,
                                  verse: ref.verse,
                                  translation: input.source.scripture?.translation ?? 'NIV'
                                })
                                ;(e.target as HTMLInputElement).value = ''
                              }
                            }
                          }}
                        />
                      </div>

                      <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr 1fr 1fr', gap: 8, marginBottom: 10 }}>
                        <div className="vmix-form-group">
                          <label>Book</label>
                          <select
                            className="vmix-select"
                            value={input.source.scripture.book}
                            onChange={(e) => {
                              const newBook = e.target.value
                              const maxCh = getMaxChapters(newBook)
                              const safeCh = Math.min(input.source.scripture?.chapter ?? 1, maxCh)
                              const maxV = getMaxVerses(newBook, safeCh)
                              const safeV = Math.min(input.source.scripture?.verse ?? 1, maxV)
                              dispatch({
                                type: 'scripture/setVerse',
                                inputId: input.id,
                                book: newBook,
                                chapter: safeCh,
                                verse: safeV
                              })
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
                          <label>Chapter (1–{getMaxChapters(input.source.scripture.book ?? 'John')})</label>
                          <input
                            type="number"
                            min={1}
                            max={getMaxChapters(input.source.scripture.book ?? 'John')}
                            className="vmix-input"
                            value={input.source.scripture.chapter}
                            onChange={(e) => {
                              const maxCh = getMaxChapters(input.source.scripture?.book ?? 'John')
                              const ch = Math.max(1, Math.min(maxCh, parseInt(e.target.value) || 1))
                              const maxV = getMaxVerses(input.source.scripture?.book ?? 'John', ch)
                              const safeV = Math.min(input.source.scripture?.verse ?? 1, maxV)
                              dispatch({
                                type: 'scripture/setVerse',
                                inputId: input.id,
                                chapter: ch,
                                verse: safeV
                              })
                            }}
                          />
                        </div>

                        <div className="vmix-form-group">
                          <label>Verse (1–{getMaxVerses(input.source.scripture.book ?? 'John', input.source.scripture.chapter ?? 1)})</label>
                          <input
                            type="number"
                            min={1}
                            max={getMaxVerses(input.source.scripture.book ?? 'John', input.source.scripture.chapter ?? 1)}
                            className="vmix-input"
                            value={input.source.scripture.verse}
                            onChange={(e) => {
                              const maxV = getMaxVerses(input.source.scripture?.book ?? 'John', input.source.scripture?.chapter ?? 1)
                              const v = Math.max(1, Math.min(maxV, parseInt(e.target.value) || 1))
                              dispatch({
                                type: 'scripture/setVerse',
                                inputId: input.id,
                                chapter: input.source.scripture?.chapter ?? 1,
                                verse: v
                              })
                            }}
                          />
                        </div>

                        <div className="vmix-form-group">
                          <label>Translation</label>
                          <select
                            className="vmix-select"
                            value={input.source.scripture.translation ?? 'KJV'}
                            onChange={(e) => {
                              const tr = e.target.value
                              dispatch({
                                type: 'scripture/setVerse',
                                inputId: input.id,
                                chapter: input.source.scripture?.chapter ?? 1,
                                verse: input.source.scripture?.verse ?? 1,
                                translation: tr
                              })
                            }}
                          >
                            <option value="NIV">NIV (Full Canon)</option>
                            <option value="KJV">KJV (Full Canon)</option>
                            <option value="ESV">ESV (Full Canon)</option>
                            <option value="NKJV">NKJV</option>
                          </select>
                        </div>
                      </div>

                      <div className="vmix-form-group">
                        <label>Scripture Reference & Verse Text (Live Overlay Content)</label>
                        <textarea
                          rows={4}
                          className="vmix-textarea"
                          style={{ fontFamily: 'inherit', lineHeight: 1.5, resize: 'vertical' }}
                          value={input.source.scripture.verseText ?? ''}
                          onChange={(e) => {
                            const newText = e.target.value
                            dispatch({
                              type: 'input/patch',
                              inputId: input.id,
                              patch: {
                                source: {
                                  ...input.source,
                                  scripture: { ...input.source.scripture, verseText: newText },
                                  title: {
                                    ...defaultTitlePayload(),
                                    ...input.source.title,
                                    text: newText
                                  }
                                }
                              }
                            })
                          }}
                        />
                      </div>

                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginTop: 10 }}>
                        <div className="vmix-form-group">
                          <label>Layout Style</label>
                          <select
                            className="vmix-select"
                            value={input.source.scripture.displayMode ?? 'lower-third'}
                            onChange={(e) => {
                              const mode = e.target.value as any
                              dispatch({
                                type: 'input/patch',
                                inputId: input.id,
                                patch: {
                                  source: {
                                    ...input.source,
                                    scripture: { ...input.source.scripture, displayMode: mode }
                                  }
                                }
                              })
                            }}
                          >
                            <option value="lower-third">Lower Third (Live Broadcast Overlay)</option>
                            <option value="full-screen">Full Screen (Sanctuary Projection)</option>
                            <option value="split-screen">Split Screen (Presenter & Word)</option>
                          </select>
                        </div>

                        <div className="vmix-form-group">
                          <label>Theme Palette</label>
                          <select
                            className="vmix-select"
                            value={input.source.scripture.theme ?? 'sanctuary'}
                            onChange={(e) => {
                              const th = e.target.value as any
                              dispatch({
                                type: 'input/patch',
                                inputId: input.id,
                                patch: {
                                  source: {
                                    ...input.source,
                                    scripture: { ...input.source.scripture, theme: th }
                                  }
                                }
                              })
                            }}
                          >
                            <option value="sanctuary">Sanctuary Deep Navy & Gold</option>
                            <option value="warm-gold">Warm Gold Classic</option>
                            <option value="modern-dark">Modern Dark Minimalist</option>
                            <option value="broadcast-blue">Broadcast Blue Lower-Third</option>
                          </select>
                        </div>
                      </div>
                    </div>

                    <div className="vmix-control-card">
                      <div className="vmix-control-card-title">Presentation Styling</div>
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                        <div className="vmix-form-group">
                          <label>Background Preset</label>
                          <select className="vmix-select" value={input.source.scripture.backgroundPreset ?? 'nebula'} onChange={(e) => dispatch({ type: 'input/patch', inputId: input.id, patch: { source: { ...input.source, scripture: { ...input.source.scripture, backgroundPreset: e.target.value as any } } } })}>
                            <option value="nebula">Nebula Purple</option><option value="midnight">Midnight Navy</option><option value="emerald">Emerald Sanctuary</option><option value="warm-paper">Warm Parchment</option><option value="royal">Royal Violet</option>
                          </select>
                        </div>
                        <div className="vmix-form-group">
                          <label>Background Image Path</label>
                          <div style={{ display: 'flex', gap: 6 }}>
                            <input className="vmix-input" value={input.source.scripture.backgroundImagePath ?? ''} placeholder="Optional image path" onChange={(e) => dispatch({ type: 'input/patch', inputId: input.id, patch: { source: { ...input.source, scripture: { ...input.source.scripture, backgroundImagePath: e.target.value || undefined } } } })} />
                            <button type="button" className="vmix-preset-btn" onClick={async () => { const file = await window.openmix?.pickFile?.({ title: 'Choose Bible Background', filters: [{ name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'webp', 'avif'] }] }); if (file) dispatch({ type: 'input/patch', inputId: input.id, patch: { source: { ...input.source, scripture: { ...input.source.scripture, backgroundImagePath: file } } } }) }}>Browse</button>
                          </div>
                        </div>
                        <div className="vmix-form-group"><label>Background Color</label><input type="color" value={input.source.scripture.backgroundColor ?? '#1e0c4c'} onChange={(e) => dispatch({ type: 'input/patch', inputId: input.id, patch: { source: { ...input.source, scripture: { ...input.source.scripture, backgroundColor: e.target.value } } } })} /></div>
                        <div className="vmix-form-group"><label>Accent Color</label><input type="color" value={input.source.scripture.accentColor ?? '#f59e0b'} onChange={(e) => dispatch({ type: 'input/patch', inputId: input.id, patch: { source: { ...input.source, scripture: { ...input.source.scripture, accentColor: e.target.value } } } })} /></div>
                        <div className="vmix-form-group"><label>Text Color</label><input type="color" value={input.source.scripture.textColor ?? '#ffffff'} onChange={(e) => dispatch({ type: 'input/patch', inputId: input.id, patch: { source: { ...input.source, scripture: { ...input.source.scripture, textColor: e.target.value } } } })} /></div>
                        <div className="vmix-form-group"><label>Typeface</label><select className="vmix-select" value={input.source.scripture.fontFamily ?? 'Segoe UI'} onChange={(e) => dispatch({ type: 'input/patch', inputId: input.id, patch: { source: { ...input.source, scripture: { ...input.source.scripture, fontFamily: e.target.value } } } })}><option>Segoe UI</option><option>Arial</option><option>Inter</option><option>Georgia</option><option>system-ui</option></select></div>
                        <div className="vmix-form-group"><label>Weight</label><select className="vmix-select" value={input.source.scripture.fontWeight ?? 700} onChange={(e) => dispatch({ type: 'input/patch', inputId: input.id, patch: { source: { ...input.source, scripture: { ...input.source.scripture, fontWeight: Number(e.target.value) } } } })}><option value={600}>Semibold</option><option value={700}>Bold</option><option value={800}>Extra Bold</option></select></div>
                        <div className="vmix-form-group"><label>Font Size (0 = Auto)</label><input type="number" min={0} max={120} className="vmix-input" value={input.source.scripture.fontSize ?? 0} onChange={(e) => dispatch({ type: 'input/patch', inputId: input.id, patch: { source: { ...input.source, scripture: { ...input.source.scripture, fontSize: Number(e.target.value) || undefined } } } })} /></div>
                        <div className="vmix-form-group"><label>Lower-third Template</label><select className="vmix-select" value={input.source.scripture.lowerThirdStyle ?? 'scripture-card'} onChange={(e) => dispatch({ type: 'input/patch', inputId: input.id, patch: { source: { ...input.source, scripture: { ...input.source.scripture, lowerThirdStyle: e.target.value as any } } } })}><option value="scripture-card">Scripture Card</option><option value="broadcast-bar">Broadcast Bar</option><option value="pill">Soft Pill</option><option value="minimal">Minimal Text</option><option value="split-accent">Split Accent</option></select></div>
                      </div>
                      <div style={{ display: 'flex', gap: 16, marginTop: 10 }}>
                        <label><input type="checkbox" checked={input.source.scripture.showReference !== false} onChange={(e) => dispatch({ type: 'input/patch', inputId: input.id, patch: { source: { ...input.source, scripture: { ...input.source.scripture, showReference: e.target.checked } } } })} /> Show reference</label>
                        <label><input type="checkbox" checked={input.source.scripture.showTranslation !== false} onChange={(e) => dispatch({ type: 'input/patch', inputId: input.id, patch: { source: { ...input.source, scripture: { ...input.source.scripture, showTranslation: e.target.checked } } } })} /> Show version</label>
                      </div>
                    </div>

                    {/* AI Sermon Theme & Quick Scripture Assistant */}
                    <div className="vmix-control-card">
                      <div className="vmix-control-card-title">AI Scripture Assistant & Thematic Lookup</div>
                      <div className="vmix-form-group">
                        <label>AI Prompt / Topic Search</label>
                        <div style={{ display: 'flex', gap: 6 }}>
                          <input
                            type="text"
                            className="vmix-input"
                            value={bibleSettingsAiPrompt}
                            onChange={(e) => setBibleSettingsAiPrompt(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault()
                                if (!bibleSettingsAiPrompt.trim()) return
                                const found = findScripturesByTopicOrPrompt(
                                  bibleSettingsAiPrompt,
                                  input.source.scripture?.translation ?? 'KJV',
                                  6
                                )
                                setBibleSettingsAiResults(found)
                              }
                            }}
                            placeholder="e.g. overcoming fear, prayer, healing, peace, love..."
                          />
                          <button
                            type="button"
                            className="vmix-preset-btn"
                            style={{ padding: '0 12px', whiteSpace: 'nowrap' }}
                            onClick={() => {
                              if (!bibleSettingsAiPrompt.trim()) return
                              const found = findScripturesByTopicOrPrompt(
                                bibleSettingsAiPrompt,
                                input.source.scripture?.translation ?? 'KJV',
                                6
                              )
                              setBibleSettingsAiResults(found)
                            }}
                          >
                            Find Passages
                          </button>
                        </div>
                      </div>

                      <div className="vmix-form-group">
                        <label>Sermon Theme Quick Tags</label>
                        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 8 }}>
                          {THEMATIC_TOPICS.map((top) => {
                            const isSel = bibleSettingsAiTopic === top.name
                            return (
                              <button
                                key={top.id}
                                type="button"
                                className={`vmix-preset-btn ${isSel ? 'is-active' : ''}`}
                                style={{ padding: '3px 8px', fontSize: 11 }}
                                onClick={() => {
                                  setBibleSettingsAiTopic(top.name)
                                  setBibleSettingsAiResults(
                                    getTopicVerses(top.id, input.source.scripture?.translation ?? 'KJV')
                                  )
                                }}
                              >
                                {top.icon} {top.name}
                              </button>
                            )
                          })}
                        </div>
                      </div>

                      <div className="vmix-form-group">
                        <label>Theme Verses (Click to Apply Immediately)</label>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 150, overflowY: 'auto' }}>
                          {bibleSettingsAiResults.map((item, idx) => {
                            const isCur =
                              input.source.scripture?.book === item.book &&
                              input.source.scripture?.chapter === item.chapter &&
                              input.source.scripture?.verse === item.verse
                            const snippet = getVerseText(item.book, item.chapter, item.verse, input.source.scripture?.translation ?? 'KJV') ?? ''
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
                                  dispatch({
                                    type: 'scripture/setVerse',
                                    inputId: input.id,
                                    book: item.book,
                                    chapter: item.chapter,
                                    verse: item.verse,
                                    translation: input.source.scripture?.translation ?? 'KJV'
                                  })
                                }}
                              >
                                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 2 }}>
                                  <span style={{ fontWeight: 700, color: isCur ? '#ffffff' : '#38bdf8' }}>{item.ref}</span>
                                  <span style={{ opacity: 0.7, fontSize: 10 }}>{item.theme}</span>
                                </div>
                                <div style={{ fontSize: 11, fontStyle: 'italic', opacity: 0.9, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                  &ldquo;{snippet}&rdquo;
                                </div>
                              </button>
                            )
                          })}
                        </div>
                      </div>
                    </div>

                    <div className="vmix-control-card">
                      <div className="vmix-control-card-title">Live Speech & Verbal Scripture Detection</div>
                      <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, color: '#f1f5f9', cursor: 'pointer' }}>
                        <input
                          type="checkbox"
                          checked={input.source.scripture.autoDetectSpeech ?? false}
                          onChange={(e) => {
                            dispatch({
                              type: 'input/patch',
                              inputId: input.id,
                              patch: {
                                source: {
                                  ...input.source,
                                  scripture: { ...input.source.scripture, autoDetectSpeech: e.target.checked }
                                }
                              }
                            })
                          }}
                        />
                        Auto-detect spoken Bible citations from preacher / microphone audio
                      </label>
                      <div style={{ fontSize: 11, color: '#94a3b8', marginTop: 4 }}>
                        When enabled, offline NLP speech pattern recognition listens for passages (e.g. &quot;Romans eight twenty eight&quot;) and updates this overlay in real time.
                      </div>
                    </div>
                  </>
                )}

                {input.source.song && (
                  <>
                    <div className="vmix-control-card">
                      <div className="vmix-control-card-title">Song Info & Slide Stepper</div>
                      <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: 10, marginBottom: 10 }}>
                        <div className="vmix-form-group">
                          <label>Song Title</label>
                          <input
                            type="text"
                            className="vmix-input"
                            value={input.source.song.title ?? ''}
                            onChange={(e) => {
                              const t = e.target.value
                              dispatch({
                                type: 'input/patch',
                                inputId: input.id,
                                patch: {
                                  source: {
                                    ...input.source,
                                    song: { ...input.source.song, title: t },
                                    title: {
                                      ...defaultTitlePayload(),
                                      ...input.source.title,
                                      subtext: t
                                    }
                                  }
                                }
                              })
                            }}
                          />
                        </div>
                        <div className="vmix-form-group">
                          <label>Author / Hymnal</label>
                          <input
                            type="text"
                            className="vmix-input"
                            value={input.source.song.author ?? ''}
                            onChange={(e) => {
                              const a = e.target.value
                              dispatch({
                                type: 'input/patch',
                                inputId: input.id,
                                patch: {
                                  source: {
                                    ...input.source,
                                    song: { ...input.source.song, author: a }
                                  }
                                }
                              })
                            }}
                          />
                        </div>
                      </div>

                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 12 }}>
                        <div className="vmix-form-group">
                          <label>Layout Style</label>
                          <select
                            className="vmix-select"
                            value={input.source.song.displayMode ?? 'lower-third'}
                            onChange={(e) => {
                              const mode = e.target.value as any
                              dispatch({
                                type: 'input/patch',
                                inputId: input.id,
                                patch: {
                                  source: {
                                    ...input.source,
                                    song: { ...input.source.song, displayMode: mode }
                                  }
                                }
                              })
                            }}
                          >
                            <option value="lower-third">Lower Third (Live Broadcast Overlay)</option>
                            <option value="full-screen">Full Screen (Sanctuary Projection)</option>
                            <option value="split-screen">Split Screen (Presenter & Song)</option>
                          </select>
                        </div>

                        <div className="vmix-form-group">
                          <label>Theme Palette</label>
                          <select
                            className="vmix-select"
                            value={input.source.song.theme ?? 'sanctuary'}
                            onChange={(e) => {
                              const th = e.target.value as any
                              dispatch({
                                type: 'input/patch',
                                inputId: input.id,
                                patch: {
                                  source: {
                                    ...input.source,
                                    song: { ...input.source.song, theme: th }
                                  }
                                }
                              })
                            }}
                          >
                            <option value="sanctuary">Sanctuary Deep Navy & Gold</option>
                            <option value="warm-gold">Warm Gold Classic</option>
                            <option value="modern-dark">Modern Dark Minimalist</option>
                            <option value="broadcast-blue">Broadcast Blue Lower-Third</option>
                          </select>
                        </div>
                      </div>

                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', background: '#141820', padding: '10px 14px', borderRadius: 6, border: '1px solid #334155', marginBottom: 12 }}>
                        <div>
                          <div style={{ fontSize: 13, fontWeight: 700, color: '#38bdf8' }}>
                            Slide {(input.source.song.activeSlideIndex ?? 0) + 1} of {input.source.song.lyrics?.length ?? 1}
                          </div>
                          <div style={{ fontSize: 11, color: '#94a3b8', marginTop: 2 }}>
                            {input.source.song.lyrics?.[input.source.song.activeSlideIndex ?? 0]?.slice(0, 60)}...
                          </div>
                        </div>
                        <div style={{ display: 'flex', gap: 8 }}>
                          <button
                            type="button"
                            className="vmix-dialog-btn"
                            disabled={(input.source.song.activeSlideIndex ?? 0) <= 0}
                            onClick={() => dispatch({ type: 'song/prevSlide', inputId: input.id })}
                          >
                            ‹ Previous Slide
                          </button>
                          <button
                            type="button"
                            className="vmix-dialog-btn vmix-dialog-btn--ok"
                            disabled={(input.source.song.activeSlideIndex ?? 0) >= (input.source.song.lyrics?.length ?? 1) - 1}
                            onClick={() => dispatch({ type: 'song/nextSlide', inputId: input.id })}
                          >
                            Next Slide ›
                          </button>
                        </div>
                      </div>

                      <div className="vmix-form-group">
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                          <label>All Slides in Song (Click to Jump Live)</label>
                          <button
                            type="button"
                            className="vmix-preset-btn"
                            style={{ padding: '2px 8px', fontSize: 10 }}
                            onClick={() => {
                              if (!songSettingsEditMode) {
                                setSongSettingsLyricsDraft((input.source.song?.lyrics ?? []).join('\n---\n'))
                              }
                              setSongSettingsEditMode(!songSettingsEditMode)
                            }}
                          >
                            {songSettingsEditMode ? 'Close Lyrics Editor' : '✏️ Edit All Slides / Lyrics'}
                          </button>
                        </div>

                        {songSettingsEditMode ? (
                          <div style={{ marginTop: 6 }}>
                            <textarea
                              rows={8}
                              className="vmix-textarea"
                              value={songSettingsLyricsDraft}
                              onChange={(e) => setSongSettingsLyricsDraft(e.target.value)}
                              placeholder="Enter lyrics. Separate slide chunks using '---' line..."
                              style={{ width: '100%', resize: 'vertical', fontFamily: 'inherit', fontSize: 12, lineHeight: 1.4 }}
                            />
                            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 6, marginTop: 6 }}>
                              <button
                                type="button"
                                className="vmix-dialog-btn"
                                onClick={() => setSongSettingsEditMode(false)}
                              >
                                Cancel
                              </button>
                              <button
                                type="button"
                                className="vmix-dialog-btn vmix-dialog-btn--ok"
                                onClick={() => {
                                  const slides = songSettingsLyricsDraft
                                    .split(/\n---+\n|\n\n\n+/)
                                    .map((s) => s.trim())
                                    .filter(Boolean)
                                  const valid = slides.length > 0 ? slides : ['Amazing grace! How sweet the sound']
                                  dispatch({
                                    type: 'input/patch',
                                    inputId: input.id,
                                    patch: {
                                      source: {
                                        ...input.source,
                                        song: {
                                          ...input.source.song,
                                          lyrics: valid,
                                          activeSlideIndex: Math.min(input.source.song?.activeSlideIndex ?? 0, valid.length - 1)
                                        },
                                        title: {
                                          ...defaultTitlePayload(),
                                          ...input.source.title,
                                          text: valid[Math.min(input.source.song?.activeSlideIndex ?? 0, valid.length - 1)] ?? ''
                                        }
                                      }
                                    }
                                  })
                                  setSongSettingsEditMode(false)
                                }}
                              >
                                Save Slides
                              </button>
                            </div>
                          </div>
                        ) : (
                          <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 180, overflowY: 'auto' }}>
                            {(input.source.song.lyrics ?? []).map((slide, idx) => {
                              const isActive = idx === (input.source.song?.activeSlideIndex ?? 0)
                              return (
                                <button
                                  key={idx}
                                  type="button"
                                  style={{
                                    textAlign: 'left',
                                    padding: '8px 12px',
                                    borderRadius: 4,
                                    background: isActive ? '#0284c7' : '#1e293b',
                                    color: isActive ? '#ffffff' : '#cbd5e1',
                                    border: isActive ? '1px solid #38bdf8' : '1px solid #334155',
                                    cursor: 'pointer',
                                    fontSize: 11,
                                    whiteSpace: 'pre-wrap',
                                    lineHeight: 1.4
                                  }}
                                  onClick={() => dispatch({ type: 'song/setSlide', inputId: input.id, slideIndex: idx })}
                                >
                                  <span style={{ fontWeight: 700, marginRight: 8, opacity: 0.8 }}>Slide {idx + 1}:</span>
                                  {slide}
                                </button>
                              )
                            })}
                          </div>
                        )}
                      </div>
                    </div>

                    {/* AI Worship Song Re-generator */}
                    <div className="vmix-control-card">
                      <div className="vmix-control-card-title">AI Worship Song Generator & Enhancer</div>
                      <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr auto', gap: 6, marginBottom: 8 }}>
                        <input
                          type="text"
                          className="vmix-input"
                          value={songSettingsAiTheme}
                          onChange={(e) => setSongSettingsAiTheme(e.target.value)}
                          placeholder="Theme: e.g. Holy Spirit, Grace & Cross, Morning Surrender..."
                        />
                        <select
                          className="vmix-select"
                          value={songSettingsAiStyle}
                          onChange={(e) => setSongSettingsAiStyle(e.target.value)}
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
                            const gen = generateWorshipSong(songSettingsAiTheme, songSettingsAiStyle)
                            dispatch({
                              type: 'input/patch',
                              inputId: input.id,
                              patch: {
                                name: `Song — ${gen.title}`,
                                source: {
                                  ...input.source,
                                  song: {
                                    ...input.source.song,
                                    title: gen.title,
                                    author: gen.author ?? 'AI Worship Assistant',
                                    lyrics: gen.slides,
                                    activeSlideIndex: 0
                                  },
                                  title: {
                                    ...defaultTitlePayload(),
                                    ...input.source.title,
                                    text: gen.slides[0] ?? '',
                                    subtext: gen.title
                                  }
                                }
                              }
                            })
                          }}
                        >
                          Generate & Replace
                        </button>
                      </div>
                    </div>
                  </>
                )}
              </div>
            )}

            {/* ---------------------------------------------------- NDI TAB */}
            {activeTab === 'ndi' && (
              <div>
                <h3 className="vmix-section-heading">NDI® IP Stream Configuration</h3>

                <div className="vmix-control-card">
                  <div className="vmix-control-card-title">Active NDI® Stream Info</div>
                  <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: 12, marginTop: 8 }}>
                    <div className="vmix-form-group">
                      <label>NDI Source Name</label>
                      <input
                        type="text"
                        value={input.source.ndi?.sourceName ?? input.name}
                        onChange={(e) => {
                          const ndi = input.source.ndi ?? {
                            sourceName: input.name,
                            ipAddress: '127.0.0.1',
                            port: 5961,
                            bandwidth: 'highest',
                            lowLatency: true
                          }
                          dispatch({
                            type: 'input/patch',
                            inputId: input.id,
                            patch: {
                              source: {
                                ...input.source,
                                ndi: { ...ndi, sourceName: e.target.value }
                              }
                            }
                          })
                        }}
                      />
                    </div>

                    <div className="vmix-form-group">
                      <label>NDI Port</label>
                      <input
                        type="number"
                        min={1024}
                        max={65535}
                        value={input.source.ndi?.port ?? 5961}
                        onChange={(e) => {
                          const ndi = input.source.ndi ?? {
                            sourceName: input.name,
                            ipAddress: '127.0.0.1',
                            port: 5961,
                            bandwidth: 'highest',
                            lowLatency: true
                          }
                          dispatch({
                            type: 'input/patch',
                            inputId: input.id,
                            patch: {
                              source: {
                                ...input.source,
                                ndi: { ...ndi, port: Number(e.target.value) }
                              }
                            }
                          })
                        }}
                      />
                    </div>
                  </div>

                  <div className="vmix-form-group" style={{ marginTop: 8 }}>
                    <label>IP Address / Hostname</label>
                    <input
                      type="text"
                      value={input.source.ndi?.ipAddress ?? '127.0.0.1'}
                      onChange={(e) => {
                        const ndi = input.source.ndi ?? {
                          sourceName: input.name,
                          ipAddress: '127.0.0.1',
                          port: 5961,
                          bandwidth: 'highest',
                          lowLatency: true
                        }
                        dispatch({
                          type: 'input/patch',
                          inputId: input.id,
                          patch: {
                            source: {
                              ...input.source,
                              ndi: { ...ndi, ipAddress: e.target.value }
                            }
                          }
                        })
                      }}
                      placeholder="e.g. 192.168.1.120 or studio-ndi.local"
                    />
                  </div>
                </div>

                <div className="vmix-control-card">
                  <div className="vmix-control-card-title">Bandwidth & Decoding Quality</div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginTop: 8 }}>
                    <div className="vmix-form-group">
                      <label>Bandwidth Mode</label>
                      <select
                        value={input.source.ndi?.bandwidth ?? 'highest'}
                        onChange={(e) => {
                          const ndi = input.source.ndi ?? {
                            sourceName: input.name,
                            ipAddress: '127.0.0.1',
                            port: 5961,
                            bandwidth: 'highest',
                            lowLatency: true
                          }
                          dispatch({
                            type: 'input/patch',
                            inputId: input.id,
                            patch: {
                              source: {
                                ...input.source,
                                ndi: {
                                  ...ndi,
                                  bandwidth: e.target.value as 'highest' | 'lowest' | 'audio-only'
                                }
                              }
                            }
                          })
                        }}
                      >
                        <option value="highest">Full Quality (NDI High-Bandwidth)</option>
                        <option value="lowest">Low Bandwidth (NDI|HX Proxy)</option>
                        <option value="audio-only">Audio Only</option>
                      </select>
                    </div>

                    <div className="vmix-form-group">
                      <label>Color Format</label>
                      <select
                        value={input.source.ndi?.colorFormat ?? 'UYVY'}
                        onChange={(e) => {
                          const ndi = input.source.ndi ?? {
                            sourceName: input.name,
                            ipAddress: '127.0.0.1',
                            port: 5961,
                            bandwidth: 'highest',
                            lowLatency: true
                          }
                          dispatch({
                            type: 'input/patch',
                            inputId: input.id,
                            patch: {
                              source: {
                                ...input.source,
                                ndi: {
                                  ...ndi,
                                  colorFormat: e.target.value as 'UYVY' | 'RGBA' | 'BGRA'
                                }
                              }
                            }
                          })
                        }}
                      >
                        <option value="UYVY">UYVY (Broadcast 4:2:2 Standard)</option>
                        <option value="RGBA">RGBA (Full Color with Alpha)</option>
                        <option value="BGRA">BGRA (Hardware Accelerated)</option>
                      </select>
                    </div>
                  </div>

                  <div className="vmix-form-group" style={{ marginTop: 12 }}>
                    <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11.5, color: '#cbd5e1', cursor: 'pointer' }}>
                      <input
                        type="checkbox"
                        checked={input.source.ndi?.lowLatency ?? true}
                        onChange={(e) => {
                          const ndi = input.source.ndi ?? {
                            sourceName: input.name,
                            ipAddress: '127.0.0.1',
                            port: 5961,
                            bandwidth: 'highest',
                            lowLatency: true
                          }
                          dispatch({
                            type: 'input/patch',
                            inputId: input.id,
                            patch: {
                              source: {
                                ...input.source,
                                ndi: { ...ndi, lowLatency: e.target.checked }
                              }
                            }
                          })
                        }}
                      />
                      Enable Ultra-low Latency Frame Arrival
                    </label>
                  </div>
                </div>

                <div
                  style={{
                    background: '#090d16',
                    border: '1px solid #1e293b',
                    borderRadius: 6,
                    padding: 12,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between'
                  }}
                >
                  <div>
                    <div style={{ fontSize: 12, fontWeight: 700, color: '#f1f5f9' }}>
                      Status: Connected to NDI® Stream
                    </div>
                    <div style={{ fontSize: 11, color: '#64748b', marginTop: 2 }}>
                      Host: {input.source.ndi?.ipAddress ?? '127.0.0.1'}:{input.source.ndi?.port ?? 5961}
                    </div>
                  </div>
                  <span
                    style={{
                      background: '#15803d',
                      color: '#bbf7d0',
                      fontSize: 10,
                      fontWeight: 700,
                      padding: '3px 8px',
                      borderRadius: 4,
                      letterSpacing: 0.5
                    }}
                  >
                    ONLINE 60 FPS
                  </span>
                </div>
              </div>
            )}

            {/* ---------------------------------------------------- AUDIO TAB */}
            {activeTab === 'audio' && (
              <div>
                <h3 className="vmix-section-heading">Audio Channel Settings</h3>
                {audioChannel ? (
                  <>
                    <div className="vmix-control-card vmix-audio-quick-card">
                      <div className="vmix-control-card-title">Quick Audio Cleanup</div>
                      <div className="vmix-audio-plugin-row">
                        <div>
                          <strong>Voice Clean</strong>
                          <span>Low-latency noise gate for microphones and speech</span>
                        </div>
                        <button
                          type="button"
                          className={`vmix-dialog-btn ${audioChannel.plugins?.some((plugin) => plugin.id === 'voice-clean' && plugin.enabled) ? 'is-active' : ''}`}
                          onClick={() => {
                            const isEnabled = audioChannel.plugins?.some((plugin) => plugin.id === 'voice-clean' && plugin.enabled) ?? false
                            if (!audioChannel.plugins?.some((plugin) => plugin.id === 'voice-clean')) {
                              dispatch({ type: 'audio/addPlugin', inputId: input.id, plugin: { id: 'voice-clean', name: 'Voice Clean', kind: 'voice-clean', enabled: true } })
                            } else {
                              dispatch({ type: 'audio/togglePlugin', inputId: input.id, pluginId: 'voice-clean' })
                            }
                            dispatch({ type: 'audio/setNoiseGate', inputId: input.id, noiseGate: { enabled: !isEnabled, threshold: audioChannel.noiseGate?.threshold ?? -42, reduction: audioChannel.noiseGate?.reduction ?? 0.82 } })
                          }}
                        >
                          {audioChannel.plugins?.some((plugin) => plugin.id === 'voice-clean' && plugin.enabled) ? 'On' : 'Off'}
                        </button>
                      </div>
                      <div className="vmix-audio-plugin-row">
                        <div>
                          <strong>Gate strength</strong>
                          <span>Reduce room noise between words</span>
                        </div>
                        <input
                          type="range"
                          min={0.5}
                          max={1}
                          step={0.05}
                          value={audioChannel.noiseGate?.reduction ?? 0.82}
                          onChange={(e) => dispatch({ type: 'audio/setNoiseGate', inputId: input.id, noiseGate: { enabled: audioChannel.noiseGate?.enabled ?? true, threshold: audioChannel.noiseGate?.threshold ?? -42, reduction: Number(e.target.value) } })}
                        />
                      </div>
                      <div className="vmix-audio-plugin-row">
                        <div><strong>Plugins</strong><span>Custom slots are kept sandboxed and opt-in.</span></div>
                        <button type="button" className="vmix-dialog-btn" onClick={async () => {
                          const path = await window.openmix?.pickFile?.({ title: 'Add Audio Plugin Slot', filters: [{ name: 'Plugin Manifests', extensions: ['json', 'js'] }] })
                          if (path) dispatch({ type: 'audio/addPlugin', inputId: input.id, plugin: { id: `custom-${Date.now()}`, name: path.split(/[/\\]/).pop() || 'Custom Plugin', kind: 'custom', enabled: false, path } })
                        }}>Add…</button>
                      </div>
                    </div>
                    <div className="vmix-control-card">
                      <div className="vmix-control-card-title">Gain, Pan & Lip-Sync</div>
                      <PrecisionScrubber
                        label={`Audio Gain (${formatDb(audioChannel.gain)})`}
                        value={audioChannel.gain}
                        min={0} max={2} step={0.01}
                        unit="%" displayMultiplier={100} defaultValue={1}
                        onChange={(val) =>
                          dispatch({
                            type: 'audio/setGain',
                            inputId: input.id,
                            gain: val
                          })
                        }
                        onReset={() =>
                          dispatch({
                            type: 'audio/setGain',
                            inputId: input.id,
                            gain: 1
                          })
                        }
                      />

                      <PrecisionScrubber
                        label="Stereo Pan"
                        value={audioChannel.pan ?? 0}
                        min={-1} max={1} step={0.01}
                        unit="%" displayMultiplier={100} defaultValue={0}
                        hint={(audioChannel.pan ?? 0) === 0 ? 'Center' : (audioChannel.pan ?? 0) > 0 ? 'Right' : 'Left'}
                        onChange={(val) =>
                          dispatch({
                            type: 'audio/setPan',
                            inputId: input.id,
                            pan: val
                          })
                        }
                        onReset={() =>
                          dispatch({
                            type: 'audio/setPan',
                            inputId: input.id,
                            pan: 0
                          })
                        }
                      />

                      <PrecisionScrubber
                        label="Audio Delay"
                        value={audioChannel.delayMs}
                        min={0} max={1000} step={5}
                        unit="ms" displayMultiplier={1} defaultValue={0}
                        onChange={(val) =>
                          dispatch({
                            type: 'audio/setDelay',
                            inputId: input.id,
                            delayMs: Math.round(val)
                          })
                        }
                        onReset={() =>
                          dispatch({
                            type: 'audio/setDelay',
                            inputId: input.id,
                            delayMs: 0
                          })
                        }
                      />
                    </div>

                    {/* 3-Band Equalizer */}
                    <div className="vmix-control-card">
                      <div className="vmix-control-card-title">3-Band Equalizer (EQ)</div>
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 12 }}>
                        <PrecisionScrubber
                          label="Low (250Hz)"
                          value={audioChannel.eq?.low ?? 0}
                          min={-12} max={12} step={1}
                          unit="dB" displayMultiplier={1} defaultValue={0}
                          onChange={(val) =>
                            dispatch({
                              type: 'audio/setEq',
                              inputId: input.id,
                              eq: {
                                low: Math.round(val),
                                mid: audioChannel.eq?.mid ?? 0,
                                high: audioChannel.eq?.high ?? 0
                              }
                            })
                          }
                          onReset={() =>
                            dispatch({
                              type: 'audio/setEq',
                              inputId: input.id,
                              eq: {
                                low: 0,
                                mid: audioChannel.eq?.mid ?? 0,
                                high: audioChannel.eq?.high ?? 0
                              }
                            })
                          }
                        />

                        <PrecisionScrubber
                          label="Mid (1kHz)"
                          value={audioChannel.eq?.mid ?? 0}
                          min={-12} max={12} step={1}
                          unit="dB" displayMultiplier={1} defaultValue={0}
                          onChange={(val) =>
                            dispatch({
                              type: 'audio/setEq',
                              inputId: input.id,
                              eq: {
                                low: audioChannel.eq?.low ?? 0,
                                mid: Math.round(val),
                                high: audioChannel.eq?.high ?? 0
                              }
                            })
                          }
                          onReset={() =>
                            dispatch({
                              type: 'audio/setEq',
                              inputId: input.id,
                              eq: {
                                low: audioChannel.eq?.low ?? 0,
                                mid: 0,
                                high: audioChannel.eq?.high ?? 0
                              }
                            })
                          }
                        />

                        <PrecisionScrubber
                          label="High (4kHz)"
                          value={audioChannel.eq?.high ?? 0}
                          min={-12} max={12} step={1}
                          unit="dB" displayMultiplier={1} defaultValue={0}
                          onChange={(val) =>
                            dispatch({
                              type: 'audio/setEq',
                              inputId: input.id,
                              eq: {
                                low: audioChannel.eq?.low ?? 0,
                                mid: audioChannel.eq?.mid ?? 0,
                                high: Math.round(val)
                              }
                            })
                          }
                          onReset={() =>
                            dispatch({
                              type: 'audio/setEq',
                              inputId: input.id,
                              eq: {
                                low: audioChannel.eq?.low ?? 0,
                                mid: audioChannel.eq?.mid ?? 0,
                                high: 0
                              }
                            })
                          }
                        />
                      </div>
                      <div style={{ marginTop: 8 }}>
                        <button
                          type="button"
                          className="vmix-dialog-btn"
                          style={{ padding: '2px 8px', fontSize: 10 }}
                          onClick={() =>
                            dispatch({
                              type: 'audio/setEq',
                              inputId: input.id,
                              eq: { low: 0, mid: 0, high: 0 }
                            })
                          }
                        >
                          Reset EQ Flat
                        </button>
                      </div>
                    </div>

                    {/* Dynamics Compressor */}
                    <div className="vmix-control-card">
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                        <div className="vmix-control-card-title" style={{ margin: 0 }}>
                          Dynamics Compressor
                        </div>
                        <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11, color: '#cbd5e1', cursor: 'pointer' }}>
                          <input
                            type="checkbox"
                            checked={audioChannel.compressor?.enabled ?? false}
                            onChange={(e) =>
                              dispatch({
                                type: 'audio/setCompressor',
                                inputId: input.id,
                                compressor: {
                                  enabled: e.target.checked,
                                  threshold: audioChannel.compressor?.threshold ?? -24,
                                  ratio: audioChannel.compressor?.ratio ?? 4
                                }
                              })
                            }
                          />
                          Enable Compressor
                        </label>
                      </div>

                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                        <div className="vmix-form-group">
                          <label>Threshold ({audioChannel.compressor?.threshold ?? -24} dB)</label>
                          <div className="vmix-slider-row">
                            <input
                              type="range"
                              min={-60}
                              max={0}
                              step={1}
                              value={audioChannel.compressor?.threshold ?? -24}
                              disabled={!audioChannel.compressor?.enabled}
                              onChange={(e) =>
                                dispatch({
                                  type: 'audio/setCompressor',
                                  inputId: input.id,
                                  compressor: {
                                    enabled: audioChannel.compressor?.enabled ?? true,
                                    threshold: Number(e.target.value),
                                    ratio: audioChannel.compressor?.ratio ?? 4
                                  }
                                })
                              }
                            />
                            <span className="vmix-slider-value">{audioChannel.compressor?.threshold ?? -24}dB</span>
                          </div>
                        </div>

                        <div className="vmix-form-group">
                          <label>Ratio ({audioChannel.compressor?.ratio ?? 4}:1)</label>
                          <div className="vmix-slider-row">
                            <input
                              type="range"
                              min={1}
                              max={20}
                              step={0.5}
                              value={audioChannel.compressor?.ratio ?? 4}
                              disabled={!audioChannel.compressor?.enabled}
                              onChange={(e) =>
                                dispatch({
                                  type: 'audio/setCompressor',
                                  inputId: input.id,
                                  compressor: {
                                    enabled: audioChannel.compressor?.enabled ?? true,
                                    threshold: audioChannel.compressor?.threshold ?? -24,
                                    ratio: Number(e.target.value)
                                  }
                                })
                              }
                            />
                            <span className="vmix-slider-value">{audioChannel.compressor?.ratio ?? 4}:1</span>
                          </div>
                        </div>
                      </div>
                    </div>

                    <div className="vmix-control-card">
                      <div className="vmix-control-card-title">Mute, Solo & Routing</div>
                      <div className="vmix-button-row">
                        <button
                          className={`vmix-dialog-btn ${audioChannel.muted ? 'is-active' : ''}`}
                          onClick={() =>
                            dispatch({ type: 'audio/toggleMute', inputId: input.id })
                          }
                        >
                          {audioChannel.muted ? 'Muted' : 'Unmuted'}
                        </button>
                        <button
                          className={`vmix-dialog-btn ${audioChannel.solo ? 'is-active' : ''}`}
                          onClick={() =>
                            dispatch({ type: 'audio/toggleSolo', inputId: input.id })
                          }
                        >
                          Solo
                        </button>
                      </div>

                      <div className="vmix-form-group" style={{ marginTop: 12 }}>
                        <label>Audio Bus Routing</label>
                        <div className="vmix-preset-grid">
                          {(['M', 'A', 'B', 'C', 'D'] as const).map((bus) => (
                            <button
                              key={bus}
                              className={`vmix-preset-btn ${
                                audioChannel.bus === bus ? 'is-active' : ''
                              }`}
                              onClick={() =>
                                dispatch({
                                  type: 'audio/setBus',
                                  inputId: input.id,
                                  bus
                                })
                              }
                            >
                              Bus {bus}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                  </>
                ) : (
                  <p className="vmix-note">This input does not have an audio track.</p>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ------------------------------------------------ COPY FROM MODAL (vMix User Guide p. 82-83) */}
      {showCopyFromModal && (
        <div
          style={{
            position: 'fixed',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            backgroundColor: 'rgba(0, 0, 0, 0.75)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 9999
          }}
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowCopyFromModal(false)
          }}
        >
          <div
            style={{
              width: 380,
              backgroundColor: '#111827',
              border: '1px solid #374151',
              borderRadius: 6,
              boxShadow: '0 20px 25px -5px rgba(0,0,0,0.6)',
              overflow: 'hidden',
              color: '#f9fafb'
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '10px 14px',
                backgroundColor: '#1e293b',
                borderBottom: '1px solid #374151'
              }}
            >
              <span style={{ fontSize: 13, fontWeight: 700 }}>Copy From...</span>
              <button
                type="button"
                style={{
                  background: 'none',
                  border: 'none',
                  color: '#9ca3af',
                  cursor: 'pointer',
                  fontSize: 14,
                  padding: 0
                }}
                onClick={() => setShowCopyFromModal(false)}
              >
                ✕
              </button>
            </div>

            <div style={{ padding: '16px 14px', display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div>
                <label style={{ display: 'block', fontSize: 11, fontWeight: 600, color: '#9ca3af', marginBottom: 6 }}>
                  Select Source Input:
                </label>
                <select
                  className="vmix-select"
                  style={{ width: '100%' }}
                  value={copyFromSourceId}
                  onChange={(e) => setCopyFromSourceId(e.target.value)}
                >
                  <option value="">-- Choose an Input --</option>
                  {state.inputs
                    .filter((i) => i.id !== input.id)
                    .map((inp, idx) => (
                      <option key={inp.id} value={inp.id}>
                        {`Input ${idx + 1}: ${inp.name}`}
                      </option>
                    ))}
                </select>
              </div>

              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 8,
                  padding: '10px 12px',
                  backgroundColor: '#0f172a',
                  borderRadius: 4,
                  border: '1px solid #1e293b'
                }}
              >
                <div style={{ fontSize: 11, fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 2 }}>
                  Settings to Copy
                </div>
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={copyOptionTriggers}
                    onChange={(e) => setCopyOptionTriggers(e.target.checked)}
                  />
                  <span>Triggers</span>
                </label>
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={copyOptionMultiView}
                    onChange={(e) => setCopyOptionMultiView(e.target.checked)}
                  />
                  <span>MultiView</span>
                </label>
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={copyOptionColour}
                    onChange={(e) => setCopyOptionColour(e.target.checked)}
                  />
                  <span>Colour (Colour Adjust, Chroma Key, Colour Correction)</span>
                </label>
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={copyOptionPosition}
                    onChange={(e) => setCopyOptionPosition(e.target.checked)}
                  />
                  <span>Position (Position, Zoom, Pan, Crop, Border, Fit)</span>
                </label>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 6 }}>
                <button
                  type="button"
                  className="vmix-dialog-btn"
                  onClick={() => setShowCopyFromModal(false)}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="vmix-dialog-btn vmix-dialog-btn-primary"
                  disabled={!copyFromSourceId}
                  onClick={() => {
                    const srcInput = state.inputs.find((i) => i.id === copyFromSourceId)
                    if (!srcInput) return

                    // Copy Triggers
                    if (copyOptionTriggers && srcInput.triggers) {
                      dispatch({
                        type: 'input/patch',
                        inputId: input.id,
                        patch: {
                          triggers: JSON.parse(JSON.stringify(srcInput.triggers))
                        }
                      })
                    }

                    // Copy MultiView
                    if (copyOptionMultiView && srcInput.source.multiview) {
                      dispatch({
                        type: 'multiview/update',
                        inputId: input.id,
                        config: JSON.parse(JSON.stringify(srcInput.source.multiview))
                      })
                    }

                    // Copy Colour
                    if (copyOptionColour) {
                      const srcLayer = state.scenes.flatMap((s) => s.layers).find((l) => l.inputId === srcInput.id)
                      if (srcLayer) {
                        dispatch({
                          type: 'layer/updateForInput',
                          inputId: input.id,
                          patch: {
                            adjust: JSON.parse(JSON.stringify(srcLayer.adjust)),
                            chromaKey: JSON.parse(JSON.stringify(srcLayer.chromaKey))
                          }
                        })
                      }
                      if (srcInput.colourCorrection) {
                        setCcDisplayMode(srcInput.colourCorrection.mode ?? 'wheels')
                        if (srcInput.colourCorrection.lift) setCcLift(srcInput.colourCorrection.lift)
                        if (srcInput.colourCorrection.gamma) setCcGamma(srcInput.colourCorrection.gamma)
                        if (srcInput.colourCorrection.gain) setCcGain(srcInput.colourCorrection.gain)
                        if (srcInput.colourCorrection.saturation) setCcSat(srcInput.colourCorrection.saturation)
                        dispatch({
                          type: 'input/patch',
                          inputId: input.id,
                          patch: {
                            colourCorrection: JSON.parse(JSON.stringify(srcInput.colourCorrection))
                          }
                        })
                      }
                    }

                    // Copy Position
                    if (copyOptionPosition) {
                      const srcLayer = state.scenes.flatMap((s) => s.layers).find((l) => l.inputId === srcInput.id)
                      if (srcLayer) {
                        dispatch({
                          type: 'layer/updateForInput',
                          inputId: input.id,
                          patch: {
                            rect: { ...srcLayer.rect },
                            crop: { ...srcLayer.crop },
                            opacity: srcLayer.opacity,
                            borderRadius: srcLayer.borderRadius,
                            fit: srcLayer.fit,
                            border: srcLayer.border ? { ...srcLayer.border } : undefined
                          }
                        })
                      }
                    }

                    setShowCopyFromModal(false)
                  }}
                >
                  OK
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  </DraggableModalWindow>
  )
}

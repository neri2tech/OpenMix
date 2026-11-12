/**
 * OpenMix domain model.
 *
 * Everything here is plain, serialisable data. The engine operates on these
 * types as pure values so it can be unit-tested without a GPU, a camera or a
 * running Electron process.
 */

export type InputId = string
export type SceneId = string
export type LayerId = string

/* ------------------------------------------------------------------ inputs */

export type InputKind =
  | 'camera'
  | 'screen'
  | 'file'
  | 'image'
  | 'colour'
  | 'title'
  | 'countdown'
  | 'audio'
  | 'playlist'
  | 'browser'
  | 'ndi'
  | 'multiview'
  | 'stream'
  | 'videodelay'
  | 'virtualset'
  | 'call'
  | 'mix'
  | 'photos'

/** A rectangle in normalised output space: 0..1 on both axes. */
export interface Rect {
  x: number
  y: number
  width: number
  height: number
}

export interface CropEdges {
  top: number
  right: number
  bottom: number
  left: number
}

/** Neutral colour grade is brightness 1, contrast 1, saturation 1, hue 0. */
export interface ColourAdjust {
  brightness: number
  contrast: number
  saturation: number
  hue: number
}

export interface ChromaKey {
  enabled: boolean
  /** `#rrggbb` */
  keyColour: string
  /** 0..1 — how far from keyColour still counts as key. */
  tolerance: number
  /** 0..1 — edge feathering beyond tolerance. */
  softness: number
  /** 0..1 — how much to desaturate key-coloured spill on kept pixels. */
  spill: number
}

export interface TitlePayload {
  text: string
  subtext: string
  /** `#rrggbb` */
  colour: string
  background: string
  fontSize: number
  align: 'left' | 'center' | 'right'
  position: 'top' | 'middle' | 'bottom'
  /** Continuous horizontal ticker text roll */
  ticker?: boolean
  tickerSpeed?: number
  /** Vertical credits text roll */
  roll?: boolean
  rollSpeed?: number
}

/**
 * vMix GT Title live parameters (scores, clocks, text, tickers, styling).
 */
export interface GtTitleData {
  headline?: string
  description?: string
  tag?: string
  primaryColor?: string
  accentColor?: string
  backgroundColor?: string
  // Timer fields
  timerMode?: 'clock' | 'countdown' | 'stopwatch'
  timerFormat?: '12h' | '24h'
  timerSeconds?: number
  timerRunning?: boolean
  // Scoreboard fields
  homeTeam?: string
  awayTeam?: string
  homeScore?: number
  awayScore?: number
  period?: string
  gameClock?: string
  // Ticker fields
  tickerText?: string
  tickerSpeed?: number
  // Social fields
  author?: string
  handle?: string
  avatarText?: string
}

/* -------------------------------------------------- Title Designer */

/**
 * Categories of pre-built templates the operator can pick from. The category
 * drives where in the screen the title is anchored and what kind of motion it
 * uses by default.
 */
export type TitleTemplateCategory =
  | 'lower-third'
  | 'ticker'
  | 'ticker-text-only'
  | 'score'
  | 'corner'
  | 'fullscreen'
  | 'breaking'
  | 'bible'
  | 'interview'
  | 'social'
  | 'countdown'

/** Easing names used by every animation in the system. */
export type TitleEasing = 'linear' | 'ease' | 'easeIn' | 'easeOut' | 'easeInOut'

/** Animation primitives. Most work for both entrance and exit. */
export type TitleAnimationType =
  | 'none'
  | 'fade'
  | 'slideUp'
  | 'slideDown'
  | 'slideLeft'
  | 'slideRight'
  | 'scale'
  | 'typewriter'

export interface TitleLayerAnimation {
  type: TitleAnimationType
  durationMs: number
  delayMs: number
  easing: TitleEasing
}

/**
 * Field reference inside a template. The designer lets the operator bind each
 * field to a runtime value (text from the title input, a specific image asset,
 * a colour picker override, etc.).
 */
export type TitleFieldKey =
  | 'text'         // primary line of text
  | 'subtext'      // secondary line
  | 'tag'          // tertiary line / small badge text
  | 'logoFilePath' // image asset bound to a logo slot
  | 'imageFilePath'// image asset bound to an image slot
  | 'color'        // primary text colour
  | 'color2'       // accent colour
  | 'background'   // background tint
  | 'fontSize'

export interface TitleShapeLayer {
  kind: 'shape'
  shape: 'rectangle' | 'rounded' | 'pill' | 'line' | 'banner' | 'bracket'
  fill: string
  /** Field name whose runtime value (if any) overrides the static fill. */
  fillField?: TitleFieldKey
  stroke?: string
  strokeWidth?: number
  cornerRadius?: number
  /**
   * Structured gradient fill. Takes precedence over `fill`, and — unlike a
   * CSS gradient string — its coordinates are expressed relative to the
   * layer's rect, so the same template renders identically at any output
   * resolution. Used by the Bible display templates for the nebula backdrop.
   */
  gradient?: {
    type: 'linear' | 'radial'
    /** Colour stops in 0..1 order. */
    stops: Array<{ offset: number; color: string; opacity?: number }>
    /** Linear only — angle in degrees (0 = left→right, 90 = top→bottom). */
    angle?: number
    /** Radial centre, 0..1 relative to the layer rect (default 0.5, 0.5). */
    cx?: number
    cy?: number
    /** Radial radius as a fraction of the layer's larger side. */
    radius?: number
  }
  /**
   * Procedural star field painted across the layer. Deterministic for a given
   * `seed`, so it never flickers between frames or between the designer
   * preview and program output.
   */
  starfield?: {
    seed: number
    /** Number of stars across the layer. */
    count: number
    /** Peak brightness, 0..1. */
    brightness: number
    /** Base radius in px at the template's design resolution. */
    size: number
    color?: string
    /** Fraction of stars that get a soft bloom halo. */
    glowRatio?: number
  }
}

export interface TitleTextLayer {
  kind: 'text'
  /** Static text or template like "{{text}}" / "{{subtext}}" — fields are
   *  replaced at render time with the bound runtime value. */
  template: string
  fontFamily: string
  /** Font size in pixels at the template's design resolution (1920 wide). */
  fontSize: number
  fontWeight: 400 | 500 | 600 | 700 | 800 | 900
  color: string
  /** Field whose runtime value overrides the static colour. */
  colorField?: TitleFieldKey
  background?: string
  align: 'left' | 'center' | 'right'
  italic: boolean
  letterSpacing: number
  paddingX: number
  paddingY: number
  /**
   * When true the text is word-wrapped to the layer width instead of being
   * drawn as a single line. Required for anything long-form — scripture
   * passages, paragraphs, tickers with hard breaks.
   */
  wrap?: boolean
  /** Line spacing as a multiple of the font size (default 1.25). */
  lineHeight?: number
  /** Vertical placement of the (possibly wrapped) text block. Default 'middle'. */
  valign?: 'top' | 'middle' | 'bottom'
  /** Drop the last lines that would overflow the layer height (with `wrap`). */
  maxLines?: number
  /**
   * Opt this layer out of the global `fontSize` binding and use its own
   * designed size instead. Templates with a type hierarchy (a 72 px verse
   * under a 44 px reference) must set this, otherwise the operator's single
   * headline size would flatten every layer to the same point size.
   */
  fixedFontSize?: boolean
  /** Soft shadow for legibility. */
  shadow?: { color: string; blur: number; offsetX: number; offsetY: number }
  /** Stroke (outline) for legibility on busy backgrounds. */
  stroke?: { color: string; width: number }
  /** When true, the text inside the layer crawls horizontally (independent
   *  of the dedicated Ticker template — useful inside a banner). */
  ticker?: boolean
  tickerSpeed?: number
}

export interface TitleImageLayer {
  kind: 'image'
  /** What kind of asset this slot expects:
   *  - placeholder: a coloured rectangle with optional text caption
   *  - file:       a user-imported image (logo, headshot, etc.)
   *  - logo:       a named logo registered in the project
   */
  source: 'placeholder' | 'file' | 'logo'
  /** Field whose runtime value (a file path) supplies the image. */
  filePathField?: TitleFieldKey
  /** Optional fallback file baked into the template. */
  defaultFilePath?: string
  /** Placeholder fill colour when no image is set. */
  placeholderColor: string
  /** Optional caption text shown on the placeholder when no image is loaded. */
  placeholderText?: string
  preserveAspectRatio: boolean
}

export type TitleLayerKind = TitleShapeLayer | TitleTextLayer | TitleImageLayer

/**
 * One layer of a title template. Layers are composited back-to-front in array
 * order (index 0 draws first).
 */
export interface TitleTemplateLayer {
  id: string
  name: string
  kind: TitleLayerKind['kind']
  /** Normalised 0..1 position + size on the 1920×1080 design canvas. */
  rect: { x: number; y: number; width: number; height: number }
  rotation: number
  opacity: number
  visible: boolean
  /** Layer-specific payload, narrowed by `kind`. */
  data: TitleLayerKind
  animation?: TitleLayerAnimation
}

/**
 * A title template — the visual layout the operator designs once and reuses
 * across every title input. The runtime fills in field-bound text/images from
 * the input's data and the project's colour overrides.
 */
export interface TitleTemplate {
  id: string
  name: string
  category: TitleTemplateCategory
  /** Short description shown in the designer gallery. */
  description?: string
  /** Render width in px (templates are designed at 1920×1080 by default). */
  width: number
  height: number
  layers: TitleTemplateLayer[]
  /** Group-level animation applied to every layer in addition to per-layer
   *  animations — useful for templates that animate as a unit (e.g. lower
   *  thirds that slide in together). */
  groupAnimation?: TitleLayerAnimation
  /** Built-in templates ship with the app and are read-only. User-saved
   *  templates are editable and persist with the project. */
  isPreset: boolean
  /** When true, marks this as the project default for new title inputs. */
  isDefault?: boolean
  createdAt: number
  modifiedAt: number
}

export interface PlaylistItem {
  id: string
  name: string
  filePath: string
  durationSeconds?: number
}

/**
 * Runtime values the TitleTemplate renderer resolves `{{placeholder}}` and
 * field overrides against. Mirrors the binding shape in the designer modal.
 */
export interface TitleTemplateBindings {
  text: string
  subtext: string
  tag: string
  logoFilePath: string
  imageFilePath: string
  color: string
  color2: string
  background: string
  fontSize: number
}

export interface TitleDataBinding {
  sourceType?: 'csv' | 'json'
  sourcePath?: string
  headers?: string[]
  rows: Array<Record<string, string>>
  rowIndex: number
  currentRow?: number
  textKey?: string
  subtextKey?: string
  fieldMappings?: {
    headline: string
    subtitle?: string
  }
  autoAdvance?: boolean
  intervalSeconds?: number
}

export interface PtzPreset {
  id: number
  name: string
  pan: number // -100 to +100 (%)
  tilt: number // -100 to +100 (%)
  zoom: number // 1.0 to 4.0
}

export interface VirtualPtz {
  pan: number
  tilt: number
  zoom: number
  presets: PtzPreset[]
}

export interface InputSource {
  /** camera / audio */
  deviceId?: string
  /** screen capture — Electron desktopCapturer source id (`screen:INDEX:DISPLAY` for a full display, `window:HWND:OWNER` for a single application window). */
  displaySourceId?: string
  /** Operator-preferred capture technique for window sources. Matches the vMix Window Capture Method dropdown: GDI works almost everywhere, WindowsGraphicsCapture is the modern API on Win10 1809+ (also handles UWP/browsers), DWM is the fallback for older builds, `default` lets Electron pick. */
  captureMethod?: 'default' | 'gdi' | 'wgc' | 'dwm' | 'magnifier' | 'printwindow'
  /** file / image / audio-file */
  filePath?: string
  /** colour */
  colour?: string
  /** test pattern generator */
  colourPattern?: 'solid' | 'bars' | 'grid'
  /** title */
  title?: TitlePayload
  /** id of a TitleTemplate (preset or user-saved) to render instead of the
   *  legacy single-block `title` payload. The runtime draws both — the
   *  template wins when present. */
  titleTemplateId?: string
  /** field values the template fills in at render time. */
  titleBindings?: TitleTemplateBindings
  /** data-driven title bindings */
  titleData?: TitleDataBinding
  /** vMix GT Title live parameters (scores, clocks, text, tickers, styling) */
  gtData?: GtTitleData
  /** countdown */
  countdownSeconds?: number
  /** playlist media list */
  playlistItems?: PlaylistItem[]
  playlistIndex?: number
  playlistAutoAdvance?: boolean
  /** web browser / webpage URL */
  url?: string
  browserZoom?: number
  /** virtual PTZ */
  ptz?: VirtualPtz
  /** AI / Live Scripture Detection & Bible display */
  scripture?: {
    book?: string
    chapter?: number
    verse?: number
    endVerse?: number
    translation?: string
    reference?: string
    verseText?: string
    displayMode?: 'lower-third' | 'full-screen' | 'split-screen'
    autoDetectSpeech?: boolean
    confidenceThreshold?: number
    theme?: 'sanctuary' | 'modern-dark' | 'broadcast-blue' | 'warm-gold'
    /** Extended Bible presentation styling, persisted with the input. */
    backgroundPreset?: 'nebula' | 'midnight' | 'emerald' | 'warm-paper' | 'royal'
    backgroundImagePath?: string
    backgroundColor?: string
    accentColor?: string
    textColor?: string
    fontFamily?: string
    fontWeight?: number
    fontSize?: number
    showReference?: boolean
    showTranslation?: boolean
    lowerThirdStyle?: 'scripture-card' | 'broadcast-bar' | 'pill' | 'minimal' | 'split-accent'
    templateId?: string
    splitInputId?: InputId
    splitInputRect?: Rect
    splitInputCrop?: CropEdges
  }
  /** Live Song Lyrics & Worship Hymn presentation */
  song?: {
    title?: string
    author?: string
    lyrics?: string[]
    activeSlideIndex?: number
    displayMode?: 'lower-third' | 'full-screen' | 'split-screen'
    theme?: 'sanctuary' | 'modern-dark' | 'broadcast-blue' | 'warm-gold'
  }
  /** Network Device Interface (NDI®) / IP Video Stream */
  ndi?: {
    sourceName: string
    ipAddress?: string
    port?: number
    bandwidth?: 'highest' | 'lowest' | 'audio-only'
    lowLatency?: boolean
    colorFormat?: 'UYVY' | 'RGBA' | 'BGRA'
    /** vMix-style receiver flags surfaced in the Input Select footer. */
    lowBandwidth?: boolean
    audioOnly?: boolean
    psf?: boolean
    increaseBufferSize?: boolean
    feim?: boolean
  }
  /** MultiView composite layer configuration */
  multiview?: MultiViewConfig
  /** Automated triggers executed when this input/scene activates */
  triggers?: SceneTrigger[]
  /** IP Stream / SRT Source (vMix User Guide p. 57-59) */
  stream?: {
    type: 'rtsp' | 'rtmp' | 'srt' | 'udp' | 'tcp'
    url: string
    srtMode?: 'caller' | 'listener' | 'rendezvous'
    port?: number
    latency?: number
    passphrase?: string
    streamId?: string
    useHardwareDecoder?: boolean
    lowLatency?: boolean
  }
  /** Video Delay / Slow Motion Replay Buffer (User Guide p. 60-61) */
  videoDelay?: {
    durationSeconds: number
    speed: number
    saveSeconds: number
    isRecording?: boolean
  }
  /** 3D Virtual Set with talent/screen/camera angles (User Guide p. 65-66) */
  virtualSet?: {
    presetId: string
    cameraAngle: 'A' | 'B' | 'C' | 'D'
    zoomSpeed: 'fast' | 'medium' | 'slow' | 'cut'
    talentInputId?: string
    screenInputId?: string
    backgroundId?: string
  }
  /** vMix Call remote guest (User Guide p. 67, 177-184) */
  call?: {
    callPassword: string
    guestName?: string
    returnVideoSource: string
    returnAudioSource: string
    bandwidth: string
    isConnected?: boolean
  }
  /** Secondary Mini-Mixer (User Guide p. 67-68) */
  mix?: {
    previewInputId?: string
    programInputId?: string
    transition: string
    transitionDuration: number
  }
  /** SlideShow / Photos (User Guide p. 61-62) */
  photos?: {
    folderPath?: string
    intervalSeconds?: number
    transition?: string
    activeIndex?: number
    photos?: string[]
  }
  /** Colour Correction wheels/bars (vMix User Guide p. 77) */
  colourCorrection?: ColourCorrectionSettings
  /** Hardware / Web Tally mapping (vMix User Guide p. 81) */
  tally?: TallySettings
  /** Advanced buffer delay, deinterlace, sharpen (vMix User Guide p. 82) */
  advanced?: AdvancedInputSettings
}

export interface ColourCorrectionSettings {
  mode?: 'wheels' | 'bars'
  lift?: { r: number; g: number; b: number; lum: number }
  gamma?: { r: number; g: number; b: number; lum: number }
  gain?: { r: number; g: number; b: number; lum: number }
  saturation?: number
}

export interface TallySettings {
  tallyNumber?: number
  arduinoPin?: number
}

export interface AdvancedInputSettings {
  delayMs?: number
  delayFrames?: number
  deinterlace?: 'none' | 'blend' | 'discard' | 'bob'
  sharpen?: number
}

/* ------------------------------------------------ MultiView / Layers */

export interface MultiViewLayerConfig {
  id: string
  index: number // 1..10
  enabled: boolean
  inputId: InputId | null
  rect: Rect
  crop: CropEdges
  opacity: number
  borderRadius?: number
  /** How the source fills its box. Defaults to `cover` (fill, crop overflow, never stretch). */
  fit?: LayerFit
  /** Decorative border around the layer (vMix User Guide p. 80) */
  border?: LayerBorder
}

export interface LayerBorder {
  enabled: boolean
  color: string
  thickness: number
  radius?: number
}

/**
 * Aspect handling for a layer whose box differs from its source aspect.
 * - `cover`: fill the box completely, cropping overflow (no stretch, no bars)
 * - `contain`: fit entirely inside the box (letterbox / pillarbox)
 * - `stretch`: legacy behaviour, distort to the box
 */
export type LayerFit = 'cover' | 'contain' | 'stretch'

export interface MultiViewConfig {
  enabled: boolean
  template?: string
  layers: MultiViewLayerConfig[]
  gridRows?: number
  gridCols?: number
  gap?: number
  margin?: number
}

/* ------------------------------------------- Triggers & Automated Actions */

export type SceneTriggerEvent =
  | 'onTransitionIn'
  | 'onTransitionOut'
  | 'onPreview'

export type SceneTriggerActionType =
  | 'overlay'
  | 'audioMute'
  | 'audioUnmute'
  | 'audioGain'
  | 'mediaPlay'
  | 'mediaPause'
  | 'mediaRestart'
  | 'transition'
  | 'startRecording'
  | 'stopRecording'
  | 'startStream'
  | 'stopStream'
  | 'titleText'

export interface SceneTrigger {
  id: string
  event: SceneTriggerEvent
  action: SceneTriggerActionType
  delayMs: number
  channel?: number
  targetInputId?: InputId
  value?: string | number
  enabled: boolean
}

export interface InputDefinition {
  id: InputId
  kind: InputKind
  name: string
  source: InputSource
  createdAt: number
  /** Loop file playback when it ends. */
  loop: boolean
  /** Freeze the picture (vMix "Live Pause"), not just pause file playback. */
  paused: boolean
  /** Duration in seconds, once known (files). */
  durationSeconds?: number
  /** Automated triggers executed when this input activates */
  triggers?: SceneTrigger[]
  /** Compact collapsed strip (vMix User Guide p. 47) */
  collapsed?: boolean
  /** Virtual Input cloned from another input (vMix User Guide p. 72, 158) */
  isVirtual?: boolean
  parentInputId?: string
  /** Colour Correction wheels/bars (vMix User Guide p. 77) */
  colourCorrection?: ColourCorrectionSettings
  /** Hardware / Web Tally mapping (vMix User Guide p. 81) */
  tally?: TallySettings
  /** Advanced buffer delay, deinterlace, sharpen (vMix User Guide p. 82) */
  advanced?: AdvancedInputSettings
}

/* ------------------------------------------------------------------ scenes */

/**
 * Blend modes a layer can use when composited onto the layers beneath it.
 *
 * These map onto WebGL fixed-function blend factors. `overlay` (a shader-level
 * blend that needs the destination colour read back) is deliberately absent
 * rather than listed and quietly ignored — see docs/FEATURE-INVENTORY.md.
 */
export type BlendMode = 'normal' | 'add' | 'screen' | 'multiply'

export interface Layer {
  id: LayerId
  inputId: InputId
  /** Position and size within the output frame. */
  rect: Rect
  /** 0..1 */
  opacity: number
  crop: CropEdges
  blend: BlendMode
  chromaKey: ChromaKey
  adjust: ColourAdjust
  visible: boolean
  /** Corner rounding in pixels (0..200). */
  borderRadius?: number
  /** Aspect handling; omitted = `stretch` (legacy scene layers keep their behaviour). */
  fit?: LayerFit
  /** Decorative border around the layer (vMix User Guide p. 80) */
  border?: LayerBorder
}

export interface Scene {
  id: SceneId
  name: string
  /** Draw order: index 0 is the backmost layer. */
  layers: Layer[]
  /** Automated triggers executed when this scene activates */
  triggers?: SceneTrigger[]
}

/* ------------------------------------------------------ switching / buses */

export type TransitionKind =
  | 'cut'
  | 'fade'
  | 'zoom'
  | 'wipe'
  | 'slide'
  | 'fly'
  | 'crosszoom'
  | 'flyrotate'
  | 'cube'
  | 'cubezoom'
  | 'verticalwipe'
  | 'verticalslide'
  | 'merge'
  | 'wiperiverse'
  | 'slidereverse'
export type WipeDirection = 'left' | 'right' | 'up' | 'down'

export interface TransitionSettings {
  kind: TransitionKind
  durationMs: number
  direction: WipeDirection
}

export interface ActiveTransition {
  kind: TransitionKind
  direction: WipeDirection
  durationMs: number
  startedAt: number
  fromSceneId: SceneId
  toSceneId: SceneId
  /** True when driven by the manual T-bar rather than a timer. */
  manual: boolean
  /** 0 = fully fromScene, 1 = fully toScene. */
  progress: number
}

export interface SwitcherState {
  programSceneId: SceneId
  previewSceneId: SceneId
  transition: ActiveTransition | null
  /** Fade to black engaged. */
  ftb: boolean
  /** 0..1, where 1 is fully opaque (no black). */
  ftbLevel: number
}

/* ---------------------------------------------------------------- overlays */

/**
 * How many overlay channels the mixer runs. vMix ships four; OpenMix runs ten so
 * a service can stack several graphics (ticker, lower third, logo, countdown …)
 * without recycling a channel mid-show. Every list that enumerates channels — the
 * project document, the shortcut catalogue, the operator buttons, the web
 * controller — derives from this array so they cannot drift apart.
 */
export const OVERLAY_CHANNELS: readonly number[] = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]
export const OVERLAY_CHANNEL_COUNT = OVERLAY_CHANNELS.length

export type OverlayEffect = 'Cut' | 'Fade' | 'Zoom' | 'Wipe' | 'Slide' | 'Fly'

export interface OverlayChannel {
  /** 1..10 — the channel the operator toggles with `1`..`9` and `0`. */
  channel: number
  inputId: InputId | null
  /** Whether this overlay channel is currently ON AIR on Program. */
  active?: boolean
  /**
   * Placement of the graphic on the output frame. Defaults to the full frame;
   * position/scale/crop for an input on a channel is edited from the input's
   * settings and lands here.
   */
  rect: Rect
  opacity: number
  /** Edge crop, identical in meaning to a scene layer's crop. */
  crop?: CropEdges
  /** Corner rounding in output pixels, identical to a scene layer's. */
  borderRadius?: number
  /** Transition effect when moving in and out: Cut, Fade, Zoom, Wipe, Slide, Fly */
  effect?: OverlayEffect
  /** Transition duration in milliseconds (default 500) */
  durationMs?: number
  /** Number of seconds to display the overlay before automatically turning off (0 = disabled) */
  autoOffSeconds?: number
  stingerInputId?: InputId | null
  stingerCutPointMs?: number
}

/* ------------------------------------------------------------------ audio */

export type AudioBus = 'M' | 'A' | 'B' | 'C' | 'D' | 'E' | 'F' | 'G'

export interface AudioEqState {
  low: number // -12 to +12 dB
  mid: number // -12 to +12 dB
  high: number // -12 to +12 dB
}

export interface AudioCompressorState {
  enabled: boolean
  threshold: number // -60 to 0 dB
  ratio: number // 1 to 20
}

export interface AudioNoiseGateState {
  enabled: boolean
  threshold: number
  reduction: number
}

export interface AudioPluginState {
  id: string
  name: string
  kind: 'voice-clean' | 'noise-gate' | 'custom'
  enabled: boolean
  path?: string
}

export interface AudioChannelState {
  inputId: InputId
  /** 0..2, where 1 is unity gain. */
  gain: number
  muted: boolean
  solo: boolean
  bus: AudioBus
  /** Active bus assignments: Master (M), and/or Buses A-G */
  buses?: AudioBus[]
  /** Independent audio delay, for lip-sync correction. */
  delayMs: number
  /** Audio Follow Video: unmutes when live on Program, mutes when off air. */
  afv?: boolean
  /**
   * The silence AFV itself applies while the input is off air. Deliberately a
   * separate flag from `muted`: a take moves the audio with the picture without
   * discarding the operator's own mute, which is what makes the mixer's M button
   * trustworthy. Legacy projects (no `afvMuted`) are normalised on load.
   */
  afvMuted?: boolean
  /** Pan / stereo balance: -1.0 (left) to +1.0 (right), 0 center. */
  pan?: number
  /** 3-band equalizer */
  eq?: AudioEqState
  /** Dynamics compressor */
  compressor?: AudioCompressorState
  /** Low-latency built-in noise suppression / voice cleanup. */
  noiseGate?: AudioNoiseGateState
  /** Safe plugin slots; custom paths are metadata until a sandboxed host is available. */
  plugins?: AudioPluginState[]
}

export interface AudioState {
  channels: AudioChannelState[]
  masterGain: number
  masterMuted: boolean
}

/* -------------------------------------------------------------- production */

/** Result of probing this machine's ffmpeg build. */
export interface EncoderInfo {
  /** Encoder names present in this ffmpeg build. */
  available: string[]
  /** Hardware encoders proven to work by a real test encode. */
  verified?: string[]
  /** Chosen H.264 encoder, in preference order. */
  preferred: string
  /** True when the preference is a hardware encoder. */
  hardware: boolean
  ffmpegPath: string | null
  version: string | null
}

export type ProcessState = 'idle' | 'running' | 'failed'

/** Status of an ffmpeg-backed output (recorder or streamer). */
export interface ProcessStatus {
  state: ProcessState
  /** Set when state is 'failed'. */
  error?: string
  /** Recent stderr lines, most recent last. */
  log: string[]
  startedAt?: number
}

export interface OutputSettings {
  width: number
  height: number
  fps: number
  lowEndMode?: boolean
}

export interface StreamSettings {
  /** RTMP/SRT destination URL. */
  url: string
  streamKey: string
  /** kbps */
  videoBitrate: number
  /** kbps */
  audioBitrate: number
  encoderPreset: string
  /** null or 'auto' = auto-detect hardware encoder. */
  videoCodec: string | null
  /** Output streaming resolution width in px (undefined = match project output). */
  width?: number
  /** Output streaming resolution height in px (undefined = match project output). */
  height?: number
  /** Streaming frame rate (undefined = match project output). */
  fps?: number
  /** Keyframe interval in seconds (default 2 for standard RTMP / YouTube / Twitch). */
  keyframeIntervalSec?: number
  /** Audio codec ('aac' | 'opus' | 'mp3'). */
  audioCodec?: string
  /** Audio sample rate in Hz (default 48000). */
  audioSampleRate?: number
  /** Which Program picture is encoded (default: with overlays). */
  overlayMode?: StreamOverlayMode
  /** Whether hardware acceleration (NVENC, QSV, AMF) is preferred. */
  useHardwareEncoder?: boolean
}

export interface StreamChannelConfig {
  id: number
  name: string
  enabled: boolean
  url: string
  streamKey: string
  videoBitrate: number
  audioBitrate: number
  encoderPreset: string
  videoCodec: string | null
  width?: number
  height?: number
  fps?: number
  keyframeIntervalSec?: number
  audioCodec?: string
  audioSampleRate?: number
  /** Streaming target service name (e.g. 'Facebook', 'YouTube Live', 'Twitch', etc.) */
  destination?: string
  /** Selected quality preset identifier */
  qualityPreset?: string
  /** Whether hardware acceleration (NVENC, QSV, AMF) is preferred */
  useHardwareEncoder?: boolean
  /** Video profile (e.g. 'baseline', 'main', 'high') */
  profile?: string
  /** Which Program picture this destination encodes (default: inherit from stream.overlayMode). */
  overlayMode?: StreamOverlayMode
}

export type RecordFormat = 'mp4' | 'mkv' | 'mov' | 'ts' | 'avi' | 'webm' | 'wmv'

export type RecordVideoCodec = 'auto' | 'h264' | 'hevc' | 'av1' | 'prores' | 'copy'

export type StreamVideoCodec = 'auto' | 'h264' | 'hevc' | 'av1'

export type StreamEncoderPreset = 'ultrafast' | 'superfast' | 'veryfast' | 'faster' | 'fast' | 'medium' | 'slow'

export type RecordAudioCodec = 'aac' | 'pcm_s16le' | 'pcm_s24le' | 'opus' | 'mp3'

export type StreamAudioCodec = 'aac' | 'opus' | 'mp3'

/**
 * Which Program picture the streamer encodes.
 *
 * `with_overlays` is the broadcast default: lower thirds, scoreboards and
 * other overlay channels are already composited onto the Program canvas, so
 * the stream matches what the operator sees on air. `no_overlays` takes the
 * clean Program feed (titles off) for a parallel archive or a second
 * destination. `both` is a convenience for a global default; individual
 * channels may still override.
 */
export type StreamOverlayMode = 'with_overlays' | 'no_overlays' | 'both'

/** A named snapshot of the five streaming destinations. */
export interface StreamProfile {
  name: string
  channels: StreamChannelConfig[]
}

export type RecordOverlayMode = 'with_overlays' | 'no_overlays' | 'both'

export type RecordTrackMode = 'video_audio' | 'video_only' | 'video_audio_separate' | 'audio_only'

export interface RecordSettings {
  /** Directory or full file path. Empty = app userData/Recordings. */
  outputPath: string
  /** Container written by ffmpeg. */
  format: RecordFormat
  quality: 'high' | 'medium' | 'low' | 'lossless'
  /** Recording overlay mode: with overlays, clean without overlays, or dual (both). */
  overlayMode?: RecordOverlayMode
  /** Base filename prefix before timestamp (e.g. 'OpenMix' or 'SundayService'). */
  filenamePrefix?: string
  /** Audio/Video track recording configuration. */
  trackMode?: RecordTrackMode
  /** Output recording resolution width in px (undefined = match project output). */
  width?: number
  /** Output recording resolution height in px (undefined = match project output). */
  height?: number
  /** Recording frame rate (undefined = match project output). */
  fps?: number
  /** Video codec: 'auto' | 'h264' | 'hevc' | 'av1' | 'prores' | 'copy' | null */
  videoCodec?: string | null
  /** Encoder speed/quality preset (e.g. 'veryfast', 'p4', 'medium', etc.). */
  encoderPreset?: string
  /** Custom video bitrate in kbps (overrides quality preset if set). */
  customBitrateKbps?: number
  /** Audio codec ('aac' | 'pcm_s16le' | 'pcm_s24le' | 'opus' | 'mp3'). */
  audioCodec?: string
  /** Audio bitrate in kbps. */
  audioBitrateKbps?: number
  /** Audio sample rate in Hz (default 48000). */
  audioSampleRate?: number
  /** Whether hardware acceleration (NVENC, QSV, AMF) is enabled */
  useHardwareEncoder?: boolean
  /** Whether fault-tolerant fragmented recording (e.g. fragmented MP4) is enabled */
  faultTolerant?: boolean
  /** Video encoder profile (e.g. 'H264Baseline', 'H264Main', 'H264High', 'HEVC') */
  profile?: string
  /** Audio source selection ('master', 'busA', 'busB', 'headphones') */
  audioSource?: string
  /** Audio delay in milliseconds */
  audioDelayMs?: number
  /** Segment / split recording duration in minutes (0 or undefined = disabled) */
  splitMinutes?: number
  /** Which output bus is recorded ('output1', 'output2', 'program', 'clean', etc.) */
  outputFeed?: string
  /** Automatically remux crash-proof formats (MKV, TS) to standard faststart MP4 upon completion */
  autoRemuxMp4?: boolean
  /** Record multi-track isolated audio into the container */
  multiTrackAudio?: boolean
  /** Whether ISO multi-camera isolated recording is active alongside program */
  isoRecordingEnabled?: boolean
  /** Input IDs selected for ISO recording */
  isoInputs?: string[]
}

export type FullscreenSource = 'program' | 'preview' | 'clean' | 'multiview' | (string & {})

export interface FullscreenDisplay {
  id: number
  name: string
  bounds: { x: number; y: number; width: number; height: number }
  primary: boolean
}

export interface FullscreenSettings {
  enabled: boolean
  displayId: number | null
  source: FullscreenSource
}

export interface ProjectState {
  /** Schema version, for migrations. */
  version: number
  /**
   * Operator-facing name of the session. Shown in the title bar and used as the
   * default file name when the operator clicks "Save As". Optional so older
   * stored projects keep loading.
   */
  name?: string
  output: OutputSettings
  inputs: InputDefinition[]
  scenes: Scene[]
  switcher: SwitcherState
  transition: TransitionSettings
  overlays: OverlayChannel[]
  audio: AudioState
  stream: StreamSettings
  streams?: StreamChannelConfig[]
  /** Operator-saved streaming profiles (named snapshots of the five channels). */
  streamProfiles?: StreamProfile[]
  record: RecordSettings
  record2?: RecordSettings
  fullscreen?: FullscreenSettings
  safeAreas: boolean
  /** Padlock — blocks destructive UI actions. */
  locked: boolean
  /**
   * Operator-defined input categories. Built-in categories (ALL, RECENT,
   * CAMERAS, etc.) are not stored — they live in the renderer. Custom ones
   * are saved with the project so the operator's organisational scheme travels
   * with the session file.
   */
  customCategories?: CustomCategoryDef[]
  /**
   * Operator-saved Title Designer templates. Built-in templates are always
   * available from the designer modal; these are the project-specific copies
   * the operator created via "Save as New".
   */
  customTitleTemplates?: TitleTemplate[]
}

/**
 * A category the operator has built. Each category filters the input grid by
 * `kindFilter` (optional) AND `namePattern` (optional, case-insensitive
 * substring). If both rules are empty, the category is still allowed but
 * shows nothing — the UI surfaces that as "Add a filter rule to see inputs".
 */
export type CategoryKindFilter =
  | ''
  | InputKind
  | 'media'
  | 'screen_ndi'
  | 'bibleshow'

/**
 * A category definition. Categories can be built-in or operator-created,
 * and ALL categories can be edited, renamed, recolored, reordered, and deleted.
 */
export interface CustomCategoryDef {
  /** Stable id, unique within the project. */
  id: string
  /** Tab label shown in the category bar. */
  label: string
  /** Hex color used for the tab background. */
  color: string
  /**
   * Restrict to an input kind or group preset, or `null`/undefined to accept any kind.
   */
  kindFilter?: CategoryKindFilter | null
  /** Case-insensitive substring the input name must contain. */
  namePattern?: string
  /** Free-form note shown on hover. */
  description?: string
  /** Built-in filter behavior or special preset tag if applicable. */
  builtinType?:
    | 'all'
    | 'recent'
    | 'cameras'
    | 'mic'
    | 'content'
    | 'lowerthirds'
    | 'projector'
    | 'bibleshow'
    | 'newassets'
    | null
}

/**
 * Lightweight metadata for a saved preset (a named session on disk). Returned
 * by the `presets:list` IPC so the renderer can populate the Preset menu and
 * the Save-As picker without re-reading every file.
 */
export interface PresetInfo {
  /** File-system-safe name (also the file stem). */
  name: string
  /** Display name as the operator typed it when saving. Falls back to `name`. */
  displayName: string
  /** Absolute path to the preset JSON file. */
  path: string
  /** Last-modified epoch ms. */
  modifiedAt: number
  /** Total size in bytes. */
  size: number
}

export function defaultStreamChannels(base?: StreamSettings): StreamChannelConfig[] {
  const preset = (overlay: StreamOverlayMode = 'with_overlays'): Pick<
    StreamChannelConfig,
    'encoderPreset' | 'videoCodec' | 'keyframeIntervalSec' | 'audioCodec' | 'audioSampleRate' | 'useHardwareEncoder' | 'profile' | 'overlayMode'
  > => ({
    encoderPreset: base?.encoderPreset ?? 'veryfast',
    videoCodec: base?.videoCodec ?? null,
    keyframeIntervalSec: base?.keyframeIntervalSec ?? 2,
    audioCodec: base?.audioCodec ?? 'aac',
    audioSampleRate: base?.audioSampleRate ?? 48000,
    useHardwareEncoder: base?.useHardwareEncoder ?? true,
    profile: 'main',
    overlayMode: overlay
  })

  return [
    {
      id: 1,
      name: 'Stream 1 (Custom RTMP / YouTube)',
      enabled: true,
      url: base?.url ?? '',
      streamKey: base?.streamKey ?? '',
      videoBitrate: base?.videoBitrate ?? 4500,
      audioBitrate: base?.audioBitrate ?? 160,
      width: base?.width,
      height: base?.height,
      fps: base?.fps,
      destination: base?.url ? undefined : 'Custom RTMP Server',
      qualityPreset: 'custom',
      ...preset()
    },
    {
      id: 2,
      name: 'Stream 2 (Facebook Live)',
      enabled: false,
      url: 'rtmps://live-api-s.facebook.com:443/rtmp/',
      streamKey: '',
      videoBitrate: 4000,
      audioBitrate: 128,
      width: 1280,
      height: 720,
      destination: 'Facebook',
      qualityPreset: 'fb_720p_2500k',
      ...preset()
    },
    {
      id: 3,
      name: 'Stream 3 (Twitch / Kick)',
      enabled: false,
      url: 'rtmp://live.twitch.tv/app/',
      streamKey: '',
      videoBitrate: 6000,
      audioBitrate: 160,
      width: 1920,
      height: 1080,
      destination: 'Twitch',
      qualityPreset: '1080p_6000k_128',
      ...preset()
    },
    {
      id: 4,
      name: 'Stream 4 (Backup / Restream)',
      enabled: false,
      url: 'rtmp://live.restream.io/live',
      streamKey: '',
      videoBitrate: 4500,
      audioBitrate: 160,
      destination: 'Restream',
      qualityPreset: 'custom',
      ...preset()
    },
    {
      id: 5,
      name: 'Stream 5 (Vimeo / Custom)',
      enabled: false,
      url: 'rtmps://rtmp-global.cloud.vimeo.com/live',
      streamKey: '',
      videoBitrate: 4500,
      audioBitrate: 160,
      destination: 'Vimeo',
      qualityPreset: 'custom',
      ...preset()
    }
  ]
}

/* --------------------------------------------------------------- utilities */

export const NEUTRAL_ADJUST: ColourAdjust = {
  brightness: 1,
  contrast: 1,
  saturation: 1,
  hue: 0
}

export const DISABLED_CHROMA: ChromaKey = {
  enabled: false,
  keyColour: '#00b140',
  tolerance: 0.18,
  softness: 0.08,
  spill: 0.35
}

export const NO_CROP: CropEdges = { top: 0, right: 0, bottom: 0, left: 0 }

export const FULL_FRAME: Rect = { x: 0, y: 0, width: 1, height: 1 }

/**
 * Overlay default geometry: the full output frame.
 *
 * Overlays are authored documents, not placed windows. Title, ticker and
 * lower-third sources are drawn onto a 1920x1080 canvas with the graphic already
 * in its broadcast position, and the compositor stretches a layer's source
 * across its rect. A smaller default therefore never "tucked the overlay into a
 * corner" — it scaled the whole 1080p graphic down, so a ticker ended up as a
 * quarter-size strip in the bottom-right corner. Full frame reproduces the
 * authored layout 1:1, and the operator moves, scales or crops from there when a
 * graphic needs to sit somewhere else.
 */
export function overlayDefaultRect(): Rect {
  return { ...FULL_FRAME }
}

/**
 * The placeholder rect earlier versions stamped onto every overlay channel.
 * Those projects stored it verbatim, and a rect the operator never chose is not a
 * layout decision worth preserving, so `normaliseProject` lifts it to the full
 * frame on load.
 */
export const LEGACY_OVERLAY_DEFAULT_RECT: Rect = { x: 0.72, y: 0.72, width: 0.26, height: 0.26 }

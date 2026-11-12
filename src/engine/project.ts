/**
 * Project persistence: create a default project, validate a loaded one, and
 * keep the switcher consistent when scenes or inputs disappear.
 */

import { createId } from '@shared/id'
import {
  DISABLED_CHROMA,
  FULL_FRAME,
  LEGACY_OVERLAY_DEFAULT_RECT,
  NO_CROP,
  OVERLAY_CHANNELS,
  overlayDefaultRect,
  defaultStreamChannels,
  type CustomCategoryDef,
  type InputDefinition,
  type InputKind,
  type Layer,
  type OutputSettings,
  type OverlayChannel,
  type ProjectState,
  type Rect,
  type Scene,
  type StreamChannelConfig,
  type StreamOverlayMode,
  type StreamProfile,
  type TitleTemplate
} from '@shared/types'
import { DEFAULT_CATEGORIES } from '@shared/categories'
import { createChannel, createAudioState } from './audio'
import { createScene } from './scene'

export const PROJECT_VERSION = 1

export const DEFAULT_OUTPUT: OutputSettings = { width: 1920, height: 1080, fps: 60 }

export function createInput(
  kind: InputKind,
  name: string,
  source: InputDefinition['source'] = {}
): InputDefinition {
  return {
    id: createId('in'),
    kind,
    name,
    source,
    createdAt: Date.now(),
    loop: false,
    paused: false
  }
}

export function createProject(): ProjectState {
  const first = createScene('Scene 1')
  const second = createScene('Scene 2')
  const stream: ProjectState['stream'] = {
    url: 'rtmp://localhost:1935/live',
    streamKey: 'openmix',
    videoBitrate: 6000,
    audioBitrate: 160,
    encoderPreset: 'veryfast',
    videoCodec: null,
    keyframeIntervalSec: 2,
    audioCodec: 'aac',
    audioSampleRate: 48000,
    overlayMode: 'with_overlays',
    useHardwareEncoder: true
  }
  return {
    version: PROJECT_VERSION,
    output: { ...DEFAULT_OUTPUT },
    inputs: [],
    scenes: [first, second],
    switcher: {
      programSceneId: first.id,
      previewSceneId: second.id,
      transition: null,
      ftb: false,
      ftbLevel: 1
    },
    transition: { kind: 'fade', durationMs: 500, direction: 'right' },
    overlays: OVERLAY_CHANNELS.map((channel) => ({
      channel,
      inputId: null,
      active: false,
      rect: overlayDefaultRect(),
      opacity: 1,
      crop: { ...NO_CROP },
      borderRadius: 0,
      effect: 'Fade',
      durationMs: 500,
      autoOffSeconds: 0
    })),
    audio: createAudioState(),
    stream,
    streams: defaultStreamChannels(stream),
    streamProfiles: [],
    record: {
      outputPath: '',
      format: 'mp4',
      quality: 'high',
      overlayMode: 'with_overlays',
      filenamePrefix: 'OpenMix',
      trackMode: 'video_audio'
    },
    safeAreas: false,
    locked: false,
    customCategories: DEFAULT_CATEGORIES.map((c) => ({ ...c }))
  }
}

/* ---------------------------------------------------------------- validation */

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function asNumber(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback
}

function asOptionalNumber(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : undefined
}

const STREAM_OVERLAY_MODES: StreamOverlayMode[] = ['with_overlays', 'no_overlays', 'both']

function asOverlayMode(value: unknown, fallback: StreamOverlayMode): StreamOverlayMode {
  return STREAM_OVERLAY_MODES.includes(value as StreamOverlayMode)
    ? (value as StreamOverlayMode)
    : fallback
}

/** Fill fields added after a project was written; keep operator values. */
function normaliseStreamSettings(raw: Record<string, unknown>, fallback: ProjectState['stream']): ProjectState['stream'] {
  return {
    url: typeof raw.url === 'string' ? raw.url : fallback.url,
    streamKey: typeof raw.streamKey === 'string' ? raw.streamKey : fallback.streamKey,
    videoBitrate: Math.max(100, asNumber(raw.videoBitrate, fallback.videoBitrate)),
    audioBitrate: Math.max(32, asNumber(raw.audioBitrate, fallback.audioBitrate)),
    encoderPreset: typeof raw.encoderPreset === 'string' ? raw.encoderPreset : fallback.encoderPreset,
    videoCodec: typeof raw.videoCodec === 'string' || raw.videoCodec === null ? (raw.videoCodec as string | null) : fallback.videoCodec,
    width: asOptionalNumber(raw.width),
    height: asOptionalNumber(raw.height),
    fps: asOptionalNumber(raw.fps),
    keyframeIntervalSec: asOptionalNumber(raw.keyframeIntervalSec) ?? fallback.keyframeIntervalSec,
    audioCodec: typeof raw.audioCodec === 'string' ? raw.audioCodec : fallback.audioCodec,
    audioSampleRate: asOptionalNumber(raw.audioSampleRate) ?? fallback.audioSampleRate,
    overlayMode: asOverlayMode(raw.overlayMode, fallback.overlayMode ?? 'with_overlays'),
    useHardwareEncoder: typeof raw.useHardwareEncoder === 'boolean' ? raw.useHardwareEncoder : (fallback.useHardwareEncoder ?? true)
  }
}

function normaliseStreamChannel(raw: unknown, fallback: StreamChannelConfig): StreamChannelConfig {
  if (!isObject(raw)) return fallback
  const merged: StreamChannelConfig = {
    ...fallback,
    ...raw,
    id: asNumber(raw.id, fallback.id),
    name: typeof raw.name === 'string' && raw.name.trim() ? raw.name : fallback.name,
    enabled: typeof raw.enabled === 'boolean' ? raw.enabled : fallback.enabled,
    url: typeof raw.url === 'string' ? raw.url : fallback.url,
    streamKey: typeof raw.streamKey === 'string' ? raw.streamKey : fallback.streamKey,
    videoBitrate: Math.max(100, asNumber(raw.videoBitrate, fallback.videoBitrate)),
    audioBitrate: Math.max(32, asNumber(raw.audioBitrate, fallback.audioBitrate)),
    encoderPreset: typeof raw.encoderPreset === 'string' ? raw.encoderPreset : fallback.encoderPreset,
    videoCodec:
      typeof raw.videoCodec === 'string' || raw.videoCodec === null
        ? (raw.videoCodec as string | null)
        : fallback.videoCodec,
    width: asOptionalNumber(raw.width),
    height: asOptionalNumber(raw.height),
    fps: asOptionalNumber(raw.fps),
    keyframeIntervalSec: asOptionalNumber(raw.keyframeIntervalSec) ?? fallback.keyframeIntervalSec,
    audioCodec: typeof raw.audioCodec === 'string' ? raw.audioCodec : fallback.audioCodec,
    audioSampleRate: asOptionalNumber(raw.audioSampleRate) ?? fallback.audioSampleRate,
    destination: typeof raw.destination === 'string' ? raw.destination : fallback.destination,
    qualityPreset: typeof raw.qualityPreset === 'string' ? raw.qualityPreset : fallback.qualityPreset,
    useHardwareEncoder:
      typeof raw.useHardwareEncoder === 'boolean' ? raw.useHardwareEncoder : (fallback.useHardwareEncoder ?? true),
    profile: typeof raw.profile === 'string' ? raw.profile : fallback.profile,
    overlayMode: asOverlayMode(raw.overlayMode, fallback.overlayMode ?? 'with_overlays')
  }
  return merged
}

/**
 * Restore the five destination slots. A stored project that saved channels
 * keeps them; one that pre-dates multi-channel streaming gets the defaults
 * seeded from the legacy single-channel settings so nothing the operator
 * typed into the old Stream URL box is lost.
 */
function normaliseStreamChannels(raw: unknown, fallbackStream: ProjectState['stream']): StreamChannelConfig[] {
  const defaults = defaultStreamChannels(fallbackStream)
  if (!Array.isArray(raw)) return defaults
  const byId = new Map<number, unknown>()
  for (const entry of raw) {
    if (isObject(entry) && typeof entry.id === 'number') byId.set(entry.id, entry)
  }
  const channels = defaults.map((base) => normaliseStreamChannel(byId.get(base.id), base))
  // Extra channels (if a future version adds more) are kept so nothing is silently dropped.
  for (const [id, entry] of byId) {
    if (channels.some((c) => c.id === id)) continue
    channels.push(normaliseStreamChannel(entry, { ...defaults[defaults.length - 1]!, id }))
  }
  return channels
}

function normaliseStreamProfiles(raw: unknown): StreamProfile[] {
  if (!Array.isArray(raw)) return []
  const profiles: StreamProfile[] = []
  for (const entry of raw) {
    if (!isObject(entry) || typeof entry.name !== 'string' || !entry.name.trim()) continue
    const channels = Array.isArray(entry.channels)
      ? entry.channels
          .filter(
            (c: unknown): c is StreamChannelConfig =>
              isObject(c) && typeof (c as Record<string, unknown>).id === 'number'
          )
          .map((c: StreamChannelConfig) => ({ ...c }))
      : []
    profiles.push({ name: entry.name, channels })
  }
  return profiles
}

/**
 * Repair a loaded project rather than rejecting it. A preset that has lost a
 * scene should still open: we rebuild the minimum needed to keep operating and
 * report what changed.
 */
export function normaliseProject(raw: unknown): { project: ProjectState; repairs: string[] } {
  const repairs: string[] = []
  const fallback = createProject()
  if (!isObject(raw)) {
    return { project: fallback, repairs: ['stored project was not an object; started fresh'] }
  }

  const output = isObject(raw.output) ? raw.output : {}
  const stream = isObject(raw.stream)
    ? normaliseStreamSettings(raw.stream, fallback.stream)
    : fallback.stream
  const project: ProjectState = {
    version: asNumber(raw.version, PROJECT_VERSION),
    output: {
      width: Math.max(320, asNumber(output.width, DEFAULT_OUTPUT.width)),
      height: Math.max(240, asNumber(output.height, DEFAULT_OUTPUT.height)),
      fps: Math.max(1, asNumber(output.fps, DEFAULT_OUTPUT.fps))
    },
    inputs: Array.isArray(raw.inputs) ? (raw.inputs as InputDefinition[]) : [],
    scenes: Array.isArray(raw.scenes) ? (raw.scenes as Scene[]) : [],
    switcher: isObject(raw.switcher)
      ? {
          programSceneId: String(raw.switcher.programSceneId ?? ''),
          previewSceneId: String(raw.switcher.previewSceneId ?? ''),
          transition: null,
          ftb: raw.switcher.ftb === true,
          ftbLevel: 1
        }
      : fallback.switcher,
    transition: isObject(raw.transition)
      ? {
          kind: (raw.transition.kind as ProjectState['transition']['kind']) ?? 'fade',
          durationMs: Math.max(0, asNumber(raw.transition.durationMs, 500)),
          direction: (raw.transition.direction as ProjectState['transition']['direction']) ?? 'right'
        }
      : fallback.transition,
    overlays: fallback.overlays,
    audio: isObject(raw.audio)
      ? {
          channels: Array.isArray(raw.audio.channels)
            ? (raw.audio.channels as ProjectState['audio']['channels']).map(normaliseAudioChannel)
            : [],
          masterGain: asNumber(raw.audio.masterGain, 1),
          masterMuted: raw.audio.masterMuted === true
        }
      : fallback.audio,
    stream,
    streams: normaliseStreamChannels(raw.streams, stream),
    streamProfiles: normaliseStreamProfiles(raw.streamProfiles),
    record: isObject(raw.record)
      ? { ...fallback.record, ...(raw.record as object) }
      : fallback.record,
    record2: isObject(raw.record2)
      ? { ...fallback.record, ...(raw.record2 as object) }
      : undefined,
    fullscreen: isObject(raw.fullscreen)
      ? {
          enabled: raw.fullscreen.enabled === true,
          displayId:
            typeof raw.fullscreen.displayId === 'number' ? raw.fullscreen.displayId : null,
          source: (
            typeof raw.fullscreen.source === 'string' && raw.fullscreen.source
              ? raw.fullscreen.source
              : 'program'
          ) as NonNullable<ProjectState['fullscreen']>['source']
        }
      : undefined,
    name: typeof raw.name === 'string' && raw.name.trim() ? raw.name : undefined,
    safeAreas: raw.safeAreas === true,
    locked: raw.locked === true,
    customCategories: Array.isArray(raw.customCategories)
      ? (raw.customCategories as CustomCategoryDef[]).filter(
          (c): c is CustomCategoryDef =>
            isObject(c) && typeof c.id === 'string' && typeof c.label === 'string'
        )
      : undefined,
    customTitleTemplates: Array.isArray(raw.customTitleTemplates)
      ? (raw.customTitleTemplates as TitleTemplate[]).filter(
          (t): t is TitleTemplate => isObject(t) && typeof t.id === 'string'
        )
      : undefined
  }

  if (Array.isArray(raw.overlays) && raw.overlays.length > 0) {
    const byChannel = new Map<number, unknown>()
    for (const entry of raw.overlays) {
      if (isObject(entry) && typeof entry.channel === 'number') byChannel.set(entry.channel, entry)
    }
    project.overlays = fallback.overlays.map((base) => {
      const stored = byChannel.get(base.channel)
      return isObject(stored) ? { ...base, ...(stored as object) } : base
    })
  }

  project.overlays = project.overlays.map((overlay) => repairOverlay(overlay, repairs))

  // Scenes: drop malformed entries, and guarantee at least one exists.
  const scenes = project.scenes.filter(
    (scene): scene is Scene => isObject(scene) && typeof scene.id === 'string'
  )
  if (scenes.length !== project.scenes.length) {
    repairs.push(`dropped ${project.scenes.length - scenes.length} malformed scene(s)`)
  }
  if (scenes.length === 0) {
    const scene = createScene('Scene 1')
    scenes.push(scene)
    repairs.push('no scenes found; created "Scene 1"')
  }
  project.scenes = scenes.map(repairScene)

  // Inputs: drop malformed entries and de-duplicate ids.
  const inputIds = new Set<string>()
  const inputs = project.inputs.filter((input) => {
    if (!isObject(input) || typeof input.id !== 'string') return false
    if (inputIds.has(input.id)) return false
    inputIds.add(input.id)
    return true
  })
  if (inputs.length !== project.inputs.length) {
    repairs.push(`dropped ${project.inputs.length - inputs.length} malformed/duplicate input(s)`)
  }
  project.inputs = inputs

  // Drop layers pointing at inputs that no longer exist.
  const known = new Set(project.inputs.map((i) => i.id))
  project.scenes = project.scenes.map((scene) => {
    const layers = scene.layers.filter((l) => known.has(l.inputId))
    if (layers.length === scene.layers.length) return scene
    repairs.push(`removed ${scene.layers.length - layers.length} layer(s) with missing inputs`)
    return { ...scene, layers }
  })

  // Overlays pointing at missing inputs become empty channels.
  project.overlays = project.overlays.map((o) => {
    if (o.inputId && !known.has(o.inputId)) {
      repairs.push(`cleared overlay ${o.channel}: input no longer exists`)
      return { ...o, inputId: null, active: false }
    }
    return o
  })

  // Switcher must reference real scenes, and Preview must differ from Program
  // unless there is only one scene to show.
  const sceneIds = project.scenes.map((s) => s.id)
  if (!sceneIds.includes(project.switcher.programSceneId)) {
    repairs.push('program scene was missing; reset to the first scene')
    project.switcher.programSceneId = sceneIds[0]!
  }
  if (!sceneIds.includes(project.switcher.previewSceneId)) {
    const alternative = sceneIds.find((id) => id !== project.switcher.programSceneId)
    project.switcher.previewSceneId = alternative ?? project.switcher.programSceneId
    if (sceneIds.length > 1) repairs.push('preview scene was missing; picked another scene')
  }

  // Audio channels for inputs that no longer exist are removed; every remaining
  // input that can carry audio has a channel.
  const audioChannels = project.audio.channels.filter((c) => known.has(c.inputId))
  if (audioChannels.length !== project.audio.channels.length) {
    repairs.push('removed audio channels for missing inputs')
  }
  for (const input of project.inputs) {
    if (!audioChannels.some((c) => c.inputId === input.id)) {
      audioChannels.push(createChannel(input.id))
    }
  }
  project.audio = { ...project.audio, channels: audioChannels }

  return { project, repairs }
}

function repairScene(scene: Scene): Scene {
  const layers = Array.isArray(scene.layers) ? scene.layers : []
  return {
    ...scene,
    name: typeof scene.name === 'string' && scene.name.trim() ? scene.name : 'Untitled scene',
    layers: layers.filter(isObject).map(repairLayer)
  }
}

/**
 * Is this the placeholder rect older versions stamped on every overlay channel?
 * Compared with a tolerance because the value round-trips through JSON.
 */
function isLegacyOverlayDefaultRect(rect: Rect): boolean {
  const close = (a: number, b: number): boolean => Math.abs(a - b) < 1e-6
  return (
    close(rect.x, LEGACY_OVERLAY_DEFAULT_RECT.x) &&
    close(rect.y, LEGACY_OVERLAY_DEFAULT_RECT.y) &&
    close(rect.width, LEGACY_OVERLAY_DEFAULT_RECT.width) &&
    close(rect.height, LEGACY_OVERLAY_DEFAULT_RECT.height)
  )
}

/**
 * Normalise one overlay channel the way `repairLayer` normalises a scene layer:
 * fill in fields added after the project was written, clamp what can be clamped,
 * and lift the legacy corner-box rect to the full frame. That rect was a
 * placeholder rather than a layout decision — keeping it is what left graphics
 * scaled down on air — so it is migrated, and the change is reported as a repair.
 */
function repairOverlay(overlay: OverlayChannel, repairs: string[]): OverlayChannel {
  const rect: Rect = { ...FULL_FRAME, ...(isObject(overlay.rect) ? overlay.rect : {}) }
  const legacy = isLegacyOverlayDefaultRect(rect)
  if (legacy) {
    repairs.push(`overlay ${overlay.channel}: expanded legacy corner-box rect to the full frame`)
  }
  return {
    ...overlay,
    inputId: typeof overlay.inputId === 'string' ? overlay.inputId : null,
    active: Boolean(overlay.active),
    rect: legacy ? overlayDefaultRect() : rect,
    opacity: Math.min(1, Math.max(0, asNumber(overlay.opacity, 1))),
    crop: { ...NO_CROP, ...(isObject(overlay.crop) ? overlay.crop : {}) },
    borderRadius: Math.max(0, asNumber(overlay.borderRadius, 0)),
    effect: (['Cut', 'Fade', 'Zoom', 'Wipe', 'Slide', 'Fly'].includes(overlay.effect as string)
      ? overlay.effect
      : 'Fade') as import('@shared/types').OverlayEffect,
    durationMs: typeof overlay.durationMs === 'number' && overlay.durationMs >= 0 ? overlay.durationMs : 500,
    autoOffSeconds:
      typeof overlay.autoOffSeconds === 'number' && overlay.autoOffSeconds >= 0 ? overlay.autoOffSeconds : 0
  }
}

function repairLayer(layer: Layer): Layer {
  return {
    id: typeof layer.id === 'string' ? layer.id : createId('ly'),
    inputId: String(layer.inputId ?? ''),
    rect: { ...FULL_FRAME, ...(isObject(layer.rect) ? layer.rect : {}) },
    opacity: asNumber(layer.opacity, 1),
    crop: { ...NO_CROP, ...(isObject(layer.crop) ? layer.crop : {}) },
    blend: layer.blend ?? 'normal',
    chromaKey: { ...DISABLED_CHROMA, ...(isObject(layer.chromaKey) ? layer.chromaKey : {}) },
    adjust: {
      brightness: asNumber(layer.adjust?.brightness, 1),
      contrast: asNumber(layer.adjust?.contrast, 1),
      saturation: asNumber(layer.adjust?.saturation, 1),
      hue: asNumber(layer.adjust?.hue, 0)
    },
    visible: layer.visible !== false
  }
}

/** Remove a scene and keep the switcher valid. Returns repairs for reporting. */
export function removeSceneFromProject(
  project: ProjectState,
  sceneId: string
): { project: ProjectState; repairs: string[] } {
  if (project.scenes.length <= 1) {
    return { project, repairs: ['refused to remove the last scene'] }
  }
  const scenes = project.scenes.filter((s) => s.id !== sceneId)
  if (scenes.length === project.scenes.length) return { project, repairs: [] }

  const repairs: string[] = []
  let { programSceneId, previewSceneId } = project.switcher
  if (programSceneId === sceneId) {
    programSceneId = scenes[0]!.id
    repairs.push('program moved to the first remaining scene')
  }
  if (previewSceneId === sceneId) {
    previewSceneId = scenes.find((s) => s.id !== programSceneId)?.id ?? programSceneId
    repairs.push('preview moved to another scene')
  }
  return {
    project: {
      ...project,
      scenes,
      switcher: { ...project.switcher, programSceneId, previewSceneId, transition: null }
    },
    repairs
  }
}

/** Remove an input everywhere it is referenced. */
export function removeInputFromProject(
  project: ProjectState,
  inputId: string
): ProjectState {
  const scenes = project.scenes.map((scene) => ({
    ...scene,
    layers: scene.layers.filter((l) => l.inputId !== inputId)
  }))
  return {
    ...project,
    inputs: project.inputs.filter((i) => i.id !== inputId),
    scenes,
    overlays: project.overlays.map((o) =>
      o.inputId === inputId ? { ...o, inputId: null, active: false } : o
    ),
    audio: {
      ...project.audio,
      channels: project.audio.channels.filter((c) => c.inputId !== inputId)
    }
  }
}

/**
 * Normalise one stored audio channel.
 *
 * Projects saved before AFV owned its mute recorded the automatic off-air silence
 * in `muted`. Left alone that meant the first take un-muted a channel the operator
 * had silenced, and an on-air source stayed silent until a take happened. An `afv`
 * channel with no `afvMuted` is therefore read as AFV-managed and re-evaluated on
 * load (the reducer's `project/replace` does exactly that). A channel without AFV
 * keeps `muted` as the operator's own flag.
 */
function normaliseAudioChannel(
  channel: ProjectState['audio']['channels'][number]
): ProjectState['audio']['channels'][number] {
  if (typeof channel.afvMuted === 'boolean') return channel
  if (channel.afv !== true) return { ...channel, afvMuted: false }
  return { ...channel, afvMuted: channel.muted === true, muted: false }
}

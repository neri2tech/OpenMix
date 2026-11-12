/**
 * Application actions and the pure reducer that applies them.
 *
 * The reducer operates on `ProjectState` only — it is the single place that
 * knows how a user intent changes the document. Runtime concerns (streams, GL
 * contexts, ffmpeg processes) live outside; they react to the resulting state.
 * That split is what makes the whole editing surface unit-testable.
 */

import {
  FULL_FRAME,
  OVERLAY_CHANNELS,
  overlayDefaultRect,
  type CustomCategoryDef,
  type InputDefinition,
  type InputId,
  type Layer,
  type LayerId,
  type MultiViewConfig,
  type MultiViewLayerConfig,
  type OutputSettings,
  type OverlayChannel,
  type ProjectState,
  type RecordSettings,
  type Rect,
  type SceneId,
  type SceneTrigger,
  type StreamSettings,
  type StreamChannelConfig,
  type StreamProfile,
  type SwitcherState,
  defaultStreamChannels,
  type TitlePayload,
  type TitleTemplate,
  type TransitionKind,
  type WipeDirection
} from '@shared/types'
import { resolveCategories, DEFAULT_CATEGORIES } from '@shared/categories'
import { getMultiViewPreset } from '@engine/geometry'
import {
  addLayer as addLayerToScene,
  createLayer,
  createScene,
  lowerLayer as lowerLayerInScene,
  raiseLayer as raiseLayerInScene,
  removeLayer as removeLayerFromScene,
  updateLayer as updateLayerInScene
} from '@engine/scene'
import {
  beginTransition,
  cut as cutBus,
  forcePreview,
  forceProgram,
  setManualProgress,
  setPreview as setPreviewBus,
  setProgram as setProgramBus,
  swapPreviewProgram,
  tick as tickBus,
  toggleFtb
} from '@engine/switcher'
import {
  addChannel,
  createChannel,
  setChannelBuses,
  toggleChannelBus,
  updateChannel
} from '@engine/audio'
import {
  createInput,
  removeInputFromProject,
  removeSceneFromProject
} from '@engine/project'
import { getAdjacentVerse, getVerseText } from '@engine/bible'

export type Action =
  /* inputs */
  | { type: 'input/add'; kind: InputDefinition['kind']; name: string; source: InputDefinition['source'] }
  | { type: 'input/addExisting'; input: InputDefinition }
  | { type: 'input/remove'; inputId: InputId }
  | { type: 'input/rename'; inputId: InputId; name: string }
  | { type: 'input/patch'; inputId: InputId; patch: Partial<InputDefinition> }
  | { type: 'input/togglePause'; inputId: InputId }
  | { type: 'input/toggleLoop'; inputId: InputId }
  | { type: 'input/reorder'; fromIndex: number; toIndex: number }
  | { type: 'input/toggleCollapse'; inputId: InputId }
  | { type: 'input/createVirtual'; inputId: InputId }
  | { type: 'inputs/pauseAll' }
  | { type: 'input/move'; inputId: InputId; direction: 'left' | 'right' }
  /* scenes */
  | { type: 'scene/add'; name?: string }
  | { type: 'scene/remove'; sceneId: SceneId }
  | { type: 'scene/rename'; sceneId: SceneId; name: string }
  /* layers */
  | { type: 'layer/add'; sceneId: SceneId; inputId: InputId; overrides?: Partial<Layer> }
  | { type: 'layer/remove'; sceneId: SceneId; layerId: LayerId }
  | { type: 'layer/update'; sceneId: SceneId; layerId: LayerId; patch: Partial<Layer> }
  | { type: 'layer/updateForInput'; inputId: InputId; patch: Partial<Layer> }
  | { type: 'layer/raise'; sceneId: SceneId; layerId: LayerId }
  | { type: 'layer/lower'; sceneId: SceneId; layerId: LayerId }
  | { type: 'layer/sendToPreview'; inputId: InputId }
  | { type: 'layer/sendToProgram'; inputId: InputId }
  /* switching */
  | { type: 'bus/preview'; sceneId: SceneId }
  | { type: 'bus/program'; sceneId: SceneId }
  | { type: 'bus/cut' }
  | { type: 'bus/auto'; now: number }
  | { type: 'bus/tick'; now: number }
  | { type: 'bus/manual'; progress: number; now: number }
  | { type: 'bus/swap' }
  | { type: 'bus/ftb' }
  | { type: 'transition/setKind'; kind: TransitionKind }
  | { type: 'transition/setDuration'; durationMs: number }
  | { type: 'transition/setDirection'; direction: WipeDirection }
  /* overlays */
  | { type: 'overlay/assign'; channel: number; inputId: InputId }
  | { type: 'overlay/toggleOnAir'; channel: number; fallbackInputId?: InputId }
  | { type: 'overlay/toggle'; channel: number; inputId: InputId }
  | { type: 'overlay/clear'; channel: number }
  | { type: 'overlay/allOff' }
  | { type: 'overlay/allOn' }
  | { type: 'overlay/setInput'; channel: number; inputId: InputId | null }
  | { type: 'overlay/setRect'; channel: number; rect: Rect }
  | { type: 'overlay/setOpacity'; channel: number; opacity: number }
  | { type: 'overlay/setSettings'; channel: number; patch: Partial<import('@shared/types').OverlayChannel> }
  | {
      type: 'overlay/setTransition'
      channel: number
      effect?: import('@shared/types').OverlayEffect
      durationMs?: number
      autoOffSeconds?: number
    }
  /* audio */
  | { type: 'audio/setGain'; inputId: InputId; gain: number }
  | { type: 'audio/toggleMute'; inputId: InputId }
  | { type: 'audio/toggleSolo'; inputId: InputId }
  | { type: 'audio/toggleAfv'; inputId: InputId }
  | { type: 'audio/addChannel'; inputId: InputId }
  | { type: 'audio/removeChannel'; inputId: InputId }
  | { type: 'audio/setPan'; inputId: InputId; pan: number }
  | { type: 'audio/setEq'; inputId: InputId; eq: import('@shared/types').AudioEqState }
  | { type: 'audio/setCompressor'; inputId: InputId; compressor: import('@shared/types').AudioCompressorState }
  | { type: 'audio/setNoiseGate'; inputId: InputId; noiseGate: import('@shared/types').AudioNoiseGateState }
  | { type: 'audio/togglePlugin'; inputId: InputId; pluginId: string }
  | { type: 'audio/addPlugin'; inputId: InputId; plugin: import('@shared/types').AudioPluginState }
  | { type: 'audio/setBus'; inputId: InputId; bus: import('@shared/types').AudioBus }
  | { type: 'audio/toggleBus'; inputId: InputId; bus: import('@shared/types').AudioBus }
  | { type: 'audio/setBuses'; inputId: InputId; buses: import('@shared/types').AudioBus[] }
  | { type: 'audio/setDelay'; inputId: InputId; delayMs: number }
  | { type: 'audio/masterGain'; gain: number }
  | { type: 'audio/masterMute' }
  /* playlist */
  | { type: 'playlist/next'; inputId: InputId }
  | { type: 'playlist/prev'; inputId: InputId }
  | { type: 'playlist/setIndex'; inputId: InputId; index: number }
  | { type: 'playlist/addItem'; inputId: InputId; item: import('@shared/types').PlaylistItem }
  | { type: 'playlist/removeItem'; inputId: InputId; itemId: string }
  | { type: 'playlist/toggleAutoAdvance'; inputId: InputId }
  /* title data */
  | { type: 'title/setData'; inputId: InputId; data?: import('@shared/types').TitleDataBinding }
  | { type: 'title/nextDataRow'; inputId: InputId }
  | { type: 'title/prevDataRow'; inputId: InputId }
  | { type: 'title/setDataRow'; inputId: InputId; rowIndex: number }
  /* song slides */
  | { type: 'song/nextSlide'; inputId: InputId }
  | { type: 'song/prevSlide'; inputId: InputId }
  | { type: 'song/setSlide'; inputId: InputId; slideIndex: number }
  /* scripture navigation */
  | { type: 'scripture/nextVerse'; inputId: InputId }
  | { type: 'scripture/prevVerse'; inputId: InputId }
  | { type: 'scripture/nextChapter'; inputId: InputId }
  | { type: 'scripture/prevChapter'; inputId: InputId }
  | {
      type: 'scripture/setVerse'
      inputId: InputId
      book?: string
      chapter: number
      verse: number
      translation?: string
    }
  | { type: 'scripture/refreshAll'; translation?: string }
  /* virtual ptz */
  | { type: 'input/setPtz'; inputId: InputId; ptz: import('@shared/types').VirtualPtz }
  /* multi-view & custom grid */
  | {
      type: 'scene/applyMultiView'
      sceneId: SceneId
      template: string
      inputIds: InputId[]
      rows?: number
      cols?: number
      gap?: number
      margin?: number
    }
  | { type: 'multiview/update'; inputId: InputId; config: MultiViewConfig }
  | { type: 'multiview/setLayer'; inputId: InputId; layerIndex: number; patch: Partial<MultiViewLayerConfig> }
  /* scene & input triggers */
  | { type: 'trigger/add'; inputId: InputId; trigger: SceneTrigger }
  | { type: 'trigger/remove'; inputId: InputId; triggerId: string }
  | { type: 'trigger/update'; inputId: InputId; triggerId: string; patch: Partial<SceneTrigger> }
  | { type: 'trigger/toggle'; inputId: InputId; triggerId: string }
  /* output settings */
  | { type: 'output/set'; settings: Partial<OutputSettings> }
  | { type: 'stream/set'; settings: Partial<StreamSettings> }
  | { type: 'stream/channelSet'; channelId: number; patch: Partial<StreamChannelConfig> }
  | { type: 'stream/channelsReplace'; channels: StreamChannelConfig[] }
  | { type: 'stream/profileSave'; profile: StreamProfile }
  | { type: 'stream/profileDelete'; name: string }
  | { type: 'record/set'; settings: Partial<RecordSettings>; channel?: 1 | 2 }
  | { type: 'fullscreen/set'; settings: Partial<import('@shared/types').FullscreenSettings> }
  /* interface */
  | { type: 'ui/toggleSafeAreas' }
  | { type: 'ui/toggleLock' }
  /* custom categories */
  | { type: 'category/add'; category: CustomCategoryDef }
  | { type: 'category/update'; categoryId: string; patch: Partial<CustomCategoryDef> }
  | { type: 'category/remove'; categoryId: string }
  | { type: 'category/reorder'; orderedIds: string[] }
  | { type: 'category/resetDefaults' }
  /* title designer — user templates live in the project */
  | { type: 'titleTemplate/add'; template: TitleTemplate }
  | { type: 'titleTemplate/remove'; templateId: string }
  | { type: 'titleTemplate/update'; templateId: string; patch: Partial<TitleTemplate> }
  | { type: 'project/replace'; project: ProjectState }

export function reducer(state: ProjectState, action: Action): ProjectState {
  switch (action.type) {
    /* ------------------------------------------------------------- inputs */
    case 'input/add':
      return withNewInput(state, createInput(action.kind, action.name, action.source))

    case 'input/addExisting':
      return withNewInput(state, action.input)

    case 'input/remove':
      return removeInputFromProject(state, action.inputId)

    case 'input/rename':
      return patchInput(state, action.inputId, { name: action.name })

    case 'input/patch': {
      const next = patchInput(state, action.inputId, action.patch)
      // Changing a source's device/file invalidates nothing else, but the
      // runtime must re-acquire; that is signalled by the input identity, which
      // the runtime watches via sourceUpdatedAt.
      return next
    }

    case 'input/togglePause':
      return mapInput(state, action.inputId, (input) => ({ ...input, paused: !input.paused }))

    case 'input/toggleLoop':
      return mapInput(state, action.inputId, (input) => ({ ...input, loop: !input.loop }))

    case 'input/toggleCollapse':
      return mapInput(state, action.inputId, (input) => ({
        ...input,
        collapsed: !input.collapsed
      }))

    case 'input/createVirtual': {
      const parent = state.inputs.find((i) => i.id === action.inputId)
      if (!parent) return state
      const virtualId = `virt_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`
      const virtualInput: InputDefinition = {
        ...parent,
        id: virtualId,
        name: `Virtual - ${parent.name}`,
        isVirtual: true,
        parentInputId: parent.id,
        createdAt: Date.now()
      }
      return {
        ...state,
        inputs: [...state.inputs, virtualInput]
      }
    }

    case 'inputs/pauseAll': {
      const anyPlaying = state.inputs.some(
        (i) => !i.paused && (i.kind === 'file' || i.kind === 'playlist' || i.kind === 'audio')
      )
      return {
        ...state,
        inputs: state.inputs.map((i) => {
          if (i.kind === 'file' || i.kind === 'playlist' || i.kind === 'audio') {
            return { ...i, paused: anyPlaying }
          }
          return i
        })
      }
    }

    case 'input/reorder': {
      if (
        action.fromIndex < 0 ||
        action.fromIndex >= state.inputs.length ||
        action.toIndex < 0 ||
        action.toIndex >= state.inputs.length
      ) {
        return state
      }
      const next = [...state.inputs]
      const [moved] = next.splice(action.fromIndex, 1)
      if (!moved) return state
      next.splice(action.toIndex, 0, moved)
      return { ...state, inputs: next }
    }

    case 'input/move': {
      const idx = state.inputs.findIndex((i) => i.id === action.inputId)
      if (idx < 0) return state
      const targetIdx = action.direction === 'left' ? idx - 1 : idx + 1
      if (targetIdx < 0 || targetIdx >= state.inputs.length) return state
      const next = [...state.inputs]
      const [moved] = next.splice(idx, 1)
      if (!moved) return state
      next.splice(targetIdx, 0, moved)
      return { ...state, inputs: next }
    }

    /* ------------------------------------------------------------- scenes */
    case 'scene/add': {
      const scene = createScene(action.name ?? `Scene ${state.scenes.length + 1}`)
      return { ...state, scenes: [...state.scenes, scene] }
    }

    case 'scene/remove':
      return removeSceneFromProject(state, action.sceneId).project

    case 'scene/rename':
      return {
        ...state,
        scenes: state.scenes.map((scene) =>
          scene.id === action.sceneId ? { ...scene, name: action.name } : scene
        )
      }

    /* ------------------------------------------------------------- layers */
    case 'layer/add':
      return mapScene(state, action.sceneId, (scene) =>
        addLayerToScene(scene, createLayer(action.inputId, action.overrides))
      )

    case 'layer/remove':
      return mapScene(state, action.sceneId, (scene) =>
        removeLayerFromScene(scene, action.layerId)
      )

    case 'layer/update':
      return mapScene(state, action.sceneId, (scene) =>
        updateLayerInScene(scene, action.layerId, action.patch)
      )

    case 'layer/updateForInput': {
      /**
       * Overlay channels keep their own geometry, so a position/scale/crop edit
       * has to land there too. Without this the controls look dead for an input
       * that only ever runs as an overlay: the patch found no scene layer, and
       * overlays were never touched.
       */
      const overlays = state.overlays.map((overlay) =>
        overlay.inputId === action.inputId
          ? { ...overlay, ...overlayPatchFromLayerPatch(action.patch) }
          : overlay
      )
      const runsAsOverlay = state.overlays.some((o) => o.inputId === action.inputId)

      let updatedCount = 0
      const nextScenes = state.scenes.map((scene) => {
        const hasLayer = scene.layers.some((l) => l.inputId === action.inputId)
        if (!hasLayer) return scene
        updatedCount++
        return {
          ...scene,
          layers: scene.layers.map((l) =>
            l.inputId === action.inputId
              ? {
                  ...l,
                  ...action.patch,
                  adjust: { ...l.adjust, ...(action.patch.adjust ?? {}) },
                  chromaKey: { ...l.chromaKey, ...(action.patch.chromaKey ?? {}) },
                  crop: { ...l.crop, ...(action.patch.crop ?? {}) },
                  rect: { ...l.rect, ...(action.patch.rect ?? {}) }
                }
              : l
          )
        }
      })
      if (updatedCount === 0) {
        // An input that is already on an overlay channel gains no scene layer:
        // the graphic is on air, and adding a layer would also make it part of
        // the switched scene, so the edit belongs to the overlay alone.
        if (runsAsOverlay) return { ...state, overlays }
        // Input has no layer in any scene yet: create one on preview scene
        const targetSceneId = state.switcher.previewSceneId ?? state.scenes[0]?.id
        if (targetSceneId) {
          return {
            ...state,
            overlays,
            scenes: state.scenes.map((scene) =>
              scene.id === targetSceneId
                ? {
                    ...scene,
                    layers: [...scene.layers, createLayer(action.inputId, action.patch)]
                  }
                : scene
            )
          }
        }
      }
      return { ...state, scenes: nextScenes, overlays }
    }

    case 'layer/raise':
      return mapScene(state, action.sceneId, (scene) => raiseLayerInScene(scene, action.layerId))

    case 'layer/lower':
      return mapScene(state, action.sceneId, (scene) => lowerLayerInScene(scene, action.layerId))

    /**
     * Put an input on the Preview scene, replacing whatever was there. Preview is
     * the "next shot" bus, so replacing rather than stacking matches intent.
     * Preserves custom position/crop/color grading configured for the input.
     */
    case 'layer/sendToPreview': {
      let previewSceneId = state.switcher.previewSceneId
      let nextSwitcher = state.switcher
      // If preview and program currently point to the same scene, separate them
      if (previewSceneId === state.switcher.programSceneId) {
        const other = state.scenes.find((s) => s.id !== previewSceneId)
        if (other) {
          previewSceneId = other.id
          nextSwitcher = { ...state.switcher, previewSceneId: other.id }
        }
      }
      const scene = state.scenes.find((s) => s.id === previewSceneId)
      if (!scene) return state
      const existing = findAnyLayerForInput(state, action.inputId)
      const overrides = existing
        ? {
            rect: { ...existing.rect },
            crop: { ...existing.crop },
            adjust: { ...existing.adjust },
            chromaKey: { ...existing.chromaKey },
            opacity: existing.opacity,
            blend: existing.blend,
            borderRadius: existing.borderRadius
          }
        : { rect: { ...FULL_FRAME } }

      const layers = [createLayer(action.inputId, overrides)]

      return {
        ...state,
        switcher: nextSwitcher,
        scenes: state.scenes.map((target) =>
          target.id === previewSceneId
            ? { ...target, layers }
            : target
        )
      }
    }

    /**
     * Put an input on Program, replacing whatever was on air.
     * Preserves custom position/crop/color grading configured for the input.
     */
    case 'layer/sendToProgram': {
      let programSceneId = state.switcher.programSceneId
      let nextSwitcher = state.switcher
      // If program and preview currently point to the same scene, separate them
      if (programSceneId === state.switcher.previewSceneId) {
        const other = state.scenes.find((s) => s.id !== programSceneId)
        if (other) {
          programSceneId = other.id
          nextSwitcher = { ...state.switcher, programSceneId: other.id }
        }
      }
      const scene = state.scenes.find((s) => s.id === programSceneId)
      if (!scene) return state
      const existing = findAnyLayerForInput(state, action.inputId)
      const overrides = existing
        ? {
            rect: { ...existing.rect },
            crop: { ...existing.crop },
            adjust: { ...existing.adjust },
            chromaKey: { ...existing.chromaKey },
            opacity: existing.opacity,
            blend: existing.blend,
            borderRadius: existing.borderRadius
          }
        : { rect: { ...FULL_FRAME } }

      const layers = [createLayer(action.inputId, overrides)]

      const nextState = {
        ...state,
        switcher: nextSwitcher,
        scenes: state.scenes.map((target) =>
          target.id === programSceneId
            ? { ...target, layers }
            : target
        )
      }
      // Audio-device inputs are live sources: placing one on Program should
      // immediately feed the Master bus. File/video inputs keep their
      // operator-controlled mute/AFV state so taking a picture never silently
      // changes an existing mix.
      const selectedInput = state.inputs.find((input) => input.id === action.inputId)
      if (selectedInput?.kind === 'audio' && !nextState.audio.channels.some((channel) => channel.inputId === action.inputId)) {
        return applyAfvRouting({
          ...nextState,
          audio: addChannel(nextState.audio, {
            ...createChannel(action.inputId),
            afv: true,
            afvMuted: false,
            muted: false
          })
        }, programSceneId)
      }
      return applyAfvRouting(nextState, programSceneId)
    }

    /* ----------------------------------------------------------- switching */
    case 'bus/preview':
      return { ...state, switcher: setPreviewBus(state.switcher, action.sceneId) }

    case 'bus/program': {
      const nextSwitcher = setProgramBus(state.switcher, action.sceneId)
      const nextState = { ...state, switcher: nextSwitcher }
      return applyAfvRouting(nextState, nextSwitcher.programSceneId)
    }

    case 'bus/cut': {
      if (state.switcher.transition) return state
      const { previewSceneId, programSceneId } = state.switcher
      if (previewSceneId && programSceneId && previewSceneId !== programSceneId) {
        const nextState = {
          ...state,
          switcher: {
            ...state.switcher,
            programSceneId: previewSceneId,
            previewSceneId: programSceneId
          }
        }
        return applyAfvRouting(nextState, previewSceneId)
      }
      const cut = cutBus(state.switcher)
      const nextState = { ...state, switcher: cut }
      return applyAfvRouting(nextState, cut.programSceneId)
    }

    case 'bus/auto':
      return {
        ...state,
        switcher: beginTransition(state.switcher, state.transition, { now: action.now })
      }

    case 'bus/tick': {
      const nextSwitcher = tickBus(state.switcher, action.now)
      if (nextSwitcher === state.switcher) return state
      return settleCompletedTake(
        state,
        nextSwitcher,
        Boolean(state.switcher.transition) && !nextSwitcher.transition
      )
    }

    case 'bus/manual': {
      const switcher = setManualProgress(
        state.switcher,
        state.transition,
        action.progress,
        action.now
      )
      if (switcher === state.switcher) return state
      return settleCompletedTake(
        state,
        switcher,
        Boolean(state.switcher.transition) && !switcher.transition
      )
    }

    case 'bus/swap':
      return { ...state, switcher: swapPreviewProgram(state.switcher) }

    case 'bus/ftb':
      return { ...state, switcher: toggleFtb(state.switcher) }

    case 'transition/setKind':
      return { ...state, transition: { ...state.transition, kind: action.kind } }

    case 'transition/setDuration':
      return {
        ...state,
        transition: { ...state.transition, durationMs: Math.max(0, action.durationMs) }
      }

    case 'transition/setDirection':
      return { ...state, transition: { ...state.transition, direction: action.direction } }

    /* ----------------------------------------------------------- overlays */
    /**
     * Assign or unassign an overlay channel to an input from an input card.
     * Clicking a channel button on an input card assigns that channel to the input.
     * It does not immediately go on air until activated from the center column (or shortcut).
     * If already assigned to this input, it unassigns it and takes it off air.
     */
    case 'overlay/assign': {
      const nextState: ProjectState = {
        ...state,
        overlays: state.overlays.map((overlay) => {
          if (overlay.channel !== action.channel) return overlay
          if (overlay.inputId === action.inputId) {
            return { ...overlay, inputId: null, active: false }
          }
          return { ...overlay, inputId: action.inputId, active: false }
        })
      }
      return applyAfvRouting(nextState, nextState.switcher.programSceneId)
    }

    /**
     * Take an assigned overlay channel ON AIR or OFF AIR on Program output.
     * If no input is assigned yet, uses fallbackInputId (e.g. preview or program)
     * to assign it and take it directly on air.
     */
    case 'overlay/toggleOnAir': {
      const nextState: ProjectState = {
        ...state,
        overlays: state.overlays.map((overlay) => {
          if (overlay.channel !== action.channel) return overlay
          if (overlay.inputId) {
            return { ...overlay, active: !overlay.active }
          }
          if (action.fallbackInputId) {
            return { ...overlay, inputId: action.fallbackInputId, active: true }
          }
          return overlay
        })
      }
      return applyAfvRouting(nextState, nextState.switcher.programSceneId)
    }

    /**
     * Send an input to an overlay channel, or clear it if that input is already
     * on it. Toggle that sets active to true when on air.
     */
    case 'overlay/toggle': {
      const nextState: ProjectState = {
        ...state,
        overlays: state.overlays.map((overlay) => {
          if (overlay.channel !== action.channel) return overlay
          const isCurrentActive = overlay.inputId === action.inputId && Boolean(overlay.active)
          return {
            ...overlay,
            inputId: isCurrentActive ? null : action.inputId,
            active: !isCurrentActive
          }
        })
      }
      return applyAfvRouting(nextState, nextState.switcher.programSceneId)
    }

    case 'overlay/clear': {
      const nextState: ProjectState = {
        ...state,
        overlays: state.overlays.map((overlay) =>
          overlay.channel === action.channel ? { ...overlay, inputId: null, active: false } : overlay
        )
      }
      return applyAfvRouting(nextState, nextState.switcher.programSceneId)
    }

    case 'overlay/allOff': {
      const nextState: ProjectState = {
        ...state,
        overlays: state.overlays.map((overlay) => ({ ...overlay, active: false }))
      }
      return applyAfvRouting(nextState, nextState.switcher.programSceneId)
    }

    case 'overlay/allOn': {
      const nextState: ProjectState = {
        ...state,
        overlays: state.overlays.map((overlay) => ({
          ...overlay,
          active: Boolean(overlay.inputId)
        }))
      }
      return applyAfvRouting(nextState, nextState.switcher.programSceneId)
    }

    case 'overlay/setInput': {
      const nextState: ProjectState = {
        ...state,
        overlays: state.overlays.map((overlay) =>
          overlay.channel === action.channel
            ? {
                ...overlay,
                inputId: action.inputId,
                active: action.inputId ? (overlay.active ?? false) : false
              }
            : overlay
        )
      }
      return applyAfvRouting(nextState, nextState.switcher.programSceneId)
    }

    case 'overlay/setRect':
      return {
        ...state,
        overlays: state.overlays.map((overlay) =>
          overlay.channel === action.channel ? { ...overlay, rect: action.rect } : overlay
        )
      }

    case 'overlay/setOpacity': {
      const nextState: ProjectState = {
        ...state,
        overlays: state.overlays.map((overlay) =>
          overlay.channel === action.channel ? { ...overlay, opacity: action.opacity } : overlay
        )
      }
      return applyAfvRouting(nextState, nextState.switcher.programSceneId)
    }

    case 'overlay/setSettings': {
      const nextState: ProjectState = {
        ...state,
        overlays: state.overlays.map((overlay) =>
          overlay.channel === action.channel ? { ...overlay, ...action.patch } : overlay
        )
      }
      return applyAfvRouting(nextState, nextState.switcher.programSceneId)
    }

    case 'overlay/setTransition':
      return {
        ...state,
        overlays: state.overlays.map((overlay) => {
          if (overlay.channel !== action.channel) return overlay
          return {
            ...overlay,
            ...(action.effect ? { effect: action.effect } : {}),
            ...(action.durationMs !== undefined ? { durationMs: action.durationMs } : {}),
            ...(action.autoOffSeconds !== undefined ? { autoOffSeconds: action.autoOffSeconds } : {})
          }
        })
      }

    /* -------------------------------------------------------------- audio */
    case 'audio/setGain':
      return {
        ...state,
        audio: updateChannel(state.audio, action.inputId, { gain: action.gain })
      }

    case 'audio/toggleMute': {
      const channel = state.audio.channels.find((c) => c.inputId === action.inputId)
      return {
        ...state,
        audio: updateChannel(state.audio, action.inputId, { muted: !channel?.muted })
      }
    }

    case 'audio/toggleSolo': {
      const channel = state.audio.channels.find((c) => c.inputId === action.inputId)
      return {
        ...state,
        audio: updateChannel(state.audio, action.inputId, { solo: !channel?.solo })
      }
    }

    case 'audio/toggleAfv': {
      const channel = state.audio.channels.find((c) => c.inputId === action.inputId)
      const nextAfv = !channel?.afv
      const nextState = {
        ...state,
        audio: updateChannel(state.audio, action.inputId, { afv: nextAfv })
      }
      return applyAfvRouting(nextState, nextState.switcher.programSceneId)
    }

    case 'audio/addChannel': {
      if (state.audio.channels.some((c) => c.inputId === action.inputId)) return state
      const nextState: ProjectState = {
        ...state,
        audio: addChannel(state.audio, {
          ...createChannel(action.inputId),
          afvMuted: false,
          afv: false
        })
      }
      return applyAfvRouting(nextState, nextState.switcher.programSceneId)
    }

    case 'audio/removeChannel': {
      const nextChannels = state.audio.channels.filter((c) => c.inputId !== action.inputId)
      return {
        ...state,
        audio: { ...state.audio, channels: nextChannels }
      }
    }

    case 'audio/setPan':
      return {
        ...state,
        audio: updateChannel(state.audio, action.inputId, {
          pan: Math.max(-1, Math.min(1, action.pan))
        })
      }

    case 'audio/setBus': {
      const buses = [action.bus]
      return {
        ...state,
        audio: updateChannel(state.audio, action.inputId, { bus: action.bus, buses })
      }
    }

    case 'audio/toggleBus':
      return {
        ...state,
        audio: toggleChannelBus(state.audio, action.inputId, action.bus)
      }

    case 'audio/setBuses':
      return {
        ...state,
        audio: setChannelBuses(state.audio, action.inputId, action.buses)
      }

    case 'audio/setDelay':
      return {
        ...state,
        audio: updateChannel(state.audio, action.inputId, { delayMs: Math.max(0, action.delayMs) })
      }

    case 'audio/setEq':
      return {
        ...state,
        audio: updateChannel(state.audio, action.inputId, { eq: action.eq })
      }

    case 'audio/setCompressor':
      return {
        ...state,
        audio: updateChannel(state.audio, action.inputId, { compressor: action.compressor })
      }

    case 'audio/setNoiseGate':
      return {
        ...state,
        audio: updateChannel(state.audio, action.inputId, { noiseGate: action.noiseGate })
      }

    case 'audio/togglePlugin': {
      const channel = state.audio.channels.find((c) => c.inputId === action.inputId)
      const plugins = channel?.plugins ?? []
      return {
        ...state,
        audio: updateChannel(state.audio, action.inputId, {
          plugins: plugins.map((plugin) => plugin.id === action.pluginId ? { ...plugin, enabled: !plugin.enabled } : plugin)
        })
      }
    }

    case 'audio/addPlugin': {
      const channel = state.audio.channels.find((c) => c.inputId === action.inputId)
      const plugins = channel?.plugins ?? []
      if (plugins.some((plugin) => plugin.id === action.plugin.id)) return state
      return { ...state, audio: updateChannel(state.audio, action.inputId, { plugins: [...plugins, action.plugin] }) }
    }

    case 'audio/masterGain':
      return {
        ...state,
        audio: {
          ...state.audio,
          masterGain: Math.max(0, action.gain)
        }
      }

    case 'audio/masterMute':
      return {
        ...state,
        audio: {
          ...state.audio,
          masterMuted: !state.audio.masterMuted
        }
      }

    /* ----------------------------------------------------------- playlist */
    case 'playlist/next': {
      const input = state.inputs.find((i) => i.id === action.inputId)
      const items = input?.source.playlistItems ?? []
      if (items.length <= 1) return state
      const currentIndex = input?.source.playlistIndex ?? 0
      const nextIndex = (currentIndex + 1) % items.length
      return patchInput(state, action.inputId, {
        source: { ...input?.source, playlistIndex: nextIndex }
      })
    }

    case 'playlist/prev': {
      const input = state.inputs.find((i) => i.id === action.inputId)
      const items = input?.source.playlistItems ?? []
      if (items.length <= 1) return state
      const currentIndex = input?.source.playlistIndex ?? 0
      const prevIndex = (currentIndex - 1 + items.length) % items.length
      return patchInput(state, action.inputId, {
        source: { ...input?.source, playlistIndex: prevIndex }
      })
    }

    case 'playlist/setIndex': {
      const input = state.inputs.find((i) => i.id === action.inputId)
      return patchInput(state, action.inputId, {
        source: { ...input?.source, playlistIndex: action.index }
      })
    }

    case 'playlist/addItem': {
      const input = state.inputs.find((i) => i.id === action.inputId)
      const items = [...(input?.source.playlistItems ?? []), action.item]
      return patchInput(state, action.inputId, {
        source: { ...input?.source, playlistItems: items }
      })
    }

    case 'playlist/removeItem': {
      const input = state.inputs.find((i) => i.id === action.inputId)
      const items = (input?.source.playlistItems ?? []).filter((it) => it.id !== action.itemId)
      const curIdx = input?.source.playlistIndex ?? 0
      const newIdx = Math.max(0, Math.min(items.length - 1, curIdx))
      return patchInput(state, action.inputId, {
        source: { ...input?.source, playlistItems: items, playlistIndex: newIdx }
      })
    }

    case 'playlist/toggleAutoAdvance': {
      const input = state.inputs.find((i) => i.id === action.inputId)
      return patchInput(state, action.inputId, {
        source: {
          ...input?.source,
          playlistAutoAdvance: !(input?.source.playlistAutoAdvance ?? true)
        }
      })
    }

    /* --------------------------------------------------------- title data */
    case 'title/setData': {
      const input = state.inputs.find((i) => i.id === action.inputId)
      return patchInput(state, action.inputId, {
        source: { ...input?.source, titleData: action.data }
      })
    }

    case 'title/nextDataRow': {
      const input = state.inputs.find((i) => i.id === action.inputId)
      const titleData = input?.source.titleData
      if (!titleData || titleData.rows.length <= 1) return state
      const nextRow = (titleData.rowIndex + 1) % titleData.rows.length
      return patchInput(state, action.inputId, {
        source: { ...input?.source, titleData: { ...titleData, rowIndex: nextRow } }
      })
    }

    case 'title/prevDataRow': {
      const input = state.inputs.find((i) => i.id === action.inputId)
      const titleData = input?.source.titleData
      if (!titleData || titleData.rows.length <= 1) return state
      const prevRow = (titleData.rowIndex - 1 + titleData.rows.length) % titleData.rows.length
      return patchInput(state, action.inputId, {
        source: { ...input?.source, titleData: { ...titleData, rowIndex: prevRow } }
      })
    }

    case 'title/setDataRow': {
      const input = state.inputs.find((i) => i.id === action.inputId)
      const titleData = input?.source.titleData
      if (!titleData) return state
      return patchInput(state, action.inputId, {
        source: { ...input?.source, titleData: { ...titleData, rowIndex: action.rowIndex } }
      })
    }

    /* --------------------------------------------------------- song slides */
    case 'song/nextSlide': {
      const input = state.inputs.find((i) => i.id === action.inputId)
      const song = input?.source.song
      if (!song || !song.lyrics || song.lyrics.length <= 1) return state
      const nextSlide = ((song.activeSlideIndex ?? 0) + 1) % song.lyrics.length
      const slideText = song.lyrics[nextSlide] ?? ''
      return patchInput(state, action.inputId, {
        source: {
          ...input?.source,
          song: { ...song, activeSlideIndex: nextSlide },
          title: input?.source.title ? { ...input.source.title, text: slideText } : undefined,
          titleBindings: input?.source.titleBindings ? { ...input.source.titleBindings, text: slideText } : undefined
        }
      })
    }

    case 'song/prevSlide': {
      const input = state.inputs.find((i) => i.id === action.inputId)
      const song = input?.source.song
      if (!song || !song.lyrics || song.lyrics.length <= 1) return state
      const prevSlide = ((song.activeSlideIndex ?? 0) - 1 + song.lyrics.length) % song.lyrics.length
      const slideText = song.lyrics[prevSlide] ?? ''
      return patchInput(state, action.inputId, {
        source: {
          ...input?.source,
          song: { ...song, activeSlideIndex: prevSlide },
          title: input?.source.title ? { ...input.source.title, text: slideText } : undefined,
          titleBindings: input?.source.titleBindings ? { ...input.source.titleBindings, text: slideText } : undefined
        }
      })
    }

    case 'song/setSlide': {
      const input = state.inputs.find((i) => i.id === action.inputId)
      const song = input?.source.song
      if (!song || !song.lyrics) return state
      const safeIndex = Math.max(0, Math.min(song.lyrics.length - 1, action.slideIndex))
      const slideText = song.lyrics[safeIndex] ?? ''
      return patchInput(state, action.inputId, {
        source: {
          ...input?.source,
          song: { ...song, activeSlideIndex: safeIndex },
          title: input?.source.title ? { ...input.source.title, text: slideText } : undefined,
          titleBindings: input?.source.titleBindings ? { ...input.source.titleBindings, text: slideText } : undefined
        }
      })
    }

    /* --------------------------------------------------- scripture navigation */
    case 'scripture/nextVerse': {
      const input = state.inputs.find((i) => i.id === action.inputId)
      const scripture = input?.source.scripture
      if (!scripture || !scripture.book) return state
      const next = getAdjacentVerse(scripture.book, scripture.chapter ?? 1, scripture.verse ?? 1, 'next')
      const translation = scripture.translation ?? 'KJV'
      const verseText = getVerseText(next.book, next.chapter, next.verse, translation) ?? ''
      const reference = `${next.book} ${next.chapter}:${next.verse}`
      const subtext = `${reference} [${translation}]`
      return patchInput(state, action.inputId, {
        name: `Bible — ${reference} (${translation})`,
        source: {
          ...input?.source,
          scripture: {
            ...scripture,
            book: next.book,
            chapter: next.chapter,
            verse: next.verse,
            reference,
            verseText
          },
          title: input?.source.title
            ? { ...input.source.title, text: verseText, subtext }
            : undefined,
          titleBindings: input?.source.titleBindings
            ? { ...input.source.titleBindings, text: verseText, subtext }
            : undefined
        }
      })
    }

    case 'scripture/prevVerse': {
      const input = state.inputs.find((i) => i.id === action.inputId)
      const scripture = input?.source.scripture
      if (!scripture || !scripture.book) return state
      const prev = getAdjacentVerse(scripture.book, scripture.chapter ?? 1, scripture.verse ?? 1, 'prev')
      const translation = scripture.translation ?? 'KJV'
      const verseText = getVerseText(prev.book, prev.chapter, prev.verse, translation) ?? ''
      const reference = `${prev.book} ${prev.chapter}:${prev.verse}`
      const subtext = `${reference} [${translation}]`
      return patchInput(state, action.inputId, {
        name: `Bible — ${reference} (${translation})`,
        source: {
          ...input?.source,
          scripture: {
            ...scripture,
            book: prev.book,
            chapter: prev.chapter,
            verse: prev.verse,
            reference,
            verseText
          },
          title: input?.source.title
            ? { ...input.source.title, text: verseText, subtext }
            : undefined,
          titleBindings: input?.source.titleBindings
            ? { ...input.source.titleBindings, text: verseText, subtext }
            : undefined
        }
      })
    }

    case 'scripture/nextChapter': {
      const input = state.inputs.find((i) => i.id === action.inputId)
      const scripture = input?.source.scripture
      if (!scripture || !scripture.book) return state
      const next = getAdjacentVerse(scripture.book, scripture.chapter ?? 1, scripture.verse ?? 1, 'nextChapter')
      const translation = scripture.translation ?? 'KJV'
      const verseText = getVerseText(next.book, next.chapter, next.verse, translation) ?? ''
      const reference = `${next.book} ${next.chapter}:${next.verse}`
      const subtext = `${reference} [${translation}]`
      return patchInput(state, action.inputId, {
        name: `Bible — ${reference} (${translation})`,
        source: {
          ...input?.source,
          scripture: {
            ...scripture,
            book: next.book,
            chapter: next.chapter,
            verse: next.verse,
            reference,
            verseText
          },
          title: input?.source.title
            ? { ...input.source.title, text: verseText, subtext }
            : undefined,
          titleBindings: input?.source.titleBindings
            ? { ...input.source.titleBindings, text: verseText, subtext }
            : undefined
        }
      })
    }

    case 'scripture/prevChapter': {
      const input = state.inputs.find((i) => i.id === action.inputId)
      const scripture = input?.source.scripture
      if (!scripture || !scripture.book) return state
      const prev = getAdjacentVerse(scripture.book, scripture.chapter ?? 1, scripture.verse ?? 1, 'prevChapter')
      const translation = scripture.translation ?? 'KJV'
      const verseText = getVerseText(prev.book, prev.chapter, prev.verse, translation) ?? ''
      const reference = `${prev.book} ${prev.chapter}:${prev.verse}`
      const subtext = `${reference} [${translation}]`
      return patchInput(state, action.inputId, {
        name: `Bible — ${reference} (${translation})`,
        source: {
          ...input?.source,
          scripture: {
            ...scripture,
            book: prev.book,
            chapter: prev.chapter,
            verse: prev.verse,
            reference,
            verseText
          },
          title: input?.source.title
            ? { ...input.source.title, text: verseText, subtext }
            : undefined,
          titleBindings: input?.source.titleBindings
            ? { ...input.source.titleBindings, text: verseText, subtext }
            : undefined
        }
      })
    }

    case 'scripture/setVerse': {
      const input = state.inputs.find((i) => i.id === action.inputId)
      const scripture = input?.source.scripture
      const book = action.book ?? scripture?.book ?? 'John'
      const chapter = action.chapter
      const verse = action.verse
      const translation = action.translation ?? scripture?.translation ?? 'KJV'
      const verseText = getVerseText(book, chapter, verse, translation) ?? ''
      const reference = `${book} ${chapter}:${verse}`
      const subtext = `${reference} [${translation}]`
      return patchInput(state, action.inputId, {
        name: `Bible — ${reference} (${translation})`,
        source: {
          ...input?.source,
          scripture: {
            ...scripture,
            book,
            chapter,
            verse,
            translation,
            reference,
            verseText
          },
          title: input?.source.title
            ? { ...input.source.title, text: verseText, subtext }
            : undefined,
          titleBindings: input?.source.titleBindings
            ? { ...input.source.titleBindings, text: verseText, subtext }
            : undefined
        }
      })
    }

    case 'scripture/refreshAll': {
      let changed = false
      const newInputs = state.inputs.map((input) => {
        const sc = input.source.scripture
        if (!sc || !sc.book) return input
        const tr = sc.translation ?? 'NIV'
        const isFallback = !sc.verseText || sc.verseText.includes('The LORD bless thee')
        const matchesTranslation = !action.translation || action.translation.toUpperCase() === tr.toUpperCase()
        if (isFallback || matchesTranslation) {
          const freshText = getVerseText(sc.book, sc.chapter ?? 1, sc.verse ?? 1, tr)
          if (freshText && freshText !== sc.verseText && !freshText.includes('The LORD bless thee')) {
            changed = true
            const ref = `${sc.book} ${sc.chapter ?? 1}:${sc.verse ?? 1}`
            const subtext = `${ref} [${tr}]`
            return {
              ...input,
              name: `Bible — ${ref} (${tr})`,
              source: {
                ...input.source,
                scripture: {
                  ...sc,
                  verseText: freshText
                },
                title: input.source.title
                  ? { ...input.source.title, text: freshText, subtext }
                  : undefined,
                titleBindings: input.source.titleBindings
                  ? { ...input.source.titleBindings, text: freshText, subtext }
                  : undefined
              }
            }
          }
        }
        return input
      })
      return changed ? { ...state, inputs: newInputs } : state
    }

    /* -------------------------------------------------------- virtual ptz */
    case 'input/setPtz': {
      const input = state.inputs.find((i) => i.id === action.inputId)
      return patchInput(state, action.inputId, {
        source: { ...input?.source, ptz: action.ptz }
      })
    }

    /* -------------------------------------------------- multiview layout */
    case 'scene/applyMultiView': {
      const scene = state.scenes.find((s) => s.id === action.sceneId)
      if (!scene) return state
      const ids = action.inputIds
      const rects = getMultiViewPreset(
        action.template,
        action.rows ?? 2,
        action.cols ?? 2,
        action.gap ?? 0.015,
        action.margin ?? 0.02
      )
      const newLayers: Layer[] = []
      rects.forEach((rect, idx) => {
        const inputId = ids[idx] ?? state.inputs[idx % Math.max(1, state.inputs.length)]?.id
        if (inputId) {
          const l = createLayer(inputId, { rect: { ...rect } })
          l.borderRadius = 8
          newLayers.push(l)
        }
      })
      if (newLayers.length === 0 && state.inputs[0]?.id) {
        newLayers.push(createLayer(state.inputs[0].id))
      }

      return {
        ...state,
        scenes: state.scenes.map((s) => (s.id === action.sceneId ? { ...s, layers: newLayers } : s))
      }
    }

    case 'multiview/update': {
      const input = state.inputs.find((i) => i.id === action.inputId)
      if (!input) return state
      const nextInput: InputDefinition = {
        ...input,
        source: {
          ...input.source,
          multiview: action.config
        }
      }
      const nextInputs = state.inputs.map((i) => (i.id === action.inputId ? nextInput : i))
      const nextState = { ...state, inputs: nextInputs }
      return applyAfvRouting(nextState, nextState.switcher.programSceneId)
    }

    case 'multiview/setLayer': {
      const input = state.inputs.find((i) => i.id === action.inputId)
      if (!input) return state
      const currentMv = input.source.multiview ?? { enabled: true, layers: [] }
      const existingLayers = [...currentMv.layers]
      const layerIdx = existingLayers.findIndex((l) => l.index === action.layerIndex)
      if (layerIdx >= 0) {
        existingLayers[layerIdx] = { ...existingLayers[layerIdx]!, ...action.patch }
      } else {
        existingLayers.push({
          id: `mv-${action.inputId}-${action.layerIndex}`,
          index: action.layerIndex,
          enabled: true,
          inputId: null,
          rect: { x: 0, y: 0, width: 1, height: 1 },
          crop: { top: 0, right: 0, bottom: 0, left: 0 },
          opacity: 1,
          ...action.patch
        })
      }
      const updatedConfig: MultiViewConfig = {
        ...currentMv,
        enabled: true,
        layers: existingLayers
      }
      return reducer(state, {
        type: 'multiview/update',
        inputId: action.inputId,
        config: updatedConfig
      })
    }

    /* ------------------------------------------------ scene & input triggers */
    case 'trigger/add': {
      const input = state.inputs.find((i) => i.id === action.inputId)
      if (!input) return state
      const existing = input.triggers ?? input.source.triggers ?? []
      const nextTriggers = [...existing, action.trigger]
      return {
        ...state,
        inputs: state.inputs.map((i) =>
          i.id === action.inputId
            ? { ...i, triggers: nextTriggers, source: { ...i.source, triggers: nextTriggers } }
            : i
        )
      }
    }

    case 'trigger/remove': {
      const input = state.inputs.find((i) => i.id === action.inputId)
      if (!input) return state
      const existing = input.triggers ?? input.source.triggers ?? []
      const nextTriggers = existing.filter((t) => t.id !== action.triggerId)
      return {
        ...state,
        inputs: state.inputs.map((i) =>
          i.id === action.inputId
            ? { ...i, triggers: nextTriggers, source: { ...i.source, triggers: nextTriggers } }
            : i
        )
      }
    }

    case 'trigger/update': {
      const input = state.inputs.find((i) => i.id === action.inputId)
      if (!input) return state
      const existing = input.triggers ?? input.source.triggers ?? []
      const nextTriggers = existing.map((t) => (t.id === action.triggerId ? { ...t, ...action.patch } : t))
      return {
        ...state,
        inputs: state.inputs.map((i) =>
          i.id === action.inputId
            ? { ...i, triggers: nextTriggers, source: { ...i.source, triggers: nextTriggers } }
            : i
        )
      }
    }

    case 'trigger/toggle': {
      const input = state.inputs.find((i) => i.id === action.inputId)
      if (!input) return state
      const existing = input.triggers ?? input.source.triggers ?? []
      const nextTriggers = existing.map((t) => (t.id === action.triggerId ? { ...t, enabled: !t.enabled } : t))
      return {
        ...state,
        inputs: state.inputs.map((i) =>
          i.id === action.inputId
            ? { ...i, triggers: nextTriggers, source: { ...i.source, triggers: nextTriggers } }
            : i
        )
      }
    }

    /* ------------------------------------------------------------- output */
    case 'output/set':
      return { ...state, output: { ...state.output, ...action.settings } }

    case 'stream/set':
      return { ...state, stream: { ...state.stream, ...action.settings } }

    case 'stream/channelSet': {
      const currentChannels = state.streams ?? defaultStreamChannels(state.stream)
      const channels = currentChannels.map((ch) =>
        ch.id === action.channelId ? { ...ch, ...action.patch } : ch
      )
      const ch1 = channels.find((c) => c.id === 1)
      const nextStream: StreamSettings = ch1
        ? {
            ...state.stream,
            url: ch1.url,
            streamKey: ch1.streamKey,
            videoBitrate: ch1.videoBitrate,
            audioBitrate: ch1.audioBitrate,
            encoderPreset: ch1.encoderPreset,
            videoCodec: ch1.videoCodec,
            width: ch1.width,
            height: ch1.height,
            fps: ch1.fps,
            keyframeIntervalSec: ch1.keyframeIntervalSec,
            audioCodec: ch1.audioCodec,
            audioSampleRate: ch1.audioSampleRate,
            useHardwareEncoder: ch1.useHardwareEncoder ?? state.stream.useHardwareEncoder,
            overlayMode:
              action.channelId === 1 && action.patch.overlayMode
                ? action.patch.overlayMode
                : state.stream.overlayMode
          }
        : state.stream
      return { ...state, streams: channels, stream: nextStream }
    }

    case 'stream/channelsReplace': {
      const ch1 = action.channels.find((c) => c.id === 1)
      return {
        ...state,
        streams: action.channels,
        stream: ch1
          ? {
              ...state.stream,
              url: ch1.url,
              streamKey: ch1.streamKey,
              videoBitrate: ch1.videoBitrate,
              audioBitrate: ch1.audioBitrate,
              encoderPreset: ch1.encoderPreset,
              videoCodec: ch1.videoCodec,
              width: ch1.width,
              height: ch1.height,
              fps: ch1.fps,
              keyframeIntervalSec: ch1.keyframeIntervalSec,
              audioCodec: ch1.audioCodec,
              audioSampleRate: ch1.audioSampleRate,
              useHardwareEncoder: ch1.useHardwareEncoder ?? state.stream.useHardwareEncoder
            }
          : state.stream
      }
    }

    case 'stream/profileSave': {
      const profiles = (state.streamProfiles ?? []).filter((p) => p.name !== action.profile.name)
      return {
        ...state,
        streamProfiles: [
          ...profiles,
          { name: action.profile.name, channels: action.profile.channels.map((c) => ({ ...c })) }
        ]
      }
    }

    case 'stream/profileDelete':
      return {
        ...state,
        streamProfiles: (state.streamProfiles ?? []).filter((p) => p.name !== action.name)
      }

    case 'record/set': {
      if (action.channel === 2) {
        const current2 = state.record2 ?? { ...state.record }
        return { ...state, record2: { ...current2, ...action.settings } }
      }
      return { ...state, record: { ...state.record, ...action.settings } }
    }

    case 'fullscreen/set': {
      const currentFs = state.fullscreen ?? { enabled: false, displayId: null, source: 'program' }
      return { ...state, fullscreen: { ...currentFs, ...action.settings } }
    }

    /* ---------------------------------------------------------- interface */
    case 'ui/toggleSafeAreas':
      return { ...state, safeAreas: !state.safeAreas }

    case 'ui/toggleLock':
      return { ...state, locked: !state.locked }

    case 'category/add': {
      const existing = resolveCategories(state.customCategories)
      if (existing.some((c) => c.id === action.category.id)) return state
      return { ...state, customCategories: [...existing, action.category] }
    }

    case 'category/update': {
      const existing = resolveCategories(state.customCategories)
      return {
        ...state,
        customCategories: existing.map((c) =>
          c.id === action.categoryId ? { ...c, ...action.patch, id: c.id } : c
        )
      }
    }

    case 'category/remove': {
      const existing = resolveCategories(state.customCategories)
      return { ...state, customCategories: existing.filter((c) => c.id !== action.categoryId) }
    }

    case 'category/reorder': {
      const existing = resolveCategories(state.customCategories)
      const byId = new Map(existing.map((c) => [c.id, c]))
      const next = action.orderedIds
        .map((id) => byId.get(id))
        .filter((c): c is CustomCategoryDef => Boolean(c))
      // Preserve any categories the caller did not include so a partial
      // reorder does not silently delete.
      for (const c of existing) {
        if (!action.orderedIds.includes(c.id)) next.push(c)
      }
      return { ...state, customCategories: next }
    }

    case 'category/resetDefaults': {
      return { ...state, customCategories: DEFAULT_CATEGORIES.map((c) => ({ ...c })) }
    }

    case 'titleTemplate/add': {
      const existing = state.customTitleTemplates ?? []
      if (existing.some((t) => t.id === action.template.id)) return state
      return {
        ...state,
        customTitleTemplates: [...existing, { ...action.template, isPreset: false }]
      }
    }

    case 'titleTemplate/remove': {
      const existing = state.customTitleTemplates ?? []
      return {
        ...state,
        customTitleTemplates: existing.filter((t) => t.id !== action.templateId)
      }
    }

    case 'titleTemplate/update': {
      const existing = state.customTitleTemplates ?? []
      return {
        ...state,
        customTitleTemplates: existing.map((t) =>
          t.id === action.templateId
            ? { ...t, ...action.patch, id: t.id, modifiedAt: Date.now() }
            : t
        )
      }
    }

    case 'project/replace':
      // AFV holds from the moment a project loads: whatever is already on air is
      // audible, everything else stays silent.
      return applyAfvRouting(action.project, action.project.switcher.programSceneId)

    default:
      return state
  }
}

/* ------------------------------------------------------------------ helpers */

function withNewInput(state: ProjectState, input: InputDefinition): ProjectState {
  const withInput: ProjectState = { ...state, inputs: [...state.inputs, input] }
  // Every input gets an audio channel up front, so the mixer never shows a
  // channel appearing later when the stream opens.
  const canHaveAudio =
    input.kind === 'camera' ||
    input.kind === 'file' ||
    input.kind === 'audio' ||
    input.kind === 'screen' ||
    input.kind === 'playlist' ||
    input.kind === 'stream' ||
    input.kind === 'browser' ||
    input.kind === 'ndi' ||
    input.kind === 'call' ||
    input.kind === 'videodelay'
  const audio =
    canHaveAudio
      ? addChannel(withInput.audio, {
          ...createChannel(input.id),
          // A new input starts silent, and stays silent while it sits on Preview:
          // nothing is heard until the operator actually puts it on air. AFV then
          // follows the Program bus, so a take — cut or transition — brings the
          // audio with the picture. The silence is AFV's own flag rather than the
          // manual mute, so the operator's M stays an override on top of it.
          afvMuted: true,
          afv: true
        })
      : withInput.audio
  return { ...withInput, audio }
}

function patchInput(
  state: ProjectState,
  inputId: InputId,
  patch: Partial<InputDefinition>
): ProjectState {
  return {
    ...state,
    inputs: state.inputs.map((input) =>
      input.id === inputId ? { ...input, ...patch, source: { ...input.source, ...patch.source } } : input
    )
  }
}

function mapInput(
  state: ProjectState,
  inputId: InputId,
  fn: (input: InputDefinition) => InputDefinition
): ProjectState {
  return {
    ...state,
    inputs: state.inputs.map((input) => (input.id === inputId ? fn(input) : input))
  }
}

function mapScene(
  state: ProjectState,
  sceneId: SceneId,
  fn: (scene: ProjectState['scenes'][number]) => ProjectState['scenes'][number]
): ProjectState {
  return {
    ...state,
    scenes: state.scenes.map((scene) => (scene.id === sceneId ? fn(scene) : scene))
  }
}

/* ------------------------------------------------- derived (used by the UI) */

/** Scenes that currently contribute to the output, in draw order. */
export function programScenes(state: ProjectState): ProjectState['scenes'] {
  const active = state.switcher.transition
  if (active) {
    const from = state.scenes.find((s) => s.id === active.fromSceneId)
    const to = state.scenes.find((s) => s.id === active.toSceneId)
    return [from, to].filter((s): s is ProjectState['scenes'][number] => Boolean(s))
  }
  const scene = state.scenes.find((s) => s.id === state.switcher.programSceneId)
  return scene ? [scene] : []
}

export function previewScene(state: ProjectState): ProjectState['scenes'][number] | undefined {
  return state.scenes.find((s) => s.id === state.switcher.previewSceneId)
}

export function findInput(
  state: ProjectState,
  inputId: InputId | null | undefined
): InputDefinition | undefined {
  if (!inputId) return undefined
  return state.inputs.find((input) => input.id === inputId)
}

/** Which input, if any, an overlay channel is currently showing. */
export function overlayInput(state: ProjectState, channel: number): InputDefinition | undefined {
  const overlay = state.overlays.find((o) => o.channel === channel)
  return findInput(state, overlay?.inputId)
}

export function nextOverlayChannel(state: ProjectState): number | null {
  for (const channel of OVERLAY_CHANNELS) {
    const overlay = state.overlays.find((o) => o.channel === channel)
    if (overlay && !overlay.inputId) return channel
  }
  return null
}

/**
 * The part of a layer patch an overlay channel also stores. Overlays deliberately
 * share the operator's geometry vocabulary with layers (rect, crop, opacity,
 * corner rounding) but not the compositing ones (blend, chroma key, colour
 * correction), which stay layer-only.
 */
function overlayPatchFromLayerPatch(patch: Partial<Layer>): Partial<OverlayChannel> {
  const next: Partial<OverlayChannel> = {}
  if (patch.rect) next.rect = { ...patch.rect }
  if (patch.crop) next.crop = { ...patch.crop }
  if (patch.opacity !== undefined) next.opacity = patch.opacity
  if (patch.borderRadius !== undefined) next.borderRadius = patch.borderRadius
  return next
}

/** Pick a free overlay channel, or replace the lowest-numbered one. */
export function assignOverlayChannel(state: ProjectState): number {
  return nextOverlayChannel(state) ?? 1
}

export function defaultOverlayRect(): Rect {
  return overlayDefaultRect()
}

/** Suggested name for a new input of a given kind, e.g. "Camera 2". */
export function suggestInputName(state: ProjectState, kind: InputDefinition['kind']): string {
  const base: Record<InputDefinition['kind'], string> = {
    camera: 'Camera',
    screen: 'Screen',
    file: 'Video',
    image: 'Image',
    colour: 'Colour',
    title: 'Title',
    countdown: 'Countdown',
    audio: 'Audio',
    playlist: 'List',
    browser: 'Web',
    ndi: 'NDI',
    multiview: 'MultiView',
    stream: 'Stream',
    videodelay: 'Delay',
    virtualset: 'Virtual Set',
    call: 'Call',
    mix: 'Mix',
    photos: 'Photos'
  }
  const prefix = base[kind]
  const used = state.inputs.filter((i) => i.name.startsWith(prefix)).length
  return used === 0 ? prefix : `${prefix} ${used + 1}`
}

export function defaultTitlePayload(): TitlePayload {
  return {
    text: 'Lower third',
    subtext: 'Subtitle',
    colour: '#ffffff',
    background: '#000000cc',
    fontSize: 56,
    align: 'left',
    position: 'bottom'
  }
}

export function createTitleInput(name: string): InputDefinition {
  return createInput('title', name, { title: defaultTitlePayload() })
}

/**
 * Settle a take that has just finished.
 *
 * Two invariants have to hold the moment an input actually goes on air. Preview
 * must stay distinct from Program (a completed take leaves Program on the
 * incoming scene — otherwise Cut and Auto both refuse, with no way back through
 * the UI), and AFV has to be re-evaluated so the audio arrives with the picture.
 *
 * Cut and the program bus already route audio themselves; a Fade/Wipe/Slide or a
 * T-bar take ends here instead, and without this the outgoing source stays
 * audible while the incoming one stays muted.
 */
function settleCompletedTake(
  before: ProjectState,
  nextSwitcher: SwitcherState,
  finished: boolean
): ProjectState {
  let switcher = nextSwitcher
  if (finished && switcher.previewSceneId === switcher.programSceneId) {
    const outgoing = before.switcher.programSceneId
    const other = before.scenes.find((s) => s.id !== switcher.programSceneId)?.id ?? outgoing
    switcher = { ...switcher, previewSceneId: other }
  }
  const nextState: ProjectState = { ...before, switcher }
  return finished ? applyAfvRouting(nextState, switcher.programSceneId) : nextState
}

export function applyAfvRouting(state: ProjectState, programSceneId: SceneId): ProjectState {
  const scene = state.scenes.find((s) => s.id === programSceneId)
  if (!scene) return state
  const onAirInputIds = new Set<string>()
  for (const l of scene.layers) {
    if (!l.visible || l.opacity <= 0) continue
    onAirInputIds.add(l.inputId)
    const inp = state.inputs.find((i) => i.id === l.inputId)
    if (inp?.source.multiview?.enabled && inp.source.multiview.layers) {
      for (const child of inp.source.multiview.layers) {
        if (child.enabled && child.inputId) {
          onAirInputIds.add(child.inputId)
        }
      }
    }
  }

  // Inputs on air via active overlays also route their audio
  for (const ovl of state.overlays) {
    if (ovl.active && ovl.inputId && (ovl.opacity ?? 1) > 0) {
      onAirInputIds.add(ovl.inputId)
      const inp = state.inputs.find((i) => i.id === ovl.inputId)
      if (inp?.source.multiview?.enabled && inp.source.multiview.layers) {
        for (const child of inp.source.multiview.layers) {
          if (child.enabled && child.inputId) {
            onAirInputIds.add(child.inputId)
          }
        }
      }
    }
  }
  let changed = false
  const channels = state.audio.channels.map((ch) => {
    if (!ch.afv) return ch
    const shouldMute = !onAirInputIds.has(ch.inputId)
    // Writes AFV's own flag, never the operator's mute: a take has to move audio
    // with the picture without un-muting a channel the operator deliberately
    // silenced, or silencing one they deliberately opened.
    if ((ch.afvMuted ?? false) !== shouldMute) {
      changed = true
      return { ...ch, afvMuted: shouldMute }
    }
    return ch
  })
  return changed ? { ...state, audio: { ...state.audio, channels } } : state
}

export function findAnyLayerForInput(state: ProjectState, inputId: InputId): Layer | undefined {
  for (const scene of state.scenes) {
    const layer = scene.layers.find((l) => l.inputId === inputId)
    if (layer) return layer
  }
  return undefined
}

export { forcePreview, forceProgram }

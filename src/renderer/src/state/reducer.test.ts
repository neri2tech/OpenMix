import { beforeEach, describe, expect, it } from 'vitest'
import { createProject } from '@engine/project'
import { effectiveGain } from '@engine/audio'
import {
  assignOverlayChannel,
  defaultTitlePayload,
  findInput,
  nextOverlayChannel,
  overlayInput,
  previewScene,
  programScenes,
  reducer,
  suggestInputName
} from './reducer'

import type { AudioChannelState, InputDefinition, ProjectState } from '@shared/types'

function addCamera(state: ProjectState, name = 'Camera'): { state: ProjectState; id: string } {
  const next = reducer(state, {
    type: 'input/add',
    kind: 'camera',
    name,
    source: { deviceId: 'dev1' }
  })
  return { state: next, id: next.inputs[next.inputs.length - 1]!.id }
}

/** Two audio-carrying inputs: A on Program, B on Preview. */
function twoInputsWithAudio(): ProjectState {
  let state = createProject()
  state = reducer(state, { type: 'input/add', kind: 'camera', name: 'A', source: { deviceId: 'a' } })
  state = reducer(state, { type: 'input/add', kind: 'camera', name: 'B', source: { deviceId: 'b' } })
  state = reducer(state, { type: 'layer/sendToProgram', inputId: state.inputs[0]!.id })
  state = reducer(state, { type: 'layer/sendToPreview', inputId: state.inputs[1]!.id })
  return state
}

/** Audio channel of the nth input — what the AFV tests assert on. */
function channelOf(state: ProjectState, index: number): AudioChannelState {
  return state.audio.channels.find((c) => c.inputId === state.inputs[index]!.id)!
}

describe('input actions', () => {
  let base: ProjectState
  beforeEach(() => {
    base = createProject()
  })

  it('adds an input and gives it an audio channel', () => {
    const { state, id } = addCamera(base)
    expect(state.inputs).toHaveLength(1)
    expect(state.audio.channels.map((c) => c.inputId)).toContain(id)
  })

  it('does not give a colour input an audio channel', () => {
    const state = reducer(base, {
      type: 'input/add',
      kind: 'colour',
      name: 'Colour',
      source: { colour: '#ff0000' }
    })
    expect(state.audio.channels).toHaveLength(0)
  })

  it('renames an input', () => {
    const { state, id } = addCamera(base)
    const renamed = reducer(state, { type: 'input/rename', inputId: id, name: 'Wide' })
    expect(renamed.inputs[0]!.name).toBe('Wide')
  })

  it('toggles pause and loop', () => {
    const { state, id } = addCamera(base)
    const paused = reducer(state, { type: 'input/togglePause', inputId: id })
    expect(paused.inputs[0]!.paused).toBe(true)
    expect(reducer(paused, { type: 'input/togglePause', inputId: id }).inputs[0]!.paused).toBe(false)

    const looped = reducer(state, { type: 'input/toggleLoop', inputId: id })
    expect(looped.inputs[0]!.loop).toBe(true)
  })

  it('reorders and moves inputs', () => {
    let state = base
    const c1 = addCamera(state)
    state = c1.state
    const c2 = addCamera(state)
    state = c2.state
    expect(state.inputs[0]!.id).toBe(c1.id)
    expect(state.inputs[1]!.id).toBe(c2.id)

    const reordered = reducer(state, { type: 'input/reorder', fromIndex: 0, toIndex: 1 })
    expect(reordered.inputs[0]!.id).toBe(c2.id)
    expect(reordered.inputs[1]!.id).toBe(c1.id)

    const movedBack = reducer(reordered, { type: 'input/move', inputId: c1.id, direction: 'left' })
    expect(movedBack.inputs[0]!.id).toBe(c1.id)
  })

  it('handles Audio Follow Video (AFV) auto-unmuting when on air', () => {
    let state = base
    const c1 = addCamera(state)
    state = c1.state
    const c2 = addCamera(state)
    state = c2.state

    // Every new input follows video and starts silent — through AFV's own flag, so
    // the operator's mute stays free to be set independently.
    const ch1 = state.audio.channels.find((c) => c.inputId === c1.id)!
    expect(ch1.afv).toBe(true)
    expect(ch1.afvMuted).toBe(true)
    expect(ch1.muted).toBe(false)

    // Send camera 1 to program -> should unmute
    const onAir = reducer(state, { type: 'layer/sendToProgram', inputId: c1.id })
    const onAirCh = onAir.audio.channels.find((c) => c.inputId === c1.id)!
    expect(onAirCh.afvMuted).toBe(false)

    // Send camera 2 to program -> camera 1 with AFV should auto-mute
    const c2Air = reducer(onAir, { type: 'layer/sendToProgram', inputId: c2.id })
    const c1Muted = c2Air.audio.channels.find((c) => c.inputId === c1.id)!
    expect(c1Muted.afvMuted).toBe(true)
  })

  it('patches a nested source field without dropping the others', () => {
    const state = reducer(base, {
      type: 'input/add',
      kind: 'camera',
      name: 'Cam',
      source: { deviceId: 'a' }
    })
    const id = state.inputs[0]!.id
    const patched = reducer(state, {
      type: 'input/patch',
      inputId: id,
      patch: { name: 'Cam 2', source: { deviceId: 'b' } }
    })
    expect(patched.inputs[0]!.name).toBe('Cam 2')
    expect(patched.inputs[0]!.source.deviceId).toBe('b')
  })

  it('removing an input cleans up layers, overlays and audio', () => {
    const { state, id } = addCamera(base)
    const withLayer = reducer(state, {
      type: 'layer/add',
      sceneId: state.scenes[0]!.id,
      inputId: id
    })
    const withOverlay = reducer(withLayer, { type: 'overlay/setInput', channel: 2, inputId: id })
    const removed = reducer(withOverlay, { type: 'input/remove', inputId: id })

    expect(removed.inputs).toHaveLength(0)
    expect(removed.scenes[0]!.layers).toHaveLength(0)
    expect(removed.overlays[1]!.inputId).toBeNull()
    expect(removed.audio.channels).toHaveLength(0)
  })
})

describe('scene actions', () => {
  it('adds a scene with a numbered default name', () => {
    const state = reducer(createProject(), { type: 'scene/add' })
    expect(state.scenes).toHaveLength(3)
    expect(state.scenes[2]!.name).toBe('Scene 3')
  })

  it('adds a scene with an explicit name', () => {
    const state = reducer(createProject(), { type: 'scene/add', name: 'Wide shot' })
    expect(state.scenes[2]!.name).toBe('Wide shot')
  })

  it('renames a scene', () => {
    const base = createProject()
    const state = reducer(base, {
      type: 'scene/rename',
      sceneId: base.scenes[0]!.id,
      name: 'Studio'
    })
    expect(state.scenes[0]!.name).toBe('Studio')
  })
})

describe('layer actions', () => {
  it('adds a layer for an input and raises or lowers it', () => {
    let state = createProject()
    const cam = addCamera(state)
    state = cam.state
    const other = reducer(state, {
      type: 'input/add',
      kind: 'image',
      name: 'Logo',
      source: { filePath: 'C:/logo.png' }
    })
    const sceneId = state.scenes[0]!.id
    let next = reducer(other, { type: 'layer/add', sceneId, inputId: cam.id })
    next = reducer(next, { type: 'layer/add', sceneId, inputId: other.inputs[1]!.id })
    expect(next.scenes[0]!.layers).toHaveLength(2)

    const firstLayerId = next.scenes[0]!.layers[0]!.id
    const raised = reducer(next, { type: 'layer/raise', sceneId, layerId: firstLayerId })
    expect(raised.scenes[0]!.layers[0]!.id).not.toBe(firstLayerId)

    const lowered = reducer(raised, { type: 'layer/lower', sceneId, layerId: firstLayerId })
    expect(lowered.scenes[0]!.layers[0]!.id).toBe(firstLayerId)
  })

  it('updates layer geometry and opacity without touching siblings', () => {
    let state = createProject()
    const cam = addCamera(state)
    state = cam.state
    const sceneId = state.scenes[0]!.id
    const added = reducer(state, { type: 'layer/add', sceneId, inputId: cam.id })
    const layerId = added.scenes[0]!.layers[0]!.id

    const updated = reducer(added, {
      type: 'layer/update',
      sceneId,
      layerId,
      patch: { opacity: 0.5, rect: { x: 0.1, y: 0.1, width: 0.5, height: 0.5 } }
    })
    expect(updated.scenes[0]!.layers[0]!.opacity).toBe(0.5)
    expect(updated.scenes[0]!.layers[0]!.rect.width).toBe(0.5)
  })

  it('adds a layer with overrides including borderRadius and crop', () => {
    let state = createProject()
    const cam = addCamera(state)
    state = cam.state
    const sceneId = state.scenes[0]!.id
    const added = reducer(state, {
      type: 'layer/add',
      sceneId,
      inputId: cam.id,
      overrides: {
        borderRadius: 24,
        crop: { top: 0.1, bottom: 0.1, left: 0.05, right: 0.05 }
      }
    })
    const layer = added.scenes[0]!.layers[0]!
    expect(layer.borderRadius).toBe(24)
    expect(layer.crop.top).toBe(0.1)
  })

  it('updates a layer with borderRadius and color adjustments', () => {
    let state = createProject()
    const cam = addCamera(state)
    state = cam.state
    const sceneId = state.scenes[0]!.id
    const added = reducer(state, { type: 'layer/add', sceneId, inputId: cam.id })
    const layerId = added.scenes[0]!.layers[0]!.id
    const updated = reducer(added, {
      type: 'layer/update',
      sceneId,
      layerId,
      patch: {
        borderRadius: 48,
        adjust: { brightness: 1.2, contrast: 1.1, saturation: 1.5, hue: 15 }
      }
    })
    const layer = updated.scenes[0]!.layers[0]!
    expect(layer.borderRadius).toBe(48)
    expect(layer.adjust.hue).toBe(15)
  })

  it('removes a layer', () => {
    let state = createProject()
    const cam = addCamera(state)
    state = cam.state
    const sceneId = state.scenes[0]!.id
    const added = reducer(state, { type: 'layer/add', sceneId, inputId: cam.id })
    const layerId = added.scenes[0]!.layers[0]!.id
    const removed = reducer(added, { type: 'layer/remove', sceneId, layerId })
    expect(removed.scenes[0]!.layers).toHaveLength(0)
  })

  it('sending an input to program adds it only once', () => {
    let state = createProject()
    const cam = addCamera(state)
    state = cam.state
    const once = reducer(state, { type: 'layer/sendToProgram', inputId: cam.id })
    const twice = reducer(once, { type: 'layer/sendToProgram', inputId: cam.id })
    const programId = state.switcher.programSceneId
    const program = twice.scenes.find((s) => s.id === programId)!
    expect(program.layers).toHaveLength(1)
  })

  it('never mutates the previous state object', () => {
    let state = createProject()
    const cam = addCamera(state)
    state = cam.state
    const before = JSON.stringify(state)
    reducer(state, { type: 'layer/add', sceneId: state.scenes[0]!.id, inputId: cam.id })
    expect(JSON.stringify(state)).toBe(before)
  })
})

describe('switching actions', () => {
  it('cuts preview to program', () => {
    const base = createProject()
    const state = reducer(base, { type: 'bus/cut' })
    expect(state.switcher.programSceneId).toBe(base.switcher.previewSceneId)
  })

  it('selecting a scene already on preview swaps the buses', () => {
    const base = createProject()
    const state = reducer(base, { type: 'bus/program', sceneId: base.switcher.previewSceneId })
    expect(state.switcher.programSceneId).toBe(base.switcher.previewSceneId)
    expect(state.switcher.previewSceneId).toBe(base.switcher.programSceneId)
  })

  it('an automatic transition settles program on the incoming scene after ticking', () => {
    const base = createProject()
    const started = reducer(base, { type: 'bus/auto', now: 0 })
    expect(started.switcher.transition).not.toBeNull()
    const done = reducer(started, { type: 'bus/tick', now: 1000 })
    expect(done.switcher.programSceneId).toBe(base.switcher.previewSceneId)
    expect(done.switcher.transition).toBeNull()
  })

  it('a tick with no transition returns the identical object', () => {
    const base = createProject()
    expect(reducer(base, { type: 'bus/tick', now: 5000 })).toBe(base)
  })

  it('the manual T-bar completes the transition at full travel', () => {
    const base = createProject()
    const mid = reducer(base, { type: 'bus/manual', progress: 0.4, now: 0 })
    expect(mid.switcher.transition!.progress).toBeCloseTo(0.4)
    const done = reducer(mid, { type: 'bus/manual', progress: 1, now: 10 })
    expect(done.switcher.programSceneId).toBe(base.switcher.previewSceneId)
  })

  it('a completed T-bar take leaves Preview on a distinct scene, so takes keep working', () => {
    const base = createProject()
    const mid = reducer(base, { type: 'bus/manual', progress: 0.4, now: 0 })
    const done = reducer(mid, { type: 'bus/manual', progress: 1, now: 10 })
    // Both buses on one scene deadlocks the switcher: Cut refuses while Preview is
    // not distinct, beginTransition refuses too, and no UI control can undo it.
    expect(done.switcher.previewSceneId).not.toBe(done.switcher.programSceneId)
    const cut = reducer(done, { type: 'bus/cut' })
    expect(cut.switcher.programSceneId).toBe(done.switcher.previewSceneId)
  })

  it('holds an automatic transition at progress 0 until a tick arrives', () => {
    // The transition is time-driven by `bus/tick` alone: this is why the shell
    // must dispatch it while a transition is on air. Cut is (correctly) refused
    // for the duration, so a transition that never ticks blocks every take.
    const started = reducer(createProject(), { type: 'bus/auto', now: 0 })
    expect(started.switcher.transition!.progress).toBe(0)
    expect(reducer(started, { type: 'bus/cut' })).toBe(started)
    expect(reducer(started, { type: 'bus/tick', now: 5000 }).switcher.transition).toBeNull()
  })

  it('gives every new input a channel that stays silent until it is on air', () => {
    const state = twoInputsWithAudio()
    expect(state.audio.channels).toHaveLength(2)
    expect(state.audio.channels.every((c) => c.afv)).toBe(true)
    expect(state.audio.channels.every((c) => c.muted === false)).toBe(true)
    // A is on air so AFV has already unmuted it; B sits on Preview and is silent.
    expect(channelOf(state, 0).afvMuted).toBe(false)
    expect(channelOf(state, 1).afvMuted).toBe(true)
  })

  it('moves the audio to the incoming scene when a fade completes', () => {
    let state = twoInputsWithAudio()
    state = reducer(state, { type: 'bus/auto', now: 0 })
    expect(state.switcher.transition).not.toBeNull()
    state = reducer(state, { type: 'bus/tick', now: 5000 })
    expect(state.switcher.transition).toBeNull()
    // B is on air and A went back to Preview: the audio has to follow the picture.
    expect(channelOf(state, 1).afvMuted).toBe(false)
    expect(channelOf(state, 0).afvMuted).toBe(true)
  })

  it('moves the audio too when the T-bar completes a take', () => {
    let state = twoInputsWithAudio()
    state = reducer(state, { type: 'bus/manual', progress: 0.5, now: 0 })
    state = reducer(state, { type: 'bus/manual', progress: 1, now: 600 })
    expect(state.switcher.transition).toBeNull()
    expect(channelOf(state, 1).afvMuted).toBe(false)
    expect(channelOf(state, 0).afvMuted).toBe(true)
  })

describe('audio follow video', () => {
  function withFile(): { state: ProjectState; inputId: string } {
    const state = reducer(createProject(), {
      type: 'input/add',
      kind: 'file',
      name: 'A.mp4',
      source: { filePath: 'C:/media/a.mp4' }
    })
    return { state, inputId: state.inputs[state.inputs.length - 1]!.id }
  }

  it('is silent on arrival and while it sits on Preview', () => {
    const { state: added, inputId } = withFile()
    expect(effectiveGain(added.audio, inputId)).toBe(0)
    const onPreview = reducer(added, { type: 'layer/sendToPreview', inputId })
    expect(effectiveGain(onPreview.audio, inputId)).toBe(0)
    expect(onPreview.audio.channels.find((c) => c.inputId === inputId)!.afvMuted).toBe(true)
  })

  it('brings the audio with the picture when a take lands on Program', () => {
    const { state: added, inputId } = withFile()
    const onAir = reducer(added, { type: 'layer/sendToProgram', inputId })
    expect(onAir.audio.channels.find((c) => c.inputId === inputId)!.afvMuted).toBe(false)
    expect(effectiveGain(onAir.audio, inputId)).toBeGreaterThan(0)
  })

  it('keeps an operator mute across a later take', () => {
    const { state: added, inputId } = withFile()
    let state = reducer(added, { type: 'layer/sendToProgram', inputId })
    state = reducer(state, { type: 'audio/toggleMute', inputId })
    expect(effectiveGain(state.audio, inputId)).toBe(0)
    // The take after that must move the audio with the picture without
    // re-opening a mute the operator set.
    state = reducer(state, { type: 'bus/cut' })
    const channel = state.audio.channels.find((c) => c.inputId === inputId)!
    expect(channel.muted).toBe(true)
    expect(effectiveGain(state.audio, inputId)).toBe(0)
  })
})

  it('toggles fade to black', () => {
    const state = reducer(createProject(), { type: 'bus/ftb' })
    expect(state.switcher.ftb).toBe(true)
  })

  it('adjusts transition settings', () => {
    let state = createProject()
    state = reducer(state, { type: 'transition/setKind', kind: 'wipe' })
    state = reducer(state, { type: 'transition/setDuration', durationMs: 1200 })
    state = reducer(state, { type: 'transition/setDirection', direction: 'up' })
    expect(state.transition).toEqual({
      kind: 'wipe',
      durationMs: 1200,
      direction: 'up'
    })
  })

  it('never allows a negative transition duration', () => {
    const state = reducer(createProject(), { type: 'transition/setDuration', durationMs: -50 })
    expect(state.transition.durationMs).toBe(0)
  })
})

describe('overlay actions', () => {
  it('toggles the same input off the channel it is already on', () => {
    let state = createProject()
    const cam = addCamera(state)
    state = cam.state
    const on = reducer(state, { type: 'overlay/toggle', channel: 1, inputId: cam.id })
    expect(on.overlays[0]!.inputId).toBe(cam.id)
    const off = reducer(on, { type: 'overlay/toggle', channel: 1, inputId: cam.id })
    expect(off.overlays[0]!.inputId).toBeNull()
  })

  it('replaces the input on a channel when a different one is toggled on', () => {
    let state = createProject()
    const first = addCamera(state, 'Cam A')
    state = first.state
    const second = reducer(state, {
      type: 'input/add',
      kind: 'image',
      name: 'Logo',
      source: { filePath: 'C:/l.png' }
    })
    const secondId = second.inputs[1]!.id
    const withFirst = reducer(second, { type: 'overlay/toggle', channel: 3, inputId: first.id })
    const withSecond = reducer(withFirst, { type: 'overlay/toggle', channel: 3, inputId: secondId })
    expect(withSecond.overlays[2]!.inputId).toBe(secondId)
  })

  it('clears a channel explicitly', () => {
    let state = createProject()
    const cam = addCamera(state)
    state = cam.state
    const on = reducer(state, { type: 'overlay/setInput', channel: 2, inputId: cam.id })
    const cleared = reducer(on, { type: 'overlay/clear', channel: 2 })
    expect(cleared.overlays[1]!.inputId).toBeNull()
  })

  it('routes position, scale and crop edits to the overlay a layer-less input runs on', () => {
    let state = createProject()
    const cam = addCamera(state)
    state = cam.state
    state = reducer(state, { type: 'overlay/toggle', channel: 7, inputId: cam.id })

    state = reducer(state, {
      type: 'layer/updateForInput',
      inputId: cam.id,
      patch: { rect: { x: 0.1, y: 0.2, width: 0.5, height: 0.25 } }
    })
    state = reducer(state, {
      type: 'layer/updateForInput',
      inputId: cam.id,
      patch: { crop: { top: 0.1, right: 0, bottom: 0.05, left: 0 }, opacity: 0.5 }
    })

    const overlay = state.overlays.find((o) => o.channel === 7)!
    expect(overlay.rect).toEqual({ x: 0.1, y: 0.2, width: 0.5, height: 0.25 })
    expect(overlay.crop).toEqual({ top: 0.1, right: 0, bottom: 0.05, left: 0 })
    expect(overlay.opacity).toBe(0.5)
    // The graphic is already on air through the overlay, so no scene layer may be
    // created for it — that would also drop it into the switched picture.
    expect(state.scenes.every((s) => s.layers.every((l) => l.inputId !== cam.id))).toBe(true)
  })

  it('carries ten overlay channels and toggles the tenth', () => {
    let state = createProject()
    const cam = addCamera(state)
    state = cam.state
    expect(state.overlays.map((o) => o.channel)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10])

    // Channel 10 is the one the `0` key addresses.
    const on = reducer(state, { type: 'overlay/toggle', channel: 10, inputId: cam.id })
    expect(on.overlays[9]!.inputId).toBe(cam.id)
    expect(overlayInput(on, 10)?.id).toBe(cam.id)

    const off = reducer(on, { type: 'overlay/toggle', channel: 10, inputId: cam.id })
    expect(off.overlays[9]!.inputId).toBeNull()
  })

  it('reports which input an overlay is showing', () => {
    let state = createProject()
    const cam = addCamera(state, 'Cam A')
    state = cam.state
    const on = reducer(state, { type: 'overlay/setInput', channel: 4, inputId: cam.id })
    expect(overlayInput(on, 4)?.name).toBe('Cam A')
    expect(overlayInput(on, 1)).toBeUndefined()
  })

  it('assigns the first free channel, reusing channel 1 when all are full', () => {
    let state = createProject()
    const cam = addCamera(state)
    state = cam.state
    expect(assignOverlayChannel(state)).toBe(1)
    for (const channel of [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]) {
      state = reducer(state, { type: 'overlay/setInput', channel, inputId: cam.id })
    }
    expect(nextOverlayChannel(state)).toBeNull()
    expect(assignOverlayChannel(state)).toBe(1)
  })

  it('assigns and unassigns overlay channel to input without putting it on air until toggled', () => {
    let state = createProject()
    const cam1 = addCamera(state, 'Camera 1')
    state = cam1.state
    const cam2 = addCamera(state, 'Camera 2')
    state = cam2.state

    // Assign overlay 1 to Camera 1
    state = reducer(state, { type: 'overlay/assign', channel: 1, inputId: cam1.id })
    expect(state.overlays[0]!.inputId).toBe(cam1.id)
    expect(state.overlays[0]!.active).toBe(false)

    // Toggle on air
    state = reducer(state, { type: 'overlay/toggleOnAir', channel: 1 })
    expect(state.overlays[0]!.inputId).toBe(cam1.id)
    expect(state.overlays[0]!.active).toBe(true)

    // Toggle off air
    state = reducer(state, { type: 'overlay/toggleOnAir', channel: 1 })
    expect(state.overlays[0]!.inputId).toBe(cam1.id)
    expect(state.overlays[0]!.active).toBe(false)

    // Reassign channel 1 to Camera 2
    state = reducer(state, { type: 'overlay/assign', channel: 1, inputId: cam2.id })
    expect(state.overlays[0]!.inputId).toBe(cam2.id)
    expect(state.overlays[0]!.active).toBe(false)

    // Clicking channel 1 again on Camera 2 unassigns it
    state = reducer(state, { type: 'overlay/assign', channel: 1, inputId: cam2.id })
    expect(state.overlays[0]!.inputId).toBeNull()
    expect(state.overlays[0]!.active).toBe(false)
  })

  it('toggles on air with fallback input if unassigned', () => {
    let state = createProject()
    const cam = addCamera(state)
    state = cam.state

    state = reducer(state, { type: 'overlay/toggleOnAir', channel: 3, fallbackInputId: cam.id })
    expect(state.overlays[2]!.inputId).toBe(cam.id)
    expect(state.overlays[2]!.active).toBe(true)
  })
})

describe('audio actions', () => {
  it('sets gain, mute and solo on a channel', () => {
    let state = createProject()
    const cam = addCamera(state)
    state = cam.state
    state = reducer(state, { type: 'audio/setGain', inputId: cam.id, gain: 0.4 })
    expect(state.audio.channels[0]!.gain).toBeCloseTo(0.4)

    // A new channel starts silent through AFV, not through the operator's mute;
    // toggling M is the manual override on top of the automatic routing.
    expect(state.audio.channels[0]!.muted).toBe(false)
    expect(state.audio.channels[0]!.afvMuted).toBe(true)
    state = reducer(state, { type: 'audio/toggleMute', inputId: cam.id })
    expect(state.audio.channels[0]!.muted).toBe(true)

    state = reducer(state, { type: 'audio/toggleSolo', inputId: cam.id })
    expect(state.audio.channels[0]!.solo).toBe(true)
  })

  it('sets a bus and clamps a negative delay', () => {
    let state = createProject()
    const cam = addCamera(state)
    state = cam.state
    state = reducer(state, { type: 'audio/setBus', inputId: cam.id, bus: 'C' })
    expect(state.audio.channels[0]!.bus).toBe('C')
    state = reducer(state, { type: 'audio/setDelay', inputId: cam.id, delayMs: -20 })
    expect(state.audio.channels[0]!.delayMs).toBe(0)
  })

  it('toggles the master mute and sets master gain', () => {
    let state = reducer(createProject(), { type: 'audio/masterGain', gain: 0.8 })
    expect(state.audio.masterGain).toBe(0.8)
    state = reducer(state, { type: 'audio/masterMute' })
    expect(state.audio.masterMuted).toBe(true)
  })

  it('leaves channels for other inputs untouched', () => {
    let state = createProject()
    const a = addCamera(state, 'A')
    state = a.state
    const b = reducer(state, {
      type: 'input/add',
      kind: 'camera',
      name: 'B',
      source: { deviceId: 'dev2' }
    })
    const bId = b.inputs[1]!.id
    const changed = reducer(b, { type: 'audio/setGain', inputId: a.id, gain: 0.2 })
    const bChannel = changed.audio.channels.find((c) => c.inputId === bId)!
    expect(bChannel.gain).toBe(1)
  })
})

describe('interface and settings actions', () => {
  it('toggles safe areas and the padlock independently', () => {
    let state = reducer(createProject(), { type: 'ui/toggleSafeAreas' })
    expect(state.safeAreas).toBe(true)
    expect(state.locked).toBe(false)
    state = reducer(state, { type: 'ui/toggleLock' })
    expect(state.locked).toBe(true)
  })

  it('patches output, stream and record settings', () => {
    let state = reducer(createProject(), { type: 'output/set', settings: { width: 1280, height: 720 } })
    expect(state.output.width).toBe(1280)

    state = reducer(state, { type: 'stream/set', settings: { url: 'rtmp://x/y' } })
    expect(state.stream.url).toBe('rtmp://x/y')
    expect(state.stream.videoBitrate).toBe(6000)

    state = reducer(state, { type: 'record/set', settings: { format: 'mkv', overlayMode: 'no_overlays' } })
    expect(state.record.format).toBe('mkv')
    expect(state.record.overlayMode).toBe('no_overlays')
  })

  it('updates stream channels and synchronizes channel 1 with state.stream', () => {
    let state = createProject()
    state = reducer(state, {
      type: 'stream/channelSet',
      channelId: 1,
      patch: { url: 'rtmp://live.youtube.com/app', videoBitrate: 8000 }
    })
    expect(state.streams?.[0]?.url).toBe('rtmp://live.youtube.com/app')
    expect(state.streams?.[0]?.videoBitrate).toBe(8000)
    expect(state.stream.url).toBe('rtmp://live.youtube.com/app')
    expect(state.stream.videoBitrate).toBe(8000)

    state = reducer(state, {
      type: 'stream/channelSet',
      channelId: 2,
      patch: { enabled: true, url: 'rtmps://live-api-s.facebook.com:443/rtmp/' }
    })
    expect(state.streams?.find((c) => c.id === 2)?.enabled).toBe(true)
    expect(state.streams?.find((c) => c.id === 2)?.url).toBe('rtmps://live-api-s.facebook.com:443/rtmp/')
  })

  it('syncs overlay mode, hardware encoder and audio settings from channel 1', () => {
    let state = createProject()
    state = reducer(state, {
      type: 'stream/channelSet',
      channelId: 1,
      patch: {
        overlayMode: 'no_overlays',
        useHardwareEncoder: false,
        audioCodec: 'mp3',
        audioSampleRate: 44100,
        encoderPreset: 'faster'
      }
    })
    expect(state.stream.overlayMode).toBe('no_overlays')
    expect(state.stream.useHardwareEncoder).toBe(false)
    expect(state.stream.audioCodec).toBe('mp3')
    expect(state.stream.audioSampleRate).toBe(44100)
    expect(state.stream.encoderPreset).toBe('faster')
    // Channel 2 overlay override does not move the global default.
    state = reducer(state, {
      type: 'stream/channelSet',
      channelId: 2,
      patch: { overlayMode: 'with_overlays' }
    })
    expect(state.stream.overlayMode).toBe('no_overlays')
    expect(state.streams?.find((c) => c.id === 2)?.overlayMode).toBe('with_overlays')
  })

  it('replaces all five channels at once (profile load)', () => {
    let state = createProject()
    const next = (state.streams ?? []).map((ch) =>
      ch.id === 1 ? { ...ch, url: 'rtmp://profile/live', streamKey: 'p' } : ch
    )
    state = reducer(state, { type: 'stream/channelsReplace', channels: next })
    expect(state.streams?.[0]?.url).toBe('rtmp://profile/live')
    expect(state.stream.url).toBe('rtmp://profile/live')
    expect(state.stream.streamKey).toBe('p')
  })

  it('saves and deletes named streaming profiles', () => {
    let state = createProject()
    const channels = state.streams ?? []
    state = reducer(state, { type: 'stream/profileSave', profile: { name: 'Sunday', channels } })
    expect(state.streamProfiles).toHaveLength(1)
    expect(state.streamProfiles?.[0]?.name).toBe('Sunday')
    expect(state.streamProfiles?.[0]?.channels).toHaveLength(5)

    // Saving again with the same name replaces, it does not duplicate.
    const tweaked = channels.map((c) => (c.id === 1 ? { ...c, videoBitrate: 9000 } : c))
    state = reducer(state, { type: 'stream/profileSave', profile: { name: 'Sunday', channels: tweaked } })
    expect(state.streamProfiles).toHaveLength(1)
    expect(state.streamProfiles?.[0]?.channels[0]?.videoBitrate).toBe(9000)

    state = reducer(state, { type: 'stream/profileSave', profile: { name: 'Midweek', channels } })
    expect(state.streamProfiles).toHaveLength(2)
    state = reducer(state, { type: 'stream/profileDelete', name: 'Sunday' })
    expect(state.streamProfiles?.map((p) => p.name)).toEqual(['Midweek'])
  })

  it('supports dual recording and clean feed overlayMode', () => {
    let state = createProject()
    state = reducer(state, { type: 'record/set', settings: { overlayMode: 'both' } })
    expect(state.record.overlayMode).toBe('both')

    state = reducer(state, { type: 'record/set', settings: { overlayMode: 'with_overlays' } })
    expect(state.record.overlayMode).toBe('with_overlays')
  })

  it('handles fullscreen external display settings', () => {
    let state = createProject()
    state = reducer(state, {
      type: 'fullscreen/set',
      settings: { enabled: true, displayId: 2, source: 'clean' }
    })
    expect(state.fullscreen?.enabled).toBe(true)
    expect(state.fullscreen?.displayId).toBe(2)
    expect(state.fullscreen?.source).toBe('clean')
  })

  it('replaces the whole project', () => {
    const replacement = createProject()
    replacement.safeAreas = true
    const state = reducer(createProject(), { type: 'project/replace', project: replacement })
    expect(state.safeAreas).toBe(true)
  })
})

describe('derived selectors', () => {
  it('reports the program scene when settled', () => {
    const state = createProject()
    const scenes = programScenes(state)
    expect(scenes).toHaveLength(1)
    expect(scenes[0]!.id).toBe(state.switcher.programSceneId)
  })

  it('reports both scenes while a transition runs', () => {
    const base = createProject()
    const state = reducer(base, { type: 'bus/auto', now: 0 })
    expect(programScenes(state)).toHaveLength(2)
  })

  it('reports the preview scene', () => {
    const state = createProject()
    expect(previewScene(state)?.id).toBe(state.switcher.previewSceneId)
  })

  it('finds an input by id and tolerates a null id', () => {
    const state = createProject()
    expect(findInput(state, null)).toBeUndefined()
    const cam = addCamera(state)
    expect(findInput(cam.state, cam.id)?.name).toBe('Camera')
  })

  it('suggests numbered names for repeated input kinds', () => {
    let state = createProject()
    expect(suggestInputName(state, 'camera')).toBe('Camera')
    const first = addCamera(state, 'Camera')
    state = first.state
    expect(suggestInputName(state, 'camera')).toBe('Camera 2')
    expect(suggestInputName(state, 'image')).toBe('Image')
  })

  it('provides a usable default title payload', () => {
    const title = defaultTitlePayload()
    expect(title.text.length).toBeGreaterThan(0)
    expect(title.colour).toMatch(/^#/)
  })
})

describe('runtime input replacement', () => {
  it('adds an input supplied by the runtime (e.g. re-acquired device)', () => {
    const base = createProject()
    const input: InputDefinition = {
      id: 'in_external',
      kind: 'screen',
      name: 'Display 1',
      source: { displaySourceId: 'screen:0:0' },
      createdAt: Date.now(),
      loop: false,
      paused: false
    }
    const state = reducer(base, { type: 'input/addExisting', input })
    expect(state.inputs.map((i) => i.id)).toEqual(['in_external'])
  })
})

describe('category management', () => {
  it('allows all categories to be edited, renamed, and recolored', () => {
    let state = createProject()
    // Rename default category 'cameras' to 'STAGE CAMS' and change color
    state = reducer(state, {
      type: 'category/update',
      categoryId: 'cameras',
      patch: { label: 'STAGE CAMS', color: '#0ea5e9' }
    })
    const camCat = state.customCategories?.find((c) => c.id === 'cameras')
    expect(camCat).toBeDefined()
    expect(camCat?.label).toBe('STAGE CAMS')
    expect(camCat?.color).toBe('#0ea5e9')
  })

  it('allows new categories to be added and reordered', () => {
    let state = createProject()
    state = reducer(state, {
      type: 'category/add',
      category: {
        id: 'cat_worship',
        label: 'WORSHIP LYRICS',
        color: '#ec4899',
        kindFilter: 'bibleshow'
      }
    })
    expect(state.customCategories?.some((c) => c.id === 'cat_worship')).toBe(true)

    // Reorder: place 'cat_worship' first
    const otherIds = state.customCategories?.map((c) => c.id).filter((id) => id !== 'cat_worship') ?? []
    state = reducer(state, {
      type: 'category/reorder',
      orderedIds: ['cat_worship', ...otherIds]
    })
    expect(state.customCategories?.[0]?.id).toBe('cat_worship')
  })

  it('allows categories to be removed and reset to factory defaults', () => {
    let state = createProject()
    state = reducer(state, { type: 'category/remove', categoryId: 'newassets' })
    expect(state.customCategories?.some((c) => c.id === 'newassets')).toBe(false)

    // Reset to defaults
    state = reducer(state, { type: 'category/resetDefaults' })
    expect(state.customCategories?.some((c) => c.id === 'newassets')).toBe(true)
    expect(state.customCategories?.length).toBe(9)
  })
})

describe('scripture and worship song navigation', () => {
  it('navigates scripture verses and chapters and updates title payload', () => {
    let state = createProject()
    state = reducer(state, {
      type: 'input/add',
      kind: 'title',
      name: 'Bible — John 3:16 (KJV)',
      source: {
        scripture: {
          book: 'John',
          chapter: 3,
          verse: 16,
          translation: 'KJV',
          reference: 'John 3:16'
        },
        title: {
          ...defaultTitlePayload(),
          text: 'For God so loved the world...',
          subtext: 'John 3:16 [KJV]'
        }
      }
    })
    const inputId = state.inputs[0]!.id

    // Next Verse
    state = reducer(state, { type: 'scripture/nextVerse', inputId })
    let scripture = state.inputs[0]!.source.scripture
    expect(scripture?.verse).toBe(17)
    expect(state.inputs[0]!.source.title?.subtext).toBe('John 3:17 [KJV]')
    expect(state.inputs[0]!.name).toBe('Bible — John 3:17 (KJV)')

    // Prev Verse
    state = reducer(state, { type: 'scripture/prevVerse', inputId })
    scripture = state.inputs[0]!.source.scripture
    expect(scripture?.verse).toBe(16)

    // Next Chapter
    state = reducer(state, { type: 'scripture/nextChapter', inputId })
    scripture = state.inputs[0]!.source.scripture
    expect(scripture?.chapter).toBe(4)
    expect(scripture?.verse).toBe(1)

    // Prev Chapter
    state = reducer(state, { type: 'scripture/prevChapter', inputId })
    scripture = state.inputs[0]!.source.scripture
    expect(scripture?.chapter).toBe(3)
    expect(scripture?.verse).toBe(1)

    // Set Verse
    state = reducer(state, {
      type: 'scripture/setVerse',
      inputId,
      book: 'Romans',
      chapter: 8,
      verse: 28,
      translation: 'ESV'
    })
    scripture = state.inputs[0]!.source.scripture
    expect(scripture?.book).toBe('Romans')
    expect(scripture?.chapter).toBe(8)
    expect(scripture?.verse).toBe(28)
    expect(scripture?.translation).toBe('ESV')
    expect(state.inputs[0]!.source.title?.subtext).toBe('Romans 8:28 [ESV]')
  })

  it('cycles worship song slides and updates live title text', () => {
    let state = createProject()
    state = reducer(state, {
      type: 'input/add',
      kind: 'title',
      name: 'Song — Amazing Grace',
      source: {
        song: {
          title: 'Amazing Grace',
          lyrics: [
            'Amazing grace! How sweet the sound',
            "'Twas grace that taught my heart to fear",
            'Through many dangers, toils and snares'
          ],
          activeSlideIndex: 0
        },
        title: {
          ...defaultTitlePayload(),
          text: 'Amazing grace! How sweet the sound',
          subtext: 'AMAZING GRACE'
        }
      }
    })
    const inputId = state.inputs[0]!.id

    // Next Slide
    state = reducer(state, { type: 'song/nextSlide', inputId })
    expect(state.inputs[0]!.source.song?.activeSlideIndex).toBe(1)
    expect(state.inputs[0]!.source.title?.text).toBe("'Twas grace that taught my heart to fear")

    // Set Slide
    state = reducer(state, { type: 'song/setSlide', inputId, slideIndex: 2 })
    expect(state.inputs[0]!.source.song?.activeSlideIndex).toBe(2)
    expect(state.inputs[0]!.source.title?.text).toBe('Through many dangers, toils and snares')

    // Prev Slide
    state = reducer(state, { type: 'song/prevSlide', inputId })
    expect(state.inputs[0]!.source.song?.activeSlideIndex).toBe(1)
  })
})

describe('multiview input and AFV audio routing', () => {
  it('automatically un-mutes AFV audio channels for child inputs when a MultiView goes to air', () => {
    let state = createProject()
    // Add two cameras with audio
    state = reducer(state, { type: 'input/add', kind: 'camera', name: 'Host Cam', source: { deviceId: 'dev_host' } })
    state = reducer(state, { type: 'input/add', kind: 'camera', name: 'Guest Cam', source: { deviceId: 'dev_guest' } })
    const hostId = state.inputs[0]!.id
    const guestId = state.inputs[1]!.id

    // Add a MultiView 2-box input containing both cameras
    state = reducer(state, {
      type: 'input/add',
      kind: 'multiview',
      name: 'Host & Guest Split',
      source: {
        multiview: {
          enabled: true,
          template: '2-box',
          layers: [
            {
              id: 'box1',
              index: 1,
              enabled: true,
              inputId: hostId,
              rect: { x: 0, y: 0, width: 0.5, height: 1 },
              crop: { top: 0, right: 0, bottom: 0, left: 0 },
              opacity: 1
            },
            {
              id: 'box2',
              index: 2,
              enabled: true,
              inputId: guestId,
              rect: { x: 0.5, y: 0, width: 0.5, height: 1 },
              crop: { top: 0, right: 0, bottom: 0, left: 0 },
              opacity: 1
            }
          ]
        }
      }
    })
    const mvId = state.inputs[2]!.id

    // Initially both cameras are AFV-muted because they are not on Program
    const hostChBefore = state.audio.channels.find((c) => c.inputId === hostId)!
    const guestChBefore = state.audio.channels.find((c) => c.inputId === guestId)!
    expect(hostChBefore.afvMuted).toBe(true)
    expect(guestChBefore.afvMuted).toBe(true)

    // Send the MultiView input to Program
    state = reducer(state, { type: 'layer/sendToProgram', inputId: mvId })

    // AFV routing should recognise that both host and guest are active within the on-air MultiView
    const hostChAfter = state.audio.channels.find((c) => c.inputId === hostId)!
    const guestChAfter = state.audio.channels.find((c) => c.inputId === guestId)!
    expect(hostChAfter.afvMuted).toBe(false)
    expect(guestChAfter.afvMuted).toBe(false)
  })

  it('unmutes input audio via AFV when placed on an active overlay, and mutes when taken off air', () => {
    let state = createProject()
    const cam = addCamera(state, 'Remote Guest')
    state = cam.state

    const ch = state.audio.channels.find((c) => c.inputId === cam.id)!
    expect(ch.afv).toBe(true)
    expect(ch.afvMuted).toBe(true)

    // Put Remote Guest ON AIR via Overlay 1
    state = reducer(state, { type: 'overlay/toggle', channel: 1, inputId: cam.id })
    expect(state.overlays[0]!.active).toBe(true)
    expect(state.overlays[0]!.inputId).toBe(cam.id)

    // Remote Guest audio should now be unmuted by AFV because Overlay 1 is active on air
    const chOnAir = state.audio.channels.find((c) => c.inputId === cam.id)!
    expect(chOnAir.afvMuted).toBe(false)

    // Take Overlay 1 off air
    state = reducer(state, { type: 'overlay/toggle', channel: 1, inputId: cam.id })
    expect(state.overlays[0]!.active).toBe(false)

    // Remote Guest audio should now be silenced by AFV
    const chOffAir = state.audio.channels.find((c) => c.inputId === cam.id)!
    expect(chOffAir.afvMuted).toBe(true)
  })

  it('configures overlay transition parameters, settings, and allOff', () => {
    let state = createProject()
    const cam = addCamera(state, 'Lower Third')
    state = cam.state

    // Set transition effect and duration
    state = reducer(state, {
      type: 'overlay/setTransition',
      channel: 2,
      effect: 'Slide',
      durationMs: 750,
      autoOffSeconds: 5
    })
    expect(state.overlays[1]!.effect).toBe('Slide')
    expect(state.overlays[1]!.durationMs).toBe(750)
    expect(state.overlays[1]!.autoOffSeconds).toBe(5)

    // Patch settings (border radius, rect)
    state = reducer(state, {
      type: 'overlay/setSettings',
      channel: 2,
      patch: { borderRadius: 12, opacity: 0.9 }
    })
    expect(state.overlays[1]!.borderRadius).toBe(12)
    expect(state.overlays[1]!.opacity).toBe(0.9)

    // Put Overlays 1 and 2 on air
    state = reducer(state, { type: 'overlay/toggle', channel: 1, inputId: cam.id })
    state = reducer(state, { type: 'overlay/toggle', channel: 2, inputId: cam.id })
    expect(state.overlays[0]!.active).toBe(true)
    expect(state.overlays[1]!.active).toBe(true)

    // All off should clear all active overlays
    state = reducer(state, { type: 'overlay/allOff' })
    expect(state.overlays[0]!.active).toBe(false)
    expect(state.overlays[1]!.active).toBe(false)
  })

  it('automatically provisions audio channels for stream, browser, ndi, call, and videodelay', () => {
    let state = createProject()
    state = reducer(state, {
      type: 'input/add',
      kind: 'stream',
      name: 'RTMP Feed',
      source: { url: 'rtmp://example.com/live' }
    })
    state = reducer(state, {
      type: 'input/add',
      kind: 'call',
      name: 'vMix Caller',
      source: { url: 'https://call.vmix.com' }
    })
    const streamInput = state.inputs.find((i) => i.name === 'RTMP Feed')!
    const callInput = state.inputs.find((i) => i.name === 'vMix Caller')!

    expect(state.audio.channels.some((c) => c.inputId === streamInput.id)).toBe(true)
    expect(state.audio.channels.some((c) => c.inputId === callInput.id)).toBe(true)

    // Manual add/remove audio channel
    state = reducer(state, { type: 'audio/removeChannel', inputId: streamInput.id })
    expect(state.audio.channels.some((c) => c.inputId === streamInput.id)).toBe(false)

    state = reducer(state, { type: 'audio/addChannel', inputId: streamInput.id })
    expect(state.audio.channels.some((c) => c.inputId === streamInput.id)).toBe(true)
  })

  it('manages fullscreen settings, source switching, and display targeting', () => {
    let state = createProject()
    expect(state.fullscreen?.enabled ?? false).toBe(false)

    // Enable fullscreen on display 2 with Program feed
    state = reducer(state, {
      type: 'fullscreen/set',
      settings: { enabled: true, displayId: 2, source: 'program' }
    })
    expect(state.fullscreen?.enabled).toBe(true)
    expect(state.fullscreen?.displayId).toBe(2)
    expect(state.fullscreen?.source).toBe('program')

    // Switch source to Clean Feed
    state = reducer(state, {
      type: 'fullscreen/set',
      settings: { source: 'clean' }
    })
    expect(state.fullscreen?.source).toBe('clean')
    expect(state.fullscreen?.enabled).toBe(true)

    // Switch source to MultiView
    state = reducer(state, {
      type: 'fullscreen/set',
      settings: { source: 'multiview' }
    })
    expect(state.fullscreen?.source).toBe('multiview')

    // Switch source to a direct input feed
    state = reducer(state, {
      type: 'fullscreen/set',
      settings: { source: 'input:cam1' }
    })
    expect(state.fullscreen?.source).toBe('input:cam1')

    // Close fullscreen
    state = reducer(state, {
      type: 'fullscreen/set',
      settings: { enabled: false }
    })
    expect(state.fullscreen?.enabled).toBe(false)
  })
})



import { describe, expect, it } from 'vitest'
import {
  createInput,
  createProject,
  normaliseProject,
  removeInputFromProject,
  removeSceneFromProject
} from './project'
import { addLayer, createLayer, createScene } from './scene'
import { LEGACY_OVERLAY_DEFAULT_RECT } from '@shared/types'

describe('createProject', () => {
  it('starts with two scenes so preview and program differ', () => {
    const project = createProject()
    expect(project.scenes).toHaveLength(2)
    expect(project.switcher.programSceneId).not.toBe(project.switcher.previewSceneId)
  })

  it('starts with ten empty overlay channels, sized to the frame', () => {
    const project = createProject()
    expect(project.overlays.map((o) => o.channel)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10])
    expect(project.overlays.every((o) => o.inputId === null)).toBe(true)
    // Overlays are authored full frame: a smaller default scaled a 1080p graphic
    // down instead of placing it, which is what made them look minimal on air.
    expect(project.overlays.every((o) => o.rect.width === 1 && o.rect.height === 1)).toBe(true)
    expect(project.overlays.every((o) => o.rect.x === 0 && o.rect.y === 0)).toBe(true)
  })

  it('starts unlocked with safe areas off', () => {
    const project = createProject()
    expect(project.locked).toBe(false)
    expect(project.safeAreas).toBe(false)
  })
})

describe('normaliseProject', () => {
  it('accepts a well-formed project unchanged', () => {
    const original = createProject()
    const { project, repairs } = normaliseProject(JSON.parse(JSON.stringify(original)))
    expect(repairs).toEqual([])
    expect(project.scenes.map((s) => s.id)).toEqual(original.scenes.map((s) => s.id))
    expect(project.switcher.programSceneId).toBe(original.switcher.programSceneId)
  })

  it('falls back cleanly when given garbage', () => {
    const { project, repairs } = normaliseProject('not a project')
    expect(repairs.length).toBeGreaterThan(0)
    expect(project.scenes.length).toBeGreaterThan(0)
  })

  it('reads a legacy AFV channel as AFV-managed rather than as an operator mute', () => {
    const base = createProject()
    const input = createInput('file', 'Legacy.mp4', { filePath: 'C:/media/legacy.mp4' })
    // Exactly what the previous AFV implementation saved: its own off-air silence
    // recorded in `muted`, with no separate flag to tell it apart from a mute the
    // operator had set.
    const legacy = {
      ...base,
      inputs: [input],
      audio: {
        channels: [
          { inputId: input.id, gain: 1, muted: true, solo: false, bus: 'M', delayMs: 0, afv: true }
        ],
        masterGain: 1,
        masterMuted: false
      }
    }
    const { project } = normaliseProject(legacy)
    const channel = project.audio.channels.find((c) => c.inputId === input.id)!
    expect(channel.afvMuted).toBe(true)
    expect(channel.muted).toBe(false)
  })

  it('keeps a manual mute on a channel that does not follow video', () => {
    const base = createProject()
    const input = createInput('file', 'Manual.mp4', { filePath: 'C:/media/manual.mp4' })
    const stored = {
      ...base,
      inputs: [input],
      audio: {
        channels: [
          { inputId: input.id, gain: 1, muted: true, solo: false, bus: 'M', delayMs: 0, afv: false }
        ],
        masterGain: 1,
        masterMuted: false
      }
    }
    const { project } = normaliseProject(stored)
    const channel = project.audio.channels.find((c) => c.inputId === input.id)!
    expect(channel.muted).toBe(true)
    expect(channel.afvMuted).toBe(false)
  })

  it('creates a scene when none survive', () => {
    const { project, repairs } = normaliseProject({ scenes: [], inputs: [] })
    expect(project.scenes).toHaveLength(1)
    expect(repairs.some((r) => r.includes('no scenes'))).toBe(true)
  })

  it('repairs a program scene id that no longer exists', () => {
    const base = createProject()
    const { project, repairs } = normaliseProject({
      ...base,
      switcher: { ...base.switcher, programSceneId: 'sc_deleted' }
    })
    expect(project.switcher.programSceneId).toBe(project.scenes[0]!.id)
    expect(repairs.some((r) => r.includes('program scene'))).toBe(true)
  })

  it('drops layers whose input has gone missing', () => {
    const base = createProject()
    const scene = addLayer(base.scenes[0]!, createLayer('in_ghost'))
    const { project, repairs } = normaliseProject({ ...base, scenes: [scene], inputs: [] })
    expect(project.scenes[0]!.layers).toHaveLength(0)
    expect(repairs.some((r) => r.includes('missing inputs'))).toBe(true)
  })

  it('clears an overlay pointing at a missing input', () => {
    const base = createProject()
    base.overlays[0]!.inputId = 'in_ghost'
    const { project, repairs } = normaliseProject(base)
    expect(project.overlays[0]!.inputId).toBeNull()
    expect(repairs.some((r) => r.includes('overlay 1'))).toBe(true)
  })

  it('expands the legacy corner-box overlay rect, and leaves a chosen one alone', () => {
    const base = createProject()
    // Channel 1 carries the placeholder rect earlier versions wrote; channel 2
    // carries a rect an operator actually set.
    base.overlays[0]!.rect = { ...LEGACY_OVERLAY_DEFAULT_RECT }
    base.overlays[1]!.rect = { x: 0.1, y: 0.2, width: 0.3, height: 0.4 }

    const { project, repairs } = normaliseProject(base)

    expect(project.overlays[0]!.rect).toEqual({ x: 0, y: 0, width: 1, height: 1 })
    expect(repairs.some((r) => r.includes('overlay 1'))).toBe(true)
    expect(project.overlays[1]!.rect).toEqual({ x: 0.1, y: 0.2, width: 0.3, height: 0.4 })
    expect(repairs.some((r) => r.includes('overlay 2'))).toBe(false)
  })

  it('fills overlay geometry fields added after the project was written', () => {
    const base = createProject()
    const stripped = {
      ...base,
      overlays: [{ channel: 1, inputId: null, rect: { x: 0, y: 0, width: 1, height: 1 }, opacity: 4 }]
    }
    const { project } = normaliseProject(stripped)
    const channel1 = project.overlays.find((o) => o.channel === 1)!
    expect(channel1.opacity).toBe(1)
    expect(channel1.crop).toEqual({ top: 0, right: 0, bottom: 0, left: 0 })
    expect(channel1.borderRadius).toBe(0)
    // Channels missing from the stored document are still materialised.
    expect(project.overlays).toHaveLength(10)
  })

  it('de-duplicates inputs by id', () => {
    const base = createProject()
    const input = createInput('colour', 'Red', { colour: '#ff0000' })
    const { project, repairs } = normaliseProject({ ...base, inputs: [input, input] })
    expect(project.inputs).toHaveLength(1)
    expect(repairs.some((r) => r.includes('duplicate'))).toBe(true)
  })

  it('gives every input an audio channel', () => {
    const base = createProject()
    const input = createInput('camera', 'Cam 1', { deviceId: 'abc' })
    const { project } = normaliseProject({ ...base, inputs: [input] })
    expect(project.audio.channels.map((c) => c.inputId)).toEqual([input.id])
  })

  it('never restores a stale in-flight transition', () => {
    const base = createProject()
    const { project } = normaliseProject({
      ...base,
      switcher: {
        ...base.switcher,
        transition: { kind: 'fade', progress: 0.5, fromSceneId: 'a', toSceneId: 'b' }
      }
    })
    expect(project.switcher.transition).toBeNull()
  })

  it('enforces a sane minimum output resolution', () => {
    const { project } = normaliseProject({ output: { width: 1, height: 1, fps: 0 } })
    expect(project.output.width).toBeGreaterThanOrEqual(320)
    expect(project.output.height).toBeGreaterThanOrEqual(240)
    expect(project.output.fps).toBeGreaterThanOrEqual(1)
  })

  it('seeds five stream channels on a new project', () => {
    const project = createProject()
    expect(project.streams).toHaveLength(5)
    expect(project.streams?.map((c) => c.id)).toEqual([1, 2, 3, 4, 5])
    expect(project.stream?.overlayMode).toBe('with_overlays')
    expect(project.stream?.useHardwareEncoder).toBe(true)
  })

  it('keeps saved multi-channel stream settings on load', () => {
    const base = createProject()
    const stored = {
      ...base,
      name: 'Sunday Service',
      streams: base.streams!.map((ch) =>
        ch.id === 1 ? { ...ch, url: 'rtmp://a.example/live', streamKey: 'key1', enabled: true } : ch
      ),
      streamProfiles: [{ name: 'Sunday', channels: base.streams! }],
      record2: { ...base.record, filenamePrefix: 'Ch2' },
      fullscreen: { enabled: true, displayId: 2, source: 'program' as const }
    }
    const { project, repairs } = normaliseProject(JSON.parse(JSON.stringify(stored)))
    expect(repairs).toEqual([])
    expect(project.name).toBe('Sunday Service')
    expect(project.streams?.[0]?.url).toBe('rtmp://a.example/live')
    expect(project.streams?.[0]?.streamKey).toBe('key1')
    expect(project.streamProfiles).toHaveLength(1)
    expect(project.streamProfiles?.[0]?.name).toBe('Sunday')
    expect(project.record2?.filenamePrefix).toBe('Ch2')
    expect(project.fullscreen?.enabled).toBe(true)
    expect(project.fullscreen?.displayId).toBe(2)
  })

  it('seeds stream channels from legacy single-channel settings when streams are missing', () => {
    const base = createProject()
    const legacy = {
      ...base,
      streams: undefined,
      stream: { ...base.stream, url: 'rtmp://legacy/live', streamKey: 'legacy-key', videoBitrate: 5000 }
    }
    const { project } = normaliseProject(legacy)
    expect(project.streams).toHaveLength(5)
    expect(project.streams?.[0]?.url).toBe('rtmp://legacy/live')
    expect(project.streams?.[0]?.streamKey).toBe('legacy-key')
    expect(project.streams?.[0]?.videoBitrate).toBe(5000)
    // Other slots keep their service defaults.
    expect(project.streams?.[1]?.url).toContain('facebook')
  })

  it('repairs a malformed stream channel instead of dropping the slot', () => {
    const base = createProject()
    const stored = {
      ...base,
      streams: [
        { id: 1, url: 42, enabled: 'yes', videoBitrate: -5 },
        { id: 2, url: 'rtmps://live-api-s.facebook.com:443/rtmp/', enabled: false }
      ]
    }
    const { project } = normaliseProject(stored)
    expect(project.streams).toHaveLength(5)
    expect(typeof project.streams?.[0]?.url).toBe('string')
    expect(project.streams?.[0]?.enabled).toBe(true)
    expect(project.streams?.[0]?.videoBitrate).toBeGreaterThan(0)
    expect(project.streams?.[1]?.enabled).toBe(false)
  })
})

describe('removeSceneFromProject', () => {
  it('refuses to remove the last scene', () => {
    const base = createProject()
    const single = { ...base, scenes: [base.scenes[0]!] }
    const { project, repairs } = removeSceneFromProject(single, single.scenes[0]!.id)
    expect(project.scenes).toHaveLength(1)
    expect(repairs[0]).toContain('refused')
  })

  it('moves program off a removed scene', () => {
    const base = createProject()
    const target = base.switcher.programSceneId
    const { project } = removeSceneFromProject(base, target)
    expect(project.switcher.programSceneId).not.toBe(target)
  })

  it('keeps preview and program distinct after removal when another scene remains', () => {
    const base = createProject()
    const extra = createScene('Scene 3')
    const three = { ...base, scenes: [...base.scenes, extra] }
    const { project } = removeSceneFromProject(three, base.switcher.previewSceneId)
    expect(project.scenes).toHaveLength(2)
    expect(project.switcher.previewSceneId).not.toBe(project.switcher.programSceneId)
  })

  it('collapses preview onto program when only one scene survives', () => {
    // Not a defect: with a single scene there is nothing else to preview, and
    // an empty preview would leave the switcher unable to cut at all.
    const base = createProject()
    const { project } = removeSceneFromProject(base, base.switcher.previewSceneId)
    expect(project.scenes).toHaveLength(1)
    expect(project.switcher.programSceneId).toBe(project.scenes[0]!.id)
    expect(project.switcher.previewSceneId).toBe(project.switcher.programSceneId)
  })
})

describe('removeInputFromProject', () => {
  it('removes the input from inputs, scenes, overlays and audio', () => {
    const base = createProject()
    const input = createInput('colour', 'Blue', { colour: '#0000ff' })
    const withInput = {
      ...base,
      inputs: [input],
      scenes: [addLayer(base.scenes[0]!, createLayer(input.id)), base.scenes[1]!],
      audio: { ...base.audio, channels: [{ inputId: input.id, gain: 1, muted: false, solo: false, bus: 'M' as const, delayMs: 0 }] }
    }
    withInput.overlays[2]!.inputId = input.id

    const after = removeInputFromProject(withInput, input.id)
    expect(after.inputs).toHaveLength(0)
    expect(after.scenes[0]!.layers).toHaveLength(0)
    expect(after.overlays[2]!.inputId).toBeNull()
    expect(after.audio.channels).toHaveLength(0)
  })
})

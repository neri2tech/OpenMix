import { describe, expect, it } from 'vitest'
import { OVERLAY_CHANNELS, OVERLAY_CHANNEL_COUNT, overlayDefaultRect } from '../../../shared/types'
import { createProject } from '../../../engine/project'
import { reducer } from '../state/reducer'

describe('Area D: Overlays & Graphics Engine', () => {
  describe('Overlay Channels Configuration', () => {
    it('provides at least 8 independent overlay channels (OpenMix supports 10)', () => {
      expect(OVERLAY_CHANNELS.length).toBeGreaterThanOrEqual(8)
      expect(OVERLAY_CHANNEL_COUNT).toBe(10)
      expect(OVERLAY_CHANNELS).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10])
    })

    it('initializes default project with 10 independent overlay channels', () => {
      const project = createProject()
      expect(project.overlays).toHaveLength(10)
      for (let i = 0; i < 10; i++) {
        expect(project.overlays[i]!.channel).toBe(i + 1)
        expect(project.overlays[i]!.rect).toEqual(overlayDefaultRect())
        expect(project.overlays[i]!.opacity).toBe(1)
        expect(project.overlays[i]!.active).toBe(false)
        expect(project.overlays[i]!.effect).toBe('Fade')
        expect(project.overlays[i]!.durationMs).toBe(500)
      }
    })

    it('supports configuring distinct transition effects per overlay channel', () => {
      let state = createProject()
      const effects = ['Cut', 'Fade', 'Zoom', 'Wipe', 'Slide', 'Fly'] as const

      effects.forEach((effect, index) => {
        const channel = index + 1
        state = reducer(state, {
          type: 'overlay/setTransition',
          channel,
          effect,
          durationMs: 400 + index * 50
        })
        expect(state.overlays[channel - 1]!.effect).toBe(effect)
        expect(state.overlays[channel - 1]!.durationMs).toBe(400 + index * 50)
      })
    })

    it('supports auto-off timers on overlay channels without wiping input assignment', () => {
      let state = createProject()
      const testInputId = 'input_camera_1'

      // Assign input to Overlay 1 and turn on air with 5 second auto-off
      state = reducer(state, {
        type: 'overlay/assign',
        channel: 1,
        inputId: testInputId
      })
      state = reducer(state, {
        type: 'overlay/setSettings',
        channel: 1,
        patch: { active: true, autoOffSeconds: 5 }
      })

      expect(state.overlays[0]!.inputId).toBe(testInputId)
      expect(state.overlays[0]!.active).toBe(true)
      expect(state.overlays[0]!.autoOffSeconds).toBe(5)

      // When auto-off timer fires, it sets active: false, keeping inputId preserved!
      state = reducer(state, {
        type: 'overlay/setSettings',
        channel: 1,
        patch: { active: false }
      })

      expect(state.overlays[0]!.inputId).toBe(testInputId)
      expect(state.overlays[0]!.active).toBe(false)
    })

    it('supports allOff action to clear all overlays simultaneously', () => {
      let state = createProject()
      state = reducer(state, { type: 'overlay/setSettings', channel: 1, patch: { active: true } })
      state = reducer(state, { type: 'overlay/setSettings', channel: 2, patch: { active: true } })
      state = reducer(state, { type: 'overlay/setSettings', channel: 5, patch: { active: true } })

      expect(state.overlays[0]!.active).toBe(true)
      expect(state.overlays[1]!.active).toBe(true)
      expect(state.overlays[4]!.active).toBe(true)

      state = reducer(state, { type: 'overlay/allOff' })

      state.overlays.forEach((ovl) => {
        expect(ovl.active).toBe(false)
      })
    })
  })

  describe('Safe Area Boundaries', () => {
    it('toggles safe area guides state cleanly', () => {
      let state = createProject()
      expect(state.safeAreas).toBe(false)

      state = reducer(state, { type: 'ui/toggleSafeAreas' })
      expect(state.safeAreas).toBe(true)

      state = reducer(state, { type: 'ui/toggleSafeAreas' })
      expect(state.safeAreas).toBe(false)
    })
  })
})

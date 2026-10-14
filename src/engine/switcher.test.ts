import { describe, expect, it } from 'vitest'
import type { SceneId, SwitcherState, TransitionSettings } from '@shared/types'
import {
  beginTransition,
  busContributions,
  cut,
  forceProgram,
  isOnPreview,
  isOnProgram,
  setManualProgress,
  setPreview,
  setProgram,
  swapPreviewProgram,
  tick,
  toggleFtb
} from './switcher'

const settings: TransitionSettings = { kind: 'fade', durationMs: 500, direction: 'right' }

function state(overrides: Partial<SwitcherState> = {}): SwitcherState {
  return {
    programSceneId: 'sc1' as SceneId,
    previewSceneId: 'sc2' as SceneId,
    transition: null,
    ftb: false,
    ftbLevel: 1,
    ...overrides
  }
}

describe('beginTransition', () => {
  it('starts a timed transition from program to preview', () => {
    const next = beginTransition(state(), settings, { now: 1000 })
    expect(next.transition).not.toBeNull()
    expect(next.transition!.fromSceneId).toBe('sc1')
    expect(next.transition!.toSceneId).toBe('sc2')
    expect(next.transition!.durationMs).toBe(500)
  })

  it('completes a cut immediately with no transition state', () => {
    const next = beginTransition(state(), settings, { now: 0, kind: 'cut' })
    expect(next.transition).toBeNull()
    expect(next.programSceneId).toBe('sc2')
  })

  it('ignores a request when preview equals program', () => {
    const same = state({ previewSceneId: 'sc1' as SceneId })
    expect(beginTransition(same, settings, { now: 0 })).toBe(same)
  })

  it('refuses to stack a second transition on a running one', () => {
    const running = beginTransition(state(), settings, { now: 0 })
    expect(beginTransition(running, settings, { now: 100 })).toBe(running)
  })

  it('honours an explicit duration override', () => {
    const next = beginTransition(state(), settings, { now: 0, durationMs: 1200 })
    expect(next.transition!.durationMs).toBe(1200)
  })

  it('creates a manual transition with zero duration when asked', () => {
    const next = beginTransition(state(), settings, { now: 0, manual: true })
    expect(next.transition!.manual).toBe(true)
    expect(next.transition!.durationMs).toBe(0)
  })
})

describe('tick', () => {
  it('advances progress while running', () => {
    const running = beginTransition(state(), settings, { now: 0 })
    const mid = tick(running, 250)
    expect(mid.transition!.progress).toBeCloseTo(0.5)
    expect(mid.programSceneId).toBe('sc1')
  })

  it('promotes the incoming scene to program on completion and clears the transition', () => {
    const running = beginTransition(state(), settings, { now: 0 })
    const done = tick(running, 500)
    expect(done.transition).toBeNull()
    expect(done.programSceneId).toBe('sc2')
  })

  it('leaves preview untouched on completion', () => {
    const running = beginTransition(state(), settings, { now: 0 })
    const done = tick(running, 900)
    expect(done.previewSceneId).toBe('sc2')
  })

  it('does not auto-advance a manual transition', () => {
    const manual = beginTransition(state(), settings, { now: 0, manual: true })
    expect(tick(manual, 99999)).toBe(manual)
  })

  it('returns the identical object when nothing changed', () => {
    const idle = state()
    expect(tick(idle, 1000)).toBe(idle)
  })
})

describe('manual T-bar', () => {
  it('creates a manual transition on first movement', () => {
    const next = setManualProgress(state(), settings, 0.3, 0)
    expect(next.transition!.manual).toBe(true)
    expect(next.transition!.progress).toBeCloseTo(0.3)
  })

  it('does nothing at position 0 with no transition', () => {
    const idle = state()
    expect(setManualProgress(idle, settings, 0, 0)).toBe(idle)
  })

  it('completes and clears the transition at full travel', () => {
    const started = setManualProgress(state(), settings, 0.5, 0)
    const done = setManualProgress(started, settings, 1, 10)
    expect(done.transition).toBeNull()
    expect(done.programSceneId).toBe('sc2')
  })

  it('does not force a cut transition into the manual path', () => {
    const cutSettings: TransitionSettings = { ...settings, kind: 'cut' }
    const next = setManualProgress(state(), cutSettings, 0.4, 0)
    expect(next.transition!.kind).toBe('fade')
  })

  it('takes manual control when the operator pulls back mid-transition', () => {
    const running = beginTransition(state(), settings, { now: 0 })
    const mid = tick(running, 400)
    const grabbed = setManualProgress(mid, settings, 0.1, 450)
    expect(grabbed.transition!.manual).toBe(true)
    expect(grabbed.transition!.progress).toBeCloseTo(0.1)
  })
})

describe('cut / swap / setProgram', () => {
  it('cuts preview to program', () => {
    expect(cut(state()).programSceneId).toBe('sc2')
  })

  it('will not cut while a transition is running', () => {
    const running = beginTransition(state(), settings, { now: 0 })
    expect(cut(running)).toBe(running)
  })

  it('swaps preview and program', () => {
    const swapped = swapPreviewProgram(state())
    expect(swapped.programSceneId).toBe('sc2')
    expect(swapped.previewSceneId).toBe('sc1')
  })

  it('selecting the scene already on preview swaps the two buses', () => {
    const next = setProgram(state(), 'sc2' as SceneId)
    expect(next.programSceneId).toBe('sc2')
    expect(next.previewSceneId).toBe('sc1')
  })

  it('selecting an unrelated scene moves it to program, leaving preview alone', () => {
    const next = setProgram(state(), 'sc9' as SceneId)
    expect(next.programSceneId).toBe('sc9')
    expect(next.previewSceneId).toBe('sc2')
  })

  it('returns the same state when selecting the current program scene', () => {
    const s = state()
    expect(setProgram(s, 'sc1' as SceneId)).toBe(s)
  })

  it('ignores a redundant preview selection', () => {
    const s = state()
    expect(setPreview(s, 'sc2' as SceneId)).toBe(s)
  })

  it('forceProgram clears any running transition', () => {
    const running = beginTransition(state(), settings, { now: 0 })
    const forced = forceProgram(running, 'sc7' as SceneId)
    expect(forced.transition).toBeNull()
    expect(forced.programSceneId).toBe('sc7')
  })
})

describe('fade to black', () => {
  it('toggles', () => {
    expect(toggleFtb(state()).ftb).toBe(true)
    expect(toggleFtb(state({ ftb: true })).ftb).toBe(false)
  })
})

describe('tally', () => {
  it('marks the settled program scene red and preview scene green', () => {
    const s = state()
    expect(isOnProgram(s, 'sc1' as SceneId)).toBe(true)
    expect(isOnPreview(s, 'sc1' as SceneId)).toBe(false)
    expect(isOnPreview(s, 'sc2' as SceneId)).toBe(true)
    expect(isOnProgram(s, 'sc2' as SceneId)).toBe(false)
  })

  it('tallies the incoming scene as program during a transition', () => {
    const running = beginTransition(state(), settings, { now: 0 })
    const mid = tick(running, 100)
    expect(isOnProgram(mid, 'sc2' as SceneId)).toBe(true)
    expect(isOnPreview(mid, 'sc1' as SceneId)).toBe(true)
    // The outgoing scene must not also read as program.
    expect(isOnProgram(mid, 'sc1' as SceneId)).toBe(false)
  })
})

describe('busContributions', () => {
  it('exposes only program when settled', () => {
    expect(busContributions(state())).toEqual([
      { sceneId: 'sc1', weight: 1, role: 'program' }
    ])
  })

  it('exposes both sides with weights summing to 1 during a transition', () => {
    const running = beginTransition(state(), settings, { now: 0 })
    const mid = tick(running, 125)
    const contributions = busContributions(mid)
    expect(contributions).toHaveLength(2)
    const total = contributions.reduce((sum, c) => sum + c.weight, 0)
    expect(total).toBeCloseTo(1)
    expect(contributions[0]!.sceneId).toBe('sc1')
    expect(contributions[1]!.sceneId).toBe('sc2')
  })
})

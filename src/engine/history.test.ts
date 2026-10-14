import { describe, expect, it } from 'vitest'
import {
  COALESCE_MS,
  canRedo,
  canUndo,
  createHistory,
  historyKeyFor,
  labelForAction,
  record,
  redo,
  redoLabel,
  resetHistory,
  shouldRecord,
  undo,
  undoLabel
} from './history'

describe('what earns a place in the journal', () => {
  it('refuses transition frames, which would bury real actions', () => {
    expect(shouldRecord({ type: 'bus/tick' })).toBe(false)
    expect(shouldRecord({ type: 'anything/tick' })).toBe(false)
    expect(shouldRecord({ type: 'bus/cut' })).toBe(true)
  })

  it('refuses transient output status', () => {
    expect(shouldRecord({ type: 'record/set' })).toBe(false)
    expect(shouldRecord({ type: 'stream/set' })).toBe(false)
  })
})

describe('labels', () => {
  it('reads like an operator wrote them', () => {
    expect(labelForAction({ type: 'bus/cut' })).toBe('Cut')
    expect(labelForAction({ type: 'overlay/toggle', channel: 3 })).toBe('Overlay 3')
    expect(labelForAction({ type: 'input/remove' })).toBe('Close input')
    expect(labelForAction({ type: 'audio/toggleMute' })).toBe('Mute toggle')
  })

  it('falls back to a neutral label for an unlabelled action', () => {
    expect(labelForAction({ type: 'something/new' })).toBe('Action')
  })
})

describe('coalescing keys', () => {
  it('groups continuous gestures on the same target', () => {
    const a = historyKeyFor({ type: 'audio/setGain', inputId: 'cam1' })
    const b = historyKeyFor({ type: 'audio/setGain', inputId: 'cam1' })
    expect(a).toBeDefined()
    expect(a).toBe(b)
  })

  it('keeps different targets apart', () => {
    expect(historyKeyFor({ type: 'audio/setGain', inputId: 'cam1' })).not.toBe(
      historyKeyFor({ type: 'audio/setGain', inputId: 'cam2' })
    )
  })

  it('does not merge discrete actions', () => {
    expect(historyKeyFor({ type: 'bus/cut' })).toBeUndefined()
    expect(historyKeyFor({ type: 'input/add' })).toBeUndefined()
  })
})

describe('undo and redo', () => {
  it('restores the state from before an action', () => {
    let history = createHistory<string>()
    history = record(history, 'A', { type: 'bus/cut' })
    expect(canUndo(history)).toBe(true)
    expect(undoLabel(history)).toBe('Cut')

    const undone = undo(history, 'B')
    expect(undone.state).toBe('A')
    history = undone.history
    expect(canUndo(history)).toBe(false)
    expect(canRedo(history)).toBe(true)

    const redone = redo(history, 'A')
    expect(redone.state).toBe('B')
    expect(redoLabel(redone.history)).toBeNull()
  })

  it('does nothing when there is nothing to undo or redo', () => {
    const history = createHistory<string>()
    expect(undo(history, 'A').state).toBeNull()
    expect(redo(history, 'A').state).toBeNull()
  })

  it('walks back through several actions in order', () => {
    let history = createHistory<string>()
    history = record(history, 'A', { type: 'bus/cut' }, { now: 1 })
    history = record(history, 'B', { type: 'bus/auto' }, { now: 2 })
    history = record(history, 'C', { type: 'bus/ftb' }, { now: 3 })

    const first = undo(history, 'D')
    expect(first.state).toBe('C')
    const second = undo(first.history, first.state!)
    expect(second.state).toBe('B')
    const third = undo(second.history, second.state!)
    expect(third.state).toBe('A')
  })

  it('collapses a fader drag into one step', () => {
    // What the operator means by undo after dragging: back to before the drag.
    let history = createHistory<string>()
    history = record(history, 'start', { type: 'audio/setGain', inputId: 'cam1' }, { now: 1000 })
    for (let i = 1; i <= 40; i++) {
      history = record(history, `mid-${i}`, { type: 'audio/setGain', inputId: 'cam1' }, { now: 1000 + i * 5 })
    }
    expect(history.past).toHaveLength(1)
    expect(undo(history, 'end').state).toBe('start')
  })

  it('treats a second gesture after the window as a new step', () => {
    let history = createHistory<string>()
    history = record(history, 'start', { type: 'audio/setGain', inputId: 'cam1' }, { now: 1000 })
    history = record(history, 'mid', { type: 'audio/setGain', inputId: 'cam1' }, { now: 1000 + COALESCE_MS + 1 })
    expect(history.past).toHaveLength(2)
  })

  it('does not merge gestures on different inputs', () => {
    let history = createHistory<string>()
    history = record(history, 'a', { type: 'audio/setGain', inputId: 'cam1' }, { now: 1000 })
    history = record(history, 'b', { type: 'audio/setGain', inputId: 'cam2' }, { now: 1005 })
    expect(history.past).toHaveLength(2)
  })

  it('drops the redo branch once a new action happens', () => {
    let history = createHistory<string>()
    history = record(history, 'A', { type: 'bus/cut' }, { now: 1 })
    const undone = undo(history, 'B')
    expect(canRedo(undone.history)).toBe(true)
    const afterNewAction = record(undone.history, 'A', { type: 'bus/ftb' }, { now: 2 })
    expect(canRedo(afterNewAction)).toBe(false)
  })

  it('bounds the journal so a long show cannot grow without limit', () => {
    let history = createHistory<string>(3)
    for (let i = 0; i < 10; i++) {
      history = record(history, `s${i}`, { type: 'bus/cut' }, { now: i })
    }
    expect(history.past).toHaveLength(3)
    // The newest actions are the ones kept.
    expect(history.past[2]!.state).toBe('s9')
  })

  it('ignores actions that must never be journaled', () => {
    let history = createHistory<string>()
    history = record(history, 'A', { type: 'bus/tick' })
    expect(history.past).toHaveLength(0)
  })

  it('forgets everything when a project is loaded', () => {
    let history = createHistory<string>()
    history = record(history, 'A', { type: 'bus/cut' }, { now: 1 })
    const cleared = resetHistory(history)
    expect(canUndo(cleared)).toBe(false)
    expect(canRedo(cleared)).toBe(false)
  })

  it('accepts an explicit label so callers can name a compound action', () => {
    let history = createHistory<string>()
    history = record(history, 'A', { type: 'macro/run' }, { label: 'Run "Show opener"' })
    expect(undoLabel(history)).toBe('Run "Show opener"')
  })
})

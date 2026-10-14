import { describe, expect, it } from 'vitest'
import { chordFromEvent, findBinding, formatChord, overlayChannelForChord, DEFAULT_SHORTCUTS } from './shortcuts'

describe('chordFromEvent', () => {
  it('normalises modifier order regardless of how it was pressed', () => {
    expect(chordFromEvent({ key: 'r', ctrlKey: true, shiftKey: true })).toBe('ctrl+shift+r')
    expect(chordFromEvent({ key: 'R', shiftKey: true, ctrlKey: true })).toBe('ctrl+shift+r')
  })

  it('lowercases a plain character key', () => {
    expect(chordFromEvent({ key: 'F' })).toBe('f')
  })

  it('names the space bar and other named keys', () => {
    expect(chordFromEvent({ key: ' ' })).toBe('space')
    expect(chordFromEvent({ key: 'Enter' })).toBe('enter')
    expect(chordFromEvent({ key: 'Escape' })).toBe('escape')
  })

  it('keeps shift+/ addressable for the shortcut reference', () => {
    expect(chordFromEvent({ key: '/', shiftKey: true })).toBe('shift+/')
    expect(findBinding(DEFAULT_SHORTCUTS, 'shift+/')?.action).toBe('ui.toggleShortcuts')
  })
})

describe('default bindings', () => {
  it('has no duplicate chords', () => {
    const chords = DEFAULT_SHORTCUTS.map((b) => b.chord)
    expect(new Set(chords).size).toBe(chords.length)
  })

  it('binds the core switching shortcuts', () => {
    expect(findBinding(DEFAULT_SHORTCUTS, 'enter')?.action).toBe('transition.cut')
    expect(findBinding(DEFAULT_SHORTCUTS, 'space')?.action).toBe('transition.auto')
    expect(findBinding(DEFAULT_SHORTCUTS, 'f')?.action).toBe('ftb.toggle')
  })

  it('binds all ten overlay channels to 1-9 and 0', () => {
    for (const n of [1, 2, 3, 4, 5, 6, 7, 8, 9]) {
      expect(findBinding(DEFAULT_SHORTCUTS, String(n))?.action).toBe(`overlay${n}.toggle`)
    }
    expect(findBinding(DEFAULT_SHORTCUTS, '0')?.action).toBe('overlay10.toggle')
  })

  it('maps a chord to its overlay channel, with 0 addressing channel 10', () => {
    expect(overlayChannelForChord('1')).toBe(1)
    expect(overlayChannelForChord('9')).toBe(9)
    expect(overlayChannelForChord('0')).toBe(10)
    // Non-overlay chords fall through so other bindings still fire.
    expect(overlayChannelForChord('enter')).toBeNull()
    expect(overlayChannelForChord('ctrl+1')).toBeNull()
  })

  it('returns undefined for an unbound chord', () => {
    expect(findBinding(DEFAULT_SHORTCUTS, 'ctrl+alt+z')).toBeUndefined()
  })
})

describe('formatChord', () => {
  it('renders a readable label', () => {
    expect(formatChord('ctrl+shift+r')).toBe('Ctrl + Shift + R')
    expect(formatChord('space')).toBe('Space')
  })
})

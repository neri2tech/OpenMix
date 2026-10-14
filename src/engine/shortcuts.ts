/**
 * Shortcut bindings.
 *
 * A binding maps a normalised key chord to a named action. The action catalogue
 * mirrors vMix's shortcut functions where an equivalent exists (see
 * docs/FEATURE-INVENTORY.md, "Shortcut Function Reference", guide page 210).
 */

export type ShortcutAction =
  | 'transition.cut'
  | 'transition.auto'
  | 'transition.toggleKind'
  | 'ftb.toggle'
  | 'overlay1.toggle'
  | 'overlay2.toggle'
  | 'overlay3.toggle'
  | 'overlay4.toggle'
  | 'overlay5.toggle'
  | 'overlay6.toggle'
  | 'overlay7.toggle'
  | 'overlay8.toggle'
  | 'overlay9.toggle'
  | 'overlay10.toggle'
  | 'record.toggle'
  | 'stream.toggle'
  | 'snapshot'
  | 'input.pause'
  | 'ui.toggleSafeAreas'
  | 'ui.toggleLock'
  | 'ui.toggleShortcuts'

export interface ShortcutBinding {
  action: ShortcutAction
  /** Normalised chord, e.g. "ctrl+shift+r". */
  chord: string
  label: string
  group: 'Transitions' | 'Overlays' | 'Output' | 'Input' | 'Interface'
}

/**
 * Normalise a keyboard event into a chord. Order is fixed (ctrl, alt, shift,
 * meta, key) so lookups never depend on how the operator happened to press it.
 */
export function chordFromEvent(event: {
  key: string
  ctrlKey?: boolean
  altKey?: boolean
  shiftKey?: boolean
  metaKey?: boolean
}): string {
  const parts: string[] = []
  if (event.ctrlKey) parts.push('ctrl')
  if (event.altKey) parts.push('alt')
  if (event.shiftKey) parts.push('shift')
  if (event.metaKey) parts.push('meta')

  // " " and literal keys are lowercased; named keys keep their identity.
  let key = event.key
  if (key === ' ') key = 'space'
  else if (key === 'Escape') key = 'escape'
  else if (key === 'Enter') key = 'enter'
  else if (key.length === 1) key = key.toLowerCase()
  else key = key.toLowerCase()

  parts.push(key)
  return parts.join('+')
}

export const DEFAULT_SHORTCUTS: ShortcutBinding[] = [
  { action: 'transition.cut', chord: 'enter', label: 'Cut (Preview → Program)', group: 'Transitions' },
  { action: 'transition.auto', chord: 'space', label: 'Auto transition', group: 'Transitions' },
  { action: 'transition.toggleKind', chord: 'shift+t', label: 'Cycle transition type', group: 'Transitions' },
  { action: 'ftb.toggle', chord: 'f', label: 'Fade to black', group: 'Transitions' },
  { action: 'overlay1.toggle', chord: '1', label: 'Toggle overlay 1', group: 'Overlays' },
  { action: 'overlay2.toggle', chord: '2', label: 'Toggle overlay 2', group: 'Overlays' },
  { action: 'overlay3.toggle', chord: '3', label: 'Toggle overlay 3', group: 'Overlays' },
  { action: 'overlay4.toggle', chord: '4', label: 'Toggle overlay 4', group: 'Overlays' },
  { action: 'overlay5.toggle', chord: '5', label: 'Toggle overlay 5', group: 'Overlays' },
  { action: 'overlay6.toggle', chord: '6', label: 'Toggle overlay 6', group: 'Overlays' },
  { action: 'overlay7.toggle', chord: '7', label: 'Toggle overlay 7', group: 'Overlays' },
  { action: 'overlay8.toggle', chord: '8', label: 'Toggle overlay 8', group: 'Overlays' },
  { action: 'overlay9.toggle', chord: '9', label: 'Toggle overlay 9', group: 'Overlays' },
  { action: 'overlay10.toggle', chord: '0', label: 'Toggle overlay 10', group: 'Overlays' },
  { action: 'record.toggle', chord: 'ctrl+r', label: 'Start / stop recording', group: 'Output' },
  { action: 'stream.toggle', chord: 'ctrl+s', label: 'Start / stop streaming', group: 'Output' },
  { action: 'snapshot', chord: 'ctrl+p', label: 'Save program snapshot', group: 'Output' },
  { action: 'input.pause', chord: 'p', label: 'Pause / resume selected input', group: 'Input' },
  { action: 'ui.toggleSafeAreas', chord: 'shift+s', label: 'Toggle safe areas', group: 'Interface' },
  { action: 'ui.toggleLock', chord: 'ctrl+l', label: 'Toggle padlock', group: 'Interface' },
  { action: 'ui.toggleShortcuts', chord: 'shift+/', label: 'Show shortcut reference', group: 'Interface' }
]

export function findBinding(
  bindings: ShortcutBinding[],
  chord: string
): ShortcutBinding | undefined {
  return bindings.find((b) => b.chord === chord)
}

/**
 * The overlay channel a key chord addresses, or null when it addresses none.
 *
 * `1`..`9` are channels 1..9 and `0` is channel 10 — the keyboard equivalent of
 * the operator's ten overlay buttons, so no channel needs a modifier chord. Any
 * other chord returns null and the caller falls through to its other bindings.
 */
export function overlayChannelForChord(chord: string): number | null {
  if (chord === '0') return 10
  if (chord.length !== 1 || chord < '1' || chord > '9') return null
  return Number(chord)
}

/** Human-readable chord, e.g. "ctrl+shift+r" → "Ctrl + Shift + R". */
export function formatChord(chord: string): string {
  const names: Record<string, string> = {
    ctrl: 'Ctrl',
    alt: 'Alt',
    shift: 'Shift',
    meta: 'Meta',
    space: 'Space',
    enter: 'Enter',
    escape: 'Esc',
    '/': '/'
  }
  return chord
    .split('+')
    .map((part) => names[part] ?? part.toUpperCase())
    .join(' + ')
}

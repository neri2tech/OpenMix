/**
 * Undo / redo journal.
 *
 * The guide's Undo button is deliberately modest — "Currently the following
 * actions are supported… Closing Inputs" (p. 286) — and OpenMix already had
 * that case (`state/inputHistory.ts`). This module generalises it: every
 * project state that came from an undoable action is kept, so a misclick during
 * a live show is one Ctrl+Z away.
 *
 * Two decisions make that usable rather than annoying:
 *
 *   1. **Coalescing.** Dragging a fader dispatches hundreds of actions. They
 *      carry the same `key`, so they collapse into a single undo step: undo
 *      returns to the value from before the drag started, not the value 3 ms
 *      ago. `COALESCE_MS` bounds how long a gesture may keep merging.
 *   2. **Frames are not edits.** Transition ticks and telemetry updates happen
 *      many times a second and must never fill the journal — otherwise the
 *      operator's last real action is buried under 200 frames of a fade.
 *
 * The journal is bounded: a live show runs for hours, and an unbounded stack of
 * project snapshots is a memory leak with a friendly name.
 *
 * The journal stays ignorant of the renderer: it only needs an action's `type`
 * and a couple of optional fields, so it declares that shape itself instead of
 * importing the reducer's action union. `engine/` importing the UI would invert
 * the layering the whole codebase is built on.
 */

export interface JournalAction {
  type: string
  [key: string]: unknown
}

export interface HistoryEntry<T> {
  /** The project state *before* the action was applied. */
  state: T
  /** Operator-facing label, e.g. "Cut" — what Undo will reverse. */
  label: string
  /** Reducer action type, kept for diagnostics and for the coalescing rules. */
  action: string
  /** Coalescing key; equal keys within the window merge into one step. */
  key?: string
  /** Timestamp of the most recent action merged into this entry. */
  at: number
}

export interface HistoryState<T> {
  past: HistoryEntry<T>[]
  future: HistoryEntry<T>[]
  limit: number
}

/** How long a single gesture may keep merging into one undo step. */
export const COALESCE_MS = 600

export function createHistory<T>(limit = 60): HistoryState<T> {
  return { past: [], future: [], limit }
}

/**
 * Actions that must never enter the journal.
 *
 * `bus/tick` advances a running transition and fires on every animation frame;
 * recording it would make Undo rewind a fade frame by frame. The remaining
 * entries are UI-only toggles or transient output status that the operator does
 * not think of as "an action I did to the project".
 */
const UNRECORDED_ACTIONS = new Set([
  'bus/tick',
  'output/set',
  'record/set',
  'stream/set',
  'stream/channelSet',
  'scripture/refreshAll'
])

export function shouldRecord(action: JournalAction): boolean {
  const type = action.type
  if (UNRECORDED_ACTIONS.has(type)) return false
  if (type.endsWith('/tick')) return false
  return true
}

/**
 * Coalescing key.
 *
 * Two actions merge when they describe the same continuous gesture on the same
 * target: dragging one fader, nudging one overlay's rect, typing in one field.
 * Anything else — including two different inputs — stays separate.
 */
export function historyKeyFor(action: JournalAction): string | undefined {
  const a = action as unknown as Record<string, unknown>
  const target =
    (typeof a.inputId === 'string' && a.inputId) ||
    (typeof a.channel === 'number' && `ch${a.channel}`) ||
    (typeof a.sceneId === 'string' && a.sceneId) ||
    ''
  switch (action.type) {
    // Continuous gestures worth merging.
    case 'audio/setGain':
    case 'audio/setPan':
    case 'audio/setEq':
    case 'audio/setCompressor':
    case 'audio/setDelay':
    case 'overlay/setRect':
    case 'overlay/setOpacity':
    case 'layer/update':
    case 'input/patch':
    case 'transition/setDuration':
    case 'input/setPtz':
    case 'multiview/setLayer':
    case 'multiview/update':
    case 'input/rename':
    case 'title/setData':
    case 'titleTemplate/update':
      return `${action.type}:${target}`
    default:
      return undefined
  }
}

/** Human labels, so Undo can say what it will reverse (vMix shows an Undo button). */
export function labelForAction(action: JournalAction): string {
  const a = action as unknown as Record<string, unknown>
  const channel = typeof a.channel === 'number' ? ` ${a.channel}` : ''
  switch (action.type) {
    case 'bus/cut':
      return 'Cut'
    case 'bus/auto':
      return 'Transition'
    case 'bus/ftb':
      return 'Fade to black'
    case 'bus/preview':
      return 'Preview change'
    case 'bus/program':
      return 'Take to Program'
    case 'bus/swap':
      return 'Swap Preview and Program'
    case 'overlay/toggle':
    case 'overlay/toggleOnAir':
      return `Overlay${channel}`
    case 'overlay/assign':
    case 'overlay/setInput':
      return `Overlay${channel} assignment`
    case 'overlay/setRect':
      return `Overlay${channel} position`
    case 'overlay/setOpacity':
      return `Overlay${channel} opacity`
    case 'overlay/clear':
      return `Overlay${channel} cleared`
    case 'input/add':
      return 'Add input'
    case 'input/remove':
      return 'Close input'
    case 'input/rename':
      return 'Rename input'
    case 'input/move':
    case 'input/reorder':
      return 'Reorder inputs'
    case 'input/togglePause':
      return 'Pause / resume input'
    case 'input/toggleLoop':
      return 'Loop toggle'
    case 'input/toggleCollapse':
      return 'Collapse input'
    case 'inputs/pauseAll':
      return 'Pause all inputs'
    case 'layer/add':
      return 'Add layer'
    case 'layer/remove':
      return 'Remove layer'
    case 'layer/raise':
      return 'Layer forward'
    case 'layer/lower':
      return 'Layer back'
    case 'layer/update':
    case 'layer/updateForInput':
      return 'Layer change'
    case 'layer/sendToPreview':
      return 'Send to Preview'
    case 'layer/sendToProgram':
      return 'Send to Program'
    case 'scene/add':
      return 'Add scene'
    case 'scene/remove':
      return 'Remove scene'
    case 'scene/rename':
      return 'Rename scene'
    case 'scene/applyMultiView':
      return 'Apply MultiView layout'
    case 'transition/setKind':
      return 'Transition type'
    case 'transition/setDuration':
      return 'Transition duration'
    case 'transition/setDirection':
      return 'Transition direction'
    case 'audio/toggleMute':
      return 'Mute toggle'
    case 'audio/toggleSolo':
      return 'Solo toggle'
    case 'audio/toggleAfv':
      return 'Audio follow video'
    case 'audio/setGain':
      return 'Level change'
    case 'audio/setPan':
      return 'Pan change'
    case 'audio/setEq':
      return 'EQ change'
    case 'audio/setCompressor':
      return 'Compressor change'
    case 'audio/setBus':
      return 'Bus change'
    case 'audio/masterGain':
      return 'Master level'
    case 'audio/masterMute':
      return 'Master mute'
    case 'title/setData':
      return 'Title text'
    case 'title/setDataRow':
    case 'title/nextDataRow':
    case 'title/prevDataRow':
      return 'Data row'
    case 'titleTemplate/add':
      return 'Add title template'
    case 'titleTemplate/remove':
      return 'Remove title template'
    case 'titleTemplate/update':
      return 'Edit title template'
    case 'playlist/addItem':
      return 'Add to PlayList'
    case 'playlist/removeItem':
      return 'Remove from PlayList'
    case 'playlist/setIndex':
      return 'PlayList position'
    case 'category/add':
      return 'Add category'
    case 'category/remove':
      return 'Remove category'
    case 'category/update':
      return 'Edit category'
    case 'category/reorder':
      return 'Reorder categories'
    case 'category/resetDefaults':
      return 'Reset categories'
    case 'macro/run':
      return 'Run macro'
    case 'macro/add':
      return 'Add macro'
    case 'macro/remove':
      return 'Remove macro'
    case 'macro/update':
      return 'Edit macro'
    case 'stinger/set':
      return 'Stinger setting'
    case 'input/setMatrixCell':
      return 'Channel matrix'
    case 'input/applyMatrixPreset':
      return 'Matrix preset'
    case 'input/toggleMatrix':
      return 'Matrix enable'
    case 'scripture/nextVerse':
    case 'scripture/prevVerse':
    case 'scripture/nextChapter':
    case 'scripture/prevChapter':
    case 'scripture/setVerse':
      return 'Scripture change'
    case 'song/nextSlide':
    case 'song/prevSlide':
    case 'song/setSlide':
      return 'Song slide'
    case 'ui/toggleSafeAreas':
      return 'Safe areas'
    case 'ui/toggleLock':
      return 'Padlock'
    case 'project/replace':
      return 'Load project'
    default:
      return 'Action'
  }
}

export interface RecordOptions {
  /** Overrides the label derived from the action. */
  label?: string
  now?: number
}

/**
 * Record the state *before* an action, so Undo can restore it.
 *
 * Returns a new history; the caller keeps the project state itself.
 */
export function record<T>(
  history: HistoryState<T>,
  previous: T,
  action: JournalAction,
  options: RecordOptions = {}
): HistoryState<T> {
  if (!shouldRecord(action)) return history

  const now = options.now ?? Date.now()
  const label = options.label ?? labelForAction(action)
  const key = historyKeyFor(action)
  const top = history.past[history.past.length - 1]

  if (key && top && top.key === key && now - top.at <= COALESCE_MS) {
    // Same gesture: keep the state from before the gesture began, and extend it.
    const merged: HistoryEntry<T> = { ...top, label, action: action.type, at: now }
    const past = [...history.past.slice(0, -1), merged]
    return { ...history, past, future: [] }
  }

  const entry: HistoryEntry<T> = { state: previous, label, action: action.type, key, at: now }
  const past = [...history.past, entry]
  const overflow = Math.max(0, past.length - history.limit)
  return {
    past: overflow ? past.slice(overflow) : past,
    // A new action invalidates the redo branch, exactly like a text editor.
    future: [],
    limit: history.limit
  }
}

export interface UndoResult<T> {
  history: HistoryState<T>
  /** The state to restore, or null when there was nothing to undo. */
  state: T | null
  label: string | null
}

/** Move one step back: the returned state becomes the current project state. */
export function undo<T>(history: HistoryState<T>, current: T): UndoResult<T> {
  const entry = history.past[history.past.length - 1]
  if (!entry) return { history, state: null, label: null }

  return {
    history: {
      past: history.past.slice(0, -1),
      future: [...history.future, { ...entry, state: current }],
      limit: history.limit
    },
    state: entry.state,
    label: entry.label
  }
}

export function redo<T>(history: HistoryState<T>, current: T): UndoResult<T> {
  const entry = history.future[history.future.length - 1]
  if (!entry) return { history, state: null, label: null }

  return {
    history: {
      past: [...history.past, { ...entry, state: current }],
      future: history.future.slice(0, -1),
      limit: history.limit
    },
    state: entry.state,
    label: entry.label
  }
}

export function canUndo<T>(history: HistoryState<T>): boolean {
  return history.past.length > 0
}

export function canRedo<T>(history: HistoryState<T>): boolean {
  return history.future.length > 0
}

/** What Undo would reverse, for the button's tooltip. */
export function undoLabel<T>(history: HistoryState<T>): string | null {
  return history.past[history.past.length - 1]?.label ?? null
}

export function redoLabel<T>(history: HistoryState<T>): string | null {
  return history.future[history.future.length - 1]?.label ?? null
}

/**
 * Forget everything. Used when a project is loaded: undoing across a project
 * boundary would splice two different documents together.
 */
export function resetHistory<T>(history: HistoryState<T>): HistoryState<T> {
  return { past: [], future: [], limit: history.limit }
}

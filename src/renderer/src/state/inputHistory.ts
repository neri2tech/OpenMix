import type { InputKind, InputSource } from '@shared/types'

export interface RecentInputItem {
  id: string
  inputId?: string
  name: string
  kind: InputKind
  source: InputSource
  addedAt: number
}

const RECENT_INPUTS_KEY = 'openmix_recent_inputs_v1'
const INPUT_SWITCH_HISTORY_KEY = 'openmix_input_switch_history_v1'
export const MAX_RECENT_ITEMS = 20
export const MAX_INPUT_SWITCH_HISTORY = 3

function safeGetItem(key: string): string | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage.getItem(key) : null
  } catch {
    return null
  }
}

function safeSetItem(key: string, value: string): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(key, value)
    }
  } catch {
    // Ignore quota errors
  }
}

/** Get list of recently added inputs saved across sessions. */
export function getRecentInputs(): RecentInputItem[] {
  const raw = safeGetItem(RECENT_INPUTS_KEY)
  if (!raw) return []
  try {
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

/** Add an input specification to recent inputs history. */
export function addRecentInput(input: { name: string; kind: InputKind; source: InputSource }): void {
  const current = getRecentInputs()
  // Generate a key to deduplicate identical inputs
  const sourceFingerprint = JSON.stringify({ kind: input.kind, source: input.source })
  const filtered = current.filter((item) => {
    const itemFingerprint = JSON.stringify({ kind: item.kind, source: item.source })
    return itemFingerprint !== sourceFingerprint
  })

  const newItem: RecentInputItem = {
    id: `recent_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    name: input.name,
    kind: input.kind,
    source: input.source,
    addedAt: Date.now()
  }

  const updated = [newItem, ...filtered].slice(0, MAX_RECENT_ITEMS)
  safeSetItem(RECENT_INPUTS_KEY, JSON.stringify(updated))
}

export function recordInputUsage(input: { id: string; name: string; kind: InputKind; source: InputSource }): void {
  if (!input.id) return
  const current = getRecentInputs()
  const item: RecentInputItem = {
    id: `usage_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    inputId: input.id,
    name: input.name,
    kind: input.kind,
    source: input.source,
    addedAt: Date.now()
  }
  safeSetItem(RECENT_INPUTS_KEY, JSON.stringify([item, ...current].slice(0, MAX_RECENT_ITEMS)))
}

export function getInputUsageHistory(inputId: string, limit = 3): RecentInputItem[] {
  return getRecentInputs()
    .filter((item) => item.inputId === inputId)
    .sort((a, b) => b.addedAt - a.addedAt)
    .slice(0, Math.max(0, limit))
}

/** Clear all stored recent inputs. */
export function clearRecentInputs(): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(RECENT_INPUTS_KEY)
    }
  } catch {
    // Ignore
  }
}

/** Get map of input ID -> last switched timestamp. */
export function getInputSwitchHistory(): Record<string, number> {
  const raw = safeGetItem(INPUT_SWITCH_HISTORY_KEY)
  if (!raw) return {}
  try {
    return JSON.parse(raw) || {}
  } catch {
    return {}
  }
}

/** Record that an input was switched to Program / Preview or clicked. */
export function recordInputSwitch(inputId: string): void {
  if (!inputId) return
  const current = getInputSwitchHistory()
  current[inputId] = Date.now()
  safeSetItem(INPUT_SWITCH_HISTORY_KEY, JSON.stringify(current))
}

const closedInputsStack: import('@shared/types').InputDefinition[] = []
type UndoListener = () => void
const undoListeners: Set<UndoListener> = new Set()

export function subscribeUndo(listener: UndoListener): () => void {
  undoListeners.add(listener)
  return () => {
    undoListeners.delete(listener)
  }
}

function notifyUndoListeners(): void {
  undoListeners.forEach((fn) => {
    try {
      fn()
    } catch {
      // ignore
    }
  })
}

/** Push a closed input onto the undo stack (vMix Undo feature). */
export function pushClosedInput(input: import('@shared/types').InputDefinition): void {
  closedInputsStack.push(input)
  notifyUndoListeners()
}

/** Pop the last closed input from the undo stack to restore it. */
export function popClosedInput(): import('@shared/types').InputDefinition | null {
  const item = closedInputsStack.pop() ?? null
  notifyUndoListeners()
  return item
}

/** Check if there are any closed inputs available to undo. */
export function hasClosedInput(): boolean {
  return closedInputsStack.length > 0
}

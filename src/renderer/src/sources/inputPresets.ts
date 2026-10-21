import type { InputKind, InputSource } from '@shared/types'

export interface InputPresetItem {
  id: string
  name: string
  categoryId: string
  kind: InputKind
  source: InputSource
  createdAt: number
}

const PRESETS_STORAGE_KEY = 'openmix_input_presets_v1'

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
    // ignore quota errors
  }
}

export function getInputPresets(categoryId?: string): InputPresetItem[] {
  const raw = safeGetItem(PRESETS_STORAGE_KEY)
  if (!raw) return []
  try {
    const list = JSON.parse(raw) as InputPresetItem[]
    if (!Array.isArray(list)) return []
    if (categoryId) {
      return list.filter((item) => item.categoryId === categoryId)
    }
    return list
  } catch {
    return []
  }
}

export function saveInputPreset(preset: {
  name: string
  categoryId: string
  kind: InputKind
  source: InputSource
}): InputPresetItem {
  const existing = getInputPresets()
  const id = `preset_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`
  const item: InputPresetItem = {
    id,
    name: preset.name,
    categoryId: preset.categoryId,
    kind: preset.kind,
    source: preset.source,
    createdAt: Date.now()
  }

  // Deduplicate by name and category
  const filtered = existing.filter((p) => !(p.name === item.name && p.categoryId === item.categoryId))
  const updated = [item, ...filtered]
  safeSetItem(PRESETS_STORAGE_KEY, JSON.stringify(updated))
  return item
}

export function deleteInputPreset(id: string): void {
  const existing = getInputPresets()
  const updated = existing.filter((p) => p.id !== id)
  safeSetItem(PRESETS_STORAGE_KEY, JSON.stringify(updated))
}

export function renameInputPreset(id: string, newName: string): void {
  const existing = getInputPresets()
  const updated = existing.map((p) => (p.id === id ? { ...p, name: newName } : p))
  safeSetItem(PRESETS_STORAGE_KEY, JSON.stringify(updated))
}

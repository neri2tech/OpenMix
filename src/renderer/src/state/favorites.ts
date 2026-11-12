export interface FavoriteItem {
  id: string // e.g. "type:camera", "type:video", "input:<id>", "setting:audio"
  type: 'input-type' | 'project-input' | 'setting'
  title: string
  refId: string // categoryId or inputId or settingId
  icon?: string
  badge?: string
}

const STORAGE_KEY = 'openmix_sidebar_favorites_v1'

const DEFAULT_FAVORITES: FavoriteItem[] = [
  { id: 'type:camera', type: 'input-type', title: 'Camera', refId: 'camera', badge: 'Live' },
  { id: 'type:video', type: 'input-type', title: 'Video', refId: 'video', badge: 'Media' },
  { id: 'type:title', type: 'input-type', title: 'Titles', refId: 'title', badge: 'GT' },
  { id: 'type:audio', type: 'input-type', title: 'Audio In', refId: 'audio', badge: 'Mic' },
  { id: 'type:scripture', type: 'input-type', title: 'Bible', refId: 'scripture', badge: 'Script' },
  { id: 'setting:audio', type: 'setting', title: 'Mixer', refId: 'audio', badge: 'DSP' }
]

export function getFavorites(): FavoriteItem[] {
  if (typeof localStorage === 'undefined') return DEFAULT_FAVORITES
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return DEFAULT_FAVORITES
    const parsed = JSON.parse(raw)
    if (Array.isArray(parsed)) return parsed
  } catch {
    // Return default on parse failure
  }
  return DEFAULT_FAVORITES
}

export function saveFavorites(items: FavoriteItem[]): void {
  if (typeof localStorage === 'undefined') return
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(items))
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('openmix:favorites-changed', { detail: items }))
    }
  } catch {}
}

export function isFavorite(id: string): boolean {
  const all = getFavorites()
  return all.some((f) => f.id === id)
}

export function toggleFavorite(item: FavoriteItem): boolean {
  const all = getFavorites()
  const exists = all.some((f) => f.id === item.id)
  let next: FavoriteItem[]
  if (exists) {
    next = all.filter((f) => f.id !== item.id)
  } else {
    next = [...all, item]
  }
  saveFavorites(next)
  return !exists
}

export function removeFavorite(id: string): void {
  const all = getFavorites()
  const next = all.filter((f) => f.id !== id)
  saveFavorites(next)
}

export function subscribeFavorites(callback: (items: FavoriteItem[]) => void): () => void {
  if (typeof window === 'undefined') return () => {}
  const handler = () => {
    callback(getFavorites())
  }
  window.addEventListener('openmix:favorites-changed', handler)
  window.addEventListener('storage', handler)
  return () => {
    window.removeEventListener('openmix:favorites-changed', handler)
    window.removeEventListener('storage', handler)
  }
}

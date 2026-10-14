import type {
  CategoryKindFilter,
  CustomCategoryDef,
  InputDefinition
} from './types'

export const CATEGORY_PALETTE: string[] = [
  '#ef4444', // red
  '#f97316', // orange
  '#f59e0b', // amber
  '#eab308', // yellow
  '#84cc16', // lime
  '#22c55e', // green
  '#10b981', // emerald
  '#14b8a6', // teal
  '#06b6d4', // cyan
  '#0ea5e9', // sky
  '#3b82f6', // blue
  '#6366f1', // indigo
  '#8b5cf6', // violet
  '#a855f7', // purple
  '#d946ef', // fuchsia
  '#ec4899', // pink
  '#3c4858', // slate/vMix dark
  '#0288d1'  // ocean blue
]

export const CATEGORY_KIND_OPTIONS: Array<{ value: CategoryKindFilter; label: string }> = [
  { value: '', label: 'Any kind (All Inputs)' },
  { value: 'camera', label: 'Cameras (Webcam / HDMI / SDI)' },
  { value: 'audio', label: 'Microphones & Audio sources' },
  { value: 'media', label: 'Media Files (Videos & Images)' },
  { value: 'title', label: 'Titles, Lower Thirds & Overlays' },
  { value: 'bibleshow', label: 'Bible Scriptures & Songs' },
  { value: 'screen_ndi', label: 'Screen Capture & NDI' },
  { value: 'screen', label: 'Screen / Window capture' },
  { value: 'ndi', label: 'NDI Network Streams' },
  { value: 'file', label: 'Video files' },
  { value: 'image', label: 'Image assets' },
  { value: 'colour', label: 'Colour bars & background solid' },
  { value: 'countdown', label: 'Countdown timers' },
  { value: 'playlist', label: 'Playlists' },
  { value: 'browser', label: 'Web pages' },
  { value: 'multiview', label: 'Multiview scenes' }
]

export const DEFAULT_CATEGORIES: CustomCategoryDef[] = [
  {
    id: 'all',
    label: 'ALL',
    color: '#3c4858',
    builtinType: 'all',
    description: 'Show all inputs without filtering'
  },
  {
    id: 'recent',
    label: 'RECENT',
    color: '#0d9488',
    builtinType: 'recent',
    description: 'Show inputs ordered by most recent use'
  },
  {
    id: 'cameras',
    label: 'CAMERAS',
    color: '#dc2626',
    kindFilter: 'camera',
    builtinType: 'cameras',
    description: 'Live cameras and video capture cards'
  },
  {
    id: 'mic',
    label: 'MIC',
    color: '#16a34a',
    kindFilter: 'audio',
    builtinType: 'mic',
    description: 'Microphones and audio inputs'
  },
  {
    id: 'content',
    label: 'CONTENT',
    color: '#ea580c',
    kindFilter: 'media',
    builtinType: 'content',
    description: 'Video and image media content'
  },
  {
    id: 'lowerthirds',
    label: 'LOWERTHIRDS',
    color: '#9333ea',
    kindFilter: 'title',
    builtinType: 'lowerthirds',
    description: 'Titles, lower thirds, and text graphics'
  },
  {
    id: 'projector',
    label: 'PROJECTOR/NDI',
    color: '#0288d1',
    kindFilter: 'screen_ndi',
    builtinType: 'projector',
    description: 'Screen captures and NDI network inputs'
  },
  {
    id: 'bibleshow',
    label: 'BIBLE SHOW',
    color: '#4338ca',
    kindFilter: 'bibleshow',
    builtinType: 'bibleshow',
    description: 'Bible scriptures, hymns, and worship songs'
  },
  {
    id: 'newassets',
    label: 'NEW ASSETS',
    color: '#db2777',
    builtinType: 'newassets',
    description: 'Newly added files, colors, and media assets'
  }
]

/**
 * Resolves the complete list of categories for the project.
 * If the operator has custom categories or edited any categories, their saved list is returned.
 * If older project has saved custom categories without defaults, defaults are prepended so nothing is lost.
 */
export function resolveCategories(customCategories?: CustomCategoryDef[] | null): CustomCategoryDef[] {
  if (!customCategories || customCategories.length === 0) {
    return DEFAULT_CATEGORIES.map((c) => ({ ...c }))
  }

  // Backwards compatibility: If an older session had saved custom categories
  // that do not contain any of the default category IDs or builtinTypes,
  // prepend DEFAULT_CATEGORIES so existing standard tabs don't disappear.
  const hasAnyDefault = customCategories.some((c) =>
    DEFAULT_CATEGORIES.some((d) => d.id === c.id || (d.builtinType && d.builtinType === c.builtinType))
  )
  if (!hasAnyDefault) {
    return [...DEFAULT_CATEGORIES.map((c) => ({ ...c })), ...customCategories]
  }

  return customCategories
}

/**
 * Checks whether an input matches a given category's criteria.
 */
export function matchesCategory(cat: CustomCategoryDef, input: InputDefinition): boolean {
  // 1. Check Kind Filter or Built-in Preset Filter
  const kind = cat.kindFilter
  if (kind) {
    if (kind === 'media') {
      if (input.kind !== 'file' && input.kind !== 'image') return false
    } else if (kind === 'screen_ndi') {
      if (input.kind !== 'screen' && input.kind !== 'ndi') return false
    } else if (kind === 'bibleshow') {
      const isBibleOrSong =
        Boolean(input.source.scripture) ||
        Boolean(input.source.song) ||
        (input.kind === 'title' && /bible|scripture|song|verse|hymn|worship/i.test(input.name))
      if (!isBibleOrSong) return false
    } else {
      if (input.kind !== kind) return false
    }
  } else if (cat.builtinType) {
    switch (cat.builtinType) {
      case 'all':
      case 'recent':
        // Accept any kind
        break
      case 'cameras':
        if (input.kind !== 'camera') return false
        break
      case 'mic':
        if (input.kind !== 'audio') return false
        break
      case 'content':
        if (input.kind !== 'file' && input.kind !== 'image') return false
        break
      case 'lowerthirds':
        if (input.kind !== 'title') return false
        break
      case 'projector':
        if (input.kind !== 'screen' && input.kind !== 'ndi') return false
        break
      case 'bibleshow': {
        const isBibleOrSong =
          Boolean(input.source.scripture) ||
          Boolean(input.source.song) ||
          (input.kind === 'title' && /bible|scripture|song|verse|hymn|worship/i.test(input.name))
        if (!isBibleOrSong) return false
        break
      }
      case 'newassets':
        if (input.kind !== 'file' && input.kind !== 'image' && input.kind !== 'colour') return false
        break
    }
  }

  // 2. Check Name Substring Filter
  if (cat.namePattern && cat.namePattern.trim().length > 0) {
    const pattern = cat.namePattern.trim().toLowerCase()
    if (!input.name.toLowerCase().includes(pattern)) {
      return false
    }
  }

  return true
}

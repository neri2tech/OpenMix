import type { ComponentType } from 'react'
import type { InputKind } from '@shared/types'
import {
  IconCamera,
  IconMonitor,
  IconVideo,
  IconVolumeMax,
  IconImage,
  IconLayers,
  IconRadio,
  IconBook,
  IconMusic,
  IconFolder,
  IconPalette,
  IconType,
  IconMic,
  IconRecent,
  IconSignal
} from '../components/icons/UntitledIcons'

export type SourceGroupId = 'recent' | 'capture' | 'media' | 'production' | 'presentation'

export interface SourceGroupInfo {
  id: SourceGroupId
  title: string
  description: string
}

export const SOURCE_GROUPS: SourceGroupInfo[] = [
  { id: 'recent', title: 'Recently Used', description: 'Quick access to previous configurations and inputs' },
  { id: 'capture', title: 'Capture & Live', description: 'Physical capture cards, cameras, NDI, and live network streams' },
  { id: 'media', title: 'Media', description: 'Local video files, audio tracks, pictures, and playlist engines' },
  { id: 'production', title: 'Production', description: 'Compositing, titles, delay buffers, web feeds, and virtual sets' },
  { id: 'presentation', title: 'Presentation', description: 'Worship lyrics, scripture passages, and broadcast countdowns' }
]

export interface SourceValidationResult {
  valid: boolean
  errors: string[]
  warnings: string[]
}

export interface SourceCategoryMeta {
  id: string
  label: string
  group: SourceGroupId
  defaultKind: InputKind
  icon: ComponentType<{ size?: number; className?: string; color?: string }>
  badge?: string
  description: string
  capabilities: {
    supported: boolean
    livePreview: boolean
    hardwareRequired: boolean
    unsupportedReason?: string
  }
}

export const SOURCE_CATEGORIES: SourceCategoryMeta[] = [
  // Recent
  {
    id: 'recent',
    label: 'Recent',
    group: 'recent',
    defaultKind: 'file',
    icon: IconRecent,
    badge: 'History',
    description: 'Recently used inputs and reusable source presets',
    capabilities: { supported: true, livePreview: true, hardwareRequired: false }
  },

  // Capture & Live
  {
    id: 'camera',
    label: 'Camera',
    group: 'capture',
    defaultKind: 'camera',
    icon: IconCamera,
    badge: 'DirectShow',
    description: 'USB webcams, HDMI/SDI capture cards, and Cam Link devices',
    capabilities: { supported: true, livePreview: true, hardwareRequired: true }
  },
  {
    id: 'ndi-desktop',
    label: 'NDI / Desktop Capture',
    group: 'capture',
    defaultKind: 'screen',
    icon: IconMonitor,
    badge: 'LAN / WGC',
    description: 'Network Device Interface (NDI) feeds and high-frame-rate display/window capture',
    capabilities: { supported: true, livePreview: true, hardwareRequired: false }
  },
  {
    id: 'stream',
    label: 'Stream / SRT',
    group: 'capture',
    defaultKind: 'stream',
    icon: IconSignal,
    badge: 'SRT / RTMP',
    description: 'Live network ingest from RTMP, RTSP, HLS, or low-latency Secure Reliable Transport (SRT)',
    capabilities: { supported: true, livePreview: true, hardwareRequired: false }
  },
  {
    id: 'call',
    label: 'Video Call',
    group: 'capture',
    defaultKind: 'call',
    icon: IconRadio,
    badge: 'WebRTC',
    description: 'Remote participant video and audio with return program monitoring',
    capabilities: {
      supported: true,
      livePreview: true,
      hardwareRequired: false,
      unsupportedReason: 'Requires local WebRTC guest room server or relay token for external participants.'
    }
  },
  {
    id: 'audio',
    label: 'Audio Input',
    group: 'capture',
    defaultKind: 'audio',
    icon: IconMic,
    badge: 'CoreAudio',
    description: 'Microphones, USB interfaces, mixers, and line inputs with live VU meters',
    capabilities: { supported: true, livePreview: true, hardwareRequired: true }
  },

  // Media
  {
    id: 'video',
    label: 'Video',
    group: 'media',
    defaultKind: 'file',
    icon: IconVideo,
    badge: 'FFmpeg',
    description: 'Local video files with hardware-accelerated playback and looping (MP4, MKV, MOV, TS)',
    capabilities: { supported: true, livePreview: true, hardwareRequired: false }
  },
  {
    id: 'audio-file',
    label: 'Audio File',
    group: 'media',
    defaultKind: 'file',
    icon: IconVolumeMax,
    badge: 'DSP',
    description: 'Dedicated audio tracks, background music, stingers, and sound cues (MP3, WAV, AAC, FLAC)',
    capabilities: { supported: true, livePreview: true, hardwareRequired: false }
  },
  {
    id: 'image',
    label: 'Image',
    group: 'media',
    defaultKind: 'image',
    icon: IconImage,
    badge: 'Raster',
    description: 'Static graphics, logos, posters, and lower-third backdrops (PNG, JPG, WEBP, SVG)',
    capabilities: { supported: true, livePreview: true, hardwareRequired: false }
  },
  {
    id: 'photos',
    label: 'Photos / SlideShow',
    group: 'media',
    defaultKind: 'photos',
    icon: IconImage,
    badge: 'Sequence',
    description: 'Automated photo slideshows and image directories with transitions and timing',
    capabilities: { supported: true, livePreview: true, hardwareRequired: false }
  },
  {
    id: 'playlist',
    label: 'List / Playlist',
    group: 'media',
    defaultKind: 'playlist',
    icon: IconFolder,
    badge: 'Sequence',
    description: 'Ordered multi-clip media playlists with automatic or manual clip advancement',
    capabilities: { supported: true, livePreview: true, hardwareRequired: false }
  },

  // Production
  {
    id: 'videodelay',
    label: 'Video Delay',
    group: 'production',
    defaultKind: 'videodelay',
    icon: IconRecent,
    badge: 'Replay Buffer',
    description: 'Time-delayed playback buffer for instant replay and broadcast delay',
    capabilities: { supported: true, livePreview: true, hardwareRequired: false }
  },
  {
    id: 'virtualset',
    label: 'Virtual Set',
    group: 'production',
    defaultKind: 'virtualset',
    icon: IconLayers,
    badge: '2D Composite',
    description: 'Composited 2D virtual studio with talent placement, monitors, and camera zoom presets',
    capabilities: { supported: true, livePreview: true, hardwareRequired: false }
  },
  {
    id: 'multiview',
    label: 'MultiView / Split',
    group: 'production',
    defaultKind: 'multiview',
    icon: IconLayers,
    badge: 'Compositor',
    description: 'Split screen, Picture-in-Picture (PiP), interview side-by-side, and grid matrices',
    capabilities: { supported: true, livePreview: true, hardwareRequired: false }
  },
  {
    id: 'colour',
    label: 'Colour / Bars',
    group: 'production',
    defaultKind: 'colour',
    icon: IconPalette,
    badge: 'Generator',
    description: 'Solid mattes, linear/radial gradients, and SMPTE/EBU broadcast color test bars',
    capabilities: { supported: true, livePreview: true, hardwareRequired: false }
  },
  {
    id: 'title',
    label: 'Title / XAML',
    group: 'production',
    defaultKind: 'title',
    icon: IconType,
    badge: 'GT Graphics',
    description: 'Lower thirds, tickers, headline banners, and animated OpenMix GT graphics',
    capabilities: { supported: true, livePreview: true, hardwareRequired: false }
  },
  {
    id: 'browser',
    label: 'Web Browser',
    group: 'production',
    defaultKind: 'browser',
    icon: IconMonitor,
    badge: 'Chromium',
    description: 'Live interactive webpage overlays, HTML scoreboards, and web widget renderers',
    capabilities: { supported: true, livePreview: true, hardwareRequired: false }
  },

  // Presentation
  {
    id: 'bible',
    label: 'Bible / Scripture',
    group: 'presentation',
    defaultKind: 'title',
    icon: IconBook,
    badge: 'Scripture',
    description: 'Instant scripture lookup across translations with lower-third and fullscreen layouts',
    capabilities: { supported: true, livePreview: true, hardwareRequired: false }
  },
  {
    id: 'song',
    label: 'Song / Worship',
    group: 'presentation',
    defaultKind: 'title',
    icon: IconMusic,
    badge: 'Worship',
    description: 'Lyrics presenter with multi-slide hymns, modern themes, and live output projection',
    capabilities: { supported: true, livePreview: true, hardwareRequired: false }
  },
  {
    id: 'countdown',
    label: 'Countdown',
    group: 'presentation',
    defaultKind: 'countdown',
    icon: IconRecent,
    badge: 'Timer',
    description: 'Broadcast timers, count-up clocks, and service start countdowns with trigger actions',
    capabilities: { supported: true, livePreview: true, hardwareRequired: false }
  }
]

export function getCategoryById(id: string): SourceCategoryMeta {
  const found = SOURCE_CATEGORIES.find((c) => c.id === id)
  return found ?? SOURCE_CATEGORIES[1] // default to Camera
}

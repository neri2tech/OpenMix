import type { SVGProps, ComponentType } from 'react'
import {
  Camera01Icon,
  VideoRecorderIcon,
  Monitor01Icon,
  StopCircleIcon,
  VolumeMaxIcon,
  VolumeMinIcon,
  VolumeXIcon,
  Microphone01Icon,
  MicrophoneOff01Icon,
  Settings01Icon,
  Sliders01Icon,
  PlusIcon,
  FolderIcon,
  Save01Icon,
  HelpCircleIcon,
  Maximize01Icon,
  Minimize01Icon,
  Lock01Icon,
  LockUnlocked01Icon,
  XCloseIcon,
  Scissors01Icon,
  ClockIcon,
  SearchSmIcon,
  PaletteIcon,
  Type01Icon,
  CheckCircleIcon,
  AlertCircleIcon,
  PodcastIcon,
  Signal01Icon,
  ZapIcon,
  Image01Icon,
  Recording01Icon,
  Film01Icon,
  GridDotsBottomIcon,
  LayersTwo01Icon,
  ReverseLeftIcon,
  BookOpen01Icon,
  MusicNote01Icon
} from '@untitledui-icons/react/line'

export interface IconProps extends SVGProps<SVGSVGElement> {
  size?: number | string
  className?: string
  color?: string
}

function createIcon(Component: ComponentType<SVGProps<SVGSVGElement>>) {
  return function IconWrapper({ size = 16, className = '', color = 'currentColor', style, ...props }: IconProps) {
    return (
      <Component
        width={size}
        height={size}
        className={className}
        color={color}
        stroke={color}
        style={{ display: 'inline-block', verticalAlign: 'middle', flexShrink: 0, ...style }}
        {...props}
      />
    )
  }
}

// Re-export wrapped icons with standard 16x16 size and flexible props
export const IconCamera = createIcon(Camera01Icon)
export const IconVideo = createIcon(Film01Icon)
export const IconVideoRecorder = createIcon(VideoRecorderIcon)
export const IconMonitor = createIcon(Monitor01Icon)
// Custom solid broadcast-grade playback, pause, and loop icons for maximum visibility
export function IconPlay({ size = 16, className = '', color = 'currentColor', style, ...props }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill={color}
      className={className}
      style={{ display: 'inline-block', verticalAlign: 'middle', flexShrink: 0, ...style }}
      {...props}
    >
      <path d="M6 3.88a1.25 1.25 0 0 1 1.88-1.08l12.75 7.37a1.25 1.25 0 0 1 0 2.16l-12.75 7.37a1.25 1.25 0 0 1-1.88-1.08V3.88z" />
    </svg>
  )
}

export function IconPause({ size = 16, className = '', color = 'currentColor', style, ...props }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill={color}
      className={className}
      style={{ display: 'inline-block', verticalAlign: 'middle', flexShrink: 0, ...style }}
      {...props}
    >
      <rect x="5.5" y="3.5" width="4.5" height="17" rx="1.5" />
      <rect x="14" y="3.5" width="4.5" height="17" rx="1.5" />
    </svg>
  )
}

export function IconLoop({ size = 16, className = '', color = 'currentColor', style, ...props }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth="2.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      style={{ display: 'inline-block', verticalAlign: 'middle', flexShrink: 0, ...style }}
      {...props}
    >
      <path d="M21 12a9 9 0 0 0-15.3-6.36L3 8" />
      <path d="M3 3v5h5" />
      <path d="M3 12a9 9 0 0 0 15.3 6.36L21 16" />
      <path d="M21 21v-5h-5" />
    </svg>
  )
}
export const IconStop = createIcon(StopCircleIcon)
export const IconVolumeMax = createIcon(VolumeMaxIcon)
export const IconVolumeMin = createIcon(VolumeMinIcon)
export const IconVolumeMute = createIcon(VolumeXIcon)
export const IconMic = createIcon(Microphone01Icon)
export const IconMicOff = createIcon(MicrophoneOff01Icon)
export const IconSettings = createIcon(Settings01Icon)
export const IconSliders = createIcon(Sliders01Icon)
export const IconPlus = createIcon(PlusIcon)
export const IconFolder = createIcon(FolderIcon)
export const IconSave = createIcon(Save01Icon)
export const IconHelp = createIcon(HelpCircleIcon)
export const IconMaximize = createIcon(Maximize01Icon)
export const IconMinimize = createIcon(Minimize01Icon)
export const IconLock = createIcon(Lock01Icon)
export const IconUnlock = createIcon(LockUnlocked01Icon)
export const IconClose = createIcon(XCloseIcon)
export const IconCut = createIcon(Scissors01Icon)
export const IconRecent = createIcon(ClockIcon)
export const IconSearch = createIcon(SearchSmIcon)
export const IconPalette = createIcon(PaletteIcon)
export const IconType = createIcon(Type01Icon)
export const IconCheck = createIcon(CheckCircleIcon)
export const IconAlert = createIcon(AlertCircleIcon)
export const IconRadio = createIcon(PodcastIcon)
export const IconSignal = createIcon(Signal01Icon)
export const IconZap = createIcon(ZapIcon)
export const IconImage = createIcon(Image01Icon)
export const IconRecord = createIcon(Recording01Icon)
export const IconGrid = createIcon(GridDotsBottomIcon)
export const IconLayers = createIcon(LayersTwo01Icon)
export const IconUndo = createIcon(ReverseLeftIcon)
export const IconBook = createIcon(BookOpen01Icon)
export const IconMusic = createIcon(MusicNote01Icon)

export function IconSun({ size = 14, style, ...props }: IconProps): React.JSX.Element {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      style={style}
      {...props}
    >
      <circle cx="12" cy="12" r="5" />
      <line x1="12" y1="1" x2="12" y2="3" />
      <line x1="12" y1="21" x2="12" y2="23" />
      <line x1="4.22" y1="4.22" x2="5.64" y2="5.64" />
      <line x1="18.36" y1="18.36" x2="19.78" y2="19.78" />
      <line x1="1" y1="12" x2="3" y2="12" />
      <line x1="21" y1="12" x2="23" y2="12" />
      <line x1="4.22" y1="19.78" x2="5.64" y2="18.36" />
      <line x1="18.36" y1="5.64" x2="19.78" y2="4.22" />
    </svg>
  )
}

export function IconMoon({ size = 14, style, ...props }: IconProps): React.JSX.Element {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      style={style}
      {...props}
    >
      <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
    </svg>
  )
}

export function IconStar({ size = 14, filled = false, style, ...props }: IconProps & { filled?: boolean }): React.JSX.Element {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill={filled ? 'currentColor' : 'none'}
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      style={style}
      {...props}
    >
      <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
    </svg>
  )
}

export function IconHeart({ size = 14, filled = false, style, ...props }: IconProps & { filled?: boolean }): React.JSX.Element {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill={filled ? 'currentColor' : 'none'}
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      style={style}
      {...props}
    >
      <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" />
    </svg>
  )
}

export default {
  IconCamera,
  IconVideo,
  IconVideoRecorder,
  IconMonitor,
  IconPlay,
  IconPause,
  IconStop,
  IconVolumeMax,
  IconVolumeMin,
  IconVolumeMute,
  IconMic,
  IconMicOff,
  IconSettings,
  IconSliders,
  IconPlus,
  IconFolder,
  IconSave,
  IconHelp,
  IconMaximize,
  IconMinimize,
  IconLock,
  IconUnlock,
  IconClose,
  IconCut,
  IconLoop,
  IconRecent,
  IconSearch,
  IconPalette,
  IconType,
  IconCheck,
  IconAlert,
  IconRadio,
  IconSignal,
  IconZap,
  IconImage,
  IconRecord,
  IconGrid,
  IconLayers
}

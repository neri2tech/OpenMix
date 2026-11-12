/**
 * OpenMix Custom GT Titles Library & Storage Engine
 *
 * Provides full persistence, serialization, and high-framerate vector/canvas rendering
 * for custom user-created titles, lower thirds, tickers, scoreboards, and graphics.
 *
 * Supports:
 * - Full Typography Customization (Font Family, Weight, Italic, Tracking/Letter Spacing,
 *   Text Outline/Stroke, Drop Shadows, Linear Gradients, Text Transforms)
 * - Custom Images, Headshots & Logos (with Aspect Ratio Fit, Border Radius, Opacity)
 * - Custom Shapes & Accent Bars (Gradients, Skew, Rounded Corners, Borders)
 * - Real-time synchronization across Add Input Dialog, Title Editor, and GT Title Designer.
 */

import type { GtTitleData } from '@shared/types'
import type { GtTabCategory, GtTitlePreset } from './gtTitlePresets'

/** Animations supported by the GT Designer preview renderer. */
export type DesignerAnimation =
  | 'none'
  | 'fade'
  | 'fly-left'
  | 'fly-bottom'
  | 'zoom'
  | 'wipe'
  | 'slide'
  | 'rotate'

export interface DesignerLayer {
  id: string
  name: string
  type: 'text' | 'shape' | 'ticker' | 'timer' | 'scoreboard' | 'image'
  text?: string
  subtext?: string
  x: number // percent 0-1
  y: number // percent 0-1
  width: number // percent 0-1
  height: number // percent 0-1
  color: string
  backgroundColor: string
  accentColor?: string
  fontSize: number
  fontFamily: string
  fontWeight: string
  align: 'left' | 'center' | 'right'
  borderRadius: number
  skew: number
  visible: boolean
  locked: boolean
  /** Legacy Transition In field retained for existing saved titles. */
  animation: DesignerAnimation

  // GT Designer animation extensions
  transitionIn?: DesignerAnimation
  transitionOut?: DesignerAnimation
  continuousAnimation?: DesignerAnimation
  animationDuration?: number
  animationDelay?: number
  animationDirection?: 'left' | 'right' | 'top' | 'bottom'
  animationEasing?: 'linear' | 'ease-in' | 'ease-out' | 'ease-in-out'

  // Typography extensions
  italic?: boolean
  textTransform?: 'none' | 'uppercase' | 'lowercase' | 'capitalize'
  letterSpacing?: number
  strokeColor?: string
  strokeWidth?: number
  shadowColor?: string
  shadowBlur?: number
  shadowOffsetX?: number
  shadowOffsetY?: number

  // Gradient & Styling extensions
  gradientEnabled?: boolean
  gradientColor2?: string
  gradientAngle?: number
  borderColor?: string
  borderWidth?: number
  opacity?: number

  // Image & Logo extensions
  imageSrc?: string
  imageFit?: 'contain' | 'cover' | 'stretch'
}

export interface CustomGtTitle {
  id: string
  name: string
  category?: GtTabCategory
  headline: string
  description: string
  primaryColor: string
  accentColor: string
  backgroundColor: string
  layers: DesignerLayer[]
  createdAt: number
  modifiedAt: number
}

const STORAGE_KEY = 'openmix_custom_gt_titles'
const CHANGE_EVENT = 'openmix:custom_titles_changed'

/** Image element cache for smooth canvas redraws */
const imageCache = new Map<string, HTMLImageElement>()

function getImage(src: string): HTMLImageElement | null {
  if (!src) return null
  let img = imageCache.get(src)
  if (!img) {
    img = new Image()
    img.crossOrigin = 'anonymous'
    img.src = src
    imageCache.set(src, img)
  }
  return img.complete && img.naturalWidth > 0 ? img : null
}

/** Built-in initial custom starter templates */
const DEFAULT_STARTER_CUSTOM_TITLES: CustomGtTitle[] = [
  {
    id: 'custom-title-deluxe-navy',
    name: 'Custom Deluxe Lower Third',
    category: 'Custom',
    headline: 'JONATHAN EDWARDS',
    description: 'Senior Director of Production & Media',
    primaryColor: '#ffffff',
    accentColor: '#f59e0b',
    backgroundColor: '#0f172a',
    createdAt: 1700000000000,
    modifiedAt: 1700000000000,
    layers: [
      {
        id: 'bg-banner',
        name: 'Accent Backing',
        type: 'shape',
        x: 0.08,
        y: 0.77,
        width: 0.54,
        height: 0.13,
        color: '#ffffff',
        backgroundColor: '#0f172a',
        accentColor: '#f59e0b',
        fontSize: 14,
        fontFamily: 'Montserrat, sans-serif',
        fontWeight: '700',
        align: 'left',
        borderRadius: 4,
        skew: -4,
        visible: true,
        locked: false,
        animation: 'fly-left',
        borderColor: '#f59e0b',
        borderWidth: 2,
        shadowColor: 'rgba(0, 0, 0, 0.65)',
        shadowBlur: 14,
        shadowOffsetX: 4,
        shadowOffsetY: 6
      },
      {
        id: 'gold-accent-strip',
        name: 'Gold Accent Bar',
        type: 'shape',
        x: 0.08,
        y: 0.77,
        width: 0.012,
        height: 0.13,
        color: '#ffffff',
        backgroundColor: '#f59e0b',
        fontSize: 14,
        fontFamily: 'Montserrat, sans-serif',
        fontWeight: '700',
        align: 'left',
        borderRadius: 2,
        skew: -4,
        visible: true,
        locked: false,
        animation: 'fly-left'
      },
      {
        id: 'txt-headline',
        name: 'Headline',
        type: 'text',
        text: 'JONATHAN EDWARDS',
        x: 0.11,
        y: 0.785,
        width: 0.48,
        height: 0.055,
        color: '#ffffff',
        backgroundColor: 'transparent',
        fontSize: 38,
        fontFamily: 'Montserrat, sans-serif',
        fontWeight: '800',
        align: 'left',
        borderRadius: 0,
        skew: 0,
        visible: true,
        locked: false,
        animation: 'fade',
        letterSpacing: 2,
        textTransform: 'uppercase',
        shadowColor: 'rgba(0, 0, 0, 0.75)',
        shadowBlur: 8,
        shadowOffsetX: 2,
        shadowOffsetY: 2
      },
      {
        id: 'txt-subtext',
        name: 'Subtext',
        type: 'text',
        text: 'Senior Director of Production & Media',
        x: 0.11,
        y: 0.845,
        width: 0.48,
        height: 0.04,
        color: '#f59e0b',
        backgroundColor: 'transparent',
        fontSize: 22,
        fontFamily: 'Inter, sans-serif',
        fontWeight: '600',
        align: 'left',
        borderRadius: 0,
        skew: 0,
        visible: true,
        locked: false,
        animation: 'fade'
      }
    ]
  },
  {
    id: 'custom-title-breaking-ribbon',
    name: 'Custom Breaking News Alert',
    category: 'Custom',
    headline: 'BREAKING NEWS: SPECIAL BROADCAST REPORT',
    description: 'Developing story coming live from our regional field correspondents',
    primaryColor: '#ffffff',
    accentColor: '#facc15',
    backgroundColor: '#b91c1c',
    createdAt: 1700000001000,
    modifiedAt: 1700000001000,
    layers: [
      {
        id: 'bg-banner',
        name: 'Red Alert Ribbon',
        type: 'shape',
        x: 0.04,
        y: 0.79,
        width: 0.92,
        height: 0.12,
        color: '#ffffff',
        backgroundColor: '#b91c1c',
        accentColor: '#facc15',
        fontSize: 14,
        fontFamily: 'Impact, sans-serif',
        fontWeight: '700',
        align: 'left',
        borderRadius: 3,
        skew: 0,
        visible: true,
        locked: false,
        animation: 'fly-left',
        gradientEnabled: true,
        gradientColor2: '#7f1d1d',
        gradientAngle: 90,
        shadowColor: 'rgba(0,0,0,0.8)',
        shadowBlur: 16,
        shadowOffsetX: 0,
        shadowOffsetY: 6
      },
      {
        id: 'badge-pill',
        name: 'Alert Badge',
        type: 'shape',
        x: 0.06,
        y: 0.805,
        width: 0.12,
        height: 0.04,
        color: '#000000',
        backgroundColor: '#facc15',
        fontSize: 14,
        fontFamily: 'Impact, sans-serif',
        fontWeight: '900',
        align: 'center',
        borderRadius: 3,
        skew: 0,
        visible: true,
        locked: false,
        animation: 'fade'
      },
      {
        id: 'badge-text',
        name: 'Badge Text',
        type: 'text',
        text: 'BREAKING',
        x: 0.06,
        y: 0.805,
        width: 0.12,
        height: 0.04,
        color: '#000000',
        backgroundColor: 'transparent',
        fontSize: 22,
        fontFamily: 'Impact, sans-serif',
        fontWeight: '900',
        align: 'center',
        borderRadius: 0,
        skew: 0,
        visible: true,
        locked: false,
        animation: 'fade',
        letterSpacing: 2
      },
      {
        id: 'txt-headline',
        name: 'Headline',
        type: 'text',
        text: 'SPECIAL BROADCAST REPORT',
        x: 0.19,
        y: 0.805,
        width: 0.74,
        height: 0.045,
        color: '#ffffff',
        backgroundColor: 'transparent',
        fontSize: 32,
        fontFamily: 'Oswald, sans-serif',
        fontWeight: '800',
        align: 'left',
        borderRadius: 0,
        skew: 0,
        visible: true,
        locked: false,
        animation: 'fade',
        letterSpacing: 1.5,
        textTransform: 'uppercase'
      },
      {
        id: 'txt-desc',
        name: 'Subtext Crawl',
        type: 'ticker',
        text: 'DEVELOPING STORY: Live updates arriving from international news desk · Market indices surge +420 pts · Stay tuned for immediate press conference',
        x: 0.06,
        y: 0.855,
        width: 0.88,
        height: 0.038,
        color: '#fef08a',
        backgroundColor: 'transparent',
        fontSize: 20,
        fontFamily: 'Inter, sans-serif',
        fontWeight: '600',
        align: 'left',
        borderRadius: 0,
        skew: 0,
        visible: true,
        locked: false,
        animation: 'fade'
      }
    ]
  }
]

/** Get all custom GT titles stored in browser localStorage */
export function getCustomGtTitles(): CustomGtTitle[] {
  if (typeof localStorage === 'undefined') return DEFAULT_STARTER_CUSTOM_TITLES
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) {
      // Seed starter titles
      localStorage.setItem(STORAGE_KEY, JSON.stringify(DEFAULT_STARTER_CUSTOM_TITLES))
      return DEFAULT_STARTER_CUSTOM_TITLES
    }
    const parsed = JSON.parse(raw) as CustomGtTitle[]
    if (Array.isArray(parsed) && parsed.length > 0) {
      return parsed
    }
    return DEFAULT_STARTER_CUSTOM_TITLES
  } catch {
    return DEFAULT_STARTER_CUSTOM_TITLES
  }
}

/** Save or update a custom GT title */
export function saveCustomGtTitle(item: CustomGtTitle): void {
  if (typeof localStorage === 'undefined') return
  try {
    const existing = getCustomGtTitles()
    const idx = existing.findIndex((t) => t.id === item.id)
    let updated: CustomGtTitle[]
    if (idx >= 0) {
      updated = [...existing]
      updated[idx] = { ...item, modifiedAt: Date.now() }
    } else {
      updated = [
        {
          ...item,
          category: 'Custom',
          createdAt: item.createdAt || Date.now(),
          modifiedAt: Date.now()
        },
        ...existing
      ]
    }
    localStorage.setItem(STORAGE_KEY, JSON.stringify(updated))
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent(CHANGE_EVENT, { detail: { updatedItem: item } }))
    }
  } catch (err) {
    console.error('Failed to save custom title:', err)
  }
}

/** Delete a custom GT title by id */
export function deleteCustomGtTitle(id: string): void {
  if (typeof localStorage === 'undefined') return
  try {
    const existing = getCustomGtTitles()
    const updated = existing.filter((t) => t.id !== id)
    localStorage.setItem(STORAGE_KEY, JSON.stringify(updated))
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent(CHANGE_EVENT, { detail: { deletedId: id } }))
    }
  } catch (err) {
    console.error('Failed to delete custom title:', err)
  }
}

/** Subscribe to live updates of custom titles */
export function subscribeCustomGtTitles(callback: () => void): () => void {
  if (typeof window === 'undefined') return () => {}
  const handler = (): void => callback()
  window.addEventListener(CHANGE_EVENT, handler)
  window.addEventListener('storage', handler)
  return () => {
    window.removeEventListener(CHANGE_EVENT, handler)
    window.removeEventListener('storage', handler)
  }
}

/** Helper to draw rounded rectangle */
function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const radius = Math.min(r, w / 2, h / 2)
  if (radius <= 0) {
    ctx.rect(x, y, w, h)
    return
  }
  ctx.beginPath()
  ctx.moveTo(x + radius, y)
  ctx.lineTo(x + w - radius, y)
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius)
  ctx.lineTo(x + w, y + h - radius)
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h)
  ctx.lineTo(x + radius, y + h)
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius)
  ctx.lineTo(x, y + radius)
  ctx.quadraticCurveTo(x, y, x + radius, y)
  ctx.closePath()
}

const DESIGNER_ANIMATION_DURATION = 650

interface DesignerTransitionState {
  animation: DesignerAnimation
  entering: boolean
  progress: number
}

function clampAnimationProgress(progress: number): number {
  return Math.max(0, Math.min(1, progress))
}

function easeAnimationProgress(
  progress: number,
  easing: DesignerLayer['animationEasing'] = 'ease-out'
): number {
  const p = clampAnimationProgress(progress)
  switch (easing) {
    case 'linear':
      return p
    case 'ease-in':
      return p * p
    case 'ease-in-out':
      return p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2
    case 'ease-out':
    default:
      return 1 - Math.pow(1 - p, 3)
  }
}

function getAnimationDuration(layer: DesignerLayer): number {
  return Math.max(80, layer.animationDuration ?? DESIGNER_ANIMATION_DURATION)
}

function getTransitionState(layer: DesignerLayer, timeMs: number): DesignerTransitionState | null {
  const transitionIn = layer.transitionIn ?? layer.animation ?? 'none'
  const transitionOut = layer.transitionOut ?? 'none'
  const hasTransitionIn = transitionIn !== 'none'
  const hasTransitionOut = transitionOut !== 'none'

  // A stopped designer preview is deliberately rendered in its fully visible state.
  // This preserves the previous static-preview behavior for existing call sites.
  if (timeMs <= 0 || (!hasTransitionIn && !hasTransitionOut)) return null

  const duration = getAnimationDuration(layer)
  const delay = Math.max(0, layer.animationDelay ?? 0)
  if (timeMs <= delay) return null

  const cycleDuration = duration * (1 + (hasTransitionIn ? 1 : 0) + (hasTransitionOut ? 1 : 0))
  let elapsed = (timeMs - delay) % cycleDuration

  if (hasTransitionIn) {
    if (elapsed < duration) {
      return {
        animation: transitionIn,
        entering: true,
        progress: easeAnimationProgress(elapsed / duration, layer.animationEasing)
      }
    }
    elapsed -= duration
  }

  // Keep the title visible between the two storyboard transitions.
  if (elapsed < duration) return null
  elapsed -= duration

  if (hasTransitionOut && elapsed < duration) {
    return {
      animation: transitionOut,
      entering: false,
      progress: easeAnimationProgress(elapsed / duration, layer.animationEasing)
    }
  }

  return null
}

function applyDirectionalOffset(
  ctx: CanvasRenderingContext2D,
  direction: DesignerLayer['animationDirection'],
  distance: number,
  defaultDirection: 'left' | 'right' | 'top' | 'bottom'
): void {
  const resolvedDirection = direction ?? defaultDirection
  if (resolvedDirection === 'left') ctx.translate(-distance, 0)
  if (resolvedDirection === 'right') ctx.translate(distance, 0)
  if (resolvedDirection === 'top') ctx.translate(0, -distance)
  if (resolvedDirection === 'bottom') ctx.translate(0, distance)
}

function applyWipeClip(
  ctx: CanvasRenderingContext2D,
  lx: number,
  ly: number,
  lw: number,
  lh: number,
  progress: number,
  entering: boolean,
  direction: DesignerLayer['animationDirection']
): void {
  const p = clampAnimationProgress(progress)
  const resolvedDirection = direction ?? 'left'
  const horizontal = resolvedDirection === 'left' || resolvedDirection === 'right'
  const revealed = (horizontal ? lw : lh) * (entering ? p : 1 - p)

  ctx.beginPath()
  if (resolvedDirection === 'right') {
    ctx.rect(lx + lw - revealed, ly, revealed, lh)
  } else if (resolvedDirection === 'top') {
    ctx.rect(lx, ly + lh - revealed, lw, revealed)
  } else if (resolvedDirection === 'bottom') {
    ctx.rect(lx, ly, lw, revealed)
  } else {
    ctx.rect(lx, ly, revealed, lh)
  }
  ctx.clip()
}

function applyTransitionAnimation(
  ctx: CanvasRenderingContext2D,
  layer: DesignerLayer,
  state: DesignerTransitionState,
  lx: number,
  ly: number,
  lw: number,
  lh: number
): void {
  const p = clampAnimationProgress(state.progress)
  const remaining = 1 - p

  switch (state.animation) {
    case 'fade':
      ctx.globalAlpha = (typeof ctx.globalAlpha === 'number' ? ctx.globalAlpha : 1) * (state.entering ? p : remaining)
      break
    case 'fly-left':
      applyDirectionalOffset(ctx, layer.animationDirection, (state.entering ? remaining : p) * lw, 'left')
      break
    case 'fly-bottom':
      applyDirectionalOffset(ctx, layer.animationDirection, (state.entering ? remaining : p) * lh, 'bottom')
      break
    case 'zoom': {
      const scale = state.entering ? 0.78 + p * 0.22 : 1 - p * 0.22
      ctx.translate(lx + lw / 2, ly + lh / 2)
      ctx.scale(scale, scale)
      ctx.translate(-(lx + lw / 2), -(ly + lh / 2))
      break
    }
    case 'wipe':
      applyWipeClip(ctx, lx, ly, lw, lh, p, state.entering, layer.animationDirection)
      break
    case 'slide':
      applyDirectionalOffset(ctx, layer.animationDirection, (state.entering ? remaining : p) * lw, 'right')
      break
    case 'rotate': {
      const direction = layer.animationDirection === 'left' || layer.animationDirection === 'top' ? -1 : 1
      const angle = direction * (state.entering ? remaining : p) * (Math.PI / 2)
      ctx.translate(lx + lw / 2, ly + lh / 2)
      ctx.rotate(angle)
      ctx.translate(-(lx + lw / 2), -(ly + lh / 2))
      break
    }
    case 'none':
    default:
      break
  }
}

function applyContinuousAnimation(
  ctx: CanvasRenderingContext2D,
  layer: DesignerLayer,
  timeMs: number,
  lx: number,
  ly: number,
  lw: number,
  lh: number
): void {
  const animation = layer.continuousAnimation
  if (!animation || animation === 'none' || timeMs <= 0) return

  const delay = Math.max(0, layer.animationDelay ?? 0)
  if (timeMs <= delay) return

  const duration = getAnimationDuration(layer)
  const phase = ((timeMs - delay) / duration) * Math.PI * 2
  if (animation === 'rotate') {
    const direction = layer.animationDirection === 'left' || layer.animationDirection === 'top' ? -1 : 1
    ctx.translate(lx + lw / 2, ly + lh / 2)
    ctx.rotate(direction * phase)
    ctx.translate(-(lx + lw / 2), -(ly + lh / 2))
  } else if (animation === 'slide') {
    const offset = Math.sin(phase) * Math.min(lw, lh) * 0.04
    const direction = layer.animationDirection === 'top' || layer.animationDirection === 'bottom' ? 'bottom' : 'right'
    applyDirectionalOffset(ctx, direction, offset, 'right')
  }
}

/**
 * Universal canvas renderer for DesignerLayer arrays.
 * Renders shapes, typography (weights, strokes, shadows, letter spacing),
 * images, tickers, clocks, and scoreboards.
 */
export function renderDesignerLayers(
  ctx: CanvasRenderingContext2D,
  layers: DesignerLayer[],
  width: number,
  height: number,
  timeMs: number = 0,
  data?: GtTitleData
): void {
  for (const layer of layers) {
    if (!layer.visible) continue

    const lx = layer.x * width
    const ly = layer.y * height
    const lw = layer.width * width
    const lh = layer.height * height

    ctx.save()

    // Layer Opacity
    if (typeof layer.opacity === 'number' && layer.opacity < 1) {
      ctx.globalAlpha = Math.max(0, Math.min(1, layer.opacity))
    }

    // Skew
    if (layer.skew && layer.skew !== 0) {
      ctx.transform(1, 0, Math.tan((layer.skew * Math.PI) / 180), 1, 0, 0)
    }

    // Shadow setup
    if (layer.shadowColor && (layer.shadowBlur || layer.shadowOffsetX || layer.shadowOffsetY)) {
      ctx.shadowColor = layer.shadowColor
      ctx.shadowBlur = layer.shadowBlur ?? 0
      ctx.shadowOffsetX = layer.shadowOffsetX ?? 0
      ctx.shadowOffsetY = layer.shadowOffsetY ?? 0
    }

    const transitionState = getTransitionState(layer, timeMs)
    if (transitionState) {
      applyTransitionAnimation(ctx, layer, transitionState, lx, ly, lw, lh)
    }
    applyContinuousAnimation(ctx, layer, timeMs, lx, ly, lw, lh)

    // 1. SHAPE / BACKGROUND FILL
    if (layer.type === 'shape' || (layer.backgroundColor && layer.backgroundColor !== 'transparent')) {
      if (layer.gradientEnabled && layer.gradientColor2) {
        const rad = ((layer.gradientAngle ?? 0) * Math.PI) / 180
        const gx1 = lx + lw / 2 - (Math.cos(rad) * lw) / 2
        const gy1 = ly + lh / 2 - (Math.sin(rad) * lh) / 2
        const gx2 = lx + lw / 2 + (Math.cos(rad) * lw) / 2
        const gy2 = ly + lh / 2 + (Math.sin(rad) * lh) / 2
        const grad = ctx.createLinearGradient(gx1, gy1, gx2, gy2)
        grad.addColorStop(0, layer.backgroundColor || '#1e3a8a')
        grad.addColorStop(1, layer.gradientColor2)
        ctx.fillStyle = grad
      } else {
        ctx.fillStyle = layer.backgroundColor || '#1e3a8a'
      }

      if (layer.borderRadius > 0) {
        drawRoundedRect(ctx, lx, ly, lw, lh, layer.borderRadius)
        ctx.fill()
      } else {
        ctx.fillRect(lx, ly, lw, lh)
      }

      // Border stroke
      if (layer.borderWidth && layer.borderWidth > 0 && layer.borderColor) {
        ctx.strokeStyle = layer.borderColor
        ctx.lineWidth = layer.borderWidth
        if (layer.borderRadius > 0) {
          drawRoundedRect(ctx, lx, ly, lw, lh, layer.borderRadius)
          ctx.stroke()
        } else {
          ctx.strokeRect(lx, ly, lw, lh)
        }
      }
    }

    // 2. IMAGE RENDERING
    if (layer.type === 'image') {
      const img = layer.imageSrc ? getImage(layer.imageSrc) : null
      if (img) {
        ctx.save()
        if (layer.borderRadius > 0) {
          drawRoundedRect(ctx, lx, ly, lw, lh, layer.borderRadius)
          ctx.clip()
        }
        const fit = layer.imageFit || 'cover'
        if (fit === 'stretch') {
          ctx.drawImage(img, lx, ly, lw, lh)
        } else if (fit === 'contain') {
          const scale = Math.min(lw / img.naturalWidth, lh / img.naturalHeight)
          const dw = img.naturalWidth * scale
          const dh = img.naturalHeight * scale
          const dx = lx + (lw - dw) / 2
          const dy = ly + (lh - dh) / 2
          ctx.drawImage(img, dx, dy, dw, dh)
        } else {
          // cover
          const scale = Math.max(lw / img.naturalWidth, lh / img.naturalHeight)
          const sw = lw / scale
          const sh = lh / scale
          const sx = (img.naturalWidth - sw) / 2
          const sy = (img.naturalHeight - sh) / 2
          ctx.drawImage(img, sx, sy, sw, sh, lx, ly, lw, lh)
        }
        ctx.restore()
      } else {
        // Placeholder
        ctx.fillStyle = 'rgba(30, 41, 59, 0.85)'
        drawRoundedRect(ctx, lx, ly, lw, lh, layer.borderRadius || 4)
        ctx.fill()
        ctx.strokeStyle = '#64748b'
        ctx.lineWidth = 1.5
        ctx.stroke()
        ctx.fillStyle = '#94a3b8'
        ctx.font = '600 12px "Segoe UI", sans-serif'
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'
        ctx.fillText(layer.text || 'IMAGE / LOGO', lx + lw / 2, ly + lh / 2)
      }
    }

    // 3. TEXT RENDERING
    if (layer.type === 'text') {
      let rawText = layer.text || ''
      // Live binding substitution if applicable
      if (layer.id.includes('headline') || layer.name.toLowerCase().includes('headline')) {
        rawText = data?.headline ?? rawText
      } else if (layer.id.includes('sub') || layer.id.includes('desc') || layer.name.toLowerCase().includes('desc')) {
        rawText = data?.description ?? rawText
      }

      if (rawText) {
        let displayText = rawText
        if (layer.textTransform === 'uppercase') {
          displayText = displayText.toUpperCase()
        } else if (layer.textTransform === 'lowercase') {
          displayText = displayText.toLowerCase()
        } else if (layer.textTransform === 'capitalize') {
          displayText = displayText.replace(/\b\w/g, (c) => c.toUpperCase())
        }

        const fontStyle = layer.italic ? 'italic ' : ''
        const fontWeight = layer.fontWeight || '700'
        const scaledFontSize = Math.round(layer.fontSize * (height / 1080))
        const fontFamily = layer.fontFamily || 'Segoe UI, sans-serif'
        ctx.font = `${fontStyle}${fontWeight} ${scaledFontSize}px "${fontFamily}"`
        ctx.textAlign = layer.align || 'left'
        ctx.textBaseline = 'middle'

        // Apply letter spacing if browser canvas supports it
        if (typeof layer.letterSpacing === 'number') {
          try {
            ;(ctx as unknown as { letterSpacing?: string }).letterSpacing = `${layer.letterSpacing}px`
          } catch {}
        }

        const textX =
          layer.align === 'center'
            ? lx + lw / 2
            : layer.align === 'right'
              ? lx + lw - 14
              : lx + 14
        const textY = ly + lh / 2

        // Stroke text outline
        if (layer.strokeWidth && layer.strokeWidth > 0 && layer.strokeColor) {
          ctx.strokeStyle = layer.strokeColor
          ctx.lineWidth = layer.strokeWidth
          ctx.strokeText(displayText, textX, textY)
        }

        // Fill text (solid or gradient)
        if (layer.gradientEnabled && layer.gradientColor2) {
          const grad = ctx.createLinearGradient(lx, ly, lx + lw, ly)
          grad.addColorStop(0, layer.color || '#ffffff')
          grad.addColorStop(1, layer.gradientColor2)
          ctx.fillStyle = grad
        } else {
          ctx.fillStyle = layer.color || '#ffffff'
        }
        ctx.fillText(displayText, textX, textY)
      }
    }

    // 4. TICKER CRAWL
    if (layer.type === 'ticker') {
      const crawlText = (data?.tickerText ?? layer.text ?? 'TICKER CRAWL').toUpperCase()
      const scaledFontSize = Math.round(layer.fontSize * (height / 1080))
      ctx.font = `${layer.fontWeight || '700'} ${scaledFontSize}px "${layer.fontFamily || 'Segoe UI'}"`
      ctx.textAlign = 'left'
      ctx.textBaseline = 'middle'
      ctx.fillStyle = layer.color || '#ffffff'

      const speed = data?.tickerSpeed ?? 0.12
      const crawlOffset = (timeMs * speed) % (width * 2)
      ctx.fillText(crawlText, lx + lw - crawlOffset, ly + lh / 2)
    }

    // 5. TIMER / CLOCK
    if (layer.type === 'timer') {
      const scaledFontSize = Math.round(layer.fontSize * (height / 1080))
      ctx.font = `bold ${scaledFontSize}px "Segoe UI", monospace`
      ctx.textAlign = layer.align || 'center'
      ctx.textBaseline = 'middle'
      ctx.fillStyle = layer.color || '#ffffff'

      const now = new Date()
      const timeStr = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}:${String(now.getSeconds()).padStart(2, '0')}`
      const textX = layer.align === 'center' ? lx + lw / 2 : lx + 14
      ctx.fillText(timeStr, textX, ly + lh / 2)
    }

    // 6. SCOREBOARD
    if (layer.type === 'scoreboard') {
      const homeTeam = data?.homeTeam ?? 'HOME'
      const awayTeam = data?.awayTeam ?? 'AWAY'
      const homeScore = data?.homeScore ?? 0
      const awayScore = data?.awayScore ?? 0
      const scaledFontSize = Math.round(layer.fontSize * (height / 1080))

      ctx.font = `bold ${scaledFontSize}px "Segoe UI", sans-serif`
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillStyle = layer.color || '#ffffff'
      ctx.fillText(`${homeTeam} ${homeScore}  -  ${awayScore} ${awayTeam}`, lx + lw / 2, ly + lh / 2)
    }

    ctx.restore()
  }
}

/** Convert a CustomGtTitle to a GtTitlePreset that plugs into any preset picker or preview */
export function customTitleToPreset(custom: CustomGtTitle): GtTitlePreset {
  return {
    id: custom.id,
    name: custom.name,
    category: 'Custom',
    headline: custom.headline,
    description: custom.description,
    primaryColor: custom.primaryColor,
    accentColor: custom.accentColor,
    backgroundColor: custom.backgroundColor,
    defaultData: {
      headline: custom.headline,
      description: custom.description,
      primaryColor: custom.primaryColor,
      accentColor: custom.accentColor,
      backgroundColor: custom.backgroundColor
    },
    draw: (ctx, width, height, timeMs, data) => {
      renderDesignerLayers(ctx, custom.layers, width, height, timeMs, data)
    }
  }
}

/** Get all custom titles mapped as GtTitlePreset instances */
export function getCustomGtPresets(): GtTitlePreset[] {
  const customList = getCustomGtTitles()
  return customList.map(customTitleToPreset)
}

/** Find a custom preset by ID */
export function findCustomPreset(id: string | undefined): GtTitlePreset | undefined {
  if (!id) return undefined
  const customList = getCustomGtTitles()
  const found = customList.find((c) => c.id === id)
  if (found) return customTitleToPreset(found)
  return undefined
}

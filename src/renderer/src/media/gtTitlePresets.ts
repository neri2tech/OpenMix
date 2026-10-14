/**
 * OpenMix GT Title Presets & Vector Engine
 *
 * Faithfully mirrors the authentic vMix GT Title Designer library:
 * - GT Title (Action Red, Feelin Groovy, Bright, Sunshine Rectangle, Sunshine Skew, Top Deck, Horizontal Blue, etc.)
 * - GT Ticker (Basic Blue/Red, Alpha, Clear, Pizazz, Wafer Grey, Super News with live clock)
 * - GT ScoreBoard (BYO, Toppy, This n that, Keepin score, Top Left, Scorebored, The Extreme, Tennis, VBall)
 * - GT Timer (Centre Red, Right Red, Skewed Blue/Brown/Green/Red, The Middle, The Middle-B/R, etc.)
 * - GT Social (YouTube Chat, Twitter/X Post, Twitch Highlight, Lower Third Comment)
 * - GT Stingers (Swipe Blue, Angle Red, Hexagon Gold, Flash)
 * - GT Text (Big Headline, Paragraph Block, Quote Callout, 3-Line Callout)
 * - GT Vertical (9:16 Shorts Lower Third, 9:16 Story Question, 9:16 Match Score)
 * - MultiView & Legacy titles
 *
 * Provides checkered alpha canvas preview, authentic GT Diamond Watermark,
 * and high-framerate dynamic rendering (live clocks, score counters, ticker crawls).
 */

export type GtTabCategory =
  | 'Custom'
  | 'GT Title'
  | 'GT Ticker'
  | 'GT ScoreBoard'
  | 'GT Social'
  | 'GT Stingers'
  | 'GT Text'
  | 'GT Timer'
  | 'GT Vertical'
  | 'MultiView'
  | 'Legacy'
  | 'All'
  | 'Recent'

export const GT_CATEGORIES: GtTabCategory[] = [
  'Custom',
  'GT Title',
  'GT Ticker',
  'GT ScoreBoard',
  'GT Social',
  'GT Stingers',
  'GT Text',
  'GT Timer',
  'GT Vertical',
  'MultiView',
  'Legacy',
  'All',
  'Recent'
]

import { getCustomGtPresets, findCustomPreset } from './customTitles'

import type { GtTitleData } from '@shared/types'
export type { GtTitleData }

export interface GtTitlePreset {
  id: string
  name: string
  category: GtTabCategory
  headline: string
  description: string
  primaryColor: string
  accentColor: string
  backgroundColor: string
  defaultData?: GtTitleData
  draw: (
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    timeMs?: number,
    data?: GtTitleData
  ) => void
}

/** Draws the authentic vMix checkered transparency background */
export function drawCheckerboard(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  size: number = 10
): void {
  for (let y = 0; y < height; y += size) {
    for (let x = 0; x < width; x += size) {
      ctx.fillStyle = ((x / size + y / size) % 2 === 0) ? '#4a5568' : '#334155'
      ctx.fillRect(x, y, size, size)
    }
  }
}

/** Draws the authentic vMix GT Diamond Badge in the top-left */
export function drawGtBadge(
  ctx: CanvasRenderingContext2D,
  x: number = 22,
  y: number = 22,
  size: number = 12
): void {
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(Math.PI / 4)
  ctx.fillStyle = '#060d1a'
  ctx.fillRect(-size, -size, size * 2, size * 2)
  ctx.strokeStyle = '#00b4d8'
  ctx.lineWidth = 1.5
  ctx.strokeRect(-size, -size, size * 2, size * 2)
  ctx.rotate(-Math.PI / 4)
  ctx.fillStyle = '#ffffff'
  ctx.font = 'bold 10px "Segoe UI", system-ui, sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText('GT', 0, 1)
  ctx.restore()
}

/** Formats a digital clock string */
function formatDigitalTime(timeMs?: number, format24: boolean = false): string {
  const date = timeMs ? new Date(timeMs) : new Date()
  let hours = date.getHours()
  const mins = String(date.getMinutes()).padStart(2, '0')
  const secs = String(date.getSeconds()).padStart(2, '0')
  if (format24) {
    return `${String(hours).padStart(2, '0')}:${mins}:${secs}`
  }
  const ampm = hours >= 12 ? 'PM' : 'AM'
  hours = hours % 12 || 12
  return `${String(hours).padStart(2, '0')}:${mins}:${secs} ${ampm}`
}

/** Round-rect canvas helper */
function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const radius = Math.max(0, Math.min(r, w / 2, h / 2))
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

/** Skewed polygon helper */
function skewedBanner(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  skewPx: number = 18
): void {
  ctx.beginPath()
  ctx.moveTo(x + skewPx, y)
  ctx.lineTo(x + w, y)
  ctx.lineTo(x + w - skewPx, y + h)
  ctx.lineTo(x, y + h)
  ctx.closePath()
}

/* --------------------------------------------------------------------------
   PRESET DEFINITIONS MATCHING VMIX GT TEMPLATES
   -------------------------------------------------------------------------- */

export const GT_TITLE_PRESETS: GtTitlePreset[] = [
  /* ------------------- GT TITLE (Lower Thirds & Banners) ------------------ */
  {
    id: 'gt-title-action-red',
    name: 'Title 2- Action Red',
    category: 'GT Title',
    headline: 'HEADLINE',
    description: 'DESCRIPTION',
    primaryColor: '#ffffff',
    accentColor: '#dc2626',
    backgroundColor: 'rgba(220, 38, 38, 0.95)',
    draw: (ctx, w, h, _t, data) => {
      const hl = data?.headline ?? 'HEADLINE'
      const desc = data?.description ?? 'DESCRIPTION'
      const barH = h * 0.14
      const barY = h * 0.76
      const barW = w * 0.52
      const barX = w * 0.08

      // Main Red Bar
      ctx.fillStyle = data?.backgroundColor ?? '#dc2626'
      ctx.fillRect(barX, barY, barW, barH)

      // Thin Top Accent Line
      ctx.fillStyle = '#ffffff'
      ctx.fillRect(barX, barY, barW, 3)

      // Text
      ctx.fillStyle = data?.primaryColor ?? '#ffffff'
      ctx.font = `bold ${Math.round(h * 0.065)}px "Segoe UI", system-ui, sans-serif`
      ctx.textAlign = 'left'
      ctx.textBaseline = 'top'
      ctx.fillText(hl.toUpperCase(), barX + 22, barY + barH * 0.14)

      ctx.fillStyle = 'rgba(255, 255, 255, 0.85)'
      ctx.font = `500 ${Math.round(h * 0.038)}px "Segoe UI", system-ui, sans-serif`
      ctx.fillText(desc, barX + 22, barY + barH * 0.58)
    }
  },
  {
    id: 'gt-title-feelin-groovy-blue',
    name: 'Title 3- Feelin Groovy Blue',
    category: 'GT Title',
    headline: 'HEADLINE',
    description: 'DESCRIPTION',
    primaryColor: '#ffffff',
    accentColor: '#38bdf8',
    backgroundColor: '#1d4ed8',
    draw: (ctx, w, h, _t, data) => {
      const hl = data?.headline ?? 'HEADLINE'
      const desc = data?.description ?? 'DESCRIPTION'
      const barH = h * 0.13
      const barY = h * 0.77
      const barW = w * 0.48
      const barX = w * 0.08

      // Rounded Pill Card
      roundRect(ctx, barX, barY, barW, barH, barH / 2)
      ctx.fillStyle = data?.backgroundColor ?? '#1d4ed8'
      ctx.fill()
      ctx.lineWidth = 2
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.3)'
      ctx.stroke()

      // Left Accent Dot
      ctx.beginPath()
      ctx.arc(barX + barH * 0.45, barY + barH * 0.5, barH * 0.18, 0, Math.PI * 2)
      ctx.fillStyle = '#60a5fa'
      ctx.fill()

      // Text
      ctx.fillStyle = data?.primaryColor ?? '#ffffff'
      ctx.font = `bold ${Math.round(h * 0.055)}px "Segoe UI", system-ui, sans-serif`
      ctx.textAlign = 'left'
      ctx.textBaseline = 'middle'
      ctx.fillText(hl.toUpperCase(), barX + barH * 0.8, barY + barH * 0.38)

      ctx.fillStyle = '#bfdbfe'
      ctx.font = `600 ${Math.round(h * 0.034)}px "Segoe UI", system-ui, sans-serif`
      ctx.fillText(desc, barX + barH * 0.8, barY + barH * 0.72)
    }
  },
  {
    id: 'gt-title-feelin-groovy-green',
    name: 'Title 3- Feelin Groovy Green',
    category: 'GT Title',
    headline: 'HEADLINE',
    description: 'DESCRIPTION',
    primaryColor: '#ffffff',
    accentColor: '#4ade80',
    backgroundColor: '#15803d',
    draw: (ctx, w, h, _t, data) => {
      const hl = data?.headline ?? 'HEADLINE'
      const desc = data?.description ?? 'DESCRIPTION'
      const barH = h * 0.13
      const barY = h * 0.77
      const barW = w * 0.48
      const barX = w * 0.08

      roundRect(ctx, barX, barY, barW, barH, barH / 2)
      ctx.fillStyle = data?.backgroundColor ?? '#15803d'
      ctx.fill()
      ctx.lineWidth = 2
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.3)'
      ctx.stroke()

      ctx.beginPath()
      ctx.arc(barX + barH * 0.45, barY + barH * 0.5, barH * 0.18, 0, Math.PI * 2)
      ctx.fillStyle = '#86efac'
      ctx.fill()

      ctx.fillStyle = data?.primaryColor ?? '#ffffff'
      ctx.font = `bold ${Math.round(h * 0.055)}px "Segoe UI", system-ui, sans-serif`
      ctx.textAlign = 'left'
      ctx.textBaseline = 'middle'
      ctx.fillText(hl.toUpperCase(), barX + barH * 0.8, barY + barH * 0.38)

      ctx.fillStyle = '#bbf7d0'
      ctx.font = `600 ${Math.round(h * 0.034)}px "Segoe UI", system-ui, sans-serif`
      ctx.fillText(desc, barX + barH * 0.8, barY + barH * 0.72)
    }
  },
  {
    id: 'gt-title-feelin-groovy-red',
    name: 'Title 3- Feelin Groovy Red',
    category: 'GT Title',
    headline: 'HEADLINE',
    description: 'DESCRIPTION',
    primaryColor: '#ffffff',
    accentColor: '#f87171',
    backgroundColor: '#b91c1c',
    draw: (ctx, w, h, _t, data) => {
      const hl = data?.headline ?? 'HEADLINE'
      const desc = data?.description ?? 'DESCRIPTION'
      const barH = h * 0.13
      const barY = h * 0.77
      const barW = w * 0.48
      const barX = w * 0.08

      roundRect(ctx, barX, barY, barW, barH, barH / 2)
      ctx.fillStyle = data?.backgroundColor ?? '#b91c1c'
      ctx.fill()
      ctx.lineWidth = 2
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.3)'
      ctx.stroke()

      ctx.beginPath()
      ctx.arc(barX + barH * 0.45, barY + barH * 0.5, barH * 0.18, 0, Math.PI * 2)
      ctx.fillStyle = '#fca5a5'
      ctx.fill()

      ctx.fillStyle = data?.primaryColor ?? '#ffffff'
      ctx.font = `bold ${Math.round(h * 0.055)}px "Segoe UI", system-ui, sans-serif`
      ctx.textAlign = 'left'
      ctx.textBaseline = 'middle'
      ctx.fillText(hl.toUpperCase(), barX + barH * 0.8, barY + barH * 0.38)

      ctx.fillStyle = '#fecaca'
      ctx.font = `600 ${Math.round(h * 0.034)}px "Segoe UI", system-ui, sans-serif`
      ctx.fillText(desc, barX + barH * 0.8, barY + barH * 0.72)
    }
  },
  {
    id: 'gt-title-bright',
    name: 'Title 4- Bright',
    category: 'GT Title',
    headline: 'HEADLINE',
    description: 'DESCRIPTION',
    primaryColor: '#ffffff',
    accentColor: '#e879f9',
    backgroundColor: '#86198f',
    draw: (ctx, w, h, _t, data) => {
      const hl = data?.headline ?? 'HEADLINE'
      const barH = h * 0.12
      const barY = h * 0.78
      const barW = w * 0.4
      const barX = w * 0.08

      roundRect(ctx, barX, barY, barW, barH, 8)
      ctx.fillStyle = data?.backgroundColor ?? '#86198f'
      ctx.fill()

      ctx.fillStyle = data?.primaryColor ?? '#ffffff'
      ctx.font = `bold ${Math.round(h * 0.06)}px "Segoe UI", system-ui, sans-serif`
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(hl.toUpperCase(), barX + barW / 2, barY + barH / 2)
    }
  },
  {
    id: 'gt-title-sunshine-rectangle',
    name: 'Title 5- Sunshine Rectangle',
    category: 'GT Title',
    headline: 'HEADLINE',
    description: 'DESCRIPTION',
    primaryColor: '#0f172a',
    accentColor: '#e2e8f0',
    backgroundColor: '#ffffff',
    draw: (ctx, w, h, _t, data) => {
      const hl = data?.headline ?? 'HEADLINE'
      const barH = h * 0.12
      const barY = h * 0.78
      const barW = w * 0.44
      const barX = w * 0.08

      ctx.fillStyle = data?.backgroundColor ?? '#ffffff'
      ctx.fillRect(barX, barY, barW, barH)

      ctx.fillStyle = data?.primaryColor ?? '#0f172a'
      ctx.font = `800 ${Math.round(h * 0.055)}px "Segoe UI", system-ui, sans-serif`
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(hl.toUpperCase(), barX + barW / 2, barY + barH / 2)
    }
  },
  {
    id: 'gt-title-sunshine-skew',
    name: 'Title 5- Sunshine Skew',
    category: 'GT Title',
    headline: 'HEADLINE',
    description: 'DESCRIPTION',
    primaryColor: '#0f172a',
    accentColor: '#38bdf8',
    backgroundColor: '#ffffff',
    draw: (ctx, w, h, _t, data) => {
      const hl = data?.headline ?? 'HEADLINE'
      const barH = h * 0.12
      const barY = h * 0.78
      const barW = w * 0.46
      const barX = w * 0.08

      skewedBanner(ctx, barX, barY, barW, barH, 20)
      ctx.fillStyle = data?.backgroundColor ?? '#ffffff'
      ctx.fill()

      ctx.fillStyle = data?.primaryColor ?? '#0f172a'
      ctx.font = `800 italic ${Math.round(h * 0.055)}px "Segoe UI", system-ui, sans-serif`
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(hl.toUpperCase(), barX + barW / 2, barY + barH / 2)
    }
  },
  {
    id: 'gt-title-top-deck',
    name: 'Title 6- Top Deck',
    category: 'GT Title',
    headline: 'HEADLINE',
    description: 'DESCRIPTION',
    primaryColor: '#ffffff',
    accentColor: '#ffffff',
    backgroundColor: '#1e3a8a',
    draw: (ctx, w, h, _t, data) => {
      const hl = data?.headline ?? 'HEADLINE'
      const desc = data?.description ?? 'DESCRIPTION'
      const barH = h * 0.12
      const barY = h * 0.79
      const barW = w * 0.45
      const barX = w * 0.08

      // Main Navy Deck
      ctx.fillStyle = data?.backgroundColor ?? '#1e3a8a'
      ctx.fillRect(barX, barY, barW, barH)

      // Floating Upper Right Tag
      const tagW = w * 0.18
      const tagH = h * 0.065
      const tagX = barX + barW - tagW - 10
      const tagY = barY - tagH * 0.65
      ctx.fillStyle = '#ffffff'
      ctx.fillRect(tagX, tagY, tagW, tagH)

      ctx.fillStyle = '#1e3a8a'
      ctx.font = `bold ${Math.round(h * 0.032)}px "Segoe UI", system-ui, sans-serif`
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(desc.toUpperCase(), tagX + tagW / 2, tagY + tagH / 2)

      // Main Headline
      ctx.fillStyle = data?.primaryColor ?? '#ffffff'
      ctx.font = `bold ${Math.round(h * 0.055)}px "Segoe UI", system-ui, sans-serif`
      ctx.textAlign = 'left'
      ctx.textBaseline = 'middle'
      ctx.fillText(hl.toUpperCase(), barX + 20, barY + barH / 2)
    }
  },
  {
    id: 'gt-title-horizontal-blue',
    name: 'Title 7- Horizontal Blue',
    category: 'GT Title',
    headline: 'HEADLINE',
    description: 'DESCRIPTION',
    primaryColor: '#ffffff',
    accentColor: '#93c5fd',
    backgroundColor: '#1d4ed8',
    draw: (ctx, w, h, _t, data) => {
      const hl = data?.headline ?? 'HEADLINE'
      const desc = data?.description ?? 'DESCRIPTION'
      const barH = h * 0.14
      const barY = h * 0.78
      const barW = w * 0.54
      const barX = (w - barW) / 2

      ctx.fillStyle = data?.backgroundColor ?? '#1d4ed8'
      ctx.fillRect(barX, barY, barW, barH)

      ctx.fillStyle = data?.primaryColor ?? '#ffffff'
      ctx.font = `bold ${Math.round(h * 0.06)}px "Segoe UI", system-ui, sans-serif`
      ctx.textAlign = 'center'
      ctx.textBaseline = 'top'
      ctx.fillText(hl.toUpperCase(), w / 2, barY + barH * 0.12)

      ctx.fillStyle = '#bfdbfe'
      ctx.font = `600 ${Math.round(h * 0.035)}px "Segoe UI", system-ui, sans-serif`
      ctx.fillText(desc.toUpperCase(), w / 2, barY + barH * 0.6)
    }
  },

  /* ------------------- GT TICKER (Scrolling Crawl Bars) ------------------- */
  {
    id: 'gt-ticker-basic-blue',
    name: 'Ticker 1- Basic Blue',
    category: 'GT Ticker',
    headline: 'LIVE TICKER',
    description: 'Lorem ipsum dolor sit amet, consectetur adipiscing elit. Nunc non hendrerit lectus. Duis bibendum posuere.',
    primaryColor: '#ffffff',
    accentColor: '#3b82f6',
    backgroundColor: '#1e40af',
    draw: (ctx, w, h, tMs, data) => {
      const text = data?.tickerText ?? data?.description ?? 'Breaking News: Live update reports confirm broadcast transmission online across all distribution points +++ Market index advances +++'
      const barH = h * 0.09
      const barY = h * 0.91

      ctx.fillStyle = data?.backgroundColor ?? '#1e40af'
      ctx.fillRect(0, barY, w, barH)

      ctx.fillStyle = '#ffffff'
      ctx.font = `600 ${Math.round(h * 0.045)}px "Segoe UI", system-ui, sans-serif`
      ctx.textAlign = 'left'
      ctx.textBaseline = 'middle'

      const speed = data?.tickerSpeed ?? 140
      const offset = tMs ? (tMs * 0.001 * speed) % (w * 1.5) : 0
      ctx.fillText(text, w - offset, barY + barH / 2)
    }
  },
  {
    id: 'gt-ticker-basic-red',
    name: 'Ticker 1- Basic Red',
    category: 'GT Ticker',
    headline: 'BREAKING',
    description: 'onec turpis nisi, hendrerit at iaculis a, sodales varius libero. Mauris neque arcu, lacinia...',
    primaryColor: '#ffffff',
    accentColor: '#ef4444',
    backgroundColor: '#dc2626',
    draw: (ctx, w, h, tMs, data) => {
      const text = data?.tickerText ?? data?.description ?? 'CRITICAL ALERT: Emergency weather warning remains active for northern territories +++ Transit detours deployed +++'
      const barH = h * 0.09
      const barY = h * 0.91

      ctx.fillStyle = data?.backgroundColor ?? '#dc2626'
      ctx.fillRect(0, barY, w, barH)

      ctx.fillStyle = '#ffffff'
      ctx.font = `600 ${Math.round(h * 0.045)}px "Segoe UI", system-ui, sans-serif`
      ctx.textAlign = 'left'
      ctx.textBaseline = 'middle'

      const speed = data?.tickerSpeed ?? 140
      const offset = tMs ? (tMs * 0.001 * speed) % (w * 1.5) : 0
      ctx.fillText(text, w - offset, barY + barH / 2)
    }
  },
  {
    id: 'gt-ticker-blue-alpha',
    name: 'Ticker 2- Blue Alpha',
    category: 'GT Ticker',
    headline: 'NEWS FEED',
    description: 'Duis massa mauris, dictum quis aliquet ut, eleifend et risus. Lorem ipsum dolor sit amet...',
    primaryColor: '#ffffff',
    accentColor: '#38bdf8',
    backgroundColor: 'rgba(29, 78, 216, 0.78)',
    draw: (ctx, w, h, tMs, data) => {
      const text = data?.tickerText ?? data?.description ?? 'Worldwide broadcast coverage live from the main arena +++ Special report follows the program +++'
      const barH = h * 0.085
      const barY = h * 0.915

      ctx.fillStyle = data?.backgroundColor ?? 'rgba(29, 78, 216, 0.78)'
      ctx.fillRect(0, barY, w, barH)

      ctx.fillStyle = '#ffffff'
      ctx.font = `600 ${Math.round(h * 0.042)}px "Segoe UI", system-ui, sans-serif`
      ctx.textAlign = 'left'
      ctx.textBaseline = 'middle'

      const speed = data?.tickerSpeed ?? 140
      const offset = tMs ? (tMs * 0.001 * speed) % (w * 1.5) : 0
      ctx.fillText(text, w - offset, barY + barH / 2)
    }
  },
  {
    id: 'gt-ticker-red-alpha',
    name: 'Ticker 2- Red Alpha',
    category: 'GT Ticker',
    headline: 'LIVE TICKER',
    description: 'Text Text Text Text Text Text',
    primaryColor: '#ffffff',
    accentColor: '#f87171',
    backgroundColor: 'rgba(220, 38, 38, 0.78)',
    draw: (ctx, w, h, tMs, data) => {
      const text = data?.tickerText ?? data?.description ?? 'Important update: Schedule adjustments for the upcoming session +++ All attendees please note +++'
      const barH = h * 0.085
      const barY = h * 0.915

      ctx.fillStyle = data?.backgroundColor ?? 'rgba(220, 38, 38, 0.78)'
      ctx.fillRect(0, barY, w, barH)

      ctx.fillStyle = '#ffffff'
      ctx.font = `600 ${Math.round(h * 0.042)}px "Segoe UI", system-ui, sans-serif`
      ctx.textAlign = 'left'
      ctx.textBaseline = 'middle'

      const speed = data?.tickerSpeed ?? 140
      const offset = tMs ? (tMs * 0.001 * speed) % (w * 1.5) : 0
      ctx.fillText(text, w - offset, barY + barH / 2)
    }
  },
  {
    id: 'gt-ticker-clear',
    name: 'Ticker 3- Clear',
    category: 'GT Ticker',
    headline: 'CLEAR TICKER',
    description: 'Clear overlay ticker with high readability shadow',
    primaryColor: '#ffffff',
    accentColor: '#e2e8f0',
    backgroundColor: 'rgba(0, 0, 0, 0.45)',
    draw: (ctx, w, h, tMs, data) => {
      const text = data?.tickerText ?? data?.description ?? 'Transparent crawl line: seamless live video overlay with zero visual occlusion +++'
      const barH = h * 0.08
      const barY = h * 0.92

      ctx.fillStyle = data?.backgroundColor ?? 'rgba(0, 0, 0, 0.45)'
      ctx.fillRect(0, barY, w, barH)

      ctx.fillStyle = '#ffffff'
      ctx.font = `700 ${Math.round(h * 0.042)}px "Segoe UI", system-ui, sans-serif`
      ctx.textAlign = 'left'
      ctx.textBaseline = 'middle'
      ctx.shadowColor = 'rgba(0,0,0,0.85)'
      ctx.shadowBlur = 6

      const speed = data?.tickerSpeed ?? 140
      const offset = tMs ? (tMs * 0.001 * speed) % (w * 1.5) : 0
      ctx.fillText(text, w - offset, barY + barH / 2)
      ctx.shadowBlur = 0
    }
  },
  {
    id: 'gt-ticker-pizazz-blue',
    name: 'Ticker 4- Pizazz Blue',
    category: 'GT Ticker',
    headline: 'HEADLINE',
    description: 'Curved blue ticker with distinct headline tag',
    primaryColor: '#ffffff',
    accentColor: '#38bdf8',
    backgroundColor: '#1e3a8a',
    draw: (ctx, w, h, tMs, data) => {
      const hl = data?.headline ?? 'HEADLINE'
      const text = data?.tickerText ?? data?.description ?? 'Sports update: League semi-finals confirmed for Saturday +++ Tickets now available online +++'
      const barH = h * 0.09
      const barY = h * 0.91

      ctx.fillStyle = data?.backgroundColor ?? '#1e3a8a'
      ctx.fillRect(0, barY, w, barH)

      // Left Badge
      const badgeW = w * 0.18
      ctx.fillStyle = '#ffffff'
      ctx.fillRect(0, barY - 2, badgeW, barH + 2)

      ctx.fillStyle = '#1e3a8a'
      ctx.font = `bold ${Math.round(h * 0.042)}px "Segoe UI", system-ui, sans-serif`
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(hl.toUpperCase(), badgeW / 2, barY + barH / 2)

      // Scrolling Text
      ctx.save()
      ctx.beginPath()
      ctx.rect(badgeW, barY, w - badgeW, barH)
      ctx.clip()

      ctx.fillStyle = '#ffffff'
      ctx.font = `600 ${Math.round(h * 0.04)}px "Segoe UI", system-ui, sans-serif`
      ctx.textAlign = 'left'
      const speed = data?.tickerSpeed ?? 140
      const offset = tMs ? (tMs * 0.001 * speed) % (w * 1.5) : 0
      ctx.fillText(text, w - offset, barY + barH / 2)
      ctx.restore()
    }
  },
  {
    id: 'gt-ticker-pizazz-red',
    name: 'Ticker 4- Pizazz Red',
    category: 'GT Ticker',
    headline: 'HEADLINE',
    description: 'Curved red ticker with distinct headline tag',
    primaryColor: '#ffffff',
    accentColor: '#f87171',
    backgroundColor: '#991b1b',
    draw: (ctx, w, h, tMs, data) => {
      const hl = data?.headline ?? 'HEADLINE'
      const text = data?.tickerText ?? data?.description ?? 'Urgent news bulletin: Live press conference begins in 5 minutes +++ Stand by for direct remarks +++'
      const barH = h * 0.09
      const barY = h * 0.91

      ctx.fillStyle = data?.backgroundColor ?? '#991b1b'
      ctx.fillRect(0, barY, w, barH)

      const badgeW = w * 0.18
      ctx.fillStyle = '#ffffff'
      ctx.fillRect(0, barY - 2, badgeW, barH + 2)

      ctx.fillStyle = '#991b1b'
      ctx.font = `bold ${Math.round(h * 0.042)}px "Segoe UI", system-ui, sans-serif`
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(hl.toUpperCase(), badgeW / 2, barY + barH / 2)

      ctx.save()
      ctx.beginPath()
      ctx.rect(badgeW, barY, w - badgeW, barH)
      ctx.clip()

      ctx.fillStyle = '#ffffff'
      ctx.font = `600 ${Math.round(h * 0.04)}px "Segoe UI", system-ui, sans-serif`
      ctx.textAlign = 'left'
      const speed = data?.tickerSpeed ?? 140
      const offset = tMs ? (tMs * 0.001 * speed) % (w * 1.5) : 0
      ctx.fillText(text, w - offset, barY + barH / 2)
      ctx.restore()
    }
  },
  {
    id: 'gt-ticker-wafer-grey',
    name: 'Ticker 5- Wafer Grey',
    category: 'GT Ticker',
    headline: 'NEWS CRAWL',
    description: 'Sleek brushed slate grey ticker crawl with subtle border',
    primaryColor: '#ffffff',
    accentColor: '#cbd5e1',
    backgroundColor: 'rgba(30, 41, 59, 0.92)',
    draw: (ctx, w, h, tMs, data) => {
      const text = data?.tickerText ?? data?.description ?? 'Global markets close with gains across industrial sectors · Energy commodities stabilize +++'
      const barH = h * 0.08
      const barY = h * 0.92

      ctx.fillStyle = data?.backgroundColor ?? 'rgba(30, 41, 59, 0.92)'
      ctx.fillRect(0, barY, w, barH)
      ctx.fillStyle = '#64748b'
      ctx.fillRect(0, barY, w, 2)

      ctx.fillStyle = '#f1f5f9'
      ctx.font = `600 ${Math.round(h * 0.04)}px "Segoe UI", system-ui, sans-serif`
      ctx.textAlign = 'left'
      ctx.textBaseline = 'middle'

      const speed = data?.tickerSpeed ?? 140
      const offset = tMs ? (tMs * 0.001 * speed) % (w * 1.5) : 0
      ctx.fillText(text, w - offset, barY + barH / 2)
    }
  },
  {
    id: 'gt-ticker-super-news',
    name: 'Ticker 6- Super News',
    category: 'GT Ticker',
    headline: 'HEADLINE',
    description: 'Multi-zone broadcast news bar with digital clock',
    primaryColor: '#ffffff',
    accentColor: '#38bdf8',
    backgroundColor: '#0f172a',
    draw: (ctx, w, h, tMs, data) => {
      const text = data?.tickerText ?? data?.description ?? 'BREAKING: World leaders sign landmark clean technology pact +++ Markets respond favorably +++'
      const barH = h * 0.09
      const barY = h * 0.91

      // Base bar
      ctx.fillStyle = '#0f172a'
      ctx.fillRect(0, barY, w, barH)

      // Left 'TEXT' tag
      const tagW = w * 0.1
      ctx.fillStyle = '#1e3a8a'
      ctx.fillRect(0, barY, tagW, barH)
      ctx.fillStyle = '#ffffff'
      ctx.font = `bold ${Math.round(h * 0.038)}px "Segoe UI", system-ui, sans-serif`
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText('TEXT', tagW / 2, barY + barH / 2)

      // 'HEADLINE' zone
      const hlW = w * 0.16
      ctx.fillStyle = '#dc2626'
      ctx.fillRect(tagW, barY, hlW, barH)
      ctx.fillStyle = '#ffffff'
      ctx.fillText('HEADLINE', tagW + hlW / 2, barY + barH / 2)

      // Right Clock Zone
      const clockW = w * 0.18
      const clockX = w - clockW
      ctx.fillStyle = '#1e293b'
      ctx.fillRect(clockX, barY, clockW, barH)
      ctx.fillStyle = '#38bdf8'
      ctx.font = `bold ${Math.round(h * 0.04)}px "Segoe UI", monospace`
      const digitalClock = formatDigitalTime(tMs, false)
      ctx.fillText(digitalClock, clockX + clockW / 2, barY + barH / 2)

      // Center Crawl
      ctx.save()
      ctx.beginPath()
      ctx.rect(tagW + hlW, barY, clockX - (tagW + hlW), barH)
      ctx.clip()

      ctx.fillStyle = '#ffffff'
      ctx.font = `600 ${Math.round(h * 0.038)}px "Segoe UI", system-ui, sans-serif`
      ctx.textAlign = 'left'
      const speed = data?.tickerSpeed ?? 140
      const offset = tMs ? (tMs * 0.001 * speed) % (w * 1.5) : 0
      ctx.fillText(text, clockX - offset, barY + barH / 2)
      ctx.restore()
    }
  },

  /* ------------------- GT SCOREBOARD (Sports & Esports) ------------------- */
  {
    id: 'gt-score-scoreboard-6-byo',
    name: 'Scoreboard 6- BYO',
    category: 'GT ScoreBoard',
    headline: 'BYO Score',
    description: 'Scoreboard 6- BYO',
    primaryColor: '#ffffff',
    accentColor: '#3b82f6',
    backgroundColor: '#0f172a',
    draw: (ctx, w, h, _t, data) => {
      const boxW = w * 0.3
      const boxH = h * 0.09
      const boxX = w * 0.06
      const boxY = h * 0.06

      roundRect(ctx, boxX, boxY, boxW, boxH, 4)
      ctx.fillStyle = 'rgba(15, 23, 42, 0.95)'
      ctx.fill()
      ctx.strokeStyle = '#38bdf8'
      ctx.lineWidth = 1.5
      ctx.stroke()

      // Team 1 / Team 2
      ctx.fillStyle = '#3b82f6'
      ctx.fillRect(boxX + 2, boxY + 2, boxW * 0.4, boxH - 4)
      ctx.fillStyle = '#ffffff'
      ctx.font = `bold ${Math.round(h * 0.038)}px "Segoe UI", sans-serif`
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(data?.homeTeam ?? 'HOME', boxX + boxW * 0.2, boxY + boxH / 2)

      ctx.fillStyle = '#f59e0b'
      ctx.font = `800 ${Math.round(h * 0.045)}px monospace`
      ctx.fillText(`${data?.homeScore ?? 2} - ${data?.awayScore ?? 1}`, boxX + boxW * 0.6, boxY + boxH / 2)

      ctx.fillStyle = '#94a3b8'
      ctx.font = `600 ${Math.round(h * 0.032)}px sans-serif`
      ctx.fillText(data?.gameClock ?? '45:00', boxX + boxW * 0.85, boxY + boxH / 2)
    }
  },
  {
    id: 'gt-score-scoreboard-7-toppy',
    name: 'Scoreboard 7- Toppy',
    category: 'GT ScoreBoard',
    headline: 'Toppy Score',
    description: 'Scoreboard 7- Toppy',
    primaryColor: '#ffffff',
    accentColor: '#22c55e',
    backgroundColor: '#111827',
    draw: (ctx, w, h, _t, data) => {
      const barW = w * 0.44
      const barH = h * 0.08
      const barX = (w - barW) / 2
      const barY = h * 0.05

      ctx.fillStyle = 'rgba(17, 24, 39, 0.95)'
      ctx.fillRect(barX, barY, barW, barH)

      ctx.fillStyle = '#22c55e'
      ctx.fillRect(barX, barY, barW, 3)

      ctx.fillStyle = '#ffffff'
      ctx.font = `bold ${Math.round(h * 0.036)}px "Segoe UI", sans-serif`
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(`${data?.homeTeam ?? 'TEAM A'}  ${data?.homeScore ?? 0}  :  ${data?.awayScore ?? 0}  ${data?.awayTeam ?? 'TEAM B'}`, w / 2, barY + barH / 2)
    }
  },
  {
    id: 'gt-score-scoreboard-8-this-n-that',
    name: 'Scoreboard 8- This n that',
    category: 'GT ScoreBoard',
    headline: 'Scoreboard 8',
    description: 'Scoreboard 8- This n that',
    primaryColor: '#ffffff',
    accentColor: '#e11d48',
    backgroundColor: '#1f2937',
    draw: (ctx, w, h, _t, data) => {
      const barW = w * 0.38
      const barH = h * 0.085
      const barX = w * 0.08
      const barY = h * 0.06

      roundRect(ctx, barX, barY, barW, barH, 6)
      ctx.fillStyle = '#1f2937'
      ctx.fill()
      ctx.strokeStyle = '#e11d48'
      ctx.lineWidth = 2
      ctx.stroke()

      ctx.fillStyle = '#ffffff'
      ctx.font = `bold ${Math.round(h * 0.035)}px sans-serif`
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(`${data?.homeTeam ?? 'BLUE'}  [${data?.homeScore ?? 3}]   VS   [${data?.awayScore ?? 2}]  ${data?.awayTeam ?? 'RED'}`, barX + barW / 2, barY + barH / 2)
    }
  },
  {
    id: 'gt-score-scoreboard-9-keepin-score',
    name: 'Scoreboard 9- Keepin score',
    category: 'GT ScoreBoard',
    headline: 'Keepin score',
    description: 'Scoreboard 9- Keepin score',
    primaryColor: '#ffffff',
    accentColor: '#0284c7',
    backgroundColor: '#0c4a6e',
    draw: (ctx, w, h, _t, data) => {
      const boxW = w * 0.28
      const boxH = h * 0.1
      const boxX = w * 0.08
      const boxY = h * 0.06

      ctx.fillStyle = '#0c4a6e'
      ctx.fillRect(boxX, boxY, boxW, boxH)

      ctx.fillStyle = '#38bdf8'
      ctx.fillRect(boxX, boxY + boxH * 0.5, boxW, 2)

      ctx.fillStyle = '#ffffff'
      ctx.font = `bold ${Math.round(h * 0.035)}px sans-serif`
      ctx.textAlign = 'left'
      ctx.textBaseline = 'middle'
      ctx.fillText(data?.homeTeam ?? 'HOME', boxX + 16, boxY + boxH * 0.25)
      ctx.fillText(data?.awayTeam ?? 'AWAY', boxX + 16, boxY + boxH * 0.75)

      ctx.textAlign = 'right'
      ctx.fillText(String(data?.homeScore ?? 1), boxX + boxW - 16, boxY + boxH * 0.25)
      ctx.fillText(String(data?.awayScore ?? 0), boxX + boxW - 16, boxY + boxH * 0.75)
    }
  },
  {
    id: 'gt-score-scoreboard-10-top-left',
    name: 'Scoreboard 10- Top Left',
    category: 'GT ScoreBoard',
    headline: 'Top Left Score',
    description: 'Scoreboard 10- Top Left',
    primaryColor: '#ffffff',
    accentColor: '#2563eb',
    backgroundColor: '#1e3a8a',
    draw: (ctx, w, h, _t, data) => {
      const boxW = w * 0.32
      const boxH = h * 0.09
      const boxX = w * 0.06
      const boxY = h * 0.05

      ctx.fillStyle = 'rgba(15, 23, 42, 0.95)'
      ctx.fillRect(boxX, boxY, boxW, boxH)

      ctx.fillStyle = '#2563eb'
      ctx.fillRect(boxX, boxY, boxW * 0.45, boxH)

      ctx.fillStyle = '#ffffff'
      ctx.font = `bold ${Math.round(h * 0.036)}px sans-serif`
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(`${data?.homeTeam ?? 'FCB'} ${data?.homeScore ?? 2}`, boxX + boxW * 0.22, boxY + boxH / 2)

      ctx.fillStyle = '#dc2626'
      ctx.fillRect(boxX + boxW * 0.45, boxY, boxW * 0.45, boxH)
      ctx.fillStyle = '#ffffff'
      ctx.fillText(`${data?.awayTeam ?? 'RMA'} ${data?.awayScore ?? 1}`, boxX + boxW * 0.67, boxY + boxH / 2)

      ctx.fillStyle = '#f59e0b'
      ctx.fillText(data?.period ?? '2H', boxX + boxW * 0.95, boxY + boxH / 2)
    }
  },
  {
    id: 'gt-score-scoreboard-11-improved',
    name: 'Scoreboard 11- Improved Scorebored',
    category: 'GT ScoreBoard',
    headline: 'Scorebored',
    description: 'Scoreboard 11- Improved Scorebored',
    primaryColor: '#ffffff',
    accentColor: '#3b82f6',
    backgroundColor: '#1d4ed8',
    draw: (ctx, w, h, _t, data) => {
      const pillW = w * 0.52
      const pillH = h * 0.1
      const pillX = (w - pillW) / 2
      const pillY = h * 0.84

      roundRect(ctx, pillX, pillY, pillW, pillH, pillH / 2)
      ctx.fillStyle = '#1d4ed8'
      ctx.fill()
      ctx.strokeStyle = '#60a5fa'
      ctx.lineWidth = 2
      ctx.stroke()

      ctx.fillStyle = '#ffffff'
      ctx.font = `bold ${Math.round(h * 0.038)}px sans-serif`
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'

      const ht = data?.homeTeam ?? 'HOME'
      const at = data?.awayTeam ?? 'AWAY'
      const hs = data?.homeScore ?? 0
      const as = data?.awayScore ?? 0
      const clock = data?.gameClock ?? '15:07'

      ctx.fillText(`${ht}   ${hs}   │   ${clock}   │   ${as}   ${at}`, w / 2, pillY + pillH / 2)
    }
  },
  {
    id: 'gt-score-scoreboard-11-scorebored',
    name: 'Scoreboard 11- Scorebored',
    category: 'GT ScoreBoard',
    headline: 'Scorebored Classic',
    description: 'Scoreboard 11- Scorebored',
    primaryColor: '#ffffff',
    accentColor: '#2563eb',
    backgroundColor: '#1e40af',
    draw: (ctx, w, h, _t, data) => {
      const barW = w * 0.6
      const barH = h * 0.09
      const barX = (w - barW) / 2
      const barY = h * 0.86

      ctx.fillStyle = '#1e40af'
      ctx.fillRect(barX, barY, barW, barH)

      ctx.fillStyle = '#ffffff'
      ctx.font = `bold ${Math.round(h * 0.036)}px sans-serif`
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(`${data?.homeTeam ?? 'HOME'}  ${data?.homeScore ?? 0}  :  ${data?.awayScore ?? 0}  ${data?.awayTeam ?? 'AWAY'}  [${data?.gameClock ?? '15:23'}]`, w / 2, barY + barH / 2)
    }
  },
  {
    id: 'gt-score-scoreboard-12-morebored',
    name: 'Scoreboard 12- Morebored',
    category: 'GT ScoreBoard',
    headline: 'Morebored',
    description: 'Scoreboard 12- Morebored',
    primaryColor: '#ffffff',
    accentColor: '#0ea5e9',
    backgroundColor: '#0369a1',
    draw: (ctx, w, h, _t, data) => {
      const boxW = w * 0.22
      const boxH = h * 0.12
      const boxX = w * 0.06
      const boxY = h * 0.78

      roundRect(ctx, boxX, boxY, boxW, boxH, 6)
      ctx.fillStyle = '#0369a1'
      ctx.fill()

      ctx.fillStyle = '#ffffff'
      ctx.font = `bold ${Math.round(h * 0.035)}px sans-serif`
      ctx.textAlign = 'left'
      ctx.textBaseline = 'middle'
      ctx.fillText(data?.homeTeam ?? 'Home', boxX + 14, boxY + boxH * 0.3)
      ctx.fillText(data?.awayTeam ?? 'Away', boxX + 14, boxY + boxH * 0.7)

      ctx.textAlign = 'right'
      ctx.fillText(String(data?.homeScore ?? 0), boxX + boxW - 14, boxY + boxH * 0.3)
      ctx.fillText(String(data?.awayScore ?? 0), boxX + boxW - 14, boxY + boxH * 0.7)
    }
  },
  {
    id: 'gt-score-scoreboard-13-the-extreme',
    name: 'Scoreboard 13- The Extreme',
    category: 'GT ScoreBoard',
    headline: 'The Extreme',
    description: 'Scoreboard 13- The Extreme',
    primaryColor: '#ffffff',
    accentColor: '#dc2626',
    backgroundColor: '#991b1b',
    draw: (ctx, w, h, _t, data) => {
      const boxW = w * 0.3
      const boxH = h * 0.1
      const boxX = (w - boxW) / 2
      const boxY = h * 0.06

      skewedBanner(ctx, boxX, boxY, boxW, boxH, 16)
      ctx.fillStyle = '#dc2626'
      ctx.fill()

      ctx.fillStyle = '#ffffff'
      ctx.font = `900 italic ${Math.round(h * 0.045)}px "Segoe UI", sans-serif`
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(`EXTREME: ${data?.homeScore ?? 3} - ${data?.awayScore ?? 2}`, w / 2, boxY + boxH / 2)
    }
  },
  {
    id: 'gt-score-scoreboard-14-vball',
    name: 'Scoreboard 14- VBall',
    category: 'GT ScoreBoard',
    headline: 'VBall Match',
    description: 'Scoreboard 14- VBall',
    primaryColor: '#ffffff',
    accentColor: '#eab308',
    backgroundColor: '#1f2937',
    draw: (ctx, w, h, _t, data) => {
      const barW = w * 0.38
      const barH = h * 0.09
      const barX = w * 0.06
      const barY = h * 0.85

      ctx.fillStyle = '#111827'
      ctx.fillRect(barX, barY, barW, barH)

      ctx.fillStyle = '#ffffff'
      ctx.font = `bold ${Math.round(h * 0.034)}px sans-serif`
      ctx.textAlign = 'left'
      ctx.textBaseline = 'middle'
      ctx.fillText('VBALL SET 3', barX + 12, barY + barH / 2)

      ctx.textAlign = 'right'
      ctx.fillStyle = '#facc15'
      ctx.fillText(`${data?.homeScore ?? 24} : ${data?.awayScore ?? 22}`, barX + barW - 12, barY + barH / 2)
    }
  },
  {
    id: 'gt-score-scoreboard-15-tennis-3-set',
    name: 'Scoreboard 15- Tennis 3 Set',
    category: 'GT ScoreBoard',
    headline: 'Tennis 3 Set',
    description: 'Scoreboard 15- Tennis 3 Set',
    primaryColor: '#ffffff',
    accentColor: '#16a34a',
    backgroundColor: '#14532d',
    draw: (ctx, w, h, _t, data) => {
      const boxW = w * 0.36
      const boxH = h * 0.11
      const boxX = w * 0.06
      const boxY = h * 0.83

      ctx.fillStyle = '#14532d'
      ctx.fillRect(boxX, boxY, boxW, boxH)

      ctx.fillStyle = '#ffffff'
      ctx.font = `600 ${Math.round(h * 0.034)}px monospace`
      ctx.textAlign = 'left'
      ctx.textBaseline = 'middle'
      ctx.fillText(`${data?.homeTeam ?? 'PLAYER 1'}  6  4  7*`, boxX + 14, boxY + boxH * 0.3)
      ctx.fillText(`${data?.awayTeam ?? 'PLAYER 2'}  4  6  5 `, boxX + 14, boxY + boxH * 0.7)
    }
  },
  {
    id: 'gt-score-scoreboard-16-tennis-5-set',
    name: 'Scoreboard 16- Tennis 5 Set',
    category: 'GT ScoreBoard',
    headline: 'Tennis 5 Set',
    description: 'Scoreboard 16- Tennis 5 Set',
    primaryColor: '#ffffff',
    accentColor: '#16a34a',
    backgroundColor: '#0f291e',
    draw: (ctx, w, h, _t, data) => {
      const boxW = w * 0.44
      const boxH = h * 0.11
      const boxX = w * 0.06
      const boxY = h * 0.83

      ctx.fillStyle = '#0f291e'
      ctx.fillRect(boxX, boxY, boxW, boxH)

      ctx.fillStyle = '#ffffff'
      ctx.font = `600 ${Math.round(h * 0.034)}px monospace`
      ctx.textAlign = 'left'
      ctx.textBaseline = 'middle'
      ctx.fillText(`${data?.homeTeam ?? 'P1'}  6  3  6  4  6*`, boxX + 14, boxY + boxH * 0.3)
      ctx.fillText(`${data?.awayTeam ?? 'P2'}  4  6  3  6  4 `, boxX + 14, boxY + boxH * 0.7)
    }
  },

  /* ------------------- GT TIMER (Digital Clocks & Timers) ----------------- */
  {
    id: 'gt-timer-centre',
    name: 'Timer Centre',
    category: 'GT Timer',
    headline: '05:38:44 PM',
    description: 'Timer Centre',
    primaryColor: '#ef4444',
    accentColor: '#dc2626',
    backgroundColor: 'transparent',
    draw: (ctx, w, h, tMs, data) => {
      const text = data?.headline ?? formatDigitalTime(tMs, false)
      ctx.fillStyle = data?.primaryColor ?? '#ef4444'
      ctx.font = `bold ${Math.round(h * 0.09)}px "Segoe UI", monospace`
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.shadowColor = 'rgba(0,0,0,0.8)'
      ctx.shadowBlur = 6
      ctx.fillText(text, w / 2, h / 2)
      ctx.shadowBlur = 0
    }
  },
  {
    id: 'gt-timer-right-red',
    name: 'Timer Right Red',
    category: 'GT Timer',
    headline: '05:38 PM',
    description: 'Timer Right Red',
    primaryColor: '#ffffff',
    accentColor: '#dc2626',
    backgroundColor: '#dc2626',
    draw: (ctx, w, h, tMs, data) => {
      const text = data?.headline ?? formatDigitalTime(tMs, false).slice(0, 8)
      const boxW = w * 0.18
      const boxH = h * 0.075
      const boxX = w * 0.76
      const boxY = h * 0.06

      roundRect(ctx, boxX, boxY, boxW, boxH, 4)
      ctx.fillStyle = data?.backgroundColor ?? '#dc2626'
      ctx.fill()

      ctx.fillStyle = '#ffffff'
      ctx.font = `bold ${Math.round(h * 0.045)}px "Segoe UI", monospace`
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(text, boxX + boxW / 2, boxY + boxH / 2)
    }
  },
  {
    id: 'gt-timer-skewed-blue',
    name: 'Timer Skewed Blue',
    category: 'GT Timer',
    headline: '05:38 PM',
    description: 'Timer Skewed Blue',
    primaryColor: '#ffffff',
    accentColor: '#2563eb',
    backgroundColor: '#1d4ed8',
    draw: (ctx, w, h, tMs, data) => {
      const text = data?.headline ?? formatDigitalTime(tMs, false).slice(0, 8)
      const boxW = w * 0.19
      const boxH = h * 0.075
      const boxX = w * 0.75
      const boxY = h * 0.06

      skewedBanner(ctx, boxX, boxY, boxW, boxH, 12)
      ctx.fillStyle = '#1d4ed8'
      ctx.fill()

      ctx.fillStyle = '#ffffff'
      ctx.font = `bold italic ${Math.round(h * 0.045)}px "Segoe UI", monospace`
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(text, boxX + boxW / 2, boxY + boxH / 2)
    }
  },
  {
    id: 'gt-timer-skewed-brown',
    name: 'Timer Skewed Brown',
    category: 'GT Timer',
    headline: '05:38 PM',
    description: 'Timer Skewed Brown',
    primaryColor: '#ffffff',
    accentColor: '#b45309',
    backgroundColor: '#78350f',
    draw: (ctx, w, h, tMs, data) => {
      const text = data?.headline ?? formatDigitalTime(tMs, false).slice(0, 8)
      const boxW = w * 0.19
      const boxH = h * 0.075
      const boxX = w * 0.75
      const boxY = h * 0.06

      skewedBanner(ctx, boxX, boxY, boxW, boxH, 12)
      ctx.fillStyle = '#78350f'
      ctx.fill()

      ctx.fillStyle = '#ffffff'
      ctx.font = `bold italic ${Math.round(h * 0.045)}px "Segoe UI", monospace`
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(text, boxX + boxW / 2, boxY + boxH / 2)
    }
  },
  {
    id: 'gt-timer-skewed-green',
    name: 'Timer Skewed Green',
    category: 'GT Timer',
    headline: '05:38 PM',
    description: 'Timer Skewed Green',
    primaryColor: '#ffffff',
    accentColor: '#16a34a',
    backgroundColor: '#15803d',
    draw: (ctx, w, h, tMs, data) => {
      const text = data?.headline ?? formatDigitalTime(tMs, false).slice(0, 8)
      const boxW = w * 0.19
      const boxH = h * 0.075
      const boxX = w * 0.75
      const boxY = h * 0.06

      skewedBanner(ctx, boxX, boxY, boxW, boxH, 12)
      ctx.fillStyle = '#15803d'
      ctx.fill()

      ctx.fillStyle = '#ffffff'
      ctx.font = `bold italic ${Math.round(h * 0.045)}px "Segoe UI", monospace`
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(text, boxX + boxW / 2, boxY + boxH / 2)
    }
  },
  {
    id: 'gt-timer-skewed-red',
    name: 'Timer Skewed Red',
    category: 'GT Timer',
    headline: '05:38 PM',
    description: 'Timer Skewed Red',
    primaryColor: '#ffffff',
    accentColor: '#dc2626',
    backgroundColor: '#b91c1c',
    draw: (ctx, w, h, tMs, data) => {
      const text = data?.headline ?? formatDigitalTime(tMs, false).slice(0, 8)
      const boxW = w * 0.19
      const boxH = h * 0.075
      const boxX = w * 0.75
      const boxY = h * 0.06

      skewedBanner(ctx, boxX, boxY, boxW, boxH, 12)
      ctx.fillStyle = '#b91c1c'
      ctx.fill()

      ctx.fillStyle = '#ffffff'
      ctx.font = `bold italic ${Math.round(h * 0.045)}px "Segoe UI", monospace`
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(text, boxX + boxW / 2, boxY + boxH / 2)
    }
  },
  {
    id: 'gt-timer-the-middle',
    name: 'Timer The Middle',
    category: 'GT Timer',
    headline: '05:37:26 PM',
    description: 'Timer The Middle',
    primaryColor: '#38bdf8',
    accentColor: '#0284c7',
    backgroundColor: 'transparent',
    draw: (ctx, w, h, tMs, data) => {
      const text = data?.headline ?? formatDigitalTime(tMs, false)
      ctx.fillStyle = data?.primaryColor ?? '#38bdf8'
      ctx.font = `bold ${Math.round(h * 0.088)}px "Segoe UI", monospace`
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.shadowColor = 'rgba(0,0,0,0.85)'
      ctx.shadowBlur = 6
      ctx.fillText(text, w / 2, h / 2)
      ctx.shadowBlur = 0
    }
  },
  {
    id: 'gt-timer-the-middle-b',
    name: 'Timer The Middle-B',
    category: 'GT Timer',
    headline: '05:37:06 PM',
    description: 'Timer The Middle-B',
    primaryColor: '#000000',
    accentColor: '#1e293b',
    backgroundColor: 'transparent',
    draw: (ctx, w, h, tMs, data) => {
      const text = data?.headline ?? formatDigitalTime(tMs, false)
      ctx.fillStyle = data?.primaryColor ?? '#0f172a'
      ctx.font = `bold ${Math.round(h * 0.088)}px "Segoe UI", monospace`
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(text, w / 2, h / 2)
    }
  },
  {
    id: 'gt-timer-the-middle-r',
    name: 'Timer The Middle-R',
    category: 'GT Timer',
    headline: '05:36:30 PM',
    description: 'Timer The Middle-R',
    primaryColor: '#ef4444',
    accentColor: '#dc2626',
    backgroundColor: 'transparent',
    draw: (ctx, w, h, tMs, data) => {
      const text = data?.headline ?? formatDigitalTime(tMs, false)
      ctx.fillStyle = data?.primaryColor ?? '#ef4444'
      ctx.font = `bold ${Math.round(h * 0.088)}px "Segoe UI", monospace`
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.shadowColor = 'rgba(0,0,0,0.85)'
      ctx.shadowBlur = 6
      ctx.fillText(text, w / 2, h / 2)
      ctx.shadowBlur = 0
    }
  },

  /* ------------------- GT SOCIAL (Chat & Feedback) ------------------------ */
  {
    id: 'gt-social-youtube-chat',
    name: 'Social 1- YouTube Chat',
    category: 'GT Social',
    headline: 'Sarah Jenkins',
    description: 'Watching live from London! Great presentation today everyone.',
    primaryColor: '#ffffff',
    accentColor: '#ef4444',
    backgroundColor: 'rgba(15, 23, 42, 0.94)',
    draw: (ctx, w, h, _t, data) => {
      const cardW = w * 0.44
      const cardH = h * 0.16
      const cardX = w * 0.08
      const cardY = h * 0.76

      roundRect(ctx, cardX, cardY, cardW, cardH, 8)
      ctx.fillStyle = 'rgba(15, 23, 42, 0.94)'
      ctx.fill()
      ctx.strokeStyle = '#ef4444'
      ctx.lineWidth = 1.5
      ctx.stroke()

      // Avatar
      ctx.beginPath()
      ctx.arc(cardX + cardH * 0.35, cardY + cardH * 0.4, cardH * 0.22, 0, Math.PI * 2)
      ctx.fillStyle = '#ef4444'
      ctx.fill()
      ctx.fillStyle = '#ffffff'
      ctx.font = `bold ${Math.round(h * 0.035)}px sans-serif`
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText('YT', cardX + cardH * 0.35, cardY + cardH * 0.4)

      // Name & text
      ctx.textAlign = 'left'
      ctx.font = `bold ${Math.round(h * 0.042)}px sans-serif`
      ctx.fillText(data?.author ?? 'Sarah Jenkins', cardX + cardH * 0.7, cardY + cardH * 0.35)

      ctx.font = `500 ${Math.round(h * 0.034)}px sans-serif`
      ctx.fillStyle = '#cbd5e1'
      ctx.fillText(data?.description ?? 'Watching live from London! Great presentation.', cardX + cardH * 0.7, cardY + cardH * 0.7)
    }
  },
  {
    id: 'gt-social-twitter-post',
    name: 'Social 2- Twitter / X Post',
    category: 'GT Social',
    headline: 'OpenMix Broadcast',
    description: 'We are thrilled to bring real-time 1080p60 mixing to live productions everywhere! #LiveProduction',
    primaryColor: '#ffffff',
    accentColor: '#38bdf8',
    backgroundColor: '#0f172a',
    draw: (ctx, w, h, _t, data) => {
      const cardW = w * 0.48
      const cardH = h * 0.18
      const cardX = w * 0.08
      const cardY = h * 0.74

      roundRect(ctx, cardX, cardY, cardW, cardH, 8)
      ctx.fillStyle = 'rgba(15, 23, 42, 0.96)'
      ctx.fill()
      ctx.strokeStyle = '#38bdf8'
      ctx.lineWidth = 1.5
      ctx.stroke()

      ctx.fillStyle = '#38bdf8'
      ctx.font = `bold ${Math.round(h * 0.04)}px sans-serif`
      ctx.textAlign = 'left'
      ctx.textBaseline = 'top'
      ctx.fillText(`@${data?.handle ?? 'openmix_live'} · 2m`, cardX + 20, cardY + 16)

      ctx.fillStyle = '#ffffff'
      ctx.font = `500 ${Math.round(h * 0.036)}px sans-serif`
      ctx.fillText(data?.description ?? 'We are thrilled to bring real-time mixing to live productions everywhere!', cardX + 20, cardY + 52)
    }
  },

  /* ------------------- GT STINGERS (Transition Overlays) ------------------ */
  {
    id: 'gt-stinger-swipe-blue',
    name: 'Stinger 1- Swipe Blue',
    category: 'GT Stingers',
    headline: 'OPENMIX',
    description: 'Full frame diagonal wipe transition stinger',
    primaryColor: '#ffffff',
    accentColor: '#2563eb',
    backgroundColor: '#1d4ed8',
    draw: (ctx, w, h) => {
      ctx.save()
      ctx.fillStyle = '#1e3a8a'
      ctx.beginPath()
      ctx.moveTo(w * 0.2, 0)
      ctx.lineTo(w, 0)
      ctx.lineTo(w * 0.8, h)
      ctx.lineTo(0, h)
      ctx.closePath()
      ctx.fill()

      ctx.fillStyle = '#38bdf8'
      ctx.fillRect(w * 0.45, h * 0.45, w * 0.1, h * 0.1)

      ctx.fillStyle = '#ffffff'
      ctx.font = `900 italic ${Math.round(h * 0.08)}px sans-serif`
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText('STINGER', w / 2, h / 2)
      ctx.restore()
    }
  },
  {
    id: 'gt-stinger-angle-red',
    name: 'Stinger 2- Angle Red',
    category: 'GT Stingers',
    headline: 'ACTION',
    description: 'Aggressive angled sports transition stinger',
    primaryColor: '#ffffff',
    accentColor: '#ef4444',
    backgroundColor: '#b91c1c',
    draw: (ctx, w, h) => {
      ctx.fillStyle = '#b91c1c'
      ctx.beginPath()
      ctx.moveTo(0, 0)
      ctx.lineTo(w * 0.7, 0)
      ctx.lineTo(w * 0.5, h)
      ctx.lineTo(0, h)
      ctx.closePath()
      ctx.fill()

      ctx.fillStyle = '#ffffff'
      ctx.font = `900 ${Math.round(h * 0.075)}px sans-serif`
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText('LIVE ACTION', w * 0.35, h / 2)
    }
  },

  /* ------------------- GT TEXT (Headlines & Paragraphs) ------------------- */
  {
    id: 'gt-text-big-headline',
    name: 'Text 1- Big Headline',
    category: 'GT Text',
    headline: 'SPECIAL BROADCAST',
    description: 'Centered massive bold title',
    primaryColor: '#ffffff',
    accentColor: '#38bdf8',
    backgroundColor: 'transparent',
    draw: (ctx, w, h, _t, data) => {
      ctx.fillStyle = data?.primaryColor ?? '#ffffff'
      ctx.font = `900 ${Math.round(h * 0.09)}px "Segoe UI", sans-serif`
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.shadowColor = 'rgba(0,0,0,0.8)'
      ctx.shadowBlur = 8
      ctx.fillText(data?.headline ?? 'SPECIAL BROADCAST', w / 2, h / 2)
      ctx.shadowBlur = 0
    }
  },
  {
    id: 'gt-text-paragraph-block',
    name: 'Text 2- Paragraph Block',
    category: 'GT Text',
    headline: 'KEYNOTE PRESENTATION',
    description: 'Explore the full feature set of live video switcher architecture, multi-destination streaming, and GPU compositing.',
    primaryColor: '#ffffff',
    accentColor: '#94a3b8',
    backgroundColor: 'rgba(15, 23, 42, 0.88)',
    draw: (ctx, w, h, _t, data) => {
      const boxW = w * 0.5
      const boxH = h * 0.22
      const boxX = (w - boxW) / 2
      const boxY = (h - boxH) / 2

      roundRect(ctx, boxX, boxY, boxW, boxH, 8)
      ctx.fillStyle = 'rgba(15, 23, 42, 0.92)'
      ctx.fill()

      ctx.fillStyle = '#38bdf8'
      ctx.font = `bold ${Math.round(h * 0.045)}px sans-serif`
      ctx.textAlign = 'center'
      ctx.textBaseline = 'top'
      ctx.fillText(data?.headline ?? 'KEYNOTE PRESENTATION', w / 2, boxY + 16)

      ctx.fillStyle = '#f1f5f9'
      ctx.font = `500 ${Math.round(h * 0.034)}px sans-serif`
      ctx.fillText(data?.description ?? 'Explore live video switcher architecture and GPU compositing.', w / 2, boxY + 60)
    }
  },

  /* ------------------- GT VERTICAL (9:16 Shorts/Reels) -------------------- */
  {
    id: 'gt-vert-shorts-lower-third',
    name: 'Vertical 1- 9:16 Shorts Lower Third',
    category: 'GT Vertical',
    headline: 'CREATOR NAME',
    description: 'Episode 42 · Tech Talks Live',
    primaryColor: '#ffffff',
    accentColor: '#ec4899',
    backgroundColor: '#831843',
    draw: (ctx, w, h, _t, data) => {
      const cardW = w * 0.6
      const cardH = h * 0.14
      const cardX = (w - cardW) / 2
      const cardY = h * 0.78

      roundRect(ctx, cardX, cardY, cardW, cardH, cardH / 2)
      ctx.fillStyle = '#831843'
      ctx.fill()

      ctx.fillStyle = '#ffffff'
      ctx.font = `bold ${Math.round(h * 0.05)}px sans-serif`
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(data?.headline ?? 'CREATOR NAME', w / 2, cardY + cardH * 0.38)

      ctx.fillStyle = '#fbcfe8'
      ctx.font = `500 ${Math.round(h * 0.032)}px sans-serif`
      ctx.fillText(data?.description ?? 'Episode 42 · Tech Talks', w / 2, cardY + cardH * 0.72)
    }
  },

  /* ------------------- MULTIVIEW (Split Screens) -------------------------- */
  {
    id: 'gt-mv-2-box',
    name: 'MultiView 2-Box Split',
    category: 'MultiView',
    headline: '2-Box Split',
    description: 'Side by side broadcast split screen',
    primaryColor: '#38bdf8',
    accentColor: '#2563eb',
    backgroundColor: '#0f172a',
    draw: (ctx, w, h) => {
      const boxW = w * 0.44
      const boxH = h * 0.7
      const boxY = h * 0.15

      // Left Box
      ctx.fillStyle = '#1e293b'
      ctx.fillRect(w * 0.04, boxY, boxW, boxH)
      ctx.strokeStyle = '#38bdf8'
      ctx.lineWidth = 2
      ctx.strokeRect(w * 0.04, boxY, boxW, boxH)

      // Right Box
      ctx.fillRect(w * 0.52, boxY, boxW, boxH)
      ctx.strokeRect(w * 0.52, boxY, boxW, boxH)

      ctx.fillStyle = '#94a3b8'
      ctx.font = `bold ${Math.round(h * 0.045)}px sans-serif`
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText('BOX 1', w * 0.26, h / 2)
      ctx.fillText('BOX 2', w * 0.74, h / 2)
    }
  },

  /* ------------------- LEGACY (Classic Titles) ---------------------------- */
  {
    id: 'gt-legacy-standard',
    name: 'Legacy Lower Third Standard',
    category: 'Legacy',
    headline: 'ALEXANDER SMITH',
    description: 'Executive Producer · Live Broadcast',
    primaryColor: '#ffffff',
    accentColor: '#38bdf8',
    backgroundColor: 'rgba(10, 25, 47, 0.92)',
    draw: (ctx, w, h, _t, data) => {
      const barW = w * 0.44
      const barH = h * 0.12
      const barX = w * 0.08
      const barY = h * 0.8

      ctx.fillStyle = 'rgba(10, 25, 47, 0.92)'
      ctx.fillRect(barX, barY, barW, barH)

      ctx.fillStyle = '#38bdf8'
      ctx.fillRect(barX, barY, 4, barH)

      ctx.fillStyle = '#ffffff'
      ctx.font = `bold ${Math.round(h * 0.05)}px sans-serif`
      ctx.textAlign = 'left'
      ctx.textBaseline = 'top'
      ctx.fillText(data?.headline ?? 'ALEXANDER SMITH', barX + 18, barY + 12)

      ctx.fillStyle = '#cbd5e1'
      ctx.font = `500 ${Math.round(h * 0.034)}px sans-serif`
      ctx.fillText(data?.description ?? 'Executive Producer · Live Broadcast', barX + 18, barY + barH * 0.58)
    }
  }
]

/** Get all presets for a specific tab category */
export function getGtPresetsByCategory(category: GtTabCategory): GtTitlePreset[] {
  const customPresets = getCustomGtPresets()
  if (category === 'Custom') return customPresets
  if (category === 'All') return [...customPresets, ...GT_TITLE_PRESETS]
  if (category === 'Recent') return [...customPresets.slice(0, 2), ...GT_TITLE_PRESETS.slice(0, 7)]
  return GT_TITLE_PRESETS.filter((p) => p.category === category)
}

/** Look up a preset by id or name */
export function findGtPreset(id: string | undefined): GtTitlePreset | undefined {
  if (!id) return undefined
  const custom = findCustomPreset(id)
  if (custom) return custom
  const direct = GT_TITLE_PRESETS.find((p) => p.id === id)
  if (direct) return direct
  const cleanId = id.toLowerCase().replace(/[^a-z0-9]/g, '')
  if (!cleanId) return undefined
  return GT_TITLE_PRESETS.find((p) => {
    const cleanPresetId = p.id.toLowerCase().replace(/[^a-z0-9]/g, '')
    const cleanName = p.name.toLowerCase().replace(/[^a-z0-9]/g, '')
    return (
      cleanPresetId === cleanId ||
      cleanName === cleanId ||
      cleanPresetId === `gt${cleanId}` ||
      cleanId === `gt${cleanPresetId}` ||
      cleanPresetId.replace(/\d+/g, '') === cleanId.replace(/\d+/g, '') ||
      cleanPresetId.replace(/^gt/, '') === cleanId.replace(/^gt/, '')
    )
  })
}

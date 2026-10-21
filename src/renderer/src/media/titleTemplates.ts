/**
 * Built-in Title Designer templates.
 *
 * Each template is a flat list of layers composited back-to-front onto a
 * 1920×1080 canvas. They are designed for the on-screen role implied by their
 * `category` (lower thirds sit near the bottom, tickers run the full width,
 * corners anchor at the screen edges) so an operator can pick one and drop
 * it onto a title input with no further layout work.
 *
 * The shape/text/image helpers below keep the layer definitions terse — a
 * single line per layer — without losing the field-binding power operators
 * need (e.g. `{{text}}` placeholders, runtime colour overrides, image slots
 * for sponsors/headshots/logos).
 */

import type {
  TitleFieldKey,
  TitleLayerAnimation,
  TitleTemplate,
  TitleTemplateCategory,
  TitleTemplateLayer
} from '@shared/types'
import { createId } from '@shared/id'

/* ---------------------------------------------------------- helpers */

const TEXT = (
  template: string,
  fontSize: number,
  rect: { x: number; y: number; width: number; height: number },
  overrides: Partial<{
    color: string
    colorField: TitleFieldKey
    background: string
    align: 'left' | 'center' | 'right'
    fontWeight: 400 | 500 | 600 | 700 | 800 | 900
    italic: boolean
    letterSpacing: number
    fontFamily: string
    paddingX: number
    paddingY: number
    wrap: boolean
    lineHeight: number
    valign: 'top' | 'middle' | 'bottom'
    maxLines: number
    fixedFontSize: boolean
    shadow: { color: string; blur: number; offsetX: number; offsetY: number }
    stroke: { color: string; width: number }
    ticker: boolean
    tickerSpeed: number
  }> = {}
): TitleTemplateLayer => ({
  id: createId('ly'),
  name: 'Text',
  kind: 'text',
  rect,
  rotation: 0,
  opacity: 1,
  visible: true,
  data: {
    kind: 'text',
    template,
    fontFamily: overrides.fontFamily ?? '"Segoe UI", system-ui, sans-serif',
    fontSize,
    fontWeight: overrides.fontWeight ?? 700,
    color: overrides.color ?? '#ffffff',
    colorField: overrides.colorField,
    background: overrides.background,
    align: overrides.align ?? 'left',
    italic: overrides.italic ?? false,
    letterSpacing: overrides.letterSpacing ?? 0,
    paddingX: overrides.paddingX ?? 16,
    paddingY: overrides.paddingY ?? 6,
    wrap: overrides.wrap ?? false,
    lineHeight: overrides.lineHeight,
    valign: overrides.valign,
    maxLines: overrides.maxLines,
    fixedFontSize: overrides.fixedFontSize,
    shadow: overrides.shadow,
    stroke: overrides.stroke,
    ticker: overrides.ticker,
    tickerSpeed: overrides.tickerSpeed
  }
})

const RECT = (
  rect: { x: number; y: number; width: number; height: number },
  overrides: Partial<{
    fill: string
    fillField: TitleFieldKey
    shape: 'rectangle' | 'rounded' | 'pill' | 'line' | 'banner' | 'bracket'
    stroke: string
    strokeWidth: number
    cornerRadius: number
    opacity: number
  }> = {}
): TitleTemplateLayer => ({
  id: createId('sh'),
  name: 'Shape',
  kind: 'shape',
  rect,
  rotation: 0,
  opacity: overrides.opacity ?? 1,
  visible: true,
  data: {
    kind: 'shape',
    shape: overrides.shape ?? 'rectangle',
    fill: overrides.fill ?? '#0f172a',
    fillField: overrides.fillField,
    stroke: overrides.stroke,
    strokeWidth: overrides.strokeWidth ?? 0,
    cornerRadius: overrides.cornerRadius ?? 0
  }
})

const IMG = (
  rect: { x: number; y: number; width: number; height: number },
  overrides: Partial<{
    source: 'placeholder' | 'file' | 'logo'
    placeholderColor: string
    placeholderText: string
    filePathField: TitleFieldKey
    defaultFilePath: string
    preserveAspectRatio: boolean
    opacity: number
  }> = {}
): TitleTemplateLayer => ({
  id: createId('im'),
  name: overrides.source === 'logo' ? 'Logo' : 'Image',
  kind: 'image',
  rect,
  rotation: 0,
  opacity: overrides.opacity ?? 1,
  visible: true,
  data: {
    kind: 'image',
    source: overrides.source ?? 'placeholder',
    filePathField: overrides.filePathField,
    defaultFilePath: overrides.defaultFilePath,
    placeholderColor: overrides.placeholderColor ?? '#1f2937',
    placeholderText: overrides.placeholderText,
    preserveAspectRatio: overrides.preserveAspectRatio ?? true
  }
})

const slide = (dir: 'Up' | 'Down' | 'Left' | 'Right', dur = 360, ease: 'easeOut' | 'easeInOut' = 'easeOut'): TitleLayerAnimation => ({
  type: dir === 'Up' || dir === 'Down' || dir === 'Left' || dir === 'Right'
    ? (`slide${dir}` as const)
    : 'none',
  durationMs: dur,
  delayMs: 0,
  easing: ease
})

const fade = (dur = 300): TitleLayerAnimation => ({
  type: 'fade',
  durationMs: dur,
  delayMs: 0,
  easing: 'easeOut'
})

const PRESET_TIMESTAMP = 0
const template = (
  id: string,
  name: string,
  category: TitleTemplateCategory,
  layers: TitleTemplateLayer[],
  description?: string,
  groupAnimation?: TitleLayerAnimation
): TitleTemplate => ({
  id,
  name,
  category,
  description,
  width: 1920,
  height: 1080,
  layers,
  groupAnimation,
  isPreset: true,
  createdAt: PRESET_TIMESTAMP,
  modifiedAt: PRESET_TIMESTAMP
})

/* ============================================================ presets */

/** 1. Classic single-line lower third — name bar with accent line. */
const classicNameBar = template(
  'preset-lower-classic',
  'Classic Name Bar',
  'lower-third',
  [
    RECT({ x: 0.08, y: 0.82, width: 0.42, height: 0.005 }, {
      shape: 'rectangle', fill: '#38bdf8'
    }),
    RECT({ x: 0.08, y: 0.825, width: 0.42, height: 0.09 }, {
      shape: 'rectangle', fill: 'rgba(15, 23, 42, 0.92)'
    }),
    TEXT('{{text}}', 42, { x: 0.09, y: 0.825, width: 0.4, height: 0.09 }, {
      align: 'left', paddingX: 18, paddingY: 8, color: '#ffffff'
    })
  ],
  'A single-line name bar with a thin accent above.',
  slide('Up', 380)
)

/** 2. Two-line lower third — name on top, role below. */
const twoLine = template(
  'preset-lower-two-line',
  'Two-Line Lower Third',
  'lower-third',
  [
    RECT({ x: 0.08, y: 0.79, width: 0.45, height: 0.135 }, {
      shape: 'rectangle', fill: 'rgba(15, 23, 42, 0.92)'
    }),
    RECT({ x: 0.08, y: 0.79, width: 0.01, height: 0.135 }, {
      shape: 'rectangle', fill: '#22c55e'
    }),
    TEXT('{{text}}', 40, { x: 0.09, y: 0.79, width: 0.43, height: 0.067 }, {
      align: 'left', paddingX: 16, paddingY: 4, color: '#ffffff', fontWeight: 700
    }),
    TEXT('{{subtext}}', 26, { x: 0.09, y: 0.857, width: 0.43, height: 0.068 }, {
      align: 'left', paddingX: 16, paddingY: 4, color: '#cbd5e1', fontWeight: 500
    })
  ],
  'Two lines: name + role/title beneath a green accent stripe.',
  slide('Up', 380)
)

/** 3. Bracket lower third — angled corners, modern look. */
const bracket = template(
  'preset-lower-bracket',
  'Bracket Lower Third',
  'lower-third',
  [
    RECT({ x: 0.08, y: 0.795, width: 0.4, height: 0.13 }, {
      shape: 'bracket', fill: 'rgba(15, 23, 42, 0.94)', cornerRadius: 6
    }),
    TEXT('{{text}}', 36, { x: 0.1, y: 0.795, width: 0.36, height: 0.065 }, {
      align: 'left', paddingX: 18, paddingY: 4, color: '#ffffff', fontWeight: 800,
      letterSpacing: 1
    }),
    TEXT('{{subtext}}', 24, { x: 0.1, y: 0.86, width: 0.36, height: 0.065 }, {
      align: 'left', paddingX: 18, paddingY: 4, color: '#fcd34d', fontWeight: 600
    })
  ],
  'Modern bracket-style name bar with a yellow accent line.',
  slide('Up', 360)
)

/** 4. Slide-up lower third — animated gradient bar. */
const slideUp = template(
  'preset-lower-slideup',
  'Slide-Up Lower Third',
  'lower-third',
  [
    RECT({ x: 0.08, y: 0.83, width: 0.5, height: 0.005 }, {
      shape: 'rectangle', fill: 'url:gradient1'
    }),
    RECT({ x: 0.08, y: 0.83, width: 0.5, height: 0.105 }, {
      shape: 'rectangle', fill: 'rgba(2, 6, 23, 0.92)'
    }),
    TEXT('{{text}}', 38, { x: 0.1, y: 0.83, width: 0.46, height: 0.055 }, {
      align: 'left', paddingX: 14, paddingY: 4, color: '#ffffff', fontWeight: 700
    }),
    TEXT('{{subtext}}', 24, { x: 0.1, y: 0.885, width: 0.46, height: 0.05 }, {
      align: 'left', paddingX: 14, paddingY: 2, color: '#94a3b8', fontWeight: 400
    })
  ],
  'Slides up from below the screen edge with a thin gradient top edge.',
  slide('Up', 420)
)

/** 5. Fade-in lower third — gentle opacity transition. */
const fadeIn = template(
  'preset-lower-fadein',
  'Fade-In Lower Third',
  'lower-third',
  [
    RECT({ x: 0.08, y: 0.82, width: 0.4, height: 0.115 }, {
      shape: 'rounded', fill: 'rgba(15, 23, 42, 0.9)', cornerRadius: 8
    }),
    TEXT('{{text}}', 38, { x: 0.09, y: 0.82, width: 0.38, height: 0.06 }, {
      align: 'left', paddingX: 18, paddingY: 4, color: '#ffffff', fontWeight: 700
    }),
    TEXT('{{subtext}}', 22, { x: 0.09, y: 0.88, width: 0.38, height: 0.055 }, {
      align: 'left', paddingX: 18, paddingY: 2, color: '#cbd5e1', fontWeight: 500
    })
  ],
  'Rounded card that fades in softly.',
  fade(420)
)

/** 6. Lower third with logo + name — image slot on the left. */
const logoAndName = template(
  'preset-lower-logo-name',
  'Logo + Name Lower Third',
  'lower-third',
  [
    RECT({ x: 0.08, y: 0.79, width: 0.5, height: 0.135 }, {
      shape: 'rectangle', fill: 'rgba(15, 23, 42, 0.92)'
    }),
    IMG({ x: 0.085, y: 0.8, width: 0.115, height: 0.115 }, {
      source: 'logo', placeholderColor: '#1e293b', placeholderText: 'LOGO',
      filePathField: 'logoFilePath', preserveAspectRatio: true
    }),
    RECT({ x: 0.205, y: 0.81, width: 0.002, height: 0.105 }, {
      shape: 'rectangle', fill: '#38bdf8'
    }),
    TEXT('{{text}}', 36, { x: 0.215, y: 0.795, width: 0.36, height: 0.065 }, {
      align: 'left', paddingX: 14, paddingY: 4, color: '#ffffff', fontWeight: 700
    }),
    TEXT('{{subtext}}', 22, { x: 0.215, y: 0.86, width: 0.36, height: 0.065 }, {
      align: 'left', paddingX: 14, paddingY: 4, color: '#cbd5e1', fontWeight: 500
    })
  ],
  'Logo on the left, name + role on the right. Drop a sponsor logo into the image slot.',
  slide('Up', 420)
)

/** 7. Bible verse lower third — large verse, small reference. */
const bibleVerse = template(
  'preset-lower-bible',
  'Bible Verse Lower Third',
  'bible',
  [
    RECT({ x: 0.08, y: 0.71, width: 0.6, height: 0.225 }, {
      shape: 'rounded', fill: 'rgba(15, 23, 42, 0.94)', cornerRadius: 10
    }),
    RECT({ x: 0.1, y: 0.73, width: 0.005, height: 0.185 }, {
      shape: 'rectangle', fill: '#fcd34d'
    }),
    TEXT('"{{text}}"', 30, { x: 0.115, y: 0.72, width: 0.555, height: 0.135 }, {
      align: 'left', paddingX: 12, paddingY: 4, color: '#ffffff', fontWeight: 500,
      italic: true, fontFamily: 'Georgia, "Times New Roman", serif'
    }),
    TEXT('{{subtext}}', 22, { x: 0.115, y: 0.86, width: 0.555, height: 0.05 }, {
      align: 'right', paddingX: 12, paddingY: 2, color: '#fcd34d', fontWeight: 700,
      letterSpacing: 1
    })
  ],
  'Italic verse with a small gold reference.',
  fade(500)
)

/** 8. Quote lower third — large quote, attribution. */
const quote = template(
  'preset-lower-quote',
  'Quote Lower Third',
  'lower-third',
  [
    RECT({ x: 0.12, y: 0.7, width: 0.76, height: 0.005 }, {
      shape: 'rectangle', fill: '#94a3b8'
    }),
    TEXT('"{{text}}"', 34, { x: 0.12, y: 0.71, width: 0.76, height: 0.16 }, {
      align: 'left', paddingX: 12, paddingY: 4, color: '#ffffff', fontWeight: 500,
      italic: true, fontFamily: 'Georgia, "Times New Roman", serif'
    }),
    TEXT('— {{subtext}}', 22, { x: 0.12, y: 0.87, width: 0.76, height: 0.05 }, {
      align: 'right', paddingX: 12, paddingY: 2, color: '#cbd5e1', fontWeight: 600
    })
  ],
  'Pull-quote treatment with attribution.',
  fade(500)
)

/** 9. Interview lower third — name + role on one row, no card. */
const interview = template(
  'preset-lower-interview',
  'Interview Lower Third',
  'interview',
  [
    TEXT('{{text}}', 38, { x: 0.1, y: 0.82, width: 0.45, height: 0.05 }, {
      align: 'left', paddingX: 12, paddingY: 4, color: '#ffffff', fontWeight: 800,
      shadow: { color: 'rgba(0,0,0,0.6)', blur: 4, offsetX: 0, offsetY: 2 }
    }),
    TEXT('{{subtext}}', 24, { x: 0.1, y: 0.87, width: 0.45, height: 0.05 }, {
      align: 'left', paddingX: 12, paddingY: 4, color: '#fbbf24', fontWeight: 600,
      shadow: { color: 'rgba(0,0,0,0.6)', blur: 4, offsetX: 0, offsetY: 2 }
    })
  ],
  'Two-line interview card with drop shadow — works over any background.',
  slide('Up', 360)
)

/** 10. Ticker (full) — bottom bar with red tag + ticker crawl. */
const tickerFull = template(
  'preset-ticker-full',
  'News Ticker',
  'ticker',
  [
    RECT({ x: 0, y: 0.93, width: 1, height: 0.07 }, {
      shape: 'rectangle', fill: 'rgba(10, 16, 28, 0.96)'
    }),
    RECT({ x: 0, y: 0.93, width: 0.13, height: 0.07 }, {
      shape: 'rectangle', fill: '#dc2626'
    }),
    TEXT('{{subtext}}', 28, { x: 0, y: 0.93, width: 0.13, height: 0.07 }, {
      align: 'center', paddingX: 6, paddingY: 8, color: '#ffffff', fontWeight: 800,
      letterSpacing: 1
    }),
    TEXT('{{text}}', 28, { x: 0.135, y: 0.93, width: 0.86, height: 0.07 }, {
      align: 'left', paddingX: 14, paddingY: 8, color: '#ffffff', fontWeight: 500,
      ticker: true, tickerSpeed: 140
    })
  ],
  'Bottom-of-screen news ticker with a red tag and scrolling text.',
  fade(200)
)

/** 11. Ticker (Text Only) — plain horizontal ticker, color is the headline. */
const tickerTextOnly = template(
  'preset-ticker-text-only',
  'Ticker (Text Only)',
  'ticker-text-only',
  [
    RECT({ x: 0, y: 0.94, width: 1, height: 0.06 }, {
      shape: 'rectangle', fill: 'rgba(0, 0, 0, 0.85)'
    }),
    TEXT('{{text}}', 30, { x: 0, y: 0.94, width: 1, height: 0.06 }, {
      align: 'left', paddingX: 20, paddingY: 4, colorField: 'color',
      color: '#fde68a', fontWeight: 700, letterSpacing: 2,
      ticker: true, tickerSpeed: 160
    })
  ],
  'Plain text-only ticker — change the colour to match the show.',
  fade(200)
)

/** 12. Ticker (Top) — top-of-screen scrolling banner. */
const tickerTop = template(
  'preset-ticker-top',
  'Top Ticker',
  'ticker',
  [
    RECT({ x: 0, y: 0, width: 1, height: 0.06 }, {
      shape: 'rectangle', fill: 'rgba(10, 16, 28, 0.96)'
    }),
    TEXT('{{text}}', 28, { x: 0, y: 0, width: 1, height: 0.06 }, {
      align: 'left', paddingX: 20, paddingY: 6, color: '#ffffff', fontWeight: 600,
      ticker: true, tickerSpeed: 130
    })
  ],
  'Top-of-screen scrolling ticker.',
  fade(200)
)

/** 13. Score bug — sport + team labels + live time. */
const scoreBug = template(
  'preset-score-bug',
  'Score Bug',
  'score',
  [
    RECT({ x: 0.03, y: 0.05, width: 0.28, height: 0.085 }, {
      shape: 'rounded', fill: 'rgba(15, 23, 42, 0.95)', cornerRadius: 6
    }),
    RECT({ x: 0.03, y: 0.05, width: 0.005, height: 0.085 }, {
      shape: 'rectangle', fill: '#22c55e'
    }),
    TEXT('{{text}}', 22, { x: 0.045, y: 0.05, width: 0.2, height: 0.04 }, {
      align: 'left', paddingX: 8, paddingY: 2, color: '#22c55e', fontWeight: 800,
      letterSpacing: 1
    }),
    TEXT('{{subtext}}', 20, { x: 0.045, y: 0.09, width: 0.26, height: 0.04 }, {
      align: 'left', paddingX: 8, paddingY: 2, color: '#ffffff', fontWeight: 600
    })
  ],
  'Top-left sports score bug — team in green, time below.',
  fade(280)
)

/** 14. Two-team score bug. */
const twoTeamScore = template(
  'preset-score-two-team',
  'Two-Team Score Bug',
  'score',
  [
    RECT({ x: 0.03, y: 0.05, width: 0.36, height: 0.11 }, {
      shape: 'rectangle', fill: 'rgba(15, 23, 42, 0.96)'
    }),
    RECT({ x: 0.03, y: 0.05, width: 0.06, height: 0.055 }, {
      shape: 'rectangle', fill: '#dc2626'
    }),
    TEXT('{{text}}', 26, { x: 0.095, y: 0.05, width: 0.28, height: 0.055 }, {
      align: 'left', paddingX: 8, paddingY: 4, color: '#ffffff', fontWeight: 800
    }),
    RECT({ x: 0.03, y: 0.105, width: 0.06, height: 0.055 }, {
      shape: 'rectangle', fill: '#2563eb'
    }),
    TEXT('{{subtext}}', 26, { x: 0.095, y: 0.105, width: 0.28, height: 0.055 }, {
      align: 'left', paddingX: 8, paddingY: 4, color: '#ffffff', fontWeight: 800
    })
  ],
  'Two-team score: red and blue squares with the team labels.',
  fade(280)
)

/** 15. Corner bug — small logo + tagline. */
const cornerBug = template(
  'preset-corner-bug',
  'Corner Bug (Logo + Tag)',
  'corner',
  [
    IMG({ x: 0.85, y: 0.06, width: 0.1, height: 0.1 }, {
      source: 'logo', placeholderColor: '#1e293b', placeholderText: 'LOGO',
      filePathField: 'logoFilePath', preserveAspectRatio: true
    }),
    TEXT('{{text}}', 18, { x: 0.85, y: 0.16, width: 0.13, height: 0.025 }, {
      align: 'left', paddingX: 6, paddingY: 2, color: '#ffffff', fontWeight: 700,
      letterSpacing: 1, shadow: { color: 'rgba(0,0,0,0.7)', blur: 4, offsetX: 0, offsetY: 2 }
    })
  ],
  'Small corner logo with a tagline beneath.',
  fade(400)
)

/** 16. Big title (full-screen) — centred headline + subtext. */
const bigTitle = template(
  'preset-fullscreen-big',
  'Big Title (Full Screen)',
  'fullscreen',
  [
    TEXT('{{text}}', 110, { x: 0.05, y: 0.4, width: 0.9, height: 0.14 }, {
      align: 'center', paddingX: 24, paddingY: 12, color: '#ffffff', fontWeight: 800,
      shadow: { color: 'rgba(0,0,0,0.5)', blur: 6, offsetX: 0, offsetY: 3 }
    }),
    RECT({ x: 0.45, y: 0.56, width: 0.1, height: 0.005 }, {
      shape: 'rectangle', fill: '#38bdf8'
    }),
    TEXT('{{subtext}}', 36, { x: 0.1, y: 0.58, width: 0.8, height: 0.08 }, {
      align: 'center', paddingX: 20, paddingY: 4, color: '#cbd5e1', fontWeight: 500
    })
  ],
  'Full-screen centred headline + subtext.',
  fade(500)
)

/** 17. Breaking news banner — top, red, animated. */
const breakingNews = template(
  'preset-breaking-banner',
  'Breaking News Banner',
  'breaking',
  [
    RECT({ x: 0, y: 0.04, width: 1, height: 0.085 }, {
      shape: 'rectangle', fill: '#dc2626'
    }),
    TEXT('BREAKING', 32, { x: 0, y: 0.04, width: 0.16, height: 0.085 }, {
      align: 'center', paddingX: 6, paddingY: 6, color: '#ffffff', fontWeight: 900,
      letterSpacing: 2, background: '#7f1d1d'
    }),
    TEXT('{{text}}', 32, { x: 0.17, y: 0.04, width: 0.83, height: 0.085 }, {
      align: 'left', paddingX: 14, paddingY: 6, color: '#ffffff', fontWeight: 700,
      ticker: true, tickerSpeed: 110
    })
  ],
  'Top-of-screen red breaking news banner with crawling text.',
  slide('Down', 360)
)

/** 18. Social handle — bottom-right, mono font. */
const socialHandle = template(
  'preset-social-handle',
  'Social Media Handle',
  'social',
  [
    RECT({ x: 0.76, y: 0.88, width: 0.22, height: 0.06 }, {
      shape: 'rounded', fill: 'rgba(15, 23, 42, 0.9)', cornerRadius: 8
    }),
    TEXT('{{text}}', 22, { x: 0.76, y: 0.88, width: 0.22, height: 0.06 }, {
      align: 'center', paddingX: 8, paddingY: 6, color: '#38bdf8', fontWeight: 700,
      fontFamily: '"Cascadia Code", "Consolas", monospace', letterSpacing: 1
    })
  ],
  'Bottom-right social media handle.',
  slide('Up', 360)
)

/** 19. Countdown title — number front, label back. */
const countdownTitle = template(
  'preset-countdown-title',
  'Countdown Title',
  'countdown',
  [
    TEXT('{{text}}', 220, { x: 0.2, y: 0.3, width: 0.6, height: 0.4 }, {
      align: 'center', paddingX: 12, paddingY: 8, color: '#fcd34d', fontWeight: 900,
      fontFamily: '"Segoe UI", system-ui, sans-serif'
    }),
    TEXT('{{subtext}}', 32, { x: 0.2, y: 0.72, width: 0.6, height: 0.06 }, {
      align: 'center', paddingX: 12, paddingY: 4, color: '#ffffff', fontWeight: 700,
      letterSpacing: 6
    })
  ],
  'Big centred number with a small label below.',
  fade(300)
)

/** 20. Right-side stack — vertical lower third at the right edge. */
const rightStack = template(
  'preset-lower-right-stack',
  'Right-Side Lower Third',
  'lower-third',
  [
    RECT({ x: 0.6, y: 0.79, width: 0.36, height: 0.135 }, {
      shape: 'rectangle', fill: 'rgba(15, 23, 42, 0.92)'
    }),
    RECT({ x: 0.96, y: 0.79, width: 0.005, height: 0.135 }, {
      shape: 'rectangle', fill: '#f97316'
    }),
    TEXT('{{text}}', 36, { x: 0.61, y: 0.79, width: 0.34, height: 0.067 }, {
      align: 'right', paddingX: 16, paddingY: 4, color: '#ffffff', fontWeight: 700
    }),
    TEXT('{{subtext}}', 22, { x: 0.61, y: 0.857, width: 0.34, height: 0.068 }, {
      align: 'right', paddingX: 16, paddingY: 4, color: '#cbd5e1', fontWeight: 500
    })
  ],
  'Anchored to the right edge with an orange accent stripe.',
  slide('Left', 380)
)

/** 21. Translucent lower third — frosted-glass style. */
const translucentLT = template(
  'preset-lower-translucent',
  'Translucent Lower Third',
  'lower-third',
  [
    RECT({ x: 0.08, y: 0.795, width: 0.5, height: 0.13 }, {
      shape: 'rounded', fill: 'rgba(255, 255, 255, 0.16)', cornerRadius: 14,
      stroke: 'rgba(255, 255, 255, 0.3)', strokeWidth: 1
    }),
    TEXT('{{text}}', 38, { x: 0.09, y: 0.795, width: 0.48, height: 0.07 }, {
      align: 'left', paddingX: 18, paddingY: 6, color: '#0f172a', fontWeight: 800
    }),
    TEXT('{{subtext}}', 22, { x: 0.09, y: 0.86, width: 0.48, height: 0.065 }, {
      align: 'left', paddingX: 18, paddingY: 4, color: '#1e293b', fontWeight: 500
    })
  ],
  'Frosted-glass lower third for light-on-dark video.',
  slide('Up', 420)
)

/** 22. Top middle logo bar — brand bar across the top. */
const topLogoBar = template(
  'preset-corner-top-logo-bar',
  'Top Brand Bar',
  'corner',
  [
    RECT({ x: 0.3, y: 0.03, width: 0.4, height: 0.06 }, {
      shape: 'pill', fill: 'rgba(15, 23, 42, 0.9)'
    }),
    IMG({ x: 0.32, y: 0.035, width: 0.05, height: 0.05 }, {
      source: 'logo', placeholderColor: '#1e293b', placeholderText: '',
      filePathField: 'logoFilePath', preserveAspectRatio: true
    }),
    TEXT('{{text}}', 22, { x: 0.375, y: 0.03, width: 0.32, height: 0.06 }, {
      align: 'center', paddingX: 12, paddingY: 6, color: '#ffffff', fontWeight: 700,
      letterSpacing: 1
    })
  ],
  'Top-centre pill with a logo and brand name.',
  fade(400)
)

/** 23. Lower third with image placeholder — headshot on the left. */
const headshotLT = template(
  'preset-lower-headshot',
  'Lower Third + Headshot',
  'lower-third',
  [
    RECT({ x: 0.08, y: 0.78, width: 0.46, height: 0.155 }, {
      shape: 'rectangle', fill: 'rgba(15, 23, 42, 0.92)'
    }),
    IMG({ x: 0.085, y: 0.785, width: 0.14, height: 0.145 }, {
      source: 'file', placeholderColor: '#475569', placeholderText: 'IMAGE',
      filePathField: 'imageFilePath', preserveAspectRatio: true
    }),
    TEXT('{{text}}', 36, { x: 0.235, y: 0.785, width: 0.295, height: 0.07 }, {
      align: 'left', paddingX: 14, paddingY: 6, color: '#ffffff', fontWeight: 700
    }),
    TEXT('{{subtext}}', 22, { x: 0.235, y: 0.86, width: 0.295, height: 0.07 }, {
      align: 'left', paddingX: 14, paddingY: 4, color: '#cbd5e1', fontWeight: 500
    })
  ],
  'Headshot placeholder on the left + name/role on the right.',
  slide('Up', 420)
)

/** 24. Side label — slim vertical badge on the right edge. */
const bottomBadge = template(
  'preset-corner-badge',
  'Bottom Badge',
  'corner',
  [
    RECT({ x: 0.86, y: 0.9, width: 0.12, height: 0.06 }, {
      shape: 'pill', fill: '#0ea5e9'
    }),
    TEXT('{{text}}', 18, { x: 0.86, y: 0.9, width: 0.12, height: 0.06 }, {
      align: 'center', paddingX: 8, paddingY: 6, color: '#ffffff', fontWeight: 800,
      letterSpacing: 1
    })
  ],
  'Bottom-right pill badge with a status word.',
  fade(300)
)

/* ----------------------------------------------------------- exported list */

export const PRESET_TITLE_TEMPLATES: TitleTemplate[] = [
  classicNameBar,
  twoLine,
  bracket,
  slideUp,
  fadeIn,
  logoAndName,
  bibleVerse,
  quote,
  interview,
  tickerFull,
  tickerTextOnly,
  tickerTop,
  scoreBug,
  twoTeamScore,
  cornerBug,
  bigTitle,
  breakingNews,
  socialHandle,
  countdownTitle,
  rightStack,
  translucentLT,
  topLogoBar,
  headshotLT,
  bottomBadge
]

/** Lookup by id; falls back to the first preset. */
export function findPresetTemplate(id: string | undefined): TitleTemplate {
  if (!id) return PRESET_TITLE_TEMPLATES[0]!
  return PRESET_TITLE_TEMPLATES.find((t) => t.id === id) ?? PRESET_TITLE_TEMPLATES[0]!
}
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
  TitleShapeLayer,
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
    rotation: number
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
  rotation: overrides.rotation ?? 0,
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
    rotation: number
    gradient: TitleShapeLayer['gradient']
    starfield: TitleShapeLayer['starfield']
  }> = {}
): TitleTemplateLayer => ({
  id: createId('sh'),
  name: overrides.starfield ? 'Backdrop' : 'Shape',
  kind: 'shape',
  rect,
  rotation: overrides.rotation ?? 0,
  opacity: overrides.opacity ?? 1,
  visible: true,
  data: {
    kind: 'shape',
    shape: overrides.shape ?? 'rectangle',
    // A star-field layer paints stars, not a backdrop — leave it transparent
    // so it doesn't paint an opaque rectangle over the gradients beneath it.
    fill: overrides.fill ?? (overrides.starfield ? 'rgba(0, 0, 0, 0)' : '#0f172a'),
    fillField: overrides.fillField,
    stroke: overrides.stroke,
    strokeWidth: overrides.strokeWidth ?? 0,
    cornerRadius: overrides.cornerRadius ?? 0,
    gradient: overrides.gradient,
    starfield: overrides.starfield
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

/* ------------------------------------------- Bible display (full frame) */

/**
 * Shared "open space" backdrop: a deep navy base, four coloured nebula lobes
 * and a procedural star field. Split out so the full-screen and picture-in-
 * picture templates stay visually identical frame-for-frame.
 *
 * Every fill is procedural and rect-relative, so these render crisply at any
 * output resolution and cost nothing to ship.
 */
const spaceBase = (seed: number): TitleTemplateLayer[] => [
  RECT({ x: 0, y: 0, width: 1, height: 1 }, {
    gradient: {
      type: 'linear',
      angle: 115,
      stops: [
        { offset: 0, color: '#0b1030' },
        { offset: 0.55, color: '#180d3d' },
        { offset: 1, color: '#04050f' }
      ]
    }
  }),
  RECT({ x: 0, y: 0, width: 1, height: 1 }, {
    gradient: {
      type: 'radial', cx: 0.18, cy: 0.28, radius: 0.46,
      stops: [
        { offset: 0, color: '#8b3ad6', opacity: 0.58 },
        { offset: 0.55, color: '#6d28b8', opacity: 0.18 },
        { offset: 1, color: '#6d28b8', opacity: 0 }
      ]
    }
  }),
  RECT({ x: 0, y: 0, width: 1, height: 1 }, {
    gradient: {
      type: 'radial', cx: 0.34, cy: 0.78, radius: 0.44,
      stops: [
        { offset: 0, color: '#d6338f', opacity: 0.5 },
        { offset: 0.5, color: '#a01f6a', opacity: 0.16 },
        { offset: 1, color: '#b21f74', opacity: 0 }
      ]
    }
  }),
  RECT({ x: 0, y: 0, width: 1, height: 1 }, {
    gradient: {
      type: 'radial', cx: 0.68, cy: 0.18, radius: 0.42,
      stops: [
        { offset: 0, color: '#2f66e0', opacity: 0.5 },
        { offset: 0.55, color: '#1d3f9e', opacity: 0.16 },
        { offset: 1, color: '#1d3f9e', opacity: 0 }
      ]
    }
  }),
  RECT({ x: 0, y: 0, width: 1, height: 1 }, {
    gradient: {
      type: 'radial', cx: 0.88, cy: 0.72, radius: 0.4,
      stops: [
        { offset: 0, color: '#3f2ad0', opacity: 0.42 },
        { offset: 1, color: '#3b2ad0', opacity: 0 }
      ]
    }
  }),
  RECT({ x: 0, y: 0, width: 1, height: 1 }, {
    starfield: { seed, count: 2600, brightness: 0.9, size: 1.6, color: '#ffffff', glowRatio: 0.03 }
  })
]

/**
 * The gold reference heading from the reference design — heavy weight, black
 * outline so it survives on top of a bright nebula.
 */
const referenceHeading = (
  rect: { x: number; y: number; width: number; height: number },
  fontSize = 56
): TitleTemplateLayer =>
  TEXT('{{subtext}}', fontSize, rect, {
    align: 'center',
    paddingX: 12,
    paddingY: 4,
    color: '#ffd400',
    colorField: 'color2',
    fontWeight: 900,
    letterSpacing: 1,
    fixedFontSize: true,
    stroke: { color: '#05060f', width: 6 },
    shadow: { color: 'rgba(0, 0, 0, 0.75)', blur: 10, offsetX: 0, offsetY: 3 }
  })

/** The verse body — bold white, centred, word-wrapped across several lines. */
const verseBody = (
  rect: { x: number; y: number; width: number; height: number },
  fontSize = 60,
  maxLines = 7
): TitleTemplateLayer =>
  TEXT('{{text}}', fontSize, rect, {
    align: 'center',
    paddingX: 10,
    paddingY: 10,
    color: '#ffffff',
    fontWeight: 800,
    wrap: true,
    lineHeight: 1.3,
    valign: 'middle',
    maxLines,
    fixedFontSize: true,
    shadow: { color: 'rgba(0, 0, 0, 0.6)', blur: 12, offsetX: 0, offsetY: 3 }
  })

/** 25. Full-screen scripture on an open-space backdrop. */
const bibleFullScreen = template(
  'preset-bible-fullscreen-space',
  'Scripture Full Screen (Space)',
  'bible',
  [
    ...spaceBase(0x5eed01),
    // Gentle scrim at the bottom keeps long passages readable.
    RECT({ x: 0, y: 0.55, width: 1, height: 0.45 }, {
      gradient: {
        type: 'linear',
        angle: 90,
        stops: [
          { offset: 0, color: '#02030c', opacity: 0 },
          { offset: 1, color: '#02030c', opacity: 0.55 }
        ]
      }
    }),
    referenceHeading({ x: 0.06, y: 0.07, width: 0.88, height: 0.1 }),
    verseBody({ x: 0.06, y: 0.22, width: 0.88, height: 0.64 }),
    IMG({ x: 0.885, y: 0.03, width: 0.085, height: 0.085 }, {
      source: 'logo', placeholderColor: 'rgba(0, 0, 0, 0)', placeholderText: '',
      filePathField: 'logoFilePath', preserveAspectRatio: true
    })
  ],
  'Verse centred over a star field with the gold reference above it — the classic church full-screen scripture.',
  fade(600)
)

/** 26. Full-screen scripture with the presenter in a panel on the right. */
const bibleWithPresenter = template(
  'preset-bible-fullscreen-presenter',
  'Scripture Full Screen + Presenter',
  'bible',
  [
    ...spaceBase(0x5eed02),
    // Darken the text side so white type always has contrast.
    RECT({ x: 0, y: 0, width: 1, height: 1 }, {
      gradient: {
        type: 'linear',
        angle: 0,
        stops: [
          { offset: 0, color: '#01020a', opacity: 0.62 },
          { offset: 0.62, color: '#01020a', opacity: 0.18 },
          { offset: 1, color: '#01020a', opacity: 0 }
        ]
      }
    }),
    RECT({ x: 0.752, y: 0.172, width: 0.243, height: 0.775 }, {
      shape: 'rectangle', fill: 'rgba(8, 12, 36, 0.6)',
      stroke: 'rgba(255, 255, 255, 0.65)', strokeWidth: 2
    }),
    IMG({ x: 0.755, y: 0.175, width: 0.237, height: 0.769 }, {
      source: 'file', placeholderColor: '#0d1436', placeholderText: 'PRESENTER',
      filePathField: 'imageFilePath', preserveAspectRatio: true
    }),
    referenceHeading({ x: 0.05, y: 0.1, width: 0.68, height: 0.095 }, 46),
    verseBody({ x: 0.05, y: 0.24, width: 0.68, height: 0.6 }, 52, 8),
    IMG({ x: 0.885, y: 0.03, width: 0.085, height: 0.085 }, {
      source: 'logo', placeholderColor: 'rgba(0, 0, 0, 0)', placeholderText: '',
      filePathField: 'logoFilePath', preserveAspectRatio: true
    })
  ],
  'Same star field, with the scripture on the left and the preacher framed on the right.',
  fade(600)
)

/** 27. Split layout — presenter beside a gradient scripture card. */
const bibleSplitCard = template(
  'preset-bible-split-card',
  'Split: Presenter + Scripture Card',
  'bible',
  [
    RECT({ x: 0, y: 0, width: 1, height: 1 }, {
      gradient: {
        type: 'linear',
        angle: 100,
        stops: [
          { offset: 0, color: '#222c52' },
          { offset: 0.5, color: '#161d3c' },
          { offset: 1, color: '#0a0e22' }
        ]
      }
    }),
    RECT({ x: 0.026, y: 0.075, width: 0.283, height: 0.605 }, {
      shape: 'rectangle', fill: 'rgba(10, 14, 34, 0.85)',
      stroke: 'rgba(255, 255, 255, 0.28)', strokeWidth: 1.5
    }),
    IMG({ x: 0.03, y: 0.08, width: 0.275, height: 0.595 }, {
      source: 'file', placeholderColor: '#141c3e', placeholderText: 'PRESENTER',
      filePathField: 'imageFilePath', preserveAspectRatio: true
    }),
    RECT({ x: 0.336, y: 0.075, width: 0.638, height: 0.605 }, {
      shape: 'rounded', cornerRadius: 6,
      gradient: {
        type: 'linear',
        angle: 40,
        stops: [
          { offset: 0, color: '#0f766e' },
          { offset: 0.45, color: '#4c1d95' },
          { offset: 1, color: '#b3185c' }
        ]
      }
    }),
    TEXT('{{text}}', 38, { x: 0.358, y: 0.125, width: 0.594, height: 0.385 }, {
      align: 'center', paddingX: 8, paddingY: 6, color: '#ffffff', fontWeight: 500,
      wrap: true, lineHeight: 1.42, valign: 'middle', maxLines: 7, fixedFontSize: true,
      fontFamily: 'Georgia, "Times New Roman", serif'
    }),
    RECT({ x: 0.567, y: 0.552, width: 0.176, height: 0.056 }, {
      shape: 'rounded', cornerRadius: 2,
      fill: 'rgba(0, 0, 0, 0.001)',
      stroke: 'rgba(255, 255, 255, 0.85)', strokeWidth: 1.5
    }),
    TEXT('{{subtext}}', 19, { x: 0.567, y: 0.552, width: 0.176, height: 0.056 }, {
      align: 'center', paddingX: 8, paddingY: 6, color: '#ffffff', fontWeight: 700,
      letterSpacing: 2, fixedFontSize: true
    }),
    IMG({ x: 0.885, y: 0.03, width: 0.085, height: 0.085 }, {
      source: 'logo', placeholderColor: 'rgba(0, 0, 0, 0)', placeholderText: '',
      filePathField: 'logoFilePath', preserveAspectRatio: true
    })
  ],
  'Presenter on the left, gradient scripture card with an outlined reference pill on the right.',
  fade(400)
)

/* --------------------------------------- Bible display (lower-third bars) */

/**
 * Scripture bars for the on-camera lower third. Every layout binds the
 * passage to `{{text}}` and the reference to `{{subtext}}` so all of them can
 * be driven straight from a Bible input without extra setup.
 */

/** 28. Reference block + cream verse bar — the "JOHN 3:16" stacked look. */
const bibleSplitBar = template(
  'preset-bible-split-bar',
  'Scripture Split Bar (Maroon)',
  'bible',
  [
    RECT({ x: 0.032, y: 0.782, width: 0.128, height: 0.128 }, {
      shape: 'rectangle',
      gradient: {
        type: 'linear',
        angle: 90,
        stops: [
          { offset: 0, color: '#5c1a15' },
          { offset: 1, color: '#38100d' }
        ]
      }
    }),
    RECT({ x: 0.158, y: 0.782, width: 0.81, height: 0.128 }, {
      shape: 'rectangle', fill: '#eadfd9'
    }),
    RECT({ x: 0.157, y: 0.782, width: 0.004, height: 0.128 }, {
      shape: 'rectangle', fill: '#ffffff'
    }),
    // Narrow block forces "John" / "3:16" onto two centred lines.
    TEXT('{{subtext}}', 34, { x: 0.036, y: 0.79, width: 0.12, height: 0.112 }, {
      align: 'center', paddingX: 4, paddingY: 4, color: '#ffffff', fontWeight: 800,
      wrap: true, lineHeight: 1.08, valign: 'middle', maxLines: 2, fixedFontSize: true
    }),
    TEXT('{{text}}', 31, { x: 0.178, y: 0.79, width: 0.775, height: 0.112 }, {
      align: 'left', paddingX: 16, paddingY: 6, color: '#16202f', fontWeight: 700,
      wrap: true, lineHeight: 1.25, valign: 'middle', maxLines: 3, fixedFontSize: true
    })
  ],
  'Dark maroon reference block beside a cream verse bar — reads clearly over any camera shot.',
  slide('Up', 420)
)

/** 29. White pill + navy arrow banner, with a logo/book slot on the left. */
const biblePillArrow = template(
  'preset-bible-pill-arrow',
  'Scripture Pill + Arrow',
  'bible',
  [
    RECT({ x: 0.012, y: 0.672, width: 0.976, height: 0.205 }, {
      shape: 'pill', fill: '#ffffff'
    }),
    IMG({ x: 0.018, y: 0.672, width: 0.14, height: 0.205 }, {
      source: 'logo', placeholderColor: 'rgba(0, 0, 0, 0)', placeholderText: '',
      filePathField: 'logoFilePath', preserveAspectRatio: true
    }),
    TEXT('{{subtext}}', 34, { x: 0.185, y: 0.672, width: 0.78, height: 0.205 }, {
      align: 'left', paddingX: 12, paddingY: 8, color: '#1f2d3d', fontWeight: 800,
      fixedFontSize: true
    }),
    RECT({ x: 0.175, y: 0.845, width: 0.792, height: 0.132 }, {
      shape: 'banner', fill: '#2b4256'
    }),
    TEXT('{{text}}', 32, { x: 0.205, y: 0.852, width: 0.72, height: 0.118 }, {
      align: 'center', paddingX: 10, paddingY: 6, color: '#ffffff', fontWeight: 700,
      wrap: true, lineHeight: 1.25, valign: 'middle', maxLines: 2, fixedFontSize: true
    })
  ],
  'White pill carrying the reference over a navy arrow banner with the verse.',
  slide('Up', 420)
)

/** 30. Angled red reference tag above a charcoal scripture bar. */
const bibleTagBar = template(
  'preset-bible-tag-bar',
  'Scripture Tag + Bar (Red)',
  'bible',
  [
    RECT({ x: 0.064, y: 0.628, width: 0.245, height: 0.066 }, {
      shape: 'rectangle', rotation: -3,
      gradient: {
        type: 'linear',
        angle: 0,
        stops: [
          { offset: 0, color: '#c63d2c' },
          { offset: 1, color: '#94231a' }
        ]
      }
    }),
    TEXT('{{subtext}}', 30, { x: 0.074, y: 0.628, width: 0.225, height: 0.066 }, {
      align: 'center', paddingX: 8, paddingY: 4, color: '#ffffff', fontWeight: 800,
      italic: true, rotation: -3, fixedFontSize: true
    }),
    RECT({ x: 0.04, y: 0.694, width: 0.915, height: 0.152 }, {
      shape: 'rectangle',
      gradient: {
        type: 'linear',
        angle: 90,
        stops: [
          { offset: 0, color: '#3b4147' },
          { offset: 1, color: '#1e2226' }
        ]
      }
    }),
    TEXT('{{text}}', 32, { x: 0.062, y: 0.7, width: 0.875, height: 0.14 }, {
      align: 'left', paddingX: 12, paddingY: 8, color: '#ffffff', fontWeight: 700,
      wrap: true, lineHeight: 1.3, valign: 'middle', maxLines: 3, fixedFontSize: true,
      shadow: { color: 'rgba(0, 0, 0, 0.5)', blur: 6, offsetX: 0, offsetY: 2 }
    })
  ],
  'Angled red reference tag sitting on a charcoal scripture bar.',
  slide('Up', 400)
)

/** 31. Purple rounded pill with a light blue "Scripture Reference" tab. */
const biblePurplePill = template(
  'preset-bible-purple-pill',
  'Scripture Purple Pill',
  'bible',
  [
    RECT({ x: 0.002, y: 0.852, width: 0.03, height: 0.082 }, {
      shape: 'rounded', cornerRadius: 14, fill: '#dc2626'
    }),
    RECT({ x: 0.968, y: 0.852, width: 0.03, height: 0.082 }, {
      shape: 'rounded', cornerRadius: 14, fill: '#dc2626'
    }),
    RECT({ x: 0.028, y: 0.842, width: 0.944, height: 0.1 }, {
      shape: 'rounded', cornerRadius: 22,
      gradient: {
        type: 'linear',
        angle: 0,
        stops: [
          { offset: 0, color: '#5b21b6' },
          { offset: 0.55, color: '#7c3aed' },
          { offset: 1, color: '#a21caf' }
        ]
      }
    }),
    TEXT('{{text}}', 27, { x: 0.056, y: 0.848, width: 0.888, height: 0.088 }, {
      align: 'left', paddingX: 10, paddingY: 6, color: '#ffffff', fontWeight: 600,
      wrap: true, lineHeight: 1.28, valign: 'middle', maxLines: 2, fixedFontSize: true
    }),
    RECT({ x: 0.04, y: 0.788, width: 0.2, height: 0.05 }, {
      shape: 'rounded', cornerRadius: 10, fill: '#dbeafe'
    }),
    TEXT('{{subtext}}', 21, { x: 0.04, y: 0.788, width: 0.2, height: 0.05 }, {
      align: 'center', paddingX: 8, paddingY: 6, color: '#1d4ed8', fontWeight: 700,
      letterSpacing: 1, fixedFontSize: true
    })
  ],
  'Violet scripture pill with red end caps and a light blue reference tab above it.',
  slide('Up', 400)
)

/** 32. Teal-to-indigo bar with a gold reference and orange rule. */
const bibleTealGold = template(
  'preset-bible-teal-gold',
  'Scripture Bar (Teal + Gold)',
  'bible',
  [
    RECT({ x: 0.178, y: 0.678, width: 0.812, height: 0.262 }, {
      shape: 'rectangle',
      gradient: {
        type: 'linear',
        angle: 120,
        stops: [
          { offset: 0, color: '#0e7490' },
          { offset: 0.5, color: '#155e75' },
          { offset: 1, color: '#1e2a6b' }
        ]
      }
    }),
    TEXT('{{subtext}}', 33, { x: 0.198, y: 0.696, width: 0.6, height: 0.052 }, {
      align: 'left', paddingX: 6, paddingY: 4, color: '#ffd400', fontWeight: 800,
      fixedFontSize: true
    }),
    RECT({ x: 0.196, y: 0.752, width: 0.3, height: 0.005 }, {
      shape: 'rectangle', fill: '#f97316'
    }),
    TEXT('{{text}}', 29, { x: 0.198, y: 0.766, width: 0.775, height: 0.16 }, {
      align: 'left', paddingX: 6, paddingY: 6, color: '#ffffff', fontWeight: 800,
      wrap: true, lineHeight: 1.34, valign: 'top', maxLines: 4, fixedFontSize: true
    }),
    RECT({ x: 0, y: 0.962, width: 0.16, height: 0.007 }, {
      shape: 'rectangle', fill: '#dc2626'
    })
  ],
  'Teal-to-indigo scripture bar with a gold reference and an orange rule.',
  slide('Up', 400)
)

/** 33. Verse with a timecode-style reference and book name, hairline above. */
const bibleVerseTimecode = template(
  'preset-bible-verse-timecode',
  'Scripture Timecode Bar',
  'bible',
  [
    RECT({ x: 0, y: 0.842, width: 1, height: 0.005 }, {
      shape: 'rectangle', fill: '#dc2626'
    }),
    RECT({ x: 0.152, y: 0.858, width: 0.003, height: 0.112 }, {
      shape: 'rectangle', fill: '#dc2626'
    }),
    // The reference doubles as the passage/timecode readout, e.g. "28:19-20".
    TEXT('{{subtext}}', 46, { x: 0.035, y: 0.854, width: 0.115, height: 0.06 }, {
      align: 'left', paddingX: 4, paddingY: 4, color: '#ffffff', fontWeight: 800,
      fixedFontSize: true, shadow: { color: 'rgba(0, 0, 0, 0.6)', blur: 6, offsetX: 0, offsetY: 2 }
    }),
    TEXT('{{tag}}', 23, { x: 0.035, y: 0.914, width: 0.115, height: 0.042 }, {
      align: 'left', paddingX: 4, paddingY: 4, color: '#ffffff', fontWeight: 600,
      letterSpacing: 1, fixedFontSize: true,
      shadow: { color: 'rgba(0, 0, 0, 0.6)', blur: 6, offsetX: 0, offsetY: 2 }
    }),
    TEXT('{{text}}', 23, { x: 0.168, y: 0.852, width: 0.82, height: 0.124 }, {
      align: 'left', paddingX: 6, paddingY: 6, color: '#ffffff', fontWeight: 500,
      wrap: true, lineHeight: 1.32, valign: 'middle', maxLines: 4, fixedFontSize: true,
      shadow: { color: 'rgba(0, 0, 0, 0.55)', blur: 6, offsetX: 0, offsetY: 2 }
    })
  ],
  'Red hairline with a passage readout, book name and the verse set out to the right.',
  fade(360)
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
  bottomBadge,
  bibleFullScreen,
  bibleWithPresenter,
  bibleSplitCard,
  bibleSplitBar,
  biblePillArrow,
  bibleTagBar,
  biblePurplePill,
  bibleTealGold,
  bibleVerseTimecode
]

/** Lookup by id; falls back to the first preset. */
export function findPresetTemplate(id: string | undefined): TitleTemplate {
  if (!id) return PRESET_TITLE_TEMPLATES[0]!
  return PRESET_TITLE_TEMPLATES.find((t) => t.id === id) ?? PRESET_TITLE_TEMPLATES[0]!
}
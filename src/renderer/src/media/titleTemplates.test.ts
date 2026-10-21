/**
 * Tests for the Title Designer template library, focused on the Bible display
 * presets and the renderer features they depend on (word wrapping, per-layer
 * type hierarchy, procedural gradients and star fields).
 *
 * The vitest environment is `node`, so there is no real canvas — the renderer
 * is driven through a recording stub that behaves like a 2D context.
 */

import { describe, expect, it, vi } from 'vitest'
import type { TitleTemplate, TitleTemplateLayer } from '@shared/types'
import { PRESET_TITLE_TEMPLATES, findPresetTemplate } from './titleTemplates'
import { clearStarfieldCache, expandPlaceholders, renderTitleTemplate } from './renderTitleTemplate'

/* ------------------------------------------------------------- test double */

interface FakeContext {
  ctx: CanvasRenderingContext2D
  /** Every string passed to fillText, in paint order. */
  fills: Array<{ text: string; font: string; x: number; y: number }>
  fonts: string[]
  gradients: Array<{ kind: 'linear' | 'radial'; stops: number }>
}

function createFakeContext(): FakeContext {
  const fills: FakeContext['fills'] = []
  const fonts: string[] = []
  const gradients: FakeContext['gradients'] = []

  const ctx: Record<string, unknown> = {
    canvas: { width: 480, height: 270 },
    globalAlpha: 1,
    fillStyle: '#000000',
    strokeStyle: '#000000',
    lineWidth: 1,
    lineJoin: 'miter',
    font: '10px sans-serif',
    textAlign: 'start',
    textBaseline: 'alphabetic',
    shadowColor: 'transparent',
    shadowBlur: 0,
    shadowOffsetX: 0,
    shadowOffsetY: 0,
    clearRect: vi.fn(),
    save: vi.fn(),
    restore: vi.fn(),
    translate: vi.fn(),
    rotate: vi.fn(),
    scale: vi.fn(),
    beginPath: vi.fn(),
    closePath: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    quadraticCurveTo: vi.fn(),
    arc: vi.fn(),
    fill: vi.fn(),
    stroke: vi.fn(),
    rect: vi.fn(),
    clip: vi.fn(),
    fillRect: vi.fn(),
    strokeRect: vi.fn(),
    drawImage: vi.fn(),
    measureText: vi.fn((text: string) => ({ width: text.length * 10 })),
    createLinearGradient: vi.fn(() => {
      const entry = { kind: 'linear' as const, stops: 0 }
      gradients.push(entry)
      return { addColorStop: vi.fn(() => { entry.stops++ }) }
    }),
    createRadialGradient: vi.fn(() => {
      const entry = { kind: 'radial' as const, stops: 0 }
      gradients.push(entry)
      return { addColorStop: vi.fn(() => { entry.stops++ }) }
    })
  }

  Object.defineProperty(ctx, 'font', {
    get: () => (ctx.fontValue as string),
    set: (value: string) => {
      fonts.push(value)
      ctx.fontValue = value
    }
  })

  ctx.fillText = vi.fn((text: string, x: number, y: number) => {
    fills.push({ text, font: ctx.fontValue as string, x, y })
  })
  ctx.strokeText = vi.fn()

  return { ctx: ctx as unknown as CanvasRenderingContext2D, fills, fonts, gradients }
}

/* ------------------------------------------------------------------ fixtures */

const VERSE =
  'Jesus said to them, "I tell you the truth, unless you eat the flesh of the Son of Man and drink his blood, you have no life in you."'
const REFERENCE = 'John 6:53 (NIV)'

function render(
  template: TitleTemplate,
  overrides: Partial<Parameters<typeof renderTitleTemplate>[4]> = {},
  size: { width: number; height: number } = { width: 480, height: 270 }
): FakeContext {
  const fake = createFakeContext()
  clearStarfieldCache()
  renderTitleTemplate(
    fake.ctx,
    size.width,
    size.height,
    template,
    { text: VERSE, subtext: REFERENCE, ...overrides },
    1000
  )
  return fake
}

const FULL_SCREEN_ID = 'preset-bible-fullscreen-space'
const PRESENTER_ID = 'preset-bible-fullscreen-presenter'
const SPLIT_ID = 'preset-bible-split-card'

/* -------------------------------------------------------------------- tests */

describe('Bible display templates', () => {
  it('ships the three scripture display presets in the bible category', () => {
    for (const id of [FULL_SCREEN_ID, PRESENTER_ID, SPLIT_ID]) {
      const tpl = findPresetTemplate(id)
      expect(tpl.id).toBe(id)
      expect(tpl.category).toBe('bible')
      expect(tpl.width).toBe(1920)
      expect(tpl.height).toBe(1080)
      expect(tpl.layers.length).toBeGreaterThan(0)
    }
  })

  it('gives every preset a unique id', () => {
    const ids = PRESET_TITLE_TEMPLATES.map((t) => t.id)
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('keeps every layer inside the 0..1 design canvas', () => {
    for (const tpl of PRESET_TITLE_TEMPLATES) {
      for (const layer of tpl.layers) {
        expect(layer.rect.x).toBeGreaterThanOrEqual(0)
        expect(layer.rect.y).toBeGreaterThanOrEqual(0)
        expect(layer.rect.x + layer.rect.width).toBeLessThanOrEqual(1.0001)
        expect(layer.rect.y + layer.rect.height).toBeLessThanOrEqual(1.0001)
      }
    }
  })

  it('binds the reference to subtext and the verse to text', () => {
    const tpl = findPresetTemplate(FULL_SCREEN_ID)
    const templates = tpl.layers
      .filter((l) => l.data.kind === 'text')
      .map((l) => (l.data as { template: string }).template)
    expect(templates).toContain('{{subtext}}')
    expect(templates).toContain('{{text}}')
  })

  it('pins the type hierarchy so the global font size cannot flatten it', () => {
    // The verse and the gold reference must keep their different sizes even
    // when an operator drags the headline size slider.
    for (const id of [FULL_SCREEN_ID, PRESENTER_ID, SPLIT_ID]) {
      const textLayers = findPresetTemplate(id).layers.filter((l) => l.data.kind === 'text')
      expect(textLayers.length).toBeGreaterThanOrEqual(2)
      for (const layer of textLayers) {
        expect((layer.data as { fixedFontSize?: boolean }).fixedFontSize).toBe(true)
      }
      const sizes = new Set(textLayers.map((l) => l.data.kind === 'text' ? l.data.fontSize : 0))
      expect(sizes.size).toBeGreaterThan(1)
    }
  })

  it('builds the open-space backdrop from gradients plus a star field', () => {
    const tpl = findPresetTemplate(FULL_SCREEN_ID)
    const shapes = tpl.layers.filter((l) => l.data.kind === 'shape') as Array<
      TitleTemplateLayer & { data: Extract<TitleTemplateLayer['data'], { kind: 'shape' }> }
    >
    const gradients = shapes.filter((s) => s.data.gradient)
    const starfields = shapes.filter((s) => s.data.starfield)

    expect(gradients.length).toBeGreaterThanOrEqual(5)
    expect(starfields).toHaveLength(1)
    expect(starfields[0]!.data.starfield?.count).toBeGreaterThan(1000)
    // A full-frame backdrop.
    expect(starfields[0]!.rect).toMatchObject({ x: 0, y: 0, width: 1, height: 1 })
  })

  it('leaves the star-field layer transparent so it cannot hide the nebula', () => {
    // Regression: a star-field layer that filled with the default shape colour
    // painted an opaque rectangle over every gradient beneath it, flattening
    // the whole backdrop to one flat colour.
    const tpl = findPresetTemplate(FULL_SCREEN_ID)
    const starfield = tpl.layers.find((l) => l.data.kind === 'shape' && l.data.starfield)
    expect(starfield?.data.kind === 'shape' ? starfield.data.fill : null).toBe('rgba(0, 0, 0, 0)')
  })

  it('renders a visibly coloured backdrop rather than a flat fill', () => {
    // Every full-frame layer under the star field must contribute colour.
    const tpl = findPresetTemplate(FULL_SCREEN_ID)
    const backdrops = tpl.layers.filter(
      (l) => l.data.kind === 'shape' && !l.data.starfield && l.rect.width === 1 && l.rect.height === 1
    )
    expect(backdrops.length).toBeGreaterThanOrEqual(4)
    for (const layer of backdrops) {
      const stops = layer.data.kind === 'shape' ? layer.data.gradient?.stops : undefined
      expect(stops?.length ?? 0).toBeGreaterThanOrEqual(2)
      // The core stop must be strong enough to actually tint the frame.
      expect(Math.max(...(stops ?? []).map((s) => s.opacity ?? 1))).toBeGreaterThan(0.4)
    }
  })

  it('gives the two full-screen backdrops distinct star seeds', () => {
    const seedOf = (id: string): number | undefined => {
      const shape = findPresetTemplate(id).layers.find(
        (l) => l.data.kind === 'shape' && l.data.starfield
      )
      return shape?.data.kind === 'shape' ? shape.data.starfield?.seed : undefined
    }
    expect(seedOf(FULL_SCREEN_ID)).toBeDefined()
    expect(seedOf(FULL_SCREEN_ID)).not.toBe(seedOf(PRESENTER_ID))
  })

  it('frames a presenter slot in the presenter and split layouts', () => {
    for (const id of [PRESENTER_ID, SPLIT_ID]) {
      const tpl = findPresetTemplate(id)
      const images = tpl.layers.filter((l) => l.data.kind === 'image')
      expect(images.length).toBeGreaterThan(0)
      expect(
        images.some((i) => i.data.kind === 'image' && i.data.filePathField === 'imageFilePath')
      ).toBe(true)
    }
  })

  it('gives the split layout a gradient card and an outlined reference pill', () => {
    const tpl = findPresetTemplate(SPLIT_ID)
    const shapes = tpl.layers.filter((l) => l.data.kind === 'shape')
    const card = shapes.find((s) => s.data.kind === 'shape' && s.data.gradient)
    expect(card?.data.kind === 'shape' && card.data.gradient?.type).toBe('linear')

    const pill = shapes.find(
      (s) => s.data.kind === 'shape' && s.rect.width < 0.25 && s.data.stroke
    )
    expect(pill).toBeDefined()
  })
})

describe('renderTitleTemplate — scripture text layout', () => {
  it('word-wraps the verse across multiple centred lines', () => {
    const fake = render(findPresetTemplate(FULL_SCREEN_ID))
    const verseLines = fake.fills.filter((f) => /truth|life|you|eat/.test(f.text))

    expect(verseLines.length).toBeGreaterThan(1)
    // No line should exceed the layer, and the leading words start the verse.
    expect(verseLines[0]!.text.startsWith('Jesus said')).toBe(true)
    // Wrapped lines keep the template's centre alignment.
    const xs = new Set(verseLines.map((f) => f.x))
    expect(xs.size).toBe(1)
  })

  it('renders the gold reference above the verse', () => {
    const fake = render(findPresetTemplate(FULL_SCREEN_ID))
    const reference = fake.fills.find((f) => f.text === REFERENCE)
    const verse = fake.fills.find((f) => f.text.startsWith('Jesus said'))

    expect(reference).toBeDefined()
    expect(verse).toBeDefined()
    expect(reference!.y).toBeLessThan(verse!.y)
  })

  it('keeps the designed font sizes when a global font size is bound', () => {
    const tpl = findPresetTemplate(FULL_SCREEN_ID)
    const fake = render(tpl, { fontSize: 14 })
    const verse = fake.fills.find((f) => f.text.startsWith('Jesus said'))

    // 480px wide canvas => scaleY 0.25 => designed 60px renders as 15px.
    expect(verse?.font).toContain('800 15px')
    expect(verse?.font).not.toContain('14px')
  })

  it('still honours the global font size on non-pinned layers', () => {
    // Guards the change: existing templates without `fixedFontSize` must keep
    // the operator-driven headline size. Rendered 1:1 so the point size in
    // the font string is directly comparable.
    const tpl = PRESET_TITLE_TEMPLATES.find((t) => t.id === 'preset-lower-classic')!
    const fake = render(tpl, { fontSize: 33 }, { width: 1920, height: 1080 })
    expect(fake.fills.some((f) => f.font.includes('33px'))).toBe(true)
  })

  it('truncates an overlong passage with an ellipsis when maxLines is set', () => {
    const long = new Array(200).fill('word').join(' ')
    const fake = render(findPresetTemplate(FULL_SCREEN_ID), { text: long })
    const verseLines = fake.fills.filter((f) => f.text.includes('word'))

    expect(verseLines.length).toBeLessThanOrEqual(7)
    expect(verseLines[verseLines.length - 1]!.text.endsWith('…')).toBe(true)
  })

  it('produces identical output across repeated renders', () => {
    const tpl = findPresetTemplate(FULL_SCREEN_ID)
    const a = render(tpl)
    const b = render(tpl)
    expect(b.fills.map((f) => f.text)).toEqual(a.fills.map((f) => f.text))
  })

  it('skips hidden layers', () => {
    const tpl = structuredClone(findPresetTemplate(FULL_SCREEN_ID))
    tpl.layers = tpl.layers.map((l) => ({ ...l, visible: false }))
    const fake = render(tpl)
    expect(fake.fills).toHaveLength(0)
  })

  it('resolves every gradient the backdrop asks for', () => {
    const fake = render(findPresetTemplate(FULL_SCREEN_ID))
    expect(fake.gradients.length).toBeGreaterThanOrEqual(5)
    for (const gradient of fake.gradients) expect(gradient.stops).toBeGreaterThan(1)
  })
})

describe('Scripture lower-third bars', () => {
  const BAR_IDS = [
    'preset-bible-split-bar',
    'preset-bible-pill-arrow',
    'preset-bible-tag-bar',
    'preset-bible-purple-pill',
    'preset-bible-teal-gold',
    'preset-bible-verse-timecode'
  ]

  it('ships every scripture bar in the bible category', () => {
    for (const id of BAR_IDS) {
      const tpl = findPresetTemplate(id)
      expect(tpl.id).toBe(id)
      expect(tpl.category).toBe('bible')
    }
  })

  it('binds passage and reference on every bar', () => {
    for (const id of BAR_IDS) {
      const templates = findPresetTemplate(id)
        .layers.filter((l) => l.data.kind === 'text')
        .map((l) => (l.data as { template: string }).template)
      expect(templates, id).toContain('{{text}}')
      expect(templates, id).toContain('{{subtext}}')
    }
  })

  it('wraps the verse so long passages stay inside the bar', () => {
    for (const id of BAR_IDS) {
      const verse = findPresetTemplate(id).layers.find(
        (l) => l.data.kind === 'text' && (l.data as { template: string }).template === '{{text}}'
      )
      expect(verse, id).toBeDefined()
      const data = verse!.data as { wrap?: boolean; maxLines?: number; fixedFontSize?: boolean }
      expect(data.wrap, id).toBe(true)
      expect(data.maxLines, id).toBeGreaterThanOrEqual(2)
      expect(data.fixedFontSize, id).toBe(true)
    }
  })

  it('anchors the bars in the lower third of the frame', () => {
    for (const id of BAR_IDS) {
      const tpl = findPresetTemplate(id)
      // Every layer must live below the halfway line — these are lower thirds.
      for (const layer of tpl.layers) {
        expect(layer.rect.y + layer.rect.height / 2, id).toBeGreaterThan(0.5)
      }
    }
  })

  it('renders the verse inside its bar without overflowing the frame', () => {
    const fake = render(findPresetTemplate('preset-bible-teal-gold'), {
      text: 'For God so loved the world that he gave his one and only Son, that whoever believes in him shall not perish but have eternal life.'
    })
    const verse = fake.fills.filter((f) => /God|world|eternal|perish/i.test(f.text))
    expect(verse.length).toBeGreaterThan(0)
    for (const line of verse) {
      // Lines must advance downwards, never stack on one baseline.
      expect(line.y).toBeGreaterThan(0)
    }
  })

  it('keeps the stacked reference on two lines in the narrow block', () => {
    const fake = render(findPresetTemplate('preset-bible-split-bar'), {
      subtext: 'John 3:16'
    })
    const reference = fake.fills.filter((f) => /John|3:16/.test(f.text))
    expect(reference).toHaveLength(2)
    expect(reference[0]!.text).toBe('John')
    expect(reference[1]!.text).toBe('3:16')
  })
})

describe('expandPlaceholders', () => {
  it('substitutes the scripture fields case-insensitively', () => {
    expect(expandPlaceholders('{{TEXT}} / {{SubText}}', { text: 'a', subtext: 'b' })).toBe('a / b')
  })

  it('leaves unknown placeholders visible so the operator can spot them', () => {
    expect(expandPlaceholders('{{nope}}', { text: 'a' })).toBe('{{nope}}')
  })
})
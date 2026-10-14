import { describe, expect, it } from 'vitest'
import {
  blendFactors,
  calculateCustomGridLayout,
  containRect,
  getMultiViewPreset,
  hexToRgb,
  MAX_RECT_SIZE,
  MIN_RECT_SIZE,
  MIN_VISIBLE_SLIVER,
  moveRect,
  multiviewQuad,
  rectToClipSpace,
  resizeRect,
  resizeRectHandle
} from './geometry'

describe('rectToClipSpace', () => {
  it('maps a full frame to the whole clip volume', () => {
    expect(rectToClipSpace({ x: 0, y: 0, width: 1, height: 1 })).toEqual({
      x: -1,
      y: -1,
      width: 2,
      height: 2
    })
  })

  it('flips Y so a rect at the top of the frame is at the top of the clip volume', () => {
    // Top-left quarter in screen terms.
    const clip = rectToClipSpace({ x: 0, y: 0, width: 0.5, height: 0.5 })
    expect(clip.x).toBe(-1)
    expect(clip.y).toBeCloseTo(0)
    expect(clip.width).toBeCloseTo(1)
    expect(clip.height).toBeCloseTo(1)
  })

  it('places a bottom-right rect at negative clip coordinates', () => {
    const clip = rectToClipSpace({ x: 0.5, y: 0.5, width: 0.5, height: 0.5 })
    expect(clip.x).toBeCloseTo(0)
    expect(clip.y).toBeCloseTo(-1)
  })

  it('centres a centred half-size rect on the origin', () => {
    const clip = rectToClipSpace({ x: 0.25, y: 0.25, width: 0.5, height: 0.5 })
    expect(clip.x).toBeCloseTo(-0.5)
    expect(clip.y).toBeCloseTo(-0.5)
  })
})

describe('blendFactors', () => {
  it('uses straight alpha for a normal layer', () => {
    expect(blendFactors('normal')).toEqual({ src: 'srcAlpha', dst: 'oneMinusSrcAlpha' })
  })

  it('uses additive blending for a merge layer', () => {
    expect(blendFactors('add').dst).toBe('one')
  })

  it('uses the destination colour for multiply', () => {
    expect(blendFactors('multiply').src).toBe('dstColor')
  })

  it('returns a factor pair for every supported mode', () => {
    for (const mode of ['normal', 'add', 'screen', 'multiply'] as const) {
      const factors = blendFactors(mode)
      expect(factors.src).toBeTruthy()
      expect(factors.dst).toBeTruthy()
    }
  })
})

describe('hexToRgb', () => {
  it('parses six-digit hex', () => {
    const { r, g, b } = hexToRgb('#00b140')
    expect(r).toBeCloseTo(0)
    expect(g).toBeCloseTo(0xb1 / 255, 2)
    expect(b).toBeCloseTo(0x40 / 255, 2)
  })

  it('expands three-digit shorthand', () => {
    expect(hexToRgb('#fff')).toEqual({ r: 1, g: 1, b: 1 })
  })

  it('falls back to black for garbage rather than throwing', () => {
    expect(hexToRgb('nonsense')).toEqual({ r: 0, g: 0, b: 0 })
  })
})

describe('containRect', () => {
  it('letterboxes a 16:9 source into a 4:3 output', () => {
    const rect = containRect(1024, 768, 1920, 1080)
    expect(rect.width).toBe(1)
    expect(rect.height).toBeLessThan(1)
    expect(rect.y).toBeGreaterThan(0)
  })

  it('fills exactly when the aspect ratios match', () => {
    const rect = containRect(1920, 1080, 1280, 720)
    expect(rect.width).toBeCloseTo(1)
    expect(rect.height).toBeCloseTo(1)
    expect(rect.x).toBeCloseTo(0)
  })

  it('is safe against zero dimensions', () => {
    expect(containRect(0, 0, 0, 0)).toEqual({ x: 0, y: 0, width: 1, height: 1 })
  })
})

describe('multiviewQuad', () => {
  it('tiles four inputs without overlap and stays inside the frame', () => {
    const rects = [0, 1, 2, 3].map((i) => multiviewQuad(i))
    for (const r of rects) {
      expect(r.x).toBeGreaterThanOrEqual(0)
      expect(r.y).toBeGreaterThanOrEqual(0)
      expect(r.x + r.width).toBeLessThanOrEqual(1)
      expect(r.y + r.height).toBeLessThanOrEqual(1)
    }
    // 2 columns: items 0/1 share the top row, items 2/3 share the bottom row.
    expect(rects[0]!.y).toBeCloseTo(rects[1]!.y)
    expect(rects[1]!.x).toBeGreaterThan(rects[0]!.x)
    expect(rects[2]!.y).toBeGreaterThan(rects[0]!.y)
    expect(rects[2]!.x).toBeCloseTo(rects[0]!.x)
    // Adjacent cells in a row must not overlap horizontally.
    expect(rects[0]!.x + rects[0]!.width).toBeLessThanOrEqual(rects[1]!.x)
  })
})

describe('calculateCustomGridLayout', () => {
  it('generates correct number of cells for arbitrary rows and cols', () => {
    const grid2x2 = calculateCustomGridLayout(2, 2)
    expect(grid2x2).toHaveLength(4)

    const grid3x3 = calculateCustomGridLayout(3, 3)
    expect(grid3x3).toHaveLength(9)

    const grid2x3 = calculateCustomGridLayout(2, 3)
    expect(grid2x3).toHaveLength(6)

    for (const cell of grid2x3) {
      expect(cell.x).toBeGreaterThanOrEqual(0)
      expect(cell.y).toBeGreaterThanOrEqual(0)
      expect(cell.x + cell.width).toBeLessThanOrEqual(1.0001)
      expect(cell.y + cell.height).toBeLessThanOrEqual(1.0001)
    }
  })
})

describe('getMultiViewPreset', () => {
  it('returns valid rects for standard 2-box and 4-box templates', () => {
    const twoBox = getMultiViewPreset('2-box')
    expect(twoBox).toHaveLength(2)
    expect(twoBox[0]!.x).toBeLessThan(twoBox[1]!.x)

    const fourBox = getMultiViewPreset('4-box')
    expect(fourBox).toHaveLength(4)

    const custom = getMultiViewPreset('custom-grid', 2, 4)
    expect(custom).toHaveLength(8)
  })
})

describe('moveRect', () => {
  it('moves by the delta in normalised units', () => {
    const next = moveRect({ x: 0.2, y: 0.3, width: 0.4, height: 0.4 }, 0.1, -0.1)
    expect(next.x).toBeCloseTo(0.3)
    expect(next.y).toBeCloseTo(0.2)
    expect(next.width).toBeCloseTo(0.4)
    expect(next.height).toBeCloseTo(0.4)
  })

  it('keeps a sliver of the layer inside the frame however far it is dragged', () => {
    const dragged = moveRect({ x: 0, y: 0, width: 0.5, height: 0.5 }, 5, 5)
    expect(dragged.x).toBeCloseTo(1 - MIN_VISIBLE_SLIVER)
    expect(dragged.y).toBeCloseTo(1 - MIN_VISIBLE_SLIVER)
    const other = moveRect({ x: 0, y: 0, width: 0.5, height: 0.5 }, -5, -5)
    expect(other.x).toBeCloseTo(MIN_VISIBLE_SLIVER - 0.5)
    expect(other.y).toBeCloseTo(MIN_VISIBLE_SLIVER - 0.5)
  })
})

describe('resizeRect', () => {
  it('resizes from the top-left anchor the sliders use', () => {
    const next = resizeRect({ x: 0.25, y: 0.25, width: 0.5, height: 0.5 }, 0.1, 0.1)
    expect(next.x).toBeCloseTo(0.25)
    expect(next.y).toBeCloseTo(0.25)
    expect(next.width).toBeCloseTo(0.6)
    expect(next.height).toBeCloseTo(0.6)
  })

  it('clamps to the slider range at both ends', () => {
    const tiny = resizeRect({ x: 0, y: 0, width: 0.5, height: 0.5 }, -5, -5)
    expect(tiny.width).toBeCloseTo(MIN_RECT_SIZE)
    const huge = resizeRect({ x: 0, y: 0, width: 0.5, height: 0.5 }, 9, 9)
    expect(huge.width).toBeCloseTo(MAX_RECT_SIZE)
  })

  it('keeps the aspect ratio when locked, driven by the dominant axis', () => {
    const base = { x: 0, y: 0, width: 0.6, height: 0.3 }
    const vertical = resizeRect(base, 0, 0.15, true)
    expect(vertical.height).toBeCloseTo(0.45)
    expect(vertical.width).toBeCloseTo(0.9)
    // A purely horizontal drag still has to scale rather than do nothing.
    const horizontal = resizeRect(base, 0.3, 0, true)
    expect(horizontal.width).toBeCloseTo(0.9)
    expect(horizontal.height).toBeCloseTo(0.45)
    expect(vertical.width / vertical.height).toBeCloseTo(2)
  })
})

describe('resizeRectHandle', () => {
  it('resizes from se corner matching default resize', () => {
    const base = { x: 0.2, y: 0.2, width: 0.5, height: 0.5 }
    const res = resizeRectHandle(base, 0.1, 0.1, 'se')
    expect(res.width).toBeCloseTo(0.6)
    expect(res.height).toBeCloseTo(0.6)
    expect(res.x).toBeCloseTo(0.2)
    expect(res.y).toBeCloseTo(0.2)
  })

  it('resizes from nw corner moving x and y while bottom-right stays anchored', () => {
    const base = { x: 0.2, y: 0.2, width: 0.5, height: 0.5 }
    const res = resizeRectHandle(base, 0.1, 0.1, 'nw')
    expect(res.width).toBeCloseTo(0.4)
    expect(res.height).toBeCloseTo(0.4)
    expect(res.x).toBeCloseTo(0.3)
    expect(res.y).toBeCloseTo(0.3)
  })
})


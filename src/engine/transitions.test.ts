import { describe, expect, it } from 'vitest'
import {
  clampUnit,
  easeInOutCubic,
  ftbLevel,
  slideOffset,
  slideSampleOffsets,
  transitionProgress,
  transitionParams,
  formatTransitionLabel
} from './transitions'

describe('transitionProgress', () => {
  it('reports 0 at the start and 1 at the end', () => {
    expect(transitionProgress(1000, 1000, 500)).toBe(0)
    expect(transitionProgress(1000, 1500, 500)).toBe(1)
  })

  it('interpolates linearly across the duration', () => {
    expect(transitionProgress(0, 250, 500)).toBeCloseTo(0.5)
  })

  it('clamps past the end so a dropped frame cannot overshoot', () => {
    expect(transitionProgress(0, 99999, 500)).toBe(1)
  })

  it('treats a zero or negative duration as already complete', () => {
    expect(transitionProgress(0, 0, 0)).toBe(1)
    expect(transitionProgress(0, 0, -5)).toBe(1)
  })

  it('treats a clock that runs backwards as not started', () => {
    expect(transitionProgress(1000, 500, 500)).toBe(0)
  })
})

describe('easing', () => {
  it('is pinned at both ends', () => {
    expect(easeInOutCubic(0)).toBe(0)
    expect(easeInOutCubic(1)).toBe(1)
  })

  it('is symmetric around the midpoint', () => {
    expect(easeInOutCubic(0.5)).toBeCloseTo(0.5)
    expect(easeInOutCubic(0.25) + easeInOutCubic(0.75)).toBeCloseTo(1)
  })

  it('clamps out-of-range input', () => {
    expect(easeInOutCubic(-1)).toBe(0)
    expect(easeInOutCubic(2)).toBe(1)
    expect(clampUnit(NaN)).toBe(0)
  })
})

describe('transitionParams', () => {
  it('makes a cut instantaneous regardless of progress', () => {
    expect(transitionParams('cut', 'right', 0.4).progress).toBe(0)
    expect(transitionParams('cut', 'right', 1).progress).toBe(1)
  })

  it('eases a fade and passes a wipe through linearly', () => {
    expect(transitionParams('fade', 'right', 0.25).progress).toBeCloseTo(easeInOutCubic(0.25))
    expect(transitionParams('merge', 'right', 0.25).progress).toBeCloseTo(easeInOutCubic(0.25))
    expect(transitionParams('wipe', 'right', 0.25).progress).toBeCloseTo(0.25)
  })
})

describe('slideOffset', () => {
  it('starts fully off-frame and lands in place', () => {
    const start = slideOffset('right', 0)
    expect(Math.abs(start.x)).toBeCloseTo(1)
    const end = slideOffset('right', 1)
    expect(end.x).toBeCloseTo(0)
    expect(end.y).toBeCloseTo(0)
  })

  it('moves along the requested axis only', () => {
    expect(slideOffset('up', 0).x).toBeCloseTo(0)
    expect(Math.abs(slideOffset('up', 0).y)).toBeCloseTo(1)
  })

  it('enters against the travel direction', () => {
    // A rightward edge pushes the incoming scene in from the left, and so on.
    expect(slideOffset('right', 0).x).toBeCloseTo(-1)
    expect(slideOffset('right', 0.25).x).toBeCloseTo(-0.75)
    expect(slideOffset('left', 0).x).toBeCloseTo(1)
    expect(slideOffset('down', 0).y).toBeCloseTo(-1)
    expect(slideOffset('up', 0).y).toBeCloseTo(1)
  })
})

describe('slideSampleOffsets', () => {
  it('samples the incoming at +dir*(1-p) and the outgoing at -dir*p', () => {
    const start = slideSampleOffsets('right', 0)
    expect(start.to.x).toBeCloseTo(1)
    expect(start.from.x).toBeCloseTo(0)
    const mid = slideSampleOffsets('right', 0.25)
    expect(mid.to.x).toBeCloseTo(0.75)
    expect(mid.from.x).toBeCloseTo(-0.25)
    const end = slideSampleOffsets('right', 1)
    expect(end.to.x).toBeCloseTo(0)
    expect(end.from.x).toBeCloseTo(-1)
  })

  it('meets at the progress position, so the scenes tile the frame', () => {
    for (const p of [0.1, 0.35, 0.5, 0.8]) {
      const { to, from } = slideSampleOffsets('right', p)
      // The incoming covers output x <= p and the outgoing x >= p, so there is a
      // hard travelling edge — not a blend, and never a transparent gap.
      expect(1 - to.x).toBeCloseTo(p)
      expect(-from.x).toBeCloseTo(p)
    }
  })

  it('keeps travel on one axis and still tiles the frame', () => {
    const up = slideSampleOffsets('up', 0.4)
    expect(up.to.x).toBeCloseTo(0)
    expect(up.from.x).toBeCloseTo(0)
    // For an upward edge the incoming scene comes in from below, against the
    // edge, so the boundary sits at 1 - p measured from the top.
    expect(up.to.y).toBeCloseTo(-0.6)
    expect(up.from.y).toBeCloseTo(0.4)
    // Incoming occupies [1-p, 1] and outgoing [0, 1-p]: they meet exactly, so
    // there is never a transparent gap or an overlap mid-slide.
    const incomingStart = -up.to.y
    const outgoingEnd = 1 - up.from.y
    expect(incomingStart).toBeCloseTo(0.6)
    expect(outgoingEnd).toBeCloseTo(0.6)
  })
})

describe('ftbLevel', () => {
  it('fades down toward the target without overshooting', () => {
    expect(ftbLevel(0, 1, 0.25)).toBeCloseTo(0.75)
    expect(ftbLevel(0, 0.1, 0.25)).toBe(0)
  })

  it('fades up toward the target without overshooting', () => {
    expect(ftbLevel(1, 0, 0.25)).toBeCloseTo(0.25)
    expect(ftbLevel(1, 0.9, 0.25)).toBe(1)
  })

  it('holds when already at target', () => {
    expect(ftbLevel(1, 1, 0.25)).toBe(1)
  })
})

describe('formatTransitionLabel', () => {
  it('formats labels for all transition kinds', () => {
    expect(formatTransitionLabel('cut')).toBe('Cut')
    expect(formatTransitionLabel('fade')).toBe('Fade')
    expect(formatTransitionLabel('wipe')).toBe('Wipe')
    expect(formatTransitionLabel('slide')).toBe('Slide')
    expect(formatTransitionLabel('merge')).toBe('Merge')
    expect(formatTransitionLabel('zoom')).toBe('Zoom')
    expect(formatTransitionLabel('crosszoom')).toBe('CrossZoom')
    expect(formatTransitionLabel('fly')).toBe('Fly')
    expect(formatTransitionLabel('flyrotate')).toBe('FlyRotate')
    expect(formatTransitionLabel('cube')).toBe('Cube')
    expect(formatTransitionLabel('cubezoom')).toBe('CubeZoom')
    expect(formatTransitionLabel('verticalwipe')).toBe('Vertical Wipe')
    expect(formatTransitionLabel('verticalslide')).toBe('Vertical Slide')
    expect(formatTransitionLabel('wiperiverse')).toBe('Wipe Reverse')
    expect(formatTransitionLabel('slidereverse')).toBe('Slide Reverse')
  })
})

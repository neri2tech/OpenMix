/**
 * Transition mathematics.
 *
 * Kept pure and separate from rendering: the compositor asks for the shader
 * parameters at a given progress, and the switcher asks how far along it is.
 * Both are testable without a canvas.
 */

import type { TransitionKind, WipeDirection } from '@shared/types'

export interface TransitionParams {
  /** 0 = show `from`, 1 = show `to`. */
  progress: number
  /** Wipe/slide travel axis. Fade and cut ignore it. */
  direction: WipeDirection
  kind: TransitionKind
}

/** Smooth ease used for fades — linear fades read as abrupt to the eye. */
export function easeInOutCubic(t: number): number {
  const x = clampUnit(t)
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2
}

export function clampUnit(value: number): number {
  if (!Number.isFinite(value)) return 0
  return Math.max(0, Math.min(1, value))
}

/**
 * Progress of a timed transition. Returns 1 once the duration has elapsed, so a
 * finished transition never lingers mid-way if a frame is dropped.
 */
export function transitionProgress(
  startedAt: number,
  now: number,
  durationMs: number
): number {
  if (!Number.isFinite(durationMs) || durationMs <= 0) return 1
  const elapsed = now - startedAt
  if (!Number.isFinite(elapsed) || elapsed <= 0) return 0
  return clampUnit(elapsed / durationMs)
}

export function transitionParams(
  kind: TransitionKind,
  direction: WipeDirection,
  progress: number
): TransitionParams {
  const p = clampUnit(progress)
  // A cut is instantaneous regardless of how it was scheduled.
  if (kind === 'cut') return { kind, direction, progress: p >= 1 ? 1 : 0 }
  if (
    kind === 'fade' ||
    kind === 'merge' ||
    kind === 'zoom' ||
    kind === 'crosszoom' ||
    kind === 'fly' ||
    kind === 'flyrotate' ||
    kind === 'cube' ||
    kind === 'cubezoom'
  ) {
    return { kind, direction, progress: easeInOutCubic(p) }
  }
  return { kind, direction, progress: p }
}

/** Unit vector for a wipe/slide direction: the direction the edge travels. */
export function directionVector(direction: WipeDirection): { dx: number; dy: number } {
  switch (direction) {
    case 'left':
      return { dx: -1, dy: 0 }
    case 'right':
      return { dx: 1, dy: 0 }
    case 'up':
      return { dx: 0, dy: -1 }
    case 'down':
      return { dx: 0, dy: 1 }
  }
}

/**
 * Translation of the incoming scene during a slide, in normalised units.
 *
 * The edge advances along the direction vector, so the incoming scene enters
 * *against* it: at progress 0 it sits one full frame behind the edge and at 1 it
 * is exactly in place. The sign matters — with the opposite sign the incoming
 * scene is composited as if it were the outgoing one, which is what made a slide
 * read as a cross-fade.
 */
export function slideOffset(
  direction: WipeDirection,
  progress: number
): { x: number; y: number } {
  const p = clampUnit(progress)
  const { dx, dy } = directionVector(direction)
  const travel = -(1 - p)
  return { x: dx * travel, y: dy * travel }
}

/**
 * UV offsets the transition shader samples at for a slide: the incoming scene at
 * `+dir*(1-p)` and the outgoing scene at `-dir*p`.
 *
 * The shader cannot import this module, so it mirrors these expressions; keeping
 * them here makes the convention (and its signs) testable. The invariant that
 * makes it a slide rather than a blend is that the two sampled regions meet at
 * exactly the progress position and together cover the frame.
 */
export function slideSampleOffsets(
  direction: WipeDirection,
  progress: number
): { to: { x: number; y: number }; from: { x: number; y: number } } {
  const p = clampUnit(progress)
  const { dx, dy } = directionVector(direction)
  const remaining = 1 - p
  return {
    to: { x: dx * remaining, y: dy * remaining },
    from: { x: -dx * p, y: -dy * p }
  }
}

/**
 * Fade-to-black opacity for the program output: 1 is a clean picture, 0 is
 * black. Modelled as a level rather than a boolean so the transition animates.
 */
export function ftbLevel(target: number, current: number, step: number): number {
  if (target < current) return Math.max(target, current - step)
  if (target > current) return Math.min(target, current + step)
  return current
}

export function formatTransitionLabel(kind: TransitionKind): string {
  switch (kind) {
    case 'cut':
      return 'Cut'
    case 'fade':
      return 'Fade'
    case 'zoom':
      return 'Zoom'
    case 'wipe':
      return 'Wipe'
    case 'slide':
      return 'Slide'
    case 'fly':
      return 'Fly'
    case 'crosszoom':
      return 'CrossZoom'
    case 'flyrotate':
      return 'FlyRotate'
    case 'cube':
      return 'Cube'
    case 'cubezoom':
      return 'CubeZoom'
    case 'verticalwipe':
      return 'Vertical Wipe'
    case 'verticalslide':
      return 'Vertical Slide'
    case 'merge':
      return 'Merge'
    case 'wiperiverse':
      return 'Wipe Reverse'
    case 'slidereverse':
      return 'Slide Reverse'
  }
}

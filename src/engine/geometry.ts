/**
 * Geometry and colour helpers shared by the compositor.
 *
 * These are pure so the mapping from the domain model (normalised 0..1 rects)
 * to graphics coordinates can be unit-tested without a GL context. Getting this
 * wrong is the classic source of flipped, mirrored or offset video.
 */

import type { BlendMode, Rect } from '@shared/types'

/** Smallest fraction of a layer that must stay inside the frame when dragged. */
export const MIN_VISIBLE_SLIVER = 0.05
/** Layer size limits, matching the settings sliders (10% to 300%). */
export const MIN_RECT_SIZE = 0.1
export const MAX_RECT_SIZE = 3

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value))
}

/**
 * Move a rect by a delta in normalised units, keeping at least a sliver of it
 * inside the frame.
 *
 * Dragging an input past the edge is legitimate — vMix operators park overlays
 * half off-frame — but losing it entirely is not recoverable by dragging, so the
 * sliver rule is what keeps a mis-drag one gesture away from being undone.
 */
export function moveRect(rect: Rect, dx: number, dy: number): Rect {
  const keepX = Math.min(Math.abs(rect.width), MIN_VISIBLE_SLIVER)
  const keepY = Math.min(Math.abs(rect.height), MIN_VISIBLE_SLIVER)
  return {
    ...rect,
    x: clamp(rect.x + dx, keepX - rect.width, 1 - keepX),
    y: clamp(rect.y + dy, keepY - rect.height, 1 - keepY)
  }
}

/**
 * Resize a rect from its top-left corner (the anchor the sliders use too).
 *
 * With `aspectLocked` the current width:height ratio is preserved and driven by
 * whichever axis moved more, so a corner drag scales naturally and even a
 * horizontal-only drag still resizes instead of doing nothing.
 */
export function resizeRect(rect: Rect, dw: number, dh: number, aspectLocked = false): Rect {
  if (!aspectLocked || rect.width <= 0 || rect.height <= 0) {
    return {
      ...rect,
      width: clamp(rect.width + dw, MIN_RECT_SIZE, MAX_RECT_SIZE),
      height: clamp(rect.height + dh, MIN_RECT_SIZE, MAX_RECT_SIZE)
    }
  }
  const ratio = rect.width / rect.height
  const drivenHeight = Math.abs(dh) >= Math.abs(dw) ? rect.height + dh : rect.height + dw / ratio
  // Both axes have to respect the same limits, so clamp the height to the
  // stricter of the two and derive the width from it.
  const minHeight = Math.max(MIN_RECT_SIZE, MIN_RECT_SIZE / ratio)
  const maxHeight = Math.min(MAX_RECT_SIZE, MAX_RECT_SIZE / ratio)
  const height = clamp(drivenHeight, minHeight, maxHeight)
  return { ...rect, width: height * ratio, height }
}

export type ResizeHandle = 'se' | 'sw' | 'ne' | 'nw' | 'n' | 's' | 'e' | 'w'

/**
 * Resize a rect from any corner or edge handle, keeping the opposite anchor stable.
 */
export function resizeRectHandle(
  rect: Rect,
  dx: number,
  dy: number,
  handle: ResizeHandle = 'se',
  aspectLocked = false
): Rect {
  let dw = 0
  let dh = 0
  let moveX = 0
  let moveY = 0

  switch (handle) {
    case 'se':
      dw = dx
      dh = dy
      break
    case 'sw':
      dw = -dx
      dh = dy
      moveX = -1
      break
    case 'ne':
      dw = dx
      dh = -dy
      moveY = -1
      break
    case 'nw':
      dw = -dx
      dh = -dy
      moveX = -1
      moveY = -1
      break
    case 'n':
      dh = -dy
      moveY = -1
      break
    case 's':
      dh = dy
      break
    case 'e':
      dw = dx
      break
    case 'w':
      dw = -dx
      moveX = -1
      break
  }

  let newW = clamp(rect.width + dw, MIN_RECT_SIZE, MAX_RECT_SIZE)
  let newH = clamp(rect.height + dh, MIN_RECT_SIZE, MAX_RECT_SIZE)

  if (aspectLocked && rect.width > 0 && rect.height > 0) {
    const ratio = rect.width / rect.height
    if (Math.abs(dw) >= Math.abs(dh)) {
      newH = clamp(newW / ratio, MIN_RECT_SIZE, MAX_RECT_SIZE)
      newW = newH * ratio
    } else {
      newW = clamp(newH * ratio, MIN_RECT_SIZE, MAX_RECT_SIZE)
      newH = newW / ratio
    }
  }

  const deltaW = newW - rect.width
  const deltaH = newH - rect.height

  let x = rect.x
  let y = rect.y
  if (moveX < 0) x = rect.x - deltaW
  if (moveY < 0) y = rect.y - deltaH

  const keepX = Math.min(Math.abs(newW), MIN_VISIBLE_SLIVER)
  const keepY = Math.min(Math.abs(newH), MIN_VISIBLE_SLIVER)

  return {
    ...rect,
    x: clamp(x, keepX - newW, 1 - keepX),
    y: clamp(y, keepY - newH, 1 - keepY),
    width: newW,
    height: newH
  }
}

/** Clip-space quad: origin bottom-left, extent in -1..1 on both axes. */
export interface ClipRect {
  x: number
  y: number
  width: number
  height: number
}

/**
 * Convert a normalised top-left-origin rect into clip space. Y is flipped
 * because the compositor's output canvas has its origin at the top while GL has
 * it at the bottom.
 */
export function rectToClipSpace(rect: Rect): ClipRect {
  const width = rect.width * 2
  const height = rect.height * 2
  return {
    x: rect.x * 2 - 1,
    y: 1 - rect.y * 2 - height,
    width,
    height
  }
}

/** GL blend factors for a layer blend mode. */
export interface BlendFactors {
  src: 'srcAlpha' | 'one' | 'dstColor' | 'zero'
  dst: 'oneMinusSrcAlpha' | 'one' | 'oneMinusSrcColor' | 'zero'
}

export function blendFactors(mode: BlendMode): BlendFactors {
  switch (mode) {
    case 'normal':
      return { src: 'srcAlpha', dst: 'oneMinusSrcAlpha' }
    case 'add':
      return { src: 'srcAlpha', dst: 'one' }
    case 'screen':
      return { src: 'one', dst: 'oneMinusSrcColor' }
    case 'multiply':
      return { src: 'dstColor', dst: 'oneMinusSrcAlpha' }
  }
}

/** Parse `#rgb` or `#rrggbb` into linear-ish 0..1 components. Falls back to black. */
export function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const match = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex.trim())
  if (!match) return { r: 0, g: 0, b: 0 }
  let body = match[1]!
  if (body.length === 3) {
    body = body[0]! + body[0]! + body[1]! + body[1]! + body[2]! + body[2]!
  }
  return {
    r: parseInt(body.slice(0, 2), 16) / 255,
    g: parseInt(body.slice(2, 4), 16) / 255,
    b: parseInt(body.slice(4, 6), 16) / 255
  }
}

/** Centred scale-and-fit rect used when a source has a different aspect ratio. */
export function containRect(
  outputWidth: number,
  outputHeight: number,
  sourceWidth: number,
  sourceHeight: number
): Rect {
  if (sourceWidth <= 0 || sourceHeight <= 0 || outputWidth <= 0 || outputHeight <= 0) {
    return { x: 0, y: 0, width: 1, height: 1 }
  }
  const sourceAspect = sourceWidth / sourceHeight
  const outputAspect = outputWidth / outputHeight
  let width = 1
  let height = 1
  if (sourceAspect > outputAspect) {
    height = outputAspect / sourceAspect
  } else {
    width = sourceAspect / outputAspect
  }
  return { x: (1 - width) / 2, y: (1 - height) / 2, width, height }
}

/** Tile positions for a 2x2 multi-view preview of up to four inputs. */
export function multiviewQuad(index: number, columns = 2): Rect {
  const cols = Math.max(1, columns)
  const rows = Math.ceil(4 / cols)
  const col = index % cols
  const row = Math.floor(index / cols) % rows
  const gap = 0.005
  const cellWidth = 1 / cols
  const cellHeight = 1 / rows
  return {
    x: col * cellWidth + gap,
    y: row * cellHeight + gap,
    width: cellWidth - gap * 2,
    height: cellHeight - gap * 2
  }
}

/**
 * Arbitrary custom grid layout generator for broadcast MultiView layers.
 * Calculates normalized (0..1) bounding boxes for each cell in an rows × cols grid
 * with configurable spacing gap and outer margin.
 */
export function calculateCustomGridLayout(
  rows: number,
  cols: number,
  gap = 0.015,
  margin = 0.02
): Rect[] {
  const safeRows = Math.max(1, Math.min(10, Math.round(rows)))
  const safeCols = Math.max(1, Math.min(10, Math.round(cols)))
  const safeGap = Math.max(0, Math.min(0.1, gap))
  const safeMargin = Math.max(0, Math.min(0.2, margin))

  const totalGapWidth = safeGap * (safeCols - 1)
  const totalGapHeight = safeGap * (safeRows - 1)
  const totalAvailableWidth = Math.max(0.1, 1 - safeMargin * 2 - totalGapWidth)
  const totalAvailableHeight = Math.max(0.1, 1 - safeMargin * 2 - totalGapHeight)

  const cellWidth = totalAvailableWidth / safeCols
  const cellHeight = totalAvailableHeight / safeRows

  const rects: Rect[] = []
  for (let r = 0; r < safeRows; r++) {
    for (let c = 0; c < safeCols; c++) {
      rects.push({
        x: Number((safeMargin + c * (cellWidth + safeGap)).toFixed(4)),
        y: Number((safeMargin + r * (cellHeight + safeGap)).toFixed(4)),
        width: Number(cellWidth.toFixed(4)),
        height: Number(cellHeight.toFixed(4))
      })
    }
  }
  return rects
}

export type MultiViewPresetTemplate =
  | '1-box'
  | 'full'
  | '2-box'
  | '2-box-split'
  | '2-box-vertical'
  | '2-box-3d-angle'
  | '2-box-3d-stage'
  | '3-box'
  | '3-box-left'
  | '3-box-right'
  | '3-box-bottom'
  | '4-box'
  | '4-box-bottom'
  | 'pip-bottom-right'
  | 'pip-bottom-left'
  | 'pip-top-right'
  | 'pip-top-left'
  | 'pip-sidebar'
  | 'pip-bottom-row'
  | '6-box'
  | '8-box'
  | '9-box'
  | '10-box'
  | 'custom-grid'

/**
 * Returns normalized rectangles for broadcast MultiView presets or custom grid layout.
 */
export function getMultiViewPreset(
  template: string,
  customRows = 2,
  customCols = 2,
  gap = 0.015,
  margin = 0.02
): Rect[] {
  switch (template) {
    case '1-box':
    case 'full':
      return [{ x: 0, y: 0, width: 1, height: 1 }]
    case '2-box-split':
      return [
        { x: 0, y: 0, width: 0.5, height: 1 },
        { x: 0.5, y: 0, width: 0.5, height: 1 }
      ]
    case '2-box':
      return [
        { x: 0.02, y: 0.15, width: 0.46, height: 0.70 },
        { x: 0.52, y: 0.15, width: 0.46, height: 0.70 }
      ]
    case '2-box-vertical':
      return [
        { x: 0.15, y: 0.02, width: 0.70, height: 0.46 },
        { x: 0.15, y: 0.52, width: 0.70, height: 0.46 }
      ]
    case '2-box-3d-angle':
      return [
        { x: 0.02, y: 0.10, width: 0.46, height: 0.80 },
        { x: 0.52, y: 0.10, width: 0.46, height: 0.80 }
      ]
    case '2-box-3d-stage':
      return [
        { x: 0.05, y: 0.02, width: 0.90, height: 0.46 },
        { x: 0.05, y: 0.52, width: 0.90, height: 0.46 }
      ]
    case '3-box':
    case '3-box-left':
      return [
        { x: 0.02, y: 0.12, width: 0.60, height: 0.76 },
        { x: 0.65, y: 0.12, width: 0.33, height: 0.36 },
        { x: 0.65, y: 0.52, width: 0.33, height: 0.36 }
      ]
    case '3-box-right':
      return [
        { x: 0.02, y: 0.12, width: 0.33, height: 0.36 },
        { x: 0.02, y: 0.52, width: 0.33, height: 0.36 },
        { x: 0.38, y: 0.12, width: 0.60, height: 0.76 }
      ]
    case '3-box-bottom':
      return [
        { x: 0.02, y: 0.04, width: 0.96, height: 0.54 },
        { x: 0.02, y: 0.60, width: 0.46, height: 0.36 },
        { x: 0.52, y: 0.60, width: 0.46, height: 0.36 }
      ]
    case '4-box':
      return [
        { x: 0.02, y: 0.04, width: 0.46, height: 0.44 },
        { x: 0.52, y: 0.04, width: 0.46, height: 0.44 },
        { x: 0.02, y: 0.52, width: 0.46, height: 0.44 },
        { x: 0.52, y: 0.52, width: 0.46, height: 0.44 }
      ]
    case '4-box-bottom':
      return [
        { x: 0.02, y: 0.02, width: 0.96, height: 0.64 },
        { x: 0.02, y: 0.68, width: 0.30, height: 0.30 },
        { x: 0.35, y: 0.68, width: 0.30, height: 0.30 },
        { x: 0.68, y: 0.68, width: 0.30, height: 0.30 }
      ]
    case 'pip-bottom-right':
      return [
        { x: 0.0, y: 0.0, width: 1.0, height: 1.0 },
        { x: 0.68, y: 0.65, width: 0.30, height: 0.30 }
      ]
    case 'pip-bottom-left':
      return [
        { x: 0.0, y: 0.0, width: 1.0, height: 1.0 },
        { x: 0.02, y: 0.65, width: 0.30, height: 0.30 }
      ]
    case 'pip-top-right':
      return [
        { x: 0.0, y: 0.0, width: 1.0, height: 1.0 },
        { x: 0.68, y: 0.05, width: 0.30, height: 0.30 }
      ]
    case 'pip-top-left':
      return [
        { x: 0.0, y: 0.0, width: 1.0, height: 1.0 },
        { x: 0.02, y: 0.05, width: 0.30, height: 0.30 }
      ]
    case 'pip-sidebar':
      return [
        { x: 0.02, y: 0.05, width: 0.70, height: 0.90 },
        { x: 0.75, y: 0.05, width: 0.23, height: 0.28 },
        { x: 0.75, y: 0.36, width: 0.23, height: 0.28 },
        { x: 0.75, y: 0.67, width: 0.23, height: 0.28 }
      ]
    case 'pip-bottom-row':
      return [
        { x: 0.02, y: 0.02, width: 0.96, height: 0.68 },
        { x: 0.02, y: 0.73, width: 0.22, height: 0.24 },
        { x: 0.26, y: 0.73, width: 0.22, height: 0.24 },
        { x: 0.50, y: 0.73, width: 0.22, height: 0.24 },
        { x: 0.74, y: 0.73, width: 0.22, height: 0.24 }
      ]
    case '6-box':
      return calculateCustomGridLayout(2, 3, gap, margin)
    case '8-box':
      return [
        { x: 0.02, y: 0.02, width: 0.68, height: 0.68 },
        { x: 0.72, y: 0.02, width: 0.26, height: 0.22 },
        { x: 0.72, y: 0.25, width: 0.26, height: 0.22 },
        { x: 0.72, y: 0.48, width: 0.26, height: 0.22 },
        { x: 0.02, y: 0.73, width: 0.22, height: 0.25 },
        { x: 0.26, y: 0.73, width: 0.22, height: 0.25 },
        { x: 0.50, y: 0.73, width: 0.22, height: 0.25 },
        { x: 0.74, y: 0.73, width: 0.22, height: 0.25 }
      ]
    case '9-box':
      return calculateCustomGridLayout(3, 3, gap, margin)
    case '10-box':
      return calculateCustomGridLayout(2, 5, gap, margin)
    case 'custom-grid':
    default:
      return calculateCustomGridLayout(customRows, customCols, gap, margin)
  }
}

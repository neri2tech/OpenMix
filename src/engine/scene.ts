/**
 * Scene graph operations. All functions are pure: they return new scenes and
 * never mutate their arguments, so the renderer can diff cheaply and the
 * behaviour is testable in isolation.
 */

import { createId } from '@shared/id'
import {
  DISABLED_CHROMA,
  FULL_FRAME,
  NEUTRAL_ADJUST,
  NO_CROP,
  type CropEdges,
  type InputDefinition,
  type InputId,
  type Layer,
  type LayerId,
  type Rect,
  type Scene
} from '@shared/types'

export function createScene(name: string): Scene {
  return { id: createId('sc'), name, layers: [] }
}

export function createLayer(inputId: InputId, overrides: Partial<Layer> = {}): Layer {
  return {
    id: createId('ly'),
    inputId,
    rect: { ...FULL_FRAME },
    opacity: 1,
    crop: { ...NO_CROP },
    blend: 'normal',
    chromaKey: { ...DISABLED_CHROMA },
    adjust: { ...NEUTRAL_ADJUST },
    visible: true,
    borderRadius: 0,
    ...overrides
  }
}

export function addLayer(scene: Scene, layer: Layer): Scene {
  return { ...scene, layers: [...scene.layers, layer] }
}

export function removeLayer(scene: Scene, layerId: LayerId): Scene {
  return { ...scene, layers: scene.layers.filter((l) => l.id !== layerId) }
}

/** Remove every layer referencing an input — used when an input is closed. */
export function removeLayersForInput(scene: Scene, inputId: InputId): Scene {
  const layers = scene.layers.filter((l) => l.inputId !== inputId)
  return layers.length === scene.layers.length ? scene : { ...scene, layers }
}

export function updateLayer(scene: Scene, layerId: LayerId, patch: Partial<Layer>): Scene {
  return {
    ...scene,
    layers: scene.layers.map((l) => (l.id === layerId ? { ...l, ...patch } : l))
  }
}

export function findLayer(scene: Scene, layerId: LayerId): Layer | undefined {
  return scene.layers.find((l) => l.id === layerId)
}

/**
 * Move a layer to a new index in draw order. Returns the scene unchanged when
 * the index is out of range or the layer is already there.
 */
export function reorderLayer(scene: Scene, layerId: LayerId, toIndex: number): Scene {
  const from = scene.layers.findIndex((l) => l.id === layerId)
  if (from < 0) return scene
  const target = clampIndex(toIndex, scene.layers.length - 1)
  if (target === from) return scene
  const layers = [...scene.layers]
  const [moved] = layers.splice(from, 1)
  if (!moved) return scene
  layers.splice(target, 0, moved)
  return { ...scene, layers }
}

/** Raise a layer towards the front (higher index draws later, on top). */
export function raiseLayer(scene: Scene, layerId: LayerId): Scene {
  const index = scene.layers.findIndex((l) => l.id === layerId)
  if (index < 0 || index === scene.layers.length - 1) return scene
  return reorderLayer(scene, layerId, index + 1)
}

export function lowerLayer(scene: Scene, layerId: LayerId): Scene {
  const index = scene.layers.findIndex((l) => l.id === layerId)
  if (index <= 0) return scene
  return reorderLayer(scene, layerId, index - 1)
}

/* ------------------------------------------------------------------ geometry */

function clampIndex(value: number, max: number): number {
  if (!Number.isFinite(value)) return 0
  return Math.max(0, Math.min(max, Math.trunc(value)))
}

export function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0
  return Math.max(0, Math.min(1, value))
}

/** Clamp a rect so it stays inside the output frame, keeping its size. */
export function clampRect(rect: Rect): Rect {
  const width = clamp01(rect.width)
  const height = clamp01(rect.height)
  return {
    x: Math.max(0, Math.min(1 - width, rect.x)),
    y: Math.max(0, Math.min(1 - height, rect.y)),
    width,
    height
  }
}

/**
 * Contain `sourceAspect` inside a target rect (letterbox), which is what an
 * operator expects when dropping a source that does not match the output.
 */
export function fitRect(
  rect: Rect,
  sourceAspect: number,
  outputAspect: number
): Rect {
  if (!Number.isFinite(sourceAspect) || sourceAspect <= 0) return rect
  const boxWidth = rect.width * outputAspect
  const boxHeight = rect.height
  const sourceInBox = sourceAspect / outputAspect
  let width = rect.width
  let height = rect.height
  if (sourceInBox > boxWidth / boxHeight) {
    height = (boxWidth / sourceInBox) / outputAspect
  } else {
    width = boxHeight * sourceInBox
  }
  return {
    x: rect.x + (rect.width - width) / 2,
    y: rect.y + (rect.height - height) / 2,
    width,
    height
  }
}

/** Crop edges as fractions of the source that survive the crop. */
export function croppedUv(crop: CropEdges): {
  u0: number
  v0: number
  u1: number
  v1: number
} {
  const left = clamp01(crop.left)
  const right = clamp01(crop.right)
  const top = clamp01(crop.top)
  const bottom = clamp01(crop.bottom)
  return {
    u0: left,
    v0: top,
    u1: Math.max(left, 1 - right),
    v1: Math.max(top, 1 - bottom)
  }
}

/**
 * Resolve the source UV window and destination rect for a layer's `fit` mode.
 *
 * `boxW`/`boxH` are the destination box in pixels, `srcW`/`srcH` the source's
 * natural size. Crop is applied first, then:
 * - `cover` trims the UV window (centred) so the source fills the box with no
 *   distortion and no black bars;
 * - `contain` shrinks the destination rect (centred) so the whole source shows;
 * - `stretch` (or unknown source size) returns the crop untouched.
 */
export function fitLayerUv(
  crop: CropEdges,
  rect: Rect,
  fit: 'cover' | 'contain' | 'stretch' | undefined,
  srcW: number,
  srcH: number,
  boxW: number,
  boxH: number
): { uv: { u0: number; v0: number; u1: number; v1: number }; rect: Rect } {
  const uv = croppedUv(crop)
  if (!fit || fit === 'stretch' || !(srcW > 0) || !(srcH > 0) || !(boxW > 0) || !(boxH > 0)) {
    return { uv, rect }
  }
  const visW = (uv.u1 - uv.u0) * srcW
  const visH = (uv.v1 - uv.v0) * srcH
  if (!(visW > 0) || !(visH > 0)) return { uv, rect }
  const srcAspect = visW / visH
  const boxAspect = boxW / boxH
  if (Math.abs(srcAspect - boxAspect) < 1e-3) return { uv, rect }

  if (fit === 'cover') {
    if (srcAspect > boxAspect) {
      // Source wider: trim left/right.
      const keep = (uv.u1 - uv.u0) * (boxAspect / srcAspect)
      const mid = (uv.u0 + uv.u1) / 2
      return { uv: { ...uv, u0: mid - keep / 2, u1: mid + keep / 2 }, rect }
    }
    const keep = (uv.v1 - uv.v0) * (srcAspect / boxAspect)
    const mid = (uv.v0 + uv.v1) / 2
    return { uv: { ...uv, v0: mid - keep / 2, v1: mid + keep / 2 }, rect }
  }

  // contain
  if (srcAspect > boxAspect) {
    const h = rect.height * (boxAspect / srcAspect)
    return { uv, rect: { ...rect, y: rect.y + (rect.height - h) / 2, height: h } }
  }
  const w = rect.width * (srcAspect / boxAspect)
  return { uv, rect: { ...rect, x: rect.x + (rect.width - w) / 2, width: w } }
}

/**
 * Recursively expand scenes containing MultiView inputs into their constituent
 * sub-box layers with transformed coordinates, crops, border radiuses and opacities.
 * Returns the original scene if no multiview inputs are present.
 */
export function expandMultiViewScene(
  scene: Scene | undefined,
  inputs: InputDefinition[],
  maxDepth = 3
): Scene | undefined {
  if (!scene) return undefined

  let hasMultiView = false
  for (const layer of scene.layers) {
    const input = inputs.find((i) => i.id === layer.inputId)
    if (
      input?.source.multiview?.enabled &&
      input.source.multiview.layers?.some((l) => l.enabled && l.inputId)
    ) {
      hasMultiView = true
      break
    }
  }

  if (!hasMultiView) return scene

  const expandedLayers: Layer[] = []

  function expandLayer(layer: Layer, depth: number, visited: Set<string>): void {
    if (depth > maxDepth) {
      expandedLayers.push(layer)
      return
    }

    const input = inputs.find((i) => i.id === layer.inputId)
    if (!input || !input.source.multiview?.enabled || !input.source.multiview.layers) {
      expandedLayers.push(layer)
      return
    }

    if (visited.has(input.id)) {
      expandedLayers.push(layer)
      return
    }

    const nextVisited = new Set(visited)
    nextVisited.add(input.id)

    // Base background layer (drawn first, fills the parent layer rect)
    expandedLayers.push({
      ...layer,
      id: `${layer.id}_bg`
    })

    // Sub-box layers (drawn in index order on top of background)
    for (const child of input.source.multiview.layers) {
      if (!child.enabled || !child.inputId) continue
      const childInput = inputs.find((i) => i.id === child.inputId)
      if (!childInput) continue

      const transformedRect: Rect = {
        x: layer.rect.x + child.rect.x * layer.rect.width,
        y: layer.rect.y + child.rect.y * layer.rect.height,
        width: child.rect.width * layer.rect.width,
        height: child.rect.height * layer.rect.height
      }

      const childLayer: Layer = {
        id: `${layer.id}_mv_${child.id || child.index}`,
        inputId: child.inputId,
        rect: transformedRect,
        crop: {
          top: child.crop?.top ?? 0,
          right: child.crop?.right ?? 0,
          bottom: child.crop?.bottom ?? 0,
          left: child.crop?.left ?? 0
        },
        opacity: layer.opacity * (child.opacity ?? 1),
        borderRadius: child.borderRadius ?? layer.borderRadius ?? 0,
        fit: child.fit ?? 'cover',
        border: child.border,
        blend: 'normal',
        chromaKey: { ...DISABLED_CHROMA },
        adjust: { ...NEUTRAL_ADJUST },
        visible: layer.visible
      }

      if (
        childInput.source.multiview?.enabled &&
        childInput.source.multiview.layers?.some((l) => l.enabled && l.inputId)
      ) {
        expandLayer(childLayer, depth + 1, nextVisited)
      } else {
        expandedLayers.push(childLayer)
      }
    }
  }

  for (const layer of scene.layers) {
    expandLayer(layer, 0, new Set())
  }

  return {
    ...scene,
    layers: expandedLayers
  }
}

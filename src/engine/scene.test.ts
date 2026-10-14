import { describe, expect, it } from 'vitest'
import {
  addLayer,
  clampRect,
  createLayer,
  createScene,
  croppedUv,
  expandMultiViewScene,
  fitRect,
  lowerLayer,
  raiseLayer,
  removeLayer,
  removeLayersForInput,
  reorderLayer,
  updateLayer
} from './scene'
import type { InputDefinition } from '@shared/types'

describe('scene graph', () => {
  it('adds layers in draw order, backmost first', () => {
    let scene = createScene('S')
    const a = createLayer('in_a')
    const b = createLayer('in_b')
    scene = addLayer(scene, a)
    scene = addLayer(scene, b)
    expect(scene.layers.map((l) => l.id)).toEqual([a.id, b.id])
  })

  it('does not mutate the input scene', () => {
    const scene = createScene('S')
    const next = addLayer(scene, createLayer('in_a'))
    expect(scene.layers).toHaveLength(0)
    expect(next.layers).toHaveLength(1)
  })

  it('removes a layer by id without touching others', () => {
    let scene = createScene('S')
    const a = createLayer('in_a')
    const b = createLayer('in_b')
    scene = addLayer(addLayer(scene, a), b)
    const after = removeLayer(scene, a.id)
    expect(after.layers.map((l) => l.id)).toEqual([b.id])
  })

  it('removes every layer referencing a closed input', () => {
    let scene = createScene('S')
    scene = addLayer(scene, createLayer('in_a'))
    scene = addLayer(scene, createLayer('in_b'))
    scene = addLayer(scene, createLayer('in_a'))
    const after = removeLayersForInput(scene, 'in_a')
    expect(after.layers).toHaveLength(1)
    expect(after.layers[0]!.inputId).toBe('in_b')
  })

  it('returns the same scene object when removing nothing', () => {
    const scene = addLayer(createScene('S'), createLayer('in_a'))
    expect(removeLayersForInput(scene, 'in_zzz')).toBe(scene)
  })

  it('raises and lowers a layer', () => {
    let scene = createScene('S')
    const a = createLayer('in_a')
    const b = createLayer('in_b')
    const c = createLayer('in_c')
    scene = addLayer(addLayer(addLayer(scene, a), b), c)

    const raised = raiseLayer(scene, a.id)
    expect(raised.layers.map((l) => l.id)).toEqual([b.id, a.id, c.id])

    const lowered = lowerLayer(c.id ? scene : scene, c.id)
    expect(lowered.layers.map((l) => l.id)).toEqual([a.id, c.id, b.id])
  })

  it('clamps a raise at the front and a lower at the back', () => {
    let scene = createScene('S')
    const a = createLayer('in_a')
    const b = createLayer('in_b')
    scene = addLayer(addLayer(scene, a), b)
    expect(raiseLayer(scene, b.id)).toBe(scene)
    expect(lowerLayer(scene, a.id)).toBe(scene)
  })

  it('reorders into range and ignores out-of-range targets', () => {
    let scene = createScene('S')
    const a = createLayer('in_a')
    const b = createLayer('in_b')
    scene = addLayer(addLayer(scene, a), b)
    expect(reorderLayer(scene, a.id, 0)).toBe(scene)
    expect(reorderLayer(scene, a.id, 99).layers.map((l) => l.id)).toEqual([b.id, a.id])
  })

  it('applies a partial patch to one layer only', () => {
    let scene = createScene('S')
    const a = createLayer('in_a')
    const b = createLayer('in_b')
    scene = addLayer(addLayer(scene, a), b)
    const after = updateLayer(scene, a.id, { opacity: 0.25 })
    expect(after.layers[0]!.opacity).toBe(0.25)
    expect(after.layers[1]!.opacity).toBe(1)
  })
})

describe('geometry', () => {
  it('keeps a rect inside the frame, preserving size', () => {
    const rect = clampRect({ x: 0.9, y: 0.9, width: 0.5, height: 0.5 })
    expect(rect.x).toBeCloseTo(0.5)
    expect(rect.y).toBeCloseTo(0.5)
    expect(rect.width).toBeCloseTo(0.5)
  })

  it('letterboxes a wider source inside a full-frame slot', () => {
    // 16:9 source into a 1:1 output slot: bars top and bottom.
    const fitted = fitRect({ x: 0, y: 0, width: 1, height: 1 }, 16 / 9, 1)
    expect(fitted.width).toBeCloseTo(1)
    expect(fitted.height).toBeCloseTo(9 / 16)
    expect(fitted.y).toBeGreaterThan(0)
  })

  it('pillarboxes a taller source', () => {
    const fitted = fitRect({ x: 0, y: 0, width: 1, height: 1 }, 9 / 16, 1)
    expect(fitted.height).toBeCloseTo(1)
    expect(fitted.width).toBeCloseTo(9 / 16)
  })

  it('leaves the rect alone for an invalid aspect', () => {
    const rect = { x: 0, y: 0, width: 1, height: 1 }
    expect(fitRect(rect, 0, 16 / 9)).toEqual(rect)
    expect(fitRect(rect, NaN, 16 / 9)).toEqual(rect)
  })

  it('converts crop edges into texture coordinates', () => {
    const uv = croppedUv({ top: 0.1, right: 0.2, bottom: 0.3, left: 0.05 })
    expect(uv.u0).toBeCloseTo(0.05)
    expect(uv.v0).toBeCloseTo(0.1)
    expect(uv.u1).toBeCloseTo(0.8)
    expect(uv.v1).toBeCloseTo(0.7)
  })

  it('never produces an inverted crop region', () => {
    const uv = croppedUv({ top: 0.9, right: 0.9, bottom: 0.9, left: 0.9 })
    expect(uv.u1).toBeGreaterThanOrEqual(uv.u0)
    expect(uv.v1).toBeGreaterThanOrEqual(uv.v0)
  })
})

function mockInput(
  id: string,
  kind: InputDefinition['kind'],
  name: string,
  source: InputDefinition['source'] = {}
): InputDefinition {
  return {
    id,
    kind,
    name,
    source,
    createdAt: Date.now(),
    loop: false,
    paused: false
  }
}

describe('expandMultiViewScene', () => {
  it('returns undefined if scene is undefined', () => {
    expect(expandMultiViewScene(undefined, [])).toBeUndefined()
  })

  it('returns identical scene when no multiview inputs exist', () => {
    const scene = createScene('Normal')
    const layer = createLayer('cam1')
    scene.layers.push(layer)
    const inputs: InputDefinition[] = [mockInput('cam1', 'camera', 'Camera 1')]
    const expanded = expandMultiViewScene(scene, inputs)
    expect(expanded).toBe(scene)
    expect(expanded?.layers).toHaveLength(1)
    expect(expanded?.layers[0]?.inputId).toBe('cam1')
  })

  it('expands a 2-Box Split multiview input into background and child box layers', () => {
    const inputs: InputDefinition[] = [
      mockInput('cam1', 'camera', 'Cam 1'),
      mockInput('file1', 'file', 'Video 1'),
      mockInput('mv1', 'multiview', '2-Box Split', {
        colour: '#0a0f1d',
        multiview: {
          enabled: true,
          template: '2-box',
          layers: [
            {
              id: 'box1',
              index: 1,
              enabled: true,
              inputId: 'cam1',
              rect: { x: 0.02, y: 0.1, width: 0.46, height: 0.8 },
              crop: { top: 0.05, right: 0.05, bottom: 0.05, left: 0.05 },
              opacity: 1,
              borderRadius: 8
            },
            {
              id: 'box2',
              index: 2,
              enabled: true,
              inputId: 'file1',
              rect: { x: 0.52, y: 0.1, width: 0.46, height: 0.8 },
              crop: { top: 0, right: 0, bottom: 0, left: 0 },
              opacity: 0.9,
              borderRadius: 12
            }
          ]
        }
      })
    ]

    const scene = createScene('Program')
    scene.layers.push(createLayer('mv1', { rect: { x: 0, y: 0, width: 1, height: 1 } }))

    const expanded = expandMultiViewScene(scene, inputs)
    expect(expanded).toBeDefined()
    // Should have 1 background layer + 2 box layers = 3 layers total
    expect(expanded?.layers).toHaveLength(3)

    const [bg, b1, b2] = expanded!.layers
    expect(bg?.inputId).toBe('mv1')
    expect(bg?.id).toContain('_bg')

    expect(b1?.inputId).toBe('cam1')
    expect(b1?.rect).toEqual({ x: 0.02, y: 0.1, width: 0.46, height: 0.8 })
    expect(b1?.crop).toEqual({ top: 0.05, right: 0.05, bottom: 0.05, left: 0.05 })
    expect(b1?.borderRadius).toBe(8)

    expect(b2?.inputId).toBe('file1')
    expect(b2?.rect).toEqual({ x: 0.52, y: 0.1, width: 0.46, height: 0.8 })
    expect(b2?.opacity).toBeCloseTo(0.9)
    expect(b2?.borderRadius).toBe(12)
  })

  it('correctly transforms child box coordinates when the multiview input itself is positioned/scaled', () => {
    const inputs: InputDefinition[] = [
      mockInput('cam1', 'camera', 'Cam'),
      mockInput('mv1', 'multiview', 'PiP Split', {
        multiview: {
          enabled: true,
          layers: [
            {
              id: 'b1',
              index: 1,
              enabled: true,
              inputId: 'cam1',
              rect: { x: 0.5, y: 0.5, width: 0.5, height: 0.5 },
              crop: { top: 0, right: 0, bottom: 0, left: 0 },
              opacity: 1
            }
          ]
        }
      })
    ]

    const scene = createScene('PiP')
    // Parent layer scaled to half width and placed at top-right: x: 0.5, y: 0, width: 0.5, height: 0.5
    scene.layers.push(
      createLayer('mv1', {
        rect: { x: 0.5, y: 0, width: 0.5, height: 0.5 },
        opacity: 0.8
      })
    )

    const expanded = expandMultiViewScene(scene, inputs)
    expect(expanded?.layers).toHaveLength(2)

    const child = expanded?.layers[1]
    expect(child?.inputId).toBe('cam1')
    // Child x: 0.5 + 0.5 * 0.5 = 0.75
    expect(child?.rect.x).toBeCloseTo(0.75)
    // Child y: 0 + 0.5 * 0.5 = 0.25
    expect(child?.rect.y).toBeCloseTo(0.25)
    // Child width: 0.5 * 0.5 = 0.25
    expect(child?.rect.width).toBeCloseTo(0.25)
    // Child height: 0.5 * 0.5 = 0.25
    expect(child?.rect.height).toBeCloseTo(0.25)
    // Child opacity: 0.8 * 1 = 0.8
    expect(child?.opacity).toBeCloseTo(0.8)
  })

  it('safely handles self-referencing or recursive multiview inputs without stack overflow', () => {
    const inputs: InputDefinition[] = [
      mockInput('mv_loop', 'multiview', 'Loop', {
        multiview: {
          enabled: true,
          layers: [
            {
              id: 'box_loop',
              index: 1,
              enabled: true,
              inputId: 'mv_loop',
              rect: { x: 0, y: 0, width: 1, height: 1 },
              crop: { top: 0, right: 0, bottom: 0, left: 0 },
              opacity: 1
            }
          ]
        }
      })
    ]

    const scene = createScene('LoopTest')
    scene.layers.push(createLayer('mv_loop'))

    expect(() => {
      const expanded = expandMultiViewScene(scene, inputs)
      expect(expanded).toBeDefined()
    }).not.toThrow()
  })
})


import { describe, it, expect } from 'vitest'
import {
  GT_CATEGORIES,
  GT_TITLE_PRESETS,
  getGtPresetsByCategory,
  findGtPreset,
  drawCheckerboard,
  drawGtBadge
} from './gtTitlePresets'

describe('GT Title Presets & Vector Engine', () => {
  it('defines all GT categories including Custom', () => {
    expect(GT_CATEGORIES).toEqual([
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
    ])
  })

  it('contains over 30 presets with unique IDs', () => {
    expect(GT_TITLE_PRESETS.length).toBeGreaterThanOrEqual(30)
    const ids = GT_TITLE_PRESETS.map((p) => p.id)
    const uniqueIds = new Set(ids)
    expect(uniqueIds.size).toBe(ids.length)
  })

  it('filters presets correctly by category', () => {
    const allPresets = getGtPresetsByCategory('All')
    expect(allPresets.length).toBeGreaterThanOrEqual(GT_TITLE_PRESETS.length)

    const customPresets = getGtPresetsByCategory('Custom')
    expect(customPresets.length).toBeGreaterThan(0)
    customPresets.forEach((p) => expect(p.category).toBe('Custom'))

    const recentPresets = getGtPresetsByCategory('Recent')
    expect(recentPresets.length).toBeGreaterThan(0)
    expect(recentPresets.length).toBeLessThanOrEqual(9)

    const titlePresets = getGtPresetsByCategory('GT Title')
    expect(titlePresets.length).toBeGreaterThanOrEqual(6)
    titlePresets.forEach((p) => expect(p.category).toBe('GT Title'))

    const scoreboardPresets = getGtPresetsByCategory('GT ScoreBoard')
    expect(scoreboardPresets.length).toBeGreaterThanOrEqual(4)
    scoreboardPresets.forEach((p) => expect(p.category).toBe('GT ScoreBoard'))

    const timerPresets = getGtPresetsByCategory('GT Timer')
    expect(timerPresets.length).toBeGreaterThanOrEqual(3)
    timerPresets.forEach((p) => expect(p.category).toBe('GT Timer'))

    const tickerPresets = getGtPresetsByCategory('GT Ticker')
    expect(tickerPresets.length).toBeGreaterThanOrEqual(3)
    tickerPresets.forEach((p) => expect(p.category).toBe('GT Ticker'))
  })

  it('finds preset by id', () => {
    const preset = findGtPreset('gt-title-action-red')
    expect(preset).toBeDefined()
    expect(preset?.name).toBe('Title 2- Action Red')
    expect(preset?.category).toBe('GT Title')

    expect(findGtPreset(undefined)).toBeUndefined()
    expect(findGtPreset('non-existent-id')).toBeUndefined()
  })

  it('executes drawing functions without throwing', () => {
    // Mock CanvasRenderingContext2D with a resilient Proxy
    const baseMock: Record<string, unknown> = {
      measureText: (text: string) => ({ width: text.length * 10 }),
      createLinearGradient: () => ({ addColorStop: () => {} }),
      createRadialGradient: () => ({ addColorStop: () => {} }),
      createPattern: () => null,
      getImageData: () => ({ data: new Uint8ClampedArray(4) }),
      fillStyle: '#000',
      strokeStyle: '#000',
      lineWidth: 1,
      font: '16px sans-serif',
      textAlign: 'left',
      textBaseline: 'top',
      shadowColor: '',
      shadowBlur: 0
    }
    const mockCtx = new Proxy(baseMock, {
      get(target, prop) {
        if (prop in target) return target[prop as string]
        return () => {}
      },
      set(target, prop, val) {
        target[prop as string] = val
        return true
      }
    }) as unknown as CanvasRenderingContext2D

    expect(() => drawCheckerboard(mockCtx, 320, 180)).not.toThrow()
    expect(() => drawGtBadge(mockCtx, 20, 20)).not.toThrow()

    // Test every preset's draw function
    for (const preset of GT_TITLE_PRESETS) {
      expect(() => {
        preset.draw(mockCtx, 1920, 1080, 1000, preset.defaultData)
      }).not.toThrow()
    }
  })
})

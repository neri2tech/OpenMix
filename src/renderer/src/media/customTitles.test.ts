import { describe, it, expect, beforeEach } from 'vitest'
import {
  getCustomGtTitles,
  saveCustomGtTitle,
  deleteCustomGtTitle,
  customTitleToPreset,
  findCustomPreset,
  renderDesignerLayers,
  type CustomGtTitle
} from './customTitles'

describe('Custom GT Titles Library & Storage', () => {
  const store = new Map<string, string>()
  const mockLocalStorage = {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => {
      store.set(key, value)
    },
    removeItem: (key: string) => {
      store.delete(key)
    },
    clear: () => {
      store.clear()
    }
  }

  // @ts-expect-error test mock
  globalThis.localStorage = mockLocalStorage

  beforeEach(() => {
    mockLocalStorage.clear()
  })

  it('loads starter custom templates when localStorage is empty', () => {
    const list = getCustomGtTitles()
    expect(list.length).toBeGreaterThanOrEqual(2)
    expect(list[0]?.category).toBe('Custom')
    expect(list[0]?.layers.length).toBeGreaterThan(0)
  })

  it('saves and retrieves a newly designed custom title', () => {
    const newTitle: CustomGtTitle = {
      id: 'custom-title-test-1',
      name: 'Test Custom Lower Third',
      category: 'Custom',
      headline: 'PRESENTER NAME',
      description: 'Host & Producer',
      primaryColor: '#ffffff',
      accentColor: '#38bdf8',
      backgroundColor: '#0f172a',
      layers: [
        {
          id: 'ly-1',
          name: 'Box',
          type: 'shape',
          x: 0.1,
          y: 0.8,
          width: 0.5,
          height: 0.1,
          color: '#ffffff',
          backgroundColor: '#0f172a',
          fontSize: 14,
          fontFamily: 'Montserrat, sans-serif',
          fontWeight: '700',
          align: 'left',
          borderRadius: 4,
          skew: 0,
          visible: true,
          locked: false,
          animation: 'fade'
        },
        {
          id: 'ly-2',
          name: 'Text',
          type: 'text',
          text: 'PRESENTER NAME',
          x: 0.12,
          y: 0.82,
          width: 0.45,
          height: 0.05,
          color: '#ffffff',
          backgroundColor: 'transparent',
          fontSize: 36,
          fontFamily: 'Montserrat, sans-serif',
          fontWeight: '800',
          align: 'left',
          borderRadius: 0,
          skew: 0,
          visible: true,
          locked: false,
          animation: 'fade',
          letterSpacing: 2,
          textTransform: 'uppercase'
        }
      ],
      createdAt: Date.now(),
      modifiedAt: Date.now()
    }

    saveCustomGtTitle(newTitle)
    const list = getCustomGtTitles()
    const found = list.find((t) => t.id === 'custom-title-test-1')
    expect(found).toBeDefined()
    expect(found?.name).toBe('Test Custom Lower Third')
    expect(found?.headline).toBe('PRESENTER NAME')
  })

  it('deletes a custom title by id', () => {
    const listBefore = getCustomGtTitles()
    const target = listBefore[0]!
    deleteCustomGtTitle(target.id)

    const listAfter = getCustomGtTitles()
    expect(listAfter.find((t) => t.id === target.id)).toBeUndefined()
  })

  it('converts CustomGtTitle to GtTitlePreset and draws without errors', () => {
    const list = getCustomGtTitles()
    const first = list[0]!
    const preset = customTitleToPreset(first)
    expect(preset.id).toBe(first.id)
    expect(preset.name).toBe(first.name)
    expect(preset.category).toBe('Custom')

    // Mock 2D canvas context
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

    expect(() => {
      preset.draw(mockCtx, 1920, 1080, 500, preset.defaultData)
    }).not.toThrow()
  })

  it('findCustomPreset finds by id', () => {
    const list = getCustomGtTitles()
    const first = list[0]!
    const found = findCustomPreset(first.id)
    expect(found).toBeDefined()
    expect(found?.id).toBe(first.id)
    expect(findCustomPreset('non-existent')).toBeUndefined()
    expect(findCustomPreset(undefined)).toBeUndefined()
  })

  it('renders all layer types (shape, text, image, ticker, timer, scoreboard) gracefully', () => {
    const layers = [
      {
        id: 'l1',
        name: 'Shape with gradient & border',
        type: 'shape' as const,
        x: 0.1,
        y: 0.1,
        width: 0.8,
        height: 0.2,
        color: '#ffffff',
        backgroundColor: '#1e3a8a',
        fontSize: 14,
        fontFamily: 'Montserrat, sans-serif',
        fontWeight: '700',
        align: 'left' as const,
        borderRadius: 8,
        skew: -5,
        visible: true,
        locked: false,
        animation: 'fade' as const,
        gradientEnabled: true,
        gradientColor2: '#3b82f6',
        gradientAngle: 45,
        borderColor: '#ffffff',
        borderWidth: 2,
        shadowColor: 'rgba(0,0,0,0.5)',
        shadowBlur: 10
      },
      {
        id: 'l2',
        name: 'Text with outline & shadow',
        type: 'text' as const,
        text: 'BROADCAST TITLE',
        x: 0.12,
        y: 0.12,
        width: 0.7,
        height: 0.08,
        color: '#ffffff',
        backgroundColor: 'transparent',
        fontSize: 48,
        fontFamily: 'Oswald, sans-serif',
        fontWeight: '900',
        align: 'center' as const,
        borderRadius: 0,
        skew: 0,
        visible: true,
        locked: false,
        animation: 'fade' as const,
        italic: true,
        textTransform: 'uppercase' as const,
        letterSpacing: 3,
        strokeColor: '#000000',
        strokeWidth: 3,
        shadowColor: '#000000',
        shadowBlur: 12
      },
      {
        id: 'l3',
        name: 'Image placeholder',
        type: 'image' as const,
        x: 0.02,
        y: 0.02,
        width: 0.08,
        height: 0.08,
        color: '#ffffff',
        backgroundColor: '#334155',
        fontSize: 12,
        fontFamily: 'Inter, sans-serif',
        fontWeight: '600',
        align: 'center' as const,
        borderRadius: 10,
        skew: 0,
        visible: true,
        locked: false,
        animation: 'fade' as const,
        imageFit: 'cover' as const
      },
      {
        id: 'l4',
        name: 'Ticker crawl',
        type: 'ticker' as const,
        text: 'BREAKING NEWS TICKER TEST',
        x: 0,
        y: 0.9,
        width: 1,
        height: 0.08,
        color: '#facc15',
        backgroundColor: '#000000',
        fontSize: 24,
        fontFamily: 'Inter, sans-serif',
        fontWeight: '700',
        align: 'left' as const,
        borderRadius: 0,
        skew: 0,
        visible: true,
        locked: false,
        animation: 'fade' as const
      },
      {
        id: 'l5',
        name: 'Timer clock',
        type: 'timer' as const,
        x: 0.8,
        y: 0.05,
        width: 0.15,
        height: 0.06,
        color: '#ffffff',
        backgroundColor: 'transparent',
        fontSize: 28,
        fontFamily: 'Segoe UI, monospace',
        fontWeight: '700',
        align: 'center' as const,
        borderRadius: 0,
        skew: 0,
        visible: true,
        locked: false,
        animation: 'fade' as const
      },
      {
        id: 'l6',
        name: 'Scoreboard',
        type: 'scoreboard' as const,
        x: 0.05,
        y: 0.05,
        width: 0.25,
        height: 0.08,
        color: '#ffffff',
        backgroundColor: 'transparent',
        fontSize: 32,
        fontFamily: 'Segoe UI, sans-serif',
        fontWeight: '800',
        align: 'center' as const,
        borderRadius: 0,
        skew: 0,
        visible: true,
        locked: false,
        animation: 'fade' as const
      }
    ]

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

    expect(() => {
      renderDesignerLayers(mockCtx, layers, 1920, 1080, 1200)
    }).not.toThrow()
  })
})

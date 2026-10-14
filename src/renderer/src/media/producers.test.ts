import { describe, expect, it, vi } from 'vitest'
import { wrapTextLines, drawScripture, drawSong } from './producers'

describe('Producers Scripture & Text Graphics', () => {
  it('wraps long verse text into multiple lines within maxWidth', () => {
    // Mock 2D context where each character is 10px wide
    const mockContext = {
      measureText: (text: string) => ({ width: text.length * 10 })
    } as unknown as CanvasRenderingContext2D

    const longVerse =
      'If a man on the sabbath day receive circumcision, that the law of Moses should not be broken; are ye angry at me, because I have made a man every whit whole on the sabbath day?'

    // maxWidth of 400px = max 40 chars per line
    const wrapped = wrapTextLines(mockContext, longVerse, 400)

    expect(wrapped.length).toBeGreaterThan(1)
    for (const line of wrapped) {
      expect(line.length * 10).toBeLessThanOrEqual(400)
    }
    // All original words should be preserved across the lines
    const rejoined = wrapped.join(' ')
    expect(rejoined).toBe(longVerse)
  })

  it('renders scripture in lower-third, full-screen, and split-screen modes without throwing', () => {
    const mockContext = {
      clearRect: vi.fn(),
      fillRect: vi.fn(),
      fillText: vi.fn(),
      measureText: (text: string) => ({ width: text.length * 10 }),
      save: vi.fn(),
      restore: vi.fn(),
      beginPath: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      quadraticCurveTo: vi.fn(),
      closePath: vi.fn(),
      fill: vi.fn(),
      stroke: vi.fn(),
      createRadialGradient: vi.fn(() => ({
        addColorStop: vi.fn()
      }))
    } as unknown as CanvasRenderingContext2D

    const scripturePayload = {
      book: 'John',
      chapter: 7,
      verse: 23,
      translation: 'KJV',
      reference: 'John 7:23',
      verseText:
        'If a man on the sabbath day receive circumcision, that the law of Moses should not be broken; are ye angry at me, because I have made a man every whit whole on the sabbath day?',
      theme: 'sanctuary' as const
    }

    // Lower third
    expect(() => {
      drawScripture(mockContext, 1920, 1080, { ...scripturePayload, displayMode: 'lower-third' })
    }).not.toThrow()

    // Full screen
    expect(() => {
      drawScripture(mockContext, 1920, 1080, { ...scripturePayload, displayMode: 'full-screen' })
    }).not.toThrow()

    // Split screen
    expect(() => {
      drawScripture(mockContext, 1920, 1080, { ...scripturePayload, displayMode: 'split-screen' })
    }).not.toThrow()
  })

  it('renders worship songs with slide steppers without throwing', () => {
    const mockContext = {
      clearRect: vi.fn(),
      fillRect: vi.fn(),
      fillText: vi.fn(),
      measureText: (text: string) => ({ width: text.length * 10 }),
      save: vi.fn(),
      restore: vi.fn(),
      beginPath: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      quadraticCurveTo: vi.fn(),
      closePath: vi.fn(),
      fill: vi.fn(),
      stroke: vi.fn()
    } as unknown as CanvasRenderingContext2D

    const songPayload = {
      title: 'Amazing Grace',
      author: 'John Newton',
      lyrics: [
        'Amazing grace how sweet the sound\nThat saved a wretch like me',
        'I once was lost, but now am found\nWas blind, but now I see'
      ],
      activeSlideIndex: 0,
      theme: 'warm-gold' as const
    }

    expect(() => {
      drawSong(mockContext, 1920, 1080, { ...songPayload, displayMode: 'lower-third' })
    }).not.toThrow()

    expect(() => {
      drawSong(mockContext, 1920, 1080, { ...songPayload, displayMode: 'full-screen' })
    }).not.toThrow()

    expect(() => {
      drawSong(mockContext, 1920, 1080, { ...songPayload, displayMode: 'split-screen' })
    }).not.toThrow()
  })
})

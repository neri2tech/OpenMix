import { describe, expect, it } from 'vitest'
import { bibleApiService } from './services/bibleApiService'

describe('Area E: Bible API & Scripture Service', () => {
  describe('paginatePassage', () => {
    it('returns a single slide when text is short', () => {
      const slides = bibleApiService.paginatePassage('John 3:16', 'For God so loved the world.')
      expect(slides).toHaveLength(1)
      expect(slides[0]!.slideIndex).toBe(1)
      expect(slides[0]!.totalSlides).toBe(1)
      expect(slides[0]!.reference).toBe('John 3:16')
      expect(slides[0]!.isFirst).toBe(true)
      expect(slides[0]!.isLast).toBe(true)
    })

    it('splits longer text at sentence boundaries within char limit', () => {
      const text = 'First sentence is here. Second sentence follows right after. Third sentence concludes the verse.'
      const slides = bibleApiService.paginatePassage('Test 1:1', text, 60)

      expect(slides.length).toBeGreaterThan(1)
      expect(slides[0]!.isFirst).toBe(true)
      expect(slides[slides.length - 1]!.isLast).toBe(true)
      expect(slides[0]!.reference).toContain('(1/')
    })

    it('returns empty array for empty text', () => {
      expect(bibleApiService.paginatePassage('Ref', '')).toEqual([])
      expect(bibleApiService.paginatePassage('Ref', '   ')).toEqual([])
    })
  })

  describe('parseBibleFileContent', () => {
    it('parses standard OpenMix book JSON dataset', () => {
      const json = JSON.stringify([
        {
          name: 'Matthew',
          chapters: [
            ['The book of the generation of Jesus Christ', 'Abraham begat Isaac']
          ]
        }
      ])

      const parsed = bibleApiService.parseBibleFileContent(json)
      expect(parsed).toHaveLength(1)
      expect(parsed[0]!.name).toBe('Matthew')
      expect(parsed[0]!.chapters[0]).toHaveLength(2)
      expect(parsed[0]!.chapters[0]![0]).toBe('The book of the generation of Jesus Christ')
    })

    it('parses flat verse JSON dataset', () => {
      const json = JSON.stringify([
        { book: 'Genesis', chapter: 1, verse: 1, text: 'In the beginning' },
        { book: 'Genesis', chapter: 1, verse: 2, text: 'And the earth was without form' }
      ])

      const parsed = bibleApiService.parseBibleFileContent(json)
      expect(parsed).toHaveLength(1)
      expect(parsed[0]!.name).toBe('Genesis')
      expect(parsed[0]!.chapters[0]![0]).toBe('In the beginning')
      expect(parsed[0]!.chapters[0]![1]).toBe('And the earth was without form')
    })

    it('parses standard USFM scripture text', () => {
      const usfm = `
\\id JHN - World English Bible
\\c 1
\\v 1 In the beginning was the Word, and the Word was with God.
\\v 2 The same was in the beginning with God.
\\c 2
\\v 1 On the third day, there was a wedding in Cana of Galilee.
`
      const parsed = bibleApiService.parseBibleFileContent(usfm)
      expect(parsed).toHaveLength(1)
      expect(parsed[0]!.name).toBe('JHN')
      expect(parsed[0]!.chapters).toHaveLength(2)
      expect(parsed[0]!.chapters[0]![0]).toContain('In the beginning was the Word')
      expect(parsed[0]!.chapters[1]![0]).toContain('On the third day')
    })

    it('gracefully handles empty or unparseable input', () => {
      expect(bibleApiService.parseBibleFileContent('')).toEqual([])
      expect(bibleApiService.parseBibleFileContent('random non-bible text')).toEqual([])
    })
  })
})

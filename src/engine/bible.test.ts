import { describe, expect, it } from 'vitest'
import {
  parseReference,
  detectBibleVerses,
  getVerseText,
  getAdjacentVerse,
  findScripturesByTopicOrPrompt,
  generateWorshipSong,
  BUILTIN_WORSHIP_SONGS,
  ingestBibleDataset,
  paginateScriptureText
} from './bible'

describe('Bible Database & Scripture Detection Engine', () => {
  it('parses standard book citations correctly', () => {
    const ref = parseReference('John 3:16')
    expect(ref).not.toBeNull()
    expect(ref?.book).toBe('John')
    expect(ref?.chapter).toBe(3)
    expect(ref?.verse).toBe(16)
    expect(ref?.ref).toBe('John 3:16')
  })

  it('parses compound verse ranges', () => {
    const range = parseReference('Romans 8:28-30')
    expect(range).not.toBeNull()
    expect(range?.book).toBe('Romans')
    expect(range?.chapter).toBe(8)
    expect(range?.verse).toBe(28)
    expect(range?.endVerse).toBe(30)
    expect(range?.ref).toBe('Romans 8:28-30')
  })

  it('parses spoken verbal references', () => {
    const spoken = parseReference('Psalms chapter twenty three verse one')
    expect(spoken).not.toBeNull()
    expect(spoken?.book).toBe('Psalms')
    expect(spoken?.chapter).toBe(23)
    expect(spoken?.verse).toBe(1)
  })

  it('retrieves built-in scripture text offline without errors', () => {
    const text = getVerseText('John', 3, 16)
    expect(text).toContain('For God so loved the world')
  })

  it('detects embedded scripture references in conversational text', () => {
    const spoken = 'Please turn your bibles to Philippians 4:13 for today message'
    const detected = detectBibleVerses(spoken)
    expect(detected.length).toBeGreaterThanOrEqual(1)
    expect(detected[0]?.ref).toBe('Philippians 4:13')
    expect(detected[0]?.verseText).toContain('I can do all things through Christ')
  })

  it('detects verbal sermon phrases', () => {
    const sermon = 'As we see in John chapter fourteen verse six where Jesus speaks'
    const detected = detectBibleVerses(sermon)
    expect(detected.length).toBeGreaterThanOrEqual(1)
    expect(detected[0]?.ref).toBe('John 14:6')
    expect(detected[0]?.type).toBe('verbal')
  })

  it('matches keyword search when verbatim text is quoted', () => {
    const quote = 'Remember that the LORD is my shepherd I shall not want in green pastures'
    const detected = detectBibleVerses(quote)
    expect(detected.length).toBeGreaterThanOrEqual(1)
    expect(detected[0]?.ref).toBe('Psalms 23:1')
  })

  it('has built-in worship song library', () => {
    expect(BUILTIN_WORSHIP_SONGS.length).toBeGreaterThanOrEqual(5)
    const hymn = BUILTIN_WORSHIP_SONGS.find((s) => s.id === 'amazing-grace')
    expect(hymn).toBeDefined()
    expect(hymn?.slides.length).toBe(4)
  })

  it('navigates adjacent verses and chapters correctly', () => {
    // Stepping next verse within chapter
    const step1 = getAdjacentVerse('John', 3, 16, 'next')
    expect(step1.ref).toBe('John 3:17')

    // Stepping prev verse
    const step2 = getAdjacentVerse('John', 3, 17, 'prev')
    expect(step2.ref).toBe('John 3:16')

    // Stepping previous verse from verse 1 goes to previous chapter end
    const step3 = getAdjacentVerse('John', 3, 1, 'prev')
    expect(step3.chapter).toBe(2)
    expect(step3.verse).toBe(25) // John 2 has 25 verses

    // Stepping next chapter
    const step4 = getAdjacentVerse('John', 3, 16, 'nextChapter')
    expect(step4.chapter).toBe(4)
    expect(step4.verse).toBe(1)

    // Stepping prev chapter
    const step5 = getAdjacentVerse('John', 3, 16, 'prevChapter')
    expect(step5.chapter).toBe(2)
    expect(step5.verse).toBe(1)
  })

  it('finds thematic scriptures by topic or sermon prompt', () => {
    const faithVerses = findScripturesByTopicOrPrompt('Faith')
    expect(faithVerses.length).toBeGreaterThanOrEqual(1)
    expect(faithVerses.some((v) => v.ref.includes('Hebrews 11:1'))).toBe(true)

    const peaceVerses = findScripturesByTopicOrPrompt('peace and anxiety')
    expect(peaceVerses.length).toBeGreaterThanOrEqual(1)
    expect(peaceVerses.some((v) => v.ref.includes('Philippians 4:6'))).toBe(true)
  })

  it('generates structured worship songs using AI helper', () => {
    const song = generateWorshipSong('Grace and Mercy', 'contemporary')
    expect(song.title).toBeDefined()
    expect(song.slides.length).toBeGreaterThanOrEqual(3)
    expect(song.slides[0]?.toLowerCase()).toContain('grace')
  })

  it('ingests structured Bible dataset and updates verse store', () => {
    const mockDataset = [
      {
        abbrev: 'gn',
        name: 'Genesis',
        chapters: [
          ['In the beginning God created the heavens and the earth.', 'Now the earth was formless and empty.']
        ]
      }
    ]
    const count = ingestBibleDataset(mockDataset, 'NIV')
    expect(count).toBe(2)
    const v1 = getVerseText('Genesis', 1, 1, 'NIV')
    expect(v1).toBe('In the beginning God created the heavens and the earth.')
  })

  it('retrieves complete Bible verses across translations (NIV, KJV, ESV) for any canonical book', () => {
    // Romans 8:28 across translations
    const romNiv = getVerseText('Romans', 8, 28, 'NIV')
    const romKjv = getVerseText('Romans', 8, 28, 'KJV')
    const romEsv = getVerseText('Romans', 8, 28, 'ESV')
    expect(romNiv.toLowerCase()).toContain('good')
    expect(romKjv.toLowerCase()).toContain('all things work together for good')
    expect(romEsv.toLowerCase()).toContain('good')

    // Single-chapter books: Obadiah and 3 John
    const obadiah = getVerseText('Obadiah', 1, 1, 'NIV')
    expect(obadiah.length).toBeGreaterThan(15)
    expect(obadiah).not.toContain('The LORD bless thee, and keep thee')

    const thirdJohn = getVerseText('3 John', 1, 4, 'NIV')
    expect(thirdJohn.length).toBeGreaterThan(15)
    expect(thirdJohn).not.toContain('The LORD bless thee, and keep thee')

    // Revelation 22:21 (last verse of Bible)
    const revNiv = getVerseText('Revelation', 22, 21, 'NIV')
    expect(revNiv.toLowerCase()).toContain('grace')
  })

  it('paginates long scripture passages into presentation slides without breaking sentences', () => {
    const ref = 'John 1:1-3'
    const longText = 'In the beginning was the Word, and the Word was with God, and the Word was God. The same was in the beginning with God. All things were made by him; and without him was not any thing made that was made.'
    
    // With max 100 chars, it should split into 3 slides
    const slides = paginateScriptureText(ref, longText, 100)
    expect(slides.length).toBe(3)
    expect(slides[0]!.slideIndex).toBe(1)
    expect(slides[0]!.totalSlides).toBe(3)
    expect(slides[0]!.reference).toBe('John 1:1-3 (1/3)')
    expect(slides[0]!.text).toContain('In the beginning was the Word')
    expect(slides[0]!.isFirst).toBe(true)
    expect(slides[0]!.isLast).toBe(false)

    expect(slides[2]!.isFirst).toBe(false)
    expect(slides[2]!.isLast).toBe(true)
    expect(slides[2]!.reference).toBe('John 1:1-3 (3/3)')
  })

  it('defaults to public domain King James Version (KJV) when translation is not specified', () => {
    const text = getVerseText('Genesis', 1, 1)
    expect(text).toBe('In the beginning God created the heaven and the earth.')
  })
})

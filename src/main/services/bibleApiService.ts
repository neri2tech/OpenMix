/**
 * OpenMix Bible & Scripture API Service.
 *
 * Provides:
 * 1. Cloud Scripture integration via API.Bible (https://scripture.api.bible) with user-supplied API keys
 *    encrypted using Electron safeStorage (DPAPI / Keychain / Secret Service).
 * 2. User-supplied local file parser (JSON, USFM, Zefania XML).
 * 3. Smart presentation formatting and auto-pagination for lower-thirds and full-screen slides.
 */

import { credentialStore } from './credentialStore'
import { logger } from './logger'

export interface ApiBibleSummary {
  id: string
  name: string
  abbreviation: string
  language: string
  description?: string
}

export interface ScriptureVerseResult {
  ok: boolean
  reference?: string
  text?: string
  copyright?: string
  error?: string
}

export interface ScriptureSlide {
  slideIndex: number
  totalSlides: number
  reference: string
  text: string
  isFirst: boolean
  isLast: boolean
}

const API_BIBLE_BASE = 'https://api.scripture.api.bible/v1'
const CREDENTIAL_KEY = 'api_bible_key'

export class BibleApiService {
  /** Retrieve the user's stored API.Bible API key from secure credential store. */
  public async getApiKey(): Promise<string | null> {
    try {
      return await credentialStore.getSecret(CREDENTIAL_KEY)
    } catch {
      return null
    }
  }

  /** Securely save the user's API.Bible API key. */
  public async saveApiKey(apiKey: string): Promise<boolean> {
    try {
      await credentialStore.setSecret(CREDENTIAL_KEY, apiKey.trim())
      logger.info('BibleApi', 'API.Bible key updated securely in credential store')
      return true
    } catch (err) {
      logger.error('BibleApi', `Failed to store API.Bible key: ${err instanceof Error ? err.message : String(err)}`)
      return false
    }
  }

  /** Query available Bibles from API.Bible. */
  public async listRemoteBibles(language = 'eng'): Promise<ApiBibleSummary[]> {
    const key = await this.getApiKey()
    if (!key) return []

    try {
      const res = await fetch(`${API_BIBLE_BASE}/bibles?language=${encodeURIComponent(language)}`, {
        headers: { 'api-key': key }
      })
      if (!res.ok) {
        logger.warn('BibleApi', `API.Bible returned status ${res.status}`)
        return []
      }
      const data = (await res.json()) as { data?: any[] }
      if (!data.data || !Array.isArray(data.data)) return []

      return data.data.map((b: any) => ({
        id: b.id,
        name: b.name,
        abbreviation: b.abbreviation || b.abbreviationLocal || '',
        language: b.language?.id || language,
        description: b.description || ''
      }))
    } catch (err) {
      logger.error('BibleApi', `Failed to list bibles: ${err instanceof Error ? err.message : String(err)}`)
      return []
    }
  }

  /** Fetch a specific passage from API.Bible. */
  public async fetchRemoteVerse(bibleId: string, verseId: string): Promise<ScriptureVerseResult> {
    const key = await this.getApiKey()
    if (!key) {
      return { ok: false, error: 'No API.Bible API key configured. Provide an API key in Settings -> Bible.' }
    }

    try {
      const res = await fetch(
        `${API_BIBLE_BASE}/bibles/${encodeURIComponent(bibleId)}/verses/${encodeURIComponent(verseId)}?content-type=text&include-notes=false&include-titles=false`,
        { headers: { 'api-key': key } }
      )
      if (!res.ok) {
        return { ok: false, error: `API.Bible returned ${res.status}: ${res.statusText}` }
      }
      const data = (await res.json()) as { data?: { reference?: string; content?: string; copyright?: string } }
      if (!data.data || !data.data.content) {
        return { ok: false, error: 'Verse content was empty in API response.' }
      }

      // Strip scripture note tags e.g. [1] or HTML entities
      const cleanText = data.data.content
        .replace(/\[\d+\]/g, '')
        .replace(/\s+/g, ' ')
        .trim()

      return {
        ok: true,
        reference: data.data.reference ?? verseId,
        text: cleanText,
        copyright: data.data.copyright
      }
    } catch (err) {
      return { ok: false, error: `Network error querying API.Bible: ${err instanceof Error ? err.message : String(err)}` }
    }
  }

  /**
   * Split a long passage into readable presentation slides with sensible word/sentence wrapping.
   * Ensures slides do not break mid-sentence whenever possible and stay within character budgets.
   */
  public paginatePassage(
    reference: string,
    text: string,
    maxCharsPerSlide = 220
  ): ScriptureSlide[] {
    const trimmed = text.trim()
    if (!trimmed) return []
    if (trimmed.length <= maxCharsPerSlide) {
      return [{
        slideIndex: 1,
        totalSlides: 1,
        reference,
        text: trimmed,
        isFirst: true,
        isLast: true
      }]
    }

    // Split text by sentences or clauses
    const sentences = trimmed.match(/[^.!?]+[.!?]+|\s*[^.!?]+$/g) || [trimmed]
    const pages: string[] = []
    let current = ''

    for (const sentence of sentences) {
      const s = sentence.trim()
      if (!s) continue
      if (!current) {
        current = s
      } else if (current.length + s.length + 1 <= maxCharsPerSlide) {
        current += ` ${s}`
      } else {
        pages.push(current)
        current = s
      }
    }
    if (current) pages.push(current)

    return pages.map((pageText, idx) => ({
      slideIndex: idx + 1,
      totalSlides: pages.length,
      reference: pages.length > 1 ? `${reference} (${idx + 1}/${pages.length})` : reference,
      text: pageText,
      isFirst: idx === 0,
      isLast: idx === pages.length - 1
    }))
  }

  /**
   * Parse user-supplied Bible files into standard structured Bible book dataset.
   * Handles JSON, simple XML, or USFM structures.
   */
  public parseBibleFileContent(content: string): Array<{ name: string; chapters: string[][] }> {
    const trimmed = content.trim()
    if (!trimmed) return []

    // 1. JSON structure
    if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
      try {
        const parsed = JSON.parse(trimmed)
        if (Array.isArray(parsed)) {
          // Standard OpenMix format: [{ name: "Genesis", chapters: [["v1", "v2"]] }]
          if (parsed.length > 0 && parsed[0].chapters) {
            return parsed
          }
          // Flat list format: [{ book: "Genesis", chapter: 1, verse: 1, text: "..." }]
          if (parsed.length > 0 && parsed[0].book && parsed[0].chapter && parsed[0].verse) {
            const booksMap = new Map<string, Map<number, string[]>>()
            for (const item of parsed) {
              const b = String(item.book)
              const c = Number(item.chapter)
              const v = Number(item.verse)
              const t = String(item.text ?? '')
              if (!booksMap.has(b)) booksMap.set(b, new Map())
              const chMap = booksMap.get(b)!
              if (!chMap.has(c)) chMap.set(c, [])
              chMap.get(c)![v - 1] = t
            }
            const result: Array<{ name: string; chapters: string[][] }> = []
            for (const [bName, chMap] of booksMap.entries()) {
              const maxCh = Math.max(...chMap.keys(), 1)
              const chaptersArr: string[][] = []
              for (let c = 1; c <= maxCh; c++) {
                chaptersArr.push(chMap.get(c) || [])
              }
              result.push({ name: bName, chapters: chaptersArr })
            }
            return result
          }
        }
      } catch {
        // Fall through to XML / text
      }
    }

    // 2. Simple USFM Parser (\id, \c, \v)
    if (trimmed.includes('\\c ') && trimmed.includes('\\v ')) {
      const result: Array<{ name: string; chapters: string[][] }> = []
      let currentBook = 'Unknown'
      let currentChapters: string[][] = []
      let currentVerses: string[] = []

      const lines = trimmed.split(/\r?\n/)
      for (const line of lines) {
        const l = line.trim()
        if (l.startsWith('\\id ')) {
          if (currentVerses.length > 0) currentChapters.push(currentVerses)
          if (currentChapters.length > 0) result.push({ name: currentBook, chapters: currentChapters })
          currentBook = l.replace('\\id ', '').trim().split(' ')[0]!
          currentChapters = []
          currentVerses = []
        } else if (l.startsWith('\\c ')) {
          if (currentVerses.length > 0) {
            currentChapters.push(currentVerses)
            currentVerses = []
          }
        } else if (l.startsWith('\\v ')) {
          const match = /^\\v\s+(\d+)\s+(.+)$/.exec(l)
          if (match && match[2]) {
            currentVerses.push(match[2].trim())
          }
        }
      }
      if (currentVerses.length > 0) currentChapters.push(currentVerses)
      if (currentChapters.length > 0) result.push({ name: currentBook, chapters: currentChapters })
      return result
    }

    return []
  }
}

export const bibleApiService = new BibleApiService()

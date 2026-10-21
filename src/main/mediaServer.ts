/**
 * Loopback media server.
 *
 * The renderer cannot read arbitrary files itself, and handing a `<video>` a
 * `file://` URL ties playback to Electron's `webSecurity: false`. Serving the
 * media over `http://127.0.0.1` instead gives the media element a normal,
 * range-capable HTTP resource — the same shape of source Chromium's pipeline is
 * built and best tested against — and makes audio tapping into WebAudio
 * unambiguous, because a media element is only CORS-silenced when the server
 * declines to say otherwise.
 *
 * The server is bound to the loopback interface only, and every file is behind an
 * unguessable id, so a recording cannot leak onto the production LAN: the remote
 * web controller listens on all interfaces, this does not.
 */

import { randomBytes } from 'node:crypto'
import { createReadStream, existsSync, statSync } from 'node:fs'
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import { extname } from 'node:path'

interface RegisteredFile {
  path: string
  mimeType: string
  registeredAt: number
}

const MIME_TYPES: Record<string, string> = {
  '.mp4': 'video/mp4',
  '.m4v': 'video/mp4',
  '.m4a': 'audio/mp4',
  '.m4b': 'audio/mp4',
  '.mov': 'video/quicktime',
  '.webm': 'video/webm',
  '.mkv': 'video/x-matroska',
  '.ogv': 'video/ogg',
  '.ogg': 'audio/ogg',
  '.oga': 'audio/ogg',
  '.opus': 'audio/ogg',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.flac': 'audio/flac',
  '.aac': 'audio/aac',
  '.ts': 'video/mp2t',
  '.m2ts': 'video/mp2t'
}

export function mimeTypeFor(filePath: string): string {
  return MIME_TYPES[extname(filePath).toLowerCase()] ?? 'application/octet-stream'
}

export interface ByteRange {
  start: number
  end: number
}

/**
 * Parse a single-range `Range:` header against a known file size.
 *
 * Returns `null` when the header is absent or invalid, and `'unsatisfiable'` when
 * it asks for bytes beyond the file — the two cases need different status codes
 * (200 and 416), and Chromium's seeker does send the second kind while probing a
 * file's length.
 */
export function parseByteRange(header: string | undefined, size: number): ByteRange | null | 'unsatisfiable' {
  if (!header) return null
  const match = /^bytes=(\d*)-(\d*)$/.exec(header.trim())
  if (!match) return null
  const [, rawStart = '', rawEnd = ''] = match
  if (rawStart === '' && rawEnd === '') return null

  if (rawStart === '') {
    // `bytes=-500`: the last 500 bytes.
    const length = Number(rawEnd)
    if (!Number.isFinite(length) || length <= 0) return 'unsatisfiable'
    const start = Math.max(0, size - length)
    return { start, end: size - 1 }
  }

  const start = Number(rawStart)
  if (!Number.isFinite(start) || start >= size) return 'unsatisfiable'
  const end = rawEnd === '' ? size - 1 : Math.min(size - 1, Number(rawEnd))
  if (!Number.isFinite(end)) return 'unsatisfiable'
  // A backwards range is syntactically invalid rather than unsatisfiable, so RFC
  // 9110 says to ignore it and answer with the whole entity: replying 416 could
  // abort a player that was only probing.
  if (end < start) return null
  return { start, end }
}

export class MediaServer {
  private server: Server | null = null
  private port = 0
  private readonly files = new Map<string, RegisteredFile>()

  /** Address the renderer should use, e.g. `http://127.0.0.1:51234`. */
  get baseUrl(): string {
    return `http://127.0.0.1:${this.port}`
  }

  get listening(): boolean {
    return this.server !== null && this.port > 0
  }

  get fileCount(): number {
    return this.files.size
  }

  /**
   * Start listening on the loopback interface.
   *
   * Port 0 asks the OS for a free port: a fixed one would collide with whatever
   * else is on the machine, and the renderer only ever needs the URL this server
   * reports back.
   */
  async start(port = 0): Promise<number> {
    if (this.server) return this.port
    const server = createServer((request, response) => {
      this.handle(request, response)
    })
    // Never block shutdown on a lingering keep-alive socket.
    server.keepAliveTimeout = 5000
    await new Promise<void>((resolve, reject) => {
      server.once('error', reject)
      server.listen(port, '127.0.0.1', () => {
        server.off('error', reject)
        resolve()
      })
    })
    const address = server.address()
    this.port = typeof address === 'object' && address ? address.port : port
    this.server = server
    return this.port
  }

  async stop(): Promise<void> {
    const server = this.server
    this.server = null
    this.port = 0
    this.files.clear()
    if (!server) return
    await new Promise<void>((resolve) => server.close(() => resolve()))
  }

  /**
   * Make a file reachable and return its id. The path does not have to exist yet:
   * a conversion in progress is registered up front so the id the renderer is
   * holding does not have to change when the file appears.
   */
  register(filePath: string, mimeType?: string): string {
    const mediaId = randomBytes(16).toString('hex')
    this.files.set(mediaId, {
      path: filePath,
      mimeType: mimeType ?? mimeTypeFor(filePath),
      registeredAt: Date.now()
    })
    return mediaId
  }

  /** Point an existing id at a different file (used when a conversion lands). */
  update(mediaId: string, filePath: string, mimeType?: string): void {
    const entry = this.files.get(mediaId)
    if (!entry) return
    entry.path = filePath
    entry.mimeType = mimeType ?? mimeTypeFor(filePath)
  }

  revoke(mediaId: string): void {
    this.files.delete(mediaId)
  }

  urlFor(mediaId: string): string {
    return `${this.baseUrl}/media/${mediaId}`
  }

  /* -------------------------------------------------------------- requests */

  private handle(request: IncomingMessage, response: ServerResponse): void {
    const url = request.url ?? '/'
    if (url === '/health' || url.startsWith('/health?')) {
      // Deliberately no file paths: this endpoint answers any loopback caller, and
      // absolute paths would hand the operator's directory layout (and user name)
      // to any local process or page that scans for the port.
      this.respondJson(response, 200, { ok: true, files: this.files.size })
      return
    }
    if (!url.startsWith('/media/')) {
      this.respondText(response, 404, 'Not found')
      return
    }

    const mediaId = url.slice('/media/'.length).split(/[?#]/)[0] ?? ''
    const entry = this.files.get(mediaId)
    if (!entry) {
      // A revoked or guessed id must look exactly like a missing file.
      this.respondText(response, 404, 'Not found')
      return
    }

    // A prepared file that has not been written yet: the renderer only sets the
    // element's src once the conversion resolved, but a retry or a stale page can
    // still ask early. 503 says "ask again", 404 would look permanent.
    if (!existsSync(entry.path)) {
      response.writeHead(503, {
        'Retry-After': '1',
        ...this.corsHeaders()
      })
      response.end()
      return
    }

    let size = 0
    try {
      const info = statSync(entry.path)
      if (!info.isFile()) {
        this.respondText(response, 404, 'Not found')
        return
      }
      size = info.size
    } catch {
      this.respondText(response, 404, 'Not found')
      return
    }

    const headers: Record<string, string | number> = {
      'Content-Type': entry.mimeType,
      'Accept-Ranges': 'bytes',
      // The file is on local disk already; caching it again would double the
      // disk cost of every converted video.
      'Cache-Control': 'no-store',
      ...this.corsHeaders()
    }

    const range = parseByteRange(request.headers.range, size)
    if (range === 'unsatisfiable') {
      response.writeHead(416, { ...headers, 'Content-Range': `bytes */${size}` })
      response.end()
      return
    }

    const method = request.method ?? 'GET'
    if (method === 'HEAD') {
      response.writeHead(200, { ...headers, 'Content-Length': size })
      response.end()
      return
    }
    if (method !== 'GET') {
      response.writeHead(405, { ...headers, Allow: 'GET, HEAD' })
      response.end()
      return
    }

    if (range) {
      const length = range.end - range.start + 1
      response.writeHead(206, {
        ...headers,
        'Content-Range': `bytes ${range.start}-${range.end}/${size}`,
        'Content-Length': length
      })
      this.streamFile(entry.path, { start: range.start, end: range.end }, response)
      return
    }

    response.writeHead(200, { ...headers, 'Content-Length': size })
    this.streamFile(entry.path, null, response)
  }

  private streamFile(
    filePath: string,
    range: ByteRange | null,
    response: ServerResponse
  ): void {
    const stream = range
      ? createReadStream(filePath, { start: range.start, end: range.end })
      : createReadStream(filePath)
    // A player that seeks away aborts the socket; that is normal, not an error.
    stream.on('error', () => {
      if (!response.writableEnded) response.destroy()
    })
    response.on('close', () => {
      if (!stream.destroyed) stream.destroy()
    })
    stream.pipe(response)
  }

  private corsHeaders(): Record<string, string> {
    return {
      // Loaded with crossOrigin='anonymous' so the media element can be tapped
      // into WebAudio; without these the tap yields silence.
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': 'Range',
      'Access-Control-Expose-Headers': 'Content-Length, Content-Range, Accept-Ranges',
      'Cross-Origin-Resource-Policy': 'cross-origin'
    }
  }

  private respondJson(response: ServerResponse, status: number, body: unknown): void {
    const payload = JSON.stringify(body)
    response.writeHead(status, {
      'Content-Type': 'application/json',
      'Content-Length': Buffer.byteLength(payload),
      ...this.corsHeaders()
    })
    response.end(payload)
  }

  private respondText(response: ServerResponse, status: number, body: string): void {
    response.writeHead(status, {
      'Content-Type': 'text/plain',
      'Content-Length': Buffer.byteLength(body),
      ...this.corsHeaders()
    })
    response.end(body)
  }
}

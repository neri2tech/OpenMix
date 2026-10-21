import { mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { MediaServer, mimeTypeFor, parseByteRange } from './mediaServer'

describe('parseByteRange', () => {
  it('returns null when there is no range header', () => {
    expect(parseByteRange(undefined, 100)).toBeNull()
    expect(parseByteRange('', 100)).toBeNull()
    // Multi-range requests are ignored rather than half-honoured: media players
    // send them for seeking probes, and a single range answer is enough.
    expect(parseByteRange('bytes=0-1,5-9', 100)).toBeNull()
  })

  it('reads a closed range, an open range and a suffix range', () => {
    expect(parseByteRange('bytes=2-5', 100)).toEqual({ start: 2, end: 5 })
    expect(parseByteRange('bytes=10-', 100)).toEqual({ start: 10, end: 99 })
    expect(parseByteRange('bytes=-20', 100)).toEqual({ start: 80, end: 99 })
  })

  it('clamps an end beyond the file and rejects starts beyond it', () => {
    expect(parseByteRange('bytes=0-9999', 100)).toEqual({ start: 0, end: 99 })
    expect(parseByteRange('bytes=100-', 100)).toBe('unsatisfiable')
    expect(parseByteRange('bytes=-0', 100)).toBe('unsatisfiable')
    // A backwards range is invalid rather than unsatisfiable: RFC 9110 says to
    // ignore it, so the whole file is served instead of a 416 that could abort a
    // player which was merely probing.
    expect(parseByteRange('bytes=5-2', 100)).toBeNull()
  })

  it('handles an empty file without crashing', () => {
    expect(parseByteRange('bytes=0-', 0)).toBe('unsatisfiable')
  })
})

describe('mimeTypeFor', () => {
  it('maps the containers OpenMix plays', () => {
    expect(mimeTypeFor('C:\\media\\clip.mp4')).toBe('video/mp4')
    expect(mimeTypeFor('clip.mkv')).toBe('video/x-matroska')
    expect(mimeTypeFor('clip.WEBM')).toBe('video/webm')
    expect(mimeTypeFor('song.m4a')).toBe('audio/mp4')
    expect(mimeTypeFor('song.flac')).toBe('audio/flac')
    expect(mimeTypeFor('mystery.bin')).toBe('application/octet-stream')
  })
})

describe('MediaServer', () => {
  const server = new MediaServer()
  let directory = ''
  let body = ''
  let mediaId = ''
  let pendingId = ''

  beforeAll(async () => {
    directory = await mkdtemp(join(tmpdir(), 'openmix-media-server-'))
    body = 'OPENMIX-MEDIA-BODY-0123456789'
    const file = join(directory, 'clip.mp4')
    await writeFile(file, body)
    await server.start(0)
    mediaId = server.register(file)
    pendingId = server.register(join(directory, 'not-converted-yet.mp4'))
  })

  afterAll(async () => {
    await server.stop()
  })

  const mediaUrl = (value: string): string => `${server.baseUrl}/media/${value}`

  it('listens on loopback only, on a port the OS picked', () => {
    expect(server.listening).toBe(true)
    expect(server.baseUrl).toMatch(/^http:\/\/127\.0\.0\.1:\d+$/)
    expect(server.urlFor('abc')).toBe(`${server.baseUrl}/media/abc`)
  })

  it('serves a whole file with the headers a media element needs', async () => {
    const response = await fetch(mediaUrl(mediaId))
    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toBe('video/mp4')
    expect(response.headers.get('accept-ranges')).toBe('bytes')
    expect(response.headers.get('content-length')).toBe(String(body.length))
    // Without these the element's audio cannot be routed into the mixer graph.
    expect(response.headers.get('access-control-allow-origin')).toBe('*')
    expect(await response.text()).toBe(body)
  })

  it('serves a byte range with 206 and a correct Content-Range', async () => {
    const response = await fetch(mediaUrl(mediaId), { headers: { Range: 'bytes=7-15' } })
    expect(response.status).toBe(206)
    expect(response.headers.get('content-range')).toBe(`bytes 7-15/${body.length}`)
    expect(response.headers.get('content-length')).toBe('9')
    expect(await response.text()).toBe(body.slice(7, 16))
  })

  it('serves a suffix range, which is how a player reads the trailing index', async () => {
    const response = await fetch(mediaUrl(mediaId), { headers: { Range: 'bytes=-4' } })
    expect(response.status).toBe(206)
    expect(await response.text()).toBe(body.slice(-4))
  })

  it('rejects a range beyond the file with 416 rather than an empty 200', async () => {
    const response = await fetch(mediaUrl(mediaId), { headers: { Range: 'bytes=9999-' } })
    expect(response.status).toBe(416)
    expect(response.headers.get('content-range')).toBe(`bytes */${body.length}`)
  })

  it('answers HEAD without a body', async () => {
    const response = await fetch(mediaUrl(mediaId), { method: 'HEAD' })
    expect(response.status).toBe(200)
    expect(response.headers.get('content-length')).toBe(String(body.length))
    expect(await response.text()).toBe('')
  })

  it('asks the player to come back when a conversion is still running', async () => {
    const response = await fetch(mediaUrl(pendingId))
    expect(response.status).toBe(503)
    expect(response.headers.get('retry-after')).toBe('1')
  })

  it('does not reveal files behind unknown or revoked ids', async () => {
    const unknown = await fetch(mediaUrl('deadbeef'))
    expect(unknown.status).toBe(404)

    server.revoke(pendingId)
    const revoked = await fetch(mediaUrl(pendingId))
    expect(revoked.status).toBe(404)
    expect(await revoked.text()).toBe('Not found')
  })

  it('reports what it is serving on /health without leaking local paths', async () => {
    const response = await fetch(`${server.baseUrl}/health`)
    expect(response.status).toBe(200)
    const payload = (await response.json()) as { ok: boolean; files: number; paths?: string[] }
    expect(payload.ok).toBe(true)
    expect(payload.files).toBeGreaterThan(0)
    // Absolute paths would give any loopback caller the operator's directory
    // layout, so the endpoint deliberately reports only a count.
    expect(payload.paths).toBeUndefined()
  })

  it('follows an id onto a new path when a conversion lands', async () => {
    const converted = join(directory, 'converted.mp4')
    await writeFile(converted, 'CONVERTED')
    const moved = server.register(join(directory, 'awaiting.mp4'))
    server.update(moved, converted)
    const response = await fetch(mediaUrl(moved))
    expect(response.status).toBe(200)
    expect(await response.text()).toBe('CONVERTED')
  })
})

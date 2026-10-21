/**
 * Generate the bundled "open space" backdrop used by the Bible display
 * templates in the Title Designer.
 *
 * The presets ship with this plate as their background layer's
 * `defaultFilePath`, so an operator who drops one onto a title input gets the
 * finished look immediately — and can still swap in their own photo, because
 * the layer's `placeholderColor` gradient sits underneath as a fallback.
 *
 * Pure Node (zlib only): builds a raw RGBA buffer, deflate it and wrap the
 * PNG chunk/CRC framing by hand. No native image dependency required.
 *
 * Usage: node tools/make-bible-backdrop.mjs [width] [height] [outFile]
 */

import { deflateSync } from 'node:zlib'
import { writeFileSync, mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const WIDTH = Number(process.argv[2] ?? 1920)
const HEIGHT = Number(process.argv[3] ?? 1080)
const OUT = resolve(
  HERE,
  '..',
  process.argv[4] ?? 'src/renderer/public/bible/bible-backdrop-1920x1080.png'
)

/* --------------------------------------------------------------- utilities */

/** Deterministic PRNG so re-running the script produces an identical file. */
function mulberry32(seed) {
  let a = seed >>> 0
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v)
const lerp = (a, b, t) => a + (b - a) * t
const smoothstep = (t) => t * t * (3 - 2 * t)

/**
 * Tileable value-noise lattice with bilinear interpolation and a
 * fade curve, so the nebula has no visible grid seams.
 */
function makeNoise(seed) {
  const rand = mulberry32(seed)
  const SIZE = 256
  const lattice = new Float32Array(SIZE * SIZE)
  for (let i = 0; i < lattice.length; i++) lattice[i] = rand()

  return function noise(x, y) {
    const xi = Math.floor(x)
    const yi = Math.floor(y)
    const xf = smoothstep(x - xi)
    const yf = smoothstep(y - yi)
    const x0 = ((xi % SIZE) + SIZE) % SIZE
    const y0 = ((yi % SIZE) + SIZE) % SIZE
    const x1 = (x0 + 1) % SIZE
    const y1 = (y0 + 1) % SIZE

    const v00 = lattice[y0 * SIZE + x0]
    const v10 = lattice[y0 * SIZE + x1]
    const v01 = lattice[y1 * SIZE + x0]
    const v11 = lattice[y1 * SIZE + x1]

    return lerp(lerp(v00, v10, xf), lerp(v01, v11, xf), yf)
  }
}

/** Fractal Brownian motion — stacked octaves for cloud-like structure. */
function makeFbm(seed, octaves = 5) {
  const noise = makeNoise(seed)
  return function fbm(x, y) {
    let value = 0
    let amplitude = 0.5
    let frequency = 1
    let norm = 0
    for (let o = 0; o < octaves; o++) {
      value += amplitude * noise(x * frequency, y * frequency)
      norm += amplitude
      amplitude *= 0.5
      frequency *= 2.07 // non-integer to avoid axis-aligned artefacts
    }
    return value / norm
  }
}

/* ------------------------------------------------------------- PNG encoder */

const CRC_TABLE = (() => {
  const table = new Int32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    table[n] = c
  }
  return table
})()

function crc32(buf) {
  let c = 0xffffffff
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

function chunk(type, data) {
  const length = Buffer.alloc(4)
  length.writeUInt32BE(data.length, 0)
  const typeAndData = Buffer.concat([Buffer.from(type, 'ascii'), data])
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(typeAndData), 0)
  return Buffer.concat([length, typeAndData, crc])
}

function encodePng(width, height, rgba) {
  const stride = width * 4
  // Each scanline is prefixed with filter type 0 (None).
  const raw = Buffer.alloc((stride + 1) * height)
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride)
  }

  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(width, 0)
  ihdr.writeUInt32BE(height, 4)
  ihdr[8] = 8 // bit depth
  ihdr[9] = 6 // colour type: RGBA
  ihdr[10] = 0 // deflate
  ihdr[11] = 0 // adaptive filtering
  ihdr[12] = 0 // no interlace

  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0))
  ])
}

/* ---------------------------------------------------------------- painting */

const rand = mulberry32(0x5eed1234)
const nebula = makeFbm(0xa11ce)
const clouds = makeFbm(0xb0b1e5)
const pixels = Buffer.alloc(WIDTH * HEIGHT * 4)

/**
 * Nebula "lobes": soft coloured pools of light. Matches the deep-space
 * wallpaper in the reference design — magenta/violet clouds on a blue-black
 * field, brighter towards the left.
 */
const LOBES = [
  { x: 0.18, y: 0.28, r: 0.52, colour: [168, 60, 214] }, // violet
  { x: 0.36, y: 0.74, r: 0.46, colour: [214, 48, 132] }, // magenta
  { x: 0.62, y: 0.22, r: 0.42, colour: [42, 86, 196] }, // blue
  { x: 0.86, y: 0.66, r: 0.40, colour: [24, 60, 150] }, // deep blue
  { x: 0.52, y: 0.48, r: 0.60, colour: [58, 40, 132] } // core haze
]

for (let y = 0; y < HEIGHT; y++) {
  const v = y / HEIGHT
  for (let x = 0; x < WIDTH; x++) {
    const u = x / WIDTH

    // Base: near-black navy, brighter towards the upper right like the ref.
    let r = lerp(4, 10, 1 - v)
    let g = lerp(6, 14, 1 - v)
    let b = lerp(20, 38, 1 - v)

    // Cloud structure breaks up the flat base and gives the stars something
    // to sit against.
    const cloud = clouds(u * 4, v * 2.4)
    const structure = nebula(u * 2.2, v * 1.6)
    const density = clamp01((cloud * 0.65 + structure * 0.55 - 0.28) * 2.1)

    for (const lobe of LOBES) {
      const dx = u - lobe.x
      const dy = v - lobe.y
      // Squashed vertically so the clouds read as a wide nebula band.
      const dist = Math.sqrt(dx * dx + dy * dy * 2.6) / lobe.r
      const falloff = clamp01(1 - dist)
      const amount = falloff * falloff * (0.35 + density * 0.65)
      r += lobe.colour[0] * amount * 0.55
      g += lobe.colour[1] * amount * 0.55
      b += lobe.colour[2] * amount * 0.55
    }

    // Faint milky-way style diagonal band.
    const band = Math.exp(-Math.pow((v - (0.18 + u * 0.55)) / 0.16, 2))
    const bandTex = 0.5 + structure * 0.9
    r += band * bandTex * 46
    g += band * bandTex * 38
    b += band * bandTex * 70

    const o = (y * WIDTH + x) * 4
    pixels[o] = Math.min(255, Math.round(clamp01(r / 255) * 255))
    pixels[o + 1] = Math.min(255, Math.round(clamp01(g / 255) * 255))
    pixels[o + 2] = Math.min(255, Math.round(clamp01(b / 255) * 255))
    pixels[o + 3] = 255
  }
}

/* ------------------------------------------------------------------- stars */

/**
 * Paint stars straight into the RGBA buffer with additive blending. Three
 * populations: many faint pin-pricks, fewer mid stars, and a handful of
 * bright ones with a soft bloom halo.
 */
function addStar(cx, cy, brightness, radius, tint) {
  const minX = Math.max(0, Math.floor(cx - radius * 3))
  const maxX = Math.min(WIDTH - 1, Math.ceil(cx + radius * 3))
  const minY = Math.max(0, Math.floor(cy - radius * 3))
  const maxY = Math.min(HEIGHT - 1, Math.ceil(cy + radius * 3))

  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      const dx = x - cx
      const dy = y - cy
      const dist = Math.sqrt(dx * dx + dy * dy)

      // Tight core plus a wide, soft halo.
      const core = Math.exp(-Math.pow(dist / radius, 2))
      const halo = Math.exp(-Math.pow(dist / (radius * 2.6), 2)) * 0.28
      const amount = (core + halo) * brightness
      if (amount <= 0.002) continue

      const o = (y * WIDTH + x) * 4
      pixels[o] = Math.min(255, Math.round(pixels[o] + amount * 255 * tint[0]))
      pixels[o + 1] = Math.min(255, Math.round(pixels[o + 1] + amount * 255 * tint[1]))
      pixels[o + 2] = Math.min(255, Math.round(pixels[o + 2] + amount * 255 * tint[2]))
    }
  }
}

const WARM = [1.0, 0.92, 0.78]
const COOL = [0.82, 0.9, 1.0]
const WHITE = [1, 1, 1]

// Population 1 — faint dust stars.
for (let i = 0; i < 2600; i++) {
  const x = rand() * WIDTH
  const y = rand() * HEIGHT
  const tint = rand() < 0.5 ? WARM : COOL
  addStar(x, y, 0.1 + rand() * 0.22, 0.7 + rand() * 0.8, tint)
}

// Population 2 — clearly visible stars.
for (let i = 0; i < 320; i++) {
  const x = rand() * WIDTH
  const y = rand() * HEIGHT
  const tint = rand() < 0.35 ? WARM : rand() < 0.6 ? COOL : WHITE
  addStar(x, y, 0.42 + rand() * 0.35, 1.2 + rand() * 1.3, tint)
}

// Population 3 — bright stars with bloom.
for (let i = 0; i < 34; i++) {
  const x = rand() * WIDTH
  const y = rand() * HEIGHT
  const tint = rand() < 0.4 ? WARM : WHITE
  addStar(x, y, 0.85 + rand() * 0.15, 2.1 + rand() * 1.6, tint)
}

/* -------------------------------------------------------------------- save */

const png = encodePng(WIDTH, HEIGHT, pixels)
mkdirSync(dirname(OUT), { recursive: true })
writeFileSync(OUT, png)

console.log(
  `Wrote ${OUT} (${WIDTH}x${HEIGHT}, ${(png.length / 1024).toFixed(0)} KB, 2971 stars)`
)
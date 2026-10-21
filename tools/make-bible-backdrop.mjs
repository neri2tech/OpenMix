/**
 * Optional: export the bundled "open space" backdrop as a standalone SVG.
 *
 * The Bible display templates in the Title Designer draw their nebula
 * procedurally (see `drawStarfield` / `drawGradientFill` in
 * `renderTitleTemplate.ts`), so this file is NOT required to run OpenMix —
 * it exists for designers who want the same artwork as a static plate they
 * can drop into other tools (OBS, a slide deck, a vMix title background).
 *
 * It writes SVG to stdout so you can redirect or pipe it:
 *   node tools/make-bible-backdrop.mjs > backdrop.svg
 *   node tools/make-bible-backdrop.mjs 3840 2160 > backdrop-4k.svg
 */

const WIDTH = Number(process.argv[2] ?? 1920)
const HEIGHT = Number(process.argv[3] ?? 1080)

/** Deterministic PRNG so re-running produces an identical file. */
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

/** Nebula lobes, mirroring the template's procedural backdrop. */
const LOBES = [
  { x: 0.18, y: 0.28, r: 0.52, colour: '#a83cd6' },
  { x: 0.36, y: 0.74, r: 0.46, colour: '#d63084' },
  { x: 0.62, y: 0.22, r: 0.42, colour: '#2a56c4' },
  { x: 0.86, y: 0.66, r: 0.4, colour: '#183c96' },
  { x: 0.52, y: 0.48, r: 0.6, colour: '#3a2884' }
]

const rand = mulberry32(0x5eed1234)
const stars = []

// Three populations, matching the renderer: dust, visible, bright.
for (let i = 0; i < 2600; i++) {
  stars.push({ x: rand() * WIDTH, y: rand() * HEIGHT, r: 0.7 + rand() * 0.8, o: 0.1 + rand() * 0.22 })
}
for (let i = 0; i < 320; i++) {
  stars.push({ x: rand() * WIDTH, y: rand() * HEIGHT, r: 1.2 + rand() * 1.3, o: 0.42 + rand() * 0.35 })
}
for (let i = 0; i < 34; i++) {
  stars.push({ x: rand() * WIDTH, y: rand() * HEIGHT, r: 2.1 + rand() * 1.6, o: 0.85 + rand() * 0.15 })
}

const defs = LOBES.map(
  (lobe, i) =>
    `    <radialGradient id="nebula${i}" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="${lobe.colour}" stop-opacity="0.55"/>
      <stop offset="100%" stop-color="${lobe.colour}" stop-opacity="0"/>
    </radialGradient>`
).join('\n')

const ellipses = LOBES.map(
  (lobe) =>
    `    <ellipse cx="${(lobe.x * WIDTH).toFixed(1)}" cy="${(lobe.y * HEIGHT).toFixed(1)}" rx="${(lobe.r * WIDTH).toFixed(1)}" ry="${(lobe.r * HEIGHT * 0.62).toFixed(1)}" fill="url(#nebula${LOBES.indexOf(lobe)})"/>`
).join('\n')

const circles = stars
  .map(
    (s) =>
      `    <circle cx="${s.x.toFixed(1)}" cy="${s.y.toFixed(1)}" r="${s.r.toFixed(2)}" fill="#ffffff" fill-opacity="${s.o.toFixed(3)}"/>`
  )
  .join('\n')

process.stdout.write(
  `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}" viewBox="0 0 ${WIDTH} ${HEIGHT}">
  <defs>
${defs}
  </defs>
  <rect width="${WIDTH}" height="${HEIGHT}" fill="#06091c"/>
${ellipses}
  <g>
${circles}
  </g>
</svg>
`
)
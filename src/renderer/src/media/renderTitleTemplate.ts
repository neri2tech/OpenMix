/**
 * Render a `TitleTemplate` (with field bindings) onto a 2D canvas.
 *
 * Layer order matches the `drawTitle` semantics: shapes and images first,
 * text on top — except here each layer can have its own rect, opacity and
 * animation, instead of being inferred from `position`/`align`/`background`.
 *
 * The runtime fills `{{text}}`, `{{subtext}}`, `{{tag}}`, `{{color}}` etc.
 * placeholders from the `bindings` argument. Any image slot whose field is
 * empty falls back to its placeholder colour + caption.
 */

import type {
  TitleAnimationType,
  TitleFieldKey,
  TitleTemplate,
  TitleTemplateLayer,
  TitleLayerAnimation
} from '@shared/types'

export interface TitleTemplateBindings {
  text?: string
  subtext?: string
  tag?: string
  logoFilePath?: string
  imageFilePath?: string
  color?: string
  color2?: string
  background?: string
  fontSize?: number
  /** Live ticker positions: maps layer id → scroll offset in px. */
  tickerOffsets?: Map<string, number>
  /** Live animation progress: maps layer id → 0..1 progress (0 = hidden, 1 = shown).
   *  When absent, layers render fully shown. */
  animationProgress?: Map<string, number>
}

/**
 * Resolve a `{{placeholder}}` template against the bindings. Unknown
 * placeholders are left untouched so the operator can see they are missing.
 */
export function expandPlaceholders(
  template: string,
  bindings: TitleTemplateBindings
): string {
  return template
    .replace(/\{\{text\}\}/gi, bindings.text ?? '')
    .replace(/\{\{subtext\}\}/gi, bindings.subtext ?? '')
    .replace(/\{\{tag\}\}/gi, bindings.tag ?? '')
    .replace(/\{\{color\}\}/gi, bindings.color ?? '')
    .replace(/\{\{color2\}\}/gi, bindings.color2 ?? '')
    .replace(/\{\{background\}\}/gi, bindings.background ?? '')
}

function animationTransform(
  animation: TitleLayerAnimation | undefined,
  progress: number | undefined,
  rect: { x: number; y: number; width: number; height: number }
): { dx: number; dy: number; scale: number; alpha: number } {
  if (!animation || animation.type === 'none') {
    return { dx: 0, dy: 0, scale: 1, alpha: 1 }
  }
  const t = clamp01(progress ?? 1)
  const eased = applyEasing(t, animation.easing)
  const heightPx = rect.height * 1080
  const widthPx = rect.width * 1920
  switch (animation.type as TitleAnimationType) {
    case 'fade':
      return { dx: 0, dy: 0, scale: 1, alpha: eased }
    case 'slideUp':
      return { dx: 0, dy: (1 - eased) * heightPx, scale: 1, alpha: eased }
    case 'slideDown':
      return { dx: 0, dy: -(1 - eased) * heightPx, scale: 1, alpha: eased }
    case 'slideLeft':
      return { dx: (1 - eased) * widthPx, dy: 0, scale: 1, alpha: eased }
    case 'slideRight':
      return { dx: -(1 - eased) * widthPx, dy: 0, scale: 1, alpha: eased }
    case 'scale':
      return { dx: 0, dy: 0, scale: 0.5 + 0.5 * eased, alpha: eased }
    case 'typewriter':
      // Caller is expected to clip text by progress; transform is identity.
      return { dx: 0, dy: 0, scale: 1, alpha: 1 }
    default:
      return { dx: 0, dy: 0, scale: 1, alpha: 1 }
  }
}

function applyEasing(t: number, easing: TitleLayerAnimation['easing']): number {
  switch (easing) {
    case 'linear':
      return t
    case 'ease':
      return t * t * (3 - 2 * t)
    case 'easeIn':
      return t * t
    case 'easeOut':
      return 1 - (1 - t) * (1 - t)
    case 'easeInOut':
      return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2
    default:
      return t
  }
}

function clamp01(v: number): number {
  if (!Number.isFinite(v)) return 1
  return Math.max(0, Math.min(1, v))
}

/**
 * Resolve a layer's `defaultFilePath` / operator-picked asset into something
 * the `<img>` element can actually load.
 *
 * Absolute Windows/POSIX paths are mapped onto `file://`; anything relative
 * (the bundled presets in `public/bible/…`) resolves against the renderer's
 * own base URL, so the same template works under the Vite dev server and in
 * the packaged `file://` build.
 */
function resolveAssetSrc(filePath: string): string {
  if (/^(https?:|file:|data:|blob:)/i.test(filePath)) return filePath
  if (/^([A-Za-z]:[\\/]|[\\/]{1,2})/.test(filePath)) {
    return `file://${filePath.replace(/\\/g, '/')}`
  }
  if (typeof window !== 'undefined') {
    try {
      return new URL(filePath, window.location.href).href
    } catch {
      /* fall through to the plain file:// form */
    }
  }
  return `file://${filePath.replace(/\\/g, '/')}`
}

/**
 * Greedy word wrap against the layer's usable width.
 *
 * Honours explicit `\n` breaks first (scripture text is often pasted with
 * hard returns), then fills each line with as many words as will fit. When
 * `maxLines` is set the overflow is dropped and the final kept line gets an
 * ellipsis so the operator sees that the passage continues.
 */
function wrapLines(
  ctx: CanvasRenderingContext2D,
  content: string,
  maxWidth: number,
  maxLines?: number
): string[] {
  const out: string[] = []
  for (const para of content.split('\n')) {
    const words = para.split(/\s+/).filter((w) => w.length > 0)
    if (words.length === 0) {
      out.push('')
      continue
    }
    let line = ''
    for (const word of words) {
      const candidate = line.length > 0 ? `${line} ${word}` : word
      if (line.length > 0 && ctx.measureText(candidate).width > maxWidth) {
        out.push(line)
        line = word
      } else {
        line = candidate
      }
    }
    out.push(line)
  }

  if (maxLines !== undefined && out.length > maxLines) {
    const kept = out.slice(0, Math.max(1, maxLines))
    const last = kept[kept.length - 1]
    if (last !== undefined) {
      let trimmed = last
      while (trimmed.length > 1 && ctx.measureText(`${trimmed}…`).width > maxWidth) {
        trimmed = trimmed.slice(0, -1).trimEnd()
      }
      kept[kept.length - 1] = `${trimmed}…`
    }
    return kept
  }
  return out
}

/** Round-rect helper (matches producers.ts so the rendering is identical). */
function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const radius = Math.max(0, Math.min(r, w / 2, h / 2))
  ctx.beginPath()
  ctx.moveTo(x + radius, y)
  ctx.lineTo(x + w - radius, y)
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius)
  ctx.lineTo(x + w, y + h - radius)
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h)
  ctx.lineTo(x + radius, y + h)
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius)
  ctx.lineTo(x, y + radius)
  ctx.quadraticCurveTo(x, y, x + radius, y)
  ctx.closePath()
}

/** Cache of loaded image assets keyed by file path, so we don't re-decode every frame. */
const imageCache = new Map<string, HTMLImageElement | null>()

function loadImage(filePath: string): HTMLImageElement | null {
  if (imageCache.has(filePath)) return imageCache.get(filePath) ?? null
  const img = new Image()
  img.crossOrigin = 'anonymous'
  img.onload = (): void => {
    imageCache.set(filePath, img)
  }
  img.onerror = (): void => {
    imageCache.set(filePath, null)
  }
  // Electron's renderer can reference local files via the file:// protocol.
  // When the path is absolute we prefix with file:// so the <img> can load it.
  try {
    img.src = resolveAssetSrc(filePath)
  } catch {
    imageCache.set(filePath, null)
    return null
  }
  return null
}

/**
 * Pre-warm the image cache. Renderer should call this once after the
 * designer picks a file so the very first frame isn't blank.
 */
export function primeImageCache(filePath: string): void {
  loadImage(filePath)
}

export function renderTitleTemplate(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  templateDef: TitleTemplate,
  bindings: TitleTemplateBindings,
  timeMs: number
): void {
  ctx.clearRect(0, 0, width, height)
  const scaleX = width / templateDef.width
  const scaleY = height / templateDef.height

  for (const layer of templateDef.layers) {
    if (!layer.visible) continue
    const progress = bindings.animationProgress?.get(layer.id)
    const transform = animationTransform(layer.animation, progress, layer.rect)
    if (transform.alpha <= 0.001) continue

    ctx.save()
    ctx.globalAlpha = layer.opacity * transform.alpha

    // Anchor on the layer's centre so rotation/scale pivot nicely.
    const lx = layer.rect.x * width
    const ly = layer.rect.y * height
    const lw = layer.rect.width * width
    const lh = layer.rect.height * height
    const cx = lx + lw / 2 + transform.dx * scaleX
    const cy = ly + lh / 2 + transform.dy * scaleY
    if (layer.rotation !== 0 || transform.scale !== 1) {
      ctx.translate(cx, cy)
      ctx.rotate((layer.rotation * Math.PI) / 180)
      ctx.scale(transform.scale, transform.scale)
      ctx.translate(-cx, -cy)
    } else if (transform.dx !== 0 || transform.dy !== 0) {
      ctx.translate(transform.dx * scaleX, transform.dy * scaleY)
    }

    switch (layer.data.kind) {
      case 'shape':
        drawShape(ctx, layer, lx, ly, lw, lh, bindings)
        break
      case 'text':
        drawText(ctx, layer, lx, ly, lw, lh, bindings, timeMs, scaleX, scaleY, progress)
        break
      case 'image':
        drawImage(ctx, layer, lx, ly, lw, lh, bindings)
        break
    }
    ctx.restore()
  }
}

/* ------------------------------------------------------- shape/image/text */

function resolveColor(
  staticColour: string,
  field: TitleFieldKey | undefined,
  bindings: TitleTemplateBindings
): string {
  if (!field) return staticColour
  if (field === 'color' && bindings.color) return bindings.color
  if (field === 'color2' && bindings.color2) return bindings.color2
  if (field === 'background' && bindings.background) return bindings.background
  return staticColour
}

/* -------------------------------------------------- gradients & star fields */

/** Deterministic PRNG — the star field must be identical every frame. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0
  return function next(): number {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/**
 * Build a CanvasGradient from structured template data.
 *
 * Coordinates are resolved against the layer rect (not the canvas), so a
 * template authored at 1920×1080 renders the same way at 1080p, 4K or in a
 * 480 px designer thumbnail. Returns null if the browser refuses the stops.
 */
function createGradientFill(
  ctx: CanvasRenderingContext2D,
  gradient: NonNullable<import('@shared/types').TitleShapeLayer['gradient']>,
  lx: number,
  ly: number,
  lw: number,
  lh: number
): CanvasGradient | null {
  try {
    let grad: CanvasGradient
    if (gradient.type === 'radial') {
      const cx = lx + lw * (gradient.cx ?? 0.5)
      const cy = ly + lh * (gradient.cy ?? 0.5)
      const r = Math.max(1, Math.max(lw, lh) * (gradient.radius ?? 0.5))
      grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, r)
    } else {
      const angle = ((gradient.angle ?? 0) * Math.PI) / 180
      const cx = lx + lw / 2
      const cy = ly + lh / 2
      const dx = Math.cos(angle)
      const dy = Math.sin(angle)
      // Half-length of the gradient axis through the rect centre.
      const half = Math.max(1, (Math.abs(lw * dx) + Math.abs(lh * dy)) / 2)
      grad = ctx.createLinearGradient(cx - dx * half, cy - dy * half, cx + dx * half, cy + dy * half)
    }
    for (const stop of gradient.stops) {
      const offset = Math.max(0, Math.min(1, stop.offset))
      grad.addColorStop(offset, stop.opacity === undefined ? stop.color : withAlpha(stop.color, stop.opacity))
    }
    return grad
  } catch {
    return null
  }
}

/** Apply an alpha multiplier to a hex/rgb colour string. */
function withAlpha(colour: string, alpha: number): string {
  const a = Math.max(0, Math.min(1, alpha))
  if (colour.startsWith('#')) {
    const hex = colour.slice(1)
    const full = hex.length === 3 ? hex.split('').map((c) => c + c).join('') : hex
    if (full.length === 6) {
      const num = Number.parseInt(full, 16)
      return `rgba(${(num >> 16) & 255}, ${(num >> 8) & 255}, ${num & 255}, ${a})`
    }
  }
  return colour
}

/**
 * Star fields are rasterised once into an offscreen canvas and then blitted.
 * Painting ~3000 stars directly every frame would cost several milliseconds
 * of 2D canvas work per repaint; a cached bitmap costs one `drawImage`.
 */
const starfieldCache = new Map<string, HTMLCanvasElement | null>()

function drawStarfield(
  ctx: CanvasRenderingContext2D,
  starfield: NonNullable<import('@shared/types').TitleShapeLayer['starfield']>,
  lx: number,
  ly: number,
  lw: number,
  lh: number
): void {
  const w = Math.max(1, Math.round(lw))
  const h = Math.max(1, Math.round(lh))
  // Keep star density constant regardless of output resolution.
  const density = starfield.count / (1920 * 1080)
  const count = Math.max(0, Math.round(density * w * h))
  if (count === 0 || w === 0 || h === 0) return

  const colour = starfield.color ?? '#ffffff'
  const glowRatio = starfield.glowRatio ?? 0.04
  const key = `${starfield.seed}|${w}x${h}|${count}|${starfield.brightness}|${starfield.size}|${colour}|${glowRatio}`

  let plate = starfieldCache.get(key)
  if (plate === undefined) {
    plate = null
    if (typeof document !== 'undefined') {
      try {
        const canvas = document.createElement('canvas')
        canvas.width = w
        canvas.height = h
        const plateCtx = canvas.getContext('2d')
        if (plateCtx) {
          const rand = mulberry32(starfield.seed)
          plateCtx.fillStyle = colour
          for (let i = 0; i < count; i++) {
            const sx = rand() * w
            const sy = rand() * h
            const magnitude = Math.pow(rand(), 2.2) // many faint, few bright
            const radius = Math.max(0.4, starfield.size * (0.4 + magnitude) * (w / 1920))
            const alpha = Math.max(0, Math.min(1, starfield.brightness * (0.25 + magnitude * 0.75)))
            plateCtx.globalAlpha = alpha
            plateCtx.beginPath()
            plateCtx.arc(sx, sy, radius, 0, Math.PI * 2)
            plateCtx.fill()
            if (rand() < glowRatio) {
              // Soft bloom around the brightest stars.
              plateCtx.globalAlpha = alpha * 0.18
              plateCtx.beginPath()
              plateCtx.arc(sx, sy, radius * 4.5, 0, Math.PI * 2)
              plateCtx.fill()
            }
          }
          plateCtx.globalAlpha = 1
          plate = canvas
        }
      } catch {
        plate = null
      }
    }
    starfieldCache.set(key, plate)
  }

  if (plate) ctx.drawImage(plate, lx, ly, lw, lh)
}

/** Test seam — lets unit tests clear cached rasterised plates. */
export function clearStarfieldCache(): void {
  starfieldCache.clear()
}

function drawShape(
  ctx: CanvasRenderingContext2D,
  layer: TitleTemplateLayer,
  lx: number,
  ly: number,
  lw: number,
  lh: number,
  bindings: TitleTemplateBindings
): void {
  const data = layer.data
  if (data.kind !== 'shape') return
  const fill = resolveColor(data.fill, data.fillField, bindings)
  // A structured gradient wins over the flat fill, unless the operator has
  // actively bound a runtime colour to this layer.
  const dynamicFill = data.fillField ? resolveColor('', data.fillField, bindings) : ''
  const gradient = data.gradient && !dynamicFill ? createGradientFill(ctx, data.gradient, lx, ly, lw, lh) : null
  ctx.fillStyle = gradient ?? (dynamicFill || fill)
  switch (data.shape) {
    case 'rectangle':
      ctx.fillRect(lx, ly, lw, lh)
      break
    case 'rounded':
      roundRectPath(ctx, lx, ly, lw, lh, data.cornerRadius ?? 8)
      ctx.fill()
      break
    case 'pill':
      roundRectPath(ctx, lx, ly, lw, lh, Math.min(lw, lh) / 2)
      ctx.fill()
      break
    case 'line':
      ctx.fillRect(lx, ly + lh / 2 - Math.max(1, (data.strokeWidth ?? 1) / 2), lw, data.strokeWidth ?? 1)
      break
    case 'banner':
      // 10% notch at the right edge — a flag-style banner.
      ctx.beginPath()
      ctx.moveTo(lx, ly)
      ctx.lineTo(lx + lw - lh * 0.6, ly)
      ctx.lineTo(lx + lw, ly + lh / 2)
      ctx.lineTo(lx + lw - lh * 0.6, ly + lh)
      ctx.lineTo(lx, ly + lh)
      ctx.closePath()
      ctx.fill()
      break
    case 'bracket': {
      // Small corner-bracket frame around the rectangle.
      const inset = Math.min(lw, lh) * 0.08
      const bracket = (x1: number, y1: number, x2: number, y2: number): void => {
        ctx.beginPath()
        ctx.moveTo(x1, y1)
        ctx.lineTo(x2, y2)
        ctx.stroke()
      }
      const prev = ctx.strokeStyle
      ctx.strokeStyle = fill
      ctx.lineWidth = Math.max(2, inset / 2)
      bracket(lx, ly, lx + inset, ly)
      bracket(lx, ly, lx, ly + inset)
      bracket(lx + lw, ly, lx + lw - inset, ly)
      bracket(lx + lw, ly, lx + lw, ly + inset)
      bracket(lx, ly + lh, lx + inset, ly + lh)
      bracket(lx, ly + lh, lx, ly + lh - inset)
      bracket(lx + lw, ly + lh, lx + lw - inset, ly + lh)
      bracket(lx + lw, ly + lh, lx + lw, ly + lh - inset)
      ctx.strokeStyle = prev
      break
    }
  }
  if (data.starfield) {
    drawStarfield(ctx, data.starfield, lx, ly, lw, lh)
  }
  if (data.stroke && data.strokeWidth) {
    ctx.strokeStyle = data.stroke
    ctx.lineWidth = data.strokeWidth
    ctx.strokeRect(lx, ly, lw, lh)
  }
}

function drawText(
  ctx: CanvasRenderingContext2D,
  layer: TitleTemplateLayer,
  lx: number,
  ly: number,
  lw: number,
  lh: number,
  bindings: TitleTemplateBindings,
  _timeMs: number,
  scaleX: number,
  scaleY: number,
  progress: number | undefined
): void {
  const data = layer.data
  if (data.kind !== 'text') return
  const content = expandPlaceholders(data.template, bindings)
  const colour = resolveColor(data.color, data.colorField, bindings)
  // Layers that opt into `fixedFontSize` keep their designed point size so a
  // template can hold a real type hierarchy (a 72 px verse under a 44 px
  // reference). Everything else honours the operator's global headline size.
  const fontSize = (data.fixedFontSize ? data.fontSize : (bindings.fontSize ?? data.fontSize)) * scaleY
  const paddingX = data.paddingX * scaleX
  const paddingY = data.paddingY * scaleY
  const style = data.italic ? 'italic ' : ''
  ctx.font = `${style}${data.fontWeight} ${fontSize}px ${data.fontFamily}`
  ctx.textBaseline = 'middle'
  ctx.textAlign = data.align

  const x =
    data.align === 'left'
      ? lx + paddingX
      : data.align === 'right'
        ? lx + lw - paddingX
        : lx + lw / 2

  // Word wrap to the usable width, then stack the lines according to the
  // layer's vertical alignment. Single-line layers keep the exact legacy
  // centre-baseline behaviour.
  const maxTextWidth = Math.max(1, lw - paddingX * 2)
  const lineHeight = fontSize * (data.lineHeight ?? 1.25)
  const lines = data.wrap ? wrapLines(ctx, content, maxTextWidth, data.maxLines) : [content]
  const areaTop = ly + paddingY
  const areaBottom = ly + lh - paddingY
  const valign = data.valign ?? 'middle'
  const firstLineY =
    valign === 'top'
      ? areaTop + lineHeight / 2
      : valign === 'bottom'
        ? areaBottom - lineHeight / 2 - (lines.length - 1) * lineHeight
        : areaTop + (areaBottom - areaTop) / 2 - ((lines.length - 1) * lineHeight) / 2
  const baselines = lines.map((text, i) => ({ text, bx: x, by: firstLineY + i * lineHeight }))
  const y = firstLineY

  if (data.shadow) {
    ctx.shadowColor = data.shadow.color
    ctx.shadowBlur = data.shadow.blur * Math.max(scaleX, scaleY)
    ctx.shadowOffsetX = data.shadow.offsetX * scaleX
    ctx.shadowOffsetY = data.shadow.offsetY * scaleY
  }

  // Optional per-text background (the "card" around a single text layer).
  if (data.background) {
    ctx.save()
    ctx.shadowColor = 'transparent'
    ctx.shadowBlur = 0
    ctx.shadowOffsetX = 0
    ctx.shadowOffsetY = 0
    ctx.fillStyle = data.background
    roundRectPath(ctx, lx, ly, lw, lh, 6 * scaleX)
    ctx.fill()
    ctx.restore()
  }

  if (data.stroke && data.stroke.width > 0) {
    ctx.strokeStyle = data.stroke.color
    ctx.lineWidth = data.stroke.width * scaleX
    ctx.lineJoin = 'round'
    for (const line of baselines) ctx.strokeText(line.text, line.bx, line.by)
  }

  // Ticker scroll: shift the entire text horizontally by the cached offset.
  // Letter spacing is approximated via character spacing on supported browsers.
  ctx.fillStyle = colour

  if (data.ticker) {
    // Render the full text twice so the seam disappears. The caller updates
    // bindings.tickerOffsets each frame; we trust it here.
    const scroll = bindings.tickerOffsets?.get(layer.id) ?? 0
    const cycle = ctx.measureText(content).width + 80 * scaleX
    let startX = (data.align === 'left' ? lx + lw : x) - (scroll % cycle)
    if (data.align === 'left') {
      while (startX > lx - cycle) startX -= cycle
    } else {
      while (startX < lx + lw + cycle) startX += cycle
    }
    ctx.save()
    ctx.beginPath()
    ctx.rect(lx, ly, lw, lh)
    ctx.clip()
    let drawX = startX
    // Draw enough copies to fill the visible width.
    const safety = 6
    let i = 0
    while (i < safety) {
      ctx.fillText(content, drawX, y)
      if (data.align === 'left') {
        drawX += cycle
      } else {
        drawX -= cycle
      }
      i++
    }
    ctx.restore()
  } else if (layer.animation?.type === 'typewriter' && progress !== undefined) {
    const chars = Math.max(0, Math.floor(content.length * clamp01(progress)))
    ctx.fillText(content.slice(0, chars), x, y)
  } else {
    for (const line of baselines) ctx.fillText(line.text, line.bx, line.by)
  }

  ctx.shadowColor = 'transparent'
  ctx.shadowBlur = 0
  ctx.shadowOffsetX = 0
  ctx.shadowOffsetY = 0
}

function drawImage(
  ctx: CanvasRenderingContext2D,
  layer: TitleTemplateLayer,
  lx: number,
  ly: number,
  lw: number,
  lh: number,
  bindings: TitleTemplateBindings
): void {
  const data = layer.data
  if (data.kind !== 'image') return
  const filePath =
    (data.filePathField === 'logoFilePath' ? bindings.logoFilePath : undefined) ??
    (data.filePathField === 'imageFilePath' ? bindings.imageFilePath : undefined) ??
    data.defaultFilePath
  const img = filePath ? loadImage(filePath) : null
  ctx.fillStyle = data.placeholderColor
  ctx.fillRect(lx, ly, lw, lh)
  if (img && img.complete && img.naturalWidth > 0) {
    if (data.preserveAspectRatio) {
      // Letterbox the image inside the layer's rect.
      const layerRatio = lw / lh
      const imgRatio = img.naturalWidth / img.naturalHeight
      let drawW = lw
      let drawH = lh
      if (imgRatio > layerRatio) {
        drawH = lw / imgRatio
      } else {
        drawW = lh * imgRatio
      }
      const drawX = lx + (lw - drawW) / 2
      const drawY = ly + (lh - drawH) / 2
      ctx.drawImage(img, drawX, drawY, drawW, drawH)
    } else {
      ctx.drawImage(img, lx, ly, lw, lh)
    }
  } else if (data.placeholderText) {
    ctx.fillStyle = '#94a3b8'
    ctx.font = `700 ${Math.min(lw, lh) * 0.18}px "Segoe UI", sans-serif`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(data.placeholderText, lx + lw / 2, ly + lh / 2)
  }
}

/**
 * Compute per-layer ticker offsets for the given time. Returns a fresh map
 * the renderer can pass into `bindings.tickerOffsets`. Animations are also
 * computed here (group animation overrides any per-layer delay).
 */
export function computeRuntimeState(
  templateDef: TitleTemplate,
  timeMs: number
): TitleTemplateBindings {
  const tickerOffsets = new Map<string, number>()
  const animationProgress = new Map<string, number>()
  const groupAnim = templateDef.groupAnimation
  const elapsedSinceStart = timeMs
  for (const layer of templateDef.layers) {
    const layerAnim = layer.animation
    const anim = layerAnim ?? groupAnim
    if (anim && anim.type !== 'none') {
      const local = Math.max(0, elapsedSinceStart - (anim.delayMs ?? 0))
      const progress = clamp01(local / Math.max(1, anim.durationMs))
      animationProgress.set(layer.id, progress)
    } else {
      animationProgress.set(layer.id, 1)
    }
    if (layer.data.kind === 'text' && layer.data.ticker) {
      const speed = (layer.data.tickerSpeed ?? 140) * (templateDef.height / 1080)
      const offset = (elapsedSinceStart * 0.001 * speed) % 100000
      tickerOffsets.set(layer.id, offset)
    }
  }
  return { tickerOffsets, animationProgress }
}
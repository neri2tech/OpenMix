import { useEffect, useRef } from 'react'

export type ScopeMode = 'none' | 'waveform-rgb' | 'waveform-y' | 'parade-rgb' | 'vectorscope'

export function VMixScopeOverlay({
  mode,
  previewCanvas,
  onClose
}: {
  mode: ScopeMode
  previewCanvas: HTMLCanvasElement | null
  onClose?: () => void
}): React.JSX.Element | null {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const offscreenRef = useRef<HTMLCanvasElement | null>(null)

  useEffect(() => {
    if (mode === 'none') return

    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d', { alpha: true })
    if (!ctx) return

    if (!offscreenRef.current) {
      offscreenRef.current = document.createElement('canvas')
    }
    const offscreen = offscreenRef.current
    const offCtx = offscreen.getContext('2d', { willReadFrequently: true })

    let animId: number

    const render = () => {
      const width = canvas.width
      const height = canvas.height
      ctx.clearRect(0, 0, width, height)

      // Background scope bezel
      ctx.fillStyle = 'rgba(10, 14, 20, 0.92)'
      ctx.fillRect(0, 0, width, height)

      if (!previewCanvas || !offCtx) {
        drawGrid(ctx, width, height, mode)
        animId = requestAnimationFrame(render)
        return
      }

      // Sample down to fast size
      const sampleW = 160
      const sampleH = 90
      if (offscreen.width !== sampleW || offscreen.height !== sampleH) {
        offscreen.width = sampleW
        offscreen.height = sampleH
      }

      try {
        offCtx.drawImage(previewCanvas, 0, 0, sampleW, sampleH)
        const imgData = offCtx.getImageData(0, 0, sampleW, sampleH)
        const pixels = imgData.data

        drawGrid(ctx, width, height, mode)

        if (mode === 'waveform-rgb') {
          drawWaveformRGB(ctx, width, height, pixels, sampleW, sampleH)
        } else if (mode === 'waveform-y') {
          drawWaveformY(ctx, width, height, pixels, sampleW, sampleH)
        } else if (mode === 'parade-rgb') {
          drawParadeRGB(ctx, width, height, pixels, sampleW, sampleH)
        } else if (mode === 'vectorscope') {
          drawVectorscope(ctx, width, height, pixels, sampleW, sampleH)
        }
      } catch {
        drawGrid(ctx, width, height, mode)
      }

      animId = requestAnimationFrame(render)
    }

    animId = requestAnimationFrame(render)
    return () => cancelAnimationFrame(animId)
  }, [mode, previewCanvas])

  if (mode === 'none') return null

  return (
    <div className="vmix-scope-overlay" title={`vMix Scope: ${mode.toUpperCase()}`}>
      <div className="vmix-scope-overlay__header">
        <span className="vmix-scope-overlay__title">
          {mode === 'waveform-rgb' && 'WAVEFORM RGB (User Guide p. 233)'}
          {mode === 'waveform-y' && 'WAVEFORM LUMA (Y)'}
          {mode === 'parade-rgb' && 'PARADE RGB (R-G-B)'}
          {mode === 'vectorscope' && 'VECTORSCOPE (User Guide p. 234)'}
        </span>
        {onClose && (
          <button className="vmix-scope-overlay__close" onClick={onClose} title="Close Scope">
            ✕
          </button>
        )}
      </div>
      <canvas
        ref={canvasRef}
        width={400}
        height={225}
        className="vmix-scope-overlay__canvas"
      />
    </div>
  )
}

function drawGrid(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  mode: ScopeMode
): void {
  ctx.strokeStyle = '#253346'
  ctx.lineWidth = 1

  if (mode === 'vectorscope') {
    const cx = w / 2
    const cy = h / 2
    const radius = Math.min(w, h) * 0.42

    // Outer circle
    ctx.beginPath()
    ctx.arc(cx, cy, radius, 0, Math.PI * 2)
    ctx.stroke()

    // 75% target circle
    ctx.strokeStyle = '#1e293b'
    ctx.beginPath()
    ctx.arc(cx, cy, radius * 0.75, 0, Math.PI * 2)
    ctx.stroke()

    // Center crosshair
    ctx.beginPath()
    ctx.moveTo(cx - 10, cy)
    ctx.lineTo(cx + 10, cy)
    ctx.moveTo(cx, cy - 10)
    ctx.lineTo(cx, cy + 10)
    ctx.stroke()

    // Target boxes: R, Mg, B, Cy, G, Yl
    const targets = [
      { name: 'R', angle: 103.5 * (Math.PI / 180), color: '#ef4444' },
      { name: 'Mg', angle: 60.5 * (Math.PI / 180), color: '#ec4899' },
      { name: 'B', angle: 347.1 * (Math.PI / 180), color: '#3b82f6' },
      { name: 'Cy', angle: 283.5 * (Math.PI / 180), color: '#06b6d4' },
      { name: 'G', angle: 240.5 * (Math.PI / 180), color: '#22c55e' },
      { name: 'Yl', angle: 167.1 * (Math.PI / 180), color: '#eab308' }
    ]

    ctx.font = '9px monospace'
    for (const t of targets) {
      const tx = cx + Math.cos(t.angle) * radius * 0.75
      const ty = cy - Math.sin(t.angle) * radius * 0.75
      ctx.strokeStyle = t.color
      ctx.strokeRect(tx - 4, ty - 4, 8, 8)
      ctx.fillStyle = t.color
      ctx.fillText(t.name, tx + 6, ty + 3)
    }
    return
  }

  // IRE grid lines (0, 20, 40, 60, 80, 100 IRE)
  const ires = [0, 20, 40, 60, 80, 100]
  ctx.font = '8px monospace'
  ctx.fillStyle = '#475569'

  for (const ire of ires) {
    const y = h - (ire / 100) * (h - 20) - 10
    ctx.beginPath()
    ctx.moveTo(30, y)
    ctx.lineTo(w - 10, y)
    ctx.stroke()
    ctx.fillText(`${ire}`, 5, y + 3)
  }
}

function drawWaveformRGB(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  pixels: Uint8ClampedArray,
  sw: number,
  sh: number
): void {
  const scopeX = 30
  const scopeW = w - 40
  const scopeH = h - 20
  const scopeBaseY = h - 10

  for (let x = 0; x < sw; x += 2) {
    const targetX = scopeX + (x / sw) * scopeW
    for (let y = 0; y < sh; y += 3) {
      const idx = (y * sw + x) * 4
      const r = pixels[idx]
      const g = pixels[idx + 1]
      const b = pixels[idx + 2]

      const rY = scopeBaseY - (r / 255) * scopeH
      const gY = scopeBaseY - (g / 255) * scopeH
      const bY = scopeBaseY - (b / 255) * scopeH

      ctx.fillStyle = 'rgba(239, 68, 68, 0.25)'
      ctx.fillRect(targetX, rY, 1.5, 1.5)

      ctx.fillStyle = 'rgba(34, 197, 94, 0.25)'
      ctx.fillRect(targetX, gY, 1.5, 1.5)

      ctx.fillStyle = 'rgba(59, 130, 246, 0.25)'
      ctx.fillRect(targetX, bY, 1.5, 1.5)
    }
  }
}

function drawWaveformY(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  pixels: Uint8ClampedArray,
  sw: number,
  sh: number
): void {
  const scopeX = 30
  const scopeW = w - 40
  const scopeH = h - 20
  const scopeBaseY = h - 10

  ctx.fillStyle = 'rgba(74, 222, 128, 0.35)'
  for (let x = 0; x < sw; x += 2) {
    const targetX = scopeX + (x / sw) * scopeW
    for (let y = 0; y < sh; y += 3) {
      const idx = (y * sw + x) * 4
      // Rec. 709 luma
      const yVal = 0.2126 * pixels[idx] + 0.7152 * pixels[idx + 1] + 0.0722 * pixels[idx + 2]
      const targetY = scopeBaseY - (yVal / 255) * scopeH
      ctx.fillRect(targetX, targetY, 1.5, 1.5)
    }
  }
}

function drawParadeRGB(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  pixels: Uint8ClampedArray,
  sw: number,
  sh: number
): void {
  const scopeX = 30
  const totalW = w - 40
  const colW = totalW / 3
  const scopeH = h - 20
  const scopeBaseY = h - 10

  for (let x = 0; x < sw; x += 2) {
    const normX = x / sw
    for (let y = 0; y < sh; y += 3) {
      const idx = (y * sw + x) * 4
      const r = pixels[idx]
      const g = pixels[idx + 1]
      const b = pixels[idx + 2]

      // Red col
      ctx.fillStyle = 'rgba(239, 68, 68, 0.35)'
      ctx.fillRect(scopeX + normX * colW, scopeBaseY - (r / 255) * scopeH, 1.2, 1.2)

      // Green col
      ctx.fillStyle = 'rgba(34, 197, 94, 0.35)'
      ctx.fillRect(scopeX + colW + normX * colW, scopeBaseY - (g / 255) * scopeH, 1.2, 1.2)

      // Blue col
      ctx.fillStyle = 'rgba(59, 130, 246, 0.35)'
      ctx.fillRect(scopeX + colW * 2 + normX * colW, scopeBaseY - (b / 255) * scopeH, 1.2, 1.2)
    }
  }
}

function drawVectorscope(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  pixels: Uint8ClampedArray,
  _sw: number,
  _sh: number
): void {
  const cx = w / 2
  const cy = h / 2
  const maxRadius = Math.min(w, h) * 0.42

  ctx.fillStyle = 'rgba(56, 189, 248, 0.35)'
  for (let i = 0; i < pixels.length; i += 16) {
    const r = pixels[i]
    const g = pixels[i + 1]
    const b = pixels[i + 2]

    // RGB to YCbCr
    const cb = -0.168736 * r - 0.331264 * g + 0.5 * b
    const cr = 0.5 * r - 0.418688 * g - 0.081312 * b

    const vx = cx + (cb / 128) * maxRadius
    const vy = cy - (cr / 128) * maxRadius

    ctx.fillRect(vx, vy, 1.5, 1.5)
  }
}

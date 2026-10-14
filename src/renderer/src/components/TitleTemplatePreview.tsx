/**
 * Live canvas preview of a TitleTemplate.
 *
 * Used both inside the full Title Designer (gallery cards + large editor
 * preview) and inside the input settings modal as a quick-pick tile. The
 * renderer is identical — only the canvas pixel size differs.
 */

import { useEffect, useRef } from 'react'
import type { TitleTemplate } from '@shared/types'
import {
  computeRuntimeState,
  renderTitleTemplate
} from '../media/renderTitleTemplate'

export interface TitleTemplatePreviewProps {
  template: TitleTemplate
  /** Runtime values for `{{placeholder}}` substitution. */
  bindings: {
    text: string
    subtext: string
    tag: string
    logoFilePath: string
    imageFilePath: string
    color: string
    color2: string
    background: string
    fontSize: number
  }
  /**
   * Use `large` for the main editor preview (~480 px wide). The canvas is
   * rendered at a fixed internal resolution and scaled with CSS to fill its
   * container while preserving the template's 16:9 ratio.
   */
  large?: boolean
  /** When true, the canvas is sized to the displayed pixel size via a
   *  ResizeObserver, so it never appears blurry on a high-DPI monitor.
   *  (Slightly more CPU than the default 480-pixel fixed buffer.) */
  crisp?: boolean
  className?: string
}

const DEFAULT_DRAW_WIDTH = 480

export function TitleTemplatePreview({
  template,
  bindings,
  large = false,
  crisp = false,
  className = ''
}: TitleTemplatePreviewProps): React.JSX.Element {
  const ref = useRef<HTMLCanvasElement | null>(null)
  const roRef = useRef<ResizeObserver | null>(null)

  useEffect(() => {
    const canvas = ref.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    let raf = 0

    const draw = (time: number): void => {
      const runtime = computeRuntimeState(template, time)
      const ctx2 = canvas.getContext('2d')
      if (ctx2) {
        renderTitleTemplate(ctx2, canvas.width, canvas.height, template, {
          ...bindings,
          text: bindings.text || 'HEADLINE',
          subtext: bindings.subtext || 'Subtitle',
          tag: bindings.tag || 'TAG',
          logoFilePath: bindings.logoFilePath,
          imageFilePath: bindings.imageFilePath,
          color: bindings.color,
          color2: bindings.color2,
          background: bindings.background,
          fontSize: bindings.fontSize,
          tickerOffsets: runtime.tickerOffsets,
          animationProgress: runtime.animationProgress
        }, time)
      }
    }

    const loop = (now: number): void => {
      draw(now)
      raf = requestAnimationFrame(loop)
    }

    if (crisp) {
      // Sync the drawing buffer to the displayed pixel size so the thumbnail
      // is pixel-perfect on retina / 4K monitors.
      const sync = (): void => {
        const rect = canvas.getBoundingClientRect()
        const w = Math.max(64, Math.round(rect.width))
        const h = Math.max(36, Math.round(rect.width * (template.height / template.width)))
        if (canvas.width !== w || canvas.height !== h) {
          canvas.width = w
          canvas.height = h
        }
        raf = requestAnimationFrame(loop)
      }
      const observer = new ResizeObserver(sync)
      observer.observe(canvas)
      roRef.current = observer
      sync()
    } else {
      // Fixed-size drawing buffer; CSS scales the display.
      const w = large ? DEFAULT_DRAW_WIDTH : 240
      const h = Math.round(w * (template.height / template.width))
      canvas.width = w
      canvas.height = h
      raf = requestAnimationFrame(loop)
    }

    return () => {
      cancelAnimationFrame(raf)
      roRef.current?.disconnect()
      roRef.current = null
    }
  }, [template, bindings, large, crisp])

  return (
    <canvas
      ref={ref}
      className={`vmix-title-template-preview ${large ? 'is-large' : ''} ${className}`}
    />
  )
}
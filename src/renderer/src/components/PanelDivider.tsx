import { useCallback, useEffect, useRef, useState } from 'react'

export interface PanelDividerProps {
  /**
   * 'horizontal' divides panels stacked vertically (e.g. Top Monitors vs Bottom Workspace).
   * Dragging up/down resizes height. Cursor: row-resize.
   *
   * 'vertical' divides panels stacked horizontally (e.g. Inputs Grid vs Audio Mixer Dock).
   * Dragging left/right resizes width. Cursor: col-resize.
   */
  direction: 'horizontal' | 'vertical'

  /**
   * Callback fired during active drag with the delta in pixels since the previous move event.
   * (positive = down/right, negative = up/left)
   */
  onDelta?: (delta: number) => void

  /**
   * Alternatively, callback fired with the total delta pixels from the drag start position.
   */
  onDrag?: (totalDelta: number, currentClientPos: number) => void

  /**
   * Callback fired when dragging begins.
   */
  onDragStart?: () => void

  /**
   * Callback fired when dragging ends.
   */
  onDragEnd?: () => void

  /**
   * Callback fired when user double-clicks the divider (typically resets to default size).
   */
  onReset?: () => void

  /**
   * Optional label / tooltip shown on hover.
   */
  title?: string

  /**
   * Optional custom class name.
   */
  className?: string

  /**
   * Optional inline styles.
   */
  style?: React.CSSProperties
}

/**
 * Broadcast-Grade Resizable Panel Divider.
 *
 * Provides smooth, rock-solid click-and-drag panel resizing with:
 * - Pointer capture (does not lose drag over canvases, iframes, or video streams).
 * - Visual feedback (hover glow, active drag accent, grip pill).
 * - Double-click to reset panel to default dimensions.
 * - Keyboard accessibility (Arrow keys to resize incrementally, Home to reset).
 * - Zero lag or layout jank.
 */
export function PanelDivider({
  direction,
  onDelta,
  onDrag,
  onDragStart,
  onDragEnd,
  onReset,
  title,
  className = '',
  style
}: PanelDividerProps): React.JSX.Element {
  const [isDragging, setIsDragging] = useState(false)
  const isDraggingRef = useRef(false)
  const dragStartPosRef = useRef(0)
  const lastPosRef = useRef(0)
  const pointerIdRef = useRef<number | null>(null)

  const defaultTitle =
    title ??
    (direction === 'horizontal'
      ? 'Drag up or down to resize panels (Double-click to reset)'
      : 'Drag left or right to resize panels (Double-click to reset)')

  const handlePointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      // Only primary mouse button or touch/pen
      if (e.button !== 0) return

      e.preventDefault()
      e.stopPropagation()

      const currentPos = direction === 'horizontal' ? e.clientY : e.clientX
      dragStartPosRef.current = currentPos
      lastPosRef.current = currentPos
      pointerIdRef.current = e.pointerId
      isDraggingRef.current = true
      setIsDragging(true)

      try {
        e.currentTarget.setPointerCapture(e.pointerId)
      } catch {
        // Safe fallback
      }

      onDragStart?.()

      // Prevent text selection and preserve cursor globally during drag
      document.body.classList.add(
        direction === 'horizontal' ? 'vmix-resizing-row' : 'vmix-resizing-col'
      )
    },
    [direction, onDragStart]
  )

  const handlePointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (!isDraggingRef.current || pointerIdRef.current !== e.pointerId) return

      e.preventDefault()
      const currentPos = direction === 'horizontal' ? e.clientY : e.clientX
      const delta = currentPos - lastPosRef.current
      const totalDelta = currentPos - dragStartPosRef.current
      lastPosRef.current = currentPos

      if (delta !== 0) {
        onDelta?.(delta)
        onDrag?.(totalDelta, currentPos)
      }
    },
    [direction, onDelta, onDrag]
  )

  const handlePointerUp = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (pointerIdRef.current === e.pointerId) {
        isDraggingRef.current = false
        setIsDragging(false)
        pointerIdRef.current = null

        try {
          if (e.currentTarget.hasPointerCapture(e.pointerId)) {
            e.currentTarget.releasePointerCapture(e.pointerId)
          }
        } catch {
          // Safe fallback
        }

        document.body.classList.remove('vmix-resizing-row', 'vmix-resizing-col')
        onDragEnd?.()
      }
    },
    [onDragEnd]
  )

  const handlePointerCancel = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (pointerIdRef.current === e.pointerId) {
        isDraggingRef.current = false
        setIsDragging(false)
        pointerIdRef.current = null
        document.body.classList.remove('vmix-resizing-row', 'vmix-resizing-col')
        onDragEnd?.()
      }
    },
    [onDragEnd]
  )

  // Keyboard accessibility
  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLDivElement>) => {
      const step = e.shiftKey ? 30 : 10
      if (direction === 'horizontal') {
        if (e.key === 'ArrowUp') {
          e.preventDefault()
          onDelta?.(-step)
        } else if (e.key === 'ArrowDown') {
          e.preventDefault()
          onDelta?.(step)
        } else if (e.key === 'Home' || e.key === 'Enter') {
          e.preventDefault()
          onReset?.()
        }
      } else {
        if (e.key === 'ArrowLeft') {
          e.preventDefault()
          onDelta?.(-step)
        } else if (e.key === 'ArrowRight') {
          e.preventDefault()
          onDelta?.(step)
        } else if (e.key === 'Home' || e.key === 'Enter') {
          e.preventDefault()
          onReset?.()
        }
      }
    },
    [direction, onDelta, onReset]
  )

  useEffect(() => {
    return () => {
      document.body.classList.remove('vmix-resizing-row', 'vmix-resizing-col')
    }
  }, [])

  return (
    <div
      role="separator"
      tabIndex={0}
      aria-orientation={direction}
      aria-valuenow={undefined}
      title={defaultTitle}
      className={`vmix-panel-divider vmix-panel-divider--${direction} ${
        isDragging ? 'is-dragging' : ''
      } ${className}`}
      style={style}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerCancel}
      onDoubleClick={(e) => {
        e.preventDefault()
        e.stopPropagation()
        onReset?.()
      }}
      onKeyDown={handleKeyDown}
    >
      <div className="vmix-panel-divider__hit-target" />
      <div className="vmix-panel-divider__line" />
      <div className="vmix-panel-divider__handle">
        <span className="vmix-panel-divider__grip-dot" />
        <span className="vmix-panel-divider__grip-dot" />
        <span className="vmix-panel-divider__grip-dot" />
      </div>
    </div>
  )
}

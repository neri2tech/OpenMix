import { useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { IconClose, IconMaximize, IconMinimize } from './icons/UntitledIcons'

function OpenMixModalMark(): React.JSX.Element {
  return (
    <span className="openmix-modal-mark" aria-label="OpenMix">
      <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
        <path d="M9 1 16 5v8l-7 4-7-4V5l7-4Z" fill="#168BFF" />
        <path d="m9 3.1 4.7 2.7v5.4L9 13.9l-4.7-2.7V5.8L9 3.1Z" fill="#16D9E3" opacity=".9" />
        <path d="m9 5.1 2.8 1.6v3.3L9 11.6l-2.8-1.6V6.7L9 5.1Z" fill="#0B1120" />
      </svg>
    </span>
  )
}

export interface DraggableModalWindowProps {
  /** Title text shown in the header bar */
  title: ReactNode
  /** Extra content in title bar, such as badges or subtitle */
  titleExtra?: ReactNode
  /** Icon shown next to title */
  titleIcon?: ReactNode
  /** Initial width in pixels or CSS width */
  initialWidth?: number
  /** Initial height in pixels or CSS height */
  initialHeight?: number
  /** Minimum width in pixels */
  minWidth?: number
  /** Minimum height in pixels */
  minHeight?: number
  /** Unique key used to persist window position & size in localStorage */
  storageKey?: string
  /** Modal body content */
  children: ReactNode
  /** Modal footer action buttons */
  footer?: ReactNode
  /** Close callback */
  onClose: () => void
  /** Class name for the window */
  className?: string
  /** Custom window style */
  style?: React.CSSProperties
  /** Whether backdrop click should close dialog (default: false for operator workflow) */
  closeOnBackdropClick?: boolean
}

interface WindowTransformState {
  x: number
  y: number
  width: number
  height: number
  scale: number
  isMaximized: boolean
}

export function DraggableModalWindow({
  title,
  titleExtra,
  titleIcon,
  initialWidth = 720,
  initialHeight = 560,
  minWidth = 380,
  minHeight = 280,
  storageKey,
  children,
  footer,
  onClose,
  className = '',
  style,
  closeOnBackdropClick = false
}: DraggableModalWindowProps): React.JSX.Element {
  // Load initial position or center in viewport
  const getInitialPosition = (): WindowTransformState => {
    const defaultScale = 1
    const vw = typeof window !== 'undefined' ? window.innerWidth : 1280
    const vh = typeof window !== 'undefined' ? window.innerHeight : 720
    const w = Math.min(initialWidth, vw - 40)
    const h = Math.min(initialHeight, vh - 40)
    const x = Math.max(20, Math.round((vw - w) / 2))
    const y = Math.max(20, Math.round((vh - h) / 2))

    if (storageKey && typeof localStorage !== 'undefined') {
      try {
        const saved = localStorage.getItem(`openmix_window_${storageKey}`)
        if (saved) {
          const parsed = JSON.parse(saved) as Partial<WindowTransformState>
          return {
            x: typeof parsed.x === 'number' ? parsed.x : x,
            y: typeof parsed.y === 'number' ? parsed.y : y,
            width: typeof parsed.width === 'number' ? parsed.width : w,
            height: typeof parsed.height === 'number' ? parsed.height : h,
            scale: typeof parsed.scale === 'number' ? Math.max(0.5, Math.min(2.0, parsed.scale)) : defaultScale,
            isMaximized: Boolean(parsed.isMaximized)
          }
        }
      } catch {
        // Fallback to center
      }
    }

    return { x, y, width: w, height: h, scale: defaultScale, isMaximized: false }
  }

  const [transform, setTransform] = useState<WindowTransformState>(getInitialPosition)
  const prevPreMaxRef = useRef<WindowTransformState>(transform)
  const windowRef = useRef<HTMLDivElement | null>(null)

  // Save to localStorage when position or scale changes
  useEffect(() => {
    if (!storageKey || typeof localStorage === 'undefined') return
    try {
      localStorage.setItem(`openmix_window_${storageKey}`, JSON.stringify(transform))
    } catch {
      // Ignore quota errors
    }
  }, [transform, storageKey])

  // Dragging state
  const dragRef = useRef<{
    startX: number
    startY: number
    originX: number
    originY: number
    pointerId: number
  } | null>(null)

  const handleTitlePointerDown = (e: React.PointerEvent<HTMLDivElement>): void => {
    // Only drag with primary mouse button / touch
    if (e.button !== 0 || transform.isMaximized) return
    // Ignore clicks on buttons or inputs in the title bar
    const target = e.target as HTMLElement
    if (target.closest('button') || target.closest('input') || target.closest('select')) return

    e.preventDefault()
    e.stopPropagation()
    e.currentTarget.setPointerCapture(e.pointerId)
    dragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      originX: transform.x,
      originY: transform.y,
      pointerId: e.pointerId
    }
  }

  const handleTitlePointerMove = (e: React.PointerEvent<HTMLDivElement>): void => {
    const drag = dragRef.current
    if (!drag || drag.pointerId !== e.pointerId) return
    e.preventDefault()
    const dx = e.clientX - drag.startX
    const dy = e.clientY - drag.startY
    setTransform((prev) => ({
      ...prev,
      x: drag.originX + dx,
      y: drag.originY + dy
    }))
  }

  const handleTitlePointerUp = (e: React.PointerEvent<HTMLDivElement>): void => {
    if (dragRef.current?.pointerId === e.pointerId) {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId)
      }
      dragRef.current = null
    }
  }

  // Resizing state
  const resizeRef = useRef<{
    handle: string
    startX: number
    startY: number
    originX: number
    originY: number
    originW: number
    originH: number
    pointerId: number
  } | null>(null)

  const beginResize = (handle: string) => (e: React.PointerEvent<HTMLElement>): void => {
    if (transform.isMaximized) return
    e.preventDefault()
    e.stopPropagation()
    e.currentTarget.setPointerCapture(e.pointerId)
    resizeRef.current = {
      handle,
      startX: e.clientX,
      startY: e.clientY,
      originX: transform.x,
      originY: transform.y,
      originW: transform.width,
      originH: transform.height,
      pointerId: e.pointerId
    }
  }

  const moveResize = (e: React.PointerEvent<HTMLElement>): void => {
    const r = resizeRef.current
    if (!r || r.pointerId !== e.pointerId) return
    e.preventDefault()
    const scale = transform.scale || 1
    const dx = (e.clientX - r.startX) / scale
    const dy = (e.clientY - r.startY) / scale

    setTransform((prev) => {
      let nextW = r.originW
      let nextH = r.originH
      let nextX = r.originX
      let nextY = r.originY

      if (r.handle.includes('e')) {
        nextW = Math.max(minWidth, r.originW + dx)
      }
      if (r.handle.includes('s')) {
        nextH = Math.max(minHeight, r.originH + dy)
      }
      if (r.handle.includes('w')) {
        const potentialW = r.originW - dx
        if (potentialW >= minWidth) {
          nextW = potentialW
          nextX = r.originX + dx * scale
        }
      }
      if (r.handle.includes('n')) {
        const potentialH = r.originH - dy
        if (potentialH >= minHeight) {
          nextH = potentialH
          nextY = r.originY + dy * scale
        }
      }

      return {
        ...prev,
        x: nextX,
        y: nextY,
        width: nextW,
        height: nextH
      }
    })
  }

  const endResize = (e: React.PointerEvent<HTMLElement>): void => {
    if (resizeRef.current?.pointerId === e.pointerId) {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId)
      }
      resizeRef.current = null
    }
  }

  // Toggle maximize
  const toggleMaximize = (): void => {
    setTransform((prev) => {
      if (prev.isMaximized) {
        return { ...prevPreMaxRef.current, isMaximized: false }
      }
      prevPreMaxRef.current = { ...prev }
      return {
        ...prev,
        isMaximized: true,
        x: 0,
        y: 0,
        width: window.innerWidth,
        height: window.innerHeight,
        scale: 1
      }
    });
  }

  // Zoom / Scale in and out
  const changeScale = (delta: number): void => {
    setTransform((prev) => {
      const nextScale = Math.round(Math.max(0.5, Math.min(2.0, (prev.scale || 1) + delta)) * 10) / 10
      return { ...prev, scale: nextScale }
    })
  }

  const resetTransform = (): void => {
    const vw = typeof window !== 'undefined' ? window.innerWidth : 1280
    const vh = typeof window !== 'undefined' ? window.innerHeight : 720
    const w = Math.min(initialWidth, vw - 40)
    const h = Math.min(initialHeight, vh - 40)
    const x = Math.max(20, Math.round((vw - w) / 2))
    const y = Math.max(20, Math.round((vh - h) / 2))
    setTransform({
      x,
      y,
      width: w,
      height: h,
      scale: 1,
      isMaximized: false
    })
  }

  const isScaled = transform.scale !== 1

  const content = (
    <div
      className="vmix-modal-backdrop"
      onClick={closeOnBackdropClick ? onClose : undefined}
    >
      <div
        ref={windowRef}
        className={`vmix-modal-window vmix-modal-draggable ${transform.isMaximized ? 'is-maximized' : ''} ${className}`}
        style={{
          position: 'fixed',
          left: transform.isMaximized ? 0 : `${transform.x}px`,
          top: transform.isMaximized ? 0 : `${transform.y}px`,
          width: transform.isMaximized ? '100vw' : `${transform.width}px`,
          height: transform.isMaximized ? '100vh' : `${transform.height}px`,
          maxWidth: transform.isMaximized ? '100vw' : 'none',
          maxHeight: transform.isMaximized ? '100vh' : 'none',
          transform: !transform.isMaximized && isScaled ? `scale(${transform.scale})` : undefined,
          transformOrigin: 'top left',
          zIndex: 10000,
          ...style
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Draggable Titlebar */}
        <div
          className="vmix-modal-titlebar vmix-modal-titlebar--draggable"
          onPointerDown={handleTitlePointerDown}
          onPointerMove={handleTitlePointerMove}
          onPointerUp={handleTitlePointerUp}
          onPointerCancel={handleTitlePointerUp}
          onDoubleClick={toggleMaximize}
          title="Drag to reposition window anywhere on or off screen • Double-click to maximize"
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, userSelect: 'none', overflow: 'hidden' }}>
            <span style={{ display: 'flex', alignItems: 'center' }}>{titleIcon ?? <OpenMixModalMark />}</span>
            <span className="vmix-modal-title" style={{ whiteSpace: 'nowrap', textOverflow: 'ellipsis', overflow: 'hidden' }}>
              {title}
            </span>
            {titleExtra}
          </div>

          {/* Window Control Buttons: Scale -, Scale +, Scale Reset, Maximize, Close */}
          <div className="vmix-window-controls" style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
            {/* Scale controls */}
            <div className="vmix-scale-controls" style={{ display: 'flex', alignItems: 'center', background: 'rgba(0,0,0,0.3)', borderRadius: 3, padding: '1px 3px', marginRight: 4 }}>
              <button
                type="button"
                className="vmix-window-btn"
                onClick={() => changeScale(-0.1)}
                title="Scale Down (Zoom out 10%)"
                style={{ fontSize: 11, padding: '1px 5px', minWidth: 18 }}
              >
                -
              </button>
              <button
                type="button"
                className="vmix-window-btn"
                onClick={resetTransform}
                title="Reset Scale (100%) and Position"
                style={{ fontSize: 10, padding: '1px 4px', color: isScaled ? '#38bdf8' : '#94a3b8' }}
              >
                {Math.round(transform.scale * 100)}%
              </button>
              <button
                type="button"
                className="vmix-window-btn"
                onClick={() => changeScale(0.1)}
                title="Scale Up (Zoom in 10%)"
                style={{ fontSize: 11, padding: '1px 5px', minWidth: 18 }}
              >
                +
              </button>
            </div>

            {/* Maximize / Restore */}
            <button
              type="button"
              className="vmix-window-btn"
              onClick={toggleMaximize}
              title={transform.isMaximized ? 'Restore Window Size' : 'Maximize to Full Screen'}
            >
              {transform.isMaximized ? <IconMinimize size={13} /> : <IconMaximize size={13} />}
            </button>

            {/* Close */}
            <button
              type="button"
              className="vmix-modal-close-x"
              onClick={onClose}
              title="Close Dialog"
            >
              <IconClose size={14} />
            </button>
          </div>
        </div>

        {/* Modal Body */}
        <div className="vmix-modal-body" style={{ flex: 1, minHeight: 0, overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
          {children}
        </div>

        {/* Modal Footer if provided */}
        {footer}

        {/* 8 Resize Handles (disabled when maximized) */}
        {!transform.isMaximized && (
          <>
            <div
              className="vmix-win-resize-handle vmix-win-resize-handle--n"
              onPointerDown={beginResize('n')}
              onPointerMove={moveResize}
              onPointerUp={endResize}
              onPointerCancel={endResize}
            />
            <div
              className="vmix-win-resize-handle vmix-win-resize-handle--s"
              onPointerDown={beginResize('s')}
              onPointerMove={moveResize}
              onPointerUp={endResize}
              onPointerCancel={endResize}
            />
            <div
              className="vmix-win-resize-handle vmix-win-resize-handle--e"
              onPointerDown={beginResize('e')}
              onPointerMove={moveResize}
              onPointerUp={endResize}
              onPointerCancel={endResize}
            />
            <div
              className="vmix-win-resize-handle vmix-win-resize-handle--w"
              onPointerDown={beginResize('w')}
              onPointerMove={moveResize}
              onPointerUp={endResize}
              onPointerCancel={endResize}
            />
            <div
              className="vmix-win-resize-handle vmix-win-resize-handle--se"
              onPointerDown={beginResize('se')}
              onPointerMove={moveResize}
              onPointerUp={endResize}
              onPointerCancel={endResize}
            />
            <div
              className="vmix-win-resize-handle vmix-win-resize-handle--sw"
              onPointerDown={beginResize('sw')}
              onPointerMove={moveResize}
              onPointerUp={endResize}
              onPointerCancel={endResize}
            />
            <div
              className="vmix-win-resize-handle vmix-win-resize-handle--ne"
              onPointerDown={beginResize('ne')}
              onPointerMove={moveResize}
              onPointerUp={endResize}
              onPointerCancel={endResize}
            />
            <div
              className="vmix-win-resize-handle vmix-win-resize-handle--nw"
              onPointerDown={beginResize('nw')}
              onPointerMove={moveResize}
              onPointerUp={endResize}
              onPointerCancel={endResize}
            />
          </>
        )}
      </div>
    </div>
  )

  return typeof document !== 'undefined' ? createPortal(content, document.body) : content
}

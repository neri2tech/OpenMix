import React, { useEffect, useRef, useState } from 'react'
import { IconAlert, IconCheck, IconClose, IconHelp } from './icons/UntitledIcons'

export type NotificationType = 'success' | 'error' | 'warning' | 'info'

export interface AppNotification {
  id?: string
  type: NotificationType
  title: string
  message: string
  actionLabel?: string
  onAction?: () => void
  durationMs?: number
}

interface ToastItem extends AppNotification {
  id: string
  createdAt: number
  totalDurationMs: number
}

const NOTIFY_EVENT = 'openmix:notify'

/**
 * Dispatch a notification toast from anywhere in the application.
 */
export function notify(n: AppNotification): void {
  const defaultDuration =
    n.type === 'error' ? 8000 : n.type === 'warning' ? 6500 : 4500
  const detail: ToastItem = {
    ...n,
    id: n.id || `notif_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    createdAt: Date.now(),
    totalDurationMs: n.durationMs ?? defaultDuration
  }
  window.dispatchEvent(new CustomEvent(NOTIFY_EVENT, { detail }))
}

interface SingleToastProps {
  toast: ToastItem
  onDismiss: (id: string) => void
}

function SingleToast({ toast, onDismiss }: SingleToastProps): React.JSX.Element {
  const [isHovered, setIsHovered] = useState(false)
  const [remainingMs, setRemainingMs] = useState(toast.totalDurationMs)
  const lastTickRef = useRef<number>(Date.now())

  useEffect(() => {
    lastTickRef.current = Date.now()
    const interval = setInterval(() => {
      if (isHovered) {
        lastTickRef.current = Date.now()
        return
      }
      const now = Date.now()
      const delta = now - lastTickRef.current
      lastTickRef.current = now

      setRemainingMs((prev) => {
        const next = prev - delta
        if (next <= 0) {
          clearInterval(interval)
          onDismiss(toast.id)
          return 0
        }
        return next
      })
    }, 50)

    return () => clearInterval(interval)
  }, [isHovered, onDismiss, toast.id])

  const progressPercent = Math.max(0, Math.min(100, (remainingMs / toast.totalDurationMs) * 100))

  return (
    <div
      className={`vmix-toast vmix-toast--${toast.type}`}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      role="alert"
    >
      <div className="vmix-toast__icon">
        {toast.type === 'success' && <IconCheck size={14} />}
        {toast.type === 'error' && <IconClose size={13} />}
        {toast.type === 'warning' && <IconAlert size={14} />}
        {toast.type === 'info' && <IconHelp size={14} />}
      </div>

      <div className="vmix-toast__content">
        <div className="vmix-toast__title">{toast.title}</div>
        <div className="vmix-toast__message">{toast.message}</div>
        {toast.actionLabel && toast.onAction && (
          <button
            type="button"
            className="vmix-toast__action"
            onClick={() => {
              toast.onAction?.()
              onDismiss(toast.id)
            }}
          >
            {toast.actionLabel}
          </button>
        )}
      </div>

      <button
        type="button"
        className="vmix-toast__close"
        onClick={() => onDismiss(toast.id)}
        title="Dismiss notification"
        aria-label="Dismiss"
      >
        <IconClose size={12} />
      </button>

      {/* Animated countdown progress bar */}
      <div className="vmix-toast__progress-track">
        <div
          className="vmix-toast__progress-fill"
          style={{ width: `${progressPercent}%` }}
        />
      </div>
    </div>
  )
}

export function VMixNotificationContainer(): React.JSX.Element | null {
  const [toasts, setToasts] = useState<ToastItem[]>([])

  useEffect(() => {
    const handleNotify = (e: Event): void => {
      const customEvent = e as CustomEvent<ToastItem>
      if (!customEvent.detail) return
      const item = customEvent.detail

      setToasts((prev) => {
        // Prevent duplicate spam: if an identical title and message was posted in the last 2.5s, update duration only
        const existingIdx = prev.findIndex(
          (t) => t.title === item.title && t.message === item.message && Date.now() - t.createdAt < 2500
        )
        if (existingIdx >= 0) {
          const updated = [...prev]
          updated[existingIdx] = { ...item, id: prev[existingIdx].id }
          return updated
        }
        return [item, ...prev].slice(0, 5) // Keep up to 5 recent toasts
      })
    }

    window.addEventListener(NOTIFY_EVENT, handleNotify)
    return () => window.removeEventListener(NOTIFY_EVENT, handleNotify)
  }, [])

  const handleDismiss = (id: string): void => {
    setToasts((prev) => prev.filter((t) => t.id !== id))
  }

  if (toasts.length === 0) return null

  return (
    <div className="vmix-toast-container" aria-live="polite">
      {toasts.map((toast) => (
        <SingleToast key={toast.id} toast={toast} onDismiss={handleDismiss} />
      ))}
    </div>
  )
}

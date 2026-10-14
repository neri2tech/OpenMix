import React, { useEffect, useState } from 'react'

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
}

const NOTIFY_EVENT = 'openmix:notify'

/**
 * Dispatch a notification toast from anywhere in the application.
 */
export function notify(n: AppNotification): void {
  const detail: ToastItem = {
    ...n,
    id: n.id || `notif_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    createdAt: Date.now()
  }
  window.dispatchEvent(new CustomEvent(NOTIFY_EVENT, { detail }))
}

export function VMixNotificationContainer(): React.JSX.Element | null {
  const [toasts, setToasts] = useState<ToastItem[]>([])

  useEffect(() => {
    const handleNotify = (e: Event): void => {
      const customEvent = e as CustomEvent<ToastItem>
      if (!customEvent.detail) return
      const item = customEvent.detail
      setToasts((prev) => [item, ...prev].slice(0, 5)) // Keep up to 5 recent toasts

      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== item.id))
      }, item.durationMs ?? (item.type === 'error' || item.type === 'warning' ? 8000 : 5500))
    }

    window.addEventListener(NOTIFY_EVENT, handleNotify)
    return () => window.removeEventListener(NOTIFY_EVENT, handleNotify)
  }, [])

  if (toasts.length === 0) return null

  return (
    <div className="vmix-toast-container" aria-live="polite">
      {toasts.map((toast) => {
        const typeClass = `vmix-toast--${toast.type}`
        return (
          <div key={toast.id} className={`vmix-toast ${typeClass}`}>
            <div className="vmix-toast__icon">
              {toast.type === 'success' && '✓'}
              {toast.type === 'error' && '✕'}
              {toast.type === 'warning' && '⚠'}
              {toast.type === 'info' && 'ℹ'}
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
                    setToasts((prev) => prev.filter((t) => t.id !== toast.id))
                  }}
                >
                  {toast.actionLabel}
                </button>
              )}
            </div>
            <button
              type="button"
              className="vmix-toast__close"
              onClick={() => setToasts((prev) => prev.filter((t) => t.id !== toast.id))}
              title="Dismiss notification"
            >
              ×
            </button>
          </div>
        )
      })}
    </div>
  )
}

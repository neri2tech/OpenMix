import { useEffect, type ReactNode, type ComponentType } from 'react'
import { IconClose } from '../icons/UntitledIcons'

export interface ModalProps {
  isOpen: boolean
  onClose: () => void
  title: string
  subtitle?: string
  icon?: ReactNode | ComponentType<{ size?: number; className?: string }>
  children: ReactNode
  footer?: ReactNode
  maxWidth?: string | number
  className?: string
}

export function Modal({
  isOpen,
  onClose,
  title,
  subtitle,
  icon: Icon,
  children,
  footer,
  maxWidth = 640,
  className = ''
}: ModalProps) {
  useEffect(() => {
    if (!isOpen) return
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [isOpen, onClose])

  if (!isOpen) return null

  const renderIcon = () => {
    if (!Icon) return null
    if (typeof Icon === 'function') {
      const IconComponent = Icon as React.ComponentType<{ size?: number; className?: string }>
      return <IconComponent size={20} className="uui-modal__header-icon" />
    }
    return <span className="uui-modal__header-icon">{Icon}</span>
  }

  return (
    <div className="uui-modal-backdrop" onClick={onClose}>
      <div
        className={`uui-modal ${className}`}
        style={{ maxWidth: typeof maxWidth === 'number' ? `${maxWidth}px` : maxWidth }}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
      >
        <div className="uui-modal__header">
          <div className="uui-modal__title-group">
            {renderIcon()}
            <div>
              <h2 className="uui-modal__title">{title}</h2>
              {subtitle && <p className="uui-modal__subtitle">{subtitle}</p>}
            </div>
          </div>
          <button
            type="button"
            className="uui-modal__close-btn"
            onClick={onClose}
            aria-label="Close modal"
          >
            <IconClose size={16} />
          </button>
        </div>

        <div className="uui-modal__body">{children}</div>

        {footer && <div className="uui-modal__footer">{footer}</div>}
      </div>
    </div>
  )
}

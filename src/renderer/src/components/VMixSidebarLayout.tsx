/**
 * Sidebar layout used by the vMix-style popup dialogs.
 *
 *   ┌─────────┬──────────────────────────────────────────┐
 *   │ Sidebar │ Header bar (active section name + actions) │
 *   │  (nav)  ├──────────────────────────────────────────┤
 *   │         │ Preview / canvas (at the top, no scroll) │
 *   │         ├──────────────────────────────────────────┤
 *   │         │ Controls (flows naturally below)         │
 *   ├─────────┴──────────────────────────────────────────┤
 *   │ Footer (OK / Cancel / etc.)                       │
 *   └────────────────────────────────────────────────────┘
 *
 * Active sidebar item is highlighted in the app's green accent so the visual
 * matches the screenshots the operator sent (vMix-style bright green tab).
 */

import type { ReactNode } from 'react'
import { IconClose } from './icons/UntitledIcons'

export interface SidebarItem<K extends string> {
  id: K
  label: string
  description?: string
  /** Optional badge (e.g. count of items in that section). */
  badge?: ReactNode
  /** Disabled item is greyed out and unclickable. */
  disabled?: boolean
}

export interface VMixSidebarLayoutProps<K extends string> {
  title: string
  /** Title-bar icon, rendered before the title text. */
  icon?: ReactNode
  items: SidebarItem<K>[]
  activeId: K
  onSelect: (id: K) => void
  /** Renders at the very top of the content panel — under the title bar,
   *  above the preview. Useful for an input/title header. */
  header?: ReactNode
  /** Preview area — sits between the header and the controls. Should be a
   *  non-scrolling block. */
  preview?: ReactNode
  /** Form / controls — rendered after the preview. */
  children: ReactNode
  /** Footer buttons. */
  footer?: ReactNode
  onClose: () => void
}

export function VMixSidebarLayout<K extends string>({
  title,
  icon,
  items,
  activeId,
  onSelect,
  header,
  preview,
  children,
  footer,
  onClose
}: VMixSidebarLayoutProps<K>): React.JSX.Element {
  return (
    <div className="vmix-modal-backdrop" onClick={onClose}>
      <div
        className="vmix-modal-window vmix-modal-window--sidebar"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Title bar */}
        <div className="vmix-modal-titlebar">
          <span className="vmix-modal-title">
            {icon}
            {title}
          </span>
          <button className="vmix-modal-close-x" onClick={onClose} aria-label="Close">
            <IconClose size={14} />
          </button>
        </div>

        <div className="vmix-sidebar-layout">
          {/* ---- Sidebar ---- */}
          <nav className="vmix-sidebar-layout__sidebar">
            <ul className="vmix-sidebar-layout__nav">
              {items.map((item) => {
                const isActive = item.id === activeId
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      className={`vmix-sidebar-layout__nav-item ${
                        isActive ? 'is-active' : ''
                      } ${item.disabled ? 'is-disabled' : ''}`}
                      onClick={() => !item.disabled && onSelect(item.id)}
                      disabled={item.disabled}
                      title={item.description ?? item.label}
                    >
                      <span className="vmix-sidebar-layout__nav-label">{item.label}</span>
                      {item.badge !== undefined && (
                        <span className="vmix-sidebar-layout__nav-badge">{item.badge}</span>
                      )}
                    </button>
                  </li>
                )
              })}
            </ul>
          </nav>

          {/* ---- Content panel ---- */}
          <div className="vmix-sidebar-layout__content">
            {header}
            {preview && (
              <div className="vmix-sidebar-layout__preview">{preview}</div>
            )}
            <div className="vmix-sidebar-layout__body">{children}</div>
          </div>
        </div>

        {footer && <div className="vmix-modal-footer">{footer}</div>}
      </div>
    </div>
  )
}
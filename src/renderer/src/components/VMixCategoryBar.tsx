import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { CustomCategoryDef } from '@shared/types'
import { resolveCategories } from '@shared/categories'
import { createId } from '@shared/id'
import { IconSearch, IconSliders, IconPlus } from './icons/UntitledIcons'

export interface CategoryDef {
  id: string
  label: string
  color: string
}

interface ContextMenuState {
  x: number
  y: number
  catId: string
}

export function VMixCategoryBar({
  activeCategory,
  onSelectCategory,
  searchQuery,
  onSearchChange,
  audioMixerOpen,
  onToggleAudioMixer,
  customCategories,
  onOpenCategoryManager,
  onEditCategory,
  dispatch
}: {
  activeCategory: string
  onSelectCategory: (id: string) => void
  searchQuery: string
  onSearchChange: (query: string) => void
  audioMixerOpen: boolean
  onToggleAudioMixer: () => void
  customCategories?: CustomCategoryDef[]
  onOpenCategoryManager: () => void
  onEditCategory?: (id: string) => void
  dispatch?: React.Dispatch<import('../state/reducer').Action>
}): React.JSX.Element {
  const [showSearch, setShowSearch] = useState(false)
  const [hoverTabId, setHoverTabId] = useState<string | null>(null)
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null)
  const [renamingCatId, setRenamingCatId] = useState<string | null>(null)
  const [renameValue, setRenameValue] = useState('')

  const tabsRef = useRef<HTMLDivElement | null>(null)
  const menuRef = useRef<HTMLDivElement | null>(null)
  const [scroll, setScroll] = useState({ atLeft: true, atRight: false })

  // All categories are editable and renamable!
  const allTabs = resolveCategories(customCategories)

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent): void => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setContextMenu(null)
      }
    }
    if (contextMenu) {
      window.addEventListener('mousedown', handleClickOutside)
    }
    return () => window.removeEventListener('mousedown', handleClickOutside)
  }, [contextMenu])

  useEffect(() => {
    const el = tabsRef.current
    if (!el) return
    const update = (): void => {
      const max = el.scrollWidth - el.clientWidth
      setScroll({
        atLeft: el.scrollLeft <= 1,
        atRight: el.scrollLeft >= max - 1
      })
    }
    update()
    el.addEventListener('scroll', update, { passive: true })
    const ro = new ResizeObserver(update)
    ro.observe(el)
    window.addEventListener('resize', update)
    return () => {
      el.removeEventListener('scroll', update)
      ro.disconnect()
      window.removeEventListener('resize', update)
    }
  }, [allTabs.length])

  const scrollByTab = (direction: -1 | 1): void => {
    const el = tabsRef.current
    if (!el) return
    const step = Math.max(60, Math.floor(el.clientWidth * 0.85))
    el.scrollBy({ left: direction * step, behavior: 'smooth' })
  }

  const scrollToStart = (): void => {
    tabsRef.current?.scrollTo({ left: 0, behavior: 'smooth' })
  }
  const scrollToEnd = (): void => {
    const el = tabsRef.current
    if (!el) return
    el.scrollTo({ left: el.scrollWidth - el.clientWidth, behavior: 'smooth' })
  }

  const handleTabContextMenu = (e: React.MouseEvent, catId: string): void => {
    e.preventDefault()
    e.stopPropagation()
    setContextMenu({
      x: Math.min(e.clientX, window.innerWidth - 180),
      y: Math.min(e.clientY, window.innerHeight - 240),
      catId
    })
  }

  const handleMoveTab = (catId: string, direction: -1 | 1): void => {
    if (!dispatch) return
    const index = allTabs.findIndex((c) => c.id === catId)
    if (index === -1) return
    const targetIndex = index + direction
    if (targetIndex < 0 || targetIndex >= allTabs.length) return
    const reordered = [...allTabs]
    const [moved] = reordered.splice(index, 1)
    if (!moved) return
    reordered.splice(targetIndex, 0, moved)
    dispatch({ type: 'category/reorder', orderedIds: reordered.map((c) => c.id) })
  }

  const handleDuplicateTab = (catId: string): void => {
    if (!dispatch) return
    const source = allTabs.find((c) => c.id === catId)
    if (!source) return
    const clone: CustomCategoryDef = {
      ...source,
      id: createId('cat'),
      label: `${source.label} (Copy)`
    }
    dispatch({ type: 'category/add', category: clone })
  }

  const handleDeleteTab = (catId: string): void => {
    if (!dispatch) return
    dispatch({ type: 'category/remove', categoryId: catId })
    if (activeCategory === catId) {
      const remaining = allTabs.filter((c) => c.id !== catId)
      if (remaining.length > 0) {
        onSelectCategory(remaining[0]!.id)
      }
    }
  }

  const startQuickRename = (catId: string): void => {
    const current = allTabs.find((c) => c.id === catId)
    if (!current) return
    setRenameValue(current.label)
    setRenamingCatId(catId)
    setContextMenu(null)
  }

  const submitQuickRename = (): void => {
    if (renamingCatId && renameValue.trim() && dispatch) {
      dispatch({
        type: 'category/update',
        categoryId: renamingCatId,
        patch: { label: renameValue.trim() }
      })
    }
    setRenamingCatId(null)
  }

  return (
    <div className="vmix-category-bar">
      {/* Left arrow */}
      <button
        type="button"
        className="vmix-category-arrow"
        onClick={() => scrollByTab(-1)}
        onDoubleClick={scrollToStart}
        disabled={scroll.atLeft}
        title="Scroll categories left (or double-click for start)"
        aria-label="Scroll categories left"
      >
        ‹
      </button>

      <div className="vmix-category-tabs" ref={tabsRef}>
        {allTabs.map((cat) => {
          const isActive = activeCategory === cat.id
          const isRenaming = renamingCatId === cat.id
          const title = cat.description
            ? `${cat.label} — ${cat.description} (Double-click or right-click to edit)`
            : `${cat.label} (Double-click or right-click to edit/rename)`

          if (isRenaming) {
            return (
              <div key={cat.id} className="vmix-category-tab is-renaming" style={{ background: cat.color }}>
                <input
                  type="text"
                  className="vmix-category-tab__rename-input"
                  value={renameValue}
                  autoFocus
                  maxLength={28}
                  onChange={(e) => setRenameValue(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') submitQuickRename()
                    if (e.key === 'Escape') setRenamingCatId(null)
                  }}
                  onBlur={submitQuickRename}
                />
              </div>
            )
          }

          return (
            <button
              key={cat.id}
              className={`vmix-category-tab ${isActive ? 'is-active' : ''}`}
              style={{
                background: `linear-gradient(180deg, ${cat.color} 0%, ${shade(cat.color, -22)} 100%)`,
                borderColor: isActive ? '#ffffff' : shade(cat.color, -10),
                boxShadow: isActive
                  ? `0 0 0 1px rgba(255,255,255,0.25), 0 1px 6px ${cat.color}55`
                  : hoverTabId === cat.id
                    ? `0 1px 4px ${cat.color}66`
                    : undefined,
                color: pickTextColor(cat.color)
              }}
              onMouseEnter={() => setHoverTabId(cat.id)}
              onMouseLeave={() => setHoverTabId(null)}
              onClick={() => onSelectCategory(cat.id)}
              onDoubleClick={(e) => {
                e.preventDefault()
                onEditCategory?.(cat.id)
              }}
              onContextMenu={(e) => handleTabContextMenu(e, cat.id)}
              title={title}
            >
              <span className="vmix-category-tab__dot" style={{ background: pickTextColor(cat.color), opacity: 0.75 }} />
              <span className="vmix-category-tab__text">{cat.label}</span>
            </button>
          )
        })}

        {/* "+" affordance to add category */}
        <button
          type="button"
          className="vmix-category-add"
          onClick={onOpenCategoryManager}
          title="Add / edit categories (Double-click any category to edit)"
        >
          <IconPlus size={11} />
        </button>

        {/* Search */}
        <div className="vmix-category-search">
          <button
            className={`vmix-search-btn ${showSearch ? 'is-active' : ''}`}
            onClick={() => setShowSearch((v) => !v)}
            title="Search inputs"
          >
            <IconSearch size={12} />
          </button>
          {showSearch && (
            <input
              type="text"
              className="vmix-search-input"
              placeholder="Search..."
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              autoFocus
            />
          )}
        </div>
      </div>

      <button
        type="button"
        className="vmix-category-arrow"
        onClick={() => scrollByTab(1)}
        onDoubleClick={scrollToEnd}
        disabled={scroll.atRight}
        title="Scroll categories right (or double-click for end)"
        aria-label="Scroll categories right"
      >
        ›
      </button>

      <div className="vmix-category-actions">
        <button
          className={`vmix-audio-mixer-btn ${audioMixerOpen ? 'is-active' : ''}`}
          onClick={onToggleAudioMixer}
          title="Toggle Audio Mixer Dock"
        >
          <IconSliders size={13} style={{ marginRight: 5 }} />
          <span className="vmix-audio-text">Audio Mixer</span>
        </button>
      </div>

      {/* Right-click Context Menu */}
      {contextMenu && typeof document !== 'undefined' && createPortal(
        <div
          style={{ position: 'fixed', inset: 0, zIndex: 99998 }}
          onClick={(e) => { e.stopPropagation(); setContextMenu(null) }}
          onContextMenu={(e) => { e.preventDefault(); e.stopPropagation(); setContextMenu(null) }}
        >
          <div
            ref={menuRef}
            className="vmix-category-context-menu"
            style={{
              position: 'fixed',
              top: Math.min(contextMenu.y, window.innerHeight - 250),
              left: Math.min(contextMenu.x, window.innerWidth - 190),
              zIndex: 99999
            }}
            onClick={(e) => e.stopPropagation()}
          >
            {(() => {
              const currentCat = allTabs.find((c) => c.id === contextMenu.catId)
              const catIdx = allTabs.findIndex((c) => c.id === contextMenu.catId)
              if (!currentCat) return null
              return (
                <>
                  <div className="vmix-context-menu-header">
                    <span
                      className="vmix-context-menu-swatch"
                      style={{ background: currentCat.color }}
                    />
                    <strong>{currentCat.label}</strong>
                  </div>
                  <button
                    type="button"
                    className="vmix-context-menu-item"
                    onClick={() => {
                      setContextMenu(null)
                      onEditCategory?.(currentCat.id)
                    }}
                  >
                    Edit / Rename Category...
                  </button>
                  <button
                    type="button"
                    className="vmix-context-menu-item"
                    onClick={() => startQuickRename(currentCat.id)}
                  >
                    Quick Rename...
                  </button>
                  <button
                    type="button"
                    className="vmix-context-menu-item"
                    disabled={catIdx <= 0}
                    onClick={() => {
                      setContextMenu(null)
                      handleMoveTab(currentCat.id, -1)
                    }}
                  >
                    Move Tab Left ‹
                  </button>
                  <button
                    type="button"
                    className="vmix-context-menu-item"
                    disabled={catIdx >= allTabs.length - 1}
                    onClick={() => {
                      setContextMenu(null)
                      handleMoveTab(currentCat.id, 1)
                    }}
                  >
                    Move Tab Right ›
                  </button>
                  <button
                    type="button"
                    className="vmix-context-menu-item"
                    onClick={() => {
                      setContextMenu(null)
                      handleDuplicateTab(currentCat.id)
                    }}
                  >
                    Duplicate Category
                  </button>
                  <button
                    type="button"
                    className="vmix-context-menu-item vmix-context-menu-item--danger"
                    onClick={() => {
                      setContextMenu(null)
                      handleDeleteTab(currentCat.id)
                    }}
                  >
                    Delete Category
                  </button>
                  <div className="vmix-context-menu-divider" />
                  <button
                    type="button"
                    className="vmix-context-menu-item"
                    onClick={() => {
                      setContextMenu(null)
                      onOpenCategoryManager()
                    }}
                  >
                    Manage All Categories...
                  </button>
                </>
              )
            })()}
          </div>
        </div>,
        document.body
      )}
    </div>
  )
}

/* ------------------------------------------------------------------ helpers */

function shade(hex: string, amount: number): string {
  const m = /^#?([0-9a-fA-F]{6})$/.exec(hex.trim())
  if (!m) return hex
  const num = parseInt(m[1]!, 16)
  const r = (num >> 16) & 0xff
  const g = (num >> 8) & 0xff
  const b = num & 0xff
  const adjust = (c: number): number => {
    const pct = amount / 100
    if (pct >= 0) return Math.round(c + (255 - c) * pct)
    return Math.round(c * (1 + pct))
  }
  const toHex = (c: number): string => c.toString(16).padStart(2, '0')
  return `#${toHex(adjust(r))}${toHex(adjust(g))}${toHex(adjust(b))}`
}

function pickTextColor(hex: string): string {
  const m = /^#?([0-9a-fA-F]{6})$/.exec(hex.trim())
  if (!m) return '#ffffff'
  const num = parseInt(m[1]!, 16)
  const r = (num >> 16) & 0xff
  const g = (num >> 8) & 0xff
  const b = num & 0xff
  const srgb = [r, g, b].map((c) => {
    const v = c / 255
    return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)
  })
  const luminance = 0.2126 * srgb[0]! + 0.7152 * srgb[1]! + 0.0722 * srgb[2]!
  return luminance > 0.55 ? '#0f172a' : '#ffffff'
}
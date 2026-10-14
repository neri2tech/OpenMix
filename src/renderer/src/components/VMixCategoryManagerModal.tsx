/**
 * Modal for managing all input categories (both built-in and user-created).
 * ALL categories can be edited, renamed, recolored, reordered, duplicated,
 * deleted, and new categories can be added without limit.
 */

import { useEffect, useMemo, useState } from 'react'
import type {
  CategoryKindFilter,
  CustomCategoryDef,
  ProjectState
} from '@shared/types'
import {
  CATEGORY_KIND_OPTIONS,
  CATEGORY_PALETTE,
  DEFAULT_CATEGORIES,
  matchesCategory,
  resolveCategories
} from '@shared/categories'
import { createId } from '@shared/id'
import {
  IconClose,
  IconFolder,
  IconPlus,
  IconCheck
} from './icons/UntitledIcons'
import { DraggableModalWindow } from './DraggableModalWindow'
import { PanelDivider } from './PanelDivider'

interface DraftCategory {
  id: string
  label: string
  color: string
  kindFilter: CategoryKindFilter
  namePattern: string
  description: string
  builtinType?: CustomCategoryDef['builtinType']
}

function blankDraft(): DraftCategory {
  return {
    id: createId('cat'),
    label: '',
    color: CATEGORY_PALETTE[Math.floor(Math.random() * (CATEGORY_PALETTE.length - 2))]!,
    kindFilter: '',
    namePattern: '',
    description: ''
  }
}

function fromDef(def: CustomCategoryDef): DraftCategory {
  return {
    id: def.id,
    label: def.label,
    color: def.color,
    kindFilter: def.kindFilter ?? '',
    namePattern: def.namePattern ?? '',
    description: def.description ?? '',
    builtinType: def.builtinType
  }
}

function toDef(draft: DraftCategory): CustomCategoryDef {
  const out: CustomCategoryDef = {
    id: draft.id,
    label: draft.label.trim(),
    color: draft.color
  }
  if (draft.kindFilter) out.kindFilter = draft.kindFilter
  if (draft.namePattern.trim()) out.namePattern = draft.namePattern.trim()
  if (draft.description.trim()) out.description = draft.description.trim()
  if (draft.builtinType) out.builtinType = draft.builtinType
  return out
}

export interface VMixCategoryManagerModalProps {
  state: ProjectState
  dispatch: React.Dispatch<import('../state/reducer').Action>
  onClose: () => void
  initialSelectedId?: string | null
}

export function VMixCategoryManagerModal({
  state,
  dispatch,
  onClose,
  initialSelectedId
}: VMixCategoryManagerModalProps): React.JSX.Element {
  // Always resolve the full set of categories so default ones are editable too
  const existing = resolveCategories(state.customCategories)
  const [draft, setDraft] = useState<DraftCategory | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [savedFlash, setSavedFlash] = useState<string | null>(null)
  const [listWidth, setListWidth] = useState<number>(() => {
    if (typeof localStorage !== 'undefined') {
      const saved = localStorage.getItem('openmix_panel_cat_manager_list_width')
      if (saved) {
        const val = parseInt(saved, 10)
        if (!isNaN(val) && val >= 180 && val <= 450) return val
      }
    }
    return 260
  })

  useEffect(() => {
    if (initialSelectedId) {
      const found = existing.find((c) => c.id === initialSelectedId)
      if (found) {
        setDraft(fromDef(found))
        return
      }
    }
    // If no initial selection, pick first category if available or start a new one
    if (!draft) {
      if (existing.length > 0) {
        setDraft(fromDef(existing[0]!))
      } else {
        setDraft(blankDraft())
      }
    }
  }, [initialSelectedId])

  const isEditingExisting = useMemo(() => {
    return Boolean(draft && existing.some((c) => c.id === draft.id))
  }, [draft, existing])

  // Real-time calculation of inputs that will match this draft
  const previewCount = useMemo(() => {
    if (!draft) return 0
    const def = toDef(draft)
    return state.inputs.filter((input) => matchesCategory(def, input)).length
  }, [draft, state.inputs])

  const handleSave = (): void => {
    if (!draft) return
    const label = draft.label.trim()
    if (!label) {
      setError('Please provide a category name / label.')
      return
    }
    if (!/^#[0-9a-fA-F]{6}$/.test(draft.color)) {
      setError('Color must be a valid 6-digit hex code like #3b82f6.')
      return
    }
    setError(null)
    const def = toDef(draft)
    const isUpdate = existing.some((c) => c.id === def.id)
    if (isUpdate) {
      dispatch({ type: 'category/update', categoryId: def.id, patch: def })
      setSavedFlash(`Saved "${label}"`)
    } else {
      dispatch({ type: 'category/add', category: def })
      setSavedFlash(`Added "${label}"`)
    }
    window.setTimeout(() => setSavedFlash(null), 1500)
  }

  const handleDelete = (id: string, label: string): void => {
    dispatch({ type: 'category/remove', categoryId: id })
    if (draft?.id === id) {
      const remaining = existing.filter((c) => c.id !== id)
      setDraft(remaining.length > 0 ? fromDef(remaining[0]!) : blankDraft())
    }
    setSavedFlash(`Deleted "${label}"`)
    window.setTimeout(() => setSavedFlash(null), 1500)
  }

  const handleDuplicate = (def: CustomCategoryDef): void => {
    const clone: CustomCategoryDef = {
      ...def,
      id: createId('cat'),
      label: `${def.label} (Copy)`
    }
    dispatch({ type: 'category/add', category: clone })
    setDraft(fromDef(clone))
    setSavedFlash(`Duplicated "${def.label}"`)
    window.setTimeout(() => setSavedFlash(null), 1500)
  }

  const handleMove = (index: number, direction: -1 | 1): void => {
    const targetIndex = index + direction
    if (targetIndex < 0 || targetIndex >= existing.length) return
    const reordered = [...existing]
    const [moved] = reordered.splice(index, 1)
    if (!moved) return
    reordered.splice(targetIndex, 0, moved)
    dispatch({ type: 'category/reorder', orderedIds: reordered.map((c) => c.id) })
  }

  const handleResetDefaults = (): void => {
    if (window.confirm('Reset all categories back to default categories? Any custom categories will be replaced with the 9 standard categories.')) {
      dispatch({ type: 'category/resetDefaults' })
      setDraft(fromDef(DEFAULT_CATEGORIES[0]!))
      setSavedFlash('Restored default categories')
      window.setTimeout(() => setSavedFlash(null), 1500)
    }
  }

  return (
    <DraggableModalWindow
      title="Manage Categories"
      titleIcon={<IconFolder size={12} style={{ marginRight: 6 }} />}
      storageKey="category_manager_modal"
      initialWidth={780}
      initialHeight={580}
      minWidth={580}
      minHeight={420}
      className="vmix-modal-window--categories"
      onClose={onClose}
      footer={
        <div className="vmix-modal-footer">
          <button className="vmix-dialog-btn vmix-dialog-btn--cancel" onClick={onClose}>
            Done
          </button>
          <button
            className="vmix-dialog-btn vmix-dialog-btn--ok"
            onClick={handleSave}
            disabled={!draft?.label.trim()}
          >
            <IconPlus size={11} style={{ marginRight: 4, verticalAlign: '-1px' }} />
            {isEditingExisting ? 'Save Changes' : 'Add Category'}
          </button>
        </div>
      }
    >
      <div className="vmix-category-manager">
        {/* Left: categories list (Resizable width) */}
        <div
          className="vmix-category-manager__list"
          style={{ width: `${listWidth}px`, flexShrink: 0 }}
        >
          <div className="vmix-category-manager__list-header">
            <span className="vmix-category-manager__list-title">
              ALL CATEGORIES ({existing.length})
            </span>
            <button
              type="button"
              className="vmix-category-manager__btn-new"
              onClick={() => {
                setDraft(blankDraft())
                setError(null)
              }}
              title="Add a new category"
            >
              <IconPlus size={10} style={{ marginRight: 3 }} /> New
            </button>
          </div>

          <div className="vmix-category-manager__items">
            {existing.map((def, idx) => {
              const isSelected = draft?.id === def.id
              const matchCount = state.inputs.filter((i) => matchesCategory(def, i)).length

              return (
                <div
                  key={def.id}
                  className={`vmix-category-manager__row ${isSelected ? 'is-selected' : ''}`}
                >
                  {/* Up / Down reorder arrows */}
                  <div className="vmix-category-manager__reorder-btns">
                    <button
                      type="button"
                      className="vmix-category-manager__arrow-btn"
                      disabled={idx === 0}
                      onClick={() => handleMove(idx, -1)}
                      title="Move up"
                    >
                      ▲
                    </button>
                    <button
                      type="button"
                      className="vmix-category-manager__arrow-btn"
                      disabled={idx === existing.length - 1}
                      onClick={() => handleMove(idx, 1)}
                      title="Move down"
                    >
                      ▼
                    </button>
                  </div>

                  {/* Category swatch button */}
                  <button
                    type="button"
                    className="vmix-category-manager__row-swatch"
                    style={{
                      background: def.color,
                      border: isSelected ? '2px solid #ffffff' : '1px solid rgba(255,255,255,0.2)'
                    }}
                    onClick={() => {
                      setDraft(fromDef(def))
                      setError(null)
                    }}
                    title={`Edit "${def.label}" (${matchCount} inputs)`}
                  >
                    <span className="vmix-category-manager__swatch-label">{def.label}</span>
                    <span className="vmix-category-manager__swatch-count">{matchCount}</span>
                  </button>

                  {/* Duplicate category */}
                  <button
                    type="button"
                    className="vmix-category-manager__row-action"
                    onClick={() => handleDuplicate(def)}
                    title={`Duplicate "${def.label}"`}
                  >
                    +
                  </button>

                  {/* Delete category */}
                  <button
                    type="button"
                    className="vmix-category-manager__row-delete"
                    onClick={() => handleDelete(def.id, def.label)}
                    title={`Delete "${def.label}"`}
                    aria-label={`Delete ${def.label}`}
                  >
                    <IconClose size={11} />
                  </button>
                </div>
              )
            })}
          </div>

          {/* Reset Defaults button */}
          <div className="vmix-category-manager__defaults-bar">
            <button
              type="button"
              className="vmix-category-manager__btn-reset"
              onClick={handleResetDefaults}
              title="Reset all categories to factory defaults"
            >
              Restore Default Categories
            </button>
          </div>
        </div>

        {/* Resizable Divider between Categories List and Editor Form */}
        <PanelDivider
          direction="vertical"
          title="Drag left or right to resize categories list (Double-click to reset)"
          onDelta={(dx) => {
            setListWidth((prev) => {
              const next = Math.min(450, Math.max(180, prev + dx))
              try {
                localStorage.setItem('openmix_panel_cat_manager_list_width', String(Math.round(next)))
              } catch {}
              return next
            })
          }}
          onReset={() => {
            setListWidth(260)
            try {
              localStorage.removeItem('openmix_panel_cat_manager_list_width')
            } catch {}
          }}
        />

        {/* Right: form */}
        <div className="vmix-category-manager__form">
          <div className="vmix-category-manager__form-header">
            <div className="vmix-category-manager__form-title">
              {isEditingExisting ? `EDIT CATEGORY: "${draft?.label || 'Untitled'}"` : 'CREATE NEW CATEGORY'}
            </div>
            {isEditingExisting && (
              <button
                type="button"
                className="vmix-category-manager__btn-inline-new"
                onClick={() => setDraft(blankDraft())}
              >
                + Create Another
              </button>
            )}
          </div>

          <label className="vmix-category-manager__label">Category Label / Name</label>
          <input
            type="text"
            className="vmix-category-manager__input"
            value={draft?.label ?? ''}
            maxLength={28}
            placeholder="e.g. STAGE CAMS, BIBLE SHOW, PRAYER, GRAPHICS"
            onChange={(e) =>
              setDraft((d) => (d ? { ...d, label: e.target.value } : d))
            }
            autoFocus
          />

          <label className="vmix-category-manager__label">Tab Color</label>
          <div className="vmix-category-manager__palette">
            {CATEGORY_PALETTE.map((c) => (
              <button
                key={c}
                type="button"
                className={`vmix-category-manager__swatch ${
                  draft?.color === c ? 'is-selected' : ''
                }`}
                style={{ background: c }}
                onClick={() => setDraft((d) => (d ? { ...d, color: c } : d))}
                title={c}
                aria-label={`Color ${c}`}
              />
            ))}
            <input
              type="color"
              className="vmix-category-manager__color-input"
              value={draft?.color ?? '#3b82f6'}
              onChange={(e) =>
                setDraft((d) => (d ? { ...d, color: e.target.value } : d))
              }
              title="Pick custom color"
            />
            <input
              type="text"
              className="vmix-category-manager__hex-input"
              value={draft?.color ?? ''}
              maxLength={7}
              placeholder="#3b82f6"
              onChange={(e) =>
                setDraft((d) => (d ? { ...d, color: e.target.value } : d))
              }
              title="Hex color code"
            />
          </div>

          <label className="vmix-category-manager__label">Kind / Type Filter</label>
          <select
            className="vmix-category-manager__select"
            value={draft?.kindFilter ?? ''}
            onChange={(e) =>
              setDraft((d) =>
                d
                  ? { ...d, kindFilter: e.target.value as CategoryKindFilter }
                  : d
              )
            }
          >
            {CATEGORY_KIND_OPTIONS.map((opt) => (
              <option key={opt.value || 'all'} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>

          <label className="vmix-category-manager__label">
            Name Contains <span className="vmix-category-manager__hint">(optional substring filter, case-insensitive)</span>
          </label>
          <input
            type="text"
            className="vmix-category-manager__input"
            value={draft?.namePattern ?? ''}
            maxLength={64}
            placeholder="e.g. cam, pastor, sermon, overlay, host"
            onChange={(e) =>
              setDraft((d) => (d ? { ...d, namePattern: e.target.value } : d))
            }
          />

          <label className="vmix-category-manager__label">
            Description <span className="vmix-category-manager__hint">(optional note shown in tooltip on hover)</span>
          </label>
          <input
            type="text"
            className="vmix-category-manager__input"
            value={draft?.description ?? ''}
            maxLength={80}
            placeholder="e.g. Live stage cameras and capture cards"
            onChange={(e) =>
              setDraft((d) => (d ? { ...d, description: e.target.value } : d))
            }
          />

          {/* Live Preview */}
          <label className="vmix-category-manager__label">Preview</label>
          <div className="vmix-category-manager__preview-row">
            <button
              type="button"
              className="vmix-category-tab vmix-category-tab--preview"
              style={{
                background: draft?.color ?? '#3b82f6',
                opacity: draft?.label.trim() ? 1 : 0.6
              }}
              disabled
            >
              <span className="vmix-category-tab__dot" style={{ background: '#fff', opacity: 0.8 }} />
              {draft?.label.trim() || 'Untitled'}
            </button>
            <span className="vmix-category-manager__preview-count">
              Will match <strong>{previewCount}</strong> input{previewCount === 1 ? '' : 's'} in current project
            </span>
          </div>

          {error && <div className="vmix-save-as-error">{error}</div>}
          {savedFlash && (
            <div className="vmix-save-as-success">
              <IconCheck size={11} style={{ marginRight: 4, verticalAlign: '-1px' }} />
              {savedFlash}
            </div>
          )}
        </div>
      </div>
    </DraggableModalWindow>
  )
}
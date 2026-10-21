/**
 * Inline template picker shown inside the input settings modal's
 * "Title Text & Data" section.
 *
 * Each tile is a live canvas preview so the operator can compare templates
 * visually. Clicking a tile applies it to the input and immediately closes
 * the picker; clicking "Browse all…" opens the full Title Designer modal
 * for fine-grained customisation.
 */

import { useMemo, useState } from 'react'
import type {
  ProjectState,
  TitleTemplate,
  TitleTemplateBindings,
  TitleTemplateCategory
} from '@shared/types'
import {
  PRESET_TITLE_TEMPLATES
} from '../media/titleTemplates'
import { TitleTemplatePreview } from './TitleTemplatePreview'
import { IconLayers } from './icons/UntitledIcons'

/**
 * Templates featured in the inline picker. The first row is the most-used
 * lower-third styles; the rest covers the other key categories. Operators
 * can reach the full library via "Browse all…".
 */
const QUICK_PICK_IDS = [
  'preset-lower-classic',
  'preset-lower-two-line',
  'preset-lower-bracket',
  'preset-lower-slideup',
  'preset-lower-fadein',
  'preset-lower-logo-name',
  'preset-ticker-full',
  'preset-ticker-text-only',
  'preset-corner-badge'
]

export interface VMixTitleTemplateQuickPickProps {
  state: ProjectState
  /** id of the template currently bound to the input (for highlighting). */
  currentTemplateId?: string
  /** Field bindings — the tiles preview with the same text/colors as the input. */
  bindings: TitleTemplateBindings
  onApply: (template: TitleTemplate) => void
  onOpenDesigner: () => void
}

export function VMixTitleTemplateQuickPick({
  state,
  currentTemplateId,
  bindings,
  onApply,
  onOpenDesigner
}: VMixTitleTemplateQuickPickProps): React.JSX.Element {
  const userTemplates = state.customTitleTemplates ?? []
  const [filter, setFilter] = useState<TitleTemplateCategory | 'all'>('all')

  /**
   * Merge user-saved + preset templates, then narrow by filter.
   *
   * "All" stays a curated shortlist — the goal is "see at a glance which
   * templates are worth trying". Picking a category instead shows every
   * template in it, so newer presets (and the Bible display layouts) are
   * reachable without scrolling a long unfiltered grid.
   */
  const allTemplates: TitleTemplate[] = useMemo(() => {
    const combined = [...userTemplates, ...PRESET_TITLE_TEMPLATES]
    return combined
  }, [userTemplates])

  const featured = useMemo(() => {
    // A specific category: show the whole category, presets + user saves.
    if (filter !== 'all') {
      return allTemplates.filter((t) => t.category === filter)
    }

    const out: TitleTemplate[] = []
    for (const id of QUICK_PICK_IDS) {
      const tpl = allTemplates.find((t) => t.id === id)
      if (tpl) out.push(tpl)
    }
    // Surface any user templates so operators see their own customisations.
    for (const tpl of allTemplates) {
      if (!tpl.isPreset && !out.some((t) => t.id === tpl.id)) out.push(tpl)
    }
    return out
  }, [allTemplates, filter])

  // `crisp` re-syncs the drawing buffer to the displayed pixel size on every
  // resize so the thumbnails stay sharp on HiDPI monitors. The thumbnails
  // fill their container width via CSS, with the canvas itself enforcing
  // a 16:9 aspect ratio that matches every preset in the library.

  return (
    <div className="vmix-template-quickpick-wrap">
      <div className="vmix-template-quickpick-toolbar">
        <span className="vmix-template-quickpick-toolbar__label">Quick apply:</span>
        <FilterChip label="All" active={filter === 'all'} onClick={() => setFilter('all')} />
        <FilterChip
          label="Lower Thirds"
          active={filter === 'lower-third'}
          onClick={() => setFilter('lower-third')}
        />
        <FilterChip label="Tickers" active={filter === 'ticker'} onClick={() => setFilter('ticker')} />
        <FilterChip label="Corners" active={filter === 'corner'} onClick={() => setFilter('corner')} />
        <FilterChip label="Bible" active={filter === 'bible'} onClick={() => setFilter('bible')} />
        <span style={{ flex: 1 }} />
        <button
          type="button"
          className="vmix-template-quickpick__more"
          onClick={onOpenDesigner}
          style={{ width: 'auto', padding: '4px 10px' }}
        >
          <IconLayers size={11} style={{ marginRight: 4, verticalAlign: '-1px' }} />
          Browse all…
        </button>
      </div>

      <div className="vmix-template-quickpick">
        {featured.map((tpl) => (
          <button
            key={tpl.id}
            type="button"
            className={`vmix-template-quickpick__tile ${
              tpl.id === currentTemplateId ? 'is-current' : ''
            }`}
            onClick={() => onApply(tpl)}
            title={tpl.description ?? tpl.name}
          >
            <TitleTemplatePreview template={tpl} bindings={bindings} crisp />
            <span className="vmix-template-quickpick__name">{tpl.name}</span>
            {!tpl.isPreset && (
              <span
                className="vmix-title-template-card__badge"
                style={{ alignSelf: 'flex-start' }}
              >
                Custom
              </span>
            )}
          </button>
        ))}
        {featured.length === 0 && (
          <div
            style={{
              gridColumn: '1 / -1',
              padding: 14,
              fontSize: 11,
              color: '#94a3b8',
              textAlign: 'center'
            }}
          >
            No templates in this category yet — open the full designer to
            build one.
          </div>
        )}
      </div>
    </div>
  )
}

function FilterChip({
  label,
  active,
  onClick
}: {
  label: string
  active: boolean
  onClick: () => void
}): React.JSX.Element {
  return (
    <button
      type="button"
      className={`vmix-title-designer__chip ${active ? 'is-active' : ''}`}
      onClick={onClick}
    >
      {label}
    </button>
  )
}
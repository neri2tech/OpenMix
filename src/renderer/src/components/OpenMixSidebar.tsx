import React, { useEffect, useState } from 'react'
import type { ProjectState } from '@shared/types'
import type { Action } from '../state/reducer'
import {
  getFavorites,
  removeFavorite,
  subscribeFavorites,
  type FavoriteItem
} from '../state/favorites'
import {
  IconCamera,
  IconVideo,
  IconVolumeMax,
  IconImage,
  IconMonitor,
  IconType,
  IconRadio,
  IconSignal,
  IconBook,
  IconHelp,
  IconSettings,
  IconPlus,
  IconClose,
  IconSliders,
  IconPlay
} from './icons/UntitledIcons'

export interface OpenMixSidebarProps {
  state: ProjectState
  dispatch: React.Dispatch<Action>
  width?: number
  visible?: boolean
  onToggleVisible?: () => void
  onOpenAddInput: (category?: string) => void
  onOpenInputSettings: (inputId: string) => void
  onOpenAudioMixer: () => void
  onOpenGraphics: () => void
  onOpenMedia: () => void
  onOpenPlaylists: () => void
  onOpenSettings: (tab?: string) => void
  onOpenHelp: () => void
}

function getCategoryIcon(catId: string, size = 18): React.JSX.Element {
  switch (catId) {
    case 'camera':
      return <IconCamera size={size} />
    case 'video':
      return <IconVideo size={size} />
    case 'audio':
    case 'audio-file':
      return <IconVolumeMax size={size} />
    case 'image':
    case 'photos':
      return <IconImage size={size} />
    case 'ndi-desktop':
    case 'screen':
      return <IconMonitor size={size} />
    case 'title':
    case 'titles':
      return <IconType size={size} />
    case 'scripture':
    case 'bible':
      return <IconBook size={size} />
    case 'stream':
      return <IconSignal size={size} />
    case 'call':
      return <IconRadio size={size} />
    case 'playlist':
      return <IconPlay size={size} />
    default:
      return <IconCamera size={size} />
  }
}

function getInputKindIcon(kind: string, size = 18): React.JSX.Element {
  switch (kind) {
    case 'camera':
      return <IconCamera size={size} />
    case 'file':
    case 'video':
      return <IconVideo size={size} />
    case 'audio':
      return <IconVolumeMax size={size} />
    case 'image':
    case 'photos':
      return <IconImage size={size} />
    case 'screen':
    case 'ndi':
      return <IconMonitor size={size} />
    case 'title':
      return <IconType size={size} />
    case 'colour':
      return <IconSliders size={size} />
    default:
      return <IconVideo size={size} />
  }
}

export function OpenMixSidebar({
  state,
  dispatch,
  width = 68,
  visible = true,
  onToggleVisible,
  onOpenAddInput,
  onOpenInputSettings,
  onOpenAudioMixer,
  onOpenGraphics,
  onOpenPlaylists,
  onOpenSettings,
  onOpenHelp
}: OpenMixSidebarProps): React.JSX.Element | null {
  const [favorites, setFavorites] = useState<FavoriteItem[]>(() => getFavorites())

  useEffect(() => {
    return subscribeFavorites((updated) => {
      setFavorites([...updated])
    })
  }, [])

  if (!visible) return null

  const isWide = width >= 120

  const handleFavoriteClick = (fav: FavoriteItem): void => {
    if (fav.type === 'input-type') {
      onOpenAddInput(fav.refId)
    } else if (fav.type === 'project-input') {
      const exists = state.inputs.find((i) => i.id === fav.refId)
      if (exists) {
        dispatch({ type: 'layer/sendToPreview', inputId: exists.id })
      } else {
        // If input no longer exists, offer to remove or open settings
        removeFavorite(fav.id)
      }
    } else if (fav.type === 'setting') {
      if (fav.refId === 'audio') onOpenAudioMixer()
      else if (fav.refId === 'graphics') onOpenGraphics()
      else if (fav.refId === 'playlists') onOpenPlaylists()
      else onOpenSettings(fav.refId)
    }
  }

  const pgmScene = state.scenes.find((s) => s.id === state.switcher.programSceneId)
  const pvwScene = state.scenes.find((s) => s.id === state.switcher.previewSceneId)

  return (
    <aside
      className={`om-vertical-sidebar ${isWide ? 'is-wide' : 'is-compact'}`}
      style={{ width: `${width}px`, flex: `0 0 ${width}px` }}
      aria-label="Customizable Favorites & Navigation"
    >
      {/* Top Header / Hide Toggle */}
      <div className="om-sidebar-header">
        <span className="om-sidebar-header-title">{isWide ? 'FAVORITES' : 'FAV'}</span>
        {onToggleVisible && (
          <button
            type="button"
            className="om-sidebar-toggle-btn"
            onClick={onToggleVisible}
            title="Hide Left Panel (Press to collapse)"
            aria-label="Hide Left Panel"
          >
            «
          </button>
        )}
      </div>

      {/* Customizable Favorites List */}
      <div className="om-sidebar-favorites-list">
        {favorites.length === 0 ? (
          <div className="om-sidebar-empty-hint">
            <span>Click ⭐ in Add Input to pin your favorite items here</span>
          </div>
        ) : (
          favorites.map((fav) => {
            let label = fav.title
            let icon: React.JSX.Element = <IconCamera size={18} />
            let isProgram = false
            let isPreview = false
            let badgeText = fav.badge

            if (fav.type === 'input-type') {
              icon = getCategoryIcon(fav.refId, isWide ? 16 : 18)
            } else if (fav.type === 'project-input') {
              const inp = state.inputs.find((i) => i.id === fav.refId)
              if (inp) {
                label = inp.name
                icon = getInputKindIcon(inp.kind, isWide ? 16 : 18)
                isProgram = Boolean(pgmScene?.layers.some((l) => l.inputId === inp.id && l.visible))
                isPreview = Boolean(pvwScene?.layers.some((l) => l.inputId === inp.id && l.visible))
                badgeText = inp.kind.toUpperCase()
              }
            } else if (fav.type === 'setting') {
              if (fav.refId === 'audio') icon = <IconVolumeMax size={isWide ? 16 : 18} />
              else if (fav.refId === 'graphics') icon = <IconType size={isWide ? 16 : 18} />
              else if (fav.refId === 'playlists') icon = <IconPlay size={isWide ? 16 : 18} />
              else icon = <IconSettings size={isWide ? 16 : 18} />
            }

            return (
              <div
                key={fav.id}
                className={`om-sidebar-fav-item ${isProgram ? 'is-program' : isPreview ? 'is-preview' : ''}`}
                title={
                  fav.type === 'project-input'
                    ? `${label} (Click: Send to Preview, Double-click: Settings)`
                    : fav.type === 'input-type'
                    ? `Open Add Input: ${label}`
                    : `Open ${label}`
                }
              >
                <button
                  type="button"
                  className="om-sidebar-fav-btn"
                  onClick={() => handleFavoriteClick(fav)}
                  onDoubleClick={() => {
                    if (fav.type === 'project-input') onOpenInputSettings(fav.refId)
                  }}
                >
                  <div className="om-sidebar-icon">
                    {icon}
                    {isProgram && <span className="om-tally-dot is-program" />}
                    {isPreview && !isProgram && <span className="om-tally-dot is-preview" />}
                  </div>
                  <span className="om-sidebar-label" title={label}>
                    {label}
                  </span>
                  {isWide && badgeText && <span className="om-sidebar-badge">{badgeText}</span>}
                </button>
                <button
                  type="button"
                  className="om-sidebar-remove-fav-btn"
                  onClick={(e) => {
                    e.stopPropagation()
                    removeFavorite(fav.id)
                  }}
                  title="Remove from favorites"
                  aria-label="Remove favorite"
                >
                  <IconClose size={10} />
                </button>
              </div>
            )
          })
        )}

        {/* Quick Add Favorite Shortcut */}
        <button
          type="button"
          className="om-sidebar-add-fav-action"
          onClick={() => onOpenAddInput()}
          title="Add Inputs / Add to Favorites (Click ⭐ to pin to sidebar)"
        >
          <div className="om-sidebar-icon">
            <IconPlus size={16} />
          </div>
          {isWide && <span className="om-sidebar-label">Add Inputs…</span>}
        </button>
      </div>

      {/* Fixed Bottom Section: ONLY HELP IS FIXED AS REQUESTED */}
      <div className="om-sidebar-bottom">
        <button
          type="button"
          className="om-sidebar-nav-btn om-sidebar-nav-btn--help"
          onClick={onOpenHelp}
          title="Keyboard Shortcuts & Broadcast Help (F1)"
        >
          <div className="om-sidebar-icon">
            <IconHelp size={18} />
          </div>
          <span className="om-sidebar-label">Help</span>
        </button>
      </div>
    </aside>
  )
}

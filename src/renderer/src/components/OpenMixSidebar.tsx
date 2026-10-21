import React from 'react'
import {
  IconSettings,
  IconHelp,
  IconVolumeMax,
  IconType,
  IconFolder,
  IconPlay,
  IconGrid
} from './icons/UntitledIcons'

export type SidebarNavId =
  | 'studio'
  | 'inputs'
  | 'audio'
  | 'graphics'
  | 'media'
  | 'playlists'
  | 'settings'
  | 'help'

export interface OpenMixSidebarProps {
  activeTab?: SidebarNavId
  onSelectTab: (tab: SidebarNavId) => void
  onOpenAddInput: () => void
  onOpenAudioMixer: () => void
  onOpenGraphics: () => void
  onOpenMedia: () => void
  onOpenPlaylists: () => void
  onOpenSettings: () => void
  onOpenHelp: () => void
}

export function OpenMixSidebar({
  activeTab = 'studio',
  onSelectTab,
  onOpenAddInput,
  onOpenAudioMixer,
  onOpenGraphics,
  onOpenMedia,
  onOpenPlaylists,
  onOpenSettings,
  onOpenHelp
}: OpenMixSidebarProps): React.JSX.Element {
  const handleClick = (id: SidebarNavId): void => {
    onSelectTab(id)
    if (id === 'inputs') onOpenAddInput()
    else if (id === 'audio') onOpenAudioMixer()
    else if (id === 'graphics') onOpenGraphics()
    else if (id === 'media') onOpenMedia()
    else if (id === 'playlists') onOpenPlaylists()
    else if (id === 'settings') onOpenSettings()
    else if (id === 'help') onOpenHelp()
  }

  return (
    <aside className="om-vertical-sidebar" aria-label="Main Navigation">
      <div className="om-sidebar-top">
        {/* Studio / Home Tab */}
        <button
          type="button"
          className={`om-sidebar-nav-btn ${activeTab === 'studio' ? 'is-active' : ''}`}
          onClick={() => handleClick('studio')}
          title="Studio Production View"
        >
          <div className="om-sidebar-icon">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
              <polyline points="9 22 9 12 15 12 15 22" />
            </svg>
          </div>
          <span className="om-sidebar-label">Studio</span>
        </button>

        {/* Inputs Tab */}
        <button
          type="button"
          className={`om-sidebar-nav-btn ${activeTab === 'inputs' ? 'is-active' : ''}`}
          onClick={() => handleClick('inputs')}
          title="Add and Manage Video & Audio Inputs"
        >
          <div className="om-sidebar-icon">
            <IconGrid size={18} />
          </div>
          <span className="om-sidebar-label">Inputs</span>
        </button>

        {/* Audio Tab */}
        <button
          type="button"
          className={`om-sidebar-nav-btn ${activeTab === 'audio' ? 'is-active' : ''}`}
          onClick={() => handleClick('audio')}
          title="Audio Mixer & DSP Matrix"
        >
          <div className="om-sidebar-icon">
            <IconVolumeMax size={18} />
          </div>
          <span className="om-sidebar-label">Audio</span>
        </button>

        {/* Graphics Tab */}
        <button
          type="button"
          className={`om-sidebar-nav-btn ${activeTab === 'graphics' ? 'is-active' : ''}`}
          onClick={() => handleClick('graphics')}
          title="Graphics, Animated Titles & Overlays"
        >
          <div className="om-sidebar-icon">
            <IconType size={18} />
          </div>
          <span className="om-sidebar-label">Graphics</span>
        </button>

        {/* Media Tab */}
        <button
          type="button"
          className={`om-sidebar-nav-btn ${activeTab === 'media' ? 'is-active' : ''}`}
          onClick={() => handleClick('media')}
          title="Local Media Clips & Assets"
        >
          <div className="om-sidebar-icon">
            <IconFolder size={18} />
          </div>
          <span className="om-sidebar-label">Media</span>
        </button>

        {/* Playlists Tab */}
        <button
          type="button"
          className={`om-sidebar-nav-btn ${activeTab === 'playlists' ? 'is-active' : ''}`}
          onClick={() => handleClick('playlists')}
          title="Automated Playlists & Rundown"
        >
          <div className="om-sidebar-icon">
            <IconPlay size={18} />
          </div>
          <span className="om-sidebar-label">Playlists</span>
        </button>

        {/* Settings Tab */}
        <button
          type="button"
          className={`om-sidebar-nav-btn ${activeTab === 'settings' ? 'is-active' : ''}`}
          onClick={() => handleClick('settings')}
          title="System & Output Settings"
        >
          <div className="om-sidebar-icon">
            <IconSettings size={18} />
          </div>
          <span className="om-sidebar-label">Settings</span>
        </button>
      </div>

      <div className="om-sidebar-bottom">
        {/* Help Button */}
        <button
          type="button"
          className={`om-sidebar-nav-btn ${activeTab === 'help' ? 'is-active' : ''}`}
          onClick={() => handleClick('help')}
          title="Keyboard Shortcuts & Broadcast Help"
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

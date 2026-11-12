import { useState, useEffect } from 'react'
import { defaultStreamChannels, type ProjectState } from '@shared/types'
import type { Action } from '../state/reducer'
import { IconSettings, IconClose } from './icons/UntitledIcons'
import {
  getRecordStartedAt,
  getStreamStartedAt,
  formatDuration,
  subscribeBroadcastTime
} from '../state/broadcastTime'

export interface VMixStreamRecordDockProps {
  state: ProjectState
  dispatch: React.Dispatch<Action>
  width?: number
  onClose?: () => void
  streamControls: {
    start: (channelId?: number) => Promise<void>
    stop: (channelId?: number) => Promise<void>
    isStreaming: boolean
    activeChannels: number[]
  } | null
  recordControls: {
    start: (overrideSettings?: Partial<import('@shared/types').RecordSettings>) => Promise<void>
    stop: () => Promise<void>
    isRecording: boolean
  } | null
  onOpenStreamingSettings: () => void
  onOpenRecordingSettings: () => void
  onToggleExternalOutput?: () => void
  isExternalActive?: boolean
}

export function VMixStreamRecordDock({
  state,
  dispatch,
  width = 236,
  onClose,
  streamControls,
  recordControls,
  onOpenStreamingSettings,
  onOpenRecordingSettings,
  onToggleExternalOutput,
  isExternalActive = false
}: VMixStreamRecordDockProps): React.JSX.Element {
  const isStreaming = Boolean(streamControls?.isStreaming)
  const isRecording = Boolean(recordControls?.isRecording)

  const [streamTimer, setStreamTimer] = useState('00:00:00')
  const [recordTimer, setRecordTimer] = useState('00:00:00')

  useEffect(() => {
    const update = (): void => {
      const sStart = getStreamStartedAt()
      const rStart = getRecordStartedAt()
      if (sStart) {
        setStreamTimer(formatDuration((Date.now() - sStart) / 1000))
      } else {
        setStreamTimer('00:00:00')
      }
      if (rStart) {
        setRecordTimer(formatDuration((Date.now() - rStart) / 1000))
      } else {
        setRecordTimer('00:00:00')
      }
    }
    update()
    const interval = setInterval(update, 500)
    const unsub = subscribeBroadcastTime(update)
    return () => {
      clearInterval(interval)
      unsub()
    }
  }, [])

  const streamChannels = state.streams ?? defaultStreamChannels(state.stream)

  const youtubeCh = streamChannels.find((c) => c.id === 1 || c.name.toLowerCase().includes('youtube')) || streamChannels[0]
  const facebookCh = streamChannels.find((c) => c.id === 2 || c.name.toLowerCase().includes('facebook')) || streamChannels[1]
  const customRtmpCh = streamChannels.find((c) => c.id === 3 || c.name.toLowerCase().includes('rtmp') || c.name.toLowerCase().includes('custom')) || streamChannels[2]

  const handleToggleChannel = (channelId: number, currentEnabled: boolean): void => {
    dispatch({ type: 'stream/channelSet', channelId, patch: { enabled: !currentEnabled } })
  }

  const handleToggleStreaming = (): void => {
    if (isStreaming) {
      void streamControls?.stop()
    } else {
      void streamControls?.start()
    }
  }

  const handleToggleRecording = (): void => {
    if (isRecording) {
      void recordControls?.stop()
    } else {
      void recordControls?.start()
    }
  }

  return (
    <aside
      className="om-stream-record-dock"
      style={{ width: `${width}px`, flex: `0 0 ${width}px` }}
      aria-label="Stream and Recording Production Control"
    >
      <div className="om-dock-header">
        <span className="om-dock-title">Stream & Record</span>
        <div style={{ display: 'flex', alignItems: 'center', gap: 2 }}>
          <button
            type="button"
            className="om-dock-gear-btn"
            onClick={onOpenRecordingSettings}
            title="Recording Setup"
            aria-label="Recording Settings"
          >
            <span style={{ fontSize: 9, fontWeight: 700, color: '#f87171' }}>REC</span>
          </button>
          <button
            type="button"
            className="om-dock-gear-btn"
            onClick={onOpenStreamingSettings}
            title="Streaming & Broadcast Settings"
            aria-label="Streaming Settings"
          >
            <IconSettings size={12} />
          </button>
          {onClose && (
            <button
              type="button"
              className="om-dock-gear-btn om-dock-close-btn"
              onClick={onClose}
              title="Hide Stream & Record Dock"
              aria-label="Hide Dock"
            >
              <IconClose size={12} />
            </button>
          )}
        </div>
      </div>

      {/* 3 Main Action Buttons */}
      <div className="om-dock-buttons">
        {/* Stream Action Button */}
        <button
          type="button"
          className={`om-dock-btn om-dock-btn--stream ${isStreaming ? 'is-live' : ''}`}
          onClick={handleToggleStreaming}
          title={isStreaming ? 'Click to Stop Streaming' : 'Click to Start Live Streaming'}
        >
          <span className="om-dock-btn-icon">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <path d="M4.93 4.93a10 10 0 0 0 0 14.14" />
              <path d="M7.76 7.76a6 6 0 0 0 0 8.48" />
              <circle cx="12" cy="12" r="2" fill="currentColor" />
              <path d="M16.24 7.76a6 6 0 0 1 0 8.48" />
              <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
            </svg>
          </span>
          <span className="om-dock-btn-text">
            {isStreaming ? `Stop Streaming (${streamTimer})` : 'Start Streaming'}
          </span>
        </button>

        {/* Record Action Button */}
        <button
          type="button"
          className={`om-dock-btn om-dock-btn--record ${isRecording ? 'is-recording' : ''}`}
          onClick={handleToggleRecording}
          title={isRecording ? 'Click to Stop Recording' : 'Click to Start Program Recording'}
        >
          <span className="om-dock-btn-icon">
            <span className="om-record-dot" />
          </span>
          <span className="om-dock-btn-text">
            {isRecording ? `Stop Recording (${recordTimer})` : 'Start Recording'}
          </span>
        </button>

        {/* Start Output / External Button */}
        <button
          type="button"
          className={`om-dock-btn om-dock-btn--output ${isExternalActive ? 'is-active' : ''}`}
          onClick={onToggleExternalOutput}
          title="Toggle External Screen / Fullscreen Output"
        >
          <span className="om-dock-btn-icon">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor">
              <polygon points="5 3 19 12 5 21 5 3" />
            </svg>
          </span>
          <span className="om-dock-btn-text">
            {isExternalActive ? 'Stop Output' : 'Start Output'}
          </span>
        </button>
      </div>

      {/* Output Destinations Section */}
      <div className="om-destinations-section">
        <div className="om-destinations-title">OUTPUT DESTINATIONS</div>

        <div className="om-destinations-list">
          {/* YouTube Destination */}
          <div
            className={`om-destination-row ${youtubeCh?.enabled ? 'is-enabled' : ''}`}
            onClick={onOpenStreamingSettings}
            title="Click to configure YouTube Stream"
          >
            <div className="om-dest-icon om-dest-icon--youtube">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor">
                <path d="M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z" />
              </svg>
            </div>
            <div className="om-dest-info">
              <span className="om-dest-name">YouTube</span>
              <span className="om-dest-status">
                {isStreaming && youtubeCh?.enabled ? (
                  <span style={{ color: '#22c55e', fontWeight: 600 }}>Streaming Live</span>
                ) : youtubeCh?.url ? (
                  'Ready'
                ) : (
                  'Not connected'
                )}
              </span>
            </div>
            <div
              className={`om-dest-switch ${youtubeCh?.enabled ? 'is-checked' : ''}`}
              onClick={(e) => {
                e.stopPropagation()
                if (youtubeCh) handleToggleChannel(youtubeCh.id, Boolean(youtubeCh.enabled))
              }}
              title="Toggle YouTube destination"
            >
              <div className="om-switch-handle" />
            </div>
          </div>

          {/* Facebook Destination */}
          <div
            className={`om-destination-row ${facebookCh?.enabled ? 'is-enabled' : ''}`}
            onClick={onOpenStreamingSettings}
            title="Click to configure Facebook Live"
          >
            <div className="om-dest-icon om-dest-icon--facebook">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor">
                <path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z" />
              </svg>
            </div>
            <div className="om-dest-info">
              <span className="om-dest-name">Facebook</span>
              <span className="om-dest-status">
                {isStreaming && facebookCh?.enabled ? (
                  <span style={{ color: '#22c55e', fontWeight: 600 }}>Streaming Live</span>
                ) : facebookCh?.url ? (
                  'Ready'
                ) : (
                  'Not connected'
                )}
              </span>
            </div>
            <div
              className={`om-dest-switch ${facebookCh?.enabled ? 'is-checked' : ''}`}
              onClick={(e) => {
                e.stopPropagation()
                if (facebookCh) handleToggleChannel(facebookCh.id, Boolean(facebookCh.enabled))
              }}
              title="Toggle Facebook destination"
            >
              <div className="om-switch-handle" />
            </div>
          </div>

          {/* Custom RTMP Destination */}
          <div
            className={`om-destination-row ${customRtmpCh?.enabled ? 'is-enabled' : ''}`}
            onClick={onOpenStreamingSettings}
            title="Click to configure Custom RTMP / SRT Server"
          >
            <div className="om-dest-icon om-dest-icon--rtmp">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M12 2v20" />
                <path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6" />
              </svg>
            </div>
            <div className="om-dest-info">
              <span className="om-dest-name">Custom RTMP</span>
              <span className="om-dest-status">
                {isStreaming && customRtmpCh?.enabled ? (
                  <span style={{ color: '#22c55e', fontWeight: 600 }}>Streaming Live</span>
                ) : customRtmpCh?.url ? (
                  'Configured'
                ) : (
                  'Not configured'
                )}
              </span>
            </div>
            <div
              className={`om-dest-switch ${customRtmpCh?.enabled ? 'is-checked' : ''}`}
              onClick={(e) => {
                e.stopPropagation()
                if (customRtmpCh) handleToggleChannel(customRtmpCh.id, Boolean(customRtmpCh.enabled))
              }}
              title="Toggle Custom RTMP destination"
            >
              <div className="om-switch-handle" />
            </div>
          </div>
        </div>
      </div>
    </aside>
  )
}

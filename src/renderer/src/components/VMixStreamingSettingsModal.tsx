import { useEffect, useMemo, useState } from 'react'
import {
  defaultStreamChannels,
  type ProjectState,
  type StreamChannelConfig,
  type StreamOverlayMode
} from '@shared/types'
import type { DestinationStatus, ProcessStatus } from '@shared/bridge'
import type { Action } from '../state/reducer'
import { DraggableModalWindow } from './DraggableModalWindow'
import { IconSettings } from './icons/UntitledIcons'
import { VMixGridLogo } from './VMixRecordingSetupModal'

export interface StreamingPresetDef {
  id: string
  label: string
  width: number
  height: number
  fps?: number
  videoBitrate: number
  audioBitrate: number
  profile?: string
}

export const STREAM_QUALITY_PRESETS: StreamingPresetDef[] = [
  { id: '720p_1500k_128', label: 'H264 720p 1.5mbps AAC 128kbps', width: 1280, height: 720, videoBitrate: 1500, audioBitrate: 128, profile: 'baseline' },
  { id: '720p_2500k_128', label: 'H264 720p 2.5mbps AAC 128kbps', width: 1280, height: 720, videoBitrate: 2500, audioBitrate: 128, profile: 'main' },
  { id: '720p_1500k_96', label: 'H264 720p 1.5mbps AAC 96kbps', width: 1280, height: 720, videoBitrate: 1500, audioBitrate: 96, profile: 'baseline' },
  { id: 'fb_720p_1500k', label: 'Facebook H264 720p 1.5mbps AAC 128kbps', width: 1280, height: 720, videoBitrate: 1500, audioBitrate: 128, profile: 'main' },
  { id: 'fb_720p_2500k', label: 'Facebook H264 720p 2.5mbps AAC 128kbps', width: 1280, height: 720, videoBitrate: 2500, audioBitrate: 128, profile: 'main' },
  { id: 'fb_720p_3500k', label: 'Facebook H264 720p 3.5mbps AAC 128kbps', width: 1280, height: 720, videoBitrate: 3500, audioBitrate: 128, profile: 'main' },
  { id: 'fb_1080p_4500k', label: 'Facebook H264 1080p 4.5mbps AAC 128kbps', width: 1920, height: 1080, videoBitrate: 4500, audioBitrate: 128, profile: 'high' },
  { id: 'fb_1080p_6000k', label: 'Facebook H264 1080p 6mbps AAC 128kbps', width: 1920, height: 1080, videoBitrate: 6000, audioBitrate: 128, profile: 'high' },
  { id: '480p_1000k_96', label: 'H264 480p 1mbps AAC 96kbps', width: 854, height: 480, videoBitrate: 1000, audioBitrate: 96, profile: 'baseline' },
  { id: '480p_500k_96', label: 'H264 480p 500kbps AAC 96kbps', width: 854, height: 480, videoBitrate: 500, audioBitrate: 96, profile: 'baseline' },
  { id: '360p_750k_96', label: 'H264 360p 750kbps AAC 96kbps', width: 640, height: 360, videoBitrate: 750, audioBitrate: 96, profile: 'baseline' },
  { id: '360p_400k_96', label: 'H264 360p 400kbps AAC 96kbps', width: 640, height: 360, videoBitrate: 400, audioBitrate: 96, profile: 'baseline' },
  { id: '240p_400k_96', label: 'H264 240p 400kbps AAC 96kbps', width: 426, height: 240, videoBitrate: 400, audioBitrate: 96, profile: 'baseline' },
  { id: '240p_300k_96', label: 'H264 240p 300kbps AAC 96kbps', width: 426, height: 240, videoBitrate: 300, audioBitrate: 96, profile: 'baseline' },
  { id: '1080p_6000k_128', label: 'H264 1080p 6mbps AAC 128kbps', width: 1920, height: 1080, videoBitrate: 6000, audioBitrate: 128, profile: 'high' },
  { id: '1080p_4500k_128', label: 'H264 1080p 4.5mbps AAC 128kbps', width: 1920, height: 1080, videoBitrate: 4500, audioBitrate: 128, profile: 'high' },
  { id: '1080p_3000k_128', label: 'H264 1080p 3mbps AAC 128kbps', width: 1920, height: 1080, videoBitrate: 3000, audioBitrate: 128, profile: 'main' },
  { id: 'twitch_1080p60_6000k', label: 'Twitch H264 1080p60 6mbps High AAC 128kbps', width: 1920, height: 1080, fps: 60, videoBitrate: 6000, audioBitrate: 128, profile: 'high' },
  { id: 'twitch_1080p30_4500k', label: 'Twitch H264 1080p30 4.5mbps High AAC 128kbps', width: 1920, height: 1080, fps: 30, videoBitrate: 4500, audioBitrate: 128, profile: 'high' },
  { id: 'twitch_720p60_4500k', label: 'Twitch H264 720p60 4.5mbps High AAC 128kbps', width: 1280, height: 720, fps: 60, videoBitrate: 4500, audioBitrate: 128, profile: 'high' },
  { id: 'twitch_720p30_3500k', label: 'Twitch H264 720p30 3.5mbps High AAC 128kbps', width: 1280, height: 720, fps: 30, videoBitrate: 3500, audioBitrate: 128, profile: 'high' },
  { id: 'twitter_low_720p', label: 'Twitter Low H264 720p 900kbps AAC 96kbps', width: 1280, height: 720, videoBitrate: 900, audioBitrate: 96, profile: 'baseline' },
  { id: 'twitter_rec_720p', label: 'Twitter Recommended H264 720p 2.5mbps AAC 128kbps', width: 1280, height: 720, videoBitrate: 2500, audioBitrate: 128, profile: 'main' },
  { id: 'twitter_max_720p', label: 'Twitter Max H264 720p 4mbps AAC 128kbps', width: 1280, height: 720, videoBitrate: 4000, audioBitrate: 128, profile: 'high' },
  { id: 'vert_1280p_2500k', label: 'Vertical H264 1280p 2.5mbps Main AAC 128kbps', width: 720, height: 1280, videoBitrate: 2500, audioBitrate: 128, profile: 'main' },
  { id: 'vert_1280p_3500k', label: 'Vertical H264 1280p 3.5mbps Main AAC 128kbps', width: 720, height: 1280, videoBitrate: 3500, audioBitrate: 128, profile: 'main' },
  { id: 'vert_1920p_4500k', label: 'Vertical H264 1920p 4.5mbps Main AAC 128kbps', width: 1080, height: 1920, videoBitrate: 4500, audioBitrate: 128, profile: 'main' },
  { id: 'vert_1920p_6000k', label: 'Vertical H264 1920p 6mbps Main AAC 128kbps', width: 1080, height: 1920, videoBitrate: 6000, audioBitrate: 128, profile: 'high' },
  { id: '2160p_8000k', label: 'H264 2160p 8mbps AAC 128kbps', width: 3840, height: 2160, videoBitrate: 8000, audioBitrate: 128, profile: 'high' },
  { id: '2160p_13000k', label: 'H264 2160p 13mbps AAC 128kbps', width: 3840, height: 2160, videoBitrate: 13000, audioBitrate: 128, profile: 'high' },
  { id: '2160p_20000k', label: 'H264 2160p 20mbps AAC 128kbps', width: 3840, height: 2160, videoBitrate: 20000, audioBitrate: 128, profile: 'high' },
  { id: '2160p_30000k', label: 'H264 2160p 30mbps AAC 128kbps', width: 3840, height: 2160, videoBitrate: 30000, audioBitrate: 128, profile: 'high' }
]

export const STREAM_DESTINATIONS: { name: string; url: string }[] = [
  { name: 'Custom RTMP Server', url: '' },
  { name: 'Custom RTMPS Server (Secure)', url: 'rtmps://' },
  { name: 'SRT (Secure Reliable Transport)', url: 'srt://' },
  { name: 'Castr', url: 'rtmp://live.castr.io/live' },
  { name: 'DaCast', url: 'rtmp://live.dacast.com/live' },
  { name: 'ESPxCloud', url: 'rtmp://live.espxcloud.com/live' },
  { name: 'Facebook Stream Key', url: 'rtmps://live-api-s.facebook.com:443/rtmp/' },
  { name: 'Facebook', url: 'rtmps://live-api-s.facebook.com:443/rtmp/' },
  { name: 'IBM Cloud Video', url: 'rtmp://live.video.ibm.com/live' },
  { name: 'Lightcast', url: 'rtmp://live.lightcast.com/live' },
  { name: 'LiveLAN', url: 'rtmp://127.0.0.1/live' },
  { name: 'Meridix', url: 'rtmp://live.meridix.com/live' },
  { name: 'ministerioTV', url: 'rtmp://live.ministeriotv.com/live' },
  { name: 'Restream', url: 'rtmp://live.restream.io/live' },
  { name: 'ScaleEngine', url: 'rtmp://live.scaleengine.net/live' },
  { name: 'StreamingChurch.tv', url: 'rtmp://live.streamingchurch.tv/live' },
  { name: 'StreamShark.io', url: 'rtmp://live.streamshark.io/live' },
  { name: 'Twitch', url: 'rtmp://live.twitch.tv/app/' },
  { name: 'Ustream', url: 'rtmp://live.ustream.tv/live' },
  { name: 'Vimeo', url: 'rtmps://rtmp-global.cloud.vimeo.com/live' },
  { name: 'Wowza Cloud', url: 'rtmps://live.wowza.com/live' },
  { name: 'YouTube Live Stream Now', url: 'rtmp://a.rtmp.youtube.com/live2' },
  { name: 'YouTube Live', url: 'rtmp://a.rtmp.youtube.com/live2' },
  { name: 'TikTok Live', url: 'rtmp://live.tiktok.com/live/' },
  { name: 'Kick', url: 'rtmps://fa723fc1b171.global-contribute.live-video.net/app/' },
  { name: 'X / Twitter', url: 'rtmps://live.twitter.com/live' }
]

interface VMixStreamingSettingsModalProps {
  state: ProjectState
  dispatch: React.Dispatch<Action>
  onClose: () => void
  isStreaming?: boolean
  onStartStreaming?: (channelId?: number) => void
  onStopStreaming?: (channelId?: number) => void
}

const OVERLAY_LABEL: Record<StreamOverlayMode, string> = {
  with_overlays: 'With Overlays (Program)',
  no_overlays: 'No Overlays (Clean Feed)',
  both: 'Mixed (decide per channel)'
}

export function VMixStreamingSettingsModal({
  state,
  dispatch,
  onClose,
  isStreaming = false,
  onStartStreaming,
  onStopStreaming
}: VMixStreamingSettingsModalProps): React.JSX.Element {
  const channels: StreamChannelConfig[] = useMemo(
    () => state.streams ?? defaultStreamChannels(state.stream),
    [state.streams, state.stream]
  )
  const profiles = state.streamProfiles ?? []

  const [activeTab, setActiveTab] = useState<number>(1)
  const [profileName, setProfileName] = useState<string>(() => profiles[0]?.name ?? 'Default')
  const [showStreamKey, setShowStreamKey] = useState<boolean>(false)
  const [showAdvanced, setShowAdvanced] = useState<boolean>(false)
  const [showCustomQuality, setShowCustomQuality] = useState<boolean>(false)
  const [statusLogOpen, setStatusLogOpen] = useState<boolean>(false)
  const [statuses, setStatuses] = useState<DestinationStatus[]>([])
  const [processLog, setProcessLog] = useState<ProcessStatus | null>(null)
  const [profileDraft, setProfileDraft] = useState<string>('')
  const [profileSaving, setProfileSaving] = useState<boolean>(false)
  const [confirmDelete, setConfirmDelete] = useState<boolean>(false)

  const cur = channels.find((c) => c.id === activeTab) ?? channels[0] ?? defaultStreamChannels()[0]!

  /**
   * Write-through: every edit lands in the project immediately. Starting a
   * stream therefore uses what the operator is looking at, not a stale draft
   * that only existed inside this modal.
   */
  const updateCurrent = (patch: Partial<StreamChannelConfig>): void => {
    dispatch({ type: 'stream/channelSet', channelId: cur.id, patch })
  }

  const handleDestinationChange = (destName: string): void => {
    const found = STREAM_DESTINATIONS.find((d) => d.name === destName)
    updateCurrent({
      destination: destName,
      // Custom / SRT keep the URL the operator already typed.
      url: found?.url ? found.url : cur.url
    })
  }

  const handleQualityPresetChange = (presetId: string): void => {
    if (presetId === 'custom') {
      setShowCustomQuality(true)
      updateCurrent({ qualityPreset: 'custom' })
      return
    }
    const found = STREAM_QUALITY_PRESETS.find((p) => p.id === presetId)
    if (!found) return
    updateCurrent({
      qualityPreset: found.id,
      width: found.width,
      height: found.height,
      fps: found.fps,
      videoBitrate: found.videoBitrate,
      audioBitrate: found.audioBitrate,
      profile: found.profile
    })
  }

  const handleSaveProfile = (): void => {
    const name = (profileDraft.trim() || profileName).trim()
    if (!name) {
      setProfileSaving(true)
      return
    }
    setProfileName(name)
    setProfileDraft('')
    setProfileSaving(false)
    dispatch({ type: 'stream/profileSave', profile: { name, channels } })
  }

  const handleLoadProfile = (name: string): void => {
    setProfileName(name)
    const profile = profiles.find((p) => p.name === name)
    if (!profile) return
    dispatch({ type: 'stream/channelsReplace', channels: profile.channels.map((c) => ({ ...c })) })
  }

  const handleDeleteProfile = (): void => {
    if (!profiles.some((p) => p.name === profileName)) return
    if (!confirmDelete) {
      setConfirmDelete(true)
      return
    }
    setConfirmDelete(false)
    dispatch({ type: 'stream/profileDelete', name: profileName })
    setProfileName(profiles.find((p) => p.name !== profileName)?.name ?? 'Default')
  }

  // Live status from the streaming hub (and the legacy streamer, if any).
  useEffect(() => {
    setConfirmDelete(false)
  }, [activeTab, profileName])

  useEffect(() => {
    let cancelled = false
    const poll = async (): Promise<void> => {
      const all = await window.openmix.streamAllStatus().catch(() => [])
      const ps = await window.openmix.streamStatus(activeTab).catch(() => null)
      if (cancelled) return
      setStatuses(Array.isArray(all) ? all : [])
      setProcessLog(ps)
    }
    void poll()
    const timer = window.setInterval(poll, 2000)
    return () => {
      cancelled = true
      window.clearInterval(timer)
    }
  }, [activeTab, isStreaming])

  const currentQualityPresetId =
    cur.qualityPreset ??
    (STREAM_QUALITY_PRESETS.find(
      (p) =>
        p.videoBitrate === cur.videoBitrate &&
        p.audioBitrate === cur.audioBitrate &&
        p.width === cur.width &&
        p.height === cur.height &&
        (p.fps ?? undefined) === cur.fps
    )?.id || 'custom')

  const enabledChannels = channels.filter((c) => c.enabled !== false && (c.url ?? '').trim().length > 0)
  const totalBitrateKbps = enabledChannels.reduce(
    (sum, c) => sum + (c.videoBitrate || 4500) + (c.audioBitrate || 128),
    0
  )
  const totalBitrateMbps = Math.round((totalBitrateKbps / 1000) * 10) / 10
  const recommendedUploadMbps = Math.round(totalBitrateMbps * 1.5 * 10) / 10

  const sharedKey = `${cur.width ?? 1920}x${cur.height ?? 1080}:${cur.videoBitrate ?? 4500}`
  const sharedCount = enabledChannels.filter(
    (c) => `${c.width ?? 1920}x${c.height ?? 1080}:${c.videoBitrate ?? 4500}` === sharedKey
  ).length

  const channelStatus = statuses.find((s) => s.channelId === cur.id)
  const channelLive = isStreaming && (channelStatus?.status === 'streaming' || processLog?.state === 'running')
  const globalOverlay: StreamOverlayMode = state.stream.overlayMode ?? 'with_overlays'

  return (
    <DraggableModalWindow
      title={
        <div style={{ display: 'flex', alignItems: 'center' }}>
          <VMixGridLogo size={16} />
          <span>Streaming Settings</span>
        </div>
      }
      storageKey="vmix_streaming_settings_modal"
      initialWidth={880}
      initialHeight={680}
      minWidth={700}
      minHeight={540}
      onClose={onClose}
    >
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          height: '100%',
          background: '#181b22',
          color: '#e2e8f0',
          fontFamily: '"Segoe UI", system-ui, sans-serif',
          fontSize: 12
        }}
      >
        {/* Profile Row */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '10px 18px',
            background: '#0e1218',
            borderBottom: '1px solid #283241'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span style={{ fontWeight: 600, color: '#94a3b8' }}>Profile:</span>
            <select
              className="vmix-select"
              value={profiles.some((p) => p.name === profileName) ? profileName : (profiles[0]?.name ?? '')}
              onChange={(e) => handleLoadProfile(e.target.value)}
              style={{ width: 240, height: 26, background: '#1e2430', border: '1px solid #374151', color: '#f8fafc', padding: '0 8px', borderRadius: 3 }}
            >
              {profiles.length === 0 && <option value="">No saved profiles</option>}
              {profiles.map((p) => (
                <option key={p.name} value={p.name}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            {profileSaving ? (
              <>
                <input
                  type="text"
                  className="vmix-input"
                  autoFocus
                  value={profileDraft}
                  placeholder="Profile name…"
                  onChange={(e) => setProfileDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleSaveProfile()
                    if (e.key === 'Escape') setProfileSaving(false)
                  }}
                  style={{ width: 160, height: 24, background: '#1e2430', border: '1px solid #374151', color: '#f8fafc', padding: '0 6px', borderRadius: 3 }}
                />
                <button type="button" className="vmix-preset-btn" style={{ padding: '3px 10px', fontSize: 11 }} onClick={handleSaveProfile}>
                  OK
                </button>
                <button
                  type="button"
                  className="vmix-preset-btn"
                  style={{ padding: '3px 10px', fontSize: 11 }}
                  onClick={() => setProfileSaving(false)}
                >
                  Cancel
                </button>
              </>
            ) : (
              <button
                type="button"
                className="vmix-preset-btn"
                style={{ padding: '3px 12px', fontSize: 11 }}
                onClick={() => setProfileSaving(true)}
              >
                Save Current
              </button>
            )}
            <button
              type="button"
              className="vmix-preset-btn"
              disabled={profiles.length === 0}
              style={{ padding: '3px 12px', fontSize: 11 }}
              onClick={handleDeleteProfile}
              title={confirmDelete ? 'Click again to confirm' : 'Delete selected profile'}
            >
              {confirmDelete ? 'Confirm?' : 'Delete'}
            </button>
          </div>
        </div>

        {/* Channel Tabs */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            padding: '10px 18px',
            background: '#12161f',
            borderBottom: '1px solid #222b39'
          }}
        >
          {[1, 2, 3, 4, 5].map((chId) => {
            const ch = channels.find((c) => c.id === chId)
            const isSelected = activeTab === chId
            const isConfigured = Boolean(ch?.url && ch.url.trim().length > 0)
            const live = statuses.find((s) => s.channelId === chId)?.status === 'streaming'

            const tabBg = isSelected ? (chId === 1 ? '#15803d' : '#1d4ed8') : '#1f2937'
            const tabBorder = isSelected ? (chId === 1 ? '#22c55e' : '#3b82f6') : '#374151'

            return (
              <button
                key={chId}
                type="button"
                style={{
                  width: 58,
                  height: 30,
                  background: tabBg,
                  color: '#ffffff',
                  fontWeight: 700,
                  fontSize: 13,
                  border: `1px solid ${tabBorder}`,
                  borderRadius: 3,
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 6,
                  transition: 'all 0.15s ease'
                }}
                onClick={() => setActiveTab(chId)}
                title={`Stream Destination ${chId}: ${ch?.name || `Channel ${chId}`}${live ? ' (live)' : ''}`}
              >
                <span>{chId}</span>
                <span
                  style={{
                    width: 7,
                    height: 7,
                    borderRadius: '50%',
                    background: live
                      ? '#f87171'
                      : !ch?.enabled
                        ? '#64748b'
                        : isConfigured
                          ? '#22c55e'
                          : '#f59e0b',
                    display: 'inline-block'
                  }}
                />
              </button>
            )
          })}

          <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 8 }}>
            <label
              style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer', color: '#f1f5f9', fontWeight: 600 }}
            >
              <input
                type="checkbox"
                checked={cur.enabled}
                onChange={(e) => updateCurrent({ enabled: e.target.checked })}
                style={{ cursor: 'pointer' }}
              />
              <span>Enable Channel {cur.id}</span>
            </label>
          </div>
        </div>

        {/* Main Settings Body */}
        <div style={{ flex: 1, padding: '16px 24px', overflowY: 'auto' }}>
          {/* Bandwidth + overlay */}
          <div
            style={{
              background: '#0e1422',
              border: '1px solid #1e293b',
              borderRadius: 4,
              padding: '8px 14px',
              marginBottom: 16
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 11.5 }}>
              <div>
                <strong style={{ color: '#f1f5f9' }}>Total Upload Bandwidth Required:</strong>{' '}
                <span style={{ color: totalBitrateMbps > 15 ? '#f87171' : '#38bdf8', fontWeight: 600 }}>
                  {totalBitrateMbps} Mbps
                </span>
                <span style={{ color: '#94a3b8', fontSize: 11, marginLeft: 8 }}>
                  (Recommended uplink: at least {recommendedUploadMbps} Mbps)
                </span>
              </div>
              <span
                className={`vmix-badge ${totalBitrateMbps > 20 ? 'vmix-badge--rec' : totalBitrateMbps > 10 ? 'vmix-badge--ftb' : 'vmix-badge--pgm'}`}
                style={{ fontSize: 10 }}
              >
                {totalBitrateMbps > 20 ? 'HIGH UPLINK NEEDED' : totalBitrateMbps > 10 ? 'MODERATE' : 'OPTIMAL'}
              </span>
            </div>

            {sharedCount > 1 && (
              <div style={{ marginTop: 6, fontSize: 11, color: '#38bdf8', display: 'flex', alignItems: 'center', gap: 6 }}>
                <span>⚡</span>
                <span>
                  <strong>Encode Once Active:</strong> {sharedCount} destinations share a single hardware
                  encoder process ({cur.width ?? 1920}×{cur.height ?? 1080} @ {cur.videoBitrate}k) via parallel
                  fan-out.
                </span>
              </div>
            )}

            <div style={{ marginTop: 8, display: 'flex', alignItems: 'center', gap: 10 }}>
              <label style={{ color: '#cbd5e1', fontWeight: 500, minWidth: 110 }}>Stream Picture:</label>
              <select
                className="vmix-select"
                value={globalOverlay}
                onChange={(e) =>
                  dispatch({
                    type: 'stream/set',
                    settings: { overlayMode: e.target.value as StreamOverlayMode }
                  })
                }
                style={{ height: 26, background: '#10141c', border: '1px solid #2e384d', flex: 1 }}
              >
                <option value="with_overlays">{OVERLAY_LABEL.with_overlays}</option>
                <option value="no_overlays">{OVERLAY_LABEL.no_overlays}</option>
                <option value="both">{OVERLAY_LABEL.both}</option>
              </select>
              <span style={{ fontSize: 10.5, color: '#94a3b8' }}>
                Default for every destination. Per-channel override is in Advanced.
              </span>
            </div>
            {globalOverlay === 'with_overlays' && (
              <div style={{ marginTop: 4, fontSize: 10.5, color: '#4ade80' }}>
                Live streams carry the Program picture including lower thirds, scoreboards, tickers and other
                overlay channels.
              </div>
            )}
            {globalOverlay === 'no_overlays' && (
              <div style={{ marginTop: 4, fontSize: 10.5, color: '#f59e0b' }}>
                Live streams carry the Clean Program feed (overlay channels stripped).
              </div>
            )}
          </div>

          {/* Destination Row */}
          <div style={{ display: 'grid', gridTemplateColumns: '120px 1fr', alignItems: 'center', gap: 14, marginBottom: 14 }}>
            <label style={{ textAlign: 'right', color: '#cbd5e1', fontWeight: 500 }}>Destination:</label>
            <select
              className="vmix-select"
              value={cur.destination || (cur.url ? 'Custom RTMP Server' : 'Custom RTMP Server')}
              onChange={(e) => handleDestinationChange(e.target.value)}
              style={{ height: 28, background: '#10141c', border: '1px solid #2e384d' }}
            >
              {STREAM_DESTINATIONS.map((d) => (
                <option key={d.name} value={d.name}>
                  {d.name}
                </option>
              ))}
            </select>
          </div>

          {/* URL Row */}
          <div style={{ display: 'grid', gridTemplateColumns: '120px 1fr', alignItems: 'center', gap: 14, marginBottom: 14 }}>
            <label style={{ textAlign: 'right', color: '#cbd5e1', fontWeight: 500 }}>URL:</label>
            <input
              type="text"
              className="vmix-input"
              value={cur.url}
              onChange={(e) => updateCurrent({ url: e.target.value })}
              placeholder="rtmp://... or rtmps://... or srt://..."
              style={{ height: 28, background: '#10141c', border: '1px solid #2e384d' }}
            />
          </div>

          {/* Stream Name or Key Row */}
          <div style={{ display: 'grid', gridTemplateColumns: '120px 1fr', alignItems: 'center', gap: 14, marginBottom: 14 }}>
            <label style={{ textAlign: 'right', color: '#cbd5e1', fontWeight: 500 }}>Stream Name or Key:</label>
            <div style={{ display: 'flex', gap: 8 }}>
              <input
                type={showStreamKey ? 'text' : 'password'}
                className="vmix-input"
                value={cur.streamKey}
                onChange={(e) => updateCurrent({ streamKey: e.target.value })}
                placeholder="Enter secret stream key..."
                style={{ flex: 1, height: 28, background: '#10141c', border: '1px solid #2e384d' }}
              />
              <button
                type="button"
                className="vmix-preset-btn"
                style={{ padding: '0 12px', fontSize: 11 }}
                onClick={() => setShowStreamKey(!showStreamKey)}
              >
                {showStreamKey ? 'Hide' : 'Show'}
              </button>
            </div>
          </div>

          {/* Advanced Button Row */}
          <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 18 }}>
            <button
              type="button"
              className="vmix-dialog-btn"
              style={{ padding: '4px 16px', background: showAdvanced ? '#1e3a5f' : '#252e3e', border: '1px solid #3b475d' }}
              onClick={() => setShowAdvanced(!showAdvanced)}
            >
              Advanced
            </button>
          </div>

          {/* Advanced Settings Drawer */}
          {showAdvanced && (
            <div
              style={{
                background: '#10141c',
                padding: 14,
                borderRadius: 6,
                border: '1px solid #283241',
                marginBottom: 18
              }}
            >
              <div style={{ fontSize: 11, fontWeight: 700, color: '#38bdf8', marginBottom: 10 }}>
                Advanced encoder settings — Channel {cur.id}
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <div className="vmix-form-group">
                  <label>Keyframe Frequency (GOP Seconds)</label>
                  <input
                    type="number"
                    min={1}
                    max={10}
                    className="vmix-input"
                    value={cur.keyframeIntervalSec ?? 2}
                    onChange={(e) => updateCurrent({ keyframeIntervalSec: Number(e.target.value) })}
                  />
                  <span style={{ fontSize: 10, color: '#64748b', marginTop: 2 }}>
                    2 seconds standard for YouTube / Twitch / Facebook
                  </span>
                </div>
                <div className="vmix-form-group">
                  <label>Video Profile</label>
                  <select
                    className="vmix-select"
                    value={cur.profile ?? 'main'}
                    onChange={(e) => updateCurrent({ profile: e.target.value })}
                  >
                    <option value="baseline">Baseline (Low latency)</option>
                    <option value="main">Main (Universal standard)</option>
                    <option value="high">High (Maximum quality)</option>
                  </select>
                </div>
                <div className="vmix-form-group">
                  <label>Encoder Preset</label>
                  <select
                    className="vmix-select"
                    value={cur.encoderPreset ?? 'veryfast'}
                    onChange={(e) => updateCurrent({ encoderPreset: e.target.value })}
                  >
                    <option value="ultrafast">Ultrafast (lowest CPU)</option>
                    <option value="superfast">Superfast</option>
                    <option value="veryfast">Very Fast (recommended for live)</option>
                    <option value="faster">Faster</option>
                    <option value="fast">Fast</option>
                    <option value="medium">Medium</option>
                    <option value="slow">Slow (maximum quality)</option>
                  </select>
                </div>
                <div className="vmix-form-group">
                  <label>Audio</label>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <select
                      className="vmix-select"
                      value={cur.audioCodec ?? 'aac'}
                      onChange={(e) => updateCurrent({ audioCodec: e.target.value })}
                      style={{ flex: 1 }}
                    >
                      <option value="aac">AAC (RTMP / FLV)</option>
                      <option value="mp3">MP3</option>
                      <option value="opus">Opus (SRT / WebM)</option>
                    </select>
                    <select
                      className="vmix-select"
                      value={cur.audioSampleRate ?? 48000}
                      onChange={(e) => updateCurrent({ audioSampleRate: Number(e.target.value) })}
                      style={{ flex: 1 }}
                    >
                      <option value={48000}>48 kHz</option>
                      <option value={44100}>44.1 kHz</option>
                    </select>
                  </div>
                </div>
                <div className="vmix-form-group">
                  <label>Frame Rate</label>
                  <select
                    className="vmix-select"
                    value={cur.fps ?? ''}
                    onChange={(e) => updateCurrent({ fps: e.target.value ? Number(e.target.value) : undefined })}
                  >
                    <option value="">Match Project Output</option>
                    <option value={24}>24 fps</option>
                    <option value={30}>30 fps</option>
                    <option value={60}>60 fps</option>
                  </select>
                </div>
                <div className="vmix-form-group">
                  <label>Picture for this destination</label>
                  <select
                    className="vmix-select"
                    value={cur.overlayMode ?? ''}
                    onChange={(e) =>
                      updateCurrent({
                        overlayMode: (e.target.value || undefined) as StreamOverlayMode | undefined
                      })
                    }
                  >
                    <option value="">Inherit global ({OVERLAY_LABEL[globalOverlay]})</option>
                    <option value="with_overlays">{OVERLAY_LABEL.with_overlays}</option>
                    <option value="no_overlays">{OVERLAY_LABEL.no_overlays}</option>
                  </select>
                </div>
              </div>
            </div>
          )}

          {/* Quality & Gear Row */}
          <div style={{ display: 'grid', gridTemplateColumns: '120px 1fr', alignItems: 'center', gap: 14, marginBottom: 14 }}>
            <label style={{ textAlign: 'right', color: '#cbd5e1', fontWeight: 500 }}>Quality:</label>
            <div style={{ display: 'flex', gap: 8 }}>
              <select
                className="vmix-select"
                value={currentQualityPresetId}
                onChange={(e) => handleQualityPresetChange(e.target.value)}
                style={{ flex: 1, height: 28, background: '#10141c', border: '1px solid #2e384d' }}
              >
                {STREAM_QUALITY_PRESETS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
                <option value="custom">Custom Quality...</option>
              </select>
              <button
                type="button"
                className="vmix-cog-btn"
                style={{ width: 28, height: 28, background: '#252e3e', border: '1px solid #3b475d' }}
                onClick={() => setShowCustomQuality(!showCustomQuality)}
                title="Customize Quality Parameters"
              >
                <IconSettings size={13} />
              </button>
            </div>
          </div>

          {/* Custom Quality Drawer */}
          {showCustomQuality && (
            <div
              style={{
                background: '#10141c',
                padding: 14,
                borderRadius: 6,
                border: '1px solid #283241',
                marginBottom: 18
              }}
            >
              <div style={{ fontSize: 11, fontWeight: 700, color: '#38bdf8', marginBottom: 10 }}>
                Custom Quality Settings for Channel {cur.id}
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 10 }}>
                <div className="vmix-form-group">
                  <label>Resolution (W x H)</label>
                  <div style={{ display: 'flex', gap: 4 }}>
                    <input
                      type="number"
                      className="vmix-input"
                      value={cur.width ?? 1280}
                      onChange={(e) => updateCurrent({ width: Number(e.target.value) })}
                    />
                    <input
                      type="number"
                      className="vmix-input"
                      value={cur.height ?? 720}
                      onChange={(e) => updateCurrent({ height: Number(e.target.value) })}
                    />
                  </div>
                  <span style={{ fontSize: 10, color: '#64748b', marginTop: 2 }}>
                    Empty / 0 = match Program output
                  </span>
                </div>
                <div className="vmix-form-group">
                  <label>Video Bitrate (kbps)</label>
                  <input
                    type="number"
                    step={100}
                    className="vmix-input"
                    value={cur.videoBitrate}
                    onChange={(e) => updateCurrent({ videoBitrate: Number(e.target.value) })}
                  />
                </div>
                <div className="vmix-form-group">
                  <label>Audio Bitrate (kbps)</label>
                  <select
                    className="vmix-select"
                    value={cur.audioBitrate}
                    onChange={(e) => updateCurrent({ audioBitrate: Number(e.target.value) })}
                  >
                    <option value={96}>96 kbps</option>
                    <option value={128}>128 kbps</option>
                    <option value={160}>160 kbps</option>
                    <option value={192}>192 kbps</option>
                    <option value={256}>256 kbps</option>
                    <option value={320}>320 kbps</option>
                  </select>
                </div>
              </div>
            </div>
          )}

          {/* Application & Hardware Encoder Row */}
          <div style={{ display: 'grid', gridTemplateColumns: '120px 1fr', alignItems: 'center', gap: 14, marginBottom: 14 }}>
            <label style={{ textAlign: 'right', color: '#cbd5e1', fontWeight: 500 }}>Application:</label>
            <div style={{ display: 'flex', alignItems: 'center', gap: 24 }}>
              <select
                className="vmix-select"
                value="FFMPEG"
                disabled
                style={{ height: 28, width: 140, background: '#10141c', border: '1px solid #2e384d' }}
              >
                <option value="FFMPEG">FFMPEG</option>
              </select>

              <label style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer', color: '#e2e8f0', fontSize: 12 }}>
                <input
                  type="checkbox"
                  checked={cur.useHardwareEncoder ?? true}
                  onChange={(e) => updateCurrent({ useHardwareEncoder: e.target.checked })}
                  style={{ cursor: 'pointer' }}
                />
                <span>Use Hardware Encoder</span>
              </label>
              <span style={{ fontSize: 10.5, color: '#94a3b8' }}>
                Auto-detects NVENC / QuickSync / VideoToolbox / VAAPI / AMF. Off = software libx264.
              </span>
            </div>
          </div>

          {/* View Status Log Modal if open */}
          {statusLogOpen && (
            <div
              style={{
                background: '#0a0d14',
                borderTop: '1px solid #283241',
                padding: 12,
                maxHeight: 160,
                overflowY: 'auto',
                fontFamily: 'monospace',
                fontSize: 11
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', color: '#38bdf8', marginBottom: 6 }}>
                <span>Streaming Engine Status (Channel {cur.id})</span>
                <button
                  type="button"
                  className="vmix-preset-btn"
                  style={{ padding: '0 6px' }}
                  onClick={() => setStatusLogOpen(false)}
                >
                  Close
                </button>
              </div>
              <div style={{ color: channelLive ? '#22c55e' : '#94a3b8', marginBottom: 6 }}>
                {channelLive
                  ? `● Stream Live — ${cur.destination || 'RTMP'} @ ${cur.videoBitrate}kbps / ${cur.audioBitrate}kbps · ${(cur.overlayMode ?? globalOverlay) === 'no_overlays' ? 'Clean' : 'Program+Overlays'}`
                  : '○ Stream Idle. Ready to broadcast.'}
                {channelStatus?.error ? ` — ${channelStatus.error}` : ''}
              </div>
              {(processLog?.log ?? []).slice(-12).map((line, i) => (
                <div key={i} style={{ color: '#cbd5e1', whiteSpace: 'pre-wrap' }}>
                  {line}
                </div>
              ))}
              {(processLog?.log?.length ?? 0) === 0 && (
                <div style={{ color: '#475569' }}>No encoder output yet.</div>
              )}
            </div>
          )}
        </div>

        {/* Footer Action Buttons */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '12px 20px',
            background: '#12161f',
            borderTop: '1px solid #283241'
          }}
        >
          <div style={{ display: 'flex', gap: 8 }}>
            <button
              type="button"
              className={`vmix-dialog-btn ${isStreaming ? 'vmix-dialog-btn--ok' : ''}`}
              style={{
                minWidth: 100,
                height: 30,
                fontWeight: 700,
                background: isStreaming ? '#ef4444' : '#22c55e',
                color: '#ffffff',
                border: 'none'
              }}
              onClick={() => {
                if (isStreaming) onStopStreaming?.()
                else onStartStreaming?.()
              }}
            >
              {isStreaming ? 'Stop All' : 'Start All'}
            </button>
            <button
              type="button"
              className="vmix-dialog-btn"
              style={{ minWidth: 90, height: 30 }}
              onClick={() => {
                if (isStreaming) onStopStreaming?.(cur.id)
                else onStartStreaming?.(cur.id)
              }}
            >
              {isStreaming ? `Stop ${cur.id}` : `Start ${cur.id}`}
            </button>
            <button
              type="button"
              className="vmix-dialog-btn"
              style={{ minWidth: 100, height: 30 }}
              onClick={() => setStatusLogOpen(!statusLogOpen)}
            >
              View Status
            </button>
          </div>

          <div>
            <button
              type="button"
              className="vmix-dialog-btn vmix-dialog-btn--ok"
              style={{ minWidth: 120, height: 30, fontWeight: 600 }}
              onClick={onClose}
            >
              Save and Close
            </button>
          </div>
        </div>
      </div>
    </DraggableModalWindow>
  )
}

import { useState } from 'react'
import {
  defaultStreamChannels,
  type ProjectState,
  type StreamChannelConfig
} from '@shared/types'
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
  { name: 'None', url: '' },
  { name: 'Castr', url: 'rtmp://live.castr.io/live' },
  { name: 'DaCast', url: 'rtmp://live.dacast.com/live' },
  { name: 'DaCast API', url: 'rtmp://live.dacast.com/live' },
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

export function VMixStreamingSettingsModal({
  state,
  dispatch,
  onClose,
  isStreaming = false,
  onStartStreaming,
  onStopStreaming
}: VMixStreamingSettingsModalProps): React.JSX.Element {
  // Profiles
  const [profileName, setProfileName] = useState<string>('Default')
  const [profileList, setProfileList] = useState<string[]>(['Default', 'Sunday Broadcast', 'Midweek Service'])

  // 1..5 Stream Channel tab
  const [activeTab, setActiveTab] = useState<number>(1)

  // Channels draft copy
  const [channels, setChannels] = useState<StreamChannelConfig[]>(() => {
    return state.streams ?? defaultStreamChannels(state.stream)
  })

  const [showStreamKey, setShowStreamKey] = useState<boolean>(false)
  const [showAdvanced, setShowAdvanced] = useState<boolean>(false)
  const [showCustomQuality, setShowCustomQuality] = useState<boolean>(false)
  const [statusLogOpen, setStatusLogOpen] = useState<boolean>(false)

  const cur = channels.find((c) => c.id === activeTab) ?? channels[0]!

  const updateCurrent = (patch: Partial<StreamChannelConfig>): void => {
    setChannels((prev) => prev.map((ch) => (ch.id === cur.id ? { ...ch, ...patch } : ch)))
  }

  const handleDestinationChange = (destName: string): void => {
    const found = STREAM_DESTINATIONS.find((d) => d.name === destName)
    updateCurrent({
      destination: destName,
      url: found?.url || cur.url
    })
  }

  const handleQualityPresetChange = (presetId: string): void => {
    if (presetId === 'custom') {
      setShowCustomQuality(true)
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

  const handleSaveAndClose = (): void => {
    for (const ch of channels) {
      dispatch({
        type: 'stream/channelSet',
        channelId: ch.id,
        patch: ch
      })
    }
    onClose()
  }

  const currentQualityPresetId =
    cur.qualityPreset ||
    STREAM_QUALITY_PRESETS.find(
      (p) => p.videoBitrate === cur.videoBitrate && p.audioBitrate === cur.audioBitrate && p.width === cur.width
    )?.id ||
    '720p_1500k_128'

  const enabledChannels = channels.filter((c) => c.enabled !== false && c.url.trim().length > 0)
  const totalBitrateKbps = enabledChannels.reduce((sum, c) => sum + (c.videoBitrate || 4500) + (c.audioBitrate || 128), 0)
  const totalBitrateMbps = Math.round((totalBitrateKbps / 1000) * 10) / 10
  const recommendedUploadMbps = Math.round(totalBitrateMbps * 1.5 * 10) / 10

  const sharedKey = `${cur.width ?? 1920}x${cur.height ?? 1080}:${cur.videoBitrate ?? 4500}`
  const sharedCount = enabledChannels.filter((c) => `${c.width ?? 1920}x${c.height ?? 1080}:${c.videoBitrate ?? 4500}` === sharedKey).length

  return (
    <DraggableModalWindow
      title={
        <div style={{ display: 'flex', alignItems: 'center' }}>
          <VMixGridLogo size={16} />
          <span>Streaming Settings</span>
        </div>
      }
      storageKey="vmix_streaming_settings_modal"
      initialWidth={860}
      initialHeight={620}
      minWidth={680}
      minHeight={500}
      onClose={onClose}
    >
      <div style={{ display: 'flex', flexDirection: 'column', height: '100%', background: '#181b22', color: '#e2e8f0', fontFamily: '"Segoe UI", system-ui, sans-serif', fontSize: 12 }}>
        
        {/* Profile Row */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '10px 18px', background: '#0e1218', borderBottom: '1px solid #283241' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span style={{ fontWeight: 600, color: '#94a3b8' }}>Profile:</span>
            <select
              className="vmix-select"
              value={profileName}
              onChange={(e) => setProfileName(e.target.value)}
              style={{ width: 280, height: 26, background: '#1e2430', border: '1px solid #374151', color: '#f8fafc', padding: '0 8px', borderRadius: 3 }}
            >
              {profileList.map((p) => (
                <option key={p} value={p}>{p}</option>
              ))}
            </select>
          </div>

          <div style={{ display: 'flex', gap: 6 }}>
            <button
              type="button"
              className="vmix-preset-btn"
              style={{ padding: '3px 12px', fontSize: 11 }}
              onClick={() => {
                const name = window.prompt('Enter new streaming profile name:', 'Sunday Service')
                if (name && name.trim()) {
                  setProfileList((prev) => [...prev, name.trim()])
                  setProfileName(name.trim())
                }
              }}
            >
              Add
            </button>
            <button
              type="button"
              className="vmix-preset-btn"
              disabled={profileList.length <= 1}
              style={{ padding: '3px 12px', fontSize: 11 }}
              onClick={() => {
                if (profileList.length > 1 && window.confirm(`Delete profile "${profileName}"?`)) {
                  setProfileList((prev) => prev.filter((p) => p !== profileName))
                  setProfileName(profileList[0]!)
                }
              }}
            >
              Delete
            </button>
          </div>
        </div>

        {/* Channel Tabs: 1, 2, 3, 4, 5 */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '10px 18px', background: '#12161f', borderBottom: '1px solid #222b39' }}>
          {[1, 2, 3, 4, 5].map((chId) => {
            const ch = channels.find((c) => c.id === chId)
            const isSelected = activeTab === chId
            const isConfigured = Boolean(ch?.url && ch.url.trim().length > 0)
            
            // Tab styling: 1 is green, 2 & 3 blue, 4 & 5 dark / blue
            const tabBg = isSelected
              ? chId === 1 ? '#15803d' : '#1d4ed8'
              : '#1f2937'
            const tabBorder = isSelected
              ? chId === 1 ? '#22c55e' : '#3b82f6'
              : '#374151'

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
                title={`Stream Destination ${chId}: ${ch?.name || 'Channel ' + chId}`}
              >
                <span>{chId}</span>
                <span
                  style={{
                    width: 7,
                    height: 7,
                    borderRadius: '50%',
                    background: !ch?.enabled ? '#64748b' : isConfigured ? '#22c55e' : '#f59e0b',
                    display: 'inline-block'
                  }}
                />
              </button>
            )
          })}

          <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 8 }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer', color: '#f1f5f9', fontWeight: 600 }}>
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
          
          {/* Bandwidth Estimation & Encode-Once Bar */}
          <div style={{ background: '#0e1422', border: '1px solid #1e293b', borderRadius: 4, padding: '8px 14px', marginBottom: 16 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 11.5 }}>
              <div>
                <strong style={{ color: '#f1f5f9' }}>Total Upload Bandwidth Required:</strong>{' '}
                <span style={{ color: totalBitrateMbps > 15 ? '#f87171' : '#38bdf8', fontWeight: 600 }}>{totalBitrateMbps} Mbps</span>
                <span style={{ color: '#94a3b8', fontSize: 11, marginLeft: 8 }}>(Recommended uplink: at least {recommendedUploadMbps} Mbps)</span>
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
                <span><strong>Encode Once Active:</strong> {sharedCount} destinations share a single hardware encoder process ({cur.width ?? 1920}×{cur.height ?? 1080} @ {cur.videoBitrate}k) via parallel fan-out.</span>
              </div>
            )}
          </div>
          
          {/* Destination Row */}
          <div style={{ display: 'grid', gridTemplateColumns: '120px 1fr', alignItems: 'center', gap: 14, marginBottom: 14 }}>
            <label style={{ textAlign: 'right', color: '#cbd5e1', fontWeight: 500 }}>Destination:</label>
            <select
              className="vmix-select"
              value={cur.destination || 'Custom RTMP Server'}
              onChange={(e) => handleDestinationChange(e.target.value)}
              style={{ height: 28, background: '#10141c', border: '1px solid #2e384d' }}
            >
              {STREAM_DESTINATIONS.map((d) => (
                <option key={d.name} value={d.name}>{d.name}</option>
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
              placeholder="rtmp://... or rtmps://..."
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
            <div style={{ background: '#10141c', padding: 14, borderRadius: 6, border: '1px solid #283241', marginBottom: 18 }}>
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
                  <span style={{ fontSize: 10, color: '#64748b', marginTop: 2 }}>2 seconds standard for YouTube / Twitch / Facebook</span>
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
                  <option key={p.id} value={p.id}>{p.label}</option>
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
            <div style={{ background: '#10141c', padding: 14, borderRadius: 6, border: '1px solid #283241', marginBottom: 18 }}>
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
                  checked={cur.useHardwareEncoder ?? false}
                  onChange={(e) => updateCurrent({ useHardwareEncoder: e.target.checked })}
                  style={{ cursor: 'pointer' }}
                />
                <span>Use Hardware Encoder</span>
              </label>
            </div>
          </div>
        </div>

        {/* View Status Log Modal if open */}
        {statusLogOpen && (
          <div style={{ background: '#0a0d14', borderTop: '1px solid #283241', padding: 12, maxHeight: 120, overflowY: 'auto', fontFamily: 'monospace', fontSize: 11 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', color: '#38bdf8', marginBottom: 6 }}>
              <span>Streaming Engine Status (Channel {cur.id})</span>
              <button type="button" className="vmix-preset-btn" style={{ padding: '0 6px' }} onClick={() => setStatusLogOpen(false)}>Close</button>
            </div>
            <div style={{ color: cur.enabled && isStreaming ? '#22c55e' : '#94a3b8' }}>
              {isStreaming ? `● Stream Live — Pushing ${cur.videoBitrate}kbps video / ${cur.audioBitrate}kbps audio to ${cur.destination || 'RTMP'}` : '○ Stream Idle. Ready to broadcast.'}
            </div>
          </div>
        )}

        {/* Footer Action Buttons: Start All, Start Channel, View Status, Save and Close */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '12px 20px', background: '#12161f', borderTop: '1px solid #283241' }}>
          <div style={{ display: 'flex', gap: 8 }}>
            <button
              type="button"
              className={`vmix-dialog-btn ${isStreaming ? 'vmix-dialog-btn--ok' : ''}`}
              style={{ minWidth: 100, height: 30, fontWeight: 700, background: isStreaming ? '#ef4444' : '#22c55e', color: '#ffffff', border: 'none' }}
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
              onClick={handleSaveAndClose}
            >
              Save and Close
            </button>
          </div>
        </div>
      </div>
    </DraggableModalWindow>
  )
}

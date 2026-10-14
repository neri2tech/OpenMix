import { useEffect, useState } from 'react'
import type { ProjectState, RecordFormat, RecordSettings } from '@shared/types'
import type { Action } from '../state/reducer'
import { DraggableModalWindow } from './DraggableModalWindow'
import { IconFolder, IconVolumeMax } from './icons/UntitledIcons'

export function VMixGridLogo({ size = 16 }: { size?: number }): React.JSX.Element {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none" style={{ flexShrink: 0, marginRight: 6 }}>
      <rect x="1" y="1" width="6" height="6" rx="1" fill="#38bdf8" />
      <rect x="9" y="1" width="6" height="6" rx="1" fill="#22c55e" />
      <rect x="1" y="9" width="6" height="6" rx="1" fill="#f59e0b" />
      <rect x="9" y="9" width="6" height="6" rx="1" fill="#6366f1" />
    </svg>
  )
}

interface VMixRecordingSetupModalProps {
  state: ProjectState
  dispatch: React.Dispatch<Action>
  onClose: () => void
  isRecording?: boolean
  onStartRecording?: () => void
  onStopRecording?: () => void
  onOpenSettings?: () => void
}

export function VMixRecordingSetupModal({
  state,
  dispatch,
  onClose,
  isRecording = false,
  onStartRecording,
  onStopRecording,
  onOpenSettings
}: VMixRecordingSetupModalProps): React.JSX.Element {
  // Active output channel tab: 1 or 2
  const [activeChannelTab, setActiveChannelTab] = useState<1 | 2>(1)

  const getChannelSettings = (tab: 1 | 2): RecordSettings => {
    if (tab === 2 && state.record2) return state.record2
    if (tab === 2) {
      return {
        ...state.record,
        outputPath: state.record.outputPath ? `${state.record.outputPath}\\Channel2` : '',
        outputFeed: 'Output 2',
        filenamePrefix: state.record.filenamePrefix ? `${state.record.filenamePrefix}_Ch2` : 'OpenMix_Ch2'
      }
    }
    return state.record
  }

  const initialSettings = getChannelSettings(1)

  // Active format selection in left sidebar: 'MP4' | 'MKV' | 'MOV' | 'TS' | 'AVI' | 'WebM' | 'WMV' | 'WMV Streaming' | 'FFMPEG' | 'vMix AVI' | 'WAV'
  const [selectedFormat, setSelectedFormat] = useState<string>(() => {
    if (initialSettings.trackMode === 'audio_only') return 'WAV'
    if (initialSettings.format === 'mkv') return 'MKV'
    if (initialSettings.format === 'mov') return 'MOV'
    if (initialSettings.format === 'ts') return 'TS'
    if (initialSettings.format === 'webm') return 'WebM'
    if (initialSettings.format === 'avi') return initialSettings.audioCodec === 'pcm_s16le' ? 'vMix AVI' : 'AVI'
    if (initialSettings.format === 'wmv') return 'WMV'
    return 'MP4'
  })

  const [outputPath, setOutputPath] = useState<string>(initialSettings.outputPath || '')
  const [defaultRecordingsDir, setDefaultRecordingsDir] = useState<string>('')

  useEffect(() => {
    if (window.openmix?.getAppPaths) {
      void window.openmix.getAppPaths().then((p) => {
        if (p?.recordings) {
          setDefaultRecordingsDir(p.recordings)
          if (!outputPath) {
            setOutputPath(p.recordings)
          }
        }
      }).catch(() => undefined)
    }
  }, [outputPath])

  const [filenamePrefix, setFilenamePrefix] = useState<string>(initialSettings.filenamePrefix || 'OpenMix')
  const [width, setWidth] = useState<number | undefined>(initialSettings.width)
  const [height, setHeight] = useState<number | undefined>(initialSettings.height)
  const [fps, setFps] = useState<number | undefined>(initialSettings.fps)
  const [bitrateMbps, setBitrateMbps] = useState<number>(() => {
    if (initialSettings.customBitrateKbps && initialSettings.customBitrateKbps > 0) {
      return Math.round(initialSettings.customBitrateKbps / 1000)
    }
    const q = initialSettings.quality ?? 'high'
    return q === 'lossless' ? 25 : q === 'high' ? 8 : q === 'medium' ? 6 : 4
  })
  const [profile, setProfile] = useState<string>(initialSettings.profile || 'H264Baseline')
  const [useHardwareEncoder, setUseHardwareEncoder] = useState<boolean>(initialSettings.useHardwareEncoder ?? true)
  const [faultTolerant, setFaultTolerant] = useState<boolean>(initialSettings.faultTolerant ?? false)
  const [audioEnabled, setAudioEnabled] = useState<boolean>(initialSettings.trackMode !== 'video_only')
  const [audioSource, setAudioSource] = useState<string>(initialSettings.audioSource || 'Master')
  const [audioDelayMs, setAudioDelayMs] = useState<number>(initialSettings.audioDelayMs ?? 0)
  const [audioBitrateKbps, setAudioBitrateKbps] = useState<number>(initialSettings.audioBitrateKbps ?? 128)
  const [splitMinutes, setSplitMinutes] = useState<number>(initialSettings.splitMinutes ?? 0)
  const [outputFeed, setOutputFeed] = useState<string>(initialSettings.outputFeed || 'Output 2')

  const loadChannelData = (tab: 1 | 2): void => {
    const s = getChannelSettings(tab)
    if (s.trackMode === 'audio_only') setSelectedFormat('WAV')
    else if (s.format === 'mkv') setSelectedFormat('MKV')
    else if (s.format === 'mov') setSelectedFormat('MOV')
    else if (s.format === 'ts') setSelectedFormat('TS')
    else if (s.format === 'webm') setSelectedFormat('WebM')
    else if (s.format === 'avi') setSelectedFormat(s.audioCodec === 'pcm_s16le' ? 'vMix AVI' : 'AVI')
    else if (s.format === 'wmv') setSelectedFormat('WMV')
    else setSelectedFormat('MP4')

    setOutputPath(s.outputPath || '')
    setFilenamePrefix(s.filenamePrefix || (tab === 2 ? 'OpenMix_Ch2' : 'OpenMix'))
    setWidth(s.width)
    setHeight(s.height)
    setFps(s.fps)
    const q = s.quality ?? 'high'
    const defaultMbps = q === 'lossless' ? 25 : q === 'high' ? 8 : q === 'medium' ? 6 : 4
    setBitrateMbps(s.customBitrateKbps ? Math.round(s.customBitrateKbps / 1000) : defaultMbps)
    setProfile(s.profile || 'H264Baseline')
    setUseHardwareEncoder(s.useHardwareEncoder ?? true)
    setFaultTolerant(s.faultTolerant ?? false)
    setAudioEnabled(s.trackMode !== 'video_only')
    setAudioSource(s.audioSource || 'Master')
    setAudioDelayMs(s.audioDelayMs ?? 0)
    setAudioBitrateKbps(s.audioBitrateKbps ?? 128)
    setSplitMinutes(s.splitMinutes ?? 0)
    setOutputFeed(s.outputFeed || (tab === 2 ? 'Output 2' : 'Program'))
  }

  const handleBrowse = async (): Promise<void> => {
    const dir = await window.openmix.pickDirectory({
      title: 'Select Recordings Folder',
      defaultPath: outputPath || ''
    })
    if (dir) setOutputPath(dir)
  }

  const commitCurrentToState = (channel: 1 | 2): void => {
    let fmt: RecordFormat = 'mp4'
    let vCodec: string | null = null
    let aCodec: string | undefined = undefined

    if (selectedFormat === 'MKV') {
      fmt = 'mkv'
      vCodec = 'h264'
    } else if (selectedFormat === 'MOV') {
      fmt = 'mov'
      vCodec = profile === 'ProRes' ? 'prores' : 'h264'
      aCodec = 'pcm_s16le'
    } else if (selectedFormat === 'TS') {
      fmt = 'ts'
      vCodec = 'h264'
    } else if (selectedFormat === 'WebM') {
      fmt = 'webm'
      vCodec = 'vp9'
      aCodec = 'opus'
    } else if (selectedFormat === 'AVI') {
      fmt = 'avi'
      vCodec = 'h264'
      aCodec = 'mp3'
    } else if (selectedFormat === 'vMix AVI') {
      fmt = 'avi'
      vCodec = 'h264'
      aCodec = 'pcm_s16le'
    } else if (selectedFormat === 'WMV' || selectedFormat === 'WMV Streaming') {
      fmt = 'wmv'
      vCodec = 'wmv'
      aCodec = 'wmav2'
    } else if (selectedFormat === 'WAV') {
      fmt = 'mp4'
      aCodec = 'pcm_s16le'
    }

    const trackMode =
      selectedFormat === 'WAV'
        ? 'audio_only'
        : !audioEnabled
          ? 'video_only'
          : (state.record.trackMode === 'video_audio_separate' ? 'video_audio_separate' : 'video_audio')

    dispatch({
      type: 'record/set',
      channel,
      settings: {
        outputPath,
        filenamePrefix,
        format: fmt,
        trackMode,
        width,
        height,
        fps,
        customBitrateKbps: bitrateMbps * 1000,
        profile,
        videoCodec: vCodec,
        audioCodec: aCodec,
        useHardwareEncoder,
        faultTolerant,
        audioSource,
        audioDelayMs,
        audioBitrateKbps,
        splitMinutes,
        outputFeed
      }
    })
  }

  const switchChannelTab = (targetTab: 1 | 2): void => {
    if (targetTab === activeChannelTab) return
    commitCurrentToState(activeChannelTab)
    setActiveChannelTab(targetTab)
    loadChannelData(targetTab)
  }

  const handleSave = (): void => {
    commitCurrentToState(activeChannelTab)
    onClose()
  }

  const resKey = width && height ? `${width}x${height}` : 'Match Output'

  return (
    <DraggableModalWindow
      title={
        <div style={{ display: 'flex', alignItems: 'center' }}>
          <VMixGridLogo size={16} />
          <span>Recording Setup</span>
        </div>
      }
      storageKey="vmix_recording_setup_modal"
      initialWidth={840}
      initialHeight={620}
      minWidth={680}
      minHeight={500}
      onClose={onClose}
    >
      <div style={{ display: 'flex', flexDirection: 'column', height: '100%', background: '#181b22', color: '#e2e8f0', fontFamily: '"Segoe UI", system-ui, sans-serif', fontSize: 12 }}>
        
        {/* Top Channel Bar */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '10px 16px', background: '#0e1218', borderBottom: '1px solid #283241' }}>
          <div style={{ display: 'flex', gap: 6 }}>
            <button
              type="button"
              style={{
                width: 72,
                height: 28,
                background: activeChannelTab === 1 ? '#15803d' : '#1f2937',
                color: '#ffffff',
                fontWeight: 700,
                fontSize: 13,
                border: activeChannelTab === 1 ? '1px solid #22c55e' : '1px solid #374151',
                borderRadius: 3,
                cursor: 'pointer',
                transition: 'all 0.15s ease'
              }}
              onClick={() => switchChannelTab(1)}
            >
              1
            </button>
            <button
              type="button"
              style={{
                width: 72,
                height: 28,
                background: activeChannelTab === 2 ? '#1d4ed8' : '#1f2937',
                color: '#ffffff',
                fontWeight: 700,
                fontSize: 13,
                border: activeChannelTab === 2 ? '1px solid #3b82f6' : '1px solid #374151',
                borderRadius: 3,
                cursor: 'pointer',
                transition: 'all 0.15s ease'
              }}
              onClick={() => switchChannelTab(2)}
            >
              2
            </button>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <select
              className="vmix-select"
              value={outputFeed}
              onChange={(e) => setOutputFeed(e.target.value)}
              style={{ width: 170, height: 26, background: '#1e2430', border: '1px solid #374151', color: '#f8fafc', padding: '0 8px', borderRadius: 3 }}
            >
              <option value="Output 1">Output 1</option>
              <option value="Output 2">Output 2</option>
              <option value="Output 3">Output 3</option>
              <option value="Output 4">Output 4</option>
              <option value="Program">Program (Master Mix)</option>
              <option value="Clean Feed">Clean Feed (No Overlays)</option>
              <option value="Preview">Preview</option>
            </select>
          </div>
        </div>

        {/* Middle Body: Sidebar + Main Content */}
        <div style={{ display: 'flex', flex: 1, minHeight: 0 }}>
          
          {/* Left Formats Sidebar */}
          <div style={{ width: 170, background: '#12161f', borderRight: '1px solid #283241', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', padding: '12px 0' }}>
            <div style={{ display: 'flex', flexDirection: 'column' }}>
              {['MP4', 'MKV', 'MOV', 'TS', 'WebM', 'AVI', 'WMV', 'WMV Streaming', 'FFMPEG', 'vMix AVI'].map((fmt) => {
                const isSelected = selectedFormat === fmt
                return (
                  <button
                    key={fmt}
                    type="button"
                    style={{
                      textAlign: 'left',
                      padding: '8px 18px',
                      background: isSelected ? '#15803d' : 'transparent',
                      color: isSelected ? '#ffffff' : '#cbd5e1',
                      fontWeight: isSelected ? 700 : 500,
                      fontSize: 12,
                      border: 'none',
                      cursor: 'pointer',
                      borderLeft: isSelected ? '3px solid #4ade80' : '3px solid transparent',
                      transition: 'all 0.1s ease'
                    }}
                    onClick={() => setSelectedFormat(fmt)}
                  >
                    {fmt}
                  </button>
                )
              })}
            </div>

            <div style={{ padding: '0 12px' }}>
              <button
                type="button"
                style={{
                  width: '100%',
                  padding: '7px 8px',
                  background: selectedFormat === 'WAV' ? '#1d4ed8' : '#1e2430',
                  color: selectedFormat === 'WAV' ? '#ffffff' : '#94a3b8',
                  border: '1px solid #334155',
                  borderRadius: 4,
                  fontSize: 11,
                  fontWeight: 600,
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6
                }}
                onClick={() => setSelectedFormat('WAV')}
              >
                <IconVolumeMax size={13} />
                <span>WAV File Record</span>
              </button>
            </div>
          </div>

          {/* Right Main Settings Form */}
          <div style={{ flex: 1, padding: '20px 24px', overflowY: 'auto' }}>
            {selectedFormat === 'WAV' ? (
              <div>
                <h4 style={{ fontSize: 13, fontWeight: 700, color: '#38bdf8', marginBottom: 16 }}>
                  Broadcast Master .WAV Audio Recording
                </h4>
                
                <div style={{ display: 'grid', gridTemplateColumns: '120px 1fr', alignItems: 'center', gap: 12, marginBottom: 14 }}>
                  <label style={{ textAlign: 'right', color: '#94a3b8' }}>Filename:</label>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <input
                      type="text"
                      className="vmix-input"
                      value={outputPath ? `${outputPath}\\${filenamePrefix}_Audio.wav` : `(Default Recordings)\\${filenamePrefix}_Audio.wav`}
                      readOnly
                      style={{ flex: 1, background: '#10141c', border: '1px solid #2e384d' }}
                    />
                    <button type="button" className="vmix-btn-browse" onClick={() => void handleBrowse()} style={{ padding: '0 12px' }}>
                      <IconFolder size={12} style={{ marginRight: 4 }} />
                      Browse
                    </button>
                  </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '120px 1fr', alignItems: 'center', gap: 12, marginBottom: 14 }}>
                  <label style={{ textAlign: 'right', color: '#94a3b8' }}>Audio Source:</label>
                  <select
                    className="vmix-select"
                    value={audioSource}
                    onChange={(e) => setAudioSource(e.target.value)}
                    style={{ maxWidth: 260 }}
                  >
                    <option value="Master">Master Bus</option>
                    <option value="Bus A">Bus A (Music / Playback)</option>
                    <option value="Bus B">Bus B (Speech / Preacher)</option>
                    <option value="Headphones">Headphones Monitor</option>
                  </select>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '120px 1fr', alignItems: 'center', gap: 12, marginBottom: 14 }}>
                  <label style={{ textAlign: 'right', color: '#94a3b8' }}>Sample Rate:</label>
                  <select
                    className="vmix-select"
                    value={state.record.audioSampleRate ?? 48000}
                    onChange={(e) => dispatch({ type: 'record/set', settings: { audioSampleRate: Number(e.target.value) } })}
                    style={{ maxWidth: 260 }}
                  >
                    <option value={48000}>48000 Hz (Broadcast 48 kHz)</option>
                    <option value={44100}>44100 Hz (CD Audio 44.1 kHz)</option>
                    <option value={96000}>96000 Hz (Studio Master 96 kHz)</option>
                  </select>
                </div>
              </div>
            ) : (
              <div>
                {/* Filename Row */}
                <div style={{ display: 'grid', gridTemplateColumns: '100px 1fr', alignItems: 'center', gap: 12, marginBottom: 14 }}>
                  <label style={{ textAlign: 'right', color: '#cbd5e1', fontWeight: 500 }}>Filename:</label>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <input
                      type="text"
                      className="vmix-input"
                      value={
                        outputPath
                          ? `${outputPath}\\${filenamePrefix}`
                          : defaultRecordingsDir
                            ? `${defaultRecordingsDir}\\${filenamePrefix}`
                            : `C:\\OpenMix\\Recordings\\${filenamePrefix}`
                      }
                      readOnly
                      style={{ flex: 1, background: '#10141c', border: '1px solid #2e384d', height: 26 }}
                    />
                    <button
                      type="button"
                      className="vmix-btn-browse"
                      onClick={() => void handleBrowse()}
                      style={{ padding: '0 14px', height: 26, background: '#252e3e', border: '1px solid #3b475d', color: '#f1f5f9', borderRadius: 3, cursor: 'pointer' }}
                    >
                      Browse
                    </button>
                  </div>
                </div>

                {/* Prefix Row */}
                <div style={{ display: 'grid', gridTemplateColumns: '100px 1fr', alignItems: 'center', gap: 12, marginBottom: 14 }}>
                  <label style={{ textAlign: 'right', color: '#cbd5e1', fontWeight: 500 }}>Prefix:</label>
                  <input
                    type="text"
                    className="vmix-input"
                    value={filenamePrefix}
                    onChange={(e) => setFilenamePrefix(e.target.value)}
                    placeholder="e.g. OpenMix, Sunday_Service"
                    style={{ maxWidth: 380, height: 26, background: '#18202d', border: '1px solid #3b475d', color: '#f8fafc', padding: '0 8px', borderRadius: 3 }}
                  />
                </div>

                {/* Size (Resolution) */}
                <div style={{ display: 'grid', gridTemplateColumns: '100px 1fr', alignItems: 'center', gap: 12, marginBottom: 12 }}>
                  <label style={{ textAlign: 'right', color: '#cbd5e1' }}>Size:</label>
                  <select
                    className="vmix-select"
                    value={resKey}
                    onChange={(e) => {
                      const v = e.target.value
                      if (v === 'Match Output') {
                        setWidth(undefined)
                        setHeight(undefined)
                      } else {
                        const [w, h] = v.split('x').map(Number)
                        setWidth(w)
                        setHeight(h)
                      }
                    }}
                    style={{ height: 26, maxWidth: 380 }}
                  >
                    <option value="1920x1080">1920x1080</option>
                    <option value="1280x720">1280x720</option>
                    <option value="3840x2160">3840x2160 (4K UHD)</option>
                    <option value="2560x1440">2560x1440 (1440p)</option>
                    <option value="854x480">854x480 (480p SD)</option>
                    <option value="720x576">720x576 (PAL Broadcast)</option>
                    <option value="720x480">720x480 (NTSC Broadcast)</option>
                    <option value="1080x1920">1080x1920 (Vertical 9:16)</option>
                    <option value="720x1280">720x1280 (Vertical 720p)</option>
                    <option value="Match Output">Match Output ({state.output.width}x{state.output.height})</option>
                  </select>
                </div>

                {/* Frame Rate */}
                <div style={{ display: 'grid', gridTemplateColumns: '100px 1fr', alignItems: 'center', gap: 12, marginBottom: 12 }}>
                  <label style={{ textAlign: 'right', color: '#cbd5e1' }}>Frame Rate:</label>
                  <select
                    className="vmix-select"
                    value={fps ?? 'Match Output'}
                    onChange={(e) => {
                      const v = e.target.value
                      setFps(v === 'Match Output' ? undefined : Number(v))
                    }}
                    style={{ height: 26, maxWidth: 380 }}
                  >
                    <option value={50}>PAL 50p</option>
                    <option value={59.94}>NTSC 59.94p</option>
                    <option value={60}>60p</option>
                    <option value={50}>50p</option>
                    <option value={30}>30p</option>
                    <option value={29.97}>29.97p</option>
                    <option value={25}>25p</option>
                    <option value={24}>24p</option>
                    <option value="Match Output">Match Output ({state.output.fps}p)</option>
                  </select>
                </div>

                {/* Bit Rate */}
                <div style={{ display: 'grid', gridTemplateColumns: '100px 1fr', alignItems: 'center', gap: 12, marginBottom: 12 }}>
                  <label style={{ textAlign: 'right', color: '#cbd5e1' }}>Bit Rate:</label>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <select
                      className="vmix-select"
                      value={bitrateMbps}
                      onChange={(e) => setBitrateMbps(Number(e.target.value))}
                      style={{ height: 26, width: 220 }}
                    >
                      <option value={2}>2</option>
                      <option value={4}>4</option>
                      <option value={6}>6</option>
                      <option value={8}>8</option>
                      <option value={10}>10</option>
                      <option value={12}>12</option>
                      <option value={16}>16</option>
                      <option value={20}>20</option>
                      <option value={25}>25</option>
                      <option value={30}>30</option>
                      <option value={50}>50</option>
                      <option value={80}>80</option>
                    </select>
                    <span style={{ color: '#cbd5e1' }}>Mbps</span>
                  </div>
                </div>

                {/* Profile & Hardware Checkboxes */}
                <div style={{ display: 'grid', gridTemplateColumns: '100px 1fr', alignItems: 'center', gap: 12, marginBottom: 14 }}>
                  <label style={{ textAlign: 'right', color: '#cbd5e1' }}>Profile:</label>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 18 }}>
                    <select
                      className="vmix-select"
                      value={profile}
                      onChange={(e) => setProfile(e.target.value)}
                      style={{ height: 26, width: 170 }}
                    >
                      <option value="H264Baseline">H264Baseline</option>
                      <option value="H264Main">H264Main</option>
                      <option value="H264High">H264High</option>
                      <option value="HEVC">HEVC / H.265</option>
                      <option value="ProRes">Apple ProRes</option>
                      <option value="DNxHD">Avid DNxHD</option>
                    </select>

                    <label style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer', color: '#e2e8f0', fontSize: 12 }}>
                      <input
                        type="checkbox"
                        checked={useHardwareEncoder}
                        onChange={(e) => setUseHardwareEncoder(e.target.checked)}
                        style={{ cursor: 'pointer' }}
                      />
                      <span>Use Hardware Encoder</span>
                    </label>

                    <label style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer', color: '#e2e8f0', fontSize: 12 }}>
                      <input
                        type="checkbox"
                        checked={faultTolerant}
                        onChange={(e) => setFaultTolerant(e.target.checked)}
                        style={{ cursor: 'pointer' }}
                      />
                      <span>Fault Tolerant</span>
                    </label>
                  </div>
                </div>

                {/* Section Separator */}
                <div style={{ height: 1, background: '#283241', margin: '18px 0' }} />

                {/* Audio Master Checkbox + Dropdown */}
                <div style={{ display: 'grid', gridTemplateColumns: '100px 1fr', alignItems: 'center', gap: 12, marginBottom: 12 }}>
                  <label style={{ textAlign: 'right', color: '#cbd5e1' }}>Audio:</label>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <input
                      type="checkbox"
                      checked={audioEnabled}
                      onChange={(e) => setAudioEnabled(e.target.checked)}
                      style={{ cursor: 'pointer' }}
                    />
                    <select
                      className="vmix-select"
                      value={audioSource}
                      disabled={!audioEnabled}
                      onChange={(e) => setAudioSource(e.target.value)}
                      style={{ height: 26, width: 220, opacity: audioEnabled ? 1 : 0.5 }}
                    >
                      <option value="Master">Master</option>
                      <option value="Bus A">Bus A</option>
                      <option value="Bus B">Bus B</option>
                      <option value="Headphones">Headphones</option>
                    </select>
                  </div>
                </div>

                {/* Audio Delay */}
                <div style={{ display: 'grid', gridTemplateColumns: '100px 1fr', alignItems: 'center', gap: 12, marginBottom: 12 }}>
                  <label style={{ textAlign: 'right', color: '#cbd5e1' }}>Audio Delay:</label>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <input
                      type="number"
                      className="vmix-input"
                      value={audioDelayMs}
                      onChange={(e) => setAudioDelayMs(Number(e.target.value))}
                      style={{ height: 26, width: 140 }}
                    />
                    <span style={{ color: '#cbd5e1' }}>Milliseconds</span>
                  </div>
                </div>

                {/* Audio Bit Rate */}
                <div style={{ display: 'grid', gridTemplateColumns: '100px 1fr', alignItems: 'center', gap: 12, marginBottom: 12 }}>
                  <label style={{ textAlign: 'right', color: '#cbd5e1' }}>Audio Bit Rate:</label>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <select
                      className="vmix-select"
                      value={audioBitrateKbps}
                      onChange={(e) => setAudioBitrateKbps(Number(e.target.value))}
                      style={{ height: 26, width: 140 }}
                    >
                      <option value={64}>64</option>
                      <option value={96}>96</option>
                      <option value={128}>128</option>
                      <option value={160}>160</option>
                      <option value={192}>192</option>
                      <option value={256}>256</option>
                      <option value={320}>320</option>
                    </select>
                    <span style={{ color: '#cbd5e1' }}>Kbps</span>
                  </div>
                </div>

                {/* New File Every */}
                <div style={{ display: 'grid', gridTemplateColumns: '100px 1fr', alignItems: 'center', gap: 12, marginBottom: 12 }}>
                  <label style={{ textAlign: 'right', color: '#cbd5e1', whiteSpace: 'nowrap' }}>New File Every:</label>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <select
                      className="vmix-select"
                      value={splitMinutes}
                      onChange={(e) => setSplitMinutes(Number(e.target.value))}
                      style={{ height: 26, width: 140 }}
                    >
                      <option value={0}>None</option>
                      <option value={15}>15</option>
                      <option value={30}>30</option>
                      <option value={60}>60</option>
                      <option value={120}>120</option>
                    </select>
                    <span style={{ color: '#cbd5e1' }}>Minutes</span>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Footer Buttons matching vMix: Start, Stop, Settings on left; Help, OK, Cancel on right */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '12px 20px', background: '#12161f', borderTop: '1px solid #283241' }}>
          <div style={{ display: 'flex', gap: 8 }}>
            <button
              type="button"
              className={`vmix-dialog-btn ${isRecording ? 'vmix-dialog-btn--cancel' : 'vmix-dialog-btn--ok'}`}
              style={{ minWidth: 84, height: 30, fontWeight: 700, background: isRecording ? '#dc2626' : '#15803d', color: '#ffffff', border: 'none' }}
              onClick={() => {
                commitCurrentToState(activeChannelTab)
                if (isRecording) {
                  onStopRecording?.()
                } else {
                  onStartRecording?.()
                }
              }}
            >
              {isRecording ? 'Change' : 'Start'}
            </button>
            <button
              type="button"
              className="vmix-dialog-btn"
              disabled={!isRecording}
              style={{ minWidth: 84, height: 30, opacity: isRecording ? 1 : 0.5 }}
              onClick={() => onStopRecording?.()}
            >
              Stop
            </button>
            <button
              type="button"
              className="vmix-dialog-btn"
              style={{ minWidth: 84, height: 30 }}
              onClick={() => {
                onOpenSettings?.()
              }}
            >
              Settings
            </button>
          </div>

          <div style={{ display: 'flex', gap: 8 }}>
            <button
              type="button"
              className="vmix-dialog-btn"
              style={{ minWidth: 70, height: 30 }}
              onClick={() => {
                window.open?.('https://www.vmix.com/help29/RecordingSetup.html', '_blank')
              }}
            >
              Help
            </button>
            <button
              type="button"
              className="vmix-dialog-btn vmix-dialog-btn--ok"
              onClick={handleSave}
              style={{ minWidth: 84, height: 30, fontWeight: 600 }}
            >
              OK
            </button>
            <button
              type="button"
              className="vmix-dialog-btn"
              onClick={onClose}
              style={{ minWidth: 84, height: 30 }}
            >
              Cancel
            </button>
          </div>
        </div>
      </div>
    </DraggableModalWindow>
  )
}

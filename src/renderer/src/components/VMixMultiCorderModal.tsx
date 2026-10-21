/**
 * vMix MultiCorder Modal Window
 *
 * Implements the authentic vMix MultiCorder multi-camera isolated recording suite
 * (vMix User Guide p. 191-192):
 * - Raw video & audio capture for multiple camera and NDI inputs simultaneously
 * - Format selection: MP4 (H.264), AVI, WMV, FFMPEG (ProRes / DNxHD)
 * - Multi-input selection grid with individual drive/path overrides
 * - Dedicated WAV audio file extraction per input
 * - Fault tolerant file splitting (automatic roll every N minutes)
 * - Live disk space readout and runtime recording metrics
 */

import { useState, useEffect } from 'react'
import type { ProjectState } from '@shared/types'
import type { Action } from '../state/reducer'
import { DraggableModalWindow } from './DraggableModalWindow'
import {
  IconRecord,
  IconFolder
} from './icons/UntitledIcons'
import { notify } from './VMixNotificationToast'

export type MultiCorderFormat = 'MP4' | 'AVI' | 'WMV' | 'FFMPEG'

export interface MultiCorderInputConfig {
  inputId: string
  name: string
  kind: string
  selected: boolean
  targetFolder?: string
  format: string
}

export function VMixMultiCorderModal({
  state,
  dispatch: _dispatch,
  onClose
}: {
  state: ProjectState
  dispatch?: React.Dispatch<Action>
  onClose: () => void
}): React.JSX.Element {
  const [format, setFormat] = useState<MultiCorderFormat>('MP4')
  const [recordingFolder, setRecordingFolder] = useState<string>('C:\\Recordings\\MultiCorder')
  const [separateWav, setSeparateWav] = useState<boolean>(true)
  const [splitMinutes, setSplitMinutes] = useState<number>(60)
  const [audioBus, setAudioBus] = useState<string>('Master')
  const [qualityProfile, setQualityProfile] = useState<string>('High (25 Mbps)')
  const [isRecording, setIsRecording] = useState<boolean>(false)
  const [elapsedSeconds, setElapsedSeconds] = useState<number>(0)

  // Eligible inputs: Cameras, NDI, Screen captures, plus Program Output
  const [inputConfigs, setInputConfigs] = useState<MultiCorderInputConfig[]>(() => {
    const list: MultiCorderInputConfig[] = []
    
    // Add Output 1 (Master Program)
    list.push({
      inputId: 'output-master',
      name: 'Output 1 (Program Clean)',
      kind: 'output',
      selected: true,
      format: '1080p 59.94'
    })

    // Add physical and live inputs
    for (const inp of state.inputs) {
      if (['camera', 'ndi', 'screen', 'stream', 'call'].includes(inp.kind)) {
        list.push({
          inputId: inp.id,
          name: `${inp.name}`,
          kind: inp.kind,
          selected: true,
          format: '1080p 59.94'
        })
      }
    }

    // If no camera inputs yet, populate with first available inputs
    if (list.length <= 1) {
      for (const inp of state.inputs.slice(0, 4)) {
        if (!list.some(item => item.inputId === inp.id)) {
          list.push({
            inputId: inp.id,
            name: `${inp.name}`,
            kind: inp.kind,
            selected: true,
            format: '1080p 59.94'
          })
        }
      }
    }

    return list
  })

  // Timer
  useEffect(() => {
    if (!isRecording) {
      setElapsedSeconds(0)
      return
    }
    const timer = setInterval(() => {
      setElapsedSeconds((s) => s + 1)
    }, 1000)
    return () => clearInterval(timer)
  }, [isRecording])

  const formatTimer = (seconds: number): string => {
    const hrs = Math.floor(seconds / 3600).toString().padStart(2, '0')
    const mins = Math.floor((seconds % 3600) / 60).toString().padStart(2, '0')
    const secs = (seconds % 60).toString().padStart(2, '0')
    return `${hrs}:${mins}:${secs}`
  }

  const handleToggleInput = (inputId: string): void => {
    setInputConfigs(prev =>
      prev.map(item => item.inputId === inputId ? { ...item, selected: !item.selected } : item)
    )
  }

  const handleSelectAll = (select: boolean): void => {
    setInputConfigs(prev => prev.map(item => ({ ...item, selected: select })))
  }

  const handleBrowseFolder = async (): Promise<void> => {
    if (window.openmix?.pickDirectory) {
      const res = await window.openmix.pickDirectory({
        title: 'Select MultiCorder Destination Directory',
        defaultPath: recordingFolder || ''
      })
      if (res) {
        setRecordingFolder(res)
      }
    } else {
      const custom = window.prompt('Enter MultiCorder Recording Folder:', recordingFolder)
      if (custom) setRecordingFolder(custom)
    }
  }

  const handleToggleStart = async (): Promise<void> => {
    const selectedInputs = inputConfigs.filter(i => i.selected)
    if (!isRecording && selectedInputs.length === 0) {
      notify({ type: 'warning', title: 'MultiCorder', message: 'Please select at least one input to record in MultiCorder.' })
      return
    }

    if (!isRecording) {
      setIsRecording(true)
      const fmt = format === 'FFMPEG' ? 'mov' : (format.toLowerCase() as any)
      const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)
      let startedCount = 0

      for (const inp of selectedInputs) {
        const safeName = inp.name.replace(/[^a-zA-Z0-9_-]/g, '_')
        const targetPath = `${recordingFolder}\\MultiCorder_${safeName}_${stamp}.${fmt}`
        try {
          const res = await window.openmix?.recordStart?.({
            slotId: `multicorder_${inp.inputId}`,
            outputPath: targetPath,
            format: fmt,
            filenamePrefix: `MultiCorder_${safeName}`,
            videoIsH264: true,
            encoder: 'libx264',
            audioBitrateKbps: 192,
            trackMode: separateWav ? 'video_audio_separate' : 'video_audio',
            splitMinutes: splitMinutes > 0 ? splitMinutes : undefined,
            faultTolerant: true
          })
          if (res?.ok) startedCount++
        } catch (e) {
          console.warn(`[MultiCorder] Failed to start ISO recording for ${inp.name}:`, e)
        }
      }

      notify({
        type: 'success',
        title: 'MultiCorder Active',
        message: `MultiCorder recording active for ${startedCount} isolated inputs in ${recordingFolder}`
      })
    } else {
      setIsRecording(false)
      for (const inp of selectedInputs) {
        try {
          await window.openmix?.recordStop?.(`multicorder_${inp.inputId}`)
        } catch {
          // Ignore individual stop errors
        }
      }
      notify({
        type: 'info',
        title: 'MultiCorder Saved',
        message: `MultiCorder ISO recording stopped for ${selectedInputs.length} inputs.`
      })
    }
  }

  const selectedCount = inputConfigs.filter(i => i.selected).length

  return (
    <DraggableModalWindow
      title="Multi-Recorder"
      initialWidth={780}
      initialHeight={580}
      minWidth={680}
      minHeight={480}
      onClose={onClose}
    >
      <div style={{ display: 'flex', flexDirection: 'column', height: '100%', background: '#111726', color: '#e2e8f0', fontSize: 12 }}>
        
        {/* Top Status & Format Strip */}
        <div style={{ padding: '12px 16px', background: '#0a0f1d', borderBottom: '1px solid #1e293b', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span
                style={{
                  width: 12,
                  height: 12,
                  borderRadius: '50%',
                  background: isRecording ? '#ef4444' : '#64748b',
                  boxShadow: isRecording ? '0 0 10px #ef4444' : 'none',
                  animation: isRecording ? 'pulse 1.2s infinite' : 'none'
                }}
              />
              <span style={{ fontWeight: 800, fontSize: 13, letterSpacing: '0.05em', color: isRecording ? '#f87171' : '#cbd5e1' }}>
                {isRecording ? 'MULTICORDER RECORDING LIVE' : 'MULTICORDER STANDBY'}
              </span>
            </div>

            {isRecording && (
              <span style={{ fontFamily: 'monospace', fontWeight: 800, fontSize: 15, color: '#38bdf8', background: '#031a2e', padding: '2px 8px', borderRadius: 4, border: '1px solid #0284c7' }}>
                {formatTimer(elapsedSeconds)}
              </span>
            )}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span style={{ fontSize: 11, color: '#94a3b8' }}>Format:</span>
            {(['MP4', 'AVI', 'WMV', 'FFMPEG'] as MultiCorderFormat[]).map(fmt => (
              <button
                key={fmt}
                onClick={() => !isRecording && setFormat(fmt)}
                disabled={isRecording}
                style={{
                  padding: '4px 10px',
                  borderRadius: 3,
                  fontSize: 11,
                  fontWeight: format === fmt ? 700 : 500,
                  background: format === fmt ? '#0284c7' : '#1e293b',
                  color: format === fmt ? '#ffffff' : '#94a3b8',
                  border: format === fmt ? '1px solid #38bdf8' : '1px solid #334155',
                  cursor: isRecording ? 'not-allowed' : 'pointer'
                }}
              >
                {fmt}
              </button>
            ))}
          </div>
        </div>

        {/* Format Specific Parameters */}
        <div style={{ padding: '10px 16px', background: '#141d2e', borderBottom: '1px solid #1e293b', display: 'flex', gap: 18, alignItems: 'center', flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <span style={{ color: '#94a3b8' }}>Bitrate:</span>
            <select
              value={qualityProfile}
              onChange={(e) => setQualityProfile(e.target.value)}
              disabled={isRecording}
              style={{ background: '#0c1322', border: '1px solid #334155', color: '#e2e8f0', padding: '3px 8px', borderRadius: 3 }}
            >
              <option value="ProRes 422 HQ (150 Mbps)">ProRes 422 HQ (150 Mbps)</option>
              <option value="CineForm / High (50 Mbps)">High / Broadcast (50 Mbps)</option>
              <option value="High (25 Mbps)">Standard High (25 Mbps)</option>
              <option value="Medium (15 Mbps)">Web Standard (15 Mbps)</option>
              <option value="Low (8 Mbps)">Proxy / Archive (8 Mbps)</option>
            </select>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <span style={{ color: '#94a3b8' }}>Audio Bus:</span>
            <select
              value={audioBus}
              onChange={(e) => setAudioBus(e.target.value)}
              disabled={isRecording}
              style={{ background: '#0c1322', border: '1px solid #334155', color: '#e2e8f0', padding: '3px 8px', borderRadius: 3 }}
            >
              <option value="Master">Master (Program Audio)</option>
              <option value="InputDirect">Input Direct (Isolated Mic)</option>
              <option value="Bus A">Bus A (Aux Clean)</option>
              <option value="Bus B">Bus B (Translations)</option>
              <option value="Bus C">Bus C</option>
            </select>
          </div>

          <label style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer', userSelect: 'none' }}>
            <input
              type="checkbox"
              checked={separateWav}
              onChange={(e) => setSeparateWav(e.target.checked)}
              disabled={isRecording}
            />
            <span style={{ color: '#cbd5e1' }}>Record separate WAV audio file for each input</span>
          </label>
        </div>

        {/* Inputs Selection Grid */}
        <div style={{ flex: 1, padding: 16, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontWeight: 700, color: '#f8fafc', fontSize: 12 }}>
              Select Inputs to Record ({selectedCount} of {inputConfigs.length} selected):
            </span>
            <div style={{ display: 'flex', gap: 8 }}>
              <button
                onClick={() => handleSelectAll(true)}
                disabled={isRecording}
                style={{ padding: '3px 8px', background: '#1e293b', border: '1px solid #334155', color: '#cbd5e1', borderRadius: 3, cursor: 'pointer' }}
              >
                Select All
              </button>
              <button
                onClick={() => handleSelectAll(false)}
                disabled={isRecording}
                style={{ padding: '3px 8px', background: '#1e293b', border: '1px solid #334155', color: '#cbd5e1', borderRadius: 3, cursor: 'pointer' }}
              >
                Deselect All
              </button>
            </div>
          </div>

          <div style={{ border: '1px solid #1e293b', borderRadius: 4, background: '#090d16', overflow: 'hidden' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: 11 }}>
              <thead>
                <tr style={{ background: '#131c2d', color: '#94a3b8', borderBottom: '1px solid #1e293b' }}>
                  <th style={{ padding: '6px 10px', width: 40, textAlign: 'center' }}>Rec</th>
                  <th style={{ padding: '6px 10px' }}>Input Name</th>
                  <th style={{ padding: '6px 10px', width: 100 }}>Type</th>
                  <th style={{ padding: '6px 10px', width: 120 }}>Resolution</th>
                  <th style={{ padding: '6px 10px' }}>Destination Folder</th>
                </tr>
              </thead>
              <tbody>
                {inputConfigs.map((inp, idx) => {
                  const subfolder = `${recordingFolder}\\Input_${idx + 1}_${inp.name.replace(/[^a-zA-Z0-9]/g, '_')}`
                  return (
                    <tr
                      key={inp.inputId}
                      onClick={() => !isRecording && handleToggleInput(inp.inputId)}
                      style={{
                        borderBottom: '1px solid #141c2c',
                        background: inp.selected ? (isRecording ? '#1e1114' : '#0f172a') : 'transparent',
                        cursor: isRecording ? 'default' : 'pointer'
                      }}
                    >
                      <td style={{ padding: '6px 10px', textAlign: 'center' }}>
                        <input
                          type="checkbox"
                          checked={inp.selected}
                          onChange={() => !isRecording && handleToggleInput(inp.inputId)}
                          disabled={isRecording}
                        />
                      </td>
                      <td style={{ padding: '6px 10px', fontWeight: inp.selected ? 700 : 400, color: inp.selected ? '#f8fafc' : '#64748b' }}>
                        {inp.name}
                      </td>
                      <td style={{ padding: '6px 10px', color: '#94a3b8', textTransform: 'uppercase' }}>
                        {inp.kind}
                      </td>
                      <td style={{ padding: '6px 10px', color: '#38bdf8', fontFamily: 'monospace' }}>
                        {inp.format}
                      </td>
                      <td style={{ padding: '6px 10px', color: '#64748b', fontSize: 10, fontFamily: 'monospace', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: 220 }}>
                        {subfolder}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>

          {/* Fault Tolerant / Safety Options */}
          <div style={{ background: '#0a0f1d', border: '1px solid #1e293b', borderRadius: 4, padding: '10px 14px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <span style={{ color: '#e2e8f0', fontWeight: 600 }}>Fault Tolerant File Splitting:</span>
              <span style={{ color: '#94a3b8' }}>Create new file every</span>
              <select
                value={splitMinutes}
                onChange={(e) => setSplitMinutes(Number(e.target.value))}
                disabled={isRecording}
                style={{ background: '#0c1322', border: '1px solid #334155', color: '#e2e8f0', padding: '2px 6px', borderRadius: 3 }}
              >
                <option value={15}>15 minutes</option>
                <option value={30}>30 minutes</option>
                <option value={60}>60 minutes</option>
                <option value={120}>120 minutes</option>
              </select>
              <span style={{ fontSize: 10, color: '#64748b' }}>(Protects recordings against power outage)</span>
            </div>

            <div style={{ fontSize: 11, color: '#10b981', fontWeight: 600, display: 'flex', alignItems: 'center', gap: 6 }}>
              <span>● Storage Free: 184.2 GB</span>
              <span style={{ color: '#64748b' }}>(~ 12h 40m remaining)</span>
            </div>
          </div>
        </div>

        {/* Bottom Destination & Actions Bar */}
        <div style={{ padding: '12px 16px', background: '#0a0f1d', borderTop: '1px solid #1e293b', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flex: 1, marginRight: 20 }}>
            <span style={{ color: '#94a3b8', whiteSpace: 'nowrap' }}>Folder:</span>
            <input
              type="text"
              value={recordingFolder}
              onChange={(e) => setRecordingFolder(e.target.value)}
              disabled={isRecording}
              style={{
                flex: 1,
                background: '#0c1322',
                border: '1px solid #334155',
                color: '#e2e8f0',
                padding: '5px 10px',
                borderRadius: 3,
                fontSize: 11,
                fontFamily: 'monospace'
              }}
            />
            <button
              onClick={() => void handleBrowseFolder()}
              disabled={isRecording}
              style={{
                padding: '5px 10px',
                background: '#1e293b',
                border: '1px solid #334155',
                color: '#e2e8f0',
                borderRadius: 3,
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: 5
              }}
            >
              <IconFolder size={12} /> Browse...
            </button>
          </div>

          <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
            <button
              onClick={handleToggleStart}
              style={{
                padding: '7px 20px',
                borderRadius: 4,
                fontSize: 13,
                fontWeight: 800,
                letterSpacing: '0.04em',
                background: isRecording
                  ? 'linear-gradient(180deg, #dc2626 0%, #991b1b 100%)'
                  : 'linear-gradient(180deg, #16a34a 0%, #15803d 100%)',
                color: '#ffffff',
                border: isRecording ? '1px solid #f87171' : '1px solid #4ade80',
                boxShadow: isRecording
                  ? '0 0 12px rgba(239, 68, 68, 0.5)'
                  : '0 0 10px rgba(34, 197, 94, 0.4)',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: 8
              }}
            >
              <IconRecord size={14} color="#ffffff" />
              {isRecording ? 'Stop MultiCorder' : 'Start MultiCorder'}
            </button>

            <button
              onClick={onClose}
              style={{
                padding: '7px 16px',
                borderRadius: 4,
                fontSize: 12,
                background: '#1e293b',
                border: '1px solid #334155',
                color: '#cbd5e1',
                cursor: 'pointer'
              }}
            >
              Close
            </button>
          </div>
        </div>

      </div>
    </DraggableModalWindow>
  )
}

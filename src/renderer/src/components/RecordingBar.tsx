import { useCallback, useEffect, useRef, useState } from 'react'
import type { ProjectState } from '@shared/types'
import type { EncoderInfo } from '@shared/bridge'
import { formatChord } from '@engine/shortcuts'
import type { Engine } from '../state/useEngine'
import { ProgramRecorder, planRecorder } from '../media/recorder'

interface RunState {
  running: boolean
  error?: string
  /** Where the current recording is being written. */
  path?: string
  /** When the current run started, for the elapsed display. */
  startedAt?: number
}

/**
 * Recording and streaming controls, and the code that drives them.
 *
 * The program canvas stream is created here because it is the one place that
 * needs both the engine (for the canvas) and the recorder. Audio comes from the
 * WebAudio record destination, so the muxed output carries the live mix.
 */
export function RecordingBar({
  state,
  engine
}: {
  state: ProjectState
  engine: Engine
}): React.JSX.Element {
  const recorderRef = useRef<ProgramRecorder | null>(null)
  const streamRecorderRef = useRef<ProgramRecorder | null>(null)
  const [record, setRecord] = useState<RunState>({ running: false })
  const [stream, setStream] = useState<RunState>({ running: false })
  const [encoders, setEncoders] = useState<EncoderInfo | null>(null)
  const [elapsed, setElapsed] = useState(0)
  const [busy, setBusy] = useState(false)
  const stateRef = useRef(state)
  stateRef.current = state

  useEffect(() => {
    void window.openmix
      .detectEncoders()
      .then(setEncoders)
      .catch(() => undefined)
  }, [])

  useEffect(() => {
    if (!window.openmix?.onOutputEnded) return
    const unsubscribe = window.openmix.onOutputEnded(({ kind, error }) => {
      if (kind === 'record' && recorderRef.current) {
        recorderRef.current.stop().catch(() => undefined)
        recorderRef.current = null
        setRecord({ running: false, error })
      } else if (kind === 'stream' && streamRecorderRef.current) {
        streamRecorderRef.current.stop().catch(() => undefined)
        streamRecorderRef.current = null
        setStream({ running: false, error })
      }
    })
    return () => unsubscribe()
  }, [])

  /** The program canvas plus the mixed audio track. */
  const captureProgramStream = useCallback((): MediaStream | null => {
    const canvas = engine.getProgramCanvas()
    if (!canvas) return null
    const fps = stateRef.current.output.fps
    const video = canvas.captureStream(fps)
    const videoTrack = video.getVideoTracks()[0] as (MediaStreamTrack & { requestFrame?: () => void }) | undefined
    try {
      videoTrack?.requestFrame?.()
    } catch {
      // Ignore
    }
    const audioGetter = (
      window as unknown as { __openmixAudioStream?: () => MediaStream | null }
    ).__openmixAudioStream
    const audio = audioGetter?.() ?? null
    if (audio) {
      for (const track of audio.getAudioTracks()) video.addTrack(track)
    }
    return video
  }, [engine])

  const startRecording = useCallback(async () => {
    if (recorderRef.current) return
    setBusy(true)
    try {
      const audioTarget = (
        window as unknown as { __openmixAudio?: { resume: () => Promise<void>; state: string } }
      ).__openmixAudio
      if (audioTarget && audioTarget.state === 'suspended') {
        await audioTarget.resume().catch(() => undefined)
      }

      const stream = captureProgramStream()
      if (!stream) throw new Error('The program output is not ready yet.')

      const plan = planRecorder()
      const current = stateRef.current
      const start = await window.openmix.recordStart({
        outputPath: current.record.outputPath,
        format: current.record.format,
        videoIsH264: plan.videoIsH264,
        encoder: encoders?.preferred ?? 'libx264',
        audioBitrateKbps: 192
      })
      if (!start.ok) throw new Error(start.error ?? 'Recording could not start.')

      const recorder = new ProgramRecorder()
      recorder.start({
        stream,
        videoBitsPerSecond: qualityToBitrate(current),
        audioBitsPerSecond: 192_000,
        onChunk: (chunk) => window.openmix.recordChunk(chunk),
        onError: (error) => {
          setRecord((previous) => ({ ...previous, running: false, error: error.message }))
          void window.openmix.recordStop()
          recorderRef.current = null
        }
      })
      recorderRef.current = recorder
      setRecord({ running: true, path: start.path, startedAt: Date.now() })
    } catch (error) {
      setRecord({ running: false, error: error instanceof Error ? error.message : String(error) })
      // The encoder may already be waiting for input; make sure it is released.
      await window.openmix.recordStop().catch(() => undefined)
    } finally {
      setBusy(false)
    }
  }, [captureProgramStream, encoders])

  const stopRecording = useCallback(async () => {
    const recorder = recorderRef.current
    setBusy(true)
    try {
      await recorder?.stop()
      recorderRef.current = null
      const result = await window.openmix.recordStop()
      if (result.ok) {
        setRecord({ running: false, path: result.path })
      } else {
        setRecord({ running: false, error: result.error })
      }
    } finally {
      setBusy(false)
    }
  }, [])

  const startStreaming = useCallback(async () => {
    if (streamRecorderRef.current) return
    setBusy(true)
    try {
      const stream = captureProgramStream()
      if (!stream) throw new Error('The program output is not ready yet.')

      const plan = planRecorder()
      const current = stateRef.current
      const start = await window.openmix.streamStart({
        url: current.stream.url,
        streamKey: current.stream.streamKey,
        videoIsH264: plan.videoIsH264,
        encoder: encoders?.preferred ?? 'libx264',
        videoBitrateKbps: current.stream.videoBitrate,
        audioBitrateKbps: current.stream.audioBitrate
      })
      if (!start.ok) throw new Error(start.error ?? 'Streaming could not start.')

      const recorder = new ProgramRecorder()
      recorder.start({
        stream,
        videoBitsPerSecond: current.stream.videoBitrate * 1000,
        audioBitsPerSecond: current.stream.audioBitrate * 1000,
        onChunk: (chunk) => window.openmix.streamChunk(chunk),
        onError: (error) => {
          setStream((previous) => ({ ...previous, running: false, error: error.message }))
          void window.openmix.streamStop()
          streamRecorderRef.current = null
        }
      })
      streamRecorderRef.current = recorder
      setStream({ running: true, startedAt: Date.now() })
    } catch (error) {
      setStream({ running: false, error: error instanceof Error ? error.message : String(error) })
      await window.openmix.streamStop().catch(() => undefined)
    } finally {
      setBusy(false)
    }
  }, [captureProgramStream, encoders])

  const stopStreaming = useCallback(async () => {
    const recorder = streamRecorderRef.current
    setBusy(true)
    try {
      await recorder?.stop()
      streamRecorderRef.current = null
      const result = await window.openmix.streamStop()
      setStream(result.ok ? { running: false } : { running: false, error: result.error })
    } finally {
      setBusy(false)
    }
  }, [])

  const snapshot = useCallback(async () => {
    const canvas = engine.getProgramCanvas()
    if (!canvas) return
    const dataUrl = canvas.toDataURL('image/png')
    const base64 = dataUrl.split(',')[1] ?? ''
    const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0))
    const result = await window.openmix.saveSnapshot({
      data: bytes,
      directory: stateRef.current.record.outputPath
    })
    if (!result.ok) setRecord((previous) => ({ ...previous, error: result.error }))
  }, [engine])

  /** Keyboard shortcuts arrive as an event so this component owns output state. */
  useEffect(() => {
    const onShortcut = (event: Event): void => {
      const detail = (event as CustomEvent<string>).detail
      if (detail === 'ctrl+r') {
        void (recorderRef.current ? stopRecording() : startRecording())
      } else if (detail === 'ctrl+s') {
        void (streamRecorderRef.current ? stopStreaming() : startStreaming())
      } else if (detail === 'ctrl+p') {
        void snapshot()
      }
    }
    window.addEventListener('openmix:output-shortcut', onShortcut)
    return () => window.removeEventListener('openmix:output-shortcut', onShortcut)
  }, [startRecording, stopRecording, startStreaming, stopStreaming, snapshot])

  /** Warn before closing while an output is running. */
  useEffect(() => {
    const onBeforeUnload = (event: BeforeUnloadEvent): void => {
      if (recorderRef.current || streamRecorderRef.current) {
        event.preventDefault()
        event.returnValue = ''
      }
    }
    window.addEventListener('beforeunload', onBeforeUnload)
    return () => window.removeEventListener('beforeunload', onBeforeUnload)
  }, [])

  useEffect(() => {
    if (!record.running && !stream.running) return
    const started = record.running ? record.startedAt : stream.startedAt
    const timer = window.setInterval(() => {
      setElapsed(started ? Math.floor((Date.now() - started) / 1000) : 0)
    }, 500)
    return () => window.clearInterval(timer)
  }, [record.running, record.startedAt, stream.running, stream.startedAt])

  const ffmpegMissing = encoders && !encoders.ffmpegPath

  return (
    <div className="transport" style={{ borderTop: '1px solid var(--line)' }}>
      <button
        className={record.running ? 'is-danger' : ''}
        disabled={busy || Boolean(ffmpegMissing)}
        onClick={() => void (record.running ? stopRecording() : startRecording())}
        title={`${formatChord('ctrl+r')} — record the program output`}
      >
        {record.running ? '■ Stop recording' : '● Record'}
      </button>

      <button
        className={stream.running ? 'is-danger' : ''}
        disabled={busy || Boolean(ffmpegMissing)}
        onClick={() => void (stream.running ? stopStreaming() : startStreaming())}
        title={`${formatChord('ctrl+s')} — stream the program output`}
      >
        {stream.running ? '■ Stop stream' : '▲ Stream'}
      </button>

      <button onClick={() => void snapshot()} title={`${formatChord('ctrl+p')} — save a PNG still`}>
        Snapshot
      </button>

      {(record.running || stream.running) && (
        <span className="topper__status">
          <span className="mixer__meter" style={{ width: 46, display: 'inline-block' }}>
            <span
              className="mixer__meter-fill"
              style={{ width: '100%', background: 'var(--program)' }}
            />
          </span>
          {formatElapsed(elapsed)}
        </span>
      )}

      <div className="grow" />

      {record.error && <span className="notice notice--error" style={{ margin: 0 }}>{record.error}</span>}
      {stream.error && <span className="notice notice--error" style={{ margin: 0 }}>{stream.error}</span>}

      {record.path && !record.running && !record.error && (
        <button
          onClick={() => void window.openmix.revealInFolder(record.path!)}
          title={record.path}
        >
          Show last recording
        </button>
      )}

      {ffmpegMissing && (
        <span className="notice notice--warn" style={{ margin: 0 }}>
          ffmpeg not found — recording and streaming are disabled
        </span>
      )}

      {encoders?.ffmpegPath && (
        <span className="topper__status" style={{ color: 'var(--text-faint)' }}>
          {encoders.preferred}
          {encoders.hardware ? ' (GPU)' : ' (CPU)'}
        </span>
      )}
    </div>
  )
}

function qualityToBitrate(state: ProjectState): number {
  if (state.record.customBitrateKbps && state.record.customBitrateKbps > 0) {
    return state.record.customBitrateKbps * 1000
  }
  const quality = state.record.quality ?? 'high'
  const perPixel: Record<string, number> = { lossless: 0.25, high: 0.12, medium: 0.07, low: 0.04 }
  const rate = perPixel[quality] ?? 0.12
  const width = state.record.width ?? state.output.width
  const height = state.record.height ?? state.output.height
  const fps = state.record.fps ?? state.output.fps
  const pixels = width * height
  const fpsScale = fps / 30
  return Math.round(pixels * rate * fpsScale)
}

function formatElapsed(seconds: number): string {
  const hours = Math.floor(seconds / 3600)
  const minutes = Math.floor((seconds % 3600) / 60)
  const secs = seconds % 60
  const pad = (value: number): string => String(value).padStart(2, '0')
  return hours > 0 ? `${hours}:${pad(minutes)}:${pad(secs)}` : `${minutes}:${pad(secs)}`
}

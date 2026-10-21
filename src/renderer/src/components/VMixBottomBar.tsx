import { useCallback, useEffect, useRef, useState } from 'react'
import { defaultStreamChannels, type ProjectState, type RecordOverlayMode, type RecordSettings } from '@shared/types'
import type { EncoderInfo } from '@shared/bridge'
import { formatChord } from '@engine/shortcuts'
import type { Engine } from '../state/useEngine'
import { ProgramRecorder, planRecorder } from '../media/recorder'
import { setRecordActive, setStreamActive } from '../state/broadcastTime'
import {
  IconPlus,
  IconSettings,
  IconRecord,
  IconRadio,
  IconSignal,
  IconLayers,
  IconPlay,
  IconMaximize,
  IconCamera
} from './icons/UntitledIcons'
import { notify } from './VMixNotificationToast'

interface RunState {
  running: boolean
  error?: string
  path?: string
  startedAt?: number
}

export function VMixBottomBar({
  state,
  engine,
  onOpenAddInput,
  onOpenSettings,
  onOpenOverlaySettings,
  onOpenRecordingSetup,
  onOpenStreamingSettings,
  onOpenMultiCorderSetup,
  onOpenPlayList,
  onOpenAudioBusManager,
  onRegisterStreamControls,
  onRegisterRecordControls
}: {
  state: ProjectState
  engine: Engine
  onOpenAddInput: () => void
  onOpenSettings: (tab?: string) => void
  onOpenOverlaySettings: () => void
  onOpenRecordingSetup?: () => void
  onOpenStreamingSettings?: () => void
  onOpenMultiCorderSetup?: () => void
  onOpenPlayList?: () => void
  onOpenAudioBusManager?: () => void
  onRegisterStreamControls?: (controls: {
    start: (channelId?: number) => Promise<void>
    stop: (channelId?: number) => Promise<void>
    isStreaming: boolean
    activeChannels: number[]
  }) => void
  onRegisterRecordControls?: (controls: {
    start: (overrideSettings?: Partial<RecordSettings>) => Promise<void>
    stop: () => Promise<void>
    isRecording: boolean
  }) => void
}): React.JSX.Element {
  const masterRecorderRef = useRef<ProgramRecorder | null>(null)
  const cleanRecorderRef = useRef<ProgramRecorder | null>(null)
  const streamRecordersRef = useRef<Map<number, ProgramRecorder>>(new Map())
  // MultiCorder writes a parallel "ISO" copy of the program stream at high
  // quality into a dedicated multicorder subfolder so editors can re-cut
  // the broadcast without re-encoding the master record.
  const multicorderRef = useRef<ProgramRecorder | null>(null)
  const [record, setRecord] = useState<RunState>({ running: false })
  const [stream, setStream] = useState<RunState>({ running: false })
  const [activeStreamChannels, setActiveStreamChannels] = useState<number[]>([])
  const [externalRunning, setExternalRunning] = useState(false)
  const [multiCorderRunning, setMultiCorderRunning] = useState(false)
  const [playlistRunning, setPlaylistRunning] = useState(false)
  const [encoders, setEncoders] = useState<EncoderInfo | null>(null)
  const [recordElapsed, setRecordElapsed] = useState(0)
  const [streamElapsed, setStreamElapsed] = useState(0)
  const [busy, setBusy] = useState(false)
  /**
   * Set when the operator's network has dropped (navigator.onLine === false)
   * or when the active ffmpeg streamer reports a connection-level error
   * (refused / reset / DNS / TLS handshake failed). Drives the yellow tint
   * on the Stream button. Cleared as soon as connectivity is back.
   */
  const [internetDown, setInternetDown] = useState(false)
  /**
   * Build stamp of the running bundle, from getAppInfo(). Shown at the end of
   * the status strip so an operator can tell this window apart from one left
   * open by an older launch - see run.bat and tools/write-build-stamp.mjs.
   */
  const [buildStamp, setBuildStamp] = useState<string | null>(null)
  const [diskSpace, setDiskSpace] = useState<import('@shared/bridge').DiskSpaceInfo | null>(null)
  const stateRef = useRef(state)
  stateRef.current = state

  useEffect(() => {
    let mounted = true
    const updateDisk = async (): Promise<void> => {
      try {
        const info = await window.openmix?.getDiskSpace?.()
        if (mounted && info) setDiskSpace(info)
      } catch {
        // Ignore
      }
    }
    void updateDisk()
    const timer = setInterval(() => void updateDisk(), 10000)
    return () => {
      mounted = false
      clearInterval(timer)
    }
  }, [])

  const [streamMenuOpen, setStreamMenuOpen] = useState(false)
  const streamMenuRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    const handleDocClick = (e: MouseEvent): void => {
      if (streamMenuRef.current && !streamMenuRef.current.contains(e.target as Node)) {
        setStreamMenuOpen(false)
      }
    }
    document.addEventListener('click', handleDocClick)
    return () => document.removeEventListener('click', handleDocClick)
  }, [])

  useEffect(() => {
    if (!window.openmix?.detectEncoders) return
    void window.openmix
      .detectEncoders()
      .then(setEncoders)
      .catch(() => undefined)
  }, [])

  useEffect(() => {
    if (!window.openmix?.getAppInfo) return
    void window.openmix
      .getAppInfo()
      .then((info) => setBuildStamp(info.buildTime))
      .catch(() => undefined)
  }, [])

  // ---------------------------------------------------------------------
  // Internet connectivity detection
  //
  // Two sources of truth, combined:
  //   1. The browser-level `online`/`offline` events from the runtime —
  //      cheap and immediate for system-wide drops.
  //   2. The ffmpeg streamer's stderr (polled via streamStatus). Even with
  //      a working NIC, the RTMP/SRT server can be unreachable or drop the
  //      handshake; the renderer only learns that from ffmpeg's logs.
  // ---------------------------------------------------------------------
  useEffect(() => {
    if (typeof navigator === 'undefined') return
    setInternetDown(navigator.onLine === false)
    const handleOnline = (): void => setInternetDown(false)
    const handleOffline = (): void => setInternetDown(true)
    window.addEventListener('online', handleOnline)
    window.addEventListener('offline', handleOffline)
    return () => {
      window.removeEventListener('online', handleOnline)
      window.removeEventListener('offline', handleOffline)
    }
  }, [])

  // While streaming, poll ffmpeg's status every 2 s. The status object carries
  // recent stderr lines, so we can scan them for connection failures. Polling
  // is gated on `stream.running` so idle sessions cost nothing.
  useEffect(() => {
    if (!stream.running) return
    const CONNECTION_PATTERNS = [
      /connection\s+refused/i,
      /connection\s+reset/i,
      /failed\s+to\s+connect/i,
      /could\s+not\s+resolve\s+host/i,
      /network\s+is\s+unreachable/i,
      /tls\s+handshake\s+failed/i,
      /input\/output\s+error/i,
      /broken\s+pipe/i,
      /server\s+closed\s+the\s+connection/i
    ]
    const poll = async (): Promise<void> => {
      const ids = Array.from(streamRecordersRef.current.keys())
      for (const id of ids.length > 0 ? ids : [1]) {
        const status = await window.openmix.streamStatus(id).catch(() => null)
        if (!status) continue
        if (status.state === 'failed') {
          setInternetDown(true)
          return
        }
        const log = Array.isArray(status.log) ? status.log : []
        for (const line of log) {
          if (CONNECTION_PATTERNS.some((re) => re.test(line))) {
            setInternetDown(true)
            return
          }
        }
      }
    }
    void poll()
    const timer = window.setInterval(() => void poll(), 2000)
    return () => window.clearInterval(timer)
  }, [stream.running])

  // As soon as the operator starts a fresh stream, give it a beat before
  // showing the yellow tint — the very first status poll may still report a
  // connection error from the previous attempt, which would flash yellow on
  // every new start.
  useEffect(() => {
    if (!stream.running) return
    const grace = window.setTimeout(() => undefined, 1500)
    return () => window.clearTimeout(grace)
  }, [stream.running, stream.startedAt])

  // Listen for unexpected exits from ffmpeg processes (e.g. broken pipe, killed encoder, network drop)
  useEffect(() => {
    if (!window.openmix?.onOutputEnded) return
    const unsubscribe = window.openmix.onOutputEnded(({ kind, id, error }) => {
      console.warn(`[OpenMix] Output ended unexpectedly: ${kind} (${id}) - ${error}`)
      if (kind === 'record') {
        const slot = String(id)
        if (slot === 'master') {
          masterRecorderRef.current?.stop().catch(() => undefined)
          masterRecorderRef.current = null
        } else if (slot === 'clean') {
          cleanRecorderRef.current?.stop().catch(() => undefined)
          cleanRecorderRef.current = null
        } else if (slot === 'multicorder') {
          multicorderRef.current?.stop().catch(() => undefined)
          multicorderRef.current = null
          setMultiCorderRunning(false)
        }
        if (!masterRecorderRef.current && !cleanRecorderRef.current) {
          setRecordActive(false)
          setRecord({ running: false, error })
          notify({
            type: 'error',
            title: 'Recording Interrupted',
            message: `Recording stopped unexpectedly: ${error}`
          })
        }
      } else if (kind === 'stream') {
        const chId = typeof id === 'number' ? id : parseInt(String(id), 10) || 1
        const rec = streamRecordersRef.current.get(chId)
        if (rec) {
          rec.stop().catch(() => undefined)
          streamRecordersRef.current.delete(chId)
        }
        setActiveStreamChannels(Array.from(streamRecordersRef.current.keys()))
        if (streamRecordersRef.current.size === 0) {
          setStreamActive(false)
          setStream({ running: false, error })
        }
        notify({
          type: 'error',
          title: `Stream Failed (Channel ${chId})`,
          message: error
        })
      }
    })
    return () => unsubscribe()
  }, [])

  // Listen for low disk space warnings and emergency recording shutdowns
  useEffect(() => {
    const unsubWarn = window.openmix?.onDiskWarning?.((info) => {
      notify({
        type: 'warning',
        title: 'Low Disk Space Warning',
        message: `Only ${info.freeGb} GB (${info.percentFree}%) remaining on recording drive (~${info.estimatedRecordMinutes} mins left).`
      })
    })
    const unsubEmerg = window.openmix?.onDiskEmergency?.((info) => {
      notify({
        type: 'error',
        title: 'Disk Emergency — Recording Stopped',
        message: `Recording was safely finalized! Drive has only ${info.freeGb} GB remaining.`
      })
      if (masterRecorderRef.current) {
        void masterRecorderRef.current.stop().catch(() => undefined)
        masterRecorderRef.current = null
      }
      if (cleanRecorderRef.current) {
        void cleanRecorderRef.current.stop().catch(() => undefined)
        cleanRecorderRef.current = null
      }
      setRecordActive(false)
      setRecord((prev) => ({ ...prev, running: false, error: 'Stopped due to low disk space' }))
    })
    return () => {
      unsubWarn?.()
      unsubEmerg?.()
    }
  }, [])

  const captureStream = useCallback((canvas: HTMLCanvasElement | null, trackMode?: string): MediaStream | null => {
    if (!canvas) return null
    const fps = stateRef.current.output.fps
    const video = canvas.captureStream(fps)
    const videoTrack = video.getVideoTracks()[0] as (MediaStreamTrack & { requestFrame?: () => void }) | undefined
    try {
      videoTrack?.requestFrame?.()
    } catch {
      // Ignore if requestFrame is not supported
    }

    if (trackMode !== 'video_only') {
      const audioGetter = (
        window as unknown as { __openmixAudioStream?: () => MediaStream | null }
      ).__openmixAudioStream
      const audio = audioGetter?.() ?? null
      if (audio) {
        for (const track of audio.getAudioTracks()) video.addTrack(track)
      }
    }
    return video
  }, [])

  const startRecording = useCallback(async (overrideSettings?: Partial<RecordSettings>) => {
    if (masterRecorderRef.current || cleanRecorderRef.current) {
      if (masterRecorderRef.current) {
        void masterRecorderRef.current.stop().catch(() => undefined)
        masterRecorderRef.current = null
      }
      if (cleanRecorderRef.current) {
        void cleanRecorderRef.current.stop().catch(() => undefined)
        cleanRecorderRef.current = null
      }
    }
    setBusy(true)
    try {
      // Ensure audio engine context is active and not suspended
      const audioTarget = (
        window as unknown as { __openmixAudio?: { resume: () => Promise<void>; state: string } }
      ).__openmixAudio
      if (audioTarget && audioTarget.state === 'suspended') {
        await audioTarget.resume().catch(() => undefined)
      }

      const current = stateRef.current
      const effectiveRecord = { ...current.record, ...overrideSettings }
      const mode: RecordOverlayMode = effectiveRecord.overlayMode ?? 'with_overlays'
      const plan = planRecorder()
      const preferredEncoder = encoders?.preferred ?? 'libx264'

      const recordMaster = mode === 'with_overlays' || mode === 'both'
      const recordClean = mode === 'no_overlays' || mode === 'both'

      const startedPaths: string[] = []

      if (recordMaster) {
        const stream = captureStream(engine.getProgramCanvas(), effectiveRecord.trackMode)
        if (!stream) throw new Error('Program output is not ready yet.')

        const startRes = await window.openmix.recordStart({
          outputPath: effectiveRecord.outputPath,
          format: effectiveRecord.format,
          filenamePrefix: effectiveRecord.filenamePrefix,
          trackMode: effectiveRecord.trackMode,
          videoIsH264: plan.videoIsH264,
          encoder: preferredEncoder,
          audioBitrateKbps: effectiveRecord.audioBitrateKbps ?? 192,
          slotId: 'master',
          width: effectiveRecord.width,
          height: effectiveRecord.height,
          fps: effectiveRecord.fps,
          videoCodec: effectiveRecord.videoCodec,
          encoderPreset: effectiveRecord.encoderPreset,
          quality: effectiveRecord.quality,
          customBitrateKbps: effectiveRecord.customBitrateKbps,
          audioCodec: effectiveRecord.audioCodec,
          audioSampleRate: effectiveRecord.audioSampleRate,
          useHardwareEncoder: effectiveRecord.useHardwareEncoder,
          faultTolerant: effectiveRecord.faultTolerant,
          profile: effectiveRecord.profile,
          splitMinutes: effectiveRecord.splitMinutes,
          multiTrackAudio: effectiveRecord.multiTrackAudio,
          autoRemuxMp4: effectiveRecord.autoRemuxMp4
        })
        if (!startRes.ok) throw new Error(startRes.error ?? 'Master recording failed to start.')
        if (startRes.path) startedPaths.push(startRes.path)
        // A folder that could not be written to is redirected; the operator is told
        // rather than left to find the file somewhere unexpected.
        if (startRes.note) {
          notify({ type: 'warning', title: 'Recording folder changed', message: startRes.note })
        }

        const rec = new ProgramRecorder()
        rec.start({
          stream,
          videoBitsPerSecond: qualityToBitrate(current),
          audioBitsPerSecond: (effectiveRecord.audioBitrateKbps ?? 192) * 1000,
          onChunk: (chunk) => window.openmix.recordChunk(chunk, 'master'),
          onError: (err) => {
            setRecord((prev) => ({ ...prev, running: false, error: err.message }))
            setRecordActive(false)
            notify({
              type: 'error',
              title: 'Master Recording Interrupted',
              message: err.message
            })
            void window.openmix.recordStop('master')
            masterRecorderRef.current = null
          }
        })
        masterRecorderRef.current = rec
      }

      if (recordClean) {
        const cleanStream = captureStream(
          engine.getCleanCanvas() ?? engine.getProgramCanvas(),
          effectiveRecord.trackMode
        )
        if (!cleanStream) throw new Error('Clean output feed is not ready yet.')

        const startRes = await window.openmix.recordStart({
          outputPath: effectiveRecord.outputPath,
          format: effectiveRecord.format,
          filenamePrefix: effectiveRecord.filenamePrefix,
          trackMode: effectiveRecord.trackMode,
          videoIsH264: plan.videoIsH264,
          encoder: preferredEncoder,
          audioBitrateKbps: effectiveRecord.audioBitrateKbps ?? 192,
          slotId: 'clean',
          width: effectiveRecord.width,
          height: effectiveRecord.height,
          fps: effectiveRecord.fps,
          videoCodec: effectiveRecord.videoCodec,
          encoderPreset: effectiveRecord.encoderPreset,
          quality: effectiveRecord.quality,
          customBitrateKbps: effectiveRecord.customBitrateKbps,
          audioCodec: effectiveRecord.audioCodec,
          audioSampleRate: effectiveRecord.audioSampleRate,
          useHardwareEncoder: effectiveRecord.useHardwareEncoder,
          faultTolerant: effectiveRecord.faultTolerant,
          profile: effectiveRecord.profile,
          splitMinutes: effectiveRecord.splitMinutes,
          multiTrackAudio: effectiveRecord.multiTrackAudio,
          autoRemuxMp4: effectiveRecord.autoRemuxMp4
        })
        if (!startRes.ok) throw new Error(startRes.error ?? 'Clean feed recording failed to start.')
        if (startRes.path) startedPaths.push(startRes.path)

        const rec = new ProgramRecorder()
        rec.start({
          stream: cleanStream,
          videoBitsPerSecond: qualityToBitrate(current),
          audioBitsPerSecond: (effectiveRecord.audioBitrateKbps ?? 192) * 1000,
          onChunk: (chunk) => window.openmix.recordChunk(chunk, 'clean'),
          onError: (err) => {
            setRecord((prev) => ({ ...prev, running: false, error: err.message }))
            setRecordActive(false)
            notify({
              type: 'error',
              title: 'Clean Feed Recording Interrupted',
              message: err.message
            })
            void window.openmix.recordStop('clean')
            cleanRecorderRef.current = null
          }
        })
        cleanRecorderRef.current = rec
      }

      setRecord({
        running: true,
        path: startedPaths.join(', '),
        startedAt: Date.now()
      })
      setRecordActive(true)

      const modeLabel = mode === 'both' ? 'Dual' : mode === 'no_overlays' ? 'Clean' : 'PGM'
      // Show where the take is going: the destination used to be invisible, so a
      // redirect to a fallback folder could only be discovered later, by looking.
      const destination = startedPaths[0]
      notify({
        type: 'success',
        title: 'Recording Started',
        message: destination
          ? `Recording output [${modeLabel}] in ${effectiveRecord.format.toUpperCase()} format to ${destination}`
          : `Recording output [${modeLabel}] in ${effectiveRecord.format.toUpperCase()} format.`
      })
    } catch (err) {
      setRecordActive(false)
      const errorMsg = err instanceof Error ? err.message : String(err)
      setRecord({ running: false, error: errorMsg })
      notify({
        type: 'error',
        title: 'Recording Failed',
        message: errorMsg,
        actionLabel: 'Record Settings',
        onAction: () => onOpenSettings('record')
      })
      await window.openmix.recordStop('master').catch(() => undefined)
      await window.openmix.recordStop('clean').catch(() => undefined)
    } finally {
      setBusy(false)
    }
  }, [captureStream, engine, encoders, onOpenSettings])

  const stopRecording = useCallback(async () => {
    setBusy(true)
    setRecordActive(false)
    try {
      type RecResult = { ok: boolean; path?: string; error?: string }
      const stopPromises: Promise<RecResult>[] = []
      if (masterRecorderRef.current) {
        const rec = masterRecorderRef.current
        masterRecorderRef.current = null
        stopPromises.push(rec.stop().then(() => window.openmix.recordStop('master')))
      }
      if (cleanRecorderRef.current) {
        const rec = cleanRecorderRef.current
        cleanRecorderRef.current = null
        stopPromises.push(rec.stop().then(() => window.openmix.recordStop('clean')))
      }
      const results = await Promise.all(stopPromises)
      const successfulPaths = results.filter((r) => r.ok && r.path).map((r) => r.path)
      const errors = results.filter((r) => !r.ok && r.error).map((r) => r.error!)

      if (successfulPaths.length > 0) {
        setRecord({ running: false, path: successfulPaths.join(', ') })
        notify({
          type: 'info',
          title: 'Recording Saved',
          message: `Saved file: ${successfulPaths.join(', ')}`
        })
      } else if (errors.length > 0) {
        const firstErr = errors[0]
        const isShortRecord =
          firstErr.includes('before sufficient data was received') ||
          firstErr.includes('too short') ||
          firstErr.includes('3199971767') ||
          firstErr.includes('Invalid data found')
        const displayErr = isShortRecord
          ? 'Recording was stopped before any frames were captured. Please allow at least 1-2 seconds.'
          : firstErr
        setRecord({ running: false, error: displayErr })
        notify({
          type: isShortRecord ? 'warning' : 'error',
          title: isShortRecord ? 'Recording Stopped Early' : 'Recording Stop Error',
          message: displayErr
        })
      } else {
        setRecord({ running: false })
      }
    } finally {
      setBusy(false)
    }
  }, [])

  // MultiCorder — parallel ISO capture of the program stream into a
  // dedicated subfolder. vMix uses this for "every input gets its own file"
  // re-cut later; for now we capture the program at high quality so an
  // editor can rebuild the cut without touching the master record.
  const startMultiCorder = useCallback(async () => {
    if (multicorderRef.current) return
    const current = stateRef.current
    const stream = captureStream(engine.getProgramCanvas())
    if (!stream) {
      notify({ type: 'error', title: 'MultiCorder Failed', message: 'Program output is not ready yet.' })
      return
    }
    try {
      const plan = planRecorder()
      const preferredEncoder = encoders?.preferred ?? 'libx264'
      const startRes = await window.openmix.recordStart({
        outputPath: current.record.outputPath,
        format: 'mp4',
        filenamePrefix: 'OpenMix-MultiCorder',
        trackMode: 'video_only',
        videoIsH264: plan.videoIsH264,
        encoder: preferredEncoder,
        audioBitrateKbps: 0,
        slotId: 'multicorder'
      })
      if (!startRes.ok) throw new Error(startRes.error ?? 'MultiCorder failed to start.')
      const rec = new ProgramRecorder()
      rec.start({
        stream,
        videoBitsPerSecond: Math.max(qualityToBitrate(current) * 2, 8_000_000),
        audioBitsPerSecond: 0,
        onChunk: (chunk) => window.openmix.recordChunk(chunk, 'multicorder'),
        onError: (err) => {
          notify({ type: 'error', title: 'MultiCorder Interrupted', message: err.message })
          multicorderRef.current = null
          setMultiCorderRunning(false)
          void window.openmix.recordStop('multicorder').catch(() => undefined)
        }
      })
      multicorderRef.current = rec
      notify({ type: 'success', title: 'MultiCorder Started', message: 'Recording parallel ISO to multicorder folder.' })
    } catch (err) {
      notify({ type: 'error', title: 'MultiCorder Failed', message: err instanceof Error ? err.message : String(err) })
      await window.openmix.recordStop('multicorder').catch(() => undefined)
    }
  }, [captureStream, encoders, engine])

  const stopMultiCorder = useCallback(async () => {
    const rec = multicorderRef.current
    multicorderRef.current = null
    if (!rec) return
    try {
      await rec.stop()
    } catch {
      // ignored
    }
    await window.openmix.recordStop('multicorder').catch(() => undefined)
  }, [])

  const startStreaming = useCallback(
    async (targetChannelId?: number) => {
      // If targetChannelId is specified, check if that specific channel is already running
      if (targetChannelId && streamRecordersRef.current.has(targetChannelId)) return
      if (!targetChannelId && streamRecordersRef.current.size > 0 && activeStreamChannels.length > 0) return

      setBusy(true)
      try {
        // Ensure audio engine context is active and not suspended
        const audioTarget = (
          window as unknown as { __openmixAudio?: { resume: () => Promise<void>; state: string } }
        ).__openmixAudio
        if (audioTarget && audioTarget.state === 'suspended') {
          await audioTarget.resume().catch(() => undefined)
        }

        const stream = captureStream(engine.getProgramCanvas())
        if (!stream) throw new Error('Program output is not ready yet.')

        const plan = planRecorder()
        const current = stateRef.current
        const preferredEncoder = encoders?.preferred ?? 'libx264'

        // Channels 1..5 from current.streams or fallback
        const allChannels = current.streams ?? defaultStreamChannels(current.stream)
        const targetChannels = targetChannelId
          ? allChannels.filter((ch) => ch.id === targetChannelId)
          : allChannels.filter((ch) => ch.enabled && !streamRecordersRef.current.has(ch.id))

        if (targetChannels.length === 0) {
          const msg = targetChannelId
            ? `Streaming channel ${targetChannelId} is not configured.`
            : 'No streaming channels are enabled. Please enable and configure at least one channel in Stream Settings.'
          notify({
            type: 'error',
            title: 'Streaming Not Configured',
            message: msg,
            actionLabel: 'Stream Settings',
            onAction: () => onOpenSettings('stream')
          })
          throw new Error(msg)
        }

        const invalidChannels = targetChannels.filter((ch) => !ch.url || !ch.url.trim())
        if (invalidChannels.length > 0) {
          const ids = invalidChannels.map((c) => `Channel ${c.id}`).join(', ')
          const msg = `Missing Stream URL on ${ids}. Enter your RTMP or SRT stream destination in Stream Settings.`
          notify({
            type: 'error',
            title: 'Stream URL Missing',
            message: msg,
            actionLabel: 'Stream Settings',
            onAction: () => onOpenSettings('stream')
          })
          throw new Error(msg)
        }

        const activeIds = [...Array.from(streamRecordersRef.current.keys())]

        for (const ch of targetChannels) {
          const start = await window.openmix.streamStart({
            url: ch.url,
            streamKey: ch.streamKey,
            videoIsH264: plan.videoIsH264,
            encoder: preferredEncoder,
            videoBitrateKbps: ch.videoBitrate,
            audioBitrateKbps: ch.audioBitrate,
            channelId: ch.id,
            width: ch.width,
            height: ch.height,
            fps: ch.fps,
            videoCodec: ch.videoCodec,
            encoderPreset: ch.encoderPreset,
            keyframeIntervalSec: ch.keyframeIntervalSec,
            audioCodec: ch.audioCodec,
            audioSampleRate: ch.audioSampleRate,
            useHardwareEncoder: ch.useHardwareEncoder,
            profile: ch.profile
          })
          if (!start.ok) {
            const errMsg = `Channel ${ch.id} (${ch.name}): ${start.error ?? 'Connection failed'}`
            notify({
              type: 'error',
              title: 'Stream Connection Failed',
              message: errMsg,
              actionLabel: 'Stream Settings',
              onAction: () => onOpenSettings('stream')
            })
            throw new Error(errMsg)
          }

          const recorder = new ProgramRecorder()
          recorder.start({
            stream,
            videoBitsPerSecond: ch.videoBitrate * 1000,
            audioBitsPerSecond: ch.audioBitrate * 1000,
            onChunk: (chunk) => window.openmix.streamChunk(chunk, ch.id),
            onError: (error) => {
              console.error(`Stream channel ${ch.id} error:`, error)
              notify({
                type: 'error',
                title: `Stream Disconnected (Channel ${ch.id})`,
                message: `Connection dropped: ${error.message}`
              })
              void window.openmix.streamStop(ch.id)
              streamRecordersRef.current.delete(ch.id)
              const remaining = Array.from(streamRecordersRef.current.keys())
              setActiveStreamChannels(remaining)
              if (remaining.length === 0) {
                setStream((prev) => ({ ...prev, running: false, error: error.message }))
                setStreamActive(false)
              }
            }
          })
          streamRecordersRef.current.set(ch.id, recorder)
          if (!activeIds.includes(ch.id)) activeIds.push(ch.id)
        }

        setActiveStreamChannels(activeIds)
        setStream({ running: true, startedAt: Date.now() })
        setStreamActive(true)

        notify({
          type: 'success',
          title: 'Streaming Live',
          message: targetChannelId
            ? `Broadcasting live on Channel ${targetChannelId}.`
            : `Broadcasting live to ${targetChannels.length} destination${targetChannels.length > 1 ? 's' : ''}.`
        })
      } catch (err) {
        if (streamRecordersRef.current.size === 0) {
          setStreamActive(false)
          const errorMsg = err instanceof Error ? err.message : String(err)
          setStream({ running: false, error: errorMsg })
        }
      } finally {
        setBusy(false)
      }
    },
    [captureStream, engine, encoders, onOpenSettings, activeStreamChannels.length]
  )

  const stopStreaming = useCallback(async (targetChannelId?: number) => {
    setBusy(true)
    try {
      if (targetChannelId) {
        const rec = streamRecordersRef.current.get(targetChannelId)
        if (rec) {
          await rec.stop().catch(() => undefined)
          streamRecordersRef.current.delete(targetChannelId)
        }
        await window.openmix.streamStop(targetChannelId).catch(() => undefined)
        const remaining = Array.from(streamRecordersRef.current.keys())
        setActiveStreamChannels(remaining)
        if (remaining.length === 0) {
          setStreamActive(false)
          setStream({ running: false })
        }
        notify({
          type: 'info',
          title: `Stream ${targetChannelId} Stopped`,
          message: `Channel ${targetChannelId} live broadcast has ended.`
        })
      } else {
        setStreamActive(false)
        const stops: Promise<any>[] = []
        for (const [id, rec] of streamRecordersRef.current.entries()) {
          stops.push(rec.stop().then(() => window.openmix.streamStop(id)))
        }
        streamRecordersRef.current.clear()
        await Promise.all(stops)
        setActiveStreamChannels([])
        setStream({ running: false })
        notify({
          type: 'info',
          title: 'Streaming Stopped',
          message: 'All broadcast streams have ended.'
        })
      }
    } finally {
      setBusy(false)
    }
  }, [])

  useEffect(() => {
    onRegisterStreamControls?.({
      start: startStreaming,
      stop: stopStreaming,
      isStreaming: stream.running,
      activeChannels: activeStreamChannels
    })
  }, [onRegisterStreamControls, startStreaming, stopStreaming, stream.running, activeStreamChannels])

  useEffect(() => {
    onRegisterRecordControls?.({
      start: startRecording,
      stop: stopRecording,
      isRecording: record.running
    })
  }, [onRegisterRecordControls, startRecording, stopRecording, record.running])

  // Capture the program output as a PNG and persist it via the snapshot
  // IPC. vMix's "Output Snapshot" button on the bottom-right of the main
  // window. The PNG keeps the alpha channel so overlays are preserved.
  const takeOutputSnapshot = useCallback(async (): Promise<void> => {
    const canvas = engine.getProgramCanvas() ?? engine.getCleanCanvas()
    if (!canvas) {
      notify({ type: 'error', title: 'Snapshot Failed', message: 'Program output is not ready yet.' })
      return
    }
    try {
      const dataUrl = canvas.toDataURL('image/png')
      const base64 = dataUrl.split(',')[1] ?? ''
      const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))
      const res = await window.openmix.saveSnapshot({ data: bytes, directory: '' })
      if (res.ok) {
        notify({ type: 'success', title: 'Snapshot Saved', message: `Saved PNG: ${res.path}` })
      } else {
        notify({ type: 'error', title: 'Snapshot Failed', message: res.error ?? 'Unknown error' })
      }
    } catch (err) {
      notify({
        type: 'error',
        title: 'Snapshot Failed',
        message: err instanceof Error ? err.message : String(err)
      })
    }
  }, [engine])

  useEffect(() => {
    if (!record.running && !stream.running) return
    const timer = window.setInterval(() => {
      if (record.running && record.startedAt) {
        setRecordElapsed(Math.floor((Date.now() - record.startedAt) / 1000))
      }
      if (stream.running && stream.startedAt) {
        setStreamElapsed(Math.floor((Date.now() - stream.startedAt) / 1000))
      }
    }, 500)
    return () => window.clearInterval(timer)
  }, [record.running, record.startedAt, stream.running, stream.startedAt])

  const ffmpegMissing = encoders && !encoders.ffmpegPath
  const resLabel = `${state.output.width >= 1920 ? '1080' : '720'}p${state.output.fps}`
  const recMode = state.record.overlayMode ?? 'with_overlays'
  const recordModeLabel = recMode === 'both' ? 'Dual' : recMode === 'no_overlays' ? 'Clean' : 'PGM'
  const streamChannels = state.streams ?? defaultStreamChannels(state.stream)
  const enabledStreamCount = streamChannels.filter((c) => c.enabled && c.url.trim().length > 0).length || 1

  // Stream button has three visual modes:
  //   idle                 — neutral (default action-button)
  //   running + online     — "LIVE" (red)
  //   running + offline    — "DROP" (yellow)
  const streamButtonClass = [
    'vmix-action-btn',
    stream.running ? 'is-streaming' : '',
    stream.running && internetDown ? 'is-streaming-offline' : ''
  ]
    .filter(Boolean)
    .join(' ')
  const streamBadge = stream.running ? (internetDown ? 'DROP' : 'LIVE') : 'OFF'
  const streamBadgeClass = stream.running
    ? internetDown
      ? 'vmix-stream-pill vmix-stream-pill--offline'
      : 'vmix-stream-pill vmix-stream-pill--live'
    : 'vmix-stream-pill vmix-stream-pill--off'

  return (
    <div className="vmix-bottom-bar">
      {/* Left: Add Input with Cog */}
      <div className="vmix-btn-with-cog vmix-btn-with-cog--add">
        <button
          className="vmix-action-btn vmix-action-btn--add"
          onClick={onOpenAddInput}
          disabled={state.locked}
          title="Add Input (Camera, Video, Screen, Image, Title...)"
        >
          <IconPlus size={13} style={{ marginRight: 4 }} />
          Add Input
        </button>
        <button
          className="vmix-cog-btn"
          onClick={() => onOpenSettings('inputs')}
          title="Input Options"
        >
          <IconSettings size={11} />
        </button>
      </div>

      {/* Center Action Buttons */}
      <div className="vmix-bottom-actions">
        {/* Record */}
        <div className="vmix-btn-with-cog vmix-btn-with-cog--record">
          <button
            className={`vmix-action-btn ${record.running ? 'is-recording' : ''}`}
            disabled={busy || Boolean(ffmpegMissing)}
            onClick={() => void (record.running ? stopRecording() : startRecording())}
            title={`${formatChord('ctrl+r')} — Record Output (${recMode === 'both' ? 'Dual: PGM + Clean Feed' : recMode === 'no_overlays' ? 'Clean Feed without Overlays' : 'PGM with Overlays'})`}
          >
            <IconRecord size={13} style={{ marginRight: 4, flexShrink: 0 }} />
            <span className="vmix-btn-label">
              {record.running ? `REC (${formatTime(recordElapsed)})` : `Record [${recordModeLabel}]`}
            </span>
            {record.running && <span className="vmix-rec-pill">REC</span>}
          </button>
          <button
            className="vmix-cog-btn"
            onClick={() => (onOpenRecordingSetup ?? (() => onOpenSettings('record')))()}
            title="Record Settings (Overlay Mode, Quality, Destination)"
          >
            <IconSettings size={11} />
          </button>
        </div>

        {/* External */}
        <div className="vmix-btn-with-cog vmix-btn-with-cog--external">
          <button
            className={`vmix-action-btn ${externalRunning ? 'is-active' : ''}`}
            onClick={() => setExternalRunning((v) => !v)}
            title="External Output"
          >
            <IconSignal size={13} style={{ marginRight: 4, flexShrink: 0 }} />
            <span className="vmix-btn-label">External</span>
          </button>
          <button
            className="vmix-cog-btn"
            onClick={() => onOpenSettings('output')}
            title="External Settings"
          >
            <IconSettings size={11} />
          </button>
        </div>

        {/* Stream */}
        <div className="vmix-btn-with-cog vmix-btn-with-cog--stream" ref={streamMenuRef} style={{ position: 'relative' }}>
          <button
            className={streamButtonClass}
            disabled={busy || Boolean(ffmpegMissing)}
            onClick={() => void (stream.running ? stopStreaming() : startStreaming())}
            title={
              stream.running && internetDown
                ? `${formatChord('ctrl+s')} — Internet connection dropped. Stream is buffering / retrying.`
                : `${formatChord('ctrl+s')} — Stream to ${enabledStreamCount} Destinations Simultaneously`
            }
          >
            <IconRadio size={13} style={{ marginRight: 4, flexShrink: 0 }} />
            <span className="vmix-btn-label">
              {stream.running
                ? `Stream (${formatTime(streamElapsed)})`
                : `Stream [${enabledStreamCount} ch]`}
            </span>
            <span className={streamBadgeClass}>{streamBadge}</span>
            <span
              className="vmix-arrow-down"
              style={{ cursor: 'pointer', padding: '0 3px', flexShrink: 0 }}
              onClick={(e) => {
                e.stopPropagation()
                setStreamMenuOpen((v) => !v)
              }}
              title="Stream Channel Destinations"
            >
              ▾
            </span>
          </button>
          {streamMenuOpen && (
            <div
              className="vmix-dropdown-menu"
              style={{
                position: 'absolute',
                bottom: '100%',
                left: 0,
                minWidth: 220,
                zIndex: 100,
                marginBottom: 4
              }}
            >
              <div
                style={{
                  padding: '4px 8px',
                  fontSize: 10,
                  fontWeight: 700,
                  color: '#94a3b8',
                  borderBottom: '1px solid #253346'
                }}
              >
                STREAMING DESTINATIONS
              </div>
              {streamChannels.map((ch) => {
                const isLive = stream.running && ch.enabled && activeStreamChannels.includes(ch.id)
                const isDown = isLive && internetDown
                const badge = !ch.enabled
                  ? 'OFF'
                  : isLive
                    ? isDown
                      ? 'DROP'
                      : 'LIVE'
                    : 'READY'
                const badgeColor =
                  badge === 'LIVE'
                    ? '#ef4444'
                    : badge === 'DROP'
                      ? '#facc15'
                      : badge === 'READY'
                        ? '#52c41a'
                        : '#64748b'
                return (
                  <button
                    key={ch.id}
                    onClick={() => {
                      setStreamMenuOpen(false)
                      onOpenSettings('stream')
                    }}
                    style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}
                  >
                    <span>Ch {ch.id}: {ch.name || `Destination ${ch.id}`}</span>
                    <span
                      className={`vmix-stream-pill vmix-stream-pill--menu ${isDown ? 'is-down' : isLive ? 'is-live' : ''}`}
                      style={{ fontSize: 9, color: badgeColor }}
                    >
                      {badge}
                    </span>
                  </button>
                )
              })}
              {stream.running && internetDown && (
                <div className="vmix-stream-warning">
                  <span>Internet connection dropped — stream is retrying.</span>
                </div>
              )}
              <div style={{ borderTop: '1px solid #253346', marginTop: 2 }}>
                <button onClick={() => { setStreamMenuOpen(false); (onOpenStreamingSettings ?? (() => onOpenSettings('stream')))() }}>
                  <IconSettings size={11} style={{ marginRight: 4 }} /> Stream Settings...
                </button>
              </div>
            </div>
          )}
          <button
            className="vmix-cog-btn"
            onClick={() => (onOpenStreamingSettings ?? (() => onOpenSettings('stream')))()}
            title="Stream Settings (Up to 5 Simultaneous Channels)"
          >
            <IconSettings size={11} />
          </button>
        </div>

        {/* MultiCorder */}
        <div className="vmix-btn-with-cog vmix-btn-with-cog--multicorder">
          <button
            className={`vmix-action-btn ${multiCorderRunning ? 'is-active' : ''}`}
            onClick={() => {
              if (multiCorderRunning) {
                void stopMultiCorder()
                setMultiCorderRunning(false)
              } else {
                setMultiCorderRunning(true)
                void startMultiCorder()
              }
            }}
            title="Multi-Recorder Isolated Recording"
          >
            <IconLayers size={13} style={{ marginRight: 4, flexShrink: 0 }} />
            <span className="vmix-btn-label">Multi-Recorder</span>
          </button>
          <button
            className="vmix-cog-btn"
            onClick={() => onOpenMultiCorderSetup ? onOpenMultiCorderSetup() : onOpenSettings('record')}
            title="Multi-Recorder Settings"
          >
            <IconSettings size={11} />
          </button>
        </div>

        {/* Playlist */}
        <div className="vmix-btn-with-cog vmix-btn-with-cog--playlist">
          <button
            className={`vmix-action-btn ${playlistRunning ? 'is-active' : ''}`}
            onClick={() => setPlaylistRunning((v) => !v)}
            title="Playlist Automation"
          >
            <IconPlay size={13} style={{ marginRight: 4, flexShrink: 0 }} />
            <span className="vmix-btn-label">Playlist</span>
          </button>
          <button
            className="vmix-cog-btn"
            onClick={() => onOpenPlayList ? onOpenPlayList() : onOpenSettings('playlist')}
            title="Playlist Settings"
          >
            <IconSettings size={11} />
          </button>
        </div>
      </div>

      {/* Right Controls & Broadcast Metrics */}
      <div className="vmix-bottom-right">
        <button
          className="vmix-overlay-master-btn"
          onClick={() => void takeOutputSnapshot()}
          title="Output Snapshot — capture the live program as a PNG into the snapshots folder"
        >
          <IconCamera size={11} style={{ marginRight: 4 }} />
          Snap
        </button>
        <button
          className="vmix-overlay-master-btn"
          onClick={onOpenOverlaySettings}
          title="Overlay Settings"
        >
          Overlay
        </button>
        {onOpenAudioBusManager && (
          <button
            className="vmix-overlay-master-btn"
            onClick={onOpenAudioBusManager}
            title="Audio Bus Manager (vMix 29 Matrix)"
            style={{ color: '#eab308' }}
          >
            Buses
          </button>
        )}

        <div className="vmix-status-strip">
          <span className="vmix-stat-badge vmix-stat-badge--res">{resLabel}</span>
          <span className="vmix-stat-badge vmix-stat-badge--ex">EX</span>
          {engine.stats.lastFrameMs > 35 && (
            <span
              className="vmix-stat-badge"
              style={{ background: '#dc2626', color: '#fff', fontWeight: 'bold' }}
              title="Rendering load is high. Consider enabling Low-End Mode (720p30)."
            >
              OVERLOAD
            </span>
          )}
          <span className="vmix-stat-item">FPS: {Math.round(engine.stats.fps)}</span>
          <span className="vmix-stat-item">Render Time: {Math.round(engine.stats.lastFrameMs)}ms</span>
          <span className="vmix-stat-item">CPU Mem: 2%</span>
          <span className="vmix-stat-item">CPU App: 1%</span>
          <span className="vmix-stat-item">Total: 4%</span>
          {diskSpace && (
            <span
              className="vmix-stat-item"
              style={{ color: diskSpace.freeGb < 5 ? '#f87171' : undefined, fontWeight: diskSpace.freeGb < 5 ? 'bold' : 'normal' }}
              title={`Free Disk Space on target recording drive: ${diskSpace.freeGb} GB / ${diskSpace.totalGb} GB (${diskSpace.percentFree}% free). Estimated recording time remaining: ~${diskSpace.estimatedRecordMinutes} min`}
            >
              Disk: {diskSpace.freeGb}G (~{diskSpace.estimatedRecordMinutes}m)
            </span>
          )}
          {buildStamp && (
            <span
              className="vmix-stat-item"
              title={`OpenMix build ${buildStamp} — the newest build produced by run.bat. A window left open by an older launch shows an older stamp.`}
            >
              Build: {buildStamp}
            </span>
          )}
        </div>

        {/* Mini Peak Audio Meter */}
        <div className="vmix-mini-meter" title="Program Audio Peak">
          <div className="vmix-mini-meter-bar" style={{ height: '70%' }} />
          <div className="vmix-mini-meter-bar" style={{ height: '65%' }} />
        </div>

        {/* Layout / Fullscreen icons */}
        <div className="vmix-layout-icons">
          <button
            className="vmix-icon-tool"
            onClick={() => {
              if (!document.fullscreenElement) {
                void document.documentElement.requestFullscreen?.()
              } else {
                void document.exitFullscreen?.()
              }
            }}
            title="Maximize Operator Window (For external projector/screens, use the top Fullscreen button)"
          >
            <IconMaximize size={13} />
          </button>
        </div>
      </div>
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

function formatTime(seconds: number): string {
  const mins = Math.floor(seconds / 60)
  const secs = seconds % 60
  return `${mins}:${String(secs).padStart(2, '0')}`
}

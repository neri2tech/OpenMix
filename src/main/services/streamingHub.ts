import { EventEmitter } from 'node:events'
import {
  FfmpegProcess,
  buildMultiStreamArgs,
  estimateStreamingBandwidth,
  type StreamCommandOptions,
  type MultiStreamDestination
} from '../ffmpeg'
import { ProcessSupervisor } from './processSupervisor'
import { logger } from './logger'
import type {
  BandwidthEstimate,
  DestinationStatus,
  OutputResult,
  StartStreamRequest
} from '../../shared/bridge'

interface ActiveStreamGroup {
  id: string
  channels: StartStreamRequest[]
  process: FfmpegProcess | null
  supervisor: ProcessSupervisor
  options: StreamCommandOptions
  /** Which Program picture this group encodes. */
  feed: 'program' | 'clean'
}

export class StreamingHub extends EventEmitter {
  private activeGroups = new Map<string, ActiveStreamGroup>()
  private channelToGroup = new Map<number, string>()
  private channelStatuses = new Map<number, DestinationStatus>()
  private encoderCache: { verified: string[] } | null = null
  private ffmpegResolver?: () => Promise<string | null>
  private encoderValidator?: (args: string[]) => string | null

  public setEncoderCache(cache: { verified: string[] } | null): void {
    this.encoderCache = cache
  }

  public setFfmpegResolver(resolver: () => Promise<string | null>): void {
    this.ffmpegResolver = resolver
  }

  public setEncoderValidator(validator: (args: string[]) => string | null): void {
    this.encoderValidator = validator
  }

  /**
   * Generates a unique signature for the encoding requirements.
   * Channels with the exact same signature share a single FFmpeg process via the tee muxer.
   */
  private getEncoderSignature(req: StartStreamRequest): string {
    const w = req.width ?? 1920
    const h = req.height ?? 1080
    const fps = req.fps ?? 30
    const br = req.videoBitrateKbps ?? 4500
    const codec = req.videoCodec ?? 'auto'
    const preset = req.encoderPreset ?? 'veryfast'
    const hw = req.useHardwareEncoder !== false
    const feed = req.feed ?? 'program'
    return `${feed}:${w}x${h}@${fps}:${br}:${codec}:${preset}:${hw}`
  }

  /**
   * Start a single streaming destination.
   */
  public async startChannel(request: StartStreamRequest): Promise<OutputResult> {
    const channelId = request.channelId ?? 1
    if (this.channelToGroup.has(channelId)) {
      return { ok: false, error: `Streaming channel ${channelId} is already running.` }
    }

    return this.startMulti([request])
  }

  /**
   * Start multiple streaming channels simultaneously using "encode once, send many" grouping.
   */
  public async startMulti(requests: StartStreamRequest[]): Promise<OutputResult> {
    if (requests.length === 0) {
      return { ok: false, error: 'No stream destinations provided.' }
    }

    const binary = this.ffmpegResolver ? await this.ffmpegResolver() : null
    if (!binary) {
      return { ok: false, error: 'ffmpeg binary was not found. Install it to enable live streaming.' }
    }

    // Group channels by encoder signature
    const grouped = new Map<string, StartStreamRequest[]>()
    for (const req of requests) {
      const channelId = req.channelId ?? 1
      if (this.channelToGroup.has(channelId)) continue // Already running
      const sig = this.getEncoderSignature(req)
      const list = grouped.get(sig) ?? []
      list.push(req)
      grouped.set(sig, list)
    }

    if (grouped.size === 0) {
      return { ok: false, error: 'Selected channels are already running.' }
    }

    for (const [sig, channels] of grouped.entries()) {
      const primary = channels[0]!
      const groupId = `stream_group_${sig}_${Date.now()}`

      const options: StreamCommandOptions = {
        url: primary.url,
        streamKey: primary.streamKey,
        videoIsH264: primary.videoIsH264,
        encoder: primary.encoder,
        videoBitrateKbps: primary.videoBitrateKbps,
        audioBitrateKbps: primary.audioBitrateKbps,
        width: primary.width,
        height: primary.height,
        fps: primary.fps,
        videoCodec: primary.videoCodec,
        encoderPreset: primary.encoderPreset,
        keyframeIntervalSec: primary.keyframeIntervalSec,
        audioCodec: primary.audioCodec,
        audioSampleRate: primary.audioSampleRate,
        useHardwareEncoder: primary.useHardwareEncoder,
        profile: primary.profile,
        verifiedEncoders: this.encoderCache?.verified
      }
      const feed: 'program' | 'clean' = primary.feed ?? 'program'

      const destinations: MultiStreamDestination[] = channels.map((c) => ({
        id: c.channelId ?? 1,
        url: c.url,
        streamKey: c.streamKey
      }))

      const args = buildMultiStreamArgs(options, destinations)
      if (this.encoderValidator) {
        const missing = this.encoderValidator(args)
        if (missing) return { ok: false, error: missing }
      }

      const proc = new FfmpegProcess(binary, args, `StreamHub-${channels.map((c) => c.channelId ?? 1).join('+')}`)
      const supervisor = new ProcessSupervisor({
        id: groupId,
        type: 'stream',
        name: `StreamHub (${channels.length} destinations)`,
        // Same reason as the single-channel streamer: a restarted encoder
        // cannot parse the mid-stream bytes a running recorder produces.
        autoRestart: false,
        heartbeatTimeoutMs: 15000
      })

      const group: ActiveStreamGroup = {
        id: groupId,
        channels,
        process: proc,
        supervisor,
        options,
        feed
      }

      proc.start()
      const status = proc.getStatus()
      if (status.state === 'failed') {
        return { ok: false, error: status.error ?? 'Stream encoder process failed to start.' }
      }

      supervisor.onStarted()

      // Track mapping
      this.activeGroups.set(groupId, group)
      for (const ch of channels) {
        const chId = ch.channelId ?? 1
        this.channelToGroup.set(chId, groupId)
        this.channelStatuses.set(chId, {
          channelId: chId,
          name: ch.name || `Channel ${chId}`,
          url: ch.url,
          status: 'streaming',
          bitrateKbps: ch.videoBitrateKbps,
          uptimeSec: 0,
          droppedFrames: 0
        })
      }

      // Exit listener
      proc.onExit((code, error) => {
        logger.warn('StreamingHub', `Stream group ${groupId} exited with code ${code}`)
        supervisor.onError(error || `Encoder exited with code ${code}`, true)
        this.activeGroups.delete(groupId)
        for (const ch of channels) {
          const chId = ch.channelId ?? 1
          this.channelToGroup.delete(chId)
          const current = this.channelStatuses.get(chId)
          if (current) {
            current.status = 'failed'
            current.error = error || 'Stream ended'
          }
        }
        this.emit('status-change', this.getAllStatus())
      })

      logger.info('StreamingHub', `Launched encoder group ${groupId} feeding ${channels.length} destination(s)`, {
        channels: channels.map((c) => c.channelId)
      })
    }

    this.emit('status-change', this.getAllStatus())
    return { ok: true }
  }

  /**
   * Forward a video/audio data chunk to active stream encoders.
   *
   * `feed` selects Program (with overlays) or Clean. Omitting it writes every
   * group — only safe when a single feed is live.
   */
  public async writeChunk(chunk: Uint8Array, feed?: 'program' | 'clean'): Promise<void> {
    for (const group of this.activeGroups.values()) {
      if (feed && group.feed !== feed) continue
      if (group.process) {
        group.supervisor.heartbeat()
        await group.process.write(chunk)
      }
    }
  }

  /**
   * Stop an individual streaming channel.
   */
  public async stopChannel(channelId: number): Promise<OutputResult> {
    const groupId = this.channelToGroup.get(channelId)
    if (!groupId) {
      return { ok: false, error: `Channel ${channelId} is not currently streaming.` }
    }

    const group = this.activeGroups.get(groupId)
    if (!group) {
      this.channelToGroup.delete(channelId)
      return { ok: true }
    }

    // If this was the only channel in the group, stop the FFmpeg process
    group.channels = group.channels.filter((c) => (c.channelId ?? 1) !== channelId)
    this.channelToGroup.delete(channelId)

    const st = this.channelStatuses.get(channelId)
    if (st) {
      st.status = 'idle'
      st.uptimeSec = 0
    }

    if (group.channels.length === 0) {
      group.supervisor.stop()
      if (group.process) {
        await group.process.stop(6000)
        group.process = null
      }
      this.activeGroups.delete(groupId)
    }

    this.emit('status-change', this.getAllStatus())
    return { ok: true }
  }

  /**
   * Stop all active streaming channels.
   */
  public async stopAll(): Promise<OutputResult> {
    for (const group of this.activeGroups.values()) {
      group.supervisor.stop()
      if (group.process) {
        await group.process.stop(6000)
        group.process = null
      }
    }
    this.activeGroups.clear()
    this.channelToGroup.clear()
    for (const st of this.channelStatuses.values()) {
      st.status = 'idle'
      st.uptimeSec = 0
    }
    this.emit('status-change', this.getAllStatus())
    return { ok: true }
  }

  /**
   * Return real-time status of all configured streaming destinations.
   */
  public getAllStatus(): DestinationStatus[] {
    return Array.from(this.channelStatuses.values())
  }

  /**
   * Perform pre-flight bandwidth estimation.
   */
  public estimateBandwidth(channels: Array<{ videoBitrate: number; audioBitrate: number; enabled?: boolean }>): BandwidthEstimate {
    return estimateStreamingBandwidth(channels)
  }

  public isStreaming(): boolean {
    return this.activeGroups.size > 0
  }

  /** Recent ffmpeg stderr for a channel, or null when that channel is not in the hub. */
  public getProcessStatus(channelId: number): { state: 'idle' | 'running' | 'failed'; error?: string; log: string[] } | null {
    const groupId = this.channelToGroup.get(channelId)
    if (!groupId) return null
    const group = this.activeGroups.get(groupId)
    if (!group?.process) return { state: 'idle', log: [] }
    const status = group.process.getStatus()
    return { state: status.state, error: status.error, log: status.log }
  }
}

export const streamingHub = new StreamingHub()

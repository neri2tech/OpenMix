/**
 * WebAudio mixer.
 *
 * One graph, built once:  source → gain → analyser → destination(master)
 * The same master node also feeds the MediaStreamDestination whose audio track
 * is muxed into the recorded/streamed output, so what the operator hears is
 * what gets recorded.
 *
 * Audio is pulled from the same MediaStreams the video producers open, except
 * for file inputs, where the <video> element itself is the source.
 */

import type { AudioState, InputId } from '@shared/types'
import { effectiveGain } from '@engine/audio'
import type { VideoSource } from '../gl/sources'

interface ChannelNodes {
  inputId: InputId
  gain: GainNode
  analyser: AnalyserNode
  delay: DelayNode
  eqLow: BiquadFilterNode
  eqMid: BiquadFilterNode
  eqHigh: BiquadFilterNode
  noiseHighPass: BiquadFilterNode
  noiseGate: DynamicsCompressorNode
  compressor: DynamicsCompressorNode
  panner?: StereoPannerNode
  source: AudioNode
  /** Level buffers are reused to avoid per-frame allocation. */
  buffer: Float32Array<ArrayBuffer>
}

export class AudioEngine {
  private readonly context: AudioContext
  private readonly master: GainNode
  private readonly recordDestination: MediaStreamAudioDestinationNode
  private readonly masterAnalyser: AnalyserNode
  private readonly masterBuffer: Float32Array<ArrayBuffer>
  private readonly channels = new Map<InputId, ChannelNodes>()

  constructor() {
    const Ctor = window.AudioContext ?? (window as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!Ctor) throw new Error('WebAudio is unavailable; audio mixing is disabled.')
    this.context = new Ctor({ latencyHint: 'interactive' })
    this.master = this.context.createGain()
    this.master.connect(this.context.destination)
    this.recordDestination = this.context.createMediaStreamDestination()
    this.master.connect(this.recordDestination)

    this.masterAnalyser = this.context.createAnalyser()
    this.masterAnalyser.fftSize = 512
    this.masterAnalyser.smoothingTimeConstant = 0.5
    this.master.connect(this.masterAnalyser)
    this.masterBuffer = new Float32Array(this.masterAnalyser.fftSize)

    // Browsers start audio contexts suspended until user interaction.
    // Attach transparent unlock listeners to unblock audio on the first gesture.
    if (typeof window !== 'undefined') {
      const unlock = (): void => {
        void this.context.resume().catch(() => undefined)
        window.removeEventListener('pointerdown', unlock)
        window.removeEventListener('keydown', unlock)
        window.removeEventListener('click', unlock)
      }
      window.addEventListener('pointerdown', unlock, { passive: true })
      window.addEventListener('keydown', unlock, { passive: true })
      window.addEventListener('click', unlock, { passive: true })
    }
  }

  get sampleRate(): number {
    return this.context.sampleRate
  }

  get state(): AudioContextState {
    return this.context.state
  }

  /** Browsers start audio contexts suspended until a user gesture. */
  async resume(): Promise<void> {
    if (this.context.state === 'suspended') {
      if (typeof navigator !== 'undefined' && 'userActivation' in navigator && !navigator.userActivation.hasBeenActive) {
        return
      }
      try {
        await this.context.resume()
      } catch {
        // Ignored until user interaction satisfies autoplay policy
      }
    }
  }

  /** Audio track for the program output (recording / streaming). */
  get outputTrack(): MediaStreamTrack | undefined {
    return this.recordDestination.stream.getAudioTracks()[0]
  }

  get outputStream(): MediaStream {
    return this.recordDestination.stream
  }

  /** Ids of channels currently routed into the graph. */
  connectedInputIds(): InputId[] {
    return [...this.channels.keys()]
  }

  get connectedCount(): number {
    return this.channels.size
  }

  /**
   * Build a channel for an input and connect its source node.
   *
   * Exactly one source node is created per input: a MediaElementAudioSourceNode
   * may only be created once for a given element, and creating a second one
   * would silently silence the first.
   */
  connect(inputId: InputId, node: AudioNode): void {
    if (this.channels.has(inputId)) return
    const delay = this.context.createDelay(1)

    const eqLow = this.context.createBiquadFilter()
    eqLow.type = 'lowshelf'
    eqLow.frequency.value = 250
    eqLow.gain.value = 0

    const eqMid = this.context.createBiquadFilter()
    eqMid.type = 'peaking'
    eqMid.frequency.value = 1000
    eqMid.Q.value = 1.0
    eqMid.gain.value = 0

    const eqHigh = this.context.createBiquadFilter()
    eqHigh.type = 'highshelf'
    eqHigh.frequency.value = 4000
    eqHigh.gain.value = 0

    const compressor = this.context.createDynamicsCompressor()
    compressor.threshold.value = -24
    compressor.ratio.value = 4

    // A lightweight, dependency-free voice gate. It is intentionally kept in
    // WebAudio so it works offline and does not add an AI model to the bundle.
    const noiseGate = this.context.createDynamicsCompressor()
    noiseGate.attack.value = 0.003
    noiseGate.release.value = 0.18
    const noiseHighPass = this.context.createBiquadFilter()
    noiseHighPass.type = 'highpass'
    noiseHighPass.frequency.value = 80
    noiseHighPass.Q.value = 0.7

    let panner: StereoPannerNode | undefined
    if (typeof this.context.createStereoPanner === 'function') {
      try {
        panner = this.context.createStereoPanner()
      } catch {
        // Not supported in environment
      }
    }

    const gain = this.context.createGain()
    const analyser = this.context.createAnalyser()
    analyser.fftSize = 512
    analyser.smoothingTimeConstant = 0.6

    node.connect(delay)
    delay.connect(noiseHighPass)
    noiseHighPass.connect(noiseGate)
    noiseGate.connect(eqLow)
    eqLow.connect(eqMid)
    eqMid.connect(eqHigh)
    eqHigh.connect(compressor)
    if (panner) {
      compressor.connect(panner)
      panner.connect(gain)
    } else {
      compressor.connect(gain)
    }
    gain.connect(analyser)
    gain.connect(this.master)

    this.channels.set(inputId, {
      inputId,
      gain,
      analyser,
      delay,
      eqLow,
      eqMid,
      eqHigh,
      noiseHighPass,
      noiseGate,
      compressor,
      panner,
      source: node,
      buffer: new Float32Array(analyser.fftSize)
    })
    void this.resume()
  }

  /** Connect an input's audio (stream or element) to a channel. */
  connectSource(inputId: InputId, source: VideoSource): void {
    if (this.channels.has(inputId)) return
    try {
      if (source.audioStream && source.audioStream.getAudioTracks().length > 0) {
        this.connect(inputId, this.context.createMediaStreamSource(source.audioStream))
        return
      }
      if (source.audioElement) {
        this.connectElement(inputId, source.audioElement)
      }
    } catch (error) {
      // A source whose audio cannot be routed must not break the whole graph.
      console.warn(`audio routing failed for ${inputId}:`, error)
    }
  }

  connectStream(inputId: InputId, stream: MediaStream): void {
    if (stream.getAudioTracks().length === 0) return
    this.connect(inputId, this.context.createMediaStreamSource(stream))
  }

  /**
   * Route a media element's audio into the graph.
   *
   * The element is unmuted here on purpose. Producers keep file elements muted
   * so nothing is heard twice, but Chromium applies `muted` *before* the tap, so
   * a still-muted element yields a silent MediaElementAudioSourceNode. Once the
   * tap exists the element no longer plays to the speakers directly, so clearing
   * `muted` cannot double the sound — the mixer's own gain is the single volume
   * control from this point on.
   */
  connectElement(inputId: InputId, element: HTMLMediaElement): void {
    if (this.channels.has(inputId)) return
    // Unmute before tapping: Chromium applies `muted` before the tap, so a
    // still-muted element produces silence in the graph.
    element.muted = false
    element.volume = 1
    this.connect(inputId, this.context.createMediaElementSource(element))
  }

  disconnect(inputId: InputId): void {
    const nodes = this.channels.get(inputId)
    if (!nodes) return
    try {
      nodes.source.disconnect()
      nodes.delay.disconnect()
      nodes.eqLow.disconnect()
      nodes.eqMid.disconnect()
      nodes.eqHigh.disconnect()
      nodes.noiseHighPass.disconnect()
      nodes.noiseGate.disconnect()
      nodes.compressor.disconnect()
      nodes.panner?.disconnect()
      nodes.gain.disconnect()
      nodes.analyser.disconnect()
    } catch {
      // Nodes may already be torn down with their source.
    }
    this.channels.delete(inputId)
  }

  /** Apply the mixer state to the graph. Cheap enough to call every frame. */
  apply(state: AudioState): void {
    const master = Number.isFinite(state.masterGain) ? state.masterGain : 0
    const target = state.masterMuted ? 0 : Math.max(0, master)
    // A short ramp avoids clicks when a fader moves or mute is toggled.
    setSmooth(this.master.gain, target, this.context)

    for (const [inputId, nodes] of this.channels) {
      const gain = effectiveGain(state, inputId)
      setSmooth(nodes.gain.gain, gain, this.context)
      const channel = state.channels.find((c) => c.inputId === inputId)
      const delaySeconds = Math.max(0, (channel?.delayMs ?? 0) / 1000)
      if (Math.abs(nodes.delay.delayTime.value - delaySeconds) > 0.001) {
        nodes.delay.delayTime.setValueAtTime(delaySeconds, this.context.currentTime)
      }
      if (channel?.eq) {
        setSmooth(nodes.eqLow.gain, channel.eq.low ?? 0, this.context)
        setSmooth(nodes.eqMid.gain, channel.eq.mid ?? 0, this.context)
        setSmooth(nodes.eqHigh.gain, channel.eq.high ?? 0, this.context)
      }
      if (channel?.compressor) {
        if (!channel.compressor.enabled) {
          nodes.compressor.threshold.setValueAtTime(0, this.context.currentTime)
          nodes.compressor.ratio.setValueAtTime(1, this.context.currentTime)
        } else {
          nodes.compressor.threshold.setValueAtTime(channel.compressor.threshold ?? -24, this.context.currentTime)
          nodes.compressor.ratio.setValueAtTime(channel.compressor.ratio ?? 4, this.context.currentTime)
        }
      }
      const gateEnabled = Boolean(channel?.noiseGate?.enabled || channel?.plugins?.some((plugin) => plugin.enabled && (plugin.kind === 'voice-clean' || plugin.kind === 'noise-gate')))
      const gateThreshold = channel?.noiseGate?.threshold ?? -42
      const gateReduction = Math.max(1, Math.min(20, 1 + (channel?.noiseGate?.reduction ?? 0.82) * 19))
      nodes.noiseGate.threshold.setValueAtTime(gateEnabled ? gateThreshold : 0, this.context.currentTime)
      nodes.noiseGate.ratio.setValueAtTime(gateEnabled ? gateReduction : 1, this.context.currentTime)
      nodes.noiseHighPass.frequency.setValueAtTime(gateEnabled ? 80 : 20, this.context.currentTime)
      if (nodes.panner && channel?.pan !== undefined) {
        setSmooth(nodes.panner.pan, Math.max(-1, Math.min(1, channel.pan)), this.context)
      }
    }
  }

  /**
   * Peak level per channel for the meters. Measures post-fader, so a muted
   * channel reads zero — which is what the meter must show to be trustworthy.
   */
  private peaksInternal(): Map<InputId, number> {
    const result = new Map<InputId, number>()
    for (const [inputId, nodes] of this.channels) {
      nodes.analyser.getFloatTimeDomainData(nodes.buffer)
      let peak = 0
      for (let i = 0; i < nodes.buffer.length; i++) {
        const value = Math.abs(nodes.buffer[i] ?? 0)
        if (value > peak) peak = value
      }
      result.set(inputId, peak)
    }
    return result
  }

  /** Peak level per channel for the meters. */
  peaks(): Map<InputId, number> {
    return this.peaksInternal()
  }

  /** Peak of the master bus, for the output meter. Directly measures master mixed output. */
  masterPeak(): number {
    this.masterAnalyser.getFloatTimeDomainData(this.masterBuffer)
    let peak = 0
    for (let i = 0; i < this.masterBuffer.length; i++) {
      const value = Math.abs(this.masterBuffer[i] ?? 0)
      if (value > peak) peak = value
    }
    // Fall back to max channel peak if master analyser is zero
    if (peak < 0.001) {
      for (const value of this.peaks().values()) {
        if (value > peak) peak = value
      }
    }
    return peak
  }

  async dispose(): Promise<void> {
    for (const inputId of [...this.channels.keys()]) this.disconnect(inputId)
    try {
      await this.context.close()
    } catch {
      // Already closed.
    }
  }
}

function setSmooth(param: AudioParam, value: number, context: AudioContext): void {
  const now = context.currentTime
  if (Math.abs(param.value - value) < 0.001) return
  param.setTargetAtTime(value, now, 0.02)
}

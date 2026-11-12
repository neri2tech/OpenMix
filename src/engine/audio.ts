/**
 * Audio mixing rules.
 *
 * The actual WebAudio graph is built in the renderer, but the *decisions* —
 * which channels are audible, at what gain, and on which bus — live here as
 * pure functions. That keeps the routing logic verifiable without a sound card.
 */

import type {
  AudioBus,
  AudioChannelState,
  AudioState,
  InputId
} from '@shared/types'

export function createAudioState(): AudioState {
  return { channels: [], masterGain: 1, masterMuted: false }
}

export const ALL_AUDIO_BUSES: readonly AudioBus[] = ['M', 'A', 'B', 'C', 'D', 'E', 'F', 'G']

export function createChannel(inputId: InputId, bus: AudioBus = 'M'): AudioChannelState {
  return {
    inputId,
    gain: 1,
    muted: false,
    afvMuted: false,
    solo: false,
    bus,
    buses: [bus],
    delayMs: 0,
    afv: false,
    pan: 0,
    eq: { low: 0, mid: 0, high: 0 },
    compressor: { enabled: false, threshold: -24, ratio: 4 },
    noiseGate: { enabled: false, threshold: -42, reduction: 0.82 },
    plugins: [{ id: 'voice-clean', name: 'Voice Clean', kind: 'voice-clean', enabled: false }]
  }
}

export function isChannelOnBus(channel: AudioChannelState, bus: AudioBus): boolean {
  if (channel.buses && Array.isArray(channel.buses)) {
    return channel.buses.includes(bus)
  }
  return channel.bus === bus
}

export function toggleChannelBus(
  state: AudioState,
  inputId: InputId,
  bus: AudioBus
): AudioState {
  const channel = state.channels.find((c) => c.inputId === inputId)
  if (!channel) return state

  const currentBuses: AudioBus[] =
    channel.buses && Array.isArray(channel.buses)
      ? [...channel.buses]
      : [channel.bus ?? 'M']

  const nextBuses = currentBuses.includes(bus)
    ? currentBuses.filter((b) => b !== bus)
    : [...currentBuses, bus]

  const primaryBus = nextBuses[0] ?? 'M'

  return updateChannel(state, inputId, {
    buses: nextBuses,
    bus: primaryBus
  })
}

export function setChannelBuses(
  state: AudioState,
  inputId: InputId,
  buses: AudioBus[]
): AudioState {
  const primaryBus = buses[0] ?? 'M'
  return updateChannel(state, inputId, {
    buses,
    bus: primaryBus
  })
}

export function addChannel(state: AudioState, channel: AudioChannelState): AudioState {
  if (state.channels.some((c) => c.inputId === channel.inputId)) return state
  return { ...state, channels: [...state.channels, channel] }
}

export function removeChannel(state: AudioState, inputId: InputId): AudioState {
  const channels = state.channels.filter((c) => c.inputId !== inputId)
  return channels.length === state.channels.length ? state : { ...state, channels }
}

export function updateChannel(
  state: AudioState,
  inputId: InputId,
  patch: Partial<AudioChannelState>
): AudioState {
  if (!state.channels.some((c) => c.inputId === inputId)) {
    const created = { ...createChannel(inputId), ...patch }
    return { ...state, channels: [...state.channels, created] }
  }
  return {
    ...state,
    channels: state.channels.map((c) => (c.inputId === inputId ? { ...c, ...patch } : c))
  }
}

/**
 * Solo is exclusive in effect but not in state: toggling solo on one channel
 * must not silently rewrite the others, because an operator expects their mute
 * choices to survive. Anything not soloed is simply inaudible while any solo is
 * active.
 */
export function hasActiveSolo(state: AudioState): boolean {
  return state.channels.some((c) => c.solo)
}

/**
 * Effective gain for one channel, folding in mute, solo and the master fader.
 * Returns 0 when the channel should be silent.
 */
export function effectiveGain(state: AudioState, inputId: InputId): number {
  const channel = state.channels.find((c) => c.inputId === inputId)
  if (!channel) return 0
  // Two independent mutes: the operator's own, and the one AFV applies while the
  // input is off air. Either one is silence.
  if (channel.muted || channel.afvMuted) return 0
  if (hasActiveSolo(state) && !channel.solo) return 0
  if (state.masterMuted) return 0
  const gain = Number.isFinite(channel.gain) ? channel.gain : 0
  const master = Number.isFinite(state.masterGain) ? state.masterGain : 0
  return Math.max(0, gain * master)
}

/** Channels that will actually be heard, in stable order. */
export function audibleChannels(state: AudioState): AudioChannelState[] {
  return state.channels.filter((c) => effectiveGain(state, c.inputId) > 0)
}

/** Gain of a whole bus, used by the mixer's bus faders. */
export function busGain(state: AudioState, bus: AudioBus): number {
  return state.channels
    .filter((c) => isChannelOnBus(c, bus))
    .reduce((max, c) => Math.max(max, effectiveGain(state, c.inputId)), 0)
}

/** Convert a fader value to decibels for display. 0 maps to -inf. */
export function gainToDb(gain: number): number {
  if (!Number.isFinite(gain) || gain <= 0) return -Infinity
  return 20 * Math.log10(gain)
}

export function formatDb(gain: number): string {
  const db = gainToDb(gain)
  if (!Number.isFinite(db)) return '-inf'
  const rounded = Math.abs(db) < 0.05 ? 0 : db
  return `${rounded > 0 ? '+' : ''}${rounded.toFixed(1)} dB`
}

/**
 * Peak level to a 0..1 meter position, so meters read usefully across the whole
 * range instead of collapsing the top of the scale.
 */
export function levelToMeter(peak: number): number {
  if (!Number.isFinite(peak) || peak <= 0) return 0
  const db = 20 * Math.log10(Math.min(1, peak))
  const floor = -60
  if (db <= floor) return 0
  return Math.min(1, (db - floor) / -floor)
}

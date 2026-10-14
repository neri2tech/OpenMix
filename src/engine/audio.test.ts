import { describe, expect, it } from 'vitest'
import {
  ALL_AUDIO_BUSES,
  addChannel,
  audibleChannels,
  busGain,
  createAudioState,
  createChannel,
  effectiveGain,
  formatDb,
  gainToDb,
  hasActiveSolo,
  isChannelOnBus,
  levelToMeter,
  removeChannel,
  setChannelBuses,
  toggleChannelBus,
  updateChannel
} from './audio'

describe('audio state', () => {
  it('adds a channel once', () => {
    const state = addChannel(createAudioState(), createChannel('in_a'))
    expect(addChannel(state, createChannel('in_a'))).toBe(state)
  })

  it('removes a channel and keeps identity when there is nothing to remove', () => {
    const state = addChannel(createAudioState(), createChannel('in_a'))
    expect(removeChannel(state, 'in_zzz')).toBe(state)
    expect(removeChannel(state, 'in_a').channels).toHaveLength(0)
  })

  it('patches a single channel', () => {
    let state = addChannel(addChannel(createAudioState(), createChannel('in_a')), createChannel('in_b'))
    state = updateChannel(state, 'in_a', { gain: 0.5 })
    expect(state.channels.find((c) => c.inputId === 'in_a')!.gain).toBe(0.5)
    expect(state.channels.find((c) => c.inputId === 'in_b')!.gain).toBe(1)
  })
})

describe('effectiveGain', () => {
  it('is unity by default', () => {
    const state = addChannel(createAudioState(), createChannel('in_a'))
    expect(effectiveGain(state, 'in_a')).toBe(1)
  })

  it('is silent for an unknown channel', () => {
    expect(effectiveGain(createAudioState(), 'nope')).toBe(0)
  })

  it('multiplies channel gain by master gain', () => {
    let state = addChannel(createAudioState(), createChannel('in_a'))
    state = { ...state, masterGain: 0.5 }
    expect(effectiveGain(state, 'in_a')).toBeCloseTo(0.5)
  })

  it('mute wins over everything else', () => {
    let state = addChannel(createAudioState(), createChannel('in_a'))
    state = updateChannel(state, 'in_a', { muted: true, solo: true })
    expect(effectiveGain(state, 'in_a')).toBe(0)
  })

  it('tracks AFV silence separately from the operator mute', () => {
    let state = addChannel(createAudioState(), createChannel('in_a'))
    state = updateChannel(state, 'in_a', { afv: true, afvMuted: true })
    expect(effectiveGain(state, 'in_a')).toBe(0)
    // Going on air clears AFV's flag; a manual mute is untouched by that and
    // still silences the channel on its own.
    state = updateChannel(state, 'in_a', { afvMuted: false, muted: true })
    expect(effectiveGain(state, 'in_a')).toBe(0)
    state = updateChannel(state, 'in_a', { muted: false })
    expect(effectiveGain(state, 'in_a')).toBeCloseTo(1)
  })

  it('master mute silences everything', () => {
    const state = {
      ...addChannel(createAudioState(), createChannel('in_a')),
      masterMuted: true
    }
    expect(effectiveGain(state, 'in_a')).toBe(0)
  })

  it('a solo mutes the channels that are not soloed', () => {
    let state = addChannel(addChannel(createAudioState(), createChannel('in_a')), createChannel('in_b'))
    state = updateChannel(state, 'in_a', { solo: true })
    expect(hasActiveSolo(state)).toBe(true)
    expect(effectiveGain(state, 'in_a')).toBe(1)
    expect(effectiveGain(state, 'in_b')).toBe(0)
  })

  it('solo is a temporary filter: other gains survive it', () => {
    let state = addChannel(addChannel(createAudioState(), createChannel('in_a')), createChannel('in_b'))
    state = updateChannel(state, 'in_b', { gain: 0.25, solo: true })
    expect(effectiveGain(state, 'in_b')).toBeCloseTo(0.25)
    // Clearing solo restores the untouched channel.
    const cleared = updateChannel(state, 'in_b', { solo: false })
    expect(effectiveGain(cleared, 'in_a')).toBe(1)
  })

  it('never returns a negative or non-finite gain', () => {
    let state = addChannel(createAudioState(), createChannel('in_a'))
    state = updateChannel(state, 'in_a', { gain: -3 })
    expect(effectiveGain(state, 'in_a')).toBe(0)
    state = updateChannel(state, 'in_a', { gain: Number.NaN })
    expect(effectiveGain(state, 'in_a')).toBe(0)
  })
})

describe('audibleChannels and buses', () => {
  it('lists only channels that would be heard', () => {
    let state = addChannel(addChannel(createAudioState(), createChannel('in_a')), createChannel('in_b'))
    state = updateChannel(state, 'in_b', { muted: true })
    expect(audibleChannels(state).map((c) => c.inputId)).toEqual(['in_a'])
  })

  it('reports the loudest gain on a bus', () => {
    let state = addChannel(
      addChannel(createAudioState(), createChannel('in_a', 'A')),
      createChannel('in_b', 'A')
    )
    state = updateChannel(state, 'in_b', { gain: 0.75 })
    expect(busGain(state, 'A')).toBeCloseTo(1)
    expect(busGain(state, 'B')).toBe(0)
  })
})

describe('metering helpers', () => {
  it('converts gain to decibels', () => {
    expect(gainToDb(1)).toBeCloseTo(0)
    expect(gainToDb(0.5)).toBeCloseTo(-6.02, 1)
    expect(gainToDb(0)).toBe(-Infinity)
  })

  it('formats decibels for display', () => {
    expect(formatDb(1)).toBe('0.0 dB')
    expect(formatDb(2)).toBe('+6.0 dB')
    expect(formatDb(0)).toBe('-inf')
  })

  it('maps level to a 0..1 meter position', () => {
    expect(levelToMeter(0)).toBe(0)
    expect(levelToMeter(1)).toBe(1)
    expect(levelToMeter(0.5)).toBeGreaterThan(0.5)
    expect(levelToMeter(0.00001)).toBe(0)
  })
})

describe('vMix 29 multi-bus routing', () => {
  it('exposes all 8 buses: Master plus A-G', () => {
    expect(ALL_AUDIO_BUSES).toEqual(['M', 'A', 'B', 'C', 'D', 'E', 'F', 'G'])
  })

  it('initializes channel with Master bus by default', () => {
    const channel = createChannel('in_mic')
    expect(channel.bus).toBe('M')
    expect(channel.buses).toEqual(['M'])
    expect(isChannelOnBus(channel, 'M')).toBe(true)
    expect(isChannelOnBus(channel, 'A')).toBe(false)
  })

  it('toggles buses independently for an input', () => {
    let state = addChannel(createAudioState(), createChannel('in_mic'))
    // Add Bus A while keeping Master
    state = toggleChannelBus(state, 'in_mic', 'A')
    let ch = state.channels.find((c) => c.inputId === 'in_mic')!
    expect(ch.buses).toContain('M')
    expect(ch.buses).toContain('A')
    expect(isChannelOnBus(ch, 'M')).toBe(true)
    expect(isChannelOnBus(ch, 'A')).toBe(true)

    // Add Bus B
    state = toggleChannelBus(state, 'in_mic', 'B')
    ch = state.channels.find((c) => c.inputId === 'in_mic')!
    expect(isChannelOnBus(ch, 'B')).toBe(true)

    // Remove Master
    state = toggleChannelBus(state, 'in_mic', 'M')
    ch = state.channels.find((c) => c.inputId === 'in_mic')!
    expect(isChannelOnBus(ch, 'M')).toBe(false)
    expect(isChannelOnBus(ch, 'A')).toBe(true)
    expect(isChannelOnBus(ch, 'B')).toBe(true)

    // Verify busGain calculates across multi-buses
    expect(busGain(state, 'A')).toBeCloseTo(1)
    expect(busGain(state, 'B')).toBeCloseTo(1)
    expect(busGain(state, 'M')).toBe(0)
  })

  it('sets buses explicitly with setChannelBuses', () => {
    let state = addChannel(createAudioState(), createChannel('in_music'))
    state = setChannelBuses(state, 'in_music', ['A', 'C', 'G'])
    const ch = state.channels.find((c) => c.inputId === 'in_music')!
    expect(ch.buses).toEqual(['A', 'C', 'G'])
    expect(isChannelOnBus(ch, 'A')).toBe(true)
    expect(isChannelOnBus(ch, 'C')).toBe(true)
    expect(isChannelOnBus(ch, 'G')).toBe(true)
    expect(isChannelOnBus(ch, 'M')).toBe(false)
  })
})

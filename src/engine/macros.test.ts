import { describe, expect, it } from 'vitest'
import type { InputDefinition } from '@shared/types'
import {
  findMacroByChord,
  formatWebScript,
  functionCatalogue,
  lookupFunction,
  macroIntentFor,
  normaliseMacro,
  parseBus,
  parseTimeSpanSeconds,
  parseWebScript,
  planMacro,
  resolveInputRef,
  validateMacro,
  volumeToGain,
  type Macro
} from './macros'

function input(id: string, name: string): InputDefinition {
  return {
    id,
    kind: 'camera',
    name,
    source: {},
    createdAt: 0,
    loop: false,
    paused: false
  }
}

const inputs = [input('a', 'Camera 1'), input('b', 'Camera 2'), input('c', 'Titles')]

describe('function catalogue', () => {
  it('resolves a documented function case-insensitively', () => {
    for (const name of ['Cut', 'cut', 'CUT']) {
      const lookup = lookupFunction(name)
      expect(lookup.found).toBe(true)
    }
    const cut = lookupFunction('cut')
    if (cut.found) {
      expect(cut.entry.support).toBe('supported')
      expect(cut.entry.group).toBe('Transitions')
    }
  })

  it('recognises documented families OpenMix cannot run, and says why', () => {
    const replay = lookupFunction('ReplayPlayLastEvent')
    expect(replay.found).toBe(false)
    if (!replay.found && replay.knownUnsupported) {
      expect(replay.knownUnsupported).toBe(true)
      expect(replay.reason).toContain('Instant Replay')
    }

    const ndi = lookupFunction('NDISelectSourceByName')
    expect(ndi.found).toBe(false)
    if (!ndi.found && ndi.knownUnsupported) expect(ndi.reason).toContain('NDI')
  })

  it('separates an unknown name from a known-but-missing one', () => {
    const bogus = lookupFunction('MakeCoffee')
    expect(bogus.found).toBe(false)
    if (!bogus.found) expect(bogus.knownUnsupported).toBe(false)
  })

  it('never lists a function twice, since three front ends share this catalogue', () => {
    const names = functionCatalogue().map((entry) => entry.fn.toLowerCase())
    expect(new Set(names).size).toBe(names.length)
  })

  it('documents buses A-G plus master, not an invented bus H', () => {
    expect(lookupFunction('BusGAudio').found).toBe(true)
    expect(lookupFunction('BusHAudio').found).toBe(false)
  })
})

describe('macroIntentFor', () => {
  it('maps transitions, including the stinger slots', () => {
    expect(macroIntentFor({ id: 's', fn: 'Cut' })).toEqual({ kind: 'cut' })
    expect(macroIntentFor({ id: 's', fn: 'Fade', durationMs: 1000 })).toEqual({
      kind: 'transition',
      transition: 'fade',
      durationMs: 1000
    })
    expect(macroIntentFor({ id: 's', fn: 'Stinger1' })).toEqual({ kind: 'stinger', slot: 1 })
    expect(macroIntentFor({ id: 's', fn: 'Stinger2' })).toEqual({ kind: 'stinger', slot: 2 })
  })

  it('tells overlay in, out and toggle apart', () => {
    expect(macroIntentFor({ id: 's', fn: 'OverlayInput1In', inputRef: '2' })).toEqual({
      kind: 'overlay',
      channel: 1,
      mode: 'in',
      inputRef: '2'
    })
    expect(macroIntentFor({ id: 's', fn: 'OverlayInput1Out' })).toMatchObject({ mode: 'out' })
    expect(macroIntentFor({ id: 's', fn: 'OverlayInput1Off' })).toMatchObject({ mode: 'out' })
    expect(macroIntentFor({ id: 's', fn: 'OverlayInput3' })).toMatchObject({
      kind: 'overlay',
      channel: 3,
      mode: 'toggle'
    })
    expect(macroIntentFor({ id: 's', fn: 'OverlayInputAllOff' })).toEqual({ kind: 'overlayAllOff' })
  })

  it('converts volume in percent and gain in dB to the mixer scale', () => {
    expect(macroIntentFor({ id: 's', fn: 'SetVolume', value: '50' })).toEqual({
      kind: 'gain',
      inputRef: '',
      gain: 0.5
    })
    const gain = macroIntentFor({ id: 's', fn: 'SetGain', value: '6.0206' })
    expect(gain.kind).toBe('gain')
    if (gain.kind === 'gain') expect(gain.gain).toBeCloseTo(2, 3)
  })

  it('routes bus mixer and bus assignment functions', () => {
    expect(macroIntentFor({ id: 's', fn: 'SetVolumeBusMixerB', value: '100' })).toEqual({
      kind: 'bus',
      bus: 'B',
      gain: 1
    })
    expect(macroIntentFor({ id: 's', fn: 'AudioBusOn', value: 'c', inputRef: '1' })).toEqual({
      kind: 'busAssign',
      bus: 'C',
      on: true,
      inputRef: '1'
    })
  })

  it('keeps Audio Follow Video distinct from muting', () => {
    expect(macroIntentFor({ id: 's', fn: 'AudioAutoOn', inputRef: '1' })).toEqual({
      kind: 'afv',
      mode: 'on',
      inputRef: '1'
    })
    expect(macroIntentFor({ id: 's', fn: 'AudioOff', inputRef: '1' })).toEqual({
      kind: 'audio',
      mode: 'mute',
      inputRef: '1'
    })
  })

  it('parses a countdown timespan', () => {
    expect(macroIntentFor({ id: 's', fn: 'SetCountdown', value: '00:05:00' })).toEqual({
      kind: 'countdown',
      mode: 'set',
      inputRef: '',
      seconds: 300
    })
    expect(parseTimeSpanSeconds('01:30')).toBe(90)
    expect(parseTimeSpanSeconds('45')).toBe(45)
    expect(parseTimeSpanSeconds('nonsense')).toBeNull()
  })

  it('carries title field writes through SelectedName', () => {
    expect(
      macroIntentFor({ id: 's', fn: 'SetText', inputRef: '3', selectedName: 'Headline.Text', value: 'Hello' })
    ).toEqual({ kind: 'titleText', inputRef: '3', field: 'Headline.Text', value: 'Hello' })
  })

  it('maps ScriptStart to a nested macro and the dynamic slots by number', () => {
    expect(macroIntentFor({ id: 's', fn: 'ScriptStart', value: 'Intro' })).toEqual({
      kind: 'macro',
      name: 'Intro'
    })
    expect(macroIntentFor({ id: 's', fn: 'SetDynamicValue3', value: 'x' })).toEqual({
      kind: 'dynamic',
      slot: 3,
      value: 'x'
    })
  })

  it('reports an unsupported function as a reasoned intent instead of throwing', () => {
    const intent = macroIntentFor({ id: 's', fn: 'ReplayFastForward' })
    expect(intent.kind).toBe('unsupported')
    if (intent.kind === 'unsupported') expect(intent.reason).toContain('Instant Replay')
  })

  it('rejects an unknown function by name', () => {
    const intent = macroIntentFor({ id: 's', fn: 'MakeCoffee' })
    expect(intent.kind).toBe('unsupported')
    if (intent.kind === 'unsupported') expect(intent.reason).toContain('MakeCoffee')
  })
})

describe('validateMacro', () => {
  const base: Macro = { id: 'm', name: 'Show opener', enabled: true, steps: [] }

  it('requires a name and at least one step', () => {
    expect(validateMacro({ ...base, name: '  ' }).map((i) => i.message)).toContain('Give the macro a name.')
    expect(validateMacro(base).map((i) => i.message)).toContain('Add at least one step.')
  })

  it('flags a step whose function needs an input', () => {
    const issues = validateMacro({
      ...base,
      steps: [{ id: 's1', fn: 'PreviewInput' }]
    })
    expect(issues.some((i) => i.stepId === 's1' && i.message.includes('needs an Input'))).toBe(true)
  })

  it('passes a well-formed macro', () => {
    const issues = validateMacro({
      ...base,
      steps: [
        { id: 's1', fn: 'PreviewInput', inputRef: '1' },
        { id: 's2', fn: 'Fade', durationMs: 500 },
        { id: 's3', fn: 'Sleep', delayMs: 1000 }
      ]
    })
    expect(issues).toEqual([])
  })
})

describe('planMacro', () => {
  const opener: Macro = {
    id: 'm1',
    name: 'Opener',
    enabled: true,
    steps: [
      { id: 's1', fn: 'PreviewInput', inputRef: '1' },
      { id: 's2', fn: 'Sleep', delayMs: 250 },
      { id: 's3', fn: 'Fade', durationMs: 1000 }
    ]
  }

  it('accumulates delays into an absolute timeline', () => {
    const plan = planMacro([opener], opener)
    // A Sleep is a wait, not an action, so it never appears in the plan — but it
    // still moves the cursor, and the trailing wait counts towards the duration.
    expect(plan.steps.map((s) => s.intent.kind)).toEqual(['preview', 'transition'])
    expect(plan.steps.map((s) => s.atMs)).toEqual([0, 250])
    expect(plan.durationMs).toBe(250)
    expect(plan.issues).toEqual([])
  })

  it('expands a nested macro in place', () => {
    const inner: Macro = {
      id: 'm2',
      name: 'Titles on',
      enabled: true,
      steps: [{ id: 'i1', fn: 'OverlayInput1In', inputRef: '3' }]
    }
    const outer: Macro = {
      id: 'm3',
      name: 'Outer',
      enabled: true,
      steps: [
        { id: 'o1', fn: 'Cut' },
        { id: 'o2', fn: 'ScriptStart', value: 'Titles on' },
        { id: 'o3', fn: 'Sleep', delayMs: 500 }
      ]
    }
    const plan = planMacro([inner, outer], outer)
    expect(plan.steps.map((s) => s.macroName)).toEqual(['Outer', 'Outer', 'Titles on'])
    expect(plan.steps[2]!.atMs).toBe(0)
    expect(plan.durationMs).toBe(500)
  })

  it('stops a self-referencing macro instead of recursing forever', () => {
    const loop: Macro = {
      id: 'm4',
      name: 'Loop',
      enabled: true,
      steps: [
        { id: 'l1', fn: 'Cut' },
        { id: 'l2', fn: 'ScriptStart', value: 'Loop' }
      ]
    }
    const plan = planMacro([loop], loop)
    expect(plan.issues.some((i) => i.message.includes('calls itself'))).toBe(true)
    expect(plan.steps).toHaveLength(2)
  })

  it('reports a missing macro rather than silently doing nothing', () => {
    const broken: Macro = {
      id: 'm5',
      name: 'Broken',
      enabled: true,
      steps: [{ id: 'b1', fn: 'ScriptStart', value: 'Nope' }]
    }
    const plan = planMacro([broken], broken)
    expect(plan.issues.some((i) => i.message.includes('was not found'))).toBe(true)
  })
})

describe('web scripting syntax', () => {
  // Straight out of the guide's Web Scripting example (pp. 230-231).
  const script = [
    '# overlay a title for 2 seconds',
    'Function=OverlayInput1In&Input=Title 0- The Classic Blue.gtzip',
    'Sleep 2000',
    'Function=OverlayInput1Out'
  ].join('\n')

  it('parses Function= lines and the Sleep command', () => {
    const steps = parseWebScript(script)
    expect(steps).toHaveLength(3)
    expect(steps[0]).toMatchObject({ fn: 'OverlayInput1In', inputRef: 'Title 0- The Classic Blue.gtzip' })
    expect(steps[1]).toMatchObject({ fn: 'Sleep', delayMs: 2000 })
    expect(steps[2]).toMatchObject({ fn: 'OverlayInput1Out' })
  })

  it('parses the full query-string form including Duration and SelectedName', () => {
    const steps = parseWebScript(
      'Function=SetText&Input=Title.gtzip&SelectedName=Description.Text&Value=Hello World&Duration=1000'
    )
    expect(steps[0]).toMatchObject({
      fn: 'SetText',
      inputRef: 'Title.gtzip',
      selectedName: 'Description.Text',
      value: 'Hello World',
      durationMs: 1000
    })
  })

  it('round-trips through the formatter', () => {
    const steps = parseWebScript(script)
    const round = parseWebScript(formatWebScript(steps))
    expect(round.map((s) => s.fn)).toEqual(steps.map((s) => s.fn))
    expect(round[0]!.inputRef).toBe(steps[0]!.inputRef)
  })

  it('ignores blank lines and leaves unknown syntax alone', () => {
    expect(parseWebScript('\n\n   \nGarbage here\n')).toEqual([])
  })
})

describe('resolveInputRef', () => {
  const ctx = { previewInputId: 'a', programInputId: 'b' }

  it('resolves a 1-based number', () => {
    expect(resolveInputRef('2', inputs, ctx)).toBe('b')
    expect(resolveInputRef('3', inputs, ctx)).toBe('c')
    expect(resolveInputRef('99', inputs, ctx)).toBeNull()
  })

  it('resolves 0 to Preview and -1 to Active, as the guide specifies', () => {
    expect(resolveInputRef('0', inputs, ctx)).toBe('a')
    expect(resolveInputRef('-1', inputs, ctx)).toBe('b')
  })

  it('resolves a full, case-sensitive name', () => {
    expect(resolveInputRef('Camera 2', inputs, ctx)).toBe('b')
    expect(resolveInputRef('camera 2', inputs, ctx)).toBeNull()
  })

  it('resolves an id (the Key attribute in the XML state)', () => {
    expect(resolveInputRef('c', inputs, ctx)).toBe('c')
  })

  it('walks forward and backward for the relative functions', () => {
    expect(resolveInputRef('next', inputs, ctx)).toBe('b')
    expect(resolveInputRef('prev', inputs, ctx)).toBe('c')
  })

  it('returns null for an empty or missing reference', () => {
    expect(resolveInputRef(undefined, inputs, ctx)).toBeNull()
    expect(resolveInputRef('   ', inputs, ctx)).toBeNull()
  })
})

describe('helpers', () => {
  it('maps volume percentages onto the mixer scale and clamps them', () => {
    expect(volumeToGain('0')).toBe(0)
    expect(volumeToGain('100')).toBe(1)
    expect(volumeToGain('500')).toBe(2)
    expect(volumeToGain('nonsense')).toBe(1)
  })

  it('accepts A-D bus letters and falls back to master', () => {
    expect(parseBus('a')).toBe('A')
    expect(parseBus('D')).toBe('D')
    expect(parseBus('Z')).toBe('M')
    expect(parseBus(undefined)).toBe('M')
  })

  it('finds a macro by chord, ignoring disabled ones', () => {
    const macros: Macro[] = [
      { id: '1', name: 'A', enabled: true, chord: 'ctrl+shift+1', steps: [] },
      { id: '2', name: 'B', enabled: false, chord: 'ctrl+shift+2', steps: [] }
    ]
    expect(findMacroByChord(macros, 'CTRL+SHIFT+1')?.id).toBe('1')
    expect(findMacroByChord(macros, 'ctrl+shift+2')).toBeNull()
  })

  it('normalises a macro loaded from disk', () => {
    const macro = normaliseMacro({ name: 'From disk', steps: [{ id: 'x', fn: 'Cut', delayMs: -5 }] }, 0)
    expect(macro.enabled).toBe(true)
    expect(macro.steps[0]!.delayMs).toBe(0)
    expect(macro.steps[0]!.id).toBe('x')
  })
})

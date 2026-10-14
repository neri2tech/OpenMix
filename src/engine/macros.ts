/**
 * Macro / Web-Script engine.
 *
 * vMix documents two ways to fire a sequence of functions: Shortcuts that can
 * run several functions at once (User Guide p. 129) and Web Scripting, which
 * accepts one `Function=…` line per step with an extra `Sleep` command
 * (pp. 230-231). Both are the same underlying idea — an ordered list of
 * function calls with optional waits — so OpenMix models both with one `Macro`
 * type and keeps the whole thing pure here.
 *
 * Nothing in this file dispatches anything. It answers three questions the
 * renderer, the HTTP API and the TCP API all ask:
 *
 *   1. Is this function name real, and can we actually run it? (`lookupFunction`)
 *   2. Given a macro, what should happen, in what order, and when? (`planMacro`)
 *   3. Given one step, what does it mean? (`macroIntentFor`)
 *
 * The split matters because the same catalogue must drive three front ends — a
 * GUI editor, `GET /API/?Function=…` and the TCP `FUNCTION` command — and they
 * must never disagree about which functions exist.
 */

import type { AudioBus, InputDefinition, InputId, TransitionKind } from '@shared/types'

/* ------------------------------------------------------------------ model */

export interface MacroStep {
  id: string
  /** vMix function name exactly as published in the guide's reference, e.g. `Cut`. */
  fn: string
  /**
   * `Input` parameter. Number, name, `0` (preview), `-1` (active) or a key —
   * see `resolveInputRef`.
   */
  inputRef?: string
  /** `Value` parameter. */
  value?: string
  /** `Duration` parameter, milliseconds. */
  durationMs?: number
  /** Title/XAML field name (`SelectedName`). */
  selectedName?: string
  /** `SelectedIndex` parameter. */
  selectedIndex?: number
  /** Milliseconds to wait *before* running this step. */
  delayMs?: number
}

export interface Macro {
  id: string
  name: string
  steps: MacroStep[]
  /** Optional keyboard chord that runs the whole macro. */
  chord?: string
  enabled: boolean
}

/**
 * What a step actually means, once the catalogue has interpreted it.
 *
 * The renderer turns these into reducer actions; the engine never does. Keeping
 * it a plain union (rather than a function) is what makes a macro testable
 * without a running app.
 */
export type MacroIntent =
  | { kind: 'cut' }
  | { kind: 'transition'; transition: TransitionKind; durationMs?: number }
  | { kind: 'stinger'; slot: number }
  | { kind: 'ftb' }
  | { kind: 'preview'; inputRef: string }
  | { kind: 'quickplay'; inputRef: string }
  | { kind: 'overlay'; channel: number; mode: 'in' | 'out' | 'toggle'; inputRef?: string }
  | { kind: 'overlayAllOff' }
  | { kind: 'audio'; mode: 'mute' | 'unmute' | 'toggle' | 'soloOn' | 'soloOff' | 'soloAllOff'; inputRef?: string }
  | { kind: 'afv'; mode: 'on' | 'off' | 'toggle'; inputRef: string }
  | { kind: 'gain'; inputRef: string; gain: number }
  | { kind: 'pan'; inputRef: string; pan: number }
  | { kind: 'bus'; bus: AudioBus; gain: number }
  | { kind: 'busAssign'; bus: AudioBus; on: boolean; inputRef: string }
  | { kind: 'masterGain'; gain: number }
  | { kind: 'record'; mode: 'start' | 'stop' | 'toggle' }
  | { kind: 'stream'; mode: 'start' | 'stop' | 'toggle' }
  | { kind: 'multiCorder'; mode: 'start' | 'stop' | 'toggle' }
  | { kind: 'snapshot' }
  | { kind: 'input'; mode: 'pause' | 'play' | 'restart' | 'loopOn' | 'loopOff' | 'loopToggle'; inputRef: string }
  | { kind: 'seek'; inputRef: string; positionMs: number }
  | { kind: 'rate'; inputRef: string; rate: number }
  | { kind: 'rename'; inputRef: string; name: string }
  | { kind: 'close'; inputRef: string }
  | { kind: 'selectIndex'; inputRef: string; index: number }
  | { kind: 'titleText'; inputRef: string; field: string; value: string }
  | { kind: 'titleImage'; inputRef: string; field: string; value: string }
  | { kind: 'titlePreset'; inputRef: string; index: number }
  | { kind: 'tickerSpeed'; inputRef: string; speed: number }
  | { kind: 'countdown'; mode: 'set' | 'start' | 'stop'; inputRef: string; seconds?: number }
  | { kind: 'dataRow'; inputRef?: string; mode: 'next' | 'prev' | 'select'; index?: number }
  | { kind: 'dataAuto'; on: boolean; inputRef?: string }
  | { kind: 'playlist'; mode: 'next' | 'prev' | 'select' | 'start' | 'stop' | 'toggle'; index?: number }
  | { kind: 'preset'; mode: 'save' | 'open' | 'last'; name?: string }
  | { kind: 'category'; value: string }
  | { kind: 'dialog'; dialog: 'call' | 'audio' | 'datasources' }
  | { kind: 'fullscreen'; mode: 'toggle' | 'on' | 'off' }
  | { kind: 'fullscreenSource'; value: string }
  | { kind: 'undo' }
  | { kind: 'macro'; name: string }
  | { kind: 'script'; mode: 'stop' | 'stopAll' }
  | { kind: 'dynamic'; slot: 1 | 2 | 3 | 4; value: string }
  | { kind: 'wait'; ms: number }
  | { kind: 'unsupported'; fn: string; reason: string }

/* -------------------------------------------------------------- catalogue */

/** How completely OpenMix can honour a documented function. */
export type FunctionSupport = 'supported' | 'partial' | 'unsupported'

export interface CatalogueEntry {
  fn: string
  group: string
  /** One line, shown in the macro editor and the shortcut/API reference. */
  description: string
  support: FunctionSupport
  /** Required for `partial` / `unsupported`: what is missing, and why. */
  reason?: string
  /** Parameter names this function reads, for UI hints. */
  params?: Array<'Input' | 'Value' | 'Duration' | 'SelectedName' | 'SelectedIndex'>
}

/** Transition shorthands share one shape, so they are generated, not listed. */
const TRANSITION_FUNCTIONS: Array<[string, TransitionKind]> = [
  ['Cut', 'cut'],
  ['CutDirect', 'cut'],
  ['Fade', 'fade'],
  ['Zoom', 'zoom'],
  ['Wipe', 'wipe'],
  ['WipeReverse', 'wiperiverse'],
  ['Slide', 'slide'],
  ['SlideReverse', 'slidereverse'],
  ['VerticalWipe', 'verticalwipe'],
  ['VerticalSlide', 'verticalslide'],
  ['Fly', 'fly'],
  ['FlyRotate', 'flyrotate'],
  ['CrossZoom', 'crosszoom'],
  ['Cube', 'cube'],
  ['CubeZoom', 'cubezoom'],
  ['Merge', 'merge']
]

const transitionEntries: CatalogueEntry[] = TRANSITION_FUNCTIONS.map(([fn, kind]) => ({
  fn,
  group: 'Transitions',
  description: `Take Preview to Output with the ${fn} transition${
    kind === 'cut' ? ' (instant)' : ''
  }`,
  support: 'supported',
  params: fn === 'Cut' || fn === 'CutDirect' ? ['Input'] : ['Input', 'Duration']
}))

const stingerEntries: CatalogueEntry[] = [1, 2].map((slot) => ({
  fn: `Stinger${slot}`,
  group: 'Transitions',
  description: `Take Preview to Output using Stinger ${slot}`,
  support: 'supported',
  params: ['Duration']
}))

const overlayEntries: CatalogueEntry[] = [1, 2, 3, 4, 5, 6, 7, 8].flatMap((n) => [
  {
    fn: `OverlayInput${n}`,
    group: 'Overlays',
    description: `Toggle Overlay ${n} on air`,
    support: 'supported' as const,
    params: ['Input'] as CatalogueEntry['params']
  },
  {
    fn: `OverlayInput${n}In`,
    group: 'Overlays',
    description: `Transition Overlay ${n} in`,
    support: 'supported' as const,
    params: ['Input'] as CatalogueEntry['params']
  },
  {
    fn: `OverlayInput${n}Out`,
    group: 'Overlays',
    description: `Transition Overlay ${n} out`,
    support: 'supported' as const
  },
  {
    fn: `OverlayInput${n}Off`,
    group: 'Overlays',
    description: `Turn Overlay ${n} off immediately`,
    support: 'supported' as const
  },
  {
    fn: `OverlayInput${n}Last`,
    group: 'Overlays',
    description: `Re-send the last input used on Overlay ${n}`,
    support: 'partial' as const,
    reason: 'OpenMix keeps one input per channel; the previous occupant is not remembered'
  },
  {
    fn: `OverlayInput${n}Zoom`,
    group: 'Overlays',
    description: `Zoom Overlay ${n} to full frame`,
    support: 'unsupported' as const,
    reason: 'The overlay zoom toggle from vMix is not implemented; set the channel rect instead'
  }
])

const audioEntries: CatalogueEntry[] = [
  { fn: 'Audio', group: 'Audio', description: 'Toggle audio mute for an Input', support: 'supported', params: ['Input'] },
  { fn: 'AudioOn', group: 'Audio', description: 'Unmute an Input', support: 'supported', params: ['Input'] },
  { fn: 'AudioOff', group: 'Audio', description: 'Mute an Input', support: 'supported', params: ['Input'] },
  { fn: 'AudioAuto', group: 'Audio', description: 'Toggle Audio Follow Video for an Input', support: 'supported', params: ['Input'] },
  { fn: 'AudioAutoOn', group: 'Audio', description: 'Enable Audio Follow Video', support: 'supported', params: ['Input'] },
  { fn: 'AudioAutoOff', group: 'Audio', description: 'Disable Audio Follow Video', support: 'supported', params: ['Input'] },
  { fn: 'Solo', group: 'Audio', description: 'Toggle Solo for an Input', support: 'supported', params: ['Input'] },
  { fn: 'SoloOn', group: 'Audio', description: 'Solo an Input', support: 'supported', params: ['Input'] },
  { fn: 'SoloOff', group: 'Audio', description: 'Un-solo an Input', support: 'supported', params: ['Input'] },
  { fn: 'SoloAllOff', group: 'Audio', description: 'Clear every Solo', support: 'supported' },
  {
    fn: 'SoloPFL',
    group: 'Audio',
    description: 'Toggle Solo PFL',
    support: 'partial',
    reason: 'OpenMix solos to the master bus; a separate PFL/headphone feed is not implemented'
  },
  { fn: 'SetVolume', group: 'Audio', description: 'Set an Input volume (0-100)', support: 'supported', params: ['Input', 'Value'] },
  { fn: 'SetVolumeFade', group: 'Audio', description: 'Fade an Input volume over Duration', support: 'partial', reason: 'The volume is set instantly; the fade ramp is not animated yet', params: ['Input', 'Value', 'Duration'] },
  { fn: 'SetGain', group: 'Audio', description: 'Set an Input gain in dB', support: 'supported', params: ['Input', 'Value'] },
  { fn: 'SetMasterVolume', group: 'Audio', description: 'Set the master output volume', support: 'supported', params: ['Value'] },
  { fn: 'SetMasterVolumeFade', group: 'Audio', description: 'Fade the master output volume', support: 'partial', reason: 'Applied instantly; no fade ramp', params: ['Value', 'Duration'] },
  { fn: 'SetHeadphonesVolume', group: 'Audio', description: 'Set the headphones volume', support: 'unsupported', reason: 'No separate headphone output device is opened' },
  { fn: 'SetBalance', group: 'Audio', description: 'Set stereo balance for an Input', support: 'supported', params: ['Input', 'Value'] },
  { fn: 'AudioBus', group: 'Audio', description: 'Toggle which bus an Input feeds', support: 'partial', reason: 'OpenMix assigns one bus per input; the toggle maps to A/B/C/D/M', params: ['Input', 'Value'] },
  { fn: 'AudioBusOn', group: 'Audio', description: 'Assign an Input to a bus', support: 'supported', params: ['Input', 'Value'] },
  { fn: 'AudioBusOff', group: 'Audio', description: 'Remove an Input from a bus', support: 'partial', reason: 'Returning an input to the master bus is the only "off" state modelled', params: ['Input', 'Value'] },
  { fn: 'AudioChannelMatrixApplyPreset', group: 'Audio', description: 'Apply a preset to the 16x16 channel matrix', support: 'supported', params: ['Input', 'Value'] },
  ...[...'ABCDEFG'].map((bus) => ({
    fn: `Bus${bus}Audio`,
    group: 'Audio',
    description: `Toggle bus ${bus} mute`,
    support: 'partial' as const,
    reason: 'Per-bus mute is not modelled; use the per-input bus routing instead'
  })),
  {
    fn: 'SetVolumeBusMixer',
    group: 'Audio',
    description: 'Set the master bus mixer volume',
    support: 'supported',
    params: ['Value']
  },
  ...[...'ABCDEFG'].map((bus) => ({
    fn: `SetVolumeBusMixer${bus}`,
    group: 'Audio',
    description: `Set the bus ${bus} mixer volume`,
    support: 'supported' as const,
    params: ['Value'] as CatalogueEntry['params']
  })),
  ...[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16].map((n) => ({
    fn: `SetVolumeChannelMixer${n}`,
    group: 'Audio',
    description: `Set channel ${n} of the 16x16 channel matrix`,
    support: 'unsupported' as FunctionSupport,
    reason:
      'The 16x16 matrix is edited as a grid in the Input Settings and Audio Mixer windows; per-channel API calls are not implemented'
  }))
]

const outputEntries: CatalogueEntry[] = [
  { fn: 'StartRecording', group: 'Recording', description: 'Start recording', support: 'supported' },
  { fn: 'StopRecording', group: 'Recording', description: 'Stop recording', support: 'supported' },
  { fn: 'StartStopRecording', group: 'Recording', description: 'Toggle recording', support: 'supported' },
  { fn: 'Snapshot', group: 'Recording', description: 'Save a PNG snapshot of Program', support: 'supported' },
  { fn: 'SnapshotInput', group: 'Recording', description: 'Save a snapshot of one input', support: 'unsupported', reason: 'Only the Program output can be snapshotted' },
  { fn: 'StartStreaming', group: 'Streaming', description: 'Start every enabled stream destination', support: 'supported' },
  { fn: 'StopStreaming', group: 'Streaming', description: 'Stop every stream destination', support: 'supported' },
  { fn: 'StartStopStreaming', group: 'Streaming', description: 'Toggle streaming', support: 'supported' },
  { fn: 'StartMultiCorder', group: 'MultiCorder', description: 'Start ISO recording', support: 'supported' },
  { fn: 'StopMultiCorder', group: 'MultiCorder', description: 'Stop ISO recording', support: 'supported' },
  { fn: 'StartStopMultiCorder', group: 'MultiCorder', description: 'Toggle ISO recording', support: 'supported' },
  { fn: 'FadeToBlack', group: 'Output & Interface', description: 'Toggle Fade To Black', support: 'supported' },
  { fn: 'Fullscreen', group: 'Output & Interface', description: 'Toggle the fullscreen output window', support: 'supported' },
  { fn: 'FullscreenOn', group: 'Output & Interface', description: 'Open the fullscreen output window', support: 'supported' },
  { fn: 'FullscreenOff', group: 'Output & Interface', description: 'Close the fullscreen output window', support: 'supported' },
  { fn: 'SetOutputFullscreen', group: 'Output & Interface', description: 'Choose the fullscreen source', support: 'supported', params: ['Value'] },
  { fn: 'Undo', group: 'Output & Interface', description: 'Undo the last action', support: 'supported' },
  { fn: 'SavePreset', group: 'Presets', description: 'Save the current session as a named preset', support: 'supported', params: ['Value'] },
  { fn: 'OpenPreset', group: 'Presets', description: 'Open a named preset', support: 'supported', params: ['Value'] },
  { fn: 'LastPreset', group: 'Presets', description: 'Open the last used preset', support: 'supported' },
  { fn: 'PreviewInput', group: 'Switching', description: 'Send an Input to Preview', support: 'supported', params: ['Input'] },
  { fn: 'QuickPlay', group: 'Switching', description: 'Send an Input straight to Output (Quick Play)', support: 'supported', params: ['Input'] },
  { fn: 'PreviewInputNext', group: 'Switching', description: 'Preview the next Input', support: 'supported' },
  { fn: 'PreviewInputPrevious', group: 'Switching', description: 'Preview the previous Input', support: 'supported' },
  { fn: 'OverlayInputAllOff', group: 'Overlays', description: 'Turn every overlay channel off', support: 'supported' },
  { fn: 'Pause', group: 'Inputs', description: 'Pause (freeze) an Input', support: 'supported', params: ['Input'] },
  { fn: 'Play', group: 'Inputs', description: 'Play an Input', support: 'supported', params: ['Input'] },
  { fn: 'PlayPause', group: 'Inputs', description: 'Toggle play / pause for an Input', support: 'supported', params: ['Input'] },
  { fn: 'Restart', group: 'Inputs', description: 'Restart file playback from the beginning', support: 'supported', params: ['Input'] },
  { fn: 'Loop', group: 'Inputs', description: 'Toggle looping', support: 'supported', params: ['Input'] },
  { fn: 'LoopOn', group: 'Inputs', description: 'Enable looping', support: 'supported', params: ['Input'] },
  { fn: 'LoopOff', group: 'Inputs', description: 'Disable looping', support: 'supported', params: ['Input'] },
  { fn: 'SetPosition', group: 'Inputs', description: 'Seek an Input to a position in milliseconds', support: 'supported', params: ['Input', 'Value'] },
  { fn: 'SetRate', group: 'Inputs', description: 'Set playback rate', support: 'supported', params: ['Input', 'Value'] },
  {
    fn: 'SetInputName',
    group: 'Inputs',
    description: 'Rename an Input',
    support: 'supported',
    params: ['Input', 'Value']
  },
  { fn: 'RemoveInput', group: 'Inputs', description: 'Close an Input', support: 'supported', params: ['Input'] },
  { fn: 'SetText', group: 'Titles & Data', description: 'Set a text field in a Title input', support: 'supported', params: ['Input', 'SelectedName', 'Value'] },
  { fn: 'SetImage', group: 'Titles & Data', description: 'Set an image field in a Title input', support: 'supported', params: ['Input', 'SelectedName', 'Value'] },
  { fn: 'SetTickerSpeed', group: 'Titles & Data', description: 'Set ticker speed', support: 'supported', params: ['Input', 'Value'] },
  { fn: 'SetCountdown', group: 'Titles & Data', description: 'Set a countdown duration (00:00:00)', support: 'supported', params: ['Input', 'Value'] },
  { fn: 'StartCountdown', group: 'Titles & Data', description: 'Start a countdown', support: 'supported', params: ['Input'] },
  { fn: 'StopCountdown', group: 'Titles & Data', description: 'Stop a countdown', support: 'supported', params: ['Input'] },
  { fn: 'DataSourceNextRow', group: 'Titles & Data', description: 'Advance the data source row', support: 'supported', params: ['Input'] },
  { fn: 'DataSourcePreviousRow', group: 'Titles & Data', description: 'Step the data source row back', support: 'supported', params: ['Input'] },
  { fn: 'DataSourceSelectRow', group: 'Titles & Data', description: 'Select a data source row by index', support: 'supported', params: ['Input', 'Value'] },
  { fn: 'DataSourceAutoNextOn', group: 'Titles & Data', description: 'Enable automatic data row advance', support: 'supported', params: ['Input'] },
  { fn: 'DataSourceAutoNextOff', group: 'Titles & Data', description: 'Disable automatic data row advance', support: 'supported', params: ['Input'] },
  { fn: 'DataSourceAutoNextOnOff', group: 'Titles & Data', description: 'Toggle automatic data row advance', support: 'supported', params: ['Input'] },
  { fn: 'PlayList', group: 'PlayList', description: 'Start or stop the media PlayList', support: 'supported' },
  { fn: 'StartPlayList', group: 'PlayList', description: 'Start the PlayList', support: 'supported' },
  { fn: 'StopPlayList', group: 'PlayList', description: 'Stop the PlayList', support: 'supported' },
  { fn: 'NextPlayListEntry', group: 'PlayList', description: 'Jump to the next PlayList entry', support: 'supported' },
  { fn: 'PreviousPlayListEntry', group: 'PlayList', description: 'Jump to the previous PlayList entry', support: 'supported' },
  { fn: 'SelectPlayList', group: 'PlayList', description: 'Select an input as the PlayList', support: 'supported', params: ['Input'] },
  { fn: 'ScriptStart', group: 'Scripting', description: 'Run a macro / script by name', support: 'supported', params: ['Value'] },
  { fn: 'ScriptStartDynamic', group: 'Scripting', description: 'Run a script built at runtime', support: 'partial', reason: 'Dynamic code execution is deliberately not supported; run a named macro instead' },
  { fn: 'ScriptStop', group: 'Scripting', description: 'Stop a running macro', support: 'partial', reason: 'A running macro is stopped as a whole (ScriptStopAll semantics)' },
  { fn: 'ScriptStopAll', group: 'Scripting', description: 'Stop every running macro', support: 'supported' },
  { fn: 'SetDynamicValue1', group: 'Scripting', description: 'Set the value of Dynamic 1', support: 'supported', params: ['Value'] },
  { fn: 'SetDynamicValue2', group: 'Scripting', description: 'Set the value of Dynamic 2', support: 'supported', params: ['Value'] },
  { fn: 'SetDynamicValue3', group: 'Scripting', description: 'Set the value of Dynamic 3', support: 'supported', params: ['Value'] },
  { fn: 'SetDynamicValue4', group: 'Scripting', description: 'Set the value of Dynamic 4', support: 'supported', params: ['Value'] },
  {
    fn: 'KeyPress',
    group: 'General',
    description: 'Send a keystroke to the OpenMix window',
    support: 'unsupported',
    reason: 'Keystroke synthesis is not performed; bind a shortcut or a macro chord instead'
  },
  { fn: 'SendKeys', group: 'General', description: 'Send keys to the active window', support: 'unsupported', reason: 'Requires OS-level input synthesis, which this app deliberately does not do' },
  { fn: 'CallManagerShowHide', group: 'General', description: 'Show the vMix Call manager', support: 'supported' },
  { fn: 'AudioMixerShowHide', group: 'General', description: 'Show the audio mixer', support: 'supported' },
  { fn: 'DataSources', group: 'General', description: 'Show the Data Sources manager', support: 'supported' },
  { fn: 'ActivatorRefresh', group: 'General', description: 'Refresh MIDI activator lights', support: 'unsupported', reason: 'No MIDI/activator subsystem exists' },
  { fn: 'SelectCategory', group: 'General', description: 'Select an input category tab', support: 'supported', params: ['Value'] },
  { fn: 'SelectIndex', group: 'Inputs', description: 'Choose a video/list item by index', support: 'supported', params: ['Input', 'Value'] },
  { fn: 'SelectTitlePreset', group: 'Titles & Data', description: 'Choose a title preset by index', support: 'supported', params: ['Input', 'Value'] }
]

/**
 * Families of documented functions OpenMix does not implement. Matched by
 * prefix so the API can answer honestly — "recognised, not implemented, here is
 * why" — instead of the misleading "unknown function" a naive lookup would give.
 */
export const UNSUPPORTED_FAMILIES: Array<{ prefix: string; reason: string }> = [
  { prefix: 'Replay', reason: 'Instant Replay is a separate subsystem and is not built yet' },
  { prefix: 'NDI', reason: 'Requires the NewTek/NDI SDK, which cannot be bundled silently for licensing reasons' },
  { prefix: 'OMT', reason: 'Open Media Transport is not implemented' },
  { prefix: 'Zoom', reason: 'The Zoom integration is not implemented' },
  { prefix: 'VideoCall', reason: 'vMix Call room infrastructure is not implemented; OpenMix Call is a local simulation' },
  { prefix: 'PTZ', reason: 'Hardware PTZ control is not implemented; only Virtual PTZ (pan/tilt/zoom of the picture) exists' },
  { prefix: 'StartSRT', reason: 'SRT output is not implemented' },
  { prefix: 'StopSRT', reason: 'SRT output is not implemented' },
  { prefix: 'StartStopSRT', reason: 'SRT output is not implemented' },
  { prefix: 'VideoDelay', reason: 'The video delay / replay buffer is not implemented' },
  { prefix: 'SetStingerGTInput', reason: 'A GT title cannot yet be used as a stinger; select a video or image input instead' },
  { prefix: 'StreamingSet', reason: 'Stream credentials are edited in the Streaming Settings window, not through the API' },
  { prefix: 'SetVolumeChannelMixer', reason: 'The 16x16 channel matrix is edited as a grid in the Input Settings and Audio Mixer windows' },
  { prefix: 'SetLayer', reason: 'Layer geometry is edited in the Input Settings window; the per-layer API family is not implemented' },
  { prefix: 'SetCC', reason: 'Colour correction is edited in the Input Settings window; the per-parameter API family is not implemented' },
  { prefix: 'SetCrop', reason: 'Cropping is edited in the Input Settings window; the per-edge API family is not implemented' },
  { prefix: 'SetEffect', reason: 'Input effects are not implemented' },
  { prefix: 'Effect', reason: 'Input effects are not implemented' },
  { prefix: 'List', reason: 'PlayList files are managed in the PlayList window; the List* API family is not implemented' },
  { prefix: 'BusX', reason: 'The extra bus-control family is not implemented; use AudioBusOn with a bus letter' },
  { prefix: 'MasterAudioPlugin', reason: 'VST3 plugin hosting is not implemented' },
  { prefix: 'AudioPlugin', reason: 'VST3 plugin hosting is not implemented' },
  { prefix: 'SetMultiView', reason: 'MultiView layout is edited in the Input Settings window' },
  { prefix: 'MultiViewOverlay', reason: 'MultiView overlay channels are not implemented' },
  { prefix: 'MoveMultiViewOverlay', reason: 'MultiView overlay channels are not implemented' },
  { prefix: 'MoveLayer', reason: 'Layer order is edited in the Input Settings window' },
  { prefix: 'Layer', reason: 'MultiView layer geometry is edited in the Input Settings window' },
  { prefix: 'Title', reason: 'Title presets and animation are configured in the Title Editor' },
  { prefix: 'ResetInput', reason: 'Per-input reset is not implemented' },
  { prefix: 'SetColor', reason: 'Colour inputs are edited in the Input Settings window' },
  { prefix: 'SetFrameDelay', reason: 'Frame delay is set from the Advanced input settings tab' },
  { prefix: 'StartExternal', reason: 'External hardware output needs capture-card vendor SDKs' },
  { prefix: 'StopExternal', reason: 'External hardware output needs capture-card vendor SDKs' },
  { prefix: 'StartStopExternal', reason: 'External hardware output needs capture-card vendor SDKs' },
  { prefix: 'SetOutputExternal', reason: 'External hardware output needs capture-card vendor SDKs' },
  { prefix: 'SetOutput2', reason: 'Only one additional (fullscreen) output is implemented' },
  { prefix: 'SetOutput3', reason: 'Only one additional (fullscreen) output is implemented' },
  { prefix: 'SetOutput4', reason: 'Only one additional (fullscreen) output is implemented' },
  { prefix: 'CreateVirtualInput', reason: 'Virtual inputs are created from the input right-click menu, not through the API' },
  { prefix: 'AddInput', reason: 'Inputs are added from the Add Input window; API-driven input creation is not implemented' },
  { prefix: 'MoveInput', reason: 'Input order is changed by dragging in the input grid' },
  { prefix: 'PauseRender', reason: 'Render suspension is not implemented' },
  { prefix: 'ResumeRender', reason: 'Render suspension is not implemented' },
  { prefix: 'WaitForCompletion', reason: 'Not implemented; use a Sleep line in a web script instead' },
  { prefix: 'WriteDurationToRecordingLog', reason: 'Recording logs are not written' },
  { prefix: 'Bus', reason: 'The per-bus API family is not implemented; use AudioBusOn with a bus letter' }
]

const entries: CatalogueEntry[] = [
  ...transitionEntries,
  ...stingerEntries,
  ...overlayEntries,
  ...audioEntries,
  ...outputEntries,
  {
    fn: 'Microphone',
    group: 'Audio',
    description: 'Whether an audio-only input is a microphone',
    support: 'unsupported',
    reason: 'Not a function; documented here only for completeness'
  },
  {
    fn: 'SetOutput',
    group: 'Output & Interface',
    description: 'Choose what each output shows',
    support: 'partial',
    reason: 'The Program output is fixed; the fullscreen window source is selectable via SetOutputFullscreen',
    params: ['Value']
  }
]

const byName = new Map<string, CatalogueEntry>()
for (const entry of entries) byName.set(entry.fn.toLowerCase(), entry)

export type FunctionLookup =
  | { found: true; entry: CatalogueEntry }
  | { found: false; knownUnsupported: true; fn: string; reason: string }
  | { found: false; knownUnsupported: false; fn: string }

/**
 * Resolve a function name to what OpenMix can do with it.
 *
 * Case-insensitive: vMix's own documentation mixes cases and operators type
 * these by hand, so `cut`, `Cut` and `CUT` must all work.
 */
export function lookupFunction(fn: string): FunctionLookup {
  const name = (fn ?? '').trim()
  if (!name) return { found: false, knownUnsupported: false, fn: name }
  const exact = byName.get(name.toLowerCase())
  if (exact) return { found: true, entry: exact }
  for (const family of UNSUPPORTED_FAMILIES) {
    if (name.toLowerCase().startsWith(family.prefix.toLowerCase())) {
      return { found: false, knownUnsupported: true, fn: name, reason: family.reason }
    }
  }
  return { found: false, knownUnsupported: false, fn: name }
}

export function functionCatalogue(): CatalogueEntry[] {
  return [...entries]
}

/* ------------------------------------------------------------- intents */

function toNumber(value: string | undefined, fallback: number): number {
  if (value === undefined || value.trim() === '') return fallback
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : fallback
}

/** vMix `SetVolume` is 0-100; the reducer stores 0-2 with 1 as unity gain. */
export function volumeToGain(value: string | undefined): number {
  const v = toNumber(value, 100)
  return Math.max(0, Math.min(2, v / 100))
}

/** Accepts `A`..`G` and `M`, case-insensitively; anything else is the master bus. */
export function parseBus(value: string | undefined): AudioBus {
  const v = (value ?? '').trim().toUpperCase()
  if (v === 'A' || v === 'B' || v === 'C' || v === 'D') return v
  return 'M'
}

/** `SetCountdown` takes a timespan such as `00:05:00`. */
export function parseTimeSpanSeconds(value: string | undefined): number | null {
  if (!value) return null
  const parts = value.trim().split(':')
  if (parts.length < 1 || parts.length > 3) return null
  const numbers = parts.map((p) => Number(p))
  if (numbers.some((n) => !Number.isFinite(n) || n < 0)) return null
  const [h, m, s] = numbers.length === 3 ? numbers : numbers.length === 2 ? [0, numbers[0], numbers[1]] : [0, 0, numbers[0]]
  return h! * 3600 + m! * 60 + s!
}

function overlayChannel(fn: string, prefix: string): number | null {
  const match = new RegExp(`^${prefix}(\\d+)`, 'i').exec(fn)
  if (!match) return null
  const channel = Number(match[1])
  return Number.isInteger(channel) && channel >= 1 && channel <= 10 ? channel : null
}

/**
 * Turn one step into the intent the runner executes.
 *
 * `durationMs` is filled from the step unless the function carries its own
 * timing (a stinger uses its configured duration).
 */
export function macroIntentFor(step: MacroStep, _ctx: { transition?: TransitionKind } = {}): MacroIntent {
  const lookup = lookupFunction(step.fn)
  if (!lookup.found) {
    return {
      kind: 'unsupported',
      fn: step.fn,
      reason: lookup.knownUnsupported ? lookup.reason : `Unknown function "${step.fn}"`
    }
  }
  const { fn } = lookup.entry
  const lower = fn.toLowerCase()

  if (lower === 'cut') return { kind: 'cut' }
  if (lower === 'cutdirect') return { kind: 'cut' }

  if (fn.startsWith('Stinger')) {
    const slot = Number(fn.slice('Stinger'.length))
    return { kind: 'stinger', slot }
  }

  const transition = TRANSITION_FUNCTIONS.find(([name]) => name.toLowerCase() === lower)
  if (transition) {
    return { kind: 'transition', transition: transition[1], durationMs: step.durationMs }
  }

  if (lower === 'previewinput') return { kind: 'preview', inputRef: step.inputRef ?? '' }
  if (lower === 'quickplay') return { kind: 'quickplay', inputRef: step.inputRef ?? '' }
  if (lower === 'previewinputnext') return { kind: 'preview', inputRef: 'next' }
  if (lower === 'previewinputprevious') return { kind: 'preview', inputRef: 'prev' }

  const channel = overlayChannel(fn, 'overlayinput')
  if (channel !== null) {
    const mode = /in$/i.test(fn) ? 'in' : /out$/i.test(fn) || /off$/i.test(fn) ? 'out' : 'toggle'
    return { kind: 'overlay', channel, mode, inputRef: step.inputRef }
  }
  if (lower === 'overlayinputalloff') return { kind: 'overlayAllOff' }

  if (lower === 'fadetoblack') return { kind: 'ftb' }

  if (lower === 'startrecording') return { kind: 'record', mode: 'start' }
  if (lower === 'stoprecording') return { kind: 'record', mode: 'stop' }
  if (lower === 'startstoprecording') return { kind: 'record', mode: 'toggle' }
  if (lower === 'startstreaming') return { kind: 'stream', mode: 'start' }
  if (lower === 'stopstreaming') return { kind: 'stream', mode: 'stop' }
  if (lower === 'startstopstreaming') return { kind: 'stream', mode: 'toggle' }
  if (lower === 'startssmulticorder' || lower === 'startmulticorder') return { kind: 'multiCorder', mode: 'start' }
  if (lower === 'stopmulticorder') return { kind: 'multiCorder', mode: 'stop' }
  if (lower === 'startstopmulticorder') return { kind: 'multiCorder', mode: 'toggle' }
  if (lower === 'snapshot') return { kind: 'snapshot' }

  if (lower === 'audio') return { kind: 'audio', mode: 'toggle', inputRef: step.inputRef }
  if (lower === 'audioon') return { kind: 'audio', mode: 'unmute', inputRef: step.inputRef }
  if (lower === 'audiooff') return { kind: 'audio', mode: 'mute', inputRef: step.inputRef }
  if (lower === 'audioauto') return { kind: 'afv', mode: 'toggle', inputRef: step.inputRef ?? '' }
  if (lower === 'audioautoon') return { kind: 'afv', mode: 'on', inputRef: step.inputRef ?? '' }
  if (lower === 'audioautooff') return { kind: 'afv', mode: 'off', inputRef: step.inputRef ?? '' }
  if (lower === 'solo' || lower === 'solopfl') return { kind: 'audio', mode: 'soloOn', inputRef: step.inputRef }
  if (lower === 'soloon') return { kind: 'audio', mode: 'soloOn', inputRef: step.inputRef }
  if (lower === 'solooff') return { kind: 'audio', mode: 'soloOff', inputRef: step.inputRef }
  if (lower === 'soloalloff') return { kind: 'audio', mode: 'soloAllOff' }
  if (lower === 'setvolume') return { kind: 'gain', inputRef: step.inputRef ?? '', gain: volumeToGain(step.value) }
  if (lower === 'setgain') {
    const db = toNumber(step.value, 0)
    // dB to linear, which is what the mixer stores.
    return { kind: 'gain', inputRef: step.inputRef ?? '', gain: Math.max(0, Math.min(4, Math.pow(10, db / 20))) }
  }
  if (lower === 'setbalance') {
    return { kind: 'pan', inputRef: step.inputRef ?? '', pan: Math.max(-1, Math.min(1, toNumber(step.value, 0) / 100)) }
  }
  if (lower === 'setmastervolume') return { kind: 'masterGain', gain: volumeToGain(step.value) }
  if (lower === 'setmastervolumefade') return { kind: 'masterGain', gain: volumeToGain(step.value) }
  if (lower === 'audiobuson') return { kind: 'busAssign', bus: parseBus(step.value), on: true, inputRef: step.inputRef ?? '' }
  if (lower === 'audiobus' || lower === 'audiobusoff') return { kind: 'busAssign', bus: parseBus(step.value), on: lower === 'audiobus', inputRef: step.inputRef ?? '' }
  if (/^setbus[abcdefg]volume$/i.test(fn)) {
    const bus = fn[6]!.toUpperCase() as AudioBus
    return { kind: 'bus', bus, gain: volumeToGain(step.value) }
  }
  if (/^setvolumebusmixer[abcdefg]$/i.test(fn)) {
    const bus = fn[fn.length - 1]!.toUpperCase() as AudioBus
    return { kind: 'bus', bus, gain: volumeToGain(step.value) }
  }
  if (lower === 'setvolumebusmixer') return { kind: 'bus', bus: 'M', gain: volumeToGain(step.value) }
  if (lower === 'audiochannelmatrixapplypreset') {
    return { kind: 'unsupported', fn, reason: 'Apply the matrix preset from the Input Settings window' }
  }

  if (lower === 'pause') return { kind: 'input', mode: 'pause', inputRef: step.inputRef ?? '' }
  if (lower === 'play') return { kind: 'input', mode: 'play', inputRef: step.inputRef ?? '' }
  if (lower === 'playpause' || lower === 'liveplaypause') return { kind: 'input', mode: 'pause', inputRef: step.inputRef ?? '' }
  if (lower === 'restart') return { kind: 'input', mode: 'restart', inputRef: step.inputRef ?? '' }
  if (lower === 'loop') return { kind: 'input', mode: 'loopToggle', inputRef: step.inputRef ?? '' }
  if (lower === 'loopon') return { kind: 'input', mode: 'loopOn', inputRef: step.inputRef ?? '' }
  if (lower === 'loopoff') return { kind: 'input', mode: 'loopOff', inputRef: step.inputRef ?? '' }
  if (lower === 'setposition') {
    return { kind: 'seek', inputRef: step.inputRef ?? '', positionMs: toNumber(step.value, 0) }
  }
  if (lower === 'setrate' || lower === 'setrateslowmotion') {
    return { kind: 'rate', inputRef: step.inputRef ?? '', rate: Math.max(0.1, Math.min(4, toNumber(step.value, 1))) }
  }
  if (lower === 'setinputname') return { kind: 'rename', inputRef: step.inputRef ?? '', name: step.value ?? '' }
  if (lower === 'removeinput') return { kind: 'close', inputRef: step.inputRef ?? '' }
  if (lower === 'selectindex') {
    return { kind: 'selectIndex', inputRef: step.inputRef ?? '', index: toNumber(step.value ?? step.selectedIndex?.toString(), 0) }
  }
  if (lower === 'selecttitlepreset') {
    return { kind: 'titlePreset', inputRef: step.inputRef ?? '', index: toNumber(step.value ?? step.selectedIndex?.toString(), 0) }
  }
  if (lower === 'settickerspeed') {
    return { kind: 'tickerSpeed', inputRef: step.inputRef ?? '', speed: Math.max(0, toNumber(step.value, 1)) }
  }
  if (lower === 'setcountdown' || lower === 'startcountdown' || lower === 'stopcountdown' || lower === 'pausecountdown') {
    const mode: 'set' | 'start' | 'stop' =
      lower === 'setcountdown' ? 'set' : lower === 'stopcountdown' ? 'stop' : 'start'
    const seconds = lower === 'setcountdown' ? parseTimeSpanSeconds(step.value) : undefined
    return { kind: 'countdown', mode, inputRef: step.inputRef ?? '', seconds: seconds ?? undefined }
  }

  if (lower === 'settext') {
    return { kind: 'titleText', inputRef: step.inputRef ?? '', field: step.selectedName ?? '', value: step.value ?? '' }
  }
  if (lower === 'setimage') {
    return { kind: 'titleImage', inputRef: step.inputRef ?? '', field: step.selectedName ?? '', value: step.value ?? '' }
  }
  if (lower === 'datasourcenextrow') return { kind: 'dataRow', mode: 'next', inputRef: step.inputRef }
  if (lower === 'datasourcepreviousrow') return { kind: 'dataRow', mode: 'prev', inputRef: step.inputRef }
  if (lower === 'datasourceselectrow') {
    return { kind: 'dataRow', mode: 'select', inputRef: step.inputRef, index: toNumber(step.value ?? step.selectedIndex?.toString(), 0) }
  }
  if (lower === 'datasourceautonexton') return { kind: 'dataAuto', on: true, inputRef: step.inputRef }
  if (lower === 'datasourceautonextoff') return { kind: 'dataAuto', on: false, inputRef: step.inputRef }
  if (lower === 'datasourceautonextonoff') return { kind: 'dataAuto', on: true, inputRef: step.inputRef }

  if (lower === 'nextplaylistentry') return { kind: 'playlist', mode: 'next' }
  if (lower === 'previousplaylistentry') return { kind: 'playlist', mode: 'prev' }
  if (lower === 'startplaylist') return { kind: 'playlist', mode: 'start' }
  if (lower === 'playlist') return { kind: 'playlist', mode: 'toggle' }
  if (lower === 'stopplaylist') return { kind: 'playlist', mode: 'stop' }
  if (lower === 'selectplaylist') return { kind: 'playlist', mode: 'select', index: toNumber(step.value, 0) }

  if (lower === 'savepreset') return { kind: 'preset', mode: 'save', name: step.value }
  if (lower === 'openpreset') return { kind: 'preset', mode: 'open', name: step.value }
  if (lower === 'lastpreset') return { kind: 'preset', mode: 'last' }

  if (lower === 'fullscreen') return { kind: 'fullscreen', mode: 'toggle' }
  if (lower === 'fullscreenon') return { kind: 'fullscreen', mode: 'on' }
  if (lower === 'fullscreenoff') return { kind: 'fullscreen', mode: 'off' }
  if (lower === 'setoutputfullscreen') return { kind: 'fullscreenSource', value: step.value ?? '' }
  if (lower === 'undo') return { kind: 'undo' }
  if (lower === 'selectcategory') return { kind: 'category', value: step.value ?? '' }
  if (lower === 'callmanagershowhide') return { kind: 'dialog', dialog: 'call' }
  if (lower === 'audiomixershowhide') return { kind: 'dialog', dialog: 'audio' }
  if (lower === 'datasources') return { kind: 'dialog', dialog: 'datasources' }

  if (lower === 'scriptstart') return { kind: 'macro', name: step.value ?? '' }
  if (lower === 'scriptstop') return { kind: 'script', mode: 'stop' }
  if (lower === 'scriptstopall') return { kind: 'script', mode: 'stopAll' }
  if (/^setdynamicvalue[1-4]$/i.test(fn)) {
    const slot = Number(fn.slice('SetDynamicValue'.length)) as 1 | 2 | 3 | 4
    return { kind: 'dynamic', slot, value: step.value ?? '' }
  }

  return { kind: 'unsupported', fn, reason: lookup.entry.reason ?? 'Not supported by OpenMix' }
}

/* ----------------------------------------------------------- validation */

export interface MacroIssue {
  stepId?: string
  message: string
}

/**
 * Functions whose whole job is to act on one Input. Transitions and overlay
 * in/out steps are deliberately absent: `Function=Fade` with no Input is the
 * normal "take preview to output" call, so demanding one would reject valid
 * macros.
 */
const REQUIRES_INPUT = new Set(
  [
    'previewinput',
    'quickplay',
    'audio',
    'audioon',
    'audiooff',
    'audioauto',
    'audioautoon',
    'audioautooff',
    'solo',
    'soloon',
    'solooff',
    'solopfl',
    'setvolume',
    'setvolumeFade'.toLowerCase(),
    'setgain',
    'setbalance',
    'pause',
    'play',
    'playpause',
    'restart',
    'loop',
    'loopon',
    'loopoff',
    'setposition',
    'setrate',
    'setinputname',
    'removeinput',
    'selectindex',
    'selecttitlepreset',
    'settickerspeed',
    'setcountdown',
    'startcountdown',
    'stopcountdown',
    'audiobuson',
    'audiobusoff',
    'settext',
    'setimage'
  ].map((f) => f.toLowerCase())
)

/**
 * Everything wrong with a macro, in operator language.
 *
 * The editor blocks saving on these and the API refuses to run them, so both
 * report the same sentences.
 */
export function validateMacro(macro: Macro): MacroIssue[] {
  const issues: MacroIssue[] = []
  if (!macro.name.trim()) issues.push({ message: 'Give the macro a name.' })
  if (macro.steps.length === 0) issues.push({ message: 'Add at least one step.' })
  for (const step of macro.steps) {
    // `Sleep` is a Web Scripting command rather than a vMix function, so it is
    // a valid step even though the function catalogue does not list it.
    if (isSleepStep(step)) {
      if ((step.delayMs ?? 0) <= 0) issues.push({ stepId: step.id, message: 'Sleep needs a duration in milliseconds.' })
      continue
    }
    const lookup = lookupFunction(step.fn)
    if (!lookup.found) {
      issues.push({
        stepId: step.id,
        message: lookup.knownUnsupported
          ? `${step.fn}: ${lookup.reason}`
          : `Unknown function "${step.fn}".`
      })
      continue
    }
    if (lookup.entry.support === 'unsupported') {
      issues.push({ stepId: step.id, message: `${step.fn}: ${lookup.entry.reason ?? 'not supported'}` })
    }
    if (REQUIRES_INPUT.has(lookup.entry.fn.toLowerCase()) && !step.inputRef) {
      issues.push({ stepId: step.id, message: `${lookup.entry.fn} needs an Input.` })
    }
    if (lookup.entry.params?.includes('SelectedName') && !step.selectedName) {
      issues.push({ stepId: step.id, message: `${lookup.entry.fn} needs a field name (SelectedName).` })
    }
    if ((step.delayMs ?? 0) < 0) {
      issues.push({ stepId: step.id, message: `${lookup.entry.fn}: a delay cannot be negative.` })
    }
  }
  return issues
}

/** True for the Web Scripting-only wait command (guide p. 231). */
export function isSleepStep(step: Pick<MacroStep, 'fn'>): boolean {
  return step.fn.trim().toLowerCase() === 'sleep'
}

/* ---------------------------------------------------------------- timing */

export interface PlannedStep {
  step: MacroStep
  intent: MacroIntent
  /** Milliseconds from the start of the macro. */
  atMs: number
  /** Where the step came from, for nesting diagnostics. */
  macroName: string
}

export interface MacroPlan {
  steps: PlannedStep[]
  durationMs: number
  /** Non-fatal problems (unknown functions are reported as steps, not thrown). */
  issues: MacroIssue[]
}

/**
 * Flatten a macro — including `ScriptStart` steps that call other macros — into
 * a single timeline.
 *
 * Nested macros are expanded, and a macro that (directly or indirectly) calls
 * itself is cut off rather than recursing forever: an operator building a macro
 * with one bad reference must get a diagnostic, not a hung app.
 */
export function planMacro(macros: Macro[], macro: Macro, depth = 0): MacroPlan {
  const steps: PlannedStep[] = []
  const issues: MacroIssue[] = []
  let cursor = 0

  const walk = (current: Macro, level: number): void => {
    for (const step of current.steps) {
      cursor += Math.max(0, step.delayMs ?? 0)
      if (isSleepStep(step)) continue
      const intent = macroIntentFor(step)
      steps.push({ step, intent, atMs: cursor, macroName: current.name })
      if (intent.kind === 'macro') {
        if (level >= 8) {
          issues.push({ stepId: step.id, message: `"${current.name}": nested macros are limited to 8 levels.` })
          continue
        }
        const target = macros.find((m) => m.name.toLowerCase() === (intent.name ?? '').toLowerCase())
        if (!target) {
          issues.push({ stepId: step.id, message: `Macro "${intent.name}" was not found.` })
          continue
        }
        if (target.id === current.id) {
          issues.push({ stepId: step.id, message: `"${current.name}" calls itself.` })
          continue
        }
        walk(target, level + 1)
      }
    }
  }

  walk(macro, depth)

  return {
    steps,
    // The whole timeline, including a trailing Sleep that does not belong to any
    // action — that is what an operator means by "how long the macro takes".
    durationMs: cursor,
    issues
  }
}

/* ------------------------------------------------------- web scripting */

/**
 * Parse the Web Scripting syntax from the guide (pp. 230-231): one
 * `Function=…` query string per line, with an extra `Sleep <ms>` line.
 *
 * Blank lines and `#`/`//` comments are ignored so a script can be documented —
 * vMix does not accept comments, but a script that a human maintains needs them.
 */
export function parseWebScript(text: string, idPrefix = 'script'): MacroStep[] {
  const steps: MacroStep[] = []
  const lines = text.split(/\r?\n/)
  let index = 0
  for (const raw of lines) {
    const line = raw.trim()
    if (!line || line.startsWith('#') || line.startsWith('//')) continue

    const sleep = /^sleep\s+(\d+)$/i.exec(line)
    if (sleep) {
      steps.push({ id: `${idPrefix}-${index++}`, fn: 'Sleep', delayMs: Number(sleep[1]) })
      continue
    }

    if (!/^function=/i.test(line)) continue

    // Keep the `Function=` key: slicing it off would leave a leading keyless
    // pair, and `URLSearchParams` would then read the function name as a key
    // with an empty value — which is exactly how this parsed as an empty
    // function the first time round.
    const query = line.includes('?') ? line.slice(line.indexOf('?') + 1) : line
    const params = new URLSearchParams(query)
    const fn = params.get('Function') ?? ''
    steps.push({
      id: `${idPrefix}-${index++}`,
      fn,
      inputRef: params.get('Input') ?? undefined,
      value: params.get('Value') ?? undefined,
      durationMs: params.has('Duration') ? Number(params.get('Duration')) : undefined,
      selectedName: params.get('SelectedName') ?? undefined,
      selectedIndex: params.has('SelectedIndex') ? Number(params.get('SelectedIndex')) : undefined
    })
  }
  return steps
}

/**
 * Render steps back into the web-script syntax. Round-trips with
 * `parseWebScript`, which is what makes the macro editor's "Script" view safe
 * to edit by hand.
 */
export function formatWebScript(steps: MacroStep[]): string {
  return steps
    .map((step) => {
      if (step.fn.toLowerCase() === 'sleep' || step.fn === 'Sleep') return `Sleep ${step.delayMs ?? 0}`
      const params = new URLSearchParams()
      params.set('Function', step.fn)
      if (step.inputRef) params.set('Input', step.inputRef)
      if (step.value !== undefined) params.set('Value', step.value)
      if (step.durationMs !== undefined) params.set('Duration', String(step.durationMs))
      if (step.selectedName) params.set('SelectedName', step.selectedName)
      if (step.selectedIndex !== undefined) params.set('SelectedIndex', String(step.selectedIndex))
      const prefix = step.delayMs ? `Sleep ${step.delayMs}\n` : ''
      return `${prefix}Function=${params.toString().replace(/^Function=/, '')}`
    })
    .join('\n')
}

/* --------------------------------------------------------- input refs */

/**
 * Resolve vMix's three ways of naming an Input (guide p. 232) against the live
 * project: a 1-based number, a case-sensitive name, or a key.
 *
 * `0` means Preview and `-1` means Active. OpenMix adds `next` / `prev` for the
 * relative functions, which is how `PreviewInputNext` is expressed.
 */
export function resolveInputRef(
  ref: string | undefined,
  inputs: InputDefinition[],
  ctx: { previewInputId?: InputId | null; programInputId?: InputId | null } = {}
): InputId | null {
  if (ref === undefined || ref === null) return null
  const trimmed = String(ref).trim()
  if (!trimmed) return null

  if (trimmed === '0') return ctx.previewInputId ?? null
  if (trimmed === '-1') return ctx.programInputId ?? null

  if (/^\d+$/.test(trimmed)) {
    const index = Number(trimmed) - 1
    return inputs[index]?.id ?? null
  }

  if (/^next$/i.test(trimmed) || /^prev$/i.test(trimmed) || /^previous$/i.test(trimmed)) {
    const current = inputs.findIndex((i) => i.id === ctx.previewInputId)
    if (current < 0) return inputs[0]?.id ?? null
    const delta = /^next$/i.test(trimmed) ? 1 : -1
    const next = (current + delta + inputs.length) % Math.max(1, inputs.length)
    return inputs[next]?.id ?? null
  }

  const byId = inputs.find((i) => i.id === trimmed)
  if (byId) return byId.id

  const byName = inputs.find((i) => i.name === trimmed)
  if (byName) return byName.id

  return null
}

/** The macro an operator bound to a chord, if any. */
export function findMacroByChord(macros: Macro[], chord: string): Macro | null {
  const wanted = chord.trim().toLowerCase()
  return macros.find((m) => m.enabled && (m.chord ?? '').trim().toLowerCase() === wanted) ?? null
}

/** Normalise anything that came off disk or out of the API into a valid macro. */
export function normaliseMacro(raw: Partial<Macro>, index = 0): Macro {
  return {
    id: raw.id ?? `macro-${index + 1}`,
    name: raw.name ?? `Macro ${index + 1}`,
    enabled: raw.enabled ?? true,
    chord: raw.chord,
    steps: (raw.steps ?? []).map((step, i) => ({
      id: step.id ?? `step-${i + 1}-${Math.random().toString(36).slice(2, 8)}`,
      fn: step.fn ?? '',
      inputRef: step.inputRef,
      value: step.value,
      durationMs: step.durationMs,
      selectedName: step.selectedName,
      selectedIndex: step.selectedIndex,
      delayMs: Math.max(0, step.delayMs ?? 0)
    }))
  }
}

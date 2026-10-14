/**
 * The 16x16 audio Channel Matrix.
 *
 * The guide describes it as a router built in to every input: "Each column
 * represents a source channel, each row represents a destination bus that the
 * channel can be routed to" (p. 108), with the two worked examples being a mono
 * microphone turned into stereo and three stereo language pairs sent to three
 * separate output buses.
 *
 * So the geometry is fixed by that description:
 *
 *   columns = the input's 16 source channels
 *   rows    = 16 destination channels: eight stereo buses, left then right
 *             (Master L, Master R, Bus A L, Bus A R, ... Bus G L, Bus G R)
 *
 * A cell is an on/off route, which is what "click all the boxes so they are
 * green" means in the guide — levels live in the Channel Mixer and the Bus Mixer,
 * not here.
 *
 * Everything is pure: `audioEngine.ts` reads the result to build gain nodes, and
 * the UI renders the same booleans the API reports.
 */

import type { AudioBus } from '@shared/types'

/** The eight stereo buses a channel can be routed to, in row order. */
export const MATRIX_BUSES: readonly AudioBus[] = ['M', 'A', 'B', 'C', 'D', 'E', 'F', 'G'] as const

export const MATRIX_ROWS = MATRIX_BUSES.length * 2
export const MATRIX_COLUMNS = 16

/**
 * Routing cells, indexed as `cells[row][column]`. Rows are destination
 * channels, columns are source channels — the guide's own orientation.
 */
export type MatrixCells = boolean[][]

export interface ChannelMatrix {
  /**
   * Off by default. The matrix is an advanced routing tool, and an input that
   * has never been touched keeps the simple "one bus" behaviour — so the live
   * audio graph never pays for 256 gain nodes nobody asked for.
   */
  enabled: boolean
  cells: MatrixCells
  /** Preset the operator last applied, for the UI's dropdown. */
  preset?: string
}

export const MATRIX_PRESET_IDS = [
  'stereo-to-master',
  'mono-to-master',
  'three-stereo-pairs',
  'all-to-master',
  'clear'
] as const

export type MatrixPresetId = (typeof MATRIX_PRESET_IDS)[number]

export interface MatrixPreset {
  id: MatrixPresetId
  label: string
  /** Operator-facing explanation, taken from the guide's worked examples. */
  description: string
}

export function matrixPresets(): MatrixPreset[] {
  return [
    {
      id: 'stereo-to-master',
      label: 'Stereo → Master',
      description: 'Source channels 1 and 2 to Master L and R (the default)'
    },
    {
      id: 'mono-to-master',
      label: 'Mono → Master (both sides)',
      description: 'Channel 1 copied to Master L and R, as in the guide’s mono microphone example'
    },
    {
      id: 'three-stereo-pairs',
      label: '3 stereo pairs → Master, A, B',
      description: 'Channels 1-2 to Master, 3-4 to Bus A, 5-6 to Bus B (the guide’s language-pair example)'
    },
    {
      id: 'all-to-master',
      label: 'Every channel → Master (summed)',
      description: 'All 16 source channels into Master L and R'
    },
    { id: 'clear', label: 'Clear all routes', description: 'No source channel reaches any bus' }
  ]
}

function emptyCells(): MatrixCells {
  return Array.from({ length: MATRIX_ROWS }, () => Array.from({ length: MATRIX_COLUMNS }, () => false))
}

/** Row index of a bus side: `Master L` is 0, `Bus A R` is 3, and so on. */
export function rowIndex(bus: AudioBus, side: 'L' | 'R'): number {
  const busIndex = MATRIX_BUSES.indexOf(bus)
  if (busIndex < 0) return 0
  return busIndex * 2 + (side === 'L' ? 0 : 1)
}

export function matrixRowLabels(): string[] {
  return MATRIX_BUSES.flatMap((bus) => [
    bus === 'M' ? 'Master L' : `Bus ${bus} L`,
    bus === 'M' ? 'Master R' : `Bus ${bus} R`
  ])
}

export function matrixColumnLabels(): string[] {
  return Array.from({ length: MATRIX_COLUMNS }, (_, i) => String(i + 1))
}

/**
 * Coerce anything that came off disk into a valid 16x16 grid.
 *
 * A project written by an older build — or edited by hand — can carry a ragged
 * array; without this the matrix UI would render undefined cells and the audio
 * graph would throw on `cells[row][col]`.
 */
export function normaliseMatrix(raw: Partial<ChannelMatrix> | undefined): ChannelMatrix {
  const cells = emptyCells()
  const source = raw?.cells
  if (Array.isArray(source)) {
    for (let row = 0; row < MATRIX_ROWS; row++) {
      const rowValues = source[row]
      if (!Array.isArray(rowValues)) continue
      for (let col = 0; col < MATRIX_COLUMNS; col++) {
        cells[row]![col] = rowValues[col] === true
      }
    }
  }
  return {
    enabled: raw?.enabled === true,
    cells,
    preset: raw?.preset
  }
}

export function createChannelMatrix(preset: MatrixPresetId = 'stereo-to-master'): ChannelMatrix {
  return applyMatrixPreset({ enabled: true, cells: emptyCells() }, preset)
}

/**
 * Apply one of the documented presets, returning a new matrix.
 *
 * `enabled` is preserved, never forced on: the default matrix (stereo straight
 * through to Master) carries this preset too, and it is "off" by definition —
 * forcing it on would make every untouched input look configured, and would make
 * `isDefaultMatrix` unable to tell the two apart.
 */
export function applyMatrixPreset(matrix: ChannelMatrix, preset: MatrixPresetId): ChannelMatrix {
  const cells = emptyCells()
  const route = (bus: AudioBus, side: 'L' | 'R', channel: number): void => {
    const row = rowIndex(bus, side)
    const col = channel - 1
    if (cells[row] && col >= 0 && col < MATRIX_COLUMNS) cells[row]![col] = true
  }

  switch (preset) {
    case 'stereo-to-master':
      route('M', 'L', 1)
      route('M', 'R', 2)
      break
    case 'mono-to-master':
      route('M', 'L', 1)
      route('M', 'R', 1)
      break
    case 'three-stereo-pairs':
      route('M', 'L', 1)
      route('M', 'R', 2)
      route('A', 'L', 3)
      route('A', 'R', 4)
      route('B', 'L', 5)
      route('B', 'R', 6)
      break
    case 'all-to-master':
      for (let channel = 1; channel <= MATRIX_COLUMNS; channel++) {
        route('M', 'L', channel)
        route('M', 'R', channel)
      }
      break
    case 'clear':
      break
  }

  return { enabled: matrix.enabled, cells, preset }
}

/**
 * Set one route.
 *
 * `rowIndex` is a row index (the grid is read out in row order), while
 * `columnIndex` is the **1-based source channel number** the guide and every
 * other API in this app speak in — so `setMatrixCell(m, 0, 1, true)` routes
 * channel 1 to Master L. Mixing the two conventions in one signature is how the
 * off-by-one that this comment replaces got written in the first place.
 */
export function setMatrixCell(
  matrix: ChannelMatrix,
  rowIndex: number,
  columnIndex: number,
  on: boolean
): ChannelMatrix {
  const col = columnIndex - 1
  if (rowIndex < 0 || rowIndex >= MATRIX_ROWS || col < 0 || col >= MATRIX_COLUMNS) return matrix
  const cells = matrix.cells.map((values, r) =>
    r === rowIndex ? values.map((value, c) => (c === col ? on : value)) : [...values]
  )
  return { ...matrix, cells, preset: undefined }
}

export function toggleMatrixCell(matrix: ChannelMatrix, rowIndex: number, columnIndex: number): ChannelMatrix {
  const current = matrix.cells[rowIndex]?.[columnIndex - 1] === true
  return setMatrixCell(matrix, rowIndex, columnIndex, !current)
}

export function clearMatrix(matrix: ChannelMatrix): ChannelMatrix {
  return { enabled: matrix.enabled, cells: emptyCells(), preset: 'clear' }
}

/** The matrix nobody asked to change: stereo straight through to Master. */
export function defaultMatrix(): ChannelMatrix {
  return applyMatrixPreset({ enabled: false, cells: emptyCells() }, 'stereo-to-master')
}

export function isDefaultMatrix(matrix: ChannelMatrix | undefined): boolean {
  if (!matrix) return true
  if (matrix.enabled) return false
  const reference = defaultMatrix()
  return matrix.cells.every((row, r) => row.every((value, c) => value === reference.cells[r]![c]))
}

/** Which source channels reach one destination row. */
export function sourcesForRow(matrix: ChannelMatrix, row: number): number[] {
  const values = matrix.cells[row]
  if (!Array.isArray(values)) return []
  return values.reduce<number[]>((out, on, index) => {
    if (on) out.push(index + 1)
    return out
  }, [])
}

/** Which destination rows a single source channel (1-based) feeds. */
export function rowsForSource(matrix: ChannelMatrix, columnIndex: number): number[] {
  const col = columnIndex - 1
  if (col < 0 || col >= MATRIX_COLUMNS) return []
  const out: number[] = []
  for (let row = 0; row < MATRIX_ROWS; row++) {
    if (matrix.cells[row]?.[col] === true) out.push(row)
  }
  return out
}

/** True when any side of a bus receives anything. */
export function busIsFed(matrix: ChannelMatrix, bus: AudioBus): boolean {
  return (
    sourcesForRow(matrix, rowIndex(bus, 'L')).length > 0 ||
    sourcesForRow(matrix, rowIndex(bus, 'R')).length > 0
  )
}

/**
 * The buses a matrix feeds, most specific first.
 *
 * `audioEngine` uses this to decide where an input's signal goes: an input whose
 * matrix only reaches Bus A must not also appear on Master.
 */
export function fedBuses(matrix: ChannelMatrix): AudioBus[] {
  return MATRIX_BUSES.filter((bus) => busIsFed(matrix, bus))
}

/**
 * Percent of routes set, for the UI's summary line. `clear` is 0 and
 * `all-to-master` is not 100% — so the operator sees a fraction of *routes*,
 * which is the only honest reading of a grid with 256 cells.
 */
export function matrixFill(matrix: ChannelMatrix): number {
  let on = 0
  for (const row of matrix.cells) for (const value of row) if (value) on++
  return on / (MATRIX_ROWS * MATRIX_COLUMNS)
}

/**
 * One-line description of what the matrix does, used by the API's `GetStatus`
 * style reporting and by the matrix panel header.
 */
export function describeMatrix(matrix: ChannelMatrix): string {
  if (!matrix.enabled) return 'Matrix off — routing follows the input’s bus selection'
  const parts: string[] = []
  for (const bus of MATRIX_BUSES) {
    const left = sourcesForRow(matrix, rowIndex(bus, 'L'))
    const right = sourcesForRow(matrix, rowIndex(bus, 'R'))
    if (left.length === 0 && right.length === 0) continue
    const label = bus === 'M' ? 'Master' : `Bus ${bus}`
    if (left.join(',') === right.join(',') && left.length > 0) {
      parts.push(`${label} ← ch ${left.join(', ')} (both sides)`)
    } else {
      const sides: string[] = []
      if (left.length) sides.push(`L ← ch ${left.join(', ')}`)
      if (right.length) sides.push(`R ← ch ${right.join(', ')}`)
      parts.push(`${label} ${sides.join(', ')}`)
    }
  }
  return parts.length ? parts.join(' · ') : 'Matrix on, but no routes set'
}

/* --------------------------------------------------------------- presets */

/**
 * Preset names the API accepts for `AudioChannelMatrixApplyPreset`, mapped onto
 * the grid presets. vMix does not publish its preset names, so the documented
 * *scenarios* are what OpenMix names — a preset that cannot be described in one
 * sentence is not a preset.
 */
export const MATRIX_PRESET_ALIASES: Record<string, MatrixPresetId> = {
  stereo: 'stereo-to-master',
  'stereo-to-master': 'stereo-to-master',
  mono: 'mono-to-master',
  'mono-to-master': 'mono-to-master',
  monolr: 'mono-to-master',
  'three-stereo-pairs': 'three-stereo-pairs',
  threelanguages: 'three-stereo-pairs',
  'three-languages': 'three-stereo-pairs',
  'all-to-master': 'all-to-master',
  alltomaster: 'all-to-master',
  sum: 'all-to-master',
  clear: 'clear',
  none: 'clear'
}

export function resolvePresetName(name: string | undefined): MatrixPresetId | null {
  if (!name) return null
  const key = name.trim().toLowerCase().replace(/\s+/g, '-')
  return MATRIX_PRESET_ALIASES[key] ?? MATRIX_PRESET_ALIASES[key.replace(/-/g, '')] ?? null
}

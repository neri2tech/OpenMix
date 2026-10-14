import { describe, expect, it } from 'vitest'
import {
  MATRIX_COLUMNS,
  MATRIX_ROWS,
  applyMatrixPreset,
  busIsFed,
  clearMatrix,
  createChannelMatrix,
  defaultMatrix,
  describeMatrix,
  fedBuses,
  isDefaultMatrix,
  matrixColumnLabels,
  matrixFill,
  matrixPresets,
  matrixRowLabels,
  normaliseMatrix,
  resolvePresetName,
  rowIndex,
  rowsForSource,
  setMatrixCell,
  sourcesForRow,
  toggleMatrixCell,
  type ChannelMatrix
} from './routing'

describe('matrix geometry', () => {
  it('is 16 source channels by 16 destination channels, as the guide states', () => {
    expect(MATRIX_COLUMNS).toBe(16)
    expect(MATRIX_ROWS).toBe(16)
  })

  it('orders rows as eight stereo buses, left then right', () => {
    expect(rowIndex('M', 'L')).toBe(0)
    expect(rowIndex('M', 'R')).toBe(1)
    expect(rowIndex('A', 'L')).toBe(2)
    expect(rowIndex('A', 'R')).toBe(3)
    expect(rowIndex('G', 'L')).toBe(14)
    expect(rowIndex('G', 'R')).toBe(15)
  })

  it('labels every row and column', () => {
    const rows = matrixRowLabels()
    expect(rows).toHaveLength(16)
    expect(rows[0]).toBe('Master L')
    expect(rows[1]).toBe('Master R')
    expect(rows[2]).toBe('Bus A L')
    expect(matrixColumnLabels()).toHaveLength(16)
    expect(matrixColumnLabels()[15]).toBe('16')
  })
})

describe('matrix presets', () => {
  it('describes each preset for the operator', () => {
    const presets = matrixPresets()
    expect(presets.map((p) => p.id)).toContain('mono-to-master')
    for (const preset of presets) expect(preset.description.length).toBeGreaterThan(10)
  })

  it('turns a mono microphone on channel 1 into stereo', () => {
    // The guide's first worked example (p. 108).
    const matrix = applyMatrixPreset(defaultMatrix(), 'mono-to-master')
    expect(sourcesForRow(matrix, rowIndex('M', 'L'))).toEqual([1])
    expect(sourcesForRow(matrix, rowIndex('M', 'R'))).toEqual([1])
  })

  it('routes three stereo language pairs to three buses', () => {
    // The guide's second worked example (p. 109).
    const matrix = applyMatrixPreset(defaultMatrix(), 'three-stereo-pairs')
    expect(sourcesForRow(matrix, rowIndex('M', 'L'))).toEqual([1])
    expect(sourcesForRow(matrix, rowIndex('M', 'R'))).toEqual([2])
    expect(sourcesForRow(matrix, rowIndex('A', 'L'))).toEqual([3])
    expect(sourcesForRow(matrix, rowIndex('A', 'R'))).toEqual([4])
    expect(sourcesForRow(matrix, rowIndex('B', 'L'))).toEqual([5])
    expect(sourcesForRow(matrix, rowIndex('B', 'R'))).toEqual([6])
    expect(fedBuses(matrix)).toEqual(['M', 'A', 'B'])
  })

  it('does not mutate the matrix it was given', () => {
    const original = createChannelMatrix('stereo-to-master')
    const before = JSON.stringify(original)
    applyMatrixPreset(original, 'all-to-master')
    expect(JSON.stringify(original)).toBe(before)
  })

  it('sums every channel into master for the all-to-master preset', () => {
    const matrix = applyMatrixPreset(defaultMatrix(), 'all-to-master')
    expect(sourcesForRow(matrix, rowIndex('M', 'L'))).toHaveLength(16)
    expect(matrixFill(matrix)).toBeCloseTo(32 / 256)
  })
})

describe('editing cells', () => {
  it('sets and toggles a single route', () => {
    const start = clearMatrix(createChannelMatrix('clear'))
    const on = setMatrixCell(start, rowIndex('C', 'R'), 4, true)
    expect(on.cells[rowIndex('C', 'R')]![3]).toBe(true)
    expect(sourcesForRow(on, rowIndex('C', 'R'))).toEqual([4])
    expect(toggleMatrixCell(on, rowIndex('C', 'R'), 4).cells[rowIndex('C', 'R')]![3]).toBe(false)
  })

  it('ignores out-of-range edits instead of growing the grid', () => {
    const matrix = createChannelMatrix('stereo-to-master')
    expect(setMatrixCell(matrix, 99, 0, true)).toBe(matrix)
    expect(setMatrixCell(matrix, 0, 99, true)).toBe(matrix)
    expect(setMatrixCell(matrix, -1, -1, true)).toBe(matrix)
  })

  it('reports which rows one source channel feeds', () => {
    const matrix = applyMatrixPreset(defaultMatrix(), 'three-stereo-pairs')
    // Channels are numbered from 1, the way the guide and the API number them.
    expect(rowsForSource(matrix, 1)).toEqual([0])
    expect(rowsForSource(matrix, 3)).toEqual([2])
    expect(rowsForSource(matrix, 10)).toEqual([])
    expect(rowsForSource(matrix, 0)).toEqual([])
  })

  it('reports whether a bus receives anything', () => {
    const matrix = applyMatrixPreset(defaultMatrix(), 'three-stereo-pairs')
    expect(busIsFed(matrix, 'A')).toBe(true)
    expect(busIsFed(matrix, 'G')).toBe(false)
  })
})

describe('normaliseMatrix', () => {
  it('produces a full 16x16 grid from nothing', () => {
    const matrix = normaliseMatrix(undefined)
    expect(matrix.cells).toHaveLength(16)
    expect(matrix.cells[0]).toHaveLength(16)
    expect(matrix.enabled).toBe(false)
    expect(matrixFill(matrix)).toBe(0)
  })

  it('repairs a ragged grid written by an older build', () => {
    const matrix = normaliseMatrix({
      enabled: true,
      cells: [[true, true], [true]] as unknown as boolean[][]
    })
    expect(matrix.enabled).toBe(true)
    expect(matrix.cells[0]![0]).toBe(true)
    expect(matrix.cells[0]![1]).toBe(true)
    expect(matrix.cells[1]![0]).toBe(true)
    expect(matrix.cells[1]![5]).toBe(false)
    expect(matrix.cells[15]![15]).toBe(false)
  })

  it('treats a non-boolean cell as off rather than truthy', () => {
    const matrix = normaliseMatrix({ cells: [['yes', 1, true]] as unknown as boolean[][] })
    expect(matrix.cells[0]![0]).toBe(false)
    expect(matrix.cells[0]![1]).toBe(false)
    expect(matrix.cells[0]![2]).toBe(true)
  })
})

describe('defaults and description', () => {
  it('treats an untouched matrix as the default stereo passthrough', () => {
    expect(isDefaultMatrix(undefined)).toBe(true)
    expect(isDefaultMatrix(defaultMatrix())).toBe(true)
    expect(isDefaultMatrix(createChannelMatrix('stereo-to-master'))).toBe(false)
  })

  it('explains an off matrix and a configured one', () => {
    expect(describeMatrix(defaultMatrix())).toContain('Matrix off')
    const mono = applyMatrixPreset({ ...defaultMatrix(), enabled: true }, 'mono-to-master')
    expect(describeMatrix(mono)).toContain('Master')
    expect(describeMatrix(mono)).toContain('both sides')
  })

  it('says so when the matrix is on but empty', () => {
    const empty: ChannelMatrix = { enabled: true, cells: clearMatrix(defaultMatrix()).cells }
    expect(describeMatrix(empty)).toContain('no routes set')
  })

  it('resolves the preset aliases the API accepts', () => {
    expect(resolvePresetName('Mono')).toBe('mono-to-master')
    expect(resolvePresetName('THREE LANGUAGES')).toBe('three-stereo-pairs')
    expect(resolvePresetName('three stereo pairs')).toBe('three-stereo-pairs')
    expect(resolvePresetName('none')).toBe('clear')
    expect(resolvePresetName('nonsense')).toBeNull()
    expect(resolvePresetName(undefined)).toBeNull()
  })
})

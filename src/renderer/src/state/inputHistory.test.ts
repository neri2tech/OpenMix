import { beforeEach, describe, expect, it } from 'vitest'
import {
  addRecentInput,
  clearRecentInputs,
  getInputSwitchHistory,
  getRecentInputs,
  recordInputSwitch
} from './inputHistory'

describe('inputHistory', () => {
  const store = new Map<string, string>()
  const mockLocalStorage = {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => {
      store.set(key, value)
    },
    removeItem: (key: string) => {
      store.delete(key)
    },
    clear: () => {
      store.clear()
    }
  }

  // @ts-expect-error test mock
  globalThis.localStorage = mockLocalStorage

  beforeEach(() => {
    mockLocalStorage.clear()
  })

  it('adds and retrieves recent inputs', () => {
    expect(getRecentInputs()).toHaveLength(0)

    addRecentInput({
      name: 'Host Cam',
      kind: 'camera',
      source: { deviceId: 'cam_1' }
    })

    const items = getRecentInputs()
    expect(items).toHaveLength(1)
    expect(items[0]?.name).toBe('Host Cam')
    expect(items[0]?.kind).toBe('camera')
    expect(items[0]?.source.deviceId).toBe('cam_1')
  })

  it('deduplicates identical inputs and pushes newest to front', () => {
    addRecentInput({
      name: 'Video 1',
      kind: 'file',
      source: { filePath: 'c:/videos/intro.mp4' }
    })
    addRecentInput({
      name: 'Video 2',
      kind: 'file',
      source: { filePath: 'c:/videos/ad.mp4' }
    })
    addRecentInput({
      name: 'Video 1 Re-added',
      kind: 'file',
      source: { filePath: 'c:/videos/intro.mp4' }
    })

    const items = getRecentInputs()
    expect(items).toHaveLength(2)
    expect(items[0]?.source.filePath).toBe('c:/videos/intro.mp4')
    expect(items[1]?.source.filePath).toBe('c:/videos/ad.mp4')
  })

  it('records input switch timestamps and retrieves history', () => {
    expect(Object.keys(getInputSwitchHistory())).toHaveLength(0)

    recordInputSwitch('inp_1')
    recordInputSwitch('inp_2')

    const history = getInputSwitchHistory()
    expect(typeof history['inp_1']).toBe('number')
    expect(typeof history['inp_2']).toBe('number')
    expect(history['inp_2']).toBeGreaterThanOrEqual(history['inp_1']!)
  })

  it('clears recent inputs', () => {
    addRecentInput({ name: 'Test', kind: 'colour', source: { colour: '#ff0000' } })
    expect(getRecentInputs()).toHaveLength(1)
    clearRecentInputs()
    expect(getRecentInputs()).toHaveLength(0)
  })
})

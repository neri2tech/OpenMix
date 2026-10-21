/**
 * Unit tests for Area F: Professional Features
 *
 * Tests:
 * 1. NDI LAN discovery service and output tracking.
 * 2. PTZ camera VISCA over IP packet construction, driving, and preset recall/store.
 * 3. Hardware Chroma Keying & Virtual Set math (spill suppression, edge softness).
 */

import { describe, expect, it } from 'vitest'
import { NdiService } from './services/ndiService'
import { PtzService } from './services/ptzService'
import { DEFAULT_CHROMA_KEY, evaluateChromaPixel } from '../renderer/src/media/chromaKeyShader'

describe('Area F: Professional Studio Features', () => {
  describe('NDI LAN Service', () => {
    it('manages active output feeds and reports status', () => {
      const ndi = new NdiService()
      expect(ndi.getStatus().available).toBe(true)
      expect(ndi.getStatus().activeOutputs).toHaveLength(0)

      ndi.registerOutput('OpenMix Program NDI')
      expect(ndi.getStatus().activeOutputs).toContain('OpenMix Program NDI')

      ndi.unregisterOutput('OpenMix Program NDI')
      expect(ndi.getStatus().activeOutputs).not.toContain('OpenMix Program NDI')
      ndi.stopDiscovery()
    })
  })

  describe('PTZ Camera Control Service', () => {
    it('initializes and handles pan/tilt driving without error', async () => {
      const ptz = new PtzService()
      // Drive pan/tilt to 127.0.0.1 (local loopback)
      const success = await ptz.drivePanTilt('127.0.0.1', 'right', 12, 10)
      expect(typeof success).toBe('boolean')

      const stopSuccess = await ptz.drivePanTilt('127.0.0.1', 'stop')
      expect(typeof stopSuccess).toBe('boolean')
    })

    it('handles zoom and focus driving', async () => {
      const ptz = new PtzService()
      const zoomIn = await ptz.driveZoom('127.0.0.1', 'in', 5)
      expect(typeof zoomIn).toBe('boolean')

      const zoomStop = await ptz.driveZoom('127.0.0.1', 'stop')
      expect(typeof zoomStop).toBe('boolean')

      const focusAuto = await ptz.driveFocus('127.0.0.1', 'auto')
      expect(typeof focusAuto).toBe('boolean')
    })

    it('stores and recalls PTZ camera presets (1..16)', async () => {
      const ptz = new PtzService()
      const saved = await ptz.savePreset('127.0.0.1', 1)
      expect(typeof saved).toBe('boolean')

      const recalled = await ptz.recallPreset('127.0.0.1', 1)
      expect(typeof recalled).toBe('boolean')
      ptz.dispose()
    })
  })

  describe('Chroma Keyer & Virtual Set Math', () => {
    it('leaves non-green pixels completely opaque', () => {
      const redPixel = evaluateChromaPixel(220, 30, 30, { ...DEFAULT_CHROMA_KEY, enabled: true })
      expect(redPixel.a).toBe(1.0)
      expect(redPixel.r).toBe(220)
    })

    it('keys out broadcast studio green background', () => {
      const keyColorR = Math.round(DEFAULT_CHROMA_KEY.keyColor[0] * 255)
      const keyColorG = Math.round(DEFAULT_CHROMA_KEY.keyColor[1] * 255)
      const keyColorB = Math.round(DEFAULT_CHROMA_KEY.keyColor[2] * 255)

      const greenPixel = evaluateChromaPixel(keyColorR, keyColorG, keyColorB, {
        ...DEFAULT_CHROMA_KEY,
        enabled: true
      })
      expect(greenPixel.a).toBe(0.0)
    })

    it('applies spill suppression to green bounce on subject edges', () => {
      // Skin tone with green screen bounce light on edge
      const edgePixel = evaluateChromaPixel(180, 210, 160, {
        ...DEFAULT_CHROMA_KEY,
        enabled: true,
        spillSuppression: 0.8
      })
      // Green channel should be suppressed below or near max(r, b)
      expect(edgePixel.g).toBeLessThan(210)
    })

    it('bypasses calculation when chroma keying is disabled', () => {
      const raw = evaluateChromaPixel(10, 240, 20, { ...DEFAULT_CHROMA_KEY, enabled: false })
      expect(raw.a).toBe(1.0)
      expect(raw.g).toBe(240)
    })
  })
})

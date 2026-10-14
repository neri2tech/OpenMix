import type { OpenMixApi } from './index'

declare global {
  interface Window {
    openmix: OpenMixApi
  }
}

export {}

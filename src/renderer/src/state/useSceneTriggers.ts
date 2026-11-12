import { useEffect, useRef } from 'react'
import type { Action } from './reducer'
import type { ProjectState, SceneTrigger, TransitionKind } from '@shared/types'

export interface SceneTriggerStreamControls {
  start: (channelId?: number) => Promise<void>
  stop: (channelId?: number) => Promise<void>
  isStreaming: boolean
}

/**
 * Executes a single scene trigger action.
 */
export function executeSceneTrigger(
  trigger: SceneTrigger,
  state: ProjectState,
  dispatch: React.Dispatch<Action>,
  streamControls?: SceneTriggerStreamControls
): void {
  if (trigger.enabled === false) return

  switch (trigger.action) {
    case 'overlay': {
      const channel = trigger.channel ?? 1
      const inputId = trigger.targetInputId ?? state.inputs[0]?.id
      if (inputId) {
        dispatch({ type: 'overlay/toggle', channel, inputId })
      }
      break
    }

    case 'audioMute': {
      if (trigger.targetInputId) {
        const ch = state.audio.channels.find((c) => c.inputId === trigger.targetInputId)
        if (!ch?.muted) {
          dispatch({ type: 'audio/toggleMute', inputId: trigger.targetInputId })
        }
      } else if (!state.audio.masterMuted) {
        dispatch({ type: 'audio/masterMute' })
      }
      break
    }

    case 'audioUnmute': {
      if (trigger.targetInputId) {
        const ch = state.audio.channels.find((c) => c.inputId === trigger.targetInputId)
        if (ch?.muted) {
          dispatch({ type: 'audio/toggleMute', inputId: trigger.targetInputId })
        }
      } else if (state.audio.masterMuted) {
        dispatch({ type: 'audio/masterMute' })
      }
      break
    }

    case 'audioGain': {
      const gain = Number(trigger.value ?? 1.0)
      if (!Number.isFinite(gain)) break
      if (trigger.targetInputId) {
        dispatch({ type: 'audio/setGain', inputId: trigger.targetInputId, gain })
      } else {
        dispatch({ type: 'audio/masterGain', gain })
      }
      break
    }

    case 'mediaPlay': {
      if (trigger.targetInputId) {
        const inp = state.inputs.find((i) => i.id === trigger.targetInputId)
        if (inp?.paused) {
          dispatch({ type: 'input/togglePause', inputId: trigger.targetInputId })
        }
      }
      break
    }

    case 'mediaPause': {
      if (trigger.targetInputId) {
        const inp = state.inputs.find((i) => i.id === trigger.targetInputId)
        if (!inp?.paused) {
          dispatch({ type: 'input/togglePause', inputId: trigger.targetInputId })
        }
      }
      break
    }

    case 'mediaRestart': {
      if (trigger.targetInputId) {
        // Pauses and unpauses, triggers replay
        dispatch({ type: 'input/togglePause', inputId: trigger.targetInputId })
      }
      break
    }

    case 'transition': {
      const kind = (trigger.value as TransitionKind) || 'cut'
      if (kind === 'cut') {
        dispatch({ type: 'bus/cut' })
      } else {
        dispatch({ type: 'transition/setKind', kind })
        dispatch({ type: 'bus/auto', now: performance.now() })
      }
      break
    }

    case 'startRecording': {
      if (window.openmix?.recordStart) {
        void window.openmix.recordStart({
          outputPath: state.record.outputPath,
          format: state.record.format,
          videoIsH264: true,
          encoder: 'libx264',
          audioBitrateKbps: 192
        })
      }
      break
    }

    case 'stopRecording': {
      window.openmix?.recordStop?.()
      break
    }

    case 'startStream': {
      // Prefer the registered production controls so the trigger uses the same
      // capture path (Program with overlays, or Clean) and the same channel
      // settings as the Stream button.
      if (streamControls?.start) {
        void streamControls.start()
        break
      }
      if (window.openmix?.streamStart) {
        const ch1 = state.streams?.find((c) => c.id === 1)
        const settings = ch1
          ? {
              url: ch1.url,
              streamKey: ch1.streamKey,
              videoBitrate: ch1.videoBitrate,
              audioBitrate: ch1.audioBitrate,
              width: ch1.width,
              height: ch1.height,
              fps: ch1.fps,
              videoCodec: ch1.videoCodec,
              encoderPreset: ch1.encoderPreset,
              keyframeIntervalSec: ch1.keyframeIntervalSec,
              audioCodec: ch1.audioCodec,
              audioSampleRate: ch1.audioSampleRate,
              useHardwareEncoder: ch1.useHardwareEncoder ?? true,
              profile: ch1.profile
            }
          : state.stream
        void window.openmix.streamStart({
          url: settings.url,
          streamKey: settings.streamKey,
          videoIsH264: true,
          encoder: 'libx264',
          videoBitrateKbps: settings.videoBitrate,
          audioBitrateKbps: settings.audioBitrate,
          useHardwareEncoder: settings.useHardwareEncoder
        })
      }
      break
    }

    case 'stopStream': {
      if (streamControls?.stop) {
        void streamControls.stop()
        break
      }
      window.openmix?.streamStop?.()
      break
    }

    case 'titleText': {
      if (trigger.targetInputId && typeof trigger.value === 'string') {
        const inp = state.inputs.find((i) => i.id === trigger.targetInputId)
        if (inp?.source.title) {
          dispatch({
            type: 'input/patch',
            inputId: trigger.targetInputId,
            patch: {
              source: {
                ...inp.source,
                title: { ...inp.source.title, text: trigger.value }
              }
            }
          })
        }
      }
      break
    }
  }
}

/**
 * Hook that monitors scene and input activations and fires configured automated triggers.
 */
export function useSceneTriggers(
  state: ProjectState,
  dispatch: React.Dispatch<Action>,
  streamControls?: SceneTriggerStreamControls
): void {
  const prevProgramIdRef = useRef<string | null>(null)
  const prevPreviewIdRef = useRef<string | null>(null)
  const timeoutsRef = useRef<number[]>([])
  const streamControlsRef = useRef<SceneTriggerStreamControls | undefined>(streamControls)
  streamControlsRef.current = streamControls

  const fire = (trigger: SceneTrigger): void => {
    executeSceneTrigger(trigger, state, dispatch, streamControlsRef.current)
  }

  const clearPendingTimeouts = (): void => {
    timeoutsRef.current.forEach((t) => window.clearTimeout(t))
    timeoutsRef.current = []
  }

  // Handle program transition triggers (onTransitionIn & onTransitionOut)
  useEffect(() => {
    const curProgramId = state.switcher.programSceneId
    const prevProgramId = prevProgramIdRef.current
    prevProgramIdRef.current = curProgramId

    // On initial mount or if program hasn't changed, don't re-fire
    if (prevProgramId === null || prevProgramId === curProgramId) {
      return
    }

    // 1. Find outgoing input / scene triggers (onTransitionOut)
    const prevScene = state.scenes.find((s) => s.id === prevProgramId)
    const prevInputId = prevScene?.layers[0]?.inputId
    const prevInput = state.inputs.find((i) => i.id === prevInputId)
    const outgoingTriggers: SceneTrigger[] = [
      ...(prevInput?.triggers ?? prevInput?.source.triggers ?? []),
      ...(prevScene?.triggers ?? [])
    ].filter((t) => t.event === 'onTransitionOut' && t.enabled !== false)

    for (const trigger of outgoingTriggers) {
      if (trigger.delayMs > 0) {
        const timer = window.setTimeout(() => {
          fire(trigger)
        }, trigger.delayMs)
        timeoutsRef.current.push(timer)
      } else {
        fire(trigger)
      }
    }

    // 2. Find incoming input / scene triggers (onTransitionIn)
    const curScene = state.scenes.find((s) => s.id === curProgramId)
    const curInputId = curScene?.layers[0]?.inputId
    const curInput = state.inputs.find((i) => i.id === curInputId)
    const incomingTriggers: SceneTrigger[] = [
      ...(curInput?.triggers ?? curInput?.source.triggers ?? []),
      ...(curScene?.triggers ?? [])
    ].filter((t) => t.event === 'onTransitionIn' && t.enabled !== false)

    for (const trigger of incomingTriggers) {
      if (trigger.delayMs > 0) {
        const timer = window.setTimeout(() => {
          fire(trigger)
        }, trigger.delayMs)
        timeoutsRef.current.push(timer)
      } else {
        fire(trigger)
      }
    }
  }, [state.switcher.programSceneId, state.inputs, state.scenes, dispatch])

  // Handle preview triggers (onPreview)
  useEffect(() => {
    const curPreviewId = state.switcher.previewSceneId
    const prevPreviewId = prevPreviewIdRef.current
    prevPreviewIdRef.current = curPreviewId

    if (prevPreviewId === null || prevPreviewId === curPreviewId) {
      return
    }

    const previewScene = state.scenes.find((s) => s.id === curPreviewId)
    const previewInputId = previewScene?.layers[0]?.inputId
    const previewInput = state.inputs.find((i) => i.id === previewInputId)
    const previewTriggers: SceneTrigger[] = [
      ...(previewInput?.triggers ?? previewInput?.source.triggers ?? []),
      ...(previewScene?.triggers ?? [])
    ].filter((t) => t.event === 'onPreview' && t.enabled !== false)

    for (const trigger of previewTriggers) {
      if (trigger.delayMs > 0) {
        const timer = window.setTimeout(() => {
          fire(trigger)
        }, trigger.delayMs)
        timeoutsRef.current.push(timer)
      } else {
        fire(trigger)
      }
    }
  }, [state.switcher.previewSceneId, state.inputs, state.scenes, dispatch])

  // Cleanup pending timers on unmount
  useEffect(() => {
    return () => {
      clearPendingTimeouts()
    }
  }, [])
}

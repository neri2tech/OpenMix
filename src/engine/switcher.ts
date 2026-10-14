/**
 * Switcher state machine: Preview/Program buses, transitions, fade-to-black.
 *
 * This module owns the rules of switching. It has no rendering or React
 * dependency, so every rule below is under unit test.
 */

import {
  type ActiveTransition,
  type SceneId,
  type SwitcherState,
  type TransitionKind,
  type TransitionSettings,
  type WipeDirection
} from '@shared/types'
import { transitionProgress } from './transitions'

export interface BeginTransitionOptions {
  now: number
  /** Overrides the configured duration — used by "Cut". */
  durationMs?: number
  /** Overrides the configured kind — used by buttons and shortcuts. */
  kind?: TransitionKind
  /** Overrides the configured direction. */
  direction?: WipeDirection
  /** Drive the transition from the T-bar instead of a timer. */
  manual?: boolean
}

/**
 * Start a transition from Program to whatever is on Preview.
 *
 * Refuses when a transition is already running, when there is no distinct
 * preview scene, or when a manual T-bar transition is in progress — switching
 * on top of a half-finished manual transition would leave the output showing a
 * blend of three scenes.
 */
export function beginTransition(
  state: SwitcherState,
  settings: TransitionSettings,
  options: BeginTransitionOptions
): SwitcherState {
  if (state.transition) return state
  const toSceneId = state.previewSceneId
  if (!toSceneId || toSceneId === state.programSceneId) return state

  const kind = options.kind ?? settings.kind
  const durationMs = options.manual
    ? 0
    : Math.max(0, options.durationMs ?? settings.durationMs)

  // A zero-length cut completes immediately: no transition state is needed.
  if (!options.manual && (kind === 'cut' || durationMs === 0)) {
    return { ...state, programSceneId: toSceneId }
  }

  const transition: ActiveTransition = {
    kind,
    direction: options.direction ?? settings.direction,
    durationMs,
    startedAt: options.now,
    fromSceneId: state.programSceneId,
    toSceneId,
    manual: options.manual === true,
    progress: 0
  }
  return { ...state, transition }
}

/**
 * Advance any running transition. When it completes, Program becomes the target
 * scene and Preview stays put — matching vMix, where the incoming scene remains
 * on Preview until the operator picks something else.
 */
export function tick(state: SwitcherState, now: number): SwitcherState {
  const active = state.transition
  if (!active || active.manual) return state

  const progress = transitionProgress(active.startedAt, now, active.durationMs)
  if (progress >= 1) {
    return {
      ...state,
      programSceneId: active.toSceneId,
      transition: null
    }
  }
  // Avoid churning state every frame when nothing visible changed.
  if (progress === active.progress) return state
  return { ...state, transition: { ...active, progress } }
}

/** Set the manual T-bar position, creating a manual transition if needed. */
export function setManualProgress(
  state: SwitcherState,
  settings: TransitionSettings,
  progress: number,
  now: number
): SwitcherState {
  const clamped = Math.max(0, Math.min(1, progress))
  const active = state.transition

  if (!active) {
    if (clamped === 0) return state
    const started = beginTransition(state, settings, {
      now,
      manual: true,
      kind: settings.kind === 'cut' ? 'fade' : settings.kind
    })
    if (!started.transition) return state
    return { ...started, transition: { ...started.transition, progress: clamped } }
  }

  if (!active.manual && active.progress > 0 && clamped < active.progress) {
    // Operator grabbed the T-bar mid-transition: take manual control from here.
    return { ...state, transition: { ...active, manual: true, progress: clamped } }
  }

  if (clamped >= 1) {
    return {
      ...state,
      programSceneId: active.toSceneId,
      transition: null
    }
  }
  return { ...state, transition: { ...active, manual: true, progress: clamped } }
}

/** Send the currently previewed scene straight to Program, ignoring settings. */
export function cut(state: SwitcherState): SwitcherState {
  if (state.transition) return state
  if (!state.previewSceneId || state.previewSceneId === state.programSceneId) return state
  return { ...state, programSceneId: state.previewSceneId }
}

/**
 * Swap what is on Preview and Program. Useful for "take" style operation and
 * for undoing an accidental switch.
 */
export function swapPreviewProgram(state: SwitcherState): SwitcherState {
  if (state.transition) return state
  return {
    ...state,
    programSceneId: state.previewSceneId,
    previewSceneId: state.programSceneId
  }
}

export function setPreview(state: SwitcherState, sceneId: SceneId): SwitcherState {
  if (state.previewSceneId === sceneId) return state
  return { ...state, previewSceneId: sceneId }
}

/**
 * Choose which scene sits on Program. If the requested scene is already on
 * Preview we swap, which is what an operator expects from a scene button.
 */
export function setProgram(state: SwitcherState, sceneId: SceneId): SwitcherState {
  if (state.programSceneId === sceneId) return state
  if (state.previewSceneId === sceneId) {
    return { ...state, programSceneId: sceneId, previewSceneId: state.programSceneId }
  }
  return { ...state, programSceneId: sceneId }
}

/** Force a scene onto Program without touching Preview (scene deletion repair). */
export function forceProgram(state: SwitcherState, sceneId: SceneId): SwitcherState {
  return { ...state, programSceneId: sceneId, transition: null }
}

export function forcePreview(state: SwitcherState, sceneId: SceneId): SwitcherState {
  return { ...state, previewSceneId: sceneId }
}

export function toggleFtb(state: SwitcherState): SwitcherState {
  return { ...state, ftb: !state.ftb }
}

export function setFtb(state: SwitcherState, engaged: boolean): SwitcherState {
  return state.ftb === engaged ? state : { ...state, ftb: engaged }
}

/** True while the given scene is contributing to Program (tally red). */
export function isOnProgram(state: SwitcherState, sceneId: SceneId): boolean {
  if (state.transition) {
    return state.transition.toSceneId === sceneId
  }
  return state.programSceneId === sceneId
}

/** True while the given scene is contributing to Preview (tally green). */
export function isOnPreview(state: SwitcherState, sceneId: SceneId): boolean {
  if (state.transition) {
    return state.transition.fromSceneId === sceneId
  }
  return state.previewSceneId === sceneId
}

/**
 * Scenes currently visible in the output, with their contribution weight.
 * The compositor uses this to draw a transition without knowing its type.
 */
export interface BusContribution {
  sceneId: SceneId
  /** 1 for a settled bus; during a transition both sides appear. */
  weight: number
  role: 'program' | 'incoming'
}

export function busContributions(state: SwitcherState): BusContribution[] {
  const active = state.transition
  if (!active) {
    return [{ sceneId: state.programSceneId, weight: 1, role: 'program' }]
  }
  const incoming = active.progress
  return [
    { sceneId: active.fromSceneId, weight: 1 - incoming, role: 'program' },
    { sceneId: active.toSceneId, weight: incoming, role: 'incoming' }
  ]
}

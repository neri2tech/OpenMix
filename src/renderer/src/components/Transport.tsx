import type { ProjectState, TransitionKind, WipeDirection } from '@shared/types'
import { formatChord } from '@engine/shortcuts'
import type { Action } from '../state/reducer'

const KINDS: TransitionKind[] = ['cut', 'fade', 'wipe', 'slide']
const DIRECTIONS: WipeDirection[] = ['left', 'right', 'up', 'down']
const DURATIONS = [0, 250, 500, 1000, 2000, 5000]

/**
 * Transition controls: type, duration, direction, the auto/cut buttons and the
 * manual T-bar.
 *
 * The T-bar is a controlled range input. While the operator drags it we pause
 * the automatic tick for that transition — the manual transition carries
 * `manual: true`, which the engine's tick deliberately ignores.
 */
export function Transport({
  state,
  dispatch
}: {
  state: ProjectState
  dispatch: React.Dispatch<Action>
}): React.JSX.Element {
  const transition = state.switcher.transition
  const programScene = state.scenes.find((s) => s.id === state.switcher.programSceneId)
  const previewScene = state.scenes.find((s) => s.id === state.switcher.previewSceneId)
  const canSwitch = Boolean(previewScene) && previewScene?.id !== programScene?.id

  // The T-bar reflects the running transition unless the operator is dragging.
  const tbarValue = transition ? transition.progress : 0

  return (
    <div className="transport">
      <span className="transport__label">Transition</span>
      <select
        value={state.transition.kind}
        onChange={(event) =>
          dispatch({ type: 'transition/setKind', kind: event.target.value as TransitionKind })
        }
        style={{ width: 88 }}
        disabled={state.locked}
        title={`Cycle with ${formatChord('shift+t')}`}
      >
        {KINDS.map((kind) => (
          <option key={kind} value={kind}>
            {kind[0]!.toUpperCase() + kind.slice(1)}
          </option>
        ))}
      </select>

      <select
        value={state.transition.durationMs}
        onChange={(event) =>
          dispatch({ type: 'transition/setDuration', durationMs: Number(event.target.value) })
        }
        style={{ width: 82 }}
        disabled={state.locked}
      >
        {DURATIONS.map((ms) => (
          <option key={ms} value={ms}>
            {ms === 0 ? 'Instant' : `${ms} ms`}
          </option>
        ))}
      </select>

      {state.transition.kind === 'wipe' || state.transition.kind === 'slide' ? (
        <select
          value={state.transition.direction}
          onChange={(event) =>
            dispatch({
              type: 'transition/setDirection',
              direction: event.target.value as WipeDirection
            })
          }
          style={{ width: 82 }}
          disabled={state.locked}
        >
          {DIRECTIONS.map((direction) => (
            <option key={direction} value={direction}>
              {direction[0]!.toUpperCase() + direction.slice(1)}
            </option>
          ))}
        </select>
      ) : null}

      <div className="tbar">
        <span className="transport__label">T-bar</span>
        <input
          type="range"
          min={0}
          max={1000}
          value={Math.round(tbarValue * 1000)}
          disabled={state.locked || !canSwitch}
          onChange={(event) => {
            dispatch({
              type: 'bus/manual',
              progress: Number(event.target.value) / 1000,
              now: performance.now()
            })
          }}
        />
      </div>

      <button
        className="is-danger"
        disabled={!canSwitch || state.locked}
        onClick={() => dispatch({ type: 'bus/cut' })}
        title={`${formatChord('enter')} — sends Preview to Program instantly`}
      >
        Cut
      </button>

      <button
        className="is-active"
        disabled={!canSwitch || state.locked}
        onClick={() => dispatch({ type: 'bus/auto', now: performance.now() })}
        title={`${formatChord('space')} — runs the configured transition`}
      >
        Auto
      </button>

      <button
        onClick={() => dispatch({ type: 'bus/swap' })}
        disabled={state.locked}
        title="Swap Preview and Program"
      >
        ⇄ Swap
      </button>

      <button
        className={state.switcher.ftb ? 'is-danger' : ''}
        onClick={() => dispatch({ type: 'bus/ftb' })}
        title={`${formatChord('f')} — fade the output to black`}
      >
        FTB
      </button>
    </div>
  )
}

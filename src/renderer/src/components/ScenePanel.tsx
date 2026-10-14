import type { ProjectState } from '@shared/types'
import { formatChord } from '@engine/shortcuts'
import type { Action } from '../state/reducer'
import { isOnPreview, isOnProgram } from '@engine/switcher'

/**
 * Scene list with tally and bus controls.
 *
 * Each scene shows whether it is on Preview (green) or Program (red), so the
 * operator can read the state of the switcher without looking at the monitors.
 */
export function ScenePanel({
  state,
  dispatch,
  onEditScene
}: {
  state: ProjectState
  dispatch: React.Dispatch<Action>
  onEditScene: () => void
}): React.JSX.Element {
  return (
    <div>
      <div className="row">
        <button
          className="grow"
          onClick={() => dispatch({ type: 'scene/add' })}
          disabled={state.locked}
        >
          + Add scene
        </button>
      </div>

      <h3>Scenes ({state.scenes.length})</h3>
      <p className="hint">
        Click a scene to send it to Preview, then use Cut or Auto to take it to air.
      </p>

      {state.scenes.map((scene) => {
        const program = isOnProgram(state.switcher, scene.id)
        const preview = isOnPreview(state.switcher, scene.id)
        return (
          <div
            key={scene.id}
            className="overlay-slot"
            style={{
              marginBottom: 5,
              borderColor: program
                ? 'var(--program)'
                : preview
                  ? 'var(--preview)'
                  : undefined
            }}
          >
            <div className="row row--tight">
              <input
                value={scene.name}
                disabled={state.locked}
                onChange={(event) =>
                  dispatch({ type: 'scene/rename', sceneId: scene.id, name: event.target.value })
                }
                style={{ flex: 1 }}
              />
              {program && <span className="inputtile__tally inputtile__tally--program">PGM</span>}
              {preview && <span className="inputtile__tally inputtile__tally--preview">PVW</span>}
            </div>

            <div className="row row--tight" style={{ marginBottom: 0 }}>
              <button
                onClick={() => dispatch({ type: 'bus/preview', sceneId: scene.id })}
                disabled={state.locked}
                title="Send to Preview"
              >
                Preview
              </button>
              <button
                className={program ? 'is-danger' : ''}
                onClick={() => dispatch({ type: 'bus/program', sceneId: scene.id })}
                disabled={state.locked}
                title="Take straight to air"
              >
                Program
              </button>
              <button
                onClick={onEditScene}
                disabled={state.locked}
                title="Edit this scene's layers"
              >
                Layers
              </button>
              <div className="grow" />
              <button
                className="is-danger"
                disabled={state.locked || state.scenes.length <= 1}
                title={
                  state.scenes.length <= 1
                    ? 'At least one scene is required'
                    : 'Remove this scene'
                }
                onClick={() => dispatch({ type: 'scene/remove', sceneId: scene.id })}
              >
                ×
              </button>
            </div>

            <div className="hint" style={{ marginTop: 4 }}>
              {scene.layers.length} layer{scene.layers.length === 1 ? '' : 's'}
            </div>
          </div>
        )
      })}

      <h3>Overlay channels</h3>
      <div className="overlay-grid">
        {state.overlays.map((overlay) => {
          const input = state.inputs.find((i) => i.id === overlay.inputId)
          return (
            <div
              key={overlay.channel}
              className={`overlay-slot ${input ? 'is-filled' : ''}`}
            >
              <div className="overlay-slot__head">
                <span className="overlay-slot__tag">CH {overlay.channel}</span>
                <span className="grow" />
                {input && (
                  <button
                    style={{ padding: '0 5px', fontSize: 10 }}
                    disabled={state.locked}
                    onClick={() => dispatch({ type: 'overlay/clear', channel: overlay.channel })}
                  >
                    ×
                  </button>
                )}
              </div>
              <select
                value={overlay.inputId ?? ''}
                disabled={state.locked}
                onChange={(event) =>
                  dispatch({
                    type: 'overlay/setInput',
                    channel: overlay.channel,
                    inputId: event.target.value || null
                  })
                }
              >
                <option value="">— empty —</option>
                {state.inputs.map((candidate) => (
                  <option key={candidate.id} value={candidate.id}>
                    {candidate.name}
                  </option>
                ))}
              </select>
            </div>
          )
        })}
      </div>
      <p className="hint">
        Toggle an overlay from an input tile or with {formatChord('1')}–{formatChord('9')} and{' '}
        {formatChord('0')} for channel 10. Overlays are drawn above the switched picture and are
        included in the recording and stream.
      </p>
    </div>
  )
}

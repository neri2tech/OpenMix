import { useCallback, useRef, useState } from 'react'
import type { InputDefinition, InputKind, ProjectState } from '@shared/types'
import { formatChord } from '@engine/shortcuts'
import type { Action } from '../state/reducer'
import { suggestInputName, nextOverlayChannel } from '../state/reducer'
import { useEngineMedia, type Engine } from '../state/useEngine'
import { AddInputMenu } from './AddInputMenu'

/**
 * The input row: one tile per input, with a live thumbnail, tally and the
 * per-input action buttons (preview, program, overlays, pause, settings).
 */
export function InputRow({
  state,
  dispatch,
  engine
}: {
  state: ProjectState
  dispatch: React.Dispatch<Action>
  engine: Engine
}): React.JSX.Element {
  const [menuOpen, setMenuOpen] = useState(false)
  const [selected, setSelected] = useState<string | null>(null)

  const programScene = state.scenes.find((s) => s.id === state.switcher.programSceneId)
  const previewScene = state.scenes.find((s) => s.id === state.switcher.previewSceneId)

  return (
    <>
      <div className="inputrow">
        <div style={{ flexShrink: 0, display: 'flex', flexDirection: 'column', gap: 6 }}>
          <button onClick={() => setMenuOpen(true)} disabled={state.locked}>
            + Add input
          </button>
          <button
            onClick={() => dispatch({ type: 'scene/add' })}
            disabled={state.locked}
            title="Add a new scene"
          >
            + Scene
          </button>
        </div>

        {state.inputs.length === 0 && (
          <div className="inputrow__empty">
            No inputs yet. Use <strong>Add input</strong> to bring in a camera, screen, video file,
            image, colour, title or countdown.
          </div>
        )}

        {state.inputs.map((input) => (
          <InputTile
            key={input.id}
            input={input}
            state={state}
            dispatch={dispatch}
            engine={engine}
            isProgram={Boolean(programScene?.layers.some((l) => l.inputId === input.id))}
            isPreview={Boolean(previewScene?.layers.some((l) => l.inputId === input.id))}
            selected={selected === input.id}
            onSelect={() => setSelected((current) => (current === input.id ? null : input.id))}
          />
        ))}
      </div>

      {menuOpen && (
        <AddInputMenu
          state={state}
          dispatch={dispatch}
          onClose={() => setMenuOpen(false)}
          suggestName={(kind) => suggestInputName(state, kind)}
        />
      )}
    </>
  )
}

function InputTile({
  input,
  state,
  dispatch,
  engine,
  isProgram,
  isPreview,
  selected,
  onSelect
}: {
  input: InputDefinition
  state: ProjectState
  dispatch: React.Dispatch<Action>
  engine: Engine
  isProgram: boolean
  isPreview: boolean
  selected: boolean
  onSelect: () => void
}): React.JSX.Element {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const { failures } = useEngineMedia(engine)
  const failure = failures.get(input.id)

  const attach = useCallback(
    (node: HTMLCanvasElement | null) => {
      canvasRef.current = node
      engine.registerThumbnail(input.id, node)
    },
    [engine, input.id]
  )

  const overlayChannel = state.overlays.find((o) => o.inputId === input.id)?.channel
  const className = [
    'inputtile',
    isProgram ? 'is-program' : '',
    isPreview ? 'is-preview' : '',
    failure ? 'is-missing' : ''
  ]
    .filter(Boolean)
    .join(' ')

  return (
    <div className={className} onClick={onSelect}>
      <div className="inputtile__preview">
        <canvas ref={attach} width={320} height={180} />
        <span className="inputtile__kind">{input.kind}</span>
        {isProgram && <span className="inputtile__tally inputtile__tally--program">PGM</span>}
        {!isProgram && isPreview && (
          <span className="inputtile__tally inputtile__tally--preview">PVW</span>
        )}
        {failure && <div className="inputtile__error">{failure}</div>}
      </div>

      <div className="inputtile__name" title={input.name}>
        {input.name}
      </div>

      <div className="inputtile__actions">
        <button
          onClick={(event) => {
            event.stopPropagation()
            sendInputToPreview(state, dispatch, input.id)
          }}
          title="Send this input to the Preview scene"
        >
          PVW
        </button>
        <button
          onClick={(event) => {
            event.stopPropagation()
            dispatch({ type: 'layer/sendToProgram', inputId: input.id })
          }}
          title="Put this input on Program"
        >
          PGM
        </button>
        <button
          className={overlayChannel ? 'is-active' : ''}
          disabled={state.locked}
          onClick={(event) => {
            event.stopPropagation()
            const channel = overlayChannel ?? nextOverlayChannel(state) ?? 1
            dispatch({ type: 'overlay/toggle', channel, inputId: input.id })
          }}
          title={overlayChannel ? `On overlay ${overlayChannel}` : 'Send to the first free overlay'}
        >
          OVL{overlayChannel ?? ''}
        </button>
        <button
          className={input.paused ? 'is-active' : ''}
          disabled={state.locked}
          onClick={(event) => {
            event.stopPropagation()
            dispatch({ type: 'input/togglePause', inputId: input.id })
          }}
          title={`Pause / resume — ${formatChord('p')}`}
        >
          {input.paused ? '▶' : '❙❙'}
        </button>
      </div>

      {selected && (
        <div style={{ padding: '0 3px 3px' }}>
          <button
            className="is-danger"
            style={{ width: '100%', fontSize: 10.5 }}
            disabled={state.locked}
            onClick={(event) => {
              event.stopPropagation()
              dispatch({ type: 'input/remove', inputId: input.id })
            }}
          >
            Close input
          </button>
        </div>
      )}
    </div>
  )
}

/** Replace the preview scene's contents with this input, full frame. */
function sendInputToPreview(
  _state: ProjectState,
  dispatch: React.Dispatch<Action>,
  inputId: string
): void {
  dispatch({ type: 'layer/sendToPreview', inputId })
}

export type { InputKind }

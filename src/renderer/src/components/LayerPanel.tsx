import type { BlendMode, ChromaKey, ProjectState, Scene } from '@shared/types'
import { formatChord } from '@engine/shortcuts'
import type { Action } from '../state/reducer'

const BLENDS: BlendMode[] = ['normal', 'add', 'screen', 'multiply']

/**
 * Layer editor for one scene: draw order, geometry, colour correction, chroma
 * key and blending.
 *
 * Edits apply to the Preview scene, so the operator always sees a change before
 * it goes to air — the same discipline vMix uses.
 */
export function LayerPanel({
  state,
  dispatch,
  scene,
  selectedLayerId,
  onSelectLayer
}: {
  state: ProjectState
  dispatch: React.Dispatch<Action>
  scene: Scene | undefined
  selectedLayerId: string | null
  onSelectLayer: (layerId: string | null) => void
}): React.JSX.Element {
  if (!scene) {
    return <p className="hint">Select a scene to edit its layers.</p>
  }

  const selected = scene.layers.find((layer) => layer.id === selectedLayerId) ?? null

  return (
    <div>
      <h3>
        Layers on “{scene.name}” <span style={{ color: 'var(--text-faint)' }}>(preview scene)</span>
      </h3>

      {scene.layers.length === 0 && (
        <p className="hint">
          No layers yet. Add one below, or send an input straight here from its tile.
        </p>
      )}

      <div style={{ marginBottom: 8 }}>
        {[...scene.layers].reverse().map((layer, reverseIndex) => {
          const input = state.inputs.find((i) => i.id === layer.inputId)
          const index = scene.layers.length - 1 - reverseIndex
          const isSelected = layer.id === selectedLayerId
          return (
            <div
              key={layer.id}
              className="overlay-slot"
              style={{
                marginBottom: 4,
                borderColor: isSelected ? 'var(--accent)' : undefined,
                cursor: 'pointer'
              }}
              onClick={() => onSelectLayer(isSelected ? null : layer.id)}
            >
              <div className="row row--tight" style={{ marginBottom: 0 }}>
                <span style={{ fontSize: 10, color: 'var(--text-faint)' }}>{index}</span>
                <span className="grow" style={{ fontSize: 11.5 }}>
                  {input?.name ?? '(missing input)'}
                  {!layer.visible && (
                    <span style={{ color: 'var(--text-faint)' }}> — hidden</span>
                  )}
                </span>
                <button
                  style={{ padding: '0 5px', fontSize: 10 }}
                  disabled={state.locked}
                  onClick={(event) => {
                    event.stopPropagation()
                    dispatch({ type: 'layer/raise', sceneId: scene.id, layerId: layer.id })
                  }}
                  title="Bring forward"
                >
                  ↑
                </button>
                <button
                  style={{ padding: '0 5px', fontSize: 10 }}
                  disabled={state.locked}
                  onClick={(event) => {
                    event.stopPropagation()
                    dispatch({ type: 'layer/lower', sceneId: scene.id, layerId: layer.id })
                  }}
                  title="Send backward"
                >
                  ↓
                </button>
                <button
                  className="is-danger"
                  style={{ padding: '0 5px', fontSize: 10 }}
                  disabled={state.locked}
                  onClick={(event) => {
                    event.stopPropagation()
                    dispatch({ type: 'layer/remove', sceneId: scene.id, layerId: layer.id })
                  }}
                  title="Remove layer"
                >
                  ×
                </button>
              </div>
            </div>
          )
        })}
      </div>

      <div className="row">
        <select
          value=""
          disabled={state.locked}
          onChange={(event) => {
            if (!event.target.value) return
            dispatch({ type: 'layer/add', sceneId: scene.id, inputId: event.target.value })
            event.target.value = ''
          }}
        >
          <option value="">+ Add layer…</option>
          {state.inputs.map((input) => (
            <option key={input.id} value={input.id}>
              {input.name}
            </option>
          ))}
        </select>
      </div>

      {selected && (
        <>
          <h3>Position &amp; size</h3>
          <p className="hint">Fractions of the output frame: 0 is the left/top edge, 1 the right/bottom.</p>
          {(['x', 'y', 'width', 'height'] as const).map((axis) => (
            <div className="field" key={axis}>
              <label>{axis === 'width' ? 'Width' : axis === 'height' ? 'Height' : axis.toUpperCase()}</label>
              <div className="row" style={{ margin: 0 }}>
                <input
                  type="range"
                  min={0}
                  max={1000}
                  value={Math.round(selected.rect[axis] * 1000)}
                  disabled={state.locked}
                  onChange={(event) =>
                    dispatch({
                      type: 'layer/update',
                      sceneId: scene.id,
                      layerId: selected.id,
                      patch: { rect: { ...selected.rect, [axis]: Number(event.target.value) / 1000 } }
                    })
                  }
                />
                <span style={{ width: 44, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>
                  {selected.rect[axis].toFixed(3)}
                </span>
              </div>
            </div>
          ))}

          <div className="row">
            <button
              disabled={state.locked}
              onClick={() =>
                dispatch({
                  type: 'layer/update',
                  sceneId: scene.id,
                  layerId: selected.id,
                  patch: { rect: { x: 0, y: 0, width: 1, height: 1 } }
                })
              }
            >
              Full frame
            </button>
            <button
              disabled={state.locked}
              onClick={() =>
                dispatch({
                  type: 'layer/update',
                  sceneId: scene.id,
                  layerId: selected.id,
                  patch: { rect: { x: 0.72, y: 0.72, width: 0.26, height: 0.26 } }
                })
              }
            >
              Corner PIP
            </button>
            <button
              disabled={state.locked}
              onClick={() =>
                dispatch({
                  type: 'layer/update',
                  sceneId: scene.id,
                  layerId: selected.id,
                  patch: { rect: { x: 0, y: 0, width: 0.5, height: 0.5 } }
                })
              }
            >
              Side by side
            </button>
          </div>

          <Slider
            label="Opacity"
            min={0}
            max={1}
            step={0.01}
            value={selected.opacity}
            disabled={state.locked}
            onChange={(value) =>
              dispatch({
                type: 'layer/update',
                sceneId: scene.id,
                layerId: selected.id,
                patch: { opacity: value }
              })
            }
          />

          <div className="field">
            <label>Blend</label>
            <select
              value={selected.blend}
              disabled={state.locked}
              onChange={(event) =>
                dispatch({
                  type: 'layer/update',
                  sceneId: scene.id,
                  layerId: selected.id,
                  patch: { blend: event.target.value as BlendMode }
                })
              }
            >
              {BLENDS.map((blend) => (
                <option key={blend} value={blend}>
                  {blend}
                </option>
              ))}
            </select>
          </div>

          <div className="row">
            <button
              className={selected.visible ? 'is-active' : ''}
              disabled={state.locked}
              onClick={() =>
                dispatch({
                  type: 'layer/update',
                  sceneId: scene.id,
                  layerId: selected.id,
                  patch: { visible: !selected.visible }
                })
              }
            >
              {selected.visible ? 'Visible' : 'Hidden'}
            </button>
          </div>

          <h3>Colour correction</h3>
          <Slider
            label="Brightness"
            min={0}
            max={2}
            step={0.01}
            value={selected.adjust.brightness}
            disabled={state.locked}
            onChange={(value) =>
              dispatch({
                type: 'layer/update',
                sceneId: scene.id,
                layerId: selected.id,
                patch: { adjust: { ...selected.adjust, brightness: value } }
              })
            }
          />
          <Slider
            label="Contrast"
            min={0}
            max={2}
            step={0.01}
            value={selected.adjust.contrast}
            disabled={state.locked}
            onChange={(value) =>
              dispatch({
                type: 'layer/update',
                sceneId: scene.id,
                layerId: selected.id,
                patch: { adjust: { ...selected.adjust, contrast: value } }
              })
            }
          />
          <Slider
            label="Saturation"
            min={0}
            max={2}
            step={0.01}
            value={selected.adjust.saturation}
            disabled={state.locked}
            onChange={(value) =>
              dispatch({
                type: 'layer/update',
                sceneId: scene.id,
                layerId: selected.id,
                patch: { adjust: { ...selected.adjust, saturation: value } }
              })
            }
          />
          <Slider
            label="Hue"
            min={-180}
            max={180}
            step={1}
            value={selected.adjust.hue}
            disabled={state.locked}
            onChange={(value) =>
              dispatch({
                type: 'layer/update',
                sceneId: scene.id,
                layerId: selected.id,
                patch: { adjust: { ...selected.adjust, hue: value } }
              })
            }
          />
          <div className="row">
            <button
              disabled={state.locked}
              onClick={() =>
                dispatch({
                  type: 'layer/update',
                  sceneId: scene.id,
                  layerId: selected.id,
                  patch: { adjust: { brightness: 1, contrast: 1, saturation: 1, hue: 0 } }
                })
              }
            >
              Reset colour
            </button>
          </div>

          <h3>Chroma key</h3>
          <div className="row">
            <button
              className={selected.chromaKey.enabled ? 'is-active' : ''}
              disabled={state.locked}
              onClick={() =>
                dispatch({
                  type: 'layer/update',
                  sceneId: scene.id,
                  layerId: selected.id,
                  patch: {
                    chromaKey: { ...selected.chromaKey, enabled: !selected.chromaKey.enabled }
                  }
                })
              }
            >
              {selected.chromaKey.enabled ? 'Key enabled' : 'Key disabled'}
            </button>
            <input
              type="color"
              value={selected.chromaKey.keyColour}
              disabled={state.locked || !selected.chromaKey.enabled}
              style={{ width: 46 }}
              onChange={(event) =>
                dispatch({
                  type: 'layer/update',
                  sceneId: scene.id,
                  layerId: selected.id,
                  patch: { chromaKey: { ...selected.chromaKey, keyColour: event.target.value } }
                })
              }
            />
          </div>
          <Slider
            label="Tolerance"
            min={0}
            max={1}
            step={0.01}
            value={selected.chromaKey.tolerance}
            disabled={state.locked || !selected.chromaKey.enabled}
            onChange={(value) =>
              patchKey(dispatch, scene.id, selected.id, selected.chromaKey, { tolerance: value })
            }
          />
          <Slider
            label="Softness"
            min={0}
            max={0.5}
            step={0.005}
            value={selected.chromaKey.softness}
            disabled={state.locked || !selected.chromaKey.enabled}
            onChange={(value) =>
              patchKey(dispatch, scene.id, selected.id, selected.chromaKey, { softness: value })
            }
          />
          <Slider
            label="Despill"
            min={0}
            max={1}
            step={0.01}
            value={selected.chromaKey.spill}
            disabled={state.locked || !selected.chromaKey.enabled}
            onChange={(value) =>
              patchKey(dispatch, scene.id, selected.id, selected.chromaKey, { spill: value })
            }
          />
          <p className="hint">
            Keying happens on the GPU per layer, so a keyed camera can sit over any background. Set{" "}
            {formatChord('p')} on the input if you need to freeze a frame while adjusting.
          </p>
        </>
      )}
    </div>
  )
}

function patchKey(
  dispatch: React.Dispatch<Action>,
  sceneId: string,
  layerId: string,
  current: ChromaKey,
  patch: Partial<ChromaKey>
): void {
  dispatch({
    type: 'layer/update',
    sceneId,
    layerId,
    patch: { chromaKey: { ...current, ...patch } }
  })
}

function Slider({
  label,
  min,
  max,
  step,
  value,
  disabled,
  onChange
}: {
  label: string
  min: number
  max: number
  step: number
  value: number
  disabled?: boolean
  onChange: (value: number) => void
}): React.JSX.Element {
  return (
    <div className="field">
      <label>{label}</label>
      <div className="row" style={{ margin: 0 }}>
        <input
          type="range"
          min={min}
          max={max}
          step={step}
          value={value}
          disabled={disabled}
          onChange={(event) => onChange(Number(event.target.value))}
        />
        <span style={{ width: 50, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>
          {value.toFixed(step < 1 ? 2 : 0)}
        </span>
      </div>
    </div>
  )
}

import type { ProjectState } from '@shared/types'
import type { Action } from '../state/reducer'
import { useEngineMedia, type Engine } from '../state/useEngine'

/** Per-input settings: identity, source details and diagnostics. */
export function InputSettingsPanel({
  state,
  dispatch,
  engine,
  selectedInputId,
  onSelectInput
}: {
  state: ProjectState
  dispatch: React.Dispatch<Action>
  engine: Engine
  selectedInputId: string | null
  onSelectInput: (inputId: string | null) => void
}): React.JSX.Element {
  const { failures } = useEngineMedia(engine)
  const input = state.inputs.find((i) => i.id === selectedInputId) ?? state.inputs[0]

  if (!input) {
    return <p className="hint">No inputs yet. Add one from the input row.</p>
  }

  const failure = failures.get(input.id)
  const scenesUsing = state.scenes.filter((scene) =>
    scene.layers.some((layer) => layer.inputId === input.id)
  )

  return (
    <div>
      <h3>Input</h3>
      <div className="field">
        <label>Select</label>
        <select
          value={input.id}
          onChange={(event) => onSelectInput(event.target.value)}
        >
          {state.inputs.map((candidate) => (
            <option key={candidate.id} value={candidate.id}>
              {candidate.name} ({candidate.kind})
            </option>
          ))}
        </select>
      </div>

      <div className="field">
        <label>Name</label>
        <input
          value={input.name}
          disabled={state.locked}
          onChange={(event) =>
            dispatch({ type: 'input/rename', inputId: input.id, name: event.target.value })
          }
        />
      </div>

      <div className="field">
        <label>Kind</label>
        <input readOnly value={input.kind} />
      </div>

      {input.source.deviceId && (
        <div className="field">
          <label>Device id</label>
          <input readOnly value={input.source.deviceId} />
        </div>
      )}

      {input.source.filePath && (
        <div className="field">
          <label>File</label>
          <input readOnly value={input.source.filePath} />
        </div>
      )}

      <div className="row">
        <button
          className={input.paused ? 'is-active' : ''}
          disabled={state.locked}
          onClick={() => dispatch({ type: 'input/togglePause', inputId: input.id })}
        >
          {input.paused ? 'Resume' : 'Pause / freeze'}
        </button>
        {(input.kind === 'file' || input.kind === 'audio') && (
          <button
            className={input.loop ? 'is-active' : ''}
            disabled={state.locked}
            onClick={() => dispatch({ type: 'input/toggleLoop', inputId: input.id })}
          >
            {input.loop ? 'Loop: ON' : 'Loop: OFF'}
          </button>
        )}
      </div>

      {failure && (
        <div className="notice notice--error">
          <strong>This input could not start.</strong>
          <div style={{ marginTop: 3 }}>{failure}</div>
          <div className="hint" style={{ color: 'inherit' }}>
            Close the input and add it again, or choose a different device.
          </div>
        </div>
      )}

      <h3>Used in</h3>
      {scenesUsing.length === 0 ? (
        <p className="hint">This input is not on any scene yet.</p>
      ) : (
        <ul style={{ margin: 0, paddingLeft: 16 }}>
          {scenesUsing.map((scene) => (
            <li key={scene.id}>{scene.name}</li>
          ))}
        </ul>
      )}

      <h3>Actions</h3>
      <div className="row">
        <button
          onClick={() => dispatch({ type: 'layer/sendToProgram', inputId: input.id })}
          disabled={state.locked}
        >
          Send to Program
        </button>
        <button
          onClick={() => dispatch({ type: 'layer/sendToPreview', inputId: input.id })}
          disabled={state.locked}
        >
          Send to Preview
        </button>
      </div>

      <h3>Notes on this kind</h3>
      <p className="hint">{describeKind(input.kind)}</p>
    </div>
  )
}

function describeKind(kind: ProjectState['inputs'][number]['kind']): string {
  switch (kind) {
    case 'camera':
      return 'Cameras open through the OS media stack. A device can only be open in one application, so close other capture apps if this shows black.'
    case 'screen':
      return 'Screen and window capture always requires an explicit Windows confirmation when the input starts.'
    case 'file':
      return 'Files play as a source. Formats other than MP4/WebM (H.264, VP9 or AV1) may not decode.'
    case 'image':
      return 'Images are decoded once and uploaded as a still texture; they cost almost nothing to keep on a scene.'
    case 'colour':
      return 'Solid colour is useful for a background, and costs a 2×2 texture.'
    case 'title':
      return 'Titles are drawn by the compositor, so they are present in the recorded and streamed output, not just on screen.'
    case 'countdown':
      return 'The countdown counts down from the input was created. Recreate the input to restart it.'
    case 'audio':
      return 'An audio-only input draws a dark placeholder and contributes audio to the mix.'
    case 'playlist':
      return 'Playlists queue multiple video or audio tracks, auto-advancing when a track ends.'
    case 'browser':
      return 'Renders live web pages with custom viewport zoom and scroll offsets.'
    case 'ndi':
      return 'NDI sources arrive over the network from another machine or application, so they need no capture device on this PC. Picture quality depends on the network path, and the source must be publishing before it can be opened.'
    case 'multiview':
      return 'MultiView composites up to 10 layers simultaneously into a multi-box split screen or custom grid layout.'
    case 'stream':
      return 'Stream / SRT input ingests live remote streams over SRT, RTMP, RTSP, or UDP transport.'
    case 'videodelay':
      return 'Video Delay creates a rolling memory buffer for instant replay, slow motion, and clip saving.'
    case 'virtualset':
      return 'Virtual Set provides a 3D-style studio environment with multiple camera angles and live talent/screen inserts.'
    case 'call':
      return 'vMix Call brings in remote callers over WebRTC with automatic mix-minus audio.'
    case 'mix':
      return 'Mix input creates a sub-mix allowing independent transitions and switching within a larger production.'
    case 'photos':
      return 'Photos creates an automated slideshow from an image folder or image list.'
    default:
      return 'Live input source in OpenMix.'
  }
}

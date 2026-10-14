import type { ProjectState } from '@shared/types'
import type { RenderStats } from '../state/useEngine'

/**
 * The preview monitor shows the incoming scene exactly as it will go to air,
 * including overlay channels, so the operator is never surprised by a take.
 */
export function PreviewMonitor({
  state,
  attachCanvas
}: {
  state: ProjectState
  attachCanvas: (canvas: HTMLCanvasElement | null) => void
}): React.JSX.Element {
  const scene = state.scenes.find((s) => s.id === state.switcher.previewSceneId)
  return (
    <div className="monitor monitor--preview">
      <div className="monitor__label">
        <span className={`monitor__dot ${scene ? 'is-live' : ''}`} />
        Preview
        <span className="monitor__scene">{scene?.name ?? '—'}</span>
      </div>
      <div className="monitor__canvas-wrap">
        <MonitorCanvas attachCanvas={attachCanvas} />
        {state.safeAreas && <SafeAreaGuides />}
        {!scene && <div className="monitor__empty">No preview scene</div>}
      </div>
    </div>
  )
}

export function ProgramMonitor({
  state,
  attachCanvas
}: {
  state: ProjectState
  attachCanvas: (canvas: HTMLCanvasElement | null) => void
  stats: RenderStats
}): React.JSX.Element {
  const scene = state.scenes.find((s) => s.id === state.switcher.programSceneId)
  const transmitting = !state.switcher.ftb

  return (
    <div className={`monitor monitor--program ${transmitting ? 'is-live' : ''}`}>
      <div className="monitor__label">
        <span className={`monitor__dot ${transmitting ? 'is-live' : ''}`} />
        Program
        <span className="monitor__scene">{scene?.name ?? '—'}</span>
      </div>
      <div className="monitor__canvas-wrap">
        <MonitorCanvas attachCanvas={attachCanvas} />
        {state.safeAreas && <SafeAreaGuides />}
        {state.switcher.ftb && <div className="monitor__empty">Fade to black</div>}
        {!scene && !state.switcher.ftb && <div className="monitor__empty">No program scene</div>}
      </div>
    </div>
  )
}

/**
 * The canvas is owned by the engine's render loop; React must never write to its
 * width/height or the GL viewport would fight the compositor. Registration goes
 * through a callback ref so the compositor is created at commit time.
 */
function MonitorCanvas({
  attachCanvas
}: {
  attachCanvas: (canvas: HTMLCanvasElement | null) => void
}): React.JSX.Element {
  return <canvas className="monitor__canvas" ref={attachCanvas} />
}

/** Title-safe and action-safe guides, drawn as an HTML overlay for clarity. */
function SafeAreaGuides(): React.JSX.Element {
  return (
    <>
      <div className="safe-area-guide" style={{ inset: '5%' }} />
      <div className="safe-area-guide" style={{ inset: '10%', borderStyle: 'dotted' }} />
    </>
  )
}

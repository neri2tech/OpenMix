import { useState } from 'react'
import type { ProjectState, Scene, Layer } from '@shared/types'
import type { Action } from '../state/reducer'
import type { Engine } from '../state/useEngine'
import { ScenePanel } from './ScenePanel'
import { OutputPanel } from './OutputPanel'
import { InputSettingsPanel } from './InputSettingsPanel'
import { LayerPanel } from './LayerPanel'

type Tab = 'scenes' | 'layers' | 'input' | 'output'

const TABS: Array<{ id: Tab; label: string }> = [
  { id: 'scenes', label: 'Scenes' },
  { id: 'layers', label: 'Layers' },
  { id: 'input', label: 'Input' },
  { id: 'output', label: 'Output' }
]

/** Right-hand settings rail, mirroring vMix's tabbed settings area. */
export function SidePanel({
  state,
  dispatch,
  engine
}: {
  state: ProjectState
  dispatch: React.Dispatch<Action>
  engine: Engine
}): React.JSX.Element {
  const [tab, setTab] = useState<Tab>('scenes')
  const [selectedInputId, setSelectedInputId] = useState<string | null>(null)
  const [selectedLayerId, setSelectedLayerId] = useState<string | null>(null)

  const editingScene = state.scenes.find((s) => s.id === state.switcher.previewSceneId)

  return (
    <div className="app__right">
      <div className="panel-tabs">
        {TABS.map((entry) => (
          <button
            key={entry.id}
            className={tab === entry.id ? 'is-active' : ''}
            onClick={() => setTab(entry.id)}
          >
            {entry.label}
          </button>
        ))}
      </div>

      <div className="panel">
        {tab === 'scenes' && (
          <ScenePanel
            state={state}
            dispatch={dispatch}
            onEditScene={() => setTab('layers')}
          />
        )}

        {tab === 'layers' && (
          <LayerPanel
            state={state}
            dispatch={dispatch}
            scene={editingScene}
            selectedLayerId={selectedLayerId}
            onSelectLayer={setSelectedLayerId}
          />
        )}

        {tab === 'input' && (
          <InputSettingsPanel
            state={state}
            dispatch={dispatch}
            engine={engine}
            selectedInputId={selectedInputId}
            onSelectInput={setSelectedInputId}
          />
        )}

        {tab === 'output' && <OutputPanel state={state} dispatch={dispatch} engine={engine} />}
      </div>
    </div>
  )
}

export type { Scene, Layer }

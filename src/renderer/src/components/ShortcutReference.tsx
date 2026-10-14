import { formatChord } from '@engine/shortcuts'
import { DEFAULT_SHORTCUTS } from '@engine/shortcuts'
import { DraggableModalWindow } from './DraggableModalWindow'

/** Overlay listing every default binding, grouped as in the engine catalogue. */
export function ShortcutReference({ onClose }: { onClose: () => void }): React.JSX.Element {
  const groups = [...new Set(DEFAULT_SHORTCUTS.map((binding) => binding.group))]

  return (
    <DraggableModalWindow
      title="Keyboard Shortcuts"
      storageKey="shortcuts_modal"
      initialWidth={580}
      initialHeight={480}
      minWidth={400}
      minHeight={320}
      className="shortcut-ref-window"
      onClose={onClose}
    >
      <div style={{ padding: 14, overflowY: 'auto', flex: 1 }}>
        {groups.map((group) => (
          <div key={group} style={{ marginBottom: 12 }}>
            <h3 style={{ margin: '0 0 6px', fontSize: 11, fontWeight: 700, color: '#38bdf8', textTransform: 'uppercase', letterSpacing: 0.5 }}>
              {group}
            </h3>
            {DEFAULT_SHORTCUTS.filter((binding) => binding.group === group).map((binding) => (
              <div
                key={binding.action}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  padding: '4px 6px',
                  borderBottom: '1px solid rgba(255,255,255,0.05)',
                  fontSize: 12,
                  color: '#e2e8f0'
                }}
              >
                <span>{binding.label}</span>
                <span
                  style={{
                    background: '#0f172a',
                    border: '1px solid #334155',
                    padding: '2px 6px',
                    borderRadius: 3,
                    fontFamily: 'monospace',
                    fontSize: 11,
                    color: '#38bdf8'
                  }}
                >
                  {formatChord(binding.chord)}
                </span>
              </div>
            ))}
          </div>
        ))}
      </div>
    </DraggableModalWindow>
  )
}

/**
 * Modal that prompts the operator to name a session / preset and saves the
 * current project under that name.
 *
 * Why a dedicated modal? The existing Save-As button used the system file
 * picker, which forces every preset to live wherever the operator last
 * clicked. That conflicts with "Save" meaning "update the same preset" —
 * `window.confirm` cannot ask for a name, and the system picker does not know
 * about the presets directory. A custom modal lets us:
 *
 *  1. Default the name field to the current preset name (so re-saving is
 *     one keystroke), or to a sensible suggestion like "Untitled Session".
 *  2. Surface every saved preset as a clickable row so the operator can
 *     overwrite an existing one without typing.
 *  3. Reject empty / whitespace-only names and warn about duplicates before
 *      talking to the disk.
 */

import { useEffect, useMemo, useRef, useState } from 'react'
import type { PresetInfo, ProjectState } from '@shared/types'
import { IconSave, IconFolder, IconCheck } from './icons/UntitledIcons'
import { DraggableModalWindow } from './DraggableModalWindow'

export interface VMixSaveAsModalProps {
  /** Current project (the document being saved). */
  project: ProjectState
  /**
   * Pre-filled name. Typically the current preset name when re-saving, or an
   * empty string for a fresh project.
   */
  initialName: string
  /** Called after the preset is written successfully. */
  onSaved: (info: { name: string; path: string }) => void
  onClose: () => void
}

type Status =
  | { kind: 'idle' }
  | { kind: 'saving' }
  | { kind: 'error'; message: string }
  | { kind: 'success'; name: string }

export function VMixSaveAsModal({
  project,
  initialName,
  onSaved,
  onClose
}: VMixSaveAsModalProps): React.JSX.Element {
  const [name, setName] = useState(initialName)
  const [presets, setPresets] = useState<PresetInfo[]>([])
  const [status, setStatus] = useState<Status>({ kind: 'idle' })
  const [confirmOverwrite, setConfirmOverwrite] = useState(false)
  const inputRef = useRef<HTMLInputElement | null>(null)

  // Load the preset list so the modal can offer overwrite targets and the
  // operator can pick one without remembering the spelling.
  useEffect(() => {
    let cancelled = false
    void window.openmix.listPresets().then((list) => {
      if (!cancelled) setPresets(list)
    })
    return () => {
      cancelled = true
    }
  }, [])

  // Focus and select the name on open so a re-save is a single keystroke +
  // Enter, matching how vMix behaves.
  useEffect(() => {
    const el = inputRef.current
    if (el) {
      el.focus()
      el.select()
    }
  }, [])

  const trimmed = name.trim()
  const isEmpty = trimmed.length === 0
  const collision = useMemo(
    () => presets.find((p) => p.displayName.toLowerCase() === trimmed.toLowerCase()),
    [presets, trimmed]
  )

  // Resolve which name will actually be written: typed value, or the matching
  // preset's display name when the operator clicked an existing row.
  const effectiveName = trimmed

  const handleSave = async (overwrite: boolean): Promise<void> => {
    if (isEmpty) {
      setStatus({ kind: 'error', message: 'Please enter a name for this session.' })
      return
    }
    setStatus({ kind: 'saving' })
    const res = await window.openmix.savePreset({
      displayName: effectiveName,
      project,
      overwrite
    })
    if (!res.ok) {
      if (res.error?.toLowerCase().includes('already exists')) {
        setConfirmOverwrite(true)
        setStatus({ kind: 'idle' })
        return
      }
      setStatus({ kind: 'error', message: res.error ?? 'Failed to save preset.' })
      return
    }
    setStatus({ kind: 'success', name: res.name ?? effectiveName })
    onSaved({ name: res.name ?? effectiveName, path: res.path ?? '' })
  }

  const handlePickExisting = (preset: PresetInfo): void => {
    setName(preset.displayName)
    setConfirmOverwrite(true)
    setStatus({ kind: 'idle' })
    // Focus the input so the operator can edit before confirming.
    requestAnimationFrame(() => {
      const el = inputRef.current
      if (el) {
        el.focus()
        el.setSelectionRange(el.value.length, el.value.length)
      }
    })
  }

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>): void => {
    if (e.key === 'Enter') {
      e.preventDefault()
      void handleSave(confirmOverwrite || Boolean(collision))
    } else if (e.key === 'Escape') {
      e.preventDefault()
      onClose()
    }
  }

  const saveLabel = confirmOverwrite || collision
    ? `Overwrite "${effectiveName}"`
    : status.kind === 'saving'
      ? 'Saving…'
      : `Save as "${effectiveName}"`

  return (
    <DraggableModalWindow
      title="Save Session As…"
      titleIcon={<IconSave size={12} style={{ marginRight: 6 }} />}
      storageKey="save_as_modal"
      initialWidth={560}
      initialHeight={420}
      minWidth={440}
      minHeight={320}
      className="vmix-modal-window--save-as"
      onClose={onClose}
      footer={
        <div className="vmix-modal-footer">
          <button className="vmix-dialog-btn vmix-dialog-btn--cancel" onClick={onClose}>
            Cancel
          </button>
          <button
            className="vmix-dialog-btn vmix-dialog-btn--ok"
            onClick={() => void handleSave(confirmOverwrite || Boolean(collision))}
            disabled={isEmpty || status.kind === 'saving' || status.kind === 'success'}
          >
            {saveLabel}
          </button>
        </div>
      }
    >
      <div className="vmix-save-as-body">
          <label className="vmix-save-as-label" htmlFor="vmix-save-as-name">
            Session / Preset name
          </label>
          <input
            id="vmix-save-as-name"
            ref={inputRef}
            type="text"
            className="vmix-save-as-input"
            value={name}
            placeholder="e.g. Sunday Service, Wedding — Smiths, Studio A"
            onChange={(e) => {
              setName(e.target.value)
              setConfirmOverwrite(false)
              setStatus({ kind: 'idle' })
            }}
            onKeyDown={handleKeyDown}
            spellCheck={false}
            autoComplete="off"
            maxLength={80}
          />
          <div className="vmix-save-as-hint">
            Saved as an <strong>.openmix</strong> session. All inputs, scenes, transitions, audio routing, overlays, stream and
            recording settings will be preserved.
          </div>

          {status.kind === 'error' && (
            <div className="vmix-save-as-error">{status.message}</div>
          )}
          {status.kind === 'success' && (
            <div className="vmix-save-as-success">
              <IconCheck size={12} style={{ marginRight: 4, verticalAlign: '-1px' }} />
              Saved “{status.name}”.
            </div>
          )}

          <div className="vmix-save-as-existing">
            <div className="vmix-save-as-existing-title">
              <IconFolder size={11} style={{ marginRight: 5, verticalAlign: '-1px' }} />
              Existing sessions ({presets.length})
            </div>
            <div className="vmix-save-as-existing-list">
              {presets.length === 0 && (
                <div className="vmix-save-as-existing-empty">
                  No saved sessions yet. Type a name above and press Save.
                </div>
              )}
              {presets.map((preset) => {
                const isMatch =
                  trimmed.length > 0 &&
                  preset.displayName.toLowerCase() === trimmed.toLowerCase()
                return (
                  <button
                    key={preset.path}
                    type="button"
                    className={`vmix-save-as-existing-row ${isMatch ? 'is-match' : ''}`}
                    onClick={() => handlePickExisting(preset)}
                    title={`Overwrite "${preset.displayName}"`}
                  >
                    <span className="vmix-save-as-existing-row-name">{preset.displayName}</span>
                    <span className="vmix-save-as-existing-row-meta">
                      {new Date(preset.modifiedAt).toLocaleString()}
                    </span>
                  </button>
                )
              })}
            </div>
          </div>
        </div>
    </DraggableModalWindow>
  )
}
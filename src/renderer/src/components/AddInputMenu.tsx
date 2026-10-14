import { useEffect, useMemo, useState } from 'react'
import type { InputDefinition, InputKind, ProjectState } from '@shared/types'
import type { DisplaySummary, MediaDeviceSummary } from '@shared/bridge'
import type { Action } from '../state/reducer'
import { defaultTitlePayload } from '../state/reducer'

type Step = 'choose-kind' | 'configure'

interface Draft {
  kind: InputKind
  name: string
  deviceId: string
  displaySourceId: string
  filePath: string
  colour: string
  countdownSeconds: number
}

/**
 * Add-input flow: pick a source kind, configure it, then create the input.
 *
 * Devices are enumerated live so the operator sees real hardware names. Labels
 * only become readable after camera permission has been granted once, so the
 * flow asks for permission before listing when it has not been granted yet.
 */
export function AddInputMenu({
  dispatch,
  onClose,
  suggestName
}: {
  state: ProjectState
  dispatch: React.Dispatch<Action>
  onClose: () => void
  suggestName: (kind: InputKind) => string
}): React.JSX.Element {
  const [step, setStep] = useState<Step>('choose-kind')
  const [draft, setDraft] = useState<Draft | null>(null)
  const [cameras, setCameras] = useState<MediaDeviceSummary[]>([])
  const [microphones, setMicrophones] = useState<MediaDeviceSummary[]>([])
  const [screens, setScreens] = useState<DisplaySummary[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [permissionGranted, setPermissionGranted] = useState(false)

  const refreshDevices = async (): Promise<void> => {
    try {
      const devices = await navigator.mediaDevices.enumerateDevices()
      setCameras(
        devices
          .filter((d) => d.kind === 'videoinput')
          .map((d, index) => ({
            deviceId: d.deviceId,
            label: d.label || `Camera ${index + 1}`,
            kind: 'videoinput' as const
          }))
      )
      setMicrophones(
        devices
          .filter((d) => d.kind === 'audioinput')
          .map((d, index) => ({
            deviceId: d.deviceId,
            label: d.label || `Microphone ${index + 1}`,
            kind: 'audioinput' as const
          }))
      )
    } catch {
      setError('Device enumeration failed; check Windows microphone/camera privacy settings.')
    }
  }

  useEffect(() => {
    void refreshDevices()
    void window.openmix
      .listDevices()
      .then((listing) => setScreens(listing.screens))
      .catch(() => setScreens([]))
  }, [])

  const requestPermission = async (): Promise<void> => {
    setBusy(true)
    setError(null)
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true })
      for (const track of stream.getTracks()) track.stop()
      setPermissionGranted(true)
      await refreshDevices()
    } catch {
      setError(
        'Permission was refused, so device names may be unavailable. You can still add an input and pick the device afterwards.'
      )
    } finally {
      setBusy(false)
    }
  }

  const kinds: Array<{ kind: InputKind; title: string; description: string }> = useMemo(
    () => [
      { kind: 'camera', title: 'Camera', description: 'Webcam, capture card or virtual camera' },
      { kind: 'screen', title: 'Screen / window', description: 'Desktop, window or game capture' },
      { kind: 'file', title: 'Video file', description: 'MP4, WebM, MKV — plays with audio' },
      { kind: 'image', title: 'Image', description: 'PNG, JPEG, WebP, GIF' },
      { kind: 'colour', title: 'Colour', description: 'Solid colour background' },
      { kind: 'title', title: 'Title', description: 'Text, lower third, overlay caption' },
      { kind: 'countdown', title: 'Countdown', description: 'On-screen timer' },
      { kind: 'audio', title: 'Audio only', description: 'Microphone or line input' }
    ],
    []
  )

  const beginConfigure = (kind: InputKind): void => {
    setDraft({
      kind,
      name: suggestName(kind),
      deviceId: '',
      displaySourceId: '',
      filePath: '',
      colour: kind === 'colour' ? '#1e6fd9' : '#000000',
      countdownSeconds: 300
    })
    setStep('configure')
    setError(null)
  }

  const chooseFile = async (kind: 'file' | 'image'): Promise<void> => {
    const result = await window.openmix.pickFile({
      title: kind === 'file' ? 'Choose media file (Video or Audio)' : 'Choose an image',
      filters:
        kind === 'file'
          ? [
              {
                name: 'Media Files',
                extensions: ['mp4', 'webm', 'mkv', 'mov', 'm4v', 'mp3', 'wav', 'aac', 'flac', 'm4a', 'ogg']
              }
            ]
          : [{ name: 'Image', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp'] }]
    })
    if (!result) return
    setDraft((current) =>
      current
        ? {
            ...current,
            filePath: result,
            name: current.name || fileBaseName(result)
          }
        : current
    )
    if (kind === 'file') {
      // Probing gives us a real duration for the input label and future playlist use.
      const probe = await window.openmix.probeMedia(result).catch(() => null)
      if (probe?.error) setError(probe.error)
      else if (probe?.durationSeconds)
        setDraft((current) => (current ? { ...current, name: current.name } : current))
    }
  }

  const create = (): void => {
    if (!draft) return
    const source: InputDefinition['source'] = {}
    switch (draft.kind) {
      case 'camera':
      case 'audio':
        source.deviceId = draft.deviceId || undefined
        break
      case 'screen':
        source.displaySourceId = draft.displaySourceId || undefined
        break
      case 'file':
      case 'image':
        if (!draft.filePath) {
          setError('Choose a file first.')
          return
        }
        source.filePath = draft.filePath
        break
      case 'colour':
        source.colour = draft.colour
        break
      case 'title':
        source.title = defaultTitlePayload()
        break
      case 'countdown':
        source.countdownSeconds = draft.countdownSeconds
        break
    }
    dispatch({ type: 'input/add', kind: draft.kind, name: draft.name, source })
    onClose()
  }

  return (
    <div className="shortcut-ref" onClick={onClose}>
      <div
        className="shortcut-ref__box"
        style={{ minWidth: 520 }}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="row">
          <h2 className="grow">{step === 'choose-kind' ? 'Add input' : `Add ${draft?.kind}`}</h2>
          <button onClick={onClose}>Cancel</button>
        </div>

        {error && <div className="notice notice--warn">{error}</div>}

        {step === 'choose-kind' && (
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
            {kinds.map((entry) => (
              <button
                key={entry.kind}
                onClick={() => beginConfigure(entry.kind)}
                style={{ textAlign: 'left', padding: '9px 11px' }}
              >
                <div style={{ fontWeight: 600 }}>{entry.title}</div>
                <div style={{ color: 'var(--text-dim)', fontSize: 11 }}>{entry.description}</div>
              </button>
            ))}
          </div>
        )}

        {step === 'configure' && draft && (
          <div>
            <div className="field">
              <label>Name</label>
              <input
                value={draft.name}
                onChange={(event) =>
                  setDraft({ ...draft, name: event.target.value })
                }
              />
            </div>

            {(draft.kind === 'camera' || draft.kind === 'audio') && (
              <>
                <div className="field">
                  <label>Device</label>
                  <select
                    value={draft.deviceId}
                    onChange={(event) => setDraft({ ...draft, deviceId: event.target.value })}
                  >
                    <option value="">
                      {draft.kind === 'camera' ? 'System default camera' : 'System default input'}
                    </option>
                    {(draft.kind === 'camera' ? cameras : microphones).map((device, index) => (
                      <option key={device.deviceId || index} value={device.deviceId}>
                        {device.label}
                      </option>
                    ))}
                  </select>
                </div>
                <button
                  onClick={() => void requestPermission()}
                  disabled={busy || permissionGranted}
                  style={{ marginBottom: 6 }}
                >
                  {permissionGranted ? 'Permission granted' : busy ? 'Requesting…' : 'Grant capture permission'}
                </button>
                <p className="hint">
                  Windows hides device names until OpenMix has been granted camera/microphone
                  access once. Granting now also lets the input start immediately.
                </p>
              </>
            )}

            {draft.kind === 'screen' && (
              <div className="field">
                <label>Source</label>
                <select
                  value={draft.displaySourceId}
                  onChange={(event) =>
                    setDraft({ ...draft, displaySourceId: event.target.value })
                  }
                >
                  <option value="">Choose when starting…</option>
                  {screens.map((screen) => (
                    <option key={screen.id} value={screen.id}>
                      {screen.name}
                    </option>
                  ))}
                </select>
                <p className="hint">
                  Screen capture always asks Windows for confirmation when the input starts. Leaving
                  this on “Choose when starting” lets you pick a display or window each time.
                </p>
              </div>
            )}

            {(draft.kind === 'file' || draft.kind === 'image') && (
              <div className="field">
                <label>File</label>
                <div className="row" style={{ margin: 0 }}>
                  <input readOnly value={draft.filePath} placeholder="No file chosen" />
                  <button onClick={() => void chooseFile(draft.kind as 'file' | 'image')}>
                    Browse…
                  </button>
                </div>
              </div>
            )}

            {draft.kind === 'colour' && (
              <div className="field">
                <label>Colour</label>
                <input
                  type="color"
                  value={draft.colour}
                  onChange={(event) => setDraft({ ...draft, colour: event.target.value })}
                />
              </div>
            )}

            {draft.kind === 'countdown' && (
              <div className="field">
                <label>Duration</label>
                <div className="row" style={{ margin: 0 }}>
                  <input
                    type="number"
                    min={10}
                    max={36000}
                    value={draft.countdownSeconds}
                    onChange={(event) =>
                      setDraft({ ...draft, countdownSeconds: Number(event.target.value) })
                    }
                    style={{ width: 110 }}
                  />
                  <span className="hint" style={{ margin: 0 }}>
                    seconds
                  </span>
                </div>
              </div>
            )}

            <div className="row" style={{ marginTop: 10 }}>
              <button onClick={() => setStep('choose-kind')}>Back</button>
              <div className="grow" />
              <button className="is-active" onClick={create}>
                Create input
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

function fileBaseName(path: string): string {
  const parts = path.split(/[\\/]/)
  const file = parts[parts.length - 1] ?? 'Media'
  return file.replace(/\.[^.]+$/, '')
}

export type { ProjectState }

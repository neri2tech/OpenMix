import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
  type Dispatch,
  type ReactNode
} from 'react'
import type { ProjectState } from '@shared/types'
import { createProject } from '@engine/project'
import { reducer, type Action } from './reducer'

/**
 * Metadata for the session / preset the operator is currently working in.
 *
 * `path` is the absolute path on disk; `name` is the operator-facing label.
 * A null `path` means the document is "Untitled" and `Save` should open the
 * Save-As modal rather than silently writing somewhere.
 */
export interface CurrentPreset {
  path: string | null
  name: string
}

interface StoreValue {
  state: ProjectState
  dispatch: Dispatch<Action>
  /** Repairs applied when the stored project was loaded, for a one-time notice. */
  repairs: string[]
  /** True once the stored project has been loaded (or found absent). */
  ready: boolean
  /** Current preset/session identity; null path = Untitled, needs Save As. */
  currentPreset: CurrentPreset
  /** Whether the current session has unsaved modifications. */
  isProjectDirty: boolean
  /** Explicitly mark the current state as clean / saved. */
  markClean: () => void
  /**
   * Replace the in-memory project AND the current preset identity. Used by
   * Open / Last / Save-As success so the title bar reflects the right name.
   */
  adoptProject: (project: ProjectState, preset: CurrentPreset) => void
  /**
   * Stamp the current preset identity after a successful Save or Save As so
   * subsequent saves write back to the same file without re-prompting.
   */
  setCurrentPreset: (preset: CurrentPreset) => void
  /** Mark the document as Untitled (after New). */
  clearCurrentPreset: () => void
  dismissRepairs: () => void
}

const StoreContext = createContext<StoreValue | null>(null)

const UNTITLED: CurrentPreset = { path: null, name: 'Untitled Session' }

function getProjectFingerprint(p: ProjectState): string {
  return JSON.stringify({
    name: p.name,
    inputs: p.inputs.map((i) => ({
      id: i.id,
      name: i.name,
      kind: i.kind,
      source: i.source,
      loop: i.loop,
      paused: i.paused
    })),
    scenes: p.scenes,
    overlays: p.overlays,
    audio: p.audio?.channels?.map((c) => ({
      inputId: c.inputId,
      gain: c.gain,
      muted: c.muted
    }))
  })
}

/**
 * Owns the project document and persists it.
 *
 * Saving is debounced and skipped while `locked` is on, so a mis-click cannot
 * alter the stored preset. Persistence is best-effort: a failure to save must
 * never interrupt a live production, so it is reported, not thrown.
 */
export function StoreProvider({ children }: { children: ReactNode }): React.JSX.Element {
  const [state, dispatch] = useReducer(reducer, undefined, createProject)
  const [repairs, setRepairs] = useState<string[]>([])
  const [ready, setReady] = useState(false)
  const [currentPreset, setCurrentPresetState] = useState<CurrentPreset>(UNTITLED)
  const loadedRef = useRef(false)
  const cleanFingerprintRef = useRef<string | null>(null)
  /**
   * Set when a stored project existed but could not be read. Autosave is then
   * suppressed for the session: starting from a fresh document is right, but
   * writing that fresh document over the operator's file is not.
   */
  const protectStoredRef = useRef(false)
  const saveTimer = useRef<number | null>(null)

  useEffect(() => {
    let cancelled = false
    void (async () => {
      // 1. Prefer the last-named session (the operator expects "Last" to
      //    re-open whatever they had on screen when they last quit).
      // 2. Fall back to the legacy project.json autosave file (keeps existing
      //    installs working without forcing a migration).
      // 3. Otherwise start blank.
      const last = await window.openmix.getLastPreset().catch(() => null)
      if (cancelled) return
      if (last) {
        const res = await window.openmix.loadPreset(last.path).catch(() => null)
        if (cancelled) return
        if (res?.ok && res.project) {
          cleanFingerprintRef.current = getProjectFingerprint(res.project)
          dispatch({ type: 'project/replace', project: res.project })
          setCurrentPresetState({
            path: res.path ?? last.path,
            name: res.name ?? last.name ?? 'Session'
          })
          if (res.repairs.length > 0) setRepairs(res.repairs)
          loadedRef.current = true
          setReady(true)
          return
        }
        // The remembered session is gone — fall through to the legacy file.
      }
      try {
        const result = await window.openmix.loadProject()
        if (cancelled) return
        if (result.project) {
          cleanFingerprintRef.current = getProjectFingerprint(result.project)
          dispatch({ type: 'project/replace', project: result.project })
          // If the legacy file had a name, treat the legacy autosave as
          // Untitled: the operator cannot Save back into the old file from
          // the new preset workflow. They can Open it explicitly.
        } else {
          cleanFingerprintRef.current = getProjectFingerprint(createProject())
        }
        if (result.project === null && result.repairs.length > 0) {
          // The file is there but produced no project: report it and stop
          // autosave so the unreadable project stays recoverable on disk.
          protectStoredRef.current = true
          setRepairs([
            ...result.repairs,
            'Autosave is off for this session so the stored project cannot be overwritten. Use Save to write the fresh document deliberately, or fix the file and restart.'
          ])
        } else if (result.repairs.length > 0) {
          setRepairs(result.repairs)
        }
      } catch (error) {
        // A missing project simply starts fresh; a failed load must not.
        protectStoredRef.current = true
        cleanFingerprintRef.current = getProjectFingerprint(createProject())
        setRepairs([
          `The stored project could not be loaded (${error instanceof Error ? error.message : String(error)}). Autosave is off for this session so the file cannot be overwritten.`
        ])
      } finally {
        if (!cancelled) {
          loadedRef.current = true
          setReady(true)
        }
      }
    })()
    return () => {
      cancelled = true
    }
  }, [])

  // The legacy project.json mirror remains useful for crash recovery, but it is
  // no longer the source of truth once a named preset is open: the operator
  // expects Save to write into the preset folder, not to silently fork a
  // duplicate into userData/project.json every 600 ms.
  useEffect(() => {
    if (!ready || !loadedRef.current) return
    if (protectStoredRef.current) return
    if (state.locked) return
    if (saveTimer.current !== null) window.clearTimeout(saveTimer.current)
    saveTimer.current = window.setTimeout(() => {
      void window.openmix.saveProject(state).catch(() => undefined)
    }, 600)
    return () => {
      if (saveTimer.current !== null) window.clearTimeout(saveTimer.current)
    }
  }, [state, ready])

  const stateRef = useRef(state)
  stateRef.current = state

  /** Flush a pending save when the window closes, so nothing is lost. */
  useEffect(() => {
    const flush = (): void => {
      const s = stateRef.current
      if (loadedRef.current && !s.locked && !protectStoredRef.current) {
        void window.openmix.saveProject(s)
      }
    }
    window.addEventListener('beforeunload', flush)
    return () => window.removeEventListener('beforeunload', flush)
  }, [])

  const adoptProject = useCallback((project: ProjectState, preset: CurrentPreset): void => {
    cleanFingerprintRef.current = getProjectFingerprint(project)
    dispatch({ type: 'project/replace', project })
    setCurrentPresetState(preset)
  }, [])

  const setCurrentPreset = useCallback((preset: CurrentPreset): void => {
    cleanFingerprintRef.current = getProjectFingerprint(stateRef.current)
    setCurrentPresetState(preset)
  }, [])

  const clearCurrentPreset = useCallback((): void => {
    cleanFingerprintRef.current = getProjectFingerprint(createProject())
    setCurrentPresetState(UNTITLED)
  }, [])

  const markClean = useCallback((): void => {
    cleanFingerprintRef.current = getProjectFingerprint(stateRef.current)
  }, [])

  const isProjectDirty = useMemo(() => {
    if (!ready) return false
    if (cleanFingerprintRef.current === null) {
      return state.inputs.length > 0
    }
    return getProjectFingerprint(state) !== cleanFingerprintRef.current
  }, [state, ready])

  const value = useMemo<StoreValue>(
    () => ({
      state,
      dispatch,
      repairs,
      ready,
      currentPreset,
      isProjectDirty,
      markClean,
      adoptProject,
      setCurrentPreset,
      clearCurrentPreset,
      dismissRepairs: () => setRepairs([])
    }),
    [state, repairs, ready, currentPreset, isProjectDirty, markClean, adoptProject, setCurrentPreset, clearCurrentPreset]
  )

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>
}

export function useStore(): StoreValue {
  const value = useContext(StoreContext)
  if (!value) throw new Error('useStore must be used inside a StoreProvider')
  return value
}

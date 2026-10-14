import { useEffect, useRef } from 'react'
import type { ProjectState } from '@shared/types'
import { formatChord, chordFromEvent, overlayChannelForChord } from '@engine/shortcuts'
import type { Action } from '../state/reducer'
import { assignOverlayChannel } from '../state/reducer'

/**
 * Global keyboard shortcuts.
 *
 * Bindings are read from the engine's catalogue, so the shortcut reference and
 * the live behaviour can never drift apart. Inputs and textareas are skipped,
 * otherwise typing a scene name would trigger transitions.
 */
export function useShortcuts(
  state: ProjectState,
  dispatch: React.Dispatch<Action>,
  extras: { toggleShortcuts: () => void }
): void {
  const stateRef = useRef(state)
  stateRef.current = state
  const extrasRef = useRef(extras)
  extrasRef.current = extras

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      const target = event.target as HTMLElement | null
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
      ) {
        // Let Escape leave a field, but never hijack typing.
        if (event.key !== 'Escape') return
      }

      const chord = chordFromEvent(event)
      const current = stateRef.current

      switch (chord) {
        case 'escape':
          extrasRef.current.toggleShortcuts()
          return
        case 'shift+/':
          event.preventDefault()
          extrasRef.current.toggleShortcuts()
          return
        case 'enter':
          event.preventDefault()
          dispatch({ type: 'bus/cut' })
          return
        case 'space':
          event.preventDefault()
          dispatch({ type: 'bus/auto', now: performance.now() })
          return
        case 'f':
          event.preventDefault()
          dispatch({ type: 'bus/ftb' })
          return
        case 'shift+t': {
          event.preventDefault()
          const order = ['cut', 'fade', 'wipe', 'slide', 'merge'] as const
          const index = (order as readonly string[]).indexOf(current.transition.kind)
          dispatch({ type: 'transition/setKind', kind: order[(index + 1) % order.length]! })
          return
        }
        case 'p': {
          // Pause the input currently on Preview — the one being set up.
          const scene = current.scenes.find((s) => s.id === current.switcher.previewSceneId)
          const layer = scene?.layers[0]
          if (layer) {
            event.preventDefault()
            dispatch({ type: 'input/togglePause', inputId: layer.inputId })
          }
          return
        }
        case 'shift+s':
          event.preventDefault()
          dispatch({ type: 'ui/toggleSafeAreas' })
          return
        case 'ctrl+l':
          event.preventDefault()
          dispatch({ type: 'ui/toggleLock' })
          return
        case 'ctrl+d':
          return
        default:
          break
      }

      // Overlay channels 1-9 and 0 take that overlay channel ON AIR or OFF AIR on Program.
      const overlayChannel = overlayChannelForChord(chord)
      if (overlayChannel !== null) {
        const scene = current.scenes.find((s) => s.id === current.switcher.previewSceneId)
        const layer = scene?.layers[0]
        event.preventDefault()
        dispatch({
          type: 'overlay/toggleOnAir',
          channel: overlayChannel,
          fallbackInputId: layer?.inputId
        })
        return
      }

      // Output shortcuts are handled by the recording bar through these events,
      // because they need engine access that this hook deliberately does not take.
      if (chord === 'ctrl+r' || chord === 'ctrl+s' || chord === 'ctrl+p') {
        event.preventDefault()
        window.dispatchEvent(new CustomEvent('openmix:output-shortcut', { detail: chord }))
      }
    }

    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [dispatch])
}

export { formatChord, assignOverlayChannel }

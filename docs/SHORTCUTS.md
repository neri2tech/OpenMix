# Shortcut reference

Default bindings, generated from the same catalogue the running app uses
(`src/engine/shortcuts.ts`), so this cannot drift from the code.

| Key | Action | Group |
| --- | --- | --- |
| `Enter` | Cut — send Preview to Program | Transitions |
| `Space` | Auto transition | Transitions |
| `Shift + T` | Cycle transition type | Transitions |
| `F` | Fade to black | Transitions |
| `1` | Toggle overlay channel 1 | Overlays |
| `2` | Toggle overlay channel 2 | Overlays |
| `3` | Toggle overlay channel 3 | Overlays |
| `4` | Toggle overlay channel 4 | Overlays |
| `5` | Toggle overlay channel 5 | Overlays |
| `6` | Toggle overlay channel 6 | Overlays |
| `7` | Toggle overlay channel 7 | Overlays |
| `8` | Toggle overlay channel 8 | Overlays |
| `9` | Toggle overlay channel 9 | Overlays |
| `0` | Toggle overlay channel 10 | Overlays |
| `Ctrl + R` | Start / stop recording | Output |
| `Ctrl + S` | Start / stop streaming | Output |
| `Ctrl + P` | Save program snapshot | Output |
| `P` | Pause / resume the selected input | Input |
| `Shift + S` | Toggle safe areas | Interface |
| `Ctrl + L` | Toggle padlock | Interface |
| `Shift + /` | Show this reference | Interface |

## Behaviour notes

- Bindings are ignored while typing in an input, textarea or content-editable
  field — otherwise renaming a scene would cut it to air. `Escape` still works
  to leave a field.
- `1`–`4` act on the input currently **on Preview**. If Preview is empty the key
  does nothing rather than guessing.
- `P` pauses the first input on the Preview scene, which is normally the one
  being set up.
- The T-bar is a manual transition. Grabbing it mid-transition takes manual
  control from that point; the engine deliberately stops advancing a manual
  transition on its own timer.
- The same reference is available in-app via `Shift + /`.

## Not yet implemented

vMix's catalogue covers MIDI controllers, activators with light feedback, dynamic
input/value shortcuts and a full shortcut-template system. None of those are
implemented here — see `docs/FEATURE-INVENTORY.md` (section 9) for the exact
scope of what is deferred and why.

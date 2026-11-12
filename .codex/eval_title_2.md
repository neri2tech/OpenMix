# OpenMix Title Designer / Editor — Re-evaluation 2

## Verdict

**REVISION REQUIRED — major severity.** The updated UI is substantially closer to the brief: the dedicated GT designer has a dense toolbar, live canvas, safe-area/grid/checkerboard controls, a visible save state, layer stack, inspector controls, and a thumbnail preset grid. The quick editor also retains a clear switch into Visual Designer mode.

The core acceptance path is not yet reliable enough to PASS because export is not implemented as an export, the unified editor's designer mode does not provide undo/redo, and persisted custom-title JSON is not validated before use.

## Findings

### Major — Export Package does not export a package

`handleExportPackage` only calls `saveCustomGtTitle(...)`, sets the UI state to `saved`, and shows a toast saying it “prepared the HTML5 / .gtzip export” (`src/renderer/src/components/VMixTitleDesignerModal.tsx:578-600`). There is no file dialog, blob/file write, download, `.gtzip` generation, HTML5 output, or exported path. This makes the visible `Export Package (.gtzip / HTML5)` action misleading and fails the save/export requirement.

### Major — Save persistence is profile-local, not project/session persistence

Custom titles are stored only in `localStorage` under `openmix_custom_gt_titles` (`src/renderer/src/media/customTitles.ts:336-381`). The project model has a `customTitleTemplates` field, but this editor does not write it. A project can therefore retain a `titleTemplateId` while the referenced custom layers are missing when opened in another profile or environment. Same-profile reload persistence should work, but portable project persistence is incomplete.

### Major — Undo/redo is missing from the unified editor's Visual Designer mode

`VMixTitleEditorModal` has the quick/designer mode switch and editable designer inspector, but no history state or undo/redo actions. The only undo/redo implementation is in the separate `VMixTitleDesignerModal` (`src/renderer/src/components/VMixTitleDesignerModal.tsx:97,194-216,781-782`). Operators entering Visual Designer from the unified editor therefore cannot undo changes in the mode presented as the main editor workflow.

### Moderate — Undo granularity is poor for canvas dragging in the dedicated designer

The dedicated designer records a history snapshot on every `pointermove` because `handlePointerMove` calls `updateSelectedLayer`, which calls `commitLayers` (`src/renderer/src/components/VMixTitleDesignerModal.tsx:510-535,328-330`). A single drag can consequently require many undo clicks and may leave an intermediate position after one undo. History should be grouped per drag gesture, with one snapshot on pointer-down (or pointer-up) and no per-frame history entries.

### Moderate — Persisted custom-title parse is a cast, not validation

`getCustomGtTitles()` does `JSON.parse(raw) as CustomGtTitle[]` and accepts any non-empty array (`src/renderer/src/media/customTitles.ts:341-354`). It does not validate required fields, layer shape, numeric bounds, or layer type values. Malformed but syntactically valid stored data can reach `customTitleToPreset`/`renderDesignerLayers` and produce broken cards or runtime failures. This is the remaining parse-correctness risk; the current tests do not provide a malformed-storage round trip.

### Moderate — Thumbnail grid is present only in the dedicated designer

The dedicated GT designer does have the required two-column thumbnail grid (`src/renderer/src/components/VMixTitleDesignerModal.tsx:918-936`), with canvas thumbnails and selected-state styling. However, the unified editor's “Switch Template” control is a text-only vertical list (`src/renderer/src/components/VMixTitleEditorModal.tsx:853-914`). Since the brief positions the unified editor as the quick path and asks for templates to be easy to browse, the quick editor remains weaker than the dedicated designer for preset discovery.

## What passes

- Quick Data & Content Editor remains the initial fast path and exposes a clear Visual Designer mode switch.
- Dedicated designer toolbar visibly wires undo/redo, zoom/fit, grid, safe areas, checkerboard/dark canvas, playback, and save-state controls.
- Dedicated designer preset cards render actual canvas thumbnails, show names/categories, and mark the selected preset.
- Save-as-custom writes the complete layer array to local storage and custom presets are mapped back into the preset picker through `customTitleToPreset`.
- Input creation/application dispatches a `titleTemplateId` plus GT data, so the active-input path is wired to the existing state APIs.

## Verification limits

Source inspection was completed. Runtime/UI automation was attempted, but the running Electron windows were not exposed through the available automation/CDP surface in this session. `npm run typecheck` and the focused Vitest command were also blocked by the environment with Node `EPERM` while resolving `C:\Users\NNE-TECH`; no test result is claimed from those commands.

## Recommended revision order

1. Implement a real export artifact flow and report the resulting file/path; do not claim `.gtzip` export from a local-storage write.
2. Add shared undo/redo history to `VMixTitleEditorModal` and group pointer drags into one history transaction.
3. Validate and migrate stored custom-title JSON before exposing it to rendering.
4. Persist custom title definitions with the project or add an explicit portable-library export/import path.
5. Add thumbnails to the unified editor's template switcher and add tests for malformed storage, undo/redo, custom save/reload, and export output.

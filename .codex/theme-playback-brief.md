# Theme, Surface, and Preview Performance Pass

## Scope
OpenMix renderer UI. Update the existing theme system and input-settings preview without changing engine APIs unnecessarily.

## Requirements
1. Settings video preview must be smooth. When an input-settings preview is active, avoid repainting hidden thumbnails and reduce redundant full-program/clean-program work where safe. Keep the settings compositor at a stable native 16:9 canvas, use GPU-friendly rendering, and do not introduce a second video decoder. Preserve transforms/crop/color controls.
2. Dark mode must be neutral near-black/charcoal, not blue-tinted. Light mode must be a complete high-contrast light surface. Existing `themeManager` and `data-theme` attributes are the source of truth; ensure switching updates the document and persists.
3. Add/retain theme color switches in Settings, with primary/accent custom colors and curated schemes working against CSS variables.
4. Remove decorative colored borders from generic cards/banners. Keep only functional state indicators (preview/program, errors, focus, selected controls). Generic cards should use subtle neutral separators or no border.
5. Keep existing OpenMix functionality and avoid broad inline-style rewrites. Prefer CSS tokens and targeted overrides.

## Files to inspect
`src/renderer/src/state/useEngine.ts`, `src/renderer/src/theme/themeManager.ts`, `src/renderer/src/styles/global.css`, `src/renderer/src/components/VMixSettingsModal.tsx`, and relevant input preview components.

## Verification
Run the existing web typecheck if possible. Report any environment limitation.

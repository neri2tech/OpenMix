# OpenMix Premium Title Designer Brief

## Objective
Upgrade the existing Quick Data & Content Editor / GT Title Designer in the live OpenMix Electron/React app so operators can build broadcast titles, lower thirds, Bible overlays, and social cards with a premium, usable workflow. Preserve existing persistence and dispatch behavior; improve hierarchy and make real controls visible and functional.

## Target operator
Church and live-production operators who need to create a title quickly during a live show, then optionally refine it with a more capable visual designer.

## Aesthetic direction
Premium broadcast-control-room UI: deep navy/graphite surfaces, cyan-blue active states, restrained violet accent, high contrast, compact 8px rhythm, small radii (6-8px), thin borders, compact toolbars, strong section labels. Avoid empty panels and giant rounded cards. Keep the existing OpenMix brand language and icon style.

## Required structure
- Keep the existing quick editor as the fast path, with a clear mode switch to Visual Designer.
- Add a dense designer toolbar with undo/redo, zoom, fit, checkerboard/background, safe-area/grid toggles, preview/play state, and a visible save state.
- Organize controls into Content, Typography, Layout, Appearance, Animation, and Data/Template areas. Use tabs or segmented controls if that matches existing component conventions.
- Make title/lower-third templates easy to browse in a grid with compact thumbnails and clear names; selected template must be obvious.
- Provide practical typography controls (font family, weight, size, alignment, line height/letter spacing), color/opacity, stroke/shadow, spacing, position/scale, crop/transform where supported by current model.
- Keep a live preview prominent, with checkerboard transparency and safe guides; show a small context label such as Preview Canvas.
- Keep existing save/custom-title/open-designer actions working and visually prioritize the primary action.
- Do not add external dependencies or network assets. Use existing icons/components and local CSS.

## Constraints
- Work only in the title designer/editor component files and their related styles. Do not touch transition logic.
- Use the app's existing state/dispatch APIs; if a control cannot be persisted without a schema change, make it a clearly wired local preview control and note it.
- Avoid broad rewrites of renderer architecture.

## Expected output
Edit the existing source files in place. Report changed paths and any verification limitations. The evaluator will inspect the resulting application UI and code quality.

# Monitor cleanup implementation brief

OpenMix Electron/React app. Improve the monitor UI shown in `src/renderer/src/components/VMixMonitors.tsx` and related CSS.

Objective: make Preview/Program monitors compact and production-console-like. Keep blue Preview and red Program differentiation, reduce border radii, make transport sliders thin, and keep tools concise. Fix PIP/multiview so it shows actual live monitor/input imagery rather than blank placeholder tiles. Preserve existing dispatch behavior.

Important constraints:
- Work in the existing app and styling conventions.
- Do not remove functional controls; reduce duplication and visual noise.
- Use existing `Engine`/canvas or media sources where possible for live thumbnails.
- Keep changes limited to monitor/multiview UI and related CSS.

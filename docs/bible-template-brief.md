# Bible template browser implementation brief

In the existing OpenMix React/Electron app, improve the Bible / Scripture category in `VMixAddInputDialog.tsx`.

The user wants a clean grid of visual Bible template thumbnails. Templates must include full-screen, lower-third, and split-screen examples inspired by the uploaded reference image. Clicking a thumbnail selects it and exposes customization controls with a live preview. Split-screen setup should allow choosing a current input/camera/media item and editing its crop/position/scale in the setup preview. Keep the existing Bible fields, five background presets, custom background image support, typography, and persisted scripture source fields. Add an explicit background image size hint/validation (fast preview; reject or warn above 8 MB).

Scope: edit VMixAddInputDialog.tsx only, using existing helpers and state. Do not rewrite renderer or shared types. Keep the UI compact and premium; use inline styles/classes already in the app. Report changed files.

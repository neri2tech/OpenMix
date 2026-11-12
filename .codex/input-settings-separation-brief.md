# Input Settings Separation

Update `src/renderer/src/components/VMixInputSettingsModal.tsx` so the sidebar and content are source-aware.

## Behavior
- Audio-only inputs (`kind === 'audio'` or source audio file/device) must show only audio-focused settings: General/source, Audio & DSP, triggers/actions, advanced routing/device options. Hide Position & Transform, Crop, Colour Adjust, Colour Key, Colour Correction, Multi View, PTZ, NDI, Playlist, Bible, and Title unless genuinely supported by that input.
- Title/text inputs (`kind === 'title'` or source.title/gtData) should prioritize General, Title Text & Data, typography/color controls, Audio & DSP, triggers, and Advanced. Hide crop/transform and video-only tabs unless the input also has a real visual media source.
- Bible/Song inputs should prioritize Bible/Song, template/text/color settings, optional Position only for the layout, Audio, triggers, Advanced.
- Visual media (video, image, camera, NDI, web browser, slideshow, virtual set) can retain General, Position & Transform, Crop, Colour Adjust, Colour Key, Colour Correction, Multi View and relevant source-specific tabs.
- Camera/video/audio devices must not accidentally inherit tabs from unrelated categories.

## UI
- Add a compact “Settings profile” label near the input header showing Audio, Text/Graphics, Scripture, or Visual Media.
- Group sidebar tabs into Source, Appearance, Behavior, and Output sections with small section labels; do not display irrelevant tabs.
- Preserve existing tab actions and dispatch behavior. Default active tab must be valid for the profile.
- Keep existing 16:9 preview guide and premium OpenMix styling. No new dependencies, no backend changes.

## Scope
Only edit the input settings modal and related global styles if needed. Report files changed and verification limitations.

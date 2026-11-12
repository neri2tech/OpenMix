# Audio mixer implementation brief

Use the uploaded reference screenshots as direction: a compact vMix-style mixer with clear channel strips, master output, mute, solo, bus, and a simple settings entry point. Keep advanced settings behind a clean per-channel settings view. Add a visible Plugins section with a safe built-in Voice Clean/noise-gate option and a way to add a user plugin slot without executing arbitrary code.

Scope for the implementation agent: `VMixAudioMixerDock.tsx` and `Shell.tsx` wiring only. Keep the existing reducer/state contracts unless a small prop addition is needed. Make the strip settings cog open the selected input's settings, not solo or mute. Use compact controls and modern icons.

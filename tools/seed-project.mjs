#!/usr/bin/env node
/**
 * Seed the stored project with a media file input on Program.
 *
 * Run with the app stopped, so its autosave cannot overwrite the seeded file.
 * Used by the audio path proof.
 *
 * Usage: node tools/seed-project.mjs <mediaFile> <projectFile> [--clear]
 */

import { readFile, writeFile } from 'node:fs/promises'

const mediaFile = process.argv[2]
const projectFile = process.argv[3]
const clear = process.argv.includes('--clear')
if (!mediaFile || !projectFile) {
  console.error('usage: node tools/seed-project.mjs <mediaFile> <projectFile> [--clear]')
  process.exit(1)
}

const project = JSON.parse(await readFile(projectFile, 'utf8'))
const sceneA = project.scenes[0].id
const sceneB = (project.scenes[1] ?? project.scenes[0]).id

const INPUT_ID = 'in_audioproof'

const input = {
  id: INPUT_ID,
  kind: 'file',
  name: 'Tone Video',
  source: { filePath: mediaFile },
  createdAt: Date.now(),
  loop: true,
  paused: false
}

const layer = {
  id: 'ly_audioproof',
  inputId: INPUT_ID,
  rect: { x: 0, y: 0, width: 1, height: 1 },
  opacity: 1,
  crop: { top: 0, right: 0, bottom: 0, left: 0 },
  blend: 'normal',
  chromaKey: {
    enabled: false,
    keyColour: '#00b140',
    tolerance: 0.18,
    softness: 0.08,
    spill: 0.35
  },
  adjust: { brightness: 1, contrast: 1, saturation: 1, hue: 0 },
  visible: true
}

const nextProject = {
  ...project,
  inputs: clear
    ? project.inputs.filter((i) => i.id !== INPUT_ID)
    : [...project.inputs.filter((i) => i.id !== INPUT_ID), input],
  scenes: clear
    ? project.scenes.map((s) => ({ ...s, layers: s.layers.filter((l) => l.inputId !== INPUT_ID) }))
    : [
        { ...project.scenes[0], layers: [layer] },
        ...project.scenes.slice(1)
      ],
  switcher: {
    ...project.switcher,
    programSceneId: sceneA,
    previewSceneId: sceneB,
    transition: null
  },
  audio: {
    ...project.audio,
    channels: clear
      ? project.audio.channels.filter((c) => c.inputId !== INPUT_ID)
      : [
          ...project.audio.channels.filter((c) => c.inputId !== INPUT_ID),
          { inputId: INPUT_ID, gain: 1, muted: false, solo: false, bus: 'M', delayMs: 0 }
        ],
    masterGain: 1,
    masterMuted: false
  },
  safeAreas: false
}

await writeFile(projectFile, JSON.stringify(nextProject, null, 2), 'utf8')
console.log(
  clear
    ? `cleared ${INPUT_ID} from ${projectFile}`
    : `seeded ${INPUT_ID} (${mediaFile}) onto program scene ${sceneA} in ${projectFile}`
)

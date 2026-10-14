"""Reset the stored OpenMix project to an empty, clean state.

Used after manual/automated testing so the app does not start with leftover test
inputs pointing at deleted files.
"""
import json
import os
import sys

app_data = os.environ.get("APPDATA") or os.path.expanduser("~/AppData/Roaming")
project_path = os.path.join(app_data, "openmix", "project.json")

if not os.path.exists(project_path):
    print(f"no project file at {project_path}")
    sys.exit(0)

with open(project_path, encoding="utf-8") as handle:
    project = json.load(handle)

scenes = project.get("scenes", [])[:2]
while len(scenes) < 2:
    scenes.append({"id": f"sc_recovery_{len(scenes) + 1}", "name": f"Scene {len(scenes) + 1}", "layers": []})

for scene in scenes:
    scene["layers"] = []

project["inputs"] = []
project["scenes"] = scenes
project["audio"] = {"channels": [], "masterGain": 1, "masterMuted": False}
project["switcher"] = {
    "programSceneId": scenes[0]["id"],
    "previewSceneId": scenes[1]["id"],
    "transition": None,
    "ftb": False,
    "ftbLevel": 1,
}
project["overlays"] = [
    {
        "channel": channel,
        "inputId": None,
        "rect": {"x": 0.72, "y": 0.72, "width": 0.26, "height": 0.26},
        "opacity": 1,
    }
    for channel in (1, 2, 3, 4)
]
project["safeAreas"] = False
project["locked"] = False

with open(project_path, "w", encoding="utf-8") as handle:
    json.dump(project, handle, indent=2)

layers = sum(len(scene["layers"]) for scene in scenes)
print(f"reset {project_path}: {len(project['inputs'])} inputs, {len(scenes)} scenes, {layers} layers")

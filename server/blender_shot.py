# Runs inside Blender. Rebuilds one Setter Stage shot from a .glb and a small .json beside it, then
# renders it, or leaves it open when Blender was started with its window.
import json
import math
import os
import sys

import bpy
from mathutils import Vector


def main():
    with open(sys.argv[sys.argv.index("--") + 1], encoding="utf-8") as f:
        job = json.load(f)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.fps = job["fps"]  # before the import: it turns seconds into frames
    bpy.ops.import_scene.gltf(filepath=job["glb"])

    cam = next(o for o in bpy.data.objects if o.type == "CAMERA")
    scene.camera = cam
    starts = [a.frame_range[0] for a in bpy.data.actions]
    first = int(math.floor(min(starts))) if starts else 1
    scene.frame_start = first
    scene.frame_end = first + job["frames"] - 1
    cam.data.sensor_fit = "VERTICAL"
    cam.data.sensor_height = 24.0
    lens = job["lens"]
    for i, mm in enumerate(lens):
        cam.data.lens = mm
        if len(set(lens)) > 1:
            cam.data.keyframe_insert("lens", frame=first + i)

    # Setter Stage has Y up, Blender has Z up
    x, y, z = job["light"]["dir"]
    sun = bpy.data.objects.new("Main light", bpy.data.lights.new("Main light", "SUN"))
    scene.collection.objects.link(sun)
    sun.rotation_euler = Vector((x, -z, y)).to_track_quat("Z", "Y").to_euler()
    sun.location = Vector((x, -z, y)) * 6
    sun.data.energy = job["light"]["energy"]
    sun.data.angle = math.radians(job["light"]["size"])
    sun.data.color = job["light"]["color"]
    world = bpy.data.worlds.new("World")
    scene.world = world
    world.use_nodes = True
    bg = next((n for n in world.node_tree.nodes if n.type == "BACKGROUND"), None)
    if bg:
        bg.inputs[0].default_value = (*job["light"].get("ambient", (0.72, 0.74, 0.77)), 1.0)
        bg.inputs[1].default_value = job["light"]["fill"]
        if job["light"].get("sky"):  # the camera sees the colour of the sky, the set gets its light
            nodes, links = world.node_tree.nodes, world.node_tree.links
            seen, mix, path = (nodes.new("ShaderNode" + n) for n in ("Background", "MixShader", "LightPath"))
            seen.inputs[0].default_value = (*job["light"]["sky"], 1.0)
            out = next(n for n in nodes if n.type == "OUTPUT_WORLD")
            links.new(path.outputs["Is Camera Ray"], mix.inputs[0])
            links.new(bg.outputs[0], mix.inputs[1])
            links.new(seen.outputs[0], mix.inputs[2])
            links.new(mix.outputs[0], out.inputs["Surface"])
    for i, lamp in enumerate(job["light"].get("lamps") or []):
        x, y, z = lamp["at"]
        o = bpy.data.objects.new(f"Lamp {i + 1}", bpy.data.lights.new(f"Lamp {i + 1}", "POINT"))
        scene.collection.objects.link(o)
        o.location = (x, -z, y)
        o.data.energy = lamp["power"] * 39.5  # candela to Blender's watts: 4 * pi * pi
        o.data.color = lamp["color"]
        o.data.shadow_soft_size = 0.1

    r = scene.render
    r.resolution_x, r.resolution_y, r.resolution_percentage = job["width"], job["height"], 100
    for engine in ("BLENDER_EEVEE_NEXT", "BLENDER_EEVEE", "CYCLES"):  # the name changed between versions
        try:
            r.engine = engine
            break
        except TypeError:
            continue
    if r.engine == "CYCLES":
        scene.cycles.samples = 64
    scene.view_settings.view_transform = "Standard"
    r.image_settings.file_format = "PNG"
    r.image_settings.color_mode = "RGB"
    r.filepath = os.path.join(job["out"], "frame_")
    scene.frame_set(first)
    if job.get("blend"):
        bpy.ops.wm.save_as_mainfile(filepath=job["blend"])
    if bpy.app.background:
        if job["frames"] > 1:
            bpy.ops.render.render(animation=True)
        else:
            r.filepath = os.path.join(job["out"], "frame_0001.png")
            bpy.ops.render.render(write_still=True)


main()

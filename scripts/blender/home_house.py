"""Editable master for the private Home threshold.

Blender is Z-up. The door is on -Y so the glTF Y-up export faces +Z,
which is the yard approach in the runtime. Origin is the ground point
under the house center. Meters. Original house, not a surveyed building.

  /Applications/Blender.app/Contents/MacOS/Blender --background --python scripts/blender/home_house.py
"""
import bpy
from math import radians
from pathlib import Path

OUT = Path(__file__).resolve().parents[2] / "apps/mlv-web/public/world/home-house.glb"
OUT.parent.mkdir(parents=True, exist_ok=True)

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.context.scene.unit_settings.system = "METRIC"


def material(name, color, roughness=0.72):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*color, 1)
    bsdf.inputs["Roughness"].default_value = roughness
    return mat


def add_box(name, center, size, mat):
    bpy.ops.mesh.primitive_cube_add(size=1, location=center)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = tuple(axis / 2 for axis in size)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    obj.data.materials.append(mat)
    return obj


SIDING = material("siding", (0.84, 0.77, 0.66))
TRIM = material("trim", (0.36, 0.25, 0.20))
ROOF = material("roof", (0.42, 0.25, 0.14), 0.6)
DOOR = material("door", (0.42, 0.18, 0.10))
GLASS = material("glass", (0.62, 0.84, 0.82), 0.15)
PORCH = material("porch", (0.54, 0.35, 0.20))

# Footprint 4.4 (X) by 2.3 (Y). Front / door is -Y. Height is Z.
add_box("floor", (0, 0, 0.04), (4.5, 2.45, 0.08), TRIM)
add_box("back-wall", (0, 1.12, 1.28), (4.4, 0.12, 2.5), SIDING)
add_box("side-l", (-2.14, 0, 1.28), (0.12, 2.2, 2.5), SIDING)
add_box("side-r", (2.14, 0, 1.28), (0.12, 2.2, 2.5), SIDING)
add_box("front-left", (-1.85, -1.12, 1.28), (0.7, 0.12, 2.5), SIDING)
add_box("front-right", (1.85, -1.12, 1.28), (0.7, 0.12, 2.5), SIDING)
add_box("front-mid-l", (-0.7, -1.12, 1.28), (0.35, 0.12, 2.5), SIDING)
add_box("front-mid-r", (0.7, -1.12, 1.28), (0.35, 0.12, 2.5), SIDING)
add_box("front-header", (0, -1.12, 2.25), (1.05, 0.12, 0.55), SIDING)
add_box("door", (0, -1.16, 1.02), (0.86, 0.06, 1.95), DOOR)
add_box("window-l-frame", (-1.35, -1.16, 1.55), (0.78, 0.05, 0.82), TRIM)
add_box("window-l-glass", (-1.35, -1.18, 1.55), (0.58, 0.03, 0.62), GLASS)
add_box("window-r-frame", (1.35, -1.16, 1.55), (0.78, 0.05, 0.82), TRIM)
add_box("window-r-glass", (1.35, -1.18, 1.55), (0.58, 0.03, 0.62), GLASS)
add_box("sill", (0, -1.35, 0.16), (2.3, 0.4, 0.1), SIDING)
add_box("porch-deck", (0, -1.55, 0.08), (3.3, 1.15, 0.1), PORCH)
add_box("porch-roof", (0, -1.5, 2.35), (3.3, 1.2, 0.1), PORCH)
add_box("post-l", (-1.4, -1.93, 1.2), (0.14, 0.14, 2.25), TRIM)
add_box("post-r", (1.4, -1.93, 1.2), (0.14, 0.14, 2.25), TRIM)

bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 0.45, 3.15))
back = bpy.context.active_object
back.name = "roof-back"
back.scale = (2.35, 1.15, 0.08)
back.rotation_euler[0] = radians(32)
bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
back.data.materials.append(ROOF)

bpy.ops.mesh.primitive_cube_add(size=1, location=(0, -0.45, 3.15))
front = bpy.context.active_object
front.name = "roof-front"
front.scale = (2.35, 1.15, 0.08)
front.rotation_euler[0] = radians(-32)
bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
front.data.materials.append(ROOF)

bpy.ops.object.select_all(action="SELECT")
bpy.ops.object.join()
bpy.context.active_object.name = "home-house"

bpy.ops.export_scene.gltf(
    filepath=str(OUT),
    export_format="GLB",
    use_selection=False,
    export_apply=True,
    export_yup=True,
)
print(f"WROTE {OUT} bytes={OUT.stat().st_size}")

# Builds the life-size desk model for phone AR: desk.glb (Android) and desk.usdz (iPhone).
# Blender --background --factory-startup --python build_ar.py -- <folder of exported STLs>
import bpy, glob, math, os, sys
import numpy as np
from mathutils import Matrix

SRC = sys.argv[sys.argv.index("--") + 1]
HERE = os.path.dirname(os.path.abspath(__file__))
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.fps = 24
scene.frame_start, scene.frame_end = 1, 289            # 12 seconds, ending where it began


def mat(name, rgb, rough, metal=0.0, glow=0.0, image=None):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    col = (*[(c / 255) ** 2.2 for c in rgb], 1)
    b.inputs["Base Color"].default_value = col
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal
    if glow:
        b.inputs["Emission Color"].default_value = col
        b.inputs["Emission Strength"].default_value = glow
    if image:
        t = m.node_tree.nodes.new("ShaderNodeTexImage")
        t.image = image
        m.node_tree.links.new(t.outputs["Color"], b.inputs["Base Color"])
    return m


def cell_picture():
    w, h = 256, 512
    px = np.empty((h, w, 4), np.float32)
    px[:] = (.035, .085, .24, 1)
    px[:, :, :3] *= np.linspace(.85, 1.2, h)[:, None, None]
    silver = (.68, .72, .78, 1)
    for k in range(1, 12):
        px[round(k * h / 12) - 1:round(k * h / 12) + 1] = silver
    for x in (.26, .74):
        px[:, round(x * w) - 3:round(x * w) + 3] = silver
    px[:4] = px[-4:] = silver
    px[:, :4] = px[:, -4:] = silver
    im = bpy.data.images.new("cell", w, h)
    im.pixels = px.ravel()
    im.filepath_raw = os.path.join(bpy.app.tempdir, "cell.png")
    im.file_format = "PNG"
    im.save()
    im.pack()
    return im


WHITE = mat("white print", (232, 234, 238), .55)
DARK = mat("dark print", (42, 46, 54), .5)
ORANGE = mat("orange print", (240, 100, 26), .5)
CELL = mat("solar cell", (20, 40, 110), .18, .1, image=cell_picture())
LED = mat("led ring", (90, 225, 255), .4, glow=1)
GLASS = mat("lens", (6, 8, 12), .05)


def material(name):
    if name == "Eye glow ring": return LED
    if name.startswith("Solar"): return CELL
    if name.startswith(("Wing hub", "Fin B")): return ORANGE
    if name.startswith(("Front", "Back", "Inner", "Outer", "Stand arm")): return DARK
    return WHITE


# CAD: X along the wings, Y up, Z out of the eye, in mm. Blender: Z up, facing -Y, in metres, base at height 0.
PLACE = Matrix.Translation((0, 0, .122)) @ Matrix.Rotation(math.pi / 2, 4, "X") @ Matrix.Scale(.001, 4)
axle = bpy.data.objects.new("wings", None)
scene.collection.objects.link(axle)
axle.location = PLACE @ Matrix.Translation((0, 0, 40)).to_translation()

groups = {}
for path in sorted(glob.glob(os.path.join(SRC, "*.stl"))):
    name = os.path.basename(path)[:-4].split(" - ")[-1]
    bpy.ops.wm.stl_import(filepath=path)
    o = bpy.context.selected_objects[0]
    m = material(name)
    if m is CELL:
        v = np.array([p.co[:2] for p in o.data.vertices])
        lo, size = v.min(0), np.ptp(v, axis=0)
        uv = o.data.uv_layers.new(name="UVMap")
        for l in o.data.loops:
            uv.data[l.index].uv = (v[l.vertex_index] - lo) / size
    o.data.transform(PLACE)
    o.data.materials.clear()
    o.data.materials.append(m)
    groups.setdefault((m.name, name.startswith(("Wing", "Inner", "Outer", "Solar"))), []).append(o)
bpy.ops.mesh.primitive_uv_sphere_add(radius=5.4, segments=32, ring_count=16)
lens = bpy.context.object
lens.data.transform(PLACE @ Matrix.Translation((0, 0, 90.2)))
lens.data.materials.append(GLASS)
groups["lens", False] = [lens]

# one mesh per material, for the still parts and the wings
for (name, moves), parts in groups.items():
    bpy.ops.object.select_all(action="DESELECT")
    for o in parts: o.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    if len(parts) > 1: bpy.ops.object.join()
    o = bpy.context.object
    o.name = o.data.name = name + (" wings" if moves else "")
    bpy.ops.object.shade_smooth_by_angle(angle=math.radians(30))
    if moves:
        o.data.transform(Matrix.Translation(-axle.location))
        o.parent = axle

# the wings slowly follow a light, up and back
for frame, up in ((1, 30), (97, 65), (193, -10), (289, 30)):
    axle.rotation_euler.x = math.radians(-up)
    axle.keyframe_insert("rotation_euler", frame=frame)

scene.frame_set(1)
bpy.context.view_layer.update()
pts = np.array([o.matrix_world @ v.co for o in scene.objects if o.type == "MESH" for v in o.data.vertices])
print("SIZE mm", (np.ptp(pts, axis=0) * 1000).round(1), "lowest", (pts[:, 2].min() * 1000).round(2),
      "triangles", sum(len(p.vertices) - 2 for o in scene.objects if o.type == "MESH" for p in o.data.polygons))
bpy.ops.export_scene.gltf(filepath=os.path.join(HERE, "desk.glb"), export_format="GLB", export_yup=True, export_animations=True,
                          export_animation_mode="ACTIVE_ACTIONS")
bpy.ops.wm.usd_export(filepath=os.path.join(HERE, "desk.usdz"), export_animation=True, export_materials=True, generate_preview_surface=True,
                      convert_orientation=True, export_global_forward_selection="NEGATIVE_Z", export_global_up_selection="Y",
                      export_textures_mode="NEW", root_prim_path="/satellite")

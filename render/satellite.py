# Renders the real CAD parts.  Blender --background --python satellite.py -- <exported STL folder> [space] [desk] [--draft]
import bpy, glob, math, os, sys
from mathutils import Matrix, Vector
args = sys.argv[sys.argv.index("--") + 1:]
sys.argv = ["x", "--"] + [a for a in args if a == "--draft"] + ["none"]
src = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "concepts.py")).read()
exec(src[:src.index("for name in NAMES:")])          # materials, space scene and renderer
SRC, SHOTS = args[0], [a for a in args[1:] if not a.startswith("--")] or ["space", "desk"]


def load(stand, track):
    look = {"Body": WHITE, "Front": DARK, "Back": DARK, "Eye": WHITE, "Wing": ORANGE, "Inner": DARK, "Outer": DARK,
            "Solar": CELL, "Fin": WHITE, "Sensor": WHITE, "Stand": DARK}
    turn = R(rad(90), 4, "X") @ Matrix.Scale(0.01, 4)    # eye toward the camera, 1 unit = 100 mm
    for f in glob.glob(os.path.join(SRC, "*.stl")):
        name = os.path.basename(f).split(" - ")[1][:-4]
        if name.startswith("Stand") and not stand:
            continue
        bpy.ops.wm.stl_import(filepath=f)
        o = bpy.context.selected_objects[0]
        M = turn
        if name.split()[0] in ("Wing", "Inner", "Outer", "Solar"):
            M = turn @ T((0, 0, 40)) @ R(rad(track), 4, "X") @ T((0, 0, -40))
        m = look[name.split()[0]]
        if name == "Eye glow ring": m = LED
        if name.startswith("Fin B"): m = ORANGE
        if name.startswith("Wing arm"): m = WHITE
        if name == "Stand base": m = WHITE
        o.data.materials.clear(); finish(o, M @ o.matrix_world, m, 0)
        if name.startswith("Solar"):                      # grid lines on each cell
            lo = [min(v.co[i] for v in o.data.vertices) for i in range(3)]
            hi = [max(v.co[i] for v in o.data.vertices) for i in range(3)]
            mid = [(a + b) / 2 for a, b in zip(lo, hi)]
            for k in range(1, 12):
                box(M, (37, .25, .1), (mid[0], lo[1] + k * 68 / 12, hi[2]), GRID, 0)
            for k in (-9, 9):
                box(M, (.8, 68, .12), (mid[0] + k, mid[1], hi[2]), GRID, 0)
    # the camera's lens in the middle of the eye
    cyl(turn, 4.2, 2, (0, 0, 94.6), GLASS, bevel=0)


for shot in SHOTS:
    reset(); LED.node_tree.nodes["Principled BSDF"].inputs["Emission Strength"].default_value = 5
    if shot == "space":
        load(False, -20)
        space(dict(target=(0, -.4, -.05), cam=(3.6, -8.2, 2.6), lens=44, tilt=(8, -10, 0)))
    else:
        load(True, -35)
        space(dict(target=(0, -.4, -.15), cam=(3.4, -8.4, 2.5), lens=44, tilt=(0, 0, 0)))
        bpy.data.objects.remove(bpy.data.objects["earth"])
        desk = mat("desk", (58, 62, 72), 0.35)
        bpy.ops.mesh.primitive_plane_add(size=60, location=(0, 0, -1.221)); bpy.context.object.data.materials.append(desk)
        w = bpy.context.scene.world.node_tree
        for l in list(w.links):
            if l.to_node.name == "Background": w.links.remove(l)
        w.nodes["Background"].inputs["Color"].default_value = (.02, .025, .035, 1)
    render("../satellite-" + shot)

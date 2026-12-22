# Three concept looks for the satellite.
# Blender --background --python concepts.py -- [flower|cube|hex ...] [--draft]
# Units: 1 Blender unit = 100 mm.  Z = up along the body, the camera end is +Z.
import bpy, math, os, sys
from mathutils import Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
DRAFT = "--draft" in argv
NAMES = [a for a in argv if not a.startswith("--")] or ["flower", "cube", "hex"]
R, T = Matrix.Rotation, Matrix.Translation
rad = math.radians


def mat(name, rgb, rough=0.4, metal=0.0, coat=0.0, glow=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    lin = (*[(c / 255) ** 2.2 for c in rgb], 1)
    b.inputs["Base Color"].default_value = lin
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal
    b.inputs["Coat Weight"].default_value = coat
    if glow:
        b.inputs["Emission Color"].default_value = lin
        b.inputs["Emission Strength"].default_value = glow
    return m


def foil():
    m = mat("gold foil", (232, 168, 62), 0.24, 1.0)
    n, l = m.node_tree.nodes, m.node_tree.links
    v = n.new("ShaderNodeTexVoronoi"); v.inputs["Scale"].default_value = 9
    c = n.new("ShaderNodeTexCoord")
    b = n.new("ShaderNodeBump"); b.inputs["Strength"].default_value = 0.35
    b.inputs["Distance"].default_value = 0.04
    l.new(c.outputs["Object"], v.inputs["Vector"])
    l.new(v.outputs["Distance"], b.inputs["Height"])
    l.new(b.outputs["Normal"], n["Principled BSDF"].inputs["Normal"])
    return m


def ramp(nodes, stops):
    r = nodes.new("ShaderNodeValToRGB")
    while len(r.color_ramp.elements) < len(stops):
        r.color_ramp.elements.new(0.5)
    for e, (p, c) in zip(r.color_ramp.elements, stops):
        e.position = p; e.color = (*c, 1)
    return r


AREAS = []        # (cm2, direction) of every cell


def reset():
    AREAS.clear()
    global WHITE, DARK, CELL, GRID, GOLD, STEEL, GLASS, PCB, ORANGE, LED
    bpy.ops.wm.read_factory_settings(use_empty=True)
    WHITE = mat("white print", (226, 229, 233), 0.42)
    DARK = mat("graphite print", (46, 50, 58), 0.45)
    CELL = mat("solar cell", (14, 34, 104), 0.16, 0.35, 1.0)
    GRID = mat("silver lines", (190, 200, 215), 0.3, 1.0)
    GOLD = foil()
    STEEL = mat("steel", (200, 204, 210), 0.25, 1.0)
    GLASS = mat("lens", (10, 8, 30), 0.03, 0.2, 1.0)
    PCB = mat("circuit board", (18, 92, 62), 0.4)
    ORANGE = mat("orange print", (244, 104, 30), 0.4)
    LED = mat("status light", (60, 220, 255), 0.4, glow=9)


def finish(o, M, material, bevel):
    o.matrix_world = M
    o.data.materials.append(material)
    if bevel:
        b = o.modifiers.new("bevel", "BEVEL")
        b.width = bevel; b.segments = 3; b.limit_method = "ANGLE"
    return o


def box(M, size, at, material, bevel=0.012):
    bpy.ops.mesh.primitive_cube_add(size=1)
    o = bpy.context.object
    o.data.transform(Matrix.Diagonal((*size, 1)))
    return finish(o, M @ T(at), material, bevel)


def cyl(M, r, h, at, material, axis="Z", r2=None, bevel=0.01, n=64):
    bpy.ops.mesh.primitive_cone_add(radius1=r, radius2=r if r2 is None else r2, depth=h, vertices=n)
    o = bpy.context.object
    turn = {"Z": Matrix(), "X": R(rad(90), 4, "Y"), "Y": R(rad(-90), 4, "X")}[axis]
    finish(o, M @ T(at) @ turn, material, bevel)
    for p in o.data.polygons:
        p.use_smooth = len(p.vertices) == 4
    return o


def beam(M, a, b, w, d, material):
    """A flat bar from a to b in the local XZ plane, d deep in Y."""
    a, b = Vector(a), Vector(b)
    v = b - a
    return box(M @ T((a + b) / 2) @ R(math.atan2(v.x, v.z), 4, "Y"), (w, d, v.length), (0, 0, 0), material, 0.006)


def truss(M, w, z0, z1, bays, material):
    """Printed side frame: border and X bracing, in the local XZ plane, outside toward -Y."""
    t = 0.07
    h = (z1 - z0) / bays
    for s in (-1, 1):
        box(M, (t, 0.05, z1 - z0), (s * (w - t) / 2, 0, (z0 + z1) / 2), material)
    for i in range(bays + 1):
        box(M, (w, 0.05, t), (0, 0, z0 + i * h), material)
    for i in range(bays):
        lo, hi, x = z0 + i * h, z0 + (i + 1) * h, w / 2 - t / 2
        beam(M, (-x, 0, lo), (x, 0, hi), 0.045, 0.04, material)
        beam(M, (x, 0, lo), (-x, 0, hi), 0.045, 0.04, material)


def panel(M, w, l, cols, rows, frame, taper=0.0):
    """Solar wing starting at the hinge (local origin), going +Y, cells facing +Z."""
    if taper:
        import bmesh
        me = bpy.data.meshes.new("petal"); bm = bmesh.new()
        pts = [(-w / 2, 0.05), (w / 2, 0.05), (w / 2 + taper, l * .72), (w / 2 - .1, l), (-w / 2 + .1, l), (-w / 2 - taper, l * .72)]
        f = bm.faces.new([bm.verts.new((x, y, -0.02)) for x, y in pts])
        up = bmesh.ops.extrude_face_region(bm, geom=[f])
        bmesh.ops.translate(bm, vec=(0, 0, 0.04), verts=[v for v in up["geom"] if isinstance(v, bmesh.types.BMVert)])
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        bm.to_mesh(me); bm.free()
        o = bpy.data.objects.new("petal", me); bpy.context.collection.objects.link(o)
        finish(o, M, frame, 0.01)
    else:
        box(M, (w, l - 0.05, 0.04), (0, l / 2 + 0.025, 0), frame)
    m, g = 0.045, 0.022
    ch = (l - 0.05 - 2 * m - (rows - 1) * g) / rows
    for r in range(rows):
        y = 0.05 + m + ch / 2 + r * (ch + g)
        ww = w - 2 * m
        if taper:
            edge = lambda q: w / 2 + taper * q / (l * .72) if q < l * .72 else w / 2 + taper - (taper + .1) * (q - l * .72) / (l * .28)
            ww = 2 * (min(edge(y - ch / 2), edge(y + ch / 2)) - m)
        cw = (ww - (cols - 1) * g) / cols
        for c in range(cols):
            x = -ww / 2 + cw / 2 + c * (cw + g)
            box(M, (cw, ch, 0.012), (x, y, 0.026), CELL, 0.004)
            AREAS.append((cw * ch * 100, (M.to_3x3() @ Vector((0, 0, 1))).normalized()))
            for k in (-0.25, 0.25):
                box(M, (0.006, ch, 0.003), (x + k * cw, y, 0.0335), GRID, 0)
            for k in range(1, 6):
                box(M, (cw, 0.0022, 0.002), (x, y - ch / 2 + k * ch / 6, 0.033), GRID, 0)
    for s in (-1, 1):
        cyl(M, 0.035, 0.16, (s * w * 0.32, 0.01, 0), STEEL, "X")


def lens(M, r, h=0.3):
    """Camera barrel looking along +Z."""
    cyl(M, r * 1.18, 0.07, (0, 0, 0.035), DARK)
    cyl(M, r, h, (0, 0, h / 2), DARK)
    cyl(M, r * 1.07, 0.06, (0, 0, h - 0.07), ORANGE)
    cyl(M, r * 0.9, 0.02, (0, 0, h + 0.004), STEEL)
    bpy.ops.mesh.primitive_uv_sphere_add(radius=1, segments=64, ring_count=32)
    o = bpy.context.object
    o.data.transform(Matrix.Diagonal((r * 0.8, r * 0.8, r * 0.28, 1)))
    finish(o, M @ T((0, 0, h)), GLASS, 0)
    for p in o.data.polygons:
        p.use_smooth = True


def whip(M, l):
    """Spring-tape antenna along local +Z."""
    cyl(M, 0.03, 0.1, (0, 0, 0.05), STEEL)
    box(M, (0.045, 0.01, l), (0, 0, l / 2), GRID, 0.003)
    cyl(M, 0.018, 0.04, (0, 0, l), ORANGE)


def boom(M, l):
    """Science sensor on a mast along local +Z."""
    cyl(M, 0.045, 0.1, (0, 0, 0.05), DARK)
    cyl(M, 0.016, l, (0, 0, l / 2), STEEL)
    cyl(M, 0.07, 0.2, (0, 0, l + 0.08), WHITE)
    cyl(M, 0.073, 0.03, (0, 0, l + 0.08), ORANGE)


def dish(M, r):
    """Relay dish opening toward local +Z."""
    bpy.ops.mesh.primitive_uv_sphere_add(radius=1, segments=96, ring_count=64)
    o = bpy.context.object
    import bmesh
    bm = bmesh.new(); bm.from_mesh(o.data)
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.co.z > -0.72], context="VERTS")
    bm.to_mesh(o.data); bm.free()
    k = r / 0.69
    o.data.transform(Matrix.Diagonal((k, k, k, 1)) @ T((0, 0, 1)))
    for p in o.data.polygons:
        p.use_smooth = True
    s = o.modifiers.new("s", "SOLIDIFY"); s.thickness = 0.02
    finish(o, M @ T((0, 0, 0.08)), WHITE, 0)
    cyl(M, 0.05, 0.14, (0, 0, 0.05), DARK)
    cyl(M, 0.02, r * 0.75, (0, 0, 0.08 + r * 0.38), STEEL)
    cyl(M, 0.06, 0.05, (0, 0, 0.08 + r * 0.75), ORANGE)


def side(i, n, r):
    """Frame on side i of an n-sided body: local -Y points outward."""
    return R(2 * math.pi * i / n, 4, "Z") @ T((0, -r, 0))


def innards(w, z0, z1):
    box(Matrix(), (w, w, z1 - z0), (0, 0, (z0 + z1) / 2), GOLD, 0.02)


def flower():
    H = 3.4
    for x in (-1, 1):
        for y in (-1, 1):
            box(Matrix(), (0.1, 0.1, H), (x * .45, y * .45, H / 2), WHITE, 0.015)
    innards(0.86, 0.08, H - 0.1)
    for i in range(4):
        S = side(i, 4, 0.475)
        truss(S, 0.84, 0.08, H - 0.08, 3, WHITE)
        # wing hinged at the base, opened just past flat
        panel(S @ T((0, -0.06, 0.1)) @ R(rad(180), 4, "Z") @ R(rad(12), 4, "X"), 0.94, 3.1, 2, 7, DARK)
        box(S, (0.05, 0.03, 0.05), (0.3, -0.03, H - 0.25), LED, 0.01)
    box(Matrix(), (1, 1, 0.08), (0, 0, 0.04), DARK, 0.02)
    box(Matrix(), (1, 1, 0.08), (0, 0, H - 0.02), DARK, 0.02)
    lens(T((0, 0, H)), 0.36, 0.34)
    for i in range(4):
        whip(T((0, 0, H - 0.05)) @ R(rad(45 + 90 * i), 4, "Z") @ T((0.62, 0, 0)) @ R(rad(62), 4, "Y"), 1.5)
    boom(T((0.42, 0.42, H)), 0.8)
    return dict(target=(0, 0, 1.45), cam=(6.9, -8.6, 6.3), lens=50, tilt=(-14, 8, 0))


def cube():
    for x in (-1, 1):
        for y in (-1, 1):
            box(Matrix(), (0.1, 0.1, 1.1), (x * .45, y * .45, .55), WHITE, 0.015)
    innards(0.86, 0.06, 1.04)
    for i in range(4):
        truss(side(i, 4, 0.475), 0.84, 0.06, 1.04, 1, WHITE)
    for z in (0.03, 1.07):
        box(Matrix(), (1, 1, 0.07), (0, 0, z), DARK, 0.02)
    for s in (0, 1):
        M = R(math.pi * s, 4, "Z") @ T((0.5, 0, 0.55))
        cyl(M, 0.05, 0.3, (0.15, 0, 0), STEEL, "X")
        for k in range(3):
            panel(M @ T((0.3 + k * 1.08, 0, 0)) @ R(rad(28 if s else -28) * -1, 4, "X") @ R(rad(-90), 4, "Z"), 1.0, 1.06, 3, 3, DARK)
    lens(T((0, -0.5, 0.52)) @ R(rad(90), 4, "X"), 0.3, 0.3)
    dish(T((0, 0, 1.1)) @ R(rad(24), 4, "X"), 0.52)
    boom(T((0.4, 0.4, 1.1)), 1.0)
    for s in (-1, 1):
        whip(T((s * .4, -0.4, 0)) @ R(rad(180), 4, "X") @ R(rad(s * 28), 4, "Y"), 1.0)
    box(side(0, 4, 0.52), (0.05, 0.03, 0.05), (0.37, 0, 0.98), LED, 0.01)
    return dict(target=(0, 0, .62), cam=(3.4, -9.6, 4.6), lens=44, tilt=(-8, 10, 0))


def hexa():
    H, a = 2.0, 0.6                       # height, centre to flat
    w = 2 * a * math.tan(rad(30))
    cyl(Matrix(), a / math.cos(rad(30)) * 0.93, H - 0.1, (0, 0, H / 2), GOLD, n=6)
    for i in range(6):
        S = side(i, 6, a)
        truss(S, w, 0.1, H - 0.1, 2, WHITE)
        c = R(rad(60 * i + 30), 4, "Z") @ T((0, -a / math.cos(rad(30)), 0))
        cyl(c, 0.05, H, (0, 0, H / 2), WHITE)
        # petals alternate high and low like a lotus
        up = 14 if i % 2 else 30
        panel(S @ T((0, -0.07, 0.12)) @ R(rad(180), 4, "Z") @ R(rad(up), 4, "X"), w - 0.04, 2.1, 2, 6, DARK, taper=0.26)
        box(S, (0.16, 0.03, 0.025), (0, -0.03, H - 0.1), LED, 0.008)
    for z in (0.04, H - 0.02):
        cyl(Matrix(), a / math.cos(rad(30)) + 0.05, 0.1, (0, 0, z), DARK, n=6, bevel=0.02)
        # flats line up with the sides
    lens(T((0, 0, H + 0.03)), 0.4, 0.36)
    for i in range(3):
        whip(R(rad(120 * i + 30), 4, "Z") @ T((0.55, 0, H)) @ R(rad(38), 4, "Y"), 1.25)
    boom(R(rad(90), 4, "Z") @ T((0.55, 0, H)), 0.9)
    return dict(target=(0, 0, 1.0), cam=(4.9, -7.0, 5.2), lens=50, tilt=(-12, 8, 0))


def space(view):
    sc = bpy.context.scene
    # tilt the whole satellite a little so it looks like it is flying
    rig = bpy.data.objects.new("rig", None); sc.collection.objects.link(rig)
    bpy.context.view_layer.update()
    for o in list(sc.objects):
        if o is not rig:
            o.parent = rig
    rig.rotation_euler = [rad(v) for v in view["tilt"]]

    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam")); sc.collection.objects.link(cam)
    cam.location = view["cam"]; cam.data.lens = view["lens"]; cam.data.clip_end = 1000
    q = (Vector(view["target"]) - cam.location).to_track_quat("-Z", "Y")
    cam.rotation_euler = q.to_euler(); sc.camera = cam
    V = T(cam.location) @ q.to_matrix().to_4x4()

    def area(at, size, power, rgb):
        l = bpy.data.lights.new("l", "AREA"); l.size = size; l.energy = power; l.color = rgb
        o = bpy.data.objects.new("l", l); sc.collection.objects.link(o)
        o.location = V @ Vector(at)
        o.rotation_euler = (Vector(view["target"]) - o.location).to_track_quat("-Z", "Y").to_euler()
        o.visible_camera = False
    D = (Vector(view["target"]) - cam.location).length
    area((-6, 6, -D + 6), 3, 1500, (1, .95, .88))         # sun side
    area((8, 1, -D - 3), 4, 1100, (.45, .65, 1))          # blue rim
    area((0, -7, -D + 2), 8, 260, (.35, .55, 1))          # light off the Earth
    area((2, 9, -D - 2), 5, 500, (1, 1, 1))               # top sheen on the cells

    # the Earth's edge along the bottom of the frame
    def ball(r, name):
        bpy.ops.mesh.primitive_uv_sphere_add(radius=r, segments=256, ring_count=128)
        o = bpy.context.object; o.matrix_world = V @ T((-14, -73, -95)); o.name = name
        for p in o.data.polygons:
            p.use_smooth = True
        o.visible_shadow = False; o.visible_diffuse = False; o.visible_glossy = False
        return o
    earth = ball(56, "earth")
    m = bpy.data.materials.new("earth"); m.use_nodes = True
    n, l = m.node_tree.nodes, m.node_tree.links
    n.clear()
    co = n.new("ShaderNodeTexCoord")
    land = n.new("ShaderNodeTexNoise"); land.inputs["Scale"].default_value = 0.06; land.inputs["Detail"].default_value = 12
    cloud = n.new("ShaderNodeTexNoise"); cloud.inputs["Scale"].default_value = 0.13; cloud.inputs["Detail"].default_value = 15
    cloud.inputs["Distortion"].default_value = 1.2
    lr = ramp(n, [(.52, (.004, .03, .11)), (.55, (.03, .07, .03)), (.68, (.13, .10, .05))])
    cr = ramp(n, [(.50, (0, 0, 0)), (.70, (1, 1, 1))])
    mix = n.new("ShaderNodeMix"); mix.data_type = "RGBA"; mix.inputs[7].default_value = (.75, .82, .9, 1)
    rim = n.new("ShaderNodeLayerWeight"); rim.inputs["Blend"].default_value = 0.35
    rr = ramp(n, [(.35, (0, 0, 0)), (1, (.10, .35, 1))])
    add = n.new("ShaderNodeMix"); add.data_type = "RGBA"; add.blend_type = "ADD"; add.inputs[0].default_value = 1
    em = n.new("ShaderNodeEmission"); em.inputs["Strength"].default_value = 0.75
    out = n.new("ShaderNodeOutputMaterial")
    for t in (land, cloud):
        l.new(co.outputs["Object"], t.inputs["Vector"])
    l.new(land.outputs["Fac"], lr.inputs["Fac"]); l.new(cloud.outputs["Fac"], cr.inputs["Fac"])
    l.new(cr.outputs["Color"], mix.inputs[0]); l.new(lr.outputs["Color"], mix.inputs[6])
    l.new(rim.outputs["Facing"], rr.inputs["Fac"])
    l.new(mix.outputs[2], add.inputs[6]); l.new(rr.outputs["Color"], add.inputs[7])
    l.new(add.outputs[2], em.inputs["Color"]); l.new(em.outputs["Emission"], out.inputs["Surface"])
    earth.data.materials.append(m)

    w = bpy.data.worlds.new("space"); sc.world = w; w.use_nodes = True
    n, l = w.node_tree.nodes, w.node_tree.links
    co = n.new("ShaderNodeTexCoord")
    st = n.new("ShaderNodeTexVoronoi"); st.inputs["Scale"].default_value = 170
    sr = ramp(n, [(0, (1, 1, 1)), (.09, (0, 0, 0))])
    pick = n.new("ShaderNodeTexNoise"); pick.inputs["Scale"].default_value = 40
    pr = ramp(n, [(.52, (0.0, 0.0, 0.0)), (.72, (1, 1, 1))])
    mul = n.new("ShaderNodeMix"); mul.data_type = "RGBA"; mul.blend_type = "MULTIPLY"; mul.inputs[0].default_value = 1
    base = n.new("ShaderNodeMix"); base.data_type = "RGBA"; base.blend_type = "ADD"; base.inputs[0].default_value = 1
    base.inputs[7].default_value = (.0025, .004, .010, 1)
    for t in (st, pick):
        l.new(co.outputs["Generated"], t.inputs["Vector"])
    l.new(st.outputs["Distance"], sr.inputs["Fac"]); l.new(pick.outputs["Fac"], pr.inputs["Fac"])
    l.new(sr.outputs["Color"], mul.inputs[6]); l.new(pr.outputs["Color"], mul.inputs[7])
    l.new(mul.outputs[2], base.inputs[6]); l.new(base.outputs[2], n["Background"].inputs["Color"])
    n["Background"].inputs["Strength"].default_value = 1.6


def render(name):
    sc = bpy.context.scene
    sc.render.engine = "CYCLES"
    prefs = bpy.context.preferences.addons["cycles"].preferences
    try:
        prefs.compute_device_type = "METAL"; prefs.get_devices()
        for d in prefs.devices:
            d.use = True
        sc.cycles.device = "GPU"
    except Exception as e:
        print("GPU unavailable, using CPU:", e)
    sc.cycles.samples = 32 if DRAFT else 200
    sc.cycles.use_denoising = True
    sc.render.resolution_x, sc.render.resolution_y = 1600, 1200
    sc.render.resolution_percentage = 50 if DRAFT else 100
    sc.view_settings.view_transform = "AgX"
    sc.view_settings.look = "AgX - Medium High Contrast"
    sc.render.filepath = os.path.join(HERE, "concepts", name + ("-draft" if DRAFT else "") + ".png")
    bpy.ops.render.render(write_still=True)


for name in NAMES:
    reset()
    space({"flower": flower, "cube": cube, "hex": hexa}[name]())
    total = sum(a for a, _ in AREAS)
    facing = sum((a * d for a, d in AREAS), Vector()).length      # best single sun direction
    print(f"CELLS {name}: {total:.0f} cm2 in all, {facing:.0f} cm2 facing the sun at best")
    render(name)

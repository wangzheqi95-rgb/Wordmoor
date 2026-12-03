"""
Town prototype in 3D (小黑 2026-12-02 chose B: "3D 建模當體積"), rendered as pixel art.
  "/Applications/Blender .app/Contents/MacOS/Blender" -b -P art-source/3d/town_proto.py -- <out.png> <sun: morning|noon|evening|night>
Our own models, built from simple shapes: a plaza with a stone path, a cottage, a big tree, bushes, fences, a lamp, a
bench, a small pond. Toon shading (3 light bands per colour, like hand-shaded pixel art), a sun that casts real
shadows, soft ambient occlusion, a dark outline; rendered small and enlarged without smoothing.
"""
import bpy, math, sys, random
from mathutils import Vector

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
OUT = argv[0] if argv else "/tmp/proto.png"
SUN = argv[1] if len(argv) > 1 else "noon"
random.seed(7)

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene

# ---------- materials: toon (lighting -> 3 bands) ----------
def toon(name, rgb, emit=0.0, noise=0.0):
    """Soft matte material (light, shadow and ambient occlusion do the shading); `noise` mottles the colour a little
    (grass, dirt) so large areas are not flat."""
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    bsdf = nt.nodes["Principled BSDF"]
    bsdf.inputs["Roughness"].default_value = 1.0
    if "Specular IOR Level" in bsdf.inputs: bsdf.inputs["Specular IOR Level"].default_value = 0.0
    if noise:
        tex = nt.nodes.new("ShaderNodeTexNoise"); tex.inputs["Scale"].default_value = 1.6; tex.inputs["Detail"].default_value = 3
        ramp = nt.nodes.new("ShaderNodeValToRGB"); ramp.color_ramp.interpolation = "CONSTANT"
        e = ramp.color_ramp.elements
        e[0].position = 0.0; e[0].color = (*[c * (1 - noise) for c in rgb], 1)
        e[1].position = 0.62; e[1].color = (*[min(1, c * (1 + noise)) for c in rgb], 1)
        mid = e.new(0.42); mid.color = (*rgb, 1)
        nt.links.new(tex.outputs[0], ramp.inputs[0]); nt.links.new(ramp.outputs[0], bsdf.inputs["Base Color"])
    else:
        bsdf.inputs["Base Color"].default_value = (*rgb, 1)
    if emit:
        bsdf.inputs["Emission Color"].default_value = (*rgb, 1); bsdf.inputs["Emission Strength"].default_value = emit
    return m

def hexc(h):
    h = h.lstrip("#"); return tuple(int(h[i:i + 2], 16) / 255 ** 1 for i in (0, 2, 4))
def lin(c):  # sRGB -> linear
    return tuple(((v / 255) if v > 1 else v) ** 2.2 for v in c)
def col(h): return lin(hexc(h))

M = {k: toon(k, col(v), noise=0.18 if k in ("grass", "dirt", "leaf", "leaf2", "bush") else 0.0) for k, v in {
    "grass": "#7fa24a", "grass2": "#6b9140", "dirt": "#c8a06a", "stone": "#b9b4a4", "stone2": "#a29d8e",
    "wall": "#efe3c8", "timber": "#6b4a32", "roof": "#c46a5a", "roof2": "#a9554a", "door": "#7a5236", "window": "#3a4a5a",
    "trunk": "#6e4a30", "leaf": "#5f8f3e", "leaf2": "#7aa84a", "leafo": "#d18a3a", "wood": "#8a5c3a", "iron": "#4a5560",
    "water": "#6fae9f", "bush": "#4f7f36", "flowerp": "#e98fa8", "flowery": "#f2cf5a",
}.items()}
M["lamp"] = toon("lamp", col("#ffe7a0"), emit=6.0)

def add(obj, mat):
    obj.data.materials.append(M[mat]); return obj

def box(name, loc, size, mat, rot=(0, 0, 0), bevel=0.0):
    bpy.ops.mesh.primitive_cube_add(location=loc, rotation=rot)
    o = bpy.context.object; o.name = name; o.scale = (size[0] / 2, size[1] / 2, size[2] / 2)
    bpy.ops.object.transform_apply(scale=True)
    if bevel:
        b = o.modifiers.new("b", "BEVEL"); b.width = bevel; b.segments = 2
    return add(o, mat)

def cyl(name, loc, r, h, mat, verts=10):
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=r, depth=h, location=(loc[0], loc[1], loc[2] + h / 2))
    o = bpy.context.object; o.name = name; return add(o, mat)

def blob(name, loc, r, mat, sub=2, rough=0.18):
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=sub, radius=r, location=loc)
    o = bpy.context.object; o.name = name
    for v in o.data.vertices:
        v.co *= 1 + random.uniform(-rough, rough)
    bpy.ops.object.shade_flat()
    return add(o, mat)

# ---------- ground ----------
box("ground", (0, 0, -0.1), (44, 36, 0.2), "grass")
box("plaza", (0, -1, 0.0), (9, 6, 0.04), "dirt")
box("path", (0, 5, 0.0), (3, 8, 0.04), "dirt")
box("path2", (7, -1, 0.0), (10, 2.6, 0.04), "dirt")
for i in range(70):  # flagstones
    x, y = random.uniform(-4.2, 4.2), random.uniform(-3.8, 1.8)
    if random.random() < 0.35: x, y = random.uniform(-1.2, 1.2), random.uniform(2, 8.5)
    box(f"st{i}", (x, y, 0.05), (random.uniform(0.5, 0.9), random.uniform(0.35, 0.6), 0.07), "stone" if i % 3 else "stone2", rot=(0, 0, random.uniform(-0.3, 0.3)), bevel=0.04)

# ---------- cottage ----------
def cottage(x, y):
    box("wall", (x, y, 1.3), (4.4, 3.2, 2.6), "wall")
    for dx in (-2.2, 2.2):
        box("post", (x + dx, y - 1.6, 1.3), (0.22, 0.22, 2.6), "timber")
    box("beam", (x, y - 1.62, 2.55), (4.6, 0.2, 0.2), "timber")
    box("beam2", (x, y - 1.62, 0.1), (4.6, 0.2, 0.2), "timber")
    box("door", (x + 0.6, y - 1.63, 0.85), (0.9, 0.1, 1.7), "door")
    box("win", (x - 1.1, y - 1.63, 1.5), (0.8, 0.1, 0.7), "window")
    box("winf", (x - 1.1, y - 1.66, 1.5), (0.95, 0.06, 0.1), "timber")
    # gable walls (triangles) and a roof that overhangs
    import bmesh
    me = bpy.data.meshes.new("gable"); bm = bmesh.new()
    for sx in (-2.2, 2.2):
        v = [bm.verts.new((x + sx, y - 1.6, 2.6)), bm.verts.new((x + sx, y + 1.6, 2.6)), bm.verts.new((x + sx, y, 4.0))]
        bm.faces.new(v)
    bm.to_mesh(me); g = bpy.data.objects.new("gable", me); bpy.context.collection.objects.link(g); add(g, "wall")
    for sgn in (-1, 1):
        me = bpy.data.meshes.new("roof"); bm = bmesh.new()
        a1 = bm.verts.new((x - 2.6, y, 4.15)); a2 = bm.verts.new((x + 2.6, y, 4.15))
        b1 = bm.verts.new((x - 2.6, y + sgn * 2.1, 2.35)); b2 = bm.verts.new((x + 2.6, y + sgn * 2.1, 2.35))
        bm.faces.new((a1, a2, b2, b1)); bm.to_mesh(me)
        r = bpy.data.objects.new("roof", me); bpy.context.collection.objects.link(r)
        sol = r.modifiers.new("t", "SOLIDIFY"); sol.thickness = 0.18
        add(r, "roof" if sgn < 0 else "roof2")
    box("chimney", (x + 1.4, y + 0.7, 4.0), (0.5, 0.5, 1.4), "stone2")
cottage(-6.5, 5.0)

# ---------- tree ----------
def tree(x, y, s=1.0, orange=False):
    cyl("trunk", (x, y, 0), 0.32 * s, 2.6 * s, "trunk", 8)
    for k in range(3):  # branches
        a = k / 3 * math.tau + 0.5
        box("branch", (x + math.cos(a) * 0.5 * s, y + math.sin(a) * 0.5 * s, 2.3 * s), (1.1 * s, 0.16 * s, 0.16 * s), "trunk", rot=(0, 0.5, a))
    for i in range(34):  # leaf clumps on a dome
        u, v = random.random(), random.random()
        th, ph = u * math.tau, math.acos(1 - v * 1.3)
        r = 1.9 * s
        p = (x + r * math.sin(ph) * math.cos(th), y + r * math.sin(ph) * math.sin(th) * 0.85, 2.6 * s + r * math.cos(ph) * 0.75)
        mat = "leafo" if orange and random.random() < 0.28 else ("leaf" if random.random() < 0.55 else "leaf2")
        o = blob("leaves", p, random.uniform(0.55, 0.85) * s, mat, sub=2, rough=0.12); bpy.ops.object.shade_smooth()
tree(7.5, 5.5, 1.35, orange=True)
tree(-9.5, -5.5, 0.9)
for i in range(6):
    blob("bush", (random.uniform(-10, -6), random.uniform(-2, 2), 0.35), random.uniform(0.45, 0.7), "bush", sub=2, rough=0.12); bpy.ops.object.shade_smooth()
for i in range(18):
    box("fl", (random.uniform(3, 10), random.uniform(1.8, 3.2), 0.12), (0.12, 0.12, 0.24), "flowerp" if i % 2 else "flowery")

# ---------- fence ----------
for i in range(7):
    cyl("fpost", (-10 + i * 1.0, 1.9, 0), 0.09, 0.9, "wood", 6)
for z in (0.35, 0.7):
    box("rail", (-7, 1.9, z), (6.2, 0.08, 0.1), "wood")

# ---------- lamp, bench, notice board ----------
cyl("lampost", (3.2, 1.6, 0), 0.08, 2.6, "iron", 8)
box("lamparm", (3.0, 1.6, 2.55), (0.5, 0.06, 0.06), "iron")
box("lamp", (2.75, 1.6, 2.35), (0.28, 0.28, 0.35), "lamp")
box("seat", (5.6, 2.4, 0.45), (1.8, 0.5, 0.08), "wood")
box("back", (5.6, 2.62, 0.75), (1.8, 0.06, 0.45), "wood")
for dx in (-0.8, 0.8):
    box("leg", (5.6 + dx, 2.4, 0.22), (0.08, 0.4, 0.44), "timber")
for dx in (-0.9, 0.9):
    cyl("bpost", (-3.0 + dx, -4.5, 0), 0.08, 1.8, "wood", 6)
box("board", (-3.0, -4.5, 1.3), (2.0, 0.1, 0.9), "wood")
box("paper", (-3.2, -4.56, 1.35), (0.5, 0.02, 0.6), "wall")
box("paper2", (-2.6, -4.56, 1.25), (0.4, 0.02, 0.45), "wall")

# ---------- pond ----------
bpy.ops.mesh.primitive_cylinder_add(vertices=24, radius=2.6, depth=0.05, location=(8.0, -5.6, 0.02))
p = bpy.context.object; p.scale = (1.3, 0.8, 1); add(p, "water")
for i in range(16):
    a = i / 16 * math.tau
    box("bank", (8.0 + math.cos(a) * 3.45, -5.6 + math.sin(a) * 2.1, 0.05), (0.7, 0.5, 0.12), "stone2", rot=(0, 0, a), bevel=0.05)

# objects that get a dark outline (not the flat ground, path and stones)
oc = bpy.data.collections.new("outlined"); scene.collection.children.link(oc)
for o in list(bpy.data.objects):
    if o.type == "MESH" and not any(o.name.startswith(k) for k in ("ground", "plaza", "path", "st", "bank", "Cylinder")):
        oc.objects.link(o)

# ---------- light ----------
sun_cfg = {
    "morning": (math.radians(24), math.radians(-60), (1.0, 0.84, 0.64), 4.0, (0.30, 0.34, 0.48)),
    "noon": (math.radians(50), math.radians(-35), (1.0, 0.96, 0.88), 4.5, (0.30, 0.36, 0.46)),
    "evening": (math.radians(16), math.radians(70), (1.0, 0.6, 0.36), 4.0, (0.30, 0.24, 0.40)),
    "night": (math.radians(35), math.radians(20), (0.55, 0.65, 1.0), 0.6, (0.12, 0.14, 0.26)),
}[SUN]
elev, az, scol, sstr, amb = sun_cfg
bpy.ops.object.light_add(type="SUN")
sun = bpy.context.object
sun.data.energy = sstr; sun.data.color = scol; sun.data.angle = math.radians(4)
sun.rotation_euler = (math.radians(90) - elev, 0, az)
world = bpy.data.worlds.new("w"); scene.world = world; world.use_nodes = True
world.node_tree.nodes["Background"].inputs[0].default_value = (*amb, 1)
world.node_tree.nodes["Background"].inputs[1].default_value = 1.0
if SUN == "night":
    bpy.ops.object.light_add(type="POINT", location=(2.75, 1.4, 2.2))
    pl = bpy.context.object; pl.data.energy = 120; pl.data.color = (1.0, 0.8, 0.45); pl.data.shadow_soft_size = 0.3

# ---------- camera: top-down 3/4, orthographic (like the 2D town) ----------
# a little turned (dimetric), so houses show two sides and their volume
yaw = math.radians(28)
bpy.ops.object.camera_add(location=(20 * math.sin(yaw), -20 * math.cos(yaw), 15), rotation=(math.radians(54), 0, yaw))
cam = bpy.context.object; scene.camera = cam
cam.data.type = "ORTHO"; cam.data.ortho_scale = 19

# ---------- render: small, then enlarged without smoothing (pixel art) ----------
for eng in ("BLENDER_EEVEE", "BLENDER_EEVEE_NEXT"):
    try: scene.render.engine = eng; break
    except Exception: pass
ee = scene.eevee
for attr, val in (("use_gtao", True), ("gtao_distance", 1.2), ("use_shadows", True), ("taa_render_samples", 16), ("use_soft_shadows", True), ("use_shadow_jitter_viewport", True)):
    if hasattr(ee, attr):
        try: setattr(ee, attr, val)
        except Exception: pass
scene.render.resolution_x, scene.render.resolution_y = 480, 300
scene.render.resolution_percentage = 100
scene.render.filter_size = 0.0
scene.view_settings.view_transform = "Standard"
scene.view_settings.exposure = 0.35
scene.render.use_freestyle = True
ls = scene.view_layers[0].freestyle_settings.linesets[0] if scene.view_layers[0].freestyle_settings.linesets else scene.view_layers[0].freestyle_settings.linesets.new("l")
if ls.linestyle is None: ls.linestyle = bpy.data.linestyles.new("ink")
ls.linestyle.color = (0.1, 0.07, 0.08); ls.linestyle.thickness = 1.0
ls.select_by_visibility = True
ls.select_by_collection = True
ls.select_by_edge_types = True
ls.select_silhouette = True; ls.select_border = True; ls.select_crease = False; ls.select_external_contour = True
ls.collection = bpy.data.collections.get("outlined")
ls.collection_negation = "INCLUSIVE"
scene.render.line_thickness_mode = "ABSOLUTE"; scene.render.line_thickness = 1.0
scene.render.filepath = OUT
bpy.ops.render.render(write_still=True)
print("rendered", OUT)

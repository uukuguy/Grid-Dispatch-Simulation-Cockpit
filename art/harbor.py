"""Build the miniature from geometry. blender -b -t 4 -P art/harbor.py -- 2 8"""

import bpy, math, os, sys, json, random as R
from math import pi, sin, cos, sqrt, exp, hypot, atan2
from pathlib import Path
from mathutils import Vector, noise

R.seed(4631)
rnd, pick, rf = R.random, R.choice, R.uniform
root = Path(__file__).resolve().parents[1]
layout = json.loads((root / "data/layout.json").read_text())
args = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
res = float(args[0]) if args else 1
samples = int(args[1]) if len(args) > 1 else 4
style = args[2] if len(args) > 2 and args[2] != "portraits" else "harbor"
regional = style != "harbor"
snow, desert, downtown = style == "ridge", style == "plains", style == "metro"
if regional:
    portfolio = json.loads((root / "data/portfolio.json").read_text())
    province = next(p["short"] for p in portfolio if p["id"] == style)
    layout = json.loads((root / "data/region-layouts.json").read_text())[province]
    network = json.loads((root / "data/provincial.json").read_text())[province]
    R.seed(next(p["seed"] for p in portfolio if p["id"] == style))

out = root / "art/renders"
out.mkdir(parents=True, exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.engine = "CYCLES"
scene.cycles.samples = samples
scene.cycles.use_denoising = False
scene.cycles.max_bounces = 2
scene.cycles.diffuse_bounces = 1
scene.cycles.glossy_bounces = 1
scene.render.resolution_x = int(1560 * res)
scene.render.resolution_y = int(1040 * res)
scene.render.resolution_percentage = 100
scene.view_settings.view_transform = "AgX"
scene.view_settings.look = "AgX - Medium High Contrast"
scene.view_settings.exposure = 0.52
scene.world = bpy.data.worlds.new("Twilight")
scene.world.use_nodes = True
bg = scene.world.node_tree.nodes["Background"]
bg.inputs["Color"].default_value = (0.22, 0.43, 0.8, 1)
bg.inputs["Strength"].default_value = 0.53
tilt = 39 * pi / 180
S = sin(tilt)
C = cos(tilt)
bpy.ops.object.camera_add(location=(600, -360 / S - 2600 * C, 2600 * S), rotation=(pi / 2 - tilt, 0, 0))
cam = bpy.context.object
scene.camera = cam
cam.data.type = "ORTHO"
cam.data.ortho_scale = 1560
cam.data.clip_end = 6000


def sun(orientation, energy, col):
    bpy.ops.object.light_add(type="SUN", location=(0, 0, 1000))
    o = bpy.context.object
    o.rotation_euler = Vector(orientation).to_track_quat("-Z", "Y").to_euler()
    o.data.energy = energy
    o.data.color = col
    o.data.angle = 0.13


if desert:
    bg.inputs["Color"].default_value = (0.52, 0.39, 0.63, 1)
    sun((0.7, -0.35, -0.42), 3.7, (1, 0.62, 0.31))
    sun((-0.55, -1, -0.22), 1.3, (0.87, 0.6, 0.55))
elif style == "works":
    bg.inputs["Color"].default_value = (0.25, 0.31, 0.52, 1)
    sun((0.42, -0.15, -0.48), 3.1, (1, 0.51, 0.33))
    sun((-0.55, -1, -0.35), 2.0, (0.37, 0.64, 1))
elif style == "isles":
    bg.inputs["Color"].default_value = (0.24, 0.54, 0.87, 1)
    sun((-0.41, 0.68, -0.64), 3.1, (1, 0.93, 0.72))
    sun((0.48, -1, -0.22), 1.9, (0.24, 0.73, 1))
elif style == "valley":
    sun((0.65, -0.4, -0.35), 3.6, (0.57, 0.81, 0.96))
    sun((-0.4, -1, -0.75), 1.75, (0.62, 1, 0.83))
elif style == "flex":
    bg.inputs["Color"].default_value = (0.35, 0.34, 0.6, 1)
    sun((0.79, 0.14, -0.54), 2.9, (0.92, 0.67, 0.85))
    sun((-0.62, -0.49, -0.35), 1.83, (0.63, 0.77, 1))
elif snow:
    # Last light rakes the cirques, blue sky fills the lee side.
    bg.inputs["Color"].default_value = (0.22, 0.38, 0.72, 1)
    bg.inputs["Strength"].default_value = 0.59
    sun((-0.65, -0.2, -0.59), 1.6, (0.40, 0.68, 1))
    sun((0.91, -0.37, -0.32), 4.8, (1, 0.67, 0.44))
elif downtown:
    sun((0.72, -0.41, -0.7), 1.8, (0.52, 0.51, 0.93))
    sun((0.47, -1, -0.32), 1.98, (0.59, 0.42, 0.98))
    bg.inputs["Color"].default_value = (0.29, 0.26, 0.62, 1)
else:
    sun((0.8, -0.55, -0.85), 2.05, (0.53, 0.74, 1))
    sun((-0.3, -1, -0.35), 1.6, (0.45, 0.63, 1))


def point(x, y, z, strength, color=(1, 0.45, 0.13), size=7):
    d = bpy.data.lights.new("Lamp", "POINT")
    d.energy = strength
    d.color = color
    d.shadow_soft_size = size
    o = bpy.data.objects.new("Lamp", d)
    scene.collection.objects.link(o)
    o.location = (x, -y, z)


materials = []


def rgb(hexcode):
    return tuple((int(hexcode[i : i + 2], 16) / 255) ** 2.2 for i in (0, 2, 4)) + (1,)


def mat(hexcode, e=0, metal=0, rough=0.7):
    m = bpy.data.materials.new(hexcode)
    m.use_nodes = True
    node = m.node_tree.nodes.get("Principled BSDF")
    node.inputs["Base Color"].default_value = rgb(hexcode)
    node.inputs["Roughness"].default_value = rough
    node.inputs["Metallic"].default_value = metal
    if e:
        node.inputs["Emission Color"].default_value = rgb(hexcode)
        node.inputs["Emission Strength"].default_value = e
    materials.append(m)
    return len(materials) - 1


rock = [mat(c) for c in ["1b3044", "263f51", "345063", "355169", "2a4353", "2c4858", "172f41"]]
grass = [mat(c) for c in ["204542", "254944", "1d3d3b", "2c554e", "264740", "193436"]]
pine = [mat(c) for c in ["103337", "153941", "193f39", "1d5144", "2b5a46", "234750"]]
build = [
    mat(c, metal=0.14)
    for c in ["354558", "435367", "8191a1", "677588", "476073", "45505f", "304258", "1c3449"]
]
if snow:
    grass = [mat(c) for c in ["cfdceb", "c5d3de", "d9e6f2", "d0e0f0", "d2e2ee", "ccddf1"]]
    rock = [mat(c) for c in ["38445f", "425063", "697887", "516578", "2b3654", "5b7793", "39567a"]]
    pine = [mat(c) for c in ["162a40", "425370", "2c4557", "4d677c", "22435a", "173041"]]
    frost = [mat(c) for c in ["e0f3ff", "f4fbff", "e4ebf6", "c1daee", "cddfeb"]]
if desert:
    grass = [mat(c) for c in ["926342", "996640", "97633c", "a76c40", "a57247", "ac7652"]]
    rock = [mat(c) for c in ["633829", "865844", "6f4531", "93664d", "483330", "533530", "6a4637"]]
    pine = [mat(c) for c in ["413125", "695133", "5e4e35", "565546", "4c614b", "47482f"]]
dock = mat("404854")
pave = mat("273443")
dark = mat("1c2935")
roof = mat("395677", metal=0.18)
silver = mat("a5b3bd", metal=0.23)
white = mat("e1edf0")
glass = mat("244660", metal=0.36, rough=0.26)
red = mat("c03e32")
yellow = mat("ffaa37")
teal = mat("1d8c96")
lamp = mat("ffb558", 4.7)
honey = mat("ff9732", 3.5)
windows = [
    lamp,
    mat("ffdda5", 2.1),
    mat("ffa154", 1.9),
    mat("79c8ff", 1.7),
    mat("abe5ff", 2.4),
    mat("5a92be", 0.64),
]
hot = mat("ff3926", 10)
ice = mat("8fdfff", 5)
blue = mat("38a9ff", 3.8)
mint = mat("40ffe1", 4)
asphalt = mat("1b2936")
lane = mat("ffad4e", 2.0)
if downtown:
    windows = [mat(c, 3.8) for c in ["f189da", "99bdfb", "d5a7ff", "58d3eb", "68a6ff", "ffad6a"]]
    lane = mat("a88dff", 3.8)
    blue = mat("9d8eff", 3.85)
verts = []
faces = []
indices = []


def flush(name):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], faces)
    for m in materials:
        mesh.materials.append(m)
    mesh.polygons.foreach_set("material_index", indices)
    obj = bpy.data.objects.new(name, mesh)
    scene.collection.objects.link(obj)
    print(name, len(verts), len(faces), flush=True)
    verts.clear()
    faces.clear()
    indices.clear()


def face(pts, m):
    a = len(verts)
    verts.extend((x, -y, z) for x, y, z in pts)
    faces.append(tuple(range(a + len(pts) - 1, a - 1, -1)))
    indices.append(m)


def solid(lo, hi, m, top=None, cap=True):
    a = len(verts)
    n = len(lo)
    verts.extend((x, -y, z) for x, y, z in lo)
    verts.extend((x, -y, z) for x, y, z in hi)
    for i in range(n):
        j = (i + 1) % n
        faces.append((a + i, a + n + i, a + n + j, a + j))
        indices.append(m)
    if cap:
        faces.extend([tuple(range(a, a + n)), tuple(range(a + 2 * n - 1, a + n - 1, -1))])
        indices.extend([m, m if top == None else top])


def cyl(x, y, z, r, h, m, n=12, rt=None, top=None, cap=True):
    ring = [(cos(i * 2 * pi / n), sin(i * 2 * pi / n)) for i in range(n)]
    u = rt if rt is not None else r
    solid(
        [(x + r * a, y + r * b, z) for a, b in ring],
        [(x + u * a, y + u * b, z + h) for a, b in ring],
        m,
        top,
        cap,
    )


def beam(a, b, w, m):
    x, y, z = a
    u, v, t = b
    d = Vector((u - x, v - y, t - z)).normalized()
    ax = d.cross(Vector((0, 0, 1)))
    if ax.length < 0.001:
        ax = Vector((1, 0, 0))
    ax = ax.normalized() * w / 2
    ay = d.cross(ax).normalized() * w / 2
    ring = [-ax - ay, ax - ay, ax + ay, -ax + ay]
    solid([Vector(a) + p for p in ring], [Vector(b) + p for p in ring], m)


class Site:
    def __init__(self, x, y, rot, z=0):
        self.x = x
        self.y = y
        self.c = cos(rot)
        self.s = sin(rot)
        self.z = z

    def at(self, x, y, z=0):
        return (self.x + self.c * x - self.s * y, self.y + self.s * x + self.c * y, z + self.z)

    def box(self, x, y, z, w, d, h, m, top=None):
        pts = [
            (x - w / 2, y - d / 2),
            (x + w / 2, y - d / 2),
            (x + w / 2, y + d / 2),
            (x - w / 2, y + d / 2),
        ]
        solid([self.at(a, b, z) for a, b in pts], [self.at(a, b, z + h) for a, b in pts], m, top)

    def pipe(self, a, b, w, m):
        beam(self.at(*a), self.at(*b), w, m)

    def tube(self, x, y, z, *args, **kwargs):
        cyl(*self.at(x, y, z), *args, **kwargs)

    def light(self, x, y, z, *args):
        point(*self.at(x, y, z), *args)


def sat(t):
    return max(0, min(1, t))


def mix(a, b, t):
    return a + (b - a) * sat(t)


def path(x, pts):
    for i, (k, v) in enumerate(pts[1:]):
        if x <= k:
            u, w = pts[i]
            return mix(w, v, (x - u) / (k - u))
    return pts[-1][1]


river = [
    (-300, 105),
    (-68, 124),
    (65, 130),
    (159, 177),
    (230, 228),
    (308, 244),
    (375, 271),
    (393, 317),
    (426, 382),
    (465, 440),
    (578, 480),
    (687, 484),
    (771, 461),
    (841, 470),
    (942, 511),
    (1107, 555),
    (1540, 634),
]
widths = [
    (-300, 65),
    (80, 42),
    (166, 17),
    (242, 22),
    (325, 23),
    (393, 38),
    (464, 44),
    (600, 34),
    (755, 49),
    (940, 51),
    (1190, 81),
]


def waterdist(x, y):
    # Domain coordinates are screen-plane units. Province-specific shorelines
    # run through the hydro / offshore stations on the electrical overlay.
    if style == "isles":
        # The coastal grid has four distinct land masses. The cable
        # landings share one fore-island. A wider headland shelters the
        # harbour, while the island hospital remains across open water.
        mainland = 487 - x + 30 * sin(y * 0.023) + 56 * sin(y * 0.009) + 90 * gauss(x, y, 525, 631, 121, 53)
        px = x + sin(0.017 * y + x * 0.022) * 10
        py = y + 9 * cos(0.012 * x - y * 0.033)

        def headland(u, v, r, s, tilt=0):
            dx = (px - u) - (py - v) * tilt
            return (1 - hypot(dx / r, (py - v) / s)) * min(r, s)

        def union(a, b):
            return max(a, b) + max(0, 49 - abs(a - b)) ** 2 / 196

        main = union(headland(1036, 347, 143, 238, -0.07), headland(1102, 156, 106, 128, -0.31))
        main = union(main, headland(1070, 497, 125, 91, 0.12))
        main -= 41 * gauss(x, y, 1155, 348, 66, 91)
        outer = union(headland(709, 419, 102, 171, -0.31), headland(705, 510, 89, 67))
        outer -= 21 * gauss(x, y, 616, 404, 56, 60)
        hospital = headland(880, 663, 119, 55, -0.41)
        return max(mainland, main, outer, hospital)
    if style == "valley":
        cascade = path(
            x,
            [
                (-300, 41),
                (18, 122),
                (150, 146),
                (337, 252),
                (562, 236),
                (645, 218),
                (833, 319),
                (1106, 437),
                (1540, 772),
            ],
        )
        lower = path(
            x, [(-300, 266), (70, 349), (212, 411), (452, 495), (623, 484), (857, 329), (1540, 772)]
        )
        return min(
            abs(y - cascade) - 29 - 15 * sin(x * 0.019),
            abs(y - lower) - 24,
            hypot((x - 14) * 0.51, y - 85) - 74,
            hypot((x - 458) * 0.42, y - 245) - 72,
            hypot((x - 41) * 0.45, y - 369) - 62,
        )
    if style == "works":
        return min(
            abs(x - 315 - 116 * sin(y * 0.006)) - 40,
            abs(y - 392 - 25 * cos(x * 0.012)) - 17,
            1045 - x + 380 * exp(-(((y - 385) / 260) ** 2)),
        )
    if style == "flex":
        return min(
            abs(
                y
                - path(
                    x,
                    [
                        (-330, 80),
                        (150, 174),
                        (239, 267),
                        (126, 356),
                        (256, 423),
                        (507, 401),
                        (914, 471),
                        (1540, 384),
                    ],
                )
            )
            - 21,
            hypot((x - 32) * 0.5, y - 148) - 64,
            hypot((x - 40) * 0.7, y - 327) - 69,
            abs(x - 695 - 66 * sin(y * 0.014)) - 23,
        )
    if downtown:
        return min(
            abs(y - 410 - 90 * sin(0.0046 * x)) - 31,
            abs(x - 917 - 48 * cos(y * 0.009)) - 16,
            abs(x - 243 - 42 * cos(y * 0.012)) - 21,
        )
    if snow:
        # Meltwater fills a glacial lake upstream of the curved dam.
        stream = path(
            y,
            [
                (-330, 271),
                (-30, 404),
                (105, 456),
                (240, 492),
                (365, 431),
                (448, 395),
                (531, 353),
                (618, 330),
                (750, 536),
                (1140, 759),
            ],
        )
        return min(
            abs(x - stream - 18 * sin(y * 0.027)) - 13 - 8 * cos(y * 0.02),
            abs(y - 631 - 43 * sin(0.013 * x) - 0.0012 * (x - 449) ** 2) - 26,
            hypot((x - 329) * 0.75, (y - 576) * 1.24) - 96,
            hypot(x - 1142, (y - 138) * 1.35) - 103,
            abs(x - 1138 - 62 * cos(y * 0.014)) - 18,
        )
    if desert:
        return min(abs(y - 485 - 64 * sin(0.006 * x)) - 16, hypot((x - 982) * 0.43, y - 730) - 54)
    main = abs(y - path(x, river)) - path(x, widths)
    left = hypot((x - 74) * 0.54, y - 111) - 50
    inlet = (
        path(
            y,
            [
                (-240, 786),
                (0, 775),
                (150, 829),
                (204, 871),
                (260, 1025),
                (294, 1172),
                (378, 1151),
                (459, 1070),
                (560, 890),
                (620, 915),
                (780, 768),
                (964, 688),
            ],
        )
        - x
    )
    leg = abs(
        x - path(y, [(-200, 745), (0, 685), (150, 708), (250, 758), (348, 793), (443, 805), (505, 809)])
    ) - path(y, [(-150, 38), (130, 17), (250, 26), (365, 23), (505, 34)])
    leg = max(leg, y - 502)
    if desert:
        return min(main + 10, left, leg + 6)
    return min(main, left, inlet, leg)


def gauss(x, y, a, b, u, v):
    return exp(-(((x - a) / u) ** 2) - ((y - b) / v) ** 2)


def perlin(x, y, scale):
    return noise.noise(Vector((x / scale, y / scale, 0.35)), noise_basis="PERLIN_NEW")


def terrain(x, y):
    wd = waterdist(x, y)
    n = perlin(x, y, 52) * 11 + perlin(x, y, 15) * 4
    coast = wd + n
    if coast < 0:
        return max(-11, coast * 0.6)
    foothill = sat(coast / 35)
    peak = (
        151 * gauss(x, y, 211, 3, 190, 114)
        + 135 * gauss(x, y, -20, 266, 124, 127)
        + 83 * gauss(x, y, 600, -53, 195, 120)
        + 98 * gauss(x, y, 20, 671, 220, 117)
        + 33 * gauss(x, y, 550, 855, 437, 120)
        + 43 * gauss(x, y, 651, 232, 82, 86)
    )
    peak += 100 * sat((-y - 90) / 70) + 52 * sat((-x - 36) / 90)
    if snow:
        # Two distinct high passes cross the spine. The saddles are kept
        # low enough for the north and south transmission corridors.
        spine = 847 + 24 * sin(y * 0.018) + 0.13 * (y - 375)
        saddle = 1 - 0.92 * exp(-(((y - 221) / 62) ** 2)) - 0.90 * exp(-(((y - 522) / 65) ** 2))
        ridge = exp(-(((x - spine) / 95) ** 2))
        folded = 1 - abs(perlin(x + 56, y * 0.65, 104))
        peak = (
            221 * gauss(x, y, 374, -4, 156, 113)
            + 182 * gauss(x, y, 53, -9, 214, 54)
            + 235 * gauss(x, y, 598, 50, 100, 189)
            + 188 * gauss(x, y, 1156, 424, 139, 99)
            + 148 * gauss(x, y, 1238, 781, 192, 171)
            + 123 * gauss(x, y, 66, 381, 143, 109)
            + 142 * gauss(x, y, 593, 393, 104, 118)
            + 215 * gauss(x, y, 220, 877, 365, 154)
            + 195 * gauss(x, y, 865, 810, 273, 149)
            + ridge * saddle * (158 + 108 * folded**3 + 39 * cos(y * 0.065))
        )
        # Keep the central mirror field and its access roads on level ground.
        peak *= sat((hypot((x - 136) * 0.77, y - 136) - 92) / 52)
        near = min(hypot((x - a) * 0.8, y - b) for a, b in layout.values())
        peak *= sat((near - 68) / 69)
        return min(coast * 0.75, 4.3) + foothill * (
            peak * (0.76 + 0.34 * perlin(x, y, 91) + 0.33 * folded**4 + 0.15 * perlin(x, y, 31))
            + perlin(x, y, 49) * 2.6
            + perlin(x, y, 13) * 0.9
        )
    if desert:
        peak = peak * 0.66 + 87 * gauss(x, y, 1243, 327, 118, 92) + 99 * gauss(x, y, 1080, 714, 188, 80)
    if downtown or style == "works":
        peak *= 0.23
    if style == "valley":
        peak += (
            206 * gauss(x, y, 676, 5, 360, 160)
            + 168 * gauss(x, y, 344, 396, 146, 81)
            + 179 * gauss(x, y, 28, 568, 198, 145)
            + 202 * gauss(x, y, 1169, 307, 164, 340)
            + 100 * gauss(x, y, 764, 774, 436, 183)
        )
    if style == "flex":
        peak += 121 * gauss(x, y, 85, 118, 144, 400) + 173 * gauss(x, y, 995, -12, 378, 155)
    if style == "isles":
        peak += 133 * gauss(x, y, 995, 413, 99, 189) + 101 * gauss(x, y, 662, 642, 63, 307)
    near = min(hypot((x - a) * 0.84, y - b) for a, b in layout.values())
    peak *= sat((near - 72) / 67)
    return min(coast * 0.72, 4.3) + foothill * (
        max(0, peak * (0.8 + perlin(x, y, 88) * 0.55 + perlin(x, y, 28) * 0.26))
        + perlin(x, y, 51) * 3
        + perlin(x, y, 15) * 1.2
    )


# Faceted terrain with an irregular shoreline and distant folded ridges.
step = 6
prev = []
for y in range(-380, 1100, step):
    row = []
    for x in range(-300, 1510, step):
        q = x + rf(-2, 2)
        r = y + rf(-2, 2)
        h = terrain(q, r)
        row.append((q, r / S, h))
        i = len(row) - 1
        if i and prev:
            a, b, c, d = prev[i - 1], prev[i], row[i], row[i - 1]
            for v in [(a, b, c), (c, d, a)] if rnd() < 0.5 else [(a, b, d), (b, c, d)]:
                z = sum(t[2] for t in v) / 3
                slope = max(t[2] for t in v) - min(t[2] for t in v)
                m = pick(rock) if slope > 4 or z > 54 or z < 2 else pick(grass)
                if snow and z > 16 and slope < min(13, 4.3 + z * 0.037):
                    m = pick(frost)
                if z > -6:
                    face(v, m)
    prev = row
flush("Ridges")
sea = mat(
    "217f96"
    if snow
    else "283b57"
    if downtown
    else "096c83"
    if style == "isles"
    else "155564"
    if style == "valley"
    else "0d4262",
    metal=0.31,
    rough=0.26,
)
node = materials[sea].node_tree
bump = node.nodes.new("ShaderNodeBump")
tex = node.nodes.new("ShaderNodeTexNoise")
tc = node.nodes.new("ShaderNodeTexCoord")
mapn = node.nodes.new("ShaderNodeVectorMath")
mapn.operation = "MULTIPLY"
mapn.inputs[1].default_value = (0.035, 0.18, 0.09)
tex.inputs["Scale"].default_value = 1
tex.inputs["Detail"].default_value = 3
bump.inputs["Strength"].default_value = 0.4
bump.inputs["Distance"].default_value = 0.45
node.links.new(tc.outputs["Object"], mapn.inputs[0])
node.links.new(mapn.outputs[0], tex.inputs[0])
node.links.new(tex.outputs["Fac"], bump.inputs["Height"])
node.links.new(bump.outputs[0], node.nodes["Principled BSDF"].inputs["Normal"])
face([(-400, -600, 0), (1800, -600, 0), (1800, 2000, 0), (-400, 2000, 0)], sea)
spark = mat("39769b", 0.22)
for i in range(17000):
    x = rf(-210, 1460)
    y = rf(-280, 1000)
    if waterdist(x, y) < -5:
        w = rf(1, 11)
        face(
            [(x - w, y / S, 0.12), (x + w, y / S, 0.12), (x + w * 0.14, y / S + rf(0.12, 1.05), 0.12)],
            spark,
        )
if snow:
    # Broken lake ice thickens along the shallows. A continuous channel
    # stays open towards the spillway. Use the terrain grid's projection.
    floes = [mat(c, metal=0.13, rough=0.32) for c in ("b5dfee", "6da9c1", "7bc9db", "a9d7eb", "e2f5ff")]
    for n in range(7400):
        x, y = rf(-90, 1310), rf(-60, 860)
        distance = -waterdist(x, y)
        if not (2 < distance < 31) or rnd() < distance * 0.019:
            continue
        size = rf(2, 14)
        p = Site(x, y / S, rf(-1, 1))
        p.tube(0, 0, -1.1, size, rf(1.3, 3.5), pick(floes), 5, size * 0.9, pick(floes))
flush("Tidal water")
# Roads and suspension bridges. Motion paths are exported in the same projection.
routes = []


def road(points, w=6, z=7, bridge=False):
    seq = [(x, y / S, z) for x, y in points]
    routes.append([[x, y - z * C] for x, y in points])
    for a, b in zip(seq, seq[1:]):
        x, y, h = a
        u, v, t = b
        length = hypot(u - x, v - y)
        p = Site((x + u) / 2, (y + v) / 2, atan2(v - y, u - x), z)
        p.box(0, 0, -2, length + 1, w, 2, asphalt)
        for side in [-1, 1]:
            p.box(0, w * 0.46 * side, 0, length, 0.46, 0.42, lane if bridge else dock)
            if side > 0:
                p.box(0, w * 0.13, 0, length, 0.49, 0.22, lane)
            for i in range(int(length / 14)):
                f = i * 14 - length / 2 + 4
                p.box(f, w * 0.45 * side, 0, 0.4, 0.4, 2, dark)
                p.box(f, w * 0.45 * side, 2, 1.42, 1.42, 1.12, lamp)
        for i in range(int(length / 5)):
            p.box(i * 5 - length / 2 + 2, 0, 0.05, 2, 0.24, 0.09, lane)
        for i in range(int(length / 23)):
            p.box(i * 23 - length / 2 + 4, 0, -z - 2, 3, w * 0.8, z, dock)
    if bridge:
        x, y, _ = seq[0]
        u, v, _ = seq[-1]
        L = hypot(u - x, v - y)
        p = Site((x + u) / 2, (y + v) / 2, atan2(v - y, u - x), z)
        for a in [-1, 1]:
            for b in [-1, 1]:
                p.box(a * 0.24 * L, b * w * 0.55, -z, 3, 2, 42 + z, silver)
                p.box(a * 0.24 * L, b * w * 0.55, 42, 2, 2, 1, hot)
                for h in range(1, 7):
                    p.pipe(
                        (a * 0.24 * L, b * w * 0.55, 42 - h * 1.8),
                        (a * (0.24 + h * 0.038) * L, b * w * 0.5, 0),
                        0.46,
                        white,
                    )
                    p.pipe(
                        (a * 0.24 * L, b * w * 0.55, 42 - h * 1.8),
                        (a * (0.24 - h * 0.038) * L, b * w * 0.5, 0),
                        0.46,
                        white,
                    )
            p.box(a * 0.24 * L, 0, 34, 2, w * 1.12, 2, white)
            p.light(a * 0.24 * L, 0, 12, 2400, (0.24, 0.65, 1))


if not regional:
    road(
        [
            (-220, 507),
            (35, 503),
            (122, 477),
            (242, 485),
            (301, 557),
            (441, 646),
            (625, 687),
            (765, 674),
            (874, 697),
        ],
        8,
    )
    road([(48, 467), (95, 379), (192, 303), (310, 307), (350, 341)], 8)
    road([(350, 341), (465, 329)], 9, 9, True)
    road([(465, 329), (503, 268), (593, 244), (729, 287)], 8)
    road([(729, 287), (888, 327)], 10, 11, True)
    road([(888, 327), (965, 306), (1079, 338), (1098, 398), (986, 458), (913, 443), (862, 408)], 7)
    road([(862, 408), (738, 364)], 7, 9, True)
    road([(738, 364), (626, 403), (504, 389), (465, 329)], 8)
    road([(514, 402), (463, 548)], 8, 10, True)
    road([(463, 548), (565, 591), (716, 641), (844, 632)], 8)
    road([(304, 558), (373, 492), (352, 422), (295, 382), (179, 355)], 7)
    road([(242, 485), (317, 468), (352, 422)])
    road(
        [
            (303, 153),
            (394, 104),
            (538, 63),
            (628, 75),
            (655, 142),
            (609, 220),
            (520, 253),
            (461, 243),
            (422, 214),
            (303, 153),
        ]
    )
    road([(592, 245), (576, 167), (535, 127)])
    road([(622, 156), (803, 153)], 6, 10, True)
    Site(802, 153 / S, 0).box(0, 0, -3, 23, 25, 13, dock)
    road([(436, 646), (450, 563), (538, 542), (630, 564), (681, 603)])
    road([(152, 585), (204, 546), (287, 592), (411, 689), (539, 720), (708, 768)], 5)
    road([(244, 262), (282, 180)], 6, 8, True)
else:
    if snow:
        road([(73, 207), (137, 228), (231, 220), (268, 265), (344, 279), (403, 245), (467, 222)], 5)
        road([(460, 220), (549, 215)], 6, 11, True)
        road(
            [
                (551, 215),
                (628, 233),
                (685, 241),
                (752, 228),
                (816, 213),
                (883, 245),
                (937, 228),
                (1022, 213),
            ],
            6,
        )
        road([(677, 450), (746, 492), (775, 543), (825, 531), (867, 526), (967, 592), (1038, 583)], 5)
        road([(124, 591), (160, 514), (256, 476), (279, 432), (334, 362), (359, 311)], 5)
        road([(450, 569), (485, 520), (533, 497), (562, 514), (615, 516), (706, 481)], 5)
    elif style == "isles":
        road([(-190, 216), (139, 251), (341, 226), (461, 281), (398, 430), (472, 531), (486, 629)], 8)
        road([(250, 652), (335, 542), (350, 478), (231, 373), (368, 308)], 6)
        road([(950, 280), (1009, 345), (1077, 418), (993, 509), (1046, 565)], 7)
        road([(1103, 152), (1081, 209), (1020, 274)], 7)
        road([(714, 305), (762, 365), (738, 411), (676, 479)], 6)
        road([(560, 621), (628, 526)], 7, 11, True)
    else:
        # The transit layer is deliberately separate from power cables.
        for row in range(4 if downtown else 3):
            y = 135 + row * (163 if downtown else 235)
            xs = [-130, 82, 251, 391, 554, 727, 944, 1110, 1350]
            pts = [(u, y + rf(-61, 61) + 37 * sin(0.006 * u)) for u in xs]
            road(pts, 7)
        for col in range(6 if downtown else 4):
            x = 110 + col * (197 if downtown else 310)
            pts = [(x + rf(-57, 57) + 66 * cos(0.01 * v), v) for v in [-70, 124, 208, 347, 493, 645, 780]]
            road(pts, 5)
        for y in [270, 526]:
            x = 270 if y == 270 else 737
            road([(x - 96, y - 25), (x + 85, y + 16)], 8, 13, True)
flush("Transit")


def corridor(x, y):
    for route in routes:
        for (a, b), (c, d) in zip(route, route[1:]):
            dx = c - a
            dy = d - b
            l = dx * dx + dy * dy
            t = sat(((x - a) * dx + (y - b) * dy) / l)
            if hypot(x - a - dx * t, y - b - dy * t) < 8:
                return True
    return False


def building(p, x, y, z, w, d, h, m, high=False):
    p.box(x, y, z, w, d, h, m, pick([roof, dock, build[3]]))
    p.box(x, y, z + h, w * 0.63, d * 0.4, min(3, h * 0.14), pick([roof, pave, silver]))
    floors = max(1, int(h / 3.5))
    tone = pick(windows)
    for k in range(1, floors + 1):
        top = z + (k - 0.5) * h / floors
        if rnd() < 0.23:
            continue
        n = 3 if high else 1
        for j in range(n):
            if rnd() < 0.24:
                continue
            color = pick(windows) if rnd() < 0.25 else tone
            if p.c > 0:
                p.box(
                    x + w * ((j + 0.5) / n - 0.5),
                    y + d * 0.5,
                    top,
                    w / n * rf(0.34, 0.91),
                    0.08,
                    0.74,
                    color,
                )
            p.box(
                x + (w * 0.5 if p.s < 0 else -w * 0.5),
                y + d * ((j + 0.5) / n - 0.5),
                top,
                0.08,
                d / n * rf(0.36, 0.9),
                0.66,
                color,
            )
    if high:
        col = pick([ice, blue, lamp, mint])
        p.box(x, y, z + h - 0.7, w + 0.25, d + 0.25, 0.6, col)
        if h > 60:
            for a in (-1, 1):
                p.box(x + a * w * 0.5, y + d * 0.5, z, 0.47, 0.47, h, col)
            p.tube(x, y, z + h, 0.54, h * 0.26, silver, 6)
            p.tube(x, y, z + h * 1.26, 0.86, 1.2, hot, 6)


# Populate named districts with distinct heights, street grids and building rhythms.
districts = [
    (279, 354, 4, 3, 0.44),
    (362, 162, 4, 3, 0.45),
    (563, 190, 5, 3, -0.51),
    (620, 305, 4, 3, -0.39),
    (945, 389, 7, 4, 0.45),
    (1020, 378, 4, 3, 0.43),
    (576, 608, 6, 3, 0.46),
    (374, 712, 7, 3, 0.49),
    (188, 532, 4, 3, -0.5),
    (701, 257, 3, 4, 0.47),
    (951, 284, 3, 2, 0.27),
    (80, 442, 3, 4, -0.5),
    (522, 19, 5, 3, -0.4),
    (754, 742, 5, 4, -0.4),
    (121, 753, 4, 4, 0.42),
    (600, 773, 6, 4, 0.38),
    (561, 430, 5, 1, 0.2),
]


def hero(x, y):
    return min(hypot((x - a) * 0.76, y - b) for a, b in layout.values()) < 62


if downtown:
    districts.extend(
        [(x, y, 5, 4, -0.4) for x in (43, 237, 415, 654, 810, 1020) for y in (45, 205, 375, 540, 697)]
    )
elif desert:
    districts = districts[::3]
elif snow:
    districts = [
        (310, 415, 3, 1, 0.28),
        (969, 383, 2, 3, -0.22),
        (184, 483, 3, 1, 0.41),
        (620, 723, 5, 2, 0.3),
    ]
blocked = []
for u, y, n, m, rot in districts:
    p = Site(u, y / S, rot)
    for i in range(-n, n + 1):
        for j in range(-m, m + 1):
            x = i * 17
            v = j * 19
            a, b, _ = p.at(x, v)
            if waterdist(a, b * S) < 10 or hero(a, b * S) or corridor(a, b * S) or rnd() < 0.18:
                continue
            z = terrain(a, b * S)
            if z > 14:
                continue
            if downtown and any(abs(a - q) < 13 and abs(b * S - y0) < 9 for q, y0 in blocked):
                continue
            blocked.append((a, b * S))
            p.box(x, v, z - 3, 16, 17, 3, pave)
            if rnd() < 0.55:
                p.box(x - 8, v, z, 0.7, 1.1, 1.3, pick([honey, lamp]))
            h = rf(6, 19) if y != 389 else rf(13, 43)
            if downtown:
                h = rf(18, 63) if rnd() < 0.54 else rf(7, 26)
            building(p, x, v, z, rf(8, 14), rf(9, 15), h, pick(build), h > 26)
            if rnd() < 0.06:
                p.light(x - 7, v + 6, z + 3, 750)
flush("Neighbourhoods")
for k in range(4800 if desert else 14000 if downtown else 33000):
    x = rf(-210, 1370)
    y = rf(-205, 915)
    if waterdist(x, y) < 4 or hero(x, y) or perlin(x, y, 44) < -0.2:
        continue
    z = terrain(x, y)
    if z < 1 or z > 73 or corridor(x, y):
        continue
    if any(abs(x - a) < 8 and abs(y - b) < 7 for a, b in blocked):
        continue
    h = rf(5, 16)
    if snow:
        if hypot((x - 136) * 0.76, y - 136) < 94 or z > 46 or perlin(x, y, 117) < 0.05:
            continue
        h *= 1.23
    if desert:
        h *= 0.52
    col = pick(pine)
    cyl(x, y / S, z - 1, h * 0.28, h * 0.77, col, 5, 0.1)
    cyl(x, y / S, z + h * 0.27, h * 0.225, h * 0.74, col, 5, 0.1)
    if snow:
        cyl(x, y / S, z + h * 0.45, h * 0.196, h * 0.60, pick(frost), 5, 0.07)
        cyl(x, y / S, z + h * 0.16, h * 0.245, h * 0.43, pick(grass), 5, 0.3)
    if len(verts) > 180000:
        flush("Woodland")
flush("Woodland")
if desert:
    panel = mat("193059", metal=0.22, rough=0.26)
    for cx, cy, rows, cols in [
        (1031, 149, 10, 19),
        (616, 50, 8, 17),
        (346, 370, 9, 9),
        (684, 279, 8, 7),
        (908, 603, 8, 14),
        (423, 488, 9, 10),
        (98, 536, 9, 12),
        (835, 744, 11, 20),
    ]:
        p = Site(cx, cy / S, -0.25)
        for j in range(-rows, rows):
            for i in range(-cols, cols):
                x, y = i * 14, j * 12
                a, b, _ = p.at(x, y)
                z = terrain(a, b * S)
                if z > 11 or z < 3 or corridor(a, b * S) or (hero(a, b * S)):
                    continue
                p.box(x, y, z, 1, 1, 4, silver)
                p.box(x, y, z + 4, 13, 8, 1, white, panel)
                for k in [-4, 0, 4]:
                    p.box(x + k, y, z + 5, 0.23, 8, 0.07, silver)
                p.box(x, y, z + 5, 13, 0.23, 0.07, silver)
    flush("Collectors")


def platform(p, w, d, height=7):
    p.box(0, 0, -4, w + 3, d + 3, height + 3, dark, silver)
    p.box(0, 0, height - 1, w + 1, d + 1, 1.5, dock)
    p.box(0, 0, height, w, d, 1, pave)
    for s in [-1, 1]:
        p.box(0, s * d / 2, height, w, 0.65, 0.75, ice)
        p.box(s * w / 2, 0, height, 0.65, d, 0.75, ice)
        for j in range(9):
            p.box((j - 4) * w / 8, s * d / 2, height, 1.4, 1.4, 2.7, lamp)
    p.light(-w * 0.37, d * 0.36, height + 9, 5600, (0.3, 0.76, 1))
    p.light(w * 0.37, -d * 0.36, height + 12, 5200)


def pylon(p, x, y, z, h=44):
    for s in [-1, 1]:
        for b in [-1, 1]:
            p.pipe((x + 6 * s, y + 5 * b, z), (x + 1 * s, y + 1 * b, z + h), 0.88, silver)
        for k in range(5):
            h1 = k * h / 5
            h2 = (k + 1) * h / 5
            p.pipe(
                (x + s * (6 - k), y + 5 - k, z + h1),
                (x - s * (5 - k), y + 4 - k * 0.8, z + h2),
                0.75,
                white,
            )
            p.pipe(
                (x + s * (6 - k), y + 5 - k, z + h1),
                (x + s * (5 - k), y - 4 + k * 0.8, z + h2),
                0.62,
                silver,
            )
    for i in range(3):
        l = [15, 11, 6][i]
        p.box(x, y, z + h - i * 7, l * 2, 2, 1.4, silver)
        for a in [-1, 1]:
            p.pipe((x, y, z + h - i * 7 - 5), (x + l * a, y, z + h - i * 7), 1, silver)
            p.tube(x + l * a, y, z + h - i * 7 - 4, 1, 4, teal, 6)
    p.tube(x, y, z + h + 1, 0.84, 1, hot)


if snow:
    # A pair of saddles carries the two actual export corridors. The steel
    # structures stay in the scene, while the UI draws flow only when live.
    for positions in [
        [(725, 218), (790, 238), (859, 235), (920, 264), (970, 251)],
        [(734, 501), (788, 524), (852, 545), (906, 532), (955, 568)],
    ]:
        previous = None
        for x, y in positions:
            z = max(terrain(x, y), 0)
            p = Site(x, y / S, 1.29, z)
            p.box(0, 0, -6, 19, 17, 7, dock, white)
            pylon(p, 0, 0, 1, 44)
            p.box(0, 0, 45, 3, 3, 1.2, hot)
            if previous:
                for a in [-14, 14]:
                    left = previous.at(a, 0, 42)
                    right = p.at(a, 0, 42)
                    last = left
                    for j in range(1, 10):
                        t = j / 9
                        wire = [a0 + (a1 - a0) * t for a0, a1 in zip(left, right)]
                        wire[2] -= t * (1 - t) * 29
                        beam(last, wire, 0.62, dark)
                        last = wire
            previous = p
    flush("Mountain crossings")


def station(key, w=121):
    x, y = layout[key]
    if key == "B4" and not regional:
        x = 595
    p = Site(x, y / S, -0.34)
    platform(p, w, 81)
    for i in [-1, 1]:
        pylon(p, i * (w / 2 - 20), -21, 8, 51 if key == "B4" else 39)
        for a in range(3):
            p.box(i * (w / 2 - 19), 8 + a * 8, 8, 24, 6, 10, silver)
            for b in range(4):
                p.tube(i * (w / 2 - 19) - 9 + b * 6, 8 + a * 8, 18, 1.3, 7, teal, 6, 0.93)
        for b in range(2):
            for a in range(4):
                p.box(i * (w / 2 - 8) - i * a * 6, -5 + b * 4, 8, 1.4, 1.4, 16, dark)
                p.box(i * (w / 2 - 8) - i * a * 6, -5 + b * 4, 24, 1.5, 1.5, 1.8, lamp)
        for a in range(-1, 2):
            p.pipe((i * (w / 2 - 20) + a * 10, -21, 41), (i * (w / 2 - 12) + a * 6, -6, 24), 0.45, dark)
    building(p, 0, -6, 8, 25, 41, 19, roof)
    p.box(0, -6, 27, 27, 42, 1, white)
    p.box(0, -6, 29, 17, 28, 1, teal)
    for a in range(5):
        p.box(a * 5 - 10, 23, 8, 3, 11, 8, dark, silver)
    p.light(0, 15, 34, 11000, (0.41, 0.78, 1))
    p.light(0, 23, 14, 6300)
    for a in [-1, 1]:
        p.box(a * 19, 0, 8, 8, 32, 12, white, roof)
        p.box(a * 19, 0, 20, 7, 30, 1, ice)
        for i in range(5):
            p.box(a * 19, 12 - i * 6, 21, 7, 0.86, 1, silver)
        p.pipe((a * (w / 2 - 20), -21, 42), (0, 0, 28), 0.6, silver)
        p.box(a * (w / 2 - 18), 24, 21, 25, 1, 1, lamp)
        p.light(a * (w / 2 - 16), -18, 33, 5100, (0.35, 0.7, 1))
    flush(key)


def thermal(key):
    x, y = layout[key]
    p = Site(x, y / S, -0.39)
    platform(p, 150, 109)
    for x, y, h, r in [(-42, -21, 78, 26), (6, -29, 68, 22)]:
        for i in range(14):
            a = i * pi / 7
            p.pipe(
                (x + r * cos(a), y + r * sin(a), 8),
                (x + r * 0.85 * cos(a + 0.21), y + r * 0.85 * sin(a + 0.21), 17),
                1.45,
                silver,
            )
        for j in range(16):
            f = lambda k: r * sqrt(0.28 + 1.43 * (k / 16 - 0.72) ** 2)
            p.tube(
                x,
                y,
                16 + j * h / 16,
                f(j),
                h / 16,
                white if j not in [3, 14] else teal,
                32,
                f(j + 1),
                cap=False,
            )
        p.tube(x, y, 16 + h, f(16) + 0.45, 1.5, silver, 32, f(16) + 0.45, cap=False)
        p.tube(x, y, 13 + h, f(16) - 0.3, 1, dark, 32)
        u, v, z = p.at(x, y, 17 + h)
        steam.append([u, v * S - C * z, r * 0.55])
        p.light(x, y + 23, 39, 6200, (0.22, 0.66, 1))
    for x, y, h in [(49, -34, 106), (64, -16, 87)]:
        for i in range(9):
            p.tube(x, y, 8 + i * h / 9, 5.6 - i * 0.32, h / 9, white if i % 2 else red, 14, 5.28 - i * 0.32)
        p.tube(x, y, h + 8, 2.8, 1.4, dark, 14)
        p.box(x, y, h + 10, 1.1, 1.1, 1.1, hot)
        for j in range(4):
            p.tube(x, y, j * 18 + 18, 6.2 - j * 0.5, 1.1, dock)
    building(p, -13, 24, 8, 98, 39, 22, silver)
    p.box(-13, 24, 30, 100, 41, 1.5, roof)
    for k in range(14):
        p.box(-60 + k * 7, 24, 32, 0.7, 40, 1, silver)
        p.box(-60 + k * 7, 44, 8, 0.9, 1.1, 22, white)
    for y in [17, 28]:
        p.box(-12, y, 32, 80, 5, 2, glass)
        p.box(-12, y, 34, 80, 1, 0.5, ice)
    for x in [41, 59]:
        p.tube(x, 16, 8, 8, 22, white, 16, 8, roof)
        for y in [31, 39]:
            p.pipe((x, y, 7), (x, y, 21), 2.4, yellow)
            p.pipe((x, y, 21), (22, y, 21), 2.4, yellow)
    p.light(49, 17, 33, 12400)
    p.light(-2, 49, 18, 4200)
    flush(key)


def waterworks(key):
    x, y = layout[key]
    p = Site(x, y / S, 0.49)
    for j in range(-7, 8):
        y = j * 10
        x = y * y / 280
        p.box(x, y, -5, 23, 10.5, 42, silver)
        p.box(x, y, 37, 25, 10.5, 2, white)
        p.box(x + 2, y, 39, 5, 10.5, 0.5, asphalt)
        p.box(x + 8, y, 39, 1, 1, 2.6, lamp)
        if abs(j) < 5:
            p.box(x + 12, y, 3, 1.4, 7, 27, dark)
            p.pipe((x + 12, y, 23), (x + 37, y, 0), 5, teal)
            p.pipe((x + 13, y, 25), (x + 38, y, 1), 2, ice)
    p.box(-5, 0, 40, 11, 79, 12, roof, white)
    for i in range(8):
        p.box(1, i * 10 - 36, 42, 1.3, 5.8, 5, lamp)
    p.tube(-4, 59, 36, 10, 17, white, 14, 10, teal)
    p.tube(-4, -59, 36, 10, 17, white, 14, 10, teal)
    p.light(37, 0, 18, 16000, (0.18, 0.6, 1))
    p.light(27, 47, 31, 6500)
    flush(key)


def turbines(key, group):
    for x, y, h, l in group:
        p = Site(x, y / S, 0.25)
        p.tube(0, 0, -1, 8, 8, dock, 12, 7, silver)
        p.tube(0, 0, 6, 4, 11, yellow, 12, 3)
        p.tube(0, 0, 15, 3, h - 15, white, 16, 1.55)
        p.box(0, -3, h - 2, 5, 11, 4, white)
        p.box(0, -3, h + 2, 1.2, 1.2, 1.1, hot)
        p.light(2, 4, 11, 1800)
        wind.append([x, y - h * C + 1.5, l])
        p.tube(0, 2, h - 2, 3.1, 4.2, white, 12)
    flush(key)


def wharf(key):
    x, y = layout[key]
    p = Site(x, y / S, 0.34)
    platform(p, 167, 109, 6)
    for i in range(9):
        for j in range(5):
            for k in range(pick([1, 2, 2, 3])):
                p.box(
                    i * 17 - 70,
                    j * 8 + 4,
                    7 + k * 5,
                    16,
                    7,
                    4.95,
                    pick([roof, red, teal, white, yellow, silver]),
                )
    for x in [-49, 2, 54]:
        for a in [-1, 1]:
            for b in [-1, 1]:
                p.pipe((x + a * 9, -26 + b * 16, 6), (x + a * 7, -26 + b * 9, 43), 2.9, yellow)
                p.pipe((x + a * 7, -26 + b * 9, 43), (x + a * 7, -21, 64), 1.8, yellow)
            p.pipe((x + a * 6, -21, 64), (x + a * 6, -92, 45), 0.84, silver)
            p.pipe((x + a * 6, -21, 64), (x + a * 6, 7, 45), 0.84, silver)
            p.box(x + a * 6, -46, 43, 2.7, 107, 3.2, yellow)
        p.box(x, -26, 42, 19, 25, 6, red, white)
        p.box(x, -54, 39, 12, 11, 6, dock)
        p.pipe((x, -55, 41), (x, -55, 22), 0.6, dark)
        p.box(x, -55, 21, 16, 3, 3, yellow)
        p.box(x, -21, 64, 2, 2, 2, hot)
        p.light(x, -11, 33, 8200)
    flush(key)


def city(key):
    x, y = layout[key]
    p = Site(x, y / S, 0.48)
    platform(p, 144, 100, 6)
    for x, y, h in [
        (-52, -35, 59),
        (-23, -28, 92),
        (14, -34, 147),
        (46, -28, 86),
        (-52, 2, 73),
        (-22, 8, 50),
        (9, 6, 98),
        (43, 11, 60),
        (-51, 33, 30),
        (-20, 36, 42),
        (8, 37, 38),
        (43, 37, 31),
    ]:
        w = rf(15, 24)
        building(p, x, y, 7, w, w, h, pick([glass, roof, dark]), True)
        if h > 90:
            building(p, x, y, h + 7, w * 0.63, w * 0.63, h * 0.19, glass, True)
        p.light(x - 8, y + 12, 19, 3800, pick([(0.3, 0.6, 1), (1, 0.5, 0.15)]))
    flush(key)


def industry(key):
    x, y = layout[key]
    p = Site(x, y / S, -0.37)
    platform(p, 151, 94)
    for i in [-1, 0, 1]:
        building(p, i * 42, 14, 8, 39, 48, 21 + 6 * (i == 0), silver)
        for j in range(-2, 3):
            p.box(i * 42 + 7 * j, 10, 30 + 6 * (i == 0), 0.9, 36, 1, teal)
    for i in range(3):
        p.tube(i * 25 - 58, -24, 7, 10, 22, white, 16, 10, teal)
        p.tube(i * 25 - 58, -24, 26, 10.4, 1.2, teal)
        p.tube(i * 25 - 58, -24, 29, 8, 2, silver)
    for i in range(2):
        p.tube(32 + i * 15, -28, 8, 5, 45, red, 12, 3.5)
        for k in range(4):
            p.tube(32 + i * 15, -28, 17 + 9 * k, 5 - 0.32 * k, 4, white)
    p.pipe((-60, -14, 14), (59, -14, 14), 3.3, yellow)
    for i in range(-5, 6):
        p.box(i * 13, -17, 7, 1.5, 10, 10, silver)
        p.box(i * 13, -16, 17, 1, 2, 2, lamp)
    p.light(0, -26, 24, 9100)
    flush(key)


def solar(key, csp):
    x, y = layout[key]
    p = Site(x, y / S, 0.36)
    if snow and csp:
        # A high solar receiver surrounded by concentric heliostat rings.
        mirror = [
            mat(c, 0.17, metal=0.61, rough=0.18) for c in ("39658b", "739db4", "dda463", "5c86ac", "5395bb")
        ]
        glow = mat("ffce81", 18)
        p.tube(0, 0, -2, 124, 7, dock, 72, 124, pave)
        p.tube(0, 0, 5, 19, 7, dark, 24, 17, white)
        p.tube(0, 0, 12, 8, 102, white, 18, 4)
        p.tube(0, 0, 111, 9, 4, dark, 16)
        p.tube(0, 0, 115, 7.4, 14, glow, 18)
        p.tube(0, 0, 129, 8, 2, silver, 18)
        p.light(0, 0, 126, 43500, (1, 0.49, 0.16), 15)
        for n in range(7):
            radius = 26 + n * 15.3
            count = round(radius * 0.45)
            for j in range(count):
                a = 2 * pi * j / count + n * 0.08
                u, v = cos(a) * radius, sin(a) * radius
                plate = Site(*p.at(u, v)[:2], a + 0.36)
                plate.box(0, 0, 6, 1.3, 1.3, 4, dark)
                plate.box(0, 0, 10, 11, 11.5, 0.9, white, pick(mirror))
                plate.box(0, 0, 10.9, 0.32, 11.4, 0.2, white)
                if j % 4 == 0 and n == 6:
                    plate.box(5, 0, 10.9, 1, 2, 0.8, lamp)
        flush(key)
        return
    platform(p, 154, 130, 5)
    if csp:
        p.tube(0, 0, 6, 8, 86, white, 14, 4)
        p.tube(0, 0, 89, 7, 10, lamp, 16)
        p.light(0, 0, 101, 16000)
    for i in range(-5, 6):
        for j in range(-5, 6):
            if csp and i * i + j * j < 3:
                continue
            p.box(i * 13, j * 11, 6, 1, 1, 5, silver)
            p.box(i * 13, j * 11, 10, 12, 9, 1, white, glass)
            p.box(i * 13, j * 11, 11, 0.5, 9, 0.3, teal)
    flush(key)


steam, wind, wind_ids, steam_ids = [], [], [], []
if not regional:
    station("B3", 114)
    station("B4", 150)
    station("B9", 109)
    thermal("B2")
    waterworks("B1")
    turbines(
        "B6",
        [
            (841, 142, 67, 36),
            (926, 115, 72, 39),
            (997, 176, 67, 37),
            (880, 200, 72, 39),
            (961, 235, 59, 32),
            (1059, 109, 51, 28),
            (1122, 162, 55, 31),
            (1088, 233, 52, 29),
        ],
    )
    wharf("B8")
    city("B7")
else:
    labels = {b["id"]: b["name"] for b in network["buses"]}
    units = {g["bus"]: g for g in network["generators"]}
    for key, (x, y) in layout.items():
        label = labels[key]
        gen = units.get(key, {})
        category = gen.get("type", "")
        if category in ("水电", "抽蓄发电"):
            waterworks(key)
        elif category == "风电":
            pts = [
                (x + a, y + b, h, h * 0.49)
                for a, b, h in [(-63, -12, 51), (7, -28, 61), (60, 21, 66), (-32, 42, 59)]
            ]
            turbines(key, pts)
            wind_ids.extend([gen["id"]] * len(pts))
        elif category in ("光伏", "光热"):
            solar(key, category == "光热")
        elif category in ("热电联产", "火电"):
            thermal(key)
            steam_ids.extend([gen["id"]] * 2)
        elif "港" in label:
            wharf(key)
        elif any(t in label for t in ("城", "会展", "医院", "中心")):
            city(key)
        elif category == "燃气" or any(t in label for t in ("园", "钢铁", "铝业", "冶炼", "工业", "制")):
            industry(key)
        else:
            station(key, 105 if key == "B9" else 116)
# Ferries & navigation lights
for x, y, rot in (
    []
    if snow
    else [
        (636, 485, -0.22),
        (856, 491, 0.36),
        (1205, 384, -0.5),
        (1136, 590, 0.41),
        (906, 95, 0.7),
        (709, 96, 0.3),
        (333, 257, 0.48),
        (457, 424, 0.8),
        (1175, 720, 0.57),
    ]
):
    if waterdist(x, y) > -2:
        continue
    p = Site(x, y / S, rot)
    p.box(0, 0, 0, 34, 10, 3, dark, white)
    p.box(-9, 0, 3, 9, 9, 6, white, roof)
    p.box(-5, 0, 7, 1, 9, 1, lamp)
    for i in range(3):
        p.box(i * 6 + 1, 0, 3, 5, 9, 3, pick([red, roof, teal]))
    p.light(-7, 0, 10, 920)
    for side in [-1, 1]:
        p.pipe((-16, side * 4, 0.3), (-47, side * 11, 0.3), 0.68, spark)
flush("Shipping")
if "portraits" in args:
    scene.render.resolution_x = 760
    scene.render.resolution_y = 410
    scene.render.film_transparent = True
    scene.render.image_settings.color_mode = "RGBA"
    scene.view_settings.exposure = 1.12
    tilt = 25 * pi / 180
    cam.rotation_euler = (pi / 2 - tilt, 0, 0)
    for x, y, h, l in [
        (841, 142, 67, 36),
        (926, 115, 72, 39),
        (997, 176, 67, 37),
        (880, 200, 72, 39),
        (961, 235, 59, 32),
        (1059, 109, 51, 28),
        (1122, 162, 55, 31),
        (1088, 233, 52, 29),
    ]:
        p = Site(x, y / S, 0.25)
        o = rf(-1, 1)
        for j in range(3):
            ang = o + j * 2 * pi / 3
            p.pipe((0, 3, h), (l * cos(ang), 3, h + l * sin(ang)), 2.6, white)
            p.pipe((0, 3, h), (l * 0.48 * cos(ang), 3, h + l * 0.48 * sin(ang)), 3.8, silver)
    flush("Blades")
    portrait = {"ridge": ("B1", "Bcsp", 34, 350), "plains": ("B10", "Bpv", 8, 205)}.get(style)
    if regional and not portrait:
        raise ValueError(f"Portrait set not defined for {style}")
    for k, (x, y) in layout.items():
        if portrait and portrait[0] != k:
            continue
        if k == "B5":
            continue
        if k == "B4":
            x = 595
        if k == "B6":
            x = 971
        for obj in scene.objects:
            if obj.type == "MESH":
                obj.hide_render = obj.name != k and not (obj.name == "Blades" and k == "B6")
        height = {"B2": 48, "B6": 48, "B7": 82, "B1": 24}.get(k, 31)
        if portrait:
            height = portrait[2]
        cam.location = (x, -y / S - 2400 * cos(tilt), 2400 * sin(tilt) + height)
        cam.data.ortho_scale = {"B2": 343, "B1": 222, "B6": 415, "B7": 440, "B8": 273}.get(k, 208)
        if portrait:
            cam.data.ortho_scale = portrait[3]
        scene.render.filepath = str(out / ((portrait[1] if portrait else k) + ".png"))
        bpy.ops.render.render(write_still=True)
    sys.exit(0)
scene.use_nodes = True
tree = scene.node_tree
tree.nodes.clear()
rl = tree.nodes.new("CompositorNodeRLayers")
glow = tree.nodes.new("CompositorNodeGlare")
glow.glare_type = "FOG_GLOW"
glow.quality = "HIGH"
glow.threshold = 1.3
glow.size = 7 if res < 2 else 8
glow.mix = -0.27
comp = tree.nodes.new("CompositorNodeComposite")
tree.links.new(rl.outputs["Image"], glow.inputs["Image"])
tree.links.new(glow.outputs[0], comp.inputs[0])
scene.render.image_settings.file_format = "PNG"
scene.render.filepath = str(out / (style + str(res) + ".png"))
bpy.ops.render.render(write_still=True)

# Publish matching projected tracks only after rendering succeeds.
if regional:
    motion = root / "web/src/scenes"
    motion.mkdir(parents=True, exist_ok=True)
    (motion / (style + ".json")).write_text(
        json.dumps(
            dict(steam=steam, wind=wind, routes=routes, windIDs=wind_ids, steamIDs=steam_ids),
            separators=(",", ":"),
        )
    )
else:
    (root / "web/src/scene.json").write_text(json.dumps(dict(steam=steam, wind=wind, routes=routes)))

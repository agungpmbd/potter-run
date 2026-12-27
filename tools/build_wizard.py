# Builds the young wizard and exports assets/models/wizard.glb, plus preview pictures.
#
#   /Applications/Blender.app/Contents/MacOS/Blender --background --factory-startup \
#       --python tools/build_wizard.py -- [folder for previews]
#
# All coordinates are the game's: x to his right, y up, and he faces -z. The model is split
# into named joints (head, shoulderR, elbowR, ...) that js/wizard.js moves.
import math
import os
import random
import sys

import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'assets', 'models', 'wizard.glb')
args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
PREVIEW = args[0] if args else None
rnd = random.Random(7)

SKIN, SKIN_WARM, SKIN_DEEP = 0xD09365, 0xD98663, 0xAF6E45
HAIR, HAIR_LIGHT = 0x141118, 0x2A2531
ROBE, ROBE_DARK, LINING = 0x23285A, 0x1A1E46, 0x7A4BB5
TEAL, TEAL_LIGHT, GOLD, CREAM = 0x1FA0B4, 0x35B9C8, 0xF0B13C, 0xF6EFE2

bpy.ops.wm.read_factory_settings(use_empty=True)


# ---------- small maths helpers ----------
def lin(hex_):
    c = np.array([(hex_ >> 16) & 255, (hex_ >> 8) & 255, hex_ & 255]) / 255
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def smooth(a, b, x):
    t = np.clip((np.asarray(x, float) - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def mix(a, b, t):
    return a + (b - a) * np.asarray(t)[..., None]


def unit(v):
    v = np.asarray(v, float)
    return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)


def to_blender(v):
    v = np.asarray(v, float)
    return np.stack([v[..., 0], -v[..., 2], v[..., 1]], -1)


# ---------- parts: geometry collected per joint and per material ----------
parts = {}


def add(node, mat, verts, faces, color):
    verts = np.asarray(verts, float)
    color = lin(color) if isinstance(color, int) else np.asarray(color, float)
    if color.ndim == 1:
        color = np.repeat(color[None], len(verts), 0)
    p = parts.setdefault((node, mat), [[], [], [], 0])
    p[0].append(verts)
    p[1] += [tuple(i + p[3] for i in f) for f in faces]
    p[2].append(color)
    p[3] += len(verts)


def grid_faces(rows, cols, wrap=True):
    out = []
    for i in range(rows - 1):
        for j in range(cols if wrap else cols - 1):
            k = (j + 1) % cols
            out.append((i * cols + j, i * cols + k, (i + 1) * cols + k, (i + 1) * cols + j))
    return out


def sphere_dirs(seg, rings):
    th = np.linspace(0, math.pi, rings)[:, None]
    ph = np.linspace(0, 2 * math.pi, seg, endpoint=False)[None]
    return np.stack([np.sin(th) * np.cos(ph), np.cos(th) * np.ones_like(ph), np.sin(th) * np.sin(ph)], -1).reshape(-1, 3)


def rot(v, x=0, y=0, z=0):
    cx, sx, cy, sy, cz, sz = math.cos(x), math.sin(x), math.cos(y), math.sin(y), math.cos(z), math.sin(z)
    m = np.array([[1, 0, 0], [0, cx, -sx], [0, sx, cx]]) @ np.array([[cy, 0, sy], [0, 1, 0], [-sy, 0, cy]]) @ np.array([[cz, -sz, 0], [sz, cz, 0], [0, 0, 1]])
    return np.asarray(v) @ m.T


# power 1 is an ellipsoid, smaller values approach a box with rounded edges
def blob(node, mat, at, size, color, power=1.0, seg=16, rings=11, r=(0, 0, 0)):
    d = sphere_dirs(seg, rings)
    v = np.sign(d) * np.abs(d) ** power * np.asarray(size)
    add(node, mat, rot(v, *r) + np.asarray(at), grid_faces(rings, seg), color)


def lathe(node, mat, profile, color, seg=28, at=(0, 0, 0), scale=(1, 1, 1), r=(0, 0, 0)):
    pr = np.asarray(profile, float)
    a = np.linspace(0, 2 * math.pi, seg, endpoint=False)
    v = np.stack([pr[:, None, 0] * np.cos(a), np.repeat(pr[:, None, 1], seg, 1), pr[:, None, 0] * np.sin(a)], -1).reshape(-1, 3)
    add(node, mat, rot(v * np.asarray(scale), *r) + np.asarray(at), grid_faces(len(pr), seg), color)


def curve(points, steps):
    p = np.asarray(points, float)
    if len(p) == 2:
        return p[0] + (p[1] - p[0]) * np.linspace(0, 1, steps)[:, None]
    q = np.vstack([2 * p[0] - p[1], p, 2 * p[-1] - p[-2]])
    out = []
    for t in np.linspace(0, len(p) - 1, steps):
        i = min(int(t), len(p) - 2)
        f = t - i
        a, b, c, d = q[i:i + 4]
        out.append(0.5 * (2 * b + (c - a) * f + (2 * a - 5 * b + 4 * c - d) * f * f + (3 * b - a - 3 * c + d) * f ** 3))
    return np.array(out)


# Tube along points. `flat` squashes it along `up`, which turns it into a lock of hair or a lip.
def tube(node, mat, points, radii, color, sides=8, steps=10, flat=1.0, up=None):
    c = curve(points, steps)
    r = np.interp(np.linspace(0, 1, steps), np.linspace(0, 1, len(radii)), radii)
    tan = unit(np.gradient(c, axis=0))
    ref = np.asarray(up if up is not None else [0.02, 1, 0.03], float)
    ref = np.repeat(ref[None], steps, 0) if ref.ndim == 1 else ref
    side = unit(np.cross(tan, ref))
    nor = unit(np.cross(side, tan))
    a = np.linspace(0, 2 * math.pi, sides, endpoint=False)
    v = c[:, None] + r[:, None, None] * (side[:, None] * np.cos(a)[None, :, None] + nor[:, None] * np.sin(a)[None, :, None] * flat)
    f = grid_faces(steps, sides)
    f.append(tuple(range(sides))[::-1])
    f.append(tuple((steps - 1) * sides + i for i in range(sides)))
    if isinstance(color, tuple):
        color = np.repeat(mix(lin(color[0]), lin(color[1]), np.linspace(0, 1, steps)), sides, 0)
    add(node, mat, v.reshape(-1, 3), f, color)


# ---------- head ----------
# Point on the head for a direction seen from its centre: round cheeks, small chin, full back.
def skull(d):
    d = unit(d)
    p = d * np.array([0.425, 0.455, 0.42])
    low, front = np.clip(-d[..., 1], 0, 1), np.clip(-d[..., 2], 0, 1)
    p[..., 0] *= 1 - 0.24 * low ** 2.2
    p[..., 2] *= 1 - 0.16 * low ** 2 * (1 - front)
    for s in (-1, 1):
        k = np.exp(-np.sum((d - unit([s * 0.62, -0.34, -0.72])) ** 2, -1) / 0.10)
        p += d * (k * 0.024)[..., None]
    p += d * (np.exp(-np.sum((d - unit([0, -0.82, -0.62])) ** 2, -1) / 0.05) * 0.022)[..., None]
    p += d * (np.exp(-(d[..., 0] / 0.085) ** 2 - ((d[..., 1] + 0.10) / 0.13) ** 2) * (front > 0) * 0.020)[..., None]
    return p


# How much hair grows at a direction: 0 is bare skin, 1 is full. The low, slow ramp at the
# sides and the nape is the fade.
def hairline(d):
    d = unit(d)
    az = np.abs(np.degrees(np.arctan2(d[..., 0], -d[..., 2])))
    start = np.interp(az, [0, 24, 42, 56, 68, 84, 98, 112, 130, 180], [0.52, 0.53, 0.47, 0.30, 0.05, -0.02, 0.06, -0.20, -0.46, -0.56])
    ramp = np.interp(az, [0, 42, 60, 80, 180], [0.05, 0.08, 0.30, 0.44, 0.50])
    return np.clip((d[..., 1] - start) / ramp, 0, 1)


SEG, RINGS = 100, 76
dirs = sphere_dirs(SEG, RINGS)
head_v = skull(dirs)
grow = hairline(dirs)
col = np.repeat(lin(SKIN)[None], len(dirs), 0)
for s in (-1, 1):
    blush = np.exp(-np.sum((dirs - unit([s * 0.56, -0.26, -0.78])) ** 2, -1) / 0.045)
    col = mix(col, lin(SKIN_WARM), blush * 0.75)
col = mix(col, lin(SKIN_DEEP), smooth(-0.6, -0.95, dirs[:, 1]) * 0.6)
col = mix(col, lin(HAIR), smooth(0, 0.62, grow))
top = smooth(0.35, 0.95, grow) * smooth(0.10, 0.62, dirs[:, 1])
hair_v = head_v + dirs * (0.016 * smooth(0.15, 0.8, grow) + 0.040 * top)[:, None]
add('head', 'skin', hair_v, grid_faces(RINGS, SEG), col)
bvh = BVHTree.FromPolygons([Vector(v) for v in head_v], grid_faces(RINGS, SEG))


# Point on the face at (x, y), lifted off the skin by `lift`.
def face(x, y, lift=0.0):
    hit, normal, _, _ = bvh.ray_cast(Vector((x, y, -2)), Vector((0, 0, 1)))
    n = np.array(normal)
    return np.array(hit) + (n if n[2] < 0 else -n) * lift


# A thin domed patch that follows the face, filling the area between two curves.
def patch(mat, xs, low, high, color, lift, dome=0.0, rows=7):
    v, c = [], []
    for j in range(rows):
        f = j / (rows - 1)
        for i, x in enumerate(xs):
            edge = (1 - (2 * f - 1) ** 2) * (1 - (2 * i / (len(xs) - 1) - 1) ** 2)
            y = low[i] + (high[i] - low[i]) * f
            v.append(face(x, y, lift + dome * edge))
            c.append(color(x, y) if callable(color) else lin(color))
    n = len(xs)
    faces = [(j * n + i, (j + 1) * n + i, (j + 1) * n + i + 1, j * n + i + 1) for j in range(rows - 1) for i in range(n - 1)]
    add('head', mat, v, faces, np.array(c))


for s in (-1, 1):
    cx, cy, w = s * 0.160, -0.010, 0.090
    u = np.linspace(-1, 1, 21)
    xs = cx + u * w
    out = u * s                                     # +1 is the outer corner
    high = cy + 0.084 * (1 - np.abs(u) ** 2.5) + 0.012 * out
    low = cy - 0.056 * (1 - np.abs(u) ** 2.5) + 0.012 * out
    patch('gloss', xs, low, high, 0xFBF7F2, 0.004, 0.010, 9)

    def disc(r, at, color, lift, tall=1.12):
        dx = np.linspace(-r, r, 17)
        px = at[0] + dx
        half = np.sqrt(np.maximum(r * r - dx * dx, 0)) * tall
        hi, lo = np.interp(px, xs, high), np.interp(px, xs, low)
        patch('gloss', px, np.clip(at[1] - half, lo, hi), np.clip(at[1] + half, lo, hi), color, lift, 0.004, 9)

    eye = (cx - s * 0.004, cy + 0.012)
    disc(0.066, eye, 0x2A1509, 0.0135)
    disc(0.058, eye, lambda x, y: mix(lin(0x7A431F), lin(0x35190B), smooth(-0.045, 0.03, y - cy)), 0.0155)
    disc(0.034, eye, 0x0A0608, 0.0175)
    for hx, hy, hr in ((0.019, 0.026, 0.0145), (-0.018, -0.020, 0.0075)):
        blob('head', 'white', face(eye[0] + hx, eye[1] + hy, 0.021), (hr, hr * 1.1, 0.004), 0xFFFFFF, seg=10, rings=7)
    # upper lash line, soft crease above it, and a hint of the lower lid
    line = [face(x, y, 0.012) for x, y in zip(xs, high)]
    tube('head', 'hair', line, [0.003, 0.006, 0.0075, 0.0085, 0.004], 0x1D1412, 6, 18)
    tube('head', 'skin', [face(x, y + 0.021, 0.002) for x, y in zip(xs[2:-2], high[2:-2])], [0.001, 0.004, 0.001], SKIN_DEEP, 5, 14)
    tube('head', 'skin', [face(x, y - 0.004, 0.003) for x, y in zip(xs[2:-2], low[2:-2])], [0.002, 0.006, 0.002], SKIN_WARM, 5, 14)
    # neat eyebrow
    brow = [face(s * x, y, 0.008) for x, y in ((0.072, 0.136), (0.122, 0.154), (0.186, 0.154), (0.250, 0.122))]
    tube('head', 'hair', brow, [0.011, 0.018, 0.016, 0.004], 0x1C1518, 8, 14, flat=0.35, up=[0, 0, -1])
    # ear, with a darker hollow
    blob('head', 'skin', (s * 0.432, -0.035, 0.035), (0.036, 0.108, 0.070), SKIN, seg=16, rings=12, r=(0.12, s * 0.35, s * -0.10))
    blob('head', 'skin', (s * 0.452, -0.028, 0.012), (0.020, 0.070, 0.040), SKIN_DEEP, seg=12, rings=9, r=(0.12, s * 0.35, s * -0.10))
    blob('head', 'skin', face(s * 0.031, -0.098, 0.004), (0.022, 0.018, 0.020), SKIN, seg=10, rings=8)

blob('head', 'skin', face(0, -0.086, 0.004), (0.041, 0.034, 0.036), SKIN, seg=14, rings=10)

# wide smile with a row of teeth
mx = np.linspace(-0.138, 0.138, 25)
mu = mx / 0.138
upper = -0.176 + 0.020 * mu ** 2
lower = -0.242 + 0.086 * np.abs(mu) ** 2.2
lower = np.minimum(lower, upper)
patch('gloss', mx, lower, upper, 0x5E1520, 0.004)
patch('gloss', mx[2:-2], np.maximum(upper - 0.034, lower)[2:-2], (upper - 0.002)[2:-2], 0xFFFBF3, 0.007)
patch('gloss', mx[7:-7], lower[7:-7] + 0.002, (lower + 0.020 * (1 - (mu / 0.5) ** 2).clip(0))[7:-7] + 0.002, 0xD8626A, 0.007)
tube('head', 'skin', [face(x, y, 0.005) for x, y in zip(mx, upper)], [0.003, 0.006, 0.0075, 0.006, 0.003], 0xB0664A, 6, 20)
tube('head', 'skin', [face(x, y, 0.005) for x, y in zip(mx, lower)], [0.003, 0.008, 0.012, 0.008, 0.003], 0xC27558, 6, 20)
# hair: combed locks laid over the thickened top of the head
def lock(root, comb, length, width, lift, rise=0.0, shade=0.0):
    pts, ups = [], []
    p, d = skull(np.asarray(root, float)), unit(root)
    way = np.asarray(comb, float)
    for i in range(6):
        f = i / 5
        ups.append(d)
        pts.append(skull(d) + d * (lift * np.interp(f, [0, 0.35, 0.75, 1], [0.35, 1, 0.92, 0.95 if rise else 0.30])) + np.array([0, rise * f ** 2, -rise * 0.35 * f ** 2]))
        step = unit(way - d * np.dot(way, d))
        d = unit(d + step * (length / 5) / 0.43)
    up = np.array([np.interp(np.linspace(0, 5, 8), range(6), np.array(ups)[:, k]) for k in range(3)]).T
    base = mix(lin(HAIR), lin(HAIR_LIGHT), shade)
    tones = np.repeat(mix(base, lin(HAIR_LIGHT), np.linspace(0, 0.35, 8)), 6, 0)
    c = curve(pts, 8)
    r = np.interp(np.linspace(0, 1, 8), [0, 0.25, 0.65, 1], [width * 0.7, width, width * 0.8, width * 0.12])
    tan = unit(np.gradient(c, axis=0))
    side = unit(np.cross(tan, up))
    nor = unit(np.cross(side, tan))
    a = np.linspace(0, 2 * math.pi, 6, endpoint=False)
    v = c[:, None] + r[:, None, None] * (side[:, None] * np.cos(a)[None, :, None] + nor[:, None] * np.sin(a)[None, :, None] * 0.42)
    f = grid_faces(8, 6) + [tuple(range(6))[::-1], tuple(42 + i for i in range(6))]
    add('head', 'hair', v.reshape(-1, 3), f, tones)


def ball(az, el):
    a, e = math.radians(az), math.radians(el)
    return np.array([math.sin(a) * math.cos(e), math.sin(e), -math.cos(a) * math.cos(e)])


# From the crown forwards, swept to his right (+x). Long and nearly parallel, so they read as combed.
for el, count, first, last, length, lift in ((84, 9, -150, 150, 0.36, 0.066), (72, 11, -95, 85, 0.36, 0.072), (60, 11, -70, 42, 0.32, 0.074), (50, 10, -54, 14, 0.27, 0.074)):
    for i in range(count):
        az = first + (last - first) * i / (count - 1) + rnd.uniform(-3, 3)
        lock(ball(az, el + rnd.uniform(-3, 3)), (0.70 + rnd.uniform(-0.06, 0.06), 0.25, -0.85), length * rnd.uniform(0.9, 1.1), 0.050 * rnd.uniform(0.85, 1.1), lift, 0.0, rnd.uniform(0, 0.45))
# The fringe: lifted off the forehead and swept up, shorter towards his right temple
for i in range(15):
    f = i / 14
    lock(ball(-42 + 70 * f + rnd.uniform(-2, 2), 45 - 3 * abs(2 * f - 1)), (1.0, 0.75, -0.80), 0.19 - 0.05 * f, 0.043, 0.074, 0.075 + 0.030 * f, rnd.uniform(0, 0.5))
# Above the ears: combed back, ending before the fade
for s in (-1, 1):
    for el, count, length, lift in ((62, 5, 0.26, 0.062), (50, 6, 0.24, 0.052), (39, 6, 0.20, 0.038), (29, 5, 0.15, 0.024)):
        for i in range(count):
            lock(ball(s * ((46 if el > 45 else 60) + (48 if el > 45 else 34) * i / (count - 1) + rnd.uniform(-3, 3)), el + rnd.uniform(-3, 3)), (s * 0.35, -0.55, 0.80), length, 0.040, lift, 0.0, rnd.uniform(0, 0.45))
# Back of the head: short hair falling from the crown, closer and flatter towards the nape
for el, count, length, lift, width in ((80, 9, 0.34, 0.062, 0.050), (66, 14, 0.32, 0.058, 0.046), (52, 17, 0.28, 0.048, 0.042), (39, 19, 0.24, 0.036, 0.038), (27, 18, 0.16, 0.024, 0.034)):
    for i in range(count):
        az = (84 if el > 30 else 108) + (192 if el > 30 else 144) * i / (count - 1) + rnd.uniform(-3, 3)
        lock(ball(az, el + rnd.uniform(-4, 4)), (0.14 + rnd.uniform(-0.08, 0.08), -1, 0.10), length * rnd.uniform(0.9, 1.1), width, lift, 0.0, rnd.uniform(0, 0.45))

# ---------- body (joint origins match js/wizard.js) ----------
JOINTS = {
    'body': (None, (0, 0, 0)), 'torso': ('body', (0, 0, 0)), 'head': ('body', (0, 1.66, 0)),
    'hipL': ('body', (-0.17, 0.56, 0)), 'hipR': ('body', (0.17, 0.56, 0)),
    'kneeL': ('hipL', (0, -0.27, 0)), 'kneeR': ('hipR', (0, -0.27, 0)),
    'shoulderL': ('body', (-0.28, 1.17, 0)), 'shoulderR': ('body', (0.28, 1.17, 0)),
    'elbowL': ('shoulderL', (0, -0.28, 0)), 'elbowR': ('shoulderR', (0, -0.28, 0)),
    'wandTip': ('elbowR', (0, -0.33, -0.60)),
}
lathe('torso', 'cloth', [(0.415, 0.50), (0.418, 0.54), (0.40, 0.64), (0.372, 0.74), (0.345, 0.86), (0.315, 1.0), (0.29, 1.10), (0.245, 1.18), (0.16, 1.26), (0.10, 1.29)], ROBE, 36, scale=(1, 1, 0.8))


def front(x, y):                                    # z of the robe's front at a height
    r = np.interp(y, [0.50, 0.64, 0.74, 0.86, 1.0, 1.10, 1.18, 1.26], [0.415, 0.40, 0.372, 0.345, 0.315, 0.29, 0.245, 0.16])
    return -0.8 * math.sqrt(max(r * r - x * x, 0.0))


def panel(mat, rows, color, lift):                  # rows of (y, left x, right x)
    v = []
    for y, a, b in rows:
        for k in range(7):
            x = a + (b - a) * k / 6
            v.append((x, y, front(x, y) - lift))
    f = [(j * 7 + i, j * 7 + i + 1, (j + 1) * 7 + i + 1, (j + 1) * 7 + i) for j in range(len(rows) - 1) for i in range(6)]
    add('torso', mat, v, f, color)


panel('cloth', [(0.80, -0.012, 0.012), (0.90, -0.05, 0.05), (1.02, -0.085, 0.085), (1.12, -0.11, 0.11), (1.20, -0.12, 0.12)], CREAM, 0.006)
for y in (0.90, 0.99, 1.08):                         # shirt buttons
    blob('torso', 'gloss', (0, y, front(0, y) - 0.010), (0.014, 0.014, 0.008), GOLD, 1, 10, 7)
for s in (-1, 1):                                   # lapels in the lining colour
    tube('torso', 'cloth', [(s * x, y, front(x, y) - 0.010) for x, y in ((0.010, 0.79), (0.055, 0.90), (0.092, 1.02), (0.120, 1.14), (0.125, 1.21))], [0.016, 0.022, 0.024, 0.022], LINING, 8, 12, flat=0.6, up=[0, 0, -1])
tube('torso', 'cloth', [(0, y, front(0, y) - 0.004) for y in (0.51, 0.60, 0.69)], [0.010, 0.010], ROBE_DARK, 6, 8)
# a crescent moon pinned to the robe
for k in range(9):
    q = math.radians(50 + 260 * k / 8)
    x, y, r = -0.17 + 0.030 * math.cos(q), 0.985 + 0.034 * math.sin(q), 0.006 + 0.009 * math.sin(math.pi * k / 8)
    blob('torso', 'gloss', (x, y, front(x, y) - 0.008), (r * 1.1, r * 1.1, 0.008), GOLD, 1, 10, 7, r=(0, 0.45, 0))
# belt
a = np.linspace(0, 2 * math.pi, 40, endpoint=False)
belt = np.stack([np.cos(a) * 0.378, np.full_like(a, 0.735), np.sin(a) * 0.302], -1)
prof = [(-0.012, -0.040), (0.010, -0.038), (0.014, 0), (0.010, 0.038), (-0.012, 0.040)]
add('torso', 'gloss', np.concatenate([belt * [1 + r / 0.35, 1, 1 + r / 0.35] + [0, y, 0] for r, y in prof]), grid_faces(5, 40), 0x5B3420)
blob('torso', 'gloss', (0, 0.735, -0.318), (0.062, 0.052, 0.018), GOLD, 0.35, 16, 11)
blob('torso', 'gloss', (0, 0.735, -0.330), (0.036, 0.028, 0.012), 0x5B3420, 0.35, 12, 9)
# neck and knitted scarf, in two shades of one colour
lathe('torso', 'skin', [(0.13, 1.20), (0.12, 1.30), (0.12, 1.40)], SKIN, 16)
SCARF = 72
ring_v, ring_c = [], []
for i in range(SCARF):
    t = 2 * math.pi * i / SCARF
    stripe = int(i / SCARF * 12) % 2
    for k in range(10):
        q = 2 * math.pi * k / 10
        fold = 1 + 0.06 * math.sin(3 * q + 2 * t)
        r = 0.225 + math.cos(q) * 0.098 * fold
        ring_v.append((math.cos(t) * r, 1.255 + math.sin(q) * 0.105 * fold - 0.022 * math.sin(-t), math.sin(t) * r * 0.96))
        ring_c.append(lin(TEAL_LIGHT if stripe else TEAL))
ring_f = [(i * 10 + k, i * 10 + (k + 1) % 10, ((i + 1) % SCARF) * 10 + (k + 1) % 10, ((i + 1) % SCARF) * 10 + k) for i in range(SCARF) for k in range(10)]
add('torso', 'cloth', ring_v, ring_f, np.array(ring_c))

for side, s in (('L', -1), ('R', 1)):
    hip, knee, shoulder, elbow = ('%s%s' % (n, side) for n in ('hip', 'knee', 'shoulder', 'elbow'))
    lathe(hip, 'cloth', [(0.02, 0.06), (0.11, 0.05), (0.14, 0), (0.135, -0.12), (0.118, -0.27), (0.02, -0.33)], 0x3A3F5C, 16)
    lathe(knee, 'cloth', [(0.02, 0.05), (0.115, 0.02), (0.118, -0.05), (0.104, -0.16)], 0x3A3F5C, 16)
    lathe(knee, 'cloth', [(0.10, -0.115), (0.122, -0.12), (0.124, -0.155), (0.12, -0.19), (0.10, -0.195)], TEAL, 16)
    lathe(knee, 'cloth', [(0.125, -0.145), (0.127, -0.155), (0.125, -0.165)], GOLD, 16)
    blob(knee, 'gloss', (0, -0.228, -0.055), (0.112, 0.085, 0.190), 0x6B3D22, 0.75, 18, 12)
    blob(knee, 'gloss', (0, -0.295, -0.058), (0.122, 0.026, 0.202), 0x2B1A12, 0.5, 18, 9)
    # sleeve, turned-back cuff in the lining colour, hand
    lathe(shoulder, 'cloth', [(0.02, 0.105), (0.075, 0.09), (0.112, 0.045), (0.122, -0.02), (0.118, -0.14), (0.122, -0.28), (0.02, -0.33)], ROBE, 18)
    lathe(elbow, 'cloth', [(0.02, 0.05), (0.10, 0.035), (0.118, -0.03), (0.135, -0.14), (0.166, -0.245)], ROBE, 20)
    lathe(elbow, 'cloth', [(0.160, -0.215), (0.176, -0.225), (0.182, -0.262), (0.172, -0.278), (0.150, -0.270), (0.11, -0.21), (0.04, -0.20)], LINING, 20)
    lathe(elbow, 'skin', [(0.052, -0.16), (0.055, -0.30)], SKIN, 12)
    blob(elbow, 'skin', (0, -0.335, 0.004), (0.070, 0.072, 0.082), SKIN, 0.9, 14, 10)
    for k in range(4):
        z = -0.052 + k * 0.034
        tube(elbow, 'skin', [(s * 0.030, -0.370, z), (s * -0.012, -0.402, z), (s * -0.052, -0.376, z), (s * -0.050, -0.344, z)], [0.021, 0.022, 0.020, 0.015], SKIN, 7, 8)
    tube(elbow, 'skin', [(s * -0.040, -0.300, -0.050), (s * -0.066, -0.330, -0.078), (s * -0.040, -0.366, -0.086)], [0.024, 0.023, 0.016], SKIN, 7, 7)

tube('elbowR', 'gloss', [(0, -0.352, 0.15), (0, -0.358, 0.02), (0, -0.352, -0.20), (0, -0.330, -0.57)], [0.032, 0.036, 0.024, 0.013], 0x5A341D, 10, 14)
for z, y, r in ((0.145, -0.352, 0.040), (0.10, -0.355, 0.038), (-0.105, -0.355, 0.037)):
    blob('elbowR', 'gloss', (0, y, z), (r, r, 0.014), 0x8A5A2C, seg=12, rings=8)
blob('elbowR', 'glow', (0, -0.33, -0.59), (0.048, 0.048, 0.048), 0xFFC65A, seg=14, rings=10)

# ---------- into Blender ----------
ROUGH = {'skin': 0.66, 'hair': 0.6, 'cloth': 0.86, 'gloss': 0.28, 'white': 0.2, 'glow': 0.5}
materials = {}
for name, rough in ROUGH.items():
    m = materials[name] = bpy.data.materials.new(name)
    m.use_nodes = True
    n = m.node_tree.nodes
    bsdf = next(x for x in n if x.type == 'BSDF_PRINCIPLED')
    vc = n.new('ShaderNodeVertexColor')
    vc.layer_name = 'Color'
    m.node_tree.links.new(vc.outputs['Color'], bsdf.inputs['Base Color'])
    bsdf.inputs['Roughness'].default_value = rough
    if name in ('glow', 'white'):
        bsdf.inputs['Emission Color'].default_value = (1, 0.56, 0.1, 1) if name == 'glow' else (1, 1, 1, 1)
        bsdf.inputs['Emission Strength'].default_value = 3 if name == 'glow' else 0.6


def make(name, node, mat, verts, faces, colors):
    me = bpy.data.meshes.new(name)
    me.from_pydata(to_blender(verts).tolist(), [], faces)
    attr = me.color_attributes.new('Color', 'FLOAT_COLOR', 'POINT')
    attr.data.foreach_set('color', np.hstack([colors, np.ones((len(colors), 1))]).ravel())
    me.materials.append(materials[mat])
    me.validate()
    import bmesh
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)
    if name not in ('head.gloss', 'torso.cloth'):
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me)
    bm.free()
    me.shade_smooth()
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    ob.parent = nodes[node]
    return ob


nodes = {}
for name, (parent, at) in JOINTS.items():
    e = nodes[name] = bpy.data.objects.new(name, None)
    bpy.context.scene.collection.objects.link(e)
    e.location = to_blender(np.array(at))
    if parent:
        e.parent = nodes[parent]
tris = 0
for (node, mat), (v, f, c, _) in parts.items():
    ob = make('%s.%s' % (node, mat), node, mat, np.concatenate(v), f, np.concatenate(c))
    ob.data.calc_loop_triangles()
    tris += len(ob.data.loop_triangles)

os.makedirs(os.path.dirname(OUT), exist_ok=True)
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', export_yup=True, export_apply=True, export_animations=False,
                          export_cameras=False, export_lights=False, export_vertex_color='MATERIAL', export_texcoords=False)
print('WIZARD', OUT, os.path.getsize(OUT), 'bytes', tris, 'triangles')

# ---------- previews ----------
if PREVIEW:
    os.makedirs(PREVIEW, exist_ok=True)
    # The game adds the moving cloth itself, so the pictures get a still stand-in.
    parts.clear()
    lathe('body', 'cloth', [(0.40, 0.66), (0.44, 0.50), (0.52, 0.24)], ROBE, 28, scale=(1, 1, 0.82))
    rows = [(1.2 - 0.95 * f, 0.28 + 0.30 * f, 0.17 + 0.22 * f) for f in np.linspace(0, 1, 9)]
    cv = [((k / 8 * 2 - 1) * w, y, z + 0.14 * math.cos((k / 8 - 0.5) * math.pi)) for y, w, z in rows for k in range(9)]
    cf = [(j * 9 + i, j * 9 + i + 1, (j + 1) * 9 + i + 1, (j + 1) * 9 + i) for j in range(8) for i in range(8)]
    add('body', 'cloth', cv, cf, ROBE)
    for (node, mat), (v, f, c, _) in parts.items():
        make('preview', node, mat, np.concatenate(v), f, np.concatenate(c))
    nodes['shoulderR'].rotation_euler = (math.radians(48), math.radians(-28), 0)
    nodes['shoulderL'].rotation_euler = (0, math.radians(12), 0)
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.samples = 40
    sc.cycles.use_denoising = True
    sc.view_settings.view_transform = 'Standard'
    sc.render.resolution_x, sc.render.resolution_y = 640, 760
    world = sc.world = bpy.data.worlds.new('w')
    world.use_nodes = True
    world.node_tree.nodes['Background'].inputs[0].default_value = (0.20, 0.24, 0.36, 1)
    target = bpy.data.objects.new('aim', None)
    sc.collection.objects.link(target)

    def aim(ob):
        k = ob.constraints.new('TRACK_TO')
        k.target, k.track_axis, k.up_axis = target, 'TRACK_NEGATIVE_Z', 'UP_Y'

    for at, power, colour in (((1.8, 3.2, -3.0), 170, (1, 0.93, 0.82)), ((-3, 2.0, -1.2), 60, (0.75, 0.85, 1)), ((0.6, 3.2, 3.2), 190, (1, 0.86, 0.68))):
        d = bpy.data.lights.new('l', 'AREA')
        d.energy, d.color, d.size = power, colour, 1.6
        o = bpy.data.objects.new('l', d)
        o.location = to_blender(np.array(at, float))
        sc.collection.objects.link(o)
        aim(o)
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    sc.collection.objects.link(cam)
    sc.camera = cam
    cam.data.lens = 60
    aim(cam)
    for name, eye_at, look, res in (
            ('face', (0.55, 1.75, -2.1), (0, 1.62, 0), (640, 640)), ('front', (0.9, 1.35, -4.3), (0, 1.03, 0), (560, 760)),
            ('back', (0.7, 2.0, 4.2), (0, 1.05, 0), (560, 760)), ('side', (2.3, 1.75, -0.2), (0, 1.62, 0), (640, 640))):
        cam.location = to_blender(np.array(eye_at))
        target.location = to_blender(np.array(look, float))
        sc.render.resolution_x, sc.render.resolution_y = res
        sc.render.filepath = os.path.join(PREVIEW, 'wizard-%s.png' % name)
        bpy.ops.render.render(write_still=True)

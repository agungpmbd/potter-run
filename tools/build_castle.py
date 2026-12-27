# Builds the Hogwarts castle at the end of the run and exports assets/models/hogwarts.glb.
#
#   /Applications/Blender.app/Contents/MacOS/Blender --background --factory-startup \
#       --python tools/build_castle.py -- [folder for previews]
#
# The road comes from +z and runs through the gatehouse at x = 0, z = 0. Behind it stands the
# great tower, to the left the Great Hall with the cloister court in front, to the right the
# wall and the round corner tower. Flags and light halos are added by js/world.js.
import math
import os
import random
import sys

import bpy
import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from blender_kit import MODELS, export, lin, material, paint, previews, rot, to_blender

args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
rnd = random.Random(11)
bpy.ops.wm.read_factory_settings(use_empty=True)

STONE, PALE, SHADE = 0xCB9A5E, 0xE0C08C, 0xAE8350
SLATE, SLATE_DARK = 0x54797A, 0x426466
GRASS, ROCK, PAVE = 0x6F9445, 0x6F6156, 0xB9A587
LEAF, TRUNK, GOLD, LIGHT, WOOD = 0x4F7F3C, 0x6A4A30, 0xE5B04A, 0xFFC868, 0x6B4428

parts = {'stone': ([], [], []), 'light': ([], [], [])}


# Every face gets its own shade, which is what makes the walls look like cut stone.
def add(verts, faces, color, jitter=0.07, mat='stone'):
    v, f, c = parts[mat]
    n = len(v)
    v.extend(np.asarray(verts, float).tolist())
    base = lin(color)
    for face in faces:
        f.append([i + n for i in face])
        c.append(np.clip(base * (1 + rnd.uniform(-jitter, jitter) * 2), 0, 1))


def box(at, size, color, ry=0, jitter=0.05, taper=1.0):
    w, h, d = size
    v = [(x * w / 2 * k, y, z * d / 2 * k) for y, k in ((0, 1), (h, taper)) for x, z in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    add(rot(v, y=ry) + np.asarray(at, float), [(3, 2, 1, 0), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)], color, jitter)


# Turned shape: profile of (radius, height)
def ring(at, profile, color, seg=16, jitter=0.08, turn=0.0, colors=None):
    v = [(r * math.sin(turn + a * 2 * math.pi / seg), y, r * math.cos(turn + a * 2 * math.pi / seg)) for r, y in profile for a in range(seg)]
    v = np.asarray(v) + np.asarray(at, float)
    for i in range(len(profile) - 1):
        # each course is shifted half a stone in shade only, so the outline stays round
        add(v[i * seg:(i + 2) * seg], [(j, (j + 1) % seg, seg + (j + 1) % seg, seg + j) for j in range(seg)], colors[i] if colors else color, jitter)


def merlons(at, r, n, size, color=PALE):
    for i in range(n):
        a = (i + 0.5) * 2 * math.pi / n
        box((at[0] + math.sin(a) * r, at[1], at[2] + math.cos(a) * r), size, color, ry=a)


def arch(w, h, steps=5):
    # pointed arch from bottom right over the top to bottom left
    s = h - w * 0.8
    right = [(w / 2, 0), (w / 2, s)]
    for i in range(1, steps + 1):
        t = i / steps
        right.append((w / 2 * math.cos(t * math.pi / 2) ** 0.9, s + (h - s) * math.sin(t * math.pi / 2) ** 1.15))
    right[-1] = (0, h)
    return right + [(-x, y) for x, y in right[-2::-1]]


# Place flat outlines (x, y) in the world: at, turned by ry, z is towards the viewer
def place(pts, at, ry, z=0.0):
    return rot([(x, y, z) for x, y in pts], y=ry) + np.asarray(at, float)


def window(at, w, h, ry=0, frame=0.16, mullion=True):
    pane, rim = arch(w, h), arch(w + frame * 2, h + frame * 1.8)
    n = len(pane)
    rim = [(x, y - (frame if y == 0 else 0)) for x, y in rim]
    add(np.vstack([place(rim, at, ry, 0.16), place(pane, at, ry, 0.16), place(rim, at, ry, -0.3), place(pane, at, ry, 0.0)]),
        [(i, i + 1, n + i + 1, n + i) for i in range(n - 1)] + [(2 * n + i, 2 * n + i + 1, i + 1, i) for i in range(n - 1)]
        + [(n + i, n + i + 1, 3 * n + i + 1, 3 * n + i) for i in range(n - 1)] + [(n - 1, 0, n, 2 * n - 1)], PALE, 0.05)
    add(place(pane, at, ry, 0.04), [tuple(range(n))], LIGHT, 0.1, 'light')
    if mullion:
        c = rot([(0, 0, 0.07)], y=ry)[0] + np.asarray(at, float)
        box(c, (w * 0.1, h * 0.93, 0.1), SHADE, ry)
        box(c + np.array([0, h * 0.42, 0]), (w * 0.96, w * 0.09, 0.1), SHADE, ry)


# Slate roof between two ridge ends: rows of tiles on both sides
def gable_roof(at, w, length, h, ry=0, rows=8, over=0.5, seg=None):
    seg = seg or max(4, int(length / 1.5))
    for side in (-1, 1):
        v = []
        for i in range(rows + 1):
            k = i / rows
            for j in range(seg + 1):
                v.append((side * (w / 2 + over) * (1 - k) + side * 0.02, h * k - (0.25 if i == 0 else 0), (j / seg - 0.5) * (length + over)))
        f = [(i * (seg + 1) + j, i * (seg + 1) + j + 1, (i + 1) * (seg + 1) + j + 1, (i + 1) * (seg + 1) + j) for i in range(rows) for j in range(seg)]
        add(rot(v, y=ry) + np.asarray(at, float), [q if side < 0 else q[::-1] for q in f], SLATE, 0.13)
    for j in range(int(length / 1.1)):
        p = rot([(0, h - 0.1, (j + 0.5) * 1.1 - length / 2)], y=ry)[0] + np.asarray(at, float)
        box(p, (0.32, 0.55, 0.6), SLATE_DARK, ry)


def eaves(at, r, seg, turn=0.0):
    # the underside of a roof
    add(np.asarray([(r * math.sin(turn + a * 2 * math.pi / seg), 0, r * math.cos(turn + a * 2 * math.pi / seg)) for a in range(seg)]) + np.asarray(at, float), [tuple(range(seg))[::-1]], SHADE)


def cone_roof(at, r, h, seg=16, rows=9, flare=1.16, turn=0.0):
    prof = [(r * flare, -0.35)]
    for i in range(rows + 1):
        k = i / rows
        prof.append((max(0.03, r * (1 - k) * (1 + 0.12 * (1 - k) ** 3)), h * k))
    ring(at, prof, SLATE, seg, 0.15, turn, [SLATE_DARK] + [SLATE if i % 3 else SLATE_DARK for i in range(1, rows + 1)])
    eaves((at[0], at[1] - 0.35, at[2]), r * flare, seg, turn)
    ring((at[0], at[1] + h - 0.2, at[2]), [(0.12, 0), (0.24, 0.35), (0.05, 0.7), (0.03, 1.7)], GOLD, 6, 0.04)


def tower(x, z, r, h, roof, seg=16, y=0, band=None, windows=(), course=1.15):
    rows = max(3, round(h / course))
    prof = [(r * (1.08 - 0.08 * min(1, i / rows * 4)), h * i / rows) for i in range(rows + 1)]
    ring((x, y, z), prof, STONE, seg, 0.10, colors=[STONE if i % 5 else SHADE for i in range(1, rows + 1)])
    ring((x, y - 0.2, z), [(r * 1.22, 0), (r * 1.18, 0.9), (r * 1.05, 1.5)], SHADE, seg)
    for f in band or ():
        ring((x, y + h * f, z), [(r, -0.7), (r * 1.09, 0), (r * 1.09, 0.45), (r, 0.45)], PALE, seg, 0.05)
        merlons((x, y + h * f + 0.45, z), r * 1.06, seg, (r * 0.2, r * 0.13, r * 0.08))
    ring((x, y + h, z), [(r, -0.9), (r * 1.13, -0.1), (r * 1.13, 0.5), (r * 0.95, 0.5)], PALE, seg, 0.05)
    cone_roof((x, y + h + 0.6, z), r * 1.04, roof, seg)
    for a, f, w, hh in windows:
        window((x + math.sin(a) * r * 0.985, y + h * f, z + math.cos(a) * r * 0.985), w, hh, a, mullion=w > 0.7)


def spire(x, z, y, w, h, roof):
    # square turret with a pointed roof, as on the corners of the Great Hall
    for i in range(max(2, int(h / 1.2))):
        n = max(2, int(h / 1.2))
        box((x, y + h * i / n, z), (w, h / n, w), STONE if i % 3 else SHADE, jitter=0.09)
    box((x, y + h, z), (w * 1.28, w * 0.26, w * 1.28), PALE)
    ring((x, y + h + w * 0.26, z), [(0.0, 0.0), (w * 0.8, 0), (w * 0.47, roof * 0.4), (w * 0.22, roof * 0.75), (0.03, roof)], SLATE, 8, 0.15)
    ring((x, y + h + w * 0.26 + roof - 0.1, z), [(0.1, 0), (0.16, 0.25), (0.02, 1.0)], GOLD, 5, 0.04)


def wall(x0, x1, z, h, d=2.6, roof=2.6):
    w = x1 - x0
    cols, rows = max(2, round(w / 1.5)), max(2, round(h / 1.2))
    for side in (1, -1):
        v = [(x0 + w * i / cols, h * j / rows, z + side * d / 2) for j in range(rows + 1) for i in range(cols + 1)]
        f = [(j * (cols + 1) + i, j * (cols + 1) + i + 1, (j + 1) * (cols + 1) + i + 1, (j + 1) * (cols + 1) + i) for j in range(rows) for i in range(cols)]
        add(v, [q if side > 0 else q[::-1] for q in f], STONE, 0.1)
    box(((x0 + x1) / 2, h - 0.1, z), (w, 0.4, d + 0.5), PALE)
    gable_roof(((x0 + x1) / 2, h + 0.3, z), d, w, roof, ry=math.pi / 2, rows=4)


def tree(x, z, s, tall=False):
    ring((x, 0, z), [(0.16 * s, 0), (0.11 * s, 1.1 * s)], TRUNK, 6)
    if tall:
        ring((x, 0.7 * s, z), [(0.1, 0), (0.75 * s, 0.5 * s), (0.7 * s, 1.5 * s), (0.4 * s, 2.7 * s), (0.02, 3.5 * s)], LEAF, 8, 0.16)
        return
    for dx, dy, dz, r in ((0, 1.9, 0, 1.0), (0.6, 1.5, 0.2, 0.7), (-0.6, 1.6, -0.1, 0.75), (0.1, 1.5, 0.6, 0.65)):
        ring((x + dx * s, dy * s, z + dz * s), [(0.02, -r * s * 0.9), (r * s * 0.8, -r * s * 0.5), (r * s, 0.05), (r * s * 0.72, r * s * 0.6), (0.02, r * s * 0.95)], LEAF, 7, 0.16)


# ---------- the island ----------
shore = [(-7, 9.5), (7, 9.5), (15, 7), (27, 4), (30, -8), (27, -24), (12, -33), (-10, -34), (-32, -31), (-37, -14), (-36, 4), (-29, 10), (-16, 11.5)]
top = np.array([(x, -0.06, z) for x, z in shore], float)
low = np.array([(x * 0.9, -6 - rnd.random() * 2, z * 0.9 - 1) for x, z in shore])
deep = np.array([(x * 0.6, -19 - rnd.random() * 4, z * 0.6 - 4) for x, z in shore])
n = len(shore)
side = [((i + 1) % n, i, n + i, n + (i + 1) % n) for i in range(n)]
add(np.vstack([top, low]), side, ROCK, 0.14)
add(np.vstack([low, deep]), side, ROCK, 0.18)
# grass in patches, so that the lawn is not one flat colour
centre = np.array([[0, -0.06, -10]])
lawn = [(top[i], top[(i + 1) % n], centre[0]) for i in range(n)]
for _ in range(3):  # small pieces, because the game bends the ground with the horizon
    lawn = [t for a, b, c in lawn for d, e, f in [((a + b) / 2, (b + c) / 2, (c + a) / 2)] for t in ((a, d, f), (d, b, e), (f, e, c), (d, e, f))]
for t in lawn:
    add(np.array(t), [(0, 1, 2)], GRASS, 0.07)
for i in range(16):  # the road
    for j in range(5):
        box(((j - 2) * 1.62, -0.1, 9 - i * 1.55), (1.56, 0.12, 1.49), PAVE, jitter=0.09)

# ---------- gatehouse ----------
GW, GH = 8.4, 8.6
gate = arch(GW, GH, 7)
m = len(gate)
W2, H2 = 7.2, 12.0
outer = []
for x, y in gate:  # the wall around the opening
    if y == 0:
        outer.append((math.copysign(W2, x), 0))
    else:
        a = math.atan2(y - 3, x)
        t = min(W2 / max(abs(math.cos(a)), 1e-6), (H2 - 3) / max(math.sin(a), 1e-6)) if math.sin(a) > 0 else W2 / abs(math.cos(a))
        outer.append((t * math.cos(a), 3 + t * math.sin(a)))
for z, flip in ((0.0, False), (-5.0, True)):
    for k in range(4):  # rings of stones from the opening outwards
        a = [(gx + (ox - gx) * k / 4, gy + (oy - gy) * k / 4) for (gx, gy), (ox, oy) in zip(gate, outer)]
        b = [(gx + (ox - gx) * (k + 1) / 4, gy + (oy - gy) * (k + 1) / 4) for (gx, gy), (ox, oy) in zip(gate, outer)]
        f = [(m + i, m + i + 1, i + 1, i) for i in range(m - 1)]
        add(np.vstack([place(a, (0, 0, z), 0), place(b, (0, 0, z), 0)]), [q[::-1] if flip else q for q in f], PALE if k == 0 else STONE, 0.09)
    # corners the rings leave open
    for s in (-1, 1):
        corner = min((p for p in outer if p[0] * s > 0 and p[1] > H2 - 0.01), key=lambda p: -abs(p[0]))
        edge = max((p for p in outer if p[0] * s > W2 - 0.01), key=lambda p: p[1])
        tri = place([corner, edge, (s * W2, H2)], (0, 0, z), 0)
        add(tri, [(0, 1, 2) if (s < 0) != flip else (0, 2, 1)], STONE)
add(np.vstack([place(gate, (0, 0, 0), 0), place(gate, (0, 0, -5), 0)]), [(i, i + 1, m + i + 1, m + i) for i in range(m - 1)], SHADE, 0.08)
for s in (-1, 1):
    box((s * (W2 + 0.02), 0, -2.5), (0.1, H2, 5), STONE)
    for y in range(7):
        box((s * 5.6, y * 1.6, 0.35), (1.5 - y * 0.09, 1.6, 1.3 - y * 0.12), STONE if y % 2 else PALE, jitter=0.07)
    spire(s * 6.6, -0.2, H2 - 1.5, 2.0, 5.2, 6.2)
    # open wooden doors
    box((s * 4.0, 0, -3.4), (0.25, 6.2, 3.0), WOOD, jitter=0.08)
box((0, H2 - 0.1, -2.5), (W2 * 2 + 0.6, 0.5, 5.6), PALE)
# gable over the gate with a round clock window
gable = [(-5.2, 0), (5.2, 0), (0, 6.4)]
for k in range(5):
    y0, y1 = 6.4 * k / 5, 6.4 * (k + 1) / 5
    w0, w1 = 5.2 * (1 - k / 5), 5.2 * (1 - (k + 1) / 5)
    cells = max(1, 5 - k)
    v = [(-w0 + 2 * w0 * i / cells, H2 + 0.4 + y0, 0.12) for i in range(cells + 1)] + [(-w1 + 2 * w1 * i / cells, H2 + 0.4 + y1, 0.12) for i in range(cells + 1)]
    add(v, [(i, i + 1, cells + 2 + i, cells + 1 + i) for i in range(cells)], STONE, 0.09)
gable_roof((0, H2 + 0.4, -2.6), 10.4, 5.2, 6.4, rows=6, over=0.9)
circle = lambda r, z, k=20: [(r * math.cos(a * 2 * math.pi / k), H2 + 2.7 + r * math.sin(a * 2 * math.pi / k), z) for a in range(k)]
add(circle(1.55, 0.34) + circle(1.18, 0.34) + circle(1.55, 0.1), [(i, (i + 1) % 20, 20 + (i + 1) % 20, 20 + i) for i in range(20)] + [(40 + i, 40 + (i + 1) % 20, (i + 1) % 20, i) for i in range(20)], GOLD, 0.05)
add(circle(1.18, 0.26), [tuple(range(20))], LIGHT, 0.02, 'light')
box((0, H2 + 2.66, 0.32), (0.12, 0.85, 0.06), WOOD)
box((0.3, H2 + 2.64, 0.32), (0.6, 0.12, 0.06), WOOD)

# ---------- the great tower ----------
lean = [(a, f, 0.85, 2.3) for a in (-0.95, -0.32, 0.32, 0.95) for f in (0.5, 0.80)] + [(a, f, 0.55, 1.5) for a in (-1.25, -0.64, 0, 0.64, 1.25) for f in (0.655, 0.36)]
tower(0, -17, 6.6, 31.5, 20, seg=24, band=(0.735,), windows=lean)
door = arch(5.2, 7.4, 7)
add(place(door, (0, 0.1, -9.9), 0), [tuple(range(len(door)))], LIGHT, 0.02, 'light')
window((0, 0.1, -9.95), 5.2, 7.4, 0, 0.6, False)
for a, y, s in ((-1.15, 36.0, 1.0), (-0.72, 38.7, 0.8), (-1.55, 38.1, 0.72)):  # the little turrets clinging to its roof
    x, z = math.sin(a) * 5.0, -17 + math.cos(a) * 5.0
    ring((x, y - 2.2 * s, z), [(0.1, 0), (0.95 * s, 1.5 * s), (0.95 * s, 4.0 * s), (1.12 * s, 4.1 * s), (1.12 * s, 4.4 * s)], STONE, 8, 0.1)
    cone_roof((x, y + 2.3 * s, z), 0.98 * s, 4.2 * s, 8, 4)
    window((x + math.sin(a) * 0.9 * s, y + 0.3 * s, z + math.cos(a) * 0.9 * s), 0.4 * s, 1.0 * s, a, 0.08, False)
for a in (-0.35, 0.5):  # dormers
    x, z = math.sin(a) * 5.4, -17 + math.cos(a) * 5.4
    box((x, 35.5, z), (1.5, 1.9, 1.8), STONE, a)
    gable_roof((x, 37.4, z), 1.5, 1.9, 1.3, a, 3, 0.25, 2)
    window((x + math.sin(a) * 0.9, 35.7, z + math.cos(a) * 0.9), 0.6, 1.3, a, 0.1, False)
# round its foot
tower(8.6, -14.5, 2.5, 17, 10, seg=12, windows=[(0.2, 0.55, 0.6, 1.6), (0.9, 0.72, 0.6, 1.6), (-0.2, 0.8, 0.5, 1.4)])
tower(-7.6, -13.2, 2.1, 20.5, 9.5, seg=12, windows=[(-0.2, 0.6, 0.55, 1.5), (0.4, 0.8, 0.55, 1.5)])

# ---------- the Great Hall, gable to the front ----------
HX, HW, HL, HH, HR, HZ = -21.5, 12.0, 25.0, 12.5, 11.0, -3.0
for s in (-1, 1):
    rows, cols = 9, 16
    v = [(HX + s * HW / 2, HH * j / rows, HZ - HL * i / cols) for j in range(rows + 1) for i in range(cols + 1)]
    f = [(j * (cols + 1) + i, j * (cols + 1) + i + 1, (j + 1) * (cols + 1) + i + 1, (j + 1) * (cols + 1) + i) for j in range(rows) for i in range(cols)]
    add(v, [q if s > 0 else q[::-1] for q in f], STONE, 0.1)
    for i in range(6):  # tall windows between buttresses with pinnacles
        z = HZ - 2.4 - i * 4.1
        window((HX + s * HW / 2, 3.2, z), 1.7, 7.4, s * math.pi / 2)
        if i < 5:
            zz = z - 2.05
            for y, d in ((0, 1.7), (4.5, 1.3), (8.5, 0.9)):
                box((HX + s * (HW / 2 + d / 2), y, zz), (d, 4.6, 0.9), STONE if y else SHADE)
            ring((HX + s * (HW / 2 + 0.45), 13, zz), [(0.55, 0), (0.6, 0.5), (0.03, 2.8)], PALE, 4, turn=math.pi / 4)
for back in (0, 1):
    z = HZ - HL * back
    levels = 14
    for k in range(levels):
        y0, y1 = (HH + HR) * k / levels, (HH + HR) * (k + 1) / levels
        half = lambda y: HW / 2 * (1 if y <= HH else 1 - (y - HH) / HR)
        w0, w1 = half(y0), half(y1)
        cells = max(1, round(w0 * 2 / 1.5))
        v = [(HX - w0 + 2 * w0 * i / cells, y0, z) for i in range(cells + 1)] + [(HX - w1 + 2 * w1 * i / cells, y1, z) for i in range(cells + 1)]
        add(v, [((i, i + 1, cells + 2 + i, cells + 1 + i) if not back else (cells + 1 + i, cells + 2 + i, i + 1, i)) for i in range(cells)], STONE, 0.1)
gable_roof((HX, HH + 0.15, HZ - HL / 2), HW, HL, HR, rows=9, over=0.7)
window((HX, 4.6, HZ + 0.1), 4.4, 11.0, 0, 0.45)
for dx in (-1.1, 1.1):
    box((HX + dx, 4.6, HZ + 0.16), (0.2, 8.6, 0.12), SHADE)
for s in (-1, 1):
    window((HX + s * 4.0, 5.0, HZ + 0.05), 1.3, 6.0)
    spire(HX + s * (HW / 2 + 0.1), HZ - 0.1, 0, 2.2, 17.0, 8.0)
    spire(HX + s * (HW / 2 + 0.1), HZ - HL, 0, 2.0, 15.5, 7.0)
door = arch(2.6, 3.7)
add(place(door, (HX, 0, HZ), 0, 0.3), [tuple(range(len(door)))], WOOD)
box((HX, 3.9, HZ + 0.3), (4.6, 0.35, 0.9), PALE)
spire(HX, HZ - HL * 0.45, HH + HR - 2.5, 1.9, 4.2, 10.5)  # the spire on the ridge

# ---------- walls and the corner tower ----------
wall(-15.4, -7.0, -7.5, 8.2)
wall(7.0, 17.5, -3.0, 8.4)
for i in range(3):
    window((9.6 + i * 2.5, 3.6, -1.62), 0.9, 2.5)
    window((-13.8 + i * 2.4, 3.4, -6.12), 0.9, 2.5)
box((10.7, 9.6, -3.4), (0.9, 4.4, 0.9), SHADE)
box((10.7, 13.9, -3.4), (1.3, 0.4, 1.3), PALE)
tower(18.5, -3.5, 3.7, 16, 16.5, seg=16, band=(0.70,), windows=[(a, f, 0.7, 1.9) for a in (-0.75, 0, 0.75) for f in (0.3, 0.52, 0.8)])
tower(23.6, -8.5, 2.2, 10.5, 9, seg=12, windows=[(0, 0.5, 0.55, 1.5), (0.6, 0.75, 0.55, 1.5)])
wall(12, 22, -13, 9.5)


# ---------- the cloister court ----------
def cloister(x0, z0, x1, z1):
    length = math.hypot(x1 - x0, z1 - z0)
    ry = math.atan2(-(z1 - z0), x1 - x0)
    at = np.array([(x0 + x1) / 2, 0, (z0 + z1) / 2])
    box(at, (length, 2.9, 1.8), STONE, ry)
    box(at + np.array([0, 2.9, 0]), (length + 0.3, 0.25, 2.2), PALE, ry)
    k = int(length / 1.15)
    for i in range(k):
        for s in (-1, 1):
            p = rot([((i + 0.5) * length / k - length / 2, 0, s * 0.9)], y=ry)[0] + at
            window(p + np.array([0, 0.75, 0]), 0.62, 1.6, ry + (0 if s > 0 else math.pi), 0.1, False)
            box(p + np.array([0, 3.15, 0]), (0.5, 0.42, 0.3), PALE, ry)


cloister(-28.4, 7.2, -11.4, 7.2)
cloister(-11.0, 7.4, -11.0, -2.6)
box((-20, -0.02, 2.4), (15.5, 0.08, 8.0), 0x86AC52)
box((-20, 0.0, 2.4), (1.6, 0.1, 8.2), PAVE)
ring((-29.6, 0, 6.6), [(2.5, 0), (2.4, 1.2), (2.4, 2.5), (2.4, 3.8), (2.75, 4.0), (2.75, 4.4)], STONE, 8, 0.09, math.pi / 8)
cone_roof((-29.6, 4.5, 6.6), 2.6, 4.2, 8, 5, 1.1, math.pi / 8)
for a in (0, math.pi / 4, -math.pi / 4):
    window((-29.6 + math.sin(a) * 2.24, 1.1, 6.6 + math.cos(a) * 2.24), 0.8, 2.0, a, 0.1, False)

for x, z, s, tall in ((11, 4.2, 1.3, False), (15.2, 3.0, 1.0, True), (20.5, 2.2, 1.25, False), (25.5, -1.5, 1.2, True), (8.4, 6.6, 0.8, False),
                      (-8.6, 6.0, 1.0, True), (-33, 0, 1.2, False), (-33.5, -8, 1.3, True), (-31, -20, 1.3, False), (24, -18, 1.4, True), (-9, -4.4, 0.85, False)):
    tree(x, z, s, tall)
for i in range(22):
    a = rnd.random() * 6.3
    x, z = 19 + math.cos(a) * rnd.uniform(3, 9), -2 + math.sin(a) * rnd.uniform(3, 6)
    if abs(x) > 6.5:
        box((x, -0.1, z), (0.5, rnd.uniform(0.2, 0.45), 0.4), ROCK, a, 0.12, 0.6)

# ---------- export ----------
tris = 0
for name, (v, f, c) in parts.items():
    # corners are not shared, so every face keeps its own shade and stays flat
    verts, faces, colors = [], [], []
    for face, shade in zip(f, c):
        faces.append(tuple(range(len(verts), len(verts) + len(face))))
        verts += [v[i] for i in face]
        colors += [shade] * len(face)
    me = bpy.data.meshes.new(name)
    me.from_pydata(to_blender(verts).tolist(), [], faces)
    paint(me, np.array(colors), 'POINT')
    me.materials.append(material(name, 0.88, 2.2 if name == 'light' else 0))
    me.calc_loop_triangles()
    tris += len(me.loop_triangles)
    bpy.context.scene.collection.objects.link(bpy.data.objects.new(name, me))
print('HOGWARTS', tris, 'triangles')
export(os.path.join(MODELS, 'hogwarts.glb'), export_animations=False)

if args:
    previews(args[0], 'hogwarts', {
        'front': ((-4, 7, 62), (-3, 17, -8), (1200, 900), 32),
        'corner': ((44, 27, 58), (-3, 15, -9), (1200, 1000), 42),
        'gate': ((-2.7, 1.1, 27), (-2.7, 13.5, -10), (1280, 720), 20),
    }, [((-20, 45, 50), 3.2, (1, 0.93, 0.8)), ((40, 25, -20), 1.0, (0.7, 0.8, 1))], (0.42, 0.5, 0.66))

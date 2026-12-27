# Builds the pale dragon and exports assets/models/dragon.glb.
#
#   /Applications/Blender.app/Contents/MacOS/Blender --background --factory-startup \
#       --python tools/build_dragon.py -- [folder for previews]
#
# He faces -z with his wings spread, and is one skin over a skeleton. All bones share the same
# axes, so js/dragon.js can turn each of them around x, y and z of the model. The animation
# "stand" holds the second pose: down on his hind legs and wing knuckles.
import math
import os
import random
import sys

import bpy
import numpy as np
from mathutils import Matrix, Quaternion, Vector, noise

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from blender_kit import MODELS, ball, curve, export, grid_faces, lin, material, paint, previews, rot, smooth, to_blender, tube, unit

args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
rnd = random.Random(5)
bpy.ops.wm.read_factory_settings(use_empty=True)

SCALE, SCALE_DARK, SCALE_LIGHT, BELLY = 0xA9B0BC, 0x6F7787, 0xD3D8E0, 0xCBCCCD
WING, WING_EDGE, WING_BONE = 0x515968, 0x363C49, 0x727A89
HORN, HORN_TIP, TOOTH = 0xB4B9C2, 0xF1EEE6, 0xFBF3DD
IRON, IRON_LIGHT = 0x33363F, 0x555A66
MOUTH, TONGUE, EYE, PUPIL = 0x8E2F35, 0xD0656A, 0xF5B32E, 0x160E10

# ---------- skeleton: name -> (parent, position) ----------
BONES = {'body': (None, (0, 0, 0.4))}
NECK = [-0.95, -1.5, -2.05, -2.6, -3.1]
for i, z in enumerate(NECK):
    BONES['neck%d' % (i + 1)] = ('body' if i == 0 else 'neck%d' % i, (0, 0, z))
BONES['head'] = ('neck5', (0, 0, -3.55))
BONES['jaw'] = ('head', (0, -0.16, -3.72))
TAIL = [2.0, 2.75, 3.5, 4.25, 5.0, 5.75, 6.5]
for i, z in enumerate(TAIL):
    BONES['tail%d' % (i + 1)] = ('body' if i == 0 else 'tail%d' % i, (0, 0, z))
BONES['chain'] = ('neck4', (0, -0.62, -2.75))
SHOULDER, ELBOW, WRIST = np.array([0.68, 0.42, -0.55]), np.array([1.95, 0.62, 0.05]), np.array([3.15, 0.62, -1.05])
TIPS = [np.array(p) for p in ([6.75, 0.42, -0.7], [6.35, 0.28, 1.0], [5.05, 0.18, 2.5], [3.35, 0.12, 3.15])]
HIP, KNEE, ANKLE = np.array([0.62, -0.2, 1.45]), np.array([0.98, -0.85, 1.15]), np.array([0.98, -1.05, 2.1])
TOE = np.array([0.98, -1.35, 2.75])
for s, S in ((1, 'R'), (-1, 'L')):
    m = np.array([s, 1, 1])
    BONES['arm' + S] = ('body', SHOULDER * m)
    BONES['fore' + S] = ('arm' + S, ELBOW * m)
    BONES['hand' + S] = ('fore' + S, WRIST * m)
    for i in range(4):
        BONES['finger%d%s' % (i + 1, S)] = ('hand' + S, WRIST * m)
    BONES['leg' + S] = ('body', HIP * m)
    BONES['shin' + S] = ('leg' + S, KNEE * m)
    BONES['foot' + S] = ('shin' + S, ANKLE * m)
NAMES = list(BONES)
INDEX = {n: i for i, n in enumerate(NAMES)}

# ---------- parts: one mesh per material ----------
parts = {}


# weights: a bone name, or an array (points, bones)
def add(mat, v, f, color, weights):
    v = np.asarray(v, float)
    color = lin(color) if isinstance(color, int) else np.asarray(color, float)
    if color.ndim == 1:
        color = np.repeat(color[None], len(v), 0)
    if isinstance(weights, str):
        w = np.zeros((len(v), len(NAMES)))
        w[:, INDEX[weights]] = 1
        weights = w
    p = parts.setdefault(mat, [[], [], [], [], 0])
    p[0].append(v)
    p[1] += [tuple(i + p[4] for i in q) for q in f]
    p[2].append(color)
    p[3].append(weights)
    p[4] += len(v)


def blend(a, b, t):
    return a + (b - a) * np.asarray(t)[..., None]


# How far along the body a point is decides which bones of the spine carry it.
SPINE = [('head', -3.55)] + [('neck%d' % (i + 1), z) for i, z in reversed(list(enumerate(NECK)))] + [('body', 0.4)] + [('tail%d' % (i + 1), z) for i, z in enumerate(TAIL)]
# middle of the piece that each bone moves
MIDDLE = {'head': -4.0, 'body': 0.5}
for i, z in enumerate(NECK):
    MIDDLE['neck%d' % (i + 1)] = (z + (NECK[i + 1] if i < 4 else -3.55)) / 2
for i, z in enumerate(TAIL):
    MIDDLE['tail%d' % (i + 1)] = (z + (TAIL[i + 1] if i < 6 else 7.5)) / 2


def spine_weights(z):
    z = np.asarray(z, float)
    w = np.zeros((len(z), len(NAMES)))
    order = sorted(MIDDLE.items(), key=lambda kv: kv[1])
    # the ribcage and hips stay stiff
    stops = [(n, m) for n, m in order if n != 'body'] + [('body', -0.45), ('body', 1.6)]
    stops.sort(key=lambda kv: kv[1])
    zs = np.array([m for _, m in stops])
    i = np.clip(np.searchsorted(zs, z) - 1, 0, len(zs) - 2)
    t = smooth(0, 1, (z - zs[i]) / (zs[i + 1] - zs[i]))
    for k in range(len(z)):
        w[k, INDEX[stops[i[k]][0]]] += 1 - t[k]
        w[k, INDEX[stops[i[k] + 1][0]]] += t[k]
    return w


# Melts overlapping shapes into one skin
def melt(shapes, voxel, tris, relax=6):
    v, f = [], []
    for sv, sf in shapes:
        f += [tuple(i + len(v) for i in q) for q in sf]
        v += np.asarray(sv).tolist()
    me = bpy.data.meshes.new('melt')
    me.from_pydata(v, [], f)
    me.validate()
    import bmesh
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    # every shape on its own must face outwards
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new('melt', me)
    bpy.context.scene.collection.objects.link(ob)
    r = ob.modifiers.new('r', 'REMESH')
    r.mode, r.voxel_size = 'VOXEL', voxel
    k = ob.modifiers.new('s', 'SMOOTH')
    k.factor, k.iterations = 0.5, relax
    bpy.context.view_layer.update()
    count = sum(len(p.vertices) - 2 for p in ob.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh().polygons)
    d = ob.modifiers.new('d', 'DECIMATE')
    d.ratio = min(1, tris / count)
    d.use_symmetry, d.symmetry_axis = True, 'X'
    out = ob.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
    verts = np.array([p.co[:] for p in out.vertices])
    faces = [tuple(p.vertices) for p in out.polygons]
    bpy.data.objects.remove(ob)
    return verts, faces


def fuzz(v, size, seed=0.0):
    return np.array([noise.noise(Vector(p * size + seed)) for p in np.asarray(v)])


def skin_color(v, up, z=None):
    # dark along the back, pale below, mottled like old scales
    c = blend(blend(lin(SCALE), lin(BELLY), smooth(0.1, -0.75, up)), lin(SCALE_DARK), smooth(0.55, 1.0, up) * 0.75)
    c = blend(c, lin(SCALE_DARK), smooth(0.05, 0.5, fuzz(v, 2.6)) * 0.45)
    c = blend(c, lin(SCALE_LIGHT), smooth(0.1, 0.5, fuzz(v, 5.0, 9.0)) * 0.5)
    # every corner a little different: with flat faces this reads as scales
    return c * np.array([1 + rnd.uniform(-0.13, 0.13) for _ in range(len(v))])[:, None]


def spike(at, tip_to, r, bone, steps=6, sides=6, mat='bone', bend=0.0, colors=(HORN, HORN_TIP)):
    at, tip_to = np.asarray(at, float), np.asarray(tip_to, float)
    mid = (at + tip_to) / 2 + np.array([0, bend, bend * -0.6])
    v, f = tube([at, mid, tip_to], [r, r * 0.72, r * 0.08], sides, steps)
    t = np.repeat(np.linspace(0, 1, steps), sides)
    w = spine_weights(np.full(len(v), at[2])) if bone is None else bone
    add(mat, v, f, blend(lin(colors[0]), lin(colors[1]), t), w)


# ---------- body, neck and tail ----------
PROFILE = [(-3.75, 0.36, 0.38, 0.03), (-3.2, 0.36, 0.39, 0.0), (-2.4, 0.40, 0.45, 0.0), (-1.7, 0.50, 0.58, -0.02), (-1.0, 0.74, 0.86, -0.06), (-0.3, 0.88, 1.00, -0.08),
           (0.5, 0.80, 0.84, 0.0), (1.3, 0.70, 0.72, 0.04), (2.0, 0.60, 0.60, 0.05), (2.8, 0.42, 0.42, 0.04), (3.8, 0.31, 0.31, 0.02), (5.0, 0.21, 0.21, 0), (6.2, 0.13, 0.13, 0), (7.3, 0.055, 0.06, 0), (7.6, 0.015, 0.02, 0)]
P = np.array(PROFILE)


def girth(z):
    return np.interp(z, P[:, 0], P[:, 1]), np.interp(z, P[:, 0], P[:, 2]), np.interp(z, P[:, 0], P[:, 3])


rows = np.concatenate([np.linspace(-3.75, 2, 60), np.linspace(2.1, 7.6, 46)])
smoothed = curve(P[:, 1:], 400)
at_z = curve(P[:, :1], 400)[:, 0]
sect = np.array([[np.interp(z, at_z, smoothed[:, k]) for k in range(3)] for z in rows])
ang = np.linspace(0, 2 * math.pi, 26, endpoint=False)
tv = np.array([(math.cos(a) * rx, cy + math.sin(a) * ry * (1.0 if math.sin(a) < 0 else 1.0), z) for z, (rx, ry, cy) in zip(rows, sect) for a in ang])
torso = [(tv, grid_faces(len(rows), 26) + [tuple(range(26))[::-1], tuple((len(rows) - 1) * 26 + i for i in range(26))])]
for s in (-1, 1):
    torso += [ball((s * 0.62, 0.30, -0.5), (0.46, 0.52, 0.72), r=(0.2, 0, s * -0.4)),      # shoulders
              ball((s * 0.56, -0.12, 1.42), (0.44, 0.62, 0.66), r=(-0.3, 0, s * 0.2)),      # haunches
              ball((s * 0.42, -0.45, -0.55), (0.42, 0.5, 0.6))]                              # chest
bv, bf = melt(torso, 0.062, 7000)
rx, ry, cy = girth(bv[:, 2])
up = np.clip((bv[:, 1] - cy) / np.maximum(ry, 0.05), -1.2, 1.2)
out = unit(np.stack([bv[:, 0] / np.maximum(rx, 0.05), up, np.zeros(len(bv))], -1))
bumps = smooth(0.1, 0.55, fuzz(bv, 7.5, 3.0)) * smooth(-0.2, 0.5, up)  # knobbly scales on the back
bv = bv + out * (bumps * 0.05 * np.clip(rx / 0.5, 0.25, 1))[:, None]
bc = skin_color(bv, up)
# belly plates
plates = (np.sin(bv[:, 2] * 15) * 0.5 + 0.5) * smooth(-0.55, -0.8, up)
bc = blend(bc, lin(SCALE_DARK), plates * 0.4)
bc = blend(bc, lin(SCALE_DARK), bumps * 0.35)
add('skin', bv, bf, bc, spine_weights(bv[:, 2]))

for z, h in [(-3.05, 0.3), (-2.7, 0.36), (-2.0, 0.42), (-1.6, 0.5), (-1.2, 0.66), (-0.78, 0.92), (-0.3, 1.18), (0.2, 1.1), (0.7, 0.86), (1.15, 0.66), (1.6, 0.52)]:
    _, r, c = girth(z)
    spike((0, c + r - 0.08, z), (0, c + r + h, z + h * 0.62), 0.05 + h * 0.085, None, 7, 7, bend=h * 0.09)
for i in range(17):  # knobs along the tail
    z = 2.05 + i * 0.31
    _, r, c = girth(z)
    h = 0.34 * (1 - i / 21)
    spike((0, c + r - 0.05, z), (0, c + r + h, z + h * 0.7), 0.035 + h * 0.2, None, 4, 5)
    if i % 2 and i < 13:
        for s in (-1, 1):
            spike((s * r * 0.6, c + r * 0.72, z), (s * (r * 0.6 + h * 0.5), c + r * 0.75 + h * 0.4, z + h * 0.6), 0.03 + h * 0.12, None, 3, 5)

# ---------- head, built around (0, 0, -3.55) ----------
H = np.array([0, 0.0, -3.55])
skull = [ball((0, 0.12, 0.02), (0.50, 0.44, 0.62)), ball((0, 0.10, -0.55), (0.40, 0.31, 0.62)), ball((0, 0.05, -1.10), (0.31, 0.23, 0.58)),
         ball((0, 0.06, -1.5), (0.27, 0.21, 0.30)), ball((0, -0.02, 0.32), (0.38, 0.40, 0.42))]
for s in (-1, 1):
    skull += [ball((s * 0.17, 0.20, -1.55), (0.13, 0.13, 0.19)),                                        # nostrils
              ball((s * 0.30, 0.42, -0.45), (0.17, 0.12, 0.42), r=(0.18, s * 0.28, s * -0.3)),        # brows
              ball((s * 0.38, -0.08, -0.12), (0.17, 0.24, 0.36)),                                     # cheeks
              ball((s * 0.21, -0.06, -1.0), (0.12, 0.1, 0.6), r=(0, s * 0.12, 0)),                    # lips
              ball((s * 0.13, 0.27, -1.0), (0.07, 0.07, 0.42), r=(0.12, s * -0.05, 0))]
hv, hf = melt(skull, 0.036, 3600, 4)
hv[:, 1] = np.where((hv[:, 2] < -0.35) & (hv[:, 1] < -0.10), -0.10 + (hv[:, 1] + 0.10) * 0.25, hv[:, 1])  # flat palate
hv = hv + unit(hv - np.array([0, 0.1, -0.4])) * (smooth(0.15, 0.5, fuzz(hv, 9)) * 0.022 * smooth(-0.05, 0.2, hv[:, 1]))[:, None]
hc = skin_color(hv, np.clip((hv[:, 1] - 0.08) / 0.42, -1, 1) * 0.9)
hc = blend(hc, lin(MOUTH), smooth(-0.075, -0.115, hv[:, 1]) * smooth(-0.3, -0.45, hv[:, 2]) * smooth(0.33, 0.27, np.abs(hv[:, 0])))
hc = blend(hc, lin(SCALE_DARK), smooth(0.10, 0.0, np.linalg.norm((hv - np.array([0, 0.22, -1.72])) * np.array([1, 1, 1]), axis=1) - 0.12) * 0.25)
add('skin', hv + H, hf, hc, 'head')
for s in (-1, 1):
    v, f = ball(np.array([s * 0.185, 0.235, -1.70]) + H, (0.052, 0.06, 0.05), 10, 7)
    add('skin', v, f, 0x3A2B33, 'head')
    # large round eyes under the brow
    e = np.array([s * 0.325, 0.25, -0.54])
    v, f = ball(e + H, (0.165, 0.185, 0.185), 16, 12)
    add('eye', v, f, EYE, 'head')
    look = unit(np.array([s * 0.60, 0.05, -0.80]))
    v, f = ball(e + look * 0.135 + H, (0.075, 0.115, 0.075), 12, 8)
    add('gloss', v, f, PUPIL, 'head')
    v, f = ball(e + look * 0.185 + np.array([0, 0.065, -0.03]) + H, (0.032, 0.036, 0.032), 8, 6)
    add('shine', v, f, 0xFFFFFF, 'head')
    v, f = tube([e + np.array([s * -0.06, 0.10, -0.24]) + H, e + np.array([s * 0.06, 0.205, -0.08]) + H, e + np.array([s * 0.04, 0.19, 0.2]) + H], [0.045, 0.075, 0.03], 8, 9)
    add('skin', v, f, SCALE, 'head')
    # upper teeth
    for i in range(7):
        k = i / 6
        x, z = s * (0.265 - 0.045 * k - (0.09 if i == 6 else 0)), -0.62 - k * 1.04
        h = (0.17, 0.12, 0.2, 0.13, 0.15, 0.23, 0.14)[i]
        spike(np.array([x, -0.06, z]) + H, np.array([x * 0.97, -0.09 - h, z - 0.02]) + H, 0.042, 'head', 3, 6, colors=(TOOTH, TOOTH))
    # crest: fans of spikes sweeping back from the skull and the cheeks
    for x, y, z, dx, dy, dz, r in ((0.14, 0.50, 0.02, 0.10, 0.46, 0.62, 0.085), (0.30, 0.42, 0.10, 0.34, 0.42, 0.72, 0.09), (0.41, 0.28, 0.16, 0.52, 0.24, 0.72, 0.085),
                                   (0.45, 0.12, 0.18, 0.60, 0.04, 0.66, 0.08), (0.42, -0.05, 0.16, 0.52, -0.14, 0.58, 0.07), (0.34, -0.2, 0.12, 0.38, -0.26, 0.46, 0.06),
                                   (0.22, 0.44, 0.36, 0.20, 0.34, 0.62, 0.075), (0.36, 0.26, 0.42, 0.36, 0.16, 0.56, 0.07), (0.40, -0.12, -0.12, 0.30, -0.12, 0.34, 0.05)):
        a = np.array([s * x, y, z])
        spike(a + H, a + np.array([s * dx, dy, dz]) + H, r, 'head', 6, 6, bend=0.05)
    spike(np.array([s * 0.14, 0.32, -1.42]) + H, np.array([s * 0.17, 0.47, -1.32]) + H, 0.045, 'head', 3, 6)
for z, h in ((-0.35, 0.18), (-0.05, 0.3), (0.28, 0.42)):
    spike(np.array([0, 0.48 - abs(z) * 0.12, z]) + H, np.array([0, 0.52 + h, z + 0.34]) + H, 0.07, 'head', 5, 6)

# lower jaw, hinged at (0, -0.16, -3.72)
J = np.array([0, -0.16, -3.72])
jawbone = [ball((0, -0.12, -0.35), (0.31, 0.13, 0.50)), ball((0, -0.10, -0.95), (0.235, 0.115, 0.52)), ball((0, -0.09, -1.32), (0.17, 0.11, 0.18)), ball((0, -0.2, -1.36), (0.07, 0.1, 0.09))]
for s in (-1, 1):
    jawbone += [ball((s * 0.27, -0.03, -0.12), (0.10, 0.15, 0.30)), ball((s * 0.195, -0.03, -0.8), (0.06, 0.075, 0.6), r=(0, s * 0.10, 0))]
jv, jf = melt(jawbone, 0.034, 1700, 3)
jc = skin_color(jv, np.clip((jv[:, 1] + 0.2) / 0.3, -1, 1) * 0.5 - 0.2)
jc = blend(jc, lin(MOUTH), smooth(-0.05, -0.015, jv[:, 1]) * smooth(0.21, 0.15, np.abs(jv[:, 0])))
add('skin', jv + J, jf, jc, 'jaw')
v, f = ball(np.array([0, 0.005, -0.66]) + J, (0.14, 0.05, 0.55), 14, 9)
add('skin', v, f, TONGUE, 'jaw')
for s in (-1, 1):
    for i in range(6):
        k = i / 5
        x, z = s * (0.225 - 0.05 * k - (0.055 if i == 5 else 0)), -0.42 - k * 1.0
        h = (0.11, 0.15, 0.1, 0.14, 0.2, 0.13)[i]
        spike(np.array([x, 0.0, z]) + J, np.array([x, 0.03 + h, z - 0.01]) + J, 0.038, 'jaw', 3, 6, colors=(TOOTH, TOOTH))
    spike(np.array([s * 0.16, -0.2, -0.75]) + J, np.array([s * 0.22, -0.40, -0.55]) + J, 0.05, 'jaw', 4, 6)
    spike(np.array([s * 0.24, -0.17, -0.3]) + J, np.array([s * 0.36, -0.36, -0.02]) + J, 0.055, 'jaw', 4, 6)
# the throat, where the fire is lit
v, f = ball(np.array([0, -0.10, -0.42]) + H, (0.26, 0.13, 0.30), 14, 9)
add('throat', v, f, 0xC4412F, 'head')


# ---------- wings ----------
def along(points, bones, count):
    # points on a bone with weights that hand over around the joints
    w = np.zeros((count, len(NAMES)))
    pos = np.linspace(0, len(points) - 1, count)
    for i, t in enumerate(pos):
        seg = min(int(t), len(points) - 2)
        k = t - seg
        if seg > 0 and k < 0.14:
            m = 0.5 + 0.5 * k / 0.14
            w[i, INDEX[bones[seg]]] += m
            w[i, INDEX[bones[seg - 1]]] += 1 - m
        elif seg < len(points) - 2 and k > 0.86:
            m = 0.5 + 0.5 * (1 - k) / 0.14
            w[i, INDEX[bones[seg]]] += m
            w[i, INDEX[bones[seg + 1]]] += 1 - m
        else:
            w[i, INDEX[bones[seg]]] += 1
    line = np.array([points[min(int(t), len(points) - 2)] + (points[min(int(t), len(points) - 2) + 1] - points[min(int(t), len(points) - 2)]) * (t - min(int(t), len(points) - 2)) for t in pos])
    return line, w


def limb(points, bones, radii, colors, sides=10, steps=22, mat='skin', flat=1.0):
    line, w = along([np.asarray(p, float) for p in points], bones, steps)
    r = np.interp(np.linspace(0, 1, steps), np.linspace(0, 1, len(radii)), radii)
    tan = unit(np.gradient(line, axis=0))
    side = unit(np.cross(tan, np.array([0.03, 1, 0.05])))
    nor = np.cross(side, tan)
    a = np.linspace(0, 2 * math.pi, sides, endpoint=False)
    v = (line[:, None] + r[:, None, None] * (side[:, None] * np.cos(a)[None, :, None] + nor[:, None] * np.sin(a)[None, :, None] * flat)).reshape(-1, 3)
    f = grid_faces(steps, sides) + [tuple(range(sides))[::-1], tuple((steps - 1) * sides + i for i in range(sides))]
    t = np.repeat(np.linspace(0, 1, steps), sides)
    c = blend(lin(colors[0]), lin(colors[1]), t)
    c = blend(c, lin(SCALE_DARK), smooth(0.05, 0.5, fuzz(v, 4.0)) * 0.35)
    add(mat, v, f, c, np.repeat(w, sides, 0))


def finger_line(s, i, t):
    # fingers arch a little, which gives the skin between them its shape
    m = np.array([s, 1, 1])
    a, b = WRIST * m, TIPS[i] * m
    t = np.asarray(t)[..., None]
    return a + (b - a) * t + np.array([0, 0.30, 0]) * np.sin(t * math.pi) * (1 - 0.15 * i)


for s, S in ((1, 'R'), (-1, 'L')):
    m = np.array([s, 1, 1])
    limb([SHOULDER * m, ELBOW * m, WRIST * m], ['arm' + S, 'fore' + S], [0.36, 0.27, 0.22, 0.2, 0.17, 0.13, 0.15], (SCALE, SCALE), 12, 26)
    for i in range(4):
        t = np.linspace(0, 1, 14)
        v, f = tube(finger_line(s, i, t), [0.095 - i * 0.006, 0.07, 0.05, 0.012], 7, 14)
        k = np.repeat(t, 7)
        add('skin', v, f, blend(lin(SCALE), lin(WING_BONE), k), 'finger%d%s' % (i + 1, S))
    # thumb claw
    w0 = WRIST * m
    spike(w0 + np.array([0, 0.02, -0.08]), w0 + np.array([s * 0.12, 0.16, -0.62]), 0.085, 'hand' + S, 6, 7, bend=0.1)
    spike(w0 + np.array([s * -0.1, 0.0, -0.05]), w0 + np.array([s * -0.22, 0.02, -0.42]), 0.06, 'hand' + S, 5, 6, bend=0.05)

    def sheet(pos, wts, nu, nv, edge):
        # one thin sheet, seen from both sides by its material
        v = pos.reshape(-1, 3)
        f = grid_faces(nu, nv, False)
        c = blend(lin(WING), lin(WING_EDGE), smooth(0.45, 1.0, edge.ravel()) * 0.7)
        c = blend(c, lin(WING_BONE), smooth(0.1, 0.5, fuzz(v * np.array([m[0], 1, 1]), 2.2, 4.0)) * 0.22)
        add('wing', v, f, c, wts.reshape(-1, len(NAMES)))

    # skin between neighbouring fingers, cut in a deep curve between the tips
    for i in range(3):
        nu, nv = 13, 9
        pos, wts, edge = np.zeros((nu, nv, 3)), np.zeros((nu, nv, len(NAMES))), np.zeros((nu, nv))
        for b in range(nv):
            q = b / (nv - 1)
            reach = 0.985 - (0.25 - 0.03 * i) * math.sin(q * math.pi) ** 0.85
            for a in range(nu):
                t = a / (nu - 1) * reach
                pos[a, b] = finger_line(s, i, t) * (1 - q) + finger_line(s, i + 1, t) * q - np.array([0, 0.16 * math.sin(q * math.pi) * math.sin(min(1, t) * math.pi) ** 0.7, 0])
                wts[a, b, INDEX['finger%d%s' % (i + 1, S)]] = 1 - q
                wts[a, b, INDEX['finger%d%s' % (i + 2, S)]] = q
                edge[a, b] = a / (nu - 1)
        sheet(pos, wts, nu, nv, edge)
    # skin between the last finger, the arm and the flank
    nu, nv = 13, 17
    arm, armw = along([WRIST * m, ELBOW * m, SHOULDER * m], ['fore' + S, 'arm' + S], nv)
    flank = np.array([0.50 * s, 0.10, 2.15])
    pos, wts, edge = np.zeros((nu, nv, 3)), np.zeros((nu, nv, len(NAMES))), np.zeros((nu, nv))
    for b in range(nv):
        q = b / (nv - 1)
        low = TIPS[3] * m * (1 - q) + flank * q
        low = low + (arm[b] - low) * 0.24 * math.sin(q * math.pi) ** 0.85
        lw = np.zeros(len(NAMES))
        lw[INDEX['finger4' + S]], lw[INDEX['body']] = 1 - smooth(0.1, 0.9, q), smooth(0.1, 0.9, q)
        aw = armw[b].copy()
        aw = aw * (1 - smooth(0.88, 1, q))
        aw[INDEX['body']] += 1 - aw.sum()
        for a in range(nu):
            t = a / (nu - 1)
            pos[a, b] = arm[b] * (1 - t) + low * t - np.array([0, 0.15 * math.sin(t * math.pi) * math.sin(q * math.pi), 0])
            if b == 0:
                pos[a, b] = finger_line(s, 3, t * 0.985)
            wts[a, b] = aw * (1 - t) + lw * t
            if b == 0:
                wts[a, b] = 0
                wts[a, b, INDEX['finger4' + S]] = 1
            edge[a, b] = t
    sheet(pos, wts, nu, nv, edge)
    # and in front of the elbow
    nu, nv = 5, 13
    front, fw = along([SHOULDER * m, ELBOW * m, WRIST * m], ['arm' + S, 'fore' + S], nv)
    pos, wts, edge = np.zeros((nu, nv, 3)), np.zeros((nu, nv, len(NAMES))), np.zeros((nu, nv))
    for b in range(nv):
        q = b / (nv - 1)
        ahead = SHOULDER * m * (1 - q) + WRIST * m * q + np.array([0, 0, 0.22 * math.sin(q * math.pi)])
        for a in range(nu):
            t = a / (nu - 1)
            pos[a, b] = front[b] * (1 - t) + ahead * t
            wts[a, b] = fw[b]
            edge[a, b] = t * 0.8
    sheet(pos, wts, nu, nv, edge)

    # ---------- legs ----------
    limb([HIP * m, KNEE * m, ANKLE * m], ['leg' + S, 'shin' + S], [0.36, 0.36, 0.28, 0.22, 0.17, 0.14, 0.13], (SCALE, SCALE), 12, 24)
    limb([ANKLE * m, TOE * m], ['foot' + S], [0.13, 0.15, 0.17, 0.13], (SCALE, SCALE), 10, 8, flat=0.8)
    ahead = unit(TOE - ANKLE)
    for k in (-1, 0, 1):
        base = TOE * m - ahead * 0.12 + np.array([k * 0.10, 0, 0])
        d = unit(ahead * m * np.array([0, 1, 1]) + np.array([k * 0.38, 0, 0]))
        v, f = tube([base, base + d * 0.24 + np.array([0, 0.03, 0.02]), base + d * 0.46], [0.09, 0.095, 0.07], 8, 7)
        add('skin', v, f, SCALE, 'foot' + S)
        spike(base + d * 0.42, base + d * 0.74 + np.array([0, -0.06, -0.03]), 0.066, 'foot' + S, 5, 6)
    back = ANKLE * m
    spike(back + np.array([0, 0.02, 0.08]), back + np.array([0, 0.28, 0.42]), 0.06, 'foot' + S, 4, 6)


# ---------- the broken chains ----------
def link(at, along_, up_, bone, r=0.105, thick=0.034):
    along_, up_ = unit(along_), np.asarray(up_, float)
    side = unit(np.cross(along_, up_))
    up_ = np.cross(side, along_)
    ring, tubeN = 12, 6
    v = []
    for i in range(ring):
        a = i * 2 * math.pi / ring
        c = along_ * math.cos(a) * r * 1.45 + up_ * math.sin(a) * r
        n = unit(along_ * math.cos(a) + up_ * math.sin(a))
        for j in range(tubeN):
            b = j * 2 * math.pi / tubeN
            v.append(np.asarray(at) + c + (n * math.cos(b) + side * math.sin(b)) * thick)
    f = [(i * tubeN + j, i * tubeN + (j + 1) % tubeN, ((i + 1) % ring) * tubeN + (j + 1) % tubeN, ((i + 1) % ring) * tubeN + j) for i in range(ring) for j in range(tubeN)]
    add('iron', v, f, IRON if rnd.random() < 0.6 else IRON_LIGHT, bone)


for z0, tilt in ((-2.62, 0.10), (-2.86, -0.12)):  # twice round the neck
    n = 15
    for i in range(n):
        a = i * 2 * math.pi / n + z0
        rr = 0.47
        p = np.array([math.cos(a) * rr, math.sin(a) * (rr + 0.045), z0 + tilt * math.cos(a)])
        t = np.array([-math.sin(a), math.cos(a), 0])
        o = np.array([math.cos(a), math.sin(a), 0])
        link(p, t, o if i % 2 else np.array([0, 0, 1.0]), 'neck4')
loop = curve([(-0.16, -0.50, -2.72), (-0.26, -0.95, -2.75), (-0.08, -1.35, -2.78), (0.14, -1.20, -2.76), (0.22, -0.80, -2.74), (0.14, -0.50, -2.74)], 60)
steps = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(loop, axis=0), axis=1))])
count = round(steps[-1] / 0.235)
for i in range(count):
    d = (i + 0.5) / count * steps[-1]
    p = np.array([np.interp(d, steps, loop[:, k]) for k in range(3)])
    q = np.array([np.interp(d + 0.05, steps, loop[:, k]) for k in range(3)])
    link(p, q - p, np.array([0, 0, 1.0]) if i % 2 else np.cross(q - p, np.array([0, 0, 1.0])), 'chain')
for s, S in ((1, 'R'), (-1, 'L')):  # a shackle and a few links on each ankle
    m = np.array([s, 1, 1])
    d = unit(ANKLE - KNEE) * m
    c = ANKLE * m - d * 0.2
    x = unit(np.cross(d, [0, 1, 0]))
    y = np.cross(x, d)
    ring = np.array([c + d * h + (x * math.cos(a) + y * math.sin(a)) * r for h, r in ((-0.07, 0.16), (-0.07, 0.215), (0.07, 0.215), (0.07, 0.16)) for a in np.linspace(0, 2 * math.pi, 14, endpoint=False)])
    add('iron', ring, grid_faces(4, 14) + [(3 * 14 + j, 3 * 14 + (j + 1) % 14, (j + 1) % 14, j) for j in range(14)], IRON, 'shin' + S)
    for i in range(3):
        link(c + np.array([s * 0.22, -0.16 - i * 0.2, 0.02]), (0, -1, 0.05), (1, 0, 0) if i % 2 else (0, 0, 1), 'shin' + S, 0.085, 0.03)

# ---------- armature: every bone points the same way ----------
arm_data = bpy.data.armatures.new('dragon')
rig = bpy.data.objects.new('dragon', arm_data)
bpy.context.scene.collection.objects.link(rig)
bpy.context.view_layer.objects.active = rig
bpy.ops.object.mode_set(mode='EDIT')
for name, (parent, at) in BONES.items():
    b = arm_data.edit_bones.new(name)
    b.head = to_blender(np.array(at, float))
    b.tail = b.head + Vector((0, 0.25, 0))
    b.roll = 0
    if parent:
        b.parent = arm_data.edit_bones[parent]
bpy.ops.object.mode_set(mode='OBJECT')

LOOK = {'skin': (0.62, 0, False), 'bone': (0.5, 0, False), 'wing': (0.6, 0, True), 'eye': (0.2, 0.7, False), 'gloss': (0.1, 0, False), 'shine': (0.2, 2, False), 'iron': (0.42, 0, False), 'throat': (0.6, 0.4, False)}
tris = 0
for mat, (v, f, c, w, _) in parts.items():
    v, c, w = np.concatenate(v), np.concatenate(c), np.concatenate(w)
    me = bpy.data.meshes.new(mat)
    me.from_pydata(to_blender(v).tolist(), [], f)
    me.validate()
    paint(me, np.clip(c, 0, 1), 'POINT')
    me.materials.append(material(mat, *LOOK[mat]))
    if mat != 'wing':
        import bmesh
        bm = bmesh.new()
        bm.from_mesh(me)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        bm.to_mesh(me)
        bm.free()
    me.shade_smooth()
    ob = bpy.data.objects.new(mat, me)
    bpy.context.scene.collection.objects.link(ob)
    ob.parent = rig
    ob.modifiers.new('rig', 'ARMATURE').object = rig
    for i, name in enumerate(NAMES):
        used = np.nonzero(w[:, i] > 0.002)[0]
        if len(used):
            g = ob.vertex_groups.new(name=name)
            for k in used:
                g.add([int(k)], float(w[k, i]), 'REPLACE')
    me.calc_loop_triangles()
    tris += len(me.loop_triangles)
print('DRAGON', tris, 'triangles')

# ---------- second pose: standing ----------
B = Matrix(((1, 0, 0), (0, 0, -1), (0, 1, 0)))  # game axes to Blender axes


def turn(x=0.0, y=0.0, z=0.0):  # game axes: first z, then x, then y
    r = Matrix.Rotation(y, 3, 'Y') @ Matrix.Rotation(x, 3, 'X') @ Matrix.Rotation(z, 3, 'Z')
    return r


def between(a, b):
    return Vector(a).rotation_difference(Vector(b)).to_matrix()


def frame(a, n):  # rotation whose x axis runs along a and whose y axis is close to n
    a = Vector(a).normalized()
    z = a.cross(Vector(n)).normalized()
    y = z.cross(a)
    return Matrix((a, y, z)).transposed()


world = {}
order = [n for n in NAMES]


def pose(turns):  # turns: rotations in the model's axes, absolute for the listed bones
    for name in order:
        parent = BONES[name][0]
        up_ = world[parent] if parent else Matrix.Identity(3)
        world[name] = turns.get(name, up_)
        local = up_.inverted() @ world[name]
        q = (B @ local @ B.inverted()).to_quaternion()
        pb = rig.pose.bones[name]
        pb.rotation_mode = 'QUATERNION'
        pb.rotation_quaternion = q


FLOOR = -2.05  # where the floor is below his root while he stands
stand = {'body': turn(0.10)}
for i, a in enumerate((0.34, 0.46, 0.42, 0.26, 0.05)):
    stand['neck%d' % (i + 1)] = turn(a)
stand['head'] = turn(-0.10)
stand['jaw'] = turn(-0.10)
for i, a in enumerate((0.26, 0.24, 0.16, 0.05, -0.06, -0.14, -0.22)):
    stand['tail%d' % (i + 1)] = turn(a, (i + 1) * 0.07)
stand['chain'] = turn(0)
for s, S in ((1, 'R'), (-1, 'L')):
    m = np.array([s, 1, 1])
    v = lambda *p: Vector((p[0] * s, p[1], p[2]))
    arm_to, fore_to = v(0.80, -0.30, 0.34), v(0.30, -1.08, -0.50)
    stand['arm' + S] = between((ELBOW - SHOULDER) * m, arm_to)
    stand['fore' + S] = between((WRIST - ELBOW) * m, fore_to)
    # the closed fan points up and back beside him
    flat = frame(unit((TIPS[1] - WRIST) * m), (0, 1, 0))
    closed = frame(v(0.55, 0.62, 0.95), v(0.95, -0.35, -0.25) if s > 0 else v(0.95, -0.35, -0.25))
    hand = closed @ flat.inverted()
    stand['hand' + S] = hand
    normal = hand @ Vector((0, 1, 0))
    for i, a in enumerate((0.16, 0.02, -0.12, -0.30)):
        stand['finger%d%s' % (i + 1, S)] = Matrix.Rotation(-a * s, 3, normal) @ hand
    stand['leg' + S] = between((KNEE - HIP) * m, v(0.30, -0.72, -0.50))
    stand['shin' + S] = between((ANKLE - KNEE) * m, v(0.0, -0.72, 0.62))
    stand['foot' + S] = between((TOE - ANKLE) * m, v(0.05, -0.42, -0.9))

rig.animation_data_create()
act = bpy.data.actions.new('stand')
rig.animation_data.action = act
pose(stand)
for name in NAMES:
    for at in (1, 2):
        rig.pose.bones[name].keyframe_insert('rotation_quaternion', frame=at)
bpy.context.scene.frame_start, bpy.context.scene.frame_end = 1, 2
bpy.context.scene.frame_set(1)
bpy.context.view_layer.update()
for n in ('handR', 'footR', 'head', 'tail7'):
    p = rig.pose.bones[n].head
    print('AT', n, [round(x, 2) for x in (p.x, p.z, -p.y)])

export(os.path.join(MODELS, 'dragon.glb'), export_animations=True, export_animation_mode='ACTIONS', export_skins=True, export_optimize_animation_size=False, export_all_influences=False, export_rest_position_armature=True)

if args:
    bpy.data.objects['skin'].data.shade_flat()  # the game does this in its material, which keeps the file small
    lights = [((-8, 14, -10), 2.3, (1, 0.95, 0.88)), ((10, 5, -3), 1.2, (0.7, 0.8, 1)), ((3, 8, 12), 1.6, (1, 0.9, 0.8))]
    floor = bpy.data.meshes.new('floor')
    floor.from_pydata(to_blender([(-30, FLOOR, -30), (30, FLOOR, -30), (30, FLOOR, 30), (-30, FLOOR, 30)]).tolist(), [], [(3, 2, 1, 0)])
    paint(floor, np.tile(lin(0x8A90A8), (4, 1)), 'POINT')
    floor.materials.append(material('floor'))
    ground = bpy.data.objects.new('floor', floor)
    bpy.context.scene.collection.objects.link(ground)
    part = args[1] if len(args) > 1 else 'all'
    if part in ('all', 'stand'):
        rig.animation_data.action = None
        stand['jaw'] = turn(-0.55)
        stand['head'] = turn(0.12)
        pose(stand)
        previews(args[0], 'dragon', {'stand': ((-9.5, 1.6, -9.5), (0.2, -0.2, -0.3), (1200, 900), 48), 'stand-front': ((0.5, 1.2, -13), (0, 0, 0), (1200, 800), 50)}, lights, (0.4, 0.44, 0.52))
    if part in ('all', 'fly'):
        rig.animation_data.action = None
        pose({'jaw': turn(-0.45)})
        ground.location.z = -6
        lights = lights if part == 'fly' else []
        previews(args[0], 'dragon', {'fly': ((-9, 4.5, -11), (0.3, 0, 0.6), (1200, 900), 42), 'face': ((-2.6, 0.9, -7.6), (0, -0.05, -3.9), (900, 800), 50)}, lights, (0.4, 0.44, 0.52))

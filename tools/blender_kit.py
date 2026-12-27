# Shared by build_castle.py and build_dragon.py: geometry helpers, export and preview pictures.
# All coordinates are the game's: x to the right, y up, -z ahead. to_blender() converts at the end.
import math
import os

import bpy
import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MODELS = os.path.join(ROOT, 'assets', 'models')


def lin(hex_):
    c = np.array([(hex_ >> 16) & 255, (hex_ >> 8) & 255, hex_ & 255]) / 255
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def smooth(a, b, x):
    t = np.clip((np.asarray(x, float) - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def unit(v):
    v = np.asarray(v, float)
    return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)


def to_blender(v):
    v = np.asarray(v, float)
    return np.stack([v[..., 0], -v[..., 2], v[..., 1]], -1)


def rot(v, x=0, y=0, z=0):
    cx, sx, cy, sy, cz, sz = math.cos(x), math.sin(x), math.cos(y), math.sin(y), math.cos(z), math.sin(z)
    m = np.array([[cy, 0, sy], [0, 1, 0], [-sy, 0, cy]]) @ np.array([[1, 0, 0], [0, cx, -sx], [0, sx, cx]]) @ np.array([[cz, -sz, 0], [sz, cz, 0], [0, 0, 1]])
    return np.asarray(v, float) @ m.T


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


def grid_faces(rows, cols, wrap=True):
    return [(i * cols + j, i * cols + (j + 1) % cols, (i + 1) * cols + (j + 1) % cols, (i + 1) * cols + j)
            for i in range(rows - 1) for j in range(cols if wrap else cols - 1)]


# Tube along points, closed at both ends
def tube(points, radii, sides=8, steps=10):
    c = curve(points, steps)
    r = np.interp(np.linspace(0, 1, steps), np.linspace(0, 1, len(radii)), radii)
    tan = unit(np.gradient(c, axis=0))
    side = unit(np.cross(tan, np.array([0.03, 1, 0.05])))
    nor = unit(np.cross(side, tan))
    a = np.linspace(0, 2 * math.pi, sides, endpoint=False)
    v = c[:, None] + r[:, None, None] * (side[:, None] * np.cos(a)[None, :, None] + nor[:, None] * np.sin(a)[None, :, None])
    f = grid_faces(steps, sides) + [tuple(range(sides))[::-1], tuple((steps - 1) * sides + i for i in range(sides))]
    return v.reshape(-1, 3), f


def ball(at, size, seg=16, rings=10, r=(0, 0, 0)):
    th = np.linspace(0, math.pi, rings)[:, None]
    ph = np.linspace(0, 2 * math.pi, seg, endpoint=False)[None]
    d = np.stack([np.sin(th) * np.cos(ph), np.cos(th) * np.ones_like(ph), np.sin(th) * np.sin(ph)], -1).reshape(-1, 3)
    return rot(d * np.asarray(size, float), *r) + np.asarray(at, float), grid_faces(rings, seg)


def material(name, rough=0.85, glow=0.0, two_sided=False):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    m.use_backface_culling = not two_sided
    n = m.node_tree.nodes['Principled BSDF']
    n.inputs['Roughness'].default_value = rough
    a = m.node_tree.nodes.new('ShaderNodeVertexColor')
    a.layer_name = 'Color'
    m.node_tree.links.new(a.outputs['Color'], n.inputs['Base Color'])
    if glow:
        m.node_tree.links.new(a.outputs['Color'], n.inputs['Emission Color'])
        n.inputs['Emission Strength'].default_value = glow
    return m


def paint(mesh, colors, domain):
    attr = mesh.color_attributes.new('Color', 'FLOAT_COLOR', domain)
    attr.data.foreach_set('color', np.hstack([colors, np.ones((len(colors), 1))]).ravel())
    mesh.color_attributes.render_color_index = mesh.color_attributes.active_color_index = 0


def export(path, **more):
    os.makedirs(MODELS, exist_ok=True)
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', export_yup=True, export_cameras=False, export_lights=False,
                              export_vertex_color='ACTIVE', export_texcoords=False, **more)
    print('SAVED', path, os.path.getsize(path), 'bytes')


# shots: name -> (eye, look at, (width, height), lens)
def previews(folder, prefix, shots, lights, ambient=(0.20, 0.24, 0.36), samples=32):
    os.makedirs(folder, exist_ok=True)
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.samples = samples
    sc.cycles.use_denoising = True
    sc.view_settings.view_transform = 'Standard'
    world = sc.world = bpy.data.worlds.new('w')
    world.use_nodes = True
    world.node_tree.nodes['Background'].inputs[0].default_value = (*ambient, 1)
    target = bpy.data.objects.new('aim', None)
    sc.collection.objects.link(target)

    def aim(ob, at):
        k = ob.constraints.new('TRACK_TO')
        k.target, k.track_axis, k.up_axis = at, 'TRACK_NEGATIVE_Z', 'UP_Y'

    middle = bpy.data.objects.new('middle', None)
    sc.collection.objects.link(middle)
    for at, power, colour in lights:
        d = bpy.data.lights.new('l', 'SUN')
        d.energy, d.color, d.angle = power, colour, 0.05
        o = bpy.data.objects.new('l', d)
        o.location = to_blender(np.array(at, float))
        sc.collection.objects.link(o)
        aim(o, middle)
    cam = sc.camera = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    cam.data.clip_end = 600
    sc.collection.objects.link(cam)
    aim(cam, target)
    for name, (eye, look, size, lens) in shots.items():
        cam.data.lens = lens
        cam.location = to_blender(np.array(eye, float))
        target.location = to_blender(np.array(look, float))
        sc.render.resolution_x, sc.render.resolution_y = size
        sc.render.filepath = os.path.join(folder, '%s-%s.png' % (prefix, name))
        bpy.ops.render.render(write_still=True)

// Low-poly model toolkit: every prop, wall and creature is assembled from small
// coloured pieces that are merged into one mesh, so whole scenes cost few draw calls.
import * as THREE from 'three';

export const uTime = { value: 0 };

// The world curves gently downwards into the distance. Patching the shared shader
// chunk applies it to every material, but not to the orthographic shadow camera.
THREE.ShaderChunk.project_vertex = THREE.ShaderChunk.project_vertex.replace(
  'gl_Position = projectionMatrix * mvPosition;',
  `#ifndef NO_BEND
    if (projectionMatrix[2][3] < -0.5) mvPosition.y -= 0.0011 * mvPosition.z * mvPosition.z;
  #endif
  gl_Position = projectionMatrix * mvPosition;`,
);

export const PAL = {
  night: 0x18224f, nightDeep: 0x0d1433, crimson: 0x9c1a2c, crimsonDeep: 0x5f0f1e,
  gold: 0xe5a93a, goldPale: 0xffd98a, emerald: 0x1f9e6e, emeraldDeep: 0x0f5a45,
  stone: 0x7b7a92, stoneDark: 0x4d4d68, stoneWarm: 0x94857f, wood: 0x7a4a2b, woodDark: 0x4a2b1b,
  iron: 0x3a3d50, cream: 0xfbe9c6, ember: 0xff7a1a, skin: 0xf4bf96,
};

export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function withSway(material) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uTime;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        attribute vec3 aSway; uniform float uTime;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        transformed.x += sin(uTime * 3.1 + aSway.y) * aSway.x;
        transformed.z += cos(uTime * 2.3 + aSway.y * 1.7) * aSway.x * 0.7;
        transformed.y += sin(uTime * 1.5 + aSway.y) * aSway.z;`);
  };
  return material;
}

export const solidMat = withSway(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.78, metalness: 0.02 }));
export const glowMat = withSway(new THREE.MeshBasicMaterial({ vertexColors: true }));

let haloTexture;
function softCircle() {
  if (haloTexture) return haloTexture;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255,255,255,0.75)');
  grad.addColorStop(0.35, 'rgba(255,255,255,0.22)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  haloTexture = new THREE.CanvasTexture(c);
  return haloTexture;
}
let haloMaterial;
function haloMat() {
  if (haloMaterial) return haloMaterial;
  haloMaterial = new THREE.PointsMaterial({
    size: 1, map: softCircle(), vertexColors: true, transparent: true,
    blending: THREE.AdditiveBlending, depthWrite: false, fog: false,
  });
  haloMaterial.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader
      .replace('uniform float size;', 'uniform float size; attribute float aSize;')
      .replace('gl_PointSize = size;', 'gl_PointSize = size * aSize;');
  };
  return haloMaterial;
}
export const HALO_LAYER = 1;

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler();
const _p = new THREE.Vector3(), _s = new THREE.Vector3(), _c = new THREE.Color(), _n3 = new THREE.Matrix3();
const _v = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
const _n = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
const _ab = new THREE.Vector3(), _ac = new THREE.Vector3();

const bucket = () => ({ pos: [], nor: [], col: [], sway: [] });

export class Builder {
  constructor(seed = 1) {
    this.rand = rng(seed);
    this.solid = bucket();
    this.glow = bucket();
    this.halos = [];
    this.base = new THREE.Matrix4();
  }

  // Runs `fn` twice, the second time mirrored left to right.
  mirrored(fn) {
    const keep = this.base.clone();
    fn(1);
    this.base.multiply(new THREE.Matrix4().makeScale(-1, 1, 1));
    fn(-1);
    this.base.copy(keep);
    return this;
  }

  within(matrix, fn) {
    const keep = this.base.clone();
    this.base.multiply(matrix);
    fn();
    this.base.copy(keep);
    return this;
  }

  // o: at, rot, scale, glow (brightness, 1 and above blooms), jitter, smooth, sway [amount, phase, bob]
  add(geo, color, o = {}) {
    const { at = [0, 0, 0], rot = [0, 0, 0], scale = 1, glow = 0, jitter = 0.07, smooth = false, sway } = o;
    const out = glow ? this.glow : this.solid;
    _p.fromArray(at);
    _q.setFromEuler(_e.set(rot[0], rot[1], rot[2]));
    if (typeof scale === 'number') _s.setScalar(scale); else _s.fromArray(scale);
    _m.compose(_p, _q, _s).premultiply(this.base);
    _n3.getNormalMatrix(_m);
    const flip = _m.determinant() < 0;
    const pos = geo.attributes.position, nor = geo.attributes.normal, idx = geo.index;
    const count = idx ? idx.count : pos.count;
    const piece = 1 + (this.rand() - 0.5) * jitter * 2;
    for (let i = 0; i < count; i += 3) {
      for (let k = 0; k < 3; k++) {
        const s = flip ? (k === 1 ? 2 : k === 2 ? 1 : 0) : k;
        const vi = idx ? idx.getX(i + s) : i + s;
        _v[k].fromBufferAttribute(pos, vi).applyMatrix4(_m);
        if (smooth) _n[k].fromBufferAttribute(nor, vi).applyMatrix3(_n3).normalize();
      }
      if (!smooth) {
        _n[0].crossVectors(_ab.subVectors(_v[1], _v[0]), _ac.subVectors(_v[2], _v[0]));
        if (_n[0].lengthSq() < 1e-14) continue;
        _n[0].normalize();
        _n[1].copy(_n[0]); _n[2].copy(_n[0]);
      }
      const shade = piece * (1 + (this.rand() - 0.5) * jitter * (smooth ? 0 : 0.8)) * (glow || 1);
      _c.set(color).multiplyScalar(shade);
      for (let k = 0; k < 3; k++) {
        out.pos.push(_v[k].x, _v[k].y, _v[k].z);
        out.nor.push(_n[k].x, _n[k].y, _n[k].z);
        out.col.push(_c.r, _c.g, _c.b);
        const w = typeof sway === 'function' ? sway(_v[k]) : sway;
        out.sway.push(w ? w[0] : 0, w ? w[1] : 0, w ? w[2] ?? 0 : 0);
      }
    }
    return this;
  }

  halo(x, y, z, size, color, strength = 1) {
    _p.set(x, y, z).applyMatrix4(this.base);
    _c.set(color).multiplyScalar(strength);
    this.halos.push([_p.x, _p.y, _p.z, size, _c.r, _c.g, _c.b]);
    return this;
  }

  build({ cast = true, receive = true, solid = solidMat, glow = glowMat } = {}) {
    const group = new THREE.Group();
    const make = (b, mat) => {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(b.nor, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(b.col, 3));
      g.setAttribute('aSway', new THREE.Float32BufferAttribute(b.sway, 3));
      const m = new THREE.Mesh(g, mat);
      m.frustumCulled = false;
      group.add(m);
      return m;
    };
    if (this.solid.pos.length) {
      const m = make(this.solid, solid);
      m.castShadow = cast;
      m.receiveShadow = receive;
    }
    if (this.glow.pos.length) make(this.glow, glow);
    if (this.halos.length) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(this.halos.flatMap((h) => h.slice(0, 3)), 3));
      g.setAttribute('aSize', new THREE.Float32BufferAttribute(this.halos.map((h) => h[3]), 1));
      g.setAttribute('color', new THREE.Float32BufferAttribute(this.halos.flatMap((h) => h.slice(4)), 3));
      const p = new THREE.Points(g, haloMat());
      p.frustumCulled = false;
      p.layers.set(HALO_LAYER);
      group.add(p);
    }
    return group;
  }
}

/* ---------- shapes ---------- */

// Long pieces are divided along their length so they follow the curve of the world.
export const box = (w, h, d) => new THREE.BoxGeometry(w, h, d, 1, 1, d > 5 ? Math.ceil(d / 2) : 1);
export const cyl = (rt, rb, h, n = 8, open = false) => new THREE.CylinderGeometry(rt, rb, h, n, 1, open);
export const cone = (r, h, n = 6) => new THREE.ConeGeometry(r, h, n);
export const ico = (r, detail = 1) => new THREE.IcosahedronGeometry(r, detail);
export const torus = (r, t, n = 6, m = 16, arc = Math.PI * 2) => new THREE.TorusGeometry(r, t, n, m, arc);
export const lathe = (points, n = 12) => new THREE.LatheGeometry(points.map(([x, y]) => new THREE.Vector2(x, y)), n);

// Box with softened, bevelled edges.
export function chamferBox(w, h, d, b = 0.08) {
  const g = new THREE.BoxGeometry(w, h, d, 3, 3, 3);
  const p = g.attributes.position;
  const half = [w / 2, h / 2, d / 2];
  const v = [0, 0, 0];
  for (let i = 0; i < p.count; i++) {
    v[0] = p.getX(i); v[1] = p.getY(i); v[2] = p.getZ(i);
    const edge = v.map((c, a) => Math.abs(Math.abs(c) - half[a]) < 1e-5);
    const n = edge.filter(Boolean).length;
    for (let a = 0; a < 3; a++) {
      const s = Math.sign(v[a]);
      if (!edge[a]) v[a] = s * (half[a] - b);
      else if (n === 2) v[a] = s * (half[a] - b * 0.32);
      else if (n === 3) v[a] = s * (half[a] - b * 0.45);
    }
    p.setXYZ(i, v[0], v[1], v[2]);
  }
  g.computeVertexNormals();
  return g;
}

// Paving slab or wall block: a raised top with sloped edges, lying in the XZ plane.
export function slab(w, d, h = 0.12, b = 0.06) {
  const x = w / 2, z = d / 2, X = x - b, Z = z - b;
  const P = [[-x, 0, -z], [x, 0, -z], [x, 0, z], [-x, 0, z], [-X, h, -Z], [X, h, -Z], [X, h, Z], [-X, h, Z]];
  const F = [[4, 7, 6, 5], [0, 4, 5, 1], [1, 5, 6, 2], [2, 6, 7, 3], [3, 7, 4, 0]];
  const pos = [];
  for (const [a, b2, c, d2] of F) for (const i of [a, b2, c, a, c, d2]) pos.push(...P[i]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

// Tube through points whose thickness follows `radii`, for horns, ribs, wands and bones.
export function taperTube(points, radii, sides = 6, steps = 12) {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)));
  const frames = curve.computeFrenetFrames(steps, false);
  const pos = [], index = [];
  const radiusAt = (t) => {
    const f = t * (radii.length - 1), i = Math.min(radii.length - 2, Math.floor(f));
    return THREE.MathUtils.lerp(radii[i], radii[i + 1], f - i);
  };
  for (let i = 0; i <= steps; i++) {
    const c = curve.getPointAt(i / steps), r = radiusAt(i / steps);
    for (let k = 0; k < sides; k++) {
      const a = (k / sides) * Math.PI * 2, cs = Math.cos(a) * r, sn = Math.sin(a) * r;
      const n = frames.normals[i], b = frames.binormals[i];
      pos.push(c.x + n.x * cs + b.x * sn, c.y + n.y * cs + b.y * sn, c.z + n.z * cs + b.z * sn);
    }
  }
  for (let i = 0; i < steps; i++) {
    for (let k = 0; k < sides; k++) {
      const a = i * sides + k, b = i * sides + ((k + 1) % sides), c = a + sides, d = b + sides;
      index.push(a, b, c, b, d, c);
    }
  }
  for (const [start, dir] of [[0, 1], [steps * sides, -1]]) {
    for (let k = 1; k < sides - 1; k++) {
      if (dir > 0) index.push(start, start + k + 1, start + k); else index.push(start, start + k, start + k + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

export function gothicShape(w, h, straight = 0.55) {
  const s = new THREE.Shape(), x = w / 2, y = h * straight;
  s.moveTo(-x, 0); s.lineTo(-x, y);
  s.quadraticCurveTo(-x, h * 0.86, 0, h);
  s.quadraticCurveTo(x, h * 0.86, x, y);
  s.lineTo(x, 0); s.closePath();
  return s;
}

export function starShape(r = 1, inner = 0.48, points = 5) {
  const s = new THREE.Shape();
  for (let i = 0; i < points * 2; i++) {
    const a = (i / (points * 2)) * Math.PI * 2 + Math.PI / 2, q = i % 2 ? r * inner : r;
    s[i ? 'lineTo' : 'moveTo'](Math.cos(a) * q, Math.sin(a) * q);
  }
  s.closePath();
  return s;
}

export const extrude = (shape, depth, bevel = 0, curveSegments = 6) => new THREE.ExtrudeGeometry(shape, {
  depth, curveSegments, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 1, steps: 1,
});

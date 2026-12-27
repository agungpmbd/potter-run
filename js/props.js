// Obstacles to jump or dodge, and treasures to collect.
import * as THREE from 'three';
import { Builder, HALO_LAYER, PAL, box, chamferBox, cone, cyl, extrude, ico, lathe, starShape, taperTube, torus } from './build.js';
import { LANE } from './world.js';

const CAULDRON = [[0, 0], [0.3, 0.02], [0.52, 0.18], [0.62, 0.42], [0.58, 0.66], [0.5, 0.78], [0.62, 0.86], [0.64, 0.94], [0.5, 0.95], [0.46, 0.8]];

function cauldron(b, x, y, z, s, brew) {
  b.within(new THREE.Matrix4().makeTranslation(x, y, z).scale(new THREE.Vector3(s, s, s)), () => {
    for (let i = 0; i < 3; i++) {
      const a = i * 2.1 + 0.5;
      b.add(cone(0.1, 0.3, 5), 0x2c2f42, { at: [Math.cos(a) * 0.36, 0.1, Math.sin(a) * 0.36], rot: [Math.PI, 0, 0] });
    }
    b.add(lathe(CAULDRON, 12), 0x454a63, { at: [0, 0.14, 0], jitter: 0.1 });
    b.add(torus(0.6, 0.05, 5, 12), PAL.gold, { at: [0, 0.66, 0], rot: [Math.PI / 2, 0, 0] });
    b.add(cyl(0.5, 0.5, 0.05, 10), brew, { at: [0, 1.0, 0], glow: 1.15 });
    for (let i = 0; i < 5; i++) {
      const a = i * 1.3, r = 0.1 + (i % 3) * 0.14;
      b.add(ico(0.09 + (i % 2) * 0.05, 1), brew, { at: [Math.cos(a) * r, 1.05, Math.sin(a) * r], glow: 1.7, sway: [0.02, i * 2, 0.06] });
    }
    for (const k of [-1, 1]) b.add(torus(0.13, 0.035, 5, 8), PAL.gold, { at: [k * 0.68, 0.72, 0], rot: [0, 0, 0] });
    b.halo(0, 1.2, 0, 2.6, brew, 0.4);
  });
}

function trunk(b, x, y, z, w, h, d, leather, sway) {
  const o = (at, extra) => ({ at: [x + at[0], y + at[1], z + at[2]], sway, ...extra });
  b.add(chamferBox(w, h * 0.62, d, 0.06), leather, o([0, h * 0.31, 0]));
  b.add(cyl(d / 2, d / 2, w, 10, false), leather, o([0, h * 0.62, 0], { rot: [0, 0, Math.PI / 2], scale: [((h * 0.38) / d) * 2, 1, 1] }));
  for (const k of [-0.36, 0.36]) {
    b.add(cyl(d / 2 + 0.03, d / 2 + 0.03, 0.12, 10), PAL.gold, o([k * w, h * 0.62, 0], { rot: [0, 0, Math.PI / 2], scale: [((h * 0.38) / d) * 2, 1, 1] }));
    b.add(box(0.12, h * 0.6, d + 0.06), PAL.gold, o([k * w, h * 0.3, 0]));
  }
  b.add(chamferBox(0.32, 0.32, 0.1, 0.04), PAL.gold, o([0, h * 0.58, d / 2 + 0.04]));
  b.add(cyl(0.06, 0.06, 0.06, 8), 0x46ffc0, o([0, h * 0.58, d / 2 + 0.1], { rot: [Math.PI / 2, 0, 0], glow: 1.8 }));
}

const magicRing = (b, y, r) => {
  b.add(torus(r, 0.03, 4, 22), 0x46ffc0, { at: [0, y, 0], rot: [Math.PI / 2, 0, 0], glow: 1.5 });
  b.halo(0, y + 0.1, 0, 3.2, 0x2fe0a0, 0.45);
};

const MODELS = {
  // low: jump over it or step round it
  cauldron(b) { cauldron(b, 0, 0, 0, 1.0, 0x46e07a); },
  trunk(b) {
    trunk(b, 0, 0.32, 0, 1.75, 0.8, 0.95, 0x8a4a2c, [0.03, 1, 0.07]);
    magicRing(b, 0.08, 0.75);
  },
  embers(b) {
    for (let i = 0; i < 46; i++) {
      const x = (b.rand() - 0.5) * 1.7, z = (b.rand() - 0.5) * 3.2, hot = b.rand();
      b.add(ico(0.12 + b.rand() * 0.15, 0), 0x3a2430, { at: [x, 0.05, z], rot: [b.rand() * 3, b.rand() * 3, 0] });
      if (hot > 0.35) b.add(ico(0.08 + b.rand() * 0.1, 0), hot > 0.7 ? 0xffa010 : 0xff4206, { at: [x + 0.05, 0.14, z], glow: 1.05 });
      if (hot > 0.55) {
        const h = 0.35 + b.rand() * 0.45, phase = b.rand() * 9;
        b.add(cone(0.12, h, 5), hot > 0.8 ? 0xffb01c : 0xff4a04, { at: [x, 0.1 + h / 2, z], glow: 1.05, sway: (v) => [v.y * 0.1, phase, 0] });
      }
    }
    b.halo(0, 0.4, 0.8, 3.4, 0xff6a20, 0.5).halo(0, 0.4, -0.8, 3.4, 0xff6a20, 0.5);
  },
  pillar1(b) { pillar(b, 1); },
  pillar3(b) { pillar(b, 3); },
  // tall: step round it
  cauldrons(b) {
    cauldron(b, -0.55, 0, 0.1, 0.88, 0x46e07a);
    cauldron(b, 0.55, 0, 0, 0.88, 0xffa52e);
    cauldron(b, 0, 0.95, 0, 0.92, 0x6f8cff);
    cauldron(b, 0.02, 1.95, 0, 0.62, 0xff5a6e);
  },
  trunks(b) {
    trunk(b, 0, 0.35, 0, 1.8, 0.85, 1.0, 0x7a2434, [0.03, 1, 0.06]);
    trunk(b, 0.08, 1.4, 0, 1.55, 0.75, 0.9, 0x2b4a8e, [0.05, 2.2, 0.08]);
    trunk(b, -0.06, 2.35, 0, 1.2, 0.62, 0.75, 0x1f7a58, [0.07, 3.5, 0.1]);
    magicRing(b, 0.1, 0.85);
  },
  crates,
  shelf,
  // high: duck under it. Both leave the same gap, marked by a bright edge and arrows pointing down.
  fireballs,
  net,
};

const GAP = 1.42; // a crouching wizard fits below this, a standing one does not

// The floor glows where he can pass, and big arrows above say how.
function wayUnder(b, x, w) {
  b.add(box(w, 0.03, 0.9), 0xffc65a, { at: [x, 0.05, 0], glow: 0.75, jitter: 0 });
  const s = new THREE.Shape([[0, -0.36], [0.4, 0.06], [0.16, 0.06], [0.16, 0.36], [-0.16, 0.36], [-0.16, 0.06], [-0.4, 0.06]].map(([px, py]) => new THREE.Vector2(px, py)));
  b.add(extrude(s, 0.08), 0xffe08a, { at: [x, GAP + 0.55, 0.36], glow: 1.25, jitter: 0 });
}

function post(b, x, h) {
  b.add(chamferBox(0.5, 0.3, 0.5, 0.06), 0x8d879c, { at: [x, 0.15, 0] });
  b.add(cyl(0.13, 0.16, h, 8), PAL.woodDark, { at: [x, h / 2, 0] });
  for (const y of [0.5, GAP, h - 0.12]) b.add(cyl(0.2, 0.2, 0.1, 8), PAL.gold, { at: [x, y, 0] });
  b.add(ico(0.2, 1), PAL.gold, { at: [x, h + 0.1, 0] });
}

// Three burning balls that float over one lane
function fireballs(b) {
  for (const [x, y, s, phase] of [[-0.62, 1.86, 0.36, 0.4], [0, 2.06, 0.46, 2.2], [0.62, 1.86, 0.36, 4]]) {
    const o = (at, extra) => ({ at, sway: [0.03, phase, 0.07], ...extra });
    b.add(ico(s, 1), 0xff4a0a, o([x, y, 0], { glow: 1.1 }));
    b.add(ico(s * 0.74, 1), 0xffc030, o([x, y, 0.16], { glow: 1.35 }));
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      b.add(cone(s * 0.34, s * 1.5, 5), i % 2 ? 0xff7a14 : 0xffa422, o([x + Math.cos(a) * s * 0.6, y + s * 0.95 + Math.sin(a * 2) * 0.05, Math.sin(a) * s * 0.6 - 0.1], { glow: 1.1 }));
    }
    b.halo(x, y, 0, 3, 0xff7a20, 0.55);
  }
  b.add(torus(0.95, 0.045, 5, 22), PAL.gold, { at: [0, GAP + 0.02, 0], rot: [Math.PI / 2, 0, 0], scale: [1, 0.42, 1], glow: 1.1 });
  wayUnder(b, 0, 1.7);
}

// A net of light across the whole corridor
function net(b) {
  const w = LANE * 3 - 0.5, top = 3.1, green = 0x46ffc0;
  for (const k of [-1, 1]) post(b, (k * w) / 2, top);
  b.add(cyl(0.07, 0.07, w, 6), PAL.gold, { at: [0, top - 0.12, 0], rot: [0, 0, Math.PI / 2] });
  b.add(cyl(0.075, 0.075, w, 6), 0xffc65a, { at: [0, GAP, 0], rot: [0, 0, Math.PI / 2], glow: 1.4, jitter: 0 });
  const high = top - 0.12 - GAP, step = high / 2;
  for (let x = -w / 2 + step / 2; x < w / 2; x += step) {
    for (const k of [-1, 1]) for (let row = 0; row < 2; row++) {
      b.add(cyl(0.024, 0.024, step * 1.414, 4), green, { at: [x, GAP + step * (row + 0.5), 0], rot: [0, 0, (k * Math.PI) / 4], glow: 1.15, sway: [0.03, x, 0] });
    }
  }
  for (const x of [-LANE, 0, LANE]) { wayUnder(b, x, LANE * 0.72); b.halo(x, GAP + 0.8, 0, 3.4, 0x2fe0a0, 0.3); }
  for (let i = 0; i < 9; i++) b.add(cone(0.09, 0.2, 6), PAL.gold, { at: [-w / 2 + ((i + 0.5) * w) / 9, GAP - 0.12, 0], sway: [0.05, i, 0] });
}


// Wooden boxes under a spell: the glowing star says that magic can break them.
function crates(b) {
  const crate = (x, y, z, s, turn, wood, phase) => {
    const o = (at, extra = {}) => ({ sway: [0.03, phase, 0.05], ...extra, at });
    b.within(new THREE.Matrix4().makeRotationY(turn).setPosition(x, y, z).scale(new THREE.Vector3(s, s, s)), () => {
      b.add(box(1.02, 1.02, 1.02), PAL.woodDark, o([0, 0.58, 0]));
      for (let i = 0; i < 4; i++) for (const k of [-1, 1]) b.add(box(1.08, 0.2, 0.08), wood, o([0, 0.2 + i * 0.255, k * 0.52]));
      for (const a of [-1, 1]) for (const k of [-1, 1]) b.add(box(0.16, 1.14, 0.16), PAL.gold, o([a * 0.52, 0.58, k * 0.52]));
      const star = extrude(starShape(0.33, 0.48), 0.05);
      b.add(star, 0x5dffbe, o([0, 0.58, 0.56], { glow: 1.7 }));
    });
  };
  crate(-0.42, 0, 0.05, 0.92, 0.1, 0xa8642f, 1);
  crate(0.48, 0, -0.05, 0.84, -0.16, 0x965526, 2.2);
  crate(0, 1.1, 0, 1.02, 0.12, 0xb87338, 3.4);
  crate(0.04, 2.28, 0, 0.66, -0.2, 0xa8642f, 4.6);
  magicRing(b, 0.08, 0.95);
}

// A bookcase that slid out of the wall, across two lanes. Too tall to jump, too heavy for magic.
function shelf(b) {
  const w = LANE * 2 - 0.7, h = 2.7, books = [0x9c1a2c, 0x2b4a8e, 0x1f7a58, 0xd9982e, 0x6b3a7a, 0xb8a07a];
  b.add(chamferBox(w, h, 0.5, 0.05), PAL.woodDark, { at: [0, h / 2, -0.12] });
  for (const k of [-1, 1]) b.add(chamferBox(0.22, h + 0.16, 0.95, 0.05), PAL.wood, { at: [(k * w) / 2, h / 2 + 0.05, 0] });
  for (let i = 0; i < 4; i++) b.add(chamferBox(w, 0.14, 0.92, 0.04), PAL.wood, { at: [0, 0.12 + i * 0.86, 0] });
  b.add(chamferBox(w + 0.4, 0.18, 1.05, 0.06), PAL.gold, { at: [0, h + 0.1, 0] });
  for (let row = 0; row < 3; row++) {
    for (let x = -w / 2 + 0.24; x < w / 2 - 0.2;) {
      const t = 0.13 + b.rand() * 0.13, tall = 0.46 + b.rand() * 0.2;
      if (b.rand() > 0.12) b.add(box(t * 0.92, tall, 0.5), books[Math.floor(b.rand() * books.length)], { at: [x + t / 2, 0.2 + row * 0.86 + tall / 2, 0.22], rot: [0, 0, b.rand() > 0.85 ? 0.14 : 0] });
      x += t;
    }
  }
  for (let i = 0; i < 9; i++) b.add(box(0.34, 0.1, 0.46), books[i % books.length], { at: [(b.rand() - 0.5) * w, 0.07, 0.75 + b.rand() * 0.6], rot: [0, b.rand() * 3, 0] });
}

function pillar(b, lanes) {
  const w = lanes * LANE - 0.5, r = 0.46;
  const pieces = lanes === 1 ? 2 : 5, seg = w / pieces;
  for (let i = 0; i < pieces; i++) {
    const x = -w / 2 + seg * (i + 0.5), drop = (b.rand() - 0.5) * 0.14;
    b.add(cyl(r, r, seg * 0.94, 9), 0xa09ab0, { at: [x, r - 0.04 + drop, drop], rot: [b.rand(), 0, Math.PI / 2 + drop * 0.4] });
    if (i) b.add(cyl(r + 0.05, r + 0.05, 0.1, 9), PAL.gold, { at: [x - seg / 2, r - 0.02, 0], rot: [0, 0, Math.PI / 2] });
  }
  b.add(chamferBox(0.5, 1.1, 1.1, 0.1), 0x8d879c, { at: [-w / 2 - 0.12, 0.5, 0], rot: [0.1, 0, 0.06] });
  for (let i = 0; i < lanes * 5; i++) {
    b.add(ico(0.1 + b.rand() * 0.16, 0), 0x857f96, { at: [(b.rand() - 0.5) * w, 0.08, 0.6 + b.rand() * 0.5 * (b.rand() > 0.5 ? 1 : -3.4)], rot: [b.rand() * 3, b.rand() * 3, 0] });
  }
  // Emerald ivy catches the eye against the stone
  for (let i = 0; i < lanes * 4; i++) b.add(ico(0.16, 0), PAL.emerald, { at: [-w / 2 + (i + 0.5) * (w / (lanes * 4)), 0.82 + b.rand() * 0.1, (b.rand() - 0.5) * 0.5], scale: [1.3, 0.5, 1] });
}

// span: how many lanes it blocks. magic: a spell breaks it. Everything magic glows, so a child
// can tell without reading.
export const OBSTACLES = {
  cauldron: { kind: 'low', len: 1.0, span: 1, magic: true },
  trunk: { kind: 'low', len: 1.0, span: 1, magic: true },
  embers: { kind: 'low', len: 2.6, span: 1, magic: true },
  pillar1: { kind: 'low', len: 0.9, span: 1 },
  pillar3: { kind: 'low', len: 0.9, span: 3 },
  cauldrons: { kind: 'tall', len: 1.0, span: 1, magic: true },
  trunks: { kind: 'tall', len: 1.0, span: 1, magic: true },
  crates: { kind: 'tall', len: 1.1, span: 1, magic: true },
  shelf: { kind: 'tall', len: 1.0, span: 2 },
  fireballs: { kind: 'high', len: 0.9, span: 1, magic: true },
  net: { kind: 'high', len: 0.6, span: 3, magic: true },
};

export class PropPool {
  constructor(scene) {
    this.scene = scene;
    this.models = {};
    for (const name of Object.keys(MODELS)) {
      const b = new Builder(name.length * 13);
      MODELS[name](b);
      this.models[name] = b.build();
    }
    this.free = {};
  }
  take(name) {
    const list = (this.free[name] ??= []);
    const group = list.pop() ?? this.scene.add(this.models[name].clone()).children.at(-1);
    group.visible = true;
    group.userData.name = name;
    return group;
  }
  give(group) {
    group.visible = false;
    this.free[group.userData.name].push(group);
  }
}

export function makeStarMesh(count) {
  const geo = extrude(starShape(0.42, 0.5), 0.12, 0.06, 1);
  geo.center();
  const mat = new THREE.MeshStandardMaterial({ color: 0xffbe1e, emissive: 0xff8a00, emissiveIntensity: 0.42, roughness: 0.35, metalness: 0.1, flatShading: true });
  const mesh = new THREE.InstancedMesh(geo, mat, count);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  return mesh;
}

// Permata Surya: a cut gem in the colours of the sun that drifts from lane to lane. Its rays
// turn slowly in the plane that faces the player.
export function makeSunGem() {
  const root = new THREE.Group(), b = new Builder(5);
  b.add(cone(0.34, 0.24, 8), 0xffd45a, { at: [0, 0.2, 0], glow: 1.35, jitter: 0.14 });
  b.add(cyl(0.34, 0.34, 0.12, 8), 0xffb02e, { at: [0, 0.02, 0], glow: 1.15, jitter: 0.1 });
  b.add(cone(0.34, 0.46, 8), 0xff8a2a, { at: [0, -0.27, 0], rot: [Math.PI, 0, 0], glow: 1.2, jitter: 0.14 });
  b.halo(0, 0, 0, 2.6, 0xffc040, 0.8);
  const r = new Builder(9);
  for (let i = 0; i < 12; i++) {
    const a = (i * Math.PI) / 6, l = i % 2 ? 0.2 : 0.34, at = 0.58 + l / 2;
    r.add(cone(0.06, l, 4), 0xfff0b0, { at: [Math.cos(a) * at, Math.sin(a) * at, 0], rot: [0, 0, a - Math.PI / 2], glow: 1.5, jitter: 0 });
  }
  const rays = r.build({ cast: false });
  root.add(b.build({ cast: false }), rays);
  root.userData.rays = rays;
  return root;
}

// The spell that flies ahead: a spinning star in a ball of light.
export function makeBolt(color) {
  const b = new Builder(21);
  b.add(ico(0.2, 1), 0xffffff, { glow: 1.9, jitter: 0 });
  for (const turn of [0, Math.PI / 2]) b.add(extrude(starShape(0.44, 0.4), 0.05), color, { rot: [0, turn, 0], glow: 1.8, jitter: 0.05 });
  b.halo(0, 0, 0, 3.4, color, 1);
  const g = b.build({ cast: false });
  g.visible = false;
  return g;
}

// Perisai Cermin: a curved wall of light. It is as wide as one lane and stands in front of the wizard.
export function makeShield(color) {
  const root = new THREE.Group(), light = (hex, opacity, extra) => new THREE.MeshBasicMaterial({ color: hex, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false, ...extra });
  const dome = (r, w, h) => new THREE.SphereGeometry(r, w, h, 0, Math.PI * 2, 0, 0.8).translate(0, -r * Math.cos(0.8), 0).rotateX(-Math.PI / 2);
  const wall = new THREE.Mesh(dome(1.95, 32, 8), light(color, 0.1));
  const lines = new THREE.Mesh(dome(1.96, 12, 4), light(0xffffff, 0.3, { wireframe: true }));
  const b = new Builder(31);
  b.add(torus(1.4, 0.06, 6, 40), color, { glow: 1.25, jitter: 0 });
  // The crossed arms that made it
  for (const k of [-1, 1]) b.add(cyl(0.05, 0.05, 1.25, 6), 0xffffff, { at: [0, 0, -0.52], rot: [0, 0, (k * Math.PI) / 4], glow: 1.1, jitter: 0 });
  b.halo(0, 0, -0.3, 5.2, color, 0.16);
  root.add(wall, lines, b.build({ cast: false, receive: false }));
  for (const m of [wall, lines]) m.frustumCulled = false;
  root.userData = { wall, lines };
  root.visible = false;
  return root;
}

// The broom he rides, handle forward
export function makeBroom(color) {
  const b = new Builder(17);
  b.add(taperTube([[0, 0.02, -1.35], [0.02, -0.03, -0.6], [-0.01, 0.0, 0.2], [0, 0.03, 0.85]], [0.03, 0.045, 0.05, 0.05], 7, 10), 0x8a5230);
  b.add(cyl(0.075, 0.075, 0.12, 8), PAL.gold, { at: [0, 0.03, 0.84], rot: [Math.PI / 2, 0, 0] });
  for (let i = 0; i < 22; i++) {
    const a = i * 2.4, r = 0.04 + (i % 5) * 0.035;
    b.add(taperTube([[Math.cos(a) * 0.03, 0.03 + Math.sin(a) * 0.03, 0.84], [Math.cos(a) * r * 1.5, 0.03 + Math.sin(a) * r * 1.5, 1.2], [Math.cos(a) * r * 0.8, 0.03 + Math.sin(a) * r * 0.8, 1.7 + (i % 3) * 0.08]], [0.03, 0.045, 0.008], 4, 5), i % 3 ? 0xd9a04a : 0xb87a30);
  }
  b.add(ico(0.06, 1), color, { at: [0, 0.02, -1.38], glow: 2 });
  b.halo(0, 0.05, 1.5, 1.8, color, 0.5);
  const g = b.build();
  g.visible = false;
  return g;
}

// Floating arrow above a wizard: up means jump, down means duck, sideways means step.
export function makeCueArrow() {
  const s = new THREE.Shape();
  for (const [i, [x, y]] of [[0, 0.62], [0.55, 0.05], [0.22, 0.05], [0.22, -0.5], [-0.22, -0.5], [-0.22, 0.05], [-0.55, 0.05]].entries()) s[i ? 'lineTo' : 'moveTo'](x, y);
  s.closePath();
  const root = new THREE.Group();
  const face = new THREE.Mesh(extrude(s, 0.14, 0.05), new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffe08a).multiplyScalar(1.1), fog: false }));
  const back = new THREE.Mesh(extrude(s, 0.08, 0.14), new THREE.MeshBasicMaterial({ color: 0x5f0f1e, fog: false }));
  back.position.z = -0.06;
  root.add(back, face);
  for (const m of root.children) m.layers.set(HALO_LAYER); // keeps arrows out of the looking glass
  root.visible = false;
  return root;
}

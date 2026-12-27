// The scenery: 24 m long chunks of great hall, star bridge and library that are
// recycled ahead of the runner, plus the sky, castle and mountains behind them.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import {
  Builder, PAL, uTime, box, chamferBox, cone, cyl, extrude, gothicShape, ico, lathe, slab, starShape, taperTube, torus,
} from './build.js';

export const LANE = 2.6;
export const CHUNK = 24;
export const laneX = (lane) => (lane - 1) * LANE;
const AHEAD = 6, BEHIND = 2;
const CASTLE_AT = 26, LAWN = 9; // metres from the finish to the castle gate, and from the bridge to the gate
// Moves a finish line by a few metres, so that the bridge ends exactly at the castle's lawn
export const fitGoal = (goal) => Math.round((goal + CASTLE_AT - LAWN) / CHUNK) * CHUNK - CASTLE_AT + LAWN;
const pick = (r, list) => list[Math.floor(r() * list.length)];

/* ---------- shared pieces ---------- */

function floor(b, tones, { carpet = false, half = 5.2 } = {}) {
  const r = b.rand;
  for (let lane = 0; lane < 3; lane++) {
    for (const side of [-0.65, 0.65]) {
      let z = 0;
      while (z < CHUNK - 0.01) {
        let d = pick(r, [1.5, 2, 2.5]);
        if (CHUNK - z - d < 1.5) d = CHUNK - z;
        b.add(slab(1.29, d - 0.02, 0.1, 0.05), pick(r, tones), {
          at: [laneX(lane) + side, -0.1 + r() * 0.012, -(z + d / 2)], jitter: 0.09,
        });
        z += d;
      }
    }
    if (carpet) {
      b.add(box(1.95, 0.02, CHUNK), lane === 1 ? 0x8e1828 : 0x7c1524, { at: [laneX(lane), 0.03, -CHUNK / 2], jitter: 0.02 });
      for (const s of [-1, 1]) b.add(box(0.1, 0.025, CHUNK), PAL.gold, { at: [laneX(lane) + s * 0.84, 0.034, -CHUNK / 2], jitter: 0.02 });
      for (let z = 1.5; z < CHUNK; z += 3) {
        b.add(cyl(0.3, 0.3, 0.02, 4), PAL.gold, { at: [laneX(lane), 0.036, -z], scale: [0.7, 1, 1.25], jitter: 0.04 });
      }
    }
  }
  b.add(box(half * 2, 0.1, CHUNK), 0x2a2a48, { at: [0, -0.13, -CHUNK / 2], jitter: 0 });
  // Glowing inlay between the lanes so a small child can read the three paths.
  for (const x of [-1.5, -0.5, 0.5, 1.5]) {
    b.add(box(0.07, 0.03, CHUNK), PAL.goldPale, { at: [x * LANE, 0.01, -CHUNK / 2], glow: 0.95, jitter: 0 });
  }
  b.mirrored(() => {
    for (let z = 0; z < CHUNK; z += 2) {
      b.add(slab(half - 3.95, 1.96, 0.16, 0.06), PAL.stoneDark, { at: [(half + 3.95) / 2, -0.08, -(z + 1)] });
    }
  });
}

function blockWall(b, x, height, tones) {
  const r = b.rand;
  b.add(box(0.1, height + 1, CHUNK), 0x2c2a48, { at: [x + 0.04, height / 2, -CHUNK / 2], jitter: 0 });
  for (let row = 0, y = 0; y < height; row++, y += 1.25) {
    for (let z = row % 2 ? -1 : 0; z < CHUNK; z += 2) {
      b.add(slab(1.24, 1.97, 0.1 + r() * 0.07, 0.07), pick(r, tones), {
        at: [x, y + 0.625, -(z + 1)], rot: [0, 0, Math.PI / 2], jitter: 0.08,
      });
    }
  }
}

function torch(b, x, y, z) {
  b.add(taperTube([[x + 0.35, y - 0.35, z], [x + 0.05, y - 0.3, z], [x, y - 0.02, z]], [0.05, 0.05, 0.07], 5, 5), PAL.iron, { at: [0, 0, 0] });
  b.add(lathe([[0.06, -0.12], [0.2, 0.05], [0.24, 0.22], [0.16, 0.22]], 7), PAL.gold, { at: [x, y, z] });
  const phase = b.rand() * 9;
  const lick = (v) => [Math.max(0, v.y - y - 0.2) * 0.12, phase, 0];
  b.add(cone(0.2, 0.75, 6), 0xff4a04, { at: [x, y + 0.5, z], glow: 1, sway: lick });
  b.add(cone(0.13, 0.5, 6), 0xffb01c, { at: [x - 0.1, y + 0.4, z], glow: 1.15, sway: lick });
  b.halo(x - 0.1, y + 0.45, z, 4.4, 0xff8a30, 0.55);
}

function banner(b, x, y, z, cloth, trim, seed) {
  const w = 0.95, h = 3.6;
  const s = new THREE.Shape();
  s.moveTo(-w, 0); s.lineTo(-w, -h); s.lineTo(0, -h - 0.75); s.lineTo(w, -h); s.lineTo(w, 0); s.closePath();
  const move = (v) => [Math.max(0, y - v.y) * 0.018, seed + v.y * 0.6, 0];
  const at = [x, y, z], rot = [0, -Math.PI / 2, 0];
  b.add(extrude(s, 0.04), trim, { at, rot, sway: move, jitter: 0.02 });
  b.add(extrude(s, 0.05), cloth, { at: [x - 0.03, y - 0.05, z], rot, scale: [0.86, 0.955, 1], sway: move, jitter: 0.03 });
  b.add(extrude(starShape(0.45, 0.42, seed % 2 ? 4 : 5), 0.05), trim, { at: [x - 0.07, y - 1.55, z], rot, sway: move, jitter: 0.02 });
  for (const k of [0, 1]) {
    const c = new THREE.Shape();
    c.moveTo(-0.55, 0); c.lineTo(0, -0.42); c.lineTo(0.55, 0); c.lineTo(0.55, -0.2); c.lineTo(0, -0.62); c.lineTo(-0.55, -0.2); c.closePath();
    b.add(extrude(c, 0.05), trim, { at: [x - 0.07, y - 2.5 - k * 0.45, z], rot, sway: move, jitter: 0.02 });
  }
  b.add(cyl(0.05, 0.05, 2.3, 6), PAL.gold, { at: [x, y + 0.04, z], rot: [Math.PI / 2, 0, 0] });
}

function floatingCandle(b, x, y, z) {
  const phase = b.rand() * 9, sway = [0.03, phase, 0.16], h = 0.35 + b.rand() * 0.3;
  b.add(cyl(0.07, 0.085, h, 7), PAL.cream, { at: [x, y, z], sway, jitter: 0.03 });
  b.add(cone(0.055, 0.2, 5), 0xffb13d, { at: [x, y + h / 2 + 0.12, z], sway, glow: 2.2, jitter: 0 });
  b.halo(x, y + h / 2 + 0.12, z, 1.5, 0xffa23c, 0.7);
}

const GLASS = [0x3a62d8, 0x2b4bb0, 0x5d86f2, 0xe5a93a, 0xb3283c, 0x23966c];

function stainedWindow(b, x, y, z, w, h) {
  const rot = [0, -Math.PI / 2, 0];
  const frame = gothicShape(w + 0.7, h + 0.5);
  frame.holes.push(gothicShape(w, h));
  b.add(extrude(frame, 0.3, 0.05), PAL.stoneWarm, { at: [x, y - 0.1, z], rot, jitter: 0.03 });
  const cols = 4, rows = Math.round(h / 0.62), cw = w / cols, rh = h / rows;
  for (let j = 0; j < rows; j++) {
    const v = (j + 0.5) / rows;
    const halfW = v < 0.55 ? w / 2 : (w / 2) * Math.sqrt(Math.max(0, 1 - ((v - 0.55) / 0.45) ** 1.6));
    for (let i = 0; i < cols; i++) {
      const u = -w / 2 + (i + 0.5) * cw;
      if (Math.abs(u) - cw * 0.3 > halfW) continue;
      const color = (i + j) % 3 === 0 ? pick(b.rand, GLASS) : GLASS[(i * 2 + j) % 3];
      b.add(box(0.03, rh * 0.88, Math.min(cw * 0.88, 2 * (halfW - Math.abs(u)) + cw * 0.4)), color, {
        at: [x - 0.02, y + (j + 0.5) * rh, z + u], glow: 0.95, jitter: 0.22,
      });
    }
  }
  b.add(extrude(gothicShape(w, h), 0.02), 0x10142c, { at: [x + 0.05, y, z], rot, jitter: 0 });
  b.halo(x - 0.5, y + h * 0.5, z, h * 1.7, 0x4a6cff, 0.2);
}

function column(b, x, z, height, tone) {
  b.add(chamferBox(1.35, 0.55, 1.35, 0.1), tone, { at: [x, 0.27, z] });
  b.add(cyl(0.5, 0.56, height, 8), tone, { at: [x, 0.5 + height / 2, z] });
  for (const y of [0.75, height * 0.56, height + 0.2]) b.add(torus(0.52, 0.09, 5, 8), PAL.gold, { at: [x, y, z], rot: [Math.PI / 2, 0, 0], jitter: 0.03 });
  b.add(cyl(0.82, 0.5, 0.65, 8), tone, { at: [x, height + 0.7, z] });
}

function owl(b, x, y, z, s = 1) {
  b.within(new THREE.Matrix4().makeTranslation(x, y, z).scale(new THREE.Vector3(s, s, s)), () => {
    b.add(ico(0.4, 1), PAL.stone, { at: [0, 0.42, 0], scale: [0.9, 1.15, 0.85] });
    b.add(ico(0.34, 1), PAL.stone, { at: [0, 0.98, 0] });
    for (const k of [-1, 1]) {
      b.add(cone(0.1, 0.28, 4), PAL.stoneDark, { at: [0.05, 1.28, k * 0.2], rot: [k * 0.35, 0, 0] });
      b.add(ico(0.38, 1), PAL.stoneDark, { at: [0.05, 0.45, k * 0.3], scale: [0.7, 1, 0.3] });
      b.add(ico(0.1, 1), 0xffb02e, { at: [-0.27, 1.02, k * 0.14], glow: 1.6 });
    }
    b.add(cone(0.06, 0.18, 4), PAL.gold, { at: [-0.35, 0.92, 0], rot: [0, 0, 2.4] });
  });
}

/* ---------- chunk kinds ---------- */

function hallChunk(seed) {
  const b = new Builder(seed);
  floor(b, [0x62607c, 0x6d6a86, 0x585672], { carpet: true });
  b.mirrored((side) => {
    blockWall(b, 6.6, 9, [0x5d5a78, 0x6a6684, 0x524f6c, 0x716a7e]);
    b.add(box(0.7, 0.4, CHUNK), PAL.stoneWarm, { at: [6.3, 9.1, -CHUNK / 2] });
    for (let i = 0; i < 3; i++) {
      const z = -i * 8 - 1.2;
      column(b, 5.75, z, 7, 0x837d96);
      torch(b, 4.95, 3.3, z);
      const zc = z - 4;
      if ((i + seed + (side > 0 ? 0 : 1)) % 3 === 0) {
        banner(b, 6.25, 7.4, zc, [PAL.crimson, PAL.emeraldDeep, 0x24388f][(seed + i) % 3], PAL.gold, seed + i);
        b.add(chamferBox(0.9, 0.9, 0.9, 0.1), PAL.stoneDark, { at: [5.8, 0.45, zc] });
        owl(b, 5.8, 0.9, zc, 1.1);
      } else {
        stainedWindow(b, 6.35, 2.1, zc, 2.9, 5.6);
      }
    }
  });
  for (let i = 0; i < 3; i++) {
    const z = -i * 8 - 1.2;
    b.add(taperTube([[-5.75, 8, z], [-5.1, 10.4, z], [-2.9, 12.4, z], [0, 13.4, z], [2.9, 12.4, z], [5.1, 10.4, z], [5.75, 8, z]],
      [0.42, 0.34, 0.42], 6, 14), 0x837d96);
    b.add(ico(0.55, 0), PAL.gold, { at: [0, 13.3, z] });
  }
  for (let i = 0; i < 15; i++) {
    const x = (b.rand() * 2 - 1) * 4.2;
    floatingCandle(b, x, 5.6 + b.rand() * 3.4 + Math.abs(x) * 0.1, -b.rand() * CHUNK);
  }
  return b.build();
}

function bridgeChunk(seed) {
  const b = new Builder(seed + 50);
  floor(b, [0x7680a6, 0x6a7398, 0x828cb0], { half: 5.4 });
  b.mirrored((side) => {
    for (let z = 0; z < CHUNK; z += 2) {
      b.add(chamferBox(0.75, 0.95, 1.94, 0.09), pick(b.rand, [0x747ea4, 0x67709a, 0x808aae]), { at: [5.2, 0.45, -(z + 1)] });
      if (z % 4 === 0) b.add(chamferBox(0.8, 0.55, 1.1, 0.08), 0x7a84aa, { at: [5.2, 1.2, -(z + 1)] });
    }
    b.add(box(1.2, 3, CHUNK), 0x3e476e, { at: [5.1, -1.6, -CHUNK / 2] });
    for (const [i, z] of [-4, -16].entries()) {
      b.add(chamferBox(1.25, 2.1, 1.25, 0.12), 0x6d769c, { at: [5.35, 1, z] });
      b.add(chamferBox(1.5, 0.3, 1.5, 0.1), 0x8a94b8, { at: [5.35, 2.15, z] });
      if ((i + seed + (side > 0 ? 0 : 1)) % 2) { owl(b, 5.35, 2.3, z, 1.35); continue; }
      b.add(cyl(0.07, 0.11, 2.6, 6), PAL.iron, { at: [5.35, 3.6, z] });
      b.add(taperTube([[5.35, 4.85, z], [5.0, 5.25, z], [4.5, 5.0, z]], [0.07, 0.05], 5, 6), PAL.iron);
      b.add(cyl(0.3, 0.2, 0.6, 6), 0xffb347, { at: [4.5, 4.45, z], glow: 1.7, sway: [0.05, z, 0] });
      b.add(cone(0.42, 0.35, 6), PAL.iron, { at: [4.5, 4.92, z], sway: [0.05, z, 0] });
      b.add(cyl(0.12, 0.26, 0.14, 6), PAL.iron, { at: [4.5, 4.1, z], sway: [0.05, z, 0] });
      b.halo(4.5, 4.45, z, 5.5, 0xff9a3c, 0.6);
    }
  });
  // Bunting between the lamp posts keeps the open bridge festive and shows speed.
  const z = -10;
  b.add(taperTube([[-5.3, 7.4, z], [-2.6, 6.5, z], [0, 6.2, z], [2.6, 6.5, z], [5.3, 7.4, z]], [0.04, 0.04], 4, 12), PAL.gold);
  b.mirrored(() => b.add(cyl(0.09, 0.13, 7.2, 6), PAL.iron, { at: [5.35, 3.8, z] }));
  for (let i = -4; i <= 4; i++) {
    const s = new THREE.Shape(); s.moveTo(-0.36, 0); s.lineTo(0, -0.95); s.lineTo(0.36, 0); s.closePath();
    b.add(extrude(s, 0.03), [PAL.crimson, PAL.gold, PAL.emerald][(i + 6) % 3], {
      at: [i * 1.12, 6.2 + (i * 1.12) ** 2 * 0.043, z], sway: (v) => [Math.max(0, 6.9 - v.y) * 0.08, i, 0],
    });
  }
  return b.build();
}

const BOOKS = [0x9c2233, 0x7a1b2c, 0xd39a35, 0x2b3f8e, 0x1f7a58, 0xa8623a, 0x5a3a7a, 0xd9c49a];

function libraryChunk(seed) {
  const b = new Builder(seed + 90);
  const r = b.rand;
  floor(b, [0x8a6148, 0x7c5540, 0x966a4e]);
  b.mirrored((side) => {
    b.add(box(0.3, 11, CHUNK), PAL.woodDark, { at: [6.9, 5.4, -CHUNK / 2] });
    for (let i = 0; i <= 6; i++) {
      b.add(chamferBox(1.0, 10.6, 0.34, 0.07), PAL.wood, { at: [6.25, 5.2, -i * 4 + (i ? 0 : -0.17) + (i === 6 ? 0.17 : 0)] });
    }
    for (let row = 0; row < 8; row++) {
      const y = 0.35 + row * 1.32;
      b.add(box(0.95, 0.14, CHUNK), PAL.wood, { at: [6.3, y, -CHUNK / 2] });
      for (let bay = 0; bay < 6; bay++) {
        let z = bay * 4 + 0.3;
        const end = bay * 4 + 3.75;
        while (z < end) {
          const t = 0.2 + r() * 0.24, h = 0.72 + r() * 0.38;
          if (z + t > end) break;
          if (r() < 0.06) {
            b.add(ico(0.24, 1), [0x38d8a0, 0xffb648, 0x6f8cff][Math.floor(r() * 3)], { at: [6.0, y + 0.36, -(z + 0.3)], glow: 1.35 });
            b.halo(5.8, y + 0.36, -(z + 0.3), 1.8, 0xffc070, 0.4);
            z += 0.7;
            continue;
          }
          b.add(box(0.62, h, t * 0.94), pick(r, BOOKS), { at: [6.12 + r() * 0.1, y + 0.07 + h / 2, -(z + t / 2)], rot: [r() < 0.1 ? 0.14 : 0, 0, 0], jitter: 0.1 });
          if (r() < 0.45) b.add(box(0.02, 0.08, t * 0.96), PAL.gold, { at: [5.79 + r() * 0.01, y + 0.1 + h * 0.75, -(z + t / 2)] });
          z += t;
        }
      }
    }
    // Rolling ladder and a reading lamp per side
    const lz = side > 0 ? -7 : -18;
    for (const k of [-0.4, 0.4]) b.add(cyl(0.06, 0.06, 8.6, 5), PAL.gold, { at: [5.35, 4.1, lz + k], rot: [0, 0, -0.12] });
    for (let i = 0; i < 10; i++) b.add(cyl(0.045, 0.045, 0.8, 5), PAL.wood, { at: [4.92 + i * 0.1, 0.6 + i * 0.82, lz], rot: [Math.PI / 2, 0, 0] });
    for (const z of [-4, -12, -20]) torch(b, 5.4, 3.7, z);
  });
  for (let i = 0; i < 2; i++) {
    const z = -6 - i * 12;
    b.add(taperTube([[-6.2, 10.4, z], [0, 11.4, z], [6.2, 10.4, z]], [0.3, 0.3], 4, 8), PAL.wood);
    b.add(torus(1.5, 0.09, 5, 14), PAL.gold, { at: [0, 8.4, z], rot: [Math.PI / 2, 0, 0] });
    b.add(cyl(0.03, 0.03, 2.8, 4), PAL.gold, { at: [0, 9.8, z] });
    for (let k = 0; k < 7; k++) floatingCandle(b, Math.cos(k * 0.9) * 1.5, 8.7, z + Math.sin(k * 0.9) * 1.5);
  }
  // Open books that flutter overhead, beside the way of the broom and its camera
  for (let i = 0; i < 6; i++) {
    const at = [(i % 2 ? 1 : -1) * (3.1 + r() * 1.5), 5.4 + r() * 2, -r() * CHUNK], phase = r() * 9;
    for (const s of [-1, 1]) {
      const flap = (v) => [0.02, phase, 0.2 + Math.abs(v.x - at[0]) * 0.35];
      b.add(box(0.5, 0.05, 0.62), pick(r, BOOKS), { at: [at[0] + s * 0.24, at[1], at[2]], rot: [0, 0, s * 0.3], sway: flap });
      b.add(box(0.44, 0.09, 0.54), PAL.cream, { at: [at[0] + s * 0.23, at[1] + 0.06, at[2]], rot: [0, 0, s * 0.3], sway: flap });
    }
  }
  return b.build();
}

// A great archway that hides the change from one place to the next.
function gateChunk() {
  const b = new Builder(7);
  floor(b, [0x716d86, 0x7b7790, 0x656178]);
  const wall = new THREE.Shape();
  wall.moveTo(-26, -6); wall.lineTo(26, -6); wall.lineTo(26, 17); wall.lineTo(-26, 17); wall.closePath();
  const hole = gothicShape(10.4, 10.5, 0.5);
  wall.holes.push(hole);
  b.add(extrude(wall, 3, 0), 0x55516e, { at: [0, 0, -14], jitter: 0.02 });
  for (const [w, h, d, color] of [[11.8, 11.5, 0.5, 0x8d86a0], [10.9, 10.85, 0.8, PAL.gold]]) {
    const ring = gothicShape(w, h, 0.5);
    ring.holes.push(gothicShape(d > 0.6 ? 10.2 : 10.4, d > 0.6 ? 10.4 : 10.5, 0.5)); // not the same edge, or the two would flicker
    b.add(extrude(ring, d, 0.05), color, { at: [0, 0, -11], jitter: 0.03 });
    b.add(extrude(ring, d, 0.05), color, { at: [0, 0, -14 - d], jitter: 0.03 });
  }
  b.mirrored(() => {
    b.add(chamferBox(1.9, 7, 2, 0.2), 0x6a6684, { at: [6.9, 3.5, -10.6] });
    b.add(cone(1.5, 2.4, 4), PAL.crimson, { at: [6.9, 8.2, -10.6], rot: [0, Math.PI / 4, 0] });
    torch(b, 5.8, 3.6, -10.4);
    owl(b, 5.5, 0, -8.4, 1.3);
    b.add(box(1.2, 3, CHUNK), 0x3e476e, { at: [5.1, -1.6, -CHUNK / 2] });
    for (const z0 of [0, -14]) b.add(box(0.6, 1.6, 10), 0x5d5a78, { at: [5.6, 0.7, z0 - 5] });
  });
  b.add(extrude(starShape(1, 0.45, 8), 0.3, 0.05), 0xffc65a, { at: [0, 12.6, -10.9], glow: 1.4 });
  b.halo(0, 12.6, -10, 7, 0xffb040, 0.7);
  return b.build();
}

// Hogwarts, at the end of the run. The model comes from Blender (tools/build_castle.py): the gate
// stands at x = 0, z = 0 and the lawn begins at z = 9.5. Must be loaded before the World is made.
let hogwarts;
export async function loadCastle() {
  hogwarts = (await new GLTFLoader().loadAsync('assets/models/hogwarts.glb')).scene;
}

function castleFront() {
  const group = hogwarts.clone();
  group.traverse((m) => {
    if (!m.isMesh) return;
    m.frustumCulled = false; // the curved world moves it away from where three.js expects it
    if (m.material.name === 'light') { m.material = new THREE.MeshBasicMaterial({ vertexColors: true, color: new THREE.Color(1.35, 1.25, 1.1) }); return; }
    // Sandstone would turn grey in the blue night light, so it keeps some warmth of its own.
    m.material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88, emissive: 0x6a5a4a });
    m.material.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance *= vColor.rgb;');
    };
    m.castShadow = m.receiveShadow = true;
  });
  // What moves or glows: flags, house banners, torches and light around the windows
  const b = new Builder(64);
  const flag = (x, y, z, color, size = 1) => {
    b.add(cyl(0.08, 0.1, 3.4 * size, 5), PAL.gold, { at: [x, y + 1.7 * size, z] });
    const s = new THREE.Shape(); s.moveTo(0, 0); s.lineTo(2.8 * size, -0.7 * size); s.lineTo(0, -1.4 * size); s.closePath();
    b.add(extrude(s, 0.06), color, { at: [x + 0.08, y + 3.3 * size, z], sway: (v) => [Math.max(0, v.x - x) * 0.14, y, 0.05] });
  };
  flag(0, 52.8, -17, PAL.crimson, 1.5);
  flag(18.5, 34.0, -3.5, PAL.emerald);
  flag(-29.6, 9.4, 6.6, PAL.gold, 0.8);
  b.mirrored((side) => {
    // House banners beside the gate, facing the road
    const cloth = (w, h) => { const s = new THREE.Shape(); s.moveTo(-w, 0); s.lineTo(-w, -h); s.lineTo(0, -h - w); s.lineTo(w, -h); s.lineTo(w, 0); s.closePath(); return s; };
    const sway = (v) => [Math.max(0, 10 - v.y) * 0.016, side + v.y * 0.6, 0];
    b.add(extrude(cloth(0.62, 4.1), 0.05), PAL.gold, { at: [5.6, 10, 1.05], sway, jitter: 0.02 });
    b.add(extrude(cloth(0.5, 3.95), 0.05), side > 0 ? PAL.crimson : PAL.emeraldDeep, { at: [5.6, 9.95, 1.12], sway, jitter: 0.03 });
    b.add(extrude(starShape(0.36, 0.42, 5), 0.05), PAL.gold, { at: [5.6, 8.4, 1.2], sway, jitter: 0.02 });
    torch(b, 4.7, 3.6, 1.35);
  });
  b.halo(0, 3.8, -9, 15, 0xffb050, 0.6);
  b.halo(0, 14.7, 0.9, 6, 0xffb040, 0.5);
  b.halo(-21.5, 10, -2.4, 17, 0xffa040, 0.45);
  for (const [x, y, z, size] of [[-20, 1.8, 8.6, 9], [-26, 1.8, 8.6, 9], [12, 5, -1, 8], [18.5, 9, 0.6, 9], [18.5, 13.4, 0.6, 8], [0, 26, -10, 13]]) b.halo(x, y, z, size, 0xff9c3c, 0.3);
  group.add(b.build({ cast: false }));
  return group;
}

// The same castle far away on its hill, painted in the colours of the night
function castleFar() {
  const group = hogwarts.clone(), hill = new Builder(32);
  hill.add(cyl(25, 74, 46, 9), 0x26336f, { at: [0, -28, -10], jitter: 0.08 }); // wide enough to carry the whole lawn
  const paint = (color) => { const m = new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, color, transparent: true }); m.defines = { NO_BEND: '' }; return m; };
  const wall = paint(0x7c80c4), light = paint(new THREE.Color(1.3, 1.15, 0.9)), ground = paint(0xffffff);
  group.traverse((m) => { if (m.isMesh) m.material = m.material.name === 'light' ? light : wall; });
  group.add(hill.build({ cast: false, receive: false, solid: ground, glow: ground }));
  group.scale.setScalar(1.3);
  group.position.set(-66, 1, -172);
  group.rotation.y = 0.42;
  return { group, fade: (k) => { group.visible = k > 0.01; for (const m of [wall, light, ground]) m.opacity = k; } };
}

export const ZONES = [
  { id: 'hall', name: 'Aula Besar', fog: 0x1b1f4a, sky: [0x0b1033, 0x343a80], hemi: 0x9aa4ff, make: hallChunk, length: 9 },
  { id: 'bridge', name: 'Jembatan Bintang', fog: 0x2a3f8a, sky: [0x101a52, 0x5470c8], hemi: 0xa8c0ff, make: bridgeChunk, length: 8 },
  { id: 'library', name: 'Perpustakaan Berbisik', fog: 0x3a2233, sky: [0x1a1230, 0x5a3550], hemi: 0xffd0a8, make: libraryChunk, length: 8 },
];

/* ---------- sky and far scenery ---------- */

function makeSky() {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { uTime, top: { value: new THREE.Color() }, low: { value: new THREE.Color() } },
    vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
    fragmentShader: `varying vec3 vP; uniform float uTime; uniform vec3 top, low;
      float h(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
      void main(){
        vec3 d = normalize(vP);
        vec3 c = mix(low, top, smoothstep(-.12, .55, d.y));
        vec2 uv = vec2(atan(d.x, d.z) * 26., asin(d.y) * 30.);
        vec2 id = floor(uv), f = fract(uv) - .5;
        float n = h(id);
        vec2 o = (vec2(h(id + 3.1), h(id + 7.7)) - .5) * .6;
        float tw = .65 + .35 * sin(uTime * (1. + n * 3.) + n * 40.);
        float s = step(.72, n) * smoothstep(.13 * n, 0., length(f - o)) * tw * smoothstep(.0, .25, d.y);
        gl_FragColor = vec4(c + s * vec3(1.5, 1.35, 1.0), 1.);
        #include <colorspace_fragment>
      }`,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(320, 32, 20), mat);
  sky.renderOrder = -10;
  sky.frustumCulled = false;
  return sky;
}

function makeFarScenery() {
  const b = new Builder(31);
  const r = b.rand;
  for (let i = 0; i < 34; i++) {
    const a = (i / 34) * Math.PI * 2, d = 215 + r() * 35, h = 45 + r() * 50;
    b.add(cone(34 + r() * 22, h, 5), i % 2 ? 0x2b3a86 : 0x24306f, { at: [Math.sin(a) * d, h / 2 - 34, Math.cos(a) * d], rot: [0, r() * 3, 0], jitter: 0.12 });
    b.add(cone(9, 13, 5), 0x7f97e0, { at: [Math.sin(a) * d * 0.992, h - 40, Math.cos(a) * d * 0.992], jitter: 0.05 });
  }
  // Moon
  b.add(ico(17, 3), 0xfff2cf, { at: [84, 92, -218], glow: 1.05, jitter: 0.03 });
  const farMaterial = new THREE.MeshBasicMaterial({ vertexColors: true, fog: false });
  farMaterial.defines = { NO_BEND: '' };
  const far = b.build({
    cast: false, receive: false,
    solid: farMaterial, glow: farMaterial,
  });
  far.position.y = -14;
  return far;
}

/* ---------- the endless path ---------- */

export class World {
  constructor(scene) {
    this.scene = scene;
    this.pools = new Map(ZONES.map((z) => [z.id, [1, 2, 3].map((s) => z.make(s))]));
    this.gate = gateChunk();
    this.castle = castleFront();
    this.castle.visible = false;
    scene.add(this.castle);
    this.free = [];
    this.active = [];
    this.sky = makeSky();
    this.far = makeFarScenery();
    this.farCastle = castleFar();
    this.far.add(this.farCastle.group);
    this.farShown = 1;
    this.fog = new THREE.Fog(ZONES[0].fog, 26, 125);
    scene.fog = this.fog;
    scene.background = new THREE.Color(ZONES[0].fog);
    scene.add(this.sky, this.far);
    this.hemi = new THREE.HemisphereLight(ZONES[0].hemi, 0x4a3040, 1.7);
    scene.add(this.hemi);
    this.reset();
  }

  // goal: distance to the castle, or Infinity for a path without an end
  reset(goal = Infinity) {
    for (const c of this.active) this.release(c);
    this.goal = goal;
    this.lastStretch = false;
    this.active = [];
    this.next = -BEHIND * CHUNK;
    this.zone = 0;
    this.left = ZONES[0].length + BEHIND;
    this.shown = 0;
    this.tint(1);
    this.update(0, 0);
  }

  spawn() {
    // The last stretch is always the open bridge, so the castle can be seen coming closer.
    if (!this.lastStretch && this.next >= this.goal - 9 * CHUNK) {
      this.lastStretch = true;
      const bridge = ZONES.findIndex((z) => z.id === 'bridge');
      if (this.zone === bridge) this.left = Infinity;
      else { this.zone = bridge - 1; this.left = 0; }
    }
    let id = ZONES[this.zone].id, enters = null;
    if (this.left === 0) {
      this.zone = (this.zone + 1) % ZONES.length;
      this.left = this.lastStretch ? Infinity : ZONES[this.zone].length;
      enters = this.zone;
      id = 'gate';
    } else this.left--;
    let i = this.free.findIndex((c) => c.id === id);
    let chunk;
    if (i >= 0) chunk = this.free.splice(i, 1)[0];
    else {
      const source = id === 'gate' ? this.gate : pick(Math.random, this.pools.get(id));
      chunk = { id, group: source.clone() };
      this.scene.add(chunk.group);
    }
    chunk.d = this.next;
    chunk.enters = enters;
    chunk.group.visible = true;
    this.active.push(chunk);
    this.next += CHUNK;
  }

  release(chunk) {
    chunk.group.visible = false;
    this.free.push(chunk);
  }

  tint(k) {
    const z = ZONES[this.shown], u = this.sky.material.uniforms;
    const mix = (c, hex) => c.lerp(new THREE.Color(hex), k);
    mix(this.fog.color, z.fog); mix(this.scene.background, z.fog); mix(this.hemi.color, z.hemi);
    mix(u.top.value, z.sky[0]); mix(u.low.value, z.sky[1]);
  }

  // Returns the zone entered during this step, if any.
  update(dist, dt) {
    let entered = null;
    while (this.next < Math.min(dist + AHEAD * CHUNK, this.goal + CASTLE_AT - LAWN - 1)) this.spawn();
    this.castle.position.z = dist - this.goal - CASTLE_AT;
    this.castle.visible = this.goal - dist < 190;
    // Once he is on the last bridge, the castle ahead takes over from the one on the hill.
    this.farShown = dt ? THREE.MathUtils.damp(this.farShown, this.goal - dist < 175 ? 0 : 1, 2.5, dt) : this.goal - dist < 175 ? 0 : 1;
    this.farCastle.fade(this.farShown);
    // and the mist opens
    const mist = this.goal - dist < 175 ? 300 : 125;
    this.fog.far = dt ? THREE.MathUtils.damp(this.fog.far, mist, 0.9, dt) : mist;
    while (this.active.length && this.active[0].d + CHUNK < dist - BEHIND * CHUNK) this.release(this.active.shift());
    for (const c of this.active) {
      c.group.position.z = -(c.d - dist);
      if (c.enters !== null && c.d + 12 < dist) {
        this.shown = c.enters;
        entered = ZONES[c.enters];
        c.enters = null;
      }
    }
    if (dt) this.tint(1 - Math.exp(-dt * 1.4));
    return entered;
  }
}

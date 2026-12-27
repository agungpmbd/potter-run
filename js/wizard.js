// The wizards the players are. The first is the boy modelled in Blender (tools/build_wizard.py),
// the second is built here. Both face -z, away from the camera, and wear a cape and scarf of
// moving cloth that streams out as they speed up, jump and turn.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { makeBroom } from './props.js';
import { Builder, PAL, box, chamferBox, cone, cyl, ico, lathe, taperTube, torus } from './build.js';

export const OUTFITS = [
  { model: 'assets/models/wizard.glb', robe: 0x23285a, lining: 0xa81c30, scarf: [0xb01f33, 0xf0b13c], scale: 1, spell: 0xffc65a },
  { robe: 0x1b3d3a, lining: 0xd9982e, scarf: [0x1f9e6e, 0xf3e3bd], hair: 0x8a4a22, scale: 1.14, spell: 0x5dffbe },
];

// Must be finished before the first Wizard is made.
let boy;
export async function loadWizards() {
  boy = (await new GLTFLoader().loadAsync(OUTFITS[0].model)).scene;
  boy.traverse((m) => {
    if (!m.isMesh) return;
    m.castShadow = m.receiveShadow = true;
    m.frustumCulled = false; // the curved world moves it away from where three.js expects it
    // The corridor is lit in night blue, so skin and teeth carry a little light of their own.
    // It follows the painted colours: the short hair at the sides belongs to the skin mesh.
    const glow = { skin: 0x8c7660, white: 0x55504a }[m.material.name];
    if (!glow || m.material.emissive.getHex() === glow) return;
    m.material.emissive.setHex(glow);
    m.material.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance *= vColor.rgb;');
    };
  });
}

// The meshes that hang directly on one joint of the model. The joints below them move by themselves.
function modelPart(name) {
  const group = new THREE.Group();
  for (const m of boy.getObjectByName(name).children) if (m.isMesh && m.material.name !== 'glow') group.add(m.clone());
  return group;
}

const damp = THREE.MathUtils.damp;

// A strip of cloth pinned along its top edge. Each row hangs from the one above.
class Cloth {
  constructor({ nx, ny, length, width, outer, inner, stripes, wave, stiffness = 1 }) {
    Object.assign(this, { nx, ny, length, width, wave, stiffness });
    const count = (nx + 1) * (ny + 1);
    const g = (this.geometry = new THREE.BufferGeometry());
    this.pos = new THREE.BufferAttribute(new Float32Array(count * 3), 3).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', this.pos);
    const index = [];
    const material = (hex, side) => new THREE.MeshStandardMaterial({ color: hex, side, flatShading: true, roughness: 0.85 });
    for (let j = 0; j < ny; j++) {
      const start = index.length;
      for (let i = 0; i < nx; i++) {
        const a = j * (nx + 1) + i, b = a + 1, c = a + nx + 1, d = c + 1;
        index.push(a, c, b, b, c, d);
      }
      if (stripes) g.addGroup(start, index.length - start, Math.floor(j / 2) % 2);
    }
    g.setIndex(index);
    this.group = new THREE.Group();
    if (stripes) this.group.add(new THREE.Mesh(g, stripes.map((c) => material(c, THREE.DoubleSide))));
    else this.group.add(new THREE.Mesh(g, material(outer, THREE.FrontSide)), new THREE.Mesh(g, material(inner, THREE.BackSide)));
    for (const m of this.group.children) { m.castShadow = true; m.frustumCulled = false; }
    this.flow = 0.3;
    this.side = 0;
  }

  update(t, dt, wind, sideways, lift) {
    this.flow = damp(this.flow, wind, 5, dt);
    this.side = damp(this.side, sideways, 6, dt);
    const { nx, ny } = this, seg = this.length / ny;
    let y = 0, z = 0;
    for (let j = 0; j <= ny; j++) {
      const v = j / ny;
      const angle = 0.12 + this.flow * (0.35 + v * 0.75) * this.stiffness + lift * v + Math.sin(t * 8.5 - v * 4.4) * 0.22 * v * (0.35 + this.flow);
      if (j) { y -= Math.cos(angle) * seg; z += Math.sin(angle) * seg; }
      const w = this.width(v);
      for (let i = 0; i <= nx; i++) {
        const u = i / nx - 0.5;
        const ripple = Math.sin(t * 7.3 + u * 9 - v * 5.5) * this.wave * v * (0.4 + this.flow);
        const curl = Math.cos(u * Math.PI) * 0.16 * (1 - v * 0.4) * Math.min(1, w * 2);
        this.pos.setXYZ(j * (nx + 1) + i, u * w + this.side * v * v * 0.55 + Math.sin(t * 5 - v * 4) * this.wave * 0.7 * v, y, z + ripple + curl);
      }
    }
    this.pos.needsUpdate = true;
  }
}

// Everything that does not bend, for a wizard without a Blender model
function buildHead(outfit) {
  const b = new Builder(21);
  b.add(ico(0.45, 3), PAL.skin, { scale: [1, 0.98, 0.95], smooth: true, jitter: 0 });
  // face
  for (const k of [-1, 1]) {
    b.add(ico(0.1, 2), 0xf0ad85, { at: [k * 0.45, -0.03, 0.02], scale: [0.6, 1, 0.8], smooth: true });
    b.add(ico(0.098, 2), 0xffffff, { at: [k * 0.17, 0.02, -0.375], scale: [1, 1.2, 0.55], smooth: true, jitter: 0 });
    b.add(ico(0.062, 2), 0x2a7a52, { at: [k * 0.165, 0.015, -0.418], scale: [1, 1.15, 0.5], smooth: true, jitter: 0 });
    b.add(ico(0.038, 2), 0x14121c, { at: [k * 0.163, 0.015, -0.44], scale: [1, 1.15, 0.5], smooth: true, jitter: 0 });
    b.add(ico(0.017, 1), 0xffffff, { at: [k * 0.163 + 0.022, 0.045, -0.455], glow: 1.1, jitter: 0 });
    b.add(torus(0.145, 0.018, 6, 20), 0x2a2433, { at: [k * 0.17, 0.02, -0.435], rot: [0, k * -0.16, 0], jitter: 0 });
    b.add(taperTube([[k * 0.31, 0.03, -0.41], [k * 0.42, 0.04, -0.22], [k * 0.45, 0.03, -0.02]], [0.014, 0.014], 4, 5), 0x2a2433, { jitter: 0 });
    b.add(taperTube([[k * 0.08, 0.2, -0.43], [k * 0.17, 0.235, -0.4], [k * 0.27, 0.19, -0.36]], [0.02, 0.026, 0.012], 5, 6), outfit.hair);
    b.add(ico(0.07, 1), 0xf59a86, { at: [k * 0.27, -0.13, -0.345], scale: [1, 0.65, 0.3], smooth: true, jitter: 0 });
  }
  b.add(box(0.07, 0.018, 0.018), 0x2a2433, { at: [0, 0.03, -0.455], jitter: 0 });
  b.add(ico(0.045, 2), 0xefa47c, { at: [0, -0.07, -0.445], smooth: true, jitter: 0 });
  b.add(taperTube([[-0.13, -0.17, -0.392], [-0.07, -0.215, -0.392], [0, -0.23, -0.39], [0.07, -0.215, -0.392], [0.13, -0.17, -0.392]], [0.008, 0.022, 0.008], 5, 8), 0x8a2a34, { jitter: 0 });
  // hair: a cap plus tousled tufts
  b.add(ico(0.475, 2), outfit.hair, { at: [0, 0.07, 0.055], scale: [1.03, 1, 0.98], jitter: 0.12 });
  for (let i = 0; i < 16; i++) {
    const a = -0.5 + (i / 15) * (Math.PI + 1);
    b.add(cone(0.12, 0.4, 5), outfit.hair, { at: [Math.cos(a) * 0.4, -0.16, 0.08 + Math.sin(a) * 0.36], rot: [Math.PI + Math.sin(a) * 0.3, 0, Math.cos(a) * 0.35], jitter: 0.2 });
  }
  b.add(lathe([[0, 0.03], [0.78, 0], [0.8, 0.045], [0.45, 0.1], [0.4, 0.1]], 16), outfit.robe, { at: [0, 0.24, 0.02], rot: [0.08, 0, 0] });
  b.add(torus(0.42, 0.06, 5, 14), PAL.gold, { at: [0, 0.37, 0.02], rot: [Math.PI / 2 + 0.08, 0, 0] });
  b.add(taperTube([[0, 0.3, 0.02], [0.01, 0.65, 0.05], [0.05, 0.95, 0.14], [0.14, 1.13, 0.34], [0.16, 1.08, 0.5]], [0.43, 0.31, 0.2, 0.11, 0.02], 10, 12), outfit.robe);
  b.add(ico(0.07, 1), PAL.gold, { at: [0.16, 1.07, 0.52], glow: 1.3 });
  return b.build();
}

function buildTorso(o) {
  const torso = new Builder(3);
  torso.add(lathe([[0.42, -0.1], [0.4, 0.02], [0.33, 0.3], [0.27, 0.54], [0.15, 0.66], [0, 0.68]], 14), o.robe, { at: [0, 0.62, 0], scale: [1, 1, 0.8] });
  torso.add(box(0.2, 0.62, 0.05), 0xf6efe2, { at: [0, 0.92, -0.235], rot: [0.13, 0, 0] });
  torso.add(chamferBox(0.09, 0.5, 0.05, 0.02), o.scarf[0], { at: [0, 0.95, -0.27], rot: [0.13, 0, 0] });
  torso.add(torus(0.355, 0.045, 5, 14), 0x5b3420, { at: [0, 0.74, 0], rot: [Math.PI / 2, 0, 0], scale: [1, 0.8, 1] });
  torso.add(chamferBox(0.13, 0.11, 0.05, 0.02), PAL.gold, { at: [0, 0.74, -0.3] });
  // scarf wrapped round the neck, in stripes
  for (let i = 0; i < 12; i++) {
    torso.add(torus(0.23, 0.105, 7, 3, Math.PI / 6 + 0.02), o.scarf[i % 2], { at: [0, 1.25, 0], rot: [Math.PI / 2 + 0.1, 0, (i * Math.PI) / 6], jitter: 0.03 });
  }
  return torso.build();
}

const buildThigh = () => new Builder(4).add(cyl(0.14, 0.12, 0.3, 8), 0x3a3f5c, { at: [0, -0.13, 0] }).build();
const buildShin = (o) => new Builder(4)
  .add(cyl(0.12, 0.1, 0.24, 8), 0x3a3f5c, { at: [0, -0.1, 0] })
  .add(cyl(0.12, 0.12, 0.07, 8), o.scarf[0], { at: [0, -0.16, 0] })
  .add(chamferBox(0.22, 0.15, 0.38, 0.05), 0x6b3d22, { at: [0, -0.23, -0.06] })
  .add(chamferBox(0.24, 0.05, 0.4, 0.02), 0x2b1a12, { at: [0, -0.3, -0.06] })
  .build();
const buildUpperArm = (o) => new Builder(4).add(cyl(0.1, 0.13, 0.32, 8), o.robe, { at: [0, -0.13, 0] }).add(ico(0.12, 1), o.robe).build();
const lowerArm = (o) => new Builder(4)
  .add(cyl(0.11, 0.165, 0.3, 9, true), o.robe, { at: [0, -0.12, 0] })
  .add(cyl(0.17, 0.17, 0.05, 9), o.lining, { at: [0, -0.26, 0] })
  .add(ico(0.1, 2), PAL.skin, { at: [0, -0.33, 0], smooth: true });
const BUILT = {
  head: buildHead, torso: buildTorso, hipL: buildThigh, hipR: buildThigh, kneeL: buildShin, kneeR: buildShin,
  shoulderL: buildUpperArm, shoulderR: buildUpperArm, elbowL: (o) => lowerArm(o).build(),
  elbowR: (o) => lowerArm(o).add(taperTube([[0, -0.35, 0.12], [0, -0.36, -0.15], [0, -0.33, -0.55]], [0.035, 0.028, 0.014], 6, 6), 0x5a341d).build(),
};

export class Wizard {
  constructor(index) {
    const o = (this.outfit = OUTFITS[index]);
    this.root = new THREE.Group();
    this.body = new THREE.Group();
    this.root.add(this.body);
    this.root.scale.setScalar(o.scale);
    this.phase = 0;
    this.lean = 0;
    this.t = index * 3;

    const part = o.model ? modelPart : (name) => BUILT[name](o);
    this.head = part('head');
    this.head.position.set(0, 1.66, 0);
    this.body.add(part('torso'), this.head);

    // robe skirt whose hem follows the legs
    this.skirt = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.52, 0.42, 14, 3, true), new THREE.MeshStandardMaterial({ color: o.robe, flatShading: true, side: THREE.DoubleSide, roughness: 0.85 }));
    this.skirt.geometry.deleteAttribute('uv');
    this.skirtRest = this.skirt.geometry.attributes.position.array.slice();
    this.skirt.position.y = 0.45;
    this.skirt.castShadow = true;
    this.body.add(this.skirt);

    this.legs = ['L', 'R'].map((side) => {
      const hip = new THREE.Group(), knee = new THREE.Group();
      hip.position.set(side === 'L' ? -0.17 : 0.17, 0.56, 0);
      knee.position.y = -0.27;
      knee.add(part(`knee${side}`));
      hip.add(part(`hip${side}`), knee);
      this.body.add(hip);
      return { hip, knee };
    });

    this.arms = [-1, 1].map((side) => {
      const shoulder = new THREE.Group(), elbow = new THREE.Group();
      shoulder.position.set(side * 0.28, 1.17, 0);
      const name = side < 0 ? 'L' : 'R';
      elbow.position.y = -0.28;
      elbow.add(part(`elbow${name}`));
      if (side > 0) elbow.add(new Builder(4).add(ico(0.05, 1), o.spell, { at: [0, -0.33, -0.58], glow: 2.2 }).halo(0, -0.33, -0.58, 1.1, o.spell, 0.8).build());
      shoulder.add(part(`shoulder${name}`), elbow);
      this.body.add(shoulder);
      return { shoulder, elbow, side };
    });
    this.wandTip = new THREE.Object3D();
    this.wandTip.position.set(0, -0.33, -0.6);
    this.arms[1].elbow.add(this.wandTip);

    this.cape = new Cloth({ nx: 8, ny: 9, length: 1.02, width: (v) => 0.56 + v * 0.62, outer: o.robe, inner: o.lining, wave: 0.07 });
    this.cape.group.position.set(0, 1.2, 0.16);
    this.body.add(this.cape.group);
    this.tails = [-1, 1].map((side) => {
      const c = new Cloth({ nx: 2, ny: 14, length: side > 0 ? 1.15 : 0.92, width: () => 0.21, stripes: o.scarf, wave: 0.08, stiffness: 1.35 });
      c.group.position.set(side * 0.1, 1.27, 0.28);
      c.group.rotation.y = side * 0.12;
      this.body.add(c.group);
      return c;
    });

    this.broom = makeBroom(o.spell);
    this.broom.position.set(0, 0.5, 0);
    this.root.add(this.broom);

    this.bubble = new THREE.Mesh(ico(1.25, 2), new THREE.MeshBasicMaterial({ color: 0x4dffc0, transparent: true, opacity: 0.2, blending: THREE.AdditiveBlending, depthWrite: false, wireframe: false }));
    this.bubbleLines = new THREE.Mesh(this.bubble.geometry, new THREE.MeshBasicMaterial({ color: 0x9dffe0, wireframe: true, transparent: true, opacity: 0.35, depthWrite: false }));
    this.bubble.add(this.bubbleLines);
    this.bubble.position.y = 0.95;
    this.bubble.visible = false;
    this.root.add(this.bubble);
  }

  // pose: { speed 0..1.3, y, vy, sideways, and the rest 0..1 }. shield is the bubble round him,
  // guard the crossed arms, low a crouch, fly the broom ride and flap how hard his arms beat.
  // At speed 0 he stands and breathes. down: knocked over, sitting on the floor.
  update(dt, { speed = 1, y = 0, vy = 0, sideways = 0, stumble = 0, shield = 0, cheer = 0, cast = 0, down = 0, low = 0, guard = 0, fly = 0, flap = 0 }) {
    this.t += dt;
    const t = this.t, air = Math.min(1, y * 2.2) * (1 - fly), run = Math.min(1, speed);
    this.still = damp(this.still ?? 0, speed < 0.05 ? 1 : 0, 8, dt);
    const still = this.still * (1 - air) * (1 - down);
    this.phase += dt * (5.5 + speed * 9.5) * (1 - air * 0.75) * (1 - still * 0.8);
    const p = this.phase, swing = (0.25 + run * 0.75) * (1 - air) * (1 - still) * (1 - down) * (1 - fly) * (1 - low * 0.75);
    this.root.position.y = y;
    this.wing = (this.wing ?? 0) + dt * (3 + flap * 8);
    this.broom.visible = fly > 0.05;
    this.broom.scale.setScalar(Math.max(0.01, fly));
    this.broom.rotation.set(0.06 + Math.sin(t * 3.1) * 0.04, 0, -this.lean * 0.4);

    const bob = Math.abs(Math.sin(p)) * 0.085 * swing;
    this.body.position.y = bob - down * 0.4 - low * 0.47 + fly * (0.02 + Math.sin(t * 3.1) * 0.05);
    this.body.position.z = low * 0.3;
    this.body.scale.y = 1 + Math.sin(t * 2.4) * 0.018 * still;
    this.lean = damp(this.lean, sideways, 9, dt);
    this.body.rotation.set(-0.06 - run * 0.13 + air * 0.12 + down * 0.42 - low * 0.62 - fly * 0.22 + Math.sin(t * 22) * 0.1 * stumble, -this.lean * 0.3, -this.lean * (0.22 + fly * 0.25) + Math.sin(t * 17) * 0.22 * stumble);
    this.head.rotation.set(0.05 + run * 0.08 + low * 0.3 + fly * 0.2 + Math.sin(p * 2) * 0.03 * swing, this.lean * 0.15 + Math.sin(t * 13) * 0.4 * stumble + Math.sin(t * 0.7) * 0.3 * still, Math.sin(p) * 0.045 * swing);

    this.legs.forEach(({ hip, knee }, i) => {
      const s = Math.sin(p + i * Math.PI), c = Math.cos(p + i * Math.PI);
      hip.rotation.x = s * 1.05 * swing + air * (i ? 0.9 : 0.25) + down * 1.05 + low * (i ? 1.75 : 1.2) + fly * 1.0;
      hip.rotation.z = (i ? 1 : -1) * (0.16 * down + 0.12 * fly);
      knee.rotation.x = -(0.25 + Math.max(0, c) * 1.45) * swing - air * (i ? 1.3 : 0.7) - low * (i ? 2.1 : 1.9) - fly * 1.75;
    });
    this.arms.forEach(({ shoulder, elbow, side }, i) => {
      const s = Math.sin(p + (1 - i) * Math.PI);
      const up = Math.max(air * 0.85, cheer);
      shoulder.rotation.x = s * 0.95 * swing * (1 - up) + up * 2.6;
      shoulder.rotation.z = side * (0.22 + up * 0.3 + stumble * 0.8 + Math.abs(this.lean) * 0.2);
      elbow.rotation.x = (0.55 + run * 0.75 - still * 0.3) * (1 - up) + up * 0.2;
      if (down) {
        // Leans on one hand and still holds the wand up with the other
        const [reach, bend] = side > 0 ? [0.55, 1.25] : [-0.75, 0.1];
        shoulder.rotation.x += (reach - shoulder.rotation.x) * down;
        elbow.rotation.x += (bend - elbow.rotation.x) * down;
      }
      if (guard) {
        // Forearms crossed in front of the chest
        shoulder.rotation.x += (1.15 - shoulder.rotation.x) * guard;
        shoulder.rotation.z += (-side * 0.42 - shoulder.rotation.z) * guard;
        elbow.rotation.x += (1.0 - elbow.rotation.x) * guard;
      }
      if (fly) {
        // Arms out like wings. They glide when he does nothing and beat when the child does.
        const beat = Math.sin(this.wing) * (0.1 + flap * 0.75);
        shoulder.rotation.x += (0.1 - shoulder.rotation.x) * fly;
        shoulder.rotation.z += (side * (1.5 + beat) - shoulder.rotation.z) * fly;
        elbow.rotation.x += (0.1 - elbow.rotation.x) * fly;
      }
      if (side > 0 && cast) {
        // The wand arm shoots forward
        const k = Math.min(1, cast * 2.2);
        shoulder.rotation.x += (1.5 - shoulder.rotation.x) * k;
        shoulder.rotation.z *= 1 - k;
        elbow.rotation.x *= 1 - k;
      }
    });

    const pos = this.skirt.geometry.attributes.position, rest = this.skirtRest;
    const reach = [Math.sin(this.legs[0].hip.rotation.x), Math.sin(this.legs[1].hip.rotation.x)];
    for (let i = 0; i < pos.count; i++) {
      const x = rest[i * 3], y0 = rest[i * 3 + 1], z = rest[i * 3 + 2], low = 0.5 - y0 / 0.42;
      const near = x < 0 ? reach[0] : reach[1];
      const push = z < 0 ? Math.max(0, near) : Math.max(0, -near);
      pos.setXYZ(i, x * (1 + air * 0.25 * low), y0 + air * 0.08 * low, z * 0.82 + Math.sign(z) * push * 0.2 * low + run * 0.09 * low);
    }
    pos.needsUpdate = true;

    const wind = 0.18 + run * 0.72 + fly * 0.3, lift = THREE.MathUtils.clamp(-vy * 0.09, -0.35, 0.75);
    this.cape.update(t, dt, wind, -sideways, lift);
    for (const [i, c] of this.tails.entries()) c.update(t * 1.1 + i * 2, dt, wind * 1.15, -sideways * 1.3, lift * 1.3);

    this.bubble.visible = shield > 0.01;
    if (this.bubble.visible) {
      this.bubble.scale.setScalar(0.9 + shield * 0.12 + Math.sin(t * 6) * 0.02);
      this.bubble.material.opacity = 0.16 * shield;
      this.bubbleLines.material.opacity = 0.3 * shield;
      this.bubble.rotation.y = t;
    }
  }
}

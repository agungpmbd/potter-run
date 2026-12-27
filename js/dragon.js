// The dragon: pale silver scales, dark leather wings, a crown of spikes and the broken chains he
// tore himself loose from. Modelled in Blender (tools/build_dragon.py) as one skin over a skeleton,
// facing -z. It is fierce in shape but keeps large round eyes, so it thrills a four-year-old
// instead of frightening him.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const SIZE = 1.05;
export const STANDS_AT = 2.05 * SIZE; // height of his root above the floor when he stands on it

// Must be finished before the Dragon is made.
let file;
export async function loadDragon() { file = await new GLTFLoader().loadAsync('assets/models/dragon.glb'); }

const { damp, clamp, lerp } = THREE.MathUtils;
const _e = new THREE.Euler(), _q = new THREE.Quaternion();
// Blender's bones count y as "ahead" and z as "up"
const atBone = (o, x, y, z) => o.position.set(x, -z, y);

export class Dragon {
  constructor() {
    this.root = new THREE.Group();
    const model = file.scene;
    this.root.add(model);
    this.root.scale.setScalar(SIZE);
    this.t = this.jawOpen = this.flap = this.rear = this.heat = this.down = 0;
    this.heatNow = { value: 0 };

    this.bones = {};
    model.traverse((o) => { if (o.isBone) this.bones[o.name] = { bone: o, rest: o.quaternion.clone(), stand: o.quaternion.clone() }; });
    for (const track of file.animations[0].tracks) {
      const [name, what] = track.name.split('.');
      if (what === 'quaternion') this.bones[name]?.stand.fromArray(track.values);
    }
    this.height = this.bones.body.bone.position.y;
    model.traverse((m) => { if (m.isMesh) this.dress(m); });

    this.mouth = new THREE.Object3D();
    atBone(this.mouth, 0, -0.2, -1.45);
    this.fireLight = new THREE.PointLight(0xff7a20, 0, 26, 1.6);
    atBone(this.fireLight, 0, -0.1, -2.1);
    this.bones.head.bone.add(this.mouth, this.fireLight);
    this.update(0.016);
  }

  dress(m) {
    const mat = m.material, name = mat.name;
    m.frustumCulled = false; // the bones move it away from where three.js expects it
    m.castShadow = !['eye', 'shine', 'gloss', 'throat'].includes(name);
    mat.flatShading = name === 'skin'; // facets that read as scales
    // The night light would swallow the dark wings, so they carry a little light of their own.
    if (name === 'wing') mat.emissive.set(0x1c2130);
    if (name === 'skin') mat.emissive.set(0x14161c);
    if (name === 'eye') { mat.emissive.set(0xffa21a); mat.emissiveIntensity = 0.75; }
    if (name === 'throat') { mat.emissive.set(0xff4a12); this.throat = mat; }
    if (name !== 'skin') return;
    // Before he breathes fire it glows through his chest and throat
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uHeat = this.heatNow;
      shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying float vHeat;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          vHeat = smoothstep(.42, -.45, position.y) * smoothstep(-3.7, -3.0, position.z) * smoothstep(1., -.9, position.z) * step(abs(position.x), .98);`);
      shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vHeat; uniform float uHeat;')
        .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += vec3(1.6, .34, .05) * vHeat * uHeat;');
    };
  }

  // Turns a bone away from its pose, around the model's own axes
  turn(name, x = 0, y = 0, z = 0) {
    const { bone, rest, stand } = this.bones[name];
    _q.setFromEuler(_e.set(x, y, z, 'YXZ'));
    _q.set(_q.x, -_q.z, _q.y, _q.w);
    bone.quaternion.slerpQuaternions(rest, stand, this.down).multiply(_q);
  }

  // effort  0..1 speed of the wings       jaw   0..1 opens the mouth    look  tilts the head
  // rear    0..1 neck back, wings high    heat  0..1 fire in his throat    fire  0..1 light of the flames
  // ground  0..1 from flying to standing on the floor
  update(dt, { effort = 0.5, jaw = 0, fire = 0, look = 0, turn = 0, rear = 0, heat = 0, ground = 0 } = {}) {
    this.t += dt;
    this.jawOpen = damp(this.jawOpen, jaw, 10, dt);
    this.rear = damp(this.rear, rear, 6, dt);
    this.heat = damp(this.heat, Math.max(heat, fire), 5, dt);
    this.down = ground;
    this.flap += dt * (5 + effort * 5) * (1 - this.rear * 0.35);
    const t = this.t, f = this.flap, air = 1 - ground, back = this.rear, open = this.jawOpen, roar = clamp(open * 1.5 - 0.5, 0, 1);
    const breath = Math.sin(t * 1.9);

    this.bones.body.bone.position.y = this.height - Math.cos(f) * 0.17 * air + breath * 0.03 * ground;
    const chest = (0.05 + back * 0.16) * air;
    this.turn('body', chest + breath * 0.012, 0, Math.sin(t * 0.9) * 0.05 * air);

    // An S in the neck that rears back like a snake before the fire. Standing up has its own curve.
    const rise = [0.24, 0.24, 0.1, -0.1, -0.22], arch = [0.34, 0.3, 0.06, -0.3, -0.36];
    let pitch = 0;
    for (let i = 0; i < 5; i++) {
      const x = rise[i] * air + arch[i] * back * (1 - ground * 0.55) + Math.sin(t * 2.4 - i * 0.6) * 0.03 + breath * 0.012 * ground;
      pitch += x;
      this.turn(`neck${i + 1}`, x, turn * -0.16 + Math.sin(t * 1.7 - i * 0.55) * 0.045 + Math.sin(t * 0.6) * 0.03 * ground);
    }
    const shake = roar * Math.sin(t * 17) * 0.05;
    this.turn('head', look - (pitch + chest) * air - back * 0.22 + Math.sin(t * 2.6) * 0.04 + open * 0.06, turn * -0.3 + Math.sin(t * 1.3) * 0.07 + shake, shake * 0.8 + Math.sin(t * 0.8) * 0.05 * ground);
    this.turn('jaw', -(0.02 + open * 0.6) + ground * 0.05);
    // The chain hangs down, whatever the neck does
    this.turn('chain', -pitch * 0.85 + Math.sin(t * 3.1) * 0.12, 0, Math.sin(t * 2.3) * 0.16 + shake * 2);

    for (let i = 0; i < 7; i++) {
      const k = (i + 2) / 8;
      this.turn(`tail${i + 1}`, (-0.05 + Math.sin(t * 2.6 - i * 0.62) * 0.09 * k) * air, Math.sin(t * (2.1 - ground * 0.7) - i * 0.62) * 0.17 * k);
    }

    // The wing beat runs from the shoulder out to the fingertips
    const up = back * 0.42, beat = 0.56 - back * 0.3;
    for (const S of ['R', 'L']) {
      const s = S === 'R' ? 1 : -1, w = air * s, settle = ground * s * breath * 0.015;
      const fold = Math.max(0, Math.cos(f)) * 0.16 * air; // closes a little on the way up
      this.turn(`arm${S}`, 0, w * -fold * 0.8, w * (0.13 + up + Math.sin(f) * beat) + settle);
      this.turn(`fore${S}`, 0, w * fold * 1.2, w * (-0.02 + up * 0.25 + Math.sin(f - 0.55) * 0.3) - settle);
      this.turn(`hand${S}`, 0, w * -fold, w * (-0.06 + Math.sin(f - 1.0) * 0.3));
      for (let i = 0; i < 4; i++) this.turn(`finger${i + 1}${S}`, 0, w * (back * (0.12 - i * 0.07) - fold * i * 0.4), w * Math.sin(f - 1.5 - i * 0.1) * 0.13 + ground * s * Math.sin(t * 1.3 - i) * 0.02);
      this.turn(`leg${S}`, (0.1 + Math.sin(t * 2.4 + s) * 0.08) * air);
      this.turn(`shin${S}`, Math.sin(t * 2.4 + s - 0.8) * 0.1 * air);
      this.turn(`foot${S}`, Math.sin(t * 2.4 + s - 1.5) * 0.14 * air);
    }

    const flicker = 0.82 + Math.sin(t * 23) * 0.1 + Math.sin(t * 37) * 0.08;
    this.heatNow.value = this.heat * flicker * 0.75;
    this.throat.emissiveIntensity = lerp(0.25, 3, Math.max(this.heat, fire)) * flicker;
    this.fireLight.intensity = fire * (150 + Math.sin(t * 40) * 40);
  }
}

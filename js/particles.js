// One pool of chunky low-poly sparks used for fire, stars, dust and confetti.
import * as THREE from 'three';

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler();
const _p = new THREE.Vector3(), _s = new THREE.Vector3(), _c = new THREE.Color();

export class Particles {
  constructor(scene, capacity = 1500) {
    this.capacity = capacity;
    this.items = Array.from({ length: capacity }, () => ({ life: 0, p: new THREE.Vector3(), v: new THREE.Vector3(), a: new THREE.Color(), b: new THREE.Color() }));
    this.cursor = 0;
    this.mesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), new THREE.MeshBasicMaterial({ fog: false }), capacity);
    this.mesh.frustumCulled = false;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    for (let i = 0; i < capacity; i++) this.mesh.setColorAt(i, _c.set(0));
    scene.add(this.mesh);
  }

  // stick: 1 moves with the ground, 0 stays with the runner
  emit(o) {
    const it = this.items[this.cursor];
    this.cursor = (this.cursor + 1) % this.capacity;
    it.p.set(o.x, o.y, o.z);
    it.v.set(o.vx ?? 0, o.vy ?? 0, o.vz ?? 0);
    it.max = it.life = o.life ?? 0.8;
    it.size = o.size ?? 0.12;
    it.grow = o.grow ?? 0;
    it.gravity = o.gravity ?? 0;
    it.drag = o.drag ?? 0;
    it.stick = o.stick ?? 1;
    it.a.set(o.color).multiplyScalar(o.bright ?? 1.4);
    it.b.set(o.to ?? o.color).multiplyScalar(o.bright ?? 1.4);
    it.spin = Math.random() * 6;
  }

  burst(x, y, z, colors, n = 18, power = 4, o = {}) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, u = Math.random() * 1.6 - 0.6, r = Math.sqrt(Math.max(0, 1 - Math.min(1, u * u)));
      const f = power * (0.4 + Math.random() * 0.6);
      this.emit({ x, y, z, vx: Math.cos(a) * r * f, vy: u * f + power * 0.3, vz: Math.sin(a) * r * f, color: colors[i % colors.length],
        size: 0.06 + Math.random() * 0.1, life: 0.5 + Math.random() * 0.5, gravity: 7, drag: 1.2, stick: 0.4, ...o });
    }
  }

  flame(x, y, z, vx, vy, vz, size = 0.5, life = 0.6, stick = 0) {
    const hot = Math.random();
    this.emit({ x, y, z, vx, vy, vz, size: size * (0.6 + Math.random() * 0.6), grow: 1.1, life: life * (0.7 + Math.random() * 0.5),
      color: hot > 0.6 ? 0xffc21a : 0xff7a08, to: hot > 0.3 ? 0xd81e04 : 0x6a0c14, bright: 1, drag: 0.5, gravity: -2.5, stick });
  }

  update(dt, scroll) {
    let i = 0;
    for (const it of this.items) {
      if (it.life > 0) {
        it.life -= dt;
        const k = Math.exp(-it.drag * dt);
        it.v.multiplyScalar(k);
        it.v.y -= it.gravity * dt;
        it.p.addScaledVector(it.v, dt);
        it.p.z += scroll * it.stick * dt;
        if (it.p.y < 0.04 && it.v.y < 0 && it.gravity > 0) it.v.y *= -0.35;
      }
      const f = Math.max(0, it.life / (it.max || 1));
      const size = it.life > 0 ? it.size * (1 + it.grow * (1 - f)) * Math.min(1, f * 2.6) : 0;
      _m.compose(_p.copy(it.p), _q.setFromEuler(_e.set(it.spin, it.spin + f * 5, 0)), _s.setScalar(size));
      this.mesh.setMatrixAt(i, _m);
      if (size > 0) this.mesh.setColorAt(i, _c.lerpColors(it.b, it.a, f));
      i++;
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.instanceColor.needsUpdate = true;
  }

  clear() { for (const it of this.items) it.life = 0; }
}

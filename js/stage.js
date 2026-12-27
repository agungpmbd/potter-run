// Renderer, lights, cameras, glow, and the gold looking glass that shows what is behind.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { HALO_LAYER, PAL, torus } from './build.js';

const MAX_PIXELS = 2.6e6;

export class Stage {
  constructor(canvas) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
    const r = this.renderer;
    r.toneMapping = THREE.NeutralToneMapping;
    r.toneMappingExposure = 1.12;
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFShadowMap;
    r.autoClear = true;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(58, 16 / 9, 0.1, 420);
    this.camera.layers.enable(HALO_LAYER);
    this.camera.position.set(0, 4.3, 7.6);
    this.camTarget = new THREE.Vector3(0, 1.5, -6);
    this.shake = 0;

    const key = (this.key = new THREE.DirectionalLight(0xffdcae, 2.3));
    key.position.set(-7, 15, 9);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    Object.assign(key.shadow.camera, { left: -11, right: 11, top: 16, bottom: -26, near: 1, far: 60 });
    key.shadow.bias = -0.0006;
    key.shadow.normalBias = 0.03;
    const rim = new THREE.DirectionalLight(0x7f98ff, 1.5);
    rim.position.set(5, 6, -12);
    this.warm = new THREE.PointLight(0xffa24a, 16, 16, 1.5);
    this.warm.position.set(0, 3.2, 1);
    this.scene.add(key, key.target, rim, this.warm);

    this.target = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 });
    this.composer = new EffectComposer(r, this.target);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.5, 0.55, 0.95);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());

    this.makeMirror();
    this.quality = 1;
    this.lifted = 0;
    this.slow = 0;
    this.frame = 0;
    this.resize();
    addEventListener('resize', () => this.resize());
  }

  makeMirror() {
    this.mirrorTarget = new THREE.WebGLRenderTarget(640, 320, { type: THREE.HalfFloatType, samples: 2 });
    this.mirrorCam = new THREE.PerspectiveCamera(46, 2, 0.1, 160);
    this.overlay = new THREE.Scene();
    this.overlayCam = new THREE.OrthographicCamera(0, 1, 1, 0, -10, 10);
    const m = (this.mirror = new THREE.Group());
    const glass = (this.glass = new THREE.Mesh(new THREE.CircleGeometry(1, 48), new THREE.MeshBasicMaterial({ map: this.mirrorTarget.texture, depthTest: false })));
    const uv = glass.geometry.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setX(i, 1 - uv.getX(i));
    glass.scale.set(2, 1, 1);
    this.frameMat = new THREE.MeshStandardMaterial({ color: PAL.gold, roughness: 0.35, metalness: 0.3, flatShading: true, emissive: 0x5a3000, emissiveIntensity: 0.5 });
    const ring = new THREE.Mesh(torus(1, 0.06, 8, 40), this.frameMat);
    ring.scale.set(2.03, 1.04, 1);
    m.add(glass, ring);
    for (const a of [Math.PI / 2, -Math.PI / 2, 0, Math.PI]) {
      const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.12, 0), this.frameMat);
      gem.position.set(Math.cos(a) * 2.03, Math.sin(a) * 1.04, 0.1);
      m.add(gem);
    }
    m.visible = false;
    const light = new THREE.DirectionalLight(0xffffff, 3);
    light.position.set(-1, 2, 3);
    this.overlay.add(m, light, new THREE.AmbientLight(0xffffff, 1.2));
  }

  resize() {
    const w = innerWidth, h = innerHeight;
    const cap = Math.sqrt((MAX_PIXELS * this.quality) / (w * h));
    const ratio = Math.min(devicePixelRatio || 1, cap);
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(w, h, false);
    this.composer.setPixelRatio(ratio);
    this.composer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.overlayCam.right = w;
    this.overlayCam.top = h;
    this.overlayCam.updateProjectionMatrix();
    const s = Math.min(h * 0.098, w * 0.072);
    this.mirror.scale.setScalar(s);
    this.mirror.position.set(w / 2, h - s * 1.28 + this.lifted * s * 2.6, 0);
  }

  // 1 draws the mirror up out of the picture, 0 lets it hang
  liftMirror(to, dt) {
    if (this.lifted === to) return;
    this.lifted = Math.abs(this.lifted - to) < 0.004 ? to : THREE.MathUtils.damp(this.lifted, to, 3, dt);
    this.mirror.position.y = innerHeight - this.mirror.scale.y * (1.28 - this.lifted * 2.6);
  }

  // Lowers the drawing resolution when the laptop cannot keep up.
  watchSpeed(dt) {
    if (document.hidden || !document.hasFocus() || dt > 0.2) return;
    this.slow = this.slow * 0.99 + (dt > 1 / 42 ? 0.01 : 0);
    if (this.slow > 0.6 && this.quality > 0.45) {
      this.quality *= 0.75;
      this.slow = 0;
      this.resize();
    }
  }

  // alarm 0..1: a big fire is coming. The whole mirror glows red, twice a second: slower than what
  // could trouble children who are sensitive to flashing light.
  setMirrorDanger(k, t, alarm = 0) {
    const pulse = alarm * (0.55 + 0.45 * Math.sin(t * 12.5));
    this.glass.material.color.setRGB(1 + pulse * 1.4, 1 - pulse * 0.75, 1 - pulse * 0.8);
    if (alarm) k = Math.max(k, 1.2 + pulse * 2);
    this.frameMat.emissive.setRGB(0.35 + k * 1.1 * (0.7 + 0.3 * Math.sin(t * 9)), 0.18 * (1 - k * 0.7), 0);
  }

  render(dt, reducedMotion) {
    this.frame++;
    const cam = this.camera;
    const p = cam.position.clone();
    if (this.shake > 0.001 && !reducedMotion) {
      const s = this.shake * 0.16;
      cam.position.x += (Math.random() - 0.5) * s;
      cam.position.y += (Math.random() - 0.5) * s;
    }
    this.shake *= Math.exp(-dt * 3.2);
    cam.lookAt(this.camTarget);
    this.renderer.shadowMap.autoUpdate = true;
    this.composer.render(dt);
    cam.position.copy(p);

    if (this.mirror.visible) {
      const r = this.renderer;
      r.shadowMap.autoUpdate = false;
      if (this.frame % 2 === 0) {
        r.setRenderTarget(this.mirrorTarget);
        r.render(this.scene, this.mirrorCam);
        r.setRenderTarget(null);
      }
      r.autoClear = false;
      r.clearDepth();
      r.render(this.overlay, this.overlayCam);
      r.autoClear = true;
    }
  }
}

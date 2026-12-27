// Camera and body tracking: opens the webcam, feeds the worker, and draws the
// preview with skeletons and the three standing zones.
import { J, MotionReader, PlayerMatcher, measure } from './motion.js';

const BONES = [[11, 12], [11, 23], [12, 24], [23, 24], [11, 13], [13, 15], [12, 14], [14, 16], [23, 25], [25, 27], [24, 26], [26, 28]];
export const PLAYER_COLORS = ['#ffc65a', '#4fe0a4'];

export class CameraError extends Error {}

const CAMERA_HELP = {
  NotAllowedError: 'Browser belum boleh memakai kamera. Buka ikon kamera di kolom alamat, pilih Izinkan, lalu coba lagi. Di Mac, periksa juga System Settings, Privacy & Security, Camera. Di iPad, periksa Camera di Settings untuk browser ini.',
  NotFoundError: 'Kamera tidak ditemukan. Pasang kamera atau buka layar laptop, lalu coba lagi.',
  NotReadableError: 'Kamera sedang dipakai aplikasi lain. Tutup FaceTime, Zoom, atau sejenisnya, lalu coba lagi.',
  OverconstrainedError: 'Kamera yang dipilih sudah tidak ada. Pilih yang lain di Pengaturan untuk Ayah.',
};

export class Tracker {
  constructor(video, canvas) {
    this.video = video;
    this.canvas = canvas;
    this.players = [];
    this.events = { jump: () => {}, lane: () => {}, spell: () => {}, duck: () => {}, shield: () => {} };
    this.running = false;
    this.stats = { cost: 0, model: '', delegate: '', fps: 0 };
  }

  async start({ count, sens, deviceId, names }) {
    this.stop();
    this.names = names;
    this.count = count;
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new CameraError(`Browser ini tidak bisa memakai kamera. ${isSecureContext ? 'Buka halaman ini dengan Chrome atau Safari versi terbaru.' : 'Buka permainan di http://localhost:4280 dengan Chrome.'}`);
    }
    const want = { width: { ideal: 960 }, height: { ideal: 540 }, frameRate: { ideal: 30 } };
    if (deviceId) want.deviceId = { exact: deviceId }; else want.facingMode = 'user';
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({ video: want, audio: false });
    } catch (err) {
      throw new CameraError(CAMERA_HELP[err.name] ?? `Kamera tidak menyala (${err.message}).`);
    }
    this.stream.getVideoTracks()[0].addEventListener('ended', () => this.onlost?.());
    this.video.srcObject = this.stream;
    await this.video.play();
    this.players = Array.from({ length: count }, () => ({
      motion: new MotionReader(sens, { stepSize: count === 2 ? 0.5 : 0.55 }), body: null, seenAt: -99, wholeBody: false,
    }));
    this.matcher = new PlayerMatcher(count);
    await this.loadWorker();
    this.running = true;
    this.busy = false;
    this.pump();
  }

  loadWorker() {
    return new Promise((resolve, reject) => {
      this.worker ??= new Worker(new URL('./pose-worker.js', import.meta.url), { type: 'module' });
      this.worker.onerror = (e) => reject(new CameraError(`Pelacak gerakan tidak bisa menyala (${e.message || 'worker error'}).`));
      this.worker.onmessage = ({ data }) => {
        if (data.type === 'ready') { Object.assign(this.stats, data); resolve(); }
        else if (data.type === 'failed') reject(new CameraError(`Pelacak gerakan tidak bisa menyala (${data.message}).`));
        else if (data.type === 'warning') console.warn('Pose:', data.message);
        else if (data.type === 'poses') this.receive(data);
      };
      // Always look for two people, so a parent walking past does not steal the tracking.
      this.worker.postMessage({ type: 'load', people: 2 });
    });
  }

  pump() {
    if (!this.running) return;
    const next = () => (this.video.requestVideoFrameCallback ? this.video.requestVideoFrameCallback(() => this.pump()) : setTimeout(() => this.pump(), 33));
    if (!this.busy && this.video.readyState >= 2) {
      this.busy = true;
      const t = performance.now();
      createImageBitmap(this.video).then((bitmap) => {
        if (this.running) this.worker.postMessage({ type: 'frame', bitmap, t }, [bitmap]);
        else { bitmap.close(); this.busy = false; }
      }, () => { this.busy = false; });
    }
    next();
  }

  receive({ poses, t, cost, model }) {
    this.busy = false;
    if (!this.running) return;
    const sec = t / 1000, aspect = this.video.videoWidth / Math.max(1, this.video.videoHeight);
    this.stats.fps = this.stats.fps * 0.9 + (this.lastT ? 1 / Math.max(0.005, sec - this.lastT) : 0) * 0.1;
    this.lastT = sec;
    this.stats.cost = cost;
    this.stats.model = model;
    const bodies = poses.map((lm) => Object.assign(measure(lm, aspect), { lm }));
    const matched = this.matcher.match(bodies, sec);
    matched.forEach((body, i) => {
      const p = this.players[i];
      p.body = body;
      if (!body) return;
      if (sec - p.seenAt > 1.5) { const c = p.motion.center; p.motion.reset(); p.motion.center = c; }
      p.seenAt = sec;
      p.wholeBody = body.trunkSeen && body.hipsSeen && body.kneesSeen && body.top > 0.01 && body.bottom < 1.04;
      const lane = p.motion.lane, r = p.motion.update(body, sec);
      if (r.jump) this.events.jump(i);
      if (r.duck) this.events.duck(i);
      if (r.spell) this.events.spell(i);
      if (r.shield) this.events.shield(i);
      if (r.laneChanged && p.motion.lane !== lane) this.events.lane(i, p.motion.lane);
    });
    this.draw(aspect);
  }

  // The camera picture with skeletons and zones, for the settings
  paint(canvas) {
    const g = canvas.getContext('2d'), { width: w, height: h } = canvas;
    g.save();
    g.scale(-1, 1);
    g.drawImage(this.video, -w, 0, w, h);
    g.restore();
    if (this.canvas.width) g.drawImage(this.canvas, 0, 0, w, h);
  }

  seen(i, within = 0.8) { return performance.now() / 1000 - (this.players[i]?.seenAt ?? -99) < within; }

  // Whatever spot each player stands on now becomes the middle.
  recenter() { for (const p of this.players) if (p.body) p.motion.recenter(p.body.x); }

  draw(aspect) {
    const c = this.canvas, g = c.getContext('2d');
    const w = (c.width = 640), h = (c.height = Math.round(640 / aspect));
    g.clearRect(0, 0, w, h);
    this.players.forEach((p, i) => {
      const m = p.motion, color = PLAYER_COLORS[i];
      if (m.center !== null && m.scale) {
        const step = ((m.stepSize / m.sens.step) * m.scale * w) / aspect, mid = (m.center / aspect) * w;
        const zones = [[mid - step * 3, mid - step], [mid - step, mid + step], [mid + step, mid + step * 3]];
        const [a, b] = zones[m.lane];
        g.globalAlpha = 0.22;
        g.fillStyle = color;
        g.fillRect(a, 0, b - a, h);
        g.globalAlpha = 0.9;
        g.strokeStyle = color;
        g.lineWidth = 4;
        g.setLineDash([14, 12]);
        for (const x of [mid - step, mid + step]) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); }
        g.setLineDash([]);
        g.globalAlpha = 1;
      }
      if (!p.body) return;
      const at = (k) => { const l = p.body.lm[k]; return [(1 - l.x) * w, l.y * h, l.visibility ?? 1]; };
      g.lineCap = 'round';
      for (const [width, style] of [[13, '#0d1433'], [7, color]]) {
        g.lineWidth = width;
        g.strokeStyle = style;
        for (const [a, b] of BONES) {
          const A = at(a), B = at(b);
          if (A[2] < 0.4 || B[2] < 0.4) continue;
          g.beginPath(); g.moveTo(A[0], A[1]); g.lineTo(B[0], B[1]); g.stroke();
        }
      }
      const n = at(J.nose), r = Math.max(12, (p.body.torso * h) / 3);
      g.lineWidth = 7;
      g.strokeStyle = color;
      g.beginPath(); g.arc(n[0], n[1], r, 0, Math.PI * 2); g.stroke();
      if (m.crossed || m.sinceCross < 0.6) {
        const A = at(J.lShoulder), B = at(J.rHip);
        g.beginPath(); g.arc((A[0] + B[0]) / 2, (A[1] + B[1]) / 2, r * 2.6, 0, Math.PI * 2);
        g.globalAlpha = 0.35; g.fillStyle = color; g.fill();
        g.globalAlpha = 1; g.strokeStyle = '#ffffff'; g.stroke();
        g.strokeStyle = color;
      }
      if (m.sinceSpell < 0.6) {
        const h = at(m.castHand ? J.rWrist : J.lWrist);
        g.fillStyle = '#ffffff';
        g.beginPath(); g.arc(h[0], h[1], r * (1.1 - m.sinceSpell), 0, Math.PI * 2); g.fill(); g.stroke();
      }
      if (this.count === 2) {
        g.font = '700 34px Grenze, serif';
        g.textAlign = 'center';
        g.lineWidth = 8;
        g.strokeStyle = '#0d1433';
        g.strokeText(this.names[i], n[0], Math.max(34, n[1] - r - 14));
        g.fillStyle = color;
        g.fillText(this.names[i], n[0], Math.max(34, n[1] - r - 14));
      }
    });
  }

  stop() {
    this.running = false;
    this.busy = false;
    for (const track of this.stream?.getTracks() ?? []) track.stop();
    this.stream = null;
    this.video.srcObject = null;
  }
}

export async function listCameras() {
  const all = (await navigator.mediaDevices?.enumerateDevices?.()) ?? [];
  return all.filter((d) => d.kind === 'videoinput');
}

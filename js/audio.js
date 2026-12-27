// Music and sound effects. All effects and the built-in score are made from oscillators and
// noise. The built-in score is rendered once into two matching loops (melody and chase drums)
// so the chase layer can fade in and out without drifting. With an ElevenLabs key an
// orchestral track is made once, kept in the browser, and played instead.
import { music, store } from './eleven.js';
import { makeLoop, trimAndLevel } from './samples.js';
import { shipped, shippedFile } from './shipped.js';

// A bouncy 6/8: six quavers to the bar
const Q = 60 / 318, BAR = 6 * Q, BARS = 32, LOOP = BARS * BAR;
const TRACK = 'music|1';
const LOOP_RATE = 32000;
const DUCKED = 0.25; // how much of the music is left while Kak Sihir speaks
const MUSIC_LEVEL = 0.2; // loudness every piece of music is brought to before the volume slider
const SEMI = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const hz = (n) => {
  const [, l, a, o] = /^([A-G])([#b]?)(\d)$/.exec(n);
  return 440 * 2 ** ((SEMI[l] + (a === '#' ? 1 : a === 'b' ? -1 : 0) + (o - 4) * 12 - 9) / 12);
};

const TRIADS = {
  G: 'G3 B3 D4', Em: 'E3 G3 B3', C: 'C3 E3 G3', Bm: 'B2 D3 F#3', Am: 'A2 C3 E3', D: 'D3 F#3 A3',
  Eb: 'Eb3 G3 Bb3', A: 'A2 C#3 E3', B: 'B2 D#3 F#3', Cm: 'C3 Eb3 G3',
};
// The borrowed chords (Eb, Cm, B) give the magic; everything else stays sunny.
const CHORDS = 'G G Em C G Bm Am D G G Em Eb G D G G C D Bm Em C G A D G B Em Cm G D G D'.split(' ').map((c) => TRIADS[c].split(' '));

// Lengths in quavers
const MELODY = `D5:2 G5:1 B5:2 A5:1 | G5:3 D6:3 | E6:2 D6:1 B5:2 G5:1 | A5:1 B5:1 C6:1 E5:3
| D5:2 G5:1 B5:2 D6:1 | C#6:1 D6:1 F#6:1 D6:3 | C6:2 B5:1 A5:2 E5:1 | F#5:1 A5:1 C6:1 D6:3
| D5:2 G5:1 B5:2 A5:1 | G5:3 D6:3 | E6:2 F#6:1 G6:2 E6:1 | Eb6:2 Bb5:1 G5:3
| D6:2 B5:1 G5:2 B5:1 | A5:1 B5:1 C6:1 F#5:3 | G5:1 B5:1 D6:1 G6:3 | -:3 D6:1 E6:1 F#6:1
| E6:3 C6:2 G5:1 | F#6:3 D6:2 A5:1 | D6:2 C#6:1 D6:2 F#6:1 | E6:3 B5:3
| C6:1 E6:1 G6:1 E6:2 C6:1 | B5:1 D6:1 G6:1 D6:3 | C#6:2 E6:1 A6:2 G6:1 | F#6:3 D6:1 E6:1 F#6:1
| G6:2 D6:1 B5:2 G5:1 | F#5:1 B5:1 D#6:1 F#6:3 | E6:2 G6:1 E6:2 B5:1 | Eb6:2 D6:1 C6:2 G5:1
| D6:2 B5:1 G5:1 A5:1 B5:1 | C6:2 A5:1 F#5:1 E5:1 D5:1 | G5:3 D6:3 | D6:1 C6:1 A5:1 F#5:3`
  .split('|').map((bar) => bar.trim().split(/\s+/).map((n) => { const [note, len] = n.split(':'); return [note, Number(len)]; }));

function noiseBuffer(ctx, seconds) {
  const b = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * seconds), ctx.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return b;
}

function hallReverb(ctx, seconds = 2.4, decay = 3) {
  const b = ctx.createBuffer(2, ctx.sampleRate * seconds, ctx.sampleRate);
  for (let c = 0; c < 2; c++) {
    const d = b.getChannelData(c);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length) ** decay;
  }
  const v = ctx.createConvolver();
  v.buffer = b;
  return v;
}

// Small instrument set. Every function schedules one note.
class Orchestra {
  constructor(ctx) {
    this.ctx = ctx;
    this.dry = ctx.createGain();
    this.wet = ctx.createGain();
    this.wet.gain.value = 0.32;
    const rev = hallReverb(ctx);
    this.wet.connect(rev).connect(this.dry);
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16;
    comp.ratio.value = 3;
    this.dry.connect(comp).connect(ctx.destination);
    this.noise = noiseBuffer(ctx, 1);
  }
  out(node, pan = 0, wet = 1) {
    const p = this.ctx.createStereoPanner();
    p.pan.value = pan;
    node.connect(p);
    p.connect(this.dry);
    const s = this.ctx.createGain();
    s.gain.value = wet;
    p.connect(s).connect(this.wet);
  }
  osc(type, f, t, len, detune = 0) {
    const o = this.ctx.createOscillator();
    o.type = type; o.frequency.value = f; o.detune.value = detune;
    o.start(t); o.stop(t + len);
    return o;
  }
  env(t, a, peak, d, end = 0.0001) {
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + a);
    g.gain.exponentialRampToValueAtTime(Math.max(end, 0.0001), t + a + d);
    return g;
  }
  celesta(f, t, v = 0.2) {
    for (const [m, a, d] of [[1, 1, 1.3], [2, 0.12, 0.7], [4, 0.28, 0.35], [6.27, 0.08, 0.12]]) {
      const g = this.env(t, 0.003, v * a, d);
      this.osc('sine', f * m, t, d + 0.05).connect(g);
      this.out(g, 0.25);
    }
  }
  strings(f, t, len, v = 0.05, { attack = 0.12, bright = 2200, pan = 0 } = {}) {
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.value = Math.min(bright, f * 6); lp.Q.value = 0.4;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(v, t + attack);
    g.gain.setValueAtTime(v, t + Math.max(attack, len - 0.08));
    g.gain.linearRampToValueAtTime(0.0001, t + len + 0.22);
    const vib = this.osc('sine', 5.4, t, len + 0.3), depth = this.ctx.createGain();
    depth.gain.value = f * 0.0035;
    vib.connect(depth);
    for (const d of [-9, 0, 8]) {
      const o = this.osc('sawtooth', f, t, len + 0.3, d);
      depth.connect(o.frequency);
      o.connect(lp);
    }
    lp.connect(g);
    this.out(g, pan, 1.1);
  }
  horn(f, t, len, v = 0.1) {
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(f * 1.5, t);
    lp.frequency.linearRampToValueAtTime(f * 4.5, t + 0.09);
    lp.frequency.linearRampToValueAtTime(f * 2.4, t + len);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(v, t + 0.05);
    g.gain.setValueAtTime(v * 0.8, t + Math.max(0.06, len - 0.06));
    g.gain.linearRampToValueAtTime(0.0001, t + len + 0.1);
    for (const d of [-5, 5]) this.osc('sawtooth', f, t, len + 0.15, d).connect(lp);
    this.osc('triangle', f, t, len + 0.15).connect(lp);
    lp.connect(g);
    this.out(g, -0.25, 1.2);
  }
  flute(f, t, len, v = 0.08, pan = -0.3) {
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(v, t + 0.045);
    g.gain.setValueAtTime(v * 0.85, t + Math.max(0.05, len - 0.05));
    g.gain.linearRampToValueAtTime(0.0001, t + len + 0.07);
    const vib = this.osc('sine', 5.8, t, len + 0.1), depth = this.ctx.createGain();
    depth.gain.setValueAtTime(0, t);
    depth.gain.linearRampToValueAtTime(f * 0.006, t + 0.25);
    vib.connect(depth);
    for (const [m, a] of [[1, 1], [2, 0.22], [3, 0.07]]) {
      const o = this.osc('sine', f * m, t, len + 0.1), k = this.ctx.createGain();
      k.gain.value = a;
      depth.connect(o.frequency);
      o.connect(k).connect(g);
    }
    this.out(g, pan, 1);
    this.hiss(t, 0.05, v * 0.12, f * 2, 'bandpass', pan); // breath
  }
  pizz(f, t, v = 0.13, pan = -0.15) {
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(f * 8, t);
    lp.frequency.exponentialRampToValueAtTime(f * 1.5, t + 0.16);
    const g = this.env(t, 0.004, v, 0.28);
    this.osc('sawtooth', f, t, 0.35).connect(lp);
    this.osc('triangle', f, t, 0.35).connect(lp);
    lp.connect(g);
    this.out(g, pan, 0.7);
  }
  drum(t, f = 80, v = 0.5, d = 0.45, pan = 0) {
    const g = this.env(t, 0.003, v, d), o = this.osc('sine', f, t, d + 0.05);
    o.frequency.setValueAtTime(f * 1.9, t);
    o.frequency.exponentialRampToValueAtTime(f, t + 0.06);
    o.connect(g);
    this.out(g, pan, 0.7);
    this.hiss(t, 0.04, v * 0.25, 900, 'lowpass', pan);
  }
  hiss(t, d, v, f = 7000, type = 'highpass', pan = 0.3) {
    const s = this.ctx.createBufferSource();
    s.buffer = this.noise;
    const q = this.ctx.createBiquadFilter();
    q.type = type; q.frequency.value = f;
    const g = this.env(t, 0.002, v, d);
    s.connect(q).connect(g);
    s.start(t, Math.random() * 0.5, d + 0.05);
    this.out(g, pan, 0.4);
  }
}

function writeMelodyLayer(o) {
  for (let bar = 0; bar < BARS; bar++) {
    const t = bar * BAR, chord = CHORDS[bar].map(hz), part = Math.floor(bar / 8);
    let at = t;
    for (const [n, len] of MELODY[bar]) {
      if (n !== '-') {
        const f = hz(n), long = len * Q;
        // Celesta tells the tune, flute takes over in the third part, everyone joins at the end.
        o.celesta(f, at, part === 2 ? 0.06 : 0.17);
        if (part === 1) o.flute(f / 2, at, long * 0.9, 0.05);
        if (part === 2) o.flute(f, at, long * 0.92, 0.09);
        if (part === 3) { o.strings(f / 2, at, long, 0.035, { attack: 0.05, bright: 3600, pan: 0.2 }); o.flute(f, at, long * 0.9, 0.045); }
      }
      at += len * Q;
    }
    // Oom-pah-pah in plucked strings: bass on the beat, chord behind it
    for (const half of [0, 3]) {
      o.pizz(chord[half ? 2 : 0] / 2, t + half * Q, 0.2, -0.25);
      for (const k of [1, 2]) { o.pizz(chord[k], t + (half + k) * Q, 0.08, 0.1); o.pizz(chord[(k + 1) % 3] * 2, t + (half + k) * Q, 0.05, 0.3); }
    }
    chord.forEach((f, i) => o.strings(f, t, BAR, 0.014, { pan: (i - 1) * 0.45, bright: 1500, attack: 0.15 }));
    if (part >= 2) {
      o.horn(chord[0], t, Q * 2.6, 0.045);
      o.horn(chord[1], t + 3 * Q, Q * 2.6, 0.04);
    } else if (bar % 4 === 3) { // clarinet-like answer at the end of a phrase
      [2, 1, 2].forEach((k, i) => o.flute(chord[k] * 2, t + (3 + i) * Q, Q * 0.7, 0.05, 0.35));
    }
    if (bar % 8 === 7) for (let i = 0; i < 6; i++) o.celesta(chord[i % 3] * 4 * (i > 2 ? 2 : 1), t + (3 + i / 2) * Q, 0.05);
    o.hiss(t, 0.05, 0.03, 8500);
    o.hiss(t + 3 * Q, 0.05, 0.022, 8500);
  }
}

function writeChaseLayer(o) {
  for (let bar = 0; bar < BARS; bar++) {
    const t = bar * BAR, chord = CHORDS[bar].map(hz);
    for (let i = 0; i < 6; i++) {
      o.strings(chord[i % 3], t + i * Q, Q * 0.5, i % 3 ? 0.03 : 0.05, { attack: 0.012, bright: 2400, pan: 0.3 });
      o.hiss(t + i * Q, 0.04, i % 3 ? 0.03 : 0.06, 5200, 'highpass', 0.2);
    }
    for (const [q, v, f] of [[0, 0.5, 66], [2, 0.2, 98], [3, 0.42, 78], [5, 0.24, 98]]) o.drum(t + q * Q, f, v, 0.32, (f - 80) / 70);
    if (bar % 4 === 3) for (let i = 0; i < 6; i++) o.hiss(t + (3 + i / 2) * Q, 0.05, 0.03 + i * 0.012, 2100, 'highpass', 0.1);
    if (bar % 2 === 0) { o.horn(chord[0], t, Q * 1.6, 0.06); o.horn(chord[2], t + 2 * Q, Q * 0.7, 0.05); o.horn(chord[2], t + 3 * Q, Q * 1.8, 0.055); }
  }
}

const sides = (b) => Array.from({ length: b.numberOfChannels }, (_, c) => b.getChannelData(c));

export class GameAudio {
  constructor() {
    this.volume = { music: 0.28, effects: 0.8 };
    this.source = 'builtin'; // or 'shipped' or 'eleven', used as soon as that track is there
    this.tracks = {};
    this.samples = {}; // roar and whoosh, when there are files for them
    this.chase = 0;
    this.wanted = false;
    this.busy = () => false; // true while a run is going on
    this.renderRoar().then((b) => { this.roarBuffer = b; });
    this.openLoops().then(([melody, chase]) => {
      const { gain } = trimAndLevel(sides(melody), melody.sampleRate, MUSIC_LEVEL);
      this.loops = { melody: { buffer: melody, gain }, chase: { buffer: chase, gain } };
      if (this.wanted) this.playMusic();
    });
  }

  async start() {
    // Never let a stuck sound device hold up the game.
    const wake = () => Promise.race([this.ctx.resume(), new Promise((r) => setTimeout(r, 800))]);
    if (this.ctx) { await wake(); return; }
    const ctx = (this.ctx = new AudioContext({ latencyHint: 'interactive' }));
    await wake();
    this.master = ctx.createDynamicsCompressor();
    this.master.threshold.value = -10;
    this.master.connect(ctx.destination);
    this.music = ctx.createGain();
    this.duck = ctx.createGain();
    this.music.connect(this.duck).connect(this.master);
    this.fx = ctx.createGain();
    this.fx.connect(this.master);
    this.fxHall = hallReverb(ctx, 2, 3);
    const send = ctx.createGain();
    send.gain.value = 0.5;
    this.fxHall.connect(send).connect(this.fx);
    this.noise = noiseBuffer(ctx, 2);
    this.setVolumes(this.volume);
  }

  // The orchestra written below. Playing it into memory takes over ten seconds, so the result
  // is kept in assets/audio. After changing the music, take "loops" out of manifest.json.
  async openLoops() {
    const { loops } = await shipped();
    if (loops) {
      const files = await Promise.all([loops.melody, loops.chase].map(shippedFile));
      try {
        // Decoding at the rate of the files keeps the exact length, so the loop stays seamless.
        return await Promise.all(files.map((bytes) => new OfflineAudioContext(2, 1, LOOP_RATE).decodeAudioData(bytes)));
      } catch (err) { console.warn('The saved orchestra cannot be used, so it is played anew', err); }
    }
    return Promise.all([this.renderLoop(writeMelodyLayer), this.renderLoop(writeChaseLayer)]);
  }

  async renderLoop(write) {
    // The echo that rings on past the end is folded back over the start, so it loops seamlessly.
    const rate = LOOP_RATE, tail = 2.5, n = Math.round(LOOP * rate);
    const off = new OfflineAudioContext(2, n + tail * rate, rate);
    write(new Orchestra(off));
    const long = await off.startRendering();
    const loop = new AudioBuffer({ numberOfChannels: 2, length: n, sampleRate: rate });
    for (let c = 0; c < 2; c++) {
      const from = long.getChannelData(c), to = loop.getChannelData(c);
      to.set(from.subarray(0, n));
      for (let i = n; i < from.length; i++) to[i - n] += from[i];
    }
    return loop;
  }

  async renderRoar() {
    const len = 2.3, off = new OfflineAudioContext(1, 44100 * len, 44100);
    const out = off.createGain();
    out.gain.setValueAtTime(0.0001, 0);
    out.gain.linearRampToValueAtTime(0.9, 0.16);
    out.gain.linearRampToValueAtTime(0.65, 1.1);
    out.gain.exponentialRampToValueAtTime(0.001, len);
    const shape = off.createWaveShaper();
    shape.curve = Float32Array.from({ length: 512 }, (_, i) => Math.tanh((i / 256 - 1) * 4));
    const growl = off.createOscillator(), depth = off.createGain(), am = off.createGain();
    growl.frequency.setValueAtTime(31, 0);
    growl.frequency.linearRampToValueAtTime(19, len);
    depth.gain.value = 0.55;
    am.gain.value = 0.6;
    growl.connect(depth).connect(am.gain);
    growl.start();
    for (const [f, type, v] of [[78, 'sawtooth', 0.5], [117, 'sawtooth', 0.3], [52, 'square', 0.3]]) {
      const o = off.createOscillator(), g = off.createGain();
      o.type = type;
      o.frequency.setValueAtTime(f * 0.8, 0);
      o.frequency.linearRampToValueAtTime(f * 1.45, 0.3);
      o.frequency.exponentialRampToValueAtTime(f * 0.6, len);
      g.gain.value = v;
      o.connect(g).connect(am);
      o.start();
    }
    const n = off.createBufferSource(), ng = off.createGain();
    n.buffer = noiseBuffer(off, len);
    ng.gain.value = 0.55;
    n.connect(ng).connect(am);
    n.start();
    am.connect(shape);
    for (const [f, q, v] of [[260, 1.2, 1], [720, 2, 0.55], [1500, 1.5, 0.16]]) {
      const bp = off.createBiquadFilter(), g = off.createGain();
      bp.type = 'bandpass';
      bp.Q.value = q;
      bp.frequency.setValueAtTime(f * 0.8, 0);
      bp.frequency.linearRampToValueAtTime(f * 1.25, 0.35);
      bp.frequency.linearRampToValueAtTime(f * 0.7, len);
      g.gain.value = v;
      shape.connect(bp).connect(g).connect(out);
    }
    out.connect(off.destination);
    return off.startRendering();
  }

  setVolumes(v) {
    Object.assign(this.volume, v);
    if (!this.ctx) return;
    this.music.gain.setTargetAtTime(this.volume.music, this.ctx.currentTime, 0.1);
    this.fx.gain.setTargetAtTime(this.volume.effects, this.ctx.currentTime, 0.1);
  }

  // Loads the ElevenLabs track, or has it made. Takes a while the first time, so the
  // built-in score plays until the next run begins.
  loadTrack(key) {
    this.fetching ??= (async () => {
      let bytes = await store.get(TRACK);
      if (!bytes) { bytes = await music(key); await store.put(TRACK, bytes); }
      await this.keepTrack('eleven', bytes);
    })().finally(() => { this.fetching = null; });
    return this.fetching;
  }

  // The music and the dragon's sounds that come with the game
  loadShipped() {
    this.shipped ??= (async () => {
      const m = await shipped();
      await Promise.all(['roar', 'whoosh'].map(async (name) => {
        const bytes = m[name] && await shippedFile(m[name]);
        if (!bytes) return;
        const buffer = await this.ctx.decodeAudioData(bytes);
        const { start, end, gain, silent } = trimAndLevel(sides(buffer), buffer.sampleRate, 0.2);
        if (!silent) this.samples[name] = { buffer, start, length: end - start, gain };
      }));
      const bytes = m.music && await shippedFile(m.music);
      if (bytes) await this.keepTrack('shipped', bytes);
    })().catch((err) => console.error(err)); // the built-in sounds stay
    return this.shipped;
  }

  async keepTrack(name, bytes) {
    // Preparing the loop takes a moment of full attention, so never do it while someone is running.
    while (this.busy()) await new Promise((r) => setTimeout(r, 400));
    const whole = await this.ctx.decodeAudioData(bytes.slice(0)), loop = makeLoop(sides(whole), whole.sampleRate);
    const buffer = new AudioBuffer({ numberOfChannels: loop.channels.length, length: loop.channels[0].length, sampleRate: whole.sampleRate });
    loop.channels.forEach((c, i) => buffer.copyToChannel(c, i));
    this.tracks[name] = { melody: { buffer, gain: trimAndLevel(loop.channels, whole.sampleRate, MUSIC_LEVEL).gain } };
  }
  hasTrack() { return store.get(TRACK).then(Boolean); }
  async forgetTrack() { delete this.tracks.eleven; await store.forget(TRACK); }

  // Safe to call at any time. Changes over to the chosen track once it is ready.
  playMusic() {
    this.wanted = true;
    const set = this.tracks[this.source] ?? this.loops;
    if (!set || !this.ctx || this.playing === set) return;
    if (this.playing) this.fadeOut();
    const t = this.ctx.currentTime + 0.05;
    this.layers = {};
    for (const [name, { buffer, gain }] of Object.entries(set)) {
      const s = this.ctx.createBufferSource(), level = this.ctx.createGain(), g = this.ctx.createGain();
      s.buffer = buffer;
      s.loop = true;
      level.gain.value = gain;
      g.gain.value = name === 'melody' ? 1 : this.chase;
      s.connect(level).connect(g).connect(this.music);
      s.start(t);
      this.layers[name] = { s, g };
    }
    this.playing = set;
  }

  fadeOut() {
    const t = this.ctx.currentTime;
    for (const { s, g } of Object.values(this.layers)) { g.gain.setTargetAtTime(0, t, 0.4); s.stop(t + 2); }
    this.playing = null;
  }

  stopMusic() {
    this.wanted = false;
    if (this.playing) this.fadeOut();
  }

  // 0 is a gentle run, 1 is the dragon close behind
  setChase(k) {
    if (Math.abs(k - this.chase) < 0.03) return;
    this.chase = k;
    this.layers?.chase?.g.gain.setTargetAtTime(k, this.ctx.currentTime, 0.7);
  }

  // While Kak Sihir speaks the music glides down to a quarter, and slowly comes back.
  duckFor(on) {
    if (!this.duck) return;
    this.duck.gain.cancelScheduledValues(this.ctx.currentTime);
    this.duck.gain.setTargetAtTime(on ? DUCKED : 1, this.ctx.currentTime + (on ? 0 : 0.12), on ? 0.07 : 0.4);
  }
  pause() { this.ctx?.suspend(); }
  resume() { return this.ctx?.resume(); }

  /* ---------- effects ---------- */

  tone(f, { type = 'sine', at = 0, to = f, len = 0.3, v = 0.2, attack = 0.005, hall = true } = {}) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + at, o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f, t);
    if (to !== f) o.frequency.exponentialRampToValueAtTime(to, t + len);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(v, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    o.connect(g).connect(this.fx);
    if (hall) g.connect(this.fxHall);
    o.start(t);
    o.stop(t + len + 0.05);
  }

  wind({ from = 400, to = 1600, len = 0.5, v = 0.3, q = 1, at = 0, type = 'bandpass', attack = 0.3 } = {}) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + at, s = this.ctx.createBufferSource(), f = this.ctx.createBiquadFilter(), g = this.ctx.createGain();
    s.buffer = this.noise;
    s.loop = true;
    f.type = type;
    f.Q.value = q;
    f.frequency.setValueAtTime(from, t);
    f.frequency.exponentialRampToValueAtTime(to, t + len);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(v, t + len * attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    s.connect(f).connect(g).connect(this.fx);
    s.start(t, Math.random());
    s.stop(t + len + 0.05);
  }

  // A cape catching the air: a soft low swoosh with a lighter one on top
  jump() {
    this.wind({ from: 260, to: 900, len: 0.55, v: 0.5, q: 0.6, type: 'lowpass', attack: 0.35 });
    this.wind({ from: 700, to: 2600, len: 0.42, v: 0.16, q: 0.7, at: 0.04, attack: 0.4 });
    this.tone(392, { to: 784, len: 0.32, v: 0.06, attack: 0.05 });
  }
  land() { this.tone(120, { to: 60, len: 0.14, v: 0.25, hall: false }); }
  step() { this.wind({ from: 900, to: 1700, len: 0.2, v: 0.16 }); }
  star(streak) {
    const f = 880 * 2 ** ([0, 2, 4, 7, 9, 12, 14, 16][streak % 8] / 12);
    this.tone(f, { len: 0.6, v: 0.16, attack: 0.002 });
    this.tone(f * 2, { len: 0.4, v: 0.08, at: 0.045, attack: 0.002 });
    this.tone(f * 3, { len: 0.3, v: 0.045, at: 0.09, attack: 0.002 });
    this.tone(f * 5.4, { len: 0.08, v: 0.02, attack: 0.001 });
  }
  treasure() { [659, 784, 988, 1319, 1568, 1976].forEach((f, i) => this.tone(f, { at: i * 0.06, len: 0.8, v: 0.14 })); }
  stumble() { this.tone(300, { to: 110, len: 0.35, v: 0.24, type: 'triangle' }); this.tone(170, { to: 260, at: 0.18, len: 0.25, v: 0.12, type: 'triangle' }); this.wind({ from: 900, to: 200, len: 0.3, v: 0.3, attack: 0.05 }); }
  roar(near = 1) {
    const file = this.samples.roar;
    if (!(file || this.roarBuffer) || !this.ctx) return;
    const s = this.ctx.createBufferSource(), lp = this.ctx.createBiquadFilter(), g = this.ctx.createGain();
    s.buffer = file?.buffer ?? this.roarBuffer;
    s.playbackRate.value = 0.92 + Math.random() * 0.16;
    lp.type = 'lowpass';
    lp.frequency.value = 500 + near * 4500;
    g.gain.value = (0.28 + near * 0.55) * (file?.gain ?? 1);
    s.connect(lp).connect(g);
    g.connect(this.fx);
    g.connect(this.fxHall);
    s.start(0, file?.start ?? 0);
  }
  // The dragon lands: a heavy thump, and his chain rattles after it
  thud() {
    this.tone(90, { to: 34, len: 0.55, v: 0.6, attack: 0.002, hall: false });
    this.wind({ from: 900, to: 120, len: 0.5, v: 0.5, type: 'lowpass', attack: 0.02 });
    this.chain(0.12);
  }
  chain(at = 0) { for (let i = 0; i < 7; i++) this.tone(1500 + Math.random() * 1500, { at: at + i * 0.07 + Math.random() * 0.03, len: 0.11, v: 0.035, type: 'triangle', attack: 0.002 }); }
  warning() { for (const at of [0, 0.34, 0.68]) { this.tone(220, { at, len: 0.3, v: 0.16, type: 'triangle' }); this.tone(330, { at, len: 0.3, v: 0.12, type: 'triangle' }); } }
  fire(len = 1.8) {
    const file = this.samples.whoosh;
    if (!file || !this.ctx) {
      this.wind({ from: 260, to: 700, len, v: 0.85, q: 0.5, type: 'lowpass', attack: 0.12 });
      this.wind({ from: 1200, to: 2600, len: len * 0.9, v: 0.22, q: 0.6, attack: 0.15 });
      return;
    }
    const s = this.ctx.createBufferSource(), g = this.ctx.createGain(), t = this.ctx.currentTime, stop = Math.min(len, file.length);
    s.buffer = file.buffer;
    g.gain.setValueAtTime(file.gain, t);
    g.gain.setTargetAtTime(0, t + stop - 0.3, 0.1);
    s.connect(g).connect(this.fx);
    s.start(t, file.start, stop + 0.3);
  }
  spell() { [523, 659, 784, 1047, 1319, 1568].forEach((f, i) => this.tone(f, { at: i * 0.045, len: 0.9, v: 0.12, type: i % 2 ? 'sine' : 'triangle' })); this.wind({ from: 700, to: 5200, len: 0.8, v: 0.28 }); }
  // A hand spell: the wand cracks, and a bright streak flies off
  bolt() {
    this.tone(1760, { to: 420, len: 0.34, v: 0.13, type: 'triangle', attack: 0.002 });
    [1568, 2093, 2637].forEach((f, i) => this.tone(f, { at: 0.03 + i * 0.05, len: 0.4, v: 0.06 }));
    this.wind({ from: 3800, to: 600, len: 0.5, v: 0.34, q: 0.8, attack: 0.08 });
  }
  shatter() {
    this.wind({ from: 2400, to: 180, len: 0.42, v: 0.75, q: 0.4, type: 'lowpass', attack: 0.02 });
    this.tone(150, { to: 48, len: 0.35, v: 0.4, attack: 0.002, hall: false });
    [0, 0.05, 0.11, 0.16].forEach((at, i) => this.tone(2350 - i * 310, { at, len: 0.16, v: 0.07, type: 'triangle', attack: 0.001 }));
    [1047, 1319, 1568, 2093].forEach((f, i) => this.tone(f, { at: 0.12 + i * 0.05, len: 0.6, v: 0.08 }));
  }
  fizzle() { this.tone(520, { to: 260, len: 0.18, v: 0.07, type: 'triangle' }); }
  hurt() { this.tone(110, { to: 40, len: 0.4, v: 0.55, attack: 0.002, hall: false }); this.wind({ from: 1500, to: 160, len: 0.3, v: 0.5, type: 'lowpass', attack: 0.03 }); }
  // Under something: a low swoosh
  slide() { this.wind({ from: 1300, to: 320, len: 0.42, v: 0.4, q: 0.6, type: 'lowpass', attack: 0.12 }); this.tone(330, { to: 196, len: 0.25, v: 0.06, attack: 0.03 }); }
  // The fire bounces off
  deflect() {
    this.tone(196, { to: 784, len: 0.5, v: 0.2, type: 'triangle', attack: 0.004 });
    [784, 988, 1175, 1568].forEach((f, i) => this.tone(f, { at: 0.05 + i * 0.06, len: 0.9, v: 0.1 }));
    this.wind({ from: 400, to: 3400, len: 0.9, v: 0.5, q: 0.5, attack: 0.15 });
  }
  takeOff() { this.wind({ from: 300, to: 2600, len: 1.4, v: 0.5, q: 0.6, attack: 0.4 }); [392, 523, 659, 784, 1047].forEach((f, i) => this.tone(f, { at: i * 0.09, len: 0.7, v: 0.1, type: 'triangle' })); }
  touchDown() { this.wind({ from: 1800, to: 260, len: 0.9, v: 0.4, q: 0.6, attack: 0.2 }); [784, 659, 523].forEach((f, i) => this.tone(f, { at: i * 0.1, len: 0.5, v: 0.08, type: 'triangle' })); }
  shield() { [392, 494, 587, 784].forEach((f, i) => this.tone(f, { at: i * 0.05, len: 1.1, v: 0.13 })); }
  tick(last) { this.tone(last ? 1047 : 523, { len: last ? 0.8 : 0.25, v: 0.22, type: 'triangle' }); }
  fanfare() { [[392, 0], [523, 0.16], [659, 0.32], [784, 0.5], [784, 0.72], [1047, 0.86]].forEach(([f, at]) => { this.tone(f, { at, len: 0.6, v: 0.16, type: 'triangle' }); this.tone(f / 2, { at, len: 0.6, v: 0.12, type: 'triangle' }); }); }
}

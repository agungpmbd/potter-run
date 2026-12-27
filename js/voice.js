// Kak Sihir's voice. His lines come from the recordings in assets/audio. With an ElevenLabs
// key the lines with the player's name are recorded once and kept in the browser; choosing
// another ElevenLabs voice records all of them in that voice. Everything is in memory before a
// run starts. A line nobody recorded is spoken by the Indonesian voice of the computer.
import { ElevenError, RECIPES, speech, store } from './eleven.js';
import { JOINT, LINES, NAMELESS, TOGETHER, buildPack, plain } from './lines.js';
import { shipped, shippedFile } from './shipped.js';
import { trimAndLevel } from './samples.js';

const AT_ONCE = 3;
const SYSTEM_SECONDS = (text) => 0.35 + text.length * 0.068; // measured with Chrome on a Mac

export class Mentor {
  constructor(audio) {
    this.audio = audio;
    this.names = ['Penyihir'];
    this.key = '';
    this.voiceId = '';
    this.systemVoice = '';
    this.volume = 1;
    this.house = true; // use the recordings that come with the game
    this.clips = new Map(); // words of a line -> { buffer, start, length, gain }
    this.lastUsed = new Map();
    this.lastAt = new Map();
    this.speaking = 0; // level of the current line, 0 when silent
    this.onsay = () => {};
    this.onproblem = () => {};
    this.clock = () => performance.now() / 1000;
  }

  /* ---------- the computer's own voice ---------- */

  static systemVoices() {
    const all = globalThis.speechSynthesis?.getVoices() ?? [];
    // Voices that run on this computer keep the child's name on this computer.
    const score = (v) => (v.localService ? 40 : 0) + (/premium/i.test(v.name) ? 14 : /enhanced/i.test(v.name) ? 10 : 0);
    const seen = new Set();
    return all.filter((v) => /^(id|in)\b/i.test(v.lang.replace('_', '-'))).sort((a, b) => score(b) - score(a))
      .filter((v) => !seen.has(v.voiceURI) && seen.add(v.voiceURI));
  }

  /* ---------- recording the pack ---------- */

  get everyone() { return this.names.join(JOINT); }
  get pack() { return buildPack([...new Set([this.everyone, ...this.names])]).filter((t) => this.needed(t)); }

  // With two players "Hebat, Budi dan Ayah!" or "Ayo Budi, lari!" is never said, so it is not recorded.
  needed(text) {
    if (this.names.length < 2) return true;
    return Object.entries(LINES).some(([kind, { lines }]) => lines.some((l) => {
      const who = TOGETHER.includes(kind) ? [this.everyone] : this.names;
      return who.some((n) => l.replaceAll('{n}', n) === text);
    }));
  }

  id(text, recipe) { return `${this.voiceId}|${recipe.model}|${recipe.settings.stability}|${recipe.directions ? text : plain(text)}`; }

  // voiceId '' stands for the recordings that come with the game, systemVoice '' as well.
  use({ names, key, voiceId, systemVoice, volume }) {
    const house = key ? !voiceId : !systemVoice;
    if (house !== this.house || (!house && (voiceId !== this.voiceId || !key))) this.clips.clear();
    Object.assign(this, { names, key, voiceId, systemVoice, volume, house });
  }

  // The files are on this computer, so this takes a moment and costs nothing.
  async loadShipped() {
    const { voice, lines } = await shipped();
    await Promise.all(Object.entries(lines).map(async ([words, file]) => {
      if (this.clips.has(words)) return;
      const bytes = await shippedFile(file);
      if (bytes) await this.keep(words, bytes);
    }));
    return voice;
  }

  // Loads or records every line. onprogress(done, total) is only called when something has to
  // be recorded. Resolves when the pack is complete, given up on, or stopped with skip().
  async prepare(onprogress = () => {}) {
    this.job?.abort();
    if (this.house) {
      // New lines are recorded in the voice of the files, so that he stays one person.
      this.voiceId = (await this.loadShipped())?.id ?? '';
      if (!this.voiceId) this.key = '';
    }
    if (!this.key) return;
    const job = (this.job = new AbortController()), pack = this.pack, settled = `recipe|${this.voiceId}`;
    let recipe = RECIPES[(await store.get(settled)) ?? 0];
    const total = pack.length;
    const missing = [];
    await Promise.all(pack.map(async (text) => {
      if (this.clips.has(plain(text))) return;
      const bytes = await store.get(this.id(text, recipe));
      if (!bytes || !(await this.keep(text, bytes))) missing.push(text);
    }));
    if (!missing.length || job.signal.aborted) return;
    missing.sort((a, b) => pack.indexOf(a) - pack.indexOf(b));
    let done = total - missing.length;
    onprogress(done, total);

    const record = async (text) => {
      const bytes = await speech(this.key, this.voiceId, recipe.directions ? text : plain(text), recipe, job.signal);
      await store.put(this.id(text, recipe), bytes);
      if (job.signal.aborted) return;
      await this.keep(text, bytes);
      onprogress(++done, total);
    };
    try {
      // The first line finds out which model this key may use.
      for (let i = RECIPES.indexOf(recipe); ; i++) {
        recipe = RECIPES[i];
        try { await record(missing[0]); await store.put(settled, i); break; } catch (err) {
          if (i === RECIPES.length - 1 || !['refused', 'plan'].includes(err.kind)) throw err;
        }
      }
      this.model = recipe.model;
      const queue = missing.slice(1);
      await Promise.all(Array.from({ length: AT_ONCE }, async () => { while (queue.length) await record(queue.shift()); }));
    } catch (err) {
      if (job.signal.aborted) return;
      job.abort();
      // A half recorded pack would mix two different voices, so the files of the game take over.
      this.key = '';
      if (!this.house) this.clips.clear();
      this.house = true;
      await this.loadShipped();
      if (!(err instanceof ElevenError)) console.error(err);
      const next = this.clips.size ? 'Kak Sihir memakai rekaman bawaan dulu.' : 'Kak Sihir memakai suara laptop dulu.';
      this.onproblem(`${err instanceof ElevenError ? err.message : 'Rekaman suara gagal disiapkan.'} ${next}`);
    }
  }

  // Stop recording and play with what is there. Nothing is requested during a run.
  skip() { this.job?.abort(); }

  async keep(text, bytes) {
    try {
      const buffer = await this.audio.ctx.decodeAudioData(bytes.slice(0));
      const { start, end, gain, silent } = trimAndLevel(Array.from({ length: buffer.numberOfChannels }, (_, c) => buffer.getChannelData(c)), buffer.sampleRate);
      if (silent) return false;
      this.clips.set(plain(text), { buffer, start, length: end - start, gain });
      return true;
    } catch { return false; } // a damaged recording is made again
  }

  // One line to hear how Kak Sihir sounds
  async sample() {
    if (this.house) await this.loadShipped();
    const text = [LINES.stumble, LINES.hands].map((k) => k.lines[0]).find((l) => this.clips.has(plain(l))) ?? LINES.stumble.lines[0];
    if (this.key && !this.house && !this.clips.has(plain(text))) {
      const settled = `recipe|${this.voiceId}`;
      for (let i = (await store.get(settled)) ?? 0; ; i++) {
        const id = this.id(text, RECIPES[i]);
        try {
          const bytes = (await store.get(id)) ?? (await speech(this.key, this.voiceId, RECIPES[i].directions ? text : plain(text), RECIPES[i]));
          await store.put(id, bytes);
          await store.put(settled, i);
          await this.keep(text, bytes);
          break;
        } catch (err) { if (i === RECIPES.length - 1 || !['refused', 'plan'].includes(err.kind)) throw err; }
      }
    }
    this.speak(text);
  }

  // Throws the recordings of this voice away, so the next start makes new ones.
  async rerecord(voiceId = this.voiceId) {
    this.clips.clear();
    await store.forget(`${voiceId}|`);
    await store.forget(`recipe|${voiceId}`);
  }

  /* ---------- speaking ---------- */

  seconds(text) { return this.clips.get(plain(text))?.length ?? SYSTEM_SECONDS(plain(text)); }

  // within: only say it if it is over in that many seconds. gap: seconds before the same kind
  // may be said again. then: what to say right afterwards. Returns true if spoken.
  say(kind, { player, within = Infinity, gap = 0, then } = {}) {
    const { level, lines } = LINES[kind], now = this.clock();
    if (this.speaking >= level && level < 4) return false;
    if (now - (this.lastAt.get(kind) ?? -99) < gap) return false;
    const who = this.names.length > 1 && player !== undefined && !TOGETHER.includes(kind) ? this.names[player] : this.everyone;
    const recorded = (t) => this.clips.has(plain(t));
    let options = lines.map((l) => {
      const named = l.replaceAll('{n}', who);
      return !recorded(named) && NAMELESS[l] && recorded(NAMELESS[l]) ? NAMELESS[l] : named;
    });
    if (options.some(recorded)) options = options.filter(recorded);
    options = options.filter((t) => this.seconds(t) < within);
    if (options.length > 1) options = options.filter((t) => this.lastUsed.get(level) !== t);
    if (!options.length) return false;
    const text = options[Math.floor(Math.random() * options.length)];
    this.lastUsed.set(level, text);
    this.lastAt.set(kind, now);
    this.speak(text, level);
    this.then = then;
    return true;
  }

  speak(text, level = 4) {
    this.stop();
    const token = (this.token = Symbol('line')), words = plain(text), clip = this.clips.get(words);
    this.speaking = level;
    this.audio.duckFor(true);
    this.onsay(words);
    const done = () => {
      if (this.token !== token) return;
      clearTimeout(this.guard);
      this.speaking = 0;
      this.audio.duckFor(false);
      this.onsay('');
      if (this.then) { const next = this.then; this.then = null; this.say(next); }
    };
    // Some system voices never report that they finished.
    this.guard = setTimeout(done, clip ? clip.length * 1000 + 1500 : 2500 + words.length * 95);
    if (clip) {
      const { ctx } = this.audio, s = ctx.createBufferSource(), g = ctx.createGain();
      s.buffer = clip.buffer;
      g.gain.value = this.volume * clip.gain;
      s.connect(g).connect(ctx.destination);
      s.onended = done;
      s.start(0, clip.start, clip.length);
      this.source = s;
      return;
    }
    if (!globalThis.speechSynthesis) { done(); return; }
    const u = new SpeechSynthesisUtterance(words), voices = Mentor.systemVoices();
    const voice = voices.find((v) => v.voiceURI === this.systemVoice) ?? voices[0];
    if (voice) u.voice = voice;
    u.lang = 'id-ID';
    u.rate = 1.08;
    u.pitch = 1.2;
    u.volume = this.volume;
    u.onend = done;
    u.onerror = done;
    this.utterance = u; // kept so Chrome does not drop it before onend
    speechSynthesis.speak(u);
  }

  stop() {
    this.token = this.then = null;
    clearTimeout(this.guard);
    if (this.source) { this.source.onended = null; try { this.source.stop(); } catch { /* already ended */ } this.source = null; }
    if (globalThis.speechSynthesis?.speaking || globalThis.speechSynthesis?.pending) speechSynthesis.cancel();
    this.speaking = 0;
    this.onsay('');
    this.audio.duckFor?.(false);
  }
}

// Talks to ElevenLabs, and keeps what it makes in the browser so it is paid for only once.

const API = 'https://api.elevenlabs.io';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// kind: offline, key, quota, plan, refused, busy
export class ElevenError extends Error {
  constructor(kind, message) { super(message); this.kind = kind; }
}

export async function call(key, path, { body, signal } = {}) {
  for (let attempt = 0; ; attempt++) {
    let res;
    try {
      res = await fetch(API + path, {
        method: body ? 'POST' : 'GET', signal,
        headers: { 'xi-api-key': key, ...(body && { 'Content-Type': 'application/json' }) },
        body: body && JSON.stringify(body),
      });
    } catch (err) {
      if (signal?.aborted) throw err;
      throw new ElevenError('offline', 'ElevenLabs tidak bisa dihubungi. Periksa koneksi internet.');
    }
    if (res.ok) return res;
    if ((res.status === 429 || res.status >= 500) && attempt < 3) { await wait(700 * 2 ** attempt); signal?.throwIfAborted(); continue; }
    const { detail } = (await res.json().catch(() => null)) ?? {};
    const text = JSON.stringify(detail ?? '').toLowerCase();
    if (text.includes('quota')) throw new ElevenError('quota', 'Kredit ElevenLabs sudah habis.');
    if (res.status === 401 && text.includes('permission')) throw new ElevenError('key', 'API key ini belum punya izin yang diperlukan. Aktifkan Text to Speech, Voices, Sound Effects, dan Music di elevenlabs.io.');
    if (res.status === 401) throw new ElevenError('key', 'API key ini ditolak ElevenLabs. Periksa apakah sudah disalin lengkap.');
    if (res.status === 402 || res.status === 403) throw new ElevenError('plan', 'Paket ElevenLabs ini tidak bisa memakai suara atau fitur itu.');
    if (res.status === 429 || res.status >= 500) throw new ElevenError('busy', 'ElevenLabs sedang sibuk. Coba lagi sebentar.');
    throw new ElevenError('refused', `ElevenLabs menolak permintaan ini (kode ${res.status}).`);
  }
}

/* ---------- voices ---------- */

// Which voices this account can use, best match for Kak Sihir first. Voice ids are never
// built in, because ElevenLabs retires its stock voices from time to time.
export async function listVoices(key) {
  const { voices = [] } = await (await call(key, '/v1/voices')).json();
  if (!voices.length) throw new ElevenError('refused', 'Akun ElevenLabs ini belum punya suara. Tambahkan satu ke My Voices di elevenlabs.io, lalu periksa lagi.');
  return voices.map((v) => {
    const about = `${v.name} ${v.description ?? ''} ${Object.values(v.labels ?? {}).join(' ')}`.toLowerCase();
    const speaks = (v.verified_languages ?? []).some((l) => l.language === 'id') || v.labels?.language === 'id' || about.includes('indonesia');
    const score = (speaks ? 12 : 0) + (/(^|[^e])male/.test(about) ? 5 : 0) + (/young/.test(about) ? 4 : 0)
      + (/energetic|lively|hyped|upbeat|playful|excited|cheer|character|animation/.test(about) ? 4 : 0) + (/warm|friendly|story/.test(about) ? 3 : 0)
      - (/\bold\b|deep|calm|serious|whisper/.test(about) ? 3 : 0);
    return { id: v.voice_id, name: v.name, indonesian: speaks, score };
  }).sort((a, b) => b.score - a.score);
}

/* ---------- speech ---------- */

// Tried in this order. eleven_v3 is tuned for a stability of 0, 0.5 or 1, so if it turns
// 0.35 down the nearest of those is used. eleven_multilingual_v2 recognises Indonesian by
// itself, takes no language code, and would read acting directions aloud.
export const RECIPES = [
  { model: 'eleven_v3', directions: true, language: 'id', settings: { stability: 0.35, similarity_boost: 0.8, style: 0.65 } },
  { model: 'eleven_v3', directions: true, language: 'id', settings: { stability: 0.5, similarity_boost: 0.8, style: 0.65 } },
  { model: 'eleven_multilingual_v2', directions: false, settings: { stability: 0.35, similarity_boost: 0.8, style: 0.65, use_speaker_boost: true } },
];

export async function speech(key, voiceId, text, recipe, signal) {
  const res = await call(key, `/v1/text-to-speech/${encodeURIComponent(voiceId)}?output_format=mp3_44100_128`, {
    signal,
    body: { text, model_id: recipe.model, voice_settings: recipe.settings, ...(recipe.language && { language_code: recipe.language }) },
  });
  return res.arrayBuffer();
}

/* ---------- music ---------- */

const SCORE = 'Original whimsical orchestral fantasy music for a small wizard running through an enchanted castle in the clouds. '
  + 'Sparkling celesta and glockenspiel play a bright, catchy, dancing melody over bouncy pizzicato strings, playful flute and clarinet, and warm heroic French horns. '
  + 'Cheerful, adventurous, wondrous, bouncy 6/8 feel, major key. Never dark or scary.';

// Music needs a paid plan. The sound effects model also makes loops and works on a free one.
export async function music(key) {
  try {
    const res = await call(key, '/v1/music?output_format=mp3_44100_128', {
      body: { model_id: 'music_v2_5', music_length_ms: 75000, force_instrumental: true, prompt: `${SCORE} Steady tempo and energy from the first second, no slow intro, no ending, suitable for looping.` },
    });
    return res.arrayBuffer();
  } catch (err) {
    if (!['plan', 'key', 'refused'].includes(err.kind)) throw err;
    const res = await call(key, '/v1/sound-generation?output_format=mp3_44100_128', {
      body: { model_id: 'eleven_text_to_sound_v2', duration_seconds: 30, loop: true, prompt_influence: 0.5, text: SCORE },
    });
    return res.arrayBuffer();
  }
}

/* ---------- sound effects ---------- */

export const EFFECTS = {
  roar: ['Big friendly cartoon dragon roar, deep rumbling growl rising into a playful roar, large stone hall echo, no music', 2.5],
  whoosh: ['Dragon fire breath whoosh, soft ignition then a steady rushing flame that fades out, no voice, no music', 2.5],
};
export async function effect(key, name) {
  const [text, seconds] = EFFECTS[name];
  const res = await call(key, '/v1/sound-generation?output_format=mp3_44100_128', {
    body: { model_id: 'eleven_text_to_sound_v2', text, duration_seconds: seconds, prompt_influence: 0.4 },
  });
  return res.arrayBuffer();
}

/* ---------- storage ---------- */

class Store {
  open() {
    this.db ??= new Promise((resolve, reject) => {
      const r = indexedDB.open('spellbound-dash-voice', 2);
      r.onupgradeneeded = () => {
        // Version 1 held English recordings, which nothing can play any more.
        if (r.result.objectStoreNames.contains('clips')) r.result.deleteObjectStore('clips');
        r.result.createObjectStore('clips');
      };
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
      r.onblocked = () => reject(new Error('another tab holds the old database'));
    });
    return this.db;
  }
  async run(mode, fn) {
    const db = await this.open();
    return new Promise((resolve, reject) => {
      const q = fn(db.transaction('clips', mode).objectStore('clips'));
      q.onsuccess = () => resolve(q.result);
      q.onerror = () => reject(q.error);
    });
  }
  // Storage can be missing in a private window. The game then simply asks again next time.
  get(id) { return this.run('readonly', (s) => s.get(id)).catch(() => undefined); }
  put(id, value) { return this.run('readwrite', (s) => s.put(value, id)).catch(() => undefined); }
  forget(prefix) { return this.run('readwrite', (s) => s.delete(IDBKeyRange.bound(prefix, `${prefix}\uffff`))).catch(() => undefined); }
}
export const store = new Store();

// Plays the game by itself, for checking changes without a camera. In the browser console:
//   const t = await import('/tests/autoplay.js'); t.play({ delay: 0.5 })
import { plain } from '../js/lines.js';

const { game, voice, audio } = globalThis.spellbound;

// Runs a whole game as fast as the computer can. The autopilot does what the cue says,
// `delay` seconds after it appears, like a child who has to hear and understand it first.
export function play({ count = 1, pace = 'gentle', relaxed = false, spells = true, shields = true, flaps = true, delay = 0.5, dt = 1 / 60, energy = 1, obey = 1, limit = 420 } = {}) {
  const real = { speak: voice.speak, clock: voice.clock, names: voice.names, fx: audio.fx, ctx: audio.ctx };
  let moves = 0;
  const log = [], cues = [], hits = [], seen = new Map();
  let until = 0, t = 0;
  voice.stop();
  voice.names = ['Budi', 'Ayah'].slice(0, count);
  voice.clock = () => t;
  voice.lastAt.clear();
  voice.speak = (text, level) => {
    if (voice.speaking) log.push(`${t.toFixed(1)}   (cut off)`);
    voice.speaking = level;
    until = t + voice.seconds(text);
    log.push(`${t.toFixed(1)} ${plain(text)}`);
  };
  audio.ctx = null; // no sound effects piling up
  const bump = game.bump;
  game.bump = function (p, o) { hits.push(`${t.toFixed(1)} ${o ? `${o.name} ${o.lanes}` : `fire ${this.attack?.lanes}`} in ${p.lane}`); bump.call(this, p, o); };
  const move = game.events.cue;
  game.setup({ count, pace, relaxed });
  game.begin();
  try {
    while (game.mode !== 'over' && t < limit) {
      t += dt;
      if (voice.speaking && t >= until) voice.speaking = 0;
      const told = game.told;
      for (const p of game.players) {
        p.energy = typeof energy === 'function' ? energy(t) : energy;
        if (!game.flight) p.flap = 0;
        const next = game.nextMove(p), was = seen.get(p.i);
        if (!next) { seen.delete(p.i); continue; }
        if (was?.key !== next.key || was.move !== next.move || was.lane !== p.lane) {
          moves++;
          seen.set(p.i, { ...next, lane: p.lane, at: t, obey: Math.random() < obey, done: false });
        }
        const cue = seen.get(p.i);
        if (cue.done || !cue.obey || t - cue.at < delay) continue;
        cue.done = true;
        if (cue.move === 0) game.jump(p.i); else if (cue.move === 2) { if (spells) game.cast(p.i); } else if (cue.move === 3) game.duck(p.i); else if (cue.move === 4) { if (shields) game.shield(p.i); } else if (cue.move === 5) p.flap = flaps ? 1 : 0; else game.nudge(p.i, cue.move > 0 ? -1 : 1);
      }
      game.update(dt);
      if (game.told && game.told !== told) {
        const o = game.told.key;
        if (o?.spec) cues.push((o.d - o.spec.len / 2 - game.dist) / game.speed);
      }
    }
  } finally {
    Object.assign(voice, { speak: real.speak, clock: real.clock, names: real.names, speaking: 0 });
    audio.ctx = real.ctx;
    game.bump = bump;
    game.events.cue = move;
  }
  cues.sort((a, b) => a - b);
  return { seconds: Math.round(t), ...game.summary(), hits, hearts: game.hearts, spoken: log.length, moves, cues: cues.length, cueLead: cues.length ? { shortest: +cues[0].toFixed(2), middle: +cues[cues.length >> 1].toFixed(2), longest: +cues.at(-1).toFixed(2) } : null, log };
}

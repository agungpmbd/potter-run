// Works on raw sample arrays, so it can be tested without a browser.

const FRAME = 0.02; // seconds

function envelope(channels, rate, frame = FRAME) {
  const size = Math.round(rate * frame), n = Math.floor(channels[0].length / size), out = new Float32Array(n);
  for (let f = 0; f < n; f++) {
    let sum = 0;
    for (const c of channels) for (let i = f * size; i < (f + 1) * size; i++) sum += c[i] * c[i];
    out[f] = Math.sqrt(sum / (size * channels.length));
  }
  return out;
}

const peakOf = (channels) => {
  let p = 0;
  for (const c of channels) for (let i = 0; i < c.length; i++) { const v = Math.abs(c[i]); if (v > p) p = v; }
  return p;
};

// Finds where the sound really starts and ends, and the gain that brings every recording
// to the same loudness. Recordings often begin with a short silence, which would be heard
// as a late cue.
export function trimAndLevel(channels, rate, target = 0.16) {
  const env = envelope(channels, rate), peak = peakOf(channels), total = channels[0].length / rate;
  const loud = env.reduce((a, b) => Math.max(a, b), 0);
  if (loud < 1e-4) return { start: 0, end: total, gain: 1, silent: true };
  const floor = loud * 0.04;
  let a = env.findIndex((v) => v > floor), b = env.length - 1;
  while (b > a && env[b] <= floor) b--;
  let sum = 0, n = 0;
  for (let i = a; i <= b; i++) if (env[i] > loud * 0.12) { sum += env[i] ** 2; n++; }
  const gain = Math.min(target / Math.sqrt(sum / Math.max(1, n)), 0.97 / peak);
  return { start: Math.max(0, a * FRAME - 0.015), end: Math.min(total, (b + 1) * FRAME + 0.12), gain, silent: false };
}

// Turns a piece of music into a seamless loop: cuts silence and any fade-out, looks near the
// end for the moment whose rhythm matches the opening best, and blends the two there.
export function makeLoop(channels, rate, { fade = 2, search = 8 } = {}) {
  const env = envelope(channels, rate), sorted = [...env].sort((x, y) => x - y), typical = sorted[Math.floor(sorted.length / 2)];
  let a = env.findIndex((v) => v > typical * 0.25), b = env.length - 1;
  if (a < 0) a = 0;
  // Average over a second, so one quiet beat is not mistaken for the ending
  const around = (i) => { let s = 0, n = 0; for (let k = Math.max(0, i - 50); k <= i; k++) { s += env[k]; n++; } return s / n; };
  while (b > a + 100 && around(b) < typical * 0.6) b--;
  const F = Math.round(fade / FRAME), S = Math.min(Math.round(search / FRAME), Math.floor((b - a) / 3));
  if (b - a < F * 3) return { channels: channels.map((c) => c.slice()), seconds: channels[0].length / rate };

  // Loudness changes (note starts) carry the rhythm
  const beat = (i) => Math.max(0, env[i] - env[i - 1]);
  let best = b - F, bestScore = -Infinity;
  for (let end = b - F; end > b - F - S; end--) {
    let xy = 0, xx = 0, yy = 0;
    for (let k = 1; k < F; k++) { const x = beat(a + k), y = beat(end + k); xy += x * y; xx += x * x; yy += y * y; }
    const score = xy / Math.sqrt(xx * yy + 1e-12);
    if (score > bestScore + 1e-6) { bestScore = score; best = end; }
  }
  const size = Math.round(rate * FRAME), from = a * size, to = best * size, len = to - from, n = F * size;
  return {
    seconds: len / rate, match: bestScore,
    channels: channels.map((c) => {
      const out = c.slice(from, to);
      for (let i = 0; i < n; i++) {
        const k = i / n;
        // What followed the loop point fades out while the opening fades in.
        out[i] = c[from + i] * Math.sin((k * Math.PI) / 2) + (c[to + i] ?? 0) * Math.cos((k * Math.PI) / 2);
      }
      return out;
    }),
  };
}

import test from 'node:test';
import assert from 'node:assert/strict';
import { LINES, NAMELESS, buildPack, cleanName, personal, plain } from '../js/lines.js';
import { makeLoop, trimAndLevel } from '../js/samples.js';

const RATE = 8000;
const tone = (seconds, level, from = 0, to = seconds) => Float32Array.from({ length: seconds * RATE }, (_, i) => {
  const t = i / RATE;
  return t >= from && t < to ? Math.sin(t * 440 * Math.PI * 2) * level : 0;
});

test('silence before a spoken line is skipped, so a cue is heard at once', () => {
  const r = trimAndLevel([tone(3, 0.3, 0.4, 2)], RATE);
  assert.ok(r.start > 0.35 && r.start < 0.41, `start ${r.start}`);
  assert.ok(r.end > 2 && r.end < 2.2, `end ${r.end}`);
});

test('quiet and loud recordings come out equally loud, without clipping', () => {
  const quiet = trimAndLevel([tone(1, 0.05)], RATE), loud = trimAndLevel([tone(1, 0.6)], RATE);
  assert.ok(Math.abs(quiet.gain * 0.05 - loud.gain * 0.6) < 0.005);
  assert.ok(trimAndLevel([tone(1, 0.9)], RATE, 0.9).gain * 0.9 <= 0.971);
  assert.equal(trimAndLevel([new Float32Array(RATE)], RATE).silent, true);
});

test('a loop is cut on the beat, without the fade-out, and joins without a click', () => {
  // 120 beats a minute with an accent every bar of two seconds, and a fade over the last three seconds
  const seconds = 32.7;
  const music = Float32Array.from({ length: Math.round(seconds * RATE) }, (_, i) => {
    const t = i / RATE, beat = t % 0.5, accent = t % 2 < 0.5 ? 1 : 0.45, fade = Math.min(1, Math.max(0, (seconds - t) / 3));
    return Math.sin(t * 440 * Math.PI * 2) * (0.08 + 0.5 * accent * Math.exp(-beat * 9)) * fade;
  });
  const { channels: [out], seconds: len, match } = makeLoop([music], RATE);
  const off = Math.abs(len / 2 - Math.round(len / 2)) * 2;
  assert.ok(off < 0.045, `length ${len} is not a whole number of bars`);
  assert.ok(len > 20 && len < 30, `length ${len}`);
  assert.ok(match > 0.9, `match ${match}`);
  assert.ok(Math.abs(out[0] - out.at(-1)) < 0.35);
});

test('the pack stays small: about thirty general lines, four with the name and four without', () => {
  const lines = new Set(Object.values(LINES).flatMap((k) => k.lines));
  assert.equal([...lines].filter(personal).length, 4);
  assert.ok([...lines].filter((l) => !personal(l)).length <= 32);
  assert.deepEqual(Object.keys(NAMELESS).sort(), [...lines].filter(personal).sort());
  assert.ok(Object.values(NAMELESS).every((l) => !personal(l)));
  assert.equal(buildPack(['Budi']).length, lines.size);
  assert.ok(buildPack(['Budi']).every((l) => !l.includes('{')));
});

test('acting directions are never shown, and a name cannot add any', () => {
  assert.equal(plain('[laughs] Haha, ups! [happy] Ayo!'), 'Haha, ups! Ayo!');
  for (const { lines } of Object.values(LINES)) for (const l of lines) assert.ok(!/[[\]]/.test(plain(l)));
  assert.equal(cleanName('  Kay[shouting]san  '), 'Kayshoutingsan');
});

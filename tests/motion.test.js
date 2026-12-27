import test from 'node:test';
import assert from 'node:assert/strict';
import { MotionReader, PlayerMatcher, measure } from '../js/motion.js';

const FPS = 30, ASPECT = 16 / 9;
let seed = 1;
const noise = (a) => ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5) * 2 * a;

// A small stick child. x: 0..1 across the mirrored picture, size: torso length.
function child({ x = 0.5, lift = 0, kneeL = 0, kneeR = 0, size = 0.16, legs = 1, jitter = 0.0025, arms = 0, bob = 0, handL = 0, handR = 0, forward = 0, cross = 0, squat = 0, bow = 0, wave = 0 }) {
  const lm = Array.from({ length: 33 }, () => ({ x: 1 - x, y: 0.5, visibility: 1 }));
  const floor = 0.9 - lift * size, d = bob - squat, top = d - bow;
  const set = (i, dx, up, v = 1) => { lm[i] = { x: 1 - x + (dx * size) / ASPECT + noise(jitter), y: floor - up * size + noise(jitter), visibility: v }; };
  const b = d;
  set(0, 0, 3.0 + top); set(11, 0.35, 2.5 + top); set(12, -0.35, 2.5 + top);
  // cross 0..1: the arms go from hanging down to an X in front of the chest
  const mix = (a, b_) => a + (b_ - a) * cross;
  set(13, mix(0.55, 0.45), mix(2.05, 1.85) + top); set(14, mix(-0.55, -0.45), mix(2.05, 1.85) + top);
  set(15, mix(0.6, -0.2) + wave, mix(1.6 + arms + handL, 2.15) + top); set(16, mix(-0.6, 0.2), mix(1.6 - arms + handR, 2.15) + top);
  lm[16].z = (-forward * size) / ASPECT;
  set(23, 0.2, 1.5 + b); set(24, -0.2, 1.5 + b);
  set(25, 0.2, 0.8 + kneeL * 0.5, legs); set(26, -0.2, 0.8 + kneeR * 0.5, legs);
  set(27, 0.2, kneeL * 0.6, legs); set(28, -0.2, kneeR * 0.6, legs);
  return lm;
}

function play(seconds, poseAt, reader = new MotionReader({ jump: 1, step: 1, run: 1 })) {
  let jumps = 0, spells = 0, ducks = 0, shields = 0, low = 0;
  const lanes = [], energy = [], flap = [];
  const t0 = reader.t ?? 0;
  for (let i = 0; i < seconds * FPS; i++) {
    const t = i / FPS;
    const r = reader.update(measure(child(poseAt(t)), ASPECT), t0 + t + 1 / FPS);
    if (r.jump) jumps++;
    if (r.spell) spells++;
    if (r.duck) ducks++;
    if (r.shield) shields++;
    if (reader.ducking) low += 1 / FPS;
    flap.push(reader.flapEnergy);
    if (r.laneChanged) lanes.push(reader.lane);
    energy.push(reader.energy);
  }
  return { reader, jumps, spells, ducks, shields, low, flying: flap.filter((e) => e > 0.3).length / FPS, lanes, running: energy.filter((e) => e > 0).length / FPS, energy: energy.slice(-FPS).reduce((a, b) => a + b) / FPS };
}

const running = (t, hz = 1.8) => {
  const s = Math.sin(t * hz * Math.PI * 2);
  return { kneeL: Math.max(0, s), kneeR: Math.max(0, -s), arms: s * 0.35, bob: Math.abs(s) * 0.13 };
};
const jumpArc = (t, start, height = 0.55, len = 0.42) => (t > start && t < start + len ? height * 4 * ((t - start) / len) * (1 - (t - start) / len) : 0);

test('standing still does nothing', () => {
  const r = play(6, () => ({}));
  assert.equal(r.jumps, 0);
  assert.deepEqual(r.lanes, []);
  assert.ok(r.energy < 0.15, `energy ${r.energy}`);
});

test('running on the spot gives speed and is not mistaken for jumping', () => {
  const r = play(8, (t) => running(t));
  assert.ok(r.energy > 0.8, `energy ${r.energy}`);
  assert.equal(r.jumps, 0);
});

test('running still counts when the legs are out of the picture', () => {
  const r = play(6, (t) => ({ ...running(t), legs: 0.1 }));
  assert.ok(r.energy > 0.4, `energy ${r.energy}`);
});

test('running starts within a second and stops within a second', () => {
  const started = play(4, (t) => (t < 1 ? {} : running(t - 1)));
  assert.ok(started.running > 1.9, `ran ${started.running} of 3 s`);
  assert.ok(play(3, () => ({}), started.reader).running < 1.7, 'keeps going after the child stopped');
  assert.equal(started.reader.energy, 0);
});

test('slow, small and fast steps all count, and the slider decides about tiny ones', () => {
  for (const hz of [0.9, 1.3, 2.6]) assert.ok(play(6, (t) => running(t, hz)).energy > 0.45, `${hz} Hz`);
  const tiny = (t) => { const s = Math.sin(t * 1.8 * Math.PI * 2); return { kneeL: Math.max(0, s) * 0.2, kneeR: Math.max(0, -s) * 0.2 }; };
  assert.equal(play(6, tiny, new MotionReader({ jump: 1, step: 1, run: 0.5, spell: 1 })).energy, 0);
  assert.ok(play(6, tiny, new MotionReader({ jump: 1, step: 1, run: 1.8, spell: 1 })).energy > 0.45);
});

test('tiny steps that only make the body bounce count too', () => {
  const bounce = (hz) => (t) => ({ bob: -0.1 * Math.abs(Math.sin(t * hz * Math.PI * 2)) });
  for (const hz of [1.2, 1.7, 2.2]) assert.ok(play(6, bounce(hz)).energy > 0.45, `${hz} Hz`);
  assert.equal(play(8, (t) => ({ bob: 0.04 * Math.sin(t * 2) })).running, 0, 'swaying');
});

test('waving, stepping sideways, crouching and single jumps do not count as running', () => {
  assert.equal(play(6, (t) => ({ arms: Math.sin(t * 12) * 0.8 })).running, 0, 'waving');
  const side = (from, to) => (t) => ({ x: 0.5 + 0.09 * Math.min(1, Math.max(0, (t - from) / 0.4)) * (t < to ? 1 : 0), kneeL: t > from && t < from + 0.2 ? 0.5 : 0, kneeR: t > from + 0.2 && t < from + 0.4 ? 0.5 : 0 });
  assert.equal(play(5, side(2, 9)).running, 0, 'side step');
  assert.equal(play(6, (t) => ({ bob: -0.3 * Math.max(0, Math.sin(t * 1.5)) })).running, 0, 'crouching');
  assert.equal(play(6, (t) => ({ lift: jumpArc(t, 2) + jumpArc(t, 4) })).running, 0, 'jumping');
});

const lift = (t, start, high, up = 0.18, hold = 0.35) => high * Math.min(1, Math.max(0, (t - start) / up)) * (t < start + hold ? 1 : Math.max(0, 1 - (t - start - hold) / 0.2));

test('raising or throwing one arm casts one spell, also while running', () => {
  for (const hand of ['handL', 'handR']) {
    assert.equal(play(5, (t) => ({ [hand]: lift(t, 2, 1.6) })).spells, 1, `${hand} raised`);
    assert.equal(play(6, (t) => ({ ...running(t), arms: 0, [hand]: lift(t, 2, 1.6) + lift(t, 4, 1.6) })).spells, 2, `${hand} while running`);
  }
  assert.equal(play(5, (t) => ({ handR: lift(t, 2, 0.95, 0.15), forward: lift(t, 2, 0.9, 0.15) })).spells, 1, 'thrown forward');
  assert.equal(play(6, (t) => ({ handR: t > 2 ? 1.6 : 0 })).spells, 1, 'an arm kept up casts once');
});

test('running, jumping, both hands up and a slow stretch forward do not cast', () => {
  assert.equal(play(10, (t) => running(t)).spells, 0, 'running');
  assert.equal(play(10, (t) => ({ ...running(t, 2.4), arms: Math.sin(t * 2.4 * Math.PI * 2) * 0.6 })).spells, 0, 'pumping arms');
  assert.equal(play(6, (t) => ({ lift: jumpArc(t, 2), handL: lift(t, 2, 1.5), handR: lift(t, 2.05, 1.5) })).spells, 0, 'arms fly up in a jump');
  assert.equal(play(6, (t) => ({ lift: jumpArc(t, 2), handR: lift(t, 1.95, 1.5, 0.25, 0.1) })).spells, 0, 'one arm in a jump');
  assert.equal(play(6, (t) => ({ handL: lift(t, 2, 1.6, 0.2, 2), handR: lift(t, 2.08, 1.6, 0.2, 2) })).spells, 0, 'both hands');
  assert.equal(play(6, (t) => ({ handR: lift(t, 2, 0.95, 1.5, 2), forward: lift(t, 2, 0.9, 1.5, 2) })).spells, 0, 'slow stretch');
});

test('each jump counts once, standing or running', () => {
  assert.equal(play(6, (t) => ({ lift: jumpArc(t, 1.5) + jumpArc(t, 3) + jumpArc(t, 4.5) })).jumps, 3);
  const mixed = play(7, (t) => {
    const lift = jumpArc(t, 2) + jumpArc(t, 4.2);
    return { ...(lift ? {} : running(t)), lift };
  });
  assert.equal(mixed.jumps, 2);
});

test('a small hop is enough at high sensitivity only', () => {
  const hop = (t) => ({ lift: jumpArc(t, 2, 0.2, 0.32) });
  assert.equal(play(4, hop, new MotionReader({ jump: 0.6, step: 1, run: 1 })).jumps, 0);
  assert.equal(play(4, hop, new MotionReader({ jump: 1.6, step: 1, run: 1 })).jumps, 1);
});

test('stepping sideways picks the lane on the same side, for any distance from the camera', () => {
  for (const size of [0.09, 0.16, 0.24]) {
    const step = (size / ASPECT) * 1.0;
    const r = play(8, (t) => ({ size, x: 0.5 + (t > 2 && t < 4 ? step : t > 5 && t < 7 ? -step : 0) }));
    assert.deepEqual(r.lanes, [2, 1, 0, 1], `size ${size}`);
    assert.equal(r.jumps, 0);
  }
});

test('both hands up is noticed, arms straight out or one hand is not', () => {
  const pose = (l, r) => () => { const lm = child({}); lm[15].y = 0.9 - l * 0.16; lm[16].y = 0.9 - r * 0.16; return lm; };
  const hold = (lm, seconds) => { const m = new MotionReader({ jump: 1, step: 1, run: 1 }); for (let i = 0; i < seconds * FPS; i++) m.update(measure(lm(), ASPECT), i / FPS); return m.handsUp; };
  assert.ok(hold(pose(3.2, 3.3), 1) > 0.7);
  assert.ok(hold(pose(2.55, 2.55), 2) < 0.1, 'straight out');
  assert.ok(hold(pose(3.3, 1.6), 2) < 0.1, 'one hand');
});

test('running with swinging arms does not count as hands up', () => {
  assert.ok(play(6, (t) => running(t)).reader.handsUp < 0.2);
});

test('walking towards the camera is neither a jump nor a lane change', () => {
  const r = play(6, (t) => ({ size: 0.12 + t * 0.015 }));
  assert.equal(r.jumps, 0);
  assert.deepEqual(r.lanes, []);
});

test('two players keep their own wizard when detections swap order', () => {
  const m = new PlayerMatcher(2);
  const at = (x) => measure(child({ x }), ASPECT);
  const first = m.match([at(0.7), at(0.3)], 0);
  assert.ok(first[0].x < first[1].x);
  const next = m.match([at(0.32), at(0.69)], 0.03);
  assert.ok(next[0].x < next[1].x);
  const alone = m.match([at(0.68)], 0.06);
  assert.equal(alone[0], null);
  assert.ok(alone[1]);
});

test('a parent walking behind does not take over a one-player game', () => {
  const m = new PlayerMatcher(1);
  m.match([measure(child({ x: 0.5, size: 0.16 }), ASPECT)], 0);
  const child_ = measure(child({ x: 0.51, size: 0.16 }), ASPECT), parent = measure(child({ x: 0.75, size: 0.24 }), ASPECT);
  assert.equal(m.match([parent, child_], 0.03)[0], child_);
});

/* ---------- ducking, crossed arms, flapping ---------- */

const dip = (t, start, deep, hold = 0.6) => deep * Math.min(1, Math.max(0, (t - start) / 0.22)) * (t < start + hold ? 1 : Math.max(0, 1 - (t - start - hold) / 0.22));

test('a crouch or a bow counts as one duck and never as a jump, standing or running', () => {
  for (const [how, pose] of [['squat', (t) => ({ squat: dip(t, 2, 0.7) })], ['bow', (t) => ({ bow: dip(t, 2, 0.6) })], ['both', (t) => ({ squat: dip(t, 2, 0.35), bow: dip(t, 2, 0.3) })]]) {
    const r = play(5, pose);
    assert.deepEqual([r.ducks, r.jumps, r.spells, r.lanes.length], [1, 0, 0, 0], how);
    assert.ok(r.low > 0.4 && r.low < 1.1, `${how} low for ${r.low}`);
  }
  const r = play(9, (t) => ({ ...(dip(t, 3, 1) || dip(t, 6, 1) ? {} : running(t)), squat: dip(t, 3, 0.7) + dip(t, 6, 0.7) }));
  assert.deepEqual([r.ducks, r.jumps], [2, 0], 'while running');
  assert.ok(r.running > 7, `the run goes on: ${r.running}`);
});

test('ducking is seen quickly and works at any distance and without legs in the picture', () => {
  for (const size of [0.09, 0.16, 0.24]) assert.equal(play(4, (t) => ({ size, squat: dip(t, 2, 0.6) })).ducks, 1, `size ${size}`);
  assert.equal(play(4, (t) => ({ legs: 0.1, squat: dip(t, 2, 0.6) })).ducks, 1);
  const m = new MotionReader({ jump: 1, step: 1, run: 1 });
  play(2, () => ({}), m);
  let frames = 0;
  while (!m.ducking && frames < 30) { frames++; m.update(measure(child({ squat: dip(frames / FPS, 0, 0.7) }), ASPECT), m.t + 1 / FPS); }
  assert.ok(frames / FPS < 0.3, `${frames} pictures`);
});

test('running, jumping, side steps, spells and walking about are no ducks', () => {
  assert.equal(play(10, (t) => running(t, 2.4)).ducks, 0, 'running');
  assert.equal(play(8, (t) => ({ lift: jumpArc(t, 2) + jumpArc(t, 4), squat: 0.2 * (t > 1.7 && t < 2 || t > 2.42 && t < 2.8 ? 1 : 0) })).ducks, 0, 'jumping with bent knees');
  assert.equal(play(6, (t) => ({ x: 0.5 + (t > 2 && t < 4 ? 0.09 : 0) })).ducks, 0, 'side step');
  assert.equal(play(6, (t) => ({ handR: lift(t, 2, 1.6) })).ducks, 0, 'spell');
  assert.equal(play(6, (t) => ({ size: 0.21 - t * 0.012 })).ducks, 0, 'walking backwards');
});

test('the duck slider decides about small dips', () => {
  const small = (t) => ({ squat: dip(t, 2, 0.24) });
  assert.equal(play(4, small, new MotionReader({ jump: 1, step: 1, run: 1, duck: 1 })).ducks, 0);
  assert.equal(play(4, small, new MotionReader({ jump: 1, step: 1, run: 1, duck: 1.8 })).ducks, 1);
});

test('crossed arms give one shield, standing or running, and no spell', () => {
  const r = play(5, (t) => ({ cross: dip(t, 2, 1, 1.2) }));
  assert.deepEqual([r.shields, r.spells, r.ducks, r.jumps], [1, 0, 0, 0]);
  const two = play(9, (t) => ({ ...running(t), cross: dip(t, 2, 1, 0.8) + dip(t, 5, 1, 0.8) }));
  assert.deepEqual([two.shields, two.spells, two.ducks], [2, 0, 0], 'while running');
  assert.ok(two.running > 7, 'the run goes on');
  assert.equal(play(6, (t) => ({ cross: t > 2 ? 1 : 0 })).shields, 1, 'arms that stay crossed count once');
});

test('running, spells, flapping, clapping and one hand on the chest are no shield', () => {
  assert.equal(play(10, (t) => ({ ...running(t, 2.4), arms: Math.sin(t * 15) * 0.6 })).shields, 0, 'running');
  for (const hand of ['handL', 'handR']) assert.equal(play(5, (t) => ({ [hand]: lift(t, 2, 1.6) })).shields, 0, hand);
  assert.equal(play(6, (t) => ({ handL: 0.8 + 0.8 * Math.sin(t * 7), handR: 0.8 + 0.8 * Math.sin(t * 7) })).shields, 0, 'flapping');
  assert.equal(play(6, (t) => ({ cross: 0.6 + 0.15 * Math.sin(t * 12) })).shields, 0, 'clapping');
  assert.equal(play(5, (t) => ({ cross: t > 2 && t < 2.1 ? 1 : 0 })).shields, 0, 'one short glitch');
});

test('flapping both arms and waving a raised hand keep the broom up', () => {
  const flap = (hz, big = 0.8) => (t) => ({ handL: 0.7 + big * Math.sin(t * hz * Math.PI * 2), handR: 0.7 + big * Math.sin(t * hz * Math.PI * 2) });
  for (const hz of [0.7, 1.2, 2]) assert.ok(play(6, flap(hz)).flying > 4, `${hz} Hz`);
  assert.ok(play(6, flap(1.2, 0.3)).flying > 4, 'small flaps');
  assert.equal(play(6, flap(1.2)).spells, 0, 'flapping casts nothing');
  assert.ok(play(6, (t) => ({ handL: 1.4, wave: 0.25 * Math.sin(t * 9) })).flying > 4, 'waving');
  const r = play(4, flap(1.2));
  assert.ok(play(2, () => ({}), r.reader).flying < 1.4, 'stops soon after the arms rest');
});

test('standing, running and one spell are not flapping', () => {
  assert.equal(play(6, () => ({})).flying, 0);
  assert.equal(play(8, (t) => running(t)).flying, 0);
  assert.equal(play(5, (t) => ({ handR: lift(t, 2, 1.6) })).flying, 0);
});

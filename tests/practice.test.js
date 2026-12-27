import test from 'node:test';
import assert from 'node:assert/strict';
import { MOVES, Practice } from '../js/practice.js';

const wait = (p, seconds, how) => { let n = 0; for (let t = 0; t < seconds; t += 0.1) if (p.tick(0.1, how)) n++; return n; };
function show(p, i, move) {
  if (move === 'run') { let r = ''; for (let k = 0; k < 20 && r !== 'all' && r !== 'one'; k++) r = p.running(i, 0.1); return r; }
  if (move === 'step') p.saw(i, 'step', 2);
  return p.saw(i, move, 0);
}

test('six movements in order, and only then do raised hands count', () => {
  const p = new Practice();
  MOVES.forEach((move, k) => {
    assert.equal(p.move, move);
    assert.equal(p.armed, false);
    assert.equal(show(p, 0, move), 'all');
    assert.equal(p.count, k + 1);
    assert.equal(wait(p, 1.3), 1);
  });
  assert.equal(p.armed, true);
  assert.equal(p.count, 6);
});

test('a movement out of turn ticks nothing', () => {
  const p = new Practice();
  for (const m of MOVES.slice(1)) assert.equal(p.saw(0, m, 0), '');
  assert.equal(p.count, 0);
});

test('stepping needs both sides, in any order', () => {
  for (const [a, b] of [[0, 2], [2, 0]]) {
    const p = new Practice();
    p.at = MOVES.indexOf('step');
    assert.equal(p.saw(0, 'step', a), 'side');
    assert.equal(p.saw(0, 'step', a), 'side');
    assert.equal(p.saw(0, 'step', b), 'all');
  }
});

test('nobody gets stuck: after a while the next one comes, and a missed one can be made up for', () => {
  const p = new Practice();
  assert.equal(wait(p, 14.5), 0);
  assert.equal(wait(p, 1), 1);
  assert.equal(p.missed('run'), true);
  wait(p, 80);
  assert.equal(p.armed, true);
  assert.equal(p.count, 0);
  assert.equal(p.saw(0, 'jump'), 'all');
  assert.equal(p.count, 1);
  assert.equal(p.saw(0, 'jump'), '');
});

test('the clock stands still while a player is out of the picture', () => {
  assert.equal(wait(new Practice(), 60, { present: false }), 0);
});

test('the praise is heard before the next movement, but never holds things up for long', () => {
  const p = new Practice();
  show(p, 0, 'run');
  assert.equal(wait(p, 3, { speaking: true }), 0);
  assert.equal(wait(p, 2, { speaking: true }), 1);
});

test('two players both have to show it', () => {
  const p = new Practice(2);
  assert.equal(show(p, 1, 'run'), 'one');
  assert.equal(p.done('run'), false);
  assert.equal(show(p, 0, 'run'), 'all');
});

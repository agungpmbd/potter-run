// Turns body landmarks into running, jumping, ducking, lane changes, spells, crossed arms and flapping. No camera or browser
// code here, so tests can feed it made-up movements.
//
// All distances are measured in torso lengths (shoulder to hip), which makes the
// thresholds the same for a small child, a tall parent, near the camera or far away.

export const J = { nose: 0, lShoulder: 11, rShoulder: 12, lElbow: 13, rElbow: 14, lWrist: 15, rWrist: 16, lHip: 23, rHip: 24, lKnee: 25, rKnee: 26, lAnkle: 27, rAnkle: 28 };

const smooth = (dt, tau) => 1 - Math.exp(-dt / tau);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const seen = (p, min = 0.5) => (p.visibility ?? 1) >= min;

// Landmarks -> the few numbers we need. x is mirrored, so moving to your own right
// moves right on screen. x is scaled by the aspect ratio so x and y share a unit.
export function measure(lm, aspect) {
  const at = (i) => ({ x: (1 - lm[i].x) * aspect, y: lm[i].y, v: lm[i].visibility ?? 1 });
  const ls = at(J.lShoulder), rs = at(J.rShoulder), lh = at(J.lHip), rh = at(J.rHip);
  const sx = (ls.x + rs.x) / 2, sy = (ls.y + rs.y) / 2, hx = (lh.x + rh.x) / 2, hy = (lh.y + rh.y) / 2;
  const width = Math.hypot(ls.x - rs.x, ls.y - rs.y);
  const hips = Math.min(lh.v, rh.v) > 0.4;
  const torso = hips ? Math.hypot(sx - hx, sy - hy) : width * 1.35;
  // up: how far the wrist is above its shoulder. reach: how far away from it in any direction,
  // also towards the camera (z has the same unit as x).
  const arm = (shoulder, wrist) => {
    const a = lm[shoulder], b = lm[wrist], size = Math.max(torso, 0.02);
    return { seen: seen(a, 0.4) && seen(b, 0.4), up: (a.y - b.y) / size, reach: Math.hypot((a.x - b.x) * aspect, a.y - b.y, ((a.z ?? 0) - (b.z ?? 0)) * aspect) / size };
  };
  // Across the chest: along is 0 at the breastbone and grows towards the player's right shoulder.
  const size = Math.max(torso, 0.02), ux = (rs.x - ls.x) / Math.max(width, 0.001), uy = (rs.y - ls.y) / Math.max(width, 0.001);
  const chest = (i) => { const p = at(i); return { along: ((p.x - sx) * ux + (p.y - sy) * uy) / size, down: (p.y - sy) / size }; };
  const lw = chest(J.lWrist), rw = chest(J.rWrist);
  const before = [lw, rw].every((w) => w.down > -0.3 && w.down < 0.85 && Math.abs(w.along) < 0.9) && Math.abs(lw.down - rw.down) < 0.6;
  const wristsSeen = seen(lm[J.lWrist], 0.3) && seen(lm[J.rWrist], 0.3);
  return {
    torso: size,
    x: hips ? sx * 0.5 + hx * 0.5 : sx,
    y: hips ? (sy + hy) / 2 : sy,
    shoulderY: sy,
    top: Math.min(at(J.nose).y, sy), bottom: Math.max(at(J.lAnkle).y, at(J.rAnkle).y),
    trunkSeen: seen(lm[J.lShoulder]) && seen(lm[J.rShoulder]),
    hipsSeen: hips,
    kneesSeen: seen(lm[J.lKnee]) && seen(lm[J.rKnee]),
    anklesSeen: seen(lm[J.lAnkle], 0.55) && seen(lm[J.rAnkle], 0.55),
    kneeDiff: lm[J.lKnee].y - lm[J.rKnee].y,
    ankleDiff: lm[J.lAnkle].y - lm[J.rAnkle].y,
    lAnkleY: lm[J.lAnkle].y, rAnkleY: lm[J.rAnkle].y,
    arms: [arm(J.lShoulder, J.lWrist), arm(J.rShoulder, J.rWrist)],
    // How far the wrists have passed each other in front of the chest. Below 0 they have not.
    // Forearms that form an X count a little extra: one hand often hides the other.
    cross: wristsSeen && before ? lw.along - rw.along + (intersect(chest(J.lElbow), lw, chest(J.rElbow), rw) ? 0.12 : 0) : -1,
    // The hand to the side of its shoulder, for waving
    wave: [lw.along, rw.along],
    // Both wrists clearly above the shoulders. Arms held straight out do not count.
    handsUp: seen(lm[J.lWrist], 0.4) && seen(lm[J.rWrist], 0.4)
      && Math.max(lm[J.lWrist].y - lm[J.lShoulder].y, lm[J.rWrist].y - lm[J.rShoulder].y) < -torso * 0.25,
  };
}

// Do the lines a-b and c-d cross?
function intersect(a, b, c, d) {
  const turn = (p, q, r) => (q.along - p.along) * (r.down - p.down) - (q.down - p.down) * (r.along - p.along);
  return turn(a, b, c) * turn(a, b, d) < 0 && turn(c, d, a) * turn(c, d, b) < 0;
}

// Counts how often something swings to and fro, such as the left knee against the right one.
class Swing {
  // lopsided: the way up and the way down differ, so the middle is halfway between the extremes
  // and not the average.
  constructor(lopsided = false) { this.lopsided = lopsided; this.clear(); }
  clear() { this.middle = this.high = this.low = null; this.rest(); }
  rest() { this.side = 0; this.turns = []; this.size = 0; }

  // need: how far it has to swing to each side to count
  update(v, t, dt, need) {
    this.middle ??= v;
    const off = v - this.middle, side = off > need ? 1 : off < -need ? -1 : 0;
    if (this.lopsided) {
      const sink = ((this.high ?? v) - (this.low ?? v)) * smooth(dt, 1.4);
      this.high = Math.max(v, (this.high ?? v) - sink);
      this.low = Math.min(v, (this.low ?? v) + sink);
      this.middle = (this.high + this.low) / 2;
    } else this.middle += off * smooth(dt, 0.9);
    this.size = Math.max(Math.abs(off) / need, this.size * Math.exp(-dt / 0.45));
    if (this.turns.length && t - this.turns.at(-1) > 1.2) this.rest();
    if (!side || side === this.side) return;
    if (this.side) this.turns.push(t);
    if (this.turns.length > 6) this.turns.shift();
    this.side = side;
  }

  // Swings per second, or 0 without a rhythm. grace: extra seconds the rhythm may pause.
  rate(t, least, grace = 0) {
    const n = this.turns.length;
    if (n < least) return 0;
    const every = (this.turns.at(-1) - this.turns[0]) / (n - 1);
    return t - this.turns.at(-1) < clamp(every * 2.2, 0.5, 0.9) + grace ? 1 / Math.max(0.05, every) : 0;
  }
}

export class MotionReader {
  // sens: { jump, duck, step, run, spell, shield, flap }, each about 0.5 (big moves needed) to 1.8 (tiny moves count)
  constructor(sens, { stepSize = 0.55 } = {}) {
    this.sens = sens;
    this.stepSize = stepSize;
    this.reset();
  }

  reset() {
    this.scale = 0; this.center = null; this.x = null; this.y = null; this.baseY = null; this.velY = 0;
    this.groundL = null; this.groundR = null; this.armed = true; this.sinceJump = 9; this.airborne = false;
    this.lane = 1; this.t = null; this.handsUp = 0;
    this.offset = 0; this.rise = 0; this.riseLevel = 0;
    this.energy = 0; this.level = 0; this.cadence = 0; this.running = false; // steps per second
    this.swings = { knee: new Swing(), ankle: new Swing(), bob: new Swing(true) };
    this.hands = [0, 1].map(() => ({ up: null, reach: 0, quick: 0, held: 0, low: 0 }));
    this.sinceSpell = 9; this.spellLevel = 0; this.castHand = 0;
    this.standY = null; this.standShoulder = null; this.shoulderY = null; // his usual height
    this.ducking = false; this.lowFor = 0; this.sinceDuck = 9; this.duckLevel = 0;
    this.crossed = false; this.crossFor = 0; this.sinceCross = 9; this.crossLevel = 0; this.uncrossed = true;
    this.beats = { both: new Swing(), left: new Swing(), right: new Swing() };
    this.flapping = false; this.flapRate = 0; this.flapLevel = 0; this.flapEnergy = 0;
  }

  recenter(x = this.x) { this.center = x; this.lane = 1; }

  // t in seconds. Returns { jump, duck, laneChanged, spell, shield }.
  update(m, t) {
    const out = { jump: false, duck: false, laneChanged: false, spell: false, shield: false };
    if (this.t === null) {
      this.t = t; this.scale = m.torso; this.x = m.x; this.y = m.y; this.baseY = m.y;
      this.standY = m.y; this.shoulderY = this.standShoulder = m.shoulderY;
      this.center ??= m.x; this.groundL = m.lAnkleY; this.groundR = m.rAnkleY;
      return out;
    }
    const dt = clamp(t - this.t, 0.001, 0.25);
    this.t = t;
    this.sinceJump += dt;
    // Somebody who bends over looks shorter, but has not grown smaller
    if (!this.ducking) this.scale += (m.torso - this.scale) * smooth(dt, 0.9);
    const s = this.scale;

    /* steps left and right */
    this.x += (m.x - this.x) * smooth(dt, 0.045);
    this.offset = (this.x - this.center) / s;
    const enter = this.stepSize / this.sens.step, exit = enter * 0.6;
    let lane = this.lane;
    if (this.offset > enter) lane = 2;
    else if (this.offset < -enter) lane = 0;
    else if (Math.abs(this.offset) < exit) lane = 1;
    else if ((lane === 2 && this.offset < 0) || (lane === 0 && this.offset > 0)) lane = 1;
    if (lane !== this.lane) { this.lane = lane; out.laneChanged = true; }
    // Small children wander, so the middle slowly follows while they stand in it.
    if (lane === 1) this.center += (this.x - this.center) * smooth(dt, 9);

    /* jumping: the whole trunk rises quickly above its usual height */
    const y0 = this.y;
    this.y += (m.y - this.y) * smooth(dt, 0.025);
    this.velY += ((y0 - this.y) / dt / s - this.velY) * smooth(dt, 0.03);
    this.rise = (this.baseY - this.y) / s;
    let need = 0.25 / this.sens.jump;
    if (m.anklesSeen) {
      const feet = Math.min(this.groundL - m.lAnkleY, this.groundR - m.rAnkleY) / s;
      if (feet > 0.1) need *= 0.72; // both feet are off the floor
      else if (feet < 0.04) need *= 1.45; // one foot is down, so this is running
      const settle = (g, y) => g + (y - g) * smooth(dt, y > g ? 0.12 : 2.2);
      this.groundL = settle(this.groundL, m.lAnkleY);
      this.groundR = settle(this.groundR, m.rAnkleY);
    }
    out.duck = this.readDuck(m, dt);
    // Getting up again is quick too, but no jump
    if (this.armed && !this.ducking && this.sinceDuck > 0.35 && this.rise > need && this.velY > 0.55 && this.sinceJump > 0.45) {
      out.jump = true;
      this.armed = false;
      this.sinceJump = 0;
    }
    if (!this.armed && (this.rise < need * 0.45 || this.sinceJump > 1.3)) this.armed = true;
    this.airborne = !this.armed;
    this.riseLevel = clamp(this.rise / need, 0, 1);
    if (!this.ducking) this.baseY += (this.y - this.baseY) * smooth(dt, this.rise > need * 0.55 ? 2.4 : this.rise < 0 ? 0.45 : 0.8);

    this.readRunning(m, t, dt);
    out.shield = this.readCross(m, dt);
    out.spell = this.readSpell(m, dt);
    this.readFlap(m, t, dt);

    // One missed picture does not start the count again
    this.handsUp = m.handsUp ? Math.min(2, this.handsUp + dt) : Math.max(0, this.handsUp - dt * 3);
    return out;
  }

  // Running on the spot is a rhythm: the knees and feet take turns, and the trunk bobs along.
  // Waving, one side step or one jump has no such rhythm.
  readRunning(m, t, dt) {
    const { knee, ankle, bob } = this.swings, s = this.scale, easy = this.sens.run;
    if (m.kneesSeen) knee.update(m.kneeDiff / s, t, dt, 0.075 / easy);
    if (m.anklesSeen) ankle.update(m.ankleDiff / s, t, dt, 0.09 / easy);
    if (this.airborne || this.ducking) bob.clear();
    else bob.update(this.y / s, t, dt, 0.033 / easy);
    const grace = this.sinceJump < 1.3 || this.sinceDuck < 1.3 ? 0.7 : 0; // a jump or a crouch in between does not end the run
    this.cadence = Math.max(knee.rate(t, 2, grace), ankle.rate(t, 2, grace), bob.rate(t, 5, grace) / 2);
    this.running = this.cadence > 1.1;
    this.level = Math.max(m.kneesSeen ? knee.size : 0, m.anklesSeen ? ankle.size : 0, bob.size);
    const target = this.running ? clamp(0.5 + (this.cadence - 1.8) / 3.2, 0.5, 1) : 0;
    this.energy += (target - this.energy) * smooth(dt, target > this.energy ? 0.15 : 0.09);
    if (!target && this.energy < 0.06) this.energy = 0;
  }

  // A spell is one arm thrown forward or raised high while the other stays down. The arm must
  // have hung low before, so pumping arms, a jump, or raising both hands do not cast.
  readSpell(m, dt) {
    const easy = this.sens.spell ?? 1, high = 0.45 / easy;
    this.sinceSpell += dt;
    m.arms.forEach((a, i) => {
      const h = this.hands[i];
      if (!a.seen) { h.up = null; h.quick = h.held = h.low = 0; return; }
      const speed = h.up === null ? 0 : (Math.max(0, a.up - h.up) + Math.max(0, a.reach - h.reach) * 0.5) / dt;
      h.quick = Math.max(h.quick * Math.exp(-dt / 0.14), h.quick + (speed - h.quick) * smooth(dt, 0.05));
      h.up = a.up;
      h.reach = a.reach;
    });
    const calm = !this.airborne && !this.ducking && this.crossLevel < 0.7 && this.sinceCross > 0.6 && this.sinceJump > 0.5 && this.sinceSpell > 0.7;
    let cast = false, level = 0;
    this.hands.forEach((h, i) => {
      if (h.up === null) return;
      const other = this.hands[1 - i], alone = other.up === null || (other.up < -0.1 && other.quick < 2.4);
      const raised = h.up > high, thrown = h.up > -0.2 && h.reach > 0.78 && h.quick > 3 / easy;
      h.held = alone && (raised || thrown) ? h.held + dt : 0;
      if (alone) level = Math.max(level, clamp((h.up + 0.9) / (high + 0.9), 0, 1));
      if (calm && h.low > 0.12 && h.held > (raised ? 0.12 : 0.05)) { cast = true; h.low = 0; this.castHand = i; }
      if (h.up < -0.35) h.low += dt;
    });
    this.spellLevel = level;
    if (cast) this.sinceSpell = 0;
    return cast;
  }

  // Ducking: the trunk, or at least the shoulders, drop well below his usual height. That height
  // follows him slowly, so walking backwards is no crouch and neither is the bounce of running.
  readDuck(m, dt) {
    this.shoulderY += (m.shoulderY - this.shoulderY) * smooth(dt, 0.025);
    this.sinceDuck = this.ducking ? 0 : this.sinceDuck + dt;
    const s = this.scale, need = 0.3 / (this.sens.duck ?? 1);
    const drop = Math.max(this.y - this.standY, (this.shoulderY - this.standShoulder) * 0.75) / s;
    this.duckLevel = clamp(drop / need, 0, 1);
    const landing = this.airborne || this.sinceJump < 0.75; // knees bend after a jump
    this.lowFor = drop > need && !landing ? this.lowFor + dt : 0;
    const was = this.ducking;
    if (!was && this.lowFor > 0.06) this.ducking = true;
    if (was && drop < need * 0.55) this.ducking = false;
    if (!landing) {
      const k = smooth(dt, drop > need * 0.6 ? 5 : drop < 0 ? 0.4 : 0.8);
      this.standY += (this.y - this.standY) * k;
      this.standShoulder += (this.shoulderY - this.standShoulder) * k;
    }
    return this.ducking && !was;
  }

  // The mirror shield: both arms crossed in front of the chest. It has to last for a moment, and the arms
  // have to come apart before it counts again.
  readCross(m, dt) {
    const need = 0.14 / (this.sens.shield ?? 1);
    this.sinceCross += dt;
    this.crossLevel = clamp((m.cross + 0.7) / (need + 0.7), 0, 1);
    this.crossFor = m.cross > need ? Math.min(0.4, this.crossFor + dt) : Math.max(0, this.crossFor - dt * 1.5);
    if (this.crossFor === 0) { this.crossed = false; this.uncrossed = true; }
    if (this.crossFor < 0.16 || !this.uncrossed || this.sinceCross < 1) return false;
    this.crossed = true;
    this.uncrossed = false;
    this.sinceCross = 0;
    return true;
  }

  // Flapping: both arms go up and down together, or a raised hand waves from side to side.
  readFlap(m, t, dt) {
    const easy = this.sens.flap ?? 1, { both, left, right } = this.beats, [a, b] = m.arms;
    if (a.seen && b.seen) both.update((a.up + b.up) / 2, t, dt, 0.2 / easy);
    [left, right].forEach((hand, i) => {
      if (m.arms[i].seen && m.arms[i].up > -0.25) hand.update(m.wave[i], t, dt, 0.13 / easy); else hand.clear();
    });
    this.flapRate = Math.max(...Object.values(this.beats).map((s) => s.rate(t, 2))) / 2;
    this.flapping = this.flapRate > 0.35;
    this.flapLevel = Math.max(both.size, left.size, right.size);
    const target = this.flapping ? clamp(0.55 + (this.flapRate - 0.6) / 1.6, 0.55, 1) : 0;
    this.flapEnergy += (target - this.flapEnergy) * smooth(dt, target > this.flapEnergy ? 0.15 : 0.3);
    if (!target && this.flapEnergy < 0.05) this.flapEnergy = 0;
  }
}

// Keeps each player matched to the same body from frame to frame.
export class PlayerMatcher {
  constructor(count) { this.count = count; this.last = Array(count).fill(null); }

  // bodies: list of measure() results. Returns one body (or null) per player, left to right.
  match(bodies, t) {
    const usable = bodies.filter((b) => b.trunkSeen);
    const result = Array(this.count).fill(null);
    if (this.last.every((l) => !l || t - l.t > 2.5)) {
      // Fresh start: the biggest bodies are the players, ordered as they stand.
      const chosen = usable.sort((a, b) => b.torso - a.torso).slice(0, this.count).sort((a, b) => a.x - b.x);
      if (chosen.length === this.count) chosen.forEach((b, i) => { result[i] = b; });
      else if (chosen.length === 1) result[0] = chosen[0];
    } else {
      const pairs = [];
      this.last.forEach((l, i) => usable.forEach((b) => {
        pairs.push({ i, b, cost: l ? Math.abs(b.x - l.x) / l.torso + Math.abs(b.torso - l.torso) / l.torso : 6 });
      }));
      pairs.sort((a, b) => a.cost - b.cost);
      const used = new Set();
      for (const { i, b, cost } of pairs) {
        if (result[i] || used.has(b)) continue;
        const l = this.last[i];
        if (l && cost > 2.2 && t - l.t < 1.2) continue;
        result[i] = b;
        used.add(b);
      }
    }
    result.forEach((b, i) => { if (b) this.last[i] = { x: b.x, torso: b.torso, t }; });
    return result;
  }
}

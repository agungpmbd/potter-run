// The six movements to try out before a run, one after the other. Knows nothing about the camera
// or the screen, so tests can play through it.

export const MOVES = ['run', 'jump', 'duck', 'step', 'spell', 'shield'];
const RUN_FOR = 1.3; // seconds of running that count
const CHEER = 1; // a finished movement stays on show at least this long
const LONGEST_CHEER = 4.5;

export class Practice {
  // patience: seconds a player in the picture gets for one movement before the next one comes
  constructor(players = 1, patience = 15) {
    this.patience = patience;
    this.marks = Object.fromEntries(MOVES.map((m) => [m, Array(players).fill(false)]));
    this.ran = Array(players).fill(0);
    this.sides = Array.from({ length: players }, () => new Set());
    this.at = 0;
    this.t = 0; // seconds spent on this movement
    this.cheer = 0;
  }

  // 'hands' once all six had their turn. Raising both hands starts the run only then.
  get move() { return MOVES[this.at] ?? 'hands'; }
  get armed() { return this.move === 'hands'; }
  get count() { return MOVES.filter((m) => this.done(m)).length; }
  done(move) { return this.marks[move].every(Boolean); }
  missed(move) { return MOVES.indexOf(move) < this.at && !this.done(move); }
  // What was missed can still be made up for at the end
  wants(i, move) { return this.marks[move]?.[i] === false && (this.move === move || this.armed); }

  // Player i made this movement. side: 0 left, 2 right.
  // Returns '' when it is not this movement's turn, 'side' after the first of two sides, 'one'
  // when this player has it and somebody else has not, and 'all' when it is ticked off.
  saw(i, move, side) {
    if (!this.wants(i, move)) return '';
    if (move === 'step') {
      this.sides[i].add(side);
      if (this.sides[i].size < 2) return 'side';
    }
    this.marks[move][i] = true;
    return this.done(move) ? 'all' : 'one';
  }

  running(i, dt) {
    if (!this.wants(i, 'run')) return '';
    this.ran[i] += dt;
    return this.ran[i] > RUN_FOR ? this.saw(i, 'run') : '';
  }
  runLevel(i) { return Math.min(1, this.ran[i] / RUN_FOR); }

  // present: everybody is in the picture. speaking: the praise is still being said.
  // Returns true when the next movement has come up.
  tick(dt, { present = true, speaking = false } = {}) {
    if (this.armed) return false;
    if (this.done(this.move)) {
      this.cheer += dt;
      if (this.cheer < CHEER || (speaking && this.cheer < LONGEST_CHEER)) return false;
    } else {
      if (present) this.t += dt;
      if (this.t < this.patience) return false;
    }
    this.at++;
    this.t = this.cheer = 0;
    return true;
  }
}

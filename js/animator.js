// Turns a derived play into a timeline and computes what the court looks like at any moment.

import { dist, clamp, easeInOut, lerpPt, sampleAt } from './geometry.js';
import { COURT, guardOf, isDefense } from './model.js';

const RUN_SPEED = 10; // feet per second at 1x
const DRIBBLE_SPEED = 8;
const LEAD = 0.35; // short beat at the start of each step so players can see where everyone is
const HOLD = 0.9; // pause at the end of each step so players can see the result

export const ACTION_WORDS = { cut: 'CUT', dribble: 'DRIBBLE', screen: 'SCREEN', pass: 'PASS', shot: 'SHOOT!' };

/** How long each part of a step takes (seconds at 1x). */
export function stepTiming(ds) {
  const perPlayer = {};
  let movesDur = 0;
  for (const [id, mv] of Object.entries(ds.moves)) {
    if (mv.auto) continue;
    const speed = mv.type === 'dribble' ? DRIBBLE_SPEED : RUN_SPEED;
    perPlayer[id] = clamp(mv.len / speed, 0.7, 5);
    movesDur = Math.max(movesDur, perPlayer[id]);
  }
  // Defenders who follow automatically move in step with their player.
  for (const [id, mv] of Object.entries(ds.moves)) {
    if (!mv.auto) continue;
    const base = perPlayer[mv.follows] ?? clamp(mv.len / RUN_SPEED, 0.7, 3);
    perPlayer[id] = Math.max(0.3, base * (mv.fraction ?? 1));
    movesDur = Math.max(movesDur, perPlayer[id]);
  }
  let ballDur = 0;
  if (ds.ball) ballDur = ds.ball.type === 'pass' ? clamp(dist(ds.ball.fromPos, ds.ball.toPos) / 32 + 0.35, 0.5, 1.3) : 1.2;
  const gap = movesDur && ballDur ? 0.15 : 0;
  const movesStart = LEAD + (ds.ballFirst ? ballDur + gap : 0);
  const ballStart = LEAD + (ds.ballFirst ? 0 : movesDur + gap);
  const active = Math.max(movesStart + movesDur, ballStart + ballDur);
  return { perPlayer, movesStart, movesDur, ballStart, ballDur, total: active > LEAD ? active + HOLD : 1.2 };
}

export function buildSchedule(derived) {
  let t = 0;
  const steps = derived.steps.map((ds) => {
    const timing = stepTiming(ds);
    const s = { start: t, end: t + timing.total, timing };
    t = s.end;
    return s;
  });
  return { steps, total: t };
}

/** Which step a global time falls in. Time exactly on a boundary belongs to the next step. */
export function locate(sched, time) {
  const n = sched.steps.length;
  if (!n) return { i: -1, local: 0, done: true };
  if (time >= sched.total) return { i: n - 1, local: sched.steps[n - 1].timing.total, done: true };
  for (let i = 0; i < n; i++) {
    if (time < sched.steps[i].end) return { i, local: Math.max(0, time - sched.steps[i].start), done: false };
  }
  return { i: n - 1, local: sched.steps[n - 1].timing.total, done: true };
}

const BALL_OFFSET = [1.0, -0.9];
const carried = (p) => [p[0] + BALL_OFFSET[0], p[1] + BALL_OFFSET[1]];

/**
 * Snapshot of the court at a global time.
 * Returns positions, ball {pos, scale, visible, flying}, action labels and progress per mover.
 */
export function frameAt(play, derived, sched, time) {
  const loc = locate(sched, time);
  if (loc.i < 0) {
    const holder = play.ballStart;
    return {
      stepIndex: -1,
      local: 0,
      done: true,
      positions: structuredClone(play.start),
      holder,
      ball: holder ? { pos: carried(play.start[holder]), scale: 1, visible: true, flying: false } : { visible: false },
      labels: [],
      progress: {},
      score: 0,
    };
  }

  const ds = derived.steps[loc.i];
  const tm = sched.steps[loc.i].timing;
  const t = loc.local;
  const positions = structuredClone(ds.startPos);
  const labels = [];
  const progress = {};
  const moving = {};

  for (const [id, mv] of Object.entries(ds.moves)) {
    const raw = (t - tm.movesStart) / tm.perPlayer[id];
    const e = easeInOut(clamp(raw, 0, 1));
    positions[id] = sampleAt(mv.dense, e).p;
    progress[id] = e;
    moving[id] = raw > 0 && raw < 1;
    const screenHold = mv.type === 'screen' && raw >= 1 && t < tm.movesStart + tm.movesDur + 0.6;
    if (isDefense(id)) continue; // defenders only get a label when they are screened (below)
    const word = mv.after === 'roll' ? 'ROLL' : mv.after === 'pop' ? 'POP' : ACTION_WORDS[mv.type];
    if (moving[id] || screenHold) labels.push({ id, text: word });
  }

  for (const x of Object.keys(ds.screened || {})) {
    const from = tm.movesStart + (tm.perPlayer[x] ?? 0);
    if (t >= from && t < tm.movesStart + tm.movesDur + 0.7) labels.push({ id: x, text: 'SCREENED!', also: guardOf(play, x) });
  }

  // Ball
  let holder = ds.startHolder;
  let ball = { visible: false };
  let score = 0;
  const bf = ds.ball ? (t - tm.ballStart) / tm.ballDur : -1;
  if (ds.ball && bf >= 0 && bf < 1) {
    holder = null;
    const from = positions[ds.ball.from];
    if (ds.ball.type === 'pass') {
      const to = positions[ds.ball.to];
      ball = { pos: lerpPt(carried(from), carried(to), bf), scale: 1 + 0.15 * Math.sin(Math.PI * bf), visible: true, flying: true };
      labels.push({ id: ds.ball.from, text: ACTION_WORDS.pass });
    } else {
      ball = { pos: lerpPt(carried(from), COURT.rim, bf), scale: 1 + 0.9 * Math.sin(Math.PI * bf), visible: true, flying: true };
      labels.push({ id: ds.ball.from, text: ACTION_WORDS.shot });
    }
  } else {
    if (ds.ball && bf >= 1) holder = ds.holderAfter;
    if (holder) {
      const dribbling = ds.moves[holder]?.type === 'dribble' && moving[holder];
      const bounce = dribbling ? Math.abs(Math.sin(t * 11)) : 1;
      ball = { pos: carried(positions[holder]), scale: 0.8 + 0.2 * bounce, visible: true, flying: false };
    } else if (ds.ball?.type === 'shot' && bf >= 1) {
      const after = (t - tm.ballStart - tm.ballDur) * 1.6;
      ball = { pos: [COURT.rim[0], COURT.rim[1] - 0.6], scale: 0.9, visible: after < 1, flying: false };
      score = clamp(after, 0, 1);
    }
  }

  return { stepIndex: loc.i, local: t, done: loc.done, positions, holder, ball, labels, progress, score };
}

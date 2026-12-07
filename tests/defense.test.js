import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createPlay, derive, describeStep, guardSpot, newStep, normalizePlay } from '../js/model.js';
import { buildSchedule, frameAt } from '../js/animator.js';
import { dist } from '../js/geometry.js';
import { samplePlays } from '../js/samples.js';

const withDefense = () => {
  const p = createPlay('five-out');
  p.showDefense = true;
  return p;
};

test('a defender follows their player to the new spot', () => {
  const p = withDefense();
  p.steps = [newStep()];
  p.steps[0].moves.O2 = { type: 'cut', path: [[41, 21], [35, 12], [28, 7]] };
  const ds = derive(p).steps[0];
  const x2 = ds.moves.X2;
  assert.ok(x2?.auto, 'X2 moves automatically');
  assert.equal(x2.follows, 'O2');
  assert.deepEqual(x2.dense[0], p.start.X2, 'starts where the coach put them');
  assert.ok(dist(ds.endPos.X2, ds.endPos.O2) < 6, 'ends up next to 2');
  assert.ok(dist(ds.endPos.X2, [25, 5.25]) < dist(ds.endPos.O2, [25, 5.25]), 'between 2 and the basket');
  assert.equal(ds.moves.X3, undefined, 'defenders of players who stay still stay still');
});

test('switching matchups changes who a defender follows', () => {
  const p = withDefense();
  p.guards.X2 = 'O3';
  p.steps = [newStep()];
  p.steps[0].moves.O3 = { type: 'cut', path: [[9, 21], [20, 8]] };
  const ds = derive(p).steps[0];
  assert.equal(ds.moves.X2.follows, 'O3');
  assert.equal(ds.moves.X3?.follows, 'O3', 'X3 still guards 3 too (a double team)');
});

test('auto-follow can be turned off, and a drawn defender path always wins', () => {
  const p = withDefense();
  p.steps = [newStep()];
  p.steps[0].moves.O2 = { type: 'cut', path: [[41, 21], [28, 7]] };
  p.steps[0].moves.X2 = { type: 'cut', path: [[37.6, 17.9], [40, 25]] };
  assert.equal(derive(p).steps[0].moves.X2.auto, undefined);
  delete p.steps[0].moves.X2;
  p.autoDefense = false;
  assert.equal(derive(p).steps[0].moves.X2, undefined);
});

test("pick and roll: 1's defender runs into 5's screen and gets stuck", () => {
  const pnr = samplePlays()[1];
  const d = derive(pnr);
  assert.equal(d.steps[1].screened.X1, 'O5');
  assert.equal(d.steps[1].moves.X1, undefined, 'X1 is stopped right at the screen');
  const text = describeStep(pnr, d.steps[1]).map((s) => s.text);
  assert.ok(text.includes("X1 runs into 5's screen — 1 is open!"), text.join(' | '));
  // Next step X1 recovers toward 1.
  assert.ok(d.steps[2].moves.X1?.auto, 'X1 recovers after being screened');
  // The label shows during playback.
  const s = buildSchedule(d);
  const f = frameAt(pnr, d, s, s.steps[1].start + s.steps[1].timing.movesStart + 0.5);
  assert.ok(f.labels.some((l) => l.id === 'X1' && l.text === 'SCREENED!'));
});

test('a screen set in one step still stops a defender in the next', () => {
  const p = samplePlays()[3]; // pass and screen away
  p.showDefense = true;
  const ds = derive(p).steps[2]; // 3 runs off 1's screen
  assert.equal(ds.screened.X3, 'O1');
  assert.ok(dist(ds.endPos.X3, ds.endPos.O3) > 6, '3 gets open');
});

test('defenders move in step with the player they follow', () => {
  const p = withDefense();
  p.steps = [newStep()];
  p.steps[0].moves.O2 = { type: 'cut', path: [[41, 21], [28, 7]] };
  const s = buildSchedule(derive(p));
  assert.equal(s.steps[0].timing.perPlayer.X2, s.steps[0].timing.perPlayer.O2);
});

test('matchups survive links and old plays get the default matchups', () => {
  assert.equal(normalizePlay({ guards: { X1: 'O4', X2: 'O9' } }).guards.X1, 'O4');
  assert.equal(normalizePlay({ guards: { X2: 'O9' } }).guards.X2, 'O2');
  assert.equal(normalizePlay({}).autoDefense, true);
});

test('guard spot sits between the player and the basket', () => {
  const g = guardSpot([25, 30], 4);
  assert.ok(Math.abs(dist(g, [25, 30]) - 4) < 1e-9);
  assert.ok(g[1] < 30);
});

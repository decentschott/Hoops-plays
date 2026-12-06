import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createPlay, derive, describeStep, newStep, normalizePlay, spotName, isThree } from '../js/model.js';
import { rebase, simplify, length } from '../js/geometry.js';
import { samplePlays } from '../js/samples.js';

test('rebase moves the start of a path but keeps its destination', () => {
  const out = rebase([[0, 0], [5, 5], [10, 0]], [2, 2]);
  assert.deepEqual(out[0], [2, 2]);
  assert.deepEqual(out[2], [10, 0]);
});

test('simplify keeps endpoints and drops points on a straight line', () => {
  const pts = Array.from({ length: 20 }, (_, i) => [i, 0]);
  assert.deepEqual(simplify(pts), [[0, 0], [19, 0]]);
});

test('positions carry over from one step to the next', () => {
  const play = createPlay('five-out');
  play.steps = [newStep(), newStep()];
  play.steps[0].moves.O2 = { type: 'cut', path: [[41, 21], [30, 10]] };
  const d = derive(play);
  assert.deepEqual(d.steps[1].startPos.O2, [30, 10]);
  assert.deepEqual(d.steps[0].endPos.O2, [30, 10]);
});

test('ball changes hands after a pass; a shot ends possession', () => {
  const play = createPlay('five-out');
  play.steps = [newStep(), newStep(), newStep()];
  play.steps[0].ball = { type: 'pass', to: 'O2' };
  play.steps[1].ball = { type: 'shot' };
  play.steps[2].ball = { type: 'pass', to: 'O3' };
  const d = derive(play);
  assert.equal(d.steps[0].startHolder, 'O1');
  assert.equal(d.steps[1].startHolder, 'O2');
  assert.equal(d.steps[1].ball.from, 'O2');
  assert.equal(d.steps[2].startHolder, null);
  assert.equal(d.steps[2].ball, null, 'nobody can pass after the shot');
});

test('only the ball handler can dribble; others are shown as cutting', () => {
  const play = createPlay('five-out');
  play.steps = [newStep()];
  play.steps[0].moves.O1 = { type: 'dribble', path: [[25, 30], [30, 25]] };
  play.steps[0].moves.O3 = { type: 'dribble', path: [[9, 21], [12, 12]] };
  const ds = derive(play).steps[0];
  assert.equal(ds.moves.O1.type, 'dribble');
  assert.equal(ds.moves.O3.type, 'cut');
});

test('defense moves are ignored while defense is hidden', () => {
  const play = createPlay('five-out');
  play.steps = [newStep()];
  play.steps[0].moves.X1 = { type: 'cut', path: [[25, 25], [20, 20]] };
  assert.equal(derive(play).steps[0].moves.X1, undefined);
  play.showDefense = true;
  assert.ok(derive(play).steps[0].moves.X1);
});

test('spot names read like a coach talks', () => {
  assert.equal(spotName([25, 6]), 'the basket');
  assert.equal(spotName([31, 19]), 'the right elbow');
  assert.equal(spotName([4, 4]), 'the left corner');
  assert.equal(spotName([42, 21]), 'the right wing');
  assert.equal(spotName([25, 30]), 'the top of the key');
  assert.equal(spotName([20, 8]), 'the left block');
  assert.ok(isThree([25, 30]));
  assert.ok(!isThree([25, 15]));
  assert.ok(isThree([2, 2]));
});

test('sample plays describe themselves in plain English', () => {
  const [giveAndGo, pnr] = samplePlays();
  const d = derive(giveAndGo);
  const text = d.steps.map((ds) => describeStep(giveAndGo, ds).map((s) => s.text));
  assert.deepEqual(text[0], ['1 passes to 2']);
  assert.deepEqual(text[1], ['1 cuts to the basket', '2 passes to 1']);
  assert.deepEqual(text[2], ['1 takes a layup']);
  const pd = derive(pnr);
  assert.equal(describeStep(pnr, pd.steps[0])[0].text, '5 sets a screen for 1');
  const step2 = describeStep(pnr, pd.steps[1]).map((x) => x.text);
  assert.ok(step2[0].startsWith('1 dribbles'));
  assert.equal(step2[1], '5 rolls to the basket', 'a cut right after a screen is a roll');
});

test('names show up in descriptions', () => {
  const play = samplePlays()[0];
  play.names.O1 = 'Maya';
  const ds = derive(play).steps[0];
  assert.equal(describeStep(play, ds)[0].text, 'Maya (1) passes to 2');
});

test('normalizePlay cleans untrusted input', () => {
  assert.throws(() => normalizePlay(null));
  const p = normalizePlay({
    name: 'x'.repeat(500),
    start: { O1: [1e9, 'a'] },
    steps: [{ moves: { O1: { type: 'teleport', path: [[0, 0], ['bad'], [5, 5]] }, Z9: { path: [] } }, ball: { type: 'pass', to: 'O9' } }],
  });
  assert.equal(p.name.length, 80);
  assert.equal(p.start.O1[0], 54);
  assert.equal(p.steps[0].moves.O1.type, 'cut');
  assert.equal(p.steps[0].moves.O1.path.length, 2);
  assert.equal(p.steps[0].moves.Z9, undefined);
  assert.equal(p.steps[0].ball, null);
  assert.ok(length(p.steps[0].moves.O1.path) > 0);
});

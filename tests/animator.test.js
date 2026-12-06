import { test } from 'node:test';
import assert from 'node:assert/strict';
import { derive } from '../js/model.js';
import { buildSchedule, frameAt, locate } from '../js/animator.js';
import { dist } from '../js/geometry.js';
import { samplePlays } from '../js/samples.js';

const setup = () => {
  const play = samplePlays()[0]; // give and go
  const d = derive(play);
  return { play, d, s: buildSchedule(d) };
};

test('schedule covers every step back to back', () => {
  const { s } = setup();
  assert.equal(s.steps.length, 3);
  for (let i = 1; i < s.steps.length; i++) assert.equal(s.steps[i].start, s.steps[i - 1].end);
  assert.equal(s.total, s.steps.at(-1).end);
});

test('a time exactly on a boundary belongs to the next step', () => {
  const { s } = setup();
  assert.equal(locate(s, s.steps[1].start).i, 1);
  assert.equal(locate(s, s.total).done, true);
});

test('ball is with the passer at the start and the receiver after the pass', () => {
  const { play, d, s } = setup();
  const f0 = frameAt(play, d, s, 0);
  assert.equal(f0.holder, 'O1');
  const mid = frameAt(play, d, s, s.steps[0].timing.ballStart + s.steps[0].timing.ballDur / 2);
  assert.equal(mid.ball.flying, true);
  assert.ok(mid.labels.some((l) => l.text === 'PASS'));
  const after = frameAt(play, d, s, s.steps[0].end - 0.01);
  assert.equal(after.holder, 'O2');
});

test('players reach the end of their path by the end of the step', () => {
  const { play, d, s } = setup();
  const f = frameAt(play, d, s, s.steps[1].end - 0.01);
  assert.ok(dist(f.positions.O1, d.steps[1].endPos.O1) < 0.01);
  const midway = frameAt(play, d, s, s.steps[1].start + s.steps[1].timing.perPlayer.O1 / 2);
  assert.ok(midway.labels.some((l) => l.id === 'O1' && l.text === 'CUT'));
});

test('the shot ends at the rim', () => {
  const { play, d, s } = setup();
  const f = frameAt(play, d, s, s.steps[2].start + s.steps[2].timing.ballStart + s.steps[2].timing.ballDur + 0.1);
  assert.equal(f.holder, null);
  assert.ok(f.score > 0);
});

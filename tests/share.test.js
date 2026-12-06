import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decodePlay, encodePlay, watchLink } from '../js/share.js';
import { samplePlays } from '../js/samples.js';

test('a play survives the trip through a link', async () => {
  const play = samplePlays()[1];
  const code = await encodePlay(play);
  assert.match(code, /^z[A-Za-z0-9_-]+$/);
  const back = await decodePlay(code);
  assert.equal(back.name, play.name);
  assert.equal(back.steps.length, play.steps.length);
  assert.deepEqual(back.steps[1].moves.O1.path, play.steps[1].moves.O1.path);
  assert.equal(back.showDefense, true);
});

test('links stay short enough to text', async () => {
  for (const p of samplePlays()) {
    const url = await watchLink(p, 'https://example.com/hoops-plays/');
    assert.ok(url.length < 2000, `${p.name}: ${url.length}`);
  }
});

test('garbage links are rejected', async () => {
  await assert.rejects(() => decodePlay('zzzz'));
  await assert.rejects(() => decodePlay('q123'));
});

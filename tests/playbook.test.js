import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BOOK_FORMAT, bookExport, normalizeBook, parseImport } from '../js/model.js';
import { decodeBook, encodeBook, makeLink } from '../js/share.js';
import { samplePlays } from '../js/samples.js';

test('a playbook export carries full copies of its plays without local ids', () => {
  const plays = samplePlays();
  const book = bookExport('U10 Offense', 'Our main sets', plays);
  assert.equal(book.format, BOOK_FORMAT);
  assert.equal(book.plays.length, 4);
  assert.ok(book.plays.every((p) => !('id' in p)));
  assert.equal(book.plays[1].name, 'Pick and Roll');
});

test('import tells a playbook file from a single play file', () => {
  const [play] = samplePlays();
  assert.equal(parseImport(play).kind, 'play');
  const parsed = parseImport(bookExport('Inbounds', '', samplePlays()));
  assert.equal(parsed.kind, 'book');
  assert.equal(parsed.book.name, 'Inbounds');
  assert.equal(parsed.book.plays.length, 4);
});

test('broken entries are skipped; an empty playbook is rejected', () => {
  const book = normalizeBook({ name: 'Mixed', plays: [null, 42, samplePlays()[0]] });
  assert.equal(book.plays.length, 1);
  assert.throws(() => normalizeBook({ name: 'Empty', plays: [] }));
  assert.throws(() => normalizeBook({ name: 'Nope' }));
});

test('a whole playbook survives the trip through a link, in order', async () => {
  const plays = samplePlays();
  const code = await encodeBook(bookExport('Team Book', 'notes', plays));
  const back = await decodeBook(code);
  assert.deepEqual(back.plays.map((p) => p.name), plays.map((p) => p.name));
  assert.equal(back.notes, 'notes');
  const link = makeLink('b', code, 'https://example.com/Hoops-plays/');
  assert.ok(link.startsWith('https://example.com/Hoops-plays/#b=z'));
  assert.ok(link.length < 2500, `4-play playbook link is ${link.length} chars`);
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';

const root = new URL('../', import.meta.url);
const read = (p) => readFileSync(new URL(p, root), 'utf8');

test('the offline copy includes every app file and nothing missing', () => {
  const sw = read('sw.js');
  const list = JSON.parse(sw.slice(sw.indexOf('[', sw.indexOf('APP_FILES')), sw.indexOf('];') + 1).replace(/'/g, '"').replace(/,\s*]/, ']'));
  for (const f of list) if (f !== './') assert.ok(existsSync(new URL(f, root)), `missing ${f}`);
  for (const f of readdirSync(new URL('js/', root))) assert.ok(list.includes(`js/${f}`), `sw.js does not cache js/${f}`);
});

test('manifest icons exist', () => {
  const m = JSON.parse(read('manifest.webmanifest'));
  for (const icon of m.icons) assert.ok(existsSync(new URL(icon.src, root)), icon.src);
  assert.ok(m.icons.some((i) => i.purpose === 'maskable'));
});

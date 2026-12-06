// Packs a whole play into a short URL-safe string so a coach can text a link to the team.
// No server, no accounts: the play lives entirely in the link.

import { normalizePlay } from './model.js';

const roundNumbers = (obj) =>
  JSON.parse(JSON.stringify(obj, (k, v) => (typeof v === 'number' ? Math.round(v * 10) / 10 : v)));

function toB64Url(bytes) {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromB64Url(s) {
  const b64 = s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4);
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function pipe(bytes, stream) {
  const s = new Blob([bytes]).stream().pipeThrough(stream);
  return new Uint8Array(await new Response(s).arrayBuffer());
}

export async function encodePlay(play) {
  const { id, ...rest } = play; // ids are local to each device
  const bytes = new TextEncoder().encode(JSON.stringify(roundNumbers(rest)));
  if (typeof CompressionStream !== 'undefined') {
    return 'z' + toB64Url(await pipe(bytes, new CompressionStream('deflate-raw')));
  }
  return 'j' + toB64Url(bytes);
}

export async function decodePlay(code) {
  const kind = code[0];
  let bytes = fromB64Url(code.slice(1));
  if (kind === 'z') bytes = await pipe(bytes, new DecompressionStream('deflate-raw'));
  else if (kind !== 'j') throw new Error('Unknown link format');
  return normalizePlay(JSON.parse(new TextDecoder().decode(bytes)));
}

/** Link that opens the play in watch-only mode (for players). */
export async function watchLink(play, base = location.href) {
  const url = new URL(base);
  url.hash = 'v=' + (await encodePlay(play));
  return url.toString();
}

/** Link that gives another coach their own editable copy. */
export async function editLink(play, base = location.href) {
  const url = new URL(base);
  url.hash = 'e=' + (await encodePlay(play));
  return url.toString();
}

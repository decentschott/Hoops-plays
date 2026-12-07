// Packs a whole play into a short URL-safe string so a coach can text a link to the team.
// No server, no accounts: the play lives entirely in the link.

import { normalizeBook, normalizePlay } from './model.js';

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

async function encode(obj) {
  const bytes = new TextEncoder().encode(JSON.stringify(roundNumbers(obj)));
  if (typeof CompressionStream !== 'undefined') {
    return 'z' + toB64Url(await pipe(bytes, new CompressionStream('deflate-raw')));
  }
  return 'j' + toB64Url(bytes);
}

async function decode(code) {
  const kind = code[0];
  let bytes = fromB64Url(code.slice(1));
  if (kind === 'z') bytes = await pipe(bytes, new DecompressionStream('deflate-raw'));
  else if (kind !== 'j') throw new Error('Unknown link format');
  return JSON.parse(new TextDecoder().decode(bytes));
}

export async function encodePlay(play) {
  const { id, ...rest } = play; // ids are local to each device
  return encode(rest);
}

export const decodePlay = async (code) => normalizePlay(await decode(code));

/** A whole playbook (see bookExport) in one string. */
export const encodeBook = (book) => encode(book);
export const decodeBook = async (code) => normalizeBook(await decode(code));

/** Builds a share link. kind: 'v' watch a play, 'e' edit a play, 'b' watch a playbook, 'be' import a playbook. */
export function makeLink(kind, code, base = location.href) {
  const url = new URL(base);
  url.hash = `${kind}=${code}`;
  return url.toString();
}

/** Link that opens the play in watch-only mode (for players). */
export const watchLink = async (play, base) => makeLink('v', await encodePlay(play), base);

/** Link that gives another coach their own editable copy. */
export const editLink = async (play, base) => makeLink('e', await encodePlay(play), base);

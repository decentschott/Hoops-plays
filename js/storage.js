// The coach's playbook, saved in this browser (localStorage).

import { normalizePlay } from './model.js';

const LIB_KEY = 'hoops-plays.library.v1';
const CURRENT_KEY = 'hoops-plays.current.v1';
const BOOKS_KEY = 'hoops-plays.books.v1';

function read() {
  try {
    const raw = JSON.parse(localStorage.getItem(LIB_KEY) || '{}');
    return raw && typeof raw === 'object' ? raw : {};
  } catch {
    return {};
  }
}

function write(lib) {
  try {
    localStorage.setItem(LIB_KEY, JSON.stringify(lib));
    return true;
  } catch {
    return false;
  }
}

export function listPlays() {
  const lib = read();
  return Object.values(lib)
    .filter((e) => e && e.play)
    .sort((a, b) => (b.updated || 0) - (a.updated || 0))
    .map((e) => {
      try {
        return { ...normalizePlay(e.play), updated: e.updated };
      } catch {
        return null;
      }
    })
    .filter(Boolean);
}

export function getPlay(id) {
  const e = read()[id];
  if (!e) return null;
  try {
    return normalizePlay(e.play);
  } catch {
    return null;
  }
}

export function savePlay(play) {
  const lib = read();
  lib[play.id] = { play, updated: Date.now() };
  return write(lib);
}

export function deletePlay(id) {
  const lib = read();
  delete lib[id];
  write(lib);
  // Take it out of every playbook too.
  const books = readBooks();
  for (const b of Object.values(books)) b.playIds = b.playIds.filter((p) => p !== id);
  writeBooks(books);
}

// ---------- Playbooks: named, ordered groups of plays ----------

function readBooks() {
  try {
    const raw = JSON.parse(localStorage.getItem(BOOKS_KEY) || '{}');
    if (!raw || typeof raw !== 'object') return {};
    for (const b of Object.values(raw)) if (!Array.isArray(b.playIds)) b.playIds = [];
    return raw;
  } catch {
    return {};
  }
}

function writeBooks(books) {
  try {
    localStorage.setItem(BOOKS_KEY, JSON.stringify(books));
    return true;
  } catch {
    return false;
  }
}

export function listBooks() {
  return Object.values(readBooks()).sort((a, b) => a.name.localeCompare(b.name));
}

export const getBook = (id) => readBooks()[id] || null;

export function saveBook(book) {
  const books = readBooks();
  books[book.id] = { id: book.id, name: book.name, notes: book.notes || '', playIds: [...new Set(book.playIds)], updated: Date.now() };
  return writeBooks(books);
}

export function deleteBook(id) {
  const books = readBooks();
  delete books[id];
  writeBooks(books);
}

/** The plays in a playbook, in order (skipping any that were deleted). */
export function bookPlays(book) {
  return book.playIds.map(getPlay).filter(Boolean);
}

export const isEmpty = () => Object.keys(read()).length === 0;

export function getCurrentId() {
  try {
    return localStorage.getItem(CURRENT_KEY);
  } catch {
    return null;
  }
}

export function setCurrentId(id) {
  try {
    localStorage.setItem(CURRENT_KEY, id);
  } catch {
    /* storage unavailable (private mode) — the app still works, it just won't remember */
  }
}

// The coach's playbook, saved in this browser (localStorage).

import { normalizePlay } from './model.js';

const LIB_KEY = 'hoops-plays.library.v1';
const CURRENT_KEY = 'hoops-plays.current.v1';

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

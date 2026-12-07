// The play data model, plus everything we can work out from it
// (where each player is at every step, who has the ball, plain-English descriptions).

import { dist, lerpPt, clamp, rebase, smooth, length, roundPt } from './geometry.js';

// Half court in feet. The basket is at the top of the screen, the half-court line at the bottom.
// Players may stand a little out of bounds (for inbound plays).
export const COURT = {
  width: 50,
  length: 47,
  rim: [25, 5.25],
  threeRadius: 19.75,
  bounds: { minX: -4, maxX: 54, minY: -4.5, maxY: 48 },
};

export const OFFENSE = ['O1', 'O2', 'O3', 'O4', 'O5'];
export const DEFENSE = ['X1', 'X2', 'X3', 'X4', 'X5'];
export const MOVE_TYPES = ['cut', 'dribble', 'screen'];

// Every offensive player gets their own colour so young players can follow "their" line.
export const PLAYER_COLORS = {
  O1: '#2563eb',
  O2: '#15803d',
  O3: '#7e22ce',
  O4: '#db2777',
  O5: '#0e7490',
};
export const DEFENSE_COLOR = '#991b1b';

export const isOffense = (id) => id[0] === 'O';
export const isDefense = (id) => id[0] === 'X';
export const colorOf = (id) => PLAYER_COLORS[id] || DEFENSE_COLOR;

export const FORMATIONS = {
  'five-out': {
    label: '5-Out',
    offense: { O1: [25, 30], O2: [41, 21], O3: [9, 21], O4: [46.5, 3.5], O5: [3.5, 3.5] },
  },
  'one-four': {
    label: '1-4 High',
    offense: { O1: [25, 31], O2: [42, 20], O3: [8, 20], O4: [31, 19], O5: [19, 19] },
  },
  horns: {
    label: 'Horns',
    offense: { O1: [25, 31], O2: [46.5, 3.5], O3: [3.5, 3.5], O4: [31, 19], O5: [19, 19] },
  },
  'four-out': {
    label: '4-Out 1-In',
    offense: { O1: [25, 30], O2: [40, 22], O3: [10, 22], O4: [46.5, 3.5], O5: [19.5, 8] },
  },
  'box-inbound': {
    label: 'Box (baseline inbound)',
    offense: { O1: [33, -2.5], O2: [31, 8], O3: [19, 8], O4: [31, 17], O5: [19, 17] },
  },
};

/** Default man-to-man spots: each defender a step between their player and the basket. */
/** Where a defender stands by default: a step between their player and the basket. */
export function defaultDefenderSpot(p) {
  const x = lerpPt(p, COURT.rim, 0.2);
  return roundPt([x[0], Math.max(0.8, x[1])]);
}

/** Default man-to-man spots: X1 on 1, X2 on 2, ... */
export function defenseFor(offense) {
  return Object.fromEntries(OFFENSE.map((oid, i) => [DEFENSE[i], defaultDefenderSpot(offense[oid])]));
}

export function newId() {
  return 'p' + Math.random().toString(36).slice(2, 10);
}

export function createPlay(formation = 'five-out', name = 'New Play') {
  const f = FORMATIONS[formation] || FORMATIONS['five-out'];
  const offense = structuredClone(f.offense);
  return {
    v: 1,
    id: newId(),
    name,
    notes: '',
    showDefense: false,
    autoDefense: true,
    guards: defaultGuards(),
    ballStart: 'O1',
    names: {},
    start: { ...offense, ...defenseFor(offense) },
    steps: [],
  };
}

export function newStep() {
  return { note: '', ballFirst: false, moves: {}, ball: null };
}

export function applyFormation(play, formation) {
  const f = FORMATIONS[formation];
  if (!f) return;
  const offense = structuredClone(f.offense);
  Object.assign(play.start, offense, defenseFor(offense));
  play.guards = defaultGuards();
}

// ---------- Defense: who guards whom, and following automatically ----------

/** X1 guards 1, X2 guards 2, ... */
export const defaultGuards = () => Object.fromEntries(DEFENSE.map((x, i) => [x, OFFENSE[i]]));

/** The offensive player a defender is guarding (null if nobody). */
export const guardOf = (play, x) => (play.guards && x in play.guards ? play.guards[x] : OFFENSE[DEFENSE.indexOf(x)]) || null;

const SCREEN_CONTACT = 2.6; // feet: a defender this close to a set screen runs into it

/** How far a defender plays off their player, taken from where the coach placed them in Setup. */
function guardDistance(play, x) {
  const man = guardOf(play, x);
  if (!man) return 3.5;
  return clamp(dist(play.start[x], play.start[man]), 2, 6);
}

/** The defender's spot: between their player and the basket. */
export function guardSpot(p, d) {
  const toRim = dist(p, COURT.rim);
  if (toRim < 0.01) return [...p];
  const k = Math.min(d, toRim * 0.6) / toRim;
  return [p[0] + (COURT.rim[0] - p[0]) * k, p[1] + (COURT.rim[1] - p[1]) * k];
}

export const visibleIds = (play) => (play.showDefense ? [...OFFENSE, ...DEFENSE] : [...OFFENSE]);

/**
 * Works out the whole play: for every step, where everyone starts and ends,
 * the smoothed path each player runs, and what happens to the ball.
 */
export function derive(play) {
  let pos = structuredClone(play.start);
  let holder = OFFENSE.includes(play.ballStart) ? play.ballStart : null;
  let screeners = new Set();
  let lastScreens = []; // screens still standing from the previous step: [{id, pos}]
  let outOfPosition = new Set(); // defenders that got screened and need to recover
  const steps = play.steps.map((step, index) => {
    const startPos = structuredClone(pos);
    const startHolder = holder;

    let ball = null;
    if (step.ball && holder) {
      if (step.ball.type === 'pass' && OFFENSE.includes(step.ball.to) && step.ball.to !== holder) {
        ball = { type: 'pass', from: holder, to: step.ball.to };
      } else if (step.ball.type === 'shot') {
        ball = { type: 'shot', from: holder };
      }
    }
    const holderAfter = ball ? (ball.type === 'pass' ? ball.to : null) : holder;
    const ballFirst = !!step.ballFirst;
    // Who has the ball while players are moving (decides who may dribble).
    const moveHolder = ballFirst ? holderAfter : holder;

    const endPos = structuredClone(startPos);
    const moves = {};
    for (const [id, mv] of Object.entries(step.moves || {})) {
      if (!startPos[id] || !mv || !Array.isArray(mv.path) || mv.path.length < 2) continue;
      if (isDefense(id) && !play.showDefense) continue;
      const dense = smooth(rebase(mv.path, startPos[id]));
      let type = MOVE_TYPES.includes(mv.type) ? mv.type : 'cut';
      if (type === 'dribble' && id !== moveHolder) type = 'cut';
      if (isDefense(id)) type = 'cut';
      const end = dense[dense.length - 1];
      // A cut right after setting a screen is a "roll" (toward the basket) or a "pop" (away from it).
      let after = null;
      if (type === 'cut' && screeners.has(id)) {
        after = dist(end, COURT.rim) < dist(startPos[id], COURT.rim) ? 'roll' : 'pop';
      }
      moves[id] = { type, dense, len: length(dense), end, after };
      endPos[id] = [...end];
    }

    // Defenders without a drawn path follow their player, unless a screen stops them.
    const screened = {}; // defender -> screener
    if (play.showDefense && play.autoDefense !== false) {
      const screens = [
        ...lastScreens,
        ...Object.keys(moves).filter((k) => moves[k].type === 'screen').map((k) => ({ id: k, pos: moves[k].end })),
      ];
      for (const x of DEFENSE) {
        if (moves[x] || !startPos[x]) continue;
        const man = guardOf(play, x);
        if (!man) continue;
        const d = guardDistance(play, x);
        let path = null;
        if (moves[man]) path = rebase(moves[man].dense.map((p) => guardSpot(p, d)), startPos[x]);
        else if (outOfPosition.has(x)) path = [startPos[x], guardSpot(startPos[man], d)];
        if (!path) continue;
        const walls = screens.filter((s) => s.id !== man);
        let stopAt = -1;
        let by = null;
        for (let k = 0; k < path.length && stopAt < 0; k++) {
          const hit = walls.find((s) => dist(path[k], s.pos) < SCREEN_CONTACT);
          if (hit) {
            stopAt = k;
            by = hit.id;
          }
        }
        let fraction = 1;
        if (stopAt >= 0) {
          screened[x] = by;
          fraction = path.length > 1 ? stopAt / (path.length - 1) : 0;
          path = path.slice(0, Math.max(1, stopAt + 1));
        }
        if (path.length < 2 || length(path) < 0.3) continue;
        const end = path[path.length - 1];
        moves[x] = { type: 'cut', dense: path, len: length(path), end, auto: true, follows: man, fraction };
        endPos[x] = [...end];
      }
    }

    if (ball) {
      const at = ballFirst ? startPos : endPos;
      ball.fromPos = at[ball.from];
      ball.toPos = ball.type === 'pass' ? at[ball.to] : COURT.rim;
    }

    pos = endPos;
    holder = holderAfter;
    screeners = new Set(Object.keys(moves).filter((k) => moves[k].type === 'screen'));
    // A screener who stays put after the step is still a wall in the next one.
    lastScreens = [...screeners].map((k) => ({ id: k, pos: endPos[k] }));
    outOfPosition = new Set(Object.keys(screened));
    return { index, startPos, endPos, startHolder, moveHolder, holderAfter, ball, ballFirst, moves, screened, note: step.note || '' };
  });
  return { steps, finalPos: pos, finalHolder: holder };
}

// ---------- Plain-English descriptions (for young players) ----------

export function playerLabel(play, id) {
  const num = id.slice(1);
  if (isDefense(id)) return 'X' + num;
  const name = (play.names && play.names[id] || '').trim();
  return name ? `${name} (${num})` : num;
}

export function isThree(p) {
  const [rx, ry] = COURT.rim;
  if (p[1] <= ry) return Math.abs(p[0] - rx) > COURT.threeRadius;
  return dist(p, COURT.rim) > COURT.threeRadius;
}

/** A coach's name for a spot on the floor ("the left wing", "the right elbow" ...). */
export function spotName(p) {
  const [x, y] = p;
  const side = x < 25 ? 'left' : 'right';
  if (y < 0) return 'the baseline (out of bounds)';
  if (x < 0 || x > 50) return `the ${side} sideline`;
  if (dist(p, COURT.rim) < 5) return 'the basket';
  const inLane = x >= 18.5 && x <= 31.5 && y <= 19;
  if (inLane && y <= 11) return x > 23.5 && x < 26.5 ? 'the low post' : `the ${side} block`;
  if (Math.abs(y - 19) < 3.5 && (Math.abs(x - 19) < 3.5 || Math.abs(x - 31) < 3.5)) return `the ${side} elbow`;
  if (inLane) return 'the high post';
  if (y < 9 && (x < 9 || x > 41)) return `the ${side} corner`;
  if (y < 13) return `the ${side} baseline`;
  if (x >= 16 && x <= 34 && y > 22) return 'the top of the key';
  if (x < 17 || x > 33) return `the ${side} wing`;
  return `the ${side} side`;
}

/** Who a screen is for: the nearest teammate to where the screener ends up. */
export function screenTarget(ds, id) {
  const end = ds.moves[id]?.end;
  if (!end) return null;
  let best = null;
  let bestD = 6;
  for (const oid of OFFENSE) {
    if (oid === id) continue;
    for (const p of [ds.startPos[oid], ds.endPos[oid]]) {
      const d = dist(p, end);
      if (d < bestD) {
        bestD = d;
        best = oid;
      }
    }
  }
  return best;
}

/** Sentences describing a step, in the order things happen. Each item: {id, text, kind}. */
export function describeStep(play, ds) {
  const L = (id) => playerLabel(play, id);
  const moveLines = [];
  const ids = Object.keys(ds.moves).filter(isOffense);
  // Ball handler first, then everyone else by number.
  ids.sort((a, b) => (a === ds.moveHolder ? -1 : b === ds.moveHolder ? 1 : a.localeCompare(b)));
  for (const id of ids) {
    const mv = ds.moves[id];
    const where = spotName(mv.end);
    if (mv.type === 'dribble') moveLines.push({ id, kind: 'dribble', text: `${L(id)} dribbles to ${where}` });
    else if (mv.type === 'screen') {
      const t = screenTarget(ds, id);
      moveLines.push({ id, also: t, kind: 'screen', text: t ?`${L(id)} sets a screen for ${L(t)}` : `${L(id)} sets a screen at ${where}` });
    } else if (mv.after === 'roll') moveLines.push({ id, kind: 'cut', text: `${L(id)} rolls to ${where}` });
    else if (mv.after === 'pop') moveLines.push({ id, kind: 'cut', text: `${L(id)} pops out to ${where}` });
    else moveLines.push({ id, kind: 'cut', text: `${L(id)} cuts to ${where}` });
  }
  for (const [x, by] of Object.entries(ds.screened || {})) {
    const man = guardOf(play, x);
    moveLines.push({ id: x, also: man, ids: [by], kind: 'screened', text: `${L(x)} runs into ${L(by)}'s screen — ${man ? `${L(man)} is open!` : 'stuck!'}` });
  }
  const defenseMoves = Object.keys(ds.moves).filter((k) => isDefense(k) && !ds.moves[k].auto);
  if (defenseMoves.length) {
    moveLines.push({ id: defenseMoves[0], ids: defenseMoves, kind: 'defense', text: `Defense moves: ${defenseMoves.map(L).join(', ')}` });
  }

  const ballLines = [];
  if (ds.ball) {
    if (ds.ball.type === 'pass') {
      ballLines.push({ id: ds.ball.from, also: ds.ball.to, kind: 'pass', text: `${L(ds.ball.from)} passes to ${L(ds.ball.to)}` });
    } else {
      const p = ds.ball.fromPos;
      const d = dist(p, COURT.rim);
      const text = d < 7 ? `${L(ds.ball.from)} takes a layup` : isThree(p) ? `${L(ds.ball.from)} shoots a three` : `${L(ds.ball.from)} shoots`;
      ballLines.push({ id: ds.ball.from, kind: 'shot', text });
    }
  }
  return ds.ballFirst ? [...ballLines, ...moveLines] : [...moveLines, ...ballLines];
}

// ---------- Playbooks ----------

export const BOOK_FORMAT = 'hoops-plays/playbook';

/** A playbook ready to send: name, notes and full copies of its plays. */
export function bookExport(name, notes, plays) {
  return { format: BOOK_FORMAT, v: 1, name, notes: notes || '', plays: plays.map(({ id, ...p }) => p) };
}

/** Cleans up a playbook from a link or file. */
export function normalizeBook(raw) {
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.plays)) throw new Error('Not a playbook');
  const plays = [];
  for (const p of raw.plays.slice(0, 150)) {
    try {
      plays.push(normalizePlay(p));
    } catch {
      /* skip anything that isn't a play */
    }
  }
  if (!plays.length) throw new Error('Empty playbook');
  return { name: str(raw.name, 80) || 'Playbook', notes: str(raw.notes, 2000), plays };
}

/** Reads an imported file: either one play or a whole playbook. */
export function parseImport(raw) {
  if (raw && Array.isArray(raw.plays)) return { kind: 'book', book: normalizeBook(raw) };
  return { kind: 'play', play: normalizePlay(raw) };
}

// ---------- Validation for plays coming from links / files ----------

const num = (v, lo, hi, d) => (typeof v === 'number' && Number.isFinite(v) ? clamp(v, lo, hi) : d);
const pt = (p, d) => {
  const b = COURT.bounds;
  if (!Array.isArray(p)) return d;
  if (!d) {
    if (!(Number.isFinite(p[0]) && Number.isFinite(p[1]))) return null;
    d = [0, 0];
  }
  return [num(p[0], b.minX, b.maxX, d[0]), num(p[1], b.minY, b.maxY, d[1])];
};
const str = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '');

/** Cleans up an untrusted play object; never throws for odd input, but requires an object. */
export function normalizePlay(raw) {
  if (!raw || typeof raw !== 'object') throw new Error('Not a play');
  const base = createPlay();
  const play = {
    v: 1,
    id: typeof raw.id === 'string' ? raw.id.slice(0, 40) : base.id,
    name: str(raw.name, 80) || 'Untitled Play',
    notes: str(raw.notes, 2000),
    showDefense: !!raw.showDefense,
    autoDefense: raw.autoDefense !== false,
    guards: defaultGuards(),
    ballStart: [...OFFENSE, null].includes(raw.ballStart) ? raw.ballStart : 'O1',
    names: {},
    start: {},
    steps: [],
  };
  for (const id of OFFENSE) {
    const n = str(raw.names?.[id], 24);
    if (n) play.names[id] = n;
  }
  for (const id of [...OFFENSE, ...DEFENSE]) play.start[id] = pt(raw.start?.[id], base.start[id]);
  for (const x of DEFENSE) {
    const g = raw.guards?.[x];
    if (g === null || OFFENSE.includes(g)) play.guards[x] = g;
  }
  const steps = Array.isArray(raw.steps) ? raw.steps.slice(0, 40) : [];
  for (const s of steps) {
    if (!s || typeof s !== 'object') continue;
    const step = newStep();
    step.note = str(s.note, 1000);
    step.ballFirst = !!s.ballFirst;
    for (const id of [...OFFENSE, ...DEFENSE]) {
      const mv = s.moves?.[id];
      if (!mv || !Array.isArray(mv.path)) continue;
      const path = mv.path.slice(0, 200).map((p) => pt(p, null)).filter(Boolean);
      if (path.length >= 2) step.moves[id] = { type: MOVE_TYPES.includes(mv.type) ? mv.type : 'cut', path };
    }
    if (s.ball?.type === 'pass' && OFFENSE.includes(s.ball.to)) step.ball = { type: 'pass', to: s.ball.to };
    else if (s.ball?.type === 'shot') step.ball = { type: 'shot' };
    play.steps.push(step);
  }
  return play;
}

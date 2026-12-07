// SVG markup for the court, players, ball and play diagrams.
// Everything is in feet: the court is 50 wide, the basket sits at the top.

import { arrowHead, endAngle, fmt, length, pointAtDistance, toPathD, trim, zigzag } from './geometry.js';
import { COURT, DEFENSE_COLOR, colorOf, isDefense, isOffense } from './model.js';

export const VIEWBOX = '-5 -6 60 55';
const LINE = 'rgba(255,255,255,0.92)';
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

export function courtMarkup() {
  const { rim } = COURT;
  return `
  <rect class="court-oob" x="-5" y="-6" width="60" height="55" fill="#33415c" rx="1.5"/>
  <rect class="court-floor" x="0" y="0" width="50" height="47" fill="url(#wood)"/>
  <rect class="court-paint" x="19" y="0" width="12" height="19" fill="#1e3a8a" opacity="0.82"/>
  <g class="court-lines" fill="none" stroke="${LINE}" stroke-width="0.2">
    <rect x="0" y="0" width="50" height="47"/>
    <rect x="19" y="0" width="12" height="19"/>
    <path d="M19 19 A6 6 0 0 0 31 19"/>
    <path d="M19 19 A6 6 0 0 1 31 19" stroke-dasharray="0.9 0.7"/>
    <path d="M5.25 0 L5.25 5.25 A19.75 19.75 0 0 0 44.75 5.25 L44.75 0"/>
    <path d="M21 5.25 A4 4 0 0 0 29 5.25"/>
    <path d="M19 47 A6 6 0 0 1 31 47"/>
    <path d="M18.3 7 h0.7 M31 7 h0.7 M18.3 11 h0.7 M31 11 h0.7 M18.3 14 h0.7 M31 14 h0.7"/>
  </g>
  <line class="court-board" x1="22" y1="4" x2="28" y2="4" stroke="#f8fafc" stroke-width="0.45" stroke-linecap="round"/>
  <line class="court-board" x1="25" y1="4" x2="25" y2="${rim[1] - 0.75}" stroke="#f8fafc" stroke-width="0.25"/>
  <circle cx="${rim[0]}" cy="${rim[1]}" r="0.75" fill="none" stroke="#f97316" stroke-width="0.28"/>
  <text x="25" y="-3.6" class="court-note" font-size="1.1" fill="rgba(255,255,255,0.45)" text-anchor="middle" font-weight="700" letter-spacing="0.3">BASELINE</text>
  <text x="25" y="48.6" class="court-note" font-size="1.1" fill="rgba(255,255,255,0.45)" text-anchor="middle" font-weight="700" letter-spacing="0.3">HALF COURT</text>`;
}

export function defsMarkup() {
  return `
  <defs>
    <linearGradient id="wood" x1="0" y1="0" x2="1" y2="0.15">
      <stop offset="0" stop-color="#d9a066"/><stop offset="0.5" stop-color="#e4b47c"/><stop offset="1" stop-color="#d49a5e"/>
    </linearGradient>
    <radialGradient id="ballGrad" cx="0.35" cy="0.35" r="0.75">
      <stop offset="0" stop-color="#fdba74"/><stop offset="1" stop-color="#ea580c"/>
    </radialGradient>
    <filter id="glow" x="-50%" y="-50%" width="200%" height="200%">
      <feGaussianBlur stdDeviation="0.5" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge>
    </filter>
  </defs>`;
}

// ---------- Play diagram lines ----------

/** One player's run in coaching notation: solid = cut, zig-zag = dribble, line + bar = screen. */
export function moveMarkup(id, type, dense, opts = {}) {
  const color = colorOf(id);
  const op = opts.opacity ?? 1;
  const defense = isDefense(id);
  const w = defense ? 0.22 : opts.width ?? 0.34;
  const L = length(dense);
  if (L < 0.3) return '';
  let out = '';
  if (type === 'screen') {
    const pts = trim(dense, 0, 0.2);
    const end = pts[pts.length - 1];
    const a = endAngle(dense);
    const nx = -Math.sin(a) * 1.3;
    const ny = Math.cos(a) * 1.3;
    out += `<path d="${toPathD(pts)}" stroke="${color}" stroke-width="${w}" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`;
    out += `<line x1="${fmt(end[0] - nx)}" y1="${fmt(end[1] - ny)}" x2="${fmt(end[0] + nx)}" y2="${fmt(end[1] + ny)}" stroke="${color}" stroke-width="0.55" stroke-linecap="round"/>`;
  } else {
    const pts = trim(dense, 0, 0.6);
    const line = type === 'dribble' ? zigzag(pts) : pts;
    const dash = defense ? ' stroke-dasharray="0.5 0.45"' : '';
    out += `<path d="${toPathD(line)}" stroke="${color}" stroke-width="${w}" fill="none" stroke-linecap="round" stroke-linejoin="round"${dash}/>`;
    out += `<path d="${arrowHead(dense[dense.length - 1], endAngle(dense), defense ? 0.9 : 1.15)}" fill="${color}"/>`;
  }
  if (opts.badge) out += badgeMarkup(pointAtDistance(dense, L * 0.5).p, opts.badge, color);
  return `<g opacity="${op}" data-move="${id}">${out}</g>`;
}

/** Pass: dashed line with an arrow. Shot: dashed arc to the rim. */
export function ballLineMarkup(ball, opts = {}) {
  if (!ball) return '';
  const op = opts.opacity ?? 1;
  const color = colorOf(ball.from);
  let out = '';
  if (ball.type === 'pass') {
    const pts = trim([ball.fromPos, ball.toPos], 1.6, 1.9);
    const a = Math.atan2(pts[1][1] - pts[0][1], pts[1][0] - pts[0][0]);
    out += `<path d="${toPathD(pts)}" stroke="${color}" stroke-width="0.3" stroke-dasharray="0.9 0.6" fill="none" stroke-linecap="round"/>`;
    out += `<path d="${arrowHead(pts[1], a, 1.1)}" fill="${color}"/>`;
    if (opts.badge) out += badgeMarkup([(pts[0][0] + pts[1][0]) / 2, (pts[0][1] + pts[1][1]) / 2], opts.badge, color);
  } else {
    const [x1, y1] = ball.fromPos;
    const [x2, y2] = COURT.rim;
    const mx = (x1 + x2) / 2;
    const my = (y1 + y2) / 2;
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len = Math.hypot(dx, dy) || 1;
    const bend = Math.min(5, len * 0.3);
    const cx = mx + (dy / len) * bend;
    const cy = my - (dx / len) * bend;
    out += `<path d="M${fmt(x1)} ${fmt(y1)} Q${fmt(cx)} ${fmt(cy)} ${fmt(x2)} ${fmt(y2)}" stroke="#ea580c" stroke-width="0.32" stroke-dasharray="0.7 0.5" fill="none" stroke-linecap="round"/>`;
    out += `<circle cx="${x2}" cy="${y2}" r="1.5" fill="none" stroke="#ea580c" stroke-width="0.2" stroke-dasharray="0.5 0.4"/>`;
    if (opts.badge) out += badgeMarkup([cx, cy], opts.badge, '#ea580c');
  }
  return `<g opacity="${op}">${out}</g>`;
}

function badgeMarkup(p, n, color) {
  return `<g class="badge"><circle cx="${fmt(p[0])}" cy="${fmt(p[1])}" r="0.95" fill="#fff" stroke="${color}" stroke-width="0.2"/>
    <text x="${fmt(p[0])}" y="${fmt(p[1] + 0.42)}" font-size="1.2" fill="${color}" text-anchor="middle" font-weight="800">${n}</text></g>`;
}

/** All lines for one derived step. */
export function stepLinesMarkup(ds, opts = {}) {
  let out = '';
  const dim = (id) => (opts.highlight && id !== opts.highlight ? 0.25 : 1);
  for (const [id, mv] of Object.entries(ds.moves)) {
    // Automatic defender moves are drawn lighter so the offense stays the focus.
    const auto = mv.auto ? 0.5 : 1;
    out += moveMarkup(id, mv.type, mv.dense, { opacity: (opts.opacity ?? 1) * dim(id) * auto, badge: mv.auto ? null : opts.badge });
  }
  if (ds.ball) {
    const involved = opts.highlight && ![ds.ball.from, ds.ball.to].includes(opts.highlight);
    out += ballLineMarkup(ds.ball, { opacity: (opts.opacity ?? 1) * (involved ? 0.25 : 1), badge: opts.badge });
  }
  return out;
}

/** Setup view: a faint dotted line from each defender to the player they guard. */
export function matchupMarkup(play, positions) {
  let out = '';
  for (const x of Object.keys(play.guards || {})) {
    const man = play.guards[x];
    const a = positions[x];
    const b = man && positions[man];
    if (!a || !b) continue;
    out += `<line x1="${fmt(a[0])}" y1="${fmt(a[1])}" x2="${fmt(b[0])}" y2="${fmt(b[1])}" stroke="${DEFENSE_COLOR}" stroke-width="0.15" stroke-dasharray="0.3 0.35" opacity="0.6"/>`;
  }
  return out;
}

// ---------- Players, ball, labels ----------

export function playersMarkup(play, positions, ids, opts = {}) {
  let out = '';
  // Defense under offense.
  const order = [...ids].sort((a, b) => (isDefense(a) === isDefense(b) ? 0 : isDefense(a) ? -1 : 1));
  for (const id of order) {
    const p = positions[id];
    if (!p) continue;
    const [x, y] = p;
    const faded = opts.highlight && opts.highlight !== id;
    const op = faded ? 0.3 : 1;
    const num = id.slice(1);
    if (isOffense(id)) {
      const color = colorOf(id);
      const ring = opts.highlight === id ? `<circle cx="${fmt(x)}" cy="${fmt(y)}" r="2.5" fill="none" stroke="#facc15" stroke-width="0.4" class="pulse"/>` : '';
      const sel = opts.selected === id ? `<circle cx="${fmt(x)}" cy="${fmt(y)}" r="2.2" fill="none" stroke="#fff" stroke-width="0.25" stroke-dasharray="0.6 0.4"/>` : '';
      const name = (play.names?.[id] || '').trim();
      const nameTag = name
        ? `<text x="${fmt(x)}" y="${fmt(y + 2.9)}" class="name-tag" font-size="1.05" text-anchor="middle">${esc(name)}</text>`
        : '';
      out += `<g opacity="${op}" data-player="${id}">${ring}${sel}
        <circle cx="${fmt(x)}" cy="${fmt(y + 0.15)}" r="1.6" fill="rgba(0,0,0,0.28)"/>
        <circle cx="${fmt(x)}" cy="${fmt(y)}" r="1.6" fill="${color}" stroke="#fff" stroke-width="0.26"/>
        <text x="${fmt(x)}" y="${fmt(y + 0.62)}" font-size="1.75" fill="#fff" text-anchor="middle" font-weight="800">${num}</text>
        ${nameTag}</g>`;
    } else {
      const s = 1.05;
      out += `<g opacity="${faded ? 0.25 : 0.95}" data-player="${id}">
        <path d="M${fmt(x - s)} ${fmt(y - s)} L${fmt(x + s)} ${fmt(y + s)} M${fmt(x + s)} ${fmt(y - s)} L${fmt(x - s)} ${fmt(y + s)}" stroke="${DEFENSE_COLOR}" stroke-width="0.5" stroke-linecap="round"/>
        <text x="${fmt(x + 1.25)}" y="${fmt(y + 1.5)}" font-size="1" fill="${DEFENSE_COLOR}" font-weight="800">${num}</text></g>`;
    }
  }
  return out;
}

export function ballMarkup(ball) {
  if (!ball || !ball.visible) return '';
  const [x, y] = ball.pos;
  const r = 0.72 * (ball.scale || 1);
  const shadow = ball.flying ? `<ellipse cx="${fmt(x + 0.3 * (ball.scale - 1) + 0.2)}" cy="${fmt(y + 0.5 * ball.scale)}" rx="${fmt(r * 0.8)}" ry="${fmt(r * 0.4)}" fill="rgba(0,0,0,0.25)"/>` : '';
  return `${shadow}<g class="ball">
    <circle cx="${fmt(x)}" cy="${fmt(y)}" r="${fmt(r)}" fill="url(#ballGrad)" stroke="#7c2d12" stroke-width="0.12"/>
    <path d="M${fmt(x - r)} ${fmt(y)} H${fmt(x + r)} M${fmt(x)} ${fmt(y - r)} V${fmt(y + r)}" stroke="#7c2d12" stroke-width="0.09"/>
  </g>`;
}

export function labelsMarkup(labels, positions, highlight) {
  let out = '';
  for (const { id, text, also } of labels) {
    const p = positions[id];
    if (!p) continue;
    if (highlight && highlight !== id && highlight !== also) continue;
    const w = text.length * 0.78 + 1.2;
    const x = p[0];
    const y = p[1] - 3.1;
    const color = colorOf(id);
    out += `<g class="action-label">
      <rect x="${fmt(x - w / 2)}" y="${fmt(y - 0.95)}" width="${fmt(w)}" height="1.8" rx="0.9" fill="${color}" stroke="#fff" stroke-width="0.15"/>
      <text x="${fmt(x)}" y="${fmt(y + 0.42)}" font-size="1.15" fill="#fff" text-anchor="middle" font-weight="800" letter-spacing="0.05">${esc(text)}</text></g>`;
  }
  return out;
}

export function scoreMarkup(score) {
  if (!score || score >= 1) return '';
  const [x, y] = COURT.rim;
  const r = 1 + score * 4;
  return `<circle cx="${x}" cy="${y}" r="${fmt(r)}" fill="none" stroke="#facc15" stroke-width="0.35" opacity="${fmt(1 - score)}"/>
    <text x="${x}" y="${y + 7.5}" font-size="2.4" text-anchor="middle" font-weight="900" fill="#facc15" stroke="#7c2d12" stroke-width="0.12" opacity="${fmt(1 - score * 0.6)}">SCORE!</text>`;
}

/** Live preview while a coach is drawing. */
export function draftMarkup(id, type, pts) {
  if (pts.length < 2) return '';
  return moveMarkup(id, type, pts, { opacity: 0.85 });
}


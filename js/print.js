// Printable playbook: a cover page, then each play with the whole-play diagram
// and one small diagram per step. Use the browser's "Save as PDF" to get a file.

import { derive, describeStep, colorOf, visibleIds } from './model.js';
import { VIEWBOX, ballMarkup, courtMarkup, defsMarkup, playersMarkup, stepLinesMarkup } from './render.js';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const BALL_OFFSET = [1, -0.9];

function diagram(play, positions, holder, lines) {
  const ball = holder ? { pos: [positions[holder][0] + BALL_OFFSET[0], positions[holder][1] + BALL_OFFSET[1]], scale: 1, visible: true } : null;
  return `<svg viewBox="${VIEWBOX}" class="print-court">${defsMarkup()}${courtMarkup()}${lines}
    ${playersMarkup(play, positions, visibleIds(play), {})}${ballMarkup(ball)}</svg>`;
}

function sentences(play, ds) {
  const items = describeStep(play, ds);
  if (!items.length) return '<li>Everyone holds their spot.</li>';
  return items.map((it) => `<li><span class="dot" style="background:${colorOf(it.id)}"></span>${esc(it.text)}</li>`).join('');
}

export function playMarkup(play) {
  const d = derive(play);
  const whole = d.steps.map((ds, i) => stepLinesMarkup(ds, { badge: i + 1 })).join('');
  const steps = d.steps
    .map((ds, i) => {
      const ghosts = d.steps.slice(0, i).map((g) => stepLinesMarkup(g, { opacity: 0.18 })).join('');
      return `<figure class="print-step">
        ${diagram(play, ds.startPos, ds.startHolder, ghosts + stepLinesMarkup(ds))}
        <figcaption><b>Step ${i + 1}</b><ul class="sentences small">${sentences(play, ds)}</ul>
        ${ds.note ? `<p class="bd-note">${esc(ds.note)}</p>` : ''}</figcaption></figure>`;
    })
    .join('');
  return `<section class="print-play">
    <h1>${esc(play.name)}</h1>
    ${play.notes ? `<p class="print-notes">${esc(play.notes)}</p>` : ''}
    <div class="print-whole">${diagram(play, play.start, play.ballStart, whole)}
      <p class="muted">Whole play — numbers show the order.</p></div>
    <div class="print-steps">${steps}</div>
  </section>`;
}

function coverMarkup(title, notes, plays) {
  return `<section class="print-cover">
    <h1>${esc(title)}</h1>
    ${notes ? `<p class="print-notes">${esc(notes)}</p>` : ''}
    <h2>Plays</h2>
    <ol>${plays.map((p) => `<li><b>${esc(p.name)}</b>${p.notes ? ` — ${esc(p.notes)}` : ''}</li>`).join('')}</ol>
    <h2>Key</h2>
    <p>Solid arrow = cut · Zig-zag = dribble · Line with a bar = screen · Dashed arrow = pass · Orange arc = shot · X = defender</p>
  </section>`;
}

/** Fills the hidden print area and opens the print dialog. */
export function printPlays({ title, notes = '', plays, cover = plays.length > 1 }) {
  let area = document.getElementById('printArea');
  if (!area) {
    area = document.createElement('div');
    area.id = 'printArea';
    document.body.appendChild(area);
  }
  area.innerHTML = (cover ? coverMarkup(title, notes, plays) : '') + plays.map(playMarkup).join('');
  const oldTitle = document.title;
  document.title = title; // becomes the default PDF file name
  window.addEventListener('afterprint', () => (document.title = oldTitle), { once: true });
  window.print();
}

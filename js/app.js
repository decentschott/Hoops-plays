// Wires everything together: state, playback loop, panels, playbook and sharing.

import {
  FORMATIONS, OFFENSE, colorOf, createPlay, derive, describeStep, applyFormation,
  isDefense, newId, newStep, normalizePlay, playerLabel, visibleIds,
} from './model.js';
import { buildSchedule, frameAt, locate } from './animator.js';
import {
  VIEWBOX, ballMarkup, courtMarkup, defsMarkup, labelsMarkup, playersMarkup, scoreMarkup, stepLinesMarkup,
} from './render.js';
import { TOOLS, installEditor } from './editor.js';
import { decodePlay, editLink, watchLink } from './share.js';
import * as store from './storage.js';
import { samplePlays } from './samples.js';

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const svg = $('#court');
const layers = {
  defs: $('#defsLayer'), court: $('#courtLayer'), ghost: $('#ghostLayer'), action: $('#actionLayer'),
  draft: $('#draftLayer'), player: $('#playerLayer'), ball: $('#ballLayer'), label: $('#labelLayer'),
};

const state = {
  play: null,
  mode: 'edit', // 'edit' | 'watch'
  readonly: false, // opened from a player link
  setup: false, // edit mode: showing the starting formation
  time: 0, // seconds into the play (at 1x)
  playing: false,
  speed: 0.7,
  pauseEach: true,
  loop: false,
  tool: 'cut',
  highlight: null, // "watch your number"
  overview: false, // all steps at once
  selected: null,
  pendingPass: false,
};

let derived = null;
let sched = null;
const undoStack = [];
const redoStack = [];

// ---------- Play state ----------

function recompute() {
  derived = derive(state.play);
  sched = buildSchedule(derived);
  state.time = Math.min(state.time, sched.total);
}

function loadPlay(play, { mode } = {}) {
  pause();
  state.play = play;
  undoStack.length = redoStack.length = 0;
  state.time = 0;
  state.overview = false;
  state.highlight = null;
  if (mode) state.mode = mode;
  state.setup = state.mode === 'edit' && play.steps.length === 0;
  recompute();
  if (!state.readonly) store.setCurrentId(play.id);
  renderAll();
}

let saveTimer = null;
function persist() {
  if (state.readonly) return;
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    if (!store.savePlay(state.play)) toast('Could not save in this browser (storage is full or blocked).');
  }, 250);
}

const snapshot = () => JSON.stringify(state.play);

function commitSnapshot(snap) {
  undoStack.push(snap);
  if (undoStack.length > 100) undoStack.shift();
  redoStack.length = 0;
  recompute();
  persist();
  renderAll();
}

/** Every change to the play goes through here so it can be undone and saved. */
function commit(mutate) {
  const snap = snapshot();
  mutate(state.play);
  commitSnapshot(snap);
}

/** Lightweight update while typing or dragging (no undo entry, no panel rebuild). */
function refresh({ panel = false } = {}) {
  recompute();
  persist();
  if (panel) renderPanel();
  renderStage();
  renderTimeline();
}

function undo() {
  if (!undoStack.length) return;
  redoStack.push(snapshot());
  state.play = JSON.parse(undoStack.pop());
  recompute();
  persist();
  renderAll();
}

function redo() {
  if (!redoStack.length) return;
  undoStack.push(snapshot());
  state.play = JSON.parse(redoStack.pop());
  recompute();
  persist();
  renderAll();
}

// ---------- Navigation & playback ----------

function currentStepIndex() {
  if (state.setup || !sched.steps.length) return -1;
  return locate(sched, state.time).i;
}

function goToStep(i, { keepTool } = {}) {
  pause();
  state.overview = false;
  if (i < 0) {
    state.setup = state.mode === 'edit';
    state.time = 0;
  } else {
    state.setup = false;
    state.time = sched.steps[Math.min(i, sched.steps.length - 1)].start;
  }
  if (keepTool) {
    renderStage();
    renderTimeline();
    renderTransport();
  } else renderAll();
}

function addStep(afterIndex) {
  const at = afterIndex + 1;
  commit((pl) => pl.steps.splice(at, 0, newStep()));
  goToStep(at);
}

function play() {
  if (!sched.steps.length) {
    toast(state.mode === 'edit' ? 'Add a step first: pick a tool and drag from a player.' : 'This play has no steps yet.');
    return;
  }
  if (state.setup) {
    state.setup = false;
    state.time = 0;
  }
  if (state.time >= sched.total - 1e-6) state.time = 0;
  state.overview = false;
  state.playing = true;
  lastTick = performance.now();
  renderTransport();
  renderPanelIfStructural();
  requestAnimationFrame(tick);
}

function pause() {
  if (!state.playing) return;
  state.playing = false;
  renderTransport();
}

let lastTick = 0;
function tick(now) {
  if (!state.playing) return;
  const dt = Math.min(0.1, (now - lastTick) / 1000) * state.speed;
  lastTick = now;
  const before = locate(sched, state.time);
  state.time += dt;
  if (state.pauseEach && !before.done && before.i < sched.steps.length - 1 && state.time >= sched.steps[before.i].end) {
    state.time = sched.steps[before.i].end;
    state.playing = false;
  }
  if (state.time >= sched.total) {
    if (state.loop) state.time = 0;
    else {
      state.time = sched.total;
      state.playing = false;
    }
  }
  renderStage();
  renderTransport();
  renderTimeline();
  renderPanelIfStructural();
  if (state.playing) requestAnimationFrame(tick);
}

function stepForward() {
  if (state.setup) return goToStep(0);
  if (!sched.steps.length) return;
  const { i, done } = locate(sched, state.time);
  if (done) return;
  if (i + 1 < sched.steps.length) goToStep(i + 1);
  else {
    pause();
    state.time = sched.total;
    renderAll();
  }
}

function stepBack() {
  if (!sched.steps.length || state.setup) return;
  const { i, local, done } = locate(sched, state.time);
  if (done) return goToStep(i);
  if (local > 0.05) return goToStep(i);
  goToStep(i - 1);
}

function setOverview(on) {
  pause();
  state.overview = on;
  if (on) state.setup = false;
  renderAll();
}

// ---------- Rendering ----------

function renderStage() {
  const play = state.play;
  const ids = visibleIds(play);
  const hl = state.highlight;
  let ghost = '';
  let action = '';
  let positions;
  let ball;
  let labels = [];
  let score = 0;

  if (state.setup || !derived.steps.length) {
    positions = play.start;
    const h = play.ballStart;
    ball = h ? { pos: [positions[h][0] + 1, positions[h][1] - 0.9], scale: 1, visible: true } : null;
  } else if (state.overview) {
    positions = play.start;
    derived.steps.forEach((ds, i) => (action += stepLinesMarkup(ds, { badge: i + 1, highlight: hl })));
    const h = play.ballStart;
    ball = h ? { pos: [positions[h][0] + 1, positions[h][1] - 0.9], scale: 1, visible: true } : null;
  } else {
    const f = frameAt(play, derived, sched, state.time);
    positions = f.positions;
    ball = f.ball;
    labels = f.labels;
    score = f.score;
    const ghostUpTo = f.done ? derived.steps.length : f.stepIndex;
    for (let i = 0; i < ghostUpTo; i++) ghost += stepLinesMarkup(derived.steps[i], { opacity: f.done ? 0.35 : 0.16, highlight: hl });
    if (!f.done) action = stepLinesMarkup(derived.steps[f.stepIndex], { highlight: hl });
  }

  layers.ghost.innerHTML = ghost;
  layers.action.innerHTML = action;
  layers.player.innerHTML = playersMarkup(play, positions, ids, { highlight: hl, selected: state.selected });
  layers.ball.innerHTML = ballMarkup(ball);
  layers.label.innerHTML = labelsMarkup(labels, positions, hl) + scoreMarkup(score);
  renderCaption();
}

function sentenceHtml(item) {
  const c = colorOf(item.id);
  return `<li><span class="dot" style="background:${c}"></span>${esc(item.text)}</li>`;
}

function involves(item, id) {
  return item.id === id || item.also === id || (item.ids || []).includes(id);
}

function renderCaption() {
  const play = state.play;
  const stepEl = $('#captionStep');
  const textEl = $('#captionText');
  const noteEl = $('#captionNote');
  const n = derived.steps.length;
  let pill = '';
  let text = '';
  let note = '';

  if (state.setup || !n) {
    pill = 'SETUP';
    text = n ? 'Where everyone starts.' : state.mode === 'edit' ? 'Where everyone starts.' : 'This play has no steps yet.';
    note = state.mode === 'edit'
      ? 'Drag players to their spots or pick a formation. Then choose a tool and drag from a player to draw step 1.'
      : esc(play.notes);
  } else if (state.overview) {
    pill = 'WHOLE PLAY';
    text = `All ${n} steps at once. The numbers show the order.`;
    note = esc(play.notes);
  } else {
    const { i, done } = locate(sched, state.time);
    if (done) {
      pill = 'DONE ✓';
      text = "That's the play! Press ▶ to run it again.";
      note = esc(play.notes);
    } else {
      pill = `STEP ${i + 1}<small>of ${n}</small>`;
      const items = describeStep(play, derived.steps[i]);
      text = items.length
        ? `<ul class="sentences">${items.map(sentenceHtml).join('')}</ul>`
        : state.mode === 'edit' ? '<span class="muted">Nothing happens yet. Pick a tool and drag from a player.</span>' : 'Everyone holds their spot.';
      note = esc(derived.steps[i].note);
      if (state.highlight) {
        const mine = items.filter((it) => involves(it, state.highlight));
        const who = playerLabel(play, state.highlight);
        const job = mine.length ? mine.map((m) => esc(m.text)).join('. ') + '.' : 'Stay ready in your spot and keep good spacing.';
        note = `<span class="your-job" style="--c:${colorOf(state.highlight)}">Job for ${esc(who)}:</span> ${job}` + (note ? `<br>${note}` : '');
      }
    }
  }
  stepEl.innerHTML = pill;
  textEl.innerHTML = text;
  noteEl.innerHTML = note;
  noteEl.hidden = !note;
}

function renderTransport() {
  const has = sched.steps.length > 0;
  const btn = $('#playBtn');
  btn.textContent = state.playing ? '❚❚' : '▶';
  btn.setAttribute('aria-label', state.playing ? 'Pause' : 'Play');
  const scrub = $('#scrubber');
  scrub.disabled = !has;
  scrub.value = has && !state.setup && !state.overview ? Math.round((state.time / sched.total) * 1000) : 0;
  $('#undoBtn').disabled = !undoStack.length;
  $('#redoBtn').disabled = !redoStack.length;
  $('#overviewBtn').setAttribute('aria-pressed', String(state.overview));
}

function renderTimeline() {
  const el = $('#timeline');
  const n = derived.steps.length;
  const cur = state.overview ? -2 : currentStepIndex();
  const done = !state.setup && n && locate(sched, state.time).done;
  let html = '';
  if (state.mode === 'edit') {
    html += `<button class="chip ${state.setup ? 'active' : ''}" data-step="-1"><b>Setup</b><span>Starting spots</span></button>`;
  }
  derived.steps.forEach((ds, i) => {
    const first = describeStep(state.play, ds)[0];
    const sub = first ? first.text : 'Empty';
    const active = cur === i && !state.setup;
    const passed = !state.setup && (i < cur || done);
    html += `<button class="chip ${active ? 'active' : ''} ${passed ? 'passed' : ''}" data-step="${i}"><b>Step ${i + 1}</b><span>${esc(sub)}</span></button>`;
  });
  if (state.mode === 'edit' && !state.readonly) {
    html += `<button class="chip add" data-add="1" title="Add a step after the current one"><b>+ Step</b><span>Add next step</span></button>`;
  }
  if (el.dataset.html !== html) {
    el.innerHTML = html;
    el.dataset.html = html;
    el.querySelector('.active')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
}

function legendRow(svgInner, label) {
  return `<li><svg viewBox="0 0 44 16" aria-hidden="true">${svgInner}</svg><span>${label}</span></li>`;
}

const ICONS = {
  move: '<path d="M22 2v12M16 8h12M22 2l-2.5 2.5M22 2l2.5 2.5M22 14l-2.5-2.5M22 14l2.5-2.5M16 8l2.5-2.5M16 8l2.5 2.5M28 8l-2.5-2.5M28 8l-2.5 2.5" stroke="currentColor" stroke-width="1.6" fill="none" stroke-linecap="round"/>',
  cut: '<path d="M4 12 C14 12 22 4 34 6" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round"/><path d="M40 7 L32 2.5 L32.5 10 Z" fill="currentColor"/>',
  dribble: '<path d="M4 8 L8 4 L12 12 L16 4 L20 12 L24 4 L28 12 L31 8 L34 8" stroke="currentColor" stroke-width="1.8" fill="none" stroke-linejoin="round"/><path d="M40 8 L33 4 L33 12 Z" fill="currentColor"/>',
  screen: '<path d="M4 8 H34" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path d="M35 2 V14" stroke="currentColor" stroke-width="3" stroke-linecap="round"/>',
  pass: '<path d="M4 8 H32" stroke="currentColor" stroke-width="2" stroke-dasharray="4 3" stroke-linecap="round"/><path d="M40 8 L32 4 L32 12 Z" fill="currentColor"/>',
  shoot: '<path d="M4 14 Q18 -2 34 7" stroke="#ea580c" stroke-width="2" stroke-dasharray="3 2.5" fill="none"/><circle cx="37" cy="9" r="3.5" fill="none" stroke="#ea580c" stroke-width="1.6"/>',
  erase: '<path d="M16 3 L28 13 M28 3 L16 13" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>',
};

function renderToolbar() {
  const el = $('#toolbar');
  let html = '<div class="tools" role="radiogroup" aria-label="Tool">';
  for (const [key, t] of Object.entries(TOOLS)) {
    html += `<button class="tool ${state.tool === key ? 'active' : ''}" role="radio" aria-checked="${state.tool === key}" data-tool="${key}" title="${t.label} (${t.key})">
      <svg viewBox="0 0 44 16" aria-hidden="true">${ICONS[key]}</svg><span>${t.label}</span><kbd>${t.key}</kbd></button>`;
  }
  html += `</div><p class="tool-hint">${TOOLS[state.tool].hint}</p>`;
  el.innerHTML = html;
}

let panelKey = '';
function renderPanelIfStructural() {
  // Only rebuild the side panel when what it shows changes (keeps typing focus).
  const key = [state.mode, state.readonly, state.setup, state.overview, currentStepIndex(), state.highlight, undoStack.length, redoStack.length].join('|');
  if (key !== panelKey) renderPanel();
}

function renderPanel() {
  const el = $('#panel');
  const play = state.play;
  panelKey = [state.mode, state.readonly, state.setup, state.overview, currentStepIndex(), state.highlight, undoStack.length, redoStack.length].join('|');
  if (state.mode === 'watch') {
    el.innerHTML = watchPanel(play);
    return;
  }
  el.innerHTML = state.setup || !derived.steps.length ? setupPanel(play) : stepPanel(play, Math.max(0, currentStepIndex()));
}

function followChips() {
  const play = state.play;
  let html = `<div class="follow" role="group" aria-label="Highlight a player">
    <button class="follow-chip ${!state.highlight ? 'active' : ''}" data-follow="">All</button>`;
  for (const id of OFFENSE) {
    const name = (play.names?.[id] || '').trim();
    html += `<button class="follow-chip ${state.highlight === id ? 'active' : ''}" style="--c:${colorOf(id)}" data-follow="${id}" title="${esc(playerLabel(play, id))}">
      <span class="num">${id.slice(1)}</span>${name ? `<span class="nm">${esc(name)}</span>` : ''}</button>`;
  }
  return html + '</div>';
}

function legend() {
  return `<ul class="legend">
    ${legendRow(ICONS.cut.replaceAll('currentColor', '#334155'), '<b>Cut</b> — run to a new spot')}
    ${legendRow(ICONS.dribble.replaceAll('currentColor', '#334155'), '<b>Dribble</b> — move with the ball')}
    ${legendRow(ICONS.screen.replaceAll('currentColor', '#334155'), '<b>Screen</b> — stand still and block a defender')}
    ${legendRow(ICONS.pass.replaceAll('currentColor', '#334155'), '<b>Pass</b> — throw to a teammate')}
    ${legendRow(ICONS.shoot, '<b>Shot</b> — score!')}
    ${legendRow('<path d="M17 3 L27 13 M27 3 L17 13" stroke="#991b1b" stroke-width="2.4" stroke-linecap="round"/>', '<b>X</b> — a defender')}
  </ul>`;
}

function watchPanel(play) {
  const steps = derived.steps
    .map((ds, i) => {
      const items = describeStep(play, ds);
      const mine = state.highlight ? items.filter((it) => involves(it, state.highlight)) : items;
      const lines = (mine.length ? mine : [{ id: state.highlight, text: 'Hold your spot' }]).map(sentenceHtml).join('');
      return `<li><button class="bd-step" data-step="${i}"><b>Step ${i + 1}</b><ul class="sentences small">${lines}</ul>${ds.note ? `<p class="bd-note">${esc(ds.note)}</p>` : ''}</button></li>`;
    })
    .join('');
  return `
    <section><h3>Watch your number</h3>${followChips()}
      <p class="muted">Tap your number to highlight your job. Everyone else fades out.</p></section>
    ${play.notes ? `<section><h3>About this play</h3><p>${esc(play.notes)}</p></section>` : ''}
    <section><h3>Step by step</h3><ol class="breakdown">${steps || '<li class="muted">No steps yet.</li>'}</ol></section>
    <section><h3>Key</h3>${legend()}</section>`;
}

function setupPanel(play) {
  const formations = Object.entries(FORMATIONS)
    .map(([k, f]) => `<button class="btn small" data-formation="${k}">${esc(f.label)}</button>`)
    .join('');
  const ballOpts = OFFENSE.map((id) => `<option value="${id}" ${play.ballStart === id ? 'selected' : ''}>${esc(playerLabel(play, id))}</option>`).join('');
  const names = OFFENSE.map(
    (id) => `<label class="name-field"><span class="num" style="background:${colorOf(id)}">${id.slice(1)}</span>
      <input data-name="${id}" value="${esc(play.names?.[id] || '')}" placeholder="Name (optional)" maxlength="24" /></label>`,
  ).join('');
  return `
    <section><h3>Setup</h3><p class="muted">Where everyone stands before the play starts. Use the <b>Move</b> tool to drag players.</p></section>
    <section><h4>Start from a formation</h4><div class="btn-wrap">${formations}</div></section>
    <section class="row-fields">
      <label class="field-col">Ball starts with <select id="ballStartSel">${ballOpts}</select></label>
      <label class="check"><input type="checkbox" id="showDefChk" ${play.showDefense ? 'checked' : ''}/> Show defense (X's)</label>
    </section>
    <section><h4>Player names <span class="muted">(optional)</span></h4><div class="names">${names}</div></section>
    <section><label class="field-col">About this play <textarea id="playNotes" rows="3" placeholder="e.g. Use against man-to-man. Run it after a timeout.">${esc(play.notes)}</textarea></label></section>
    <section>${derived.steps.length
      ? '<button class="btn primary wide" data-step="0">Go to step 1 →</button>'
      : '<button class="btn primary wide" data-add="1">Start drawing step 1 →</button>'}</section>`;
}

function stepPanel(play, i) {
  const ds = derived.steps[i];
  const step = play.steps[i];
  const items = [];
  for (const id of Object.keys(ds.moves)) {
    const d = describeStep(play, { ...ds, moves: { [id]: ds.moves[id] }, ball: null })[0];
    items.push({ id, text: isDefense(id) ? `${playerLabel(play, id)} moves` : d.text, del: `move:${id}` });
  }
  if (ds.ball) {
    const d = describeStep(play, { ...ds, moves: {} })[0];
    items.push({ id: ds.ball.from, text: d.text, del: 'ball' });
  } else if (step.ball) {
    items.push({ id: 'O1', text: 'Ball action (no one has the ball here)', del: 'ball' });
  }
  const list = items.length
    ? `<ul class="action-list">${items
        .map((it) => `<li><span class="dot" style="background:${colorOf(it.id)}"></span><span>${esc(it.text)}</span><button class="icon-btn small" data-del="${it.del}" aria-label="Remove">✕</button></li>`)
        .join('')}</ul>`
    : `<p class="muted">Nothing happens yet. Pick a tool on the left, then drag from a player.</p>`;
  const holder = ds.startHolder ? playerLabel(play, ds.startHolder) : 'nobody';
  return `
    <section class="step-head"><h3>Step ${i + 1} <span class="muted">of ${derived.steps.length}</span></h3>
      <div class="btn-wrap">
        <button class="btn small" data-add="1">+ Add step after</button>
        <button class="btn small" data-dup="1">Duplicate</button>
        <button class="btn small" data-move-step="-1" ${i === 0 ? 'disabled' : ''} title="Move this step earlier">◀ Earlier</button>
        <button class="btn small" data-move-step="1" ${i === derived.steps.length - 1 ? 'disabled' : ''} title="Move this step later">Later ▶</button>
        <button class="btn small danger" data-delstep="1">Delete step</button>
      </div></section>
    <section><h4>What happens</h4>${list}<p class="muted small">Ball is with <b>${esc(holder)}</b> at the start of this step.</p></section>
    ${ds.ball ? `<section><label class="check"><input type="checkbox" id="ballFirstChk" ${step.ballFirst ? 'checked' : ''}/><span>The ${ds.ball.type === 'pass' ? 'pass' : 'shot'} happens <b>before</b> players move</span></label></section>` : ''}
    <section><label class="field-col">Coach's note for this step
      <textarea id="stepNote" rows="3" placeholder="e.g. Wait for the screen! Run shoulder to shoulder.">${esc(step.note)}</textarea></label></section>`;
}

function renderModeBits() {
  document.body.dataset.mode = state.mode;
  document.body.classList.toggle('readonly', state.readonly);
  document.querySelectorAll('[data-mode-btn]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.modeBtn === state.mode)));
  $('#readonlyBar').hidden = !state.readonly;
  const nameInput = $('#playName');
  if (document.activeElement !== nameInput) nameInput.value = state.play.name;
  nameInput.readOnly = state.readonly;
  document.title = `${state.play.name} · Hoops Plays`;
}

function renderAll() {
  renderModeBits();
  renderToolbar();
  renderPanel();
  renderTimeline();
  renderTransport();
  renderStage();
}

let toastTimer = null;
function toast(html) {
  const el = $('#toast');
  el.innerHTML = html;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 3200);
}

function setMode(mode) {
  if (state.readonly && mode === 'edit') return;
  pause();
  state.mode = mode;
  if (mode === 'watch') state.setup = false;
  else state.highlight = null;
  if (mode === 'edit' && !derived.steps.length) state.setup = true;
  renderAll();
}

// ---------- Event wiring ----------

function wire() {
  layers.defs.innerHTML = defsMarkup();
  layers.court.innerHTML = courtMarkup();
  svg.setAttribute('viewBox', VIEWBOX);

  document.querySelectorAll('[data-mode-btn]').forEach((b) => b.addEventListener('click', () => setMode(b.dataset.modeBtn)));

  $('#playName').addEventListener('focus', () => undoStack.push(snapshot()));
  $('#playName').addEventListener('input', (e) => {
    state.play.name = e.target.value || 'Untitled Play';
    document.title = `${state.play.name} · Hoops Plays`;
    persist();
  });

  $('#undoBtn').addEventListener('click', undo);
  $('#redoBtn').addEventListener('click', redo);
  $('#playBtn').addEventListener('click', () => (state.playing ? pause() : play()));
  $('#nextBtn').addEventListener('click', stepForward);
  $('#prevBtn').addEventListener('click', stepBack);
  $('#restartBtn').addEventListener('click', () => goToStep(state.mode === 'edit' && !sched.steps.length ? -1 : 0));
  $('#overviewBtn').addEventListener('click', () => setOverview(!state.overview));
  $('#scrubber').addEventListener('input', (e) => {
    pause();
    state.setup = false;
    state.overview = false;
    state.time = (e.target.value / 1000) * sched.total;
    renderStage();
    renderTimeline();
    renderPanelIfStructural();
  });
  $('#speedSel').addEventListener('change', (e) => (state.speed = Number(e.target.value)));
  $('#pauseEach').addEventListener('change', (e) => (state.pauseEach = e.target.checked));
  $('#loopChk').addEventListener('change', (e) => (state.loop = e.target.checked));

  $('#fullscreenBtn').addEventListener('click', toggleFullscreen);

  $('#toolbar').addEventListener('click', (e) => {
    const b = e.target.closest('[data-tool]');
    if (!b) return;
    state.tool = b.dataset.tool;
    state.pendingPass = false;
    renderToolbar();
  });

  $('#timeline').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.add) return addStep(state.setup ? state.play.steps.length - 1 : currentStepIndex());
    goToStep(Number(b.dataset.step));
  });

  const panel = $('#panel');
  panel.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    const i = currentStepIndex();
    if (b.dataset.follow !== undefined) {
      state.highlight = b.dataset.follow || null;
      renderPanel();
      renderStage();
    } else if (b.dataset.formation) {
      commit((pl) => applyFormation(pl, b.dataset.formation));
    } else if (b.dataset.add) {
      addStep(state.setup ? state.play.steps.length - 1 : i);
    } else if (b.dataset.dup) {
      commit((pl) => pl.steps.splice(i + 1, 0, structuredClone(pl.steps[i])));
      goToStep(i + 1);
    } else if (b.dataset.moveStep) {
      const j = i + Number(b.dataset.moveStep);
      commit((pl) => {
        const [s] = pl.steps.splice(i, 1);
        pl.steps.splice(j, 0, s);
      });
      goToStep(j);
    } else if (b.dataset.delstep) {
      commit((pl) => pl.steps.splice(i, 1));
      goToStep(Math.min(i, state.play.steps.length - 1));
      toast('Step deleted. <b>Undo</b> brings it back.');
    } else if (b.dataset.del) {
      const what = b.dataset.del;
      commit((pl) => {
        if (what === 'ball') pl.steps[i].ball = null;
        else delete pl.steps[i].moves[what.slice(5)];
      });
    } else if (b.dataset.step !== undefined) {
      goToStep(Number(b.dataset.step));
    }
  });

  panel.addEventListener('focusin', (e) => {
    if (e.target.matches('textarea, input[type=text], input:not([type])')) undoStack.push(snapshot());
  });
  panel.addEventListener('input', (e) => {
    const t = e.target;
    const i = currentStepIndex();
    if (t.id === 'stepNote' && i >= 0) {
      state.play.steps[i].note = t.value;
      refresh();
    } else if (t.id === 'playNotes') {
      state.play.notes = t.value;
      persist();
    } else if (t.dataset.name) {
      const v = t.value.trim();
      if (v) state.play.names[t.dataset.name] = t.value;
      else delete state.play.names[t.dataset.name];
      refresh();
    }
  });
  panel.addEventListener('change', (e) => {
    const t = e.target;
    const i = currentStepIndex();
    if (t.id === 'ballStartSel') commit((pl) => (pl.ballStart = t.value));
    else if (t.id === 'showDefChk') commit((pl) => (pl.showDefense = t.checked));
    else if (t.id === 'ballFirstChk' && i >= 0) commit((pl) => (pl.steps[i].ballFirst = t.checked));
  });

  wireDialogs();
  wireKeys();

  installEditor({
    svg, layers, state,
    derived: () => derived,
    snapshot, commit, commitSnapshot, refresh, renderStage, toast, pause, goToStep, addStep, currentStepIndex, setOverview,
  });
}

function toggleFullscreen() {
  const el = $('#stage');
  if (document.fullscreenElement) document.exitFullscreen();
  else el.requestFullscreen?.().catch(() => toast('Full screen is not available here.'));
}

function wireKeys() {
  document.addEventListener('keydown', (e) => {
    if (e.target.closest('input, textarea, select') || document.querySelector('dialog[open]')) return;
    const k = e.key;
    if ((e.ctrlKey || e.metaKey) && k.toLowerCase() === 'z') {
      e.preventDefault();
      if (state.readonly) return;
      return e.shiftKey ? redo() : undo();
    }
    if ((e.ctrlKey || e.metaKey) && k.toLowerCase() === 'y') {
      e.preventDefault();
      return redo();
    }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (k === ' ') {
      e.preventDefault();
      return state.playing ? pause() : play();
    }
    if (k === 'ArrowRight') return stepForward();
    if (k === 'ArrowLeft') return stepBack();
    if (k === 'Home') return goToStep(0);
    if (k.toLowerCase() === 'f') return toggleFullscreen();
    if (state.mode === 'edit') {
      const tool = Object.entries(TOOLS).find(([, t]) => t.key.toLowerCase() === k.toLowerCase());
      if (tool) {
        state.tool = tool[0];
        state.pendingPass = false;
        renderToolbar();
      }
    }
  });
}

// ---------- Playbook, import/export, sharing ----------

function renderLibrary() {
  const list = store.listPlays();
  $('#libraryList').innerHTML = list.length
    ? list
        .map(
          (p) => `<li class="${p.id === state.play.id ? 'current' : ''}">
        <button class="lib-open" data-open="${p.id}"><b>${esc(p.name)}</b><span class="muted">${p.steps.length} step${p.steps.length === 1 ? '' : 's'} · ${new Date(p.updated).toLocaleDateString()}</span></button>
        <button class="icon-btn small" data-delete="${p.id}" aria-label="Delete ${esc(p.name)}">🗑</button></li>`,
        )
        .join('')
    : '<li class="muted">No plays yet.</li>';
}

function openInEditor(play) {
  state.readonly = false;
  store.savePlay(play);
  loadPlay(play, { mode: 'edit' });
}

function wireDialogs() {
  const lib = $('#libraryDlg');
  $('#libraryBtn').addEventListener('click', () => {
    renderLibrary();
    lib.showModal();
  });
  $('#libraryList').addEventListener('click', (e) => {
    const open = e.target.closest('[data-open]');
    const del = e.target.closest('[data-delete]');
    if (open) {
      const p = store.getPlay(open.dataset.open);
      if (p) {
        loadPlay(p, { mode: state.mode });
        lib.close();
      }
    } else if (del) {
      const p = store.getPlay(del.dataset.delete);
      if (p && confirm(`Delete “${p.name}” from your playbook?`)) {
        store.deletePlay(p.id);
        if (p.id === state.play.id) {
          const next = store.listPlays()[0] || createPlay();
          if (!store.getPlay(next.id)) store.savePlay(next);
          loadPlay(next);
        }
        renderLibrary();
      }
    }
  });
  $('#newPlayBtn').addEventListener('click', () => {
    openInEditor(createPlay('five-out', 'New Play'));
    lib.close();
    $('#playName').select();
    toast('New play! Name it, set up your players, then draw step 1.');
  });
  $('#samplesBtn').addEventListener('click', () => {
    samplePlays().forEach((p) => store.savePlay(p));
    renderLibrary();
    toast('Sample plays added.');
  });
  $('#exportBtn').addEventListener('click', () => {
    const blob = new Blob([JSON.stringify(state.play, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = (state.play.name || 'play').replace(/[^\w-]+/g, '-').toLowerCase() + '.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  });
  $('#importBtn').addEventListener('click', () => $('#importFile').click());
  $('#importFile').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    try {
      const play = normalizePlay(JSON.parse(await file.text()));
      play.id = newId();
      openInEditor(play);
      lib.close();
      toast(`Imported “${esc(play.name)}”.`);
    } catch {
      toast('That file is not a Hoops Plays play.');
    }
  });

  const share = $('#shareDlg');
  $('#shareBtn').addEventListener('click', async () => {
    $('#shareName').textContent = state.play.name;
    const base = location.href.split('#')[0];
    $('#watchLinkInput').value = await watchLink(state.play, base);
    $('#editLinkInput').value = await editLink(state.play, base);
    share.showModal();
  });
  share.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-copy]');
    if (!b) return;
    const input = document.getElementById(b.dataset.copy);
    try {
      await navigator.clipboard.writeText(input.value);
    } catch {
      input.select();
      document.execCommand?.('copy');
    }
    b.textContent = 'Copied!';
    setTimeout(() => (b.textContent = 'Copy'), 1500);
  });

  $('#copyEditBtn').addEventListener('click', () => {
    const p = structuredClone(state.play);
    p.id = newId();
    history.replaceState(null, '', location.pathname + location.search);
    openInEditor(p);
    toast('Saved to your playbook. You can edit it now.');
  });
}

// ---------- Start-up ----------

async function start() {
  wire();
  const hash = new URLSearchParams(location.hash.slice(1));
  const code = hash.get('v') || hash.get('e');
  if (code) {
    try {
      const play = await decodePlay(code);
      play.id = newId();
      if (hash.get('v')) {
        state.readonly = true;
        loadPlay(play, { mode: 'watch' });
        return;
      }
      history.replaceState(null, '', location.pathname + location.search);
      openInEditor(play);
      toast(`“${esc(play.name)}” was added to your playbook.`);
      return;
    } catch {
      toast('That play link looks broken or incomplete.');
    }
  }
  if (store.isEmpty()) {
    const samples = samplePlays();
    samples.forEach((p) => store.savePlay(p));
    store.setCurrentId(samples[0].id);
  }
  const current = store.getPlay(store.getCurrentId()) || store.listPlays()[0] || createPlay();
  loadPlay(current, { mode: 'edit' });
  if (!state.setup) goToStep(0);
}

window.addEventListener('hashchange', () => location.reload());
start();

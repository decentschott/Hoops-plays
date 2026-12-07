// Mouse / touch drawing on the court.

import { clamp, dist, length, rebase, retarget, roundPt, simplify } from './geometry.js';
import { COURT, DEFENSE, OFFENSE, defaultDefenderSpot, guardOf, isDefense, isOffense, playerLabel, visibleIds } from './model.js';
import { ballLineMarkup, draftMarkup } from './render.js';

export const TOOLS = {
  move: { label: 'Move', key: 'V', hint: 'Drag a player. In <b>Setup</b> this sets where they start. In a step, it sends them in a straight line.' },
  cut: { label: 'Cut / Run', key: 'C', hint: 'Drag from a player to draw where they run. Curves are fine!' },
  dribble: { label: 'Dribble', key: 'D', hint: 'Drag from the player with the ball to draw their dribble.' },
  screen: { label: 'Screen', key: 'S', hint: 'Drag from a player to the spot where they set the screen.' },
  pass: { label: 'Pass', key: 'P', hint: 'Drag from the player with the ball to a teammate — or tap one, then the other.' },
  shoot: { label: 'Shoot', key: 'H', hint: 'Tap the player with the ball to take the shot.' },
  erase: { label: 'Erase', key: 'E', hint: 'Tap a player to erase what they do in this step. Erasing a defender\'s path makes them follow their player again.' },
};

const clampPt = (p) => {
  const b = COURT.bounds;
  return [clamp(p[0], b.minX, b.maxX), clamp(p[1], b.minY, b.maxY)];
};

export function installEditor(app) {
  const svg = app.svg;
  let gesture = null;

  function toCourt(e) {
    const pt = svg.createSVGPoint();
    pt.x = e.clientX;
    pt.y = e.clientY;
    const p = pt.matrixTransform(svg.getScreenCTM().inverse());
    return clampPt([p.x, p.y]);
  }

  function hit(positions, p, ids, radius) {
    let best = null;
    let bestD = radius;
    for (const id of ids) {
      const q = positions[id];
      if (!q) continue;
      // Offense wins ties so a defender standing close by doesn't steal the tap.
      const d = dist(q, p) - (isOffense(id) ? 0.4 : 0);
      if (d < bestD) {
        bestD = d;
        best = id;
      }
    }
    return best;
  }

  const draw = (markup) => (app.layers.draft.innerHTML = markup);

  svg.addEventListener('pointerdown', (e) => {
    const { state } = app;
    if (state.mode !== 'edit' || state.readonly || e.button > 0) return;
    app.pause();
    if (state.overview) app.setOverview(false);
    const p = toCourt(e);
    const radius = e.pointerType === 'touch' ? 3.4 : 2.5;
    const play = state.play;
    const ids = visibleIds(play);
    const tool = state.tool;

    if (state.setup) {
      if (tool !== 'move') {
        if (!play.steps.length) {
          app.addStep(-1);
        } else {
          app.toast('Setup is where everyone <b>starts</b>. Pick a step below to draw what they do.');
          return;
        }
      } else {
        const id = hit(play.start, p, ids, radius);
        if (!id) return;
        gesture = { kind: 'setup-move', id, snapshot: app.snapshot(), moved: false };
        svg.setPointerCapture(e.pointerId);
        app.state.selected = id;
        app.renderStage();
        return;
      }
    }

    // Drawing always happens on the step's starting picture.
    const i = app.currentStepIndex();
    app.goToStep(i, { keepTool: true });
    const ds = app.derived().steps[i];
    const step = play.steps[i];
    let id = hit(ds.startPos, p, ids, radius);
    // With the Move tool you can also grab the arrow end of a path and drag it somewhere else.
    if (!id && tool === 'move') {
      const ends = Object.fromEntries(Object.entries(ds.moves).map(([k, mv]) => [k, mv.end]));
      id = hit(ends, p, Object.keys(ends), radius);
    }

    if (tool === 'pass' && state.pendingPass && id && id !== ds.startHolder && isOffense(id)) {
      state.pendingPass = false;
      app.commit((pl) => (pl.steps[i].ball = { type: 'pass', to: id }));
      return;
    }
    state.pendingPass = false;
    if (!id) return;

    const holderName = ds.startHolder ? playerLabel(play, ds.startHolder) : null;
    const needBall = (verb) => {
      app.toast(holderName ? `Only the player with the ball can ${verb}. Right now that's <b>${holderName}</b>.` : 'Nobody has the ball in this step.');
    };

    switch (tool) {
      case 'move':
      case 'cut':
      case 'dribble':
      case 'screen': {
        let type = tool === 'move' ? 'cut' : tool;
        if (isDefense(id) && type !== 'cut') type = 'cut';
        if (type === 'dribble' && id !== ds.moveHolder) {
          app.toast(holderName ? `Only <b>${holderName}</b> has the ball, so this is drawn as a cut.` : 'Nobody has the ball, so this is drawn as a cut.');
          type = 'cut';
        }
        const existing = step.moves[id];
        gesture = {
          kind: tool === 'move' ? 'retarget' : 'draw',
          id,
          type: tool === 'move' && existing ? existing.type : type,
          start: ds.startPos[id],
          base: existing ? rebase(existing.path, ds.startPos[id]) : null,
          pts: [ds.startPos[id]],
          i,
        };
        svg.setPointerCapture(e.pointerId);
        state.selected = id;
        app.renderStage();
        break;
      }
      case 'pass':
        if (id !== ds.startHolder) return needBall('pass');
        gesture = { kind: 'pass', id, from: ds.ballFirst ? ds.startPos[id] : ds.endPos[id], down: p, i };
        svg.setPointerCapture(e.pointerId);
        break;
      case 'shoot':
        if (id !== ds.startHolder) return needBall('shoot');
        app.commit((pl) => (pl.steps[i].ball = { type: 'shot' }));
        break;
      case 'erase':
        if (step.moves[id]) app.commit((pl) => delete pl.steps[i].moves[id]);
        else if (step.ball && (id === ds.startHolder || step.ball.to === id)) app.commit((pl) => (pl.steps[i].ball = null));
        else app.toast(`${playerLabel(play, id)} has nothing to erase in this step.`);
        break;
    }
  });

  svg.addEventListener('pointermove', (e) => {
    if (!gesture) return;
    const p = toCourt(e);
    const { state } = app;
    if (gesture.kind === 'setup-move') {
      gesture.moved = true;
      const play = state.play;
      const before = play.start[gesture.id];
      const now = roundPt(p);
      play.start[gesture.id] = now;
      if (isOffense(gesture.id)) {
        // Their defender comes along: same spot relative to them (or the default spot if defense is hidden).
        for (const x of DEFENSE) {
          if (guardOf(play, x) !== gesture.id) continue;
          play.start[x] = play.showDefense
            ? roundPt(clampPt([play.start[x][0] + now[0] - before[0], play.start[x][1] + now[1] - before[1]]))
            : defaultDefenderSpot(now);
        }
      }
      app.refresh({ panel: false });
    } else if (gesture.kind === 'draw') {
      const last = gesture.pts[gesture.pts.length - 1];
      if (dist(last, p) > 0.45) gesture.pts.push(p);
      draw(draftMarkup(gesture.id, gesture.type, gesture.pts));
    } else if (gesture.kind === 'retarget') {
      gesture.pts = gesture.base ? retarget(gesture.base, p) : [gesture.start, p];
      draw(draftMarkup(gesture.id, gesture.type, gesture.pts));
    } else if (gesture.kind === 'pass') {
      draw(ballLineMarkup({ type: 'pass', from: gesture.id, fromPos: gesture.from, toPos: p }, { opacity: 0.8 }));
    }
  });

  const finish = (e) => {
    if (!gesture) return;
    const g = gesture;
    gesture = null;
    draw('');
    const { state } = app;
    state.selected = null;
    const p = e.type === 'pointercancel' ? null : toCourt(e);

    if (g.kind === 'setup-move') {
      if (!g.moved) return app.renderStage();
      // A defender dropped next to an offensive player now guards that player.
      if (isDefense(g.id)) {
        const play = state.play;
        let best = null;
        let bestD = 9;
        for (const o of OFFENSE) {
          const d = dist(play.start[o], play.start[g.id]);
          if (d < bestD) {
            bestD = d;
            best = o;
          }
        }
        if (best && best !== guardOf(play, g.id)) {
          play.guards = { ...play.guards, [g.id]: best };
          app.toast(`${playerLabel(play, g.id)} now guards <b>${playerLabel(play, best)}</b>${play.autoDefense !== false ? ' and will follow them' : ''}.`);
        }
      }
      app.commitSnapshot(g.snapshot);
      return;
    }
    if (!p) return app.renderStage();

    if (g.kind === 'draw' || g.kind === 'retarget') {
      if (g.kind === 'draw' && dist(g.pts[g.pts.length - 1], p) > 0.2) g.pts.push(p);
      const pts = g.kind === 'draw' ? simplify(g.pts, 0.3) : g.pts;
      if (length(pts) < 1.5) {
        app.renderStage();
        if (g.kind === 'draw') app.toast('Press on a player and <b>drag</b> to draw their path.');
        return;
      }
      app.commit((pl) => (pl.steps[g.i].moves[g.id] = { type: g.type, path: pts.map(roundPt) }));
      return;
    }

    if (g.kind === 'pass') {
      if (dist(p, g.down) < 1) {
        state.pendingPass = true;
        app.toast('Now tap the teammate to pass to.');
        return;
      }
      const ds = app.derived().steps[g.i];
      let to = null;
      let best = 4;
      for (const oid of OFFENSE) {
        if (oid === g.id) continue;
        for (const q of [ds.startPos[oid], ds.endPos[oid]]) {
          const d = dist(q, p);
          if (d < best) {
            best = d;
            to = oid;
          }
        }
      }
      if (!to) {
        app.renderStage();
        app.toast('Let go on top of a teammate to pass to them.');
        return;
      }
      app.commit((pl) => (pl.steps[g.i].ball = { type: 'pass', to }));
    }
  };

  svg.addEventListener('pointerup', finish);
  svg.addEventListener('pointercancel', finish);
}

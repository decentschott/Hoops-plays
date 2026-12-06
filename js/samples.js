// Starter plays that show off each kind of action. Coordinates are in feet (basket at [25, 5.25]).

import { createPlay, newId } from './model.js';

const step = (moves = {}, ball = null, note = '', ballFirst = false) => ({ note, ballFirst, moves, ball });
const cut = (...path) => ({ type: 'cut', path });
const dribble = (...path) => ({ type: 'dribble', path });
const screen = (...path) => ({ type: 'screen', path });
const pass = (to) => ({ type: 'pass', to });
const shot = { type: 'shot' };

function giveAndGo() {
  const p = createPlay('five-out', 'Give and Go');
  p.notes = 'The first play every team should learn. Pass, then cut hard to the basket.';
  p.steps = [
    step({}, pass('O2'), '1 passes to 2 on the wing. Step toward your teammate and use a strong chest pass.'),
    step({ O1: cut([25, 30], [28, 24], [29, 15], [26.5, 8]) }, pass('O1'),
      'Right after passing, 1 cuts hard to the basket with a hand up — "give" the ball and "go"! 2 passes it back.'),
    step({}, shot, 'Finish with a layup. Use the backboard!'),
  ];
  return p;
}

function pickAndRoll() {
  const p = createPlay('five-out', 'Pick and Roll');
  p.notes = 'A big player sets a screen for the ball handler, then rolls to the basket.';
  p.showDefense = true;
  Object.assign(p.start, {
    O1: [25, 31], O2: [42, 20], O3: [8, 20], O4: [46.5, 3.5], O5: [31, 17],
    X1: [25, 27.5], X2: [38.5, 18], X3: [11.5, 18], X4: [42.5, 5], X5: [29.5, 13.5],
  });
  p.steps = [
    step({ O5: screen([31, 17], [30, 23], [27.4, 27.6]), X5: cut([29.5, 13.5], [29, 19], [28.5, 23]) }, null,
      '5 runs up and sets a screen next to 1\'s defender. Feet wide, arms in, stand still!'),
    step({
      O1: dribble([25, 31], [28, 32.5], [31.5, 29.5], [33, 23]),
      O5: cut([27.4, 27.6], [27.5, 20], [25.8, 9]),
      X1: cut([25, 27.5], [26, 29.5]),
      X5: cut([28.5, 23], [31.5, 24.5]),
    }, null, '1 dribbles off the screen, shoulder to shoulder with 5. Then 5 "rolls" — turns and runs to the basket.'),
    step({}, pass('O5'), 'Both defenders went to 1, so 5 is open! Bounce pass to 5.'),
    step({}, shot, '5 lays it in.'),
  ];
  return p;
}

function backdoor() {
  const p = createPlay('five-out', 'Backdoor Cut');
  p.notes = 'When your defender overplays (gets in the passing lane), cut behind them to the basket.';
  p.showDefense = true;
  Object.assign(p.start, { X2: [38.5, 24] });
  p.steps = [
    step({ O2: cut([41, 21], [39.5, 25.5]), X2: cut([38.5, 24], [36.8, 27.5]) }, null,
      '2 walks the defender up like they want the ball. The defender overplays and reaches into the passing lane.'),
    step({ O2: cut([39.5, 25.5], [40.5, 21], [34, 12], [27.5, 7.5]), X2: cut([36.8, 27.5], [38, 22.5]) }, pass('O2'),
      '2 plants their outside foot and cuts BACKDOOR — behind the defender — to the basket. 1 throws a bounce pass.'),
    step({}, shot, 'Layup! The defender is a step behind.'),
  ];
  return p;
}

function screenAway() {
  const p = createPlay('five-out', 'Pass and Screen Away');
  p.notes = 'After passing, go away from the ball and set a screen to get a teammate open.';
  p.steps = [
    step({}, pass('O2'), '1 passes to 2 on the right wing.'),
    step({ O1: screen([25, 30], [18, 26], [12.5, 22.5]) }, null,
      '1 goes AWAY from the ball to set a screen for 3. Wide stance, stay still!'),
    step({
      O3: cut([9, 21], [10.5, 25.5], [16, 29.5], [24, 30.5]),
      O1: cut([12.5, 22.5], [16, 15], [19.5, 9]),
    }, pass('O3'), '3 runs shoulder to shoulder past the screen to the top. 1 "slips" to the basket. 2 passes to 3.'),
    step({}, shot, '3 has an open shot at the top!'),
  ];
  return p;
}

export function samplePlays() {
  return [giveAndGo(), pickAndRoll(), backdoor(), screenAway()].map((p) => ({ ...p, id: newId() }));
}

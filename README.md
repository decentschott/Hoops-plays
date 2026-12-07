# 🏀 Hoops Plays

Draw basketball plays, animate them step by step, and share them with your players with a single link.

Built for coaches of **young players**: plays are broken into small steps, every player has their own colour, each action is labelled as it happens (CUT, DRIBBLE, SCREEN, PASS, SHOOT!), and every step is described in plain English ("5 sets a screen for 1", "1 cuts to the basket").

**Open it: https://decentschott.github.io/Hoops-plays/**

You don't need an account or a server. It's a web page that works on a laptop, tablet or phone. You can also install it like an app, and it keeps working without wi-fi.

## What young players need to see, and how the app shows it

| Players need to know… | How Hoops Plays shows it |
| --- | --- |
| **Where do I start?** | A *Setup* view with formations (5-Out, 1-4 High, Horns, 4-Out 1-In, Box inbound) and draggable players. You can add the kids' names under their numbers. |
| **Where do I run?** | Each player's path is drawn in their colour, and the player moves along it during playback. |
| **What do I do there?** | Standard coaching lines: solid arrow = cut, zig-zag = dribble, line with a bar = screen, dashed arrow = pass, orange arc = shot. Each action also pops up a word bubble above the player while it happens. |
| **When do I do it?** | Plays are split into **steps**. Inside a step, players move first and then the ball moves (you can flip that per step). Playback can stop after each step so the coach can explain. |
| **What's MY job?** | *Watch your number* fades out everyone except the chosen player and shows "Job for 3: …" for each step. |
| **How does it all fit together?** | A previous-steps trail, a *whole play* overview (🗺) with numbered actions, and a step-by-step breakdown list. |
| **In words, please** | Automatic descriptions using court names (wing, corner, elbow, block, top of the key), including rolls and pops after screens, plus a coach's note for each step. |

## Using it

### Draw mode (coach)
1. **Setup**: choose a formation or drag players with the **Move** tool. Choose who starts with the ball and, if you like, show the defense (X's).
2. **Draw step 1**: pick a tool and drag from a player.
   - **Cut / Run** (C): drag a freehand path.
   - **Dribble** (D): only the player with the ball.
   - **Screen** (S): drag to where the screen is set. It's described as a screen *for* the nearest teammate.
   - **Pass** (P): drag from the ball handler to a teammate, or tap one and then the other.
   - **Shoot** (H): tap the ball handler.
   - **Erase** (E): tap a player to clear what they do in this step.
   - **Move** (V): in a step, drags a player in a straight line, or grabs the end of an existing path to move it.
3. **+ Step** adds the next step. Everyone starts where they finished the step before.
4. Add a **coach's note** to any step ("Wait for the screen!").

Undo/redo (Ctrl+Z / Ctrl+Shift+Z) and autosave are always on.

### Defense
Turn on **Show defense** in Setup. Each X guards one player; a faint dotted line shows who. Drag an X next to a different player to switch the matchup, for example to show a double team.

Defenders **follow their player automatically**. When an offensive player cuts or dribbles, their defender moves with them and stays between them and the basket. If the defender's path runs into a **screen**, they get stuck. The caption then says "X1 runs into 5's screen — 1 is open!" and the defender shows a **SCREENED!** label. In the next step they recover toward their player. A screen keeps working for one step after it's set, so "screen in step 2, cut off it in step 3" works.

To control a defender yourself, draw a path for them in that step; it overrides auto-follow for that step only. **Erase** a defender's path to hand them back to auto-follow. You can also turn auto-follow off for the whole play in Setup.

### Watch mode (players)
- ▶ plays the play. ◀ / ▶▏ step through it. Choose a speed: *Slow motion*, *Learning* or *Game speed*.
- Tap a number under **Watch your number** to highlight that player's job.
- ⛶ goes full screen for showing the team on a TV or tablet. 🗺 shows the whole play at once.

Keyboard: `Space` play/pause, `←`/`→` step, `Home` restart, `F` full screen.

### Playbooks: save groups of plays and send them

Open **📋 Playbooks** and click **+ New playbook** to make one, for example "U10 Offense" or "Inbounds". Add plays to it and use ↑ ↓ to set their order. A play can be in more than one playbook.

There are four ways to send a single play or a whole playbook. All of them are under **Share**, or **Share playbook** in the Playbooks window:

| Way | Best for | What the other person gets |
| --- | --- | --- |
| **QR code** | Whiteboard, TV or printed handout in the gym | Players point their phone camera at it and the play opens (the same thing as the player link). **Show big** makes it fill the screen. |
| **Player link** | Team text or group chat | A watch-only view. For a playbook, a play picker with ◀ ▶ buttons. "Watch your number" stays on as they switch plays. |
| **Coach link** | Assistant coaches | Their own editable copy of the play or the whole playbook, saved in their browser. |
| **File** (`.playbook.json` / `.play.json`) | Email, AirDrop, backups, very large playbooks | On phones it opens the share sheet; on computers it downloads the file. The other person opens it with **Playbooks → Import file…**. |
| **Print / PDF** | Paper copies, binders, the gym wall | A cover page listing the plays, then one page per play with a whole-play diagram and a small diagram for every step. Choose "Save as PDF" in the print dialog to get a file. |

How it works:
- No server is involved. The whole play or playbook is compressed into the link itself. A 3–4 play playbook makes a link of about 1,500 characters. If a link goes over about 4,000 characters, the app warns you, because some SMS apps cut long links off. In that case, send the file instead.
- Your plays and playbooks are saved in the browser you made them in. To move them to another device or keep a backup, use **Back up all plays** (in *All plays*). It saves every play as one file that you can import anywhere.

## Install it / use it offline

- **Android, Chrome or Edge:** click **⬇ Install app** in the top bar, or use the browser menu → *Install app* / *Add to Home screen*.
- **iPhone / iPad (Safari):** tap the Share button → **Add to Home Screen**.

Once installed (or after the first visit), the app opens without an internet connection, which helps in gyms with bad signal. When you're online it always loads the newest version.

New visitors see a short **How it works** guide; reopen it any time with the **?** button.

## Run it locally

Any static file server works. ES modules don't load from `file://`, so opening `index.html` directly won't work.

```bash
npm start
```

That runs `python3 -m http.server 8000`; then open http://localhost:8000.

## Put it online (GitHub Pages)

In the repository go to **Settings → Pages → Build and deployment**, choose **Deploy from a branch**, then pick `main` and `/ (root)`. The app will be live at `https://<your-username>.github.io/Hoops-plays/`. On a free GitHub plan Pages needs a public repository; paid plans can publish from private repositories.

## Tests

```bash
npm test
```

Uses Node's built-in test runner (Node 18+). There are no dependencies to install. If you add a file under `js/`, also add it to the list in `sw.js` (a test checks this).

## Project layout

```
index.html        page structure
css/styles.css    styling (responsive: desktop, tablet, phone)
js/app.js         state, playback loop, panels, playbook and share dialogs
js/editor.js      mouse/touch drawing on the court
js/model.js       play data, formations, derived positions and ball possession, plain-English descriptions
js/animator.js    step timing and "what does the court look like at time t"
js/render.js      SVG for the court, players, ball, coaching lines and labels
js/geometry.js    path smoothing, simplification, zig-zags, arrowheads
js/share.js       compress a play into a URL and back
js/storage.js     the playbook (localStorage)
js/print.js       printable playbook / PDF
sw.js             offline support (service worker)
manifest.webmanifest, icons/   install-as-an-app details and icons, plus the link-preview image
vendor/qrcode.js  QR code generator by Kazuhiko Arase (MIT licence)
js/samples.js     starter plays: Give and Go, Pick and Roll, Backdoor Cut, Pass and Screen Away
tests/            unit tests for the model, animation and sharing
```

### Play format

Positions are in feet on a 50 × 47 ft half court with the basket at `[25, 5.25]`. Each step stores at most one path per player plus one ball event, and everything else is worked out from that:

```json
{
  "name": "Give and Go",
  "ballStart": "O1",
  "start": { "O1": [25, 30], "O2": [41, 21], "X1": [25, 25] },
  "steps": [
    { "note": "", "ballFirst": false,
      "moves": { "O1": { "type": "cut", "path": [[25, 30], [28, 24], [26.5, 8]] } },
      "ball": { "type": "pass", "to": "O1" } }
  ]
}
```

## Ideas for next steps

- Full-court view for press breaks and transition
- Hand-offs and "ball screen" shortcuts
- Export a play as a video/GIF or a printable sheet
- QR code in the share dialog for the gym whiteboard
- Quiz mode: pause before a step and ask "where does 3 go next?"

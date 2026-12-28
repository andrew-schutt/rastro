# ROADMAP — frontend observability, Forlorn Hope first

*What to work on since 2026-12-16, when the direction changed.*

**Rastro becomes observability for any JavaScript frontend, with a small adapter per
framework.** The first target is [Forlorn Hope](https://github.com/andrew-schutt/forlorn-hope),
the maintainer's Elm game, to learn where players click and how they play. React stays
supported, as one adapter, with no React-specific language in the core.

Until 2026-12-16 the work plan was [`VALIDATION-PLAN.md`](VALIDATION-PLAN.md): close §16's two
gates for a React UX-flow tool. It is kept as the record of that phase. Its §3.2 identity spike
is retired at run 4 ([`CORPUS.md`](CORPUS.md), "Run 4 is retired").

---

## 1. What changes

Most of the code already fits. Of `rastro-react`'s source, only `Provider.tsx`, `context.ts` and
`useTelemetry.ts` import React. Capture, forms, dwell, routes, transport and the exporters are
plain DOM code.

| Part | Before | After |
|---|---|---|
| `rastro-core` | Events, fingerprint, OTLP codec, redaction | Same role; React wording removed |
| Capture, forms, dwell, routes | Inside `rastro-react` | Move to a new framework-free `rastro-browser` |
| Transport and exporters | Inside `rastro-react` | Move to `rastro-browser` |
| `rastro-react` | The whole browser SDK | A thin adapter over `rastro-browser`, same public API |
| `babel-plugin-rastro` | Stamps React component names | An optional extra for JSX apps |
| `rastro-elm` | — | New: turns messages from an Elm port into events |
| Collector, analysis, dashboard | Flows through React screens | Kept; analysis grows game questions |
| §3.2 identity spike | Run 4 pre-registered, runner smoke-tested | Retired, record kept |

**What does not carry over to the game.** The Babel plugin cannot run on Elm. Forlorn Hope's
board is drawn with WebGL, so page-level capture sees one `<canvas>`. The game itself has to say
what a click meant, which Elm makes easy: every player action reaches `update` as a named `Msg`.

## 2. How it fits together

```
In the player's browser
┌───────────────────┐    ┌───────────────────┐    ┌──────────────────────────┐
│ Forlorn Hope (Elm)│───▶│ rastro-elm        │───▶│ rastro-browser           │
│ chosen Msg values │    │ port msg → track()│    │ page and canvas clicks,  │
│ through a port    │    └───────────────────┘    │ batching, sending OTLP   │
└───────────────────┘    ┌───────────────────┐    │                          │
                         │ rastro-react      │───▶│                          │
                         │ (React apps)      │    └────────────┬─────────────┘
                         └───────────────────┘                 │ OTLP
┌───────────────────┐    ┌───────────────────┐    ┌────────────▼─────────────┐
│ Dashboard         │◀───│ rastro-analysis   │◀───│ Collector                │
└───────────────────┘    └───────────────────┘    └──────────────────────────┘
```

Two layers, joined by session and time: the browser layer records raw clicks with no change to
the app, and the app reports what each action meant.

## 3. Events from Forlorn Hope

Names are the `Msg` constructors in the game's `src/Main.elm`. Which ones to send is decided in
phase 4.

| Event | Source | Fields | Question it answers |
|---|---|---|---|
| Canvas click | browser layer | x, y scaled 0–1 to the canvas, button | Where on the board do players click? |
| Menu and HUD click | browser layer | role, accessible name | Which buttons get used? |
| Level chosen | `ChooseLevel` | level | Which levels are attempted, in what order? |
| Unit type selected | `SelectUnitType` | unit kind | Which units do players favour? |
| Unit deployed | `DeployToLane` | lane, unit kind | Where do players send units? |
| Assault started | `StartAssault` | level, units deployed | How long do players plan? |
| Command used | `UseCommandAt` | command, tile | Which commands matter, and where? |
| Order taken back | `TakeBackOrder` | order | Where do players change their minds? |
| Pause, speed, restart | `PauseGame`, `ChangeSpeed`, `RestartGame` | speed, level | Is a level too fast, or hopeless? |
| Back to level select | `ReturnToLevelSelect` | level, time in level | Where do players give up? |
| Level won or lost | model change, not a `Msg` | level, result, duration | Which levels are too hard or easy? |
| Session and frame time | browser layer | session, frame time, visibility | Does slowness drive players away? |

`PointAtTile` and `FrameElapsed` are not sent: they fire many times a second. Win and loss are
not messages, so the game compares the model before and after `update` to report them.

## 4. Phases

Each phase is one or a few PRs here, except phase 4, which is mostly in forlorn-hope.

### Phase 1 — Record the shift in the docs

- [x] This file, and `CLAUDE.md`, `README.md` and `DESIGN.md` §1 pointing at it
- [x] Retire §3.2 run 4 (`VALIDATION-PLAN.md`, `CORPUS.md`), saying why
- [x] Mark the standing decisions this touches (§5 below)

Done when a fresh reader of `CLAUDE.md` would build toward this plan, not toward run 4.

### Phase 2 — Split out `rastro-browser`

- [x] New package: capture, forms, dwell, route, transport and exporters move from `rastro-react`, their tests with them
- [x] A plain entry point: `start({ exporter, ... })` returns `track()` and `stop()`
- [x] `rastro-react` wraps it; its public API and tests unchanged
- [x] React wording out of `rastro-core` and `SEMANTIC-CONVENTIONS.md`; the component chain becomes optional build-time stamps
- [x] The demo app still works in a real browser

Done when a page with no framework can call `start()` and see events in the console exporter.

### Phase 3 — Canvas clicks

- [x] Canvas pointer position in the conventions: x and y scaled 0–1 to the canvas, and its size
- [x] Captured by `rastro-browser` on any `<canvas>`
- [x] Checked in a real browser, not only jsdom

Done when clicking a canvas fixture produces events whose positions match the clicks.

### Phase 4 — The Elm adapter and the game

- [x] `rastro-elm`: subscribes to a named port and turns each message into a `track()` event
- [x] In forlorn-hope: a `Telemetry.elm` module with an outgoing port, encoding the chosen `Msg` values
- [x] Wrap `update` to send them, and to report won or lost by comparing the model before and after
- [x] Wire both into the game's `main.js`, dev server only, sending to the local collector
- [x] The game's `npm run check` still passes

Done 2026-12-18 (forlorn-hope PR #7). Two things the first played level showed, for phase 5:

- **Rage-click detection misreads the game.** Ordering ten footmen is ten clicks on "Deploy to
  Road lane", and the dashboard flagged it `RAGE_CLICK`. Repeated clicks are how this game is
  played, so friction rules made for web forms need rethinking before they say anything here.
  Left as it is on 2026-12-28, by the maintainer's decision: read the game's flags with this in mind.
- **A click on a disabled button is never recorded.** Browsers send no click event for one, so
  a player clicking a greyed-out Deploy is invisible to Rastro and to the game alike.

Done when a level played on the dev server shows its events in the local dashboard.

### Phase 5 — Questions the analysis can answer

- [x] A canvas click heatmap per level, one per board shape
- [x] Per level: attempts, wins, losses, quits, time to win
- [x] Where players quit: the last events before `ReturnToLevelSelect` or the tab closing

Built 2026-12-25: `GET /projects/:app/levels` and the dashboard's Levels view. It has been checked
on scripted play only, so the "done" below still waits for the maintainer's own sessions.

Done when "which level do players quit most, and what were they doing?" can be answered from
the maintainer's own sessions.

### Phase 6 — Real players

- [x] A hosted collector the game on GitHub Pages can send to (2026-12-26, `NOTES.md` "Hosting"): one password, one ingest key, for the maintainer's own play
- [x] The privacy minimum (`VALIDATION-PLAN.md` §3.4): a plain statement of what is collected, and an opt-out (2026-12-26, the game's `privacy.html`)
- [x] Session persistence and the unload path (`VALIDATION-PLAN.md` §3.3), so a reload or a closed tab neither splits nor loses a session (2026-12-26, in Rastro only: `NOTES.md`, "A session lives in a tab")
- [x] The game's bundled copy of Rastro renewed to have it, with `persist: "session"`, and `privacy.html` changed in the same release (2026-12-27, forlorn-hope PR #21)
- [x] Turned on in the production build (2026-12-26)

The work is finished, and the statement is linked from the game's level list. The "done" below
still waits for real players. Rastro cannot show that by itself: with `persist: "session"` nothing
recognises a player from one visit to the next, so a stranger's session looks like the
maintainer's. The evidence is a session the maintainer knows they did not play.

Done when real players' sessions arrive and the statement is linked from the game.

## 5. Decisions

**Decided 2026-12-27:** the game records with `persist: "session"`. A reload stays one visit, and
no lasting id is kept for the player. So returning players cannot be counted; recognising them
would need `visitor` and a new privacy statement.

**Decided 2026-12-26:** the hosted collector runs on Fly.io, one 256 MB machine that sleeps when
idle and a 1 GB volume, about $2.34 a month at most before any free allowance, plus outbound data.
Fly has no hard spending cap.

**Decided 2026-12-16:**
- React stays supported, as an adapter, with no React-specific language in the core.
- The game changes: a small Elm module reports chosen messages through a port.
- Both layers: raw browser clicks plus the game's own meaning.
- The new package is `rastro-browser`.
- §3.2's run 4 is retired, not paused.

**Standing decisions this touches:**
- *No spaghetti-taming yet* (`VALIDATION-PLAN.md` §5) waited for a first real graph. The game's
  arrived on 2026-12-26 and was unreadable, so the parts it called for are built (`NOTES.md`,
  "The flow graph folds a click"). Folding the long tail into an "other" edge still waits.
- *No funnels or segmentation yet* (`VALIDATION-PLAN.md` §5). "Which level do players quit" is
  a funnel over levels, defined by the game's own events rather than by a person picking steps,
  which was the reason for the deferral. Phase 5 builds it for levels only.
- *§16's two gates.* The identity gate measured React component fingerprints. Events an app
  names itself need no fingerprint, so it no longer blocks this path. Phase 0's question, whether
  the output changes what someone does, still stands: the maintainer is the first reader.
- *No AI until the analytics stand alone*, *Interactions are Events, never spans*, and
  *OpenTelemetry output* all hold unchanged.

**Open:**
- Which `Msg` values to send, decided at phase 4.
- Whether Forlorn Hope has players besides the maintainer. Phase 5 works on the maintainer's own
  sessions; phase 6 needs others.

# NOTES — what shipped, and every deviation from the design

This is the scaffold in [`DESIGN.md`](DESIGN.md) §19. It stands up the pnpm monorepo and gets
**all six steps of §19.4** running end to end:

```
demo-app fires an event → otlpExporter → POST /v1/logs → SQLite
   → GET /projects/:app/sessions/:id → dashboard table
```

Capture and identity are both real: clicks, SPA route changes, and the form submit/abandon
pair are picked up with zero instrumentation, and each carries a stable composite fingerprint
derived from the React component ancestry — `App>Nav|button:button|"/users/42/settings"`.
The session timeline (§13.1) renders one session on a real time axis, the flow graph
aggregates every session into the paths users actually take, and the friction layer (§10)
flags rage clicks and high-abandonment nodes. No AI — and by design the analytics stand on
their own without it (§1).

---

## Running it

Requires **Node ≥ 22.18** and **pnpm** (`corepack enable pnpm`). Two things set that floor:
pnpm 11 imports `node:sqlite` and refuses to start below Node 22.13, and the collector's dev
script runs TypeScript directly via native type stripping, which needs 22.18.

That is the floor for *developing* this repo. The published libraries declare `>=20`, which
is a claim about consuming them — they are plain compiled ESM and need neither pnpm nor type
stripping. CI covers 22 and 24.

```bash
pnpm install
pnpm -r build
pnpm -r test
```

Then three terminals:

```bash
pnpm --filter collector dev     # OTLP ingest + API   → http://localhost:4318
pnpm --filter dashboard dev     # the events table     → http://localhost:5173
pnpm --filter demo-app  dev     # the instrumented app → http://localhost:5174
```

Open **http://localhost:5174** and use it — every one of these is captured with no
instrumentation in the app:

| Do this | Emits |
|---|---|
| Click anything interactive | `ux.click` with `ux.interaction.method` |
| Click a nav button | `ux.route_change` with `ux.from_path` |
| Focus a field, then submit | `ux.form_submit` with time-to-complete in `ux.form.active_ms` |
| Focus a field, then click away without submitting | `ux.form_abandon` |

Fingerprints in the table are real derived identities. The demo deliberately leaves
`data-telemetry-id` off the form — the override matches an *ancestor*, so one there would
collapse every field inside into the form's identity.

The nav routes include `/users/42/settings`, so tokenization is visible in the table as
`/users/:id/settings`. Open **http://localhost:5173**; events appear within ~2s (it polls).
The **Flow** view is the aggregate: nodes are elements, edges are transitions labelled
`sessions × median dwell`, thickness scales with sessions, and an edge turns amber when it
leaves a node where at least half of sessions ended, and a red outline with a count marks a
node the friction layer flagged. A ranked friction list sits below the graph. The **Events**
view is the raw table —
click a `session.id` there to open that session's timeline: every step on a time axis
built from cumulative `ux.active_ms`, with the connector height proportional to the dwell — so
a long hesitation is literally the tallest gap on the page. That is §13.1's "replay-lite", and
it is the point of building this view before the flow graph.

Both Vite apps proxy to the collector, so the SDK posts to a same-origin `/v1/logs` exactly
as the README's default does, and the dashboard needs no endpoint configuration.

No backend at all? Swap the demo app's exporter for `consoleExporter()` and watch records in
the browser console.

### Useful endpoints

| Endpoint | Status |
|---|---|
| `POST /v1/logs` | **implemented** — OTLP logs in, `observedTimeUnixNano` assigned, insert |
| `GET /projects/:app/sessions/:id` | **implemented** — §13.1, via `sessionize` |
| `GET /projects/:app/events` | **implemented** — not in §19.1; step 1's table needs it |
| `GET /projects/:app/graph` | **implemented** — foldGestures → sessionize → buildGraph → detectFriction. `?minEdgeCount=` prunes rare transitions (§8) |
| `GET /projects/:app/levels` | **implemented** — not in §19.1; `ROADMAP.md` phase 5. Empty for an app that sends no `level.*` events |
| `GET /health` | implemented |

The SQLite file is `apps/collector/rastro.sqlite` (override with `RASTRO_DB`; `:memory:`
works). Delete it to start clean.

---


### Hosting

The root `Dockerfile` builds one process that takes events and serves the dashboard at `/`.
`fly.toml` runs it on Fly.io with the database on a volume. It needs two secrets:

| Variable | Guards |
|---|---|
| `RASTRO_PASSWORD` | The dashboard and every read. HTTP Basic auth; the user name is ignored. |
| `RASTRO_INGEST_KEY` | `POST /v1/logs`, as `?key=` on the endpoint. It ships in the app, so it is not a secret. |

```bash
fly apps create <name>
fly secrets set --stage --app <name> RASTRO_PASSWORD=... RASTRO_INGEST_KEY=...
fly deploy --app <name> --ha=false      # one machine: SQLite lives on one volume
```

Without those secrets the collector is open, so it only accepts connections from the computer it
runs on.

The ingest key is public, so these settings (in `fly.toml`) limit what it can be used for. Each is
off when unset, except that the first two go together:

| Variable | Limit |
|---|---|
| `RASTRO_APP` | The one `service.name` stored; other apps' events are rejected. |
| `RASTRO_ORIGIN` | The one site events may come from. With `RASTRO_APP`, also turns on the rate limits: 60 requests a minute per visitor (the SDK sends about 12) and 300 in all. |
| `RASTRO_CLIENT_IP_HEADER` | The header the host puts the visitor's address in. Without it, everyone behind the proxy counts as one visitor. |
| `RASTRO_MAX_MB` | Stored size. Past it the oldest tenth is deleted, so recording never stops. |
| `RASTRO_MAX_READ_MB` | The most one read loads, newest events first. |

`RASTRO_MAX_READ_MB` exists because reads hold everything in memory. Measured locally on
2026-12-26 with a 128 MB heap: without it, 84 MB of 8 kB events crashed the collector; at 8, it
peaked at about 160 MB. **So the dashboard covers only the newest 8 MB, roughly 13,000 events, and
does not say when older ones are left out.**

What the limits do not stop: a script can forge the origin and send fake plays at up to the rate
limits. It cannot read anything. While a flood from many addresses uses up the shared limit, real
plays are refused too. The answer then is a new ingest key, and deleting the junk.

## Implemented vs. stubbed

### Implemented

- **`rastro-core/events.ts`** — the `UxEvent` contract (§19.2) and `isUxEvent`, the Required-set
  check the collector rejects malformed records with.
- **`rastro-core/seams.ts`** — all seven swap points from §19.5, typed.
- **`rastro-core/otlp.ts`** — the OTLP/HTTP JSON logs codec, both directions. `rastro-browser`
  encodes with it under scope `rastro-browser`, or under an adapter's own (`rastro-react`); the
  collector decodes with it. It carries maps and
  a structured `body` for analysis output ([`CONSUMERS.md`](CONSUMERS.md)), which interactions
  never use: the collector narrows decoded attributes back to `AttributeValue` before
  `isUxEvent`, so ingest stores exactly what the capture contract admits.
- **`rastro-core/redact.ts`** — the §4.9 privacy requirements, both of which the conventions
  make MUST-level: `tokenizePath` (`/users/42/settings` → `/users/:id/settings`, query
  strings and fragments dropped) and `redact` for free text. `buildEvent` is the single
  choke point that applies them, so no emit path can skip redaction by forgetting to.
- **`rastro-analysis/sessionize.ts`** — group by `session.id`, order by `ux.seq`.
- **`rastro-analysis/graph.ts`** — `buildGraph`: node hits, per-session transition counts,
  median dwell per edge, and drop-off rate. Pure, order-independent, and the only place any
  aggregate number is computed.
- **Findings, typed and built, emitted nowhere.** `rastro-core/derived.ts` holds the `Finding`
  record from [`OUTPUT-CONVENTIONS.md`](OUTPUT-CONVENTIONS.md) with `isFinding` and `findingId`;
  `rastro-analysis/findings.ts` builds them from friction signals with `toFindings`. No endpoint
  returns them yet ([`CONSUMERS.md`](CONSUMERS.md) item 6). The collector refuses one posted
  back, by scope.
- **`rastro-analysis/friction.ts`** — `detectFriction`: rage clicks and high abandonment,
  ranked, plus `frictionByNode` to roll them up per element.
- **`rastro-analysis/levels.ts`** — `summarizeLevels`: for a game that sends `level.started`,
  `level.restarted`, `level.won`, `level.lost` and `level.left` with a `level` prop, how each
  attempt ended, the median time to win, board clicks per level, and the last events before a
  player stopped. The names are an app's own events, not part of the `ux.*` conventions. Shown in
  the dashboard's **Levels** view; `?app=forlorn-hope` opens the dashboard on that app.
- **`rastro-browser`** (split out of `rastro-react` on 2026-12-16, `ROADMAP.md` phase 2) —
  everything framework-free: capture, forms, dwell, routes, batching + flush lifecycle, the
  three exporters (`otlp`, `console`, `multi`), and `start()`, which wires a session, a
  transport and capture on a page with no framework. `createTelemetry` is the one `track()`
  every adapter hands out.
- **`rastro-react`** — now a thin adapter over `rastro-browser`: provider and
  `useTelemetry().track()`, with every other export re-exported under its old name. Its OTLP
  exporter keeps the `rastro-react` scope, so a React app's wire output did not change. `track()` props become attributes with string
  values redacted and reserved-namespace keys (`session.`, `url.`, `service.`, `ux.`)
  dropped, so an app cannot overwrite the Required set.
- **`rastro-elm`** (2026-12-18, `ROADMAP.md` phase 4) — `connectPort(app.ports.<name>, rastro)`
  turns each `{ name, props }` message from an Elm outgoing port into `track()`. A message that
  cannot be an event (no name, a name with capitals or spaces, props that are not an object) is
  dropped with a console warning, and a prop that is not a string, number or boolean is dropped
  alone; nothing is thrown into Elm's runtime. Re-exports `rastro-browser`. Forlorn Hope loads it
  from a rastro checkout on its dev server (`VITE_RASTRO_DIR`), since nothing is published.
- **`browser/capture.ts`** — delegated root capture (§4.1): one passive, capture-phase listener
  per event type at the document root, never per element. Emits all four interaction events,
  resolves a click to the nearest interactive ancestor, and drops inert background clicks. A
  click on a `<canvas>` is captured too (conventions 0.6), with `ux.canvas.*`: the pointer
  scaled 0–1 to the canvas's bounding box, and its size on the page. Canvas is not added to
  `INTERACTIVE_SELECTOR`, which the identity spike shares; capture checks for it first.
- **`browser/dwell.ts`** — the §4.5 clock. `ux.active_ms` only advances while the page is
  visible, so a backgrounded tab cannot inflate it, and dwell is capped at `MAX_DWELL_MS`
  so a walked-away-from-the-desk gap does not land in the data as engagement.
- **`browser/session.ts`** — the §4.5 session rule and its storage. See "A session lives in a tab".
- **`browser/transport.ts`** — batching, and the §4.4 unload path through `exportOnUnload`.
- **`browser/forms.ts`** — the submit/abandon state machine, pure and DOM-free.
- **`browser/route.ts`** — the default `RouteAdapter`: a reference-counted `history` patch plus
  `popstate`/`hashchange`.
- **`rastro-core/fingerprint.ts`** — §4.2.1: the component chain from the build plugin's
  stamps, with noise filtering, role descriptor, approximated accessible name (redacted), and
  composition with graceful degradation. It no longer reads React's fiber tree (2026-11-18,
  under the decisions below). `describeElement` returns the
  fingerprint *and* its raw parts from one pass, so identities can be re-derived later
  without re-collecting. The Opt-In attributes `ux.component_chain`, `ux.role`, and
  `ux.accessible_name` are emitted only when switched on via the provider's `optIn` prop.
- **`collector`** — OTLP decode, SQLite `EventStore`, the session endpoint.
- **`dashboard/FlowGraph.tsx`** — the flow graph in React Flow, over a hand-rolled layered
  layout (`layout.ts`). Vertical, because a user flow's long dimension is its step count and a
  browser window is wide but short — laid out horizontally the demo's ten-step flow shrank to
  an unreadable smear.
- **`dashboard`** — the plain events table (§19.4 step 1) and the real `SessionTimeline`
  (§13.1): steps on a cumulative-`ux.active_ms` axis, colour-coded by event kind, route
  changes highlighted where context moves, and `ux.interaction.method` per step. Its
  arithmetic lives in `timeline.ts`, pure and unit-tested, so the component only renders.
- **`babel-plugin-rastro`** — §4.3's build-time plugin, for Babel. Stamps
  `data-rastro-component` onto every host element at build time, as a string literal a
  minifier cannot touch. It no longer stamps the source file or attaches marks (2026-11-18). Next.js is unsupported (it compiles with SWC);
  that port is the open half of §17 #4.
- **`rastro-core/fingerprint.ts` — `attributeChain`.** The consumer. Walks the DOM for
  `data-rastro-component`, collapsing consecutive repeats (the plugin stamps every host
  element) and skipping `NOISE`. A document the plugin did not annotate has no stamps, so its
  chain is `unknown` and the fingerprint is role and accessible name alone. There is no second
  chain source, so one page cannot mix two kinds of chain.

### Stubbed — real signatures, naive bodies, TODOs naming the work

| Thing | State |
|---|---|
| `core/redact.ts` | Text redaction and path tokenization are **real**. Still missing the per-attribute allow/deny model, which is what would catch numeric PII like `{ userId: 84213 }`. |
| `session.start` / `session.end` / `session.previous_id` | Defined in the conventions, not emitted. No analysis needs them today. |
| `Interpreter` seam | Interface only, default `none`. The analytics must stand alone first (§1, §11). |

### Tests

`pnpm -r test` reports the count. None is kept here: a number that only a command can
check goes stale the first time someone adds a test without editing this file.

Coverage sits in two deliberate layers.

**Pure, no DOM** (`sessionize`, `redact`/`tokenizePath`, `sanitizeProps`/`buildEvent`,
`createActiveClock`, `createFormTracker`, `interactionMethodOf`). The DOM-facing parts of
capture are thin wrappers over these, which is what keeps the interesting logic testable
without a browser at all.

**jsdom** (`capture.dom.test.ts`, `route.dom.test.ts`), for the wiring the pure tests cannot
reach: listener registration and teardown, resolving a click up to its interactive ancestor,
dropping inert background clicks, and the history patch's reference counting. Files opt in
with a `@vitest-environment jsdom` docblock, so the pure suites stay in node and stay fast.

Both layers earn their place — checked by mutating the source and confirming a test fails.
Reading `pointerType` before `detail` (which would label every keyboard user a mouse user) is
caught only by the pure test, because jsdom's `MouseEvent` has no `pointerType` to be misled
by. Making the history patch per-adapter instead of reference-counted is caught only by the
jsdom test.

Test-only dev dependencies: `jsdom` (both packages) and `react-dom` (the renderer, in
`packages/react` only — the SDK source never imports it, so it stays out of `dependencies`
and `peerDependencies`). React Testing Library is deliberately not used: React 19 exports
`act`, and `createRoot` is enough.

`apps/dashboard/src/timeline.ts` holds the timeline's arithmetic — axis placement, gap
scaling, duration formatting — separately from the component, so the part that can actually be
wrong is unit-tested without rendering anything.

`layout.ts` is likewise separate from `FlowGraph.tsx`, so ranking, cycle handling, and
collision-freedom are unit-tested without rendering React Flow.

### Verified end to end

Driven against a real headless Chrome with genuine mouse and keyboard input, on the demo app:

- `ux.click` classified `mouse` for pointer input and `keyboard` for Enter activation
- `ux.route_change` carrying `ux.from_path`, with `/users/42/settings` stored as
  `/users/:id/settings`
- `ux.form_abandon` after focusing a field and clicking a nav button
- `ux.form_submit` with a real time-to-complete, and **no false abandon** on the way to it
- `track()` props: `plan`/`seats` stored, `owner` redacted, `ux.seq: 999` dropped
- real fingerprints from the React tree: `App>Nav|button:button|"/users/42/settings"`,
  `App>SettingsForm|input:email`, `App>SettingsForm|form`
- a driven session rendering on the timeline: a 3.5s pause before navigating, a 6.5s
  hesitation before abandoning the form, then a submit — the tallest gap being the
  hesitation, which is exactly what §13.1 exists to surface
- four sessions aggregating into an 11-node flow graph, with a 6.5s median on the
  `SettingsForm input → form` edge and a 0.75 drop-off on the form
- *(superseded 2026-11-18: the qualifier is gone)* the source-file qualifier through a **minified production build** (`vite preview`, real mouse
  and keyboard over CDP): `App>Nav@src/Nav.tsx|button:button|"/users/42/settings"` and
  `App>SettingsForm@src/App.tsx|form` off the same page — so the file tracks the innermost
  component across a module boundary rather than the entry point. `ux.source_file` matches the
  qualifier inside the fingerprint, paths are repo-relative, records claim `0.3`, and a
  `data-telemetry-id` override still emits no parts at all. `Nav` was split out of `App.tsx`
  for this: a single-file demo cannot tell "the defining file" from "the only file".
- three frustrated sessions producing `rage_click` on `id:save-profile` (max 5 clicks) and
  `high_abandonment` on `App>SettingsForm|form` (4 sessions, 100%), ranked in that order by
  sessions affected
- **conventions 0.4's form timing**, re-driven on 2026-11-03 (real mouse over CDP, dev build,
  collector on a fresh database). After focusing the email field, typing, then clicking
  Save: `ux.click` on the field at 815ms, on `id:save-profile` at 2511ms, then
  `ux.form_submit` with `ux.active_ms` 0 and `ux.form.active_ms` 2515. Focusing the name
  field and then clicking a nav button 1.2s later gave `ux.form_abandon` with 1207 and 1208,
  and 1 on the click that caused it. The gaps now sum to the session's active time. Records
  claim `0.4`.

- **phase 5, the Levels view**, on 2026-12-25 (headless Chrome over CDP, Forlorn Hope's dev server
  with its phone layout merged, `rastro-elm`, a scratch database). One session by mouse in a
  1280×800 window won The Approach, then restarted, quit and left unfinished Two Roads; one by
  touch at 390×844 quit The Approach. All 59 events arrived, touch clicks marked `touch`, with no
  page errors. The view gave exactly those endings, the right last events before each stop, and
  two separate heatmaps for The Approach (boards 920×713 and 390×234). A loss was not played; it
  is covered by unit tests only.

- **conventions 0.6's canvas clicks**, driven on 2026-12-16 (real mouse over CDP, headless
  Chrome, a plain page using `start()`, no framework). A WebGL canvas with a 300×150 buffer,
  laid out at 600×300 by CSS: clicks at its top-left corner, centre, a quarter across and three
  quarters down, and its last pixel gave `ux.canvas.x`/`y` of 0/0, 0.5/0.5, 0.25/0.75 and
  0.9983/0.9967, each with width 600 and height 300. A canvas laid out 200×100 and shown at
  400×200 by `transform: scale(2)` gave 0.25/0.25 and 400×200 for a click a quarter of the way
  into it. A button on the same page carried no position. An edge value of 0 goes on the wire as
  `intValue`, which the conventions allow.

- **phase 4, Forlorn Hope through `rastro-elm`**, played on 2026-12-18 (real mouse over CDP,
  headless Chrome, the game's dev server with `VITE_RASTRO_DIR`, collector on a scratch
  database). Choosing The Approach, ordering ten footmen, two board clicks, starting the assault
  at 2× and returning to the list after the win stored 33 events in `ux.seq` order. Each HUD
  click was followed by the game event it caused (`ux.click` on "Deploy to Road lane", then
  `unit.ordered` with unit, lane and `accepted: true`); the board clicks carried
  `ux.canvas.x`/`y` 0.25/0.5 and 0.75/0.2 on a 920×800 board; the session ended `level.won`,
  then `level.left` with stage `won`. The dashboard showed it as one session of 33 events, and
  flagged the ten deploy clicks as a rage click (`ROADMAP.md` phase 4, for phase 5). An
  eleventh deploy click, on the button disabled once the budget ran out, produced no event at
  all.

The 6.5s median on the `input → form` edge above was measured under 0.3, so it was the form's
time-to-complete, not a dwell. See "Form events carried a duration where every other event
carries a gap" below.

The hidden-tab rule in `dwell.ts` is unit-tested rather than driven in the browser — there is
no CDP command to force `document.visibilityState`. Real pointer events are browser-only too:
jsdom has no `PointerEvent`, so the DOM tests synthesize `pointerType` onto a `MouseEvent`.

---

## Decisions worth knowing about

**§3.2's run 3 failed rule 1 and passed rule 2 (2026-12-02). The call-site chain does not
ship.** Run 3 judged one candidate, pre-registered on 2026-11-20 and amended on 2026-12-01: the
stamped chain with each component qualified by the component that wrote it
(`SelectCell:View`), read from a `data-rastro-caller` stamp on component elements. It was
judged on ten commits per app that nobody had seen, under a runner frozen at `b6d2d54`. All 80
captures passed their rebuild controls and no commit was void.
- *Actual: passes rule 1.* It has fewer false merges than `attribute` (180 / 239 against 410 /
  469) and is equal on the other three axes. It beats selector path only because selector path
  fails rule 2 there, which is provisional on a hand review of 466 instances.
- *React-admin: fails rule 1.* It has 960 false merges to selector path's 0, and selector path
  passes rule 2 there. That is a trade, and a trade is not domination.
- *Rule 2 passes on both apps:* no untouched churn.

So nothing in the published packages changes. The fingerprint is still `attribute`, and the
plugin still stamps host elements only. The candidate stays in `scripts/identity-spike/`
(`src/caller-plugin.ts`, `src/call-site.ts`), with the commit selection script
(`corpus/select.ts`) and run 3's scoring (`scoring/run-3.ts`).

What the result does not show is as important as the verdict:
- **It is not evidence that the caller carries identity.** The amendment meant to hold chain
  depth equal to `attribute`'s, and it did not. On react-admin every chain that differs is
  longer, because most library elements carry no component stamp and the caller arrives as a
  name of its own. On Actual 44.6% are longer, because caller names break the runs of `View`
  that `attribute` collapses. Only 19.5% of Actual's elements differ by qualification alone.
- **React-admin was one interface counted ten times.** Every fingerprint under every strategy
  is identical across its window. Between `3:1` and `3:10` the window changed three files under
  `examples/demo/src`, and the rest landed in library packages and docs (read from the clone on
  2026-12-09, after the verdict). The selection rule counts a commit as eligible when it
  touches a build input, and for the demo the library is a build input.
- **On an unchanging interface, selector path cannot lose rule 1.** It never merges, by
  construction, and with nothing changing it never churns, so it passes rule 2 and a candidate
  beats it only with zero false merges. Run 2's report already recorded the first half. Run 3
  is where the two met. Both rules were pre-registered knowing it, and the verdict is not
  reread.

Rules 3 and 4 were scored on 2026-12-09 (`scoring/run-3-hand.ts`), from hand steps an agent
did. They change nothing above.
- **Rule 3 fails on Actual.** Two elements of the flow share a call-site fingerprint with
  another control at every commit: the new row's Date field with the register's Search input,
  and the new transaction's select cell with the category and cleared cells around it. Both are
  unnamed elements written by one component, the case "Known holes" already describes. A row
  is clear only if it is clear in both worlds of the site referee, as agreed that day.
- **Capture cannot see 6 of the 20 elements of Actual's flow.** The new row's Payee, Notes,
  Category, Payment and Deposit fields and the new transaction's Payee cell are `div`s until
  edited, so no event would be emitted for them. That is a capture limit, separate from
  identity, and it would bite a Phase 0 host built like Actual.
- **Rule 4: resolution dominates naive and anchor on Actual**, 23 correct and none wrong on 34
  vanished fingerprints. All 34 come from two edits, and the fingerprint is one that does not
  ship, so it is weak support for `IDENTITY-RESOLUTION.md`, not a pass to build on.

Both questions this left open were settled in run 4's pre-registration (2026-12-09,
VALIDATION-PLAN §3.2, "Run 4"). Depth is held equal by dropping run 3's plain-name rule, so the
qualified chain's names are the deep chain's. React-admin is kept for merges and split repeats,
with selector path reported there and not judged, and Excalidraw is added for an interface that
changes. The report is
`scripts/identity-spike/scoring/results/run-3.md`.

**Host-only stamping is blind on both corpus apps (2026-11-19, diagnosed on run 2's seen data).**
The plugin stamps a host element with the component that writes it. On Actual nearly every
component renders the `View` primitive rather than a host element, so `View` is the only owner
the DOM records: it is the nearest stamp of 2342 of run 2's 2436 merges. On react-admin the demo
composes library components, and 2268 of 2340 merges have no stamp at all. A JSX site stamped the
same way would separate at most 94 and 72, so it was dropped before pre-registration. The next
candidate is a call-site chain, which stamps component elements too and relies on props being
spread onto the DOM. That reverses the host-only rule this file and the plugin defend, and the
reversal is pre-registered with its coverage measured. Most of run 2's merge counts are also the
referee's nested-list error, so the referee is fixed first, with a recapture.
`scripts/identity-spike/scoring/results/run-2-diagnostic.md` has the numbers and the decisions.

**Identity is narrowed to one fingerprint (2026-11-18), after run 2.** The fingerprint is the
build plugin's component chain, role and accessible name: §3.2's `attribute` strategy. Cut, with
their code:
- **the fiber walk**, the fallback for apps without the plugin, by its own pre-registered test:
  once minified it had 1,199 untouched churn instances against 0;
- **the marked fiber walk** (strategy 6), which did not beat the default and read React's
  internals in production; the plugin's `markComponents` option goes with it;
- **the source file** (`@<file>`, `ux.source_file`, the plugin's `includeSourceFile`,
  `sourceFileAttribute` and `root`), which changed nothing measurable: with and without it
  scored identically on both apps. That is conventions 0.5.

The maintainer's reason for the cut as a whole: flexibility in where Rastro can be applied,
over being locked into React internals and framework tooling. An app without the plugin now gets
role and accessible name only. The costs are written down under "Known holes": same-named
components merge, and identity resolution loses its file anchor. The measurement keeps what it
needs from React's internals and the marks (`scripts/identity-spike/src/fiber.ts`,
`mark-plugin.ts`). It measures three strategies now: role + name, selector path and `attribute`.

**§3.2's first scored run failed rule 1 and passed rule 2 (2026-11-18).** Run 2 captured all
ten commits of both corpus apps. React-admin commit 3 is void because one load's entry timed
out, so 16 of 18 pairs were scored. The shipped default, attribute chain + file, beats none of
the five alternatives. It barely differs from role + accessible name alone: identical on
react-admin, and on Actual a few fewer merges for 3 more false splits. Selector paths never
merge, by construction, but they churned on untouched code at 5 of Actual's 9 pairs. What held
is the thing rule 2 tests: the default never changed fingerprint on untouched code. The
pre-registered sub-rules remove the fiber walk (1,199 untouched churn instances once minified)
and keep strategy 5 over 6.
The full report, with the referee's nested-list caveat, is
`scripts/identity-spike/scoring/results/run-2.md`. Under VALIDATION-PLAN §3.2 the next step is
fingerprint redesign. The corpus and `scoring/` are kept as the measure it is judged by.

**The collision referee uses React's `key`, which is the opposite of an identity.** §3.2
cannot produce a collision number until something decides whether two elements sharing a
fingerprint are a right merge (50 rows of one list) or a false one (two separately-written
buttons). `scripts/identity-spike/src/repeat-oracle.ts` rules on that: React stamps every array
child's fiber with the developer's key, so two elements are repeats of one another exactly
when they hang off two *different* keyed items of the *same* list.

The same rule correctly calls two controls **inside one row** distinct rather than excusing
them as "a list", which is the case a purely structural DOM heuristic gets wrong.

`key` was rejected as an identity input for good reasons — unique only among siblings, and
`key={i}` renumbers every item when one is inserted — and none of them apply to a referee that
compares elements within one page at one commit and persists nothing. Transience is free here.

**`undecided` is a verdict, and it never collapses.** React renders an unkeyed array happily,
warning only, so "no key" does not prove "no loop". Folding those pairs into either answer
would move the exact number the spike exists to establish, so they are counted separately and
inspected. `groupByRepeat` will not merge on an undecided pair for the same reason: merging on
a signal that said nothing suppresses false merges, which are the failure being measured.

**`repeated-siblings` is not transitive, and clustering by union-find silently erased the
answer.** The first `groupByRepeat` unioned every pair the referee called repeats. Given three
rows of two identical buttons, `classifyPair` correctly calls row 1's pair `distinct` — but row
1's LEFT button and row 2's RIGHT button are two items of one list, so the union dragged all six
into one group and reported **zero** false merges where the honest answer is two groups and one
false merge. The referee's best verdict was thrown away by the thing consuming it, in the
under-reporting direction, and the tests missed it because they only ever exercised that case
through `classifyPair`.

Clustering is positional now: two elements are repeats when they sit in different items of the
same list at the same position. Grouping on that composite key rather than merging pairwise is
what makes it structural — two elements of one item hold different positions, so no other pair
can drag them together.

**The position is the JSX slot (`fiber.index`), not an index among the colliding elements, and
the first version of it under-reported.** Counting a row's colliding elements and lining the
counts up merges a row holding `[X, Act]` with one holding `[Act, Y]` — both two-element rows,
so the size guard stays quiet and `X` merges with `Act` while `Act` merges with `Y`. Three
logical elements reported as two, with every escape counter silent: the under-reporting
direction again, and the size guard was only ever a proxy for the question.

`fiber.index` answers the question directly, because it is the element's position in the
children array React reconciled and a branch that rendered nothing still occupies its slot.
`{canEdit ? <button/> : null}<button/>` puts the second button at slot 1 in every row whether
or not the first rendered — so the slots separate `[X, Act]` from `[Act, Y]`, and a row that
renders only one of a pair now lands in the right column instead of being declined as
unalignable. That last case used to be an escape (`unalignedPairs`) and is now simply decided.

What remains counted is `slotSeparatedPairs`: pairs the key called repeats and the slot held
apart. It is not an escape — in a two-control list most cross pairs land there as a matter of
course — but it bounds the one way the slot can be wrong, which is a control rendered from two
JSX sites (`cond ? <button>Save</button> : <button>Save</button>`) being one logical element
that the slots split.

**The count is a range now, because a key does not prove a loop.** React stamps keys on
hand-written static siblings too, so `<section key="left">…<section key="right">` is two items
of one parent that no signal in the module distinguishes from two rows of a `.map()` — their
buttons merge, and a single number would report that as a clean right merge. `groupByRepeat`
returns `distinctElements: { atLeast, atMost }`: `atLeast` is `groups.length`, `atMost` assumes
no key is a loop and counts every element separately. The width says how much of the answer is
resting on `key`. This is the §3.2 shape — a rule pre-committed with its assumption visible,
rather than a point estimate with the assumption inside it.

That leaves `classifyPair` coarser than the grouping, deliberately. A pairwise verdict cannot
see a slot, so it still calls row 1's Edit and row 2's Delete `repeated-siblings`; the slot is
where that gets refined. The verdicts remain the per-bucket reporting §3.2 asks for, not the
clustering rule. Both now read from sites resolved **once**: `classifySites` takes the resolved
pair, so the n² verdicts and the slots come from one snapshot of the fiber tree rather than
from a second walk that a re-render could land on a different tree.

**`scripts/identity-spike` is a workspace package, not a loose script.** It renders real React
to read real fibers, so it needs the same typecheck/lint/test rig as the SDK — this is code the
spike's numbers depend on entirely. `pnpm-workspace.yaml` gains the one path rather than a
`scripts/*` glob, so nothing else under `scripts/` is swept in.

All eighteen of its tests at the time of writing were checked by mutation.
Walking to the outermost keyed ancestor
instead of the nearest, excusing two controls in one row as siblings, and merging undecided
pairs each fail exactly one test; collapsing a whole list into one group fails two. On the slot
rewrite: ignoring `fiber.index` fails four, not stopping the slot walk at the item fiber fails
eight, and collapsing `atMost` onto `atLeast` fails the two range tests.

**Reversed 2026-11-18: the source file is no longer in the identity.** §3.2's run 2 scored the
chain with and without it identically on both corpus apps, and it was cut to narrow identity to
one fingerprint (conventions 0.5, and the decision at the top of this section). The reasoning
below is kept as the record of why it went in. What it bought, separating same-named components
in different files, is now a known merge (`fingerprint.dom.test.tsx`), and what it promised as
an anchor for identity resolution is gone with it.

**The source file is in the identity, and the reason is NOT stability.** The fingerprint is
now `<chain>[@<file>]|<role>|"<name>"` wherever the build plugin annotated the document.

The tempting justification is rename-proofness, and it is wrong. Renaming a component changes
the chain, so `App>SettingsForm|form` becomes `App>ProfileForm@src/SettingsForm.tsx|form` —
still a new identity. The file does not stabilise anything it is concatenated into.

What it actually buys is **collision reduction**: a `Card` in `billing/` and a `Card` in
`settings/` produced one identity and now produce two. That matters because of the asymmetry
`IDENTITY-RESOLUTION.md` sets out — a false split is loud and repairable, a false merge is
silent and corrupts every number computed from it. The file trades a class of merges for a
class of splits, deliberately.

Its *stability* value is real but belongs to the part, not the composite: a file survives the
rename that mints a new fingerprint, which is exactly the anchor the resolution layer needs to
match old to new. Sentry's `data-sentry-source-file` exists for that reason
([`PRIOR-ART.md`](PRIOR-ART.md)).

**The conventions forced the two to travel together.** The parts invariant says an emitter MUST
emit exactly the parts that composed the fingerprint *and nothing more*, with a privacy
rationale: a part that composed the identity is already on the wire inside it, so emitting it
adds queryability rather than exposure. A source path that did **not** compose the identity
would be new exposure. So emitting the file as a diagnostic-only attribute was not available
under the spec as written — either it is in the identity and the anchor comes free, or there is
no anchor. That constraint decided the shape more than the arguments for it did.

**What it costs, written down rather than discovered later:**

- **Moving or renaming a file re-identifies everything defined in it.** A churn input that did
  not exist before.
- **Adding the build plugin to an app now changes every identity it already had data for.**
  Before this, an annotated document and a dev-mode fiber walk produced the same string, so
  installing the plugin was free. It no longer is. `fingerprint.test.ts` asserted that parity
  and passed only because its fixture omitted the file attribute — which the real plugin always
  stamps. The test now asserts what is true: the *chains* agree, the composed fingerprints do
  not.
- **The file is the innermost contributor's, never an outer one.** One file per chain entry
  would put an edit anywhere up the tree into the identity of everything beneath it, which is
  the churn `MAX_CHAIN_DEPTH` exists to bound.
- **It is not redacted**, unlike the accessible name. A repo-relative path is authored by a
  developer, never by a user, and the default 4-digit text rule would mangle `Card2024.tsx`
  while protecting nobody. The conventions make repo-relative a MUST for the matching reason:
  an absolute path leaks the build machine's filesystem.

**The path is relative to the project ROOT, not the process's `cwd`.** The plugin originally
relativized against `state.cwd`, which Babel defaults to `process.cwd()`. That was cosmetic
while the attribute was only an attribute; the moment it entered the fingerprint it meant the
launch directory chose the identity. The same `Nav.tsx` stamped `examples/demo-app/src/Nav.tsx`
built from the repo root and `src/Nav.tsx` built from the package — so CI and a developer's
machine would produce two disjoint identity sets for byte-identical code, a churn input with
nothing behind it. `state.file.opts.root` is what a bundler sets (`@vitejs/plugin-react` passes
Vite's project root and never sets `cwd`) and what the attribute has always meant; Babel
defaults it to `cwd` when nothing sets it, so a plain single-package build is unaffected.
Pinned by a test that gives Babel a `root` and a *different* `cwd`.

**How pinned that root is depends on the toolchain, so there is a `root` option too.** Babel's
`root` falls back to `cwd`, and the first version of this note implied the bundler always
rescues that. Vite does, but incidentally: its root is where `index.html` is resolved from, so
a build launched from the wrong directory *fails* rather than stamping a different path —
checked by running one, which errors in Rollup rather than emitting
`examples/demo-app/src/Nav.tsx`. Nothing anchors a plain Babel, babel-loader, or Next build the
same way, and that is where the launch directory still picks the identity. `RastroPluginOptions.root`
takes precedence over both, and the demo config pins it — belt and braces there, since Vite
already holds, but it is the pattern the §17 #4 Next port needs and the identity should not
rest on an invariant belonging to something else.

**Two things the path must never be, both enforced by dropping the attribute rather than
stamping it.** `relative()` returns the host's separators, so an un-normalised Windows build
stamps `src\Nav.tsx` where CI stamps `src/Nav.tsx` — byte-identical source, two disjoint
identity sets, which is the exact failure the root fix was for and it survived that fix. And a
file outside the root comes back as `../../shared/x.tsx` (launch-relative again) or, across
Windows drives, absolute — which the conventions forbid outright. `toStampedPath` normalises
the first and refuses the second, leaving that element with the plain chain an unannotated
build would give it. It is split from `sourceFilePath` and takes the separator as a parameter
because CI is Linux-only: `relative()` there cannot produce a backslash or a drive letter, so
a guard written against the host's own output would ship untested.

**None of this is measured.** Whether the merges it prevents outnumber the splits it causes is
exactly what [`VALIDATION-PLAN.md`](VALIDATION-PLAN.md) §3.2 runs — and with-file and
without-file are now two strategies over one corpus rather than an argument.

**Conventions 0.3 is the first non-additive change to stored data.** The Required *set* did not
move, but the format of a Required attribute did, so 0.2 and 0.3 records do not join on
`ux.fingerprint`. `UX_CONVENTION_VERSION` moves to `'0.3'`, which also closes the gap where the
code claimed `0.1`. The emitter still gates the parts behind the provider's `optIn` — the 0.2
behaviour it never adopted — which is conformant, since Recommended attributes may be omitted,
and still a deviation worth knowing about.

Done now rather than later on §3.3's reasoning: nobody depends on `0.0.1` and no production data
exists to migrate. This is the cheapest this change will ever be.

**The build plugin deviates from §4.3's sketch in two ways.** §4.3 describes "a Babel/SWC
plugin that injects `displayName` and source location `(file:line)`". Neither is what shipped.

*It writes DOM attributes, not `displayName`.* Injecting `displayName` would make the runtime
fiber walk minification-proof while leaving it a fiber walk — still reading React's private
internals, still React-only. Writing attributes lets identity be derived from the DOM instead,
which removes the internals dependency entirely and would work for any framework with its own
annotator. §4.3's own framing ("the actual way to get `<Action>`-level meaning without asking
developers to wrap every element") is better served by the attribute, since that is also what
`data-telemetry-id` already reads.

*It records the file, not `file:line`.* A line number changes every time anything above it is
edited, so `file:line` would churn on almost every commit — the opposite of a stable anchor.
The file alone is what survives a rename, which is the property that made source location
worth capturing.

**Host elements only, never component elements.** An attribute on `<SaveButton />` becomes a
*prop*: a component that does not spread props onto a DOM node drops it silently, and one that
spreads onto a non-DOM target can warn or break. Host-only is also sufficient — every
component that renders anything eventually renders a host element, so DOM nesting reproduces
the chain without ever touching a component's props.

**Both decisions above are reopened, on evidence from the first corpus app.** The sufficiency
argument is wrong for design-system apps. A component that renders only *other components*
(`<View>`, `<Button>`) writes no host element of its own; the host elements it causes are
written in the primitive's file, so they are stamped with the primitive's name. DOM nesting then
reproduces the design system's structure, not the app's.

Seen in the §3.2 build check on Actual Budget (`actualbudget/actual@e82ea4d`, 2026-10-30), with
`rastro-core`'s own `fingerprint()` run on four screens of the production build: most
interactive elements' attribute chain is the single segment
`View@packages/component-library/src/View.tsx`, and on the Budget screen none of 81 interactive
elements carries a stamp of its own. Two causes stack — app components that compose primitives
leave no stamp, and Actual's buttons are rendered by react-aria from `node_modules`, which is
never annotated. What survives is mostly role + accessible name with `View` in front.

The same elements walked through the fiber tree name the app's components
(`Settings>Page>SettingsNav>SettingsNavLink`) — Actual ships with identifier mangling off, so the
names survived. But the four chain slots fill with library internals as often as not:
react-aria's published build exposes bundler-hashed names
(`$05a50f7d78b03ad9$export$8c610744efcf8a1d`) that are not stable across a dependency upgrade,
which is churn on untouched components — the thing rule 2 requires to be zero. And in an
ordinary minified build the names are gone entirely, which is why the plugin exists.

So neither shipped strategy is adequate on this app, and they fail in opposite ways: the
attribute chain is stable and nearly empty; the fiber walk is informative and unstable. The
candidate that keeps what each gets right — the plugin **marks first-party components** with
build-time string literals, and the fiber walk counts **only marked components** — is the
`displayName` design rejected above, refined to skip unmarked fibers. The two reasons it was
rejected still stand as its costs, unrefuted: it reads React's private internals in production,
not only as a dev fallback, and it is React-only. What changed is that the alternative those
reasons favoured turned out to carry little identity in the kind of app most production React is.

It is **not adopted.** It is pre-registered as a strategy in
[`VALIDATION-PLAN.md`](VALIDATION-PLAN.md) §3.2 rule 1, and becomes the default only if it wins
there.

**The prediction, written before the corpus is measured.** Not blind — the observation above was
made on a sample of four screens before this was written — but committed before any rule is
scored:

- On Actual, the attribute chain with file will separate few elements that role + accessible
  name alone does not. Most of what distinguishes its fingerprints is the name.
- Rule 4's **anchor** proposer will be weak on Actual under the attribute chain, because the file
  it anchors on is `View.tsx` for most elements.
- The react-admin demo, chosen as the design-system case, will show the same degeneration at
  least as strongly. If it does not, this note has misread why Actual degenerates.

If the measured corpus contradicts any of these, that is recorded here against it, not quietly
corrected.

**The third prediction, checked on a sample: it holds, more strongly than predicted.** The
react-admin demo's build check (`marmelab/react-admin@7845c81`, `examples/demo`, 2026-10-30)
ran the same way as Actual's: `rastro-core`'s own functions on five screens of the production
build. This is still a sample, not the measured corpus, so it settles nothing in §3.2.

- Actual degenerated to the chain `View`. The demo mostly degenerates to **no chain at all**. On
  the four list screens (Orders, Customers, Products, Reviews), 72–93% of interactive elements
  have no stamp on themselves or any ancestor, so their fingerprint is role + accessible name
  and nothing else. The demo's own source writes almost no host elements: the bundle audit
  finds 63, every one correctly stamped. Everything else is MUI's or react-admin's.
- The Dashboard shows the opposite failure. One `<div>` written in `Dashboard` wraps the whole
  page, so 129 of its 151 interactive elements share the single chain `Dashboard`.
- The unmarked fiber walk fills all four slots with MUI internals
  (`Button>Button>ButtonBase`, `ListItemButton>ButtonBase>LinkWithRef`), and the demo's own
  components never reach the window.

One approximation of the marked fiber walk, labelled as such: filtering each element's full
fiber ancestry to component names declared in the demo's source gave every interactive element
on Orders and Products an app-only chain (`OrderList>TabbedDatagrid>Table>CustomerReferenceField`),
with 12 distinct chains per screen. Matching by *name* cannot tell the demo's `Menu` or `Table`
from a library component with the same name. Marking by identity exists to avoid exactly that,
so this shows the information is there to recover, and nothing about how well strategy 6 will
recover it.

Two harness decisions this check forced are now fixed in §3.2: stamping is scoped to the app's
own source, and strategy 3 is measured with mangling on.

**Strategy 6 is built (2026-11-01), and not yet measured.** Building it settled three things
§3.2's definition does not spell out. All three were settled before any corpus number:

- **What gets marked.** Every component that owns JSX of any kind, by the plugin's existing
  naming rule. That includes the composers that write no host element, which is the point:
  on the fixture, renaming `PreferenceRow` moves strategy 6 and leaves 4 and 5 blind. The
  mark is a `Name.__rastroMark = { name, file }` statement after the declaration, like a
  `displayName` assignment, so the component's own syntax is untouched for the React
  Compiler and Fast Refresh.
- **Seeing through `memo` takes `fiber.elementType`.** The mark sits on the binding the
  developer named, which for `memo(...)` is the memo object. Without a comparator, React
  renders one fiber whose `type` is the inner function and whose `elementType` is the memo
  object (checked against React 19), so the walk reads `elementType` when `type` carries no
  mark. Otherwise it unwraps exactly as `componentChain` does.
- **A duplicate inherited from strategy 3.** `memo(Inner, compare)` around a separately
  declared `Inner` is two fibers that both resolve to `Inner`. Both walks count it twice.
  The walk keeps that rather than diverging from the strategy it is defined against.

The continuity fixture now carries a stand-in library (`vendor/`, compiled without the
plugin), and its `library-upgrade` scenario renames a library-internal component. Only
strategy 3 moves. That is what tells 6 apart from 3 on an app we wrote. The end-to-end test
runs every authoring pattern through the real plugin, React and React Compiler.

**Both build checks counted a narrower set of elements than capture emits events for.** The
spike carried its own interactive selector, missing `label`, `summary`, `[data-telemetry-id]`,
three ARIA roles, and any positively `tabindex`ed element. The element counts and percentages
above come from that set. It is now `rastro-core`'s `INTERACTIVE_SELECTOR`, shared by capture
and the spike, so the measured corpus counts the elements Rastro actually identifies.

**`babel-plugin-rastro` breaks the `rastro-*` naming on purpose.** Babel resolves the
shorthand `plugins: ["rastro"]` to `babel-plugin-rastro`; matching the ecosystem convention is
worth more than matching the sibling packages.

**`exactOptionalPropertyTypes` is off in `packages/babel-plugin` alone.** Babel's published
node types declare optional properties without `| undefined`, so every call into
`@babel/types` is rejected under the repo-wide flag. Casting at each boundary would spread the
problem instead of containing it, and nothing in this package crosses into the SDK.
`@babel/types` is also pinned to `^7` to match `@types/babel__core` — a v8 resolution puts two
incompatible node type systems in the same file.

**`UxEvent` is a superset of §19.2.** The plan's snippet predates SEMANTIC-CONVENTIONS.md and
omits five attributes the spec defines: `ux.from_path`, `ux.component_chain`, `ux.role`,
`ux.accessible_name`, and the `ux.convention.version` resource attribute.
They are added as optional members, each tagged `[SPEC]`. Every Required attribute matches §19.2 exactly, so
nothing that conformed before stops conforming.

**`Step` / `Session` / `FlowGraph` live in `rastro-core/shapes.ts`, not in `rastro-analysis`.**
§19.3 declares them beside the functions that produce them, but `seams.ts` types
`GraphBuilder` and `Interpreter` in terms of them and `core` must never depend on `analysis`.
`rastro-analysis` re-exports them from `sessionize.ts` and `graph.ts`, so the import paths
§19.3 documents still hold.

**`NOISE` is wider than §4.2.1's regex.** The spec anchors `^Provider$`/`^Consumer$`, which
only match React's own `Context.Provider` displayName — and in React 19 a context provider's
fiber type is the context object, yielding no name at all, so the anchored form is nearly
dead code. Every real wrapper is named `ThemeProvider`, `AuthProvider`, `QueryClientProvider`
— or `RastroProvider`, which was landing in the chain of every fingerprint in the host app.
Matching the suffix is what the rule was plainly reaching for.

**`accName` does not take text content from containers**, where §4.2.1 takes it from any
element. Applied to a `<form>` the spec version produced
`App>SettingsForm|form|"Profile Display name Email Save Profile A button w"` — unstable (any
label inside re-fingerprints the form), a wider PII surface, and not an accessible name in
any real sense. W3C accname, which §4.2.1 says it is approximating, restricts name-from-
content to specific roles; this is that rule, tag-shaped. Author-supplied labels
(`aria-label`, `title`, `alt`) are still honoured on any element.

**The fingerprint parts became Recommended in conventions 0.2.** `ux.component_chain`,
`ux.role` and `ux.accessible_name` were Opt-In; they are now Recommended and default-on, under
a new invariant — emit exactly the parts that composed the fingerprint, and nothing more. The
reasoning that unblocked it: those values are *already* on the wire, concatenated inside the
Required `ux.fingerprint`, so emitting them separately adds queryability rather than exposure.
The paragraph below describes the 0.1 behaviour and is kept because it is why the parts were
gated in the first place; the invariant is what retires that concern rather than trading it
off. What is NOT yet implemented is the emitter change itself — the provider still requires
`optIn`. See [`IDENTITY-RESOLUTION.md`](IDENTITY-RESOLUTION.md) for what the parts are for.

**The Opt-In attributes are off by default (conventions 0.1 behaviour, still what the code does).** The conventions mark `ux.component_chain`,
`ux.role`, and `ux.accessible_name` as "captured only when explicitly enabled", so the
provider takes an `optIn` prop and emits nothing extra without it. The demo turns on
`componentChain` and `role`, and leaves `accessibleName` off — it is redacted, but it is the
closest thing to page content that leaves the browser.

**`Step` gained `eventName` and `interactionMethod`**, which §19.3 does not have. §13.1
requires the timeline to show `ux.interaction.method`, and a timeline that cannot tell a click
from a route change is not readable — so §19.3's `Step` cannot render the view §13.1
specifies. Adding them keeps the load-bearing rule intact ("the OTel envelope stops at
sessionize; downstream works on flat types, not raw records"); the alternative was the
dashboard reaching back into raw OTel attributes, which breaks it.

**`FlowEdge.count` is sessions, not traversals.** §19.3's field comment says "how many
sessions made this A→B transition", so a session bouncing A→B→A→B contributes 1. Edge weight
then answers "how common is this path across users" rather than letting one hammering user
dominate. `medianMs` still samples every traversal — more samples, better median. The two
readings are genuinely in tension in §19.3, which also says "walk consecutive step pairs →
tally edges"; the field comment won because it is the more specific statement.

**`dropoffRate` is a property of `from`, reported on every edge leaving it**, so all of a
node's outgoing edges carry the same number. That is what §19.3 specifies. It is redundant on
the wire and arguably belongs on `FlowNode` — worth settling before the shape ossifies.

**`labelFor` parses the fingerprint, which the conventions say consumers SHOULD NOT do.** The
distinction relied on: nothing it produces feeds a metric or a join. `FlowNode.id` stays the
whole fingerprint and everything is keyed on that; `labelFor` only decides what text sits
inside a box, and falls back to the raw fingerprint on anything unfamiliar.

*(The stripping below was removed 2026-11-18 with the qualifier: no fingerprint carries a file
now, and no stored data predates that.)* That fallback is the reason the source-file qualifier
was stripped by a pattern anchored on a source extension and not at the first `@`. Only a build-annotated chain carries an `@<file>`;
on the fiber-walk path the segment is a raw `displayName`, which is arbitrary developer- or
library-supplied text, and cutting `Connect(@app/Widget)` at the `@` labelled the node
`Connect(` — the promise of degrading to something unfamiliar rather than truncating it, broken
in the one case it exists for.

**Two components of one name still render one label, and that is left alone.** The whole point
of the qualifier is that `billing/Card.tsx` and `settings/Card.tsx` are different identities,
yet an unnamed element in each renders as `Card input:email` in both boxes. The distinction is
recoverable only by hovering (`FlowGraph.tsx` puts the fingerprint in `title`). Putting a path
back in the box was considered and rejected when the qualifier was added — it is noise on every
node to disambiguate a minority — and making the label depend on which *other* nodes are on
screen would mean one fingerprint labelled two ways in two views. Worth revisiting only with a
real corpus showing how often it actually happens.

**Two friction signals, where §19.4 step 6 says exactly one.** A deliberate call, not an
oversight. §10's own advice is to under-invest in inventing signals and over-invest in
*ranking* them (§11) — and ranking is undefined with a single kind. Two forced the real
question: `magnitude` is kind-specific (clicks vs. drop-off percentage) and must never be
compared across kinds, so `frictionByNode` ranks on sessions affected, the one number that
means the same thing for both. The cost is that `high_abandonment` partly restates what the
flow graph already showed, and that it is inherently an aggregate signal squeezed into a
per-session shape. If the friction list ever needs trimming, that is the one to cut.

**Rage detection sees through derived events.** Only a route change breaks a run. Clicking a
submit button emits `ux.click` *and* `ux.form_submit`, so treating every non-click as a break
made rage clicking a submit button — the likeliest place for it — undetectable. Found by
driving it in a real browser, not by a unit test.

**Three files in `packages/browser` (`packages/react` until 2026-12-16) are not in §19.1's list**: `dwell.ts`, `forms.ts`, and
`route.ts`. Capture would otherwise be one 400-line file mixing four concerns, and each of
these has one job. `forms.ts` and `dwell.ts` being separate is also what makes them pure and
testable without a DOM.

**Abandonment is detected from clicks, not from `focusout`.** Two failure modes rule
`focusout` out on its own. On macOS, clicking a non-focusable element blurs the field without
focusing anything, so `focusin` never fires and the departure is missed entirely. And a
`focusout`-only rule fires a *false* abandon on the way to submitting, because clicking the
submit button blurs the field before `submit` arrives. Keying off the click's own target —
"did this click land inside the active form?" — avoids both with no debounce timer. A click
can only ever *end* a form episode, never start one; only focus starts one, because a click
is not evidence the user began filling anything in.

**Form events carried a duration where every other event carries a gap (fixed in conventions
0.4).** Through 0.3, `ux.form_submit` and `ux.form_abandon` put time-to-complete in
`ux.active_ms`, while the spec's own attribute table defines `ux.active_ms` as the dwell before
the event. Every consumer reads the attribute table's meaning. The graph medians it per edge,
the timeline sums it into its time axis, and rage detection compares it with a window. So the
time spent inside a form was counted twice: once in the dwells of the clicks inside it, and
again on the form event. Under 0.3, the `input → form` edge's "median" was a fill-in duration,
and a timeline ran longer than the session. Form events now carry the real gap in
`ux.active_ms`, and time-to-complete moves to `ux.form.active_ms`. Nothing in the analysis
reads the new attribute yet. It is kept because time-to-complete is the number a designer asks
about a form. The analysis does not migrate stored 0.3 form records, which is safe only because
no 0.3 data exists outside development databases. Delete a local `rastro.sqlite` from before
this change. Found while building a walkthrough of the pipeline, not by a test.

**A missing `ux.active_ms` is unknown, not 0.** `sessionize` used to default it to 0 so that
`Step` stayed total, and a test pinned that choice. A 0 is a measurement nobody took. It
pulled edge medians toward zero, drew as an instant on the timeline, and would have let any
three clicks with no reported timing count as a rage click. `Step.activeMs` and
`FlowEdge.medianMs` are now optional. The median uses only the traversals that reported a
dwell, and an edge without any has no median (its label drops the time). Rage detection never
extends a run with an untimed click. The timeline adds nothing for an untimed step and labels
its gap `?`, so its total under-counts rather than inventing time. The conventions'
"Minimum for analysis" claimed no metric read a Recommended attribute. That was never true of
timing, and it now says so.

**A session that ends on a submit did not drop off.** `dropoffRate` and `high_abandonment` both
counted every session on the node it *ended* on, and a submit carries the form's fingerprint.
So a user who completed a form counted toward that form's abandonment. That is the likeliest
ending, because submitting is often the end of the task. A form that does a full-page post
reloads, and with per-page-load sessions every such submit ends its session. In a six-session
example, a form two of three users submitted was flagged at "67% abandonment". Both now go
through one `dropoffStep`, which returns nothing for a session whose last event is
`ux.form_submit`, so the two cannot disagree. The node's `reached` still counts the submitters,
so the rate reads "of everyone who got here, how many gave up here". Only a submit counts as a
completion, because it is the one outcome the conventions name. A session that submits and
then lands on a success page still drops off at that page, which is §12's legitimate finish,
and telling those apart needs a per-app completion signal. Submit and abandon still share one
node; that is a separate problem, and this change does not need it fixed. The drop-off figures
under "Verified end to end" were measured before this rule.

**`GET /projects/:app/events` is not in §19.1.** §19.4 step 1 calls for a dashboard that
renders stored events as a plain table, and nothing in the documented API returns them.

**The OTLP envelope is hand-rolled.** §19.6 says not to, and it is right — the official
`@opentelemetry/exporter-logs-otlp-http` should become the default. It is hand-rolled here to
keep commit #1 dependency-free and the wire shape legible while the collector was written
against it. Before that swap, verify §19.6's two caveats: page-unload flushing, and bundle
size against the §4.7 budget.

**Events are stored as JSON in one column.** Indexed columns beside it are only for querying.
Adding an attribute needs no migration, and §19.2 stays the single source of truth for the
record's shape. This is also exactly the thing that does not scale, which is the pressure
toward ClickHouse in §8.

**`ux.event_id` is the SQLite PRIMARY KEY**, so ingest is idempotent on retry (§4.4).
Verified: replaying a batch stores nothing new.

---

**The flow graph folds a click and the app event it caused, and draws loops quietly
(2026-12-26).** `VALIDATION-PLAN.md` §5 deferred this until there was a real graph to judge by.
The first one, two plays of Forlorn Hope, was 20 nodes and 29 edges, and unreadable. It had two
causes, and neither was the popular paths:

- *Every action was two nodes.* The browser records the click, the game reports what it meant, and
  repeating the action is a cycle between them: 46 of the 47 clicks. `foldGestures`
  (`rastro-analysis`) drops the app's event when it follows the click within 50 ms and is the
  event that usually follows that control. The time limit is ours: the 46 measured gaps were 0 to
  6 ms, and the nearest unrelated event came after 1,220 ms. The click is the one kept, because it
  says which control, and a rarer outcome of the same control keeps its own node. It applies to
  `/graph` only. Friction is computed on the same folded sessions, so a drop-off names a node that
  exists; rage clicks come out identical.
- *Edges that do not go down crossed everything.* `layout.ts` now routes them through the gaps
  between rows and a lane beside them. Loops are thin and unlabelled until a box is tapped.

`FlowNode.starts`, new and optional, says how many sessions began at a node. The layout needs it:
in a game everybody returns to the level list, so no node lacks an incoming edge, and the graph
used to hang from whichever id sorted first.

Pruning is a control on the page, off by default, and says how many arrows and boxes it hides. It
filters in the browser, because a graph pruned by `?minEdgeCount=` cannot say what it lost. On the
two plays there is nothing to prune: after folding, no path is shared by both.

---

**A session lives in a tab (2026-12-26, `ROADMAP.md` phase 6).** This is the §4.5 rule, which was
unwritten until now: a session lives in one tab, continues across reloads
with its `ux.seq`, and ends after 30 minutes without an event (`sessionIdleMs`). The 30 minutes is
the usual default, not a measurement. It applies to a page left open too, so an SPA tab that never
reloads still gets a new session the next morning.

- **A page takes over a stored session only if the last page marked it left**, on `pagehide`.
  Duplicating a tab copies its sessionStorage, and without the mark both tabs would hand out the
  same `ux.seq` for one session, which corrupts the order everything depends on. Splitting a
  session is the cheaper mistake.
- **`persist` has three settings.** `visitor` is what the conventions ask of `ux.anonymous_id`;
  `session` gives reloads without recognising anyone later; `none` is the old behaviour.
- **`ux.page_id` was added because persistence broke the Levels view without it.** Clicks on the
  level list after a reload would have joined the attempt the reload ended, as the last things the
  player did. An attribute was chosen over a page-load event, which would have put a box in every
  flow graph.
- **`Exporter` grew an optional `exportOnUnload`**, so existing exporters stay valid. `otlpExporter`
  sends a beacon there, which needs no CORS preflight, and falls back to `fetch` when the beacon is
  refused or headers are set.
- **Form abandonment was queued after the last flush.** The transport's `pagehide` listener ran
  before capture's, so the event waited for a `visibilitychange` that never comes when the tab was
  already in the background. Anything queued after `pagehide` now goes at once.

Driven on 2026-12-26 in headless Chrome over CDP, against a collector on another origin with a key
and the hosted limits: a reload, and a return from the back/forward cache, gave one session
numbered 1 to 4; a page whose clock was 31 minutes on started a new session for the same visitor; a
tab opened with copied storage got its own session; and a form abandoned by closing its tab arrived
8 times out of 8, both from a tab in view and from one in the background. The same drive on the
code before this, from the background: 0 out of 8. That drive was Chrome only.

On 2026-12-28 the built game, with the same Rastro, was driven in Playwright's WebKit (desktop and
an emulated iPhone) and Firefox. A reload kept the session and its numbering, and the last actions
before leaving a page or closing a tab arrived 5 times out of 5 each. Tabs were closed by
`window.close()`: Playwright's own close never tells the page, so it cannot test this. In WebKit
even that did not fire `pagehide` on a bare page (0 of 8), only `visibilitychange` (8 of 8).
Queued events survive that; a form abandonment, which is recorded on `pagehide`, may not. Real
Safari and real phones are still untried.

## Known holes that will bite

- **Abandonment rates are pooled across deploys.** `high_abandonment` divides sessions that
  ended on an element by sessions that reached it, over everything in the window, whatever
  `service.version` they ran. Each signal now carries the version of the step it fired on, but
  that dates the occurrence, not the rate: a deploy can inherit a rate it never had on its own
  (pinned by a test in `friction.test.ts`). Nothing computes a rate per version. It matters the
  moment anyone asks "did this deploy change abandonment", which is the question
  [`CONSUMERS.md`](CONSUMERS.md) item 6 hands to consumers.
- **Analysis output is not OpenTelemetry.** [`CONSUMERS.md`](CONSUMERS.md) makes OTel the
  output format for every consumer. `GET /projects/:app/graph` and `/sessions/:id` return
  bespoke JSON, and the dashboard reads that. It is a deviation until an output vocabulary
  exists. That waits behind both gates, so nothing changes yet.
- **A level's `unfinished` attempts mix three things**: a closed tab, a reload, and someone still
  playing. So the Levels view keeps them out of `quit`. Since conventions 0.7 a reload can be told
  apart, because the session goes on under a new `ux.page_id`, but nothing reports it separately yet.
- **A game that restores its level after a reload counts as two attempts**, the first
  `unfinished`. Forlorn Hope does not restore one.
- **Time to win is clock time.** App events carry no `ux.active_ms`, so pauses and time in another
  tab count toward it, and 2× speed shortens it.
- **Heatmap positions are places on the canvas, not tiles.** Boards are grouped by width over
  height to one decimal, because the game fits its camera to the window. The heatmap does not
  draw the level under the clicks.
- **A session can still split where nothing went idle.** A page that ends without `pagehide` (a
  crash, or a phone discarding a background tab) never marks its session as left, so the next load
  starts a new one. That is the price of not merging duplicated tabs. Two tabs are always two
  sessions, and events are the only activity: half an hour of watching without a click ends one.
- **`ux.anonymous_id` is stored in the visitor's browser by default** (`persist: 'visitor'`), and
  Rastro asks nobody. Whether that needs a notice or consent is the app's to settle.
- **Path tokenization is a heuristic, and it has a real blind spot.** It recognizes the
  *shape* of identifiers, so numbers, UUIDs, hashes, emails and nanoids are caught. It cannot
  catch `/users/johndoe` or `/posts/my-divorce-settlement`, because nothing distinguishes
  those from `/docs/getting-started`. The fix is the `RouteAdapter` seam (§4.6) — a router
  knows its own pattern and hands you `/users/:userId` with no guessing. Both gaps are
  asserted in `redact.test.ts` so they stay visible decisions rather than silent holes.
- **Numeric `track()` props are not redacted.** Only strings go through the Redactor, because
  the default text rule is "4+ consecutive digits" and applying it to numbers would destroy
  legitimate metadata (`{ durationMs: 4200 }`) while catching numeric PII only by accident.
  `{ userId: 84213 }` needs the §4.9 allow/deny model.
- **A collector without `RASTRO_PASSWORD` and `RASTRO_INGEST_KEY` is open** to anyone who can
  reach it. That is the local default; `NODE_ENV=production` refuses to start that way.
- **A hosted collector has one password and one ingest key for every project,** no limit on how
  fast either can be tried or used, and no retention limit on the database.
- **A failed send is dropped.** There is no retry (§4.4), and an unload beacon cannot even report
  that it failed: a collector that refuses it, or a blocker that eats it, loses it silently.
- **Submit and abandon of one form are one node.** Nodes are keyed on `ux.fingerprint` alone,
  and both form events carry the form's fingerprint. So the graph has one `SettingsForm form`
  node whose `hits` add completions to abandonments. An edge into it cannot say which outcome
  followed, and its median mixes the time before a submit with the time before giving up. The
  timeline tells them apart (`kindOf` reads `eventName`), but the flow graph and the friction
  roll-up, which also groups by fingerprint, cannot. Drop-off no longer suffers from this:
  a session ending on a submit is not counted as dropping off (see the decision entry), so the
  merged node's rate counts only real abandonments. The likely fix is to key form-outcome
  nodes on `eventName` as well. That changes what a node *is*, and it is a separate decision.
  Not asserted in a test yet.
- **Without `babel-plugin-rastro`, there is no component chain.** Since 2026-11-18 the SDK
  reads nothing of React's at runtime, so an app installed without the build step gets role and
  accessible name alone, with the chain `unknown`. **Next.js is in that position until the SWC
  port exists** (§17 #4). Before the cut, such an app got a fiber walk that minification
  destroyed (`vr>Tr>br|…` on the demo's minified bundle) and that run 2 measured churning on
  untouched code.
  **In design-system apps the stamped chain carries little** even with the plugin: it
  degenerates to the primitive (`View`) or to nothing. Run 2 measured it: the chain barely
  changes what role and accessible name already say.
- **Distinct elements that share a component and a name merge.** Run 2's real case: unlabelled
  toolbar icon buttons in one component are one identity. Asserted in
  `fingerprint.dom.test.tsx` and `fingerprint.test.ts`. The open fix is redesign (VALIDATION-PLAN
  §3.2's outcome).
- **Same-named components in different files merge, since conventions 0.5.** A `Card` in
  `billing/` and one in `settings/` stamp the same name. The source-file qualifier separated
  them until it was cut. Asserted in `fingerprint.dom.test.tsx`.
- **i18n and copy edits cause false splits.** Same button, new text, new fingerprint. §4.2.1
  accepts this cost knowingly: dropping the name would merge the forty buttons saying "Save".
- **`data-telemetry-id` matches an ANCESTOR.** Putting one on a container collapses every
  element inside it into the container's identity. That is per §4.2.1 and it is a useful
  escape hatch, but it is a foot-gun on a `<form>` or a layout wrapper.
- **The `history` patch does not see everything.** Next's App Router can change what the user
  sees without a `pushState` this can observe (§4.6). Each router wants a real `RouteAdapter`,
  which would also retire `tokenizePath`'s blind spot by reporting the route pattern directly.
- **The click handler's cost is measured only on a clean layout.** The derivation runs
  synchronously, and measured at ~0.0015 ms per call on the demo app (see `describeElement`).
  `accName` reads `innerText`, though, so a click against a dirty layout would force a reflow
  that measurement never saw. The fix, if a large app shows the jank §4.7 warns about, is to
  take the cheap DOM facts synchronously (`ux.seq` MUST stay in gesture order) and defer only
  the derivation to `requestIdleCallback`.
- **The graph loads every event into memory.** `GET /projects/:app/graph` caps at 50k events
  and aggregates in Node. That is the honest ceiling of "store the record as JSON and read it
  all back", and it is exactly the pressure toward ClickHouse §8 describes — not something to
  fix with a bigger cap.
- **Friction is evidence, never a diagnosis (§12).** A rage click is as easily a slow network
  or an unresponsive handler as a confusing control; an exit point may be where the task
  legitimately finishes. The UI says so; any future AI layer must too.
- **Ranking is half-built.** §11 wants `Impact × Confidence × Frequency`; this has Frequency
  only. Confidence in particular is theatre until it is calibrated against a measured
  outcome, which is why no number pretends to it.
- **Spaghetti-taming is partly done.** Click-and-event pairs fold into one step, loops are drawn
  quietly, and the dashboard can hide paths few sessions took (the decision entry on the flow
  graph). §8 also wants the long tail folded into an "other" edge rather than hidden; that waits
  for enough players to have a long tail.
- **A click whose usual event is missing looks like any other.** The flow graph folds a click and
  its usual event into one box, so if "Pay" normally reports `order.placed` and sometimes reports
  nothing, the graph does not show the difference. A *different* event does show, as its own box.
  The Events table and the timeline always have both records.
- **Dead clicks are dropped, not recorded.** A click resolving to no interactive target is
  ignored. Those are the raw material for §10's dead-click signal, which needs state-change
  observation to tell "clicked nothing" from "clicked something that did nothing".

These are ordered by how much each hurts the product. [`VALIDATION-PLAN.md`](VALIDATION-PLAN.md)
re-orders them by a different axis — which of them block a de-risking gate — and only two do.

## Doc nits

- `docs/demo.gif` is recorded. It is a live capture: the dashboard is screenshotted in one
  headless browser while the demo app is driven in another, so the graph in it grows from real
  use rather than being posed. Re-record with `scripts/record-demo.mjs` if the view changes.
- §19.3's pipeline sketch says transport posts to `POST /events`; §19.4 and §19.6 both say
  `/v1/logs`, which is what is implemented.

# CLAUDE.md

Orientation for a fresh session. Everything here is *routing* plus the handful of facts that
live in no other file — the docs below are the content, and this must not restate them.

## What this is

Rastro is observability for JavaScript frontends: it reconstructs real user flows from
interaction behavior, emitted as OpenTelemetry Events, through a small adapter per framework.
React was the only target until 2026-12-16; the first new one is an Elm game. Open source,
pre-alpha, one maintainer.
`rastro-core` · `rastro-react` · `rastro-analysis` are published at `0.0.1`;
`rastro-browser`, `rastro-elm` and `babel-plugin-rastro` are unpublished.

## Where to look

**`§` references throughout the codebase point into `docs/DESIGN.md`** (renamed from
`PLAN.md`; the section numbers are stable and load-bearing).

| Question | File |
|---|---|
| Why is it designed this way? | `docs/DESIGN.md` |
| What does an event have to contain? | `docs/SEMANTIC-CONVENTIONS.md` |
| What does a finding (Rastro's output) have to contain? | `docs/OUTPUT-CONVENTIONS.md` |
| What is actually built vs. stubbed? Where does it break? How do I run it? | `docs/NOTES.md` |
| What should I work on? | `docs/ROADMAP.md` |
| What must the dashboard keep doing, and what is still loose? | `docs/UX-DIRECTION.md` |
| What was the React-phase plan, and what did it decide not to do? | `docs/VALIDATION-PLAN.md` (superseded, kept as record) |
| How do I commit / branch / merge / verify? | `CONTRIBUTING.md` |
| Is this idea novel? Who else does it? | `docs/PRIOR-ART.md` |
| What happens when a fingerprint drifts across a deploy? | `docs/IDENTITY-RESOLUTION.md` |
| Which commits, screens and flows did §3.2 run on? | `docs/CORPUS.md` |
| Who reads the output, and in what format? | `docs/CONSUMERS.md` |

**`docs/NOTES.md` outranks `docs/DESIGN.md` on questions of fact.** The design says what was
intended; NOTES records what shipped, every deviation and why. Where they disagree about the
code, NOTES is right. Trust it over your own reading of the design, and over assumptions.

## State, as of 2026-12-27

**The direction changed on 2026-12-16 (`docs/ROADMAP.md`).** Rastro becomes observability for
any JavaScript frontend: a framework-free `rastro-browser` package does capture and sending, and
each framework gets an adapter. React stays supported, with no React-specific language in the
core. The first target is the maintainer's Elm game, Forlorn Hope (`~/src/forlorn-hope`, WebGL
board, HTML menus), which will report its own `Msg` values through a port. Work goes in
`ROADMAP.md`'s phase order; phases 1 to 4 are done (docs, the package split, canvas click
positions, and `rastro-elm` with the game's port). Phase 5 (questions the analysis can answer
about the game) is built, as the dashboard's Levels view, and waits for the maintainer's own
sessions to show it answers them. Phase 6 (real players) is built too: the public game
records to a hosted collector (`NOTES.md`, "Hosting"), with a notice and an opt-out, and waits for
sessions from players other than the maintainer.

The walking skeleton is complete: SDK, collector, analysis, dashboard. Capture, forms, dwell,
routes, transport, the exporters and `start()` live in `packages/browser` (unpublished).
`packages/react` is a thin adapter over it, `RastroProvider` and `useTelemetry`, and still sends
under its own scope name, `rastro-react`.

**The React phase's validation work is closed, and its record stands.** `docs/VALIDATION-PLAN.md`
is superseded but kept. Its §3.2 identity spike measured React component fingerprints on
third-party apps: runs 2 and 3 both failed rule 1 and passed rule 2
(`scripts/identity-spike/scoring/results/`). Run 4 was retired before any data
(`docs/CORPUS.md`, "Run 4 is retired"). The spike's code stays as a record and still passes its
tests; nothing new is built on it. Phase 0 (a real host's PM acting on the output) was never run.

Identity for automatic capture derives from build-time DOM attributes stamped by
`babel-plugin-rastro` (JSX only), plus role and accessible name; Rastro reads nothing of
React's at runtime. Events an app names itself, like the game's, need no fingerprint.

**Output has a direction and a first record, and nothing emits it.** `docs/CONSUMERS.md` names
AI agents as the first consumer. `docs/OUTPUT-CONVENTIONS.md` defines the one derived record,
the finding, which is typed and built.

## Traps that are written nowhere else

- **Build before typecheck, lint, or test at the workspace root.** Cross-package types resolve
  through each package's emitted `dist`, so a stale build produces confusing failures in
  unrelated packages.
- **`SEMANTIC-CONVENTIONS.md` is ahead of the code.** Since spec `0.2` the
  fingerprint parts are Recommended and default-on. The emitter still requires the provider's
  `optIn` prop. Do not read the spec as a description of current behaviour.
- **`packages/babel-plugin` disables `exactOptionalPropertyTypes`**, alone in the repo, because
  Babel's published types require it. Do not "fix" this, and do not copy the relaxation
  anywhere else.
- **The demo app is not a test subject.** It proves the pipe works. It cannot answer any
  question about whether identity is stable or whether the output is useful, because we wrote
  both the app and the tool. Forlorn Hope is different only once real players use it
  (`ROADMAP.md` phase 6).

## Standing decisions — do not relitigate without new evidence

Each is documented with its reasoning; the pointer is where to argue with it.

- **No AI/interpreter until the analytics stand alone** — `DESIGN.md` §1, §11.
- **No ClickHouse or segmentation yet** — `VALIDATION-PLAN.md` §5 has the
  not-doing list with triggers. Funnels are allowed for one case only, levels from the game's own
  events (`ROADMAP.md` §5).
- **The stack is fixed.** Additions go to an issue first, not into a diff — `CONTRIBUTING.md`.
- **No Prettier**, and **squash-merge is disabled** — both in `CONTRIBUTING.md`, both for
  reasons that will look like preferences until you read them.
- **The dashboard's UX rules hold until the maintainer changes them** — `docs/UX-DIRECTION.md`.
  Check any dashboard change, and any review of loose ends, against it.
- **Interactions are Events, never spans** — `SEMANTIC-CONVENTIONS.md`.
- **Output is OpenTelemetry, whoever produces or consumes it; AI agents read it first** —
  `docs/CONSUMERS.md`. Rastro is the output library, not the factory, and a person can always
  see what an agent is fed. An agent reading the output is not an `Interpreter`, so §1 holds.

## How to be useful here

`CONTRIBUTING.md` has the mechanics — commits, branches, PRs, the browser-verification bar,
the three static-analysis layers. Beyond those:

- **Push back on framing.** Several of this project's best decisions came from disputing the
  premise of a request rather than answering it. If a plan looks wrong, say so first, then do
  the work.
- **Never invent a number that looks like a measurement.** Thresholds, rates, and confidence
  scores with no external referent get laundered into standards. There is no published
  false-merge rate anywhere in this industry — `VALIDATION-PLAN.md` §3.2 shows what to do
  instead, which is to pre-commit to comparative or absolute-zero rules.
- **State limitations plainly and put them in writing.** The README carries the minification
  caveat on purpose. A limitation discovered and left undocumented is the expensive kind.
- **Verify claims about the outside world.** Check current sources rather than answering from
  training data; `docs/PRIOR-ART.md` exists because doing so changed the plan.

## Keeping this file honest

It goes stale on: the state paragraph above, and any doc being added, renamed, or retired.
Everything else here should outlive a given week of work. If it starts duplicating a doc,
delete the duplicate rather than syncing it.

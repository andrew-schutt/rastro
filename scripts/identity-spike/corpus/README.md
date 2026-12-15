# corpus/ — the §3.2 corpus runner

Builds and drives the two corpus apps pre-registered in
[`docs/CORPUS.md`](../../../docs/CORPUS.md). **Run by hand, locally, never in CI.** These are
third-party apps with their own install scripts.

Three pieces: **building** (checkout, harness patch), **capturing** (every
pre-registered screen, under every strategy, twice, under the run conditions) and **walking
rule 3's flow** in each of those loads. Each run is frozen first (below).

## The freeze

A runner debugged on the commits it measures is a runner tuned on its own numbers, which is
what pre-registration exists to prevent. So the runner was written and checked on two exposed
commits only, then **frozen at a recorded commit** before any other was built.

| App | Exposed commit | Why |
|---|---|---|
| Actual | commit 10, `e82ea4d` | It is the pin. |
| react-admin | commit 10, `61acd3f` | The pin is not in the list, but commit 10 builds the same app: no build input changes between them (`CORPUS.md`). |

**`freeze.json` records the frozen commit.** Both commands run the guard (`runtime.ts`,
`prepareRunner`) before anything else:

- **Not frozen** (no `freeze.json`): only the exposed commits.
- **Frozen:** every build and capture must run the frozen runner, the exposed commits
  included. Any file under `RUNNER_PATHS` that differs from the frozen commit is refused,
  whether committed since, edited and not committed, or new and untracked. Those paths are the
  runner, the strategies and referee it bundles, `rastro-core` and `babel-plugin-rastro`, how
  they compile, and `pnpm-lock.yaml`. Tests and `.md` files are excluded because they change no
  capture. The guard then rebuilds `rastro-core` and `babel-plugin-rastro`, because both are
  loaded from `dist`, and a stale `dist` would run code the frozen source does not contain.
- **The other eight commits per app** also need `--after-freeze`, so lifting the rule shows in
  the command line. The flag is refused when nothing is frozen.

Every `build.json` and `capture.json` records the freeze it ran under (`rastro.frozen`).

**What the freeze costs.** A lockfile change for any reason trips the guard, so dependency
bumps wait until the run ends. Scoring code is written alongside the run, in a directory the
guard does not cover. It may import the frozen referee and proposers, but never change them.
Changing anything guarded and recording a new freeze makes a different run, reported
separately.

## Building

```bash
pnpm -r build                                                  # before the freeze, build the plugin first
node scripts/identity-spike/corpus/build.ts react-admin 2:10
```

The commit is a run and `CORPUS.md`'s index in it (`2:10` is run 2's tenth, `3:4` run 3's
fourth, `4:0` run 4's pin) or a sha prefix. A bare index is refused: each run numbers its commits
from 1, and run 3's are `manifest.ts`'s `forward`. Everything run 4's runner builds or captures
goes under `run-4/` (`runtime.ts`, `RUNNER_RUN`), run 3's reruns included, every commit named
`r<run>-<nn>-<sha7>/`. `build.ts` clears its output first, so without this a rerun would replace
an earlier run's record. Run 3's record stays under `run-3/`, where run 3's scoring reads it
(`commitDirectory(…, 3)`), with run 2's reruns there named `<nn>-<sha7>/`.

The apps are Actual and react-admin (yarn) and, from run 4, Excalidraw (pnpm,
`manifest.ts`'s `packageManager`). Excalidraw has one route, so its screens are states its driver
reaches from a fresh canvas, clearing the origin's storage first (`apps.ts`).

Clones and builds live in `$RASTRO_CORPUS`, by default `~/rastro-corpus`. A path inside the rastro repo is refused, so no `git add` or pnpm
workspace glob can ever reach third-party code.

```
~/rastro-corpus/
  actual/  react-admin/              blobless clones, checked out at the commit being built
  logs/                              install logs
  run-3/builds/<app>/<nn>-<sha7>/<variant>/
    app/                             the built app, copied out of the clone
    mark-plugin.cjs                  the mark plugin this build loaded, bundled from src/
    site-plugin.cjs                  the site plugin, likewise
    caller-plugin.cjs                run 3's caller plugin, likewise, on `call-site` only
    build.json                       commit, variant, rastro commit (and whether it was dirty),
                                     Node version, duration, how the lockfile was installed,
                                     and whether stamps, marks, sites and callers reached
                                     the bundle
    vite.config.patched              the exact config it was built with
    build.log
```

**Every install is `yarn install --immutable`, except at react-admin commit 9**, whose
committed lockfile is out of step (`lockfileOutOfStep` in `manifest.ts`). There yarn may rewrite
the lockfile, and `lockfile.ts` refuses the build unless every resolved package and checksum is
unchanged. The committed lockfile is restored afterwards (`CORPUS.md`, "Run 1 is void").

## Capturing

```bash
node scripts/identity-spike/corpus/capture.ts react-admin 2:10   # needs the build first
```

Each build variant is served on localhost and loaded **twice**, each time in a fresh browser
context (its own storage, like a first visit). In each load the driver enters the app (Actual:
"Try the demo"; react-admin: sign in) and reaches every screen in `manifest.ts` by a real load.
Once the screen settles, it bundles `src/page.ts` with esbuild, evaluates it in the page, and
records every element matching `INTERACTIVE_SELECTOR`, then walks rule 3's flow (below). Per
element it records:

| Field | What it is for |
|---|---|
| `fingerprints` | Every strategy. What every rule counts. |
| `parts` | Each fingerprint's role, chain, file and name, from the same computation. Rule 4's proposers compare these (`DriftRecord`), and they are never parsed back out of the string, since a name can contain the separators. |
| `ancestry` | Every first-party component above the element, with its file, uncapped and unfiltered (`src/ancestry.ts`). Rule 2's "touched" means a change to *any* of them, and the fingerprint walks stop at depth 4 and drop `NOISE`. |
| `site` | The collision referee's input (`recordSites`): keyed list and item as numbers that compare within one capture, React's `key`, and the JSX slot. Fibers exist only in the live page, so the referee runs offline on these (`groupSites`), with the same code the live referee uses. |
| `description` | What rule 3's rows are matched against by hand (below). |
| `visible` | Recorded, never filtered on. |

**The freeze fixes what is recorded**, so this table is everything the analysis can ever read.
That is why it was checked against each §3.2 rule before the freeze, not after.

**The description is what rule 3's rows are matched against by hand** (`src/describe.ts`):
the tag, the `role` attribute as written, an author label, the rendered text, `type`, `name`,
`href` and `data-testid`, the nearest ancestor that names itself, and the element's box. It is
read straight from the DOM and never from rastro-core's `roleOf` or `accName`. Those are
strategy 1's inputs, so a description built from them would be blind wherever strategy 1 is,
and matching through it would favour the strategy being judged. Input values are never read.
Descriptions are recorded and not judged: the rebuild control compares fingerprints only.

```
~/rastro-corpus/run-3/captures/<app>/<nn>-<sha7>/<variant>/
  load-1.json  load-2.json   every screen's elements (fingerprints and descriptions), the
                             flow's states and "first" labels,
                             the workers checked, page errors, refused requests
  rebuild-control.json       per screen and per flow state: judged strategies that differed,
                             reported ones that did; "first" labels that differed
  capture.json               run conditions, browser, rastro commit (and whether dirty)
  load-N-<kind>-<name>.png   only when something failed, to look at
```

It prints counts, verdicts and the "first" labels, never a fingerprint or a description, so a
capture can be checked without its output being read.

**Two builds serve every strategy.** The smoke test builds once per strategy. The corpus builds
twice, and each strategy is judged on the build an app using it would have: `call-site` on the
`call-site` build, the rest on `as-shipped`. Every strategy is captured on both.
`continuity/strategies.test.ts` proves that each corpus build gives the smoke test's per-build
fingerprints for the strategies judged on it, on the base app and every scenario.

### Walking the flow

`flows.ts` is rule 3's two flows as fixed lists of steps, walked once per load after every screen
is captured. CORPUS.md has two amendments on how a flow is walked: the 2026-11-09 one is the
spec, and the 2026-11-13 one records what walking the flows at the exposed commits settled.
Each step is:

- a real interaction (`Input` events at the element's on-screen centre; `click` refuses an
  element with no box rather than clicking its corner),
- then a settle, by the same rule as a screen,
- then the in-page condition that defines the state it reaches.

A step whose state the table names captures the whole document, exactly as a screen is
captured. A step whose condition is false stops the walk, and every state after it is reported
as not reached. Steps are never retried or swapped for another interaction.

| | Actual | react-admin demo |
|---|---|---|
| Starts from | a real load of `/budget` (the sidebar state) | a real load of `/` (the sidebar state) |
| States captured | register, new transaction row, payee suggestions open, category suggestions open, after Add | `/orders`, `/orders` ordered tab, `/orders/:id`, Status menu open |
| Walked, not captured | the first payee and category picked, `12.34` typed, then Budget | delivered picked, Save, the delivered tab |

**Which elements are judged is not this file's call.** `manifest.ts` transcribes both rule 3
tables, and `manifest.test.ts` holds them to CORPUS.md. `flows.test.ts` holds the drivers to
the manifest: every state the table names is captured exactly once, in order, and a "first"
label is recorded for exactly the rows that say "first". It also runs every in-page
expression in jsdom, so a typo fails CI and not a corpus run. Matching each row to a captured
element is done by hand, as CORPUS.md says, against each element's description.

### The run conditions, and where each one is enforced

`CORPUS.md` lists them, with the 2026-11-09 amendment. In the code:

| Condition | Where |
|---|---|
| Seeded `Math.random`, seeded `crypto`, frozen clock | `conditions.ts`, one script for the page and every worker |
| …in workers | `serve.ts` prepends it to every script requested as a worker; `browser.ts` checks each worker that answers, and a worker without it fails the capture |
| Viewport, locale, UTC, user agent | `browser.ts` |
| The browser build, pinned | `conditions.ts` (`CHROME_VERSION`); `capture.ts` refuses any other |
| The local server and nothing else | `conditions.ts` (`hostResolverRules`), passed to Chrome by `browser.ts`; each load records the page's refused requests as `refused` (`CORPUS.md`, "Run 1 is void") |
| Service workers | per app in `apps.ts`: bypassed for Actual (a precache), kept for react-admin (its backend) |
| A real load per screen | `apps.ts` (react-admin goes through `about:blank`, since a hash change is not a load) |
| The rebuild control | `rebuild.ts`: strict, positional, judged against the full screen list, and for the flow against its full state list plus its "first" labels. An unstable flow state is listed as void, needing a trace, not failed (`CORPUS.md`, 2026-11-17) |

**Settling** is quiet DOM for 1.5 s with no response still open, timed out at 30 s and recorded.
Open responses come from the corpus server, not CDP: CDP reports a worker script's request
starting on the page and finishing on the worker, so a page would wait on it forever. Every CDP
command has a deadline, so a stuck target fails with an error instead of hanging the runner.

**The rebuild control** judges role + name and `attribute`. Strategy 2's stability across loads is
measured and reported beside it, never judged: it keeps element ids, and Actual's come from
React's `useId`, which numbers by mount order. PostHog keeps them too, checked in its source,
so this is the incumbent's behaviour and not the runner's. See `CORPUS.md`'s amendment.

## What a build is

Two builds per commit, as `CORPUS.md` "Run 3" fixes them:

- `as-shipped`: the app as it ships, patched with `babel-plugin-rastro` (no options), then the
  measurement's mark plugin (`src/mark-plugin.ts`, bundled to `mark-plugin.cjs` beside the
  build), then its site plugin (`src/site-plugin.ts`, likewise).
- `call-site`: the same, then run 3's caller plugin (`src/caller-plugin.ts`, likewise), in the
  app's own source only. On react-admin the library source gets the sites alone on both builds.

No strategy reads the marks or the sites: rule 2's ancestry reads the marks, and the collision
referee (`src/site-referee.ts`) reads the sites. The call-site chain (`src/call-site.ts`) reads
the caller stamps. A build fails unless the bundle carries `data-rastro-caller` on `call-site`
and does not on `as-shipped`. The site plugin was added after run 2, and the caller plugin for
run 3. Run 2 also built `mangled`, with identifier mangling forced on, for the fiber walk alone.
That walk was cut after it, and the variant with it (`docs/NOTES.md`).

The harness patch (`patch.ts`) is a set of exact text anchors in each app's Vite config. Every
anchor must match exactly once, or the patch throws. All anchors were checked at all ten
commits of both apps before this was written, by reading the configs, not by building.

- **Actual:** `babel-plugin-rastro` joins the existing `babel({ presets: [reactCompilerPreset()] })`
  call, whose `include` already scopes it to `packages/*/src`, Actual's own source. The marks'
  `root` is the repo root.
- **react-admin demo:** a `@rolldown/plugin-babel` step (0.2.4, as `CORPUS.md` pins, resolved
  from this package) right after `react()`, scoped to `examples/demo/src` so library source the
  demo aliases in is not stamped. The marks' `root` is the demo directory. A second step gives
  the library's source, `packages/*/src`, the site plugin alone, for the referee.

**No build cache can serve a stale stamp.** The plugin lives outside each app's repo, so no
app-side cache key sees it change. That is safe today for a reason in each app's own config,
not in the runner. Actual's `lage` caches `build`, but the patched step, `build:browser`, is
`cache: false` in `lage.config.js`, and the cached `^build` dependencies are other packages'
builds that the patch never reaches. React-admin's demo build goes through no cache. If either
ever changes, a rebuilt plugin could be silently ignored.

A build fails if the bundle carries no stamps or no marks. That only proves the patch reached
the bundle. It is not a measurement.

## Tests

`manifest.test.ts` holds `manifest.ts` to `CORPUS.md`: commits, pins, build commands,
screens and rule 3's rows. If the doc and the transcription ever disagree, CI fails without cloning anything.
`patch.test.ts` runs the patch on configs written in the test, shaped like the real ones at
their anchors.

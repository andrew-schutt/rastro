# VALIDATION PLAN — closing the two de-risking gates

*What comes after the walking skeleton, and why it is not more building.*

> **Superseded 2026-12-16.** The direction changed: Rastro becomes observability for any
> JavaScript frontend, Forlorn Hope first. The work plan is now [`ROADMAP.md`](ROADMAP.md), whose
> §5 says which of this file's decisions still hold. This file is kept as the record of the React
> phase. §3.2's run 4 is retired ([`CORPUS.md`](CORPUS.md), "Run 4 is retired").

[`DESIGN.md`](DESIGN.md) §16 sequences the work to de-risk, and is explicit that the risky
assumption is **"can auto-captured React behavior become a recommendation a professional
trusts?"** — not "can a dev install a provider?" It puts two gates in front of everything:

- **Phase 0 (Wizard of Oz)** — manually analyse one real app with real traffic, show the
  output to its actual PM or designer, and see if they act on it. §16 calls this *"the gate"*
  and says to do it in week two, before building anything real.
- **Phase 1 (identity spike)** — build the composite fingerprint and *measure* its
  false-merge / false-split rate on a real app across real deploys.

§19's closing names stable element identity and clean seams as the project's **two existence
conditions**. The seams are in place and typed. Identity is *built* but has never been
measured.

**Both gates are still open, and the walking skeleton spans Phases 1–5 in thin form.** The
plan has been built through in one dimension while neither de-risking gate has been closed.
This document is the plan for closing them.

---

## 1. Corrections to the framing

Three things that look true from the outside and are not, each of which changes what the next
body of work should be.

### 1.1 Hardening is not a prerequisite for Phase 0

The natural instinct is to close the holes in [`NOTES.md`](NOTES.md) first, so that a Phase 0
exercise measures the tool rather than its bugs. But §16 defines Phase 0 as *"Manually
instrument it, run sequence analysis and AI interpretation **by hand** — no SDK, no ingestion
stack."* **Phase 0 does not use the tool.** It is a test of the *product idea*, not of the
implementation. Hardening cannot be justified as a precondition for the gate that matters
most. It applies only to Phase 1, and only to Phase 1's production half.

### 1.2 Minification is the biggest limitation but not the biggest blocker

*Minified production builds destroy fingerprints* is correctly stated in the README as the
tool's single most important limitation. It is **not** a Phase 0 blocker. §4.2.1's
`data-telemetry-id` override wins over everything, skips derivation entirely, and is
immune to minification. Hand-placing it on the 20–40 elements of one flow *is* the "manually
instrument it" that §16 asks for.

`NOTES.md` orders its known holes by how much each hurts the product. The plan needs the
orthogonal ordering — **which holes block a gate** — and the two orders barely overlap.

### 1.3 §16 hides three preconditions on Phase 0

- **A real app with real traffic.** Not the demo app.
- **A named PM or designer who will give you an hour and then act.** This is a recruiting
  problem with weeks of lead time.
- **A legal footing.** Putting autocapture on someone else's production users is
  personal-data processing (§15). §16 is silent on this and it will end the conversation
  before it starts if it is not ready in advance.

Consequently the two gates are **not equally expensive**. Phase 1's measurement is entirely
self-serve — no volunteers, no traffic, no deploys of our own. Phase 0 blocks on other
people. They should run in parallel, longest lead time started first, not in §16's numeric
order.

### 1.4 The skeleton was not a detour

Building through Phases 1–5 before closing the gates made both gates *cheaper*. Phase 0's
collection is now a provider drop-in instead of hand instrumentation, and Phase 1 has a real
fingerprint implementation to measure instead of a hypothesis.

---

## 2. The decision

**Run both gates in their cheapest honest form. Fold in only the fixes the Phase 0 run itself
requires. Build nothing outward.**

The alternatives considered were: harden the holes first (§1.1 dissolves the case for it), or
build outward into Phase 3/4 work — columnar storage, funnels, spaghetti-taming, segmentation.

**What this trades away:** roughly six weeks with no new capability and nothing new to demo.
If the gates come back positive, that time will have been spent confirming what we suspected.
That is the cost of the option and it is the right one to pay: every deferred item in §5 is a
bet on an answer we do not have, and three of them — funnels, segmentation, spaghetti-taming —
cannot be specified correctly without a real user. Building them now means building them
twice.

---

## 3. The sequence

### 3.0 — Tag `v0.0.1`

Five minutes, unrelated to the rest. Nothing currently marks which commit the published
`0.0.1` came from. Do it while it is still unambiguous.

---

### 3.1 — Recruit the Phase 0 host · start now · blocks nothing, gates everything

One real React app with real traffic, and one named person who owns its UX. Not a friend who
will be kind about it — someone who ships changes.

**Done:** a named person, a named app, a scheduled session, and their written agreement to
instrument one flow.

**How we know it worked:** it is on a calendar.

**If no host is found in three weeks:** write that down as the finding. §16 says this is *the*
gate; a gate that cannot be run is a real result about the project's position, not a licence
to substitute the demo app. **Running Phase 0 on `examples/demo-app` proves nothing** — we
already know what our own app does.

**FINDING — recorded 2026-10-29, the window having elapsed.** No host was recruited. The work
stopped on 2026-09-02, which is the last commit of any kind, and nothing in this repository
records an attempt at recruiting one. So the finding is not *"we looked and found nobody"* but
the weaker and more awkward **"the search was never run."** Only the second is supported by
anything here, and the difference matters: a declined ask would say something about the
offer, while an unmade one says something about the project.

What it says about the project's position, which is what §16 asked for: the gate needs another
person's hour, and the three weeks were not spent buying one. That is the risk §16 was
actually pointing at. Not that the output would fail to convince a designer — that no designer
would be in the room to be convinced. A gate that depends on someone else's time is the one a
solo pre-alpha defers indefinitely without ever deciding to, which is why §16 put it in week
two and why this document put it first with the longest lead time.

The paragraph above still holds: this licenses nothing on `examples/demo-app`.

**If an ask was made offline, it belongs here** — who was asked, and what they said. That is a
materially stronger finding than this one and it would change §3.1's next move.

**What it changes in the sequence: nothing about §3.2**, which needs nobody's permission and
was never blocked on this. §1.3's asymmetry is now evidenced rather than predicted — the
expensive gate stalled on access and the cheap one is still unstarted. Restart at §3.2.
Re-open §3.1 only with a named person already attached to it.

---

### 3.2 — The identity spike, run offline · ~1 week · needs nobody's permission

§16 frames Phase 1 as "deploy on one app across a few deploys and measure," which makes it
look blocked on the same real-app access as Phase 0. It is not. Three measurements, in
increasing cost:

**a) Within-commit collision rate.** Render one commit of a real React app, fingerprint every
interactive element, count distinct elements sharing a fingerprint. No history, no traffic, no
ground truth, no labelling. Run it against **a dev build and a minified prod build of the same
commit** and the README's biggest caveat stops being an adjective: *"on app X, N% of
interactive elements collide in dev and M% collide in prod."* That single comparison was
meant to decide whether §4.3's build-time plugin is the next thing built. The Babel plugin was
built ahead of it (see §5), so the comparison now prices a plugin that exists, and decides
whether its SWC port is worth building.

**b) Per-deploy churn, split by whether the component was edited.** Walk ~10 real commits over
~a month. Which fingerprints vanish and reappear per deploy — and crucially, did the commit
*touch* that component? Churn on edited components is expected and largely benign; §4.2.1
knowingly accepts that copy edits and i18n cause splits. Churn on **untouched** components is
the real signal: it means something is propagating that we do not understand, most likely the
depth-4 chain cap letting an edit several levels up silently re-identify everything beneath it.

**c) False split, with a weak oracle.** For elements whose route + role + accessible name are
unchanged across a commit pair, did the fingerprint change? That isolates component-chain
churn, which is the part §4.2.1 calls the primary stabilizer.

**d) Detectability of drift.** For each churned fingerprint in the corpus, could a rule using
version boundary + `url.path` + `ux.role` + graph neighbours have flagged it and proposed the
correct match? This is the trigger for [`IDENTITY-RESOLUTION.md`](IDENTITY-RESOLUTION.md), and
it reframes what the spike is really asking. With a resolution layer, identity does not have
to be *stable* — it has to be **detectably unstable and cheaply repairable**. Drift you can
see and confirm costs one prompt; drift you cannot see corrupts every number silently. If
proposals are wrong too often, the prompt becomes noise a developer learns to dismiss, and the
answer is §4.3's source-location anchor instead. "Too often" is rule 4 below, not an adjective.

Two of those signals do not exist offline. Graph neighbours and volume are computed from
traffic, and the corpus has none, so the offline form of (d) runs on what a commit does carry:
version boundary, route, role, and the stored parts. Rule 4 says what that can and cannot
decide.

**One design wrinkle to settle before writing the harness.** Two identical buttons in a
rendered list *correctly* share a fingerprint — that is a right merge, not a false one, and
§4.2.1's tradeoff table deliberately excluded position hints to get it. The harness must
distinguish "collides with a semantically distinct element" from "collides with its own
repeated siblings," or the collision number is meaningless. Settle that definition first.

**Half of it is now settled and built:** `scripts/identity-spike/src/repeat-oracle.ts` rules on a
pair using React's `key`, since React stamps every array child's fiber with the developer's
key. Two elements are repeats of one another exactly when they hang off two *different* keyed
items of the *same* list — which also, correctly, calls two controls inside one row distinct
rather than excusing them as "a list". A key is a terrible identity (unique only among
siblings, and `key={i}` renumbers on every insert) and a good referee, because the referee
compares elements within one page at one commit and persists nothing.

It returns **`undecided`** where the key signal has nothing to say — React renders an unkeyed
array happily, so "no key" does not prove "no loop" — and `undecided` never collapses into
either other verdict. That is the hand-inspected bucket, and it is reported as its own number
so the rate can say how much of it rests on evidence.

**Still open:** the per-JSX-site oracle (a deterministic build-time key, harness-only, never
shipped in the identity) as the second referee for pairs the key cannot rule on, and the
shared-design-system case where every button in an app comes from one JSX site.

**Settled for the first run, 2026-11-17, before any corpus number: the `key` referee alone.**
Neither of those is built, and the per-JSX-site oracle would change how the corpus apps are
*built*, which the runner's freeze fixes. So run 1 uses the `key` referee only. Every pair it
cannot rule on stays `undecided`, is reported as its own number, and is inspected by hand, as
above. If that bucket turns out too large to inspect, the second oracle is built then and
reported as a separate run. It does not replace run 1's numbers.

**Done:** `scripts/identity-spike/`, plus a written report carrying all three numbers across
≥2 real apps and ≥10 commits. The apps, the commits, the screens, the run conditions and rule
3's flow elements are pre-registered in [`CORPUS.md`](CORPUS.md), resolved by rule before the
runner exists. *(Rules 1 and 2 scored 2026-11-18, on run 2: see the outcome below. Rules 3
and 4 await their hand steps.)* Use apps we do not control — OSS React products with real
history work fine.

**How we know it worked — four rules, pre-committed before any number is seen.**

There is deliberately no percentage bar here. Nobody publishes false-merge rates — Heap,
PostHog, FullStory and Contentsquare all do this same fingerprinting and none report how often
it is wrong — so an absolute threshold has no referent, and inventing one launders a guess as a
standard. A raw rate is also the wrong shape: a collision on a never-touched element costs
nothing, while one on the primary CTA corrupts every headline number. The rules below are
comparative or absolute-zero, so none of them needs a number pulled from nowhere.

1. **The composite must beat every alternative it was chosen over.** Run the corpus through
   six strategies, each composed with role + accessible name exactly as `fingerprint()` does:

   | # | Strategy | Status |
   |---|---|---|
   | 1 | **role + accessible name** only | baseline |
   | 2 | **CSS selector path** — what PostHog, Heap and FullStory use, and so the incumbent this whole design is a bet against | baseline |
   | 3 | **fiber walk**, unmarked — every named component fiber | shipped, as the fallback for unannotated apps |
   | 4 | **attribute chain**, no file | the build-plugin chain as first proposed ([`PRIOR-ART.md`](PRIOR-ART.md)) |
   | 5 | **attribute chain + file** | shipped, the current default |
   | 6 | **marked fiber walk** | pre-registered 2026-10-30, defined below; built 2026-11-01, unmeasured |

   **The marked fiber walk, fixed before it sees the corpus.** The build plugin marks every
   component it would name — the same capitalised-binding rule it already uses, seeing through
   `memo` and `forwardRef` — with its name and repo-relative file as string literals attached to
   the component itself, so minification cannot touch them. The walk climbs the fiber tree from
   the element as strategy 3 does, unwraps `memo`/`forwardRef` the same way, and **counts only
   marked components**: library internals and anonymous wrappers are skipped, not truncated
   into the chain. `NOISE` and `MAX_CHAIN_DEPTH` apply unchanged, and the file is the innermost
   counted component's, as in strategy 5. Why it exists is in `NOTES.md`, under the reopened
   attribute decision: on Actual, strategy 5 degenerates to `View` and strategy 3 fills with
   unstable library names. Any change to this definition after a corpus number is seen makes it
   a different strategy, reported separately.

   **"Beat" is domination**, for the reason rule 4 gives — it needs no exchange rate between
   kinds of error, which is a number nobody has. A strategy beats another when it is no worse on
   any of (a) false merges, (b) churn on untouched components, and (c) false splits, and better
   on at least one. False merges are counted with the collision referee, never raw.

   The fiber walk reads React's private internals with no public API and no mitigation — it has
   to earn that exposure, and strategy 6 reads them in production, not only as a fallback. The
   selector baseline is the one that decides whether the project has a reason to exist. The
   build-plugin baseline is the harder question: if walking the **DOM** for
   `data-*-component` attributes matches or beats the fiber walk, then §4.2.1's biggest
   liability is being carried for convenience rather than capability, and the honest answer is
   to make the build plugin the primary strategy and the fiber walk the zero-config fallback.

   **Whether that fallback stays: pre-registered 2026-11-02, before any corpus number.** The
   plugin is already primary. Strategy 3 stays as the SDK's fallback for apps without the
   plugin only if, measured with mangling on, it **beats strategy 1 on both corpus apps**.
   Otherwise it is removed. An app without the plugin then gets role and accessible name,
   with the chain part degraded to `unknown`, as it already is when no chain can be derived.
   Strategy 1 is the bar because it is what removal leaves. A fallback that does not beat it
   costs React's private internals and buys nothing. The as-shipped numbers, with mangling
   off, are reported but do not decide this. Strategy 6 reads the same internals, and is
   decided separately by the paragraph below.

   **What decides the default.** Strategy 6 replaces 5 as the default only if it beats 5 *and*
   passes rules 2 and 3 on its own. Beating 5 is not enough by itself, because its costs are not
   errors and so are not in the comparison: React-only, and dependent on internals that degrade
   silently and everywhere at once if React moves the fiber key. If 6 and 5 trade wins — neither
   dominates — the default stays 5 and the trade is reported; it does not license building. If
   neither 5 nor 6 beats strategy 1 on an app, the build plugin is carrying nothing there, and
   that is the finding.

   **Where the corpus runs.** Corpus apps are third-party code with their own install scripts,
   so they are built by hand, locally, at pinned commits — never in CI. CI's guard on the
   stamping itself runs against a fixture app we write; that checks the plugin does what it
   claims, and says nothing about whether identity holds on real apps, which only this corpus
   can.

   **How each corpus app is built — fixed before the runner exists.** Both build checks
   (2026-10-30) found build settings that would quietly change every number:

   - **Stamping and marking cover the app's own source only.** Libraries are left as an app
     installing them from npm would get them — unannotated — even where the app's build
     compiles them from source. The react-admin demo is the case: inside its monorepo, Vite
     aliases every react-admin package to its `src/`, so an unscoped plugin would stamp the
     library as if the app had written it. The harness scopes the plugin to `examples/demo/src`.
     For Actual, whose components span several of its own workspace packages, "own source" is
     every `packages/*/src` the app ships, since those are Actual's code, not a dependency's.
   - **Strategy 3 is measured on a build with identifier mangling on.** Both corpus apps keep
     function names in production — Actual sets `mangle: false`, the react-admin demo sets
     `keepNames: true` — which most apps do not, and which is the single thing the unmarked fiber
     walk depends on. Measured as shipped, strategy 3 would look far better than it would on a
     typical app. Its rule 1 numbers come from a rebuild with mangling forced on; the as-shipped
     numbers are reported beside them, not instead. The other five strategies do not read
     function names at runtime and are measured as shipped.
2. **Churn on untouched components must be zero.** Not low — zero. One instance means a
   mechanism we do not understand, so each is investigated individually rather than tolerated
   as a rate.

   **"Untouched" is judged from the app developer's side, fixed before the runner exists.** An
   element is *touched* by a commit when the diff changes the app's own source of any component
   in that element's ancestry. A change confined to a library — including a react-admin package
   in the demo's own monorepo, where most commits land — leaves the app untouched, because that
   is what a dependency upgrade is to the people whose analytics would split. One exception,
   the same one §4.2.1 accepts for copy edits wherever the copy lives: churn whose cause is a
   change to the element's own role or accessible name is excused, with the diff line that
   changed it. Any other library-driven churn counts against this rule.
3. **Zero collisions among the flow that matters.** Traffic cannot be weighted offline, so
   proxy it: hand-pick the ~20 elements of one real flow — the same picking §3.5 needs anyway —
   and require that none of them collides with any other distinct element on its own screen,
   whether that element is on the list or not. Those are the elements every number in a Phase 0
   deliverable is computed from, and a merge with an element off the list corrupts them as
   surely as a merge within it. *Widened 2026-11-02, before any corpus number; it first read
   "no collisions among them".* Collisions across screens are reported, not gating, since
   events carry the route.
4. **Drift proposals must beat the cheaper ways of making them.** The resolution layer adds
   persisted state to the collector and a review surface to the dashboard. It earns that only
   if its proposals are better than ones nobody has to build.

   *Ground truth first, and blind.* For every fingerprint present at one commit and absent at
   the next, read the diff and label it before any proposer runs: **continued as** a named new
   fingerprint, **removed**, **replaced** — a redesign serving the same purpose, which
   `IDENTITY-RESOLUTION.md` says must *not* merge — or **unclear**. Each label carries the line
   of the diff that justifies it. `unclear` is its own bucket and never folds into another, for
   the same reason the referee's `undecided` does not.

   *Three proposers, each fixed in `scripts/identity-spike/` before it sees the corpus.* Each
   proposes exactly one candidate or abstains; a tie is an abstention, never a pick.
   - **naive** — the new fingerprint with the same route and role;
   - **anchor** — the new fingerprint with the same source file and role, which is §4.3's
     alternative to the whole resolution layer;
   - **resolution** — the `IDENTITY-RESOLUTION.md` rule in its offline form: version boundary,
     route, role, and the stored parts, file included.

   *Built 2026-10-31:* `scripts/identity-spike/src/drift-proposers.ts`, with the choices this
   list leaves open (candidate pool, route matching, how `resolution` picks without weights)
   settled there and in that package's README. Any change after a corpus number is seen makes
   it a different proposer, reported separately.

   *Scoring.* A proposal is **correct** when it names the labelled continuation, and **wrong**
   otherwise — including any proposal on a fingerprint labelled removed or replaced.
   Abstentions and `unclear` labels are reported, not scored.

   *The rule.* Resolution passes only if it **dominates** both others: more correct proposals
   than each, and no more wrong ones. Domination is the comparison because it needs no exchange
   rate between a miss and a wrong proposal, which is a number nobody has.
   - **Resolution dominates both:** the design is viable, and its build trigger stands as §5
     sets it.
   - **Anchor matches or beats it:** the context signals add nothing the file did not. The
     answer is §4.3's anchor, and `IDENTITY-RESOLUTION.md` records that.
   - **Naive matches or beats it:** neither the file nor the other parts carry anything
     offline. The decision waits for traffic.
   - **Both match or beat it:** settled 2026-11-01, before any corpus number. The same
     domination test decides between the two. If anchor dominates naive, the file carries
     something the route does not, and anchor's verdict stands. Otherwise naive's does. No
     new number is needed for this.
   - **Neither dominates nor loses outright:** report the trade. It does not license building.
   - **No fingerprint labelled `continued`:** (d) is unanswered, not passed. Low churn is good
     news for rule 2, and says nothing about whether drift is repairable.

   *What it cannot say.* A pass is provisional: neighbours and volume are untested until
   Phase 0 traffic exists, and so is whether a person confirms correctly. A fail leaves the
   traffic signals untested too, but it does not license building on the hope that they rescue
   it — the decision waits for traffic.

   Rule 4 is not an existence condition. Failing it changes which repair gets built, not
   whether the project continues.

**Not a gate:** the dev-vs-prod collision comparison is an input, not a pass/fail. It prices
what §4.3's build plugin buys, and combines with the plugin's still-unknown cost (§17 #4) into
a build/don't-build decision. The absolute rate is still worth computing and publishing as
disclosure — "on app X, N% of interactive elements share an identity in a production build" is
a far stronger README line than today's adjectival caveat.

**If rule 1 or 2 fails:** stop here. That is the §19 existence condition failing, and the fix
is fingerprint redesign, not more product.

**Outcome, 2026-11-18: rule 1 failed, rule 2 passed.** On run 2 (run 1 was void), the shipped
default, strategy 5, beats none of the alternatives on either app. It has zero untouched churn
on both. Strategy 3 is removed by its own pre-registered test, and strategy 6 does not replace
5. Two caveats are recorded and do not reverse the verdict:
- the `key` referee misreads nested lists, which inflates every merge count;
- selector path cannot merge by construction, so rule 1 could never be won against it.

The numbers, the verdicts and the caveats are in
[`scripts/identity-spike/scoring/results/run-2.md`](../scripts/identity-spike/scoring/results/run-2.md).
§3.2 therefore stops at fingerprint redesign. The corpus and its scoring stay as the standing
measure: a redesigned fingerprint is judged on them as a new run, pre-registered, on commits
nobody has seen.

**Acted on, 2026-11-18: identity narrowed to one fingerprint.** Strategies 3, 5 and 6 are cut
from the code, and the fingerprint is strategy 4: the stamped chain, role and accessible name,
with no source file (conventions 0.5, [`NOTES.md`](NOTES.md)). Strategy 5 went for simplicity,
since 4 and 5 scored identically on both apps. The spike now measures three strategies: role +
name, selector path and `attribute`. Rule 1 above records what run 2 was judged by. The next
run's comparisons, and what a redesign has to beat, are pre-registered before it runs, in place
of the six-strategy table. With the file gone, rule 4's `anchor` proposer abstains on every
subject.

**Diagnosed, 2026-11-19, on seen data: host-only stamping cannot see what separates run 2's
merges.** On Actual the nearest stamp of 2342 of 2436 merges is the `View` primitive, and on
react-admin 2268 of 2340 have no stamp at all. A JSX site stamped the same way would separate at
most 94 and 72, so it was not pre-registered. Decided from it: the referee's nested-list fix
comes first, then a call-site chain is the candidate, under a restated rule 1, on a forward
window of commits. All of it is in
[`run-2-diagnostic.md`](../scripts/identity-spike/scoring/results/run-2-diagnostic.md), and it is
pre-registered properly before the next run.

#### Run 3, pre-registered 2026-11-20, before any of its numbers

Everything below was fixed before run 3 has a single number, and before any commit it is judged
on exists in full: its window closes on 2026-11-29. The inputs (commits, builds, browser) are in
[`CORPUS.md`](CORPUS.md), "Run 3". The scoring definitions are in
[`scoring/README.md`](../scripts/identity-spike/scoring/README.md). **Any change after a run 3
number is seen makes a different run, reported separately.**

**What had been seen.** All of run 2's numbers and its diagnostic, on the twenty run 2 commits.
The site referee was smoke-tested on the two exposed commits: there, element counts, page errors,
and whether every element has a site sequence were read. No grouping, merge or split count from
it has been computed anywhere. No commit after either pin has been built or read.

**The candidate: the call-site chain.** Fixed with the maintainer on 2026-11-20.
- *Stamping.* In the same scope as today's stamps, a measurement-only Babel plugin stamps every
  component element (capitalised or member-expression name, except fragments) that a named
  component writes, with `data-rastro-caller="<owner>"`. The owner is the name
  `babel-plugin-rastro` already gives (`owningComponent`). The attribute is appended, so where
  props pass through several components, the nearest call site wins, as host stamps already
  do. It reaches the DOM only where a component spreads unknown props onto a DOM element.
  Today's host stamps are unchanged.
- *The chain.* `attributeChain`, with each name qualified by its call site. The walk, `NOISE`,
  the collapsing of consecutive repeats and the cap of `MAX_CHAIN_DEPTH` (4) names are
  unchanged. Where a `data-rastro-caller` reached the DOM, the component that wrote that element
  reads `caller:component`, as one name. A `View` div written in `SelectCell` reads
  `…>SelectCell:View`. Where no caller stamp reaches the DOM, the chain is `attributeChain`'s.
  - A run of one component takes the caller of its outermost element that has one. Unstamped
    elements between them do not break the run. Once the cap is full, the last run is still
    read to its outermost element.
  - A caller that is `NOISE`, or names the component itself, adds no qualifier. A `NOISE`
    component is skipped with its caller, as `attributeChain` skips it.
  - An element with a caller and no component stamp adds the caller as a plain name. This is a
    library component spreading props an app component gave it: `<MuiButton>` written in
    `OrderList` reads `OrderList`.

  *Amended with the maintainer 2026-12-01, before any run 3 number existed, and before any
  window commit was listed or built.* The 2026-11-20 text had each element add its component
  and then its caller as two names (`…>SelectCell>View`), under the same cap. Wherever props
  were spread, that chain held fewer components than `attribute`'s, and a shorter chain churns
  less on its own, so run 3 could not have told the caller's information from the lost depth.
  One name per component keeps the reach equal, and the comparison is of the caller alone.
  The plain-name rule for library elements was not addressed by the 2026-11-20 text, and was
  fixed in the same amendment.
- *The fingerprint* is that chain, role and accessible name, composed as `fingerprint()`
  composes them.
- It lives in `scripts/identity-spike/` until it passes. Nothing in the published packages
  changes for this run.

**The referee: by JSX site** (`scripts/identity-spike/src/site-referee.ts`). It replaces the
2026-11-19 decision's path-matching definition, which was never built. In a grid of rows ×
keyed columns, keys cannot say which list is the loop, and sites can (its README). Two elements
are copies of one control when their site sequences are equal. Code the build does not stamp
gives a range: copies under the merging bound, distinct under the splitting bound. The key
referee is reported beside it and judges nothing.

**Rule 1, restated for run 3.** Domination as before, over four axes:
- (a) false merges;
- (b) untouched churn;
- (c) false splits;
- (d) **split repeats**: copies of one control, by the referee, wearing different fingerprints.

(a) and (d) are ranges. Each is computed in two worlds: copies grouped by the merging bound,
then by the splitting bound. A strategy dominates only if it does so in both worlds. Otherwise
that comparison is undecided, and undecided never passes.

The candidate passes rule 1 only if, **on each app**:
- it dominates `attribute`, the shipped fingerprint, on all four axes;
- it dominates role + name on (a), (b) and (d). False splits are matched by role + name, so role
  + name has none by construction. Its zero is not a measurement, and is not compared.
  *Agreed with the maintainer 2026-11-20. The 2026-11-19 decision compared all four axes,
  which would have required the candidate to have no false splits at all.*
- it beats selector path. If selector path fails rule 2 on that app, it is beaten. Otherwise
  the four-axis test applies.

**Rules 2 to 4 are unchanged**, and are judged on the candidate. Rule 2 must hold on each app.
Rules 3 and 4 follow their hand steps on the forward window, as for run 2.

**Judged on the forward window only.** Run 2's twenty commits are rerun under the same runner,
and every number from them is reported beside the verdict and labelled seen. They decide
nothing.

**Reported, not judged:**
- `attribute` against both baselines on the forward window: whether run 2's rule 1 failure holds
  on commits nobody has seen.
- How far the caller stamps reach. That is the share of elements with a `data-rastro-caller` on
  or above them, and the share whose candidate fingerprint differs from `attribute`'s.
- Selector path and `attribute` compared between the two builds at each commit. Caller stamps
  that reach a stylesheet call can change class names.

**What the outcome decides.**
- *The candidate passes rules 1 and 2 on both apps:* it replaces `attribute` as Rastro's
  fingerprint. `babel-plugin-rastro` then stamps component elements, which reverses its
  host-only rule, and `rastro-core` reads both attributes.
- *It fails either:* it is not shipped, and the redesign continues. §3.2 has not passed.

**Outcome, 2026-12-02: rule 1 failed, rule 2 passed.** The call-site chain passes rule 1 on
Actual and fails it on react-admin, and it had to pass on each app. It is not shipped. Rastro's
fingerprint stays `attribute`, `babel-plugin-rastro` stays host-only, and §3.2 stays at
fingerprint redesign. The numbers, the verdicts and the caveats are in
[`scripts/identity-spike/scoring/results/run-3.md`](../scripts/identity-spike/scoring/results/run-3.md).
Three findings from it bear on whatever is pre-registered next, and none reverses the verdict:
- **The candidate mostly measured a deeper chain, not the caller.** The 2026-12-01 amendment
  meant to hold depth equal to `attribute`'s and did not: on react-admin every chain that
  differs is longer, and on Actual most are. Run 3 says a deeper chain merges less. It does not
  say the caller carries identity.
- **React-admin's screens did not change across the window.** Every fingerprint under every
  strategy is the same at all ten commits, so the app gave no churn or false-split evidence.
- **Those two decided react-admin together with run 2's second caveat.** Selector path cannot
  merge by construction, and on screens that do not change it cannot churn either. It then
  passes rule 2, and the four-axis test can only be won with zero false merges. Actual's pass
  rests on the other branch: selector path failing rule 2, which is provisional on the hand
  review of its 466 untouched instances.

Rules 3 and 4 were scored on 2026-12-09 and cannot change its verdict. The hand steps were an
agent's. Rule 3 reads the site referee in both worlds, and a row is clear only if it is clear in
both (agreed with the maintainer that day, before any rule 3 number).
- *Rule 3 fails on Actual and passes on react-admin.* Two of Actual's flow elements share a
  call-site fingerprint with another control at every commit: the new row's Date field and the
  new transaction's select cell. Six more of its 20 are not captured at all.
- *Rule 4: resolution dominates both cheaper proposers on Actual,* with 23 correct, none wrong
  and 11 abstentions on 34 vanished fingerprints, all from two edits. On react-admin nothing
  vanished, so (d) is unanswered there.
 The next candidate, its rule 1 and the commits it is judged on are pre-registered with the
maintainer before any of its numbers, as run 3's were. *Run 4 is pre-registered below.*

#### Run 4, pre-registered 2026-12-09, before any of its numbers

*Retired 2026-12-16, before any of its data, when the direction changed
([`ROADMAP.md`](ROADMAP.md)). Where it stopped is in [`CORPUS.md`](CORPUS.md), "Run 4 is
retired". The pre-registration below stands as written.*

Agreed with the maintainer on 2026-12-09. The inputs (apps, pins, windows, builds) are in
[`CORPUS.md`](CORPUS.md), "Run 4". The scoring definitions run 3 added
([`scoring/README.md`](../scripts/identity-spike/scoring/README.md), items 11 to 20) carry over
unchanged unless this section replaces them. **Any change after a run 4 number is seen makes a
different run, reported separately.**

**What had been seen.** All of runs 2 and 3: their numbers, diagnostics, hand steps and the rule
3 and 4 scores. On run 3's data, after its verdict:
- the mechanisms behind selector path's 466 untouched instances on Actual, which are a theme
  colour change and React `useId` renumbering;
- the count of react-admin commits touching `examples/demo/src` (3 of 196 first-parent commits,
  2026-05-01 to 2026-11-29).

For Excalidraw, only its build configuration at the pin was read. Nothing was installed, built
or captured. For every app, the pin's own SHA and committer date were read, and no later commit
has been listed.

**What run 3 left, and what run 4 tests.** Run 3 showed that a deeper chain merges less. It could
not show that the caller adds anything, because the call-site chain was deeper than `attribute`'s
for most elements. Run 4 separates the two with two candidates, each read through the same walk:
- **A, the deep chain:** `attributeChain` with the cap raised from 4 to 8. Nothing else changes:
  the walk, `NOISE` and the collapsing of consecutive repeats are as shipped. If A ships, it
  ships as a constant (`MAX_CHAIN_DEPTH`).
- **B, the qualified chain:** A's chain with each name qualified by its call site, as run 3's
  call-site chain qualifies it (`caller:component`), at the same cap of 8. It drops run 3's
  plain-name rule: an element with a caller stamp and no component stamp adds nothing, as
  `attribute` sees nothing there. Every other run 3 rule for qualifying a run holds. So **B's
  chain with its qualifiers removed is A's chain, element for element**, and a test enforces
  that. Comparing B with A compares the caller alone.

The fingerprint for each is its chain, role and accessible name, composed as `fingerprint()`
composes them. Both live in `scripts/identity-spike/` until one passes. B reads the `call-site`
build. A reads `as-shipped`, as `attribute` does.

*The cap of 8 is a design parameter, not a measurement.* It doubles the shipped cap, and it was
chosen without a corpus number. A deeper chain is expected to merge less and split more on
edits higher in the tree. Rule 1's false splits (c) are where that cost shows, so the cap is
judged, not assumed. Any other cap is a different candidate. How many elements reach the cap
under each candidate is reported.

**The referee: by JSX site, in two worlds, unchanged from run 3.**

**Rule 1, per candidate and per app.** Domination over run 3's four axes, decided only when
both worlds agree. The baselines are run 3's: `attribute` (cap 4, shipped), role + name, and
selector path.
- **On Actual and Excalidraw**, as in run 3. The candidate must dominate `attribute` on all
  four axes, and dominate role + name on (a), (b) and (d). It must also beat selector path:
  through selector path failing rule 2 on that app, or otherwise by the four-axis test.
- **On react-admin**, the same against `attribute` and role + name. Against selector path the
  comparison is reported and not judged. *This is the one change in run 4 that favours the
  candidates, it was made after seeing run 3's numbers, and it is recorded as such.* The
  reason: react-admin's own source almost never changes, so a window shows one interface.
  On one interface selector path cannot churn, and it never merges by construction. The
  comparison then measures merges alone, which selector path wins whatever the candidate is.
  What the comparison is for, whether the project's bet against selector paths holds, needs
  an interface that changes, and Actual and Excalidraw are judged on it. React-admin is kept
  for merges and split repeats, where it is informative.

**Rule 2, unchanged, on each app**, for each candidate.

**Rules 3 and 4 are judged on each candidate that passes rules 1 and 2 on every app**, from the
forward window, as for run 3: rule 3 by the site referee in both worlds (item 18), and rule 4's
blind labels made before any proposer runs. A candidate that fails rule 1 or 2 is not taken
through the hand steps.

**What the outcome decides.**
- *Neither passes rules 1 and 2 on every app:* neither ships, and the redesign continues.
- *Only A passes:* A replaces `attribute`. The cap becomes 8, a fingerprint change that splits
  every stored identity once, recorded as a conventions version.
- *Only B passes:* B replaces `attribute`, which reverses the plugin's host-only rule, as run 3
  pre-registered for its candidate.
- *Both pass:* B ships only if it dominates A in both worlds on every judged app. Otherwise A
  ships. It is simpler, and a caller that does not beat the depth it rides on has not earned
  the plugin's reversal.
- As in run 3, rules 1 and 2 decide what ships. Rules 3 and 4 are scored and reported.
- **A candidate that ships passes §3.2 as a gate**, and §3.3 may start. Settled by the
  maintainer on 2026-12-10, after run 4 was pre-registered and before any of its numbers. Rules
  3 and 4 do not hold the gate: their results are recorded as the shipped fingerprint's known
  limits, and Phase 0 is read with them in mind. If neither
  candidate ships, §3.2 has not passed.

**Judged on the forward window only.** Run 3's forward commits (`3:1` to `3:10`, both apps) are
rerun and reported, labelled seen, and decide nothing.

**Reported, not judged:**
- B against A, per app and axis.
- `attribute` against both baselines, on the new window.
- The share of elements whose chain reaches the cap of 8, under A and B.
- Selector path against each candidate on react-admin.
- What run 3 reported: cross-build differences, and caller reach, which run 4's runner
  records (run 3's could not).

**If Excalidraw fails its build check** (`CORPUS.md`, "Run 4"), run 4 goes ahead on Actual and
react-admin. Selector path is then judged on Actual alone, and the report says so.

---

### 3.3 — The two fixes Phase 0 actually requires · ~1 week · only after 3.2 passes

Deliberately sequenced after the spike: if identity fails, these are never built.

**Session persistence + the §4.5 idle rule.** Today every reload is a new visitor and a new
session, because no browser storage is used. On real traffic this does not degrade the
analysis, it *invalidates* it: `FlowEdge.count` is sessions, and `dropoffRate` is "hit this
node, then ended." Both become noise when sessions die at page boundaries. `sessionStorage`
for `session.id`, `localStorage` for `ux.anonymous_id`, 30-minute idle default, threshold
configurable. This also settles §17 unknown #3 by forcing the rule to be written down.

**The unload path (§4.4).** `ux.form_abandon` and exit are precisely the signals Phase 0 wants
to put in front of a designer, and they are the ones that die on teardown —
`transport.ts` relies on the exporter's `fetch` keepalive, and `sendBeaconOtlp()` sits unused
because the one-method `Exporter` interface cannot express "deliver during teardown."

⚠ Fixing this **modifies a seam**, and §19's closing names clean seams as the *other*
existence condition. Grow `Exporter` by an optional second method so every existing exporter
stays valid, keep batching and the flush lifecycle above the seam per §19.6, and do it now
while nobody depends on `0.0.1`.

**Done for both:** driven in a real browser, not just jsdom — per `NOTES.md`, four bugs were
found that way that unit tests missed and would have kept missing. Specifically: a reload
mid-session continues the session; a 31-minute idle starts a new one; a form abandoned by
closing the tab arrives at the collector.

---

### 3.4 — The privacy minimum for touching someone else's users · ~2 days

Not the full §4.9 allow/deny model — the minimum that makes instrumenting a stranger's
production app defensible:

- a `consent` flag on every event (§15),
- a `track()` prop deny-list covering numeric PII (`{ userId: 84213 }` is currently
  unredacted),
- a one-page written statement of what Rastro collects, that the host app's owner can
  actually read.

This is a precondition §16 omits entirely.

---

### 3.5 — Run Phase 0 · ~1 week of traffic, then a few days of analysis

One flow. `data-telemetry-id` hand-placed on its elements, which sidesteps minification
entirely and *is* the manual instrumentation §16 asks for. Autocapture on for everything else,
derived fingerprints treated as untrusted. Collect a week.

Then do the sequence analysis and the interpretation **by hand** — no `Interpreter`, per §1
and per §16's own wording.

**Done:** one Observation · Evidence · Hypothesis · Recommendation document in §11's shape,
**with no confidence number** (§11: confidence is theatre until Phase 7), delivered in person.

**How we know it worked:** not enthusiasm in the room. A change shipped or scheduled within
two weeks. §16's bar is *"I'm changing this tomorrow"* — hold it there.

Note what this actually tests: whether a *hand-made* recommendation from this data is trusted.
That is the **upper bound** on the AI version. If a careful human analysis does not clear the
bar, §17 unknown #6 is answered negatively and no model fixes it.

---

### 3.6 — Write the verdict down · ~1 day

Into `NOTES.md`, in the same register as the rest of it: both gates, the numbers, and what we
would do differently. **A negative result recorded honestly is the most valuable artifact this
plan can produce, and it is the one most likely to go unwritten.**

---

## 4. Timeline

| | Item | Effort | Depends on |
|---|---|---|---|
| 3.0 | Tag `v0.0.1` | minutes | — |
| 3.1 | Recruit Phase 0 host | 1–3 weeks, mostly waiting | starts day 1 |
| 3.2 | Identity spike | ~1 week | — |
| 3.3 | Session persistence + unload | ~1 week | 3.2 passing |
| 3.4 | Privacy minimum | ~2 days | — |
| 3.5 | Phase 0 run | ~1.5 weeks | 3.1, 3.3, 3.4 |
| 3.6 | Verdict | ~1 day | 3.2, 3.5 |

Roughly **4–6 weeks**, with 3.1 running in the background throughout.

---

## 5. Explicitly not doing

The plan's discipline has been to scope narrow on purpose. Each of these is a decision on the
record, not an oversight.

| Not doing | Why |
|---|---|
| ClickHouse / columnar store (§8) | 50k events is not a binding cap at zero users. §8 says name the engine early because it is expensive to change — but the query shapes that decide it come from the Phase 0 app. |
| Funnels (§9) | A funnel needs a human to define the steps. That human is Phase 0's *output*, not its input. |
| Segmentation / user properties (§14) | Same dependency, and nothing to segment without traffic. |
| Spaghetti-taming beyond `minEdgeCount` (§8) | Undecidable on ten demo nodes. Phase 0 produces the first real graph and will say whether loop collapsing or long-tail folding is the one that matters. |
| `Impact × Confidence × Frequency` ranking (§11) | §11's own text: confidence is theatre before Phase 7. Frequency-only is the honest state. |
| `Interpreter` / any AI (§1, §11) | By charter, after the analytics stand alone. Phase 0 is the test of whether they do. |
| Build-time plugin (§4.3) | **Conditionally deferred, not dismissed.** It becomes the immediate next work if the prod collision number from 3.2 is bad *and* Phase 0 comes back positive. Building it before Phase 0's answer is building the fix for a tool that may not exist. **Overtaken 2026-09-02:** the Babel plugin was built with neither condition met. The prior-art survey the evening before (`PRIOR-ART.md`) found Sentry already ships the same plugin, which bounded its cost, and concluded that component identity is the differentiator itself, not a prerequisite for one. That made the plugin central rather than an escape hatch. Phase 0 still does not need it. The row now governs the **SWC port** (Next.js), which stays deferred until both conditions are met. |
| Per-router `RouteAdapter`s (§4.6) | Build the one the Phase 0 host app needs. One adapter chosen by evidence, not four on spec. |
| Full §4.9 allow/deny model | Deny-list only, per 3.4. The general model waits for a real app's requirements. |
| Identity resolution — the alias layer (`IDENTITY-RESOLUTION.md`) | **Deferred with an explicit trigger, not dismissed.** Designed, unbuilt. Its go/no-go is measurement (d) above: if drift proves detectable, build it after Phase 0 returns positive. It changes what `buildGraph` keys on, adds persisted state to the collector, and needs a review surface in the dashboard — too much to build on speculation, too load-bearing to leave undesigned. |
| rrweb session replay (§12, §14) | §12 calls it the real answer to causation. Phase 0 is exactly the experiment that shows whether §13.1's timeline is a sufficient substitute — run it before paying rrweb's complexity and privacy cost. |
| Browser-level E2E in CI | Real, but moves neither gate. The CDP driving already exists as scripts; keep it manual for now. |

---

## 6. Against §17's unknowns register

**Directly resolved**

- **#1 Fingerprint stability** — the entire subject of 3.2, and the register's one entry
  explicitly marked *"measurable early; measure it."*
- **#6 AI trust** — 3.5 tests its upper bound.
- **#3 Sessionization rule** — 3.3 forces the rule to be written; the Phase 0 traffic says
  whether 30 minutes fits.

**Informed but not settled**

- **#4 Build-plugin burden** — the dev-vs-prod collision gap prices the *benefit* precisely.
  The Babel plugin now exists (§5). The SWC *cost* stays open until a port is written.
- **#2 The automatic-capture line** — the Phase 0 host will say what reads as noise. One app,
  which is one data point rather than an answer.

**Newly exposed**

- **#7 Consent bias** stops being hypothetical the moment the host app has a consent gate: the
  accept rate becomes visible, and the dashboard has to state which population a number
  describes.
- **New: the collision metric has no agreed definition.** A repeated list item sharing a
  fingerprint is correct behavior, so "collision rate" is undefined until the
  semantic-distinctness rule is fixed. This is the wrinkle in 3.2 and it is a genuine open
  question about §4.2.1's decision to exclude position hints. **Partly closed:** the React-key
  referee in `scripts/identity-spike/` decides the keyed cases and explicitly declines the
  rest, so what remains open is narrower — unkeyed lists, and elements sharing one JSX site
  through a design-system component.

**Untouched, and correctly downstream of both gates**

- #5 (mining algorithm fit), #8 (confidence calibration), #9 (semantics vs. automation).

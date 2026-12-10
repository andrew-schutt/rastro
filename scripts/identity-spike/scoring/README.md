# scoring/ — §3.2's numbers, from the frozen run's captures

Reads the captures the frozen runner wrote to `$RASTRO_CORPUS/captures/` and computes what
[`VALIDATION-PLAN.md`](../../../docs/VALIDATION-PLAN.md) §3.2's four rules need. It is outside
the freeze guard's paths on purpose: it is written while the run proceeds. It may import the
frozen referee (`src/repeat-oracle.ts`) and proposers (`src/drift-proposers.ts`), and never
changes them.

**The corpus and this scoring are the standing measure of identity.** Every later change to
the fingerprint is judged on them the same way, as a new run under a new freeze, with
definitions fixed before its numbers are seen. Each run's written report goes in
[`results/`](results/). **[Run 2](results/run-2.md) is the first scored run: rule 1 failed and
rule 2 passed.** **[Run 3](results/run-3.md) judged the call-site chain on a forward window:
rule 1 failed (it passes on Actual, not on react-admin) and rule 2 passed.** A candidate designed after seeing run 2 has to be judged on corpus commits that
nobody has seen. The run 2 apps can be reported alongside, labelled as seen. [The run 2 diagnostic](results/run-2-diagnostic.md) is
seen data too, and every later run discloses it.

## Pre-registered 2026-11-17, before any corpus number

The plan leaves the definitions below open, and each one moves a number. They were fixed here,
agreed with the maintainer, and committed before any scoring code existed. The run had started
at that point, and no score had been computed on any capture. **Any change after a number is
seen makes a different score, reported separately.**

1. **"Touched" is component-level (rule 2).** A commit pair touches an element when the app's
   own diff between the two commits changes a line inside the definition of any component in
   the element's recorded `ancestry`, in that component's file. File-level touching (any change
   to the file) is reported beside it and never judged. File-level would excuse churn caused by
   an unrelated edit elsewhere in the same file, which is the lenient direction. A component
   whose definition cannot be located in its file is **undetermined**, and its churn is
   investigated by hand like any untouched instance. It is never assumed touched.
2. **Rule 4's blind labels cover strategy 5 only** (`attribute+file`, the shipped default the
   resolution layer would sit on). *Since 2026-11-18 the shipped default is `attribute`, the
   chain without its file, and `drift.ts` labels that; the `anchor` proposer abstains on every
   subject, having no file.* Every strategy 5 fingerprint present at one commit and absent
   at the next is labelled, from the diff, before any proposer runs. The three proposers run on
   strategy 5. Other strategies' churn is counted for rules 1 and 2 and not labelled.
3. **Rule 3's rows are matched by hand at commit 10**, from the description. At every other
   commit a tool proposes the element whose description is identical to the commit-10 match,
   and a person confirms it. An element with a changed description, or more than one identical
   one, is matched by hand. The tool shows descriptions only, never a fingerprint or a verdict.
   Every match records who made it and whether it was proposed or by hand.
4. **Collisions are judged per screen and per flow state.** Two distinct elements sharing a
   fingerprint on one screen or state are a collision. Collisions across screens are reported,
   not judged, since events carry the route.
5. **Load 1 is scored.** The rebuild control already holds load 2 identical for the judged
   strategies. For strategy 2, the elements whose fingerprint differs between loads are reported
   beside its numbers.
6. **Every captured element counts**, hidden ones included, as `CORPUS.md` pre-registered.
   Visible-only numbers are reported beside them.
7. **False splits (rule 1c)** match elements across a commit pair by screen, role and accessible
   name (strategy 1's parts). An element whose key is not unique on its screen at either commit
   is skipped, and the skipped count is reported. A matched pair whose fingerprint changed is a
   false split under that strategy.
8. **False merges for rule 1's domination test are a range.** The referee gives a lower bound
   (the key evidence, `distinctElements.atLeast`) and an upper bound (no key means no loop,
   `atMost`). The count for a fingerprint is distinct elements minus one. A strategy dominates on
   false merges only if it does so under both bounds. If the bounds disagree, that comparison is
   reported as undecided, never decided on whichever bound favours one side. `undecided` pairs
   are reported and inspected by hand, as §3.2 requires.
9. **Rules 1 and 2 read the screens. Rule 3 reads the flow states.** Rule 1 counts "every
   interactive element" of a commit, which is what the screens hold. Rule 3's rows name flow
   states. Counting the states in rule 1 as well would count every element on both a screen and
   a state twice. *Added while writing the code, before any number. It is the reading the docs
   already imply, and it was flagged to the maintainer.*
10. **A churned fingerprint worn by several elements is untouched if any of them was.** Every
    element wearing a vanished fingerprint changed, so an untouched one changed without cause.
    Otherwise it is undetermined if any was, otherwise touched. This applies item 1 in the strict
    direction. *Added while writing the code, before any number.*

Already fixed elsewhere and applied unchanged: in run 2, strategy 3 was judged on the `mangled`
build and the five others on `as-shipped` (§3.2 rule 1). Since 2026-11-18 three strategies
remain and there is one build, so the scoring reads `as-shipped` for all of them. A flow state listed as void at a commit has no
rule 3 verdict there (`CORPUS.md`, 2026-11-17). A commit whose rebuild control failed on
either build is void (`CORPUS.md`, 2026-11-09): it is dropped from both builds, with both pairs
it is part of, and reported. *The report applied this only from 2026-11-18, before any number;
until then it read a failed commit's load 1 as if it had passed.* A screen absent at a commit is reported absent,
not replaced. The first scored run uses the `key` referee alone (`VALIDATION-PLAN.md` calls it
run 1; it is run 2, since run 1 was void and never scored).

## Pre-registered 2026-11-20 for run 3, before any of its numbers

Run 3's rules are in `VALIDATION-PLAN.md` §3.2, "Run 3", and its inputs in `CORPUS.md`, "Run 3".
Items 1, 3 to 7, 9 and 10 above apply unchanged. These replace or add to the rest:

11. **The referee is the site referee** (`src/site-referee.ts`), on the sequences each capture
    records. It gives two groupings of a screen's elements into copies of one control:
    - the **merging world**: equal `lower` sequences, so unstamped code counts as loops;
    - the **splitting world**: equal `upper` sequences, so it counts as different things.

    An element with no sequence is its own control in both. Every count below is computed in
    each world. A comparison is decided only when both worlds agree, and is otherwise undecided.
    That replaces item 8's bounds.
12. **False merges**, per screen and world: for each fingerprint, distinct controls minus one,
    summed.
13. **Split repeats**, per screen and world: for each group of copies, the distinct
    fingerprints it wears minus one, summed. Copies are of one control by the referee, so a
    fingerprint that tells them apart has split one control. Counted on screens like rule 1.
14. **Each strategy is read from its own build.** The call-site chain is read from `call-site`;
    role + name, selector path and `attribute` from `as-shipped`. That holds for every axis,
    rule 2's touched included. A commit void on either build is void for all strategies.
15. **Rule 4's blind labels cover the call-site chain**, the fingerprint the resolution layer
    would sit on if it passes. The `anchor` proposer abstains, as it has since 2026-11-18.
16. **Rule 3's rows are matched by hand at the window's commit 10**, then proposed and confirmed
    at the other nine, as item 3 says.
17. **Reported, never judged:**
    - The key referee's counts beside the site referee's.
    - Caller reach on `call-site`: the share of elements with a `data-rastro-caller` on them or
      on a DOM ancestor, and the share whose call-site fingerprint differs from their
      `attribute` fingerprint on the same build.
    - Cross-build differences for selector path and `attribute`, per screen. Elements are
      matched by document order when both builds captured the same number on that screen.
      Otherwise the screen is reported as not compared.
    - Visible-only counts, as item 6.
    - Run 2's twenty commits, rerun, under every heading, labelled seen.

### Added 2026-12-09 for run 3's rules 3 and 4, before either has a number

Rules 1 and 2 were scored on 2026-12-02 and the hand steps were done after. Nothing below was
needed by rules 1 and 2, and no rule 3 or rule 4 number existed when it was written: no row had
been judged and no proposer had run on run 3. Item 3's row judge used the key referee, and run
3's referee is the site referee, so rule 3 needs its reading in two worlds.

18. **Rule 3 is judged in both worlds, and a row is clear only if it is clear in both.** *Agreed
    with the maintainer 2026-12-09.* In its state, a row's element collides in a world when
    another element of that state wears its fingerprint and is a different control in that
    world (item 11). A row that collides in either world collides, and the report says in
    which. Rule 3 is an absolute zero, and undecided never passes elsewhere, so a row the two
    worlds disagree on cannot count as clear. The key referee's verdict is reported beside it
    and judges nothing.
19. **Rule 3 is judged on the call-site chain, on the forward window, from the `call-site`
    build**, where the rows were matched (item 16). A row with no element, and a row in a state
    the rebuild control voided, are reported and not judged, as for run 2. The other three
    strategies are reported beside it from `as-shipped` (item 14). A match is carried there only
    where the element at the same index has the identical description. Otherwise the row is
    unmatched for that strategy.
20. **Rule 4 runs the frozen proposers on the call-site chain's records**, over the forward
    window's pairs, from the `call-site` build's screens, against `labels/run-3/<app>.json`
    (item 15). An app with no labels file is scored only if no fingerprint vanished. The verdict
    is `ruleFourVerdict`'s, per app, unchanged.

## Scoring run 3

`run-3.ts` scores run 3 from `$RASTRO_CORPUS/run-3/captures/`, under the runner frozen at
`b6d2d54`. It was written during the run, before any run 3 capture was read, and tested on
synthetic captures only (`run-3.test.ts`). `report.ts` stays as run 2's.

```bash
node scripts/identity-spike/scoring/run-3.ts      # rules 1 and 2, forward window judged, reruns seen
```

It writes to `$RASTRO_CORPUS/run-3/scores/<timestamp>/`. Rules 3 and 4 are reported pending
there. Once their hand steps are in, `run-3-hand.ts` scores them (items 18 to 20):

```bash
node scripts/identity-spike/scoring/run-3-hand.ts # rules 3 and 4, forward window
```

It writes to `$RASTRO_CORPUS/run-3/scores/<timestamp>-hand/`.

Their worksheets name the run. Run 3's read the forward window only, from the `call-site` build,
and rule 4's label the call-site chain (items 14 to 16). They read only captures from the frozen
runner. *Pointed at run 3 on 2026-12-02, after rules 1 and 2 were scored and before any row was
matched or any pair labelled.*

```bash
node scripts/identity-spike/scoring/worksheets.ts rule3 actual 3   # sheet for matching rows at 3:10
node scripts/identity-spike/scoring/worksheets.ts rule4 actual 3   # one sheet per forward pair, to label blind
```

Sheets go to `$RASTRO_CORPUS/run-3/worksheets/<app>/`. Answers go in `matches/run-3/<app>.json`
and `labels/run-3/<app>.json`, in the formats below, keyed by the window's commit index (`"10"`,
`"1-2"`). Run 2's answer files keep their paths.

*Reviewed with the maintainer 2026-12-02, after all 80 captures and before any was scored or
read.* `run-3.ts` was checked against items 11 to 17 and the rule 1 text. One reading was
confirmed. Selector path fails rule 2 on an app when it has untouched churn. The candidate then
beats it on that clause, pending the hand review of those instances, and the four-axis test
applies only if the review excuses every one. Undetermined churn alone leaves the comparison
undecided. All 80 captures ran under `b6d2d54`. One (`actual` `3:1` `as-shipped`) records a
dirty tree: scoring files were uncommitted then, outside the guarded paths, so the guard ran
and passed.

**One item 17 number cannot be reported.** Caller reach has two shares. The first is elements
with a `data-rastro-caller` on them or on a DOM ancestor. The frozen runner does not record it
(`src/page.ts` captures no attribute presence). It is reported as not recorded, and is never
estimated from other fields. The second share, call-site fingerprints that differ from
`attribute` on the same build, is reported.

| File | What it does |
|---|---|
| `sites.ts` | The site referee's two worlds: false merges and split repeats per screen (items 11 to 13) |
| `run-3.ts` | Run 3's numbers and rule 1 comparisons, with `dominatesInBothWorlds` from `dominance.ts` |
| `run-3-hand.ts` | Run 3's rules 3 and 4 from the hand steps: rows by the site referee in both worlds, and the proposers on the call-site chain |
| `run-3-depth.ts` | How the call-site chain differs from `attribute`'s, on seen data; not part of any rule ([results](results/run-3.md)) |

## Running it

Once every commit is built and captured under the freeze:

```bash
node scripts/identity-spike/scoring/report.ts                     # rules 1 and 2; 3 and 4 once their inputs exist
node scripts/identity-spike/scoring/worksheets.ts rule3 actual 2  # sheet for matching rows at commit 10
node scripts/identity-spike/scoring/worksheets.ts rule4 actual 2  # one sheet per pair, to label blind
```

Reports go to `$RASTRO_CORPUS/scores/<timestamp>/`, worksheets to `$RASTRO_CORPUS/worksheets/`.
Copy each run's numbers into `results/run-N.md`, with what they decide and how far to trust
them. The human inputs live here, so they are reviewed with the results:

- **`matches/<app>.json`**: commit index → row id → `{ state, element, by, matcher, note? }`. Match
  commit 10 by hand first. `rule3` then writes proposals for the other nine commits, each to be
  confirmed. A `null` proposal is matched by hand. `element: null` with a `note` means the row's
  element is not there, or capture cannot see it, which is reported and not substituted.
- **`labels/<app>.json`**: pair (`"1-2"`) → fingerprint → `{ kind, as?, evidence }`. Copy the
  template `rule4` writes, and fill every entry from the diff before running the report. The
  proposers refuse to run while any subject is unlabelled.

| File | What it does |
|---|---|
| `captures.ts` | Reads load 1 of a capture, and picks each strategy's judged variant |
| `collisions.ts` | False merges per screen, through the frozen referee |
| `touched.ts`, `git.ts` | Component-level touching, from the pair's diff in the corpus clone |
| `churn.ts` | Rule 2's churn instances and rule 1c's false splits |
| `dominance.ts` | Rule 1's domination, undecided when the merge bounds disagree |
| `flow-rule.ts` | Rule 3's row judgement, and proposals by identical description |
| `drift.ts` | Rule 4's records, the blind worksheet, the scores and the verdict |
| `report.ts`, `worksheets.ts` | The two commands |
| `run-2-diagnostic.ts` | Where run 2's merges live, on seen data; not part of any rule ([results](results/run-2-diagnostic.md)) |
| `results/` | Each scored run's written report |

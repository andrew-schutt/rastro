# §3.2 run 3: the written report

The report [`VALIDATION-PLAN.md`](../../../../docs/VALIDATION-PLAN.md) §3.2, "Run 3", asks for.
It judges one candidate, the call-site chain, on a forward window of ten commits per app that
nobody had seen ([`CORPUS.md`](../../../../docs/CORPUS.md), "Run 3"). Everything was captured
on 2026-12-02 by the runner frozen at `b6d2d54`, and scored the same day by `run-3.ts` under
items 11 to 17 of [`../README.md`](../README.md). Run 2's twenty commits were rerun under the
same runner. Their numbers are below, labelled seen, and they decide nothing.

**Rule 1 fails. Rule 2 passes.** The candidate passes rule 1 on Actual and fails it on
react-admin, and it must pass on each app. It does not ship, and §3.2 stays at fingerprint
redesign. Rules 3 and 4 were scored a week later and cannot change this (below).

Two findings limit what the numbers say, beyond the verdict:
- **The call-site chain mostly measured extra depth, not callers.** The 2026-12-01 amendment
  meant to hold chain depth equal to `attribute`'s, but it did not. On react-admin every chain
  that differs from `attribute`'s is longer, and on Actual 44.6% are. See "What the call-site
  chain measured".
- **React-admin's demo did not change across the window.** Every fingerprint, under every
  strategy, is the same at all ten commits.

## What was scored

| | Actual | react-admin demo |
|---|---|---|
| Forward commits built and captured | 10 of 10, both builds | 10 of 10, both builds |
| Rebuild controls passed | 20 of 20 | 20 of 20 |
| Void commits | none | none |
| Pairs scored | 9 of 9 | 9 of 9 |
| Elements on screens, all ten commits | 6,783 | 8,050 |
| Seen reruns (run 2's commits) | 10 of 10, all controls passed | 10 of 10, all controls passed |

All 80 captures ran under `b6d2d54`. One of them, Actual `3:1` `as-shipped`, records a dirty
tree. The scoring files were still uncommitted when it ran. They sit outside the guarded paths,
so the freeze guard ran and passed.

Each strategy is read from its own build (item 14). The call-site chain is read from
`call-site`, and the other three from `as-shipped`.

## Rules 1 and 2, the forward window

Counts are summed over the ten commits and their screens, from load 1. Merges and split repeats
are given in two worlds, written *merging / splitting*. The site referee groups copies by the
merging bound in the first and by the splitting bound in the second (item 11). A comparison is
decided only when both worlds agree.

### Actual

| Strategy | (a) False merges | (b) Untouched churn | (c) False splits | (d) Split repeats | Splits skipped | Rule 2 |
|---|---|---|---|---|---|---|
| role + name | 507 / 566 | 0 | 0 | 2291 / 2142 | 3068 | passes |
| selector path | 0 / 0 | 466 | 614 | 4636 / 4428 | 3068 | fails (466 instances, hand review pending) |
| `attribute` | 410 / 469 | 0 | 16 | 2291 / 2142 | 3068 | passes |
| **call-site chain** | **180 / 239** | **0** | **16** | **2291 / 2142** | 3068 | **passes** |

### react-admin demo

| Strategy | (a) False merges | (b) Untouched churn | (c) False splits | (d) Split repeats | Splits skipped | Rule 2 |
|---|---|---|---|---|---|---|
| role + name | 1110 / 1110 | 0 | 0 | 2590 / 2260 | 2907 | passes |
| selector path | 0 / 0 | 0 | 0 | 4230 / 3900 | 2907 | passes |
| `attribute` | 1110 / 1110 | 0 | 0 | 2590 / 2260 | 2907 | passes |
| **call-site chain** | **960 / 960** | **0** | **0** | **2590 / 2260** | 2907 | **passes** |

Undetermined churn, from components whose definition could not be located, is zero everywhere.
File-level untouched churn is reported beside rule 2 and never judged. It is 248 for selector
path on Actual and zero elsewhere. The key referee's merge counts, the visible-only counts and
the per-pair detail are in the scored report (below).

### The verdicts the plan pre-registered

- **Rule 1: fails.**
  - *Actual: passes.*
    - Against `attribute` it beats on all four axes: fewer false merges in both worlds, and
      equal on the other three.
    - Against role + name it beats on (a), (b) and (d).
    - Against selector path it beats because selector path fails rule 2. That clause is
      provisional on the hand review of selector path's 466 untouched instances.
  - *react-admin: fails.* It beats `attribute` and role + name. It does not beat selector path,
    which passes rule 2 there, so the four-axis test applies. The call-site chain has 960 false
    merges to selector path's 0. Selector path has more split repeats, 4230 / 3900 to 2590 /
    2260. That is a trade, and a trade is not domination.
- **Rule 2: passes on both apps.** The call-site chain churned only where the diff touched the
  component. Role + name and `attribute` had no untouched churn either.
- **The selector-path hand review cannot change the verdict.** It decides only whether
  selector path still fails rule 2 on Actual. If any of the 466 instances stays unexcused, the
  clause stands and Actual passes as above. If every one is excused, the four-axis test applies
  on Actual too, and it trades there as on react-admin: 180 / 239 false merges to 0 / 0, against
  16 false splits to 614. Actual would then fail as well. React-admin fails either way.

### Reported, not judged

- **`attribute` against both baselines, on commits nobody had seen.** On Actual it beats role +
  name, and beats selector path through selector path's rule 2 failure. On react-admin it beats
  neither: it is identical to role + name and trades with selector path. Run 2's finding, that
  the shipped fingerprint barely differs from role + name, holds on react-admin and does not
  hold on Actual.
- **Caller reach.** The call-site fingerprint differs from the `attribute` fingerprint on the
  same build for 6,783 of 6,783 elements on Actual and 6,740 of 8,050 on react-admin. The other
  share item 17 asks for cannot be reported: elements with a `data-rastro-caller` on them or on
  a DOM ancestor. The frozen runner did not record it, and it is not estimated.
- **Between the two builds.** The caller stamps changed no `attribute` fingerprint on either
  app. They changed 1,489 of Actual's 6,783 selector paths, through class names, and none of
  react-admin's. Every screen was compared.

## What the call-site chain measured

*A diagnostic on run 3's data, computed after the verdict. It decides nothing.* The code is
`../run-3-depth.ts`. It compares each element's call-site chain with its `attribute` chain on
the `call-site` build, over the forward window's screens.

| | Actual | react-admin |
|---|---|---|
| Elements | 6,783 | 8,050 |
| Call-site chain longer | 3,027 (44.6%) | 6,740 (83.7%) |
| Same length, different names | 2,436 (35.9%) | 0 |
| Same names, differing only by qualifiers | 1,320 (19.5%) | 0 |
| Identical | 0 | 1,310 (16.3%) |

The amendment of 2026-12-01 wrote the caller into the component's own name
(`SelectCell:View`) so the chain would hold no more names than `attribute`'s. A comparison
could then credit the caller alone, not a longer chain. It did not hold:
- **react-admin.** Every difference is extra depth. The demo's library elements carry no
  component stamp, so `attribute` reads an empty chain for most of them. The plain-name rule
  adds the caller as a name of its own (`CustomAppBar`, `CustomAppBar>ThemeSwapper`). That rule
  was fixed in the same amendment.
- **Actual.** Most differences are extra depth too. Its DOM is mostly `View` divs, and
  `attribute` collapses consecutive ones into one name (`View`). Caller names landing between
  them break those runs (`App:View>SidebarShell>SidebarShell:View>Button`). Where the cap of
  four is full, the same effect shows as different names at the same length. Only 19.5% of
  elements differ by qualification alone.

So on both apps, the call-site chain's advantage over `attribute` comes largely from depth, and
on react-admin entirely. That is the confound the amendment set out to remove. The verdict
stands as computed, since the definitions were fixed before the numbers. Read the result as
"a deeper chain merges less", not as evidence that the caller carries identity. A later
candidate that wants to test the caller has to hold depth equal in a way that survives
unstamped library elements and runs of repeated names. That has to be pre-registered before
its numbers, like everything else.

## How far to trust these numbers

1. **React-admin is one snapshot counted ten times.** Every fingerprint under every strategy is
   identical from `3:1` to `3:10`, and so is every element count (805 per commit). The builds
   are real: the commits are distinct, they gave 15 distinct bundles, and run 2's own captures
   also had 805 elements per commit. The window's changes did not reach the screens the corpus
   captures. React-admin therefore gives no churn or false-split evidence at all. Its rule 1
   result is merges against split repeats on one interface, and its seen reruns repeat the
   forward numbers exactly.
   *Added 2026-12-09, from the clone, changing no number:* between `3:1` and `3:10` the diff
   touches three files under `examples/demo/src` (`categories/LinkToRelatedProducts.tsx`,
   `dashboard/PendingReviews.tsx`, `segments/LinkToRelatedCustomers.tsx`). Everything else is
   in library packages, docs and tooling. The commits were eligible because the library is a
   build input of the demo.
2. **Selector path still cannot merge, by construction** (run 2's caveat 2). Where it passes
   rule 2, a candidate beats it only with zero false merges. This decided react-admin. The rule
   was pre-registered with that known, and it is not reread here.
3. **Split repeats did not tell the chain strategies apart.** Role + name, `attribute` and the
   call-site chain have identical (d) counts on both apps. On these apps, axis (d) separated
   selector path from the rest and nothing else.
4. **Actual's pass is provisional** on the selector-path hand review. That cannot change the
   overall verdict (above).
5. **Many elements cannot be judged for splits.** Their screen, role and name key is not
   unique, so they are skipped (item 7): 3,068 on Actual and 2,907 on react-admin, summed over
   the pairs.

## Run 2's commits, rerun under run 3's runner: seen

They decide nothing. They show how the candidate fares on the commits it was designed after.

| Strategy | Actual (a) | (b) | (c) | (d) | react-admin (a) | (b) | (c) | (d) |
|---|---|---|---|---|---|---|---|---|
| role + name | 496 / 531 | 0 | 0 | 2100 / 2000 | 1110 / 1110 | 0 | 0 | 2590 / 2260 |
| selector path | 0 / 0 | 339 | 529 | 4225 / 4090 | 0 / 0 | 0 | 0 | 4230 / 3900 |
| `attribute` | 406 / 441 | 0 | 3 | 2100 / 2000 | 1110 / 1110 | 0 | 0 | 2590 / 2260 |
| call-site chain | 180 / 215 | 0 | 5 | 2100 / 2000 | 960 / 960 | 0 | 0 | 2590 / 2260 |

On the seen commits the call-site chain would fail rule 1 on both apps. On Actual it does not
beat `attribute`, with 5 false splits to 3. On react-admin it does not beat selector path, as
in the forward window. React-admin's rerun numbers are the forward numbers exactly, because the
interface is the same.

## Rules 3 and 4

*Scored 2026-12-09, a week after rules 1 and 2, in report `2026-12-10T04-09-42-186Z-hand` (the
stamp is UTC). They cannot change run 3's verdict.* The code is `../run-3-hand.ts`, under items
18 to 20 of [`../README.md`](../README.md). Those items were written and committed before the
scorer, and the scorer was committed before it read a capture. Both hand steps were done by an
agent (Claude), not by the maintainer. The rule 4 labels were merged before any proposer ran,
and the rule 3 matches were made from descriptions alone
([`../matches/run-3/`](../matches/run-3/), [`../labels/run-3/`](../labels/run-3/)).

### Rule 3: fails on Actual, passes on react-admin

A row is clear only if it is clear in both worlds of the site referee (item 18). Verdicts are
summed over the ten forward commits, 200 per app. No row differed between the two worlds, and
no state was void.

| | Actual: clear | collides | unmatched | react-admin: clear | collides | unmatched |
|---|---|---|---|---|---|---|
| role + name | 110 | 30 | 60 | 180 | 10 | 10 |
| selector path | 140 | 0 | 60 | 190 | 0 | 10 |
| `attribute` | 110 | 30 | 60 | 180 | 10 | 10 |
| **call-site chain** | **120** | **20** | **60** | **190** | **0** | **10** |

- **Actual fails.** Two rows collide at every commit:
  - *A9, the new row's Date field,* wears `App:View>Input|input`, and so does the register's
    Search input. Neither has an accessible name by Rastro's reading.
  - *A19, the new transaction's select cell,* wears `App:View>FixedSizeList>Transaction:View|div`,
    and so do the category and cleared cells of the rows around it. They are unnamed `div`s
    written by one component.
- **React-admin passes:** none of its 19 matched rows collides, at any commit. Since its
  screens did not change, that is one interface judged ten times.
- **The call-site chain clears one row per app that `attribute` does not.** Selector path
  clears every matched row on both.
- **Unmatched rows are reported, not judged.** Six on Actual: the new row's Payee, Notes,
  Category, Payment and Deposit fields (A10 to A14) are `div`s until edited, and the new
  transaction's Payee cell (A20) is not captured. One on react-admin: the order row (R10) is a
  `tr` with a click handler. Capture would emit no event for any of them, which is a finding
  about capture, not about identity. On Actual it covers 6 of the flow's 20 elements.
- The key referee, reported beside it and judging nothing, agrees on Actual. On react-admin it
  calls 10 call-site verdicts collisions that the site referee clears.

### Rule 4: resolution dominates on Actual, unanswered on react-admin

| Actual | Correct | Wrong | Abstained |
|---|---|---|---|
| naive | 0 | 0 | 34 |
| anchor | 0 | 0 | 34 |
| resolution | 23 | 0 | 11 |

Of 34 vanished fingerprints, 32 were labelled continued and 2 replaced. Resolution named the
labelled continuation for 23, proposed nothing wrong, and abstained on 11, the two replaced
ones among them. Naive abstained on all 34 and anchor has had no file to match on since
2026-11-18. By the plan's first branch the resolution design is viable and its build trigger
stands as §5 sets it. On react-admin nothing vanished, so (d) is unanswered, not passed.

How far to trust it:
- **It is two edits.** All 34 come from two commit pairs: a wrapper around the budget table
  (22) and a wrapper around the tag buttons with two schedule buttons moved into a menu (12).
  Resolution was right on wrapper changes of one kind. It has not been tried on anything else.
- **The labels are an agent's.** They carry their diff lines and can be reread.
- **A pass is provisional by the rule's own text:** neighbours and volume are untested until
  traffic exists, and so is whether a person confirms correctly.
- **It is the call-site chain's drift,** a fingerprint that does not ship. `attribute`'s drift
  was not labelled for run 3.

## What was seen before scoring

- Everything `CORPUS.md`'s run 3 section lists: all of run 2, its diagnostic, the site
  referee's smoke test, and the window review and selection.
- Run 3's own smoke builds and captures of the two exposed commits (`2:10`), before the freeze.
  They were made under `run-3/` and are not run 3's data. They were recaptured under the freeze.
- During the run: each commit's build result and rebuild-control verdict.
- `run-3.ts` was written during the run and tested on synthetic captures only. It was reviewed
  with the maintainer on 2026-12-02, after all 80 captures existed and before any was read
  (`../README.md`).

Rules 1 and 2 were then scored once, in report `2026-12-02T15-15-59-193Z`, under
`$RASTRO_CORPUS/run-3/scores/`. The checks after it, react-admin's identical fingerprints and
the depth breakdown above, read the same captures and changed no number. The worksheets were
pointed at run 3 after scoring, before any row was matched or any pair labelled.

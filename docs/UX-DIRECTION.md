# UX direction: the dashboard

*What the dashboard must keep doing. Each rule holds until the maintainer changes it here.*

A change that breaks a rule either gets fixed or changes the rule in the same PR, saying why. A
rule is never dropped silently. The reasoning is in [`NOTES.md`](NOTES.md) ("The flow graph folds
a click"); this file is only the list to check against.

## Rules

| # | Rule | Guarded by |
|---|---|---|
| 1 | No arrow runs through a box, and no line shows through a box's text. | `layout.test.ts`, "never runs an edge through a box"; the solid boxes by eye |
| 2 | The way forward stands out. Arrows that go back or repeat a step are thin, faint and unlabelled until asked for. | By eye |
| 3 | Tapping a box shows only its arrows; tapping again clears it. The keyboard can do the same. | By eye |
| 4 | One action is one box: a click and the app event it caused count once. A rarer outcome of the same control keeps its own box. | `gestures.test.ts`; `apps/collector/src/graph.test.ts` |
| 5 | The graph starts where sessions start. | `layout.test.ts`, "starts a loop where sessions start" |
| 6 | Nothing is hidden without saying so. Filters are off by default and say how much they hide. | `layout.test.ts`, `commonPaths`, for what is hidden; the message by eye |
| 7 | Simplifying a view never changes what is stored. The Events view and the session timeline show every record they load. | `apps/collector/src/graph.test.ts` checks the stored count; the views by eye |
| 8 | It works on a phone, in dark and light. | By eye |

**By eye** means in a real browser at 390x844 and at desktop width, looking at the screenshots,
with data that loops. The demo app's straight flow does not show these problems.

## Loose ends

Known and not fixed. Remove a line when it is fixed, or when the maintainer decides to leave it.

- [ ] On a phone, zooming to fit makes the flow graph's text too small to read.
- [ ] The view has not been tried on a real iPhone, only in headless Chrome.
- [ ] Repeated Deploy clicks are flagged as rage clicks, though that is how the game is played
      (`ROADMAP.md`, phase 4).
- [ ] A click whose usual event is missing looks like any other in Flow (`NOTES.md`, known holes).
- [ ] A button whose name changes becomes several boxes. The game's reads "Ram (cost 30)" on one
      level and "Ram (cost 30, 5 left)" on another, and the name is part of its identity. A stable
      `data-telemetry-id` on the game's unit buttons would fix it. Against rule 4.
- [ ] The header's event count stops at 200, the most the Events view loads, while its session
      count covers everything. Against rule 6.
- [ ] The dashboard has no `favicon.ico`, which is its one console error.

## Reviewing against this

For any change to `apps/dashboard`, or to what `/graph` returns: go through the rules, do the
by-eye ones in a browser, and say in the PR which were checked. For a review of loose ends: check
that each rule still holds on `main`, that each guard named above still exists, and that the list
above is current. Report what slipped; do not edit a rule to match the code.

// scripts/identity-spike/scoring/run-3.ts
// Run 3's numbers, from the runner frozen for it (CORPUS.md, "Run 3"; README, items 11 to 17).
//
//   node scripts/identity-spike/scoring/run-3.ts [actual|react-admin …]
//
// Writes $RASTRO_CORPUS/run-3/scores/<timestamp>/: report.json, report.md and
// rule2-instances.json (every untouched or undetermined churn instance, each investigated by
// hand, as rule 2 requires).
//
// Judged on the forward window, run 3's ten commits per app. Run 2's ten, rerun under the same
// runner, get every number too, labelled seen, and decide nothing. report.ts stays run 2's.
//
// Every capture must come from the frozen runner. One that does not is refused, not skipped.
// Rules 3 and 4 follow their hand steps, and are reported pending here.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { StateRecord } from '../corpus/flows.ts';
import { BUILD_VARIANTS, CORPUS, type AppId, type BuildVariant, type CorpusApp, type CorpusCommit } from '../corpus/manifest.ts';
import { commitDirectory, commitLabel, corpusRoot, readFreeze, RUNNER_RUN } from '../corpus/runtime.ts';
import { RULE_1_STRATEGIES, type CorpusStrategy } from '../src/strategies.ts';
import { isVoid, readCaptureFrom, type Capture } from './captures.ts';
import { churn, falseSplits, type ChurnInstance } from './churn.ts';
import { collisions, mergeCount, visibleOnly } from './collisions.ts';
import { ALL_AXES, dominatesInBothWorlds, type Axis, type Beat, type RunThreeTotals } from './dominance.ts';
import { pairDiff } from './git.ts';
import { siteCounts, WORLDS, zero, type ByWorld } from './sites.ts';
import { touchAncestry, type PairDiff } from './touched.ts';

/** README, item 14: each strategy is read from its own build. */
export const JUDGED_ON: Readonly<Record<CorpusStrategy, BuildVariant>> = {
  'role+name': 'as-shipped',
  'selector-path': 'as-shipped',
  attribute: 'as-shipped',
  'call-site': 'call-site',
};

export const CANDIDATE = 'call-site' satisfies CorpusStrategy;

/** False splits are matched by role + name, so it has none by construction, and that axis is not compared. */
const AGAINST_ROLE_NAME: readonly Axis[] = ['merges', 'untouchedChurn', 'repeats'];

/** Screens by name: rules 1 and 2 read these (README, item 9). */
function screensOf(capture: Capture): Map<string, StateRecord> {
  return new Map(capture.load.screens.filter((s) => s.captured).map((s) => [s.screen, s]));
}

/** Rule 2 as the numbers can say it. A person investigates every instance either way. */
export type RuleTwo =
  | 'passes'
  | 'fails, pending the hand review of its untouched instances'
  | 'pending: undetermined instances to review by hand';

export function ruleTwo(untouched: number, undetermined: number): RuleTwo {
  if (untouched > 0) return 'fails, pending the hand review of its untouched instances';
  if (undetermined > 0) return 'pending: undetermined instances to review by hand';
  return 'passes';
}

export interface StrategyResult {
  totals: RunThreeTotals;
  visible: { merges: ByWorld; repeats: ByWorld };
  /** The key referee's range, reported beside and never judged (item 17). */
  keyReferee: { atLeast: number; atMost: number };
  undeterminedChurn: number;
  fileLevelUntouchedChurn: number;
  splitsSkipped: number;
  ruleTwo: RuleTwo;
  instances: (ChurnInstance & { pair: string })[];
}

function scoreStrategy(
  app: CorpusApp,
  commits: readonly CorpusCommit[],
  captures: ReadonlyMap<number, Capture>,
  strategy: CorpusStrategy,
  diffs: ReadonlyMap<string, PairDiff>,
): StrategyResult {
  const totals: RunThreeTotals = { merges: zero(), untouchedChurn: 0, falseSplits: 0, repeats: zero() };
  const visible = { merges: zero(), repeats: zero() };
  const keyReferee = { atLeast: 0, atMost: 0 };
  let undeterminedChurn = 0;
  let fileLevelUntouchedChurn = 0;
  let splitsSkipped = 0;
  const instances: StrategyResult['instances'] = [];

  for (const capture of captures.values()) {
    for (const screen of screensOf(capture).values()) {
      const all = siteCounts(screen.elements, strategy);
      const shown = siteCounts(visibleOnly(screen.elements), strategy);
      for (const world of WORLDS) {
        totals.merges[world] += all.merges[world];
        totals.repeats[world] += all.repeats[world];
        visible.merges[world] += shown.merges[world];
        visible.repeats[world] += shown.repeats[world];
      }
      const key = mergeCount(collisions(screen.elements, strategy));
      keyReferee.atLeast += key.atLeast;
      keyReferee.atMost += key.atMost;
    }
  }
  for (const [older, newer] of pairsOf(commits)) {
    const was = captures.get(older.index);
    const now = captures.get(newer.index);
    if (was === undefined || now === undefined) continue;
    const pair = pairName(older, newer);
    const diff = diffs.get(pair)!;
    const before = screensOf(was);
    const after = screensOf(now);
    const found = churn(before, after, strategy, (element) => touchAncestry(element.ancestry, app.pluginRoot, diff));
    for (const instance of found.vanished) {
      if (instance.touch === 'untouched') totals.untouchedChurn += 1;
      if (instance.touch === 'undetermined') undeterminedChurn += 1;
      if (!instance.fileLevel) fileLevelUntouchedChurn += 1;
      if (instance.touch !== 'touched') instances.push({ ...instance, pair });
    }
    const splits = falseSplits(before, after, strategy);
    totals.falseSplits += splits.split;
    splitsSkipped += splits.skipped;
  }
  return {
    totals,
    visible,
    keyReferee,
    undeterminedChurn,
    fileLevelUntouchedChurn,
    splitsSkipped,
    ruleTwo: ruleTwo(totals.untouchedChurn, undeterminedChurn),
    instances,
  };
}

/** Consecutive commits of one run's list: the deploys. */
function pairsOf(commits: readonly CorpusCommit[]): [CorpusCommit, CorpusCommit][] {
  return commits.slice(1).map((newer, i) => [commits[i]!, newer]);
}

const pairName = (older: CorpusCommit, newer: CorpusCommit) => `${older.index}-${newer.index}`;

/** One strategy against another, as run 3's rule 1 reads it. */
export interface Comparison {
  verdict: Beat;
  /** Which axes were compared, or why none were. */
  basis: string;
}

/**
 * Rule 1's three comparisons for `subject` (the candidate, or `attribute` as reported). Against
 * `attribute`: all four axes. Against role + name: (a), (b) and (d). Against selector path: it is
 * beaten if selector path fails rule 2 on that app, and otherwise the four axes apply.
 */
export function ruleOneComparisons(
  subject: CorpusStrategy,
  results: Readonly<Record<CorpusStrategy, StrategyResult>>,
): Partial<Record<CorpusStrategy, Comparison>> {
  const own = results[subject].totals;
  const out: Partial<Record<CorpusStrategy, Comparison>> = {};
  if (subject !== 'attribute') {
    out.attribute = { verdict: dominatesInBothWorlds(own, results.attribute.totals, ALL_AXES), basis: 'all four axes' };
  }
  out['role+name'] = {
    verdict: dominatesInBothWorlds(own, results['role+name'].totals, AGAINST_ROLE_NAME),
    basis: 'false merges, untouched churn, split repeats',
  };
  const selector = results['selector-path'];
  out['selector-path'] =
    selector.ruleTwo === 'passes'
      ? { verdict: dominatesInBothWorlds(own, selector.totals, ALL_AXES), basis: 'all four axes (selector path passes rule 2)' }
      : selector.ruleTwo.startsWith('fails')
        ? { verdict: 'beats', basis: `selector path fails rule 2 (${selector.totals.untouchedChurn} untouched instances, pending their hand review)` }
        : { verdict: 'undecided', basis: 'selector path has undetermined churn to review by hand before rule 2 can say' };
  return out;
}

/** Item 17: how far the caller stamps reach, on `call-site`. */
export interface CallerReach {
  elements: number;
  /** Elements whose call-site fingerprint differs from their `attribute` one on the same build. */
  differs: number;
  /**
   * The share with a `data-rastro-caller` on them or on a DOM ancestor. The frozen runner did
   * not record it (src/page.ts), so it is reported as not measured, never estimated.
   */
  stamped: 'not recorded by the frozen runner';
}

function callerReach(captures: ReadonlyMap<number, Capture>): CallerReach {
  let elements = 0;
  let differs = 0;
  for (const capture of captures.values()) {
    for (const screen of screensOf(capture).values()) {
      for (const element of screen.elements) {
        elements += 1;
        if (element.fingerprints['call-site'] !== element.fingerprints.attribute) differs += 1;
      }
    }
  }
  return { elements, differs, stamped: 'not recorded by the frozen runner' };
}

/** Item 17: selector path and `attribute` between the two builds, per screen, by document order. */
export interface CrossBuild {
  strategy: 'selector-path' | 'attribute';
  comparedScreens: number;
  notCompared: string[];
  elements: number;
  differ: number;
}

function crossBuild(
  commits: readonly CorpusCommit[],
  all: ReadonlyMap<BuildVariant, ReadonlyMap<number, Capture>>,
  strategy: CrossBuild['strategy'],
): CrossBuild {
  const result: CrossBuild = { strategy, comparedScreens: 0, notCompared: [], elements: 0, differ: 0 };
  for (const commit of commits) {
    const shipped = all.get('as-shipped')?.get(commit.index);
    const called = all.get('call-site')?.get(commit.index);
    if (shipped === undefined || called === undefined) continue;
    const other = screensOf(called);
    for (const [name, screen] of screensOf(shipped)) {
      const there = other.get(name);
      if (there === undefined || there.elements.length !== screen.elements.length) {
        result.notCompared.push(`${commitLabel(commit)} ${name}`);
        continue;
      }
      result.comparedScreens += 1;
      screen.elements.forEach((element, i) => {
        result.elements += 1;
        if (element.fingerprints[strategy] !== there.elements[i]!.fingerprints[strategy]) result.differ += 1;
      });
    }
  }
  return result;
}

/** Where captures and diffs come from. Injected so the whole score is tested on a synthetic corpus. */
export interface Sources {
  capture: (app: CorpusApp, commit: CorpusCommit, variant: BuildVariant) => Capture | null;
  diff: (app: CorpusApp, older: CorpusCommit, newer: CorpusCommit) => PairDiff;
}

/** Every number for one app and one run's ten commits. */
export function scoreCommits(app: CorpusApp, commits: readonly CorpusCommit[], sources: Sources, frozen: string) {
  const all = new Map<BuildVariant, Map<number, Capture>>();
  const missing: string[] = [];
  for (const variant of BUILD_VARIANTS) {
    const captures = new Map<number, Capture>();
    for (const commit of commits) {
      const capture = sources.capture(app, commit, variant);
      if (capture === null) {
        missing.push(`${commitLabel(commit)} ${variant}`);
        continue;
      }
      if (capture.frozen !== frozen) {
        throw new Error(
          `${app.id} commit ${commitLabel(commit)} ${variant} was captured under ${capture.frozen ?? 'no freeze'}, ` +
            `not the frozen runner ${frozen}. Recapture it.`,
        );
      }
      captures.set(commit.index, capture);
    }
    all.set(variant, captures);
  }
  // Item 14: a commit void on either build is void for every strategy, with both its pairs.
  const voidCommits = commits.filter((c) => isVoid(BUILD_VARIANTS.map((v) => all.get(v)!.get(c.index) ?? null)));
  for (const captures of all.values()) for (const commit of voidCommits) captures.delete(commit.index);

  const diffs = new Map<string, PairDiff>();
  for (const [older, newer] of pairsOf(commits)) diffs.set(pairName(older, newer), sources.diff(app, older, newer));

  const strategies = Object.fromEntries(
    RULE_1_STRATEGIES.map((strategy) => [strategy, scoreStrategy(app, commits, all.get(JUDGED_ON[strategy])!, strategy, diffs)]),
  ) as Record<CorpusStrategy, StrategyResult>;

  const candidate = ruleOneComparisons(CANDIDATE, strategies);
  const ruleOne = Object.values(candidate).every((c) => c.verdict === 'beats') ? 'passes' : 'fails';
  return {
    app: app.id,
    commits: commits.map(commitLabel),
    missing,
    voidCommits: voidCommits.map(commitLabel),
    strategies,
    candidate: { ruleOne, ruleTwo: strategies[CANDIDATE].ruleTwo, comparisons: candidate },
    attribute: ruleOneComparisons('attribute', strategies),
    callerReach: callerReach(all.get('call-site')!),
    crossBuild: [crossBuild(commits, all, 'selector-path'), crossBuild(commits, all, 'attribute')],
  };
}

export type CommitsScore = ReturnType<typeof scoreCommits>;

export function scoreApp(app: CorpusApp, sources: Sources, frozen: string) {
  return {
    app: app.id,
    forward: scoreCommits(app, app.forward, sources, frozen),
    seen: scoreCommits(app, app.commits, sources, frozen),
  };
}

const range = (byWorld: ByWorld) => `${byWorld.merging} / ${byWorld.splitting}`;

function section(lines: string[], score: CommitsScore, judged: boolean): void {
  if (score.missing.length > 0) lines.push(`**Missing captures:** ${score.missing.join(', ')}`, '');
  if (score.voidCommits.length > 0) {
    lines.push(`**Void commits** (a rebuild control failed on either build; both pairs each is part of are not scored): ${score.voidCommits.join(', ')}`, '');
  }
  lines.push(
    'Merges and repeats read *merging world / splitting world*.',
    '',
    '| Strategy | Build | (a) False merges | (b) Untouched churn | (c) False splits | (d) Split repeats | Undetermined churn | File-level untouched | Splits skipped | Key referee merges | Visible merges | Visible repeats | Rule 2 |',
    '|---|---|---|---|---|---|---|---|---|---|---|---|---|',
  );
  for (const strategy of RULE_1_STRATEGIES) {
    const s = score.strategies[strategy];
    lines.push(
      `| ${strategy} | ${JUDGED_ON[strategy]} | ${range(s.totals.merges)} | ${s.totals.untouchedChurn} | ${s.totals.falseSplits} | ${range(s.totals.repeats)} | ${s.undeterminedChurn} | ${s.fileLevelUntouchedChurn} | ${s.splitsSkipped} | ${s.keyReferee.atLeast}–${s.keyReferee.atMost} | ${range(s.visible.merges)} | ${range(s.visible.repeats)} | ${s.ruleTwo} |`,
    );
  }
  const comparisons = (title: string, by: Partial<Record<CorpusStrategy, Comparison>>) => {
    lines.push('', title, '');
    for (const [against, c] of Object.entries(by)) lines.push(`- against ${against}: **${c.verdict}** (${c.basis})`);
  };
  comparisons(`**The call-site chain${judged ? '' : ', seen'}:** rule 1 ${score.candidate.ruleOne}, rule 2 ${score.candidate.ruleTwo}.`, score.candidate.comparisons);
  comparisons('**`attribute` against both baselines** (reported, not judged):', score.attribute);
  const reach = score.callerReach;
  lines.push(
    '',
    `**Caller reach** (reported): ${reach.differs} of ${reach.elements} elements on \`call-site\` have a call-site fingerprint that differs from their \`attribute\` one. Elements with a caller stamp on or above them: ${reach.stamped}.`,
    '',
    '**Between the two builds** (reported, matched by document order):',
    '',
  );
  for (const c of score.crossBuild) {
    lines.push(`- ${c.strategy}: ${c.differ} of ${c.elements} elements differ, over ${c.comparedScreens} screens; not compared: ${c.notCompared.length === 0 ? 'none' : c.notCompared.join(', ')}`);
  }
  lines.push('');
}

export function markdown(results: ReturnType<typeof scoreApp>[], frozen: string): string {
  const lines = [
    '# §3.2 run 3 scores',
    '',
    `Frozen runner \`${frozen}\`. Definitions: \`VALIDATION-PLAN.md\` §3.2, "Run 3", and \`scripts/identity-spike/scoring/README.md\`, items 11 to 17.`,
    'Judged on the forward window only. Run 2\'s commits, rerun, are labelled seen and decide nothing.',
    '',
    '**Rules 3 and 4:** pending their hand steps.',
    '',
  ];
  for (const r of results) {
    lines.push(`## ${r.app}: the forward window, judged`, '');
    section(lines, r.forward, true);
    lines.push(`## ${r.app}: run 2's commits, rerun, seen`, '');
    section(lines, r.seen, false);
  }
  return `${lines.join('\n')}\n`;
}

function main(argv: string[]): void {
  const freeze = readFreeze();
  if (freeze === null) throw new Error('the runner is not frozen; there is no run to score');
  const root = corpusRoot();
  const apps = (argv.length === 0 ? Object.keys(CORPUS) : argv) as AppId[];
  const sources: Sources = {
    capture: (app, commit, variant) => readCaptureFrom(join(commitDirectory('captures', app, commit), variant), app, commit, variant),
    diff: (app, older, newer) => pairDiff(join(root, app.id), older.sha, newer.sha),
  };
  const results = apps.map((id) => scoreApp(CORPUS[id], sources, freeze.commit));
  const out = join(root, `run-${RUNNER_RUN}`, 'scores', new Date().toISOString().replace(/[:.]/g, '-'));
  mkdirSync(out, { recursive: true });
  writeFileSync(join(out, 'report.json'), `${JSON.stringify(results, null, 2)}\n`);
  const instances = Object.fromEntries(
    results.map((r) => [
      r.app,
      {
        forward: Object.fromEntries(Object.entries(r.forward.strategies).map(([s, v]) => [s, v.instances])),
        seen: Object.fromEntries(Object.entries(r.seen.strategies).map(([s, v]) => [s, v.instances])),
      },
    ]),
  );
  writeFileSync(join(out, 'rule2-instances.json'), `${JSON.stringify(instances, null, 2)}\n`);
  writeFileSync(join(out, 'report.md'), markdown(results, freeze.commit));
  console.log(`scores: ${out}`);
}

// Run only as a command, so the test can import scoreApp without scoring the real corpus.
if (process.argv[1] === import.meta.filename) {
  try {
    main(process.argv.slice(2));
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  }
}

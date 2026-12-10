// scripts/identity-spike/scoring/run-3-hand.ts
// Run 3's rules 3 and 4, from the hand steps (README, items 18 to 20).
//
//   node scripts/identity-spike/scoring/run-3-hand.ts [actual|react-admin …]
//
// Rule 3 reads matches/run-3/<app>.json and judges each row by the site referee in both worlds:
// a row is clear only if it is clear in both. Rule 4 reads labels/run-3/<app>.json and runs the
// frozen proposers on the call-site chain. Both read the forward window only. Neither can change
// run 3's verdict, which rule 1 decided (results/run-3.md).
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { StateRecord } from '../corpus/flows.ts';
import { BUILD_VARIANTS, CORPUS, type AppId, type BuildVariant, type CorpusApp, type CorpusCommit } from '../corpus/manifest.ts';
import { commitDirectory, commitLabel, corpusRoot, readFreeze, RUNNER_RUN } from '../corpus/runtime.ts';
import type { DriftLabel, DriftScore } from '../src/drift-proposers.ts';
import { RULE_1_STRATEGIES, type CorpusStrategy } from '../src/strategies.ts';
import { isVoid, readCaptureFrom, type Capture } from './captures.ts';
import { driftRecords, ruleFourVerdict, scoreProposers, type ProposerName } from './drift.ts';
import { judgeRow, type Matches } from './flow-rule.ts';
import { CANDIDATE, JUDGED_ON } from './run-3.ts';
import { controlOf, WORLDS, type World } from './sites.ts';

/** The build the rows were matched on (item 16), so match indices point into it. */
const MATCHED_ON: BuildVariant = 'call-site';

export type SiteRowVerdict =
  | { verdict: 'clear' }
  /** Shares its fingerprint with a different control, in the worlds named. */
  | { verdict: 'collides'; worlds: World[]; with: number[] }
  | { verdict: 'unmatched' }
  | { verdict: 'void' };

/**
 * Item 18: one row in its state, in both worlds. It collides in a world when another element of
 * the state wears its fingerprint and is a different control there. Clear only if clear in both.
 */
export function judgeRowBySite(state: StateRecord, element: number | null, strategy: CorpusStrategy, voided: boolean): SiteRowVerdict {
  if (voided) return { verdict: 'void' };
  const subject = element === null ? undefined : state.elements[element];
  if (element === null || subject === undefined) return { verdict: 'unmatched' };
  const print = subject.fingerprints[strategy];
  const worlds: World[] = [];
  const others = new Set<number>();
  for (const world of WORLDS) {
    const mine = controlOf(subject, element, world);
    const distinct = state.elements.flatMap((other, i) =>
      i !== element && other.fingerprints[strategy] === print && controlOf(other, i, world) !== mine ? [i] : [],
    );
    if (distinct.length === 0) continue;
    worlds.push(world);
    for (const i of distinct) others.add(i);
  }
  return worlds.length === 0 ? { verdict: 'clear' } : { verdict: 'collides', worlds, with: [...others].sort((a, b) => a - b) };
}

export interface RuleThreeResult {
  clear: number;
  collisions: number;
  /** Rows colliding in each world. A row colliding in both is in both counts. */
  collidesIn: Record<World, number>;
  unmatched: number;
  void: number;
  /** The key referee's collisions on the same rows: reported, judging nothing (item 18). */
  keyReferee: number;
  /** Commit label → row id → verdict. */
  verdicts: Record<string, Record<string, SiteRowVerdict>>;
}

export type CaptureSource = (commit: CorpusCommit, variant: BuildVariant) => Capture | null;

const flowStates = (capture: Capture): Map<string, StateRecord> =>
  new Map((capture.load.flow?.states ?? []).filter((s) => s.captured).map((s) => [s.screen, s]));

const screensOf = (capture: Capture): Map<string, StateRecord> =>
  new Map(capture.load.screens.filter((s) => s.captured).map((s) => [s.screen, s]));

function need(capture: CaptureSource, app: CorpusApp, commit: CorpusCommit, variant: BuildVariant): Capture {
  const found = capture(commit, variant);
  if (found === null) throw new Error(`${app.id} ${commitLabel(commit)} has no ${variant} capture`);
  return found;
}

const stands = (capture: CaptureSource, commit: CorpusCommit): boolean => !isVoid(BUILD_VARIANTS.map((variant) => capture(commit, variant)));

/** Item 19: every strategy's rows over the commits, each strategy read from its own build. */
export function ruleThree(
  app: CorpusApp,
  commits: readonly CorpusCommit[],
  capture: CaptureSource,
  matches: Matches,
): Record<CorpusStrategy, RuleThreeResult> {
  return Object.fromEntries(
    RULE_1_STRATEGIES.map((strategy) => {
      const result: RuleThreeResult = { clear: 0, collisions: 0, collidesIn: { merging: 0, splitting: 0 }, unmatched: 0, void: 0, keyReferee: 0, verdicts: {} };
      for (const commit of commits) {
        const byRow: Record<string, SiteRowVerdict> = {};
        result.verdicts[commitLabel(commit)] = byRow;
        if (!stands(capture, commit)) {
          for (const row of app.flow.rows) byRow[row.id] = { verdict: 'void' };
          continue;
        }
        const judged = need(capture, app, commit, JUDGED_ON[strategy]);
        const matched = need(capture, app, commit, MATCHED_ON);
        const here = flowStates(judged);
        const there = flowStates(matched);
        const voided = new Set(judged.control.flow?.voidStates ?? []);
        for (const row of app.flow.rows) {
          const match = matches[String(commit.index)]?.[row.id];
          const state = here.get(row.state);
          if (match === undefined || state === undefined) {
            byRow[row.id] = { verdict: 'unmatched' };
            continue;
          }
          // Matches index the `call-site` capture. On another build the index is used only where
          // the element there has the identical description; otherwise the row is unmatched.
          let element = match.element;
          if (element !== null && judged.variant !== MATCHED_ON) {
            const reference = there.get(row.state)?.elements[element];
            const candidate = state.elements[element];
            if (reference === undefined || candidate === undefined || JSON.stringify(reference.description) !== JSON.stringify(candidate.description)) {
              element = null;
            }
          }
          byRow[row.id] = judgeRowBySite(state, element, strategy, voided.has(row.state));
          if (judgeRow(state, element, strategy, voided.has(row.state)).verdict === 'collides') result.keyReferee++;
        }
      }
      for (const verdict of Object.values(result.verdicts).flatMap((byRow) => Object.values(byRow))) {
        if (verdict.verdict === 'clear') result.clear++;
        else if (verdict.verdict === 'unmatched') result.unmatched++;
        else if (verdict.verdict === 'void') result.void++;
        else {
          result.collisions++;
          for (const world of verdict.worlds) result.collidesIn[world]++;
        }
      }
      return [strategy, result];
    }),
  ) as Record<CorpusStrategy, RuleThreeResult>;
}

export type Labels = Record<string, Record<string, DriftLabel>>;

const PROPOSER_NAMES: readonly ProposerName[] = ['naive', 'anchor', 'resolution'];
const noScore = (): DriftScore => ({ correct: 0, wrong: 0, abstained: 0, unclear: 0, continued: 0 });

export interface RuleFourResult {
  scores: Record<ProposerName, DriftScore>;
  /** Pair → each proposer's score on it. */
  pairs: Record<string, Record<ProposerName, DriftScore>>;
  /** Pairs left out because one of their commits is void. */
  voidPairs: string[];
  verdict: string;
}

/** Item 20: the frozen proposers on the call-site chain, over consecutive commits. */
export function ruleFour(app: CorpusApp, commits: readonly CorpusCommit[], capture: CaptureSource, labels: Labels | null): RuleFourResult {
  const scores = Object.fromEntries(PROPOSER_NAMES.map((name) => [name, noScore()])) as Record<ProposerName, DriftScore>;
  const pairs: RuleFourResult['pairs'] = {};
  const voidPairs: string[] = [];
  for (const [i, newer] of commits.entries()) {
    const older = commits[i - 1];
    if (older === undefined) continue;
    const pair = `${older.index}-${newer.index}`;
    if (!stands(capture, older) || !stands(capture, newer)) {
      voidPairs.push(pair);
      continue;
    }
    const before = driftRecords(screensOf(need(capture, app, older, MATCHED_ON)), CANDIDATE);
    const after = driftRecords(screensOf(need(capture, app, newer, MATCHED_ON)), CANDIDATE);
    // No labels for a pair is an empty set: `scoreProposers` refuses if any fingerprint vanished.
    const scored = scoreProposers(before, after, new Map(Object.entries(labels?.[pair] ?? {})));
    pairs[pair] = scored;
    for (const name of PROPOSER_NAMES) {
      for (const key of Object.keys(scores[name]) as (keyof DriftScore)[]) scores[name][key] += scored[name][key];
    }
  }
  return { scores, pairs, voidPairs, verdict: ruleFourVerdict(scores) };
}

export function scoreHandSteps(app: CorpusApp, capture: CaptureSource, matches: Matches | null, labels: Labels | null) {
  const three = matches === null ? null : ruleThree(app, app.forward, capture, matches);
  return {
    app: app.id,
    commits: app.forward.map(commitLabel),
    ruleThree:
      three === null
        ? null
        : { verdict: three[CANDIDATE].collisions === 0 ? ('passes' as const) : ('fails' as const), strategies: three },
    ruleFour: ruleFour(app, app.forward, capture, labels),
  };
}

export type HandScore = ReturnType<typeof scoreHandSteps>;

const NAMES: Record<CorpusStrategy, string> = {
  'role+name': 'role + name',
  'selector-path': 'selector path',
  attribute: '`attribute`',
  'call-site': '**call-site chain**',
};

export function markdown(results: readonly HandScore[], frozen: string): string {
  const lines = [
    "# Run 3's rules 3 and 4",
    '',
    `Forward window only, under the runner frozen at \`${frozen}\`. README items 18 to 20. Rule 1 has already decided run 3; these cannot change its verdict.`,
    '',
  ];
  for (const result of results) {
    lines.push(`## ${result.app}`, '');
    if (result.ruleThree === null) {
      lines.push('**Rule 3:** pending its matches.', '');
    } else {
      lines.push(
        `**Rule 3, on the call-site chain: ${result.ruleThree.verdict}.** Row verdicts are summed over ${result.commits.length} commits.`,
        '',
        '| Strategy | Clear | Collides | in merging / splitting | Unmatched | Void | Key referee collides |',
        '|---|---|---|---|---|---|---|',
      );
      for (const strategy of RULE_1_STRATEGIES) {
        const r = result.ruleThree.strategies[strategy];
        lines.push(
          `| ${NAMES[strategy]} | ${r.clear} | ${r.collisions} | ${r.collidesIn.merging} / ${r.collidesIn.splitting} | ${r.unmatched} | ${r.void} | ${r.keyReferee} |`,
        );
      }
      const colliding = new Map<string, string[]>();
      for (const [commit, byRow] of Object.entries(result.ruleThree.strategies[CANDIDATE].verdicts)) {
        for (const [row, verdict] of Object.entries(byRow)) {
          if (verdict.verdict !== 'collides') continue;
          colliding.set(row, [...(colliding.get(row) ?? []), `${commit} (${verdict.worlds.join(', ')}; with ${verdict.with.join(', ')})`]);
        }
      }
      if (colliding.size > 0) {
        lines.push('', 'Call-site rows that collide:');
        for (const [row, where] of colliding) lines.push(`- **${row}**: ${where.join('; ')}`);
      }
      lines.push('');
    }
    const four = result.ruleFour;
    lines.push(`**Rule 4:** ${four.verdict}`, '', '| Proposer | Correct | Wrong | Abstained | Continued | Unclear |', '|---|---|---|---|---|---|');
    for (const name of PROPOSER_NAMES) {
      const s = four.scores[name];
      lines.push(`| ${name} | ${s.correct} | ${s.wrong} | ${s.abstained} | ${s.continued} | ${s.unclear} |`);
    }
    if (four.voidPairs.length > 0) lines.push('', `Void pairs, not scored: ${four.voidPairs.join(', ')}.`);
    lines.push('');
  }
  return `${lines.join('\n')}\n`;
}

function readJson<T>(path: string): T | null {
  return existsSync(path) ? (JSON.parse(readFileSync(path, 'utf8')) as T) : null;
}

function main(argv: string[]): void {
  const freeze = readFreeze();
  if (freeze === null) throw new Error('the runner is not frozen; there is no run to score');
  const here = import.meta.dirname;
  const apps = (argv.length === 0 ? Object.keys(CORPUS) : argv) as AppId[];
  const results = apps.map((id) => {
    const app = CORPUS[id];
    const capture: CaptureSource = (commit, variant) => {
      const found = readCaptureFrom(join(commitDirectory('captures', app, commit), variant), app, commit, variant);
      if (found !== null && found.frozen !== freeze.commit) {
        throw new Error(`${app.id} ${commitLabel(commit)} ${variant} was captured under ${found.frozen ?? 'no freeze'}, not the frozen runner ${freeze.commit}`);
      }
      return found;
    };
    return scoreHandSteps(
      app,
      capture,
      readJson<Matches>(join(here, 'matches', `run-${RUNNER_RUN}`, `${id}.json`)),
      readJson<Labels>(join(here, 'labels', `run-${RUNNER_RUN}`, `${id}.json`)),
    );
  });
  const out = join(corpusRoot(), `run-${RUNNER_RUN}`, 'scores', `${new Date().toISOString().replace(/[:.]/g, '-')}-hand`);
  mkdirSync(out, { recursive: true });
  writeFileSync(join(out, 'report.json'), `${JSON.stringify(results, null, 2)}\n`);
  writeFileSync(join(out, 'report.md'), markdown(results, freeze.commit));
  console.log(`scores: ${out}`);
}

// Run only as a command, so the test can import the scoring without reading the real corpus.
if (process.argv[1] === import.meta.filename) {
  try {
    main(process.argv.slice(2));
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  }
}

// scripts/identity-spike/scoring/run-3.test.ts
// Run 3's scoring on synthetic captures, where every number is known in advance. Written and run
// before the scoring reads any real run 3 capture.
import { describe, expect, it } from 'vitest';
import type { StateRecord } from '../corpus/flows.ts';
import type { BuildVariant, CorpusApp, CorpusCommit } from '../corpus/manifest.ts';
import type { CapturedElement } from '../src/page.ts';
import type { RecordedSequence } from '../src/site-referee.ts';
import { RULE_1_STRATEGIES, type CorpusStrategy } from '../src/strategies.ts';
import type { Capture } from './captures.ts';
import { dominatesInBothWorlds, type RunThreeTotals } from './dominance.ts';
import { markdown, ruleOneComparisons, ruleTwo, scoreApp, type Sources, type StrategyResult } from './run-3.ts';
import { falseMerges, splitRepeats } from './sites.ts';
import type { PairDiff } from './touched.ts';

const seq = (lower: number, upper: number): RecordedSequence => ({ lower, upper, stamped: 1, unstamped: 0 });

function el(prints: Partial<Record<CorpusStrategy, string>> & { 'role+name': string }, sequence: RecordedSequence | null, file = 'src/App.tsx'): CapturedElement {
  const fingerprints = Object.fromEntries(RULE_1_STRATEGIES.map((s) => [s, prints[s] ?? prints['role+name']])) as CapturedElement['fingerprints'];
  return {
    visible: true,
    fingerprints,
    parts: Object.fromEntries(RULE_1_STRATEGIES.map((s) => [s, { role: 'button' }])) as CapturedElement['parts'],
    ancestry: [{ name: 'App', file }],
    site: null,
    sequence,
    description: { tag: 'button', role: null, label: null, text: prints['role+name'], attributes: {}, within: null, box: { x: 0, y: 0, width: 1, height: 1 } },
  };
}

describe('the site referee counts, in two worlds', () => {
  // Two copies by `lower` that `upper` tells apart: a library loop, or two different things.
  const a = el({ 'role+name': 'x', attribute: 'same' }, seq(0, 0));
  const b = el({ 'role+name': 'x', attribute: 'same' }, seq(0, 1));

  it('a fingerprint worn by both is a merge in the splitting world only', () => {
    expect(falseMerges([a, b], 'attribute', 'merging')).toBe(0);
    expect(falseMerges([a, b], 'attribute', 'splitting')).toBe(1);
  });

  it('two fingerprints on one control are a split repeat, in the world where it is one control', () => {
    const c = el({ 'role+name': 'x', attribute: 'other' }, seq(0, 1));
    expect(splitRepeats([a, c], 'attribute', 'merging')).toBe(1);
    expect(splitRepeats([a, c], 'attribute', 'splitting')).toBe(0);
  });

  it('an element with no sequence is its own control in both worlds', () => {
    const lone = el({ 'role+name': 'x', attribute: 'same' }, null);
    const lone2 = el({ 'role+name': 'x', attribute: 'same' }, null);
    expect(falseMerges([lone, lone2], 'attribute', 'merging')).toBe(1);
    expect(splitRepeats([lone, el({ 'role+name': 'x', attribute: 'z' }, null)], 'attribute', 'merging')).toBe(0);
  });
});

describe('domination in both worlds', () => {
  const totals = (merging: number, splitting: number, churn = 0, splits = 0, repeats = 0): RunThreeTotals => ({
    merges: { merging, splitting },
    untouchedChurn: churn,
    falseSplits: splits,
    repeats: { merging: repeats, splitting: repeats },
  });

  it('is decided only when both worlds agree', () => {
    expect(dominatesInBothWorlds(totals(1, 1), totals(2, 2))).toBe('beats');
    expect(dominatesInBothWorlds(totals(2, 2), totals(1, 1))).toBe('does not beat');
    expect(dominatesInBothWorlds(totals(1, 3), totals(2, 2))).toBe('undecided');
  });

  it('compares only the axes it is given', () => {
    // Worse on false splits, which is not compared against role + name.
    expect(dominatesInBothWorlds(totals(1, 1, 0, 5), totals(2, 2, 0, 0), ['merges', 'untouchedChurn', 'repeats'])).toBe('beats');
    expect(dominatesInBothWorlds(totals(1, 1, 0, 5), totals(2, 2, 0, 0))).toBe('does not beat');
  });
});

describe('rule 2 and the selector path clause', () => {
  it('reads rule 2 from untouched, then undetermined, churn', () => {
    expect(ruleTwo(0, 0)).toBe('passes');
    expect(ruleTwo(0, 2)).toMatch(/^pending/);
    expect(ruleTwo(1, 0)).toMatch(/^fails/);
  });

  const result = (merges: number, churn: number): StrategyResult => ({
    totals: { merges: { merging: merges, splitting: merges }, untouchedChurn: churn, falseSplits: 0, repeats: { merging: 0, splitting: 0 } },
    visible: { merges: { merging: 0, splitting: 0 }, repeats: { merging: 0, splitting: 0 } },
    keyReferee: { atLeast: 0, atMost: 0 },
    undeterminedChurn: 0,
    fileLevelUntouchedChurn: 0,
    splitsSkipped: 0,
    ruleTwo: ruleTwo(churn, 0),
    instances: [],
  });

  it('beats selector path when selector path fails rule 2, whatever the axes say', () => {
    const results = { 'role+name': result(5, 0), 'selector-path': result(0, 3), attribute: result(5, 0), 'call-site': result(4, 0) };
    const c = ruleOneComparisons('call-site', results);
    expect(c['selector-path']?.verdict).toBe('beats');
    expect(c['selector-path']?.basis).toMatch(/fails rule 2/);
    expect(c.attribute?.verdict).toBe('beats');
    expect(c['role+name']?.verdict).toBe('beats');
  });

  it('applies the four axes when selector path passes rule 2', () => {
    const results = { 'role+name': result(5, 0), 'selector-path': result(0, 0), attribute: result(5, 0), 'call-site': result(4, 0) };
    expect(ruleOneComparisons('call-site', results)['selector-path']?.verdict).toBe('does not beat');
  });
});

describe('scoreApp', () => {
  const commit = (run: 2 | 3, index: number): CorpusCommit => ({ run, index, sha: `${run}${index}`.padEnd(40, '0'), date: '2026-11-01' });
  const APP: CorpusApp = {
    id: 'actual',
    repository: '',
    pin: '',
    run4Pin: { run: 4, index: 0, sha: 'c'.repeat(40), date: '2026-12-09' },
    packageManager: 'yarn',
    buildInputs: [],
    commits: [commit(2, 1), commit(2, 2)],
    forward: [commit(3, 1), commit(3, 2)],
    buildDirectory: '.',
    build: { env: {}, command: [] },
    outputDirectory: '',
    viteConfig: '',
    pluginRoot: 'demo',
    screens: ['/a'],
    flow: { name: 'test', rows: [] },
  };

  /**
   * One screen: two copies of one row button, and Save. On `call-site` the rows' call-site
   * fingerprints tell them apart only at the second commit, and attribute differs from
   * as-shipped's, so a strategy read from the wrong build shows.
   */
  function screens(c: CorpusCommit, variant: BuildVariant): StateRecord[] {
    const second = c.index === 2;
    const onCallSite = variant === 'call-site';
    const rows = [0, 1].map((i) =>
      el(
        {
          'role+name': 'Edit',
          attribute: onCallSite ? 'attr-cs' : 'attr',
          'selector-path': 'sel',
          'call-site': onCallSite ? (second ? `cs-${i}` : 'cs') : 'never-read',
        },
        seq(0, 0),
      ),
    );
    const save = el({ 'role+name': 'Save', attribute: 'save', 'selector-path': second ? 'save-sel-2' : 'save-sel', 'call-site': 'save' }, seq(1, 1));
    return [{ screen: '/a', captured: true, elements: [...rows, save] }];
  }

  const capture = (c: CorpusCommit, variant: BuildVariant, frozen = 'f', passed = true): Capture => ({
    app: 'actual',
    commit: c,
    variant,
    load: { entered: true, screens: screens(c, variant) },
    control: { passed },
    frozen,
  });
  const UNTOUCHED: PairDiff = { changed: new Set(['demo/src/Other.tsx']), deleted: new Set(), hunks: () => [], before: () => null };
  const sources = (overrides: Partial<Sources> = {}): Sources => ({ capture: (_a, c, v) => capture(c, v), diff: () => UNTOUCHED, ...overrides });

  it('reads each strategy from its own build, and counts every axis', () => {
    const { forward } = scoreApp(APP, sources(), 'f');
    // Copies wearing one fingerprint are right merges: nothing false, in either world.
    expect(forward.strategies.attribute.totals).toEqual({ merges: { merging: 0, splitting: 0 }, untouchedChurn: 0, falseSplits: 0, repeats: { merging: 0, splitting: 0 } });
    // At commit 2 the call-site chain tells the two copies apart: one split repeat. Its old
    // fingerprint vanished, untouched: one churn instance. Edit is not unique, so no false split.
    expect(forward.strategies['call-site'].totals).toEqual({ merges: { merging: 0, splitting: 0 }, untouchedChurn: 1, falseSplits: 0, repeats: { merging: 1, splitting: 1 } });
    expect(forward.strategies['call-site'].splitsSkipped).toBe(2);
    // Selector path moved Save, untouched: churn and a false split, so it fails rule 2.
    expect(forward.strategies['selector-path'].totals).toMatchObject({ untouchedChurn: 1, falseSplits: 1 });
    expect(forward.strategies['selector-path'].ruleTwo).toMatch(/^fails/);
    expect(forward.candidate.ruleOne).toBe('fails');
    expect(forward.candidate.comparisons.attribute?.verdict).toBe('does not beat');
  });

  it('scores the forward window and the seen reruns apart, from their own commits', () => {
    const asked: string[] = [];
    const result = scoreApp(APP, sources({ capture: (_a, c, v) => (asked.push(`${c.run}:${c.index} ${v}`), capture(c, v)) }), 'f');
    expect(result.forward.commits).toEqual(['3:1', '3:2']);
    expect(result.seen.commits).toEqual(['2:1', '2:2']);
    expect(asked).toEqual(['3:1 as-shipped', '3:2 as-shipped', '3:1 call-site', '3:2 call-site', '2:1 as-shipped', '2:2 as-shipped', '2:1 call-site', '2:2 call-site']);
  });

  it('reports caller reach and the differences between builds', () => {
    const { forward } = scoreApp(APP, sources(), 'f');
    // On call-site: both rows at both commits differ from attribute, Save never does.
    expect(forward.callerReach).toEqual({ elements: 6, differs: 4, stamped: 'not recorded by the frozen runner' });
    const [selector, attribute] = forward.crossBuild;
    expect(selector).toMatchObject({ strategy: 'selector-path', elements: 6, differ: 0, notCompared: [] });
    expect(attribute).toMatchObject({ strategy: 'attribute', elements: 6, differ: 4 });
  });

  it('voids a commit whose rebuild control failed on either build, for every strategy', () => {
    const failed = sources({ capture: (_a, c, v) => capture(c, v, 'f', !(c.run === 3 && c.index === 2 && v === 'call-site')) });
    const { forward } = scoreApp(APP, failed, 'f');
    expect(forward.voidCommits).toEqual(['3:2']);
    expect(forward.strategies['selector-path'].totals.untouchedChurn).toBe(0);
    expect(markdown([scoreApp(APP, failed, 'f')], 'f')).toContain('**Void commits**');
  });

  it('refuses a capture from any runner but the frozen one', () => {
    expect(() => scoreApp(APP, sources({ capture: (_a, c, v) => capture(c, v, 'other') }), 'f')).toThrow(/not the frozen runner/);
  });

  it('writes the judged window first and labels the reruns seen', () => {
    const text = markdown([scoreApp(APP, sources(), 'f')], 'f');
    expect(text.indexOf('the forward window, judged')).toBeLessThan(text.indexOf("run 2's commits, rerun, seen"));
    expect(text).toContain('Rules 3 and 4:** pending');
  });
});

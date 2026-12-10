// scripts/identity-spike/scoring/run-3-hand.test.ts
// Run 3's rules 3 and 4 on synthetic captures, where every verdict is known in advance. Written
// and run before the scoring reads any real run 3 capture for these rules.
import { describe, expect, it } from 'vitest';
import type { StateRecord } from '../corpus/flows.ts';
import type { BuildVariant, CorpusApp, CorpusCommit } from '../corpus/manifest.ts';
import type { CapturedElement } from '../src/page.ts';
import type { RecordedSequence } from '../src/site-referee.ts';
import { RULE_1_STRATEGIES, type CorpusStrategy } from '../src/strategies.ts';
import type { Capture } from './captures.ts';
import type { Matches, RowMatch } from './flow-rule.ts';
import { judgeRowBySite, markdown, ruleFour, ruleThree, scoreHandSteps, type CaptureSource, type Labels } from './run-3-hand.ts';

const seq = (lower: number, upper: number): RecordedSequence => ({ lower, upper, stamped: 1, unstamped: 0 });

function el(text: string, prints: Partial<Record<CorpusStrategy, string>>, sequence: RecordedSequence | null): CapturedElement {
  return {
    visible: true,
    fingerprints: Object.fromEntries(RULE_1_STRATEGIES.map((s) => [s, prints[s] ?? text])) as CapturedElement['fingerprints'],
    parts: Object.fromEntries(RULE_1_STRATEGIES.map((s) => [s, { role: 'button' }])) as CapturedElement['parts'],
    ancestry: [{ name: 'App', file: 'src/App.tsx' }],
    site: null,
    sequence,
    description: { tag: 'button', role: null, label: null, text, attributes: {}, within: null, box: { x: 0, y: 0, width: 1, height: 1 } },
  };
}

const state = (elements: CapturedElement[]): StateRecord => ({ screen: 's', captured: true, elements });

describe('one row, by the site referee in both worlds', () => {
  it('is clear when nothing else wears its fingerprint', () => {
    expect(judgeRowBySite(state([el('a', {}, seq(0, 0)), el('b', {}, seq(1, 1))]), 0, 'call-site', false)).toEqual({ verdict: 'clear' });
  });

  it('is clear when the only sharers are its own copies in both worlds', () => {
    const copies = state([el('row', {}, seq(0, 0)), el('row', {}, seq(0, 0))]);
    expect(judgeRowBySite(copies, 0, 'call-site', false)).toEqual({ verdict: 'clear' });
  });

  it('collides when the worlds disagree, and names the world', () => {
    // Copies by `lower`, different things by `upper`: clear in merging, colliding in splitting.
    const split = state([el('row', {}, seq(0, 0)), el('row', {}, seq(0, 1))]);
    expect(judgeRowBySite(split, 0, 'call-site', false)).toEqual({ verdict: 'collides', worlds: ['splitting'], with: [1] });
  });

  it('collides in both worlds with a different control, and with an element that has no sequence', () => {
    const other = state([el('x', {}, seq(0, 0)), el('x', {}, seq(1, 1)), el('x', {}, null)]);
    expect(judgeRowBySite(other, 0, 'call-site', false)).toEqual({ verdict: 'collides', worlds: ['merging', 'splitting'], with: [1, 2] });
  });

  it('judges the strategy asked for', () => {
    const s = state([el('x', { 'call-site': 'one' }, seq(0, 0)), el('x', { 'call-site': 'two' }, seq(1, 1))]);
    expect(judgeRowBySite(s, 0, 'call-site', false).verdict).toBe('clear');
    expect(judgeRowBySite(s, 0, 'role+name', false).verdict).toBe('collides');
  });

  it('reports a row with no element, and a void state, without judging them', () => {
    const s = state([el('x', {}, seq(0, 0)), el('x', {}, seq(1, 1))]);
    expect(judgeRowBySite(s, null, 'call-site', false)).toEqual({ verdict: 'unmatched' });
    expect(judgeRowBySite(s, 7, 'call-site', false)).toEqual({ verdict: 'unmatched' });
    expect(judgeRowBySite(s, 0, 'call-site', true)).toEqual({ verdict: 'void' });
  });
});

const commit = (index: number): CorpusCommit => ({ run: 3, index, sha: `3${index}`.padEnd(40, '0'), date: '2026-11-01' });
const APP: CorpusApp = {
  id: 'actual',
  repository: '',
  pin: '',
  run4Pin: { run: 4, index: 0, sha: 'c'.repeat(40), date: '2026-12-09' },
  packageManager: 'yarn',
  buildInputs: [],
  commits: [],
  forward: [commit(1), commit(2)],
  buildDirectory: '.',
  build: { env: {}, command: [] },
  outputDirectory: '',
  viteConfig: '',
  pluginRoot: 'demo',
  screens: ['/a'],
  flow: {
    name: 'test',
    rows: [
      { id: 'T1', state: 'list', element: 'Save' },
      { id: 'T2', state: 'list', element: 'Edit' },
      { id: 'T3', state: 'list', element: 'a field capture cannot see' },
    ],
  },
};

/**
 * One flow state: Save, Edit and Delete. On `call-site` Edit and Delete share a call-site
 * fingerprint and are different controls. On `as-shipped` Save's description differs, so its
 * match cannot be carried there.
 */
function capture(c: CorpusCommit, variant: BuildVariant, options: { passed?: boolean; voidStates?: string[] } = {}): Capture {
  const onCallSite = variant === 'call-site';
  const elements = [
    el(onCallSite ? 'Save' : 'Save!', { 'call-site': 'save' }, seq(0, 0)),
    el('Edit', { 'call-site': 'shared', attribute: 'edit' }, seq(1, 1)),
    el('Delete', { 'call-site': 'shared', attribute: 'delete' }, seq(2, 2)),
  ];
  // The screens rule 4 reads: one fingerprint at commit 1 that is renamed at commit 2.
  const screens: StateRecord[] = [{ screen: '/a', captured: true, elements: [el('Go', { 'call-site': c.index === 1 ? 'old' : 'new' }, seq(0, 0))] }];
  return {
    app: 'actual',
    commit: c,
    variant,
    load: { entered: true, screens, flow: { states: [{ screen: 'list', captured: true, elements }] } as unknown as NonNullable<Capture['load']['flow']> },
    control: { passed: options.passed ?? true, flow: { voidStates: options.voidStates ?? [] } },
    frozen: 'f',
  };
}

const source: CaptureSource = (c, v) => capture(c, v);
const hand = (element: number | null, note?: string): RowMatch => ({ state: 'list', element, by: 'hand', matcher: 'test', ...(note === undefined ? {} : { note }) });
const MATCHES: Matches = Object.fromEntries(['1', '2'].map((c) => [c, { T1: hand(0), T2: hand(1), T3: hand(null, 'a div') }]));

describe('rule 3 over the window', () => {
  it('judges the call-site chain from its own build: Save clear, Edit collides, the field unmatched', () => {
    const result = ruleThree(APP, APP.forward, source, MATCHES);
    expect(result['call-site']).toMatchObject({ clear: 2, collisions: 2, collidesIn: { merging: 2, splitting: 2 }, unmatched: 2, void: 0 });
    expect(result['call-site'].verdicts['3:1']).toEqual({
      T1: { verdict: 'clear' },
      T2: { verdict: 'collides', worlds: ['merging', 'splitting'], with: [2] },
      T3: { verdict: 'unmatched' },
    });
  });

  it('carries a match to another build only where the description is identical', () => {
    const result = ruleThree(APP, APP.forward, source, MATCHES);
    // On as-shipped Save reads "Save!", so T1 is unmatched there. Edit carries, and is clear.
    expect(result.attribute.verdicts['3:1']).toEqual({ T1: { verdict: 'unmatched' }, T2: { verdict: 'clear' }, T3: { verdict: 'unmatched' } });
  });

  it('voids a state the rebuild control voided, and every row of a void commit', () => {
    const voidState: CaptureSource = (c, v) => capture(c, v, c.index === 2 && v === 'call-site' ? { voidStates: ['list'] } : {});
    expect(ruleThree(APP, APP.forward, voidState, MATCHES)['call-site']).toMatchObject({ clear: 1, collisions: 1, unmatched: 1, void: 3 });
    const voidCommit: CaptureSource = (c, v) => capture(c, v, { passed: !(c.index === 2 && v === 'as-shipped') });
    expect(ruleThree(APP, APP.forward, voidCommit, MATCHES)['call-site']).toMatchObject({ clear: 1, collisions: 1, unmatched: 1, void: 3 });
  });

  it('leaves a commit with no matches unmatched', () => {
    const only1: Matches = { '1': MATCHES['1']! };
    expect(ruleThree(APP, APP.forward, source, only1)['call-site']).toMatchObject({ clear: 1, collisions: 1, unmatched: 4 });
  });
});

describe('rule 4 over the window', () => {
  const LABELS: Labels = { '1-2': { old: { kind: 'continued', as: 'new', evidence: 'a line' } } };

  it('refuses to run a proposer while a vanished fingerprint is unlabelled', () => {
    expect(() => ruleFour(APP, APP.forward, source, null)).toThrow(/unlabelled/);
    expect(() => ruleFour(APP, APP.forward, source, { '1-2': {} })).toThrow(/unlabelled/);
  });

  it('scores every proposer on the call-site records of each pair', () => {
    const result = ruleFour(APP, APP.forward, source, LABELS);
    expect(Object.keys(result.pairs)).toEqual(['1-2']);
    for (const name of ['naive', 'anchor', 'resolution'] as const) expect(result.scores[name].continued).toBe(1);
    // One vanished, one appeared, same route and role: naive names it. Anchor has no file.
    expect(result.scores.naive).toMatchObject({ correct: 1, wrong: 0 });
    expect(result.scores.anchor).toMatchObject({ correct: 0, abstained: 1 });
  });

  it('is unanswered when nothing vanished, with or without a labels file', () => {
    // Every commit shows commit 1's screens, so no fingerprint vanishes.
    const still: CaptureSource = (c, v) => ({ ...capture(commit(1), v), commit: c });
    expect(ruleFour(APP, APP.forward, still, null).verdict).toMatch(/unanswered/);
  });

  it('leaves out a pair with a void commit', () => {
    const voidCommit: CaptureSource = (c, v) => capture(c, v, { passed: c.index !== 2 });
    expect(ruleFour(APP, APP.forward, voidCommit, null)).toMatchObject({ pairs: {}, voidPairs: ['1-2'] });
  });
});

describe('the report', () => {
  it('fails rule 3 on any call-site collision, and reports rule 3 pending without matches', () => {
    const labels: Labels = { '1-2': { old: { kind: 'continued', as: 'new', evidence: 'a line' } } };
    const scored = scoreHandSteps(APP, source, MATCHES, labels);
    expect(scored.ruleThree?.verdict).toBe('fails');
    const text = markdown([scored], 'f');
    expect(text).toContain('Rule 3, on the call-site chain: fails.');
    expect(text).toContain('**T2**: 3:1 (merging, splitting; with 2)');
    expect(markdown([scoreHandSteps(APP, source, null, labels)], 'f')).toContain('**Rule 3:** pending its matches.');
  });

  it('passes rule 3 when no call-site row collides, whatever the other strategies do', () => {
    const apart: CaptureSource = (c, v) => {
      const base = capture(c, v);
      const states = base.load.flow!.states;
      states[0]!.elements[2]!.fingerprints['call-site'] = 'other';
      states[0]!.elements[2]!.fingerprints.attribute = 'edit';
      return base;
    };
    const scored = scoreHandSteps(APP, apart, MATCHES, { '1-2': { old: { kind: 'removed', evidence: 'a line' } } });
    expect(scored.ruleThree?.verdict).toBe('passes');
    expect(scored.ruleThree?.strategies.attribute.collisions).toBe(2);
  });
});

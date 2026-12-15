/**
 * @vitest-environment jsdom
 */
// scripts/identity-spike/continuity/strategies.test.ts
// The corpus runner computes every strategy from each of its two builds (src/strategies.ts,
// corpus/manifest.ts). The smoke test builds once per strategy instead. These must agree on the
// build each strategy is judged on, or the corpus would be measuring something other than what
// the smoke test pins.
//
// `as-shipped` here is the harness's `attribute` build with marks, which is what the corpus patch
// builds: the plugin, then the measurement's mark plugin. `call-site` is the harness's
// `call-site` build with marks: the same, then the caller plugin.
import { act } from 'react';
import * as React from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it } from 'vitest';
import { INTERACTIVE_SELECTOR, UNKNOWN_CHAIN } from 'rastro-core';
import { unqualified } from '../src/call-site.js';
import { CAPTURED_STRATEGIES, CORPUS_PARTS, RULE_1_STRATEGIES, type CorpusStrategy, type StrategyParts } from '../src/strategies.js';
import { loadApp, loadBaseApp, snapshotVariant, STRATEGIES, type Files } from './harness.js';
import { SCENARIOS } from './scenarios.js';

type CorpusBuild = 'as-shipped' | 'call-site';

/** The corpus build each strategy is judged on (docs/CORPUS.md, "Run 3"). */
const JUDGED_ON: Record<CorpusStrategy, CorpusBuild> = {
  'role+name': 'as-shipped',
  'selector-path': 'as-shipped',
  attribute: 'as-shipped',
  'call-site': 'call-site',
};

/** Render one corpus-style build once and take every strategy's parts. */
function singleBuild(files: Files, build: CorpusBuild = 'as-shipped'): Record<string, StrategyParts[]> {
  const App = loadApp(files, build === 'as-shipped' ? 'attribute' : 'call-site', { marks: true });
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  try {
    act(() => root.render(React.createElement(App)));
    const elements = [...container.querySelectorAll(INTERACTIVE_SELECTOR)];
    return Object.fromEntries(
      CAPTURED_STRATEGIES.map((strategy) => [
        strategy,
        elements.map((element) => CORPUS_PARTS[strategy](element)),
      ]),
    );
  } finally {
    act(() => root.unmount());
    container.remove();
  }
}

const base = loadBaseApp();

describe('one annotated build per corpus build, every strategy', () => {
  it('covers exactly the smoke test strategies', () => {
    expect([...RULE_1_STRATEGIES].sort()).toEqual([...STRATEGIES].sort());
  });

  it.each([{ name: 'base', edit: (files: Files) => new Map(files) }, ...SCENARIOS])(
    '$name: matches the per-strategy builds under every strategy',
    ({ edit }) => {
      const files = edit(base);
      const builds = { 'as-shipped': singleBuild(files, 'as-shipped'), 'call-site': singleBuild(files, 'call-site') };
      for (const strategy of RULE_1_STRATEGIES) {
        const perBuild = snapshotVariant(files, strategy).map((entry) => entry.fingerprint);
        expect(builds[JUDGED_ON[strategy]][strategy]?.map((parts) => parts.fingerprint), strategy).toEqual(perBuild);
      }
    },
  );

  // Reported, not judged, in the corpus. On this app the baselines read no attribute the caller
  // stamps add, so they must be equal; a difference would be the runner's, not the app's.
  it.each([{ name: 'base', edit: (files: Files) => new Map(files) }, ...SCENARIOS])(
    '$name: the call-site build leaves the other strategies as they are on as-shipped',
    ({ edit }) => {
      const files = edit(base);
      const shipped = singleBuild(files, 'as-shipped');
      const called = singleBuild(files, 'call-site');
      for (const strategy of RULE_1_STRATEGIES.filter((s) => s !== 'call-site')) {
        expect(called[strategy]?.map((p) => p.fingerprint), strategy).toEqual(shipped[strategy]?.map((p) => p.fingerprint));
      }
    },
  );
});

/** A fingerprint rebuilt from its recorded parts, by each strategy's composition rule. */
function recompose(strategy: CorpusStrategy, parts: StrategyParts): string {
  if (parts.fingerprint.startsWith('id:')) return parts.fingerprint;
  const head =
    strategy === 'role+name' ? [] : strategy === 'selector-path' ? [parts.chain ?? ''] : [parts.chain ?? UNKNOWN_CHAIN];
  return [...head, parts.role, ...(parts.name === undefined ? [] : [`"${parts.name}"`])].join('|');
}

// Rule 4's proposers read the parts, never the string. If the two ever disagreed, a proposer
// would be judged on an identity the fingerprint does not carry.
describe('the recorded parts', () => {
  it.each([{ name: 'base', edit: (files: Files) => new Map(files) }, ...SCENARIOS])(
    '$name: recompose to the fingerprint under every strategy',
    ({ edit }) => {
      const single = singleBuild(edit(base), 'call-site');
      for (const strategy of RULE_1_STRATEGIES) {
        for (const parts of single[strategy] ?? []) expect(recompose(strategy, parts), strategy).toBe(parts.fingerprint);
      }
      // Not vacuous: the chain strategies carry chains on this app.
      expect(single.attribute?.some((parts) => parts.chain !== undefined)).toBe(true);
      expect(single['selector-path']?.every((parts) => parts.fingerprint.startsWith('id:') || parts.chain !== undefined)).toBe(true);
    },
  );
});

// Run 4's B against its A, through the real plugins: B on the call-site build, A on as-shipped.
describe("run 4's candidates on the fixture app", () => {
  it.each([{ name: 'base', edit: (files: Files) => new Map(files) }, ...SCENARIOS])(
    '$name: B with its qualifiers removed is A, element for element',
    ({ edit }) => {
      const files = edit(base);
      const a = singleBuild(files, 'as-shipped')['deep-chain'] ?? [];
      const b = singleBuild(files, 'call-site')['qualified-chain'] ?? [];
      expect(a.length).toBeGreaterThan(0);
      expect(b.map((parts) => unqualified((parts.chain ?? '').split('>')).join('>'))).toEqual(a.map((parts) => parts.chain ?? ''));
      expect(singleBuild(files, 'as-shipped')['qualified-chain']).toEqual(a);
    },
  );

  // Or the test above would hold trivially. The spread scenarios are where a caller lands.
  it('B differs from A somewhere: the caller plugin reaches the fixture', () => {
    const differs = SCENARIOS.filter(({ edit }) => {
      const files = edit(base);
      const a = singleBuild(files, 'as-shipped')['deep-chain'] ?? [];
      const b = singleBuild(files, 'call-site')['qualified-chain'] ?? [];
      return b.some((parts, i) => parts.fingerprint !== a[i]?.fingerprint);
    });
    expect(differs.length).toBeGreaterThan(0);
  });
});

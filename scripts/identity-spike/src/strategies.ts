// scripts/identity-spike/src/strategies.ts
// The strategies §3.2 measures, computed from ONE build.
//
// Run 2 measured six. The fiber walk, the attribute chain with its file, and the marked fiber
// walk were cut after it (docs/NOTES.md), so three remain: role + accessible name and the
// selector path, the two baselines, and `attribute`, which is Rastro's fingerprint:
// `fingerprint()` itself. Their names are run 2's, so its captures stay readable.
//
// Run 3 adds its candidate, `call-site` (call-site.ts). Every strategy is captured on both of
// run 3's builds, and each is judged on the build an app using it would have: `call-site` on
// the `call-site` build, the others on `as-shipped` (docs/CORPUS.md, "Run 3"). On `as-shipped`
// no caller stamp exists, so `call-site` there reads what `attribute` reads. Run 2's captures
// predate it and carry no `call-site` fingerprint.
//
// Run 4 adds two candidates, A (`deep-chain`) and B (`qualified-chain`), both in call-site.ts. A is
// judged on `as-shipped`, B on `call-site`. They are captured beside run 3's four, which keep
// their names and their type, so run 3's scoring reads its own captures unchanged. Runs 2 and 3
// captures carry neither.
import { defaultRedactor, describeElement } from 'rastro-core';
import { roleNameParts, selectorPathParts } from './baselines.ts';
import { callSiteParts, deepChainParts, qualifiedChainParts } from './call-site.ts';

/** Run 3's rule 1 strategies: run 2's three, in its order, then run 3's candidate. */
export const RULE_1_STRATEGIES = ['role+name', 'selector-path', 'attribute', 'call-site'] as const;
export type CorpusStrategy = (typeof RULE_1_STRATEGIES)[number];

/** Run 4's candidates: A, the deep chain, and B, the same chain qualified by call site. */
export const RUN_4_CANDIDATES = ['deep-chain', 'qualified-chain'] as const;
export type Run4Candidate = (typeof RUN_4_CANDIDATES)[number];

/** Everything the runner captures: run 3's strategies, then run 4's candidates. */
export const CAPTURED_STRATEGIES = [...RULE_1_STRATEGIES, ...RUN_4_CANDIDATES] as const;
export type CapturedStrategy = (typeof CAPTURED_STRATEGIES)[number];

/**
 * A fingerprint and the parts it was composed from: what rule 4's proposers compare
 * (`DriftRecord`). Recorded beside the fingerprint, never parsed back out of it, because an
 * accessible name can contain the `|` and `>` the string is joined with.
 */
export interface StrategyParts {
  fingerprint: string;
  role: string;
  /** The structural part, joined: a component chain (`A>B`), or strategy 2's selector path. */
  chain?: string;
  /** The innermost chain entry's file. Run 2's `attribute+file` carried one; no strategy now does. */
  file?: string;
  /** The accessible name, redacted, as it sits in the fingerprint. */
  name?: string;
}

/** Rastro's fingerprint, with the parts it was composed from. */
function attributeParts(element: Element): StrategyParts {
  const { fingerprint, role, componentChain, accessibleName } = describeElement(element, defaultRedactor);
  return {
    fingerprint,
    role,
    ...(componentChain.length === 0 ? {} : { chain: componentChain.join('>') }),
    ...(accessibleName === undefined ? {} : { name: accessibleName }),
  };
}

/** Each strategy's fingerprint with its parts, from one computation so they cannot disagree. */
export const CORPUS_PARTS: Record<CapturedStrategy, (element: Element) => StrategyParts> = {
  'role+name': (element) => roleNameParts(element),
  'selector-path': (element) => selectorPathParts(element),
  attribute: attributeParts,
  'call-site': (element) => callSiteParts(element),
  'deep-chain': (element) => deepChainParts(element),
  'qualified-chain': (element) => qualifiedChainParts(element),
};

export const CORPUS_FINGERPRINT = Object.fromEntries(
  CAPTURED_STRATEGIES.map((strategy) => [strategy, (element: Element) => CORPUS_PARTS[strategy](element).fingerprint]),
) as Record<CapturedStrategy, (element: Element) => string>;

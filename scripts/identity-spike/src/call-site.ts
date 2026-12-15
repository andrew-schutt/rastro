// scripts/identity-spike/src/call-site.ts
// Run 3's candidate fingerprint, the call-site chain (docs/VALIDATION-PLAN.md §3.2, "Run 3", as
// amended 2026-12-01). Measurement-only until it passes.
//
// **It is `attributeChain`, with each name qualified by its call site.** The walk, `NOISE`,
// the collapsing of consecutive repeats and the `MAX_CHAIN_DEPTH` cap are rastro-core's,
// unchanged. Where a caller stamp (caller-plugin.ts) reached the DOM, the component that wrote
// that element reads `caller:component`. A `View` div written in `SelectCell` reads
// `…>SelectCell:View`, in one name.
//
// One name per component, as in `attributeChain`, so that where no caller stamp reaches the DOM
// the two chains are identical, and where one does, the chain reaches exactly as far up. Run 3
// then compares the caller information alone, not a shallower chain. The first version added the
// caller as a name of its own, and so saw fewer components than `attribute` wherever props were
// spread, and a shorter chain churns less by itself.
//
// The rules, fixed before any run 3 number:
// - **A run of one component** (consecutive stamped elements naming it) takes the caller of its
//   outermost element that has one. The stamp lands where props were spread, usually that
//   component's root. Elements without stamps between them do not break a run, as in
//   `attributeChain`.
// - **No qualifier** when the caller is `NOISE` or names the component itself (recursion).
// - **A `NOISE` component is skipped with its caller,** as `attributeChain` skips it.
// - **An element with a caller and no component stamp** adds the caller as a plain name. That is
//   a library component (node_modules) spreading props an app component gave it, onto a DOM
//   element no host stamp reaches: `<MuiButton>` written in `OrderList` reads `OrderList`. It is
//   still one name per element, and it is the case `attribute` is blind to.
// - **The cap** counts names. Once it is full, the walk stops at the first element that would
//   start a new one, so the last name's run is still read to its outermost element.
//
// The fingerprint is that chain, role and accessible name, composed as `fingerprint()` composes
// them, the override included. `:` cannot appear in a JS identifier, so it never collides with a
// name the plugins stamp.
//
// Run 4 (docs/VALIDATION-PLAN.md §3.2, "Run 4") reads the same walk twice more, both at a cap of 8:
// - **A, `deep-chain`:** `attributeChain` itself, cap 8 (`deepChainParts`).
// - **B, `qualified-chain`:** this chain at cap 8, without the plain-name rule above
//   (`libraryCallers: false`), so an element with a caller and no component stamp adds nothing.
//   Every other rule holds. B with its qualifiers removed is A, element for element
//   (`unqualified`, and the tests).
import {
  accName,
  attributeChain,
  COMPONENT_ATTRIBUTE,
  defaultRedactor,
  MAX_CHAIN_DEPTH,
  NOISE,
  overrideOf,
  roleOf,
  UNKNOWN_CHAIN,
  type Redactor,
} from 'rastro-core';
import { CALLER_ATTRIBUTE } from './fiber.ts';
import type { StrategyParts } from './strategies.ts';

/** Between a caller and the component it qualifies. */
export const QUALIFIER = ':';

/** Run 4's cap, for both of its candidates. A design parameter, not a measurement. */
export const RUN_4_DEPTH = 8;

/** One name in the chain: the component, and the caller that qualifies it, if any. */
interface ChainName {
  component: string;
  caller: string | null;
}

/** A stamp's value, or null when it is absent, empty or `NOISE`. */
function stamp(element: Element, attribute: string): string | null {
  const value = element.getAttribute(attribute);
  return value === null || value === '' || NOISE.test(value) ? null : value;
}

export interface CallSiteOptions {
  /** The cap, in names. Run 3's is `MAX_CHAIN_DEPTH`; run 4's is `RUN_4_DEPTH`. */
  max?: number;
  /** Run 3's plain-name rule: a caller on an element with no component stamp is a name. Run 4 drops it. */
  libraryCallers?: boolean;
}

/** DOM → call-site chain, outermost → innermost. The defaults are run 3's chain. */
export function callSiteChain(element: Element, { max = MAX_CHAIN_DEPTH, libraryCallers = true }: CallSiteOptions = {}): string[] {
  const names: ChainName[] = [];
  let current: Element | null = element;

  for (; current !== null; current = current.parentElement) {
    const raw = current.getAttribute(COMPONENT_ATTRIBUTE);
    if (raw !== null && raw !== '' && NOISE.test(raw)) continue; // a NOISE component, caller and all
    const component = stamp(current, COMPONENT_ATTRIBUTE);
    const caller = stamp(current, CALLER_ATTRIBUTE);
    const last = names[names.length - 1];

    if (component !== null) {
      if (last !== undefined && last.component === component) {
        // The same run, one element further out: its caller wins.
        if (caller !== null && caller !== component) last.caller = caller;
        continue;
      }
      if (names.length >= max) break;
      names.push({ component, caller: caller !== null && caller !== component ? caller : null });
    } else if (caller !== null && libraryCallers) {
      // A library element carrying an app component's caller: the caller is the name.
      if (last !== undefined && last.component === caller && last.caller === null) continue;
      if (names.length >= max) break;
      names.push({ component: caller, caller: null });
    }
  }

  return names.reverse().map(({ component, caller }) => (caller === null ? component : `${caller}${QUALIFIER}${component}`));
}

/** A qualified chain with its qualifiers removed: run 4's B, read back as A. */
export function unqualified(chain: readonly string[]): string[] {
  return chain.map((name) => name.slice(name.lastIndexOf(QUALIFIER) + 1));
}

/** Run 4's A: `attributeChain` at a cap of 8, and nothing else changed. */
export function deepChainParts(element: Element, redactor: Redactor = defaultRedactor): StrategyParts {
  return chainParts(element, attributeChain(element, RUN_4_DEPTH), redactor);
}

/** Run 4's B: A's chain, each name qualified by its call site, without run 3's plain-name rule. */
export function qualifiedChainParts(element: Element, redactor: Redactor = defaultRedactor): StrategyParts {
  return chainParts(element, callSiteChain(element, { max: RUN_4_DEPTH, libraryCallers: false }), redactor);
}

/** Run 3's candidate: the call-site chain, role and accessible name. */
export function callSiteParts(element: Element, redactor: Redactor = defaultRedactor): StrategyParts {
  return chainParts(element, callSiteChain(element), redactor);
}

/**
 * A chain, role and accessible name, composed as `describeElement` composes them, the override
 * included. The chain is computed before the override is checked, and discarded with it.
 */
function chainParts(element: Element, chain: readonly string[], redactor: Redactor): StrategyParts {
  const role = roleOf(element);
  const override = overrideOf(element);
  if (override !== undefined) return { fingerprint: `id:${override}`, role };

  const name = accName(element, redactor);
  const segments = [chain.length > 0 ? chain.join('>') : UNKNOWN_CHAIN, role];
  if (name !== undefined) segments.push(`"${name}"`);
  return {
    fingerprint: segments.join('|'),
    role,
    ...(chain.length === 0 ? {} : { chain: chain.join('>') }),
    ...(name === undefined ? {} : { name }),
  };
}

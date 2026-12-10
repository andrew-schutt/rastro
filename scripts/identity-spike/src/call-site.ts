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
import {
  accName,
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

/** DOM → call-site chain, outermost → innermost. */
export function callSiteChain(element: Element, max: number = MAX_CHAIN_DEPTH): string[] {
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
    } else if (caller !== null) {
      // A library element carrying an app component's caller: the caller is the name.
      if (last !== undefined && last.component === caller && last.caller === null) continue;
      if (names.length >= max) break;
      names.push({ component: caller, caller: null });
    }
  }

  return names.reverse().map(({ component, caller }) => (caller === null ? component : `${caller}${QUALIFIER}${component}`));
}

/** The call-site chain, role and accessible name, as `describeElement` composes its chain. */
export function callSiteParts(element: Element, redactor: Redactor = defaultRedactor): StrategyParts {
  const role = roleOf(element);
  const override = overrideOf(element);
  if (override !== undefined) return { fingerprint: `id:${override}`, role };

  const chain = callSiteChain(element);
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

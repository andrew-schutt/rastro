// scripts/identity-spike/scoring/sites.ts
// Run 3's referee counts, by JSX site, in two worlds (README, items 11 to 13).
//
// The site referee (src/site-referee.ts) recorded each element's sequences in the page. Two
// elements are copies of one control when their sequences are equal:
// - the **merging world** compares `lower`, so unstamped code counts as loops;
// - the **splitting world** compares `upper`, so it counts as different things.
// An element with no sequence is its own control in both.
//
// The two counts are mirror images. A false merge is one fingerprint worn by several controls; a
// split repeat is one control wearing several fingerprints.
import type { CapturedElement } from '../src/page.ts';
import type { CorpusStrategy } from '../src/strategies.ts';

export type World = 'merging' | 'splitting';

export const WORLDS: readonly World[] = ['merging', 'splitting'];

/** One count in each world. */
export type ByWorld = Record<World, number>;

export const zero = (): ByWorld => ({ merging: 0, splitting: 0 });

/**
 * Which control each element is a copy of, in one world. Ids compare only within one capture,
 * which is all a screen ever is.
 */
export function controlOf(element: CapturedElement, index: number, world: World): string {
  const sequence = element.sequence ?? null;
  if (sequence === null) return `alone ${index}`;
  return world === 'merging' ? `lower ${sequence.lower}` : `upper ${sequence.upper}`;
}

/** Item 12: for each fingerprint, distinct controls minus one, summed. */
export function falseMerges(elements: readonly CapturedElement[], strategy: CorpusStrategy, world: World): number {
  return groupedSpread(elements, (element) => element.fingerprints[strategy], (element, i) => controlOf(element, i, world));
}

/** Item 13: for each control, distinct fingerprints minus one, summed. */
export function splitRepeats(elements: readonly CapturedElement[], strategy: CorpusStrategy, world: World): number {
  return groupedSpread(elements, (element, i) => controlOf(element, i, world), (element) => element.fingerprints[strategy]);
}

/** Group by `key`, and sum each group's distinct `value`s minus one. */
function groupedSpread(
  elements: readonly CapturedElement[],
  key: (element: CapturedElement, index: number) => string,
  value: (element: CapturedElement, index: number) => string,
): number {
  const groups = new Map<string, Set<string>>();
  elements.forEach((element, i) => {
    const k = key(element, i);
    const set = groups.get(k) ?? new Set<string>();
    set.add(value(element, i));
    groups.set(k, set);
  });
  let total = 0;
  for (const values of groups.values()) total += values.size - 1;
  return total;
}

/** Both worlds' false merges and split repeats on one screen. */
export function siteCounts(elements: readonly CapturedElement[], strategy: CorpusStrategy): { merges: ByWorld; repeats: ByWorld } {
  const merges = zero();
  const repeats = zero();
  for (const world of WORLDS) {
    merges[world] = falseMerges(elements, strategy, world);
    repeats[world] = splitRepeats(elements, strategy, world);
  }
  return { merges, repeats };
}

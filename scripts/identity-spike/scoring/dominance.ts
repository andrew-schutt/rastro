// scripts/identity-spike/scoring/dominance.ts
// Rule 1's "beat": domination over three error counts, with false merges as a range (README, item 8).

export interface RuleOneTotals {
  /** False merges as the referee's range, summed over commits and screens. */
  merges: { atLeast: number; atMost: number };
  /** Churn instances on untouched components, summed over pairs. Undetermined is counted apart. */
  untouchedChurn: number;
  /** False splits, summed over pairs. */
  falseSplits: number;
}

export type Beat = 'beats' | 'does not beat' | 'undecided';

/** No worse on every count and better on one. */
function dominatesOn(a: readonly number[], b: readonly number[]): boolean {
  return a.every((value, i) => value <= b[i]!) && a.some((value, i) => value < b[i]!);
}

/**
 * Does `a` beat `b`? Decided under each bound of the merge range. If the two bounds give
 * different answers, the comparison is undecided: it is never settled on the bound that favours
 * one side.
 */
export function beats(a: RuleOneTotals, b: RuleOneTotals): Beat {
  const under = (bound: 'atLeast' | 'atMost') =>
    dominatesOn([a.merges[bound], a.untouchedChurn, a.falseSplits], [b.merges[bound], b.untouchedChurn, b.falseSplits]);
  const low = under('atLeast');
  const high = under('atMost');
  if (low && high) return 'beats';
  if (!low && !high) return 'does not beat';
  return 'undecided';
}

/**
 * Run 3's four axes (VALIDATION-PLAN.md §3.2, "Run 3"). False merges and split repeats depend on
 * the referee's world; untouched churn and false splits do not.
 */
export interface RunThreeTotals {
  /** (a) False merges, per world (README, item 12). */
  merges: Record<'merging' | 'splitting', number>;
  /** (b) Untouched churn. */
  untouchedChurn: number;
  /** (c) False splits. */
  falseSplits: number;
  /** (d) Split repeats, per world (README, item 13). */
  repeats: Record<'merging' | 'splitting', number>;
}

export type Axis = 'merges' | 'untouchedChurn' | 'falseSplits' | 'repeats';

export const ALL_AXES: readonly Axis[] = ['merges', 'untouchedChurn', 'falseSplits', 'repeats'];

/**
 * Does `a` dominate `b` on `axes`? Decided in each world. A comparison is decided only when the
 * two worlds agree, and is otherwise undecided (README, item 11). Undecided never passes.
 */
export function dominatesInBothWorlds(a: RunThreeTotals, b: RunThreeTotals, axes: readonly Axis[] = ALL_AXES): Beat {
  const vector = (t: RunThreeTotals, world: 'merging' | 'splitting') =>
    axes.map((axis) => (axis === 'merges' || axis === 'repeats' ? t[axis][world] : t[axis]));
  const merging = dominatesOn(vector(a, 'merging'), vector(b, 'merging'));
  const splitting = dominatesOn(vector(a, 'splitting'), vector(b, 'splitting'));
  if (merging && splitting) return 'beats';
  if (!merging && !splitting) return 'does not beat';
  return 'undecided';
}

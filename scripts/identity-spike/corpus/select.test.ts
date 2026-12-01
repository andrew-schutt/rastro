// scripts/identity-spike/corpus/select.test.ts
// The commit-selection rule on chains written here. The real chains are read by hand
// (`select.ts`), and `--run 2` checks the script against CORPUS.md's run 2 commits.
import { describe, expect, it } from 'vitest';
import { inWindow, isInput, outsideInputs, select, spread, type DiffedCommit } from './select.ts';

const at = (day: number, hour = 12): string => `2026-11-${String(day).padStart(2, '0')}T${String(hour).padStart(2, '0')}:00:00Z`;
const commit = (sha: string, committed: string, paths: string[] = ['src/a.ts']): DiffedCommit => ({ sha, committed, paths });

describe('isInput', () => {
  it('matches the input itself and paths under it, not a sibling sharing its prefix', () => {
    expect(isInput('packages/loot-core/src/a.ts', ['packages/loot-core'])).toBe(true);
    expect(isInput('yarn.lock', ['yarn.lock'])).toBe(true);
    expect(isInput('packages/loot-core-extra/a.ts', ['packages/loot-core'])).toBe(false);
    expect(isInput('docs/package.json', ['package.json'])).toBe(false);
  });
});

describe('inWindow', () => {
  const window = { after: at(1), upTo: at(10) };
  it('excludes the start and includes the end, by instant across offsets', () => {
    const chain = [commit('a', at(1)), commit('b', '2026-11-01T13:00:01+01:00'), commit('c', at(10)), commit('d', '2026-11-10T13:00:00+01:00'), commit('e', at(11))];
    expect(inWindow(chain, window).map((c) => c.sha)).toEqual(['b', 'c', 'd']);
  });
});

describe('spread', () => {
  it('takes the oldest and the newest, evenly between', () => {
    expect(spread(10)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect(spread(29)).toEqual([0, 3, 6, 9, 12, 16, 19, 22, 25, 28]);
  });
  it('rounds halves up', () => {
    // Taking 3 of 4: the middle index is (4 − 1) / 2 = 1.5, which rounds to 2.
    expect(spread(4, 3)).toEqual([0, 2, 3]);
  });
  it('refuses fewer than it takes', () => {
    expect(() => spread(9)).toThrow(/fewer than 10/);
  });
});

describe('select', () => {
  const window = { after: at(1), upTo: at(29) };
  const inputs = ['packages/app'];

  it('counts only commits touching an input, and takes ten of them in chain order', () => {
    const chain = Array.from({ length: 12 }, (_, i) => commit(`in${i}`, at(i + 2), ['packages/app/x.ts']));
    chain.splice(3, 0, commit('docs', at(3, 13), ['docs/readme.md']));
    const result = select(chain, inputs, window);
    expect(result.eligible).toBe(12);
    expect(result.selected?.map((c) => c.sha)).toEqual(['in0', 'in1', 'in2', 'in4', 'in5', 'in6', 'in7', 'in9', 'in10', 'in11']);
  });

  it('widens by thirty days, and selects nothing, below ten', () => {
    const chain = Array.from({ length: 9 }, (_, i) => commit(`c${i}`, at(i + 2), ['packages/app/x.ts']));
    expect(select(chain, inputs, window)).toEqual({ eligible: 9, selected: null, widenTo: '2026-12-29T12:00:00.000Z' });
  });
});

describe('outsideInputs', () => {
  it('groups paths outside the inputs by package or by top-level entry, counting commits', () => {
    const groups = outsideInputs(
      [
        commit('a', at(2), ['packages/app/x.ts', 'packages/new-lib/src/a.ts', 'packages/new-lib/src/b.ts', 'docs/x.md']),
        commit('b', at(3), ['packages/new-lib/package.json', 'tsconfig.json']),
      ],
      ['packages/app'],
    );
    expect([...groups]).toEqual([['docs', 1], ['packages/new-lib', 2], ['tsconfig.json', 1]]);
  });
});

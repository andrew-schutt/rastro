// scripts/identity-spike/corpus/select.ts
// Select a run's commits by docs/CORPUS.md's rule, by script, as run 3's pre-registration
// requires ("The commits: a forward window").
//
//   node scripts/identity-spike/corpus/select.ts <actual|react-admin> --run <2|3> [--review]
//
// The rule ("The commits"): the default branch's first-parent chain; eligible are the commits in
// the window, by committer date, whose first-parent diff touches a build input; take 10, spaced
// evenly by index, `round(i × (n − 1) / 9)`, oldest first. `round` is half-up (`Math.round`),
// fixed here before any run 3 commit was listed. No index in run 2 fell on a half.
//
// - `--run 2` replays run 2's window on the chain ending at the pin, and says whether it
//   reproduces CORPUS.md's count and commits. Those commits were seen long ago. It is how the
//   script was checked before it touched anything unseen.
// - `--run 3 --review` comes first for run 3. It prints the paths the window's commits touch
//   outside the build inputs, grouped, and no commit. A new build input is recorded from it,
//   before selection, as CORPUS.md requires.
// - `--run 3` then selects. It reads the default branch as last fetched, and refuses a fetch
//   older than the window's close. Run on 2026-12-01; it now says whether it reproduces the ten
//   recorded, as `--run 2` does.
//
// Read-only on the clones: git log and git diff, nothing checked out, installed or built.
import { spawnSync } from 'node:child_process';
import { existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { CORPUS, type AppId, type CorpusApp } from './manifest.ts';

export interface Window {
  /** Exclusive, an ISO instant. */
  after: string;
  /** Inclusive, an ISO instant. */
  upTo: string;
}

/** CORPUS.md's windows, as it writes them. */
export const WINDOWS: Readonly<Record<2 | 3 | 4, Readonly<Partial<Record<AppId, Window>>>>> = {
  2: {
    actual: { after: '2026-09-30T08:59:36Z', upTo: '2026-10-30T08:59:36Z' },
    'react-admin': { after: '2026-09-30T09:10:21+02:00', upTo: '2026-10-30T10:10:21+01:00' },
  },
  3: {
    actual: { after: '2026-10-30T08:59:36Z', upTo: '2026-11-29T08:59:36Z' },
    'react-admin': { after: '2026-10-30T10:10:21+01:00', upTo: '2026-11-29T10:10:21+01:00' },
  },
  // CORPUS.md, "Run 4": 30 days after each run 4 pin's committer date.
  4: {
    actual: { after: '2026-12-09T20:08:46Z', upTo: '2027-01-08T20:08:46Z' },
    'react-admin': { after: '2026-12-07T16:40:54+01:00', upTo: '2027-01-06T16:40:54+01:00' },
    excalidraw: { after: '2026-12-09T18:36:47+01:00', upTo: '2027-01-08T18:36:47+01:00' },
  },
};

/** How many commits a run takes per app. */
export const SELECTED = 10;

export interface ChainCommit {
  sha: string;
  /** Committer date, ISO, in the commit's own offset, as `git log %cI` prints it. */
  committed: string;
}

export interface DiffedCommit extends ChainCommit {
  /** Paths the first-parent diff touches. */
  paths: readonly string[];
}

/** Is `path` an input, or under one? */
export function isInput(path: string, inputs: readonly string[]): boolean {
  return inputs.some((input) => path === input || path.startsWith(`${input}/`));
}

/** The commits in the window, chain order kept. */
export function inWindow<T extends ChainCommit>(chain: readonly T[], window: Window): T[] {
  const after = Date.parse(window.after);
  const upTo = Date.parse(window.upTo);
  return chain.filter((commit) => {
    const at = Date.parse(commit.committed);
    return at > after && at <= upTo;
  });
}

/** `round(i × (n − 1) / (k − 1))` for i = 0 … k − 1, half-up. */
export function spread(n: number, k: number = SELECTED): number[] {
  if (n < k) throw new Error(`${n} eligible, fewer than ${k}`);
  return Array.from({ length: k }, (_, i) => Math.round((i * (n - 1)) / (k - 1)));
}

export type Selection =
  | { eligible: number; selected: DiffedCommit[] }
  | { eligible: number; selected: null; widenTo: string };

/** The rule, on commits already in the window, oldest first. */
export function select(windowed: readonly DiffedCommit[], inputs: readonly string[], window: Window): Selection {
  const eligible = windowed.filter((commit) => commit.paths.some((path) => isInput(path, inputs)));
  if (eligible.length < SELECTED) {
    const widenTo = new Date(Date.parse(window.upTo) + 30 * 24 * 3600 * 1000).toISOString();
    return { eligible: eligible.length, selected: null, widenTo };
  }
  return { eligible: eligible.length, selected: spread(eligible.length).map((i) => eligible[i]!) };
}

/**
 * Paths outside the inputs that the window touches, grouped, with how many commits touch each
 * group. Grouped by two segments under a workspace directory (`packages/x`), one elsewhere,
 * because a new build input is almost always a new package or a new root file.
 */
export function outsideInputs(windowed: readonly DiffedCommit[], inputs: readonly string[]): Map<string, number> {
  const groups = new Map<string, number>();
  for (const commit of windowed) {
    const touched = new Set<string>();
    for (const path of commit.paths) {
      if (isInput(path, inputs)) continue;
      const segments = path.split('/');
      const depth = ['packages', 'examples', 'apps'].includes(segments[0] ?? '') && segments.length > 2 ? 2 : 1;
      touched.add(segments.slice(0, depth).join('/'));
    }
    for (const group of touched) groups.set(group, (groups.get(group) ?? 0) + 1);
  }
  return new Map([...groups].sort(([a], [b]) => (a < b ? -1 : 1)));
}

function git(clone: string, args: string[]): string {
  const result = spawnSync('git', args, { cwd: clone, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
  if (result.status !== 0) throw new Error(`git ${args.join(' ')}: ${result.stderr}`);
  return result.stdout;
}

/** The first-parent chain ending at `ref`, oldest first. */
export function readChain(clone: string, ref: string): ChainCommit[] {
  return git(clone, ['log', '--first-parent', '--format=%H %cI', ref])
    .trim()
    .split('\n')
    .map((line) => {
      const [sha = '', committed = ''] = line.split(' ');
      return { sha, committed };
    })
    .reverse();
}

/** Each commit with the paths its first-parent diff touches. */
export function withPaths(clone: string, commits: readonly ChainCommit[]): DiffedCommit[] {
  return commits.map((commit) => ({
    ...commit,
    paths: git(clone, ['diff', '--name-only', '--no-renames', `${commit.sha}^1`, commit.sha]).split('\n').filter((p) => p !== ''),
  }));
}

/**
 * The chain runs 3 and 4 read: the default branch as fetched after the window closed, after
 * `pin` (run 3's: `app.pin`; run 4's: `app.run4Pin`).
 */
function forwardChain(app: CorpusApp, pinSha: string, clone: string, window: Window): ChainCommit[] {
  const fetched = join(clone, '.git', 'FETCH_HEAD');
  if (!existsSync(fetched) || statSync(fetched).mtimeMs <= Date.parse(window.upTo)) {
    throw new Error(
      `${app.id}: the clone was last fetched before the window closed (${window.upTo}). ` +
        `Run \`git -C ${clone} fetch origin\` first: CORPUS.md reads the branch as fetched after it.`,
    );
  }
  const head = git(clone, ['symbolic-ref', 'refs/remotes/origin/HEAD']).trim();
  const chain = readChain(clone, head);
  const pin = chain.findIndex((commit) => commit.sha === pinSha);
  if (pin === -1) throw new Error(`${app.id}: the pin ${pinSha.slice(0, 7)} is not on ${head}'s first-parent chain`);
  // The window is by date, but nothing before the pin in the chain may be in it.
  const early = inWindow(chain.slice(0, pin + 1), window);
  if (early.length > 0) throw new Error(`${app.id}: ${early.length} commit(s) at or before the pin fall in the window`);
  return chain.slice(pin + 1);
}

function main(argv: string[]): void {
  const review = argv.includes('--review');
  const runAt = argv.indexOf('--run');
  const run = Number(argv[runAt + 1]);
  const appId = argv[0];
  if (appId === undefined || !(appId in CORPUS) || runAt === -1 || (run !== 2 && run !== 3 && run !== 4)) {
    throw new Error('usage: select.ts <actual|react-admin|excalidraw> --run <2|3|4> [--review]');
  }
  const app = CORPUS[appId as AppId];
  const window = WINDOWS[run][app.id];
  if (window === undefined) throw new Error(`${app.id} is not in run ${run}`);
  const clone = join(process.env.RASTRO_CORPUS ?? join(process.env.HOME ?? '', 'rastro-corpus'), app.id);

  const chain =
    run === 2 ? readChain(clone, app.pin) : forwardChain(app, run === 3 ? app.pin : app.run4Pin.sha, clone, window);
  const windowed = withPaths(clone, inWindow(chain, window));
  console.log(`${app.id}, run ${run}: window after ${window.after}, up to and including ${window.upTo}`);
  console.log(`  build inputs: ${app.buildInputs.join(', ')}`);

  if (review) {
    console.log(`  ${windowed.length} commits in the window. Paths outside the build inputs, by commits touching them:`);
    for (const [group, count] of outsideInputs(windowed, app.buildInputs)) console.log(`    ${group}  ${count}`);
    return;
  }

  const selection = select(windowed, app.buildInputs, window);
  console.log(`  ${selection.eligible} eligible`);
  if (selection.selected === null) {
    console.log(`  fewer than ${SELECTED}: the window widens to ${selection.widenTo}, and the run waits for it`);
    return;
  }
  selection.selected.forEach((commit, i) => console.log(`  | ${i + 1} | \`${commit.sha}\` | ${commit.committed.slice(0, 10)} |`));

  // Run 4's ten are recorded once selected; until then nothing reproduces.
  const recorded = run === 2 ? app.commits : run === 3 ? app.forward : [];
  const same = selection.selected.every((commit, i) => commit.sha === recorded[i]?.sha && commit.committed.slice(0, 10) === recorded[i]?.date);
  console.log(`  reproduces the ten commits CORPUS.md and manifest.ts record for run ${run}: ${same ? 'yes' : 'NO'}`);
}

if (import.meta.filename === process.argv[1]) {
  try {
    main(process.argv.slice(2));
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  }
}

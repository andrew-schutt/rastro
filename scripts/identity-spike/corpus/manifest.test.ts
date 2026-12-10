// scripts/identity-spike/corpus/manifest.test.ts
// The manifest must say exactly what docs/CORPUS.md says. Reads the doc; clones nothing.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { allCommits, CORPUS, EXPOSED_COMMITS, findCommit, RUN_3_APPS, type AppId } from './manifest.ts';

const DOC = readFileSync(resolve(import.meta.dirname, '../../../docs/CORPUS.md'), 'utf8');

/** The text between one heading and the next heading of the same or higher level. */
function section(heading: string): string {
  const start = DOC.indexOf(`\n${heading}\n`);
  if (start === -1) throw new Error(`CORPUS.md has no "${heading}" heading`);
  const level = heading.split(' ')[0] ?? '';
  const rest = DOC.slice(start + heading.length + 2);
  const next = rest.search(new RegExp(`\\n#{1,${level.length}} `));
  return next === -1 ? rest : rest.slice(0, next);
}

/** `| n | \`sha\` | date |` rows, in order. */
function commitRows(text: string): { index: number; sha: string; date: string }[] {
  return [...text.matchAll(/^\| (\d+) \| `([0-9a-f]{40})` \| (\d{4}-\d{2}-\d{2})/gm)].map(
    ([, index, sha, date]) => ({ index: Number(index), sha: sha ?? '', date: date ?? '' }),
  );
}

const RUN_3_LABELS: Partial<Record<AppId, string>> = { actual: 'Actual', 'react-admin': 'react-admin' };

const HEADINGS: Record<AppId, string> = {
  actual: '### Actual Budget',
  'react-admin': '### react-admin demo',
  excalidraw: "#### Excalidraw's build",
};

describe('manifest.ts against docs/CORPUS.md', () => {
  for (const id of Object.keys(CORPUS) as AppId[]) {
    it(`${id}: the build inputs match`, () => {
      const app = CORPUS[id];
      const line = section(HEADINGS[id]).split('\n\n').find((p) => p.trim().startsWith('Build inputs:')) ?? '';
      // Parentheses explain an input, and may quote a path that is not one (react-admin's `src/`).
      const listed = [...line.replaceAll('\n', ' ').replace(/\([^)]*\)/g, '').matchAll(/`([^`]+)`/g)].map(([, path]) => path);
      expect([...app.buildInputs].sort()).toEqual([...listed].sort());
    });
  }

  for (const id of RUN_3_APPS) {
    const app = CORPUS[id];

    it(`${id}: the ten commits match, in order`, () => {
      const rows = commitRows(section(HEADINGS[id]));
      expect(rows).toHaveLength(10);
      expect(app.commits.map(({ index, sha, date }) => ({ index, sha, date }))).toEqual(rows);
      expect(app.commits.every((commit) => commit.run === 2)).toBe(true);
    });

    it(`${id}: run 3's ten commits match, in order`, () => {
      const commits = section('### The commits: a forward window');
      const start = commits.indexOf(`**${RUN_3_LABELS[id] ?? id}, run 3:`);
      expect(start).not.toBe(-1);
      const rows = commitRows(commits.slice(start).split('\n\n**')[0] ?? '');
      expect(rows).toHaveLength(10);
      expect(app.forward.map(({ index, sha, date }) => ({ index, sha, date }))).toEqual(rows);
      expect(app.forward.every((commit) => commit.run === 3)).toBe(true);
    });

    it(`${id}: no commit is in both runs`, () => {
      const shas = allCommits(app).map((commit) => commit.sha);
      expect(new Set(shas).size).toBe(shas.length);
    });
  }

  it('the pins match the apps table', () => {
    const pins = section('## The apps').match(/^\| Pinned \(build-checked\) \| `([0-9a-f]{40})`.*\| `([0-9a-f]{40})`/m);
    expect([pins?.[1], pins?.[2]]).toEqual([CORPUS.actual.pin, CORPUS['react-admin'].pin]);
  });

  it('the build commands match the apps table', () => {
    const builds = section('## The apps').match(/^\| Build \| (.*) \| (.*) \|$/m);
    expect(builds?.[1]).toContain(`\`${CORPUS.actual.build.command.join(' ')}\``);
    const reactAdmin = CORPUS['react-admin'].build;
    const envPart = Object.entries(reactAdmin.env).map(([key, value]) => `${key}=${value}`).join(' ');
    expect(builds?.[2]).toBe(`\`${envPart} ${reactAdmin.command.join(' ')}\``);
  });

  it('the routed screens match, and the one unrouted screen is the one CORPUS.md describes', () => {
    const screens = section('## Screens');
    const routes = (label: string) => {
      const paragraph = screens.match(new RegExp(`\\*\\*${label}\\*\\*([^]*?)(?:\\n\\n|$)`))?.[1] ?? '';
      return [...paragraph.matchAll(/`(\/[^`]*)`/g)].map(([, route]) => route);
    };

    expect(routes('Actual\\.')).toEqual(CORPUS.actual.screens.filter((s) => s.startsWith('/')));
    expect(routes('react-admin demo\\.')).toEqual(CORPUS['react-admin'].screens);
    expect(screens).toContain('the register of the first account listed under "On budget"');
    expect(CORPUS.actual.screens.filter((s) => !s.startsWith('/'))).toEqual([
      'first on-budget account register',
    ]);
  });

  it("rule 3's rows match each flow's table, in order", () => {
    const rows = (prefix: string) =>
      [...section('## Rule 3: the flow that matters').matchAll(new RegExp(`^\\| (${prefix}\\d+) \\| (.*?) \\| (.*?) \\| .*\\|$`, 'gm'))].map(
        ([, id, state, element]) => ({ id, state: state?.replaceAll('`', ''), element }),
      );
    expect(rows('A')).toHaveLength(20);
    expect(CORPUS.actual.flow.rows).toEqual(rows('A'));
    expect(rows('R')).toHaveLength(20);
    expect(CORPUS['react-admin'].flow.rows).toEqual(rows('R'));
    expect(DOC).toContain(`### Actual: ${CORPUS.actual.flow.name}`);
    expect(DOC).toContain(`### react-admin demo: ${CORPUS['react-admin'].flow.name}`);
  });

  it("run 4's pins match its table, and are the exposed commits", () => {
    const table = section('### The commits: a new forward window');
    const pins = [...table.matchAll(/^\| (Actual|react-admin|Excalidraw) \| `([0-9a-f]{40})` \| `(\d{4}-\d{2}-\d{2})/gm)].map(
      ([, label, sha, date]) => ({ label, sha, date }),
    );
    const byApp: Record<AppId, string> = { actual: 'Actual', 'react-admin': 'react-admin', excalidraw: 'Excalidraw' };
    for (const id of Object.keys(CORPUS) as AppId[]) {
      const pin = pins.find((row) => row.label === byApp[id]);
      expect(pin, id).toBeDefined();
      expect(CORPUS[id].run4Pin).toEqual({ run: 4, index: 0, sha: pin?.sha, date: pin?.date });
      expect(EXPOSED_COMMITS[id]).toBe(pin?.sha);
    }
    expect(CORPUS.excalidraw.pin).toBe(CORPUS.excalidraw.run4Pin.sha);
  });

  it("Excalidraw's screens and flow match its admission", () => {
    const admitted = section("### Excalidraw's admission, before its window closes");
    const screens = [...admitted.matchAll(/^\| (S\d+) \| (.*?) \|/gm)].map(([, , screen]) => screen);
    expect(CORPUS.excalidraw.screens).toEqual(screens);
    const rows = [...admitted.matchAll(/^\| (E\d+) \| (.*?) \| (.*?) \| .*\|$/gm)].map(([, id, state, element]) => ({
      id,
      state: state?.replaceAll('`', ''),
      element,
    }));
    expect(rows).toHaveLength(20);
    expect(CORPUS.excalidraw.flow.rows).toEqual(rows);
    expect(admitted).toContain(`#### Excalidraw: ${CORPUS.excalidraw.flow.name}`);
    expect(admitted).toContain(`\`${CORPUS.excalidraw.build.command.join(' ')}\``);
  });

  it('Excalidraw has no run 2 or run 3 commits', () => {
    expect(CORPUS.excalidraw.commits).toEqual([]);
    expect(CORPUS.excalidraw.forward).toEqual([]);
  });
});

describe('findCommit', () => {
  it('resolves a run and index, a sha prefix and a full sha to the same commit', () => {
    const tenth = CORPUS.actual.commits.at(-1);
    expect(findCommit(CORPUS.actual, '2:10')).toBe(tenth);
    expect(findCommit(CORPUS.actual, 'e82ea4d')).toBe(tenth);
    expect(findCommit(CORPUS.actual, CORPUS.actual.pin)).toBe(tenth);
  });

  it("resolves run 3's commits by run and index, or by sha", () => {
    const fourth = CORPUS['react-admin'].forward[3]!;
    expect(fourth).toMatchObject({ run: 3, index: 4 });
    expect(findCommit(CORPUS['react-admin'], '3:4')).toBe(fourth);
    expect(findCommit(CORPUS['react-admin'], fourth.sha.slice(0, 7))).toBe(fourth);
  });

  it('refuses a bare index, which no longer says which run', () => {
    expect(() => findCommit(CORPUS.actual, '10')).toThrow(/Name the run too: 2:10, 3:10 or 4:10/);
  });

  it("resolves run 4's pin as 4:0, and nothing else of run 4's yet", () => {
    expect(findCommit(CORPUS.excalidraw, '4:0')).toBe(CORPUS.excalidraw.run4Pin);
    expect(findCommit(CORPUS.actual, '10a8b34')).toBe(CORPUS.actual.run4Pin);
    expect(() => findCommit(CORPUS.excalidraw, '4:1')).toThrow(/none of CORPUS.md's commits/);
  });

  it('refuses anything that is not one of the commits', () => {
    expect(() => findCommit(CORPUS.actual, '2:11')).toThrow(/none of CORPUS.md's commits/);
    expect(() => findCommit(CORPUS.actual, '5:1')).toThrow(/none of CORPUS.md's commits/);
    expect(() => findCommit(CORPUS.actual, 'e82')).toThrow(/none of CORPUS.md's commits/);
    expect(() => findCommit(CORPUS['react-admin'], CORPUS['react-admin'].pin)).toThrow(
      /none of CORPUS.md's commits/,
    );
  });
});

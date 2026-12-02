// scripts/identity-spike/scoring/worksheets.ts
// What a person needs for the two hand steps, and nothing that would bias them.
//
//   node scripts/identity-spike/scoring/worksheets.ts rule3 <app> <2|3>   # match rows; then proposals
//   node scripts/identity-spike/scoring/worksheets.ts rule4 <app> <2|3>   # label every vanished fingerprint
//
// The run is named, never assumed. Neither sheet shows a verdict, a collision or a score. Rule
// 3's sheets show descriptions only (README, item 3). Rule 4's show what vanished and what
// appeared, never what a proposer would say.
//
// Run 2: commits 1 to 10, `as-shipped`, labels on `attribute`. Sheets go to
// $RASTRO_CORPUS/worksheets/<app>/, answers to matches/<app>.json and labels/<app>.json here.
//
// Run 3: the forward window only (its seen reruns decide nothing), read from the `call-site`
// build, labels on the call-site chain (README, items 14 to 16). Only captures from the frozen
// runner are read. Sheets go to $RASTRO_CORPUS/run-3/worksheets/<app>/, answers to
// matches/run-3/<app>.json and labels/run-3/<app>.json, so run 2's stay as they are.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { StateRecord } from '../corpus/flows.ts';
import { BUILD_VARIANTS, CORPUS, type AppId, type BuildVariant, type CorpusApp, type CorpusCommit } from '../corpus/manifest.ts';
import { commitDirectory, commitLabel, corpusRoot, readFreeze } from '../corpus/runtime.ts';
import type { ElementDescription } from '../src/describe.ts';
import { isVoid, readCapture, readCaptureFrom, type Capture } from './captures.ts';
import { worksheet, type DriftStrategy } from './drift.ts';
import { propose, type Matches } from './flow-rule.ts';

const HERE = import.meta.dirname;
const REFERENCE = 10;

/** Where one run's hand steps read from and write to. */
export interface WorksheetRun {
  run: 2 | 3;
  /** The commits the hand steps cover, in order. */
  commits: readonly CorpusCommit[];
  /** The build the sheets are read from, so matched element indices point into it. */
  variant: BuildVariant;
  /** The fingerprint rule 4 labels. */
  strategy: DriftStrategy;
  capture: (commit: CorpusCommit, variant: BuildVariant) => Capture | null;
  /** Where the sheets go. */
  out: string;
  /** Where the person's answers go: `matches` and `labels` files. */
  answers: { matches: string; labels: string };
}

export function worksheetRun(app: CorpusApp, run: 2 | 3): WorksheetRun {
  if (run === 2) {
    return {
      run,
      commits: app.commits,
      variant: 'as-shipped',
      strategy: 'attribute',
      capture: (commit, variant) => readCapture(corpusRoot(), app, commit, variant),
      out: join(corpusRoot(), 'worksheets', app.id),
      answers: { matches: join(HERE, 'matches', `${app.id}.json`), labels: join(HERE, 'labels', `${app.id}.json`) },
    };
  }
  const frozen = readFreeze()?.commit;
  if (frozen === undefined) throw new Error('no freeze record: run 3 is read only from its frozen runner');
  return {
    run,
    commits: app.forward,
    variant: 'call-site',
    strategy: 'call-site',
    capture: (commit, variant) => {
      const capture = readCaptureFrom(join(commitDirectory('captures', app, commit), variant), app, commit, variant);
      if (capture !== null && capture.frozen !== frozen) {
        throw new Error(`${app.id} ${commitLabel(commit)} ${variant} was captured under ${capture.frozen ?? 'no freeze'}, not the frozen runner ${frozen}`);
      }
      return capture;
    },
    out: join(corpusRoot(), 'run-3', 'worksheets', app.id),
    answers: { matches: join(HERE, 'matches', 'run-3', `${app.id}.json`), labels: join(HERE, 'labels', 'run-3', `${app.id}.json`) },
  };
}

const show = (d: ElementDescription) =>
  [
    d.tag,
    d.role === null ? '' : `role=${d.role}`,
    d.label === null ? '' : `label="${d.label}"`,
    d.text === '' ? '' : `text="${d.text}"`,
    ...Object.entries(d.attributes).map(([k, v]) => `${k}=${v}`),
    d.within === null ? '' : `within=${JSON.stringify(d.within)}`,
    `@${d.box.x},${d.box.y} ${d.box.width}×${d.box.height}`,
  ]
    .filter((part) => part !== '')
    .join('  ');

const at = (run: WorksheetRun, index: number): CorpusCommit => {
  const commit = run.commits.find((c) => c.index === index);
  if (commit === undefined) throw new Error(`run ${run.run} has no commit ${index}`);
  return commit;
};

/** False when the commit is void (`isVoid`): it gets no sheet, and neither does any pair it is in. */
function stands(run: WorksheetRun, index: number): boolean {
  const commit = at(run, index);
  return !isVoid(BUILD_VARIANTS.map((variant) => run.capture(commit, variant)));
}

function judged(run: WorksheetRun, index: number): Capture | null {
  return run.capture(at(run, index), run.variant);
}

function states(run: WorksheetRun, app: CorpusApp, index: number): Map<string, StateRecord> {
  const capture = judged(run, index);
  if (capture === null) throw new Error(`${app.id} ${commitLabel(at(run, index))} has no ${run.variant} capture`);
  return new Map((capture.load.flow?.states ?? []).filter((s) => s.captured).map((s) => [s.screen, s]));
}

function screens(run: WorksheetRun, index: number): Map<string, StateRecord> | null {
  const capture = judged(run, index);
  return capture === null ? null : new Map(capture.load.screens.filter((s) => s.captured).map((s) => [s.screen, s]));
}

function ruleThree(app: CorpusApp, run: WorksheetRun): void {
  const label = commitLabel(at(run, REFERENCE));
  if (!stands(run, REFERENCE)) throw new Error(`${app.id} ${label} is void, and rule 3 is matched there`);
  const reference = states(run, app, REFERENCE);
  const path = run.answers.matches;
  const lines = [
    `# Rule 3 matching: ${app.id}, commit ${label}, \`${run.variant}\` build`,
    '',
    `Flow: ${app.flow.name}. Match each row by its description; put the element index under "${REFERENCE}" in ${path}.`,
    '',
  ];
  for (const [state, record] of reference) {
    lines.push(`## ${state}`, '', ...app.flow.rows.filter((r) => r.state === state).map((r) => `- **${r.id}**: ${r.element}`), '');
    record.elements.forEach((element, i) => lines.push(`${i}. ${show(element.description)}${element.visible ? '' : '  (hidden)'}`));
    lines.push('');
  }
  writeFileSync(join(run.out, `rule3-commit${REFERENCE}.md`), `${lines.join('\n')}\n`);

  const matches = existsSync(path) ? (JSON.parse(readFileSync(path, 'utf8')) as Matches) : null;
  const filled = matches?.[REFERENCE];
  if (filled === undefined || Object.values(filled).some((m) => m.element === null && m.note === undefined)) {
    console.log(`  ${app.id}: match every row at ${label} first (${path}); proposals for the other commits follow from them`);
    return;
  }
  const proposals: Matches = {};
  for (const commit of run.commits.filter((c) => c.index !== REFERENCE && stands(run, c.index))) {
    const here = states(run, app, commit.index);
    proposals[commit.index] = Object.fromEntries(
      app.flow.rows.map((row) => {
        const anchor = filled[row.id];
        const element = anchor?.element === null || anchor === undefined ? undefined : reference.get(row.state)?.elements[anchor.element];
        const state = here.get(row.state);
        const proposed = element === undefined || state === undefined ? null : propose(element, state);
        return [row.id, { state: row.state, element: proposed, by: 'proposed' as const, matcher: '' }];
      }),
    );
  }
  writeFileSync(join(run.out, 'rule3-proposals.json'), `${JSON.stringify(proposals, null, 2)}\n`);
  console.log(`  ${app.id}: proposals in ${join(run.out, 'rule3-proposals.json')}. Confirm each into ${path}; a null proposal is matched by hand.`);
}

function ruleFour(app: CorpusApp, run: WorksheetRun): void {
  const template: Record<string, Record<string, { kind: string; evidence: string }>> = {};
  for (const [i, commit] of run.commits.entries()) {
    if (i === 0) continue;
    const previous = run.commits[i - 1]!;
    const pair = `${previous.index}-${commit.index}`;
    const named = `${commitLabel(previous)}–${commitLabel(commit)}`;
    if (!stands(run, previous.index) || !stands(run, commit.index)) {
      console.log(`  ${app.id} ${named}: a void commit; not labelled`);
      continue;
    }
    const before = screens(run, previous.index);
    const after = screens(run, commit.index);
    if (before === null || after === null) {
      console.log(`  ${app.id} ${named}: a capture is missing; not labelled`);
      continue;
    }
    const { subjects, appeared } = worksheet(before, after, run.strategy);
    const lines = [
      `# Rule 4 labels: ${app.id}, pair ${named}, \`${run.strategy}\` on the \`${run.variant}\` build`,
      '',
      `Label each vanished fingerprint from the diff: continued (as which appeared one), removed, replaced, or unclear, with the diff line that justifies it. Answers go under "${pair}" in ${run.answers.labels}.`,
      '',
      '## Vanished',
      '',
    ];
    for (const s of subjects) lines.push(`- \`${s.fingerprint}\` on ${s.routes.join(', ')}`, ...s.descriptions.map((d) => `  - ${show(d)}`));
    lines.push('', '## Appeared', '');
    for (const a of appeared) lines.push(`- \`${a.fingerprint}\` on ${a.routes.join(', ')}`, ...a.descriptions.map((d) => `  - ${show(d)}`));
    writeFileSync(join(run.out, `rule4-${pair}.md`), `${lines.join('\n')}\n`);
    template[pair] = Object.fromEntries(subjects.map((s) => [s.fingerprint, { kind: '', evidence: '' }]));
    console.log(`  ${app.id} ${named}: ${subjects.length} to label`);
  }
  writeFileSync(join(run.out, 'rule4-labels-template.json'), `${JSON.stringify(template, null, 2)}\n`);
}

function main([which, appArg, runArg]: string[]): void {
  if ((which !== 'rule3' && which !== 'rule4') || appArg === undefined || !(appArg in CORPUS) || (runArg !== '2' && runArg !== '3')) {
    throw new Error('usage: worksheets.ts <rule3|rule4> <actual|react-admin> <2|3>');
  }
  const app = CORPUS[appArg as AppId];
  const run = worksheetRun(app, runArg === '2' ? 2 : 3);
  mkdirSync(run.out, { recursive: true });
  if (which === 'rule3') ruleThree(app, run);
  else ruleFour(app, run);
}

if (process.argv[1] === import.meta.filename) {
  try {
    main(process.argv.slice(2));
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  }
}

// scripts/identity-spike/scoring/run-3-depth.ts
// How the call-site chain differs from `attribute`'s, element by element, on run 3's forward
// window (`call-site` build). Written after run 3 was scored, so it is a diagnostic on seen data:
// it decides nothing, and no rule reads it (results/run-3.md, "What the call-site chain measured").
//
//   node scripts/identity-spike/scoring/run-3-depth.ts
import { join } from 'node:path';
import { CORPUS, RUN_3_APPS, type CorpusApp } from '../corpus/manifest.ts';
import { commitDirectory } from '../corpus/runtime.ts';
import { readCaptureFrom } from './captures.ts';

export type ChainDifference = 'identical' | 'qualified only' | 'same length, different names' | 'longer' | 'shorter';

/** One element's call-site chain against its `attribute` chain, both from the same build. */
export function classify(attribute: string, callSite: string): ChainDifference {
  const a = attribute === '' ? [] : attribute.split('>');
  const c = callSite === '' ? [] : callSite.split('>');
  if (c.length > a.length) return 'longer';
  if (c.length < a.length) return 'shorter';
  const unqualified = c.map((name) => name.split(':').at(-1));
  if (unqualified.some((name, i) => name !== a[i])) return 'same length, different names';
  return c.some((name, i) => name !== a[i]) ? 'qualified only' : 'identical';
}

export function tally(app: CorpusApp): Map<ChainDifference, number> {
  const counts = new Map<ChainDifference, number>();
  for (const commit of app.forward) {
    const capture = readCaptureFrom(join(commitDirectory('captures', app, commit, 3), 'call-site'), app, commit, 'call-site');
    if (capture === null) throw new Error(`${app.id} ${commit.run}:${commit.index} has no call-site capture`);
    for (const screen of capture.load.screens.filter((s) => s.captured)) {
      for (const element of screen.elements) {
        const kind = classify(element.parts.attribute.chain ?? '', element.parts['call-site'].chain ?? '');
        counts.set(kind, (counts.get(kind) ?? 0) + 1);
      }
    }
  }
  return counts;
}

if (process.argv[1] === import.meta.filename) {
  for (const app of RUN_3_APPS.map((id) => CORPUS[id])) {
    const counts = tally(app);
    const total = [...counts.values()].reduce((a, b) => a + b, 0);
    console.log(`${app.id}: ${total} elements`);
    for (const [kind, n] of [...counts].sort((a, b) => b[1] - a[1])) console.log(`  ${kind}: ${n} (${((100 * n) / total).toFixed(1)}%)`);
  }
}

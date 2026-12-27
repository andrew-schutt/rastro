// packages/analysis/src/gestures.ts
// One gesture, one step (docs/DESIGN.md §8, loop and noise handling).
//
// An app that names its own events reports most gestures twice: the browser layer records the
// click, then the app says what it meant. In a flow graph that is two nodes per action, and every
// repeat of the action is a cycle between them.
import type { UxEvent } from 'rastro-core';

/**
 * How long after a click the app's own event still counts as the same gesture.
 *
 * A choice, not a standard. On the 46 pairs recorded from Forlorn Hope by 2026-12-26, every
 * event came within 6 ms of its click, and the nearest unrelated one came after 1,220 ms.
 */
export const SAME_GESTURE_MS = 50;

/**
 * Drop the app event that merely repeats the click before it. The click stays, because it says
 * which control was used ("Deploy to Road lane", not `unit.ordered`) and friction joins to it.
 *
 * Only the event that MOST OFTEN follows a given control is dropped. A control whose clicks
 * lead to different events is showing outcomes, and `checkout.failed` must not vanish into the
 * same button as `checkout.completed`: the rarer one keeps its own node.
 *
 * For the flow graph only. Everything stored, and every other view, keeps both events.
 */
export function foldGestures(events: UxEvent[]): UxEvent[] {
  const bySession = new Map<string, UxEvent[]>();
  for (const event of events) {
    const id = event.attributes['session.id'];
    const session = bySession.get(id);
    if (session === undefined) bySession.set(id, [event]);
    else session.push(event);
  }

  const echoes: { control: string; echo: UxEvent }[] = [];
  /** Control -> the events that followed its clicks, and how often each did. */
  const followers = new Map<string, Map<string, number>>();

  for (const session of bySession.values()) {
    const ordered = [...session].sort((a, b) => a.attributes['ux.seq'] - b.attributes['ux.seq']);
    ordered.forEach((echo, index) => {
      const click = ordered[index - 1];
      if (click?.eventName !== 'ux.click' || echo.eventName.startsWith('ux.')) return;

      // Number, not BigInt: a sender controls this string, and BigInt throws on a bad one. The
      // digits lost are far below a millisecond, and NaN fails the test, so nothing is folded.
      const gapMs = (Number(echo.timeUnixNano) - Number(click.timeUnixNano)) / 1e6;
      if (!(gapMs >= 0 && gapMs <= SAME_GESTURE_MS)) return;

      const control = click.attributes['ux.fingerprint'];
      const name = echo.attributes['ux.fingerprint'];
      echoes.push({ control, echo });
      const counts = followers.get(control) ?? new Map<string, number>();
      counts.set(name, (counts.get(name) ?? 0) + 1);
      followers.set(control, counts);
    });
  }

  const usual = new Map<string, string | undefined>();
  for (const [control, counts] of followers) {
    // Ties break by name, so the result never depends on the order events arrived in.
    const [first] = [...counts].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1));
    usual.set(control, first?.[0]);
  }

  const folded = new Set(
    echoes
      .filter(({ control, echo }) => usual.get(control) === echo.attributes['ux.fingerprint'])
      .map(({ echo }) => echo),
  );
  return events.filter((event) => !folded.has(event));
}

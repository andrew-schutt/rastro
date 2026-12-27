import { describe, expect, it } from 'vitest';
import type { UxEvent } from 'rastro-core';
import { makeEvent } from './fixtures.js';
import { detectFriction } from './friction.js';
import { SAME_GESTURE_MS, foldGestures } from './gestures.js';
import { sessionize } from './sessionize.js';

const START = 1_798_337_778_000;

/** `[what, ms]` pairs. A dotted lower-case name is the app's own event; the rest are clicks. */
const play = (sessionId: string, path: [string, number][]): UxEvent[] =>
  path.map(([what, ms], index) => ({
    ...makeEvent({
      sessionId,
      seq: index + 1,
      fingerprint: what,
      eventName: /^[a-z]+\.[a-z_]+$/.test(what) ? what : 'ux.click',
      activeMs: 100,
    }),
    timeUnixNano: `${START + ms}000000`,
  }));

const names = (events: UxEvent[]): string[] =>
  events.map((event) => event.attributes['ux.fingerprint']);

describe('foldGestures', () => {
  it('keeps the click and drops the event it caused', () => {
    const events = play('s', [['Deploy', 0], ['unit.ordered', 2], ['Deploy', 200], ['unit.ordered', 200]]);

    expect(names(foldGestures(events))).toEqual(['Deploy', 'Deploy']);
  });

  it('keeps an event that came later than the gesture', () => {
    const events = play('s', [['Resume', 0], ['level.won', SAME_GESTURE_MS + 1]]);

    expect(foldGestures(events)).toEqual(events);
  });

  it('drops only the first event after a click', () => {
    const events = play('s', [['Speed up', 0], ['speed.changed', 1], ['level.won', 2]]);

    expect(names(foldGestures(events))).toEqual(['Speed up', 'level.won']);
  });

  it('keeps the rarer outcome of a control visible', () => {
    const events = [
      ...play('a', [['Pay', 0], ['checkout.completed', 1]]),
      ...play('b', [['Pay', 0], ['checkout.completed', 1]]),
      ...play('c', [['Pay', 0], ['card.declined', 1]]),
    ];

    expect(names(foldGestures(events))).toEqual(['Pay', 'Pay', 'Pay', 'card.declined']);
  });

  it("never drops one of Rastro's own events", () => {
    const events = play('s', [['Save', 0], ['form', 1]]);
    const submit = events.map((event, index) =>
      index === 1 ? { ...event, eventName: 'ux.form_submit' } : event,
    );

    expect(foldGestures(submit)).toEqual(submit);
  });

  it('does not pair events across sessions', () => {
    const events = [...play('a', [['Deploy', 0]]), ...play('b', [['unit.ordered', 1]])];

    expect(foldGestures(events)).toEqual(events);
  });

  it('works newest first, which is how the store returns events', () => {
    const events = play('s', [['Deploy', 0], ['unit.ordered', 1], ['Start', 900]]).reverse();

    expect(names(foldGestures(events))).toEqual(['Start', 'Deploy']);
  });

  it('gives the same answer in any order when two outcomes tie', () => {
    const events = [
      ...play('a', [['Pay', 0], ['checkout.failed', 1]]),
      ...play('b', [['Pay', 0], ['checkout.completed', 1]]),
    ];

    expect(names(foldGestures(events))).toEqual(['Pay', 'checkout.failed', 'Pay']);
    expect(names(foldGestures([...events].reverse()))).toEqual(['Pay', 'checkout.failed', 'Pay']);
  });

  it('leaves an event with an unreadable time alone', () => {
    const [click, echo] = play('s', [['Deploy', 0], ['unit.ordered', 1]]);
    const events = [click, { ...echo, timeUnixNano: 'soon' }] as UxEvent[];

    expect(foldGestures(events)).toEqual(events);
  });

  it('does not change which rage clicks are found', () => {
    const events = play('s', [
      ['Deploy', 0], ['unit.ordered', 1], ['Deploy', 100], ['unit.ordered', 101],
      ['Deploy', 200], ['unit.ordered', 201], ['Start', 900], ['assault.started', 901],
    ]);
    const signals = detectFriction(sessionize(events));

    expect(signals).toHaveLength(1);
    expect(detectFriction(sessionize(foldGestures(events)))).toEqual(signals);
  });
});

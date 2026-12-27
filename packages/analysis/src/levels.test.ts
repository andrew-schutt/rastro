import { describe, expect, it } from 'vitest';
import type { AttributeValue, UxEvent } from 'rastro-core';
import { makeEvent } from './fixtures.js';
import { LAST_EVENTS, summarizeLevels, type LevelSummary } from './levels.js';

type Row = [eventName: string, attributes?: Record<string, AttributeValue>];

/** One session, one event a second, numbered from 1. */
function session(rows: Row[], sessionId = 's1'): UxEvent[] {
  return rows.map(([eventName, attributes = {}], index) => {
    const base = makeEvent({ eventName, sessionId, seq: index + 1, fingerprint: `id:${eventName}` });
    return { ...base, attributes: { ...base.attributes, ...attributes } };
  });
}

const A = { level: 'The Approach' };
const B = { level: 'Two Roads' };
const board = (x: number, y: number, width = 900, height = 600): Row => [
  'ux.click',
  { 'ux.fingerprint': 'unknown|canvas', 'ux.canvas.x': x, 'ux.canvas.y': y, 'ux.canvas.width': width, 'ux.canvas.height': height },
];

function only(events: UxEvent[]): LevelSummary {
  const { levels } = summarizeLevels(events);
  expect(levels).toHaveLength(1);
  return levels[0]!;
}

describe('summarizeLevels', () => {
  it('counts a win, and times it from the start', () => {
    const level = only(session([['level.started', A], ['assault.started', A], ['level.won', A], ['level.left', { ...A, stage: 'won' }]]));
    expect(level).toMatchObject({ level: 'The Approach', sessions: 1, attempts: 1, won: 1, quit: 0, unfinished: 0, medianTimeToWinMs: 2000 });
    expect(level.stopped).toEqual([]);
  });

  it('counts a loss, then the restart from it as a second attempt', () => {
    const level = only(session([['level.started', A], ['level.lost', A], ['level.restarted', { ...A, stage: 'lost' }], ['level.won', A]]));
    expect(level).toMatchObject({ attempts: 2, lost: 1, won: 1, restarted: 0, medianTimeToWinMs: 1000 });
  });

  it('counts restarting mid-level as its own ending, not a quit', () => {
    const level = only(session([['level.started', A], ['level.restarted', { ...A, stage: 'planning' }], ['level.left', { ...A, stage: 'assault' }]]));
    expect(level).toMatchObject({ attempts: 2, restarted: 1, quit: 1 });
  });

  it('keeps a quit apart from a session that just stops', () => {
    const level = only([
      ...session([['level.started', A], ['level.left', { ...A, stage: 'assault' }]], 'quit'),
      ...session([['level.started', A], ['unit.ordered', A]], 'closed'),
    ]);
    expect(level).toMatchObject({ sessions: 2, attempts: 2, quit: 1, unfinished: 1 });
    expect(level.stopped.map(({ sessionId, outcome, stage }) => [sessionId, outcome, stage])).toEqual([
      ['quit', 'quit', 'assault'],
      ['closed', 'unfinished', undefined],
    ]);
  });

  it('says what the player was doing before they quit, ending with the exit', () => {
    const orders = Array.from({ length: LAST_EVENTS }, (): Row => ['unit.ordered', { ...A, unit: 'Ram', accepted: true }]);
    const level = only(session([['level.started', A], ...orders, ['ux.click', { 'ux.fingerprint': 'unknown|button|"Back to levels"' }], ['level.left', { ...A, stage: 'planning' }]]));
    const last = level.stopped[0]!.lastEvents;
    expect(last).toHaveLength(LAST_EVENTS);
    expect(last[0]).toEqual({ seq: 4, eventName: 'unit.ordered', label: 'unit.ordered', props: { unit: 'Ram', accepted: true } });
    expect(last.at(-2)).toMatchObject({ eventName: 'ux.click', label: 'Back to levels', props: {} });
    expect(last.at(-1)).toMatchObject({ eventName: 'level.left', props: { stage: 'planning' } });
  });

  it('puts board clicks on the level being played, with the shape of the board', () => {
    const { levels, unplacedBoardClicks } = summarizeLevels(
      session([board(0.1, 0.1), ['level.started', A], board(0.25, 0.5), ['level.won', A], ['level.started', B], board(0.5, 0.75, 400, 800)]),
    );
    expect(unplacedBoardClicks).toBe(1);
    expect(Object.fromEntries(levels.map((l) => [l.level, l.boardClicks]))).toEqual({
      'The Approach': [{ x: 0.25, y: 0.5, aspect: 1.5 }],
      'Two Roads': [{ x: 0.5, y: 0.75, aspect: 0.5 }],
    });
  });

  it('does not count a click on a button as a board click', () => {
    expect(only(session([['level.started', A], ['ux.click']])).boardClicks).toEqual([]);
  });

  it('starts an attempt from any event naming a level, but does not time it', () => {
    const level = only(session([['unit.ordered', A], ['level.won', A]]));
    expect(level).toMatchObject({ attempts: 1, won: 1 });
    expect(level).not.toHaveProperty('medianTimeToWinMs');
  });

  it('closes an attempt when events start naming another level', () => {
    const { levels } = summarizeLevels(session([['level.started', A], ['unit.ordered', B], ['level.won', B]]));
    expect(levels.map(({ level, won, unfinished }) => [level, won, unfinished])).toEqual([
      ['The Approach', 0, 1],
      ['Two Roads', 1, 0],
    ]);
  });

  it('ends an attempt at a reload, and keeps what came after out of it', () => {
    const page = (id: string, [name, attributes = {}]: Row): Row => [name, { ...attributes, 'ux.page_id': id }];
    const { levels, unplacedBoardClicks } = summarizeLevels(
      session([
        page('p1', ['level.started', A]),
        page('p1', ['unit.ordered', A]),
        page('p2', ['ux.click']),
        page('p2', board(0.5, 0.5)),
        page('p2', ['level.started', A]),
        page('p2', ['level.won', A]),
        page('p3', board(0.5, 0.5)),
      ]),
    );
    expect(levels).toHaveLength(1);
    expect(levels[0]).toMatchObject({ sessions: 1, attempts: 2, unfinished: 1, won: 1, boardClicks: [] });
    expect(levels[0]!.stopped[0]!.lastEvents.map(({ eventName }) => eventName)).toEqual(['level.started', 'unit.ordered']);
    expect(unplacedBoardClicks).toBe(2);
  });

  it('opens no attempt for what happens on a finished level', () => {
    expect(only(session([['level.started', A], ['level.won', A], ['game.speed_changed', A], ['level.left', { ...A, stage: 'won' }]]))).toMatchObject({ attempts: 1, won: 1 });
  });

  it('reads the outcome from the stage when the win itself was lost', () => {
    expect(only(session([['level.started', A], ['level.left', { ...A, stage: 'won' }]]))).toMatchObject({ won: 1, quit: 0 });
  });

  it('orders by ux.seq, whatever order events arrive in', () => {
    const events = session([['level.started', A], ['level.won', A], ['level.started', B], ['level.left', { ...B, stage: 'planning' }]]);
    expect(summarizeLevels([...events].reverse())).toEqual(summarizeLevels(events));
  });

  it('takes the middle of the winning times, and the mean of the two middles', () => {
    const win = (id: string, seconds: number): UxEvent[] =>
      session([['level.started', A], ...Array.from({ length: seconds - 1 }, (): Row => ['ux.click']), ['level.won', A]], id);
    expect(only([...win('a', 1), ...win('b', 9), ...win('c', 3)]).medianTimeToWinMs).toBe(3000);
    expect(only([...win('a', 2), ...win('b', 4)]).medianTimeToWinMs).toBe(3000);
  });

  it('lists the level players stop at most first', () => {
    const { levels } = summarizeLevels([
      ...session([['level.started', A], ['level.won', A], ['level.started', A], ['level.won', A]], 'x'),
      ...session([['level.started', B], ['level.left', { ...B, stage: 'assault' }]], 'y'),
    ]);
    expect(levels.map(({ level }) => level)).toEqual(['Two Roads', 'The Approach']);
  });

  it('has nothing to say about an app with no levels', () => {
    expect(summarizeLevels(session([['ux.click'], ['checkout.completed', { plan: 'pro' }]]))).toEqual({ levels: [], unplacedBoardClicks: 0 });
  });
});

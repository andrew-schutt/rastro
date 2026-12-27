// packages/analysis/src/levels.ts
// UxEvent[] → what happened on each level of a game (docs/ROADMAP.md phase 5).
//
// The app says where a level starts and ends; nothing here is mined. An app opts in by sending
// custom events under these names, each with the level's name as a `level` prop:
//
//   level.started     a level was opened
//   level.restarted   started again; `stage` says how far the player had got
//   level.won / level.lost
//   level.left        went back without going on; `stage` as above
//
// `stage` is the app's own word, except that `won` and `lost` mean the level was already over.
//
// This is the one funnel the plan allows (ROADMAP.md §5): levels are steps the game declares,
// not steps a person picks.
import type { AttributeValue, UxEvent } from 'rastro-core';
import { isReservedAttribute } from 'rastro-core';
import { labelFor } from './graph.js';

/**
 * How one attempt ended.
 *
 * `unfinished` is the page's last event arriving mid-attempt. That is a closed tab, a reload,
 * or someone still playing, and the events cannot tell those apart, so it is never folded
 * into `quit`, which the player did on purpose.
 */
export type AttemptOutcome = 'won' | 'lost' | 'quit' | 'restarted' | 'unfinished';

/** One of the last things done in an attempt, readable without the raw record. */
export interface AttemptEvent {
  seq: number;
  eventName: string;
  /** The control's label for a click; the event's own name for an app event. */
  label: string;
  /** The app's own props, without `level`, which the attempt already names. */
  props: Record<string, AttributeValue>;
}

export interface LevelAttempt {
  sessionId: string;
  level: string;
  outcome: AttemptOutcome;
  /** `ux.seq` of the attempt's first event, to find it on the session's timeline. */
  seq: number;
  /**
   * From the start to the last event of the attempt, by the player's own clock. Pauses and
   * time in another tab count. Absent when the start was not recorded.
   */
  durationMs?: number;
  /** How far the player had got, in the app's words, when they left or restarted. */
  stage?: string;
  /** The last few events, oldest first, ending with the one that ended the attempt. */
  lastEvents: AttemptEvent[];
}

/** A click on the canvas from a level's start until the player leaves it, its ending included. */
export interface BoardClick {
  /** 0–1 across and down the canvas (`ux.canvas.*`). */
  x: number;
  y: number;
  /** The canvas's width over its height. A position only compares with others of its shape. */
  aspect: number;
}

export interface LevelSummary {
  level: string;
  /** Sessions that attempted it. One player quitting five times is one session. */
  sessions: number;
  attempts: number;
  won: number;
  lost: number;
  quit: number;
  restarted: number;
  unfinished: number;
  /** Median `durationMs` of the winning attempts whose start was recorded. */
  medianTimeToWinMs?: number;
  boardClicks: BoardClick[];
  /** The attempts that ended `quit` or `unfinished`, in the order they came. */
  stopped: LevelAttempt[];
}

export interface LevelReport {
  /** Most stopped-at first (`quit` plus `unfinished`), then most attempted. */
  levels: LevelSummary[];
  /** Board clicks with no attempt under way to put them on. Counted, so they are not hidden. */
  unplacedBoardClicks: number;
}

/** How many of an attempt's last events are kept. Enough to read, not a replay. */
export const LAST_EVENTS = 6;

interface OpenAttempt {
  sessionId: string;
  level: string;
  events: UxEvent[];
  startKnown: boolean;
}

const propOf = (event: UxEvent, key: string): string | undefined => {
  const value = event.attributes[key];
  return typeof value === 'string' ? value : undefined;
};

const seqOf = (event: UxEvent): number => event.attributes['ux.seq'];

const isAppEvent = (event: UxEvent): boolean =>
  !event.eventName.startsWith('ux.') && !event.eventName.startsWith('session.');

function readable(event: UxEvent): AttemptEvent {
  const props = Object.fromEntries(
    Object.entries(event.attributes).filter(
      (entry): entry is [string, AttributeValue] =>
        entry[1] !== undefined && entry[0] !== 'level' && !isReservedAttribute(entry[0]),
    ),
  );
  return {
    seq: seqOf(event),
    eventName: event.eventName,
    label: isAppEvent(event) ? event.eventName : labelFor(event.attributes['ux.fingerprint']),
    props,
  };
}

function boardClickOf(event: UxEvent): BoardClick | undefined {
  const { attributes } = event;
  const x = attributes['ux.canvas.x'];
  const y = attributes['ux.canvas.y'];
  const width = attributes['ux.canvas.width'];
  const height = attributes['ux.canvas.height'];
  if (event.eventName !== 'ux.click') return undefined;
  if (typeof x !== 'number' || typeof y !== 'number') return undefined;
  if (typeof width !== 'number' || typeof height !== 'number' || !(width > 0 && height > 0)) return undefined;
  return { x, y, aspect: width / height };
}

/** Client clock to client clock within one page load: a duration, which is what it is for. */
function elapsedMs(from: UxEvent, to: UxEvent): number {
  return Number((BigInt(to.timeUnixNano) - BigInt(from.timeUnixNano)) / 1_000_000n);
}

function medianOf(values: number[]): number | undefined {
  const sorted = [...values].sort((a, b) => a - b);
  const upper = sorted[Math.floor(sorted.length / 2)];
  const lower = sorted[Math.floor((sorted.length - 1) / 2)];
  return upper === undefined || lower === undefined ? undefined : (upper + lower) / 2;
}

function bySession(events: UxEvent[]): Map<string, UxEvent[]> {
  const sessions = new Map<string, UxEvent[]>();
  for (const event of events) {
    const id = event.attributes['session.id'];
    const session = sessions.get(id);
    if (session === undefined) sessions.set(id, [event]);
    else session.push(event);
  }
  // `ux.seq` is the only authority for order; the timestamps are never used for it.
  for (const session of sessions.values()) session.sort((a, b) => seqOf(a) - seqOf(b));
  return sessions;
}

/** Walk one session, handing back each attempt as it ends and each board click as it lands. */
function walkSession(
  sessionId: string,
  events: UxEvent[],
  onAttempt: (attempt: LevelAttempt) => void,
  onBoardClick: (level: string | undefined, click: BoardClick) => void,
): void {
  let open: OpenAttempt | undefined;
  // The level just won or lost, until the player goes somewhere else. Its events are after the
  // end, so they must neither join the finished attempt nor open a new one.
  let finished: string | undefined;

  const begin = (level: string, event: UxEvent, startKnown: boolean): void => {
    open = { sessionId, level, events: [event], startKnown };
    finished = undefined;
  };

  const end = (outcome: AttemptOutcome, stage?: string): void => {
    const first = open?.events[0];
    const last = open?.events.at(-1);
    if (open === undefined || first === undefined || last === undefined) return;
    onAttempt({
      sessionId,
      level: open.level,
      outcome,
      seq: seqOf(first),
      ...(open.startKnown ? { durationMs: elapsedMs(first, last) } : {}),
      ...(stage === undefined ? {} : { stage }),
      lastEvents: open.events.slice(-LAST_EVENTS).map(readable),
    });
    open = undefined;
  };

  let page: string | undefined;
  for (const event of events) {
    // A session outlives a reload but the game in the page does not, so what comes after belongs
    // to no attempt from before. A game that restores its level is counted as a new attempt.
    const nextPage = propOf(event, 'ux.page_id');
    if (nextPage !== page) {
      end('unfinished');
      finished = undefined;
      page = nextPage;
    }

    const level = isAppEvent(event) ? propOf(event, 'level') : undefined;

    if (event.eventName === 'level.started' && level !== undefined) {
      end('unfinished'); // moved on with no word of how the last one ended
      begin(level, event, true);
      continue;
    }

    if (level !== undefined && open !== undefined && open.level !== level) end('unfinished');

    // The start was never seen: the page opened straight onto the level, or the batch was lost.
    if (level !== undefined && open === undefined && finished !== level) begin(level, event, false);
    else open?.events.push(event);

    const click = boardClickOf(event);
    if (click !== undefined) onBoardClick(open?.level ?? finished, click);

    const stage = propOf(event, 'stage');
    // A missed level.won or level.lost still shows in the stage the player left from.
    const over = stage === 'won' || stage === 'lost' ? stage : undefined;

    switch (event.eventName) {
      case 'level.won':
      case 'level.lost':
        end(event.eventName === 'level.won' ? 'won' : 'lost');
        finished = level;
        break;
      case 'level.left':
        end(over ?? 'quit', stage);
        finished = undefined;
        break;
      case 'level.restarted':
        end(over ?? 'restarted', stage);
        if (level !== undefined) begin(level, event, true);
        break;
    }
  }
  end('unfinished');
}

/** Per level: how attempts ended, how long wins took, where the board was clicked. */
export function summarizeLevels(events: UxEvent[]): LevelReport {
  interface Tally {
    attempts: LevelAttempt[];
    clicks: BoardClick[];
  }
  const tallies = new Map<string, Tally>();
  const tallyFor = (level: string): Tally => {
    let tally = tallies.get(level);
    if (tally === undefined) {
      tally = { attempts: [], clicks: [] };
      tallies.set(level, tally);
    }
    return tally;
  };
  let unplacedBoardClicks = 0;

  for (const [sessionId, session] of bySession(events)) {
    walkSession(
      sessionId,
      session,
      (attempt) => tallyFor(attempt.level).attempts.push(attempt),
      (level, click) => {
        if (level === undefined) unplacedBoardClicks += 1;
        else tallyFor(level).clicks.push(click);
      },
    );
  }

  const levels = [...tallies].map(([level, { attempts, clicks }]): LevelSummary => {
    const count = (outcome: AttemptOutcome): number =>
      attempts.filter((attempt) => attempt.outcome === outcome).length;
    const timeToWin = medianOf(
      attempts.flatMap(({ outcome, durationMs }) =>
        outcome === 'won' && durationMs !== undefined ? [durationMs] : [],
      ),
    );
    return {
      level,
      sessions: new Set(attempts.map((attempt) => attempt.sessionId)).size,
      attempts: attempts.length,
      won: count('won'),
      lost: count('lost'),
      quit: count('quit'),
      restarted: count('restarted'),
      unfinished: count('unfinished'),
      ...(timeToWin === undefined ? {} : { medianTimeToWinMs: timeToWin }),
      boardClicks: clicks,
      stopped: attempts.filter(({ outcome }) => outcome === 'quit' || outcome === 'unfinished'),
    };
  });

  levels.sort(
    (a, b) =>
      b.stopped.length - a.stopped.length ||
      b.attempts - a.attempts ||
      (a.level < b.level ? -1 : a.level > b.level ? 1 : 0),
  );
  return { levels, unplacedBoardClicks };
}

/**
 * @vitest-environment jsdom
 *
 * packages/browser/src/session.dom.test.ts
 * Which session an event belongs to, across reloads, idle time and copied tabs.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { UxEvent } from 'rastro-core';
import { buildEvent, startCapture } from './capture.js';
import { DEFAULT_SESSION_IDLE_MS, createSessionState, type SessionOptions } from './session.js';

const MINUTE = 60_000;
const state = (options?: SessionOptions) => createSessionState('game', undefined, options);

function pageEvent(type: 'pagehide' | 'pageshow', persisted = false): void {
  window.dispatchEvent(Object.assign(new Event(type), { persisted }));
}

/** Forget what this page holds in memory. What a new page would know is what is stored. */
const forgetPage = (): void => pageEvent('pageshow', true);
function reload(): void {
  pageEvent('pagehide');
  forgetPage();
}

beforeEach(() => {
  vi.useFakeTimers();
  sessionStorage.clear();
  localStorage.clear();
  forgetPage();
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('a reload', () => {
  it('continues the session, its order and its visitor, as another page', () => {
    const before = state();
    const first = before.next();
    expect(first.seq).toBe(1);
    reload();
    const after = state();
    expect(after.next()).toEqual({ ...first, seq: 2 });
    expect(after.pageId).not.toBe(before.pageId);
  });

  it('counts an event recorded during the teardown itself', () => {
    const before = state();
    before.next();
    pageEvent('pagehide');
    expect(before.next().seq).toBe(2);
    forgetPage();
    expect(state().next().seq).toBe(3);
  });

  it('starts a new session after the idle time, for the same visitor', () => {
    const first = state().next();
    reload();
    vi.advanceTimersByTime(DEFAULT_SESSION_IDLE_MS + 1);
    const after = state();
    expect(after.sessionId).not.toBe(first.sessionId); // known before the first event
    expect(after.next()).toMatchObject({ anonymousId: first.anonymousId, seq: 1, resumedAfterIdle: false });
  });
});

it('returns to the session as later pages left it, from the back/forward cache', () => {
  const cached = state();
  cached.next();
  reload();
  state().next();
  reload();
  expect(cached.next().seq).toBe(3);
});

it('does not continue a session whose page is still open: a duplicated tab', () => {
  const first = state().next();
  forgetPage(); // the copy has the storage, but the original never left
  expect(state().next().sessionId).not.toBe(first.sessionId);
});

it('is taken over by startCapture before any event, so a tab copied early is caught too', () => {
  const first = state().next();
  reload();
  startCapture({ state: state(), onEvent: () => {} })();
  forgetPage();
  expect(state().next().sessionId).not.toBe(first.sessionId);
});

describe('idle time on one page', () => {
  it('puts a form left overnight in the session it was abandoned in', () => {
    document.body.innerHTML = '<form><input id="email"></form><button id="go">Go</button>';
    const events: UxEvent[] = [];
    const stop = startCapture({ state: state(), onEvent: (event) => events.push(event) });
    document.getElementById('email')?.focus();
    document.getElementById('email')?.click();
    vi.advanceTimersByTime(8 * 60 * MINUTE);
    document.getElementById('go')?.click();
    stop();
    const [input, abandon, click] = events;
    expect(events.map(({ eventName }) => eventName)).toEqual(['ux.click', 'ux.form_abandon', 'ux.click']);
    expect(abandon?.attributes['session.id']).toBe(input?.attributes['session.id']);
    expect(click?.attributes['session.id']).not.toBe(input?.attributes['session.id']);
  });

  it('ends the session at the next event, not before the limit', () => {
    const session = state({ sessionIdleMs: 10 * MINUTE });
    const first = session.next();
    vi.advanceTimersByTime(10 * MINUTE);
    expect(session.next()).toMatchObject({ sessionId: first.sessionId, seq: 2, resumedAfterIdle: false });
    vi.advanceTimersByTime(10 * MINUTE + 1);
    const next = session.next();
    expect(next).toMatchObject({ seq: 1, resumedAfterIdle: true });
    expect(next.sessionId).not.toBe(first.sessionId);
    expect(session.sessionId).toBe(next.sessionId);
  });

  it('keeps a trailing event in the old session, without reviving it', () => {
    const session = state();
    const first = session.next();
    vi.advanceTimersByTime(31 * MINUTE);
    expect(session.next({ trailing: true })).toMatchObject({ sessionId: first.sessionId, seq: 2 });
    expect(session.next()).toMatchObject({ seq: 1, resumedAfterIdle: true });
  });

  it('gives the first event of the new session no dwell, since the gap was not in it', () => {
    const session = state();
    const event = () => buildEvent(session, { eventName: 'ux.click', fingerprint: 'x', activeMs: 500 });
    expect(event().attributes['ux.active_ms']).toBe(500);
    vi.advanceTimersByTime(31 * MINUTE);
    expect(event().attributes).not.toHaveProperty('ux.active_ms');
    expect(event().attributes['ux.active_ms']).toBe(500);
  });
});

describe('persist', () => {
  /** A tab closed for good: its sessionStorage goes, localStorage stays. */
  function newTab(): void {
    reload();
    sessionStorage.clear();
  }

  it('recognises a returning visitor by default', () => {
    const first = state().next();
    newTab();
    const second = state().next();
    expect(second.anonymousId).toBe(first.anonymousId);
    expect(second.sessionId).not.toBe(first.sessionId);
  });

  it('with `session`, survives a reload and leaves nothing behind', () => {
    const first = state({ persist: 'session' }).next();
    reload();
    expect(state({ persist: 'session' }).next()).toMatchObject({ sessionId: first.sessionId, seq: 2 });
    expect(localStorage).toHaveLength(0);
    newTab();
    expect(state({ persist: 'session' }).next().anonymousId).not.toBe(first.anonymousId);
  });

  it('with `none`, stores nothing', () => {
    const session = state({ persist: 'none' });
    session.next();
    expect(session.next().seq).toBe(2);
    reload();
    expect([sessionStorage.length, localStorage.length]).toEqual([0, 0]);
    expect(state({ persist: 'none' }).next().seq).toBe(1);
  });
});

describe('storage that cannot be trusted', () => {
  it('works without any', () => {
    vi.spyOn(window, 'sessionStorage', 'get').mockImplementation(() => {
      throw new DOMException('blocked', 'SecurityError');
    });
    vi.spyOn(window, 'localStorage', 'get').mockImplementation(() => {
      throw new DOMException('blocked', 'SecurityError');
    });
    const session = state();
    expect([session.next().seq, session.next().seq]).toEqual([1, 2]);
  });

  it('works when it is full', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError');
    });
    const session = state();
    expect([session.next().seq, session.next().seq]).toEqual([1, 2]);
  });

  it.each(['not json', '7', 'null', '{}', '{"id":"s","visitor":"v","seq":"9","at":0,"left":true}'])(
    'ignores %s',
    (junk) => {
      sessionStorage.setItem('rastro.game.session', junk);
      expect(state().next().seq).toBe(1);
    },
  );
});

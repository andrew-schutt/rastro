// packages/browser/src/session.ts
// Which session an event belongs to (docs/DESIGN.md §4.5). The rule, in full:
//
// - A session lives in one tab. A reload, or leaving the site and coming back in the same tab,
//   continues it, with `ux.seq` carrying on. A second tab is a second session.
// - It ends after `sessionIdleMs` (30 minutes) without an event. The next thing the visitor does
//   starts a new one, whether or not the page was reloaded in between.
//
// Two traps shape the code. Duplicating a tab copies its sessionStorage, so both tabs would
// continue one session and give out the same `ux.seq` twice. And a same-origin iframe shares its
// parent's. So a page takes over a stored session only if the page before it left it (`left`,
// written on `pagehide`), and otherwise starts its own.

/** What is kept in browser storage between page loads. */
export type Persist = 'visitor' | 'session' | 'none';

export interface SessionOptions {
  /**
   * - `visitor` (default): the session in sessionStorage, and `ux.anonymous_id` in localStorage,
   *   so a returning visitor is recognised until they clear site data.
   * - `session`: sessionStorage only. A reload continues the session, and nothing is kept once
   *   the tab is closed for good.
   * - `none`: nothing is stored. Every page load is a new visitor and a new session.
   *
   * Storing an identifier in someone's browser is often something to tell them, or ask them.
   * That is the app's to do; Rastro shows no notice.
   */
  persist?: Persist;
  /** How long without an event ends a session, in ms. */
  sessionIdleMs?: number;
}

/** The usual analytics default, and a judgment call: nothing here was measured. */
export const DEFAULT_SESSION_IDLE_MS = 30 * 60_000;

/** Where one event falls: its session, and its place in it. */
export interface SessionPosition {
  sessionId: string;
  anonymousId: string;
  /** Per-session monotonic counter. The authoritative ordering. */
  seq: number;
  /** This event started a new session because the last one went idle. */
  resumedAfterIdle: boolean;
}

/** Per-session state the event factory needs. One instance per `start()` call, or per adapter. */
export interface SessionState {
  app: string;
  serviceVersion?: string;
  /** `ux.page_id`: one page load. */
  pageId: string;
  /** The session as it stands. It changes when an idle session ends. */
  readonly sessionId: string;
  /**
   * Take the next place in the session, starting a new session if this one went idle.
   *
   * `trailing` is for an event that reports something already over, such as a form abandoned
   * hours ago: it belongs to the session it happened in, and is not activity.
   */
  next(options?: { trailing?: boolean }): SessionPosition;
}

interface StoredSession {
  id: string;
  visitor: string;
  seq: number;
  /** When the last event was, by the visitor's clock. */
  at: number;
  /** The page that wrote this is gone, so another may continue it. */
  left: boolean;
}

function storage(kind: 'localStorage' | 'sessionStorage'): Storage | undefined {
  try {
    return typeof window === 'undefined' ? undefined : window[kind];
  } catch {
    return undefined; // blocked site data throws on access, not on use
  }
}

function read(area: Storage | undefined, key: string): string | null {
  try {
    return area?.getItem(key) ?? null;
  } catch {
    return null;
  }
}

function write(area: Storage | undefined, key: string, value: string): void {
  try {
    area?.setItem(key, value);
  } catch {
    // Full or refused. The copy in memory carries on, so only a reload is affected.
  }
}

/** Anything can be in storage, so a record that is not exactly right is ignored. */
function readSession(key: string): StoredSession | undefined {
  try {
    const value = JSON.parse(read(storage('sessionStorage'), key) ?? 'null') as Partial<StoredSession> | null;
    if (value === null || typeof value.id !== 'string' || typeof value.visitor !== 'string') return undefined;
    if (!Number.isSafeInteger(value.seq) || !Number.isFinite(value.at) || value.left !== true) return undefined;
    return value as StoredSession;
  } catch {
    return undefined;
  }
}

function visitorId(key: string): string {
  const area = storage('localStorage');
  const known = read(area, key);
  if (known !== null && known !== '') return known;
  const id = crypto.randomUUID();
  write(area, key, id);
  return id;
}

// This page's stored sessions, by storage key. Shared rather than per state, because React
// rebuilds a provider's state in place, and the new one has to carry on from the old.
const onThisPage = new Map<string, StoredSession>();
let leaving = false;
let listening = false;

function save(key: string, session: StoredSession): void {
  write(storage('sessionStorage'), key, JSON.stringify({ ...session, left: leaving }));
}

function listen(): void {
  if (listening || typeof window === 'undefined') return;
  listening = true;
  window.addEventListener('pagehide', () => {
    leaving = true; // stays set, so an event recorded later in the teardown keeps `left` true
    for (const [key, session] of onThisPage) save(key, session);
  });
  window.addEventListener('pageshow', (event) => {
    leaving = false;
    // Back from the back/forward cache: later pages may have carried the session on.
    if (event.persisted) onThisPage.clear();
  });
}

/** The session for one `start()` call, or one adapter instance. Touches nothing until used. */
export function createSessionState(
  app: string,
  serviceVersion?: string,
  { persist = 'visitor', sessionIdleMs = DEFAULT_SESSION_IDLE_MS }: SessionOptions = {},
): SessionState {
  const key = `rastro.${app}.session`;
  let unstored: StoredSession | undefined; // the session when `persist` is `none`

  const isIdle = (session: StoredSession): boolean => Date.now() - session.at > sessionIdleMs;

  const keep = (session: StoredSession): StoredSession => {
    if (persist === 'none') {
      unstored = session;
    } else {
      onThisPage.set(key, session);
      save(key, session);
    }
    return session;
  };

  const begin = (visitor: string): StoredSession =>
    keep({ id: crypto.randomUUID(), visitor, seq: 0, at: Date.now(), left: false });

  const current = (): StoredSession => {
    if (persist === 'none') return unstored ?? begin(crypto.randomUUID());
    listen();
    const here = onThisPage.get(key);
    if (here !== undefined) return here;
    const stored = readSession(key);
    if (stored !== undefined && !isIdle(stored)) return keep(stored);
    return begin(persist === 'visitor' ? visitorId(`rastro.${app}.visitor`) : crypto.randomUUID());
  };

  return {
    app,
    ...(serviceVersion === undefined ? {} : { serviceVersion }),
    pageId: crypto.randomUUID(),
    get sessionId() {
      return current().id;
    },
    next: ({ trailing = false } = {}) => {
      let session = current();
      const resumedAfterIdle = !trailing && isIdle(session);
      if (resumedAfterIdle) session = begin(session.visitor);
      session = keep({ ...session, seq: session.seq + 1, at: trailing ? session.at : Date.now() });
      return { sessionId: session.id, anonymousId: session.visitor, seq: session.seq, resumedAfterIdle };
    },
  };
}

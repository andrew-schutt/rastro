// apps/dashboard/src/App.tsx
// Three views over the same collector: the aggregate flow graph (§19.4 step 5), what happened
// on each level of a game (ROADMAP.md phase 5), and the raw events table that step 1 started
// with. Selecting a session opens its timeline (§13.1).
//
// The events table survives the "swap the table for FlowGraph" instruction on purpose: it is
// how you find a session to inspect, and while fingerprinting is still v1 it is how you spot
// a false merge or split in the raw data — which §4.2.1 says is the whole point of a
// readable fingerprint.
import { useCallback, useEffect, useState, type ReactElement } from 'react';
import type { FlowGraph as FlowGraphData, Session, UxEvent } from 'rastro-core';
import type { FrictionByNode, LevelReport } from 'rastro-analysis';
import { fetchEvents, fetchGraph, fetchLevels, fetchSession } from './api.js';
import { FlowGraph } from './FlowGraph.js';
import { Levels } from './Levels.js';
import { SessionTimeline } from './SessionTimeline.js';

/** `?app=forlorn-hope` opens the dashboard on that app, so a link or bookmark can. */
const DEFAULT_APP = new URLSearchParams(location.search).get('app') ?? 'demo-app';
const POLL_MS = 2_000;

type View = 'flow' | 'levels' | 'events';
const VIEWS: Record<View, string> = { flow: 'Flow', levels: 'Levels', events: 'Events' };

export function App(): ReactElement {
  const [app, setApp] = useState(DEFAULT_APP);
  const [view, setView] = useState<View>('flow');
  const [events, setEvents] = useState<UxEvent[]>([]);
  const [graph, setGraph] = useState<FlowGraphData | null>(null);
  const [friction, setFriction] = useState<FrictionByNode[]>([]);
  const [levels, setLevels] = useState<LevelReport | null>(null);
  const [sessionCount, setSessionCount] = useState(0);
  const [eventCount, setEventCount] = useState(0);
  const [session, setSession] = useState<Session | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (): Promise<void> => {
    try {
      const [eventsResponse, graphResponse, levelsResponse] = await Promise.all([
        fetchEvents(app),
        fetchGraph(app),
        fetchLevels(app),
      ]);
      setEvents(eventsResponse.events);
      setGraph(graphResponse.graph);
      setFriction(graphResponse.friction);
      setLevels(levelsResponse);
      setSessionCount(graphResponse.sessions);
      setEventCount(graphResponse.events);
      setError(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    }
  }, [app]);

  useEffect(() => {
    // `load` is async, so every setState in it runs in a promise callback, not synchronously
    // in the effect body — which is the "subscribe to an external system" shape the rule's own
    // guidance blesses. The rule cannot see through the await.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
    // Poll rather than push: no websocket, no state to keep in sync, and a click in the demo
    // app shows up here within a couple of seconds without a reload.
    const timer = setInterval(() => void load(), POLL_MS);
    return () => clearInterval(timer);
  }, [load]);

  const openSession = async (sessionId: string): Promise<void> => {
    try {
      setSession((await fetchSession(app, sessionId)).session);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    }
  };

  return (
    <main>
      <header>
        <h1>Rastro</h1>
        <label>
          app{' '}
          <input value={app} onChange={(event) => setApp(event.target.value)} spellCheck={false} />
        </label>

        <nav className="views">
          {(Object.keys(VIEWS) as View[]).map((candidate) => (
            <button
              key={candidate}
              type="button"
              className={view === candidate ? 'view view--active' : 'view'}
              onClick={() => setView(candidate)}
            >
              {VIEWS[candidate]}
            </button>
          ))}
        </nav>

        <span className="count">
          {sessionCount} session{sessionCount === 1 ? '' : 's'} · {eventCount} event{eventCount === 1 ? '' : 's'}
        </span>
      </header>

      {error !== null && <p className="error">{error}</p>}

      {events.length === 0 && error === null && (
        <p className="note">
          No events yet. Start the collector, then run <code>examples/demo-app</code> and use it.
        </p>
      )}

      {view === 'flow' && graph !== null && <FlowGraph graph={graph} friction={friction} />}

      {view === 'levels' && levels !== null && (
        <Levels report={levels} onOpenSession={(sessionId) => void openSession(sessionId)} />
      )}

      {view === 'events' && events.length < eventCount && (
        <p className="note">
          Showing the newest {events.length} of {eventCount} events.
        </p>
      )}

      {view === 'events' && events.length > 0 && (
        <table>
          <thead>
            <tr>
              <th>seq</th>
              <th>event</th>
              <th>ux.fingerprint</th>
              <th>url.path</th>
              <th>method</th>
              <th>active_ms</th>
              <th>session.id</th>
            </tr>
          </thead>
          <tbody>
            {events.map((event) => {
              const attributes = event.attributes;
              const sessionId = attributes['session.id'];

              return (
                <tr key={attributes['ux.event_id']}>
                  <td>{attributes['ux.seq']}</td>
                  <td>{event.eventName}</td>
                  <td>
                    <code>{attributes['ux.fingerprint']}</code>
                  </td>
                  <td>{attributes['url.path']}</td>
                  <td>{attributes['ux.interaction.method'] ?? '—'}</td>
                  <td>{attributes['ux.active_ms'] ?? '—'}</td>
                  <td>
                    {/* §13.1: one session is the easiest real view, so make it one click away. */}
                    <button type="button" onClick={() => void openSession(sessionId)}>
                      {sessionId.slice(0, 8)}
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}

      {session !== null && <SessionTimeline session={session} />}
    </main>
  );
}

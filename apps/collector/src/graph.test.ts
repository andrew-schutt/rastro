import { describe, expect, it } from 'vitest';
import type { UxEvent } from 'rastro-core';
import { createMemoryEventStore } from './db.ts';
import { buildServer } from './server.ts';

/** One "Deploy" click and the game's own event for it, a millisecond later. */
function deploy(seq: number): UxEvent[] {
  const event = (offset: number, eventName: string, fingerprint: string): UxEvent => ({
    eventName,
    timeUnixNano: `${1_798_337_778_000 + seq * 200 + offset}000000`,
    severityNumber: 9,
    attributes: {
      'session.id': 's1',
      'url.path': '/',
      'ux.event_id': `e${seq}-${offset}`,
      'ux.seq': seq + offset,
      'ux.fingerprint': fingerprint,
      'ux.anonymous_id': 'a1',
      ...(eventName === 'ux.click' ? { 'ux.active_ms': 200 } : {}),
    },
    resource: { 'service.name': 'game' },
  });
  return [event(0, 'ux.click', 'Deploy'), event(1, 'unit.ordered', 'id:unit.ordered')];
}

describe('GET /projects/:app/graph', () => {
  it('counts a click and the event it caused as one step, and still finds the rage click', async () => {
    const store = createMemoryEventStore();
    await store.insert([1, 3, 5].flatMap(deploy));
    const app = buildServer({ store, logger: false });

    const response = await app.inject({ method: 'GET', url: '/projects/game/graph' });

    expect(response.json()).toMatchObject({
      sessions: 1,
      events: 6, // what is stored, not what is drawn
      graph: {
        nodes: [{ id: 'Deploy', hits: 3, starts: 1 }],
        edges: [{ from: 'Deploy', to: 'Deploy', count: 1 }],
      },
      friction: [{ fingerprint: 'Deploy', kinds: ['rage_click'], maxMagnitude: 3 }],
    });
    await app.close();
  });
});

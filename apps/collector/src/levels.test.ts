import { describe, expect, it } from 'vitest';
import { encodeOtlpLogs, type UxEvent } from 'rastro-core';
import { createMemoryEventStore } from './db.ts';
import { buildServer } from './server.ts';

function event(seq: number, eventName: string, attributes: Record<string, string | number> = {}): UxEvent {
  return {
    eventName,
    timeUnixNano: `${1_700_000_000 + seq}000000000`,
    severityNumber: 9,
    attributes: {
      'session.id': 's1',
      'url.path': '/',
      'ux.event_id': `e${seq}`,
      'ux.seq': seq,
      'ux.fingerprint': `id:${eventName}`,
      'ux.anonymous_id': 'a1',
      ...attributes,
    },
    resource: { 'service.name': 'game' },
  };
}

describe('GET /projects/:app/levels', () => {
  // Through the wire, because positions change type on it: exactly 0 or 1 arrives as an int.
  it('reports levels from events posted as OTLP', async () => {
    const app = buildServer({ store: createMemoryEventStore(), logger: false });
    const level = { level: 'Two Roads' };
    const events = [
      event(1, 'level.started', level),
      event(2, 'ux.click', { 'ux.canvas.x': 0, 'ux.canvas.y': 0.5, 'ux.canvas.width': 800, 'ux.canvas.height': 400 }),
      event(3, 'level.left', { ...level, stage: 'assault' }),
    ];
    await app.inject({ method: 'POST', url: '/v1/logs', payload: encodeOtlpLogs(events, { name: 'rastro-browser' }) });

    const response = await app.inject({ method: 'GET', url: '/projects/game/levels' });

    expect(response.json()).toMatchObject({
      app: 'game',
      unplacedBoardClicks: 0,
      levels: [{ level: 'Two Roads', attempts: 1, quit: 1, boardClicks: [{ x: 0, y: 0.5, aspect: 2 }] }],
    });
    await app.close();
  });

  it('answers an app with no levels with an empty report', async () => {
    const app = buildServer({ store: createMemoryEventStore(), logger: false });
    const response = await app.inject({ method: 'GET', url: '/projects/nothing/levels' });
    expect(response.json()).toEqual({ app: 'nothing', levels: [], unplacedBoardClicks: 0 });
    await app.close();
  });
});

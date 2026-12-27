import type { FastifyInstance } from 'fastify';
import type { UxEvent } from 'rastro-core';
import { encodeOtlpLogs } from 'rastro-core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createMemoryEventStore, createSqliteEventStore } from './db.ts';
import { limitsFromEnv, PER_VISITOR, TOTAL, visitor } from './limits.ts';
import { buildServer } from './server.ts';

const event = (id: string, app = 'game', padding = ''): UxEvent => ({
  eventName: 'level.started',
  timeUnixNano: '1',
  severityNumber: 9,
  attributes: {
    'session.id': 's1',
    'url.path': '/',
    'ux.event_id': id,
    'ux.seq': 1,
    'ux.fingerprint': 'id:x',
    'ux.anonymous_id': 'a1',
    ...(padding === '' ? {} : { padding }),
  },
  resource: { 'service.name': app },
});

describe('a collector with limits', () => {
  let app: FastifyInstance;
  let store: ReturnType<typeof createMemoryEventStore>;

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    store = createMemoryEventStore();
    app = buildServer({
      store,
      logger: false,
      limits: { app: 'game', origin: 'https://game.example', clientIpHeader: 'x-client' },
    });
  });
  afterEach(async () => {
    vi.useRealTimers();
    await app.close();
  });

  const send = (events: UxEvent[], headers: Record<string, string> = {}) =>
    app.inject({
      method: 'POST',
      url: '/v1/logs',
      headers: { origin: 'https://game.example', 'x-client': '1.1.1.1', ...headers },
      payload: encodeOtlpLogs(events, { name: 'test' }),
    });

  it('stores its own app and refuses any other, saying so', async () => {
    const response = await send([event('a'), event('b', 'other')]);
    expect(response.json()).toMatchObject({ partialSuccess: { rejectedLogRecords: '1' } });
    expect(await store.listByApp('game')).toHaveLength(1);
    expect(await store.listByApp('other')).toHaveLength(0);
  });

  it('takes events only from its own site', async () => {
    expect((await send([event('a')], { origin: 'https://evil.example' })).statusCode).toBe(403);
    const none = await app.inject({ method: 'POST', url: '/v1/logs', payload: {} });
    expect(none.statusCode).toBe(403);
    expect(await store.listByApp('game')).toHaveLength(0);
  });

  it('slows one visitor without slowing another, for a minute', async () => {
    for (let i = 0; i < PER_VISITOR; i++) expect((await send([])).statusCode).toBe(200);
    const refused = await send([event('a')]);
    expect(refused.statusCode).toBe(429);
    expect(refused.headers['retry-after']).toBeDefined();
    expect(refused.headers['access-control-allow-origin']).toBe('https://game.example');
    expect(await store.listByApp('game')).toHaveLength(0);
    expect((await send([], { 'x-client': '2.2.2.2' })).statusCode).toBe(200);
    vi.setSystemTime(Date.now() + 60_000);
    expect((await send([])).statusCode).toBe(200);
  });

  it('has a limit for everyone together, which refused requests do not use up', async () => {
    for (let i = 0; i < PER_VISITOR * 2; i++) await send([]);
    for (let i = PER_VISITOR; i < TOTAL; i++) {
      expect((await send([], { 'x-client': `v${i}` })).statusCode).toBe(200);
    }
    expect((await send([], { 'x-client': 'late' })).statusCode).toBe(429);
  });

  it('never slows reading', async () => {
    for (let i = 0; i <= TOTAL; i++) await send([]);
    expect((await app.inject({ method: 'GET', url: '/projects/game/events' })).statusCode).toBe(200);
  });

  it('refuses a batch far bigger than the SDK sends', async () => {
    expect((await send([event('a', 'game', 'x'.repeat(300_000))])).statusCode).toBe(413);
  });
});

describe('visitor', () => {
  it('counts an IPv6 household as one, and leaves IPv4 alone', () => {
    expect(visitor('1.2.3.4')).toBe('1.2.3.4');
    expect(visitor('::ffff:1.2.3.4')).toBe('1.2.3.4');
    expect(visitor('2001:db8:1:2:3:4:5:6')).toBe(visitor('2001:db8:1:2::9'));
    expect(visitor('2001:db8:1:2::9')).not.toBe(visitor('2001:db8:1:3::9'));
    expect(visitor('2001:db8::1')).toBe(visitor('2001:db8:0:0:9::'));
  });
});

describe('limitsFromEnv', () => {
  it('reads the settings, and is off without them', () => {
    expect(limitsFromEnv({})).toBeUndefined();
    expect(
      limitsFromEnv({ RASTRO_APP: 'game', RASTRO_ORIGIN: 'https://g', RASTRO_CLIENT_IP_HEADER: 'Fly-Client-IP' }),
    ).toEqual({ app: 'game', origin: 'https://g', clientIpHeader: 'fly-client-ip' });
  });
  it('refuses half a configuration', () => {
    expect(() => limitsFromEnv({ RASTRO_APP: 'game' })).toThrow(/RASTRO_ORIGIN/);
  });
});

describe('a store with a size limit', () => {
  const fill = (maxBytes?: number) => {
    const store = createSqliteEventStore({ filename: ':memory:', maxBytes });
    for (let i = 0; i < 100; i++) {
      void store.insert(Array.from({ length: 20 }, (_, n) => event(`${i}-${n}`, 'game', 'x'.repeat(500))));
    }
    return store.listByApp('game', 10_000) as UxEvent[];
  };

  it('drops the oldest events and keeps the newest', () => {
    const kept = fill(500_000);
    expect(kept.length).toBeGreaterThan(200);
    expect(kept.length).toBeLessThan(1000);
    expect(kept[0]?.attributes['ux.event_id']).toBe('99-19');
    expect(kept.at(-1)?.attributes['ux.event_id']).not.toBe('0-0');
  });
  it('keeps everything without one', () => {
    expect(fill()).toHaveLength(2000);
  });
  it('reads back only the newest events when a read would be too big', () => {
    const store = createSqliteEventStore({ filename: ':memory:', maxReadBytes: 10_000 });
    void store.insert(Array.from({ length: 50 }, (_, n) => event(`${n}`, 'game', 'x'.repeat(500))));
    for (const read of [store.listByApp('game'), store.listBySession('game', 's1')] as UxEvent[][]) {
      expect(read.length).toBeGreaterThan(5);
      expect(read.length).toBeLessThan(20);
      expect(read.map((e) => e.attributes['ux.event_id'])).toContain('49');
    }
  });
});

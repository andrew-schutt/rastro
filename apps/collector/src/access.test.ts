import { request } from 'node:http';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { accessFromEnv } from './access.ts';
import { createMemoryEventStore } from './db.ts';
import { buildServer } from './server.ts';

const access = { password: 'open: sesame', ingestKey: 'send-key' };
const basic = (password: string): { authorization: string } => ({
  authorization: `Basic ${Buffer.from(`anyone:${password}`).toString('base64')}`,
});

describe('a hosted collector', () => {
  let app: FastifyInstance;
  let directory: string;

  beforeEach(() => {
    directory = mkdtempSync(join(tmpdir(), 'rastro-dashboard-'));
    mkdirSync(join(directory, 'assets'));
    writeFileSync(join(directory, 'index.html'), '<title>Rastro</title>');
    writeFileSync(join(directory, 'assets', 'app.js'), 'let a;');
    app = buildServer({ store: createMemoryEventStore(), logger: false, access, dashboard: directory });
  });
  afterEach(async () => {
    await app.close();
    rmSync(directory, { recursive: true });
  });

  it.each([
    '/', '/assets/app.js', '/projects/game/events', '/projects/game/levels', '/projects/game/graph',
    '/projects/game/sessions/s1', '/v1/logs', '/v1/logs?key=send-key', '/health/', '/nowhere',
  ])('locks GET %s without the password', async (url) => {
    const response = await app.inject({ method: 'GET', url });
    expect(response.statusCode).toBe(401);
    expect(response.headers['www-authenticate']).toContain('Basic');
  });

  // A URL parser turns each of these into `/health` or `/v1/logs`; the router does not.
  it.each([
    ['GET', '/projects/game/sessions/..\\..\\..\\..\\health'],
    ['GET', '/projects/game/events/../../../health'],
    ['GET', '/projects/game/events;/../../../../health'],
    ['GET', '//projects/health'],
    ['POST', '/projects/game/sessions/..\\..\\..\\..\\v1\\logs?key=send-key'],
  ] as const)('locks %s %s, which only looks like an open path', async (method, url) => {
    // Straight to the hook's input: `inject` would tidy the path before the server saw it.
    const address = await app.listen({ port: 0, host: '127.0.0.1' });
    const status = await new Promise((resolve, reject) => {
      request({ host: '127.0.0.1', port: new URL(address).port, method, path: url }, (response) => {
        response.resume();
        resolve(response.statusCode);
      }).on('error', reject).end();
    });
    expect(status).toBe(401);
  });

  it('refuses a wrong password, the ingest key as a password, and a malformed header', async () => {
    for (const headers of [basic('nope'), basic(''), basic('send-key'), { authorization: 'Basic ??' }]) {
      expect((await app.inject({ method: 'GET', url: '/', headers })).statusCode).toBe(401);
    }
  });

  it('serves the dashboard and the API with the password', async () => {
    const headers = basic(access.password);
    const page = await app.inject({ method: 'GET', url: '/?app=game', headers });
    expect(page.body).toBe('<title>Rastro</title>');
    expect(page.headers['content-type']).toContain('text/html');
    const script = await app.inject({ method: 'GET', url: '/assets/app.js', headers });
    expect(script.headers['content-type']).toContain('text/javascript');
    expect((await app.inject({ method: 'GET', url: '/projects/game/events', headers })).statusCode).toBe(200);
  });

  it('takes events only with the ingest key, and lets the browser read the refusal', async () => {
    const send = (url: string) =>
      app.inject({ method: 'POST', url, headers: { origin: 'https://game.example' }, payload: { resourceLogs: [] } });
    expect((await send('/v1/logs?key=send-key')).statusCode).toBe(200);
    expect((await send('/v1/logs?key=wrong')).statusCode).toBe(401);
    const refused = await send('/v1/logs');
    expect(refused.statusCode).toBe(401);
    expect(refused.headers['access-control-allow-origin']).toBe('https://game.example');
  });

  it('answers preflights and health checks without credentials', async () => {
    expect((await app.inject({ method: 'OPTIONS', url: '/v1/logs' })).statusCode).toBe(204);
    expect((await app.inject({ method: 'GET', url: '/health' })).statusCode).toBe(200);
  });
});

describe('accessFromEnv', () => {
  it('is open only when nothing is set outside production', () => {
    expect(accessFromEnv({})).toBeUndefined();
    expect(accessFromEnv({ RASTRO_PASSWORD: 'p', RASTRO_INGEST_KEY: 'k' })).toEqual({ password: 'p', ingestKey: 'k' });
  });
  it('refuses half a configuration, or none in production', () => {
    for (const env of [{ RASTRO_PASSWORD: 'p' }, { RASTRO_INGEST_KEY: 'k' }, { NODE_ENV: 'production' }]) {
      expect(() => accessFromEnv(env)).toThrow('RASTRO_PASSWORD');
    }
  });
});

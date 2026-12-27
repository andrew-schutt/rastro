// apps/collector/src/server.ts
// The only backend process: OTLP ingest AND the graph/session API, so there is one thing to
// run (docs/DESIGN.md §19.1).
import { pathToFileURL } from 'node:url';
import Fastify, { type FastifyInstance, type FastifyServerOptions } from 'fastify';
import type { EventStore } from 'rastro-core';
import { accessFromEnv, registerAccess, type Access } from './access.ts';
import { registerDashboard } from './dashboard.ts';
import { bytesFromEnv, createSqliteEventStore } from './db.ts';
import { registerGraph } from './graph.ts';
import { registerIngest } from './ingest.ts';
import { registerLevels } from './levels.ts';
import { limitsFromEnv, registerLimits, type IngestLimits } from './limits.ts';
import { registerSession } from './session.ts';

export const DEFAULT_PORT = 4318; // the OTLP/HTTP default, and what the README points at

export interface BuildServerOptions {
  store: EventStore;
  logger?: boolean;
  /** Left out, the collector is open to anyone who can reach it: local development only. */
  access?: Access | undefined;
  /** What the public ingest key may be used for. Left out, there are no limits. */
  limits?: IngestLimits | undefined;
  /** A built dashboard to serve at `/`. In development Vite serves it instead. */
  dashboard?: string | undefined;
}

export function buildServer({
  store,
  logger = true,
  access,
  limits,
  dashboard,
}: BuildServerOptions): FastifyInstance {
  // The query string stays out of the log, because it carries the ingest key.
  const logging: FastifyServerOptions['logger'] = logger && {
    serializers: {
      req: (request) => ({ method: request.method, url: request.url.split('?')[0] ?? '' }),
    },
  };
  const app = Fastify({ logger: logging });

  // `navigator.sendBeacon` with a string body sends `text/plain`, and that is the only send
  // that survives page teardown (§4.4) — so the unload path arrives here, not as JSON.
  app.addContentTypeParser(
    'text/plain',
    { parseAs: 'string' },
    (_request, body: string | Buffer, done) => {
      try {
        done(null, JSON.parse(body.toString()));
      } catch (error) {
        done(error as Error, undefined);
      }
    },
  );

  // Dev CORS: the demo app and the dashboard are on other origins during local development.
  // Hand-rolled rather than pulling in @fastify/cors for four headers.
  // Any origin is allowed, because apps send from their own. It exposes nothing on a hosted
  // collector: reads need the password, and without `allow-credentials` a browser will not let
  // another site's page read a response that used it.
  app.addHook('onRequest', async (request, reply) => {
    reply.header('access-control-allow-origin', request.headers.origin ?? '*');
    reply.header('access-control-allow-headers', 'content-type');
    reply.header('access-control-allow-methods', 'GET,POST,OPTIONS');
  });
  if (access !== undefined) registerAccess(app, access);
  if (limits !== undefined) registerLimits(app, limits);
  app.options('/*', async (_request, reply) => reply.code(204).send());

  app.get('/health', () => ({ ok: true }));

  registerIngest(app, store, limits?.app);
  registerSession(app, store);
  registerGraph(app, store);
  registerLevels(app, store);
  if (dashboard !== undefined) registerDashboard(app, dashboard);

  return app;
}

export async function start(): Promise<void> {
  const filename = process.env['RASTRO_DB'] ?? 'rastro.sqlite';
  const port = Number(process.env['PORT'] ?? DEFAULT_PORT);
  const access = accessFromEnv(process.env); // before the store, so a refusal opens nothing
  const limits = limitsFromEnv(process.env);
  const store = createSqliteEventStore({
    filename,
    maxBytes: bytesFromEnv(process.env, 'RASTRO_MAX_MB'),
    maxReadBytes: bytesFromEnv(process.env, 'RASTRO_MAX_READ_MB'),
  });
  const app = buildServer({ store, access, limits, dashboard: process.env['RASTRO_DASHBOARD'] });

  const shutdown = async (): Promise<void> => {
    await app.close();
    await store.close();
  };
  process.once('SIGINT', () => void shutdown());
  process.once('SIGTERM', () => void shutdown());

  // Without a password, only this computer may connect: not everyone on the same network.
  await app.listen({ port, host: access === undefined ? '127.0.0.1' : '0.0.0.0' });
  app.log.info({ filename }, 'rastro collector ready');
}

// Only start when run directly, so tests can import buildServer without binding a port.
const entry = process.argv[1];
if (entry !== undefined && import.meta.url === pathToFileURL(entry).href) {
  await start();
}

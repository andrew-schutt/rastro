// apps/collector/src/access.ts
// Who may talk to a collector that is reachable from the internet (docs/NOTES.md, "Hosting").
import { createHash, timingSafeEqual } from 'node:crypto';
import type { FastifyInstance } from 'fastify';

export interface Access {
  /** Needed for everything that reads: the dashboard and the API. Sent as HTTP Basic auth. */
  password: string;
  /**
   * Needed to send events, as `?key=` on the endpoint. A browser app has to ship this key, so
   * it is not a secret: it keeps out stray traffic, and it cannot read anything.
   */
  ingestKey: string;
}

/** Hashed first so the comparison takes the same time whatever the lengths are. */
function same(given: string, expected: string): boolean {
  const digest = (text: string): Buffer => createHash('sha256').update(text).digest();
  return timingSafeEqual(digest(given), digest(expected));
}

/** The password in a Basic `authorization` header. The user name is ignored. */
function basicPassword(header: string | undefined): string | undefined {
  const encoded = /^Basic (.+)$/i.exec(header ?? '')?.[1];
  if (encoded === undefined) return undefined;
  const decoded = Buffer.from(encoded, 'base64').toString();
  const colon = decoded.indexOf(':');
  return colon === -1 ? undefined : decoded.slice(colon + 1);
}

/**
 * The password is the default for every request. The exceptions are routes, as the router
 * matched them, so a path it does not recognise is locked rather than open. Never parse
 * `request.url` here: a URL parser tidies `..` and `\` and the router does not, so a crafted
 * path can look open to one and reach a locked route in the other.
 */
export function registerAccess(app: FastifyInstance, access: Access): void {
  app.addHook('onRequest', async (request, reply) => {
    const route = request.routeOptions.url;

    if (request.method === 'OPTIONS') return; // a CORS preflight never carries credentials
    if (request.method === 'GET' && route === '/health') return;

    if (request.method === 'POST' && route === '/v1/logs') {
      const { key } = request.query as { key?: unknown };
      if (typeof key === 'string' && same(key, access.ingestKey)) return;
      return reply.code(401).send({ error: 'missing or wrong key' });
    }

    const password = basicPassword(request.headers.authorization);
    if (password !== undefined && same(password, access.password)) return;
    return reply
      .code(401)
      .header('www-authenticate', 'Basic realm="Rastro", charset="UTF-8"')
      .send({ error: 'password required' });
  });
}

/**
 * Access from the environment. Undefined means open, which is only for local development: half
 * a configuration, or none in production, stops the collector instead of exposing sessions.
 */
export function accessFromEnv(env: NodeJS.ProcessEnv): Access | undefined {
  const password = env['RASTRO_PASSWORD'] ?? '';
  const ingestKey = env['RASTRO_INGEST_KEY'] ?? '';
  if (password !== '' && ingestKey !== '') return { password, ingestKey };
  if (password === '' && ingestKey === '' && env['NODE_ENV'] !== 'production') return undefined;
  throw new Error('Set both RASTRO_PASSWORD and RASTRO_INGEST_KEY before hosting the collector.');
}

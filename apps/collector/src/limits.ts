// apps/collector/src/limits.ts
// What the public ingest key may be used for (docs/NOTES.md, "Hosting"). The key ships in the
// app, so anyone can send with it: these keep that from filling or drowning a hosted collector.
import type { FastifyInstance } from 'fastify';

export interface IngestLimits {
  /** The only `service.name` stored. */
  app: string;
  /** The only site events may come from. A script can forge this; another website cannot. */
  origin: string;
  /**
   * The header the host's proxy puts the visitor's address in, lower case. Only name one the
   * proxy always overwrites, or a sender can pick a new address for every request.
   */
  clientIpHeader?: string | undefined;
}

const WINDOW_MS = 60_000;
/** Requests a minute from one visitor. The SDK sends every 5 s, or sooner when 20 events wait. */
export const PER_VISITOR = 60;
/** Requests a minute from everyone, for a flood from many addresses. */
export const TOTAL = 300;

/** One key per visitor. An IPv6 user has a whole /64 to pick addresses from, so that is one. */
export function visitor(ip: string): string {
  const address = ip.replace(/^::ffff:(?=\d+\.)/i, '');
  if (!address.includes(':')) return address;
  const [head = '', tail] = address.split('::');
  const before = head === '' ? [] : head.split(':');
  const after = tail === undefined || tail === '' ? [] : tail.split(':');
  const zeros = Array<string>(Math.max(0, 8 - before.length - after.length)).fill('0');
  return [...before, ...zeros, ...after].slice(0, 4).join(':');
}

/** Addresses are held in memory for the current minute and never stored or logged. */
export function registerLimits(app: FastifyInstance, limits: IngestLimits): void {
  let windowStart = 0;
  let total = 0;
  const sent = new Map<string, number>();

  app.addHook('onRequest', async (request, reply) => {
    if (request.method !== 'POST' || request.routeOptions.url !== '/v1/logs') return;

    if (request.headers.origin !== limits.origin) {
      return reply.code(403).send({ error: 'events are not accepted from this site' });
    }

    const now = Date.now();
    if (now - windowStart >= WINDOW_MS) {
      windowStart = now;
      total = 0;
      sent.clear();
    }
    const header = limits.clientIpHeader && request.headers[limits.clientIpHeader];
    const who = visitor(typeof header === 'string' ? header : request.ip);
    const count = sent.get(who) ?? 0;
    // Checked before counting, so refusals use up nothing and the map stays under TOTAL.
    if (total >= TOTAL || count >= PER_VISITOR) {
      return reply
        .code(429)
        .header('retry-after', Math.ceil((windowStart + WINDOW_MS - now) / 1000))
        .send({ error: 'too many requests' });
    }
    total += 1;
    sent.set(who, count + 1);
  });
}

/** Undefined means no limits, for local development. */
export function limitsFromEnv(env: NodeJS.ProcessEnv): IngestLimits | undefined {
  const app = env['RASTRO_APP'] ?? '';
  const origin = env['RASTRO_ORIGIN'] ?? '';
  if (app === '' && origin === '') return undefined;
  if (app === '' || origin === '') throw new Error('Set both RASTRO_APP and RASTRO_ORIGIN.');
  return { app, origin, clientIpHeader: env['RASTRO_CLIENT_IP_HEADER']?.toLowerCase() };
}

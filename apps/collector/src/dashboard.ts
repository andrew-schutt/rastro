// apps/collector/src/dashboard.ts
// Serve the built dashboard, so a hosted Rastro is one process at one address.
import { readdirSync, readFileSync } from 'node:fs';
import { extname, join, sep } from 'node:path';
import type { FastifyInstance } from 'fastify';

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
};

/**
 * Files are read once and each gets its own route. No request path ever reaches the file
 * system, so there is no traversal to guard against.
 */
export function registerDashboard(app: FastifyInstance, directory: string): void {
  for (const entry of readdirSync(directory, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile()) continue;
    const file = join(entry.parentPath, entry.name);
    const path = file.slice(join(directory, sep).length).split(sep).join('/');
    const body = readFileSync(file);
    const type = TYPES[extname(file)] ?? 'application/octet-stream';
    app.get(path === 'index.html' ? '/' : `/${path}`, async (_request, reply) =>
      reply.type(type).send(body),
    );
  }
}

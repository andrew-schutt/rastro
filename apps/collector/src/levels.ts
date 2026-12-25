// apps/collector/src/levels.ts
// GET /projects/:app/levels — load events → analysis (docs/ROADMAP.md phase 5).
//
// Its own endpoint, unlike friction: levels are a table beside the graph, not annotations on
// it, and an app with no levels gets an empty report.
import type { FastifyInstance } from 'fastify';
import type { EventStore } from 'rastro-core';
import { summarizeLevels } from 'rastro-analysis';
import { MAX_EVENTS } from './graph.ts';

export function registerLevels(app: FastifyInstance, store: EventStore): void {
  app.get<{ Params: { app: string } }>('/projects/:app/levels', async (request, reply) => {
    const events = await store.listByApp(request.params.app, MAX_EVENTS);
    return reply.send({ app: request.params.app, ...summarizeLevels(events) });
  });
}

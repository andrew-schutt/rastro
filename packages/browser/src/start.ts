// packages/browser/src/start.ts
// The framework-free entry point. One call wires what an adapter would: a session, a transport
// and auto-capture.
//
//   const rastro = start({ app: 'my-app', exporter: otlpExporter({ endpoint: '/v1/logs' }) });
//   rastro.track('level.started', { level: 'gatehouse' });
//
// Adapters (rastro-react, rastro-elm) build on the same pieces: `createTelemetry` is the one
// `track()` every adapter hands out, so a custom event is built the same way everywhere.
import type { Exporter, Redactor, RouteAdapter } from 'rastro-core';
import { defaultRedactor } from 'rastro-core';
import {
  buildEvent,
  sanitizeProps,
  startCapture,
  type OptInAttributes,
  type TrackProps,
} from './capture.js';
import { createSessionState, type SessionOptions, type SessionState } from './session.js';
import { createTransport, type Transport } from './transport.js';

export interface Telemetry {
  /**
   * Emit a custom event.
   *
   * `name` MUST be static and dot-separated with no dynamic values in it — identifiers and
   * per-occurrence data go in `props`. Names SHOULD be namespaced to the app
   * (`checkout.completed`).
   *
   * String props are redacted and reserved-namespace keys are dropped (§4.9). Numeric props
   * pass through untouched — see `sanitizeProps` for why, and for what that does not cover.
   */
  track: (name: string, props?: TrackProps) => void;
  /** Force a flush. Useful right before a deliberate navigation. */
  flush: () => Promise<void>;
  /**
   * The current `session.id` — the handle for GET /projects/:app/sessions/:id (§13.1). Read it
   * when you need it rather than keeping a copy: an idle session ends and a new one takes over.
   */
  readonly sessionId: string;
}

/** The `track()`, `flush()` and session id for one session and transport. */
export function createTelemetry(state: SessionState, transport: Transport, redactor: Redactor): Telemetry {
  return {
    get sessionId() {
      return state.sessionId;
    },
    flush: () => transport.flush(),
    track: (name, props) => {
      // A custom event still carries the Required set — `ux.fingerprint` included. The event
      // name IS the identity for a tracked call, so it doubles as the fingerprint.
      transport.enqueue(
        buildEvent(state, { eventName: name, fingerprint: `id:${name}`, attributes: sanitizeProps(props, redactor) }, redactor),
      );
    },
  };
}

export interface StartOptions extends SessionOptions {
  /** `service.name` on the resource — the instrumented application. */
  app: string;
  /** Where events go (§19.6). Defaults are the caller's choice, never implicit. */
  exporter: Exporter;
  /** `service.version` — the deploy dimension behind "new behavior changes" (§13). */
  version?: string;
  /**
   * The §4.9 redaction policy (§19.5 seam). Defaults to email/number stripping plus
   * heuristic path tokenization. Pass `noopRedactor` only for a trusted internal app.
   */
  redactor?: Redactor;
  /** Route detection (§4.6 seam). Defaults to patching `history`. */
  routeAdapter?: RouteAdapter;
  /** Opt-In attributes from the conventions. All off by default, per their requirement level. */
  optIn?: OptInAttributes;
  /** Turn off the delegated root listeners and emit only via `track()`. */
  autoCapture?: boolean;
}

export interface Rastro extends Telemetry {
  /** Remove every listener, flush what is queued, and stop the transport. */
  stop: () => Promise<void>;
}

/**
 * Start Rastro on the current page. Call it once, in the browser (§4.8: it touches the DOM and
 * sets timers, so never on a server).
 */
export function start({
  app,
  exporter,
  version,
  redactor = defaultRedactor,
  routeAdapter,
  optIn,
  autoCapture = true,
  persist,
  sessionIdleMs,
}: StartOptions): Rastro {
  const state = createSessionState(app, version, {
    ...(persist === undefined ? {} : { persist }),
    ...(sessionIdleMs === undefined ? {} : { sessionIdleMs }),
  });
  const transport = createTransport({ exporter });
  transport.start();

  const stopCapture = autoCapture
    ? startCapture({
        state,
        redactor,
        onEvent: (event) => transport.enqueue(event),
        ...(routeAdapter === undefined ? {} : { routeAdapter }),
        ...(optIn === undefined ? {} : { optIn }),
      })
    : () => {};

  // Not a spread, which would read `sessionId` once and freeze it.
  return Object.assign(createTelemetry(state, transport, redactor), {
    stop: async () => {
      stopCapture();
      await transport.stop();
    },
  });
}

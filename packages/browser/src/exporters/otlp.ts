// packages/browser/src/exporters/otlp.ts
// The DEFAULT exporter (§19.6): post OTel records to any OTLP/HTTP endpoint — your own
// collector, a shared OTel Collector, or straight to a backend. No translation, because the
// events are already OTel records.
import type { Exporter, UxEvent } from 'rastro-core';
import { toOtlpLogs } from '../otlp.js';

export interface OtlpExporterOptions {
  /** e.g. `/v1/logs`, or `http://localhost:4318/v1/logs`. */
  endpoint: string;
  /** Extra headers (auth, project key). With any set, unloading uses `fetch`: beacons carry none. */
  headers?: Record<string, string>;
  /** The instrumentation scope on every record. An adapter passes its own name. */
  scope?: string;
}

export const otlpExporter = ({ endpoint, headers, scope }: OtlpExporterOptions): Exporter => {
  const send = async (batch: UxEvent[]): Promise<void> => {
    if (batch.length === 0) return;
    const body = JSON.stringify(toOtlpLogs(batch, scope));

    // §19.6 shows sendBeacon. We prefer fetch + keepalive for the normal path: beacons carry
    // no headers and report no status, so retry and auth are both impossible. The unload path
    // below uses one, where fetch is unreliable (§4.4).
    await fetch(endpoint, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...headers },
      body,
      keepalive: true,
    }).then((response) => {
      if (!response.ok) {
        throw new Error(`otlpExporter: ${endpoint} responded ${response.status}`);
      }
    });
  };

  return {
    export: send,
    exportOnUnload: (batch) => {
      const needsHeaders = headers !== undefined && Object.keys(headers).length > 0;
      if (!needsHeaders && sendBeaconOtlp(endpoint, batch, scope)) return;
      send(batch).catch((error: unknown) => console.warn('[rastro] unload export failed:', error));
    },
  };
};

/**
 * The unload-time path (§4.4): form-abandonment / exit / drop-off — the most valuable signals —
 * fire exactly as the page tears down. A beacon outlives the page, and as plain text it needs no
 * CORS preflight, which a JSON `fetch` to another origin does and may not get to finish.
 *
 * Note the Content-Type: a beacon with a string body sends `text/plain`, so the collector
 * must accept that too. It does; see apps/collector/src/server.ts.
 *
 * @returns false when the browser refused to queue the beacon (payload too large).
 */
export function sendBeaconOtlp(endpoint: string, batch: UxEvent[], scope?: string): boolean {
  if (batch.length === 0) return true;
  if (typeof navigator === 'undefined' || typeof navigator.sendBeacon !== 'function') return false;
  return navigator.sendBeacon(endpoint, JSON.stringify(toOtlpLogs(batch, scope)));
}

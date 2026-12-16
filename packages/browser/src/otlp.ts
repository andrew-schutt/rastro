// packages/browser/src/otlp.ts
// UxEvent[] → the OTLP/HTTP logs envelope, under the instrumentation scope that produced it.
//
// The codec itself lives in `rastro-core` (otlp.ts), shared with the collector's decoder so
// the two cannot drift. This file only names the scope: `rastro-browser` by default, or an
// adapter's own name (`rastro-react`), so a backend can tell which library emitted a record.
import type { OtlpLogsPayload, UxEvent } from 'rastro-core';
import { encodeOtlpLogs } from 'rastro-core';

export type { OtlpLogsPayload };

export const SCOPE_NAME = 'rastro-browser';

export function toOtlpLogs(batch: UxEvent[], scope: string = SCOPE_NAME): OtlpLogsPayload {
  return encodeOtlpLogs(batch, { name: scope });
}

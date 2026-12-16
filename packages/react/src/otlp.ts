// packages/react/src/otlp.ts
// rastro-react's OTLP pieces: rastro-browser's, with records sent under the `rastro-react`
// scope, as they always were, so a React app's wire output does not change with the split.
import type { Exporter, UxEvent } from 'rastro-core';
import {
  otlpExporter as browserOtlpExporter,
  sendBeaconOtlp as browserSendBeaconOtlp,
  toOtlpLogs as browserToOtlpLogs,
  type OtlpExporterOptions,
  type OtlpLogsPayload,
} from 'rastro-browser';

export type { OtlpExporterOptions, OtlpLogsPayload };

export const SCOPE_NAME = 'rastro-react';

export function toOtlpLogs(batch: UxEvent[], scope: string = SCOPE_NAME): OtlpLogsPayload {
  return browserToOtlpLogs(batch, scope);
}

export const otlpExporter = (options: OtlpExporterOptions): Exporter =>
  browserOtlpExporter({ scope: SCOPE_NAME, ...options });

export function sendBeaconOtlp(endpoint: string, batch: UxEvent[], scope: string = SCOPE_NAME): boolean {
  return browserSendBeaconOtlp(endpoint, batch, scope);
}

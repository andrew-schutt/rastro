// packages/react/src/index.ts — rastro-react, the React adapter for rastro-browser.
// Everything framework-free lives in rastro-browser and is re-exported here, so an app that
// installs only rastro-react keeps the same imports it always had.
export { RastroProvider } from './Provider.js';
export type { RastroProviderProps } from './Provider.js';

export { useTelemetry } from './useTelemetry.js';
export type { Telemetry, TrackProps } from './useTelemetry.js';

// Records go out under the `rastro-react` scope (otlp.ts).
export { otlpExporter, sendBeaconOtlp, SCOPE_NAME, toOtlpLogs } from './otlp.js';
export type { OtlpExporterOptions, OtlpLogsPayload } from './otlp.js';

export {
  buildEvent,
  cappedDwell,
  consoleExporter,
  createActiveClock,
  createFormTracker,
  createSessionState,
  createTransport,
  DEFAULT_FLUSH_INTERVAL_MS,
  DEFAULT_MAX_BATCH_SIZE,
  DEFAULT_SESSION_IDLE_MS,
  historyRouteAdapter,
  interactionMethodOf,
  MAX_DWELL_MS,
  multiExporter,
  sanitizeProps,
  startCapture,
} from 'rastro-browser';
export type {
  ActiveClock,
  ActiveClockOptions,
  BuildEventInput,
  CaptureOptions,
  ConsoleExporterOptions,
  FormOutcome,
  FormTracker,
  InteractionSource,
  OptInAttributes,
  Persist,
  SessionOptions,
  SessionPosition,
  SessionState,
  Transport,
  TransportOptions,
} from 'rastro-browser';

// Re-exported so an app that only installs rastro-react still gets the contract.
export type {
  ElementDescription,
  Exporter,
  Redactor,
  RouteAdapter,
  UxEvent,
} from 'rastro-core';
export { describeElement, fingerprint } from 'rastro-core';
export { defaultRedactor, noopRedactor } from 'rastro-core';

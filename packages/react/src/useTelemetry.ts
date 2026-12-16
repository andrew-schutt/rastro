// packages/react/src/useTelemetry.ts
// Optional enrichment where auto-capture isn't enough (README "Quick start"):
//   const { track } = useTelemetry();
//   track("profile.saved");
//
// The `track()` itself is rastro-browser's `createTelemetry`, shared with `start()` and every
// other adapter, so a custom event is built the same way whichever framework emits it.
import { useContext, useMemo } from 'react';
import { createTelemetry, type Telemetry, type TrackProps } from 'rastro-browser';
import { RastroContext } from './context.js';

export type { Telemetry, TrackProps };

export function useTelemetry(): Telemetry {
  const context = useContext(RastroContext);

  if (context === null) {
    throw new Error('useTelemetry: no <RastroProvider> above this component.');
  }

  const { state, transport, redactor } = context;
  return useMemo(() => createTelemetry(state, transport, redactor), [state, transport, redactor]);
}

// packages/elm/src/index.ts — rastro-elm: an Elm app's own events, sent through a port.
//
//   import { connectPort, otlpExporter, start } from 'rastro-elm';
//   const rastro = start({ app: 'my-game', exporter: otlpExporter({ endpoint: '/v1/logs' }) });
//   connectPort(app.ports.telemetry, rastro);
//
// Everything rastro-browser exports is re-exported, so an Elm app installs this package alone.
export { connectPort, readMessage } from './port.js';
export type { OutgoingPort } from './port.js';

export * from 'rastro-browser';

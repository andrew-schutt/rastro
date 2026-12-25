// packages/elm/src/port.ts
// An Elm app reports its own events through one outgoing port; this turns each message into a
// `track()` event. Elm side:
//
//   port telemetry : Json.Encode.Value -> Cmd msg
//   telemetry (Encode.object [ ( "name", Encode.string "level.won" ), ( "props", ... ) ])
//
// JavaScript side:
//
//   connectPort(app.ports.telemetry, rastro)
//
// The message is checked here, not trusted: a port carries whatever the Elm code encoded, and a
// malformed message should cost a console warning, never a thrown error inside Elm's runtime.
import type { Telemetry, TrackProps } from 'rastro-browser';

/** An Elm outgoing port, as `app.ports.<name>` hands it to JavaScript. */
export interface OutgoingPort {
  subscribe(callback: (value: unknown) => void): void;
  unsubscribe(callback: (value: unknown) => void): void;
}

/**
 * A static event name: lowercase dot-separated words, such as `level.won`. The conventions
 * forbid dynamic values in a name, and the cheapest of those to catch is a level name or an id
 * pasted into it, which brings capitals or spaces.
 */
const EVENT_NAME = /^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)*$/;

/** Say why a message was dropped. Returns undefined, so a reader can `return warn(...)`. */
function warn(reason: string, value: unknown): undefined {
  console.warn(`[rastro-elm] dropped a port message: ${reason}.`, value);
  return undefined;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Read one port message as `{ name, props? }`. Returns undefined, after a warning, for a message
 * that cannot be an event. A prop that is not a string, number or boolean is dropped on its own,
 * with a warning, and the rest of the event is kept.
 */
export function readMessage(value: unknown): { name: string; props: TrackProps } | undefined {
  if (!isRecord(value)) return warn('expected an object with a name', value);

  const { name, props } = value;
  if (typeof name !== 'string' || !EVENT_NAME.test(name)) {
    return warn('the name must be lowercase dot-separated words, such as "level.won"', value);
  }
  if (props !== undefined && !isRecord(props)) return warn('props must be an object', value);

  const kept: TrackProps = {};
  for (const [key, prop] of Object.entries(props ?? {})) {
    if (typeof prop === 'string' || typeof prop === 'number' || typeof prop === 'boolean') {
      kept[key] = prop;
    } else {
      console.warn(`[rastro-elm] dropped prop "${key}" of "${name}": only strings, numbers and booleans are sent.`);
    }
  }
  return { name, props: kept };
}

/**
 * Send every message on `port` to `telemetry.track()`. Returns a function that stops listening.
 *
 * `track()` redacts string props and rejects reserved attribute names, as for any custom event.
 * An error thrown while tracking is logged and swallowed: telemetry must never break the game.
 */
export function connectPort(port: OutgoingPort, telemetry: Pick<Telemetry, 'track'>): () => void {
  const onMessage = (value: unknown): void => {
    const event = readMessage(value);
    if (event === undefined) return;
    try {
      telemetry.track(event.name, event.props);
    } catch (error) {
      console.error('[rastro-elm] track() failed; the event is lost.', error);
    }
  };

  port.subscribe(onMessage);
  return () => port.unsubscribe(onMessage);
}

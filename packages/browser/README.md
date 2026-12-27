# rastro-browser

**Interaction capture and OpenTelemetry sending for any JavaScript frontend.**

The framework-free core of [Rastro](https://github.com/andrew-schutt/rastro). It captures
meaningful interactions (clicks, SPA route changes, form submits and abandonments) and sends them
as **OpenTelemetry** Events over OTLP. Framework adapters build on it:
[`rastro-react`](https://github.com/andrew-schutt/rastro/tree/main/packages/react) for React,
with an Elm adapter planned ([`ROADMAP.md`](https://github.com/andrew-schutt/rastro/blob/main/docs/ROADMAP.md)).

> ⚠️ **Pre-alpha, and not yet published.** APIs, wire shapes and the `ux.*` conventions will
> change.

## Use

```ts
import { otlpExporter, start } from "rastro-browser";

const rastro = start({
  app: "my-app",
  exporter: otlpExporter({ endpoint: "http://localhost:4318/v1/logs" }),
});

// Where auto-capture can't see what an action meant:
rastro.track("level.started", { level: "gatehouse" });
```

Call `start()` once, in the browser. `rastro.stop()` removes every listener and flushes what is
queued. No backend handy? Use `consoleExporter()` and watch records in the browser console.
`multiExporter([...])` fans out to several destinations at once.

String props on `track()` are redacted and reserved attribute namespaces are rejected, so a
stray `{ email }` cannot reach the wire. Numbers pass through untouched; see `sanitizeProps`.

## Sessions, and what is stored in the browser

A session lives in one tab. It continues across reloads and ends after 30 minutes without an event
(`sessionIdleMs`). `persist` says what is kept to make that work:

| `persist` | Stored | Effect |
|---|---|---|
| `"visitor"` (default) | the session in sessionStorage, a random visitor id in localStorage | returning visitors are recognised |
| `"session"` | sessionStorage only | reloads continue the session; nothing outlives the tab |
| `"none"` | nothing | every page load is a new visitor and session |

Rastro shows no notice and asks for no consent. If your visitors should be told or asked, do that
before calling `start()`. The keys are `rastro.<app>.session` and `rastro.<app>.visitor`.

## What it emits

`ux.click`, `ux.route_change`, `ux.form_submit`, `ux.form_abandon`, plus whatever you `track()`,
under the instrumentation scope `rastro-browser` (an adapter names its own). Each carries an
element fingerprint, a per-session sequence number, and visibility-adjusted dwell time.
Attribute names follow
[the `ux.*` semantic conventions](https://github.com/andrew-schutt/rastro/blob/main/docs/SEMANTIC-CONVENTIONS.md).

## Element identity, and its limit

A click's fingerprint is the element's role and accessible name, plus the component names a
build plugin stamped into the DOM, if one ran. Without a plugin, two buttons with the same role
and label on different screens share an identity. For React,
[`babel-plugin-rastro`](https://github.com/andrew-schutt/rastro/tree/main/packages/babel-plugin)
stamps component names. An app that reports its own events with `track()` needs no fingerprint
for them: the event name is the identity.

## Clicks on a canvas

A `<canvas>` is one element to the page, so clicks on it all share one fingerprint. Each one
also carries where it landed: `ux.canvas.x` and `ux.canvas.y`, from 0 at the top-left to 1 at
the bottom-right, and the canvas's size on the page as `ux.canvas.width` and
`ux.canvas.height`. Scaled positions from different window sizes line up, which is what a
heatmap of a game board or chart needs. A position says where, not what was drawn there: an app
that knows the point was a tile or a unit says so with `track()`. Only the click point is
recorded, never pointer movement or strokes.

# rastro-elm

**Send an Elm app's own events to [Rastro](https://github.com/andrew-schutt/rastro) through a port.**

The Elm adapter for
[`rastro-browser`](https://github.com/andrew-schutt/rastro/tree/main/packages/browser). The
browser layer already captures clicks, including where they land on a `<canvas>`. What it cannot
see is what a click *meant*: that a unit was deployed, or a level won. The Elm app knows, and
says so through one outgoing port.

> ⚠️ **Pre-alpha, and not yet published.** APIs, wire shapes and the `ux.*` conventions will
> change.

## Elm side

```elm
port module Telemetry exposing (send)

import Json.Encode as Encode

port telemetry : Encode.Value -> Cmd msg

send : String -> List ( String, Encode.Value ) -> Cmd msg
send name props =
    telemetry (Encode.object [ ( "name", Encode.string name ), ( "props", Encode.object props ) ])
```

## JavaScript side

```js
import { connectPort, otlpExporter, start } from "rastro-elm";

const app = Elm.Main.init({ node: document.getElementById("app") });
const rastro = start({
  app: "my-game",
  exporter: otlpExporter({ endpoint: "http://localhost:4318/v1/logs" }),
});
connectPort(app.ports.telemetry, rastro);
```

Everything `rastro-browser` exports is re-exported, so an Elm app installs this package alone.
Events go out under the instrumentation scope `rastro-browser`.

## The message

Each message on the port is `{ name, props }`:

- `name` is lowercase dot-separated words, such as `level.won`. It must be static: a level's
  name or an id goes in `props`, never in the name. A name with capitals or spaces is dropped
  with a warning, which catches the usual way a dynamic value gets in.
- `props` is optional, and its values are strings, numbers and booleans. Any other value is
  dropped with a warning and the rest of the event is kept. String values are redacted, as for
  every `track()` call.

A malformed message costs a console warning, never an error thrown into Elm's runtime, and an
exporter that throws is logged and ignored. Telemetry never breaks the app.

## License

[MIT](./LICENSE) © 2026 Andrew Schutt

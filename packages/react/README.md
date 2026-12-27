# rastro-react

**See the paths your users actually take — with zero instrumentation.**

The React SDK for [Rastro](https://github.com/andrew-schutt/rastro): drop one provider into
your app and it captures meaningful interactions — clicks, SPA route changes, form submits
and abandonments — and emits them as **OpenTelemetry** Events over OTLP.

It is the React adapter for
[`rastro-browser`](https://github.com/andrew-schutt/rastro/tree/main/packages/browser), which
does the capture and sending for any frontend. Everything `rastro-browser` exports is
re-exported here, so a React app installs this package alone.

> ⚠️ **Pre-alpha.** APIs, wire shapes, and the `ux.*` conventions will change. Read the
> limitation below before using this for anything you intend to trust.

## Install

```bash
pnpm add rastro-react
```

## Use

```tsx
import { RastroProvider, otlpExporter } from "rastro-react";

export default function App() {
  return (
    <RastroProvider
      app="my-app"
      exporter={otlpExporter({ endpoint: "http://localhost:4318/v1/logs" })}
    >
      <MyApplication />
    </RastroProvider>
  );
}
```

By default the provider keeps the session in sessionStorage and a random visitor id in
localStorage, so reloads and return visits are recognised. `persist="session"` or
`persist="none"` keeps less; see
[`rastro-browser`](https://github.com/andrew-schutt/rastro/tree/main/packages/browser#readme).

That's the whole integration. No backend handy? Swap in `consoleExporter()` and watch records
in the browser console — zero services required. `multiExporter([...])` fans out to several
destinations at once, so you can feed your own collector *and* an existing OTel one.

Optional enrichment where auto-capture isn't enough:

```tsx
import { useTelemetry } from "rastro-react";

const { track } = useTelemetry();
track("checkout.completed", { plan: "pro", seats: 3 });
```

String props are redacted and reserved attribute namespaces are rejected, so a stray
`{ email }` cannot reach the wire.

## ⚠️ The limitation to know about first

Element identity is the element's role and accessible name, plus the **React component
chain** when a build plugin has stamped it. Without the chain, two buttons with the same role
and label on different screens collapse into a single identity — quietly, with no error,
corrupting every count downstream.

**Install [`babel-plugin-rastro`](https://github.com/andrew-schutt/rastro/tree/main/packages/babel-plugin).**
It stamps component names into the DOM at build time, where a minifier cannot reach them.
Rastro reads nothing of React's internals at runtime, so without the plugin there is no chain
at all. That is a real constraint, not a caveat to skim; see the
[root README](https://github.com/andrew-schutt/rastro#readme) and
[§4.2.1 and §4.3 of the plan](https://github.com/andrew-schutt/rastro/blob/main/docs/DESIGN.md).

## What it emits

`ux.click`, `ux.route_change`, `ux.form_submit`, `ux.form_abandon`, plus whatever you
`track()`. Each carries a stable element fingerprint, a per-session monotonic sequence number,
and visibility-adjusted dwell time — so a backgrounded tab can't inflate "how long they
looked at it".

Attribute names follow
[the `ux.*` semantic conventions](https://github.com/andrew-schutt/rastro/blob/main/docs/SEMANTIC-CONVENTIONS.md).

## Swap points

Storage, exporter, fingerprint strategy, redaction, and route detection are all interfaces.
Take the SDK without the backend, point it at your own OTel collector, or replace the
redaction policy with your own — `RastroProvider` accepts `exporter`, `redactor`, and
`routeAdapter`.

## License

[MIT](./LICENSE) © 2026 Andrew Schutt

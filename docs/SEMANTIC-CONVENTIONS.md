# Rastro Semantic Conventions

**Version:** 0.7 · **Stability:** Development (expect breaking changes before 1.0)

This document defines how Rastro represents UX-behavioral telemetry on top of
OpenTelemetry. It is the contract any instrumentation — first-party SDK or otherwise —
should conform to, and it is the part OpenTelemetry deliberately leaves open: OTel
standardizes generic slots (`session.id`, `url.path`, `service.name`), but nothing for
*which element a user interacted with and what its stable identity is*. That gap is the
`ux.*` namespace defined here, and it is Rastro's core semantic contribution.

## Requirement levels

Following OpenTelemetry's own levels:

- **Required** — MUST be present on every conforming record.
- **Recommended** — SHOULD be present; analysis degrades gracefully without it.
- **Opt-In** — MAY be present; captured only when explicitly enabled.

## Signal model

- **Interactions are OTel Events**, i.e. `LogRecord`s that carry an `eventName`. A user
  interaction is a point-in-time occurrence, which is exactly what an Event is; OTel's
  own guidance names button clicks as the canonical example. Anything with a genuine
  duration and boundary MAY instead be a span — but individual interactions MUST NOT be
  modeled as spans.
- **Sessions use the standard OTel session convention.** All records in one session MUST
  share a `session.id`. Session continuation MAY be linked via `session.previous_id`.
  Lifecycle is signaled with the **standard** `session.start` / `session.end` event names
  (not `ux.`-prefixed).
- **Sessions MUST NOT be modeled as spans.** A session ends by the absence of activity
  (idle, tab close), which client code cannot reliably observe, so a session-span would
  never receive `span.end()`. Single-session inspection is reconstructed from the event
  stream (sort by `ux.seq`), not from a trace.
- **Flows are not spans either, because they are discovered, not declared.** Opening a span
  requires the emitter to know, at runtime, that a unit of work is starting. Rastro's
  premise is the opposite: flows are reconstructed from the event stream after the fact,
  including paths nobody thought to instrument. A span tree at capture time would encode the
  developer's model of the flow — the very thing the analysis exists to check. Flow
  boundaries are an *output* of analysis, so they cannot be an input to capture.

## Attribute naming

- Event names are static and dot-separated and MUST NOT contain dynamic values.
  Identifiers, labels, and per-occurrence data go in attributes.
- Attribute keys are lowercase and dot-namespaced under `ux.`.
- Standard OTel attributes MUST be reused where one exists; do not mint a `ux.*` alias
  for something OTel already defines.

---

## Standard attributes (reused from OpenTelemetry)

These are owned by OpenTelemetry and reused as-is. Listed so instrumenters do not
reinvent them.

| Attribute | Level | Type | Meaning |
|---|---|---|---|
| `session.id` | Required | string | Groups all events in one session. The unit of every flow. |
| `session.previous_id` | Opt-In | string | Links a continued session to its predecessor. |
| `url.path` | Required | string | Route of the page. MUST be tokenized (`/users/:id`) and PII-stripped. |
| `service.name` | Required | string (resource) | The instrumented application. |
| `service.version` | Recommended | string (resource) | Release/deploy identifier. The dimension used to attribute behavior changes to a deploy. |

## `ux.*` attributes (defined by Rastro)

| Attribute | Level | Type | Meaning |
|---|---|---|---|
| `ux.event_id` | Required | string | Client-generated UUID. Idempotency key; retried batches MUST reuse it so duplicates collapse. |
| `ux.seq` | Required | int | Per-session monotonic counter assigned at capture. The authoritative ordering — consumers MUST order by this, not by timestamp. |
| `ux.fingerprint` | Required | string | Stable element identity. The join key for every flow, funnel, and friction metric. See "Fingerprint format" below. |
| `ux.anonymous_id` | Required | string | Stable per-visitor/device identifier. MUST NOT be a login or any PII. |
| `ux.page_id` | Recommended | string | One page load: a random id, new each time a document loads. A session MAY span several, so a change of `ux.page_id` within a `session.id` is where the page was reloaded or left. |
| `ux.interaction.method` | Recommended | enum | How the interaction occurred: `mouse` \| `keyboard` \| `touch`. Powers accessibility/ergonomics signals. |
| `ux.active_ms` | Recommended | int | Visibility-adjusted dwell **before** this event, in ms: the time since the previous event in the session. MUST exclude time while `document.hidden` was true. Means the same on every event, form events included. Absent means unknown; consumers MUST NOT read absence as 0. |
| `ux.form.active_ms` | Recommended | int | On `ux.form_submit` and `ux.form_abandon` only: visibility-adjusted time from focus first entering the form to the outcome, in ms. MUST be omitted when focus was never observed entering the form. Overlaps the `ux.active_ms` of the events inside the form, so MUST NOT be summed with them. |
| `ux.from_path` | Opt-In | string | On `ux.route_change`, the previous `url.path` (tokenized). |
| `ux.component_chain` | Recommended | string[] | Component ancestry, outermost → innermost, as a build step stamped it into the DOM (for React, `babel-plugin-rastro`). Optional: an app with no such step has no chain. Emitted when it composed the fingerprint. |
| `ux.canvas.x` | Recommended | double | On a `ux.click` whose target is a `<canvas>`: where the pointer was, from 0 at the canvas's left edge to 1 at its right edge, as the canvas is shown on the page. MUST be omitted for a keyboard activation, which has no position. A value of exactly 0 or 1 may arrive as an int. |
| `ux.canvas.y` | Recommended | double | As `ux.canvas.x`, from 0 at the top edge to 1 at the bottom. |
| `ux.canvas.width` | Recommended | int | With `ux.canvas.x`: the canvas's width as shown on the page at the click, in CSS pixels after any CSS scaling. Not its drawing-buffer width. |
| `ux.canvas.height` | Recommended | int | With `ux.canvas.x`: the canvas's height as shown on the page at the click, as `ux.canvas.width`. |
| `ux.role` | Recommended | string | Element role/tag (`button`, `input:email`, `a`). A queryable slice of the fingerprint. |
| `ux.accessible_name` | Recommended | string | Element label. Emitted **only when it composed the fingerprint**. MUST be redacted before emit; MUST NOT contain raw user content. |

## Resource attributes (defined by Rastro)

| Attribute | Level | Type | Meaning |
|---|---|---|---|
| `ux.convention.version` | Recommended | string (resource) | Version of *this* spec the record conforms to (e.g. `"0.7"`). Lets the analysis layer handle mixed-version data across migrations. |

## Fingerprint format

`ux.fingerprint` is a human-readable composite (v1), stable across sessions and small
refactors, of the form:

```
<component chain>|<role>|"<accessible name>"
```

Example: `Settings>ProfileForm>SaveButton|button|"Save Profile"`.

Fields degrade gracefully: a missing component chain becomes `unknown`; a missing accessible
name drops the trailing segment. An explicit `data-telemetry-id` on the element (or an
ancestor) overrides derivation entirely and yields `id:<value>`.

Consumers MUST treat the fingerprint as an opaque string for joining; they SHOULD NOT
parse it for meaning (use `ux.role` / `ux.component_chain` for that).

### Fingerprint parts

`ux.component_chain`, `ux.role`, and `ux.accessible_name` are the
fingerprint's constituent parts, emitted alongside it so consumers can query them without
parsing the composite.

**Emitters MUST emit exactly the parts that composed the fingerprint, and nothing more.** A
part the fingerprint dropped — an accessible name omitted under the name-from-content rule, a
chain that degraded to `unknown` — MUST NOT be emitted separately. An element whose
fingerprint came from a `data-telemetry-id` override MUST emit no parts at all, since none
contributed.

This invariant is what makes the parts privacy-neutral: every value they carry is already on
the wire inside the Required `ux.fingerprint`, so emitting them adds queryability, not
exposure. It is also what keeps them trustworthy for identity resolution — a part that did not
contribute to an identity cannot explain why that identity changed.

They are Recommended rather than Required because no flow, funnel, or friction metric depends
on them; they exist for identity resolution and drift diagnosis (see
[`IDENTITY-RESOLUTION.md`](IDENTITY-RESOLUTION.md)), which degrades gracefully without them.

---

## Events

Every event, regardless of name, carries the **required set**:
`session.id`, `url.path`, `ux.event_id`, `ux.seq`, `ux.fingerprint`, `ux.anonymous_id`,
plus `service.name` on the resource. Additional attributes per event below.

| Event name | Emitted when | Notable attributes |
|---|---|---|
| `ux.click` | An element is activated by pointer or keyboard, or a `<canvas>` is clicked. | `ux.interaction.method`; `ux.canvas.*` on a canvas |
| `ux.route_change` | SPA navigation changes the route. | `ux.from_path` (opt-in) |
| `ux.form_submit` | A form is submitted. | `ux.form.active_ms` = time-to-complete |
| `ux.form_abandon` | Focus entered a form, then left without submitting. | `ux.form.active_ms` = time before leaving |
| `session.start` | A new session begins. | `session.previous_id` if a continuation. **Standard OTel event.** |
| `session.end` | A session ends (best-effort). | **Standard OTel event.** |
| *custom* | Developer calls `track(name, props?)`. | App-owned name; same static-naming rules; props become attributes. |

Custom event names SHOULD be namespaced to the application (e.g. `checkout.completed`)
and MUST follow the static-naming rule (no dynamic values in the name).

### Clicks on a canvas

A `<canvas>` is one element to the page, so every click on it shares one fingerprint. The
position is what tells those clicks apart: `ux.canvas.x` and `ux.canvas.y` are scaled to the
canvas so that clicks from different window sizes land on the same scale, and
`ux.canvas.width` and `ux.canvas.height` keep the size, so a consumer can tell a phone-sized
board from a desktop one. A position says where on the canvas, not what was drawn there; an
app that knows what a point means (a tile, a unit) reports that with a custom event.

Positions are measured against the canvas's bounding box, which includes any CSS border and
padding. A rotated or skewed canvas is not handled; scaling and translation are.

## Full example

One `ux.click` record (OTel logical shape; the OTLP wire envelope is produced by the
exporter):

```jsonc
{
  "timeUnixNano": "1730300000000000000",       // client time — reference only
  "observedTimeUnixNano": "1730300000120000000", // set at collector — authoritative order
  "eventName": "ux.click",
  "severityNumber": 9,                           // INFO
  "attributes": {
    "session.id": "5f2c…",
    "url.path": "/settings/:id",
    "ux.event_id": "9b1e…",
    "ux.seq": 42,
    "ux.fingerprint": "Settings>ProfileForm>SaveButton|button|\"Save Profile\"",
    "ux.anonymous_id": "a77c…",
    "ux.page_id": "c41d…",
    "ux.interaction.method": "mouse",
    "ux.active_ms": 4200
  },
  "resource": {
    "service.name": "my-app",
    "service.version": "4.2.1",
    "ux.convention.version": "0.7"
  }
}
```

## Privacy requirements

- `url.path` MUST be tokenized before emit — no ids, emails, or tokens in the path.
- `ux.accessible_name` MUST be run through redaction (emails, numbers, and other PII
  patterns replaced) and MUST NOT carry raw input values.
- The default capture level is **metadata, not content**: record *that* an input
  changed, never *what* was typed.
- On a canvas, only the point of a click is recorded. Pointer movement, drags and strokes
  are not, so a drawing or signature on a canvas never leaves the browser.

## Ordering and sessions

- `ux.seq` is monotonic within a `session.id` and is the sole authority for order.
  Timestamps are for display and latency only.
- A new `session.id` is assigned after inactivity or an explicit session reset. The
  exact idle threshold is an implementation choice and is out of scope for this spec.
- A page load does not by itself end a session. An emitter SHOULD continue the session, and its
  `ux.seq`, across a reload; `ux.page_id` marks the boundary. Two pages open at once MUST NOT
  give out `ux.seq` for the same `session.id`.
- An event noticed only after the idle threshold, such as a `ux.form_abandon` for a form left
  overnight, belongs to the session it happened in. The first event of a session begun that way
  has no known dwell, so `ux.active_ms` is omitted.

## Change history

**0.7** — adds `ux.page_id`, and says a session continues across a page load. Additive: the
Required set is unchanged and nothing that conformed to 0.6 stops conforming. Before 0.7 Rastro's
own emitter started a new session and a new `ux.anonymous_id` on every load, so counts of sessions
and visitors on either side of the boundary do not compare.

**0.6** — `ux.click` is now emitted for a click on a `<canvas>`, carrying `ux.canvas.x`,
`ux.canvas.y`, `ux.canvas.width` and `ux.canvas.height`. Before 0.6 a canvas was not an
interactive element, and clicks on one were not recorded at all. Additive: the Required set and
the fingerprint format are unchanged, and nothing that conformed to 0.5 stops conforming. It
changes what a conforming emitter sends, which is why the version moves.

**0.5** — the fingerprint loses the `@<source file>` qualifier that 0.3 added, and
`ux.source_file` leaves the parts. Rastro's identity spike ([`VALIDATION-PLAN.md`](VALIDATION-PLAN.md) §3.2, run
2) found the qualifier changed nothing measurable: the chain with and without it scored
identically on both corpus apps. It was dropped to narrow identity to one fingerprint. **Not
additive for stored data:** every fingerprint a build-annotated 0.3 or 0.4 emitter produced
changes, so records on either side of the boundary do not join on `ux.fingerprint`, and a
corpus spanning it must be treated as two. The Required set is unchanged.

**0.4** — on `ux.form_submit` and `ux.form_abandon`, `ux.active_ms` now means what it means on
every other event: the dwell since the previous event. Time-to-complete moves to the new
`ux.form.active_ms`. In 0.3 the form events carried time-to-complete in `ux.active_ms`, and
every consumer that sums or takes medians of it counted that time twice: once in the dwells of
the steps inside the form and again on the form event. **Not additive for stored data:** a 0.3
form event's `ux.active_ms` is a duration, not a gap. A consumer reading both versions should
treat it as unknown on 0.3 form events rather than as a gap. The Required set is unchanged.
This release also states outright that an absent `ux.active_ms` is unknown, not 0.

**0.3** — the fingerprint gains an optional `@<source file>` qualifier on its chain segment,
and `ux.source_file` joins the parts. **Not additive for stored data:** every fingerprint
produced by a build-annotated emitter changes, so 0.2 and 0.3 records do not join on
`ux.fingerprint` and a corpus spanning the boundary must be treated as two. The Required
*set* is unchanged — no attribute was added to or removed from it — but the format of a
Required attribute moved, which is the case `ux.convention.version` exists for.

**0.2** — `ux.component_chain`, `ux.role`, and `ux.accessible_name` move from Opt-In to
Recommended, under the parts invariant above. Additive for consumers: the Required set is
unchanged and nothing that conformed to 0.1 stops conforming. It does change what a
conforming emitter sends by default, which is why the version moves.

## Versioning and stability

- This spec is versioned independently of the SDK via `ux.convention.version`.
- At **Development** stability, attribute names and event names may change. Breaking
  changes bump the minor version until 1.0, after which removals/renames require a major.
- The **required set** is intended to be the most stable part; opt-in attributes are the
  most likely to evolve.

## Minimum for analysis

Rastro's analysis layer (`sessionize` → `buildGraph` → single-session timeline)
depends only on the **required set** for its structure: nodes, edges, counts, drop-off and
step order. Timing is the exception. Edge medians, the timeline's time axis and the rage-click
window all read `ux.active_ms`, which is Recommended. A minimal conforming emitter gets every
flow and timeline, with timing left absent, never filled in with zeros.

# 0195 — Wasm: labeled parameters

- **Status:** Accepted
- **Date:** 2026-12-18
- **Refs:** [ADR 0098](0098-optional-record-fields-and-labeled-props.md) §2,
  [ADR 0183](0183-wasm-parameter-patterns-are-switches.md),
  [ADR 0186](0186-wasm-unit-and-nullary-functions.md),
  [ADR 0194](0194-wasm-optional-record-fields.md)

## Context

ADR 0098 §2 makes a trailing group of labeled parameters
`(x: number, ~tone: string = "rose", ~size?: number)` one record parameter.
A label with a default or a `?` is an optional field. `f(~tone="amber")` is
`f({ tone: "amber" })`, and `f()` applies `{}`. The JS backend reads each
label from the record in the function's prologue.

The wasm backend reported the group as "unsupported parameter pattern".
With optional fields in wasm (ADR 0194), the group needs no new machinery.

## Decision

1. **`unpattern` lowers the group.** The labeled parameters become one
   parameter `$lab<start>`, after the positional ones. The body starts with
   one `let` per label, in source order, each bound to a temp
   `$lab<start>.x`. The temps all come first, so no label is in scope of a
   default:
   - `~x` and `~x?` read the field `$lab.x`. For `~x?` that is an `Option`.
   - `~x = d` is `switch $lab.x { | Some(v) => v | None => d }`. The default
     is in scope of the positional parameters, as in inference. It does not
     see a label, so `(~a, ~b = a)` reads an outer `a`. The JS backend
     matches: when a default names a label or a `let` in the arrow's block,
     the default binds first and the labels and body go in a nested block.
2. **A labeled call is an ordinary call.** `unpattern` drops the call's
   `Some("labeled")` origin, which only the formatter reads.
3. **`f()` fits unit to the record.** A nullary call passes unit
   (ADR 0186). Where the parameter is a record, `fitTo` drops the unit and
   makes the record with every field `None`. Inference only allows `f()`
   when every field is optional.

## Consequences

- The oracle case "labeled params with defaults" agrees, and a new case
  covers positional parameters, a required label, a default that reads a
  positional parameter, and a local labeled lambda.
- An export with a required labeled group takes one JS object for the
  group. A group with an optional label is a capability diagnostic at the
  export, as ADR 0194 says.

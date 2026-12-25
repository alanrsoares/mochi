# 0294 A complete call of an extern goes to the host

- **Status:** Accepted
- **Date:** 2026-12-25
- **Extends:** [ADR 0149](0149-saturated-direct-calls.md) and [ADR 0258](0258-a-saturated-helper-call-skips-curry.md)
- **Refs:** [ADR 0064](0064-curried-extern-hosts.md), [ADR 0267](0267-a-unit-parameter-ends-the-call-to-a-host.md), [ADR 0278](0278-an-extern-says-how-its-host-fails.md)

## Context

An extern with two parameters or more printed as `const far = _curry(2, $far)`, and each call
went through that wrapper. A call with all its arguments does not need it. ADR 0149 gave a direct
name to the functions of a module, and ADR 0258 to the prelude helpers, but externs had none.

A port of the steering code of a game showed the cost. It calls five small functions of
TypeScript modules for each pair of ships.

## Decision

In JavaScript, a call with all its arguments uses the host itself. For an import, its name was
already there:

```js
import { hypot as $far } from "./m";
const far = _curry(2, $far);
const r = $far(3, 4);
```

For another host, such as `send`, the function that `_curry` wraps gets the name `far$`. The rule also covers `x->far(4)` and
`4 |> far(3)`. A partial call, a call in groups such as `far(3)(4)`, and a use as a value keep
the curried name.

If the module does not export the extern and has no such use, the curried form is not there, and
the host has the name of the extern:

```js
import { hypot as far } from "./m";
const r = far(3, 4);
```

- The rule is the same for each kind of host: an import, `curried`, `global`, `send`, `set`,
  `new`, `get_index` and `set_index`, with or without `try` and `nullable`.
- `externTwin` in `decls.mochi` decides. It reads the arity from the text of the extern, so
  the text and the calls cannot disagree.
- An extern has only the curried form if a local name in the module is the same, as in ADR 0149. A method
  that takes `()` has only that form too, because its host takes fewer arguments than the call has.
- TypeScript output does not change. There the parameters of the function under the second name would need types.

## Consequences

- One steering call of the port takes 12% to 17% less time on Bun, and a tick of the game 6% to
  11% less. These are medians of three processes on an Apple M5.
- The output is shorter, and a module that only makes complete calls to its externs has no
  `_curry`. Of the 2,064 programs and samples in this repository, 19 have different output.
- Code that removes the imports from the output and gives the hosts by name must use `far` for an
  import that only has complete calls. In each other case the name is still `$far`. In this
  repository only tests do this.

## Rejected

- **`$far` in each module.** The name of an import is then always the same, but the output is
  harder to read.
- **The same rule in TypeScript output.** The time that it saves there has not been measured.

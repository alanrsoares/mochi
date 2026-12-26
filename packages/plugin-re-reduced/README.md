# `@mochi-lang/plugin-re-reduced`

Vendor plugin (not language core) that teaches the Mochi compiler about
[`@re-reduced/preact`](https://www.npmjs.com/package/@re-reduced/preact)
`defineContainer` factories (ADR 0010 Gap A / Wave 6). It is a self-hosted
`CompilerPlugin` with inference and declaration hooks.

**Status:** Wave 10–11 **thin adapter** following
[ADR 0012](../../docs/adr/0012-host-interop-end-state.md). Preference order:
typed `extern` when honest → core literal/union formers → thin sugar that
*assigns* those formers → heavy host types only in outbound `.d.mochi.ts`.
Wave 6’s AST→`ContainerDef<…>` bridge proved “no cast file.” The current
adapter infers the ordinary runtime record first, derives a Store sketch for
hooks, and reads that inferred type for outbound dts — no config-AST reverse
typechecker.

What it teaches today:

- **infer `defineContainer`:** structural HM `{ name: string, ...config }`,
  including nested state and action fields.
- **infer `useContainer` / `useSelect`:** Store sketch `{ actions, $state, $derived }`
  with signal `{ value: T }` fields and action labels — powers `store.` /
  `store.actions.` completion and `s.count.value` in selectors.
- **infer `createContainer`:** the same Store sketch without Preact, from
  `@mochi-lang/plugin-re-reduced/store` (ADR 0308). `store.getState()` gives the whole state.
- **the methods of a store:** `store.get("count")` has the type of that field, `store.select(…)`
  gives a signal, `store.onAction((name, payload) => …)` gives a function that stops it, and
  `store.destroy()` ends the store. In a `switch`, `name` is a union of the
  names of the actions. A payload has no known type there. The context of a reaction
  has `get` too.
- **the options of a store:** `init` has fields of the state, with their types.
- **infer `effects`:** `fx.onAction`, `fx.onChange`, `fx.onEnter` and `fx.onMount`
  are typed per call, and so are `Intent.query`, `Intent.timeout`,
  `Intent.storageSet` and `Intent.storageRemove`. `Intent.custom(value)` is an intent of the
  application, with one type of value in each container (ADR 0317).
- **infer `useSelectWith`:** `useSelect` with an equality, such as `shallow`.
- **dts:** `import("@re-reduced/preact").ContainerDef<S, R, …> & { name: string }`
  wraps that inferred shape at the outbound seam so TSX can import
  `counter.mochi` and call `useContainer(counter)` with **no hand cast bridge**.
  A container with `effects` declares `BuiltinIntent`, which has no
  `storageRemove`: a TSX host that lists its own interpreters must add that one.

## Intents of the application

```mochi
type Sound = Eat | Lose

let game = defineContainer("game", {
  state: { score: 0 },
  actions: on => { eat: on(s => { score: s.score + 1 }) },
  effects: fx => [fx.onAction("eat", (_, _) => [Intent.custom(Eat)])]
})

let store = createContainer(game, {
  init: { score: readStored("best", asNumber) |> Option.unwrapOr(0) },
  interpreters: interpretersWith(sound => play(sound))
})
```

`interpretersWith` has the default interpreters and yours. The checker refuses
`defaultInterpreters` for a container that emits `Intent.custom`.

## Tests

`createTestStore(game, {})` is a store that runs no intent. It keeps them in `store.intents`, and
`store.clearIntents()` forgets them. `bun test` takes the plugin from `mochi.plugins.ts`; see
`examples/snake/src/store.spec.mochi`.

## Register it

```ts
import type { CompilerPlugin } from "@mochi-lang/compiler/extensions";
import { reReducedPlugin } from "@mochi-lang/plugin-re-reduced";
import { styledCvaPlugin } from "@mochi-lang/plugin-styled-cva";

export const docsVendorPlugins: CompilerPlugin[] = [styledCvaPlugin, reReducedPlugin];
export const plugins = docsVendorPlugins;
export default plugins;
```

Authoring stays an opaque seam `extern` (ADR 0009):

```mochi
export extern defineContainer : a = "@re-reduced/preact" "defineContainer"
```

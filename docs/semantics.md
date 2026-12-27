# Mochi semantics

What a Mochi program computes, independent of the backend. The JS backend is
the reference. Each other backend must agree with it on every rule here, and a
differential test backs each rule.

This document grows one wasm slice at a time
([ADR 0165](adr/0165-wasm-general-purpose-on-bun-sliced-growth.md)). A rule
that is not here yet is whatever the JS backend does.

The differential oracle, `test/wasm-oracle.spec.ts`
([ADR 0192](adr/0192-wasm-differential-oracle.md)), backs the rules as a whole.
It runs the runtime cases of `test/conformance/` and the programs of
`test/examples.spec.ts` on both backends and compares the values they compute.
A case that wasm does not compile goes in its allowlist, with the diagnostic it
gets. The allowlist is empty now.

## Numbers

Backed by `test/wasm-emit.spec.ts` ("number and bool operators", "%") and
`packages/compiler/src/wasm/code.pbt.spec.ts`.

- `number` is an IEEE 754 binary64 double. Literals keep their exact value,
  and `-0` keeps its sign.
- `+ - * /` and unary `-` are the IEEE operations: `1 / 0` is `Infinity`,
  `0 / 0` is `NaN`.
- JS and wasm output does each operation as the program writes it, in that order, and
  computes none at build time ([ADR 0306](adr/0306-arithmetic-runs-as-it-is-written.md),
  `test/arithmetic.spec.mochi`).
- `a % b` is floored: exactly `((a % b) + b) % b`, where the inner `%` is the
  exact IEEE remainder (fmod) with the sign of the dividend. The result has
  the sign of `b`. `5 % 0` is `NaN`, and `5 % Infinity` is `NaN` because the
  formula adds `Infinity`.
- `+ - * /` and unary `-` on vectors are these operations on each field, and each
  operand runs once ([ADR 0281](adr/0281-operators-on-vectors.md)).
- In `{ ...q, xz: v }` on a vector, `q` and the values run once, in the order of the source
  ([ADR 0282](adr/0282-a-subset-of-mochi-gives-a-shader.md)).
- A call of a `mochi:gpu` function on numbers with vectors is one call for each field, and each
  argument runs once ([ADR 0283](adr/0283-the-compiler-supplies-mochi-gpu.md)).
- `<`, `<=`, `>`, `>=` are the IEEE comparisons: any comparison with `NaN` is
  `false`.
- `==` on numbers is `===`: `0 == -0` is `true`, and `NaN == NaN` is `false`.
  `!=` is its negation.
- The prelude's `pi` is JS `Math.PI`. A binding named `pi` shadows it.

## Booleans and evaluation order

Backed by `test/wasm-emit.spec.ts` ("number and bool operators", "&& and ||
skip the right operand") and [ADR 0161](adr/0161-short-circuit-and-operator-resolution.md).

- Operands evaluate left to right.
- `a && b` evaluates `b` only when `a` is `true`. `a || b` evaluates `b` only
  when `a` is `false`.
- A wasm export takes and returns a `bool` as the `i32` 0 or 1
  ([ADR 0162](adr/0162-wasmgc-stage-1-design.md) item 7). A `bool` inside a
  record, variant or array crosses as a JS boolean (see Exports).

## Variants and `switch`

Backed by `test/wasm-emit.spec.ts` ("variants and switch agree with the JS
backend") and `test/wasm-workerd.spec.ts`.

- A constructor applied to all its arguments makes a value of its variant.
  Arguments evaluate left to right. A nullary constructor is a value.
- A value's constructor and payload never change.
- `switch` evaluates its scrutinee once. It then tries the arms in source
  order. The first arm whose pattern matches and whose guard is `true` gives
  the result.
- A pattern binds its variables before its guard runs, so the guard can use
  them. A guard runs only when its pattern matches.
- A constructor pattern matches a value of that constructor whose payload
  matches the sub-patterns, left to right. `_` matches anything, a variable
  matches anything and binds it, and `p as x` matches what `p` matches and
  binds the whole value to `x`. This holds for any `p`, a tuple pattern too,
  and inside another pattern ("an as-name on a tuple pattern binds the whole
  value" in the oracle, [ADR 0200](adr/0200-js-backend-agrees-with-wasm.md)).
- An or-pattern `p | q` matches when any alternative matches.
- A number literal pattern matches with `===`: `0` matches `-0`, and no
  pattern matches `NaN`. `true` and `false` match only themselves.
- The exhaustiveness check rejects a `switch` that some value can fall
  through. A guarded arm never counts toward exhaustiveness.
- A call in an arm's tail position is a tail call. A `recur` in an arm
  continues the enclosing `loop`.
- A generic variant, `Option` and `Result` among them, behaves the same at
  every type it is used at ("generic variants agree with the JS backend",
  [ADR 0170](adr/0170-wasm-generic-variants.md)).

## Records

Backed by `test/wasm-emit.spec.ts` ("records agree with the JS backend").

- A record literal `{ a: e1, b: e2 }` evaluates its fields left to right, in
  source order, and makes a record with exactly those fields. Field order is
  not part of the value: `{ a: 1, b: 2 }` and `{ b: 2, a: 1 }` are the same
  record. `{ a }` is `{ a: a }`.
- `r.a` is the value of field `a`.
- `{ ...r, a: e }` evaluates `r`, then the fields left to right. The result has
  `r`'s fields, with each listed field replaced.
- A record's fields never change. A spread makes a new record.
- A record pattern `{ a: p, b }` matches when each listed field's value
  matches its sub-pattern, in source order. `{ b }` binds field `b` to `b`.
  Fields that the pattern does not list are not tested.
- An optional field `a?: T` reads as `Option<T>`: `Some(v)` when the record
  has it, `None` when it does not. A record without the field, or with it as
  a required `T`, may stand for one with it optional, where inference allows
  it (an annotation, or a call whose parameter has an optional field), and a
  constructor's payload and the operands of `==` and `compare` fit the same
  way. `==` and `compare` treat an absent field as `None` ("optional fields
  fit through closures, results, spreads and globals" in
  `test/wasm-oracle.spec.ts`, [ADR 0194](adr/0194-wasm-optional-record-fields.md)).
- `compare` on two records compares the fields in label order. An absent
  field is `None`, which orders before any `Some` ("compare reads an absent
  optional field as None" in `test/wasm-oracle.spec.ts`,
  [ADR 0199](adr/0199-wasm-emit-validity.md)).
- An optional field of type `unit` always reads as `None`, also when the
  record has it, because JS stores `()` as `undefined`
  ([ADR 0238](adr/0238-wasm-unit-collections-and-lifted-lambdas.md)).

## Tuples

Backed by `test/wasm-emit.spec.ts` ("tuples agree with the JS backend") and
[ADR 0182](adr/0182-wasm-tuples-are-records-of-positions.md).

- A tuple literal `(e1, e2)` evaluates its elements left to right. A tuple
  pattern `(p1, p2)` matches when each element matches its sub-pattern, left
  to right.
- Two tuples are `==` when their elements are `==`, position by position.
- A tuple's elements never change.

## Functions and closures

Backed by `test/wasm-emit.spec.ts` ("closures agree with the JS backend").

- A function of `n` parameters applied to `n` arguments runs its body. Applied
  to fewer, it is a function of the rest: `f(a, b)`, `f(a)(b)` and
  `let g = f(a) in g(b)` are the same. Applied to more, its result is applied
  to the rest. This holds when the result is a function that the body makes,
  and through a callee whose arity the call does not know ("over-application
  applies the result" in the oracle,
  [ADR 0200](adr/0200-js-backend-agrees-with-wasm.md)). The TypeScript
  backend applies the rest only when the call knows the callee's arity.
  An effect in the body before it returns a function can run before or
  after the extra arguments: do not depend on that order.
- A lambda captures the locals it uses by value, when it is evaluated. Since
  bindings never change, a capture always equals the local. This holds in a
  `loop` too: a lambda made in one iteration keeps that iteration's parameters,
  after `recur` binds new ones (`test/examples.spec.ts`, the oracle).
- Arguments evaluate left to right, after the callee.
- On wasm, a call in tail position does not grow the stack, also through a
  closure. On JS, a function's call to itself in tail position does not
  grow the stack, and other tail calls can: the engine may not eliminate
  them. Only `loop`/`recur`, and self tail calls that the rewrite takes,
  are stack-safe on every backend. A `switch` with a guarded arm keeps the
  recursive call ([ADR 0200](adr/0200-js-backend-agrees-with-wasm.md),
  [ADR 0202](adr/0202-js-self-tail-calls-are-loops.md)).
- A `loop`'s inits evaluate left to right, in the scope outside the loop. In
  `loop (n = n + 1, acc = n)`, both inits read the outer `n`.
- A generic function behaves the same at every type it is used at
  ("generic functions agree with the JS backend").
- A record parameter `({ a, b }) => …` binds the argument's fields `a` and
  `b`. A tuple parameter `((a, b)) => …` binds its elements. A trailing
  labeled group `(~a: T = d, ~b?: U)` is one record parameter: `a` is the
  field, or `d` when the call leaves it out; `b` is an `Option<U>`. `f()`
  leaves out every label ([ADR 0195](adr/0195-wasm-labeled-parameters.md)). `let (a, b) =
  e in body` is the same as `((a, b) => body)(e)` ("parameter patterns agree
  with the JS backend", [ADR 0183](adr/0183-wasm-parameter-patterns-are-switches.md)).
- Adjacent local lambdas may call each other (ADR 0067). A local lambda whose
  name is already in its run starts a new run, so each name in a run means
  one lambda ([ADR 0197](adr/0197-wasm-complete-tree-walks.md)).

## Arrays

Backed by `test/wasm-emit.spec.ts` ("arrays agree with the JS backend") and
[ADR 0169](adr/0169-wasm-arrays.md).

- An array literal `[e1, e2]` evaluates its elements left to right. A spread
  `...xs` adds every element of `xs` in its place. `a ++ b` is every element
  of `a`, then every element of `b`.
- An array never changes. Every helper returns a new array.
- An array pattern `[p1, p2]` matches an array of exactly that length whose
  elements match, in order. `[p1, ...rest]` matches an array of at least that
  length, and binds `rest` to the elements after the listed ones.
- `map`, `filter`, `reduce` and `flatMap` call their function once per
  element, first to last. `reduce(f, init, xs)` is `f(…f(init, x1)…, xn)`.
- `Array.mapIndexed(f, xs)` is `[f(x0, 0), f(x1, 1), …]`, called first to last
  ([ADR 0276](adr/0276-array-position-and-test-functions.md)).
- `Array.findIndex(p, xs)` is `Some` of the first index whose element passes `p`,
  or `None`. `Array.some(p, xs)` is `true` when an element passes, and
  `Array.every(p, xs)` when all pass, so on `[]` they are `false` and `true`.
  Each one calls `p` first to last, and does not call it after the element that
  decides the answer.
- `Array.range(lo, hi)` is `lo`, `lo + 1`, `lo + 1 + 1`, … while the value is
  below `hi`: the values of the lazy `range(lo, hi)`, in an array. It is
  empty when `hi <= lo` or a bound is `NaN`. Past 2^53, where `+ 1` cannot
  advance the value, it ends after that value
  ([ADR 0203](adr/0203-eager-array-range.md)).
- `Array.take(n, xs)` and `Array.drop(n, xs)` cut like JS `slice`: `n` is
  truncated toward zero, `NaN` is `0`, and a negative `n` counts from the end.
  `Array.tail([])` is `[]`.

Backed by `test/wasm-emit.spec.ts` ("Set, Option and Array.get agree with the
JS backend") and [ADR 0176](adr/0176-wasm-set-option-and-array-get.md).

- `Array.get(i, xs)` is `Some` of the element at integer index `i`, when
  `0 <= i < length(xs)`, and `None` otherwise. A fractional `i` gives `None`
  ([ADR 0200](adr/0200-js-backend-agrees-with-wasm.md)).
- `Array.sort` and `[...xs]` return a new array, also for an array of
  fewer than two elements.
- A set's members compare by SameValueZero: `NaN` is a member of a set that
  holds it, and `0` and `-0` are one member, stored as `0`. `Set.toArray` gives the members
  in the order they were first added. `Set.union(a, b)` is `a`'s members,
  then `b`'s new ones. `Set.intersect` and `Set.diff` keep `a`'s order.
- `Option.contains(x, o)` compares by `==`, so `NaN` is never contained.
- A `Set` member or a `Map` key may be any type that `==` compares. A number
  key is found by SameValueZero, and a record, tuple, variant or array key
  by `==` ([ADR 0196](adr/0196-wasm-map-set-keys-and-literals.md)).
  `Set.empty` and `Map.empty` are the empty set and map. A map literal
  `#{ k: v, ... }` is `Map.fromEntries([(k, v), ...])`: a repeated key keeps
  its first position and its last value on wasm
  and on JS ([ADR 0221](adr/0221-wasm-map-set-hash-index.md)).
- A lookup walks a hash index, then compares by the rules above (ADR 0221).
  A record or tuple key hashes its number, bool and string fields, a variant
  its tag, and an array its length; a nested field adds nothing (ADR 0222).
  A number or a string in a mixed union hashes as such; another value of a
  mixed union, and a host value that is neither, hashes to 0.
- On the newest version of a map or set, adding a new key or member and
  changing a key's value cost amortized O(1) plus an index path (ADR 0223,
  [ADR 0227](adr/0227-wasm-map-set-reroot.md)). The first read of an older
  version copies its entries once. Deleting copies the entries.
- A set literal `#{a, ...s, b}` is `Set.fromArray([a, ...s, b])`: its
  distinct members in the order they first appear. A spread adds the
  members of a set ("set literals keep distinct elements in order" in
  `test/wasm-oracle.spec.ts`, [ADR 0199](adr/0199-wasm-emit-validity.md)).
  Both backends find a record or array member by `==` there.

Backed by `test/wasm-emit.spec.ts` ("compare, Array.sort, sortBy and
contains agree with the JS backend") and
[ADR 0189](adr/0189-wasm-compare-sort-and-contains.md).

- `compare(a, b)` on two numbers or two strings is `-1`, `0` or `1`. Strings
  order by UTF-16 code units, so `"\u{1F600}"` is before `"\uFFFF"`.
  `compare` with `NaN` is `0`, and `0` and `-0` compare equal. `false` is
  before `true`.
- `compare` on two values of different kinds in a mixed union compares the kinds: a bool is before a number, a
  number is before a record or an array, and a string is last ([ADR 0328](adr/0328-compare-orders-the-kinds-of-values.md)).
- `compare` on records, tuples, variants and arrays is structural
  ([ADR 0193](adr/0193-wasm-structural-compare-and-sort.md)). A record
  compares its fields by label, in code-unit order. A tuple compares its
  positions in order. A variant compares its constructors' tags as strings,
  not their declaration order, so `Err(…)` is before `Ok(…)` and `None` is
  before `Some(…)`. Then it compares the payload: positional fields in order,
  then named fields by label. An array compares element by element, then by
  length, so `[1]` is before `[1, 0]`. Sets and
  maps compare by their members in order
  ([ADR 0238](adr/0238-wasm-unit-collections-and-lifted-lambdas.md)). A
  value that holds a function or a `Dict` is a diagnostic. So is a `Map` with
  string keys in a program that also uses `Dict`, on wasm.
- `Array.sort` and `Array.sortBy` are stable, and order by `compare` of the
  elements or of their keys. Where a key is `NaN`, the order is not
  specified, as in JS.
- `Array.contains(x, xs)` and `Option.contains(x, o)` compare by `==`, so
  `NaN` is never contained. Records, tuples, variants, arrays, sets and maps
  compare structurally ([ADR 0201](adr/0201-wasm-set-map-struct-types.md)).
- `Array.dedupe(xs)` keeps each element that `==` finds equal to itself and
  to no earlier element, so it drops every `NaN`. `Array.dedupeBy(f, xs)`
  keeps each element whose key `==` finds equal to no kept key, so a `NaN`
  key is always kept. Records, tuples, variants, arrays, sets and maps
  compare structurally. A key that holds a function is a diagnostic.

Backed by `test/wasm-emit.spec.ts` ("Map agrees with the JS backend") and
[ADR 0185](adr/0185-wasm-map-as-array-of-entries.md).

- A map's keys compare by SameValueZero, as a set's members do: `NaN` is a
  key, and `0` and `-0` are one key, stored as `0`.
- `Map.keys` and `Map.values` give the entries in the order their keys were
  first set. `Map.set` on a key that is there changes its value and keeps its
  position. `Map.fromEntries(es)` is `Map.set` of each entry, first to last.
- `Map.get(k, m)` is `Some` of `k`'s value when `m` has `k`, and `None`
  otherwise. `Map.getOr(d, k, m)` is that value, or `d`.
- A map never changes. `Map.set` and `Map.delete` return a new map.
- A `Dict<v>` is a `Map<string, v>` (ADR 0211). `Dict.keys`, `values`,
  `entries` and `map` give the entries in JS own-key order: each key that is
  the decimal form of an integer from `0` to `2^32 - 2` first, in numeric
  order, then the other keys in the order they were first set.

## Lazy `List`

Backed by `test/wasm-emit.spec.ts` ("lazy List agrees with the JS backend")
and [ADR 0212](adr/0212-wasm-lazy-list-as-a-variant-of-thunks.md).

- A `List` computes nothing until a pull reaches it. An element of `@{...}`
  computes when a pull reaches it, and each read of a list computes its
  elements again, as a JS generator does.
- `take(n, l)` pulls one element past the `n`th before it stops, as the JS
  loop does. A count that is not a whole number, or is `NaN`, counts as the
  JS loop counts: `take(2.5, l)` gives 3 elements and `take(NaN, l)` all.
- A lazy switch tries its arms in order. `@{p, q, ...r}` pulls 2 elements
  and `@{p, q}` pulls 3, to know the list has only 2.
- Difference: on JS a switch's rest reads its source once. Past the elements
  the switch pulled, a second read of the rest gives nothing. On wasm each
  read of the rest gives all of it.
- `show` of a `List` is `"<List>"`. `==` and `compare` on a `List` are check
  errors on every backend. A `List` does not cross a wasm export.

## `let?` and `Result`

Backed by `test/wasm-emit.spec.ts` ("let? and Result agree with the JS
backend") and [ADR 0184](adr/0184-wasm-let-bind-and-result.md).

- `let? p = v in b` on an `Option` is `b` with `p` bound to the payload when
  `v` is `Some`, and `None` when `v` is `None`. On a `Result` it is `b` when
  `v` is `Ok`, and `v`'s `Err` when `v` is `Err`. `p` is a name, a tuple
  pattern or a record pattern. `v` is evaluated once, before `b`.
- `Result.map`, `mapErr`, `flatMap`, `unwrapOr`, `isOk` and `isErr` behave as
  in the JS backend. An `Err` that `map` or `flatMap` passes on is unchanged.

## `Task`

Backed by `test/wasm-oracle.spec.ts` ("Task combinators run through JSPI",
`examples/async`) and [ADR 0215](adr/0215-wasm-task-through-jspi.md).

- A `Task` runs nothing until `Task.run` or `Task.runWith` starts it. Each
  run starts it again, as on JS. `run` gives a JS `Promise` of the JS
  backend's `Result`.
- `let!`, `of`, `fail`, `map`, `mapErr`, `andThen`, `recover`, `fromResult`,
  `match`, `delay`, `all`, `race`, `traverse` and `fromPromise` behave as on JS. `all` settles
  `Err` on the first failure, keeps input order, and aborts the other
  children's signal. `race` settles on the first task to settle.
- An extern with `meta` or `lazy` is a diagnostic on wasm
  ([ADR 0278](adr/0278-an-extern-says-how-its-host-fails.md)).
- An extern that returns a `Task` gives the JS backend's thunk. The task
  calls it with the signal when it runs.
- Difference: on JS each step settles in a later microtask. On wasm the steps
  between two host promises run at once, on one wasm stack. The order of host
  effects can show it: across two concurrent tasks, and against the
  synchronous code around a `run`. On wasm a step can run a host effect before
  `run` returns; on JS the code after `run` runs first.
- A `Task` result crosses to JS and back at `run`, `all`, `race` and an extern
  await, so there its payload and error must convert as an export's value
  does. A result that crosses and holds a function, a `Set` or a `Map` is a
  diagnostic. A result between two steps of one task does not cross. A unit
  in a result that crosses to JS converts as `false`, where JS has
  `undefined`: a type variable that nothing fixes defaults to unit (ADR
  0188), so a diagnostic would reject `Task.of(1)`. A
  `Task` extern that is not called with all its arguments, directly or by a
  pipe, is a diagnostic.
- The host needs JSPI (`WebAssembly.Suspending` and `WebAssembly.promising`).
  Bun 1.5 and Node 26 have it. Without it, a `Task` that waits on the host
  throws when it runs.

## `Regex`

Backed by `test/wasm-emit.spec.ts` ("a Regex on wasm (ADR 0299)") and
[ADR 0279](adr/0279-regular-expressions-in-the-prelude.md).

- A `Regex` is a `RegExp` of the host on both backends, and each function of
  `Regex` runs the runtime's function on the host
  ([ADR 0299](adr/0299-a-wasm-regex-is-a-regexp-of-the-host.md)). So the results, `==`,
  `show` and a wrong pattern in `Regex.make` are the same.
- A program that uses `Regex` has no portable build.

## Unit and nullary functions

Backed by `test/wasm-emit.spec.ts` ("unit and nullary functions agree with
the JS backend") and [ADR 0186](adr/0186-wasm-unit-and-nullary-functions.md).

- `()` is a value. It equals only itself, so `() == ()` is `true`. It can be
  a record field, a payload such as `Ok(())` and a parameter.
- `() => b` is a function of one unit parameter, and `f()` passes it `()`.
  `(a) => () => b` takes `a`, then `()`, so `f(a)()` calls it.
- `()` crosses to JS as `undefined`, inside a value and as an export's result
  ([ADR 0238](adr/0238-wasm-unit-collections-and-lifted-lambdas.md)).
- JS can leave out a trailing unit
  argument, so it calls a nullary export such as `() => 42` with no
  arguments. JS must still pass each argument before a unit one: for
  `(n: number, u: unit) => n + 1`, it calls `f(2)`, not `f()`.

## Strings

Backed by `test/wasm-emit.spec.ts` ("strings agree with the JS backend") and
[ADR 0173](adr/0173-wasm-strings-and-host-imports.md).

- A string is a sequence of UTF-16 code units. It may hold a lone surrogate.
  A length or an index counts code units, not characters.
- `a == b` is true when both strings have the same code units in the same
  order. `!=` is its negation. A string pattern `"x"` matches by `==`.
- `a ++ b` is the code units of `a`, then the code units of `b`.
- An interpolation `"…${e}…"` evaluates its holes left to right and joins
  them with its literal text. Every hole is a string (ADR 0023).
- `Str.length(s)` is the number of code units.
- `Str.codeAt(i, s)` is `Some` of the code unit at integer index `i`, when
  `0 <= i < Str.length(s)`, and `None` otherwise. A fractional `i` and `NaN`
  give `None` ([ADR 0200](adr/0200-js-backend-agrees-with-wasm.md)).
- `Str.slice(a, b, s)` cuts like JS `slice`: `a` and `b` are truncated toward
  zero, `NaN` is `0`, and a negative index counts from the end. When `b` is
  not after `a`, the result is `""`.
- `Str.fromCode(n)` is the one code unit `n` truncated toward zero, modulo
  `2^16`. `NaN` and the infinities give code unit `0`.

Backed by `test/wasm-emit.spec.ts` ("show and Str agree with the JS backend")
and [ADR 0175](adr/0175-wasm-show-str-and-externs-as-imports.md).

- `show(x)` of a number is JS `String(x)`, of a string JS `JSON.stringify(x)`,
  and of a bool `"true"` or `"false"`.
- `show(())` is `"undefined"`. `show` of an array, a tuple, a variant, a
  `Set`, a `Map` or a record prints as the JS `show` of the value's JS form
  would. A show function per struct type builds the text in wasm (ADR 0226).
- A record prints its fields in the order it was built, so two equal records
  can print differently. A spread keeps the order of its base
  ([ADR 0239](adr/0239-wasm-show-records-in-build-order.md)).
- On wasm, `show` is a diagnostic on a function (JS prints its source), a
  `Dict`, a `Map` with string keys in a program that also uses `Dict`, and a
  record with an optional field, with more than 13 fields, or with two or more
  fields of which one is named `_tag` or a number.
- `Str.get(i, s)` is `Some` of the one code unit at integer index `i`, when
  `0 <= i < Str.length(s)`, and `None` otherwise. A fractional `i` gives
  `None`.
- `Str.split(sep, s)` is JS `split`: an empty `sep` gives each code unit, and
  an empty `s` with a non-empty `sep` gives `[""]`. `Str.join(sep, xs)` is JS
  `join`.
- `Str.contains`, `Str.startsWith` and `Str.endsWith` compare code units.
  `Str.replace(f, r, s)` replaces every match, as JS `replaceAll`, but puts `r` in as it is:
  `$&` in `r` is two characters (ADR 0279).
- `Str.chars(s)` splits at code points: a high surrogate and the low
  surrogate after it stay together.
- `Str.toNumber(s)` is `None` when JS `Number(s)` is `NaN`, and `Some` of it
  otherwise. `Str.toUpper`, `Str.toLower` and `Str.trim` are the JS methods.
- `capitalize(s)` upper-cases the first code unit of `s` with JS
  `toUpperCase`, so `capitalize("ßa")` is `"SSa"`, and keeps the rest
  ([ADR 0192](adr/0192-wasm-differential-oracle.md)).

## Modules

Backed by `test/wasm-emit.spec.ts` ("modules and imports link into one
module") and [ADR 0177](adr/0177-wasm-modules-link-into-one-module.md),
[ADR 0181](adr/0181-wasm-constructors-link-per-module.md).

- A name refers to the binding in its own module, or to the binding its
  import names. Two modules may each have a private binding of the same
  name; each module sees its own.
- `Alias.x`, through `import * as Alias`, is the exported `x` of that
  module. `Alias.C` is the constructor `C`, in expressions and patterns.
- Two modules may each declare a constructor or a record type of the same
  name. Two modules may not declare a variant type of the same name, also when
  one of them is an `extern type`; wasm rejects the program. `mochi:gpu` has the
  `extern type` `Shader`.
- A module that two modules import is one module: its functions and types
  exist once.
- A program's exports are the exports of its entry module.
- A name that a module does not bind is the prelude's. A binding of the
  same name in another module, the entry too, does not change it. The
  backend's own helpers use the prelude's names in the same way
  ([ADR 0198](adr/0198-wasm-prelude-name-hygiene.md)).

## Top-level values

Backed by `test/wasm-emit.spec.ts` ("top-level values agree with the JS
backend") and [ADR 0178](adr/0178-wasm-top-level-values-are-globals.md).

- A top-level value is evaluated once, when the program loads, before any
  export is called.
- Values are evaluated in source order. A module's values are evaluated
  before those of the modules that import it.
- A value may not read itself or a later value while it is evaluated, also
  through a function it calls. It may not reach a function declared after it
  either, because JS has not defined that function yet. JS throws there;
  wasm rejects the program. Wasm also rejects a reference in a lambda that
  the value does not call while it is evaluated
  ([ADR 0200](adr/0200-js-backend-agrees-with-wasm.md)).
- A type variable that nothing fixes, such as the element type of `[]` in
  `Array.length([])`, is unit, and such an open record row is closed
  ([ADR 0188](adr/0188-wasm-unfixed-type-variables-default-to-unit.md)). No
  operation reads a value of it. This includes an exported function whose
  type variables are only in its result, such as `() => Ok(20)`. An export
  with a type variable in a parameter is a diagnostic.
- A `let … in` whose uses all need one type has that type, as if it were
  annotated ([ADR 0190](adr/0190-wasm-local-lets-pinned-to-their-use.md)). A
  binding with no use has its variables at unit. A local lambda that two
  uses need at different types, such as `id(n)` and `id("ab")`, moves to a
  top-level function and has one copy per
  type ([ADR 0210](adr/0210-wasm-generic-local-lambdas-move-to-top-level.md)).
  One that
  captures locals moves too, and takes them as parameters
  ([ADR 0238](adr/0238-wasm-unit-collections-and-lifted-lambdas.md)).
- A generic value, such as `let none = None`, has one copy per type that its
  uses fix ([ADR 0187](adr/0187-wasm-generic-values-per-instance.md)). Each
  copy is evaluated in the value's place.
  A generic value that reaches an extern through the functions it calls may
  have one type only: JS would call the extern once. A value that holds a
  function, such as `let alias = mk`, counts as a call of what it names. A
  generic value that reaches an extern and has no use still gets one copy,
  with its type variables at unit, so its externs run once, as in JS.
- An extern call passes the JS backend's values. A record, a variant or an
  array argument converts to the JS value, and a bool argument is a JS
  boolean. A record, a variant or an array result converts back
  ([ADR 0206](adr/0206-wasm-externs-convert-at-the-boundary.md)). A `Set` or a
  `Map`, also one nested in a parameter or result, that an extern takes or returns
  is a diagnostic. An absent optional field sets no key, and a key that is absent,
  `undefined` or `null` reads as `None`
  ([ADR 0323](adr/0323-an-optional-field-can-be-absent-inside-a-type.md)).
- A function crosses to JS and back, in a signature, a record, a variant or an
  array ([ADR 0296](adr/0296-a-function-crosses-between-wasm-and-js.md)). JS gets the
  same function for the same closure each time, and a function that JS gave goes back
  as itself. `a -> b -> c` is one call with two arguments, and `a -> () -> b` is two
  calls. Difference: on wasm, `let g = f(1)` on a JS function of two arguments waits
  for the second. On JS, `f` must be curried for that.
- The `get`, `set`, `send`, `new`, `variadic`, `get_index` and `set_index`
  conventions behave as on JS. The host makes each import from its module
  name; a `new` from a package needs the host to give `newImports` of the
  package. A `get` or `set` on a record reads or writes the struct in place,
  so a `set` is seen through every reference, as on JS. Difference: a record that
  goes where its type has more optional fields, or a union, is a copy on wasm. A
  `set` on one of the two does not change the other. A `get` or `set` that is
  sure to use a copy is a diagnostic. A `set` of a new record or
  array literal is no such case. An `extern type`
  value is an `externref`. An extern that is a value, such as
  `extern pi : number`, is an imported global, read at each use. A unit
  parameter passes no JS argument, and a unit
  result is unit. A type variable converts by the rep it has at each call
  ([ADR 0216](adr/0216-wasm-user-ffi-externs.md)). A record, tuple or
  variant there converts to a JS value, and a closure to a JS function
  ([ADR 0228](adr/0228-wasm-jsx-and-callbacks.md)).
- An extern is a function like any other: a value, an argument, or a call with some
  of its arguments ([ADR 0298](adr/0298-a-wasm-extern-is-a-function-value.md)).
  Difference: JS code that gets an extern as a value gets a function that calls the
  host's function, and not that function itself.
- A `get` or `set` whose record has a type variable, such as
  `write<A> : Cell<A> -> A -> ()`, reads or writes the struct in place too, at the type
  of each call (ADR 0298).
- An extern with `try`, `nullable` or `curried` gives what it gives on JS
  ([ADR 0293](adr/0293-wasm-imports-carry-the-host-words.md)). A `set` with a word on
  a Mochi record is a diagnostic.
- A JSX element calls `h` with its children as a JS array, each child
  converted by its type. `VNode` is a host value unless the program declares
  it ([ADR 0228](adr/0228-wasm-jsx-and-callbacks.md)).
- Difference: a record that crosses at a type variable is a copy; a JS
  write to it is not seen by wasm.
- `==`, `compare` and `show` on an `extern type` value run the runtime's,
  as on JS ([ADR 0219](adr/0219-wasm-extern-type-ops-run-the-runtime.md)).
- A union of one base, such as `"a" | "b"`, is that base. A union of more
  than one base, such as `number | (number -> number)`, is a JS value: a
  member's value boxes into it, and it unboxes where it stands for a number
  or a bool, as on JS ([ADR 0217](adr/0217-wasm-mixed-unions-are-js-values.md)).
  `==`, `compare`, `show`, a string pattern and an interpolation hole on it run
  the runtime's, as on JS, also inside `Set`, `Map` and the `Array` functions;
  another operator on it is a diagnostic
  ([ADR 0218](adr/0218-wasm-union-ops-run-the-runtime.md)).
- A value that holds a member, such as `[number]`, can stand for one that holds the union,
  such as `[string | number]`, as on JS. It is a copy, made through the JS value
  ([ADR 0318](adr/0318-wasm-a-value-that-holds-a-member-converts.md)). A `Set`, a `Map` or a
  `List` that holds a member is a diagnostic.
- Difference: `show` on a function in a mixed union is the text of a function
  of the host; on JS it is the text of the program's function.
- A prelude function such as `add`, `abs`, `compare` or `pow` is a value,
  as in `Array.reduce(add, 0, xs)`. A saturated call to it is inline: it
  makes no function ([ADR 0208](adr/0208-wasm-prelude-functions-inline.md)).
- A program may make at most 4,096 instances of generic functions. The use
  that would make the next one is a diagnostic
  ([ADR 0191](adr/0191-wasm-instance-cap-4096.md)).

## Equality

Backed by `test/wasm-emit.spec.ts` ("structural == agrees with the JS
backend") and [ADR 0179](adr/0179-wasm-structural-equality.md).

- `a == b` on numbers is JS `===`: `NaN` equals nothing, and `0` equals
  `-0`. On bools and strings it is `===` too. `a != b` is `!(a == b)`.
- On records, variants and arrays, `==` is structural. A value is equal to
  itself first, also when it holds `NaN`. Two records are equal when each
  field is equal. Two variant values are equal when they have the same
  constructor and each payload field is equal. Two arrays are equal when
  they have the same length and each element is equal.
- Because a value is equal to itself first, `==` on a value that holds
  `NaN` depends on identity. It is not specified whether an operation
  returns its argument or a copy of it, so `x == f(x)` may differ between
  backends when `x` holds `NaN`. Examples are a record that a fit copies,
  `let?`, and the `Result` and `Option` helpers that pass a value on. The
  array helpers and `[...xs]` always copy
  ([ADR 0200](adr/0200-js-backend-agrees-with-wasm.md)).
- `==` on two sets or two maps ignores insertion order, as the JS `eq` does
  ([ADR 0201](adr/0201-wasm-set-map-struct-types.md)). Two sets are equal
  when they have the same size and each member of one is a member of the
  other, by SameValueZero on numbers, so `#{NaN}` equals `#{NaN}`. Two maps
  are equal when they have the same size, and for each key of one the
  other has the key and the two values are `==`. A set or a map is equal to
  itself first.
- `==` on a function, or on a type that may hold one or a `Dict`, is not in
  the wasm slice.

## Exports

Backed by `test/wasm-emit.spec.ts` ("exports convert to and from the JS
backend's values") and [ADR 0180](adr/0180-wasm-exports-convert-js-values.md).

- An export that takes or returns a record, a variant or an array takes and
  returns the JS backend's value of it. A record is a plain object of its
  labels, with its keys in label order. A JS record keeps the order of its
  literal, so `Object.keys` can differ; deep equality does not see key
  order ([ADR 0200](adr/0200-js-backend-agrees-with-wasm.md)). A variant value is an object of its tag key (`_tag` unless
  `@tag` changes it), its tag, and its field keys (`_0`, `_1`, … for a
  positional field). An array is a JS array.
- Each call converts its arguments and its result. The result is a new JS
  value: a nullary constructor is a new object each time.
- A value with a tag that no constructor of its type has traps.
- An exported value is a `WebAssembly.Global`, whose `value` has the form of an
  export's result, made once when the program loads. A write to it from JS does not
  change the program. Difference: on JS, the export is the value itself
  ([ADR 0297](adr/0297-a-wasm-export-can-be-a-value.md)).
- An exported value with a function type, such as `add(1)`, is an exported function.
- An export that takes, returns or is a `Set` or a `Map` is not in the
  wasm slice.

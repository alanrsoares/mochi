# The mochi language

A small ML-family language: Hindley–Milner inference (Algorithm W), parametric variants,
row-polymorphic records, exhaustive pattern matching. Type annotations are optional —
write `let x : T = v` at an export or a seam when inference would generalize the wrong
shape ([ADR 0044](adr/0044-let-binding-type-annotations.md)). A curried surface compiles
to uncurried JS.

Prose examples use infix (`+`, `*`, `|>`) where the operator exists; named prelude
functions (`square`, `hypot`, `map`) elsewhere. `(+ 1)` is a section ([ADR 0000](adr/0000-operator-sections.md)).
`&&` and `||` short-circuit: the right operand runs only when the left does not decide the
result. The named `and` / `or` are eager functions and work as values. An operator always
means the prelude function, so a binding named `add` or `eq` does not change what `+` or
`==` does ([ADR 0161](adr/0161-short-circuit-and-operator-resolution.md)).

Unlike in JavaScript, `&&` and `||` have the same precedence and group from the left:
`a || b && c` means `(a || b) && c`. Use parentheses when you mix them.

`+`, `-`, `*`, `/` and the prefix `-` also take vectors: records of numbers with the fields `x, y`,
`x, y, z` or `x, y, z, w` ([ADR 0281](adr/0281-operators-on-vectors.md)). `(p - c) * 2` works on
each field. An operand of an unknown type is a number, and next to a vector it must have a type.

A swizzle reads or writes several fields of a vector
([ADR 0282](adr/0282-a-subset-of-mochi-gives-a-shader.md)). `q.xz` is `{ x: q.x, y: q.z }`, and a
read can repeat a letter, as in `q.xyy`. `{ ...q, xz: v }` is `{ ...q, x: v.x, z: v.y }`. The type of
`q` must be known to be a vector: `q => q.xz` reads a field with the name `xz`.

The module `mochi:gpu` has the types `Vec2`, `Vec3` and `Vec4` and the functions of a shader, with
the names and the argument order of GLSL
([ADR 0283](adr/0283-the-compiler-supplies-mochi-gpu.md)). `import { mix, length } from "mochi:gpu"`
needs no package: `mochi build` writes the module as `mochi-gpu.js` or `mochi-gpu.ts` beside the
entry. `mix(a, b, 0.5)` takes numbers or vectors, and `length(v)` takes a vector of any size. An
argument of an unknown type is a number. But `length`, `dot`, `normalize` and `reflect` take only
vectors, so their argument must have a known type, as in `(v: Vec3) => length(v)`. With a vector, a
call needs all its arguments. A name such as `let m = mix` is a function on numbers only.

`shader(Lantern.fragment)` from `mochi:gpu` is a fragment shader as GLSL text
([ADR 0284](adr/0284-the-compiler-puts-the-text-of-a-shader-in-place-of-the-call.md)). The function
takes the uniforms and the varyings and gives an `Option<Vec4>`. The result has the type
`Shader<Uniforms>`. The argument must be the name of a top-level function, from any module.
`shader` alone is not a value. The commands `mochi <file>` and `mochi ts <file>` compile one file,
so they give an error for `shader`.

`vertexShader(corner)` is the text of a vertex shader
([ADR 0291](adr/0291-a-vertex-shader-is-a-function-to-a-record.md)). The function takes the uniforms
and a `VertexAt`, the numbers `vertex` and `instance`. It gives a record with `position: Vec4`, and
each other field is a varying. `shaderProgram(gl, vertex, text)` in `@mochi-lang/web/webgl` makes a
program from the two shaders, which take the same uniforms. The program has `setUniforms`. It takes only a record of the type `Uniforms`, and fills the missing
items of an array with zeros.

A shader reads an image with `texture(u.uImage, at)`, where `uImage: Texture` is a uniform
([ADR 0290](adr/0290-a-texture-is-a-uniform-that-the-build-knows.md)). The result is a `Vec4`. The page gives a
texture of WebGL for that field, and `setUniforms` binds it. `textureOf(at => color)` makes a texture
for a test on the CPU.

The single source of truth for "what compiles today" is
[`../examples/example.mochi`](../examples/example.mochi), which type-checks end to end.
This doc summarizes it.

## Strings

A string is `"…"`, and `${e}` puts a string in it. The escapes are `\n`, `\t`, `\r`, `\\`, `\"` and
`\$`. Any other escape is an error ([ADR 0321](adr/0321-made-up-names-have-a-mark.md)). Write any
other character as itself.

## Bindings and functions

```mochi
let double = x => x * 2              // lambda
let hypot = (a, b) => sqrt(square(a) + square(b))  // multi-arg
let one = () => 1                    // nullary → `() -> number` (ADR 0014)
let pipeline = 5 |> double |> inc |> double            // left-to-right pipe
let shifted = 5 -> add(3)                              // add(5, 3), fast pipe
let glued = "hi" ++ ctx->label()                       // "hi" ++ label(ctx) — `->` tighter than `++` (ADR 0073)
```

Fast pipe `->` inserts the value into a call's first argument and requires a call
on its right. Use `5 |> (+ 3)` for an operator section or `5 |> double` for a
function value; `5 -> (+ 3)` and `5 -> double` are rejected.

A bare `_` argument marks where the piped value goes: `5 |> f(a, _, b)` and `5 -> f(a, _, b)` are `f(a, 5, b)` ([ADR 0153](adr/0153-pipe-placeholder.md)).

Use `do { … }` to sequence expressions and return the final one. An arrow body
can omit `do`, which keeps callback-heavy code compact:

```mochi
let draw = ctx => {
  ctx->beginPath();
  ctx->stroke();
  ()
}
```

A `{` after `=>` starts a record when `}`, `...`, or a label with `:`, `,` or `}` comes next, and a
block in every other case, so `x => { log(x) }` is a block too
([ADR 0309](adr/0309-small-gaps-that-the-games-showed.md)). The formatter writes that one as `do { log(x) }`.

A `let` in a block can end with `;`, and then its name is in scope for the
statements after it ([ADR 0272](adr/0272-a-let-statement-in-a-block.md)). `let?`,
`let!` and a tuple `let` work in the same way:

```mochi
let report = n => {
  let doubled = n * 2;
  log(show(doubled));
  doubled + 1
}
```

The formatter canonicalizes a nested `let _ = … in` chain to `do { … }`, and
uses the brace form for arrow bodies. Because `{ field: value }` remains a
record-valued arrow body, braces select sequencing only when they contain a
top-level semicolon; use explicit `do` for a one-expression sequence.

A top-level expression of type `()` is a statement ([ADR 0087](adr/0087-expr-statements.md)) —
`test(...)`, `log(msg)`, `do { … }` whose last expr is unit. `1 + 1` at top level
is a type error; bind it with `let` or discard with `ignore`.

Annotations / `extern` may write the same domain as `() -> T` (ADR 0015).

**Labeled parameters** (`~name`) let a call name its arguments. A *trailing*
labeled group is sugar for one record parameter, so labels cost no new calling
convention ([ADR 0098](adr/0098-optional-record-fields-and-labeled-props.md) §2):

```mochi
let badge = (~tone: string = "rose", ~size?: number) => tone
let a = badge()                       // "rose" — every label omitted
let b = badge(~tone="amber")          // "amber"
let tone = "plum"
let c = badge(~tone)                  // punning: ~tone means ~tone=tone
```

A label given a default, or written `~x?`, may be omitted at the call site — it is
an optional field of that record. Defaults are filled **in the callee**, so the
body sees a plain `T`; a bare `~x?` with no default is `Option<T>` in the body.
Positional parameters stay curried in front of the group, and a positional
argument may not follow a labeled one.

One parameter list or pattern cannot bind a name twice, but `_` can occur more than
once. An inner lambda can hide an outer parameter: `a => a => a` returns its second
argument ([ADR 0263](adr/0263-a-parameter-list-has-each-name-once.md)).

Top-level bindings are grouped into recursive components (Tarjan SCC) and inferred
together, so **mutual recursion type-checks regardless of definition order**:

```mochi
let isEven = n => switch n { | 0 => true  | _ => isOdd(n - 1) }
let isOdd  = n => switch n { | 0 => false | _ => isEven(n - 1) }
```

Each top-level value name is declared once. A second `let`, `extern`, import or
constructor with the same name is a check error.

Local, non-recursive, let-polymorphic bindings scope to a body and chains flatten:

```mochi
let norm = (a, b) =>
  let a2 = square(a) in
  let b2 = square(b) in
  sqrt(a2 + b2)
```

A `let` whose value calls a function makes one value, and a host can write to a field of it.
So a type variable in a record, or in a type that is not in the prelude, gets one type from all
its uses ([ADR 0303](adr/0303-a-place-has-one-type.md)). An export needs that type:

```mochi
let at = cell(None)                                    // the first use gives the type
export let last : Cell<Option<number>> = cell(None)    // an export needs it written
```

## Types

**Variants (sum types)**, optionally parametric; constructors may carry named fields:

```mochi
type Shape = | Circle(float) | Rect(float, float)
type Result<A, E> = | Ok(value: A) | Err(error: E)
```

Variants compile to `{ _tag: "Ctor", … }`. To match or build a TypeScript discriminated union,
override the discriminant: `@tag("key")` before the type sets the key, `@as("lit")` before a
constructor sets its literal ([ADR 0156](adr/0156-variant-discriminants.md)):

```mochi
@tag("type")
type Ev = | @as("click") Click(x: number, y: number) | @as("key") Key(k: string)
// { type: "click"; x: number; y: number } | { type: "key"; k: string }
```

**Records** are transparent structural rows — no nominal identity, no runtime tag. A
named alias folds back in hover and `.d.ts`; duck typing falls out of row polymorphism:

```mochi
type Point = { x: number, y: number }
let distToOrigin = p => hypot(p.x, p.y)   // works on ANY record with x and y
let translate = (p, dx, dy) => { x: p.x + dx, y: p.y + dy }
```

A field marked `?` may be omitted at construction. Reading it yields `Option<T>`;
a required field still yields `T`. A record that *has* the field may be used where
an optional field is expected; the reverse is not
([ADR 0098](adr/0098-optional-record-fields-and-labeled-props.md) §1). A function that
does not read the optional field fits: `r => r.b` is an `{ a?: number, b: number } -> number`
([ADR 0322](adr/0322-an-open-record-takes-an-optional-field.md)). A record without the
field also fits inside another type: `[{ b: 1 }]` is an `[{ a?: number, b: number }]`
([ADR 0323](adr/0323-an-optional-field-can-be-absent-inside-a-type.md)). With a
written type, each part of a literal and each branch can leave out its own optional fields
([ADR 0325](adr/0325-a-literal-takes-the-type-of-its-place.md)), and so can a field of an update
`{ ...base, items: […] }` ([ADR 0327](adr/0327-a-field-of-an-update-takes-the-type-of-the-base.md)). A lambda
without a written type can read the field when its place says what the parameter is, as in
`xs |> map(o => o.a)` ([ADR 0324](adr/0324-a-lambda-learns-its-parameter-from-its-place.md)). The
record that an annotated lambda returns can leave the field out too
([ADR 0270](adr/0270-a-lambda-returns-its-annotated-type.md)). JS emit leaves the field
absent at runtime.

A record type can stand in a place that takes a type, without a name
([ADR 0275](adr/0275-a-record-type-without-a-name.md)): `(p: { x: number, y?: string }) => p.x`.

A record literal, a record type and a constructor name each field once: `{ a: 1, a: 2 }` is an
error. A field that replaces one of a `...` spread is not.

`{ ...p, x: 1 }` is a copy of `p` with another `x`, and a field keeps its type. When the type of `p`
is a known closed record, a name that `p` does not have is a new field, so `{ ...p, z: 3 }` has the
fields of `p` and `z` ([ADR 0292](adr/0292-a-record-spread-can-add-fields.md)). For a `p` of an unknown type,
such as in `p => { ...p, z: 3 }`, `p` must have `z`.

A record alias can build on another with `...`: `type B = { ...A, extra: string }` has every field of `A` plus `extra`, and a field written later with the same name replaces the spread one. `A` may be applied (`...P<T>`) or qualified (`...M.A`) ([ADR 0154](adr/0154-record-type-spread.md)).

```mochi
type Props = { id?: string, n: number }
let ok : Props = { n: 1 }
let getId = (p: Props) => p.id   // Option<string>
```

A field of a declared record type can be an array with a size, for the uniforms of a shader
([ADR 0282](adr/0282-a-subset-of-mochi-gives-a-shader.md)):

```mochi
import { Vec3 } from "mochi:gpu"
type Uniforms = { uRings: [Vec3; 10], uTime: number }
```

`[Vec3; 10]` is `[Vec3]` for inference and in the output, so an array of any length has this type.
The size is a whole number from 1, written with digits. Each field of such a record must be a
number, a `bool`, a closed record of them, or an array of them with a size. No field can be
optional. Any other place for `[T; n]` is an error, also a record type without a name.

**Tuples** are real product types that erase to JS arrays. **One numeric type**
(`number`); `int`/`float` are documentation aliases with zero extra semantics —
`let z : int = 2.5` typechecks ([ADR 0085](adr/0085-int-float-aliases.md)).

**String literals and finite unions** are TypeScript-shaped ([ADR 0081](adr/0081-string-literal-unions.md)).
A string literal is a singleton (`"rose"`). A finite union is written with `|` in type
position. Unannotated `let x = "hi"` generalizes to `string` (TS `let`). An annotation
or a named synonym keeps the precise type:

```mochi
type Tone = "rose" | "amber"
let ok : Tone = "rose"
let greeting = "hi"                          // string
extern setTone : Tone -> () = "./ui.js" "setTone"
```

A synonym can also name a type with arguments, or a type of another module: `type Outcome =
Result<number, string>`, `type Maybe<a> = Option<a>`, `type Shape = Shapes.Shape`. A name alone, as in
`type X = Only`, declares a constructor.

A type name that starts with a lower-case letter is a primitive, a parameter that the declaration
names, or a type variable. A type variable has one letter. Any other name is an error, so
`{ ok: boolean }` gives `unknown type 'boolean': did you mean 'bool'?`
([ADR 0337](adr/0337-a-type-variable-has-one-letter.md)).

Union binds tighter than `->`, so `"a" | "b" -> T` is `("a" | "b") -> T`, and
`a -> b | c` is `a -> (b | c)`. Parenthesize an arrow that is a union member:
`(T -> T) | T`. A general `string` does not unify with a literal union. A `type` can start
its union with `|`, and the formatter writes a long one that way, with one member on each line.
A hole of a template string takes a union of strings, such as `"${tone} button"`
([ADR 0307](adr/0307-a-template-hole-takes-a-string-union.md)).

A literal takes its union from its use, also through a `switch`, a ternary or an array. A union with
fewer strings fits a larger one as an argument, as the value of a `let` with a type, and as the result
of a lambda ([ADR 0304](adr/0304-a-string-literal-takes-its-union-from-its-use.md)):

```mochi
type Level = "low" | "mid" | "high"
type Two = "low" | "high"
let level : number -> Level = n => switch n { | 0 => "low" | 1 => "mid" | _ => "high" }
let wider : Two -> Level = t => t
```

A union can also have members that are not strings, such as `"auto" | number`. A member fits its
union, and the union does not fit a member: a function on `number` does not take an `"auto" | number`
([ADR 0316](adr/0316-a-member-fits-its-union.md)). A pattern can test for a value, or for the shape
of a member: `[a, b]` does not match a string
([ADR 0333](adr/0333-a-pattern-tests-the-member-of-a-union.md)). The checker does not narrow the
type in the other arms. If a program must get a `number` back, use a variant:

```mochi
type Size = "auto" | number
let width = (s: Size) => switch s { | "auto" => 0 | 100 => 1 | _ => 2 }
let a = width(5)
let bad = (s: Size) => s + 1                 // error: cannot unify "auto" | number with number
```

**`unit`** is the one-inhabitant type, and `()` is its literal in every position — value,
type, and pattern ([ADR 0054](adr/0054-unit-value-and-ignore.md)). It is also the domain
of a nullary function, so `() -> T` and `unit -> T` are the same type and `f()` and `f(())`
are the same call ([ADR 0014](adr/0014-nullary-unit.md)). It emits `undefined`:

```mochi
let nothing = ()                             // () : ()
let f : () -> number = _ => 1
let a = f()                                  // same call as f(())
let describe = u => switch u { | () => "done" }
```

`ignore : a -> ()` is the sanctioned discard for a call whose result you do not want —
useful when the sibling arms of a `switch` or a ternary must agree on a type:

```mochi
| Save => ignore(persist(state))   // persist returns an id nobody reads here
| Cancel => ()
```

Prefer fixing the seam over discarding: an `extern` or plugin sketch for something that
really returns nothing should say `-> ()`, and then its calls need no `ignore` at all.

## Pattern matching

`switch` is exhaustive — a missing case is a compile error, including for imported
variants, for a string union ([ADR 0269](adr/0269-a-switch-over-a-string-union-is-exhaustive.md))
and for each member of a union: on `{ k: number } | number`, `{ k }` alone is not enough
([ADR 0334](adr/0334-a-switch-covers-each-member-of-a-union.md)). Arms match constructors, literals, wildcards, a binding catch-all, records
(including nested patterns and literal-field narrowing), tuples, and lists:

```mochi
let area = shape => switch shape {
  | Circle(r) => pi * square(r)
  | Rect(w, h) => w * h
}

let handle = event => switch event {          // narrow on a string discriminant
  | { kind: "click", x, y } => hypot(x, y)
  | { kind: "scroll", by } => by
  | _ => zero
}

let sum = xs => switch xs {                   // [] / [head, ...tail]
  | [] => 0
  | [head, ...tail] => head + sum(tail)
}

let childValue = row => switch row {
  | { child: { value } } => value
}
```

Lazy-List patterns (`@{...}`) must be at the top level of an arm; they cannot
nest inside another pattern. Lazy-List switches also reject `when` guards,
because matching pulls from the sequence. Nested record, constructor, tuple
and eager-Array patterns do not have that lazy-List restriction.

A `when` clause adds a guard (no exhaustiveness credit). Destructuring also works in
lambda params (`({ x, y }) => …`, `((a, b)) => …`) and in `let` (`let { x, y } = r`,
`let { x, y } = r in …`, `let (a, b) = p in …`). A pattern of a param, a local `let` or a
`let?` can have a type: `({ x, y }: Point) => …`
([ADR 0301](adr/0301-a-parameter-pattern-can-have-a-type.md)). Lambda parens are load-bearing
([ADR 0083](adr/0083-lambda-paren-rule.md)): `(x) =>` is grouping (formatter writes
`x =>`); `(a, b) =>` is two arguments; `((a, b)) =>` is one tuple. Mixing them
(`f((1, 2))` on a two-arg lambda, or `f(1, 2)` on a tuple-param lambda) is a type
error that names this rule.

A tuple pattern can have tuple and record patterns in it: `((a, (b, { c }))) => a + b + c`
([ADR 0309](adr/0309-small-gaps-that-the-games-showed.md)). A tuple `let` takes the same patterns.
The type comes after the whole pattern: `((a, (b, c)): (number, (number, string))) => a`.
An array pattern belongs in `switch`, because an array can have another length.

Use `_` to discard tuple positions: `((a, _, _)) => a` takes one three-element
tuple and returns its first element. Discards may repeat, including in
`let (a, _, _) = p in a`; each position keeps its own inferred type.

## Collections

Four literal forms and two constructors from entries:

| Syntax | Type | Runtime |
|---|---|---|
| `[1, 2, 3]` | `[number]` (Array, eager) | JS array |
| `@{1, 2, 3}` | `List<number>` (lazy) | generator-backed pull sequence |
| `#{1, 2}` | `Set<number>` | native JS `Set` (dedupes) |
| `#{ "a": 1 }` | `Map<K, V>` | native JS `Map` |
| `Map.fromEntries([(k, v)])` | `Map<K, V>` | native JS `Map`, built without a copy per entry; from 64 keys, object keys have an index by hash, so the build is not quadratic; same result as folding `Map.set` (ADR 0159, ADR 0330) |
| `Dict.fromEntries([("a", 1)])` | `Dict<A>` (TS `Record<string, A>`) | null-prototype plain object (ADR 0150) |

`Map.set`, `Map.delete`, `Set.add` and `Set.delete` return a new value. A write
to a native collection copies it. An insert into a native collection that already
has 512 entries promotes the result to a persistent hash trie that subclasses
`Map` or `Set`. A delete from a persistent collection demotes it to a native one
below 256 entries. A write that changes nothing can return its input. On a
persistent collection a write is O(log N) for hashable keys, and a fold of N
writes is O(N log N); a key that has no hash, such as one with a getter, uses a
scan. Iteration keeps insertion order. A persistent
collection throws on the native mutators (`set`, `add`, `delete`, `clear`)
([ADR 0159](adr/0159-persistent-map-set.md)). Host code that reads the native slots
of such a collection, such as `structuredClone`, sees no entries: give it an array,
for example from `Set.toArray`.

Array / List / Set literals may splice with `...` (`[a, ...xs]`, `@{a, ...xs}`,
`#{a, ...s}` — ADR 0001). Each spread must be the **same** collection kind.
The parts can have different types when one of them has a type that takes all the
others, such as a record type with an optional field. It can be the first part or a later one
([ADR 0331](adr/0331-a-literal-takes-its-widest-part.md)).
Empty `#{}` is Map; `#{k: v}` is Map; `#{a, b}` (no colons) is Set.
There is no empty-Set literal — write `Set.empty`. `List.empty` / `Map.empty`
are the named forms of `@{}` / `#{}`.

There is no overloading, so each collection carries its own qualified
namespace — `Array.*`, `List.*`, `Set.*`, `Map.*`, `Dict.*` — while the unqualified
`map`/`filter`/`reduce`/`length` are eager Array aliases (Array is the default
collection; math and structural `eq`/`show`/`compare` stay unqualified too).
Piping a List or Set into bare `map` is a type error that names the qualified
fix (`List.map`, `Set.toArray`). `List.*` transformers stay **lazy and fuse**:
nothing computes until `toArray` or a `take` pulls, so infinite sequences work
as long as you force a finite prefix. `@{}` is the lazy List literal
([ADR 0080](adr/0080-collection-literals.md)).

```mochi
let evens = iterate(x => x + 2)(0)        // INFINITE
let evens5 = evens |> take(5) |> toArray      // [0, 2, 4, 6, 8]
```

## Loops (`loop` / `recur`)

Tail recursion as an expression that emits an idiomatic JS `while` loop
(ADR 0056). `loop (name = init, …) { body }` binds its params for the body;
`recur(e, …)` in **tail position** rebinds them and continues; any other tail
value is the loop's result. No mutation surfaces — rebinding is confined to
the emitted code. The body of a `let` is in tail position too, also when it takes a
tuple or a record apart.

```mochi
let sum = (xs) =>
  loop (acc = 0, i = 0) {
    switch Array.get(i, xs) {
      | None => acc
      | Some(x) => recur(acc + x, i + 1)
    }
  }
```

`recur` outside a loop, outside tail position, with the wrong arity, or beyond
a lambda boundary is a check error; `recur` always targets the *nearest*
enclosing loop. For an effect on each item, use
`Array.forEach : (a -> unit) -> [a] -> unit` (ADR 0054). A loop that is only for effects
ends with `()`, so it is a statement and needs no `ignore`:

```mochi
let times = (count, draw) =>
  loop (i = 0) { i == count ? () : do { draw(i); recur(i + 1) } }
```

A function that calls itself in tail position with all of its arguments
usually emits the same `while` loop, so it does not grow the stack on JS
either. The rewrite does not apply in every case, for example a `switch`
with a guarded arm. Use `loop`/`recur` when stack safety must not depend
on it ([ADR 0202](adr/0202-js-self-tail-calls-are-loops.md)).

## Prelude highlights

- Math ops unqualified (`add`, `mul`, `mod` = true modulo …); strings under `Str.*`.
- **Structural `eq`/`compare`/`show`** work at any type by a deep walk — the pragmatic
  bridge instead of typeclasses, keeping emitted JS free of hidden dictionaries
  ([ADR 0084](adr/0084-structural-eq.md)). That is a **guarantee**, not a placeholder:
  there is no instance registry and no plugin override. The `-By` family (`sortBy`,
  `dedupeBy`, `maxBy`, …) is the customization point — pass an explicit projection.
  Named costs: functions compare by reference (`eq(x => x, x => x)` is `false`);
  opaque host values `show` enumerable fields; a hot loop pays O(n) with no call-site
  warning. `eq`/`compare` reject a lazy List the walk can reach, including through a
  generic, an open row, or a variant payload (`toArray` first); `show` prints
  `<List>` without pulling. Map/Set lookup compares object **keys** with `eq`.
  `Task` is a thunk and `Promise` is a host object, so neither walk enters
  their type arguments.
  `eq` can reach Lists nested in records, variants, arrays, Map keys and values,
  and Set elements.
  `compare` recursively visits record and variant fields, arrays, Map keys and
  values, and Set elements. Records use sorted own enumerable string keys;
  variants compare constructor tags before payloads (positional fields in index
  order, named fields in lexical order). Missing fields differ from present
  undefined fields; undefined sorts before null before populated values.
  NaN retains the primitive comparison behavior and does not define a total
  order. Opaque host values should use a safe projection
  ([ADR 0145](adr/0145-structural-ordering.md)). Convert known finite Lists with `toArray`
  before comparing when traversal reaches them, or compare a safe projection.
  Identity shortcuts or earlier mismatches can avoid reaching a List; a
  successful comparison does not establish that every input is safe.
- Builtin `Option` (`Some`/`None`) and `Result` (`Ok`/`Err`); `Map.get`/`Array.head`
  return `Option`. Field names match `@onrails/result`/`@onrails/maybe`, so values flow
  straight into those combinators at the JS boundary.
  A module may declare either type again, but only with the builtin's shape. A payload
  without a label takes the builtin's label, so `Some(a)` is `Some(value: a)`
  ([ADR 0257](adr/0257-a-redeclared-option-or-result-has-the-builtin-shape.md)).
  `let? x = e in …` binds over **Option or Result**, dispatched from the inferred
  head constructor of `e` ([ADR 0079](adr/0079-generic-let-question-bind.md)).
  An unresolved type variable defaults to Result; a resolved `Option` head
  selects Option. A chain cannot mix the two; lift explicitly.
  `let!` is Task-only.
- Builtin `Task<A, E>` — opaque lazy async value with an error channel
  (`() => Promise<Result<A, E>>` at runtime). Not a tagged variant; not
  switchable. See [Task](#task) below.

## Regex

`Regex` is a JavaScript regular expression, with its functions under `Regex.*`
([ADR 0279](adr/0279-regular-expressions-in-the-prelude.md)). A match is
`{ text: string, index: number, groups: [Option<string>] }`.

| Member | Type | Role |
|---|---|---|
| `Regex.make` | `string -> string -> Regex` | pattern and flags; throws on a wrong pattern |
| `Regex.parse` | `string -> string -> Result<Regex, HostError>` | the same, for a pattern that is input |
| `Regex.test` | `Regex -> string -> bool` | has a match |
| `Regex.find` | `Regex -> string -> Option<Match>` | the first match |
| `Regex.findAll` | `Regex -> string -> [Match]` | each match, with or without `g` |
| `Regex.replace` | `Regex -> string -> string -> string` | each match; `$` has no meaning in the text |
| `Regex.replaceWith` | `Regex -> (Match -> string) -> string -> string` | each match, by a function |

## Task

Async without `async`/`await`. A `Task<A, E>` is an ordinary value: building one runs
no effect. Only `Task.run` and `Task.runWith` start it, and each yields a host
`Promise<Result<A, E>>`.
Combinators are data-last under `Task.*` and compose with `|>`
([ADR 0005](adr/0005-prelude-task.md), [ADR 0006](adr/0006-task-result-async.md)):

| Member | Type | Role |
|---|---|---|
| `Task.of` | `A -> Task<A, E>` | pure lift |
| `Task.fail` | `E -> Task<A, E>` | error lift |
| `Task.map` | `(A -> B) -> Task<A, E> -> Task<B, E>` | map the payload |
| `Task.mapErr` | `(E -> F) -> Task<A, E> -> Task<A, F>` | map the error |
| `Task.andThen` | `(A -> Task<B, E>) -> Task<A, E> -> Task<B, E>` | sequence (v1 name; not `flatMap`) |
| `Task.recover` | `(E -> Task<A, F>) -> Task<A, E> -> Task<A, F>` | error-track bind |
| `Task.fromResult` | `Result<A, E> -> Task<A, E>` | lift a settled `Result` |
| `Task.match` | `(A -> C) -> (E -> C) -> Task<A, E> -> Task<C, F>` | fold both tracks, stays a `Task` |
| `Task.fromPromise` | `(() -> Promise<A>) -> Task<A, HostError>` | a host promise; a rejection or an exception is the error (ADR 0278) |
| `Task.delay` | `number -> A -> Task<A, E>` | sleep then yield (`_curry`-safe) |
| `Task.run` | `Task<A, E> -> Promise<Result<A, E>>` | kick-off at the JS edge |
| `Task.runWith` | `AbortSignal -> Task<A, E> -> Promise<Result<A, E>>` | kick-off with a cancellation signal (ADR 0155) |
| `Task.all` | `[Task<A, E>] -> Task<[A], E>` | fan-out, fail-fast, input-ordered |
| `Task.race` | `[Task<A, E>] -> Task<A, E>` | first to **settle** (`Ok` or `Err`) |
| `Task.traverse` | `(A -> Task<B, E>) -> [A] -> Task<[B], E>` | `all` after `map` (`_curry`-safe) |

```mochi
let program =
  let! n = Task.of(20) |> Task.map((+ 1)) in
  let! n2 = Task.delay(10, n) in
  Task.of(n2 + n2)
export let result = Task.run(program)   // Promise<Result<number, E>> — await in the host
```

`let! x = task in …` is monadic bind over `Task` (mirrors `let?` for Option/Result);
it desugars to `Task.andThen`. Infix bind for both is deferred.

Unlike `ResultAsync`'s memoized `resolve()`, `Task.run` re-fires the underlying effect
on every call — `Task` follows the IO-action model, not the cached-Promise model (ADR
0006 decision 4). Chains stay mono-`e`: `mapErr`/`recover` swap the error type before
binding two externs with different error shapes into one chain. `examples/async/`
runs that end to end against a failing host: string failures map onto a domain
`ApiError`, a 404 is recovered, and an unreachable host still settles as `Err`.

Fan-out is [ADR 0074](adr/0074-task-fan-out.md). `Task.all` settles `Err` on the *first*
error rather than waiting for the rest, and results keep **input** order. Cancellation is
cooperative ([ADR 0155](adr/0155-task-cooperative-cancellation.md)): `Task.all`/`race` abort
their children's `AbortSignal` when they settle, and `Task.runWith(signal)` supplies one. A
host effect that ignores the signal is still **abandoned**: it runs to completion and its
result is dropped. `Task.race` races *settlement*, so the first `Err`
wins as readily as the first `Ok`, and `race([])` never settles (like `Promise.race([])`).
Combining tasks needs one error type: `mapErr` first.

```mochi
// three lookups at once; one ApiError channel for all of them
let profile = ids =>
  Task.traverse(id => fetchUser(id) |> Task.mapErr(classify(id)), ids)
```

Effects stay a **convention**, not a checked effect system: domain IO is thin `extern`s
that *should* return `Task<A, E>` (see `examples/life/`); sequencing uses prelude `Task.*`.
The checker does not force that shape. Multi-arg `extern`s are `_curry`-wrapped at
emit so flat host exports `(a, b) => …` match mochi’s `f(a, b)` call convention. In JavaScript,
a call with all its arguments goes straight to the host
([ADR 0294](adr/0294-a-complete-call-of-an-extern-goes-to-the-host.md)).

## Host interop (preference order)

When binding JS/TS hosts ([ADR 0012](adr/0012-host-interop-end-state.md),
ReScript-informed):

1. **Typed `extern`** — declare an honest HM type on the seam when you can.
2. **Core literals / unions** — so prop types like `$tone: "rose" | "amber"` are
   checked by inference as well as represented in generated `.d.mochi.ts`.
3. **Thin sugar plugins** — derive what a signature cannot name (e.g. CVA
   variant keys → literal unions). Assign core types; do not invent a kit
   typechecker.
4. **Heavy host generics** — approximate in HM; put `import("pkg").Type<…>` (or
   structural) honesty in outbound `.d.mochi.ts`. Opaque `: a` only when a
   precise arrow would lie (dual-arity factories).

Host kits in the docs app are **worked examples**, not language surface.
Inbound “read host `.d.ts` into HM” is not the default FFI path.

`extern` also has small JavaScript calling conventions ([ADR 0059](adr/0059-js-extern-conventions.md)).
They preserve the typed seam and emit direct JavaScript—no conversion runtime:

```mochi
extern random : () -> number = global "Math" "random"
extern max : [number] -> number = variadic "Math" "max"
extern at : Obj -> string -> number = get_index
extern map<T, U> : (T -> U) -> T -> U = "./runtime.js" "map"
extern getId : Document -> string -> Element = send "getElementById"
extern title : Document -> string = get "title"
extern setTitle : Document -> string -> () = set "title"
extern date : number -> Date = new "Date"
```

`send`, `get`, and `set` take the JS receiver as their first argument. `new` needs the type of a
function, so a class with no arguments is `() -> Date`. The existing
`extern f : T = "module" "export"` form remains the module-import convention.

A signature always describes **mochi-side usage**, so `a -> (b -> c)` and `a -> b -> c`
are one type and `fmt` normalizes the parentheses away. What the *host* looks like is a
separate fact, and `curried` states it ([ADR 0064](adr/0064-curried-extern-hosts.md)):

```mochi
extern add       : number -> number -> number = "./m" "add"                // host is (a, b) => c
extern makeAdder : number -> number -> number = curried "./m" "makeAdder"  // host is a => b => c
```

Both bind a normal curried mochi function — `f(a, b)`, `f(a)(b)`, and partial application
all work either way. `curried` only changes how the host is reached: mochi calls it as
`($a0, $a1) => $makeAdder($a0)($a1)` instead of directly. Without
it, a curried host would receive both arguments at once and never invoke its callback.

A parameter that is a function of two or more parameters gets to the host as a plain
function, `(a, b) => …`. So the host calls it with all the arguments at once, and one that it
leaves out is `undefined` ([ADR 0305](adr/0305-a-host-calls-a-callback-with-all-its-arguments.md)).
A `curried` host gets the curried function. The signature itself must show the arrows: a type
name for the function, or a function in a record, stays curried.

A `()` in an extern's signature is a call of its own, because no JS host takes one
([ADR 0267](adr/0267-a-unit-parameter-ends-the-call-to-a-host.md)). So a host that returns a
function, such as an effect that returns its cleanup, needs no convention:

```mochi
extern startTick : (() -> ()) -> number -> () -> () = "./fx" "startTick"  // host is (f, ms) => () => void
```

`startTick(f, 100)` calls the host, and calling its result stops the timer.

Two words before the host say what it returns
([ADR 0278](adr/0278-an-extern-says-how-its-host-fails.md)). `nullable` reads `null` and
`undefined` as `None`. `try` turns an exception into a `HostError`, the prelude's
`{ name: string, message: string }`. The signature must have the type that they give:

```mochi
extern byId : Document -> string -> Option<Element> = nullable send "getElementById"
extern parseUrl : string -> Result<Url, HostError> = try new "URL"
extern read : Storage -> string -> Result<Option<string>, HostError> = try nullable send "getItem"
```

`meta` reads a value of `import.meta`, and `lazy` is an `import()` that starts when its task
runs:

```mochi
extern baseUrl : string = meta "env" "BASE_URL"
extern pretty : Task<string -> string, HostError> = lazy "./pretty.js" "pretty"
```

For a host class, declare an opaque foreign type and use the two-string `new`
form. It imports the constructor from the package while keeping the host value
nominal in Mochi—there is no invented Mochi representation of a `Vector3`.

```mochi
extern type Vector3
extern vector3 : number -> number -> number -> Vector3 = new "three" "Vector3"
extern setVector3 : Vector3 -> number -> number -> number -> Vector3 = send "set"
```

Opaque foreign types have no runtime output. They exist only to make incompatible
host values a type error at `extern` boundaries.

An opaque type can have type parameters, as in `extern type Shader<uniforms>`. Two such types
are the same only when their arguments are, also in the `.d.ts` output.

## Other surface features

Ternary `cond ? a : b` (looser than `|>` / `->`, right-associative), operator sections
`(x +)` / `(+ x)` (ADR 0000; `(- x)` stays negation), string interpolation,
`let?` / `let!` (monadic bind over `Option`|`Result` / `Task`), `///` doc comments that attach
to the following binding and surface in hover and `.d.ts`, and namespace imports
`import * as Alias from "./mod"` with qualified access / ctor patterns
`Alias.member` / `| Alias.Ctor(…)` (ADR 0002 / [0082](adr/0082-scoped-ctor-imports.md)).
A named import does not leak sibling constructors; `import * as S` does not
seed bare `| Circle` — write `| S.Circle`. Fast pipe `->` is method-call tight
(tighter than `++` / `+` / `*`); `|>` stays pipeline-loose ([ADR 0073](adr/0073-fast-pipe-precedence.md)).

A named import brings a value, a constructor or a type: `import { Shape, Circle } from
"./shapes"`. A type and its constructor can have one name, and the import brings both. A
type has no runtime value, so the output does not import it
([ADR 0274](adr/0274-a-type-is-imported-by-name.md)).

`import "./start"` runs a module and binds no name. A path with an extension that is not
`.mochi`, such as `import "./index.css"`, names a host file: the output imports it in the
same place, and a build for WebAssembly is an error
([ADR 0273](adr/0273-an-import-for-effects.md)).

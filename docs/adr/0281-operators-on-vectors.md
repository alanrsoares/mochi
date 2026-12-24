# 0281 `+`, `-` and `*` work on vectors

- **Status:** Accepted
- **Date:** 2026-12-24
- **Extends:** [ADR 0161](0161-short-circuit-and-operator-resolution.md), [ADR 0171](0171-native-operators-in-both-backends.md)
- **Refs:** #344 (phase 2, shaders in Mochi), [ADR 0204](0204-inference-returns-marked-ast.md)

## Context

Each operator is one prelude function on `number`. A trial wrote a shader of Flappy Mochi in
Mochi, and `rgb(1, 0.66, 0.34) * 0.8` had to be `rgb(1, 0.66, 0.34)->scale3(0.8)`. The piece
had 22 lines in GLSL and 32 in Mochi. Mathematics on points and colours must read as
mathematics, or a shader in Mochi has no use. The same is true for a game that moves things on
a plane.

## Decision

**A vector is a closed record of numbers** with the fields `x, y`, `x, y, z` or `x, y, z, w`.
It needs no new type and no import. The name of its type is not important.

**`+`, `-`, `*` and the prefix `-` take vectors**, one field at a time:

| Operands | Result |
|---|---|
| two vectors with the same fields | a vector |
| a vector and a number, in either order | a vector; the number goes to each field |
| two numbers | a number |

**An operand of an unknown type is a number**, so `(a, b) => a + b` has the type that it had
before. Next to a vector, an unknown operand could be a number or a vector, and the compiler
does not guess: `(v: Vec3, k) => v * k` is an error that asks for the type of `k`.

An operator on a vector was always a type error, so no valid program changes. In the 1826
programs of `emit:snap`, no JavaScript and no TypeScript changed. A few error messages say
`number` where they had a type variable.

**Inference marks the call, and one pass writes it out.** The mark is in the `origin` of the
call, for example `op xyz vn`: the fields, and which operands are vectors.
`lowerVectors` in `infer/vectors.mochi` then makes one record for a whole tree of operators:

```mochi
let place = (p: Vec3, c: Vec3, k: number) => (p - c) * k + offset(k)
```

```js
const place = (p, c, k) => {
  const $v = offset(k);
  return { x: (p.x - c.x) * k + $v.x, y: (p.y - c.y) * k + $v.y, z: (p.z - c.z) * k + $v.z };
};
```

An operand that is not a name, a field path or a number gets a name first, so it runs once and
in order. All three backends use this pass, and it gives the types of its nodes to the wasm
backend (ADR 0249). A shader backend will read the mark and print `a + b`.

## Consequences

- A tree of operators makes one object and calls no helper.
- `add`, `sub`, `mul` and `negate` as functions are still on numbers, and so is a section such
  as `(* 2)`. Use a lambda with a type for a vector.
- A record type that is by chance `{ x: number, y: number }` has these operators too.
- A function cannot be generic over the size of a vector.

## Rejected

- **`/` on a vector and a number.** `v * (1 / k)` says the same. It can come later without a
  change to a program.
- **A type class, or an operator that a program defines.** Both make the type of `a + b`
  depend on more than its operands, and make inference slower for every program. Three
  vectors are all that shaders need.
- **The unknown operand takes the type of the other one.** `v * k` with a number `k` is as
  common as with a vector, so the guess would often be wrong, with an error in another place.
- **A runtime helper that looks at its operands.** Each `+` would make an object, and every
  program would pay for the test.

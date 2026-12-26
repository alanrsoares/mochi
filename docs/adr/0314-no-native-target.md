# 0314 Mochi programs have no native target

- **Status:** Accepted
- **Date:** 2026-12-26
- **Refs:** #289, [ADR 0225](0225-wasm-portable-host.md), [ADR 0231](0231-aot-release-binaries.md)

## Context

Mochi compiles to JavaScript, TypeScript, WebAssembly and GLSL. Issue #289 asked if a program should
also become a native binary, and how.

## Decision

There is no native target. A program runs where JavaScript or WebAssembly runs.

`mochi build --emit=wasm --portable` already writes a module that needs no JavaScript host. A person
can give that module to wasmtime, also to compile it ahead of time. Mochi does not test or document
that as a way to ship a program.

The release binaries of the `mochi` command are not a part of this decision (ADR 0231).

## What opens the question again

- A program that must run where neither JavaScript nor WebAssembly can.
- A plan for externs on such a host. An extern names JavaScript today, so a program with one has no
  portable module.

## Alternatives rejected

- **Support wasmtime officially.** It needs a build command, tests on each platform and a plan for
  externs, and no user has asked for it.
- **Emit Rust.** Rust has no garbage collector and no guaranteed tail calls, so it needs reference
  counting and a new backend.

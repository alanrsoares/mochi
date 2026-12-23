# 0274 A type is imported by name

- **Status:** Accepted
- **Date:** 2026-12-24
- **Extends:** [ADR 0046](0046-qualified-type-names.md)
- **Refs:** #324

## Context

`import { Shape } from "./shapes"` was an error: `'./shapes' has no export 'Shape'`. A
module could export a type, but an importer could only write it as `Shapes.Shape` after
`import * as Shapes`.

## Decision

A name in `import { … }` brings each thing with that name that the module exports: a
value, a constructor or a type.

**One name can bring two things.** `type User = User(string)` declares a type and a
constructor. `import { User }` brings both, as a file that declares them has both.

**A type has no runtime value.** The JS and the TypeScript output leave a name that is only
a type out of the value import. If no name is left, the import has no output. The
TypeScript output writes its own `import type` lines, as before. `import "./shapes"` is the
way to run a module for its effects ([ADR 0273](0273-an-import-for-effects.md)).

**A record type stands for its fields.** The importer reads the type as its module
does. A type that it mentions but the importer does not import, such as a private one, is
kept under a key that no source can spell. So `Point` in the importer can be another type
than the `Point` that the import mentions.

**An imported type counts as a declaration.** The file cannot declare a type with that name
too, unless the import also brings a constructor. Then the local type wins, as before. The
TypeScript output of that case has a name conflict that `tsc` reports, also as before.

In a `.d.ts`, the type prints with the name that the source uses, and the file has an
`import type` line for it. A name from `import { … }` wins over `Alias.Name`.

## Consequences

- Only the module that declares a type exports it. An importer cannot export it again.
- A record type that mentions itself keeps its own name inside. That name now has no
  prefix when the type comes through two modules. Before, a `.d.ts` could print
  `S.Tree` for an alias `S` that the file does not have.

## Rejected

- **`import type { … }`.** The compiler knows which names are types, so the word tells it
  nothing.

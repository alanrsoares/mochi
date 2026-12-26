# 0326 A plugin names the types that it makes

- **Status:** Accepted
- **Date:** 2026-12-27
- **Extends:** [ADR 0109](0109-bootstrap-ast-is-the-public-ast.md),
  [ADR 0144](0144-host-types-in-declarations.md)

## Context

A plugin makes types that no module declares: `Intent` and `Reaction` of re-reduced, and `VNode` of
JSX. A hook gave the text of some bindings, but not of a value such as `[<li/>]` or
`Intent.timeout(1, run)`. The `.d.ts` and the typed TypeScript then had a name without a declaration.

A module can declare a type with the same name. Inference knows a type by its name only, so a type
does not tell which of the two made it.

## Decision

- A plugin has `typeNames`: the TypeScript of each type that it makes. The printers read it from the
  index that also holds the names of ADR 0144, for the `.d.ts`, the typed TypeScript and the `.d.ts`
  of its JS hosts. The arguments of the type stay behind the name.
- The compiler uses `typeNames` only for a name that no module of the graph declares. Then the owner
  is certain. For another name, the output is as it was before this decision.
- When two plugins give different text for one name, the compiler uses neither, for the same reason.
- A text with a space, such as `string | number`, gets parentheses. A text that takes no arguments, such as
  `any`, is not used for a type with arguments: `VNode<number>` keeps its name.
- `dtsTypeNames` of the host wins over `typeNames`.
- A single file does not see the modules that it imports, so there each imported name counts as one that a
  module declares.
- `VNode` is `any`, as ADR 0055 decided for a component. `Intent` and `Reaction` are the types
  `IntentOf` and `ReactionOf` of `@mochi-lang/plugin-re-reduced/runtime`. A type `Intent` there would
  come with an import of the value `Intent`, and a module can declare its own type of that name.

## Consequences

- The declaration of an intent needs `@mochi-lang/plugin-re-reduced` in the project that reads it.
- An intent of the library, such as `Intent.timeout`, has `any` as the value of `custom`. It must fit
  where the intents of an application can be.

## Limits

- When a module of the graph declares `VNode`, `Intent` or `Reaction`, a value of the plugin's type
  prints with that bare name, as before. `tsc` can refuse it. A component stays `any`.
- A `.d.ts` still names a type of a module that the file does not import, without an import. This is
  true for a binding and for a type declaration. The name is not enough to find the module: two
  modules can declare it.

## Not chosen

- A map that each host passes, as for Preact. A host that forgets it gets a broken file.
- The text of an intent as a union in the plugin. It repeats the types of the library in each place.
- A mark in the type for its owner. A written `VNode` and the plugin's must stay one type, so each
  pass that compares names must know the mark.

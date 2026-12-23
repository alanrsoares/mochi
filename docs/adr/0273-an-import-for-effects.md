# 0273 An import for effects

- **Status:** Accepted
- **Date:** 2026-12-24
- **Refs:** #324

## Context

An app needs `import "./index.css"`, and there was no form for it. Programs put the
import in a JavaScript file beside the Mochi file. A Mochi module that only has effects
had the same problem: an import had to take a name from it.

## Decision

`import "<path>"` imports a file and binds no name.

**The node is `SImport` with no names.** `import {} from "./a"` means the same, and the
formatter writes it as `import "./a"`.

**The extension says what the path names.** A last segment with an extension that is not
`.mochi` is a host file: `"./index.css"`, `"./setup.js"`, `"pkg/theme.css"`. The output
has the path as it is in the source, and the graph does not read the file. Any other path
resolves as all imports do. A package path that resolves to a file that is not Mochi is
also a host file. `isHostFile` in `ast/externs.mochi` holds the rule.

**The import keeps its place.** JavaScript runs imports in source order, so the output
has them in source order.

**WebAssembly rejects a host file.** The module has nothing that can load it. The error is
at the import. A Mochi module is linked as before.

## Consequences

- A Mochi file whose name has a second dot needs its extension here:
  `import "./app.start.mochi"`.
- The compiler does not check that a host file exists. The bundler or the runtime does.
- TypeScript 6 and later check that an import for effects resolves. A project that emits
  TypeScript needs a declaration for `*.css`; `vite/client` has one.
- The host code asks the Mochi loader which modules a file imports. It had its own copy of
  the path rules.

## Rejected

- **A new node.** Each pass would get a case that does the same as `SImport`.
- **`extern import "./index.css"`.** A person knows the JavaScript form, and the extension
  already says what the file is.

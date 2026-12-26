// The Bun `.mochi` loader lives in `@mochi-lang/bun/plugin` (ADR 0108); re-exported so
// the ADR 0086 entry point keeps working.
export { compileMochiFile, compileMochiGraph, mochiPlugin } from "@mochi-lang/bun/plugin";

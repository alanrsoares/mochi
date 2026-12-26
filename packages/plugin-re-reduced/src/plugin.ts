/**
 * re-reduced DSL typing (ADR 0051, 0109). The hooks are written in Mochi:
 * `packages/compiler/src/extensions/plugins/re-reduced.mochi`.
 */
import type { CompilerPlugin } from "@mochi-lang/compiler/extensions";
import { inferReReducedCall, reReducedDts } from "@mochi-lang/compiler/extensions/vendor";

export const reReducedPlugin: CompilerPlugin = {
  name: "re-reduced",
  inferCall: inferReReducedCall,
  dtsBinding: (name, value, ty, api) => {
    const text = reReducedDts(name, value, ty, api);
    return text._tag === "Some" ? text.value : null;
  },
};

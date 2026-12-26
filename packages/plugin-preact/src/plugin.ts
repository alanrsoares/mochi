/**
 * Preact call-site typing (ADR 0015, 0109). The hook is written in Mochi:
 * `packages/compiler/src/extensions/plugins/preact.mochi`.
 */
import type { CompilerPlugin } from "@mochi-lang/compiler/extensions";
import { inferPreactCall } from "@mochi-lang/compiler/extensions/vendor";

export const preactPlugin: CompilerPlugin = {
  name: "preact",
  inferCall: inferPreactCall,
};

/** Declaration emit can name the host's VNode without changing typed TS emit. */
export const preactDtsTypeNames = { VNode: 'import("preact").VNode' } as const;

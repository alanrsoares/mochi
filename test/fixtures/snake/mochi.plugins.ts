/**
 * The vendor plugins of a snake app on the re-reduced surface. It was an example, and now it is
 * the input of `module-diagnostics.spec.ts` and of a formatter benchmark.
 *
 * `plugins` (also the default export) runs on the self-hosted core (ADR 0109),
 * for the build and every editor query (ADR 0123).
 */

import type { CompilerPlugin } from "@mochi-lang/compiler/extensions";
import { preactPlugin } from "@mochi-lang/plugin-preact";
import { reReducedPlugin } from "@mochi-lang/plugin-re-reduced";
import { styledCvaPlugin } from "@mochi-lang/plugin-styled-cva";

export const snakeVendorPlugins: CompilerPlugin[] = [
  styledCvaPlugin,
  preactPlugin,
  reReducedPlugin,
];

/** LSP contract: `default` or named `plugins`. */
export const plugins = snakeVendorPlugins;
export default plugins;

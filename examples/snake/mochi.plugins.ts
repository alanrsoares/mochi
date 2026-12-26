import type { CompilerPlugin } from "@mochi-lang/compiler/extensions";
import { reReducedPlugin } from "@mochi-lang/plugin-re-reduced";

/** The build, `bun test` and the editor read this list. */
export const plugins: CompilerPlugin[] = [reReducedPlugin];
export default plugins;

import type { CompilerPlugin } from "@mochi-lang/compiler/extensions";
import { docsVendorPlugins } from "../../apps/docs/mochi.plugins";
import { snakeVendorPlugins } from "../../test/fixtures/snake/mochi.plugins";

/**
 * Vendor plugins per app tree (`apps/docs`, `test/fixtures/snake`), for the
 * self-hosted core. Other targets stay core-only (returning `undefined`).
 */
export const vendorPluginsFor = (fileOrDir: string): readonly CompilerPlugin[] | undefined => {
  if (fileOrDir.includes("apps/docs")) return docsVendorPlugins;
  if (fileOrDir.includes("test/fixtures/snake")) return snakeVendorPlugins;
  return undefined;
};

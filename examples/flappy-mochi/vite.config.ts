import path from "node:path";
import { mochiWorkspaceAliases } from "@mochi/vite-plugin/workspace-aliases";
import { defineConfig } from "vite";

export default defineConfig({
  // Relative addresses, so that the docs site can serve the build from any folder.
  base: "./",
  resolve: { alias: [...mochiWorkspaceAliases(path.resolve(import.meta.dirname, "../.."))] },
});

import { reReducedPlugin } from "@mochi-lang/plugin-re-reduced";
import { mochiPlugin } from "@mochi-lang/vite-plugin";
import { defineConfig } from "vite";

export default defineConfig({
  // Relative addresses, so that the docs site can serve the build from any folder.
  base: "./",
  plugins: [mochiPlugin({ plugins: [reReducedPlugin] })],
});

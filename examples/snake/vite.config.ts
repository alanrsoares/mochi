import { mochiPlugin } from "@mochi-lang/vite-plugin";
import { defineConfig } from "vite";
import { plugins } from "./mochi.plugins";

export default defineConfig({
  // Relative addresses, so that the docs site can serve the build from any folder.
  base: "./",
  plugins: [mochiPlugin({ plugins })],
});

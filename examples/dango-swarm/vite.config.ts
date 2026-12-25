import { mochiPlugin } from "@mochi/vite-plugin";
import { defineConfig } from "vite";

export default defineConfig({
  // Relative addresses, so that the docs site can serve the build from any folder.
  base: "./",
  plugins: [mochiPlugin()],
});

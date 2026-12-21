import { readFileSync } from "node:fs";

/** The portable host's Mochi source. The release build embeds it (`scripts/build-release.ts`). */
export const portableHostSource = (): string =>
  readFileSync(new URL("./portable-host.mochi", import.meta.url), "utf8");

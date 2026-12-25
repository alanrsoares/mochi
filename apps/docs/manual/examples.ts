/** The example apps that run in the docs. As a script, builds them into `public/examples/`. */
import { join } from "node:path";

const root = join(import.meta.dirname, "../../..");

/** Folder in `examples/` to title. An app here must run without a server. */
export const exampleTitles: Readonly<Record<string, string>> = {
  "flappy-mochi": "Flappy Mochi",
  "dango-swarm": "Dango Swarm",
};

if (import.meta.main)
  for (const name of Object.keys(exampleTitles)) {
    const outDir = join(root, "apps/docs/public/examples", name);
    await Bun.$`bun run build --outDir ${outDir} --emptyOutDir --logLevel warn`
      .cwd(join(root, "examples", name))
      .quiet();
    console.error(`built the example ${name}`);
  }

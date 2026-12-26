/** Writes the landing page and the manual. A problem in the text of a page fails the run. */
import "@mochi-lang/bun/preload";
import { match } from "@onrails/pattern";
import { repoPath } from "../../../scripts/lib";

// The preload must be in place before the first `.mochi` import.
const { writeSite } = await import("./site.mochi");

match(await writeSite(repoPath("apps/docs"))())
  .with({ _tag: "Ok" }, ({ value }) => console.error(`wrote ${value} pages`))
  .with({ _tag: "Err" }, ({ error }) => {
    console.error(error.message);
    process.exitCode = 1;
  })
  .exhaustive();

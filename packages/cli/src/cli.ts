#!/usr/bin/env bun
/**
 * Starts the `mochi` command. It is `cli.mochi`, compiled into a bundle by
 * `bun run seed:bundle` (ADR 0336), so a start does not need the loader of Mochi files.
 */

// The reader of a pipe, such as `head`, can close it before the end. That is no error.
for (const stream of [process.stdout, process.stderr])
  stream.on("error", (cause: NodeJS.ErrnoException) => {
    if (cause.code !== "EPIPE") throw cause;
  });

await import("./cli.bundle.mjs");

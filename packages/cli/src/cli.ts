#!/usr/bin/env bun
/**
 * Starts the `mochi` command. It is `cli.mochi`, compiled into a bundle by
 * `bun run seed:bundle` (ADR 0336), so a start does not need the loader of Mochi files.
 */
import "./cli.bundle.mjs";

/**
 * The place of an assertion that fails (ADR 0338). The loader imports this file into a module
 * that names an assertion, so it is in the package of the loader and always fits it.
 */

import { readFileSync } from "node:fs";

/** One frame, `offset` of `path`, so Bun shows that line of the source. */
const frameOf = (path: string, offset: number): string | null => {
  try {
    const before = readFileSync(path, "utf8").slice(0, offset);
    const col = offset - before.lastIndexOf("\n");
    return `    at spec (${path}:${before.split("\n").length}:${col})`;
  } catch {
    return null;
  }
};

/** A generator throws with no frame of its own. After `throw`, Bun shows this file too. */
const raise = (failure: unknown): unknown =>
  (function* () {
    yield;
  })().throw(failure);

/**
 * An assertion that a program names at `offset` of `path`. A call in tail position has no
 * frame in the stack, so the place comes from the compiler.
 */
export const $placed = <F>(assertion: F, path: string, offset: number): F => {
  if (typeof assertion !== "function") return assertion;
  const call = (...args: readonly unknown[]): unknown => {
    let result: unknown;
    try {
      result = assertion(...args);
    } catch (cause) {
      const frame = cause instanceof Error ? frameOf(path, offset) : null;
      if (cause instanceof Error && frame !== null)
        cause.stack = `${cause.name}: ${cause.message}\n${frame}`;
      return raise(cause);
    }
    return $placed(result, path, offset);
  };
  return call as F;
};

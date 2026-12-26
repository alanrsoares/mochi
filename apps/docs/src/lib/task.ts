/**
 * Prelude-shaped Task (ADR 0006) — a lazy thunk yielding the compiler
 * runtime's canonical `Result`. Building a Task runs no effect; calling it
 * (or `Task.run` on the mochi side) fires it.
 *
 * This is the one sanctioned `Promise`-of-`Result` in the repo: it mirrors the
 * mochi prelude's `Task<A, E>` runtime shape, which `ResultAsync` does not. The
 * aliased import keeps that intent explicit.
 */
import type { Result, Task } from "@mochi-lang/compiler/runtime";

export { err, ok } from "@onrails/result";
export type { Result, Task };

/** The value of `task`. Its error is thrown, for a script or a test that must stop there. */
export const runTask = async <A, E>(task: Task<A, E>): Promise<A> => {
  const result = await task();
  if (result._tag === "Err") throw new Error("the task failed", { cause: result.error });
  return result.value;
};

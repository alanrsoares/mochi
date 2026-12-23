/**
 * The compiler of the page: a worker, or the same compile on the page where there are
 * no workers. The page loads the compiler only for that second case.
 *
 * `compile` returns a Mochi `Task` (ADR 0006); `compile(source)()` starts it.
 */
import { err, type Result, type Task } from "../task";
import type { CompileWorkerRequest, CompileWorkerResponse } from "./compile.worker";
import type { PlaygroundCompileErr, PlaygroundCompileOk } from "./compile-sync";

type CompileTask = Task<PlaygroundCompileOk, PlaygroundCompileErr>;
type Settle = (result: Result<PlaygroundCompileOk, PlaygroundCompileErr>) => void;

export type PlaygroundCompiler = {
  compile: (source: string) => CompileTask;
  dispose: () => void;
};

/** How long a program can run in the worker, which gives the WebAssembly view. */
const RUN_LIMIT_MS = 3000;

const compileOnPage =
  (source: string): CompileTask =>
  async () =>
    (await import("./compile-sync")).compileSyncTask(source)();

export const createPlaygroundCompiler = (runLimitMs = RUN_LIMIT_MS): PlaygroundCompiler => {
  let seq = 0;
  let worker: Worker | null = null;
  let canWork = typeof Worker !== "undefined";
  let runTimer: ReturnType<typeof setTimeout> | undefined;
  const pending = new Map<number, Settle>();

  /** Ends the worker and every compile that waits for it. The next compile gets a new one. */
  const stop = (message: string): void => {
    clearTimeout(runTimer);
    worker?.terminate();
    worker = null;
    for (const settle of pending.values()) settle(err({ message, ms: 0 }));
    pending.clear();
  };

  const start = (): Worker => {
    const next = new Worker(new URL("./compile.worker.ts", import.meta.url), { type: "module" });
    next.onmessage = ({ data }: MessageEvent<CompileWorkerResponse>) => {
      clearTimeout(runTimer);
      if ("running" in data) {
        runTimer = setTimeout(
          () => stop("The program did not finish. Look for a loop that has no end."),
          runLimitMs,
        );
        return;
      }
      pending.get(data.id)?.(data.result);
      pending.delete(data.id);
    };
    next.onerror = () => {
      canWork = false;
      stop("The compiler could not start in the background. Run the source again.");
    };
    return next;
  };

  return {
    compile: (source) => () => {
      if (!canWork) return compileOnPage(source)();
      worker ??= start();
      seq += 1;
      const request: CompileWorkerRequest = { id: seq, source };
      return new Promise((resolve) => {
        pending.set(request.id, resolve);
        worker?.postMessage(request);
      });
    },
    dispose: () => stop("The compile was cancelled."),
  };
};

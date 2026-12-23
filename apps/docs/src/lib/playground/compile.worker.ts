/// <reference lib="webworker" />
/** Keeps the compiler off the thread of the page. */
import type { Result } from "../task";
import {
  compileSyncTask,
  type PlaygroundCompileErr,
  type PlaygroundCompileOk,
} from "./compile-sync";

export type CompileWorkerRequest = { id: number; source: string };

export type CompileWorkerResponse =
  | { id: number; running: true }
  | { id: number; result: Result<PlaygroundCompileOk, PlaygroundCompileErr> };

const ctx: DedicatedWorkerGlobalScope = self as unknown as DedicatedWorkerGlobalScope;
const post = (response: CompileWorkerResponse): void => ctx.postMessage(response);

ctx.onmessage = async (event: MessageEvent<CompileWorkerRequest>) => {
  const { id, source } = event.data;
  post({ id, result: await compileSyncTask(source, () => post({ id, running: true }))() });
};

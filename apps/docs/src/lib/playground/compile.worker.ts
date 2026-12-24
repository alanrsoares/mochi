/// <reference lib="webworker" />
/** Keeps the compiler off the thread of the page. */
import type { Result } from "../task";
import { compileSource, type Emit } from "./compile.mochi";
import type { Failure } from "./problem.mochi";

export type CompileWorkerRequest = { id: number; source: string };

export type CompileWorkerResponse =
  | { id: number; running: true }
  | { id: number; result: Result<Emit, Failure> };

const ctx: DedicatedWorkerGlobalScope = self as unknown as DedicatedWorkerGlobalScope;
const post = (response: CompileWorkerResponse): void => ctx.postMessage(response);

ctx.onmessage = async (event: MessageEvent<CompileWorkerRequest>) => {
  const { id, source } = event.data;
  post({ id, result: await compileSource(source, () => post({ id, running: true }))() });
};

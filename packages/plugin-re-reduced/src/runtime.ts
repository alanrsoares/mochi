/**
 * Runtime seam for `@mochi-lang/plugin-re-reduced` — the JS side of
 * `container.mochi`.
 *
 * Two jobs the host library cannot do for us:
 *
 * 1. **`Intent.query` takes a mochi `Task`.** re-reduced's `query` wants
 *    `run: (signal) => Promise<T>` and reports failure through `onError`,
 *    while a mochi `Task a b` is a thunk returning `Promise<Result<a, b>>`
 *    (ADR 0006) — success and failure in one value. The adapter runs the task
 *    and routes each arm, so the mochi side keeps writing `Task`s.
 * 2. **`query` ships no interpreter.** Interpreters are not defaulted: an
 *    intent whose `kind` has no entry throws. `queryInterpreter` runs the
 *    fetch under the container's `AbortSignal`; `defaultInterpreters` bundles
 *    it with the ones the library does ship, so a container that only uses the
 *    builtin intents needs no registry of its own.
 */

import type { Option, Task } from "@mochi-lang/compiler/runtime";
import { fromHost, type Json } from "@mochi-lang/json/runtime";
import {
  type BuiltinIntent,
  readStored as coreReadStored,
  type InterpCtx,
  makeStorageInterpreter,
  makeStorageRemoveInterpreter,
  type QueryIntent,
  query,
  type Reaction,
  type StorageRemoveIntent,
  storageRemove,
  storageSet,
  timeout,
  timeoutInterpreter,
} from "@re-reduced/core";

/** The mochi-facing spec for `Intent.query`. */
type QuerySpec<A, B> = {
  readonly key: readonly unknown[];
  readonly task: Task<A, B>;
  readonly onOk: (data: A) => unknown;
  readonly onErr: (error: B) => unknown;
};

/**
 * The intent vocabulary, bound as one namespace so the plugin can claim
 * `Intent.*` as a member target instead of owning bare `query` / `timeout` /
 * `storageSet` / `storageRemove` — names far too common to take from every consumer.
 */
export const Intent = {
  /** `query` over a mochi `Task`; the `Err` arm becomes `onError`. */
  query: <A, B>(spec: QuerySpec<A, B>): QueryIntent =>
    query<A>({
      key: spec.key,
      // The task is already the whole request; re-reduced aborts by ignoring
      // a settled promise, and `queryInterpreter` below drops late results.
      run: async () => {
        const result = await spec.task();
        if (result._tag === "Err") throw result.error;
        return result.value;
      },
      onData: (data) => {
        spec.onOk(data);
      },
      onError: (error) => {
        spec.onErr(error as B);
      },
    }),
  timeout: (ms: number, run: () => unknown) =>
    timeout(ms, () => {
      run();
    }),
  storageSet: (key: string, value: unknown) => storageSet(key, value),
  storageRemove: (key: string) => storageRemove(key),
  /** An intent of the application; `interpretersWith` runs its value. */
  custom: <A>(value: A): CustomIntent<A> => ({ kind: "custom", value }),
};

type CustomIntent<A> = { readonly kind: "custom"; readonly value: A };

/**
 * An intent in the declaration of a Mochi module. `Run` takes the value of `Intent.custom`.
 * The name is not `Intent`: a module that imports that value can declare its own type `Intent`.
 */
export type IntentOf<Run> =
  | BuiltinIntent
  | StorageRemoveIntent
  | CustomIntent<OwnValue<ValueOf<Run>>>;

type ValueOf<Run> = Run extends (value: infer Value) => void ? Value : never;

/** An intent of the library has the value `unknown`, and it must fit where a `Sound` can be. */
// biome-ignore lint/suspicious/noExplicitAny: `never` here refuses a generic value
type OwnValue<A> = unknown extends A ? any : A;

/** One reaction of a container, as a declaration names it; `Own` is `undefined` for none. */
export type ReactionOf<Own> = Reaction<
  unknown,
  unknown,
  BuiltinIntent | StorageRemoveIntent | ([Own] extends [undefined] ? never : CustomIntent<Own>)
>;

/**
 * Interpret a `query` intent: run it under the container's signal and drop the
 * result if the container tore down mid-flight, so a late response cannot
 * dispatch into a destroyed store.
 */
export const queryInterpreter = <A>(intent: QueryIntent, ctx: InterpCtx<A>): void => {
  const controller = new AbortController();
  const abort = () => controller.abort();
  ctx.signal.addEventListener("abort", abort, { once: true });
  void intent
    .run(controller.signal)
    .then((data) => {
      if (!ctx.signal.aborted) intent.onData(data);
    })
    .catch((error: unknown) => {
      if (!ctx.signal.aborted) intent.onError?.(error);
    });
};

/** Every builtin intent kind covered — pass as `useContainer`'s `interpreters`. */
export const defaultInterpreters = {
  query: queryInterpreter,
  timeout: timeoutInterpreter,
  storageSet: makeStorageInterpreter(),
  storageRemove: makeStorageRemoveInterpreter(),
};

/** `defaultInterpreters`, and `run` for the value of each `Intent.custom`. */
export const interpretersWith = <A>(run: (value: A) => void) => ({
  ...defaultInterpreters,
  custom: (intent: CustomIntent<A>): void => {
    run(intent.value);
  },
});

/** The library's `readStored` with a Mochi decoder. */
export const readStored = <A>(key: string, decode: (json: Json) => Option<A>): Option<A> => {
  const value = coreReadStored(key);
  return value === undefined ? { _tag: "None" } : decode(fromHost(value));
};

import type { HostPlugin } from "../infer/host-types.ts";

/**
 * The knobs the self-hosted core takes: `open` selects open-world inference (a
 * file's own `"use open"` directive still wins), `runtime` inlines prelude
 * helpers, `docs` keeps `///` comments in the emitted text, and `moduleExt` is
 * the suffix rewritten onto relative import paths. Mirrors the non-plugin
 * `CompileOptions` in `./compile.ts`.
 *
 * `strictEntry` is an editor policy rather than a compiler one: dependencies
 * always honour their own `"use open"`, but under it the graph entry takes
 * `open` verbatim, so a typo in a host-global-heavy file is still reported
 * (`../../dx/src/diagnostics.ts` does the same on its TypeScript path).
 *
 * `plugins` is the host's plugin list, with the same meaning as the TypeScript
 * `CompileOptions.plugins` (ADR 0011): omitted = builtins (JSX on), `[]` = hard
 * opt-out, otherwise builtins then the list (ADR 0109).
 */
export type CompilerOptions = {
  open: boolean;
  runtime: boolean;
  docs: boolean;
  moduleExt: string;
  strictEntry: boolean;
  plugins?: readonly CompilerPlugin[];
  /** Host type spellings used only by declaration emit. Local type names win. */
  dtsTypeNames?: Readonly<Record<string, string>>;
  /**
   * Functions of the module `from` that must know where a program names them (ADR 0338).
   * A graph prints `f` as `$placed(f, path, offset)`, with `$placed` from the module `placed`.
   */
  sites?: { from: string; names: string[]; placed: string };
};

export type CompilerOption<T> = { _tag: "Some"; value: T } | { _tag: "None" };

type SomeOf<O> = O extends { _tag: "Some"; value: infer T } ? T : never;

/**
 * `packages/compiler/src/extensions/plugin.mochi`'s `HostPlugin`, as the seed reads it. Generated into
 * `host-types.d.ts` by the freeze; every hook type below is derived from it, so
 * a hook signature changed in Mochi is a type error here (ADR 0109).
 */
export type SeedPlugin = HostPlugin;

/** The hook a seed plugin field holds, unwrapped from its `Option`. */
type SeedHook<K extends keyof SeedPlugin> = SomeOf<SeedPlugin[K]>;

/** A seed hook as hosts write it: `null` in place of `None`, `T` for `Some(T)`. */
type Nullable<F> = F extends (...args: infer A) => infer R
  ? (...args: A) => SomeOf<R> | null
  : never;

/** `Ok(None)` falls through to the next hook; `Ok(Some(…))` claims the tokens. */
export type CompilerParseHook = SeedHook<"parse">;

/** Parses the expression at `pos`, returning it and the next position. */
export type CompilerParseExpr = Parameters<CompilerParseHook>[2];

/** Parse-hook failure: parse diagnostics carry no help or suggestions. */
export type CompilerHookErr = Extract<ReturnType<CompilerParseHook>, { _tag: "Err" }>["error"];

/** `Ok(None)` falls through; `Ok(Some([ty, st]))` types the call. */
export type CompilerInferCallHook = SeedHook<"inferCall">;

/** A rewritten node for the printer to lay out, or `null` to leave it alone. */
export type CompilerFormatHook = Nullable<SeedHook<"format">>;

/**
 * A binding's `.d.ts` type text, or `null` for the inferred one. Takes the
 * binding's name, value, inferred type, and a `TsApi` that renders a type as
 * the core would.
 */
export type CompilerDtsBindingHook = Nullable<SeedHook<"dtsBinding">>;

/** What a completion item is, for the editor's icon. */
export type CompletionKind = "value" | "member" | "field" | "method" | "literal" | "type" | "ctor";

export type CompletionItem = { label: string; kind: CompletionKind; detail?: string };

/** Context for a `completeMembers` hook: the receiver name and the typed prefix after `.`. */
export type CompleteMemberApi = { receiver: string; prefix: string };

/**
 * Members after `receiver.` when the core has none (opaque host externs like
 * `tw`). `null` falls through; the first non-null answer wins, in list order.
 */
export type CompleteMemberHook = (api: CompleteMemberApi) => CompletionItem[] | null;

/**
 * A host plugin over the self-hosted core (ADR 0109). Every hook is optional;
 * `toSeedPlugins` turns the record into the seed's `Option`-shaped `Plugin`.
 * `bindingType` and `formatDoc` stay builtin-only (the JSX plugin's ADR 0055
 * rendering and tag re-fold, ADR 0112). `completeMembers` is host-only: the
 * editor calls it, and the seed never sees it.
 */
export type CompilerPlugin = {
  name: string;
  parse?: CompilerParseHook;
  inferCall?: CompilerInferCallHook;
  format?: CompilerFormatHook;
  dtsBinding?: CompilerDtsBindingHook;
  completeMembers?: CompleteMemberHook;
  /** The TypeScript of each type that `inferCall` makes and no module declares (ADR 0326). */
  typeNames?: Readonly<Record<string, string>>;
};

/** The options record as the seed reads it: `plugins` is an `Option`. */
export type SeedOptions = Omit<CompilerOptions, "plugins" | "dtsTypeNames"> & {
  plugins: CompilerOption<SeedPlugin[]>;
  dtsTypeNames: Map<string, string>;
};

const none: { _tag: "None" } = { _tag: "None" };
const some = <T>(value: T): CompilerOption<T> => ({ _tag: "Some", value });
const optionOf = <T>(value: T | undefined): CompilerOption<T> =>
  value === undefined ? none : some(value);
const nullable =
  <A extends unknown[], R>(hook: (...args: A) => R | null) =>
  (...args: A): CompilerOption<R> => {
    const out = hook(...args);
    return out === null ? none : some(out);
  };

const toSeedPlugin = (plugin: CompilerPlugin): SeedPlugin => ({
  name: plugin.name,
  parse: optionOf(plugin.parse),
  inferCall: optionOf(plugin.inferCall),
  format: optionOf(plugin.format && nullable(plugin.format)),
  formatDoc: none,
  dtsBinding: optionOf(plugin.dtsBinding && nullable(plugin.dtsBinding)),
  bindingType: none,
  typeNames: Object.entries(plugin.typeNames ?? {}),
});

/** The seed's `pluginsOpt`: omitted = builtins, `[]` = hard opt-out. */
export const toSeedPlugins = (
  plugins: readonly CompilerPlugin[] | undefined,
): CompilerOption<SeedPlugin[]> => (plugins === undefined ? none : some(plugins.map(toSeedPlugin)));

export const toSeedOptions = ({
  plugins,
  dtsTypeNames,
  ...rest
}: CompilerOptions): SeedOptions => ({
  ...rest,
  plugins: toSeedPlugins(plugins),
  dtsTypeNames: new Map(Object.entries(dtsTypeNames ?? {})),
});

/** Strict inference, docstrings retained, `.js` siblings, directive in charge. */
export const defaultOptions: CompilerOptions = {
  open: false,
  runtime: true,
  docs: true,
  moduleExt: ".js",
  strictEntry: false,
};

/** What editor queries use: the entry is judged strictly. */
export const editorOptions: CompilerOptions = {
  ...defaultOptions,
  strictEntry: true,
};

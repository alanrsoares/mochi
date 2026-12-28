// Host glue for wasm modules that use strings (ADR 0173), externs (ADR 0175)
// or exports that convert their values (ADR 0180).
//
// A module that uses strings imports the JS String Builtins (`wasm:js-string`)
// and one global per string literal from the module named `'`. Its `show` and
// the rest of `Str` import helpers from `mochi:host`, and an extern
// `global "X" "y"` imports `y` from `mochi:global:X`. The other extern
// conventions (ADR 0216) import from `mochi:<kind>:<target>`, and
// `wasmImports` makes each from its module name, as the JS backend's
// `genExtern` does. A `new "pkg" "C"` imports `C` from `mochi:new:pkg`: the
// host loads `pkg` and gives `newImports` of it. An extern with `try`, `nullable`
// or `curried` (ADR 0293) imports from `mochi:<words>:<module>`, and
// `wasmImports` applies the words to the host that `<module>` names.
// Bun and Node compile it with `wasmCompileOptions`, so the engine supplies the
// builtins and the literals. A host that cannot pass compile options, such as
// a Cloudflare Worker that imports a precompiled module, gets the same values
// from `wasmImports`. An engine with the builtins ignores those entries.

import { preludeJsDefs, runtimeDeps } from "../prelude/js-defs.gen.ts";
import {
  _compare,
  _host,
  _opt,
  _Regex_find,
  _Regex_findAll,
  _Regex_make,
  _Regex_parse,
  _Regex_replace,
  _Regex_replaceWith,
  _Regex_test,
  _Task_all,
  _Task_fromPromise,
  _Task_race,
  _try,
  eq,
  show,
} from "../prelude/runtime.ts";

// JSPI (ADR 0215): TypeScript's lib does not declare it yet.
type Jspi = {
  Suspending?: new (f: (...args: never[]) => unknown) => WebAssembly.ImportValue;
  promising: (f: unknown) => (...args: unknown[]) => Promise<unknown>;
};
type JsTask = (signal?: AbortSignal) => Promise<unknown>;

/** `WebAssembly.Module` options that turn on the builtins and the literals. */
export const wasmCompileOptions = {
  builtins: ["js-string"],
  importedStringConstants: "'",
} as const;

type WasmCompileOptions = typeof wasmCompileOptions;
// TypeScript's lib does not declare the compile options argument yet.
type ModuleWithOptions = new (
  bytes: BufferSource,
  options: WasmCompileOptions,
) => WebAssembly.Module;

/** `bytes` compiled with `wasmCompileOptions`. */
export const wasmModule = (bytes: BufferSource): WebAssembly.Module =>
  new (WebAssembly.Module as unknown as ModuleWithOptions)(bytes, wasmCompileOptions);

type AnyFn = (...args: unknown[]) => unknown;
type AnyCtor = new (...args: unknown[]) => unknown;
type Obj = Record<string, unknown>;

/** The function for an extern import of `module`, as the JS backend's. */
const externImport = (module: string, name: string): AnyFn | undefined => {
  const at = module.indexOf(":", 6);
  if (!module.startsWith("mochi:") || at < 0) return undefined;
  const kind = module.slice(6, at);
  const key = module.slice(at + 1);
  const host = () => Reflect.get(globalThis, key) as Obj;
  switch (kind) {
    case "get":
      return (r) => (r as Obj)[key];
    case "set":
      return (r, v) => {
        (r as Obj)[key] = v;
        return v;
      };
    case "send":
      return (r, ...a) => ((r as Obj)[key] as AnyFn).apply(r, a);
    case "new":
      return name === "" ? (...a) => new (host() as unknown as AnyCtor)(...a) : undefined;
    case "variadic":
      return (a) =>
        name === ""
          ? (host() as unknown as AnyFn)(...(a as unknown[]))
          : (host()[name] as AnyFn)(...(a as unknown[]));
    case "get_index":
      return (r, k) => (r as Obj)[k as string];
    case "set_index":
      return (r, k, v) => {
        (r as Obj)[k as string] = v;
        return v;
      };
    default:
      return undefined;
  }
};

/**
 * The import `mochi:<words>:<base>`, or `undefined` when its module is not in
 * `hosts` or has no such name. A `try` holds the read of a global too, because a
 * read of `localStorage` can throw.
 */
const wordedImport = (
  { module, name, kind }: WebAssembly.ModuleImportDescriptor,
  hosts: WebAssembly.Imports,
): unknown => {
  const [, list = "", base = ""] = /^mochi:([a-z ]+):(.*)$/s.exec(module) ?? [];
  const words = list.split(" ");
  if (!words.some((w) => w === "try" || w === "nullable" || w === "curried")) return undefined;
  const made = externImport(base, name);
  const target = base.startsWith("mochi:global:") ? base.slice(13) : undefined;
  if (made === undefined && target === undefined && !(name in (hosts[base] ?? {})))
    return undefined;
  const call = (args: unknown[]): unknown => {
    const scope = (target === undefined ? hosts[base] : globalThis) as Obj;
    const owner = target === undefined || name === "" ? scope : (scope[target] as Obj);
    const host = made ?? owner[name === "" && target !== undefined ? target : name];
    if (kind !== "function") return host;
    return words.includes("curried") && args.length > 0
      ? args.reduce((f, a) => (f as AnyFn)(a), host)
      : (host as AnyFn).apply(target === undefined ? undefined : owner, args);
  };
  const run = (...args: unknown[]): unknown => {
    const value = () => (words.includes("nullable") ? _opt(call(args)) : call(args));
    return words.includes("try") ? _try(value) : value();
  };
  return kind === "function" ? run : run();
};

/** The imports of `mochi:new:<pkg>` from `pkg`'s namespace: each class constructed. */
export const newImports = (ns: object): WebAssembly.ModuleImports =>
  Object.fromEntries(
    Object.entries(ns).map(([k, C]) => [k, (...a: unknown[]) => new (C as AnyCtor)(...a)]),
  );

/**
 * The import object for `mod`. Its one free reference is the runtime's
 * `show`, so a host that runs elsewhere (a Worker) embeds `wasmImportsSource`.
 * `hosts` has the modules of a program's other externs, by the name that each
 * extern gives.
 */
export const wasmImports = (
  mod: WebAssembly.Module,
  hosts: WebAssembly.Imports = {},
): WebAssembly.Imports => {
  const literals: WebAssembly.ModuleImports = Object.create(null);
  // Each closure that crossed, with its one JS function, and the reverse.
  const fnOf = new WeakMap<object, AnyFn>();
  const cloOf = new WeakMap<AnyFn, object>();
  // The function of one argument that a host gets for a closure.
  const oneOf = new WeakMap<object, AnyFn>();
  // The functions that `callback` made: `cloOf` has those of a host too.
  const ours = new WeakSet<AnyFn>();
  const linkClosure = (clo: object, f: AnyFn): void => {
    fnOf.set(clo, f);
    cloOf.set(f, clo);
  };
  const globals: WebAssembly.Imports = Object.create(null);
  for (const imp of WebAssembly.Module.imports(mod)) {
    const made = externImport(imp.module, imp.name) ?? wordedImport(imp, hosts);
    if (made !== undefined) {
      globals[imp.module] ??= Object.create(null);
      (globals[imp.module] as WebAssembly.ModuleImports)[imp.name] =
        made as WebAssembly.ImportValue;
    }
    if (imp.module === "'")
      literals[imp.name] = new WebAssembly.Global({ value: "externref" }, imp.name);
    if (imp.module.startsWith("mochi:global:")) {
      const target: unknown = Reflect.get(globalThis, imp.module.slice(13));
      const value: unknown = imp.name === "" ? target : Reflect.get(Object(target), imp.name);
      globals[imp.module] ??= Object.create(null);
      (globals[imp.module] as WebAssembly.ModuleImports)[imp.name] =
        typeof value === "function" ? value.bind(target) : value;
    }
  }
  return {
    ...globals,
    "wasm:js-string": {
      length: (s: string) => s.length,
      test: (x: unknown) => (typeof x === "string" ? 1 : 0),
      charCodeAt: (s: string, i: number) => s.charCodeAt(i),
      substring: (s: string, a: number, b: number) => s.substring(a, b),
      concat: (a: string, b: string) => a + b,
      equals: (a: string, b: string) => (a === b ? 1 : 0),
      compare: (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0),
      fromCharCode: (n: number) => String.fromCharCode(n),
    },
    "'": literals,
    "mochi:host": {
      showNumber: (n: number) => String(n),
      // Also a union's or a host value, which is not always a string (ADR 0217, 0219).
      showString: show,
      // `show` on a compound value, converted as an export's (ADR 0209).
      show,
      toUpper: (s: string) => s.toUpperCase(),
      toLower: (s: string) => s.toLowerCase(),
      trim: (s: string) => s.trim(),
      indexOf: (s: string, p: string, from: number) => s.indexOf(p, from),
      replaceAll: (s: string, find: string, repl: string) => s.replaceAll(find, () => repl),
      toNumber: (s: string) => Number(s),
      // A `Regex` is a `RegExp` of the host (ADR 0299).
      regexMake: _Regex_make,
      regexParse: _Regex_parse,
      regexTest: _Regex_test,
      regexFind: _Regex_find,
      regexFindAll: _Regex_findAll,
      regexReplace: _Regex_replace,
      regexReplaceWith: _Regex_replaceWith,
      // An export's values cross as the JS backend's values (ADR 0180).
      objNew: () => ({}),
      objSet: (o: Record<string, unknown>, k: string, v: unknown) => {
        // An assignment to `__proto__` sets the prototype, and not a key.
        if (k === "__proto__")
          Object.defineProperty(o, k, {
            value: v,
            enumerable: true,
            configurable: true,
            writable: true,
          });
        else o[k] = v;
      },
      objGet: (o: Record<string, unknown>, k: string) => o[k],
      // Whether an optional field is absent, as `_opt` of the runtime reads it (ADR 0323).
      isNil: (v: unknown) => v == null,
      // A record's build order as base-16 digits, the first key lowest (ADR 0239).
      keyOrder: (o: Record<string, unknown>, labels: string) => {
        const ls = labels.split("\n");
        return Object.keys(o).reduceRight((n, k) => {
          const i = ls.indexOf(k);
          return i < 0 ? n : n * 16 + i + 1;
        }, 0);
      },
      // The same object with its keys in such an order.
      inOrder: (o: Record<string, unknown>, labels: string, order: number) => {
        const ls = labels.split("\n");
        const keys: string[] = [];
        for (let n = order; n >= 1; n = Math.floor(n / 16)) keys.push(ls[(n % 16) - 1]!);
        // A host object can have a field that `keyOrder` does not see, such as a getter.
        const all = new Set([...keys, ...Object.keys(o)]);
        return Object.fromEntries([...all].map((k) => [k, o[k]]));
      },
      setOf: (members: unknown[]) => new Set(members),
      mapOf: (parts: unknown[]) => {
        const m = new Map<unknown, unknown>();
        for (let i = 0; i < parts.length; i += 2) m.set(parts[i], parts[i + 1]);
        return m;
      },
      arrNew: () => [],
      arrPush: (a: unknown[], v: unknown) => {
        a.push(v);
      },
      arrLen: (a: unknown[]) => a.length,
      arrAt: (a: unknown[], i: number) => a[i],
      unit: () => undefined,
      boxNum: (n: number) => n,
      unboxNum: (n: number) => n,
      boxBool: (b: number) => b !== 0,
      unboxBool: (b: unknown) => (b ? 1 : 0),
      // A mixed union's JS value, as the JS backend runs it (ADR 0218).
      eqAny: (a: unknown, b: unknown) => (eq(a, b) ? 1 : 0),
      compareAny: (a: unknown, b: unknown) => _compare(a, b),
      // Such a value as a key: NaN is itself, and `-0` is `0`. A number has a hash.
      sameKey: (a: unknown, b: unknown) => (Object.is(a, b) || eq(a, b) ? 1 : 0),
      storeKey: (v: unknown) => (v === 0 ? 0 : v),
      numOrZero: (v: unknown) => (typeof v === "number" ? v : 0),
      jsString: (v: unknown) => `${v}`,
      // A wasm closure as a JS function (ADR 0296): its type's wrapper takes
      // the closure and one JS value. The function of `a -> b -> c` takes both
      // arguments in one call or in two, as the JS backend's `_curry`.
      callback: (clo: object, code: (clo: object, x: unknown) => unknown): AnyFn => {
        const made = fnOf.get(clo);
        if (made) return made;
        const f: AnyFn = (x, ...rest) =>
          rest.reduce((g, y) => (cloOf.has(g as AnyFn) ? (g as AnyFn)(y) : g), code(clo, x));
        linkClosure(clo, f);
        ours.add(f);
        return f;
      },
      closureOf: (f: AnyFn) => cloOf.get(f) ?? null,
      linkClosure,
      callJs: (f: AnyFn, x: unknown) => (x === undefined ? f() : f(x)),
      partialJs:
        (f: AnyFn, x: unknown): AnyFn =>
        (...rest) =>
          f(x, ...rest),
      hostFn: (f: AnyFn, n: number): AnyFn => {
        const clo = cloOf.get(f);
        if (n !== 1 || !clo || !ours.has(f)) return _host(n, f);
        // `callback` gives each argument after the first one to the result.
        const one = oneOf.get(clo) ?? ((x: unknown) => f(x));
        oneOf.set(clo, one);
        cloOf.set(one, clo);
        return one;
      },
      // A `Task` is a wasm closure that suspends on a host promise (ADR 0215).
      // `task` wraps one as the JS backend's thunk; `taskAwait` suspends the
      // wasm stack until a thunk's promise settles.
      task: (code: unknown, clo: unknown): JsTask => {
        const run = (WebAssembly as unknown as Jspi).promising(code);
        return (signal) => run(clo, signal);
      },
      taskAwait: (() => {
        const jspi = WebAssembly as unknown as Jspi;
        const wait = (thunk: JsTask, signal?: AbortSignal) => thunk(signal);
        return jspi.Suspending === undefined
          ? () => {
              throw new Error("wasm: a Task needs JSPI (WebAssembly.Suspending)");
            }
          : new jspi.Suspending(wait);
      })(),
      taskRun: (thunk: JsTask) => thunk(),
      taskRunWith: (signal: AbortSignal, thunk: JsTask) => thunk(signal),
      // An aborted delay never settles, as the JS backend's `Task.delay`.
      taskDelay:
        (ms: number): JsTask =>
        (signal) =>
          new Promise((res) => {
            if (signal?.aborted) return;
            const stop = () => clearTimeout(id);
            const id = setTimeout(() => {
              signal?.removeEventListener("abort", stop);
              res(0);
            }, ms);
            signal?.addEventListener("abort", stop, { once: true });
          }),
      tasksNew: (): JsTask[] => [],
      tasksPush: (ts: JsTask[], t: JsTask) => {
        ts.push(t);
        return ts;
      },
      taskAll: (ts: JsTask[]) => _Task_all(ts as never),
      taskRace: (ts: JsTask[]) => _Task_race(ts as never),
      taskPromise: (f: () => Promise<unknown>) => _Task_fromPromise(f),
    },
    ...hosts,
  };
};

/** The runtime definitions `names` reach, in evaluation order. */
const runtimeDefs = (names: readonly string[]): string => {
  const seen = new Set<string>();
  const visit = (n: string): void => {
    if (seen.has(n)) return;
    seen.add(n);
    for (const d of runtimeDeps[n] ?? []) visit(d);
  };
  for (const n of names) visit(n);
  return Object.entries(preludeJsDefs)
    .filter(([n]) => seen.has(n))
    .map(([, src]) => src)
    .join("\n");
};

/**
 * `wasmImports` as one self-contained JS expression, with the runtime
 * definitions it uses bound inside it, for a host that runs elsewhere (a Worker) to embed.
 */
export const wasmImportsSource = `(() => {
  ${runtimeDefs(["show", "eq", "_compare", "_host", "Ok", "_opt", "_try", "_Task_all", "_Task_race", "_Task_fromPromise", "_Regex_make", "_Regex_parse", "_Regex_test", "_Regex_find", "_Regex_findAll", "_Regex_replace", "_Regex_replaceWith"])}
  const externImport = ${externImport.toString()};
  const wordedImport = ${wordedImport.toString()};
  return ${wasmImports.toString()};
})()`;

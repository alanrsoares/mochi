import type { Ctor, Name, Stmt, TypeExpr } from "../ast/ast";
import type { GCtx } from "./gen-ctx";

/**
 * What the text of an extern has in one backend. The host has no types, so TypeScript
 * sees `any` inside, and `typed`, the type of the signature, on the name. `param` comes
 * after each parameter, `cast` puts a value of the host in place.
 */
export type HostText = { typed: string; param: string; cast: (a: string) => string };

import type { Option, Result, _Curry } from "@mochi-lang/compiler/runtime";

import {
  None,
  Some,
  _Array_contains,
  _Array_drop,
  _Array_every,
  _Array_get,
  _Array_mapIndexed,
  _Array_prepend,
  _Array_range,
  _Map_get,
  _Option_mapOr,
  _Option_match,
  _Option_unwrapOr,
  _Set_fromArray,
  _Set_has,
  _Str_chars,
  _Str_concat,
  _Str_contains,
  _Str_endsWith,
  _Str_join,
  _Str_length,
  _Str_replace,
  _Str_slice,
  _Str_split,
  _Str_startsWith,
  _curry,
  _tuple,
  filter,
  length,
  map,
  show,
} from "@mochi-lang/compiler/runtime";

import * as Ast from "../ast/ast";
import * as Gen from "./gen-ctx";
import { someOf } from "./pattern";
import { jsStringLit } from "./literals";
import { keysOf } from "../ast/ctors";
import {
  arrowArity,
  callbackArities,
  conventionOf,
  firstCallArity,
  hostArity,
  isHostFile,
  lazyType,
  packageSpec,
  takesUnit,
  wrapsResult,
} from "../ast/externs";
import { hook2 } from "./gen-ctx";
/**
 * `k0: T0, k1: T1` — a typed factory's parameter list.
 */
const typedCtorParams = (keys: string[], paramTypes: string[], i: number): string[] => {
  const $match = _Array_get(i, keys);
  switch ($match._tag) {
    case "None": {
      return [] as string[];
    }
    case "Some": {
      const { value: k } = $match;
      return _Array_prepend(
        `${k}: ${_Option_unwrapOr("unknown", _Array_get(i, paramTypes))}`,
        typedCtorParams(keys, paramTypes, i + 1),
      );
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const genCtor: <A, B, C>(
  c: { tagLit: string; fields: ({ name: Option<string> } & A)[]; name: string; tagKey: string } & B,
  ts: Option<{ retMono: string; generics: string; paramTypes: string[]; ret: string } & C>,
) => string = _curry(
  2,
  <A, B, C>(
    c: {
      tagLit: string;
      fields: ({ name: Option<string> } & A)[];
      name: string;
      tagKey: string;
    } & B,
    ts: Option<{ retMono: string; generics: string; paramTypes: string[]; ret: string } & C>,
  ) => {
    const tag: string = jsStringLit(c.tagLit);
    if (length(c.fields) === 0) {
      const $match = ts;
      switch ($match._tag) {
        case "Some": {
          const { value: t } = $match;
          return `const ${c.name}: ${t.retMono} = { ${c.tagKey}: ${tag} };`;
        }
        case "None": {
          return `const ${c.name} = { ${c.tagKey}: ${tag} };`;
        }
        default: {
          throw new Error("non-exhaustive match");
        }
      }
    } else {
      const keys: string[] = keysOf(c.fields);
      const params: string = _Str_join(", ", keys);
      const impl: string = `(${params}) => ({ ${c.tagKey}: ${tag}, ${params} })`;
      if (length(c.fields) >= 2) {
        const curried: string = `_curry(${show(length(c.fields))}, ${impl})`;
        const $match = ts;
        switch ($match._tag) {
          case "Some": {
            const { value: t } = $match;
            return `const ${c.name} = ${curried} as ${t.generics}(${_Str_join(", ", typedCtorParams(keys, t.paramTypes, 0))}) => ${t.ret};`;
          }
          case "None": {
            return `const ${c.name} = ${curried};`;
          }
          default: {
            throw new Error("non-exhaustive match");
          }
        }
      } else {
        const $match = ts;
        switch ($match._tag) {
          case "Some": {
            const { value: t } = $match;
            return `const ${c.name} = ${t.generics}(${_Str_join(", ", typedCtorParams(keys, t.paramTypes, 0))}): ${t.ret} => ({ ${c.tagKey}: ${tag}, ${params} });`;
          }
          case "None": {
            return `const ${c.name} = ${impl};`;
          }
          default: {
            throw new Error("non-exhaustive match");
          }
        }
      }
    }
  },
);
const genCtorsFrom: <A, B, C, D>(
  s: A,
  ctors: ({
    name: string;
    tagLit: string;
    fields: ({ name: Option<string> } & B)[];
    tagKey: string;
  } & C)[],
  h: Option<
    (
      a: A,
      b: {
        name: string;
        tagLit: string;
        fields: ({ name: Option<string> } & B)[];
        tagKey: string;
      } & C,
    ) => Option<{ retMono: string; generics: string; paramTypes: string[]; ret: string } & D>
  >,
  refs: Set<string>,
  exported: boolean,
  i: number,
) => string[] = _curry(
  6,
  <A, B, C, D>(
    s: A,
    ctors: ({
      name: string;
      tagLit: string;
      fields: ({ name: Option<string> } & B)[];
      tagKey: string;
    } & C)[],
    h: Option<
      (
        a: A,
        b: {
          name: string;
          tagLit: string;
          fields: ({ name: Option<string> } & B)[];
          tagKey: string;
        } & C,
      ) => Option<{ retMono: string; generics: string; paramTypes: string[]; ret: string } & D>
    >,
    refs: Set<string>,
    exported: boolean,
    i: number,
  ) => {
    const $match = _Array_get(i, ctors);
    switch ($match._tag) {
      case "None": {
        return [] as string[];
      }
      case "Some": {
        const { value: c } = $match;
        const rest: string[] = genCtorsFrom(s, ctors, h, refs, exported, i + 1);
        return exported || _Set_has(c.name, refs)
          ? _Array_prepend(genCtor(c, hook2(h, s, c)), rest)
          : rest;
      }
      default: {
        throw new Error("non-exhaustive match");
      }
    }
  },
);
const genType$ = (ctx: GCtx, s: Stmt): string => {
  const $match = s;
  switch ($match._tag) {
    case "SType": {
      const { ctors, exported } = $match;
      return _Str_join("\n", genCtorsFrom(s, ctors, ctx.annotateCtor, ctx.valueRefs, exported, 0));
    }
    default: {
      return "";
    }
  }
};
export const genType: _Curry<[ctx: GCtx, s: Stmt], string> = _curry(2, genType$);

const jsHostText: HostText = { typed: "", param: "", cast: (text) => text };
/**
 * `$a0, $a1, …` as parameters.
 */
const externArgs = (n: number, h: HostText): string =>
  _Str_join(
    ", ",
    map((i: number) => `$a${show(i)}${h.param}`, _Array_range(0, n)),
  );
/**
 * `arg`, which the host calls with `n` arguments if it is a callback (ADR 0305).
 */
const toHost = (n: number, arg: string): string => (n === 0 ? arg : `_host(${show(n)}, ${arg})`);
/**
 * `externArgs` as the host gets them. `callbacks` is for these arguments.
 */
const hostArgs: (callbacks: number[]) => string = (callbacks: number[]) =>
  _Str_join(
    ", ",
    _Array_mapIndexed(
      _curry(2, (n: number, i: number) => toHost(n, `$a${show(i)}`)),
      callbacks,
    ),
  );
/**
 * `($a0)($a1)…` — one argument per call, for a `curried` host (ADR 0064).
 */
const externApplied: (n: number) => string = (n: number) => {
  let i: number = 0;
  let acc: string = "";
  while (true) {
    if (i >= n) {
      return acc;
    } else {
      const $recur0: number = i + 1;
      const $recur1: string = `${acc}($a${show(i)})`;
      i = $recur0;
      acc = $recur1;
      continue;
    }
  }
};
/**
 * `fn`, a host of `arity`, for a signature with `total` parameters. A host that
 * returns a function gets the wrapper at arity 1 too, so that a call with more
 * arguments passes the rest to the result (ADR 0200, 0267).
 */
const curriedHost = (arity: number, total: number, fn: string, h: HostText): string =>
  arity >= 2 || total > arity ? `_curry(${arityText(arity, h)}, ${fn})` : fn;
/**
 * `arity` for `_curry`. At 1, `_curry` keeps the type of the host, which is not the
 * curried type that a typed extern has. `as number` takes the other overload.
 */
const arityText = (arity: number, h: HostText): string =>
  arity === 1 && _Str_contains("_Curry<", h.typed) ? "1 as number" : show(arity);
/**
 * `call`, the text that reaches the host, with what the words say about its
 * result (ADR 0278).
 */
const wrapped = (words: string[], call: string): string => {
  const value: string = _Array_contains("nullable", words) ? `_opt(${call})` : call;
  return _Array_contains("try", words) ? `_try(() => ${value})` : value;
};
/**
 * `name` as the curried form of `fn`. `twin` is the name of `fn` itself, for the calls
 * that have all the arguments. If it is `name`, there are no other calls, and the
 * curried form is not there (ADR 0294).
 */
const bindCurried = (
  name: string,
  twin: Option<string>,
  arity: number,
  fn: string,
  h: HostText,
): string => {
  const $match = twin;
  switch ($match._tag) {
    case "None": {
      return `const ${name}${h.typed} = _curry(${arityText(arity, h)}, ${fn});`;
    }
    case "Some": {
      const { value: raw } = $match;
      return raw === name
        ? `const ${name} = ${fn};`
        : `const ${raw} = ${fn};
const ${name} = _curry(${show(arity)}, ${raw});`;
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
/**
 * `name` as `fn`, a host of `arity`, for a signature with `total` parameters.
 */
const bindHost = (
  name: string,
  twin: Option<string>,
  arity: number,
  total: number,
  fn: string,
  h: HostText,
): string =>
  arity >= 2
    ? bindCurried(name, twin, arity, fn, h)
    : `const ${name}${h.typed} = ${curriedHost(arity, total, fn, h)};`;
/**
 * `name` as a host whose result the words change. `callOf` gives the call from the
 * text of its arguments.
 */
const bindWrapped = (
  name: string,
  twin: Option<string>,
  words: string[],
  typeExpr: TypeExpr,
  arity: number,
  callOf: (a: string) => string,
  h: HostText,
): string => {
  const args: string = externArgs(arity, h);
  return takesUnit(typeExpr)
    ? `const ${name}${h.typed} = () => ${wrapped(words, callOf(""))};`
    : bindCurried(
        name,
        twin,
        arity,
        `(${args}) => ${wrapped(words, callOf(hostArgs(callbackArities(typeExpr, arity))))}`,
        h,
      );
};
const callbackAt = (typeExpr: TypeExpr, i: number): number =>
  _Option_unwrapOr(0, _Array_get(i, callbackArities(typeExpr, i + 1)));
const hasCallback = (typeExpr: TypeExpr, arity: number): boolean =>
  someOf((n: number) => n > 0, callbackArities(typeExpr, arity));
const identStart: string = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ_$";
/**
 * Whether `s` is an ASCII identifier.
 */
const isIdent: (s: string) => boolean = (s: string) => {
  const $match = _Str_chars(s);
  if ($match.length === 0) {
    return false;
  }
  if ($match.length >= 1) {
    const [first, ...rest] = $match;
    return (
      _Str_contains(first, identStart) &&
      _Array_every((c: string) => _Str_contains(c, `${identStart}0123456789`), rest)
    );
  }
  throw new Error("non-exhaustive match");
};
/**
 * A property of `import.meta`. Bundlers look for `import.meta.env.MODE` as text,
 * so a name that can follow a dot does.
 */
const metaMember: (name: string) => string = (name: string) =>
  isIdent(name) ? `.${name}` : `[${jsStringLit(name)}]`;
/**
 * The import of a `lazy` extern, as a `Task` that starts it. A function of two
 * parameters or more is curried when it arrives.
 */
const lazyHost = (key: string, imported: string, typeExpr: TypeExpr, h: HostText): string => {
  const loaded: TypeExpr = _Option_unwrapOr(typeExpr, lazyType(typeExpr));
  const member: string = `$m[${jsStringLit(imported)}]`;
  const picked: string =
    imported === ""
      ? ""
      : `.then(($m${h.param}) => ${curriedHost(hostArity("", loaded), arrowArity(loaded), member, h)})`;
  return `_Task_fromPromise(() => ${h.cast(`import(${key})`)}${picked})`;
};
/**
 * An extern that names a JS convention: an inline function or value. A method
 * of a global keeps that object as `this`, and its `?.` lets a module load on a
 * host that lacks the method.
 */
const genConvention = (
  name: string,
  twin: Option<string>,
  words: string[],
  word: string,
  target: string,
  imported: string,
  arity: number,
  typeExpr: TypeExpr,
  h: HostText,
): string => {
  const key: string = jsStringLit(target);
  const base: string = `${h.cast("globalThis")}[${key}]`;
  const global: string = imported === "" ? base : `${base}[${jsStringLit(imported)}]`;
  const total: number = arrowArity(typeExpr);
  const $match = word;
  if ($match === "global") {
    const fn: string = imported === "" ? global : `${global}?.bind(${base})`;
    return arity === 0
      ? `const ${name}${h.typed} = ${wrapped(words, global)};`
      : wrapsResult(words) || hasCallback(typeExpr, arity)
        ? bindWrapped(name, twin, words, typeExpr, arity, (args: string) => `${global}(${args})`, h)
        : bindHost(name, twin, arity, total, fn, h);
  }
  if ($match === "meta") {
    return `const ${name}${h.typed} = ${wrapped(words, `${h.cast("import.meta")}${metaMember(target)}${imported === "" ? "" : metaMember(imported)}`)};`;
  }
  if ($match === "lazy") {
    return `const ${name}${h.typed} = ${lazyHost(key, imported, typeExpr, h)};`;
  }
  if ($match === "get") {
    return `const ${name}${h.typed} = ${curriedHost(1, total, `($receiver${h.param}) => ${wrapped(words, `$receiver[${key}]`)}`, h)};`;
  }
  if ($match === "set") {
    return bindCurried(
      name,
      twin,
      2,
      `($receiver${h.param}, $value${h.param}) => ${wrapped(words, `($receiver[${key}] = ${toHost(callbackAt(typeExpr, 1), "$value")})`)}`,
      h,
    );
  }
  if ($match === "new") {
    const args: string = externArgs(arity, h);
    const raw: string = _Str_concat("$", name);
    const ctor: string = imported === "" ? `new ${base}` : `new ${h.cast(raw)}`;
    const importLine: string =
      imported === ""
        ? ""
        : `import { ${imported} as ${raw} } from ${key};
`;
    return arity === 0 || takesUnit(typeExpr)
      ? `${importLine}const ${name}${h.typed} = () => ${wrapped(words, `${ctor}()`)};`
      : `${importLine}${bindCurried(name, twin, arity, `(${args}) => ${wrapped(words, `${ctor}(${hostArgs(callbackArities(typeExpr, arity))})`)}`, h)}`;
  }
  if ($match === "variadic") {
    return `const ${name}${h.typed} = ($a0${h.param}) => ${wrapped(words, `${global}(...$a0)`)};`;
  }
  if ($match === "get_index") {
    return bindCurried(
      name,
      twin,
      2,
      `($receiver${h.param}, $key${h.param}) => ${wrapped(words, "$receiver[$key]")}`,
      h,
    );
  }
  if ($match === "set_index") {
    return bindCurried(
      name,
      twin,
      3,
      `($receiver${h.param}, $key${h.param}, $value${h.param}) => ${wrapped(words, `($receiver[$key] = ${toHost(callbackAt(typeExpr, 2), "$value")})`)}`,
      h,
    );
  }
  if ($match === "send") {
    const args: string = methodTakesUnit(typeExpr) ? "" : externArgs(arity - 1, h);
    const fn: string =
      args === ""
        ? `($receiver${h.param}) => ${wrapped(words, `$receiver[${key}]()`)}`
        : `($receiver${h.param}, ${args}) => ${wrapped(words, `$receiver[${key}](${hostArgs(_Array_drop(1, callbackArities(typeExpr, arity)))})`)}`;
    return bindHost(name, twin, arity, total, fn, h);
  }
  return "";
};
const importAs = (imported: string, name: string, modName: string): string => {
  const spec: string = imported === name ? name : `${imported} as ${name}`;
  return `import { ${spec} } from ${jsStringLit(modName)};`;
};
/**
 * The arity of an extern's twin, and the name to give it: a call with that number of
 * arguments can go to the host without `_curry` (ADR 0294). An import is its own twin.
 * The text of the extern says if `_curry` is there and its arity, so the two cannot
 * disagree.
 */
export const externTwin: (s: Stmt) => Option<[number, string]> = (s: Stmt) => {
  const $match = s;
  switch ($match._tag) {
    case "SExtern": {
      const { name, typeExpr, module: modName } = $match;
      const arity: number = firstCallArity(modName, typeExpr);
      const text: string = genExtern(s, None as Option<string>, jsHostText);
      const curried: string = `const ${name} = _curry(${show(arity)}, `;
      const hostName: string = _Str_concat("$", name);
      return arity < 2 || !_Str_contains(curried, text)
        ? (None as Option<[number, string]>)
        : (Some(
            _tuple(arity, _Str_contains(`${curried}${hostName});`, text) ? hostName : `${name}$`),
          ) as Option<[number, string]>);
    }
    default: {
      return None as Option<[number, string]>;
    }
  }
};
/**
 * Whether the method of a `send` signature takes `()`, after the receiver.
 */
const methodTakesUnit: (te: TypeExpr) => boolean = (te: TypeExpr) => {
  const $match = te;
  switch ($match._tag) {
    case "TyArrow": {
      const { to } = $match;
      return takesUnit(to);
    }
    default: {
      return false;
    }
  }
};
/**
 * extern → ESM import. A host with two arguments or more, or one that returns
 * a function, gets a `_curry` (ADR 0005, 0267).
 * `imported == "default"` emits a default import (ADR 0009 / styled-cva).
 * `twin` is the name for the host itself, as in `bindCurried`.
 */
const genExtern = (s: Stmt, twin: Option<string>, h: HostText): string => {
  const $match = s;
  switch ($match._tag) {
    case "SExtern": {
      const { name, typeExpr, module: modName, imported, hostWords: words } = $match;
      const arity: number = hostArity(modName, typeExpr);
      const $match$ = conventionOf(modName);
      if ($match$._tag === "Some") {
        const {
          value: { word, target },
        } = $match$ as Extract<Option<{ word: string; target: string }>, { _tag: "Some" }>;
        return genConvention(name, twin, words, word, target, imported, arity, typeExpr, h);
      }
      if ($match$._tag === "None") {
        if (
          wrapsResult(words) ||
          (hasCallback(typeExpr, arity) && !_Array_contains("curried", words))
        ) {
          const raw: string = _Str_concat("$", name);
          const callOf: (a: string) => string = (args: string) =>
            _Array_contains("curried", words) && !takesUnit(typeExpr)
              ? `${raw}${externApplied(arity)}`
              : `${raw}(${args})`;
          const binding: string =
            arity === 0
              ? `const ${name}${h.typed} = ${wrapped(words, raw)};`
              : bindWrapped(name, twin, words, typeExpr, arity, callOf, h);
          return `import { ${imported} as ${raw} } from ${jsStringLit(modName)};
${binding}`;
        }
      }
      if ($match$._tag === "None") {
        if (imported === "default" && !(_Array_contains("curried", words) && arity > 1)) {
          return `import ${name} from ${jsStringLit(modName)};`;
        } else {
          if (arrowArity(typeExpr) <= 1) {
            return importAs(imported, name, modName);
          } else {
            if (_Array_contains("curried", words)) {
              const raw: string = _Str_concat("$", name);
              const flat: string = `(${externArgs(arity, h)}) => ${raw}${externApplied(arity)}`;
              return `${importAs(imported, raw, modName)}
${bindCurried(name, twin, arity, flat, h)}`;
            } else {
              const raw: string = _Option_unwrapOr(_Str_concat("$", name), twin);
              const line: string = importAs(imported, raw, modName);
              return raw === name
                ? line
                : `${line}
${bindCurried(name, None as Option<string>, arity, raw, h)}`;
            }
          }
        }
      }
      throw new Error("non-exhaustive match");
    }
    default: {
      return "";
    }
  }
};
const stripAlExt: (s: string) => string = (s: string) =>
  _Str_endsWith(".mochi", s) ? _Str_slice(0, _Str_length(s) - 6, s) : s;
/**
 * Relative `./` / `../` get `ext` (`.js` for the JS backend, `""` for TS —
 * tsc resolves the extensionless sibling); bare package specs keep their
 * name, since a suffix would break package `exports` (ADR 0015).
 */
const rewriteImportPath = (from: string, ext: string): string => {
  const bare: string = stripAlExt(from);
  return _Str_startsWith("./", bare) || _Str_startsWith("../", bare)
    ? `${bare}${ext}`
    : packageSpec(bare);
};
const genImport$ = (s: Stmt, ext: string): string => {
  const $match = s;
  if ($match._tag === "SImport" && $match.names.length === 0) {
    const { from } = $match as Extract<Stmt, { _tag: "SImport" }>;
    const path: string = isHostFile(from) ? from : rewriteImportPath(from, ext);
    return `import ${jsStringLit(path)};`;
  }
  if ($match._tag === "SImport") {
    const { names, from } = $match;
    const nameList: string = _Str_join(
      ", ",
      map((n: Name) => n.name, names),
    );
    const path: string = rewriteImportPath(from, ext);
    return `import { ${nameList} } from ${jsStringLit(path)};`;
  }
  if ($match._tag === "SImportNs") {
    const { alias, from } = $match;
    const path: string = rewriteImportPath(from, ext);
    return `import * as ${alias.name} from ${jsStringLit(path)};`;
  }
  return "";
};
export const genImport: _Curry<[s: Stmt, ext: string], string> = _curry(2, genImport$);
/**
 * The helpers that the text of an extern can call.
 */
const externHelpers: string[] = ["_curry", "_host", "_opt", "_try", "_Task_fromPromise"];
const tsHostText: (ty: Option<string>) => HostText = (ty: Option<string>) => ({
  typed: _Option_mapOr("", (t: string) => `: ${t}`, ty),
  param: ": any",
  cast: (text: string) => `(${text} as any)`,
});
const externText$ = (ctx: GCtx, s: Stmt): string => {
  const $match = s;
  switch ($match._tag) {
    case "SExtern": {
      const { name } = $match;
      return genExtern(
        s,
        _Map_get(name, ctx.rawNames),
        _Option_match(
          ctx.annotateExtern,
          () => jsHostText,
          (typeOf) => tsHostText(typeOf(name)),
        ),
      );
    }
    default: {
      return "";
    }
  }
};
/**
 * An extern as this module prints it, with its twin if it has one.
 */
export const externText: _Curry<[ctx: GCtx, s: Stmt], string> = _curry(2, externText$);
const declHelpers$ = (ctx: GCtx, s: Stmt): Set<string> => {
  const $match = s;
  switch ($match._tag) {
    case "SType": {
      const { ctors, exported } = $match;
      return someOf(
        (c: Ctor) => length(c.fields) >= 2 && (exported || _Set_has(c.name, ctx.valueRefs)),
        ctors,
      )
        ? _Set_fromArray(["_curry"])
        : new Set<string>();
    }
    case "SExtern": {
      const text: string = externText$(ctx, s);
      return _Set_fromArray(filter((h: string) => _Str_contains(`${h}(`, text), externHelpers));
    }
    default: {
      return new Set<string>();
    }
  }
};
/**
 * The helpers that a declaration calls. A constructor with two fields or more
 * calls `_curry`, if its factory is emitted. An extern says so in its own text,
 * so the two cannot disagree.
 */
export const declHelpers: _Curry<[ctx: GCtx, s: Stmt], Set<string>> = _curry(2, declHelpers$);
const jsDocLine: (l: string) => string = (l: string) =>
  _Str_length(l) > 0 ? ` * ${_Str_replace("*/", "*\\/", l)}` : " *";
export const jsDoc: (docOpt: Option<string>) => string = (docOpt: Option<string>) => {
  const $match = docOpt;
  switch ($match._tag) {
    case "None": {
      return "";
    }
    case "Some": {
      const { value: doc } = $match;
      const lines: string[] = map(jsDocLine, _Str_split("\n", doc));
      return `/**
${_Str_join("\n", lines)}
 */
`;
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};

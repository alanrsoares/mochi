import type { Ctor, Name, Stmt, TypeExpr } from "../ast/ast";
import type { GCtx } from "./gen-ctx";

import type { Option, Result, _Curry } from "@mochi/compiler/runtime";

import {
  None,
  Some,
  _Array_contains,
  _Array_every,
  _Array_get,
  _Array_prepend,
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
  _keyOf,
  _setAdd,
  filter,
  length,
  map,
  show,
} from "@mochi/compiler/runtime";

import * as Ast from "../ast/ast";
import * as Gen from "./gen-ctx";
import { someOf } from "./pattern";
import { jsStringLit } from "./literals";
import { keysOf } from "../ast/ctors";
import {
  arrowArity,
  conventionOf,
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
    return length(c.fields) === 0
      ? _Option_match(
          ts,
          () => `const ${c.name} = { ${c.tagKey}: ${tag} };`,
          (t) => `const ${c.name}: ${t.retMono} = { ${c.tagKey}: ${tag} };`,
        )
      : ((keys: string[]) =>
          ((params: string) =>
            ((impl: string) =>
              length(c.fields) >= 2
                ? ((curried: string) => {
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
                  })(`_curry(${show(length(c.fields))}, ${impl})`)
                : _Option_match(
                    ts,
                    () => `const ${c.name} = ${impl};`,
                    (t) =>
                      `const ${c.name} = ${t.generics}(${_Str_join(", ", typedCtorParams(keys, t.paramTypes, 0))}): ${t.ret} => ({ ${c.tagKey}: ${tag}, ${params} });`,
                  ))(`(${params}) => ({ ${c.tagKey}: ${tag}, ${params} })`))(
            _Str_join(", ", keys),
          ))(keysOf(c.fields));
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
/**
 * `$a0, $a1, …` — must stay byte-for-byte aligned with TS codegen.
 */
const externArgs: (n: number) => string = (n: number) => {
  let i: number = 0;
  let acc: string = "";
  while (true) {
    if (i >= n) {
      return acc;
    } else {
      const $recur0: number = i + 1;
      const $recur1: string = acc === "" ? `$a${show(i)}` : `${acc}, $a${show(i)}`;
      i = $recur0;
      acc = $recur1;
      continue;
    }
  }
};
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
const curriedHost = (arity: number, total: number, fn: string): string =>
  arity >= 2 || total > arity ? `_curry(${show(arity)}, ${fn})` : fn;
/**
 * `call`, the text that reaches the host, with what the words say about its
 * result (ADR 0278).
 */
const wrapped = (words: string[], call: string): string => {
  const value: string = _Array_contains("nullable", words) ? `_opt(${call})` : call;
  return _Array_contains("try", words) ? `_try(() => ${value})` : value;
};
/**
 * A host whose result the words change. `callOf` gives the call from the text
 * of its arguments.
 */
const wrappedHost = (
  words: string[],
  typeExpr: TypeExpr,
  arity: number,
  callOf: (a: string) => string,
): string => {
  const args: string = externArgs(arity);
  return takesUnit(typeExpr)
    ? `() => ${wrapped(words, callOf(""))}`
    : `_curry(${show(arity)}, (${args}) => ${wrapped(words, callOf(args))})`;
};
const identStart: string = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ_$";
/**
 * Whether `s` is an ASCII identifier.
 */
const isIdent: (s: string) => boolean = (s: string) =>
  ((_v) =>
    _v.length === 0
      ? false
      : _v.length >= 1
        ? (([first, ...rest]) =>
            _Str_contains(first, identStart) &&
            _Array_every((c: string) => _Str_contains(c, `${identStart}0123456789`), rest))(_v)
        : (() => {
            throw new Error("non-exhaustive match");
          })())(_Str_chars(s));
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
const lazyHost = (key: string, imported: string, typeExpr: TypeExpr): string => {
  const loaded: TypeExpr = _Option_unwrapOr(typeExpr, lazyType(typeExpr));
  const member: string = `$m[${jsStringLit(imported)}]`;
  const picked: string =
    imported === ""
      ? ""
      : `.then(($m) => ${curriedHost(hostArity("", loaded), arrowArity(loaded), member)})`;
  return `_Task_fromPromise(() => import(${key})${picked})`;
};
/**
 * An extern that names a JS convention: an inline function or value. A method
 * of a global keeps that object as `this`, and its `?.` lets a module load on a
 * host that lacks the method.
 */
const genConvention = (
  name: string,
  words: string[],
  word: string,
  target: string,
  imported: string,
  arity: number,
  typeExpr: TypeExpr,
): string => {
  const key: string = jsStringLit(target);
  const base: string = `globalThis[${key}]`;
  const global: string = imported === "" ? base : `${base}[${jsStringLit(imported)}]`;
  const total: number = arrowArity(typeExpr);
  return ((_v) =>
    _v === "global"
      ? ((fn: string) =>
          `const ${name} = ${arity === 0 ? wrapped(words, global) : wrapsResult(words) ? wrappedHost(words, typeExpr, arity, (args: string) => `${global}(${args})`) : curriedHost(arity, total, fn)};`)(
          imported === "" ? global : `${global}?.bind(${base})`,
        )
      : _v === "meta"
        ? `const ${name} = ${wrapped(words, `import.meta${metaMember(target)}${imported === "" ? "" : metaMember(imported)}`)};`
        : _v === "lazy"
          ? `const ${name} = ${lazyHost(key, imported, typeExpr)};`
          : _v === "get"
            ? `const ${name} = ${curriedHost(1, total, `($receiver) => ${wrapped(words, `$receiver[${key}]`)}`)};`
            : _v === "set"
              ? `const ${name} = _curry(2, ($receiver, $value) => ${wrapped(words, `($receiver[${key}] = $value)`)});`
              : _v === "new"
                ? ((args: string) =>
                    ((raw: string) =>
                      ((ctor: string) =>
                        ((importLine: string) =>
                          arity === 0 || takesUnit(typeExpr)
                            ? `${importLine}const ${name} = () => ${wrapped(words, `${ctor}()`)};`
                            : `${importLine}const ${name} = _curry(${show(arity)}, (${args}) => ${wrapped(words, `${ctor}(${args})`)});`)(
                          imported === ""
                            ? ""
                            : `import { ${imported} as ${raw} } from ${key};
`,
                        ))(imported === "" ? `new ${base}` : `new ${raw}`))(
                      _Str_concat("$", name),
                    ))(externArgs(arity))
                : _v === "variadic"
                  ? `const ${name} = ($a0) => ${wrapped(words, `${global}(...$a0)`)};`
                  : _v === "get_index"
                    ? `const ${name} = _curry(2, ($receiver, $key) => ${wrapped(words, "$receiver[$key]")});`
                    : _v === "set_index"
                      ? `const ${name} = _curry(3, ($receiver, $key, $value) => ${wrapped(words, "($receiver[$key] = $value)")});`
                      : _v === "send"
                        ? ((args: string) =>
                            ((fn: string) => `const ${name} = ${curriedHost(arity, total, fn)};`)(
                              args === ""
                                ? `($receiver) => ${wrapped(words, `$receiver[${key}]()`)}`
                                : `($receiver, ${args}) => ${wrapped(words, `$receiver[${key}](${args})`)}`,
                            ))(methodTakesUnit(typeExpr) ? "" : externArgs(arity - 1))
                        : "")(word);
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
 */
export const genExtern: (s: Stmt) => string = (s: Stmt) => {
  const $match = s;
  switch ($match._tag) {
    case "SExtern": {
      const { name, typeExpr, module: modName, imported, hostWords: words } = $match;
      const arity: number = hostArity(modName, typeExpr);
      return ((_v) =>
        _v._tag === "Some"
          ? (({ value: { word, target } }) =>
              genConvention(name, words, word, target, imported, arity, typeExpr))(
              _v as Extract<Option<{ word: string; target: string }>, { _tag: "Some" }>,
            )
          : _v._tag === "None" && wrapsResult(words)
            ? ((raw: string) =>
                ((callOf: (a: string) => string) =>
                  ((
                    value: string,
                  ) => `import { ${imported} as ${raw} } from ${jsStringLit(modName)};
const ${name} = ${value};`)(
                    arity === 0 ? wrapped(words, raw) : wrappedHost(words, typeExpr, arity, callOf),
                  ))((args: string) =>
                  _Array_contains("curried", words) && !takesUnit(typeExpr)
                    ? `${raw}${externApplied(arity)}`
                    : `${raw}(${args})`,
                ))(_Str_concat("$", name))
            : _v._tag === "None"
              ? imported === "default" && !(_Array_contains("curried", words) && arity > 1)
                ? `import ${name} from ${jsStringLit(modName)};`
                : arrowArity(typeExpr) <= 1
                  ? ((spec: string) => `import { ${spec} } from ${jsStringLit(modName)};`)(
                      imported === name ? name : `${imported} as ${name}`,
                    )
                  : ((raw: string) =>
                      ((
                        flat: string,
                      ) => `import { ${imported} as ${raw} } from ${jsStringLit(modName)};
const ${name} = _curry(${show(arity)}, ${flat});`)(
                        _Array_contains("curried", words)
                          ? `(${externArgs(arity)}) => ${raw}${externApplied(arity)}`
                          : raw,
                      ))(_Str_concat("$", name))
              : (() => {
                  throw new Error("non-exhaustive match");
                })())(conventionOf(modName));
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
const genImport$ = (s: Stmt, ext: string): string =>
  ((_v) =>
    _v._tag === "SImport" && _v.names.length === 0
      ? (({ from }) =>
          ((path: string) => `import ${jsStringLit(path)};`)(
            isHostFile(from) ? from : rewriteImportPath(from, ext),
          ))(_v as Extract<Stmt, { _tag: "SImport" }>)
      : _v._tag === "SImport"
        ? (({ names, from }) =>
            ((nameList: string) =>
              ((path: string) => `import { ${nameList} } from ${jsStringLit(path)};`)(
                rewriteImportPath(from, ext),
              ))(
              _Str_join(
                ", ",
                map((n: Name) => n.name, names),
              ),
            ))(_v)
        : _v._tag === "SImportNs"
          ? (({ alias, from }) =>
              ((path: string) => `import * as ${alias.name} from ${jsStringLit(path)};`)(
                rewriteImportPath(from, ext),
              ))(_v)
          : "")(s);
export const genImport: _Curry<[s: Stmt, ext: string], string> = _curry(2, genImport$);
/**
 * The helpers that the text of an extern can call.
 */
const externHelpers: string[] = ["_curry", "_opt", "_try", "_Task_fromPromise"];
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
      const text: string = genExtern(s);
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

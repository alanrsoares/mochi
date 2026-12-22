import type { Ctor, Name, Stmt, TypeExpr } from "../ast/ast";
import type { GCtx } from "./gen-ctx";

import type { Option, _Curry } from "@mochi/compiler/runtime";

import {
  None,
  Some,
  _Array_get,
  _Array_prepend,
  _Option_match,
  _Option_unwrapOr,
  _Set_has,
  _Str_concat,
  _Str_endsWith,
  _Str_join,
  _Str_length,
  _Str_replace,
  _Str_slice,
  _Str_split,
  _Str_startsWith,
  _curry,
  _keyOf,
  length,
  map,
  show,
} from "@mochi/compiler/runtime";

import * as Ast from "../ast/ast";
import * as Gen from "./gen-ctx";
import { someOf } from "./pattern";
import { jsStringLit } from "./literals";
import { keysOf } from "../ast/ctors";
import { hook2 } from "./gen-ctx";
/**
 * `k0: T0, k1: T1` — a typed factory's parameter list.
 */
const typedCtorParams = (keys: string[], paramTypes: string[], i: number): string[] =>
  _Option_match(
    _Array_get(i, keys),
    () => [] as string[],
    (k) =>
      _Array_prepend(
        `${k}: ${_Option_unwrapOr("unknown", _Array_get(i, paramTypes))}`,
        typedCtorParams(keys, paramTypes, i + 1),
      ),
  );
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
                ? ((curried: string) =>
                    _Option_match(
                      ts,
                      () => `const ${c.name} = ${curried};`,
                      (t) =>
                        `const ${c.name} = ${curried} as ${t.generics}(${_Str_join(", ", typedCtorParams(keys, t.paramTypes, 0))}) => ${t.ret};`,
                    ))(`_curry(${show(length(c.fields))}, ${impl})`)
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
  ) =>
    _Option_match(
      _Array_get(i, ctors),
      () => [] as string[],
      (c) => {
        const rest: string[] = genCtorsFrom(s, ctors, h, refs, exported, i + 1);
        return exported || _Set_has(c.name, refs)
          ? _Array_prepend(genCtor(c, hook2(h, s, c)), rest)
          : rest;
      },
    ),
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
 * Top-level arrow spine length (`a -> b -> c` → 2).
 */
const typeExprArity: (te: TypeExpr) => number = (te: TypeExpr) => {
  const $match = te;
  switch ($match._tag) {
    case "TyArrow": {
      const { to } = $match;
      return 1 + typeExprArity(to);
    }
    default: {
      return 0;
    }
  }
};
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
 * extern → ESM import. Arity ≥ 2 wraps the host in `_curry` (ADR 0005 / #24).
 * `imported == "default"` emits a default import (ADR 0009 / styled-cva).
 */
export const genExtern: (s: Stmt) => string = (s: Stmt) => {
  const $match = s;
  switch ($match._tag) {
    case "SExtern": {
      const { name, typeExpr, module: modName, imported, curried } = $match;
      return _Str_startsWith("mochi:global:", modName)
        ? ((target: string) =>
            ((base: string) =>
              `const ${name} = ${imported === "" ? base : `${base}[${jsStringLit(imported)}]`};`)(
              `globalThis[${jsStringLit(target)}]`,
            ))(_Str_slice(13, _Str_length(modName), modName))
        : _Str_startsWith("mochi:get:", modName)
          ? ((target: string) =>
              `const ${name} = ($receiver) => $receiver[${jsStringLit(target)}];`)(
              _Str_slice(10, _Str_length(modName), modName),
            )
          : _Str_startsWith("mochi:set:", modName)
            ? ((target: string) =>
                `const ${name} = _curry(2, ($receiver, $value) => ($receiver[${jsStringLit(target)}] = $value));`)(
                _Str_slice(10, _Str_length(modName), modName),
              )
            : _Str_startsWith("mochi:new:", modName)
              ? ((target: string) =>
                  ((arity: number) =>
                    ((args: string) =>
                      imported !== ""
                        ? ((raw: string) =>
                            ((importLine: string) =>
                              ((ctor: string) =>
                                arity === 0
                                  ? `${importLine}
const ${name} = () => ${ctor};`
                                  : `${importLine}
const ${name} = _curry(${show(arity)}, (${args}) => ${ctor});`)(`new ${raw}(${args})`))(
                              `import { ${imported} as ${raw} } from ${jsStringLit(target)};`,
                            ))(_Str_concat("$", name))
                        : arity === 0
                          ? `const ${name} = () => new globalThis[${jsStringLit(target)}]();`
                          : `const ${name} = _curry(${show(arity)}, (${args}) => new globalThis[${jsStringLit(target)}](${args}));`)(
                      externArgs(arity),
                    ))(typeExprArity(typeExpr)))(_Str_slice(10, _Str_length(modName), modName))
              : _Str_startsWith("mochi:variadic:", modName)
                ? ((target: string) =>
                    ((base: string) =>
                      ((callee: string) => `const ${name} = ($a0) => ${callee}(...$a0);`)(
                        imported === "" ? base : `${base}[${jsStringLit(imported)}]`,
                      ))(`globalThis[${jsStringLit(target)}]`))(
                    _Str_slice(15, _Str_length(modName), modName),
                  )
                : _Str_startsWith("mochi:get_index:", modName)
                  ? `const ${name} = _curry(2, ($receiver, $key) => $receiver[$key]);`
                  : _Str_startsWith("mochi:set_index:", modName)
                    ? `const ${name} = _curry(3, ($receiver, $key, $value) => ($receiver[$key] = $value));`
                    : _Str_startsWith("mochi:send:", modName)
                      ? ((target: string) =>
                          ((arity: number) =>
                            ((args: string) =>
                              ((fn: string) =>
                                arity < 2
                                  ? `const ${name} = ${fn};`
                                  : `const ${name} = _curry(${show(arity)}, ${fn});`)(
                                args === ""
                                  ? `($receiver) => $receiver[${jsStringLit(target)}]()`
                                  : `($receiver, ${args}) => $receiver[${jsStringLit(target)}](${args})`,
                              ))(externArgs(arity - 1)))(typeExprArity(typeExpr)))(
                          _Str_slice(11, _Str_length(modName), modName),
                        )
                      : imported === "default"
                        ? `import ${name} from ${jsStringLit(modName)};`
                        : ((arity: number) =>
                            arity <= 1
                              ? ((spec: string) =>
                                  `import { ${spec} } from ${jsStringLit(modName)};`)(
                                  imported === name ? name : `${imported} as ${name}`,
                                )
                              : ((raw: string) =>
                                  ((
                                    flat: string,
                                  ) => `import { ${imported} as ${raw} } from ${jsStringLit(modName)};
const ${name} = _curry(${show(arity)}, ${flat});`)(
                                    curried
                                      ? `(${externArgs(arity)}) => ${raw}${externApplied(arity)}`
                                      : raw,
                                  ))(_Str_concat("$", name)))(typeExprArity(typeExpr));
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
  return _Str_startsWith("./", bare) || _Str_startsWith("../", bare) ? `${bare}${ext}` : bare;
};
const genImport$ = (s: Stmt, ext: string): string => {
  const $match = s;
  switch ($match._tag) {
    case "SImport": {
      const { names, from } = $match;
      const nameList: string = _Str_join(
        ", ",
        map((n: Name) => n.name, names),
      );
      const path: string = rewriteImportPath(from, ext);
      return `import { ${nameList} } from ${jsStringLit(path)};`;
    }
    case "SImportNs": {
      const { alias, from } = $match;
      const path: string = rewriteImportPath(from, ext);
      return `import * as ${alias.name} from ${jsStringLit(path)};`;
    }
    default: {
      return "";
    }
  }
};
export const genImport: _Curry<[s: Stmt, ext: string], string> = _curry(2, genImport$);
const declCurries$ = (ctx: GCtx, s: Stmt): boolean => {
  const $match = s;
  switch ($match._tag) {
    case "SType": {
      const { ctors, exported } = $match;
      return someOf(
        (c: Ctor) => length(c.fields) >= 2 && (exported || _Set_has(c.name, ctx.valueRefs)),
        ctors,
      );
    }
    case "SExtern": {
      const { typeExpr } = $match;
      return typeExprArity(typeExpr) >= 2;
    }
    default: {
      return false;
    }
  }
};
/**
 * Does the declaration print a `_curry`? A constructor with two fields or
 * more does, if its factory is emitted, and so does a multi-argument extern.
 */
export const declCurries: _Curry<[ctx: GCtx, s: Stmt], boolean> = _curry(2, declCurries$);
const jsDocLine: (l: string) => string = (l: string) =>
  _Str_length(l) > 0 ? ` * ${_Str_replace("*/", "*\\/", l)}` : " *";
export const jsDoc: (docOpt: Option<string>) => string = (docOpt: Option<string>) =>
  _Option_match(
    docOpt,
    () => "",
    (doc) => {
      const lines: string[] = map(jsDocLine, _Str_split("\n", doc));
      return `/**
${_Str_join("\n", lines)}
 */
`;
    },
  );

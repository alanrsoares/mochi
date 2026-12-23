import type { Ctor, CtorField, Stmt, TypeExpr } from "./ast";
import type { SpanAt } from "../infer/types";
import type { PErr } from "../parser/cursor";

export type CtorInfo = { owner: string; arity: number };
export type Registry = { ctors: Map<string, CtorInfo>; types: Map<string, string[]> };

import type { Option, Result, _Curry } from "@mochi/compiler/runtime";

import {
  Err,
  None,
  Ok,
  Some,
  _Array_find,
  _Array_get,
  _Array_prepend,
  _Map_delete,
  _Map_get,
  _Map_has,
  _Map_keys,
  _Map_set,
  _Option_match,
  _Option_unwrapOr,
  _PMap,
  _P_MIN,
  _Result_flatMap,
  _Result_map,
  _Str_split,
  _curry,
  _eqHash,
  _hashStr,
  _keyOf,
  _pBits,
  _pDel,
  _pDrop,
  _pEmpty,
  _pFind,
  _pFindIn,
  _pFrom,
  _pHash,
  _pIns,
  _pLeaves,
  _pMix,
  _pOf,
  _pOrder,
  _pPut,
  _pSame,
  _tuple,
  filter,
  length,
  map,
  show,
} from "@mochi/compiler/runtime";

import * as Ast from "./ast";

export const emptyRegistry: Registry = {
  ctors: new Map<string, CtorInfo>(),
  types: new Map<string, string[]>(),
};
/**
 * The primitive type names legal in a ctor field / type expression. Shared by
 * check (stray-type-var validation) and any future prim consumer — previously
 * check.mochi's private `ctorPrims`.
 */
export const primTypeNames = ["number", "int", "float", "string", "bool", "unit"];
const keysOfFrom: <A>(fields: ({ name: Option<string> } & A)[], i: number) => string[] = _curry(
  2,
  <A>(fields: ({ name: Option<string> } & A)[], i: number) => {
    const $match = _Array_get(i, fields);
    switch ($match._tag) {
      case "None": {
        return [] as string[];
      }
      case "Some": {
        const { value: f } = $match;
        return _Array_prepend(_Option_unwrapOr(`_${show(i)}`, f.name), keysOfFrom(fields, i + 1));
      }
      default: {
        throw new Error("non-exhaustive match");
      }
    }
  },
);
export const keysOf: <A>(fields: ({ name: Option<string> } & A)[]) => string[] = <A>(
  fields: ({ name: Option<string> } & A)[],
) => keysOfFrom(fields, 0);
const builtinSpan: SpanAt = { start: 0, end: 0 };
const builtinCtor = (
  name: string,
  fields: { fieldType: TypeExpr; name: Option<string> }[],
): Ctor => ({ name: name, fields: fields, tagKey: "_tag", tagLit: name, span: builtinSpan });
const valueField = (label: string, ty: string): CtorField[] => [
  { name: Some(label) as Option<string>, fieldType: Ast.TyName(ty, builtinSpan) },
];
export const builtinTypeDecls: { name: string; params: string[]; ctors: Ctor[] }[] = [
  {
    name: "Option",
    params: ["a"],
    ctors: [builtinCtor("Some", valueField("value", "a")), builtinCtor("None", [] as CtorField[])],
  },
  {
    name: "Result",
    params: ["a", "e"],
    ctors: [
      builtinCtor("Ok", valueField("value", "a")),
      builtinCtor("Err", valueField("error", "e")),
    ],
  },
];
const declaresType = (stmts: Stmt[], i: number, name: string): boolean =>
  ((_v) =>
    _v._tag === "None"
      ? false
      : _v._tag === "Some" && _v.value._tag === "SType"
        ? (({ value: { name: n } }) => (n === name ? true : declaresType(stmts, i + 1, name)))(
            _v as Extract<Option<Stmt>, { _tag: "Some" }> & {
              value: Extract<Extract<Option<Stmt>, { _tag: "Some" }>["value"], { _tag: "SType" }>;
            },
          )
        : _v._tag === "Some"
          ? declaresType(stmts, i + 1, name)
          : (() => {
              throw new Error("non-exhaustive match");
            })())(_Array_get(i, stmts));
/**
 * The builtin decls a program does NOT declare again: a user `type` of the same
 * name replaces the builtin one, whose shape it must have (ADR 0257). Consumers seed from this list so all three
 * passes share one shadowing semantics.
 */
export const builtinDeclsFor: (
  stmts: Stmt[],
) => { name: string; params: string[]; ctors: Ctor[] }[] = (stmts: Stmt[]) =>
  filter(
    (bt: { name: string; params: string[]; ctors: Ctor[] }) => !declaresType(stmts, 0, bt.name),
    builtinTypeDecls,
  );
/**
 * The builtin decls a program does declare again.
 */
export const redeclaredBuiltins: (
  stmts: Stmt[],
) => { name: string; params: string[]; ctors: Ctor[] }[] = (stmts: Stmt[]) =>
  filter(
    (bt: { name: string; params: string[]; ctors: Ctor[] }) => declaresType(stmts, 0, bt.name),
    builtinTypeDecls,
  );
const withLabelOf = (builtin: CtorField[], fields: CtorField[]): CtorField[] =>
  ((_v) =>
    _v[0].length === 1 && _v[1].length === 1
      ? (([[b], [f]]) => [{ ...f, name: b.name }])(_v)
      : fields)(_tuple(builtin, fields));
const withLabelsOf: <A>(
  builtin: ({ name: string; fields: CtorField[] } & A)[],
  ctors: Ctor[],
) => Ctor[] = _curry(
  2,
  <A>(builtin: ({ name: string; fields: CtorField[] } & A)[], ctors: Ctor[]) =>
    map((c: Ctor) => {
      const $match = _Array_find(
        (b: { name: string; fields: CtorField[] } & A) => b.name === c.name,
        builtin,
      );
      switch ($match._tag) {
        case "Some": {
          const { value: b } = $match;
          return { ...c, fields: withLabelOf(b.fields, c.fields) };
        }
        case "None": {
          return c;
        }
        default: {
          throw new Error("non-exhaustive match");
        }
      }
    }, ctors),
);
/**
 * A module's own `Option` or `Result` with the payload labels of the builtin,
 * so its values are the prelude's (ADR 0257). The checker has verified that
 * the shapes agree.
 */
export const labelBuiltins: (stmts: Stmt[]) => Stmt[] = (stmts: Stmt[]) =>
  ((_v) =>
    _v.length === 0
      ? stmts
      : ((decls) =>
          map((s: Stmt) => {
            const $match = s;
            switch ($match._tag) {
              case "SType": {
                const {
                  name,
                  nameSpan,
                  params,
                  ctors,
                  alias,
                  aliasType,
                  exported,
                  doc,
                  span: sp,
                } = $match;
                const $match$ = _Array_find(
                  (bt: { name: string; params: string[]; ctors: Ctor[] }) => bt.name === name,
                  decls,
                );
                switch ($match$._tag) {
                  case "Some": {
                    const { value: bt } = $match$;
                    return Ast.SType(
                      name,
                      nameSpan,
                      params,
                      withLabelsOf(bt.ctors, ctors),
                      alias,
                      aliasType,
                      exported,
                      doc,
                      sp,
                    );
                  }
                  case "None": {
                    return s;
                  }
                  default: {
                    throw new Error("non-exhaustive match");
                  }
                }
              }
              default: {
                return s;
              }
            }
          }, stmts))(_v))(redeclaredBuiltins(stmts));
const seedRegCtorsFrom: <A, B, D>(
  ctors: ({ name: A; fields: B[] } & D)[],
  i: number,
  owner: string,
  acc: Map<A, CtorInfo>,
) => Map<A, CtorInfo> = _curry(
  4,
  <A, B, D>(
    ctors: ({ name: A; fields: B[] } & D)[],
    i: number,
    owner: string,
    acc: Map<A, CtorInfo>,
  ) => {
    const $match = _Array_get(i, ctors);
    switch ($match._tag) {
      case "None": {
        return acc;
      }
      case "Some": {
        const { value: c } = $match;
        return seedRegCtorsFrom(
          ctors,
          i + 1,
          owner,
          _Map_has(c.name, acc)
            ? acc
            : _Map_set(c.name, { owner: owner, arity: length(c.fields) }, acc),
        );
      }
      default: {
        throw new Error("non-exhaustive match");
      }
    }
  },
);
const seedRegDeclsFrom: <C, D, E>(
  decls: ({ name: string; ctors: ({ name: string; fields: C[] } & D)[] } & E)[],
  i: number,
  reg: Registry,
) => Registry = _curry(
  3,
  <C, D, E>(
    decls: ({ name: string; ctors: ({ name: string; fields: C[] } & D)[] } & E)[],
    i: number,
    reg: Registry,
  ) => {
    while (true) {
      if (Number.isInteger(i) && i >= 0 && i < decls.length) {
        {
          const $loopMatch = decls[i];
          {
            const bt = $loopMatch;
            const $recur0 = decls;
            const $recur1 = i + 1;
            const $recur2 = {
              ctors: seedRegCtorsFrom(bt.ctors, 0, bt.name, reg.ctors),
              types: _Map_set(
                bt.name,
                map((c: { name: string; fields: C[] } & D) => c.name, bt.ctors),
                reg.types,
              ),
            };
            decls = $recur0;
            i = $recur1;
            reg = $recur2;
            continue;
          }
        }
      } else {
        return reg;
      }
    }
  },
);
/**
 * A checker error at a span.
 */
export const checkErr: <D>(message: string, sp: { end: number; start: number } & D) => PErr =
  _curry(2, <D>(message: string, sp: { end: number; start: number } & D) => ({
    message: message,
    start: sp.start,
    end: sp.end,
  }));
const ctorsInto: <A, E, F>(
  ctors: ({ name: string; fields: A[] } & E)[],
  i: number,
  owner: string,
  sp: { end: number; start: number } & F,
  acc: Map<string, CtorInfo>,
) => Result<Map<string, CtorInfo>, PErr> = _curry(
  5,
  <A, E, F>(
    ctors: ({ name: string; fields: A[] } & E)[],
    i: number,
    owner: string,
    sp: { end: number; start: number } & F,
    acc: Map<string, CtorInfo>,
  ) => {
    const $match = _Array_get(i, ctors);
    switch ($match._tag) {
      case "None": {
        return Ok(acc) as Result<Map<string, CtorInfo>, PErr>;
      }
      case "Some": {
        const { value: c } = $match;
        return _Map_has(c.name, acc)
          ? (Err(checkErr(`duplicate constructor '${c.name}'`, sp)) as Result<
              Map<string, CtorInfo>,
              PErr
            >)
          : ctorsInto(
              ctors,
              i + 1,
              owner,
              sp,
              _Map_set(c.name, { owner: owner, arity: length(c.fields) }, acc),
            );
      }
      default: {
        throw new Error("non-exhaustive match");
      }
    }
  },
);
const buildLoop = (stmts: Stmt[], i: number, reg: Registry): Result<Registry, PErr> =>
  ((_v) =>
    _v._tag === "None"
      ? (Ok(reg) as Result<Registry, PErr>)
      : _v._tag === "Some" && _v.value._tag === "SType"
        ? (({ value: { name, ctors, span: sp } }) =>
            _Map_has(name, reg.types)
              ? (Err(checkErr(`duplicate type '${name}'`, sp)) as Result<Registry, PErr>)
              : _Result_flatMap(
                  (cs: Map<string, CtorInfo>) =>
                    buildLoop(stmts, i + 1, {
                      ctors: cs,
                      types: _Map_set(
                        name,
                        map((c: Ctor) => c.name, ctors),
                        reg.types,
                      ),
                    }),
                  ctorsInto(ctors, 0, name, sp, reg.ctors),
                ))(
            _v as Extract<Option<Stmt>, { _tag: "Some" }> & {
              value: Extract<Extract<Option<Stmt>, { _tag: "Some" }>["value"], { _tag: "SType" }>;
            },
          )
        : _v._tag === "Some"
          ? buildLoop(stmts, i + 1, reg)
          : (() => {
              throw new Error("non-exhaustive match");
            })())(_Array_get(i, stmts));
const buildRegistry: (stmts: Stmt[]) => Result<Registry, PErr> = (stmts: Stmt[]) =>
  _Result_map(
    (reg: Registry) => seedRegDeclsFrom(builtinDeclsFor(stmts), 0, reg),
    buildLoop(stmts, 0, emptyRegistry),
  );
const mergeMissing: <A, B>(keys: A[], from: Map<A, B>, into: Map<A, B>) => Map<A, B> = _curry(
  3,
  <A, B>(keys: A[], from: Map<A, B>, into: Map<A, B>) =>
    ((_v) =>
      _v.length === 0
        ? into
        : _v.length >= 1
          ? (([k, ...rest]) =>
              _Option_match(
                _Map_get(k, from),
                () => mergeMissing(rest, from, into),
                (v) => mergeMissing(rest, from, _Map_has(k, into) ? into : _Map_set(k, v, into)),
              ))(_v)
          : (() => {
              throw new Error("non-exhaustive match");
            })())(keys),
);
const mergeRegistry = (own: Registry, imported: Registry): Registry => ({
  ctors: mergeMissing(_Map_keys(imported.ctors), imported.ctors, own.ctors),
  types: mergeMissing(_Map_keys(imported.types), imported.types, own.types),
});
const moduleRegistry$ = (stmts: Stmt[], imported: Registry): Result<Registry, PErr> =>
  _Result_map((own: Registry) => mergeRegistry(own, imported), buildRegistry(stmts));
/**
 * The constructors that a module's patterns can name: its own, the builtins, and
 * the ones it imports.
 */
export const moduleRegistry: _Curry<
  [stmts: Stmt[], imported: Registry],
  Result<Registry, PErr>
> = _curry(2, moduleRegistry$);
const exportedRegLoop = (stmts: Stmt[], i0: number, reg0: Registry): Registry => {
  let i: number = i0;
  let reg: Registry = reg0;
  while (true) {
    if (Number.isInteger(i) && i >= 0 && i < stmts.length) {
      {
        const $loopMatch = stmts[i];
        if ($loopMatch._tag === "SType" && $loopMatch.exported === true) {
          const { name, ctors } = $loopMatch;
          const $recur0: number = i + 1;
          const $recur1: Registry = {
            ctors: seedRegCtorsFrom(ctors, 0, name, reg.ctors),
            types: _Map_set(
              name,
              map((c: Ctor) => c.name, ctors),
              reg.types,
            ),
          };
          i = $recur0;
          reg = $recur1;
          continue;
        }
        const $recur0: number = i + 1;
        const $recur1: Registry = reg;
        i = $recur0;
        reg = $recur1;
        continue;
      }
    } else {
      return reg;
    }
  }
};
export const exportedRegistry: (stmts: Stmt[]) => Registry = (stmts: Stmt[]) =>
  exportedRegLoop(stmts, 0, emptyRegistry);
export const tagEntryOf: (name: string) => string = (name: string) => `@tag:${name}`;
const withTag = (
  m: Map<string, string[]>,
  name: string,
  tagKey: string,
  tagLit: string,
): Map<string, string[]> =>
  tagKey === "_tag" && tagLit === name
    ? _Map_delete(tagEntryOf(name), m)
    : _Map_set(tagEntryOf(name), [tagKey, tagLit], m);
const ctorKeysInto: <A, B>(
  ctors: ({
    tagLit: string;
    tagKey: string;
    fields: ({ name: Option<string> } & A)[];
    name: string;
  } & B)[],
  i: number,
  m: Map<string, string[]>,
) => Map<string, string[]> = _curry(
  3,
  <A, B>(
    ctors: ({
      tagLit: string;
      tagKey: string;
      fields: ({ name: Option<string> } & A)[];
      name: string;
    } & B)[],
    i: number,
    m: Map<string, string[]>,
  ) =>
    ((_v) =>
      _v._tag === "None"
        ? m
        : _v._tag === "Some"
          ? (({ value: { name, fields, tagKey, tagLit } }) =>
              ctorKeysInto(
                ctors,
                i + 1,
                withTag(_Map_set(name, keysOf(fields), m), name, tagKey, tagLit),
              ))(
              _v as Extract<
                Option<
                  {
                    tagLit: string;
                    tagKey: string;
                    fields: ({ name: Option<string> } & A)[];
                    name: string;
                  } & B
                >,
                { _tag: "Some" }
              >,
            )
          : (() => {
              throw new Error("non-exhaustive match");
            })())(_Array_get(i, ctors)),
);
const ctorKeyOf$ = (ctor: string, ns: Option<string>): string => {
  const $match = ns;
  switch ($match._tag) {
    case "Some": {
      const { value: alias } = $match;
      return `${alias}.${ctor}`;
    }
    case "None": {
      return ctor;
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
/**
 * A ctor's registry key: bare `Click`, or `E.Click` through `import * as E`
 * (ADR 0082) — the qualified form keeps it distinct from a local `Click`.
 */
export const ctorKeyOf: _Curry<[ctor: string, ns: Option<string>], string> = _curry(2, ctorKeyOf$);
const bareCtor: (ctor: string) => string = (ctor: string) =>
  ((_v) => (_v.length === 2 ? (([, name]) => name)(_v) : ctor))(_Str_split(".", ctor));
const tagOf$ = (keys: Map<string, string[]>, ctor: string): [string, string] =>
  ((_v) =>
    _v._tag === "Some" && _v.value.length === 2
      ? (({ value: [key, lit] }) => _tuple(key, lit))(
          _v as Extract<Option<string[]>, { _tag: "Some" }>,
        )
      : _tuple("_tag", bareCtor(ctor)))(_Map_get(tagEntryOf(ctor), keys));
/**
 * A ctor's runtime discriminant `(key, literal)` — `("_tag", name)` unless
 * `@tag`/`@as` overrode it. The one lookup codegen and the TS backend share.
 */
export const tagOf: _Curry<[keys: Map<string, string[]>, ctor: string], [string, string]> = _curry(
  2,
  tagOf$,
);
const ctorKeysFrom = (stmts: Stmt[], i: number, m: Map<string, string[]>): Map<string, string[]> =>
  ((_v) =>
    _v._tag === "None"
      ? m
      : _v._tag === "Some" && _v.value._tag === "SType"
        ? (({ value: { ctors } }) => ctorKeysFrom(stmts, i + 1, ctorKeysInto(ctors, 0, m)))(
            _v as Extract<Option<Stmt>, { _tag: "Some" }> & {
              value: Extract<Extract<Option<Stmt>, { _tag: "Some" }>["value"], { _tag: "SType" }>;
            },
          )
        : _v._tag === "Some"
          ? ctorKeysFrom(stmts, i + 1, m)
          : (() => {
              throw new Error("non-exhaustive match");
            })())(_Array_get(i, stmts));
const ctorKeysFromStmts$ = (stmts: Stmt[], m: Map<string, string[]>): Map<string, string[]> =>
  ctorKeysFrom(stmts, 0, m);
export const ctorKeysFromStmts: _Curry<
  [stmts: Stmt[], m: Map<string, string[]>],
  Map<string, string[]>
> = _curry(2, ctorKeysFromStmts$);
const seedKeyCtorsFrom: <A, B, C>(
  ctors: ({ fields: ({ name: Option<string> } & B)[]; name: A } & C)[],
  i: number,
  m: Map<A, string[]>,
) => Map<A, string[]> = _curry(
  3,
  <A, B, C>(
    ctors: ({ fields: ({ name: Option<string> } & B)[]; name: A } & C)[],
    i: number,
    m: Map<A, string[]>,
  ) =>
    ((_v) =>
      _v._tag === "None"
        ? m
        : _v._tag === "Some"
          ? (({ value: { name, fields } }) =>
              seedKeyCtorsFrom(
                ctors,
                i + 1,
                _Map_has(name, m) ? m : _Map_set(name, keysOf(fields), m),
              ))(
              _v as Extract<
                Option<{ fields: ({ name: Option<string> } & B)[]; name: A } & C>,
                { _tag: "Some" }
              >,
            )
          : (() => {
              throw new Error("non-exhaustive match");
            })())(_Array_get(i, ctors)),
);
const seedKeyDeclsFrom: <A, B, C, D>(
  decls: ({ ctors: ({ fields: ({ name: Option<string> } & B)[]; name: A } & C)[] } & D)[],
  i: number,
  m: Map<A, string[]>,
) => Map<A, string[]> = _curry(
  3,
  <A, B, C, D>(
    decls: ({ ctors: ({ fields: ({ name: Option<string> } & B)[]; name: A } & C)[] } & D)[],
    i: number,
    m: Map<A, string[]>,
  ) =>
    ((_v) =>
      _v._tag === "None"
        ? m
        : _v._tag === "Some"
          ? (({ value: { ctors } }) =>
              seedKeyDeclsFrom(decls, i + 1, seedKeyCtorsFrom(ctors, 0, m)))(
              _v as Extract<
                Option<
                  { ctors: ({ fields: ({ name: Option<string> } & B)[]; name: A } & C)[] } & D
                >,
                { _tag: "Some" }
              >,
            )
          : (() => {
              throw new Error("non-exhaustive match");
            })())(_Array_get(i, decls)),
);
const seedBuiltinCtorKeys$ = (stmts: Stmt[], m: Map<string, string[]>): Map<string, string[]> =>
  seedKeyDeclsFrom(builtinDeclsFor(stmts), 0, m);
/**
 * Seed builtin variant ctor keys (Some/Ok/…) unless the program declares its
 * own type of that name, or the key is already present (a user decl or an
 * imported ctor's keys win).
 */
export const seedBuiltinCtorKeys: _Curry<
  [stmts: Stmt[], m: Map<string, string[]>],
  Map<string, string[]>
> = _curry(2, seedBuiltinCtorKeys$);
const exportedCtorKeysFrom = (
  stmts: Stmt[],
  i: number,
  m: Map<string, string[]>,
): Map<string, string[]> =>
  ((_v) =>
    _v._tag === "None"
      ? m
      : _v._tag === "Some" && _v.value._tag === "SType" && _v.value.exported === true
        ? (({ value: { ctors } }) => exportedCtorKeysFrom(stmts, i + 1, ctorKeysInto(ctors, 0, m)))(
            _v as Extract<Option<Stmt>, { _tag: "Some" }> & {
              value: Extract<Extract<Option<Stmt>, { _tag: "Some" }>["value"], { _tag: "SType" }>;
            },
          )
        : _v._tag === "Some"
          ? exportedCtorKeysFrom(stmts, i + 1, m)
          : (() => {
              throw new Error("non-exhaustive match");
            })())(_Array_get(i, stmts));
export const exportedCtorKeys: (stmts: Stmt[]) => Map<string, string[]> = (stmts: Stmt[]) =>
  exportedCtorKeysFrom(stmts, 0, new Map<string, string[]>());

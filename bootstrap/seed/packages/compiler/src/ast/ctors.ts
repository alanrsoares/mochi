import type { Ctor, CtorField, Span, Stmt, TypeExpr } from "./ast";

export type CtorInfo = { owner: string; arity: number };
export type Registry = { ctors: Map<string, CtorInfo>; types: Map<string, string[]> };

import type { Option, Result, _Curry } from "@mochi-lang/compiler/runtime";

import {
  Err,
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
  _Option_unwrapOr,
  _Result_flatMap,
  _Result_map,
  _Str_split,
  _Str_startsWith,
  _curry,
  _tuple,
  filter,
  length,
  map,
  show,
} from "@mochi-lang/compiler/runtime";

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
const builtinSpan: Span = { start: 0, end: 0 };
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
const declaresType = (stmts: Stmt[], i: number, name: string): boolean => {
  const $match = _Array_get(i, stmts);
  if (typeof $match === "object" && $match._tag === "None") {
    return false;
  }
  if (
    typeof $match === "object" &&
    $match._tag === "Some" &&
    typeof $match.value === "object" &&
    $match.value._tag === "SType"
  ) {
    const {
      value: { name: n },
    } = $match as Extract<Option<Stmt>, { _tag: "Some" }> & {
      value: Extract<Extract<Option<Stmt>, { _tag: "Some" }>["value"], { _tag: "SType" }>;
    };
    return n === name ? true : declaresType(stmts, i + 1, name);
  }
  if (typeof $match === "object" && $match._tag === "Some") {
    return declaresType(stmts, i + 1, name);
  }
  throw new Error("non-exhaustive match");
};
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
const withLabelOf = (builtin: CtorField[], fields: CtorField[]): CtorField[] => {
  const $match = _tuple(builtin, fields);
  if ($match[0].length === 1 && $match[1].length === 1) {
    const [[b], [f]] = $match;
    return [{ ...f, name: b.name }];
  }
  return fields;
};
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
export const labelBuiltins: (stmts: Stmt[]) => Stmt[] = (stmts: Stmt[]) => {
  const $match = redeclaredBuiltins(stmts);
  if ($match.length === 0) {
    return stmts;
  }
  {
    const decls = $match;
    return map((s: Stmt) => {
      const $match$ = s;
      switch ($match$._tag) {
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
          } = $match$;
          const $match$$ = _Array_find(
            (bt: { name: string; params: string[]; ctors: Ctor[] }) => bt.name === name,
            decls,
          );
          switch ($match$$._tag) {
            case "Some": {
              const { value: bt } = $match$$;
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
    }, stmts);
  }
};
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
export const checkErr: <A, B, C, D>(
  message: A,
  sp: { end: B; start: C } & D,
) => { message: A; start: C; end: B } = _curry(
  2,
  <A, B, C, D>(message: A, sp: { end: B; start: C } & D) => ({
    message: message,
    start: sp.start,
    end: sp.end,
  }),
);
const ctorsInto: <A, C, D, E, F>(
  ctors: ({ name: string; fields: A[] } & E)[],
  i: number,
  owner: string,
  sp: { end: C; start: D } & F,
  acc: Map<string, CtorInfo>,
) => Result<Map<string, CtorInfo>, { message: string; start: D; end: C }> = _curry(
  5,
  <A, C, D, E, F>(
    ctors: ({ name: string; fields: A[] } & E)[],
    i: number,
    owner: string,
    sp: { end: C; start: D } & F,
    acc: Map<string, CtorInfo>,
  ) => {
    const $match = _Array_get(i, ctors);
    switch ($match._tag) {
      case "None": {
        return Ok(acc) as Result<Map<string, CtorInfo>, { message: string; start: D; end: C }>;
      }
      case "Some": {
        const { value: c } = $match;
        return _Map_has(c.name, acc)
          ? (Err(checkErr(`duplicate constructor '${c.name}'`, sp)) as Result<
              Map<string, CtorInfo>,
              { message: string; start: D; end: C }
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
const buildLoop = (
  stmts: Stmt[],
  i: number,
  reg: Registry,
): Result<Registry, { message: string; start: number; end: number }> => {
  const $match = _Array_get(i, stmts);
  if (typeof $match === "object" && $match._tag === "None") {
    return Ok(reg) as Result<Registry, { message: string; start: number; end: number }>;
  }
  if (
    typeof $match === "object" &&
    $match._tag === "Some" &&
    typeof $match.value === "object" &&
    $match.value._tag === "SType"
  ) {
    const {
      value: { name, ctors, span: sp },
    } = $match as Extract<Option<Stmt>, { _tag: "Some" }> & {
      value: Extract<Extract<Option<Stmt>, { _tag: "Some" }>["value"], { _tag: "SType" }>;
    };
    return _Map_has(name, reg.types)
      ? (Err(checkErr(`duplicate type '${name}'`, sp)) as Result<
          Registry,
          { message: string; start: number; end: number }
        >)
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
        );
  }
  if (typeof $match === "object" && $match._tag === "Some") {
    return buildLoop(stmts, i + 1, reg);
  }
  throw new Error("non-exhaustive match");
};
const buildRegistry: (
  stmts: Stmt[],
) => Result<Registry, { message: string; start: number; end: number }> = (stmts: Stmt[]) =>
  _Result_map(
    (reg: Registry) => seedRegDeclsFrom(builtinDeclsFor(stmts), 0, reg),
    buildLoop(stmts, 0, emptyRegistry),
  );
const mergeMissing: <A, B>(keys: A[], from: Map<A, B>, into: Map<A, B>) => Map<A, B> = _curry(
  3,
  <A, B>(keys: A[], from: Map<A, B>, into: Map<A, B>) => {
    const $match = keys;
    if ($match.length === 0) {
      return into;
    }
    if ($match.length >= 1) {
      const [k, ...rest] = $match;
      const $match$ = _Map_get(k, from);
      switch ($match$._tag) {
        case "Some": {
          const { value: v } = $match$;
          return mergeMissing(rest, from, _Map_has(k, into) ? into : _Map_set(k, v, into));
        }
        case "None": {
          return mergeMissing(rest, from, into);
        }
        default: {
          throw new Error("non-exhaustive match");
        }
      }
    }
    throw new Error("non-exhaustive match");
  },
);
const mergeRegistry = (own: Registry, imported: Registry): Registry => ({
  ctors: mergeMissing(_Map_keys(imported.ctors), imported.ctors, own.ctors),
  types: mergeMissing(_Map_keys(imported.types), imported.types, own.types),
});
const moduleRegistry$ = (
  stmts: Stmt[],
  imported: Registry,
): Result<Registry, { message: string; start: number; end: number }> =>
  _Result_map((own: Registry) => mergeRegistry(own, imported), buildRegistry(stmts));
/**
 * The constructors that a module's patterns can name: its own, the builtins, and
 * the ones it imports.
 */
export const moduleRegistry: _Curry<
  [stmts: Stmt[], imported: Registry],
  Result<Registry, { message: string; start: number; end: number }>
> = _curry(2, moduleRegistry$);
const exportedRegLoop = (stmts: Stmt[], i0: number, reg0: Registry): Registry => {
  let i: number = i0;
  let reg: Registry = reg0;
  while (true) {
    if (Number.isInteger(i) && i >= 0 && i < stmts.length) {
      {
        const $loopMatch = stmts[i];
        if (
          typeof $loopMatch === "object" &&
          $loopMatch._tag === "SType" &&
          $loopMatch.exported === true
        ) {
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
export const isTagEntry: (key: string) => boolean = (key: string) =>
  _Str_startsWith(tagEntryOf(""), key);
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
  ) => {
    const $match = _Array_get(i, ctors);
    if (typeof $match === "object" && $match._tag === "None") {
      return m;
    }
    if (typeof $match === "object" && $match._tag === "Some") {
      const {
        value: { name, fields, tagKey, tagLit },
      } = $match as Extract<
        Option<
          {
            tagLit: string;
            tagKey: string;
            fields: ({ name: Option<string> } & A)[];
            name: string;
          } & B
        >,
        { _tag: "Some" }
      >;
      return ctorKeysInto(
        ctors,
        i + 1,
        withTag(_Map_set(name, keysOf(fields), m), name, tagKey, tagLit),
      );
    }
    throw new Error("non-exhaustive match");
  },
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
const bareCtor: (ctor: string) => string = (ctor: string) => {
  const $match = _Str_split(".", ctor);
  if ($match.length === 2) {
    const [, name] = $match;
    return name;
  }
  return ctor;
};
const tagOf$ = (keys: Map<string, string[]>, ctor: string): [string, string] => {
  const $match = _Map_get(tagEntryOf(ctor), keys);
  if (typeof $match === "object" && $match._tag === "Some" && $match.value.length === 2) {
    const {
      value: [key, lit],
    } = $match as Extract<Option<string[]>, { _tag: "Some" }>;
    return _tuple(key, lit);
  }
  return _tuple("_tag", bareCtor(ctor));
};
/**
 * A ctor's runtime discriminant `(key, literal)` — `("_tag", name)` unless
 * `@tag`/`@as` overrode it. The one lookup codegen and the TS backend share.
 */
export const tagOf: _Curry<[keys: Map<string, string[]>, ctor: string], [string, string]> = _curry(
  2,
  tagOf$,
);
const ctorKeysFrom = (
  stmts: Stmt[],
  i: number,
  m: Map<string, string[]>,
): Map<string, string[]> => {
  const $match = _Array_get(i, stmts);
  if (typeof $match === "object" && $match._tag === "None") {
    return m;
  }
  if (
    typeof $match === "object" &&
    $match._tag === "Some" &&
    typeof $match.value === "object" &&
    $match.value._tag === "SType"
  ) {
    const {
      value: { ctors },
    } = $match as Extract<Option<Stmt>, { _tag: "Some" }> & {
      value: Extract<Extract<Option<Stmt>, { _tag: "Some" }>["value"], { _tag: "SType" }>;
    };
    return ctorKeysFrom(stmts, i + 1, ctorKeysInto(ctors, 0, m));
  }
  if (typeof $match === "object" && $match._tag === "Some") {
    return ctorKeysFrom(stmts, i + 1, m);
  }
  throw new Error("non-exhaustive match");
};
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
  ) => {
    const $match = _Array_get(i, ctors);
    if (typeof $match === "object" && $match._tag === "None") {
      return m;
    }
    if (typeof $match === "object" && $match._tag === "Some") {
      const {
        value: { name, fields },
      } = $match as Extract<
        Option<{ fields: ({ name: Option<string> } & B)[]; name: A } & C>,
        { _tag: "Some" }
      >;
      return seedKeyCtorsFrom(
        ctors,
        i + 1,
        _Map_has(name, m) ? m : _Map_set(name, keysOf(fields), m),
      );
    }
    throw new Error("non-exhaustive match");
  },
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
  ) => {
    const $match = _Array_get(i, decls);
    if (typeof $match === "object" && $match._tag === "None") {
      return m;
    }
    if (typeof $match === "object" && $match._tag === "Some") {
      const {
        value: { ctors },
      } = $match as Extract<
        Option<{ ctors: ({ fields: ({ name: Option<string> } & B)[]; name: A } & C)[] } & D>,
        { _tag: "Some" }
      >;
      return seedKeyDeclsFrom(decls, i + 1, seedKeyCtorsFrom(ctors, 0, m));
    }
    throw new Error("non-exhaustive match");
  },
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
): Map<string, string[]> => {
  const $match = _Array_get(i, stmts);
  if (typeof $match === "object" && $match._tag === "None") {
    return m;
  }
  if (
    typeof $match === "object" &&
    $match._tag === "Some" &&
    typeof $match.value === "object" &&
    $match.value._tag === "SType" &&
    $match.value.exported === true
  ) {
    const {
      value: { ctors },
    } = $match as Extract<Option<Stmt>, { _tag: "Some" }> & {
      value: Extract<Extract<Option<Stmt>, { _tag: "Some" }>["value"], { _tag: "SType" }>;
    };
    return exportedCtorKeysFrom(stmts, i + 1, ctorKeysInto(ctors, 0, m));
  }
  if (typeof $match === "object" && $match._tag === "Some") {
    return exportedCtorKeysFrom(stmts, i + 1, m);
  }
  throw new Error("non-exhaustive match");
};
export const exportedCtorKeys: (stmts: Stmt[]) => Map<string, string[]> = (stmts: Stmt[]) =>
  exportedCtorKeysFrom(stmts, 0, new Map<string, string[]>());

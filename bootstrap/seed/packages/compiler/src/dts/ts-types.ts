import type { Tok } from "../lexer/lexer";
import type { Row, Ty } from "../infer/types";

/**
 * The rendering environment: generic letters for type AND row vars, plus the
 * record alias index. ONE record rather than two threaded arguments — every
 * emitted function is curried and `curriedOverloads` writes a signature per
 * composition of its arity (ADR 0037), so a second argument DOUBLES the
 * overload block of every renderer carrying it. Annotated at each use so the
 * row stays closed and folds to `TsEnv` rather than printing `{ vars: … } & R`.
 */
export type TsEnv = { vars: Map<number, string>; recs: Map<string, string> };

import type { Option, Result, _Curry } from "@mochi-lang/compiler/runtime";

import {
  None,
  Some,
  _Array_append,
  _Array_concat,
  _Array_flatMap,
  _Array_prepend,
  _Array_sort,
  _Map_delete,
  _Map_get,
  _Map_getOr,
  _Map_has,
  _Map_keys,
  _Map_set,
  _Map_size,
  _Option_exists,
  _Option_flatMap,
  _Option_map,
  _Option_unwrapOr,
  _Set_add,
  _Set_fromArray,
  _Set_has,
  _Str_codeAt,
  _Str_get,
  _Str_join,
  _Str_length,
  _Str_slice,
  _Str_startsWith,
  _Str_toLower,
  _Str_trim,
  _curry,
  _tuple,
  concat,
  eq,
  filter,
  length,
  map,
  reduce,
  show,
} from "@mochi-lang/compiler/runtime";

import {
  TyVar,
  TyCon,
  TyFn,
  TyRecord,
  TySingleton,
  TyOneOf,
  RowEmpty,
  RowVar,
  RowExtend,
  isUnit,
} from "../infer/types";
import { jsStringLit } from "../codegen/literals";
import { hasTags, widenOuterLits } from "../infer/schemes";

const tsEnv$ = (vars: Map<number, string>, recs: Map<string, string>): TsEnv => ({
  vars: vars,
  recs: recs,
});
export const tsEnv: _Curry<[vars: Map<number, string>, recs: Map<string, string>], TsEnv> = _curry(
  2,
  tsEnv$,
);
/**
 * Pinned (ADR 0044): a bare `#{}` generalizes to `Map<unknown, unknown>`, which
 * `_Curry`'s exact argument prefixes reject where the old overload block let it
 * through.
 */
const noVars: Map<number, string> = new Map<number, string>();
const noRecs: Map<string, string> = new Map<string, string>();
/**
 * Letters but no index — the many call sites with no module scope to fold in.
 */
export const plainEnv: (vars: Map<number, string>) => TsEnv = (vars: Map<number, string>) =>
  tsEnv$(vars, noRecs);
/**
 * Index but no letters: a fully concrete type has no generic head to name.
 */
export const recsEnv: (recs: Map<string, string>) => TsEnv = (recs: Map<string, string>) =>
  tsEnv$(noVars, recs);
const letters: string = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
/**
 * `A`, `B`, … then `T26`, `T27`, … past the alphabet.
 */
export const letterAt: (i: number) => string = (i: number) =>
  _Option_unwrapOr(`T${show(i)}`, _Str_get(i, letters));
/**
 * Is `name` one of `letterAt`?
 */
export const isLetter: (name: string) => boolean = (name: string) =>
  _Str_length(name) === 1 ||
  (_Str_startsWith("T", name) &&
    _Option_exists((c: number) => c >= 48 && c <= 57, _Str_codeAt(1, name)));
/**
 * The name of a parameter that has none: `a`, `b`, … then `t26`, `t27`, ….
 */
export const paramLetter: (i: number) => string = (i: number) => _Str_toLower(letterAt(i));
/**
 * Generic names for both type and row variables. The fresh supply is shared,
 * so the two lists have no colliding ids.
 */
export const genericNames: <A, B>(sc: { vars: A[]; rvars: A[] } & B) => Map<A, string> = <A, B>(
  sc: { vars: A[]; rvars: A[] } & B,
) => genericNamesFrom(_Array_concat(sc.vars, sc.rvars), 0, new Map<A, string>());
const genericNamesFrom: <A>(ids: A[], i: number, names: Map<A, string>) => Map<A, string> = _curry(
  3,
  <A>(ids: A[], i: number, names: Map<A, string>) => {
    while (true) {
      if (Number.isInteger(i) && i >= 0 && i < ids.length) {
        {
          const $loopMatch = ids[i];
          {
            const id = $loopMatch;
            const $recur0 = ids;
            const $recur1 = i + 1;
            const $recur2 = _Map_set(id, letterAt(i), names);
            ids = $recur0;
            i = $recur1;
            names = $recur2;
            continue;
          }
        }
      } else {
        return names;
      }
    }
  },
);
const primitiveTs: (name: string) => string = (name: string) => {
  const $match = name;
  if ($match === "number") {
    return "number";
  }
  if ($match === "int") {
    return "number";
  }
  if ($match === "float") {
    return "number";
  }
  if ($match === "string") {
    return "string";
  }
  if ($match === "bool") {
    return "boolean";
  }
  if ($match === "unit") {
    return "undefined";
  }
  if ($match === "Regex") {
    return "RegExp";
  }
  return name;
};
const namesOf = (ts: Ty[], env: TsEnv): string =>
  _Str_join(
    ", ",
    map((t: Ty) => tsOfRaw(t, env), ts),
  );
/**
 * `aliasRow` falls back to a bare con (`Node`) so a cycle still unifies with
 * the declaring module. A `.d.ts` records `Node` → `Ast.Node` in this index
 * under the bare name, which is never a row-shape key. Declaration hosts can
 * also supply nominal spellings here (ADR 0144). Empty entries fall through.
 */
const qualifiedCon = (name: string, env: TsEnv): string => {
  const $match = _Map_get(name, env.recs);
  if ($match._tag === "Some") {
    const { value: qual } = $match;
    if (qual !== "") {
      return qual;
    }
  }
  return primitiveTs(name);
};
/**
 * A plugin's text such as `any` or `(A | B)` takes no arguments, so a type with
 * arguments keeps its own name (ADR 0326).
 */
const nominal = (name: string, args: Ty[], env: TsEnv): string => {
  const shown: string = qualifiedCon(name, env);
  if (length(args) === 0) {
    return shown;
  } else {
    const head: string = shown === "any" || _Str_startsWith("(", shown) ? name : shown;
    return `${head}<${namesOf(args, env)}>`;
  }
};
const tsRowFields = (row: Row, env: TsEnv): [string[], Option<number>] => {
  const $match = row;
  switch ($match._tag) {
    case "RowEmpty": {
      return _tuple([] as string[], None as Option<number>);
    }
    case "RowVar": {
      const { id } = $match;
      return _tuple([] as string[], Some(id) as Option<number>);
    }
    case "RowExtend": {
      const { label, fieldType, optional, rest } = $match;
      const [fields, tail] = tsRowFields(rest, env);
      return _tuple(
        _Array_prepend(`${label}${optional ? "?" : ""}: ${tsOfRaw(fieldType, env)}`, fields),
        tail,
      );
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
/**
 * Fields of a CLOSED row, each rendered with NO index. `None` for an open row:
 * `{ … } & R` is not the alias, only its prefix, so it has no name to take.
 * Nested records are sorted too: `unify` reorders fields at every depth, and
 * an unsorted nested row would miss the alias even when the nested row itself
 * still folds (ADR 0107).
 */
const shapeFieldsFrom = (row: Row, vars: Map<number, string>): Option<string[]> => {
  const $match = row;
  switch ($match._tag) {
    case "RowEmpty": {
      return Some([] as string[]) as Option<string[]>;
    }
    case "RowVar": {
      return None as Option<string[]>;
    }
    case "RowExtend": {
      const { label, fieldType, optional, rest } = $match;
      return _Option_map(
        (fs: string[]) =>
          _Array_prepend(`${label}${optional ? "?" : ""}: ${shapeType(fieldType, vars)}`, fs),
        shapeFieldsFrom(rest, vars),
      );
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
/**
 * `inner[]`, where `inner` prints `elem`. A variable can print as a pinned
 * alias field, so its text says whether it needs parentheses.
 */
const arrayText = (elem: Ty, inner: string): string => {
  const compound: boolean = ((_v) =>
    _v._tag === "TyCon" && _v.name === "Task" && _v.args.length === 2
      ? true
      : _v._tag === "TyFn"
        ? true
        : _v._tag === "TyOneOf"
          ? true
          : _v._tag === "TyVar"
            ? length(splitTop(" => ", inner)) > 1 || length(splitTop(" | ", inner)) > 1
            : false)(elem);
  return compound ? `(${inner})[]` : `${inner}[]`;
};
const shapeJoined = (ts: Ty[], vars: Map<number, string>): string =>
  _Str_join(
    ", ",
    map((t: Ty) => shapeType(t, vars), ts),
  );
/**
 * Type text for a shape key. Same spelling as `tsOfRaw` with an empty index,
 * except a closed record's fields are sorted at every depth. `rowShapeKey` widens
 * the full type first: to widen it at each level is quadratic in its depth.
 */
const shapeType = (t: Ty, vars: Map<number, string>): string => {
  const $match = t;
  if ($match._tag === "TyRecord") {
    const { row } = $match;
    const $match$ = shapeFieldsFrom(row, vars);
    switch ($match$._tag) {
      case "None": {
        return tsOfRaw(t, plainEnv(vars));
      }
      case "Some": {
        const { value: fs } = $match$;
        return length(fs) === 0 ? "{}" : `{ ${_Str_join("; ", _Array_sort(fs))} }`;
      }
      default: {
        throw new Error("non-exhaustive match");
      }
    }
  }
  if ($match._tag === "TyCon" && $match.name === "Array" && $match.args.length === 1) {
    const {
      args: [elem],
    } = $match as Extract<Ty, { _tag: "TyCon" }>;
    const inner: string = shapeType(elem, vars);
    return arrayText(elem, inner);
  }
  if ($match._tag === "TyCon" && $match.name === "List" && $match.args.length === 1) {
    const {
      args: [elem],
    } = $match as Extract<Ty, { _tag: "TyCon" }>;
    return `Iterable<${shapeType(elem, vars)}>`;
  }
  if ($match._tag === "TyCon" && $match.name === "Dict" && $match.args.length === 1) {
    const {
      args: [elem],
    } = $match as Extract<Ty, { _tag: "TyCon" }>;
    return `Record<string, ${shapeType(elem, vars)}>`;
  }
  if ($match._tag === "TyCon" && $match.name === "Task" && $match.args.length === 2) {
    const {
      args: [value, error],
    } = $match as Extract<Ty, { _tag: "TyCon" }>;
    return `() => Promise<Result<${shapeType(value, vars)}, ${shapeType(error, vars)}>>`;
  }
  if ($match._tag === "TyCon" && $match.name === "tuple") {
    const { args: elems } = $match;
    return `[${shapeJoined(elems, vars)}]`;
  }
  if ($match._tag === "TyCon") {
    const { name, args } = $match;
    return length(args) === 0 ? primitiveTs(name) : `${name}<${shapeJoined(args, vars)}>`;
  }
  if ($match._tag === "TyOneOf") {
    const { members } = $match;
    return _Str_join(
      " | ",
      map((m: Ty) => {
        const $match$ = m;
        if ($match$._tag === "TySingleton" && $match$.base === "string") {
          const { value } = $match$;
          return jsStringLit(value);
        }
        if ($match$._tag === "TySingleton") {
          const { value } = $match$;
          return value;
        }
        return shapeType(m, vars);
      }, members),
    );
  }
  return tsOfRaw(t, plainEnv(vars));
};
const rowShapeKey$ = (row: Row, vars: Map<number, string>): Option<string> => {
  const $match = widenOuterLits(TyRecord(row));
  switch ($match._tag) {
    case "TyRecord": {
      const { row: wide } = $match;
      return _Option_map(
        (fs: string[]) => _Str_join("; ", _Array_sort(fs)),
        shapeFieldsFrom(wide, vars),
      );
    }
    default: {
      return None as Option<string>;
    }
  }
};
/**
 * The index key for a row. Sorted, because a row carries fields in the order
 * `unify` extended it: the same record type reaches `tsRow` as both
 * `{ ty; rvars; vars }` and `{ vars; rvars; ty }`, and both must key alike.
 * Rendered index-free so building the index and looking a row up in it can
 * never disagree about a nested field's spelling. Literals widen as in `tsOf`, which
 * keeps the tags of a nested union: two aliases can differ only in those.
 */
export const rowShapeKey: _Curry<[row: Row, vars: Map<number, string>], Option<string>> = _curry(
  2,
  rowShapeKey$,
);
/**
 * The declared name for a row, when the emitting module declared one. The
 * empty-index short-circuit keeps the key off the hot path for the many call
 * sites that render with no index at all.
 */
const aliasNameFor = (row: Row, env: TsEnv): Option<string> =>
  _Map_size(env.recs) === 0
    ? (None as Option<string>)
    : _Option_flatMap(
        (k: string) => {
          const $match = _Map_get(k, env.recs);
          if ($match._tag === "Some" && $match.value === "") {
            return None as Option<string>;
          }
          if ($match._tag === "Some") {
            const { value: name } = $match;
            return Some(name) as Option<string>;
          }
          if ($match._tag === "None") {
            return None as Option<string>;
          }
          throw new Error("non-exhaustive match");
        },
        rowShapeKey$(row, env.vars),
      );
const rowAliasName$ = (row: Row, recs: Map<string, string>): Option<string> =>
  aliasNameFor(row, recsEnv(recs));
/**
 * The record alias `row` prints as under `recs`, for plugin hooks (ADR 0055).
 */
export const rowAliasName: _Curry<[row: Row, recs: Map<string, string>], Option<string>> = _curry(
  2,
  rowAliasName$,
);
const showTags$ = (t: Ty, env: TsEnv): TsEnv => {
  if (_Map_size(env.recs) === 0) {
    return env;
  } else {
    const keys: string[] = _Array_flatMap((row: Row) => {
      const $match = rowShapeKey$(row, env.vars);
      switch ($match._tag) {
        case "Some": {
          const { value: key } = $match;
          return [key];
        }
        case "None": {
          return [] as string[];
        }
        default: {
          throw new Error("non-exhaustive match");
        }
      }
    }, tagRows(t));
    return length(keys) === 0
      ? env
      : tsEnv$(
          env.vars,
          reduce(
            _curry(2, (recs: Map<string, string>, key: string) => _Map_delete(key, recs)),
            env.recs,
            keys,
          ),
        );
  }
};
/**
 * `env` without the names that hide a literal tag of a union in `t`. The declaration of
 * such a record prints the tag as `string`, because a `string` fits it (ADR 0340).
 */
export const showTags: _Curry<[t: Ty, env: TsEnv], TsEnv> = _curry(2, showTags$);
const hidesTags$ = (t: Ty, env: TsEnv): boolean =>
  _Map_size(showTags$(t, env).recs) < _Map_size(env.recs);
/**
 * Does a name in `env` hide a literal tag in `t`?
 */
export const hidesTags: _Curry<[t: Ty, env: TsEnv], boolean> = _curry(2, hidesTags$);
const tagRows: (t: Ty) => Row[] = (t: Ty) => {
  const $match = t;
  switch ($match._tag) {
    case "TyOneOf": {
      const { members } = $match;
      const inner: Row[] = _Array_flatMap(tagRows, members);
      return hasTags(members)
        ? concat(
            inner,
            _Array_flatMap((m: Ty) => {
              const $match$ = m;
              switch ($match$._tag) {
                case "TyRecord": {
                  const { row } = $match$;
                  return [row];
                }
                default: {
                  return [] as Row[];
                }
              }
            }, members),
          )
        : inner;
    }
    case "TyCon": {
      const { args } = $match;
      return _Array_flatMap(tagRows, args);
    }
    case "TyFn": {
      const { from, to } = $match;
      return concat(tagRows(from), tagRows(to));
    }
    case "TyRecord": {
      const { row } = $match;
      const inner: Row[] = fieldTagRows(row);
      return length(inner) === 0 ? inner : _Array_append(row, inner);
    }
    default: {
      return [] as Row[];
    }
  }
};
const fieldTagRows: (row: Row) => Row[] = (row: Row) => {
  const $match = row;
  switch ($match._tag) {
    case "RowExtend": {
      const { fieldType: t, rest } = $match;
      return concat(tagRows(t), fieldTagRows(rest));
    }
    default: {
      return [] as Row[];
    }
  }
};
const tsRow = (row: Row, env: TsEnv): string => {
  const $match = aliasNameFor(row, env);
  switch ($match._tag) {
    case "Some": {
      const { value: alias } = $match;
      return alias;
    }
    case "None": {
      const [fields, tail] = tsRowFields(row, env);
      const body: string = length(fields) === 0 ? "{}" : `{ ${_Str_join("; ", fields)} }`;
      const $match$ = tail;
      switch ($match$._tag) {
        case "None": {
          return body;
        }
        case "Some": {
          const { value: id } = $match$;
          const $match$$ = _Map_get(id, env.vars);
          switch ($match$$._tag) {
            case "None": {
              return body;
            }
            case "Some": {
              const { value: name } = $match$$;
              return length(fields) === 0 ? name : `(${body} & ${name})`;
            }
            default: {
              throw new Error("non-exhaustive match");
            }
          }
        }
        default: {
          throw new Error("non-exhaustive match");
        }
      }
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
/**
 * A `unit` result renders `void`, not `undefined`: a declared fn type has to
 * accept the host's ordinary `() => void` callbacks (ADR 0055). Standalone
 * `unit` values stay `undefined`, which is what codegen emits.
 */
const tsReturn = (t: Ty, env: TsEnv): string => (isUnit(t) ? "void" : tsOfRaw(t, env));
const tsArrow = (fromT: Ty, toT: Ty, env: TsEnv): string =>
  isUnit(fromT) ? `() => ${tsReturn(toT, env)}` : tsArrowParams(fromT, toT, env, 0, [] as string[]);
const tsArrowParams = (fromT: Ty, toT: Ty, env: TsEnv, i: number, params: string[]): string => {
  while (true) {
    {
      const params1: string[] = _Array_append(`${paramLetter(i)}: ${tsOfRaw(fromT, env)}`, params);
      {
        const $loopMatch = toT;
        if ($loopMatch._tag === "TyFn") {
          const { from: nextFrom, to: nextTo } = $loopMatch;
          if (!isUnit(nextFrom)) {
            const $recur0 = nextFrom;
            const $recur1 = nextTo;
            const $recur2 = env;
            const $recur3 = i + 1;
            const $recur4 = params1;
            fromT = $recur0;
            toT = $recur1;
            env = $recur2;
            i = $recur3;
            params = $recur4;
            continue;
          }
        }
        return `(${_Str_join(", ", params1)}) => ${tsReturn(toT, env)}`;
      }
    }
  }
};
const tsOf$ = (t: Ty, env: TsEnv): string => tsOfRaw(widenOuterLits(t), env);
/**
 * Render an already-zonked HM type into strict TypeScript syntax. Bare
 * singleton types widen at this boundary just as the TS backend does.
 */
export const tsOf: _Curry<[t: Ty, env: TsEnv], string> = _curry(2, tsOf$);
const tsOfRaw = (t: Ty, env: TsEnv): string => {
  const $match = t;
  if ($match._tag === "TyVar") {
    const { id } = $match;
    return _Option_unwrapOr("unknown", _Map_get(id, env.vars));
  }
  if ($match._tag === "TyCon" && $match.name === "Array" && $match.args.length === 1) {
    const {
      args: [elem],
    } = $match as Extract<Ty, { _tag: "TyCon" }>;
    const inner: string = tsOfRaw(elem, env);
    return arrayText(elem, inner);
  }
  if ($match._tag === "TyCon" && $match.name === "List" && $match.args.length === 1) {
    const {
      args: [elem],
    } = $match as Extract<Ty, { _tag: "TyCon" }>;
    return `Iterable<${tsOfRaw(elem, env)}>`;
  }
  if ($match._tag === "TyCon" && $match.name === "Dict" && $match.args.length === 1) {
    const {
      args: [elem],
    } = $match as Extract<Ty, { _tag: "TyCon" }>;
    return `Record<string, ${tsOfRaw(elem, env)}>`;
  }
  if ($match._tag === "TyCon" && $match.name === "Task" && $match.args.length === 2) {
    const {
      args: [value, error],
    } = $match as Extract<Ty, { _tag: "TyCon" }>;
    return `() => Promise<Result<${tsOfRaw(value, env)}, ${tsOfRaw(error, env)}>>`;
  }
  if ($match._tag === "TyCon" && $match.name === "tuple") {
    const { args: elems } = $match;
    return `[${namesOf(elems, env)}]`;
  }
  if ($match._tag === "TyCon") {
    const { name, args } = $match;
    return nominal(name, args, env);
  }
  if ($match._tag === "TyFn") {
    const { from: fromT, to: toT } = $match;
    return tsArrow(fromT, toT, env);
  }
  if ($match._tag === "TyRecord") {
    const { row } = $match;
    return tsRow(row, env);
  }
  if ($match._tag === "TySingleton" && $match.base === "string") {
    const { value } = $match;
    return jsStringLit(value);
  }
  if ($match._tag === "TySingleton") {
    const { value } = $match;
    return value;
  }
  if ($match._tag === "TyOneOf") {
    const { members } = $match;
    return _Str_join(
      " | ",
      map((m: Ty) => {
        const text: string = tsOfRaw(m, env);
        const $match$ = m;
        if ($match$._tag === "TyFn") {
          return `(${text})`;
        }
        if ($match$._tag === "TyCon" && $match$.name === "Task" && $match$.args.length === 2) {
          return `(${text})`;
        }
        return text;
      }, members),
    );
  }
  throw new Error("non-exhaustive match");
};
const qualifyTy$ = (t: Ty, qualify: Map<string, string>): Ty => {
  const $match = t;
  switch ($match._tag) {
    case "TyVar": {
      const { id } = $match;
      return TyVar(id);
    }
    case "TyCon": {
      const { name, args } = $match;
      return TyCon(
        _Map_getOr(name, name, qualify),
        map((a: Ty) => qualifyTy$(a, qualify), args),
      );
    }
    case "TyFn": {
      const { from, to } = $match;
      return TyFn(qualifyTy$(from, qualify), qualifyTy$(to, qualify));
    }
    case "TyRecord": {
      const { row } = $match;
      return TyRecord(qualifyRow(row, qualify));
    }
    case "TySingleton": {
      const { base, value } = $match;
      return TySingleton(base, value);
    }
    case "TyOneOf": {
      const { members } = $match;
      return TyOneOf(map((m: Ty) => qualifyTy$(m, qualify), members));
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
/**
 * `t` with another name for each type in `qualify`: `Shape` -> `D.Shape` for one that
 * an `import * as D` brings (ADR 0046), or the spelling of a plugin (ADR 0326).
 */
export const qualifyTy: _Curry<[t: Ty, qualify: Map<string, string>], Ty> = _curry(2, qualifyTy$);
const qualifyRow = (row: Row, qualify: Map<string, string>): Row => {
  const $match = row;
  switch ($match._tag) {
    case "RowEmpty": {
      return RowEmpty as Row;
    }
    case "RowVar": {
      const { id } = $match;
      return RowVar(id);
    }
    case "RowExtend": {
      const { label, fieldType, optional, rest } = $match;
      return RowExtend(label, qualifyTy$(fieldType, qualify), optional, qualifyRow(rest, qualify));
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
/**
 * A scheme variable prints as `A`, `B`, … then `T26`. A nominal type named
 * `Tok` is not one of those letters, so it must not be treated as a hole.
 */
const isDigitChar: (ch: string) => boolean = (ch: string) => {
  const $match = _Str_codeAt(0, ch);
  switch ($match._tag) {
    case "Some": {
      const { value: n } = $match;
      return n >= 48 && n <= 57;
    }
    case "None": {
      return false;
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const isUpperChar: (ch: string) => boolean = (ch: string) => {
  const $match = _Str_codeAt(0, ch);
  switch ($match._tag) {
    case "Some": {
      const { value: n } = $match;
      return n >= 65 && n <= 90;
    }
    case "None": {
      return false;
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const allDigitsFrom = (s: string, i: number): boolean =>
  i >= _Str_length(s) ? i > 1 : isDigitChar(_Str_slice(i, i + 1, s)) && allDigitsFrom(s, i + 1);
const isTypeLetter: (s: string) => boolean = (s: string) =>
  _Str_length(s) === 1
    ? isUpperChar(s)
    : _Str_length(s) > 1 && _Str_slice(0, 1, s) === "T" && allDigitsFrom(s, 1);
const depthStep = (s: string, i: number, depth: number): number => {
  const ch: string = _Str_slice(i, i + 1, s);
  return ch === "<" || ch === "{" || ch === "(" || ch === "["
    ? depth + 1
    : ch === "}" || ch === ")" || ch === "]"
      ? depth - 1
      : ch === ">" && (i === 0 || _Str_slice(i - 1, i, s) !== "=")
        ? depth - 1
        : depth;
};
const hasSuffix = (suf: string, s: string): boolean => {
  const n: number = _Str_length(suf);
  const m: number = _Str_length(s);
  return m >= n && _Str_slice(m - n, m, s) === suf;
};
/**
 * Split on `sep` only at bracket depth 0, so a nested `{ end: number; start: number }`
 * stays one field.
 */
const splitTop = (sep: string, s: string): string[] => splitTopAt(sep, s, 0, 0, 0, [] as string[]);
const splitTopAt = (
  sep: string,
  s: string,
  i: number,
  depth: number,
  start: number,
  acc: string[],
): string[] => {
  while (true) {
    if (i >= _Str_length(s)) {
      return _Array_append(_Str_slice(start, _Str_length(s), s), acc);
    } else {
      {
        const n: number = _Str_length(sep);
        if (depth === 0 && i + n <= _Str_length(s) && _Str_slice(i, i + n, s) === sep) {
          const $recur0 = sep;
          const $recur1 = s;
          const $recur2 = i + n;
          const $recur3 = 0;
          const $recur4 = i + n;
          acc.push(_Str_slice(start, i, s));
          sep = $recur0;
          s = $recur1;
          i = $recur2;
          depth = $recur3;
          start = $recur4;
          continue;
        } else {
          const $recur0 = sep;
          const $recur1 = s;
          const $recur2 = i + 1;
          const $recur3 = depthStep(s, i, depth);
          const $recur4 = start;
          const $recur5 = acc;
          sep = $recur0;
          s = $recur1;
          i = $recur2;
          depth = $recur3;
          start = $recur4;
          acc = $recur5;
          continue;
        }
      }
    }
  }
};
const findTop = (ch: string, s: string, i: number, depth: number): Option<number> => {
  while (true) {
    if (i >= _Str_length(s)) {
      return None as Option<number>;
    } else {
      if (depth === 0 && _Str_slice(i, i + 1, s) === ch) {
        return Some(i) as Option<number>;
      } else {
        const $recur0 = ch;
        const $recur1 = s;
        const $recur2 = i + 1;
        const $recur3 = depthStep(s, i, depth);
        ch = $recur0;
        s = $recur1;
        i = $recur2;
        depth = $recur3;
        continue;
      }
    }
  }
};
const bindLetter: <A, B>(letter: A, concrete: B, subst: Map<A, B>) => Option<Map<A, B>> = _curry(
  3,
  <A, B>(letter: A, concrete: B, subst: Map<A, B>) => {
    const $match = _Map_get(letter, subst);
    switch ($match._tag) {
      case "None": {
        return Some(_Map_set(letter, concrete, subst)) as Option<Map<A, B>>;
      }
      case "Some": {
        const { value: prev } = $match;
        return eq(prev, concrete) ? (Some(subst) as Option<Map<A, B>>) : None;
      }
      default: {
        throw new Error("non-exhaustive match");
      }
    }
  },
);
const agreeList = (
  useTs: string[],
  aliasTs: string[],
  subst: Map<string, string>,
  i: number,
): Option<Map<string, string>> => {
  while (true) {
    if (length(useTs) !== length(aliasTs)) {
      return None as Option<Map<string, string>>;
    } else {
      if (i >= length(useTs)) {
        return Some(subst) as Option<Map<string, string>>;
      } else {
        if (Number.isInteger(i) && i >= 0 && i < useTs.length) {
          {
            const $loopMatch = useTs[i];
            {
              const u = $loopMatch;
              if (Number.isInteger(i) && i >= 0 && i < aliasTs.length) {
                {
                  const $loopMatch = aliasTs[i];
                  {
                    const a = $loopMatch;
                    {
                      const $loopMatch = typesAgree(u, a, subst);
                      if ($loopMatch._tag === "None") {
                        return None as Option<Map<string, string>>;
                      }
                      if ($loopMatch._tag === "Some") {
                        const { value: subst1 } = $loopMatch;
                        const $recur0 = useTs;
                        const $recur1 = aliasTs;
                        const $recur2 = subst1;
                        const $recur3 = i + 1;
                        useTs = $recur0;
                        aliasTs = $recur1;
                        subst = $recur2;
                        i = $recur3;
                        continue;
                      }
                      throw new Error("non-exhaustive match");
                    }
                  }
                }
              } else {
                return None as Option<Map<string, string>>;
              }
            }
          }
        } else {
          return None as Option<Map<string, string>>;
        }
      }
    }
  }
};
const peelApp: (s: string) => Option<{ name: string; args: string }> = (s: string) => {
  const $match = findTop("<", s, 0, 0);
  switch ($match._tag) {
    case "None": {
      return None as Option<{ name: string; args: string }>;
    }
    case "Some": {
      const { value: i } = $match;
      return hasSuffix(">", s) && i > 0
        ? (Some({
            name: _Str_slice(0, i, s),
            args: _Str_slice(i + 1, _Str_length(s) - 1, s),
          }) as Option<{ name: string; args: string }>)
        : (None as Option<{ name: string; args: string }>);
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const wrapped = (open: string, close: string, s: string): boolean =>
  _Str_startsWith(open, s) && hasSuffix(close, s) && _Str_length(s) >= 2;
const innerOf: (s: string) => string = (s: string) => _Str_slice(1, _Str_length(s) - 1, s);
const stripParens: (s: string) => string = (s: string) =>
  wrapped("(", ")", s) ? _Str_slice(1, _Str_length(s) - 1, s) : s;
const agreeArray = (
  useT: string,
  aliasT: string,
  subst: Map<string, string>,
): Option<Map<string, string>> =>
  hasSuffix("[]", useT) && hasSuffix("[]", aliasT)
    ? typesAgree(
        stripParens(_Str_slice(0, _Str_length(useT) - 2, useT)),
        stripParens(_Str_slice(0, _Str_length(aliasT) - 2, aliasT)),
        subst,
      )
    : (None as Option<Map<string, string>>);
const agreeApp = (
  useT: string,
  aliasT: string,
  subst: Map<string, string>,
): Option<Map<string, string>> => {
  const $match = peelApp(useT);
  switch ($match._tag) {
    case "None": {
      return None as Option<Map<string, string>>;
    }
    case "Some": {
      const { value: u } = $match;
      const $match$ = peelApp(aliasT);
      switch ($match$._tag) {
        case "None": {
          return None as Option<Map<string, string>>;
        }
        case "Some": {
          const { value: a } = $match$;
          return u.name === a.name
            ? agreeList(splitTop(", ", u.args), splitTop(", ", a.args), subst, 0)
            : (None as Option<Map<string, string>>);
        }
        default: {
          throw new Error("non-exhaustive match");
        }
      }
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const splitLabel: (s: string) => Option<{ label: string; ty: string }> = (s: string) => {
  const $match = findTop(":", s, 0, 0);
  switch ($match._tag) {
    case "None": {
      return None as Option<{ label: string; ty: string }>;
    }
    case "Some": {
      const { value: i } = $match;
      return Some({
        label: _Str_slice(0, i, s),
        ty: _Str_slice(i + 1, _Str_length(s), s),
      }) as Option<{ label: string; ty: string }>;
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const fieldAgree = (
  useF: string,
  aliasF: string,
  subst: Map<string, string>,
): Option<Map<string, string>> => {
  const $match = splitLabel(useF);
  switch ($match._tag) {
    case "None": {
      return None as Option<Map<string, string>>;
    }
    case "Some": {
      const { value: u } = $match;
      const $match$ = splitLabel(aliasF);
      switch ($match$._tag) {
        case "None": {
          return None as Option<Map<string, string>>;
        }
        case "Some": {
          const { value: a } = $match$;
          return _Str_trim(u.label) === _Str_trim(a.label)
            ? typesAgree(_Str_trim(u.ty), _Str_trim(a.ty), subst)
            : (None as Option<Map<string, string>>);
        }
        default: {
          throw new Error("non-exhaustive match");
        }
      }
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const fieldsAgree = (
  useFs: string[],
  aliasFs: string[],
  subst: Map<string, string>,
): Option<Map<string, string>> => agreeFields(useFs, aliasFs, subst, 0);
const agreeFields = (
  useFs: string[],
  aliasFs: string[],
  subst: Map<string, string>,
  i: number,
): Option<Map<string, string>> => {
  while (true) {
    if (length(useFs) !== length(aliasFs)) {
      return None as Option<Map<string, string>>;
    } else {
      if (i >= length(useFs)) {
        return Some(subst) as Option<Map<string, string>>;
      } else {
        if (Number.isInteger(i) && i >= 0 && i < useFs.length) {
          {
            const $loopMatch = useFs[i];
            {
              const u = $loopMatch;
              if (Number.isInteger(i) && i >= 0 && i < aliasFs.length) {
                {
                  const $loopMatch = aliasFs[i];
                  {
                    const a = $loopMatch;
                    {
                      const $loopMatch = fieldAgree(u, a, subst);
                      if ($loopMatch._tag === "None") {
                        return None as Option<Map<string, string>>;
                      }
                      if ($loopMatch._tag === "Some") {
                        const { value: subst1 } = $loopMatch;
                        const $recur0 = useFs;
                        const $recur1 = aliasFs;
                        const $recur2 = subst1;
                        const $recur3 = i + 1;
                        useFs = $recur0;
                        aliasFs = $recur1;
                        subst = $recur2;
                        i = $recur3;
                        continue;
                      }
                      throw new Error("non-exhaustive match");
                    }
                  }
                }
              } else {
                return None as Option<Map<string, string>>;
              }
            }
          }
        } else {
          return None as Option<Map<string, string>>;
        }
      }
    }
  }
};
const agreeBrace = (
  useT: string,
  aliasT: string,
  subst: Map<string, string>,
): Option<Map<string, string>> =>
  wrapped("{", "}", useT) && wrapped("{", "}", aliasT)
    ? fieldsAgree(splitTop("; ", innerOf(useT)), splitTop("; ", innerOf(aliasT)), subst)
    : (None as Option<Map<string, string>>);
const agreeTuple = (
  useT: string,
  aliasT: string,
  subst: Map<string, string>,
): Option<Map<string, string>> =>
  wrapped("[", "]", useT) && wrapped("[", "]", aliasT)
    ? agreeList(splitTop(", ", innerOf(useT)), splitTop(", ", innerOf(aliasT)), subst, 0)
    : (None as Option<Map<string, string>>);
const agreeUnion = (
  useT: string,
  aliasT: string,
  subst: Map<string, string>,
): Option<Map<string, string>> => {
  const us: string[] = splitTop(" | ", useT);
  const als: string[] = splitTop(" | ", aliasT);
  return length(us) > 1 && length(us) === length(als)
    ? agreeList(us, als, subst, 0)
    : (None as Option<Map<string, string>>);
};
const firstSome: <A>(a: Option<A>, b: Option<A>) => Option<A> = _curry(
  2,
  <A>(a: Option<A>, b: Option<A>) => {
    const $match = a;
    switch ($match._tag) {
      case "Some": {
        return a;
      }
      case "None": {
        return b;
      }
      default: {
        throw new Error("non-exhaustive match");
      }
    }
  },
);
/**
 * `useT` matches `aliasT` exactly, or by binding a scheme letter (`A`, `T26`)
 * to the alias's concrete spelling. The binding has to be consistent: `A`
 * cannot be `number` in one field and `string` in another.
 */
const typesAgree = (
  useT: string,
  aliasT: string,
  subst: Map<string, string>,
): Option<Map<string, string>> =>
  useT === aliasT
    ? (Some(subst) as Option<Map<string, string>>)
    : isTypeLetter(useT)
      ? bindLetter(useT, aliasT, subst)
      : firstSome(
          agreeArray(useT, aliasT, subst),
          firstSome(
            agreeApp(useT, aliasT, subst),
            firstSome(
              agreeBrace(useT, aliasT, subst),
              firstSome(agreeTuple(useT, aliasT, subst), agreeUnion(useT, aliasT, subst)),
            ),
          ),
        );
/**
 * One alias explains this closed row. Two aliases (a `{ x: A, y: B }` that
 * matches both a numeric point and a string point) explain nothing — folding
 * either name would be a guess.
 */
const uniqueSubst = (
  useFs: string[],
  useLabel: Option<string>,
  keys: string[],
  i: number,
  found: Option<Map<string, string>>,
): Option<Map<string, string>> => {
  while (true) {
    if (Number.isInteger(i) && i >= 0 && i < keys.length) {
      {
        const $loopMatch = keys[i];
        {
          const k = $loopMatch;
          {
            const $loopMatch = keyAgrees(useFs, useLabel, k);
            if ($loopMatch._tag === "None") {
              const $recur0 = useFs;
              const $recur1 = useLabel;
              const $recur2 = keys;
              const $recur3 = i + 1;
              const $recur4 = found;
              useFs = $recur0;
              useLabel = $recur1;
              keys = $recur2;
              i = $recur3;
              found = $recur4;
              continue;
            }
            if ($loopMatch._tag === "Some") {
              const { value: subst } = $loopMatch;
              {
                const $loopMatch = found;
                if ($loopMatch._tag === "None") {
                  const $recur0 = useFs;
                  const $recur1 = useLabel;
                  const $recur2 = keys;
                  const $recur3 = i + 1;
                  const $recur4 = Some(subst) as Option<Map<string, string>>;
                  useFs = $recur0;
                  useLabel = $recur1;
                  keys = $recur2;
                  i = $recur3;
                  found = $recur4;
                  continue;
                }
                if ($loopMatch._tag === "Some") {
                  const $recur0 = useFs;
                  const $recur1 = useLabel;
                  const $recur2 = keys;
                  const $recur3 = i + 1;
                  const $recur4 = Some(new Map([["*", ""]])) as Option<Map<string, string>>;
                  useFs = $recur0;
                  useLabel = $recur1;
                  keys = $recur2;
                  i = $recur3;
                  found = $recur4;
                  continue;
                }
                throw new Error("non-exhaustive match");
              }
            }
            throw new Error("non-exhaustive match");
          }
        }
      }
    } else {
      return found;
    }
  }
};
/**
 * `fieldsAgree` needs the first labels to agree. Checking that first skips
 * splitting most alias keys, which dominated typed emit (ADR 0231).
 */
const keyAgrees = (
  useFs: string[],
  useLabel: Option<string>,
  k: string,
): Option<Map<string, string>> =>
  sameLabel(useLabel, firstLabel(k))
    ? fieldsAgree(useFs, splitTop("; ", k), new Map<string, string>())
    : (None as Option<Map<string, string>>);
const firstLabel: (s: string) => Option<string> = (s: string) => {
  const $match = findTop(":", s, 0, 0);
  switch ($match._tag) {
    case "None": {
      return None as Option<string>;
    }
    case "Some": {
      const { value: i } = $match;
      return Some(_Str_trim(_Str_slice(0, i, s))) as Option<string>;
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const sameLabel: <A>(a: Option<A>, b: Option<A>) => boolean = _curry(
  2,
  <A>(a: Option<A>, b: Option<A>) => {
    const $match = a;
    switch ($match._tag) {
      case "None": {
        return true;
      }
      case "Some": {
        const { value: x } = $match;
        const $match$ = b;
        switch ($match$._tag) {
          case "None": {
            return true;
          }
          case "Some": {
            const { value: y } = $match$;
            return eq(x, y);
          }
          default: {
            throw new Error("non-exhaustive match");
          }
        }
      }
      default: {
        throw new Error("non-exhaustive match");
      }
    }
  },
);
const substOf: <A, B>(
  useKey: string,
  env: { recs: Map<string, A> } & B,
) => Option<Map<string, string>> = _curry(
  2,
  <A, B>(useKey: string, env: { recs: Map<string, A> } & B) => {
    const $match = uniqueSubst(
      splitTop("; ", useKey),
      firstLabel(useKey),
      _Map_keys(env.recs),
      0,
      None as Option<Map<string, string>>,
    );
    switch ($match._tag) {
      case "None": {
        return None as Option<Map<string, string>>;
      }
      case "Some": {
        const { value: subst } = $match;
        return _Map_has("*", subst)
          ? (None as Option<Map<string, string>>)
          : (Some(subst) as Option<Map<string, string>>);
      }
      default: {
        throw new Error("non-exhaustive match");
      }
    }
  },
);
const idForLetter: <A, B>(letter: A, ids: B[], vars: Map<B, A>, i: number) => Option<B> = _curry(
  4,
  <A, B>(letter: A, ids: B[], vars: Map<B, A>, i: number) => {
    while (true) {
      if (Number.isInteger(i) && i >= 0 && i < ids.length) {
        {
          const $loopMatch = ids[i];
          {
            const id = $loopMatch;
            {
              const $loopMatch = _Map_get(id, vars);
              if ($loopMatch._tag === "Some") {
                const { value: name } = $loopMatch;
                if (eq(name, letter)) {
                  return Some(id) as Option<B>;
                } else {
                  const $recur0 = letter;
                  const $recur1 = ids;
                  const $recur2 = vars;
                  const $recur3 = i + 1;
                  letter = $recur0;
                  ids = $recur1;
                  vars = $recur2;
                  i = $recur3;
                  continue;
                }
              }
              if ($loopMatch._tag === "None") {
                const $recur0 = letter;
                const $recur1 = ids;
                const $recur2 = vars;
                const $recur3 = i + 1;
                letter = $recur0;
                ids = $recur1;
                vars = $recur2;
                i = $recur3;
                continue;
              }
              throw new Error("non-exhaustive match");
            }
          }
        }
      } else {
        return None;
      }
    }
  },
);
/**
 * A variable pinned to two different concrete types is dropped. Printing it
 * as either one would make the other occurrence not assignable.
 */
const notePin: <A, B>(
  id: A,
  concrete: B,
  st: { bad: Set<A>; pins: Map<A, B> },
) => { bad: Set<A>; pins: Map<A, B> } = _curry(
  3,
  <A, B>(id: A, concrete: B, st: { bad: Set<A>; pins: Map<A, B> }) => {
    if (_Set_has(id, st.bad)) {
      return st;
    } else {
      const $match = _Map_get(id, st.pins);
      switch ($match._tag) {
        case "None": {
          return { pins: _Map_set(id, concrete, st.pins), bad: st.bad };
        }
        case "Some": {
          const { value: prev } = $match;
          return eq(prev, concrete)
            ? st
            : { pins: _Map_delete(id, st.pins), bad: _Set_add(id, st.bad) };
        }
        default: {
          throw new Error("non-exhaustive match");
        }
      }
    }
  },
);
const mergeSubst: <A, B, C>(
  letters: A[],
  subst: Map<A, B>,
  vars: Map<C, A>,
  ids: C[],
  st: { bad: Set<C>; pins: Map<C, B> },
  i: number,
) => { bad: Set<C>; pins: Map<C, B> } = _curry(
  6,
  <A, B, C>(
    letters: A[],
    subst: Map<A, B>,
    vars: Map<C, A>,
    ids: C[],
    st: { bad: Set<C>; pins: Map<C, B> },
    i: number,
  ) => {
    while (true) {
      if (Number.isInteger(i) && i >= 0 && i < letters.length) {
        {
          const $loopMatch = letters[i];
          {
            const letter = $loopMatch;
            {
              const $loopMatch = _Map_get(letter, subst);
              if ($loopMatch._tag === "None") {
                const $recur0 = letters;
                const $recur1 = subst;
                const $recur2 = vars;
                const $recur3 = ids;
                const $recur4 = st;
                const $recur5 = i + 1;
                letters = $recur0;
                subst = $recur1;
                vars = $recur2;
                ids = $recur3;
                st = $recur4;
                i = $recur5;
                continue;
              }
              if ($loopMatch._tag === "Some") {
                const { value: concrete } = $loopMatch;
                {
                  const $loopMatch = idForLetter(letter, ids, vars, 0);
                  if ($loopMatch._tag === "None") {
                    const $recur0 = letters;
                    const $recur1 = subst;
                    const $recur2 = vars;
                    const $recur3 = ids;
                    const $recur4 = st;
                    const $recur5 = i + 1;
                    letters = $recur0;
                    subst = $recur1;
                    vars = $recur2;
                    ids = $recur3;
                    st = $recur4;
                    i = $recur5;
                    continue;
                  }
                  if ($loopMatch._tag === "Some") {
                    const { value: id } = $loopMatch;
                    const $recur0 = letters;
                    const $recur1 = subst;
                    const $recur2 = vars;
                    const $recur3 = ids;
                    const $recur4 = notePin(id, concrete, st);
                    const $recur5 = i + 1;
                    letters = $recur0;
                    subst = $recur1;
                    vars = $recur2;
                    ids = $recur3;
                    st = $recur4;
                    i = $recur5;
                    continue;
                  }
                  throw new Error("non-exhaustive match");
                }
              }
              throw new Error("non-exhaustive match");
            }
          }
        }
      } else {
        return st;
      }
    }
  },
);
const emptyPins: { pins: Map<number, string>; bad: Set<number> } = {
  pins: new Map<number, string>(),
  bad: _Set_fromArray([] as number[]),
};
const considerClosed: <A, B>(
  row: Row,
  env: { vars: Map<number, string>; recs: Map<string, A> } & B,
  st: { bad: Set<number>; pins: Map<number, string> },
) => { bad: Set<number>; pins: Map<number, string> } = _curry(
  3,
  <A, B>(
    row: Row,
    env: { vars: Map<number, string>; recs: Map<string, A> } & B,
    st: { bad: Set<number>; pins: Map<number, string> },
  ) => {
    const $match = rowShapeKey$(row, env.vars);
    switch ($match._tag) {
      case "None": {
        return st;
      }
      case "Some": {
        const { value: key } = $match;
        const $match$ = _Map_get(key, env.recs);
        switch ($match$._tag) {
          case "Some": {
            return st;
          }
          case "None": {
            const $match$$ = substOf(key, env);
            switch ($match$$._tag) {
              case "None": {
                return st;
              }
              case "Some": {
                const { value: subst } = $match$$;
                return mergeSubst(_Map_keys(subst), subst, env.vars, _Map_keys(env.vars), st, 0);
              }
              default: {
                throw new Error("non-exhaustive match");
              }
            }
          }
          default: {
            throw new Error("non-exhaustive match");
          }
        }
      }
      default: {
        throw new Error("non-exhaustive match");
      }
    }
  },
);
const pinInTys: <A, B>(
  ts: Ty[],
  env: { vars: Map<number, string>; recs: Map<string, A> } & B,
  st: { bad: Set<number>; pins: Map<number, string> },
  i: number,
) => { bad: Set<number>; pins: Map<number, string> } = _curry(
  4,
  <A, B>(
    ts: Ty[],
    env: { vars: Map<number, string>; recs: Map<string, A> } & B,
    st: { bad: Set<number>; pins: Map<number, string> },
    i: number,
  ) => {
    while (true) {
      if (Number.isInteger(i) && i >= 0 && i < ts.length) {
        {
          const $loopMatch = ts[i];
          {
            const t = $loopMatch;
            const $recur0 = ts;
            const $recur1 = env;
            const $recur2 = pinInTy(t, env, st);
            const $recur3 = i + 1;
            ts = $recur0;
            env = $recur1;
            st = $recur2;
            i = $recur3;
            continue;
          }
        }
      } else {
        return st;
      }
    }
  },
);
const pinInRow: <A, B>(
  row: Row,
  env: { vars: Map<number, string>; recs: Map<string, A> } & B,
  st: { bad: Set<number>; pins: Map<number, string> },
) => { bad: Set<number>; pins: Map<number, string> } = _curry(
  3,
  <A, B>(
    row: Row,
    env: { vars: Map<number, string>; recs: Map<string, A> } & B,
    st: { bad: Set<number>; pins: Map<number, string> },
  ) => {
    while (true) {
      {
        const $loopMatch = row;
        if ($loopMatch._tag === "RowExtend") {
          const { fieldType: ft, rest } = $loopMatch;
          const $recur0 = rest;
          const $recur1 = env;
          const $recur2 = pinInTy(ft, env, st);
          row = $recur0;
          env = $recur1;
          st = $recur2;
          continue;
        }
        return st;
      }
    }
  },
);
const pinInTy: <A, B>(
  t: Ty,
  env: { vars: Map<number, string>; recs: Map<string, A> } & B,
  st: { bad: Set<number>; pins: Map<number, string> },
) => { bad: Set<number>; pins: Map<number, string> } = _curry(
  3,
  <A, B>(
    t: Ty,
    env: { vars: Map<number, string>; recs: Map<string, A> } & B,
    st: { bad: Set<number>; pins: Map<number, string> },
  ) => {
    while (true) {
      {
        const $loopMatch = t;
        if ($loopMatch._tag === "TyRecord") {
          const { row } = $loopMatch;
          return pinInRow(row, env, considerClosed(row, env, st));
        }
        if ($loopMatch._tag === "TyFn") {
          const { from: a, to: b } = $loopMatch;
          const $recur0 = b;
          const $recur1 = env;
          const $recur2 = pinInTy(a, env, st);
          t = $recur0;
          env = $recur1;
          st = $recur2;
          continue;
        }
        if ($loopMatch._tag === "TyCon") {
          const { args } = $loopMatch;
          return pinInTys(args, env, st, 0);
        }
        if ($loopMatch._tag === "TyOneOf") {
          const { members: ms } = $loopMatch;
          return pinInTys(ms, env, st, 0);
        }
        return st;
      }
    }
  },
);
/**
 * Variables a unique in-scope record alias explains, as concrete type text.
 * Open rows are skipped: `{ start: A, end: B } & R` is not the alias. An
 * exact key needs no pin — `aliasNameFor` already prints the name.
 */
const pinAliasVars: <A, B>(
  t: Ty,
  env: { vars: Map<number, string>; recs: Map<string, A> } & B,
) => Map<number, string> = _curry(
  2,
  <A, B>(t: Ty, env: { vars: Map<number, string>; recs: Map<string, A> } & B) =>
    pinInTy(t, env, emptyPins).pins,
);
const overlayPins: <A, B>(ids: A[], pins: Map<A, B>, names: Map<A, B>, i: number) => Map<A, B> =
  _curry(4, <A, B>(ids: A[], pins: Map<A, B>, names: Map<A, B>, i: number) => {
    while (true) {
      if (Number.isInteger(i) && i >= 0 && i < ids.length) {
        {
          const $loopMatch = ids[i];
          {
            const id = $loopMatch;
            {
              const $loopMatch = _Map_get(id, pins);
              if ($loopMatch._tag === "Some") {
                const { value: concrete } = $loopMatch;
                const $recur0 = ids;
                const $recur1 = pins;
                const $recur2 = _Map_set(id, concrete, names);
                const $recur3 = i + 1;
                ids = $recur0;
                pins = $recur1;
                names = $recur2;
                i = $recur3;
                continue;
              }
              if ($loopMatch._tag === "None") {
                const $recur0 = ids;
                const $recur1 = pins;
                const $recur2 = names;
                const $recur3 = i + 1;
                ids = $recur0;
                pins = $recur1;
                names = $recur2;
                i = $recur3;
                continue;
              }
              throw new Error("non-exhaustive match");
            }
          }
        }
      } else {
        return names;
      }
    }
  });
const headLetters: <A, B>(names: Map<A, string>, pins: Map<A, B>) => string = _curry(
  2,
  <A, B>(names: Map<A, string>, pins: Map<A, B>) => {
    const letters: string[] = map(
      (id: A) => _Option_unwrapOr("", _Map_get(id, names)),
      filter((id: A) => !_Map_has(id, pins), _Map_keys(names)),
    );
    return length(letters) === 0 ? "" : `<${_Str_join(", ", letters)}>`;
  },
);
/**
 * Render a scheme with no pins, for a binding whose type variables are written
 * (ADR 0302).
 */
export const schemeLetters: <C, D, E>(
  sc: { vars: number[]; rvars: number[] } & E,
  recs: Map<string, string>,
) => { env: TsEnv; head: string; pins: Map<C, D> } = _curry(
  2,
  <C, D, E>(sc: { vars: number[]; rvars: number[] } & E, recs: Map<string, string>) => {
    const names = genericNames(sc);
    return {
      env: tsEnv$(names, recs),
      head: headLetters(names, new Map([])),
      pins: new Map<C, D>(),
    };
  },
);
/**
 * Render a scheme with record-alias pins applied (ADR 0106). The same
 * substitution covers every occurrence of a variable, so a parameter and the
 * return cannot disagree about it. `head` omits pinned letters — they are
 * concrete type text now, not parameters. `pins` is the id → text map a
 * non-function binding can print with, leaving every unpinned var `unknown`.
 * A pin needs a letter, so a scheme without variables skips the search.
 */
export const schemeRender: <B>(
  sc: { vars: number[]; rvars: number[]; ty: Ty } & B,
  recs: Map<string, string>,
) => { env: TsEnv; head: string; pins: Map<number, string> } = _curry(
  2,
  <B>(sc: { vars: number[]; rvars: number[]; ty: Ty } & B, recs: Map<string, string>) => {
    const names: Map<number, string> = genericNames(sc);
    const pins: Map<number, string> =
      _Map_size(names) === 0 ? new Map<number, string>() : pinAliasVars(sc.ty, tsEnv$(names, recs));
    return {
      env: tsEnv$(overlayPins(_Map_keys(pins), pins, names, 0), recs),
      head: headLetters(names, pins),
      pins: pins,
    };
  },
);

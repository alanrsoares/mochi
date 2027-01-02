import type { Expr, MatchArm, PatField, Pattern, Stmt } from "../ast/ast";
import type { Registry } from "../ast/ctors";
import type { SpanAt } from "../infer/types";
import type { PErr } from "../parser/cursor";
import type { StrDomain } from "./usefulness";

export type CErr = { message: string; start: number; end: number };
export type SeqCheck = { _tag: "SeqNotSeq" } | { _tag: "SeqTotal" } | { _tag: "SeqFail"; e: PErr };

import type { Option, Result, _Curry } from "@mochi-lang/compiler/runtime";

import {
  Err,
  None,
  Ok,
  Some,
  _Array_append,
  _Array_flatMap,
  _Array_get,
  _Array_head,
  _Map_get,
  _Map_getOr,
  _Map_has,
  _Map_keys,
  _Map_set,
  _Option_isNone,
  _Option_isSome,
  _Option_match,
  _Option_orElse,
  _Option_unwrapOr,
  _Result_flatMap,
  _Set_add,
  _Set_fromArray,
  _Set_has,
  _Str_join,
  _curry,
  _tuple,
  concat,
  filter,
  length,
  map,
  show,
} from "@mochi-lang/compiler/runtime";

import * as Ast from "../ast/ast";
import { exprSpan, patSpan } from "../ast/spans";
import { children, stmtExprs } from "../ast/walk";
import { checkErr } from "../ast/ctors";
import {
  checkExhaustiveM,
  isWideWitnessM,
  notMatched,
  notMatchedList,
  tooComplex,
  ExOk,
  ExWitness,
  ExFuel,
  StrNamed,
} from "./usefulness";

const firstSomeFrom: <A, B>(f: (a: A) => Option<B>, xs: A[], i0: number) => Option<B> = _curry(
  3,
  <A, B>(f: (a: A) => Option<B>, xs: A[], i0: number) => {
    let i: number = i0;
    while (true) {
      if (Number.isInteger(i) && i >= 0 && i < xs.length) {
        {
          const $loopMatch = xs[i];
          {
            const x = $loopMatch;
            {
              const $loopMatch = f(x);
              if ($loopMatch._tag === "Some") {
                const { value: e } = $loopMatch;
                return Some(e) as Option<B>;
              }
              if ($loopMatch._tag === "None") {
                i = i + 1;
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
const firstSome: <A, B>(f: (a: A) => Option<B>, xs: A[]) => Option<B> = _curry(
  2,
  <A, B>(f: (a: A) => Option<B>, xs: A[]) => firstSomeFrom(f, xs, 0),
);
const allOfFrom: <A>(f: (a: A) => boolean, xs: A[], i0: number) => boolean = _curry(
  3,
  <A>(f: (a: A) => boolean, xs: A[], i0: number) => {
    let i: number = i0;
    while (true) {
      if (Number.isInteger(i) && i >= 0 && i < xs.length) {
        {
          const $loopMatch = xs[i];
          {
            const x = $loopMatch;
            if (f(x)) {
              i = i + 1;
              continue;
            } else {
              return false;
            }
          }
        }
      } else {
        return true;
      }
    }
  },
);
const allOf: <A>(f: (a: A) => boolean, xs: A[]) => boolean = _curry(
  2,
  <A>(f: (a: A) => boolean, xs: A[]) => allOfFrom(f, xs, 0),
);
const someOfFrom: <A>(f: (a: A) => boolean, xs: A[], i0: number) => boolean = _curry(
  3,
  <A>(f: (a: A) => boolean, xs: A[], i0: number) => {
    let i: number = i0;
    while (true) {
      if (Number.isInteger(i) && i >= 0 && i < xs.length) {
        {
          const $loopMatch = xs[i];
          {
            const x = $loopMatch;
            if (f(x)) {
              return true;
            } else {
              i = i + 1;
              continue;
            }
          }
        }
      } else {
        return false;
      }
    }
  },
);
const someOf: <A>(f: (a: A) => boolean, xs: A[]) => boolean = _curry(
  2,
  <A>(f: (a: A) => boolean, xs: A[]) => someOfFrom(f, xs, 0),
);
export const isCatchAll: (p: Pattern) => boolean = (p: Pattern) => {
  while (true) {
    {
      const $loopMatch = p;
      if ($loopMatch._tag === "PWild") {
        return true;
      }
      if ($loopMatch._tag === "PUnit") {
        return true;
      }
      if ($loopMatch._tag === "PBind") {
        return true;
      }
      if ($loopMatch._tag === "PAs") {
        const { pat } = $loopMatch;
        p = pat;
        continue;
      }
      if ($loopMatch._tag === "PRecord") {
        const { fields } = $loopMatch;
        return allOf((f: PatField) => isCatchAll(f.pat), fields);
      }
      if ($loopMatch._tag === "PTuple") {
        const { elems } = $loopMatch;
        return allOf(isCatchAll, elems);
      }
      if ($loopMatch._tag === "PArr") {
        const { elems, rest } = $loopMatch;
        return length(elems) === 0 && _Option_isSome(rest);
      }
      if ($loopMatch._tag === "PList") {
        const { elems, rest } = $loopMatch;
        return length(elems) === 0 && _Option_isSome(rest);
      }
      return false;
    }
  }
};
/**
 * Does `p` match every value of every type? Another catch-all matches one member of a
 * union only, and only inference knows the type (ADR 0334).
 */
export const isWildcard: (p: Pattern) => boolean = (p: Pattern) => {
  while (true) {
    {
      const $loopMatch = p;
      if ($loopMatch._tag === "PWild") {
        return true;
      }
      if ($loopMatch._tag === "PBind") {
        return true;
      }
      if ($loopMatch._tag === "PAs") {
        const { pat } = $loopMatch;
        p = pat;
        continue;
      }
      return false;
    }
  }
};
const isPList: (p: Pattern) => boolean = (p: Pattern) => {
  while (true) {
    {
      const $loopMatch = p;
      if ($loopMatch._tag === "PAs") {
        const { pat } = $loopMatch;
        p = pat;
        continue;
      }
      if ($loopMatch._tag === "PList") {
        return true;
      }
      return false;
    }
  }
};
const isPCtor: (p: Pattern) => boolean = (p: Pattern) => {
  const $match = p;
  switch ($match._tag) {
    case "PCtor": {
      return true;
    }
    default: {
      return false;
    }
  }
};
const ctorNameOf: (p: Pattern) => string = (p: Pattern) => {
  const $match = p;
  switch ($match._tag) {
    case "PCtor": {
      const { ctor: name } = $match;
      return name;
    }
    default: {
      return "";
    }
  }
};
const patCtorKey = (ctor: string, ns: Option<string>): string => {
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
const seqElemsRest: (p: Pattern) => Option<[Pattern[], Option<Pattern>]> = (p: Pattern) => {
  while (true) {
    {
      const $loopMatch = p;
      if ($loopMatch._tag === "PAs") {
        const { pat } = $loopMatch;
        p = pat;
        continue;
      }
      if ($loopMatch._tag === "PArr") {
        const { elems, rest } = $loopMatch;
        return Some(_tuple(elems, rest)) as Option<[Pattern[], Option<Pattern>]>;
      }
      if ($loopMatch._tag === "PList") {
        const { elems, rest } = $loopMatch;
        return Some(_tuple(elems, rest)) as Option<[Pattern[], Option<Pattern>]>;
      }
      return None as Option<[Pattern[], Option<Pattern>]>;
    }
  }
};
const checkPattern: <A, B>(
  p: Pattern,
  reg: { ctors: Map<string, { arity: number } & A> } & B,
  top: boolean,
) => Option<PErr> = _curry(
  3,
  <A, B>(p: Pattern, reg: { ctors: Map<string, { arity: number } & A> } & B, top: boolean) => {
    let $p = p;
    let $reg = reg;
    let $top = top;
    while (true) {
      const p = $p,
        reg = $reg,
        top = $top;
      {
        const $loopMatch = p;
        if ($loopMatch._tag === "PAs") {
          const { pat } = $loopMatch;
          const $recur0 = pat;
          const $recur1 = reg;
          const $recur2 = top;
          $p = $recur0;
          $reg = $recur1;
          $top = $recur2;
          continue;
        }
        if ($loopMatch._tag === "PCtor") {
          const { ctor, args, ns, span: sp } = $loopMatch;
          return ((key: string) => {
            const $match = _Map_get(key, reg.ctors);
            switch ($match._tag) {
              case "None": {
                return Some(checkErr(`unknown constructor '${key}'`, sp)) as Option<PErr>;
              }
              case "Some": {
                const { value: info } = $match;
                return length(args) === info.arity
                  ? firstSome((a: Pattern) => checkPattern(a, reg, false), args)
                  : (Some(
                      checkErr(
                        `constructor '${ctor}' expects ${show(info.arity)} arg(s), got ${show(length(args))}`,
                        sp,
                      ),
                    ) as Option<PErr>);
              }
              default: {
                throw new Error("non-exhaustive match");
              }
            }
          })(patCtorKey(ctor, ns));
        }
        if ($loopMatch._tag === "PRecord") {
          const { fields } = $loopMatch;
          return firstSome((f: PatField) => checkPattern(f.pat, reg, false), fields);
        }
        if ($loopMatch._tag === "PTuple") {
          const { elems } = $loopMatch;
          return firstSome((el: Pattern) => checkPattern(el, reg, false), elems);
        }
        if ($loopMatch._tag === "PArr") {
          const { elems, rest } = $loopMatch;
          return _Option_orElse(
            _Option_match(
              rest,
              () => None as Option<PErr>,
              (r) => checkPattern(r, reg, false),
            ),
            firstSome((el: Pattern) => checkPattern(el, reg, false), elems),
          );
        }
        if ($loopMatch._tag === "PList") {
          const { elems, rest, span: sp } = $loopMatch;
          return top
            ? _Option_orElse(
                _Option_match(
                  rest,
                  () => None as Option<PErr>,
                  (r) => checkPattern(r, reg, false),
                ),
                firstSome((el: Pattern) => checkPattern(el, reg, false), elems),
              )
            : (Some(
                checkErr(
                  "lazy-List pattern cannot nest inside another pattern (matching pulls from the sequence)",
                  sp,
                ),
              ) as Option<PErr>);
        }
        if ($loopMatch._tag === "POr") {
          const { alts, span: sp } = $loopMatch;
          return checkOrPattern(alts, sp, reg);
        }
        return None as Option<PErr>;
      }
    }
  },
);
const binderPathsArgs = (
  args: Pattern[],
  i: number,
  at: string,
  acc: Map<string, string>,
): Result<Map<string, string>, PErr> => {
  const $match = _Array_get(i, args);
  switch ($match._tag) {
    case "None": {
      return Ok(acc) as Result<Map<string, string>, PErr>;
    }
    case "Some": {
      const { value: a } = $match;
      return _Result_flatMap(
        (acc2: Map<string, string>) => binderPathsArgs(args, i + 1, at, acc2),
        binderPaths(a, `${at}.a${show(i)}`, acc),
      );
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const binderPathsFields = (
  fields: PatField[],
  i: number,
  at: string,
  acc: Map<string, string>,
): Result<Map<string, string>, PErr> => {
  const $match = _Array_get(i, fields);
  switch ($match._tag) {
    case "None": {
      return Ok(acc) as Result<Map<string, string>, PErr>;
    }
    case "Some": {
      const { value: f } = $match;
      return _Result_flatMap(
        (acc2: Map<string, string>) => binderPathsFields(fields, i + 1, at, acc2),
        binderPaths(f.pat, `${at}.${f.label}`, acc),
      );
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const binderPathsElems = (
  elems: Pattern[],
  i: number,
  at: string,
  acc: Map<string, string>,
): Result<Map<string, string>, PErr> => {
  const $match = _Array_get(i, elems);
  switch ($match._tag) {
    case "None": {
      return Ok(acc) as Result<Map<string, string>, PErr>;
    }
    case "Some": {
      const { value: e } = $match;
      return _Result_flatMap(
        (acc2: Map<string, string>) => binderPathsElems(elems, i + 1, at, acc2),
        binderPaths(e, `${at}.t${show(i)}`, acc),
      );
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const binderPaths = (
  p: Pattern,
  at: string,
  acc: Map<string, string>,
): Result<Map<string, string>, PErr> => {
  const $match = p;
  switch ($match._tag) {
    case "PAs": {
      const { pat, name, nameSpan: nameSp } = $match;
      return _Result_flatMap(
        (acc1: Map<string, string>) =>
          _Map_has(name, acc1)
            ? (Err(checkErr(`pattern binds '${name}' more than once`, nameSp)) as Result<
                Map<string, string>,
                PErr
              >)
            : (Ok(_Map_set(name, at, acc1)) as Result<Map<string, string>, PErr>),
        binderPaths(pat, at, acc),
      );
    }
    case "PBind": {
      const { name, span: sp } = $match;
      return _Map_has(name, acc)
        ? (Err(checkErr(`pattern binds '${name}' more than once`, sp)) as Result<
            Map<string, string>,
            PErr
          >)
        : (Ok(_Map_set(name, at, acc)) as Result<Map<string, string>, PErr>);
    }
    case "PCtor": {
      const { args } = $match;
      return binderPathsArgs(args, 0, at, acc);
    }
    case "PRecord": {
      const { fields } = $match;
      return binderPathsFields(fields, 0, at, acc);
    }
    case "PTuple": {
      const { elems } = $match;
      return binderPathsElems(elems, 0, at, acc);
    }
    case "PArr": {
      const { elems, rest } = $match;
      return binderPathsSeq(elems, rest, at, acc);
    }
    case "PList": {
      const { elems, rest } = $match;
      return binderPathsSeq(elems, rest, at, acc);
    }
    default: {
      return Ok(acc) as Result<Map<string, string>, PErr>;
    }
  }
};
const binderPathsSeq = (
  elems: Pattern[],
  rest: Option<Pattern>,
  at: string,
  acc: Map<string, string>,
): Result<Map<string, string>, PErr> =>
  _Result_flatMap(
    (acc1: Map<string, string>) => {
      const $match = rest;
      switch ($match._tag) {
        case "Some": {
          const { value: r } = $match;
          return binderPaths(r, `${at}.rest`, acc1);
        }
        case "None": {
          return Ok(acc1) as Result<Map<string, string>, PErr>;
        }
        default: {
          throw new Error("non-exhaustive match");
        }
      }
    },
    binderPathsElems(elems, 0, at, acc),
  );
const repeatedBind: (pat: Pattern) => Option<PErr> = (pat: Pattern) => {
  const $match = binderPaths(pat, "", new Map<string, string>());
  switch ($match._tag) {
    case "Err": {
      const { error: e } = $match;
      return Some(e) as Option<PErr>;
    }
    case "Ok": {
      return None as Option<PErr>;
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const altMapsFrom: <A, B>(
  alts: Pattern[],
  i: number,
  reg: { ctors: Map<string, { arity: number } & A> } & B,
  acc: Map<string, string>[],
) => Result<Map<string, string>[], PErr> = _curry(
  4,
  <A, B>(
    alts: Pattern[],
    i: number,
    reg: { ctors: Map<string, { arity: number } & A> } & B,
    acc: Map<string, string>[],
  ) => {
    const $match = _Array_get(i, alts);
    switch ($match._tag) {
      case "None": {
        return Ok(acc) as Result<Map<string, string>[], PErr>;
      }
      case "Some": {
        const { value: alt } = $match;
        if (isCatchAll(alt)) {
          return Err(
            checkErr(
              "an or-pattern alternative can't be a catch-all (`_` or a bare binding)",
              patSpan(alt),
            ),
          ) as Result<Map<string, string>[], PErr>;
        } else {
          if (_Option_isSome(seqElemsRest(alt))) {
            return Err(
              checkErr(
                "array/list patterns can't appear as an or-pattern alternative",
                patSpan(alt),
              ),
            ) as Result<Map<string, string>[], PErr>;
          } else {
            const $match$ = checkPattern(alt, reg, false);
            switch ($match$._tag) {
              case "Some": {
                const { value: e } = $match$;
                return Err(e) as Result<Map<string, string>[], PErr>;
              }
              case "None": {
                return _Result_flatMap(
                  (m: Map<string, string>) => altMapsFrom(alts, i + 1, reg, _Array_append(m, acc)),
                  binderPaths(alt, "", new Map<string, string>()),
                );
              }
              default: {
                throw new Error("non-exhaustive match");
              }
            }
          }
        }
      }
      default: {
        throw new Error("non-exhaustive match");
      }
    }
  },
);
const missingNameErr: <C>(name: string, sp: { end: number; start: number } & C) => PErr = _curry(
  2,
  <C>(name: string, sp: { end: number; start: number } & C) =>
    checkErr(
      `or-pattern alternatives must bind the same names ('${name}' is missing in an alternative)`,
      sp,
    ),
);
const consistentBindsFrom: <C>(
  maps: Map<string, string>[],
  i: number,
  ref: Map<string, string>,
  sp: { end: number; start: number } & C,
) => Option<PErr> = _curry(
  4,
  <C>(
    maps: Map<string, string>[],
    i: number,
    ref: Map<string, string>,
    sp: { end: number; start: number } & C,
  ) => {
    const $match = _Array_get(i, maps);
    switch ($match._tag) {
      case "None": {
        return None;
      }
      case "Some": {
        const { value: m } = $match;
        return _Option_orElse(
          consistentBindsFrom(maps, i + 1, ref, sp),
          _Option_orElse(
            firstSome(
              (name: string) =>
                _Map_has(name, ref)
                  ? _Map_getOr("", name, ref) === _Map_getOr("", name, m)
                    ? None
                    : (Some(
                        checkErr(
                          `or-pattern binds '${name}' at a differing position across alternatives`,
                          sp,
                        ),
                      ) as Option<PErr>)
                  : (Some(missingNameErr(name, sp)) as Option<PErr>),
              _Map_keys(m),
            ),
            firstSome(
              (name: string) =>
                _Map_has(name, m) ? None : (Some(missingNameErr(name, sp)) as Option<PErr>),
              _Map_keys(ref),
            ),
          ),
        );
      }
      default: {
        throw new Error("non-exhaustive match");
      }
    }
  },
);
const checkOrPattern: <A, B>(
  alts: Pattern[],
  sp: SpanAt,
  reg: { ctors: Map<string, { arity: number } & A> } & B,
) => Option<PErr> = _curry(
  3,
  <A, B>(alts: Pattern[], sp: SpanAt, reg: { ctors: Map<string, { arity: number } & A> } & B) => {
    const $match = altMapsFrom(alts, 0, reg, [] as Map<string, string>[]);
    switch ($match._tag) {
      case "Err": {
        const { error: e } = $match;
        return Some(e) as Option<PErr>;
      }
      case "Ok": {
        const { value: maps } = $match;
        const $match$ = _Array_head(maps);
        switch ($match$._tag) {
          case "None": {
            return None as Option<PErr>;
          }
          case "Some": {
            const { value: ref } = $match$;
            return consistentBindsFrom(maps, 1, ref, sp);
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
const armUnguardedCatchAll: <A, B>(a: { pattern: Pattern; guard: Option<A> } & B) => boolean = <
  A,
  B,
>(
  a: { pattern: Pattern; guard: Option<A> } & B,
) => isCatchAll(a.pattern) && _Option_isNone(a.guard);
const guardErrs = (arms: MatchArm[], listSwitch: boolean): Option<PErr> =>
  firstSome((a: MatchArm) => {
    const $match = a.guard;
    switch ($match._tag) {
      case "None": {
        return None as Option<PErr>;
      }
      case "Some": {
        const { value: g } = $match;
        return isPList(a.pattern) || listSwitch
          ? (Some(
              checkErr(
                "`when` guards are unsupported in a lazy-List switch (matching pulls from the sequence)",
                exprSpan(g),
              ),
            ) as Option<PErr>)
          : (None as Option<PErr>);
      }
      default: {
        throw new Error("non-exhaustive match");
      }
    }
  }, arms);
const isListArm: (p: Pattern) => boolean = (p: Pattern) => isPList(p) || isWildcard(p);
const besideListErrs: <A>(leaves: ({ pattern: Pattern } & A)[]) => Option<PErr> = <A>(
  leaves: ({ pattern: Pattern } & A)[],
) =>
  someOf((a: { pattern: Pattern } & A) => isListArm(a.pattern) && !isWildcard(a.pattern), leaves)
    ? firstSome(
        (a: { pattern: Pattern } & A) =>
          isListArm(a.pattern)
            ? (None as Option<PErr>)
            : (Some(
                checkErr(
                  "a `switch` with `@{…}` patterns reads its value as a List, so it cannot have an arm for another type",
                  patSpan(a.pattern),
                ),
              ) as Option<PErr>),
        leaves,
      )
    : (None as Option<PErr>);
const firstCatchIdx = (arms: MatchArm[], i0: number): Option<number> => {
  let i: number = i0;
  while (true) {
    if (Number.isInteger(i) && i >= 0 && i < arms.length) {
      {
        const $loopMatch = arms[i];
        {
          const a = $loopMatch;
          if (isWildcard(a.pattern) && _Option_isNone(a.guard)) {
            return Some(i) as Option<number>;
          } else {
            i = i + 1;
            continue;
          }
        }
      }
    } else {
      return None as Option<number>;
    }
  }
};
/**
 * The error for an arm after one that takes each value of its constructor.
 */
export const repeatedCtorErr: (a: MatchArm) => PErr = (a: MatchArm) =>
  checkErr(
    "unreachable arm: an arm above it matches each value of this constructor",
    patSpan(a.pattern),
  );
/**
 * The error for the arm after a catch-all.
 */
export const unreachableErr: (a: MatchArm) => PErr = (a: MatchArm) =>
  checkErr("unreachable arm: a catch-all arm above it matches first", patSpan(a.pattern));
const unreachableAfterCatch: (arms: MatchArm[]) => Option<PErr> = (arms: MatchArm[]) => {
  const $match = firstCatchIdx(arms, 0);
  switch ($match._tag) {
    case "None": {
      return None as Option<PErr>;
    }
    case "Some": {
      const { value: i } = $match;
      const $match$ = _Array_get(i + 1, arms);
      switch ($match$._tag) {
        case "None": {
          return None as Option<PErr>;
        }
        case "Some": {
          const { value: a } = $match$;
          return Some(unreachableErr(a)) as Option<PErr>;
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
const SeqNotSeq: SeqCheck = { _tag: "SeqNotSeq" };
const SeqTotal: SeqCheck = { _tag: "SeqTotal" };
const SeqFail = (e: PErr): SeqCheck => ({ _tag: "SeqFail", e });
const checkSeqExhaustive: <A>(
  arms: MatchArm[],
  mSpan: { end: number; start: number } & A,
) => SeqCheck = _curry(2, <A>(arms: MatchArm[], mSpan: { end: number; start: number } & A) => {
  const seqs: Pattern[] = map(
    (a: MatchArm) => a.pattern,
    filter(
      (a: MatchArm) => _Option_isNone(a.guard) && _Option_isSome(seqElemsRest(a.pattern)),
      arms,
    ),
  );
  if (length(seqs) === 0) {
    return SeqNotSeq as SeqCheck;
  } else {
    const hasEmpty: boolean = someOf((p: Pattern) => {
      const $match = seqElemsRest(p);
      if ($match._tag === "Some") {
        const {
          value: [elems, rest],
        } = $match as Extract<Option<[Pattern[], Option<Pattern>]>, { _tag: "Some" }>;
        return length(elems) === 0 && _Option_isNone(rest);
      }
      if ($match._tag === "None") {
        return false;
      }
      throw new Error("non-exhaustive match");
    }, seqs);
    const hasCons: boolean = someOf((p: Pattern) => {
      const $match = seqElemsRest(p);
      if ($match._tag === "Some") {
        const {
          value: [elems, rest],
        } = $match as Extract<Option<[Pattern[], Option<Pattern>]>, { _tag: "Some" }>;
        return length(elems) === 1 && _Option_isSome(rest);
      }
      if ($match._tag === "None") {
        return false;
      }
      throw new Error("non-exhaustive match");
    }, seqs);
    return hasEmpty && hasCons
      ? (SeqTotal as SeqCheck)
      : SeqFail(
          checkErr("non-exhaustive list switch: cover `[]` and `[x, ...xs]` (or add `_`)", mSpan),
        );
  }
});
const ctorLoop: <A, B, C, D, E>(
  arms: ({ pattern: Pattern; guard: Option<A> } & C)[],
  i: number,
  reg: { ctors: Map<string, { arity: number; owner: B } & D> } & E,
  owner: Option<B>,
  covered: Set<string>,
) => Result<[Option<B>, Set<string>], PErr> = _curry(
  5,
  <A, B, C, D, E>(
    arms: ({ pattern: Pattern; guard: Option<A> } & C)[],
    i: number,
    reg: { ctors: Map<string, { arity: number; owner: B } & D> } & E,
    owner: Option<B>,
    covered: Set<string>,
  ) => {
    while (true) {
      if (Number.isInteger(i) && i >= 0 && i < arms.length) {
        {
          const $loopMatch = arms[i];
          {
            const a = $loopMatch;
            {
              const $loopMatch = a.pattern;
              if ($loopMatch._tag === "PCtor") {
                const { ctor, args, ns, span: sp } = $loopMatch;
                {
                  const key: string = patCtorKey(ctor, ns);
                  {
                    const $loopMatch = _Map_get(key, reg.ctors);
                    if ($loopMatch._tag === "None") {
                      return Err(checkErr(`unknown constructor '${key}'`, sp)) as Result<
                        [Option<B>, Set<string>],
                        PErr
                      >;
                    }
                    if ($loopMatch._tag === "Some") {
                      const { value: info } = $loopMatch;
                      if (length(args) !== info.arity) {
                        return Err(
                          checkErr(
                            `constructor '${ctor}' expects ${show(info.arity)} arg(s), got ${show(length(args))}`,
                            sp,
                          ),
                        ) as Result<[Option<B>, Set<string>], PErr>;
                      } else {
                        {
                          const covered2: Set<string> =
                            allOf(isCatchAll, args) && _Option_isNone(a.guard)
                              ? _Set_add(ctor, covered)
                              : covered;
                          const $recur0 = arms;
                          const $recur1 = i + 1;
                          const $recur2 = reg;
                          const $recur3 = _Option_orElse(Some(info.owner) as Option<B>, owner);
                          const $recur4 = covered2;
                          arms = $recur0;
                          i = $recur1;
                          reg = $recur2;
                          owner = $recur3;
                          covered = $recur4;
                          continue;
                        }
                      }
                    }
                    throw new Error("non-exhaustive match");
                  }
                }
              }
              const $recur0 = arms;
              const $recur1 = i + 1;
              const $recur2 = reg;
              const $recur3 = owner;
              const $recur4 = covered;
              arms = $recur0;
              i = $recur1;
              reg = $recur2;
              owner = $recur3;
              covered = $recur4;
              continue;
            }
          }
        }
      } else {
        return Ok(_tuple(owner, covered)) as Result<[Option<B>, Set<string>], PErr>;
      }
    }
  },
);
const seqVerdict: <A>(
  arms: MatchArm[],
  mSpan: { end: number; start: number } & A,
  reg: Registry,
) => Option<PErr> = _curry(
  3,
  <A>(arms: MatchArm[], mSpan: { end: number; start: number } & A, reg: Registry) => {
    const $match = checkSeqExhaustive(arms, mSpan);
    switch ($match._tag) {
      case "SeqTotal": {
        const $match$ = checkExhaustiveM(unguardedPatterns(arms), StrNamed as StrDomain, reg);
        switch ($match$._tag) {
          case "ExOk": {
            return None as Option<PErr>;
          }
          case "ExFuel": {
            return Some(checkErr(tooComplex, mSpan)) as Option<PErr>;
          }
          case "ExWitness": {
            const { witness: w } = $match$;
            return Some(checkErr(notMatchedList(w), mSpan)) as Option<PErr>;
          }
          default: {
            throw new Error("non-exhaustive match");
          }
        }
      }
      case "SeqFail": {
        const { e } = $match;
        return Some(e) as Option<PErr>;
      }
      case "SeqNotSeq": {
        return None as Option<PErr>;
      }
      default: {
        throw new Error("non-exhaustive match");
      }
    }
  },
);
const unguardedPatterns: <A, B, C>(arms: ({ guard: Option<A>; pattern: B } & C)[]) => B[] = <
  A,
  B,
  C,
>(
  arms: ({ guard: Option<A>; pattern: B } & C)[],
) =>
  _Array_flatMap(
    (a: { guard: Option<A>; pattern: B } & C) =>
      _Option_isNone(a.guard) ? [a.pattern] : ([] as B[]),
    arms,
  );
const namedUnguarded: <A, B>(
  leaves: ({ pattern: Pattern; guard: Option<A> } & B)[],
) => Set<string> = <A, B>(leaves: ({ pattern: Pattern; guard: Option<A> } & B)[]) =>
  _Set_fromArray(
    _Array_flatMap(
      (a: { pattern: Pattern; guard: Option<A> } & B) =>
        isPCtor(a.pattern) && _Option_isNone(a.guard) ? [ctorNameOf(a.pattern)] : ([] as string[]),
      leaves,
    ),
  );
const matrixVerdict: <A, D, E>(
  arms: MatchArm[],
  leaves: ({ pattern: Pattern; guard: Option<A> } & D)[],
  ownerOpt: Option<string>,
  mSpan: { end: number; start: number } & E,
  reg: Registry,
) => Option<PErr> = _curry(
  5,
  <A, D, E>(
    arms: MatchArm[],
    leaves: ({ pattern: Pattern; guard: Option<A> } & D)[],
    ownerOpt: Option<string>,
    mSpan: { end: number; start: number } & E,
    reg: Registry,
  ) => {
    const $match = checkExhaustiveM(unguardedPatterns(arms), StrNamed as StrDomain, reg);
    switch ($match._tag) {
      case "ExOk": {
        return None;
      }
      case "ExFuel": {
        return Some(checkErr(tooComplex, mSpan)) as Option<PErr>;
      }
      case "ExWitness": {
        const { witness: w } = $match;
        const own: string = _Option_unwrapOr("", ownerOpt);
        const named: Set<string> = namedUnguarded(leaves);
        const absent: string[] = filter(
          (c: string) => !_Set_has(c, named),
          _Map_getOr([] as string[], own, reg.types),
        );
        return isWideWitnessM(w) && own !== "" && length(absent) > 0
          ? (Some(
              checkErr(
                `non-exhaustive switch on '${own}': missing ${_Str_join(", ", absent)}`,
                mSpan,
              ),
            ) as Option<PErr>)
          : (Some(checkErr(notMatched(w), mSpan)) as Option<PErr>);
      }
      default: {
        throw new Error("non-exhaustive match");
      }
    }
  },
);
const leavesOfArm: <A, B>(
  a: { pattern: Pattern; guard: A } & B,
) => { pattern: Pattern; guard: A }[] = <A, B>(a: { pattern: Pattern; guard: A } & B) => {
  const $match = a.pattern;
  switch ($match._tag) {
    case "POr": {
      const { alts } = $match;
      return map((alt: Pattern) => ({ pattern: alt, guard: a.guard }), alts);
    }
    default: {
      return [{ pattern: a.pattern, guard: a.guard }];
    }
  }
};
const checkMatch: <A>(
  arms: MatchArm[],
  mSpan: { end: number; start: number } & A,
  reg: Registry,
) => Option<PErr> = _curry(
  3,
  <A>(arms: MatchArm[], mSpan: { end: number; start: number } & A, reg: Registry) => {
    const $match = firstSome(
      (a: MatchArm) => _Option_orElse(repeatedBind(a.pattern), checkPattern(a.pattern, reg, true)),
      arms,
    );
    switch ($match._tag) {
      case "Some": {
        const { value: e } = $match;
        return Some(e) as Option<PErr>;
      }
      case "None": {
        const listSwitch: boolean = someOf(
          (a: MatchArm) => isPList(a.pattern) && !isCatchAll(a.pattern),
          arms,
        );
        const $match$ = _Option_orElse(
          besideListErrs(_Array_flatMap(leavesOfArm, arms)),
          guardErrs(arms, listSwitch),
        );
        switch ($match$._tag) {
          case "Some": {
            const { value: e } = $match$;
            return Some(e) as Option<PErr>;
          }
          case "None": {
            const $match$$ = unreachableAfterCatch(arms);
            switch ($match$$._tag) {
              case "Some": {
                const { value: e } = $match$$;
                return Some(e) as Option<PErr>;
              }
              case "None": {
                const hasCatchAll: boolean = someOf(armUnguardedCatchAll, arms);
                const leaves: { pattern: Pattern; guard: Option<Expr> }[] = _Array_flatMap(
                  leavesOfArm,
                  arms,
                );
                const ctorArms: { pattern: Pattern; guard: Option<Expr> }[] = filter(
                  (a: { pattern: Pattern; guard: Option<Expr> }) => isPCtor(a.pattern),
                  leaves,
                );
                if (someOf((a: MatchArm) => isPList(a.pattern), arms)) {
                  return hasCatchAll ? (None as Option<PErr>) : seqVerdict(arms, mSpan, reg);
                } else {
                  const $match$$$ = ctorLoop(
                    ctorArms,
                    0,
                    reg,
                    None as Option<string>,
                    _Set_fromArray([] as string[]),
                  );
                  if ($match$$$._tag === "Err") {
                    const { error: e } = $match$$$;
                    return Some(e) as Option<PErr>;
                  }
                  if ($match$$$._tag === "Ok") {
                    const {
                      value: [ownerOpt],
                    } = $match$$$ as Extract<
                      Result<[Option<string>, Set<string>], PErr>,
                      { _tag: "Ok" }
                    >;
                    return matrixVerdict(arms, leaves, ownerOpt, mSpan, reg);
                  }
                  throw new Error("non-exhaustive match");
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
      }
      default: {
        throw new Error("non-exhaustive match");
      }
    }
  },
);
const exprMatchErrs = (e: Expr, reg: Registry): PErr[] =>
  concat(
    _Array_flatMap((x: Expr) => exprMatchErrs(x, reg), children(e)),
    ((_v) =>
      _v._tag === "EMatch"
        ? (({ arms, span: sp }) =>
            _Option_match(
              checkMatch(arms, sp, reg),
              () => [] as PErr[],
              (err) => [err],
            ))(_v)
        : ([] as PErr[]))(e),
  );
const matchErrs$ = (stmts: Stmt[], reg: Registry): PErr[] =>
  _Array_flatMap((e: Expr) => exprMatchErrs(e, reg), stmtExprs(stmts));
/**
 * The errors of every `switch` in a program, at most one for each.
 */
export const matchErrs: _Curry<[stmts: Stmt[], reg: Registry], PErr[]> = _curry(2, matchErrs$);

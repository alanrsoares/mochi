import type { TypeExpr } from "../ast/ast";
import type { Row, SpanAt, Ty } from "./types";
import type { AliasInfo } from "./schemes";

export type Suggestion = { title: string; start: number; end: number; replaceWith: string };
export type IErr = {
  message: string;
  start: number;
  end: number;
  help: Option<string>;
  suggestions: Suggestion[];
};

import type { Option, _Curry } from "@mochi-lang/compiler/runtime";

import {
  None,
  Some,
  _Array_get,
  _Array_prepend,
  _Map_get,
  _Map_keys,
  _Option_unwrapOr,
  _Set_fromArray,
  _Str_length,
  _Str_replace,
  _Str_split,
  _curry,
  length,
} from "@mochi-lang/compiler/runtime";

import * as Ast from "../ast/ast";
import { closestName } from "../errors/suggest";
import { mkSt, rField, showType, tRecord, RowEmpty } from "./types";
import { typeExprToType } from "./schemes";

const noSuggestions: Suggestion[] = [] as Suggestion[];

export const noErrs = [] as IErr[];
const typeErr$ = (msg: string, sp: SpanAt): IErr => ({
  message: msg,
  start: sp.start,
  end: sp.end,
  help: None as Option<string>,
  suggestions: noSuggestions,
});
export const typeErr: _Curry<[msg: string, sp: SpanAt], IErr> = _curry(2, typeErr$);
const typeErrHelp$ = (msg: string, sp: SpanAt, help: string): IErr => ({
  message: msg,
  start: sp.start,
  end: sp.end,
  help: Some(help) as Option<string>,
  suggestions: noSuggestions,
});
export const typeErrHelp: _Curry<[msg: string, sp: SpanAt, help: string], IErr> = _curry(
  3,
  typeErrHelp$,
);
const typeErrSuggest$ = (msg: string, sp: SpanAt, help: string, hint: string): IErr => ({
  message: msg,
  start: sp.start,
  end: sp.end,
  help: Some(help) as Option<string>,
  suggestions: [
    { title: `Did you mean '${hint}'?`, start: sp.start, end: sp.end, replaceWith: hint },
  ],
});
export const typeErrSuggest: _Curry<[msg: string, sp: SpanAt, help: string, hint: string], IErr> =
  _curry(4, typeErrSuggest$);
const typeErrClosest$ = (msg: string, sp: SpanAt, name: string, names: string[]): IErr => {
  const $match = closestName(name, names);
  switch ($match._tag) {
    case "Some": {
      const { value: hint } = $match;
      return {
        ...typeErrSuggest$(
          msg,
          { start: sp.end - _Str_length(name), end: sp.end },
          `did you mean '${hint}'?`,
          hint,
        ),
        start: sp.start,
      };
    }
    case "None": {
      return typeErr$(msg, sp);
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
/**
 * An error at `sp`, which ends with the misspelled `name`: it suggests the closest of
 * `names`.
 */
export const typeErrClosest: _Curry<
  [msg: string, sp: SpanAt, name: string, names: string[]],
  IErr
> = _curry(4, typeErrClosest$);
/**
 * `err` with its help, and with no edit to apply.
 */
export const withoutEdits: (err: IErr) => IErr = (err: IErr) => ({
  ...err,
  suggestions: noSuggestions,
});
const lastSeg: (name: string) => string = (name: string) => {
  const parts: string[] = _Str_split(".", name);
  return _Option_unwrapOr(name, _Array_get(length(parts) - 1, parts));
};
const aliasRowFrom: <A>(
  fields: ({ fieldType: TypeExpr; name: string; optional: boolean } & A)[],
  aliases: Map<string, AliasInfo>,
  i: number,
) => Row = _curry(
  3,
  <A>(
    fields: ({ fieldType: TypeExpr; name: string; optional: boolean } & A)[],
    aliases: Map<string, AliasInfo>,
    i: number,
  ) => {
    const $match = _Array_get(i, fields);
    switch ($match._tag) {
      case "None": {
        return RowEmpty as Row;
      }
      case "Some": {
        const { value: f } = $match;
        const [t, _vars, _st] = typeExprToType(
          f.fieldType,
          new Map<string, Ty>(),
          mkSt(0),
          aliases,
          _Set_fromArray([] as string[]),
        );
        return rField(f.name, t, aliasRowFrom(fields, aliases, i + 1), f.optional);
      }
      default: {
        throw new Error("non-exhaustive match");
      }
    }
  },
);
const shownOfAlias: <A, B, C, D>(
  info: {
    params: A[];
    expr: Option<B>;
    fields: ({ fieldType: TypeExpr; name: string; optional: boolean } & C)[];
  } & D,
  aliases: Map<string, AliasInfo>,
) => Option<string> = _curry(
  2,
  <A, B, C, D>(
    info: {
      params: A[];
      expr: Option<B>;
      fields: ({ fieldType: TypeExpr; name: string; optional: boolean } & C)[];
    } & D,
    aliases: Map<string, AliasInfo>,
  ) => {
    if (length(info.params) !== 0) {
      return None as Option<string>;
    } else {
      const $match = info.expr;
      switch ($match._tag) {
        case "Some": {
          return None as Option<string>;
        }
        case "None": {
          return length(info.fields) === 0
            ? (None as Option<string>)
            : (Some(showType(tRecord(aliasRowFrom(info.fields, aliases, 0)))) as Option<string>);
        }
        default: {
          throw new Error("non-exhaustive match");
        }
      }
    }
  },
);
const longerPrint: <A, B>(p: { shown: string } & A, q: { shown: string } & B) => boolean = _curry(
  2,
  <A, B>(p: { shown: string } & A, q: { shown: string } & B) =>
    _Str_length(p.shown) >= _Str_length(q.shown),
);
const insertPrint: <A>(
  p: { shown: string } & A,
  xs: ({ shown: string } & A)[],
) => ({ shown: string } & A)[] = _curry(
  2,
  <A>(p: { shown: string } & A, xs: ({ shown: string } & A)[]) => {
    const $match = xs;
    if ($match.length === 0) {
      return [p];
    }
    if ($match.length >= 1) {
      const [q, ...rest] = $match;
      return longerPrint(p, q) ? _Array_prepend(p, xs) : _Array_prepend(q, insertPrint(p, rest));
    }
    throw new Error("non-exhaustive match");
  },
);
const printsFrom = (
  keys: string[],
  aliases: Map<string, AliasInfo>,
  i: number,
  acc: { shown: string; name: string }[],
): { shown: string; name: string }[] => {
  while (true) {
    if (Number.isInteger(i) && i >= 0 && i < keys.length) {
      {
        const $loopMatch = keys[i];
        {
          const key = $loopMatch;
          {
            const $loopMatch = _Map_get(key, aliases);
            if ($loopMatch._tag === "None") {
              const $recur0 = keys;
              const $recur1 = aliases;
              const $recur2 = i + 1;
              const $recur3 = acc;
              keys = $recur0;
              aliases = $recur1;
              i = $recur2;
              acc = $recur3;
              continue;
            }
            if ($loopMatch._tag === "Some") {
              const { value: info } = $loopMatch;
              {
                const $loopMatch = shownOfAlias(info, aliases);
                if ($loopMatch._tag === "None") {
                  const $recur0 = keys;
                  const $recur1 = aliases;
                  const $recur2 = i + 1;
                  const $recur3 = acc;
                  keys = $recur0;
                  aliases = $recur1;
                  i = $recur2;
                  acc = $recur3;
                  continue;
                }
                if ($loopMatch._tag === "Some") {
                  const { value: shown } = $loopMatch;
                  const $recur0 = keys;
                  const $recur1 = aliases;
                  const $recur2 = i + 1;
                  const $recur3 = insertPrint({ shown: shown, name: lastSeg(key) }, acc);
                  keys = $recur0;
                  aliases = $recur1;
                  i = $recur2;
                  acc = $recur3;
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
      return acc;
    }
  }
};
const applyPrints: <A>(
  msg: string,
  prints: ({ shown: string; name: string } & A)[],
  i: number,
) => string = _curry(
  3,
  <A>(msg: string, prints: ({ shown: string; name: string } & A)[], i: number) => {
    while (true) {
      if (Number.isInteger(i) && i >= 0 && i < prints.length) {
        {
          const $loopMatch = prints[i];
          {
            const p = $loopMatch;
            const $recur0 = _Str_replace(p.shown, p.name, msg);
            const $recur1 = prints;
            const $recur2 = i + 1;
            msg = $recur0;
            prints = $recur1;
            i = $recur2;
            continue;
          }
        }
      } else {
        return msg;
      }
    }
  },
);
const nameAliases$ = (msg: string, aliases: Map<string, AliasInfo>): string =>
  applyPrints(
    msg,
    printsFrom(_Map_keys(aliases), aliases, 0, [] as { shown: string; name: string }[]),
    0,
  );
export const nameAliases: _Curry<[msg: string, aliases: Map<string, AliasInfo>], string> = _curry(
  2,
  nameAliases$,
);

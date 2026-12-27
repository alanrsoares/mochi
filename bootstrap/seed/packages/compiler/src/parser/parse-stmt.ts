import type { LocTok, Tok } from "../lexer/lexer";
import type { AliasField, Ctor, CtorField, Expr, Name, Stmt, TypeExpr } from "../ast/ast";
import type { SpanAt } from "../infer/types";
import type { PErr } from "./cursor";

/**
 * What a declaration takes from the tokens before it: its start, whether it is
 * exported, and its doc comment.
 */
export type DeclHead = { start: SpanAt; exported: boolean; doc: Option<string> };

import type { Option, Result, _Curry } from "@mochi-lang/compiler/runtime";

import {
  None,
  Ok,
  Some,
  _Array_append,
  _Array_contains,
  _Array_prepend,
  _Option_isSome,
  _Option_match,
  _Result_flatMap,
  _Result_map,
  _curry,
  _tuple,
  eq,
  filter,
  length,
  lt,
  map,
  show,
} from "@mochi-lang/compiler/runtime";

import * as Ast from "../ast/ast";
import { tempMark } from "../ast/names";
import { arrowArity, conventionModule, hostWords, isConvention, wordsErr } from "../ast/externs";
import {
  tokAt,
  spanOf,
  spanning,
  toEnd,
  errAt,
  expectTok,
  expectId,
  expectLetName,
  expectStr,
  expectWord,
  listTo,
} from "./cursor";
import { parseExpr } from "./parse-expr";
import { parseAliasField, parseTypeExpr, parseAnnot } from "./parse-type";
import {
  TLet,
  TType,
  TExtern,
  TImport,
  TExport,
  TEq,
  TBar,
  TLparen,
  TRparen,
  TLbrace,
  TRbrace,
  TLbracket,
  TStar,
  TAt,
  TColon,
  TLt,
  TGt,
  TSemi,
  TStr,
  TId,
} from "../lexer/lexer";
/**
 * `[a] -> r`: the one list parameter a `variadic` extern spreads (#166).
 */
const isSpreadSig: (te: TypeExpr) => boolean = (te: TypeExpr) => {
  const $match = te;
  if (
    typeof $match === "object" &&
    $match._tag === "TyArrow" &&
    typeof $match.from === "object" &&
    $match.from._tag === "TyList" &&
    typeof $match.to === "object" &&
    $match.to._tag === "TyArrow"
  ) {
    return false;
  }
  if (
    typeof $match === "object" &&
    $match._tag === "TyArrow" &&
    typeof $match.from === "object" &&
    $match.from._tag === "TyList"
  ) {
    return true;
  }
  return false;
};
const parseCtorField$ = (toks: LocTok[], pos: number): Result<[CtorField, number], PErr> => {
  const isLabel: boolean = ((_v) =>
    typeof _v === "object" && _v._tag === "TId"
      ? tokAt(toks, pos + 1).tok._tag === "TColon"
      : false)(tokAt(toks, pos).tok);
  return isLabel
    ? _Result_flatMap(
        ([nm, p]) =>
          _Result_flatMap(
            ([t, p2]) =>
              Ok(_tuple({ name: Some(nm.name) as Option<string>, fieldType: t }, p2)) as Result<
                [CtorField, number],
                PErr
              >,
            parseTypeExpr(toks, p + 1),
          ),
        expectId(toks, pos),
      )
    : _Result_map(
        ([t, p]: [TypeExpr, number]) => _tuple({ name: None as Option<string>, fieldType: t }, p),
        parseTypeExpr(toks, pos),
      );
};
const parseCtorField: _Curry<
  [toks: LocTok[], pos: number],
  Result<[CtorField, number], PErr>
> = _curry(2, parseCtorField$);
const parseAttr = (name: string, toks: LocTok[], pos: number): Result<[string, number], PErr> =>
  _Result_flatMap(
    (p: number) =>
      _Result_flatMap(
        ([id, p1]) =>
          id.name !== name
            ? (errAt(`expected \`@${name}\`, found \`@${id.name}\``, tokAt(toks, p)) as Result<
                [string, number],
                PErr
              >)
            : _Result_flatMap(
                (p2: number) =>
                  _Result_flatMap(
                    ([lit, p3]) =>
                      _Result_flatMap(
                        (p4: number) => Ok(_tuple(lit, p4)) as Result<[string, number], PErr>,
                        expectTok(TRparen as Tok, toks, p3),
                      ),
                    expectStr(toks, p2),
                  ),
                expectTok(TLparen as Tok, toks, p1),
              ),
        expectId(toks, p),
      ),
    expectTok(TAt as Tok, toks, pos),
  );
const parseCtor = (toks: LocTok[], pos: number): Result<[Ctor, number], PErr> => {
  const tagged: boolean = tokAt(toks, pos).tok._tag === "TAt";
  return _Result_flatMap(
    ([lit, p0]) =>
      _Result_flatMap(
        ([nm, p]) =>
          ((tagLit: string) =>
            tokAt(toks, p).tok._tag === "TLparen"
              ? _Result_flatMap(
                  ([fields, p2]) =>
                    Ok(
                      _tuple(
                        {
                          name: nm.name,
                          fields: fields,
                          tagKey: "_tag",
                          tagLit: tagLit,
                          span: toEnd(nm.span, toks, p2),
                        },
                        p2,
                      ),
                    ) as Result<[Ctor, number], PErr>,
                  listTo(TRparen as Tok, parseCtorField, toks, p + 1),
                )
              : (Ok(
                  _tuple(
                    {
                      name: nm.name,
                      fields: [] as CtorField[],
                      tagKey: "_tag",
                      tagLit: tagLit,
                      span: nm.span,
                    },
                    p,
                  ),
                ) as Result<[Ctor, number], PErr>))(tagged ? lit : nm.name),
        expectId(toks, p0),
      ),
    tagged ? parseAttr("as", toks, pos) : (Ok(_tuple("", pos)) as Result<[string, number], PErr>),
  );
};
const ctorsLoop = (toks: LocTok[], pos: number, acc: Ctor[]): Result<[Ctor[], number], PErr> =>
  _Result_flatMap(
    ([c, p]) =>
      ((cs: Ctor[]) =>
        tokAt(toks, p).tok._tag === "TBar"
          ? ctorsLoop(toks, p + 1, cs)
          : (Ok(_tuple(cs, p)) as Result<[Ctor[], number], PErr>))(_Array_append(c, acc)),
    parseCtor(toks, pos),
  );
const typeParamsLoop: <B>(
  toks: LocTok[],
  pos: number,
  acc: string[],
) => Result<[string[], number], B> = _curry(3, <B>(toks: LocTok[], pos: number, acc: string[]) => {
  while (true) {
    {
      const $loopMatch = tokAt(toks, pos).tok;
      if (typeof $loopMatch === "object" && $loopMatch._tag === "TId") {
        const { value: name } = $loopMatch;
        const $recur0 = toks;
        const $recur1 = pos + 1;
        acc.push(name);
        toks = $recur0;
        pos = $recur1;
        continue;
      }
      return Ok(_tuple(acc, pos)) as Result<[string[], number], B>;
    }
  }
});
const angleParams = (toks: LocTok[], pos: number): Result<[string[], number], PErr> =>
  tokAt(toks, pos).tok._tag === "TLt"
    ? _Result_map(
        ([names, p]: [Name[], number]) =>
          _tuple(
            map((n: Name) => n.name, names),
            p,
          ),
        listTo(TGt as Tok, expectId, toks, pos + 1),
      )
    : (Ok(_tuple([] as string[], pos)) as Result<[string[], number], PErr>);
/**
 * A `type` also accepts the older `type Result a e`, so that the formatter can
 * migrate it.
 */
const parseTypeParams = (toks: LocTok[], pos: number): Result<[string[], number], PErr> =>
  tokAt(toks, pos).tok._tag === "TLt"
    ? angleParams(toks, pos)
    : (typeParamsLoop(toks, pos, [] as string[]) as Result<[string[], number], PErr>);

const startsTypeSynonym: (t: Tok) => boolean = (t: Tok) => {
  const $match = t;
  switch ($match._tag) {
    case "TStr": {
      return true;
    }
    case "TLparen": {
      return true;
    }
    case "TLbracket": {
      return true;
    }
    default: {
      return false;
    }
  }
};
const parseType = (toks: LocTok[], pos: number, head: DeclHead): Result<[Stmt, number], PErr> =>
  _Result_flatMap(
    (p: number) =>
      _Result_flatMap(
        ([nm, p1]) =>
          _Result_flatMap(
            ([params, p2]) =>
              _Result_flatMap(
                (p3: number) =>
                  ((
                    decl: (
                      a: Ctor[],
                      b: Option<AliasField[]>,
                      c: Option<TypeExpr>,
                      d: number,
                    ) => [Stmt, number],
                  ) =>
                    ((afterBar: number) =>
                      tokAt(toks, p3).tok._tag === "TLbrace"
                        ? _Result_map(
                            ([fields, p4]: [AliasField[], number]) =>
                              decl(
                                [] as Ctor[],
                                Some(fields) as Option<AliasField[]>,
                                None as Option<TypeExpr>,
                                p4,
                              ),
                            listTo(TRbrace as Tok, parseAliasField, toks, p3 + 1),
                          )
                        : startsTypeSynonym(tokAt(toks, afterBar).tok)
                          ? _Result_map(
                              ([te, p4]: [TypeExpr, number]) =>
                                decl(
                                  [] as Ctor[],
                                  None as Option<AliasField[]>,
                                  Some(te) as Option<TypeExpr>,
                                  p4,
                                ),
                              parseTypeExpr(toks, afterBar),
                            )
                          : _Result_map(
                              ([ctors, p4]: [Ctor[], number]) =>
                                decl(
                                  ctors,
                                  None as Option<AliasField[]>,
                                  None as Option<TypeExpr>,
                                  p4,
                                ),
                              ctorsLoop(toks, afterBar, [] as Ctor[]),
                            ))(tokAt(toks, p3).tok._tag === "TBar" ? p3 + 1 : p3))(
                    (
                      ctors: Ctor[],
                      alias: Option<AliasField[]>,
                      synonym: Option<TypeExpr>,
                      end: number,
                    ) =>
                      _tuple(
                        Ast.SType(
                          nm.name,
                          nm.span,
                          params,
                          ctors,
                          alias,
                          synonym,
                          head.exported,
                          head.doc,
                          toEnd(head.start, toks, end),
                        ),
                        end,
                      ),
                  ),
                expectTok(TEq as Tok, toks, p2),
              ),
            parseTypeParams(toks, p1),
          ),
        expectId(toks, p),
      ),
    expectTok(TType as Tok, toks, pos),
  );
/**
 * Why a convention cannot have the signature `te`, if it cannot.
 */
const conventionErr = (word: string, te: TypeExpr): Option<string> => {
  const $match = word;
  if ($match === "get_index") {
    if (arrowArity(te) !== 2) {
      return Some(
        "'get_index' needs a signature of two parameters, like Obj -> string -> number",
      ) as Option<string>;
    }
  }
  if ($match === "set_index") {
    if (arrowArity(te) !== 3) {
      return Some(
        "'set_index' needs a signature of three parameters, like Obj -> string -> number -> number",
      ) as Option<string>;
    }
  }
  if ($match === "variadic") {
    if (!isSpreadSig(te)) {
      return Some(
        "'variadic' needs a signature of one list parameter, like [number] -> number",
      ) as Option<string>;
    }
  }
  return None as Option<string>;
};
/**
 * What follows `=` in an `extern`: the host module and the name in it.
 * A JS convention names a property, a global or a module. The ones in
 * `twoNames` may name a second one.
 */
const twoNames: string[] = ["global", "new", "variadic", "meta", "lazy"];
const parseConvention = (toks: LocTok[], pos: number): Result<[string, string, number], PErr> =>
  _Result_flatMap(
    ([word, p]) =>
      ((isIndex: boolean) =>
        _Result_flatMap(
          ([first, p1]) =>
            ((hasSecond: boolean) =>
              _Result_flatMap(
                ([second, p2]) =>
                  Ok(_tuple(conventionModule(word.name, first), second, p2)) as Result<
                    [string, string, number],
                    PErr
                  >,
                hasSecond
                  ? expectStr(toks, p1)
                  : (Ok(_tuple("", p1)) as Result<[string, number], PErr>),
              ))(
              ((_v) =>
                typeof _v === "object" && _v._tag === "TStr"
                  ? _Array_contains(word.name, twoNames)
                  : false)(tokAt(toks, p1).tok),
            ),
          isIndex ? (Ok(_tuple("", p)) as Result<[string, number], PErr>) : expectStr(toks, p),
        ))(word.name === "get_index" || word.name === "set_index"),
    expectId(toks, pos),
  );
const parseHost = (
  toks: LocTok[],
  pos: number,
  te: TypeExpr,
): Result<[string, string, number], PErr> => {
  const $match = tokAt(toks, pos).tok;
  if (typeof $match === "object" && $match._tag === "TId") {
    const { value: word } = $match;
    if (isConvention(word)) {
      const $match$ = conventionErr(word, te);
      switch ($match$._tag) {
        case "Some": {
          const { value: message } = $match$;
          return errAt(message, tokAt(toks, pos)) as Result<[string, string, number], PErr>;
        }
        case "None": {
          return parseConvention(toks, pos);
        }
        default: {
          throw new Error("non-exhaustive match");
        }
      }
    }
  }
  return _Result_flatMap(
    ([moduleName, p]) =>
      _Result_flatMap(
        ([importedName, p1]) =>
          Ok(_tuple(moduleName, importedName, p1)) as Result<[string, string, number], PErr>,
        expectStr(toks, p),
      ),
    expectStr(toks, pos),
  );
};
/**
 * The words before the host, in any order, each one once.
 */
const parseHostWords = (
  toks: LocTok[],
  pos: number,
  found: string[],
): Result<[string[], number], PErr> => {
  let $toks = toks;
  let $pos = pos;
  const $found = found;
  while (true) {
    const toks = $toks,
      pos = $pos,
      found = $found;
    {
      const $loopMatch = tokAt(toks, pos).tok;
      if (typeof $loopMatch === "object" && $loopMatch._tag === "TId") {
        const { value: word } = $loopMatch;
        if (_Array_contains(word, hostWords)) {
          if (_Array_contains(word, found)) {
            return errAt(`'${word}' is written twice`, tokAt(toks, pos)) as Result<
              [string[], number],
              PErr
            >;
          } else {
            const $recur0 = toks;
            const $recur1 = pos + 1;
            $found.push(word);
            $toks = $recur0;
            $pos = $recur1;
            continue;
          }
        }
      }
      return Ok(
        _tuple(
          filter((w: string) => _Array_contains(w, found), hostWords),
          pos,
        ),
      ) as Result<[string[], number], PErr>;
    }
  }
};
const parseExtern = (toks: LocTok[], pos: number, head: DeclHead): Result<[Stmt, number], PErr> =>
  _Result_flatMap(
    (p: number) =>
      tokAt(toks, p).tok._tag === "TType"
        ? _Result_flatMap(
            ([nm, p1]) =>
              _Result_flatMap(
                ([params, p2]) =>
                  Ok(
                    _tuple(
                      Ast.SType(
                        nm.name,
                        nm.span,
                        params,
                        [] as Ctor[],
                        None as Option<AliasField[]>,
                        None as Option<TypeExpr>,
                        head.exported,
                        head.doc,
                        toEnd(head.start, toks, p2),
                      ),
                      p2,
                    ),
                  ) as Result<[Stmt, number], PErr>,
                angleParams(toks, p1),
              ),
            expectId(toks, p + 1),
          )
        : _Result_flatMap(
            ([nm, p1]) =>
              _Result_flatMap(
                ([params, p2]) =>
                  _Result_flatMap(
                    (p3: number) =>
                      _Result_flatMap(
                        ([te, p4]) =>
                          _Result_flatMap(
                            (p5: number) =>
                              _Result_flatMap(
                                ([words, hostPos]) =>
                                  _Result_flatMap(
                                    ([host, imported, p6]) =>
                                      _Result_flatMap(
                                        (_ok: undefined) =>
                                          Ok(
                                            _tuple(
                                              Ast.SExtern(
                                                nm.name,
                                                nm.span,
                                                params,
                                                te,
                                                host,
                                                imported,
                                                words,
                                                head.exported,
                                                head.doc,
                                                toEnd(head.start, toks, p6),
                                              ),
                                              p6,
                                            ),
                                          ) as Result<[Stmt, number], PErr>,
                                        _Option_match(
                                          wordsErr(words, host, te),
                                          () => Ok(undefined) as Result<undefined, PErr>,
                                          (message) =>
                                            errAt(message, tokAt(toks, p5)) as Result<
                                              undefined,
                                              PErr
                                            >,
                                        ),
                                      ),
                                    parseHost(toks, hostPos, te),
                                  ),
                                parseHostWords(toks, p5, [] as string[]),
                              ),
                            expectTok(TEq as Tok, toks, p4),
                          ),
                        parseTypeExpr(toks, p3),
                      ),
                    expectTok(TColon as Tok, toks, p2),
                  ),
                angleParams(toks, p1),
              ),
            expectId(toks, p),
          ),
    expectTok(TExtern as Tok, toks, pos),
  );
const parseImport = (toks: LocTok[], pos: number): Result<[Stmt, number], PErr> => {
  const start: SpanAt = spanOf(tokAt(toks, pos));
  return _Result_flatMap(
    (p: number) => {
      const $match = tokAt(toks, p).tok;
      switch ($match._tag) {
        case "TStr": {
          const { value: from } = $match;
          return Ok(
            _tuple(Ast.SImport([] as Name[], from, toEnd(start, toks, p + 1)), p + 1),
          ) as Result<[Stmt, number], PErr>;
        }
        case "TStar": {
          return _Result_flatMap(
            (p1: number) =>
              _Result_flatMap(
                ([alias, p2]) =>
                  _Result_flatMap(
                    ([path, p3]) =>
                      Ok(_tuple(Ast.SImportNs(alias, path, toEnd(start, toks, p3)), p3)) as Result<
                        [Stmt, number],
                        PErr
                      >,
                    parseFrom(toks, p2),
                  ),
                expectId(toks, p1),
              ),
            expectWord("as", "in namespace import", toks, p + 1),
          );
        }
        default: {
          return _Result_flatMap(
            (p1: number) =>
              _Result_flatMap(
                ([names, p2]) =>
                  _Result_flatMap(
                    ([path, p3]) =>
                      Ok(_tuple(Ast.SImport(names, path, toEnd(start, toks, p3)), p3)) as Result<
                        [Stmt, number],
                        PErr
                      >,
                    parseFrom(toks, p2),
                  ),
                listTo(TRbrace as Tok, importedName, toks, p1),
              ),
            expectTok(TLbrace as Tok, toks, p),
          );
        }
      }
    },
    expectTok(TImport as Tok, toks, pos),
  );
};
const importedName: _Curry<[toks: LocTok[], pos: number], Result<[Name, number], PErr>> = _curry(
  2,
  (toks: LocTok[], pos: number) =>
    _Result_flatMap(
      ([name, p]) =>
        eq(tokAt(toks, p).tok, TId("as"))
          ? (errAt(
              `an import keeps its name: write \`import * as M from …\`, then \`M.${name.name}\``,
              tokAt(toks, p),
            ) as Result<[Name, number], PErr>)
          : (Ok(_tuple(name, p)) as Result<[Name, number], PErr>),
      expectId(toks, pos),
    ),
);
const parseFrom = (toks: LocTok[], pos: number): Result<[string, number], PErr> =>
  _Result_flatMap((p: number) => expectStr(toks, p), expectWord("from", "in import", toks, pos));
const parseRecordDestructure = (
  toks: LocTok[],
  head: DeclHead,
  pos: number,
  tmp: number,
  hooks: ((
    a: LocTok[],
    b: number,
    c: (a: LocTok[], b: number) => Result<[Expr, number], PErr>,
  ) => Result<Option<[Expr, number]>, PErr>)[],
): Result<[Stmt[], number, number], PErr> => {
  const openSp: SpanAt = spanOf(tokAt(toks, pos));
  return _Result_flatMap(
    (p: number) =>
      _Result_flatMap(
        ([fields, p1]) =>
          _Result_flatMap(
            (p2: number) =>
              _Result_flatMap(
                ([value, p3]) =>
                  ((tmpName: string) =>
                    (() => {
                      const bind: (a: string, b: SpanAt, c: Expr, d: SpanAt) => Stmt = (
                        name: string,
                        nameSpan: SpanAt,
                        init: Expr,
                        span: SpanAt,
                      ) =>
                        Ast.SLet(
                          name,
                          nameSpan,
                          None as Option<TypeExpr>,
                          init,
                          head.exported,
                          head.doc,
                          span,
                        );
                      const access: (a: Name) => Stmt = (f) =>
                        bind(
                          f.name,
                          f.span,
                          Ast.EField(Ast.ERef(tmpName, f.span), f.name, false, f.span),
                          f.span,
                        );
                      const header: Stmt = bind(
                        tmpName,
                        toEnd(openSp, toks, p1),
                        value,
                        toEnd(head.start, toks, p3),
                      );
                      return Ok(
                        _tuple(_Array_prepend(header, map(access, fields)), p3, tmp + 1),
                      ) as Result<[Stmt[], number, number], PErr>;
                    })())(`${tempMark}d${show(tmp)}`),
                parseExpr(toks, p2, hooks),
              ),
            expectTok(TEq as Tok, toks, p1),
          ),
        listTo(TRbrace as Tok, expectId, toks, p),
      ),
    expectTok(TLbrace as Tok, toks, pos),
  );
};
const parseLet = (
  toks: LocTok[],
  pos: number,
  head: DeclHead,
  tmp: number,
  hooks: ((
    a: LocTok[],
    b: number,
    c: (a: LocTok[], b: number) => Result<[Expr, number], PErr>,
  ) => Result<Option<[Expr, number]>, PErr>)[],
): Result<[Stmt[], number, number], PErr> =>
  _Result_flatMap(
    (p: number) =>
      tokAt(toks, p).tok._tag === "TLbrace"
        ? parseRecordDestructure(toks, head, p, tmp, hooks)
        : _Result_flatMap(
            ([nm, p1]) =>
              _Result_flatMap(
                ([annot, p2]) =>
                  _Result_flatMap(
                    (p3: number) =>
                      _Result_flatMap(
                        ([value, p4]) =>
                          Ok(
                            _tuple(
                              [
                                Ast.SLet(
                                  nm.name,
                                  nm.span,
                                  annot,
                                  value,
                                  head.exported,
                                  head.doc,
                                  toEnd(head.start, toks, p4),
                                ),
                              ],
                              p4,
                              tmp,
                            ),
                          ) as Result<[Stmt[], number, number], PErr>,
                        parseExpr(toks, p3, hooks),
                      ),
                    expectTok(TEq as Tok, toks, p2),
                  ),
                parseAnnot(toks, p1),
              ),
            expectLetName(toks, p),
          ),
    expectTok(TLet as Tok, toks, pos),
  );
const parseExprStmt: <B>(
  toks: LocTok[],
  pos: number,
  tmp: B,
  hooks: ((
    a: LocTok[],
    b: number,
    c: (a: LocTok[], b: number) => Result<[Expr, number], PErr>,
  ) => Result<Option<[Expr, number]>, PErr>)[],
) => Result<[Stmt[], number, B], PErr> = _curry(
  4,
  <B>(
    toks: LocTok[],
    pos: number,
    tmp: B,
    hooks: ((
      a: LocTok[],
      b: number,
      c: (a: LocTok[], b: number) => Result<[Expr, number], PErr>,
    ) => Result<Option<[Expr, number]>, PErr>)[],
  ) => {
    const start = tokAt(toks, pos);
    return _Result_flatMap(
      ([value, p]) =>
        ((p2: number) =>
          Ok(_tuple([Ast.SExpr(value, toEnd(spanOf(start), toks, p))], p2, tmp)) as Result<
            [Stmt[], number, B],
            PErr
          >)(tokAt(toks, p).tok._tag === "TSemi" ? p + 1 : p),
      parseExpr(toks, pos, hooks),
    );
  },
);
/**
 * Applies `@tag("key")` to the variant type it precedes (ADR 0156), growing the
 * statement to cover the attribute. Anything else after `@tag` is an error.
 */
const applyTag: <B>(
  key: string,
  doc: Option<string>,
  lt: { end: number; start: number } & B,
  stmts: Stmt[],
) => Result<Stmt[], PErr> = _curry(
  4,
  <B>(key: string, doc: Option<string>, lt: { end: number; start: number } & B, stmts: Stmt[]) => {
    const $match = stmts;
    if ($match.length >= 1 && typeof $match[0] === "object" && $match[0]._tag === "SType") {
      const [{ name, nameSpan, params, ctors, alias, aliasType, exported, doc: d, span }, ...rest] =
        $match as [Extract<Stmt[][number], { _tag: "SType" }>, ...Stmt[]];
      return length(ctors) === 0
        ? (errAt("`@tag` applies to a variant type", lt) as Result<Stmt[], PErr>)
        : (Ok(
            _Array_prepend(
              Ast.SType(
                name,
                nameSpan,
                params,
                map(
                  (c: Ctor) => ({
                    name: c.name,
                    fields: c.fields,
                    tagKey: key,
                    tagLit: c.tagLit,
                    span: c.span,
                  }),
                  ctors,
                ),
                alias,
                aliasType,
                exported,
                _Option_isSome(doc) ? doc : d,
                spanning(spanOf(lt), span),
              ),
              rest,
            ),
          ) as Result<Stmt[], PErr>);
    }
    return errAt("`@tag` must precede a variant type", lt) as Result<Stmt[], PErr>;
  },
);
/**
 * The declaration at `pos`. The keywords before it are in `head`.
 */
const parseDecl = (
  toks: LocTok[],
  pos: number,
  head: DeclHead,
  tmp: number,
  hooks: ((
    a: LocTok[],
    b: number,
    c: (a: LocTok[], b: number) => Result<[Expr, number], PErr>,
  ) => Result<Option<[Expr, number]>, PErr>)[],
): Result<[Stmt[], number, number], PErr> => {
  const $match = tokAt(toks, pos).tok;
  switch ($match._tag) {
    case "TType": {
      return _Result_map(
        ([s, p]: [Stmt, number]) => _tuple([s], p, tmp),
        parseType(toks, pos, head),
      );
    }
    case "TExtern": {
      return _Result_map(
        ([s, p]: [Stmt, number]) => _tuple([s], p, tmp),
        parseExtern(toks, pos, head),
      );
    }
    case "TLet": {
      return parseLet(toks, pos, head, tmp, hooks);
    }
    default: {
      return errAt("`export` must precede let, type, or extern", tokAt(toks, pos)) as Result<
        [Stmt[], number, number],
        PErr
      >;
    }
  }
};
const parseStmt$ = (
  toks: LocTok[],
  pos: number,
  tmp: number,
  hooks: ((
    a: LocTok[],
    b: number,
    c: (a: LocTok[], b: number) => Result<[Expr, number], PErr>,
  ) => Result<Option<[Expr, number]>, PErr>)[],
): Result<[Stmt[], number, number], PErr> => {
  const lt: LocTok = tokAt(toks, pos);
  const headOf: (a: boolean) => DeclHead = (exported) => ({
    start: spanOf(lt),
    exported: exported,
    doc: lt.doc,
  });
  const $match = lt.tok;
  if (typeof $match === "object" && $match._tag === "TImport") {
    return _Result_map(([s, p]: [Stmt, number]) => _tuple([s], p, tmp), parseImport(toks, pos));
  }
  if (typeof $match === "object" && $match._tag === "TAt") {
    const $match$ = tokAt(toks, pos + 1).tok;
    if (typeof $match$ === "object" && $match$._tag === "TId" && $match$.value === "tag") {
      return _Result_flatMap(
        ([key, p]) =>
          _Result_flatMap(
            ([stmts, p2, tmp2]) =>
              _Result_map((out: Stmt[]) => _tuple(out, p2, tmp2), applyTag(key, lt.doc, lt, stmts)),
            parseStmt$(toks, p, tmp, hooks),
          ),
        parseAttr("tag", toks, pos),
      );
    }
    return parseExprStmt(toks, pos, tmp, hooks);
  }
  if (typeof $match === "object" && $match._tag === "TExport") {
    return parseDecl(toks, pos + 1, headOf(true), tmp, hooks);
  }
  if (
    (typeof $match === "object" && $match._tag === "TType") ||
    (typeof $match === "object" && $match._tag === "TExtern") ||
    (typeof $match === "object" && $match._tag === "TLet")
  ) {
    return parseDecl(toks, pos, headOf(false), tmp, hooks);
  }
  return parseExprStmt(toks, pos, tmp, hooks);
};
export const parseStmt: _Curry<
  [
    toks: LocTok[],
    pos: number,
    tmp: number,
    hooks: ((
      a: LocTok[],
      b: number,
      c: (a: LocTok[], b: number) => Result<[Expr, number], PErr>,
    ) => Result<Option<[Expr, number]>, PErr>)[],
  ],
  Result<[Stmt[], number, number], PErr>
> = _curry(4, parseStmt$);

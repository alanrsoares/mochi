import type { LocTok, Tok } from "../lexer/lexer";
import type { AliasField, Ctor, CtorField, Name, Stmt, TypeExpr } from "../ast/ast";
import type { BinderSym, Row, SpanAt, Ty, TypeAt } from "../infer/types";
import type { AliasInfo, Scheme } from "../infer/schemes";

/**
 * `code` is the Mochi lead text; `doc` is prose from a `///` comment or a hint.
 */
export type Hover = { code: string; doc: Option<string> };
export type Candidate = { span: SpanAt; text: () => Hover };

import type { Option, _Curry } from "@mochi/compiler/runtime";

import {
  None,
  Some,
  _Array_append,
  _Array_find,
  _Array_flatMap,
  _Array_prepend,
  _Map_get,
  _Map_getOr,
  _Option_flatMap,
  _Option_isSome,
  _Option_map,
  _Option_match,
  _curry,
  _keyOf,
  eq,
  filter,
  map,
  show,
} from "@mochi/compiler/runtime";

import * as Ast from "../ast/ast";
import { typeSpan } from "../ast/spans";
import * as Lexer from "../lexer/lexer";
import * as Types from "../infer/types";
import * as Schemes from "../infer/schemes";
import {
  renderHoverCtorScheme,
  renderHoverType,
  renderHoverTypeDecl,
  renderHoverTypeExpr,
  showHoverType,
} from "./hover-type";
import { inside, tightest, touches } from "./scope";

const hinted = (code: string, doc: string): Option<Hover> =>
  Some({ code: code, doc: Some(doc) as Option<string> }) as Option<Hover>;
const tokenHint: (tok: Tok) => Option<Hover> = (tok: Tok) =>
  ((_v) =>
    _v._tag === "TLet"
      ? hinted("let binding", "Declares a value binding.")
      : _v._tag === "TExtern"
        ? hinted("extern binding", "Declares a typed host binding.")
        : _v._tag === "TImport"
          ? hinted("import", "Brings exports from another Mochi module into scope.")
          : _v._tag === "TExport"
            ? hinted("export", "Makes a declaration available to importing modules.")
            : _v._tag === "TLoop"
              ? hinted("loop", "Starts a tail-recursive loop expression.")
              : _v._tag === "TRecur"
                ? hinted("recur", "Continues the nearest loop with replacement values.")
                : _v._tag === "TDo"
                  ? hinted("do", "Sequences expressions and returns the last result.")
                  : _v._tag === "TPipe"
                    ? hinted("|>", "Pipes the left value into the function on the right.")
                    : _v._tag === "TConcat"
                      ? hinted("++", "Concatenates strings.")
                      : _v._tag === "TSpread"
                        ? hinted(
                            "...",
                            "Splices a collection into a collection literal or pattern.",
                          )
                        : _v._tag === "TAt"
                          ? hinted("@{…}", "A lazy List literal or pattern.")
                          : _v._tag === "THash"
                            ? hinted(
                                "#{…}",
                                "A Set literal, or a Map literal when entries use `:`.",
                              )
                            : _v._tag === "TStr" && _v.value === "use open"
                              ? hinted(
                                  '"use open"',
                                  "Permits unresolved names as host globals in this module.",
                                )
                              : (None as Option<Hover>))(tok);
const isGt: (t: LocTok) => boolean = (t: LocTok) => {
  const $match = t.tok;
  switch ($match._tag) {
    case "TGt": {
      return true;
    }
    default: {
      return false;
    }
  }
};
const composes = (toks: LocTok[], at: LocTok): boolean =>
  isGt(at) &&
  _Option_isSome(
    _Array_find((t: LocTok) => isGt(t) && (t.start === at.end || t.end === at.start), toks),
  );
const tokenHoverAt$ = (toks: LocTok[], offset: number): Option<Hover> => {
  const $match = _Array_find((t: LocTok) => inside(offset, { start: t.start, end: t.end }), toks);
  switch ($match._tag) {
    case "None": {
      return None as Option<Hover>;
    }
    case "Some": {
      const { value: t } = $match;
      return composes(toks, t)
        ? hinted(">>", "Composes two functions right-to-left.")
        : tokenHint(t.tok);
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
/**
 * A static hint for a keyword or operator.
 */
export const tokenHoverAt: _Curry<[toks: LocTok[], offset: number], Option<Hover>> = _curry(
  2,
  tokenHoverAt$,
);
const hoverOf = (candidates: Candidate[], offset: number): Option<Hover> =>
  _Option_map(
    (c: Candidate) => c.text(),
    tightest(
      (c: Candidate) => c.span,
      filter((c: Candidate) => touches(offset, c.span), candidates),
    ),
  );
const undocumented: (code: string) => Hover = (code: string) => ({ code: code, doc: None });
const typeParts: (t: TypeExpr) => TypeExpr[] = (t: TypeExpr) => {
  const $match = t;
  switch ($match._tag) {
    case "TyArrow": {
      const { from, to } = $match;
      return [from, to];
    }
    case "TyApp": {
      const { args } = $match;
      return args;
    }
    case "TyQual": {
      const { args } = $match;
      return args;
    }
    case "TyTuple": {
      const { elems } = $match;
      return elems;
    }
    case "TyList": {
      const { elem } = $match;
      return [elem];
    }
    case "TyUnion": {
      const { members } = $match;
      return members;
    }
    case "TyLit": {
      return [] as TypeExpr[];
    }
    case "TyName": {
      return [] as TypeExpr[];
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const inType: (t: TypeExpr) => Candidate[] = (t: TypeExpr) =>
  _Array_prepend(
    { span: typeSpan(t), text: () => undocumented(renderHoverTypeExpr(t, "type ")) },
    _Array_flatMap(inType, typeParts(t)),
  );
const inAliasField: (f: AliasField) => Candidate[] = (f: AliasField) =>
  _Array_prepend(
    {
      span: f.nameSpan,
      text: () => undocumented(renderHoverTypeExpr(f.fieldType, `(property) ${f.name}: `)),
    },
    inType(f.fieldType),
  );
const inCtor$ = (owner: string, params: string[], c: Ctor): Candidate[] =>
  _Array_prepend(
    { span: c.span, text: () => undocumented(renderHoverCtorScheme(owner, params, c)) },
    _Array_flatMap((f: CtorField) => inType(f.fieldType), c.fields),
  );
const inCtor: _Curry<[owner: string, params: string[], c: Ctor], Candidate[]> = _curry(3, inCtor$);
const inStmt: (s: Stmt) => Candidate[] = (s: Stmt) =>
  ((_v) =>
    _v._tag === "SLet" && _v.annot._tag === "Some"
      ? (({ annot: { value: annot } }) => inType(annot))(
          _v as Extract<Stmt, { _tag: "SLet" }> & {
            annot: Extract<Extract<Stmt, { _tag: "SLet" }>["annot"], { _tag: "Some" }>;
          },
        )
      : _v._tag === "SExtern"
        ? (({ name, nameSpan, typeExpr, module: from, imported, doc }) =>
            _Array_append(
              {
                span: nameSpan,
                text: () => {
                  const head: string = renderHoverTypeExpr(typeExpr, `extern ${name}: `);
                  return {
                    code: `${head}
= ${show(from)} ${show(imported)}`,
                    doc: doc,
                  };
                },
              },
              inType(typeExpr),
            ))(_v)
        : _v._tag === "SType"
          ? (({ name, nameSpan, params, ctors, alias, aliasType, doc, span }) =>
              ((decl: () => Hover) =>
                ((fields: Candidate[]) =>
                  ((body: Candidate[]) => [
                    { span: span, text: decl },
                    { span: nameSpan, text: decl },
                    ..._Array_flatMap(inCtor(name, params), ctors),
                    ...fields,
                    ...body,
                  ])(
                    _Option_match(
                      aliasType,
                      () => [] as Candidate[],
                      (t) => inType(t),
                    ),
                  ))(
                  _Option_match(
                    alias,
                    () => [] as Candidate[],
                    (fs) => _Array_flatMap(inAliasField, fs),
                  ),
                ))(() => ({ code: renderHoverTypeDecl(s), doc: doc })))(_v)
          : ([] as Candidate[]))(s);
const syntaxHoverAt$ = (stmts: Stmt[], offset: number): Option<Hover> =>
  hoverOf(_Array_flatMap(inStmt, stmts), offset);
/**
 * A declaration or written type. It comes from the recovered parse, not from
 * inference, so it stays readable while another expression is incomplete.
 */
export const syntaxHoverAt: _Curry<[stmts: Stmt[], offset: number], Option<Hover>> = _curry(
  2,
  syntaxHoverAt$,
);
const importHoverAt$ = (
  stmts: Stmt[],
  imports: Map<string, Scheme>,
  offset: number,
): Option<Hover> =>
  hoverOf(
    _Array_flatMap((s: Stmt) => {
      const $match = s;
      switch ($match._tag) {
        case "SImportNs": {
          const { alias, from } = $match;
          return [
            {
              span: alias.span,
              text: () =>
                undocumented(`namespace ${alias.name}
from ${show(from)}`),
            },
          ];
        }
        case "SImport": {
          const { names, from } = $match;
          return _Array_flatMap((n: Name) => {
            const $match$ = _Map_get(n.name, imports);
            switch ($match$._tag) {
              case "None": {
                return [
                  {
                    span: n.span,
                    text: () =>
                      undocumented(`import { ${n.name} }
from ${show(from)}`),
                  },
                ];
              }
              case "Some": {
                const { value: scheme } = $match$;
                return [
                  {
                    span: n.span,
                    text: () =>
                      undocumented(`import { ${n.name} }: ${showHoverType(scheme.ty)}
from ${show(from)}`),
                  },
                ];
              }
              default: {
                throw new Error("non-exhaustive match");
              }
            }
          }, names);
        }
        default: {
          return [] as Candidate[];
        }
      }
    }, stmts),
    offset,
  );
/**
 * A named import with the scheme it binds; `import * as` with its source.
 */
export const importHoverAt: _Curry<
  [stmts: Stmt[], imports: Map<string, Scheme>, offset: number],
  Option<Hover>
> = _curry(3, importHoverAt$);
const qualified$ = (names: Map<string, string>, t: Ty): Ty => {
  const $match = t;
  switch ($match._tag) {
    case "TyCon": {
      const { name, args } = $match;
      return Types.TyCon(_Map_getOr(name, name, names), map(qualified(names), args));
    }
    case "TyFn": {
      const { from, to } = $match;
      return Types.TyFn(qualified$(names, from), qualified$(names, to));
    }
    case "TyRecord": {
      const { row } = $match;
      return Types.TyRecord(qualifiedRow(names, row));
    }
    case "TyOneOf": {
      const { members } = $match;
      return Types.TyOneOf(map(qualified(names), members));
    }
    default: {
      return t;
    }
  }
};
const qualified: _Curry<[names: Map<string, string>, t: Ty], Ty> = _curry(2, qualified$);
const qualifiedRow = (names: Map<string, string>, row: Row): Row => {
  const $match = row;
  switch ($match._tag) {
    case "RowExtend": {
      const { label, fieldType, optional, rest } = $match;
      return Types.RowExtend(
        label,
        qualified$(names, fieldType),
        optional,
        qualifiedRow(names, rest),
      );
    }
    default: {
      return row;
    }
  }
};
const leadOf: (sym: Option<BinderSym>) => string = (sym: Option<BinderSym>) => {
  const $match = sym;
  switch ($match._tag) {
    case "None": {
      return "";
    }
    case "Some": {
      const { value: s } = $match;
      return ((_v) =>
        _v === "let"
          ? `let ${s.name}: `
          : _v === "extern"
            ? `extern ${s.name}: `
            : _v === "parameter"
              ? `(parameter) ${s.name}: `
              : _v === "property"
                ? `(property) ${s.name}: `
                : "")(s.kind);
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const typeHoverAt$ = (
  types: TypeAt[],
  aliases: Map<string, AliasInfo>,
  names: Map<string, string>,
  offset: number,
): Option<Hover> =>
  _Option_map(
    (t: TypeAt) => {
      const ty: Ty = qualified$(names, Schemes.widenLits(Schemes.foldAliases(t.ty, aliases)));
      return {
        code: renderHoverType(ty, leadOf(t.sym)),
        doc: _Option_flatMap((s: BinderSym) => s.doc, t.sym),
      };
    },
    tightest(
      (t: TypeAt) => t.span,
      filter((t: TypeAt) => touches(offset, { start: t.span.start, end: t.span.end }), types),
    ),
  );
/**
 * The tightest inferred type: aliases folded back to their names, literals
 * widened, imported names written through `names`. A binder or field read
 * carries its symbol (ADR 0119), so it leads with that and has its doc.
 */
export const typeHoverAt: _Curry<
  [types: TypeAt[], aliases: Map<string, AliasInfo>, names: Map<string, string>, offset: number],
  Option<Hover>
> = _curry(4, typeHoverAt$);

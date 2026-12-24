import type { Expr, LamParam } from "../ast/ast";
import type { Row, SpanAt, Ty } from "../infer/types";

/**
 * A function that is known at build time. `env` has the local names around it, `group`
 * the local functions beside it, and `subst` the types of the instance that it is in.
 */
export type GlslClosure = {
  path: string;
  name: string;
  params: LamParam[];
  body: Expr;
  span: SpanAt;
  env: Map<string, GlslValue>;
  group: GlslMember[];
  tv: Map<number, Ty>;
  rv: Map<number, Row>;
};
export type GlslMember = { name: string; lambda: Expr };
/**
 * What an expression gives. Only `GlslCode` is there when the shader runs. Its `prec`
 * says how tightly the text binds, and `reach` who can use it: 0 is a constant, 1 a
 * value of the whole shader, 2 a value of one function.
 */
export type GlslValue =
  | { _tag: "GlslCode"; text: string; prec: number; reach: number }
  | { _tag: "GlslFn"; fn: GlslClosure }
  | { _tag: "GlslBuiltin"; name: string; gpu: boolean }
  | { _tag: "GlslRecord"; fields: Map<string, GlslValue> }
  | { _tag: "GlslArray"; name: string; size: number }
  | { _tag: "GlslBad" };
export type GlslErr = { path: string; message: string; start: number; end: number };
/**
 * A struct: its name, its labels in the order of the constructor, and the text of a
 * value with only zeros.
 */
export type GlslStruct = { name: string; labels: string[]; zero: string };
export type GlslState = {
  entry: string;
  errs: GlslErr[];
  globals: Set<string>;
  locals: Set<string>;
  own: Set<string>;
  typeNames: Map<string, string>;
  structs: Map<string, GlslStruct>;
  structText: string[];
  consts: string[];
  functions: string[];
  made: Map<string, GlslValue>;
  inWork: string[];
  lines: string[];
};

import type { Option, _Curry } from "@mochi/compiler/runtime";

import {
  None,
  Some,
  _Array_append,
  _Array_contains,
  _Array_flatMap,
  _Array_some,
  _Map_get,
  _Map_getOr,
  _Map_set,
  _Option_isNone,
  _Option_map,
  _Option_unwrapOr,
  _PMap,
  _PSet,
  _P_MIN,
  _Set_add,
  _Set_fromArray,
  _Set_union,
  _Str_join,
  _Str_length,
  _Str_startsWith,
  _curry,
  _eqHash,
  _hashStr,
  _keyOf,
  _pBits,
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
  _push,
  _setAdd,
  add,
  map,
  show,
} from "@mochi/compiler/runtime";

import * as Ast from "../ast/ast";
import { isGlslName, fieldName, freshName, glslWords } from "./glsl-names";
import { showType } from "../infer/types";
import * as Types from "../infer/types";
import { widenLits } from "../infer/schemes";
import { vectorFields } from "../infer/vectors";
import { canon } from "../wasm/mono";

export const GlslCode = _curry(3, (text, prec, reach) => ({
  _tag: "GlslCode",
  text,
  prec,
  reach,
})) as (text: string, prec: number, reach: number) => GlslValue;
export const GlslFn = (fn: GlslClosure): GlslValue => ({ _tag: "GlslFn", fn });
export const GlslBuiltin = _curry(2, (name, gpu) => ({ _tag: "GlslBuiltin", name, gpu })) as (
  name: string,
  gpu: boolean,
) => GlslValue;
export const GlslRecord = (fields: Map<string, GlslValue>): GlslValue => ({
  _tag: "GlslRecord",
  fields,
});
export const GlslArray = _curry(2, (name, size) => ({ _tag: "GlslArray", name, size })) as (
  name: string,
  size: number,
) => GlslValue;
export const GlslBad: GlslValue = { _tag: "GlslBad" };

const startState$ = (entry: string, typeNames: Map<string, string>): GlslState => ({
  entry: entry,
  errs: [] as GlslErr[],
  globals: glslWords,
  locals: _Set_fromArray([] as string[]),
  own: _Set_fromArray([] as string[]),
  typeNames: typeNames,
  structs: new Map<string, GlslStruct>(),
  structText: [] as string[],
  consts: [] as string[],
  functions: [] as string[],
  made: new Map<string, GlslValue>(),
  inWork: [] as string[],
  lines: [] as string[],
});
export const startState: _Curry<[entry: string, typeNames: Map<string, string>], GlslState> =
  _curry(2, startState$);
const cannotUse$ = (what: string, path: string, sp: SpanAt, st: GlslState): GlslState =>
  _Array_some((e: GlslErr) => e.path === path && e.start === sp.start && e.end === sp.end, st.errs)
    ? st
    : {
        ...st,
        errs: _Array_append(
          {
            path: path,
            message: `the shader '${st.entry}' cannot use ${what}`,
            start: sp.start,
            end: sp.end,
          },
          st.errs,
        ),
      };
/**
 * The state with an error. One place has at most one.
 */
export const cannotUse: _Curry<[what: string, path: string, sp: SpanAt, st: GlslState], GlslState> =
  _curry(4, cannotUse$);
const addLine$ = (text: string, st: GlslState): GlslState => ({
  ...st,
  lines: _Array_append(text, st.lines),
});
export const addLine: _Curry<[text: string, st: GlslState], GlslState> = _curry(2, addLine$);
/**
 * The state at the start of a block, and the state after it, with the lines that were
 * there before.
 */
export const openBlock: (st: GlslState) => GlslState = (st: GlslState) => ({
  ...st,
  lines: [] as string[],
});
const closeBlock$ = (before: GlslState, st: GlslState): GlslState => ({
  ...st,
  lines: before.lines,
});
export const closeBlock: _Curry<[before: GlslState, st: GlslState], GlslState> = _curry(
  2,
  closeBlock$,
);
export const indented: (lines: string[]) => string[] = (lines: string[]) =>
  map((line: string) => `  ${line}`, lines);
const newGlobal$ = (hint: string, st: GlslState): { name: string; st: GlslState } => {
  const name: string = freshName(hint, _Set_union(st.globals, st.locals));
  return { name: name, st: { ...st, globals: _Set_add(name, st.globals) } };
};
export const newGlobal: _Curry<[hint: string, st: GlslState], { name: string; st: GlslState }> =
  _curry(2, newGlobal$);
const newLocal$ = (hint: string, st: GlslState): { name: string; st: GlslState } => {
  const name: string = freshName(hint, _Set_union(st.globals, st.own));
  return {
    name: name,
    st: { ...st, own: _Set_add(name, st.own), locals: _Set_add(name, st.locals) },
  };
};
export const newLocal: _Curry<[hint: string, st: GlslState], { name: string; st: GlslState }> =
  _curry(2, newLocal$);
/**
 * The fields of a closed row, in its order, or `None` when it is open or has an
 * optional field.
 */
export const closedFields: (row: Row) => Option<{ label: string; ty: Ty }[]> = (row: Row) =>
  ((_v) =>
    _v._tag === "RowEmpty"
      ? (Some([] as { label: string; ty: Ty }[]) as Option<{ label: string; ty: Ty }[]>)
      : _v._tag === "RowExtend" && _v.optional === false
        ? (({ label, fieldType: ty, rest }) =>
            _Option_map(
              (fields: { label: string; ty: Ty }[]) => [{ label: label, ty: ty }, ...fields],
              closedFields(rest),
            ))(_v)
        : (None as Option<{ label: string; ty: Ty }[]>))(row);
const addStruct: <A>(
  key: string,
  name: string,
  fields: ({ type_: string; name: string; zero: string; label: string } & A)[],
  st: GlslState,
) => { name: string; zero: string; st: GlslState } = _curry(
  4,
  <A>(
    key: string,
    name: string,
    fields: ({ type_: string; name: string; zero: string; label: string } & A)[],
    st: GlslState,
  ) => {
    const made: { name: string; st: GlslState } = newGlobal$(name, st);
    const body: string = _Str_join(
      " ",
      map(
        (f: { type_: string; name: string; zero: string; label: string } & A) =>
          `${f.type_} ${f.name};`,
        fields,
      ),
    );
    const zeros: string = _Str_join(
      ", ",
      map((f: { zero: string; type_: string; name: string; label: string } & A) => f.zero, fields),
    );
    const struct: GlslStruct = {
      name: made.name,
      labels: map(
        (f: { label: string; type_: string; name: string; zero: string } & A) => f.label,
        fields,
      ),
      zero: `${made.name}(${zeros})`,
    };
    return {
      name: struct.name,
      zero: struct.zero,
      st: {
        ...made.st,
        structs: _Map_set(key, struct, made.st.structs),
        structText: _Array_append(`struct ${made.name} { ${body} };`, made.st.structText),
      },
    };
  },
);
const structType: <A>(
  key: string,
  name: string,
  fields: ({ type_: string; name: string; zero: string; label: string } & A)[],
  st: GlslState,
) => { name: string; zero: string; st: GlslState } = _curry(
  4,
  <A>(
    key: string,
    name: string,
    fields: ({ type_: string; name: string; zero: string; label: string } & A)[],
    st: GlslState,
  ) => {
    const $match = _Map_get(key, st.structs);
    switch ($match._tag) {
      case "Some": {
        const { value: found } = $match;
        return { name: found.name, zero: found.zero, st: st };
      }
      case "None": {
        return addStruct(key, name, fields, st);
      }
      default: {
        throw new Error("non-exhaustive match");
      }
    }
  },
);
const badType = (
  what: string,
  path: string,
  sp: SpanAt,
  st: GlslState,
): { name: string; zero: string; st: GlslState } => ({
  name: "float",
  zero: "0.0",
  st: cannotUse$(what, path, sp, st),
});
/**
 * Is `t` a struct in GLSL?
 */
export const isStruct: (t: Ty) => boolean = (t: Ty) => {
  const wide: Ty = widenLits(t);
  return _Option_isNone(vectorFields(wide)) && !_Array_contains(showType(wide), ["number", "bool"]);
};
const glslType$ = (
  t: Ty,
  path: string,
  sp: SpanAt,
  st: GlslState,
): { name: string; zero: string; st: GlslState } => {
  const wide: Ty = widenLits(t);
  const $match = vectorFields(wide);
  switch ($match._tag) {
    case "Some": {
      const { value: fields } = $match;
      const name: string = `vec${show(_Str_length(fields))}`;
      return { name: name, zero: `${name}(0.0)`, st: st };
    }
    case "None": {
      return ((_v) =>
        _v._tag === "TyCon" && _v.name === "number"
          ? { name: "float", zero: "0.0", st: st }
          : _v._tag === "TyCon" && _v.name === "bool"
            ? { name: "bool", zero: "false", st: st }
            : _v._tag === "TyCon" && _v.name === "Option" && _v.args.length === 1
              ? (({ args: [item] }) =>
                  ((value: { name: string; zero: string; st: GlslState }) =>
                    structType(
                      `Option ${value.name}`,
                      `Option_${value.name}`,
                      [
                        { label: "some", name: "some", type_: "bool", zero: "false" },
                        { label: "value", name: "value", type_: value.name, zero: value.zero },
                      ],
                      value.st,
                    ))(glslType$(item, path, sp, st)))(_v as Extract<Ty, { _tag: "TyCon" }>)
              : _v._tag === "TyRecord"
                ? (({ row }) => recordType(wide, row, path, sp, st))(_v)
                : _v._tag === "TyCon" && (({ name }) => _Str_startsWith("[;", name))(_v)
                  ? (({ name }) =>
                      badType(
                        "an array in a record of the uniforms: make it a uniform",
                        path,
                        sp,
                        st,
                      ))(_v)
                  : _v._tag === "TyVar"
                    ? badType("a value of an unknown type: write its type", path, sp, st)
                    : _v._tag === "TyFn"
                      ? badType("a function that is known only when the program runs", path, sp, st)
                      : badType(`a value of the type ${showType(wide)}`, path, sp, st))(wide);
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
/**
 * The GLSL type of `t`, and its text with only zeros. A new struct goes into the state.
 */
export const glslType: _Curry<
  [t: Ty, path: string, sp: SpanAt, st: GlslState],
  { name: string; zero: string; st: GlslState }
> = _curry(4, glslType$);
const recordType = (
  t: Ty,
  row: Row,
  path: string,
  sp: SpanAt,
  st: GlslState,
): { name: string; zero: string; st: GlslState } =>
  ((_v) =>
    _v._tag === "None"
      ? badType(
          "an open record or an optional field: write a record type with all its fields",
          path,
          sp,
          st,
        )
      : _v._tag === "Some" && _v.value.length === 0
        ? badType("a record with no fields", path, sp, st)
        : _v._tag === "Some"
          ? (({ value: fields }) =>
              ((key: string) => {
                const $match = _Map_get(key, st.structs);
                switch ($match._tag) {
                  case "Some": {
                    const { value: found } = $match;
                    return { name: found.name, zero: found.zero, st: st };
                  }
                  case "None": {
                    const all: {
                      st: GlslState;
                      fields: { label: string; name: string; type_: string; zero: string }[];
                    } = fields.reduce(
                      (
                        acc: {
                          st: GlslState;
                          fields: { label: string; name: string; type_: string; zero: string }[];
                        },
                        f: { ty: Ty; label: string },
                      ) => {
                        const type_: { name: string; zero: string; st: GlslState } = glslType$(
                          f.ty,
                          path,
                          sp,
                          acc.st,
                        );
                        return {
                          fields: _push(acc.fields, {
                            label: f.label,
                            name: fieldName(f.label),
                            type_: type_.name,
                            zero: type_.zero,
                          }),
                          st: type_.st,
                        };
                      },
                      {
                        fields: [] as {
                          label: string;
                          name: string;
                          type_: string;
                          zero: string;
                        }[],
                        st: st,
                      },
                    );
                    return structType(
                      key,
                      _Map_getOr("Record", key, st.typeNames),
                      all.fields,
                      all.st,
                    );
                  }
                  default: {
                    throw new Error("non-exhaustive match");
                  }
                }
              })(showType(canon(t))))(_v)
          : (() => {
              throw new Error("non-exhaustive match");
            })())(closedFields(row));
const structLabels$ = (t: Ty, st: GlslState): string[] => {
  const $match = _Map_get(showType(canon(widenLits(t))), st.structs);
  switch ($match._tag) {
    case "Some": {
      const { value: found } = $match;
      return found.labels;
    }
    case "None": {
      return [] as string[];
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
/**
 * The labels of the struct of the record type `t`, in the order of its constructor.
 */
export const structLabels: _Curry<[t: Ty, st: GlslState], string[]> = _curry(2, structLabels$);
/**
 * The names in the uniforms or the varyings that the host cannot give to the shader. The
 * field of a struct can have another spelling than its label, which the host does not know.
 */
export const badHostNames: <A>(fields: ({ label: string; ty: Ty } & A)[]) => string[] = <A>(
  fields: ({ label: string; ty: Ty } & A)[],
) =>
  _Array_flatMap(
    (f: { label: string; ty: Ty } & A) => (isGlslName(f.label) ? badLabels(f.ty) : [f.label]),
    fields,
  );
const badLabels: (t: Ty) => string[] = (t: Ty) => {
  const $match = t;
  switch ($match._tag) {
    case "TyCon": {
      const { args: items } = $match;
      return _Array_flatMap(badLabels, items);
    }
    case "TyRecord": {
      const { row } = $match;
      return _Array_flatMap(
        (f: { label: string; ty: Ty }) =>
          fieldName(f.label) === f.label ? badLabels(f.ty) : [f.label],
        _Option_unwrapOr([] as { label: string; ty: Ty }[], closedFields(row)),
      );
    }
    default: {
      return [] as string[];
    }
  }
};

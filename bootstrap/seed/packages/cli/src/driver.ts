import type { LocTok } from "../../compiler/src/lexer/lexer";
import type { HookErr } from "../../compiler/src/extensions/plugin";
import type { MErr } from "../../compiler/src/module/load";

export type Diag = { message: string; start: number; end: number };

import type { Option, Result, _Curry } from "@mochi-lang/compiler/runtime";

import {
  Err,
  None,
  Ok,
  _Array_get,
  _Option_match,
  _Result_flatMap,
  _Result_map,
  _Result_mapErr,
  _Result_match,
  _Str_endsWith,
  _Str_join,
  _Str_length,
  _Str_slice,
  _Str_split,
  _Str_startsWith,
  _curry,
  _done,
  _recur,
  map,
} from "@mochi-lang/compiler/runtime";

import { compile, compileTs } from "../../compiler/src/compile/compile";
import { formatProgram } from "../../compiler/src/format/format";
import { lex } from "../../compiler/src/lexer/lexer";
import { parseRecovering } from "../../compiler/src/parser/parser";
import { emitDtsText } from "../../compiler/src/dts/dts";
import { buildModules, buildModulesTs } from "../../compiler/src/module/module";

import { readFile } from "../../compiler/src/module/host.mjs";
import { writeFile as $writeFile } from "../../compiler/src/module/host.mjs";
const writeFile: _Curry<[a: string, b: string], Result<string, string>> = _curry(2, $writeFile);
import { argv } from "../../compiler/src/module/host.mjs";
import { isCliEntry } from "../../compiler/src/module/host.mjs";
import { print } from "../../compiler/src/module/host.mjs";
import { emit } from "../../compiler/src/module/host.mjs";
import { die } from "../../compiler/src/module/host.mjs";
import { formatError as $formatError } from "../../compiler/src/module/host.mjs";
const formatError: _Curry<
  [a: string, b: string, c: { message: string; start: number; end: number }],
  string
> = _curry(3, $formatError);
const formatErrors: <A>(
  path: string,
  src: string,
  errors: ({ end: number; start: number; message: string } & A)[],
) => string = _curry(
  3,
  <A>(path: string, src: string, errors: ({ end: number; start: number; message: string } & A)[]) =>
    _Str_join(
      "\n",
      map(
        (e: { end: number; start: number; message: string } & A) =>
          formatError(path, src, { message: e.message, start: e.start, end: e.end }),
        errors,
      ),
    ),
);
const formatModuleError: (e: HookErr) => string = (e: HookErr) => {
  if (_Str_startsWith("module '", e.message)) {
    const $match = _Str_split("': ", e.message);
    if ($match.length === 0) {
      return e.message;
    }
    if ($match.length >= 1) {
      const [head, ...rest] = $match;
      const path: string = _Str_slice(8, _Str_length(head), head);
      const $match$ = readFile(path);
      switch ($match$._tag) {
        case "Err": {
          return e.message;
        }
        case "Ok": {
          const { value: src } = $match$;
          return formatError(path, src, {
            message: _Str_join("': ", rest),
            start: e.start,
            end: e.end,
          });
        }
        default: {
          throw new Error("non-exhaustive match");
        }
      }
    }
    throw new Error("non-exhaustive match");
  } else {
    return e.message;
  }
};
const formatModuleErrors: <A>(
  errors: ({ end: number; start: number; message: string } & A)[],
) => string = <A>(errors: ({ end: number; start: number; message: string } & A)[]) =>
  _Str_join(
    "\n",
    map(
      (e: { end: number; start: number; message: string } & A) =>
        formatModuleError({ message: e.message, start: e.start, end: e.end }),
      errors,
    ),
  );
export const outPath: (path: string) => string = (path: string) =>
  `${_Str_slice(0, _Str_length(path) - 6, path)}.js`;
const tsOutPath: (path: string) => string = (path: string) =>
  `${_Str_slice(0, _Str_length(path) - 6, path)}.ts`;
const dtsOutPath: (path: string) => string = (path: string) =>
  `${_Str_slice(0, _Str_length(path) - 6, path)}.d.mochi.ts`;
export const formatSrc: (src: string) => Result<string, HookErr> = (src: string) =>
  _Result_flatMap(
    (toks: LocTok[]) =>
      Ok(formatProgram(parseRecovering(toks, None).stmts, src)) as Result<string, HookErr>,
    lex(src),
  );
const fmtText: (path: string) => Result<string, string> = (path: string) =>
  _Result_flatMap(
    (src: string) => _Result_mapErr((e: HookErr) => formatError(path, src, e), formatSrc(src)),
    readFile(path),
  );
const fmtOne = (path: string, write: boolean): Result<string, string> =>
  _Result_flatMap(
    (out: string) =>
      write
        ? _Result_map((p: string) => print(`wrote ${p}`), writeFile(path, out))
        : (Ok(emit(out)) as Result<string, string>),
    fmtText(path),
  );
export const buildOne: (path: string) => Result<string, string> = (path: string) =>
  _Result_flatMap(
    (src: string) =>
      _Result_flatMap(
        (js: string) => writeFile(outPath(path), js),
        _Result_mapErr((es: MErr[]) => formatErrors(path, src, es), compile(src)),
      ),
    readFile(path),
  );
const buildOneTs = (path: string, runtimeImport: string): Result<string, string> =>
  _Result_flatMap(
    (src: string) =>
      _Result_flatMap(
        (ts: string) => writeFile(tsOutPath(path), ts),
        _Result_mapErr((es: MErr[]) => formatErrors(path, src, es), compileTs(src, runtimeImport)),
      ),
    readFile(path),
  );
const buildOneDts = (path: string, runtimeImport: string): Result<string, string> =>
  _Result_flatMap(
    (src: string) =>
      _Result_flatMap(
        (dts: string) => writeFile(dtsOutPath(path), dts),
        _Result_mapErr(
          (es: MErr[]) => formatErrors(path, src, es),
          emitDtsText(src, runtimeImport),
        ),
      ),
    readFile(path),
  );
export const writeAll: <A>(outs: ({ path: string; js: string } & A)[]) => Result<string, string> = <
  A,
>(
  outs: ({ path: string; js: string } & A)[],
) => {
  let remaining = outs;
  while (true) {
    const _step = ((_v) =>
      _v.length === 0
        ? _done(Ok("") as Result<string, string>)
        : _v.length >= 1
          ? (([o, ...rest]) =>
              _Result_match(
                writeFile(outPath(o.path), o.js),
                (e) => _done(Err(e) as Result<string, string>),
                (w) => {
                  const _printed = print(`  wrote ${w}`);
                  return _recur(rest);
                },
              ))(_v)
          : (() => {
              throw new Error("non-exhaustive match");
            })())(remaining);
    if (_step._tag === "recur") {
      remaining = _step.args[0];
      continue;
    }
    return _step.value;
  }
};
const tsWritePath = (path: string, body: string): string =>
  _Str_endsWith(".mochi", path)
    ? _Str_startsWith("/** @jsx h */", body)
      ? `${_Str_slice(0, _Str_length(path) - 6, path)}.tsx`
      : tsOutPath(path)
    : path;
const writeAllTs: <A>(outs: ({ path: string; js: string } & A)[]) => Result<string, string> = <A>(
  outs: ({ path: string; js: string } & A)[],
) => {
  let remaining = outs;
  while (true) {
    const _step = ((_v) =>
      _v.length === 0
        ? _done(Ok("") as Result<string, string>)
        : _v.length >= 1
          ? (([o, ...rest]) =>
              _Result_match(
                writeFile(tsWritePath(o.path, o.js), o.js),
                (e) => _done(Err(e) as Result<string, string>),
                (w) => {
                  const _printed = print(`  wrote ${w}`);
                  return _recur(rest);
                },
              ))(_v)
          : (() => {
              throw new Error("non-exhaustive match");
            })())(remaining);
    if (_step._tag === "recur") {
      remaining = _step.args[0];
      continue;
    }
    return _step.value;
  }
};
const buildMultiTs = (entry: string, runtimeImport: string): Result<string, string> =>
  _Result_flatMap(
    writeAllTs,
    _Result_mapErr(formatModuleErrors, buildModulesTs(entry, runtimeImport)),
  );
export const buildMulti: (entry: string) => Result<string, string> = (entry: string) =>
  _Result_flatMap(writeAll, _Result_mapErr(formatModuleErrors, buildModules(entry)));
/**
 * Invoke only when Bun executes cli.js / cli.ts directly. Importing it from a
 * colocated unit spec must expose the helpers above without exiting the test process.
 * `_`-prefixed because the name exists to hold an effect, not to be read — mochi
 * has no top-level expression statement (ADR 0094).
 */
const _runEntry = isCliEntry(undefined)
  ? ((_v) =>
      typeof _v === "object" && _v._tag === "None"
        ? die(
            "usage: mochic <file.mochi>  |  mochic fmt [--write] <file.mochi>  |  mochic ts <file.mochi>  |  mochic dts <file.mochi>  |  mochic build [--emit=ts] <entry.mochi>",
          )
        : typeof _v === "object" && _v._tag === "Some" && _v.value === "fmt"
          ? ((write: boolean) => {
              const $match = _Array_get(write ? 2 : 1, argv);
              switch ($match._tag) {
                case "None": {
                  return die("usage: mochic fmt [--write] <file.mochi>");
                }
                case "Some": {
                  const { value: path } = $match;
                  const $match$ = fmtOne(path, write);
                  switch ($match$._tag) {
                    case "Ok": {
                      return "";
                    }
                    case "Err": {
                      const { error: msg } = $match$;
                      return die(msg);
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
            })(
              ((_v) =>
                typeof _v === "object" && _v._tag === "Some" && _v.value === "--write"
                  ? true
                  : false)(_Array_get(1, argv)),
            )
          : typeof _v === "object" && _v._tag === "Some" && _v.value === "ts"
            ? _Option_match(
                _Array_get(1, argv),
                () => die("usage: mochic ts <file.mochi>"),
                (path) => {
                  const $match = buildOneTs(path, "@mochi-lang/runtime");
                  switch ($match._tag) {
                    case "Ok": {
                      const { value: out } = $match;
                      return print(`wrote ${out}`);
                    }
                    case "Err": {
                      const { error: msg } = $match;
                      return die(msg);
                    }
                    default: {
                      throw new Error("non-exhaustive match");
                    }
                  }
                },
              )
            : typeof _v === "object" && _v._tag === "Some" && _v.value === "dts"
              ? _Option_match(
                  _Array_get(1, argv),
                  () => die("usage: mochic dts <file.mochi>"),
                  (path) => {
                    const $match = buildOneDts(path, "@mochi-lang/runtime");
                    switch ($match._tag) {
                      case "Ok": {
                        const { value: out } = $match;
                        return print(`wrote ${out}`);
                      }
                      case "Err": {
                        const { error: msg } = $match;
                        return die(msg);
                      }
                      default: {
                        throw new Error("non-exhaustive match");
                      }
                    }
                  },
                )
              : typeof _v === "object" && _v._tag === "Some" && _v.value === "build"
                ? ((_v) =>
                    typeof _v === "object" && _v._tag === "None"
                      ? die("usage: mochic build [--emit=ts] <entry.mochi>")
                      : typeof _v === "object" && _v._tag === "Some" && _v.value === "--emit=ts"
                        ? _Option_match(
                            _Array_get(2, argv),
                            () => die("usage: mochic build --emit=ts <entry.mochi>"),
                            (entry) => {
                              const $match = buildMultiTs(entry, "@mochi-lang/runtime");
                              switch ($match._tag) {
                                case "Ok": {
                                  return print("build ok");
                                }
                                case "Err": {
                                  const { error: msg } = $match;
                                  return die(msg);
                                }
                                default: {
                                  throw new Error("non-exhaustive match");
                                }
                              }
                            },
                          )
                        : typeof _v === "object" && _v._tag === "Some"
                          ? (({ value: entry }) =>
                              _Result_match(
                                buildMulti(entry),
                                (msg) => die(msg),
                                () => print("build ok"),
                              ))(_v)
                          : (() => {
                              throw new Error("non-exhaustive match");
                            })())(_Array_get(1, argv))
                : typeof _v === "object" && _v._tag === "Some"
                  ? (({ value: path }) =>
                      _Result_match(
                        buildOne(path),
                        (msg) => die(msg),
                        (out) => print(`wrote ${out}`),
                      ))(_v)
                  : (() => {
                      throw new Error("non-exhaustive match");
                    })())(_Array_get(0, argv))
  : "";

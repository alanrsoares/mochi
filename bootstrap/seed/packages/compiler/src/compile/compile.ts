import type { Stmt } from "../ast/ast";
import type { BinderSym, SpanAt, Ty, TypeAt } from "../infer/types";
import type { AliasInfo, Scheme } from "../infer/schemes";
import type { HostPlugin, IErr, Suggestion } from "../infer/infer";
import type { Origins, SymIndex, SymPrelude } from "../check/symbols";
import type { MonoLib } from "../wasm/mono";

/**
 * Caller-supplied knobs: `open` selects open-world inference (host globals
 * resolve to fresh vars), `runtime` inlines the prelude helpers a program
 * uses, `docs` keeps `///` comments in the emitted text, and `moduleExt` is
 * the suffix rewritten onto relative import paths — `.js` for the CLI,
 * `.mochi` for Vite, so sibling modules re-enter its plugin. Ports the
 * non-plugin `CompileOptions` from `src/compile/compile.ts`.
 * `strictEntry` only reaches the module-graph drivers (`module.mochi`); a
 * single file is always its own entry, so honouring the directive here would
 * make the flag mean "ignore the directive", which no caller wants.
 * `plugins` is the host's plugin list (ADR 0109): None = builtins (JSX on),
 * Some([]) = hard opt-out, Some(ps) = builtins then `ps`.
 */
export type Opts = {
  open: boolean;
  runtime: boolean;
  docs: boolean;
  moduleExt: string;
  strictEntry: boolean;
  plugins: Option<HostPlugin[]>;
  dtsTypeNames: Map<string, string>;
};
export type StageErr = { message: string; start: number; end: number };
export type Stamped = {
  kind: string;
  message: string;
  start: number;
  end: number;
  help: Option<string>;
  suggestions: Suggestion[];
};

import type { Option, Result, _Curry } from "@mochi/compiler/runtime";

import {
  Err,
  None,
  Ok,
  Some,
  _Array_contains,
  _Array_get,
  _Map_get,
  _Map_keys,
  _Option_flatMap,
  _Option_map,
  _Option_match,
  _Option_unwrapOr,
  _Result_flatMap,
  _Result_map,
  _Result_mapErr,
  _Result_match,
  _Str_join,
  _Str_length,
  _curry,
  _keyOf,
  _tuple,
  eq,
  filter,
  map,
  reduce,
} from "@mochi/compiler/runtime";

import { lex } from "../lexer/lexer";
import { scanPrologue } from "../lexer/str-scan";
import { stmtSpan } from "../ast/ast";
import { parseRecovering } from "../parser/parser";
import { checkAll } from "../check/check";
import { inferProgramTypesWith } from "../infer/infer";
import { typedJsGenOpts } from "../codegen/gen-opts";
import { callerOpCollisions, codegenWith } from "../codegen/codegen";
import * as Infer from "../infer/infer";
import { emitTsModuleWith, flatHostType } from "../codegen/typescript";
import { bindingHooksFor } from "../extensions/extensions";
import { showType } from "../infer/types";
import { widenLits } from "../infer/schemes";
import * as Schemes from "../infer/schemes";
import { indexWith } from "../check/symbols";
import { emitWasm } from "../wasm/emit";
import { runtimeSrc } from "../wasm/runtime";
import { arraysSrc } from "../wasm/arrays";
import { stringsSrc } from "../wasm/strings";
import {
  builtins,
  namespaces,
  namespaceRuntime,
  preludeJsDefs,
  runtimeDeps,
} from "../prelude/prelude.gen";
const runtimeAnnotation$ = (name: string, arity: number): Option<string> => {
  const ty: Option<Ty> = _Option_match(
    _Map_get(name, builtins),
    () =>
      reduce(
        _curry(2, (found: Option<Ty>, ns: string) => {
          const members: Map<string, string> = _Option_unwrapOr(
            new Map<string, string>(),
            _Map_get(ns, namespaceRuntime),
          );
          return reduce(
            _curry(2, (acc: Option<Ty>, key: string) =>
              eq(_Map_get(key, members), Some(name) as Option<string>)
                ? _Option_flatMap(_Map_get(key), _Map_get(ns, namespaces))
                : acc,
            ),
            found,
            _Map_keys(members),
          );
        }),
        None as Option<Ty>,
        _Map_keys(namespaceRuntime),
      ),
    (t) => Some(t) as Option<Ty>,
  );
  return _Option_map((t: Ty) => flatHostType(t, arity), ty);
};
/**
 * Runtime annotation from the same prelude signatures and printer as host FFI.
 */
export const runtimeAnnotation: _Curry<[name: string, arity: number], Option<string>> = _curry(
  2,
  runtimeAnnotation$,
);

/**
 * The default every arity-preserving entrypoint below passes: strict
 * inference, docstrings retained.
 */
export const defaultOpts: Opts = {
  open: false,
  runtime: true,
  docs: true,
  moduleExt: ".js",
  strictEntry: false,
  plugins: None as Option<HostPlugin[]>,
  dtsTypeNames: new Map<string, string>(),
};
const directivesOf$ = (src: string, stmts: Stmt[]): string[] =>
  scanPrologue(
    src,
    _Option_match(
      _Array_get(0, stmts),
      () => _Str_length(src),
      (s) => stmtSpan(s).start,
    ),
  ).directives;
/**
 * The directive prologue the parser dropped (ADR 0160), as raw source text.
 * The first statement bounds the scan, so this agrees with the parser.
 */
export const directivesOf: _Curry<[src: string, stmts: Stmt[]], string[]> = _curry(
  2,
  directivesOf$,
);
const openDirective$ = (src: string, stmts: Stmt[]): boolean =>
  _Array_contains('"use open"', directivesOf$(src, stmts));
/**
 * The `"use open"` file-local directive (ADR 0072). A file that
 * intentionally reaches for host globals opts itself in, so a graph can mix
 * strict modules with one adapter without an all-or-nothing caller flag. It
 * may sit anywhere in the parsed directive prologue (ADR 0160), never past it.
 */
export const openDirective: _Curry<[src: string, stmts: Stmt[]], boolean> = _curry(
  2,
  openDirective$,
);
const openMode$ = (src: string, stmts: Stmt[], requested: boolean): boolean =>
  requested || openDirective$(src, stmts);
/**
 * The directive wins over the caller's default; it never turns open off.
 */
export const openMode: _Curry<[src: string, stmts: Stmt[], requested: boolean], boolean> = _curry(
  3,
  openMode$,
);
const withDirectives$ = (out: string, src: string, stmts: Stmt[]): string =>
  ((_v) =>
    _v.length === 0
      ? out
      : ((ds) => `${_Str_join(
          "\n",
          map((d: string) => `${d};`, ds),
        )}
${out}`)(_v))(filter((d: string) => d !== '"use open"', directivesOf$(src, stmts)));
/**
 * Emitted JS/TS with the host directives (`"use client"`, …) put first, where
 * a bundler looks for them. `"use open"` is Mochi-only, so it never emits.
 */
export const withDirectives: _Curry<[out: string, src: string, stmts: Stmt[]], string> = _curry(
  3,
  withDirectives$,
);
const noSuggestions: Suggestion[] = [] as Suggestion[];

const stampStage$ = (kind: string, e: StageErr): Stamped => ({
  kind: kind,
  message: e.message,
  start: e.start,
  end: e.end,
  help: None as Option<string>,
  suggestions: noSuggestions,
});
const stampStage: _Curry<[kind: string, e: StageErr], Stamped> = _curry(2, stampStage$);
const stampType: <F>(
  e: {
    suggestions: { end: number; replaceWith: string; start: number; title: string }[];
    help: Option<string>;
    end: number;
    start: number;
    message: string;
  } & F,
) => Stamped = <F>(
  e: {
    suggestions: { end: number; replaceWith: string; start: number; title: string }[];
    help: Option<string>;
    end: number;
    start: number;
    message: string;
  } & F,
) => ({
  kind: "type",
  message: e.message,
  start: e.start,
  end: e.end,
  help: e.help,
  suggestions: e.suggestions,
});
const frontend = (src: string, plugins: Option<HostPlugin[]>): Result<Stmt[], Stamped[]> =>
  _Result_match(
    lex(src),
    (e) => Err([stampStage$("lex", e)]) as Result<Stmt[], Stamped[]>,
    (tokens) => {
      const parsed: { stmts: Stmt[]; diagnostics: StageErr[] } = parseRecovering(tokens, plugins);
      return ((_v) =>
        _v.length === 0
          ? _Result_mapErr(
              (es: StageErr[]) => map((e: StageErr) => stampStage$("check", e), es),
              checkAll(parsed.stmts),
            )
          : ((ds) =>
              Err(map((e: StageErr) => stampStage$("parse", e), ds)) as Result<Stmt[], Stamped[]>)(
              _v,
            ))(parsed.diagnostics);
    },
  );
const typedProgramWith$ = (
  src: string,
  opts: Opts,
): Result<
  [
    Stmt[],
    {
      stmts: Stmt[];
      env: Map<string, Scheme>;
      types: TypeAt[];
      aliases: Map<string, AliasInfo>;
      letParams: TypeAt[];
      variants: Map<string, { arms: { params: Ty[]; fields: Ty[] }[] }>;
    },
  ],
  Stamped[]
> =>
  _Result_flatMap(
    (stmts) =>
      _Result_mapErr(
        (es: IErr[]) => map(stampType, es),
        _Result_map(
          (r: {
            stmts: Stmt[];
            env: Map<string, Scheme>;
            types: TypeAt[];
            aliases: Map<string, AliasInfo>;
            letParams: TypeAt[];
            variants: Map<string, { arms: { params: Ty[]; fields: Ty[] }[] }>;
          }) => _tuple(r.stmts, r),
          inferProgramTypesWith(
            stmts,
            builtins,
            namespaces,
            openMode$(src, stmts, opts.open),
            opts.plugins,
          ),
        ),
      ),
    frontend(src, opts.plugins),
  );
/**
 * typedProgram : string -> Result (stmts, InferResult) Err — the AST *and* its
 * inference, for passes that print declarations (`dts.mochi`) rather than
 * answering span queries. `inferTypes` deliberately drops the AST.
 */
export const typedProgramWith: _Curry<
  [src: string, opts: Opts],
  Result<
    [
      Stmt[],
      {
        stmts: Stmt[];
        env: Map<string, Scheme>;
        types: TypeAt[];
        aliases: Map<string, AliasInfo>;
        letParams: TypeAt[];
        variants: Map<string, { arms: { params: Ty[]; fields: Ty[] }[] }>;
      },
    ],
    Stamped[]
  >
> = _curry(2, typedProgramWith$);
export const typedProgram: (src: string) => Result<
  [
    Stmt[],
    {
      stmts: Stmt[];
      env: Map<string, Scheme>;
      types: TypeAt[];
      aliases: Map<string, AliasInfo>;
      letParams: TypeAt[];
      variants: Map<string, { arms: { params: Ty[]; fields: Ty[] }[] }>;
    },
  ],
  Stamped[]
> = (src: string) => typedProgramWith$(src, defaultOpts);
const typedQuery = (
  src: string,
  stmts: Stmt[],
  opts: Opts,
): Result<
  {
    env: Map<string, Scheme>;
    types: { span: SpanAt; ty: Ty; display: string; sym: Option<BinderSym> }[];
    aliases: Map<string, AliasInfo>;
    letParams: TypeAt[];
  },
  Stamped[]
> =>
  _Result_mapErr(
    (es: IErr[]) => map(stampType, es),
    _Result_map(
      (r: {
        letParams: TypeAt[];
        aliases: Map<string, AliasInfo>;
        types: TypeAt[];
        env: Map<string, Scheme>;
        stmts: Stmt[];
        variants: Map<string, { arms: { params: Ty[]; fields: Ty[] }[] }>;
      }) => ({
        env: r.env,
        types: map(
          (hit: TypeAt) => ({
            span: hit.span,
            ty: hit.ty,
            display: showType(widenLits(hit.ty)),
            sym: hit.sym,
          }),
          r.types,
        ),
        aliases: r.aliases,
        letParams: r.letParams,
      }),
      inferProgramTypesWith(
        stmts,
        builtins,
        namespaces,
        openMode$(src, stmts, opts.open),
        opts.plugins,
      ),
    ),
  );
const inferTypesWith$ = (
  src: string,
  opts: Opts,
): Result<
  {
    env: Map<string, Scheme>;
    types: { span: SpanAt; ty: Ty; display: string; sym: Option<BinderSym> }[];
    aliases: Map<string, AliasInfo>;
    letParams: TypeAt[];
  },
  Stamped[]
> => _Result_flatMap((stmts) => typedQuery(src, stmts, opts), frontend(src, opts.plugins));
/**
 * inferTypes : string -> Result InferResult Err — strict typed-query seam
 * for host DX. Keeps the recorded span -> type table instead of discarding it.
 */
export const inferTypesWith: _Curry<
  [src: string, opts: Opts],
  Result<
    {
      env: Map<string, Scheme>;
      types: { span: SpanAt; ty: Ty; display: string; sym: Option<BinderSym> }[];
      aliases: Map<string, AliasInfo>;
      letParams: TypeAt[];
    },
    Stamped[]
  >
> = _curry(2, inferTypesWith$);
const inferTypesRecoveringWith$ = (
  src: string,
  opts: Opts,
): Result<
  {
    env: Map<string, Scheme>;
    types: { span: SpanAt; ty: Ty; display: string; sym: Option<BinderSym> }[];
    aliases: Map<string, AliasInfo>;
    letParams: TypeAt[];
  },
  Stamped[]
> =>
  _Result_match(
    lex(src),
    (e) =>
      Err([stampStage$("lex", e)]) as Result<
        {
          env: Map<string, Scheme>;
          types: { span: SpanAt; ty: Ty; display: string; sym: Option<BinderSym> }[];
          aliases: Map<string, AliasInfo>;
          letParams: TypeAt[];
        },
        Stamped[]
      >,
    (tokens) => {
      const parsed: { stmts: Stmt[]; diagnostics: StageErr[] } = parseRecovering(
        tokens,
        opts.plugins,
      );
      return _Result_flatMap(
        (stmts: Stmt[]) => typedQuery(src, stmts, opts),
        _Result_mapErr(
          (es: StageErr[]) => map((e: StageErr) => stampStage$("check", e), es),
          checkAll(parsed.stmts),
        ),
      );
    },
  );
/**
 * The typed query over the statements a recovering parse keeps, its parse
 * diagnostics dropped (ADR 0120). Completion is most wanted mid-edit, when a
 * hole elsewhere in the buffer would fail `inferTypesWith`. Mirrors
 * src/compile.ts's `toTypedProgramRecovering`.
 */
export const inferTypesRecoveringWith: _Curry<
  [src: string, opts: Opts],
  Result<
    {
      env: Map<string, Scheme>;
      types: { span: SpanAt; ty: Ty; display: string; sym: Option<BinderSym> }[];
      aliases: Map<string, AliasInfo>;
      letParams: TypeAt[];
    },
    Stamped[]
  >
> = _curry(2, inferTypesRecoveringWith$);
export const inferTypes: (src: string) => Result<
  {
    env: Map<string, Scheme>;
    types: { span: SpanAt; ty: Ty; display: string; sym: Option<BinderSym> }[];
    aliases: Map<string, AliasInfo>;
    letParams: TypeAt[];
  },
  Stamped[]
> = (src: string) => inferTypesWith$(src, defaultOpts);
const nominalTypeName$ = (ty: Ty, aliases: Map<string, AliasInfo>): Option<string> =>
  Schemes.nominalTypeName(ty, aliases);
/**
 * The declared type a recorded type names, for go-to-type (ADR 0119).
 */
export const nominalTypeName: _Curry<
  [ty: Ty, aliases: Map<string, AliasInfo>],
  Option<string>
> = _curry(2, nominalTypeName$);
const symbolIndexSync$ = (
  path: string,
  origins: Origins,
  prelude: SymPrelude,
  stmts: Stmt[],
): SymIndex => indexWith(path, origins, prelude, stmts);
/**
 * The symbol index (ADR 0118) in the synchronous bundle, which the browser
 * loads too: hover resolves a builtin reference to its prelude docstring
 * through it (#103). module.mochi's `symbolIndex` is the same query.
 */
export const symbolIndexSync: _Curry<
  [path: string, origins: Origins, prelude: SymPrelude, stmts: Stmt[]],
  SymIndex
> = _curry(4, symbolIndexSync$);
/**
 * The JS a checked program emits under `opts`, from its inferred span
 * `types`. Shared with `dts.mochi`'s `compileTargetsWith`, which prints
 * every target from one inference.
 */
export const emitJsWith: <A, B, C, D>(
  stmts: Stmt[],
  types: ({ ty: Ty; span: { start: A; end: B } & C } & D)[],
  opts: Opts,
) => string = _curry(
  3,
  <A, B, C, D>(
    stmts: Stmt[],
    types: ({ ty: Ty; span: { start: A; end: B } & C } & D)[],
    opts: Opts,
  ) =>
    codegenWith(
      stmts,
      new Map<string, string[]>(),
      opts.runtime,
      namespaceRuntime,
      preludeJsDefs,
      runtimeDeps,
      { ...typedJsGenOpts(types), docs: opts.docs, moduleExt: opts.moduleExt },
    ),
);
/**
 * The JS backend's gate before emission: with `runtime: false`, a top-level
 * binding that hides a helper an operator calls is an error (ADR 0161).
 */
export const callerOpErrors: <A, B, C, D>(
  stmts: Stmt[],
  types: ({ ty: Ty; span: { start: A; end: B } & C } & D)[],
  opts: Opts,
) => Stamped[] = _curry(
  3,
  <A, B, C, D>(
    stmts: Stmt[],
    types: ({ ty: Ty; span: { start: A; end: B } & C } & D)[],
    opts: Opts,
  ) =>
    opts.runtime
      ? ([] as Stamped[])
      : map(
          (e: StageErr) => stampStage$("type", e),
          callerOpCollisions(stmts, namespaceRuntime, preludeJsDefs, types),
        ),
);
const compileWith$ = (src: string, opts: Opts): Result<string, Stamped[]> =>
  _Result_flatMap(
    ([prog, r]) =>
      ((_v) =>
        _v.length === 0
          ? (Ok(withDirectives$(emitJsWith(prog, r.types, opts), src, prog)) as Result<
              string,
              Stamped[]
            >)
          : ((es) => Err(es) as Result<string, Stamped[]>)(_v))(
        callerOpErrors(prog, r.types, opts),
      ),
    typedProgramWith$(src, opts),
  );
/**
 * compileWith : string -> Opts -> Result string Err
 */
export const compileWith: _Curry<[src: string, opts: Opts], Result<string, Stamped[]>> = _curry(
  2,
  compileWith$,
);
/**
 * compile : string -> Result string Err
 */
export const compile: (src: string) => Result<string, Stamped[]> = (src: string) =>
  compileWith$(src, defaultOpts);
const noImportedKeys: Map<string, string[]> = new Map<string, string[]>();
/**
 * The typed TypeScript a single file emits from its inference result `r`.
 * Shared with `dts.mochi`'s `compileTargetsWith`.
 */
export const emitTsWith: <A, B, C, D, E, F, G, H, I, J>(
  stmts: Stmt[],
  r: {
    env: Map<string, { ty: Ty; vars: number[]; rvars: number[] } & E>;
    types: ({ span: { start: A; end: B } & F; ty: Ty } & G)[];
    letParams: ({ span: { start: C; end: D } & H; ty: Ty } & I)[];
    aliases: Map<string, AliasInfo>;
  } & J,
  runtimeImport: string,
  opts: Opts,
) => string = _curry(
  4,
  <A, B, C, D, E, F, G, H, I, J>(
    stmts: Stmt[],
    r: {
      env: Map<string, { ty: Ty; vars: number[]; rvars: number[] } & E>;
      types: ({ span: { start: A; end: B } & F; ty: Ty } & G)[];
      letParams: ({ span: { start: C; end: D } & H; ty: Ty } & I)[];
      aliases: Map<string, AliasInfo>;
    } & J,
    runtimeImport: string,
    opts: Opts,
  ) =>
    emitTsModuleWith(
      stmts,
      r.env,
      r.types,
      r.letParams,
      r.aliases,
      noImportedKeys,
      [] as string[],
      namespaceRuntime,
      preludeJsDefs,
      runtimeDeps,
      runtimeImport,
      opts.docs,
      bindingHooksFor(opts.plugins),
    ),
);
const compileTsWith$ = (
  src: string,
  runtimeImport: string,
  opts: Opts,
): Result<string, Stamped[]> =>
  _Result_flatMap(
    (stmts) =>
      _Result_mapErr(
        (es: IErr[]) => map(stampType, es),
        _Result_map(
          (r: {
            stmts: Stmt[];
            env: Map<string, Scheme>;
            types: TypeAt[];
            letParams: TypeAt[];
            aliases: Map<string, AliasInfo>;
            variants: Map<string, { arms: { params: Ty[]; fields: Ty[] }[] }>;
          }) => withDirectives$(emitTsWith(r.stmts, r, runtimeImport, opts), src, stmts),
          inferProgramTypesWith(
            stmts,
            builtins,
            namespaces,
            openMode$(src, stmts, opts.open),
            opts.plugins,
          ),
        ),
      ),
    frontend(src, opts.plugins),
  );
/**
 * compileTs : string -> Result string Err — the SAME railway, but the typed
 * TypeScript backend (ADR 0026 / 0090). Inference runs through
 * `inferProgramTypes` so the emitter gets the span -> type table its
 * annotation hooks are driven from, not just the final env.
 */
export const compileTsWith: _Curry<
  [src: string, runtimeImport: string, opts: Opts],
  Result<string, Stamped[]>
> = _curry(3, compileTsWith$);
const compileTs$ = (src: string, runtimeImport: string): Result<string, Stamped[]> =>
  compileTsWith$(src, runtimeImport, defaultOpts);
export const compileTs: _Curry<
  [src: string, runtimeImport: string],
  Result<string, Stamped[]>
> = _curry(2, compileTs$);
/**
 * wasmPrelude : () -> Result WasmPrelude [Stamped]
 * The runtime and the library helpers, inferred. A build that keeps it does
 * not infer them again (ADR 0233).
 */
export const wasmPrelude: () => Result<
  { rtStmts: Stmt[]; rtEnv: Map<string, Scheme>; lib: MonoLib },
  Stamped[]
> = () =>
  _Result_flatMap(
    ([rtStmts, rt]) =>
      _Result_flatMap(
        ([libStmts, lib]) =>
          Ok({
            rtStmts: rtStmts,
            rtEnv: rt.env,
            lib: { stmts: libStmts, env: lib.env, typed: lib.types },
          }) as Result<{ rtStmts: Stmt[]; rtEnv: Map<string, Scheme>; lib: MonoLib }, Stamped[]>,
        typedProgramWith$(
          `${arraysSrc}
${stringsSrc}`,
          defaultOpts,
        ),
      ),
    typedProgramWith$(runtimeSrc, defaultOpts),
  );
/**
 * emitWasmWith : WasmPrelude -> [Stmt] -> Env -> [TypeAt] -> Result [number] [Stamped]
 * An inferred program's module bytes, with the runtime and library helpers.
 * Shared with module.mochi's linked graph (ADR 0177).
 */
export const emitWasmWith: <A>(
  pre: { rtStmts: Stmt[]; rtEnv: Map<string, Scheme>; lib: MonoLib } & A,
  stmts: Stmt[],
  env: Map<string, Scheme>,
  types: TypeAt[],
) => Result<number[], Stamped[]> = _curry(
  4,
  <A>(
    pre: { rtStmts: Stmt[]; rtEnv: Map<string, Scheme>; lib: MonoLib } & A,
    stmts: Stmt[],
    env: Map<string, Scheme>,
    types: TypeAt[],
  ) =>
    _Result_mapErr(
      (es: StageErr[]) => map(stampStage("check"), es),
      emitWasm(stmts, env, types, pre.rtStmts, pre.rtEnv, pre.lib),
    ),
);
const emitWasmTyped$ = (
  stmts: Stmt[],
  env: Map<string, Scheme>,
  types: TypeAt[],
): Result<number[], Stamped[]> =>
  _Result_flatMap((pre) => emitWasmWith(pre, stmts, env, types), wasmPrelude());
/**
 * emitWasmTyped : [Stmt] -> Env -> [TypeAt] -> Result [number] [Stamped]
 * `emitWasmWith` on a fresh `wasmPrelude`.
 */
export const emitWasmTyped: _Curry<
  [stmts: Stmt[], env: Map<string, Scheme>, types: TypeAt[]],
  Result<number[], Stamped[]>
> = _curry(3, emitWasmTyped$);
const compileWasmWith$ = (src: string, opts: Opts): Result<number[], Stamped[]> =>
  _Result_flatMap(
    ([stmts, r]) => emitWasmTyped$(stmts, r.env, r.types),
    typedProgramWith$(src, opts),
  );
/**
 * compileWasm : string -> Result [number] Err — the minimum wasm slice
 * (ADR 0163): the same front end and inference, then module bytes. A
 * construct outside the slice is a `check` diagnostic at its span.
 */
export const compileWasmWith: _Curry<
  [src: string, opts: Opts],
  Result<number[], Stamped[]>
> = _curry(2, compileWasmWith$);
export const compileWasm: (src: string) => Result<number[], Stamped[]> = (src: string) =>
  compileWasmWith$(src, defaultOpts);

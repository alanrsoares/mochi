import type { TypeExpr } from "./ast";

import type { Option, Result, _Curry } from "@mochi-lang/compiler/runtime";

import {
  None,
  Some,
  _Array_contains,
  _Array_find,
  _Array_get,
  _Array_some,
  _Option_map,
  _Option_mapOr,
  _Option_unwrapOr,
  _Str_contains,
  _Str_endsWith,
  _Str_join,
  _Str_length,
  _Str_slice,
  _Str_split,
  _Str_startsWith,
  _curry,
  _tuple,
  eq,
  length,
} from "@mochi-lang/compiler/runtime";

import * as Ast from "./ast";
import { primTypeNames } from "./ctors";
const words: string[] = [
  "global",
  "send",
  "get",
  "set",
  "new",
  "variadic",
  "get_index",
  "set_index",
  "meta",
  "lazy",
];
/**
 * The words that can stand before a host, in the order that `fmt` prints them:
 * `try` catches what the host throws, `nullable` reads `null` as `None`, and
 * `curried` is a host written `a => b => c` (ADR 0064, 0278).
 */
export const hostWords = ["try", "nullable", "curried"];
/**
 * Whether the words change what the host returns.
 */
export const wrapsResult: (words: string[]) => boolean = (words: string[]) =>
  _Array_contains("try", words) || _Array_contains("nullable", words);
/**
 * Whether a word after `=` in an `extern` names a JS convention.
 */
export const isConvention: (word: string) => boolean = (word: string) =>
  _Array_contains(word, words);
const conventionModule$ = (word: string, target: string): string => `mochi:${word}:${target}`;
/**
 * The module field of a convention. `target` is the property or global it uses.
 */
export const conventionModule: _Curry<[word: string, target: string], string> = _curry(
  2,
  conventionModule$,
);
const wordedModule$ = (words: string[], modName: string): string =>
  eq(words, [] as string[]) ? modName : `mochi:${_Str_join(" ", words)}:${modName}`;
/**
 * The module that a wasm import of a host with these words names (ADR 0293), such
 * as `mochi:try nullable:./dom.js`. `wasm/host.ts` reads it.
 */
export const wordedModule: _Curry<[words: string[], modName: string], string> = _curry(
  2,
  wordedModule$,
);
/**
 * The convention that a module field holds, or `None` for a real module.
 */
export const conventionOf: (modName: string) => Option<{ word: string; target: string }> = (
  modName: string,
) =>
  _Str_startsWith("mochi:", modName)
    ? _Option_map(
        (word: string) => ({
          word: word,
          target: _Str_slice(
            _Str_length(conventionModule$(word, "")),
            _Str_length(modName),
            modName,
          ),
        }),
        _Array_find((w: string) => _Str_startsWith(conventionModule$(w, ""), modName), words),
      )
    : (None as Option<{ word: string; target: string }>);
/**
 * Whether `import "<from>"` names a file that is not Mochi, such as
 * `"./index.css"`: it has an extension that is not `.mochi`.
 */
export const isHostFile: (from: string) => boolean = (from: string) => {
  const parts: string[] = _Str_split("/", from);
  const file: string = _Option_unwrapOr(from, _Array_get(length(parts) - 1, parts));
  return _Str_contains(".", file) && !_Str_endsWith(".mochi", file);
};
/**
 * The module that the compiler supplies (ADR 0283).
 */
export const gpuModule: string = "mochi:gpu";
/**
 * The specifier that an output has for the package or the module `from`. A host finds
 * the compiler's own module in the compiler's package.
 */
export const packageSpec: (from: string) => string = (from: string) =>
  from === gpuModule ? "@mochi-lang/compiler/gpu" : from;
/**
 * The number of arrows in a signature (`a -> b -> c` has 2).
 */
export const arrowArity: (te: TypeExpr) => number = (te: TypeExpr) => {
  const $match = te;
  switch ($match._tag) {
    case "TyArrow": {
      const { to } = $match;
      return 1 + arrowArity(to);
    }
    default: {
      return 0;
    }
  }
};
/**
 * Whether a function type takes `()`: a call of it passes no argument.
 */
export const takesUnit: (te: TypeExpr) => boolean = (te: TypeExpr) => {
  const $match = te;
  if (
    typeof $match === "object" &&
    $match._tag === "TyArrow" &&
    typeof $match.from === "object" &&
    $match.from._tag === "TyName" &&
    $match.from.name === "unit"
  ) {
    return true;
  }
  return false;
};
/**
 * The parameters of the first call. No JS host takes a `()`, so a `()` is a
 * call of its own: `a -> b -> () -> c` is `(a, b) => () => c` (ADR 0267).
 */
const callArity: (te: TypeExpr) => number = (te: TypeExpr) => {
  const $match = te;
  switch ($match._tag) {
    case "TyArrow": {
      const { to } = $match;
      return takesUnit(te) || takesUnit(to) ? 1 : 1 + callArity(to);
    }
    default: {
      return 0;
    }
  }
};
/**
 * Types with arguments that are never a function. A `Task` is one in JavaScript.
 */
const dataTypes: string[] = ["Array", "List", "Set", "Map", "Dict", "Option", "Result"];
/**
 * Can a value of this type be a function? A type variable or the name of a type can
 * stand for one.
 */
const maybeFunction: (te: TypeExpr) => boolean = (te: TypeExpr) => {
  const $match = te;
  switch ($match._tag) {
    case "TyArrow": {
      return true;
    }
    case "TyName": {
      const { name } = $match;
      return !_Array_contains(name, primTypeNames);
    }
    case "TyApp": {
      const { ctor: name } = $match;
      return !_Array_contains(name, dataTypes);
    }
    case "TyUnion": {
      const { members } = $match;
      return _Array_some(maybeFunction, members);
    }
    default: {
      return false;
    }
  }
};
/**
 * Can the result of a callback with one parameter be a function?
 */
const givesFunction: (te: TypeExpr) => boolean = (te: TypeExpr) => {
  const $match = te;
  switch ($match._tag) {
    case "TyArrow": {
      const { to } = $match;
      return maybeFunction(to);
    }
    default: {
      return false;
    }
  }
};
const callbackArities$ = (te: TypeExpr, n: number): number[] => {
  const $match = te;
  if (typeof $match === "object" && $match._tag === "TyArrow") {
    const { from, to } = $match;
    if (n > 0) {
      const given: number = callArity(from);
      return [given >= 2 || givesFunction(from) ? given : 0, ...callbackArities$(to, n - 1)];
    }
  }
  return [] as number[];
};
/**
 * The arguments that a host gives to each callback of a signature, for the first `n`
 * parameters: 0 for a callback that is a plain function already (ADR 0305). A
 * function that returns a function passes the arguments that are left to its result
 * (ADR 0200), and a host can give too many.
 */
export const callbackArities: _Curry<[te: TypeExpr, n: number], number[]> = _curry(
  2,
  callbackArities$,
);
const hostArity$ = (modName: string, te: TypeExpr): number => {
  const $match = _tuple(conventionOf(modName), te);
  if (
    typeof $match[0] === "object" &&
    $match[0]._tag === "Some" &&
    $match[0].value.word === "get"
  ) {
    return 1;
  }
  if (
    typeof $match[0] === "object" &&
    $match[0]._tag === "Some" &&
    $match[0].value.word === "set"
  ) {
    return 2;
  }
  if (
    typeof $match[0] === "object" &&
    $match[0]._tag === "Some" &&
    $match[0].value.word === "send" &&
    typeof $match[1] === "object" &&
    $match[1]._tag === "TyArrow"
  ) {
    const [, { to }] = $match as [
      Extract<[Option<{ word: string; target: string }>, TypeExpr][0], { _tag: "Some" }>,
      Extract<[Option<{ word: string; target: string }>, TypeExpr][1], { _tag: "TyArrow" }>,
    ];
    return 1 + callArity(to);
  }
  return callArity(te);
};
/**
 * The number of arguments in the call that reaches the host. It is less than
 * `arrowArity` when the host returns a function.
 */
export const hostArity: _Curry<[modName: string, te: TypeExpr], number> = _curry(2, hostArity$);
const firstCallArity$ = (modName: string, te: TypeExpr): number => {
  const host: number = hostArity$(modName, te);
  const written: number = callArity(te);
  return host < written ? host : written;
};
/**
 * The parameters that a caller gives in the first call. It is less than
 * `hostArity` for a method that takes `()`: `a -> () -> b` is `a => () => b`.
 */
export const firstCallArity: _Curry<[modName: string, te: TypeExpr], number> = _curry(
  2,
  firstCallArity$,
);
/**
 * What a signature gives after `n` parameters.
 */
const resultAfter = (n: number, te: TypeExpr): TypeExpr => {
  while (true) {
    {
      const $loopMatch = te;
      if (typeof $loopMatch === "object" && $loopMatch._tag === "TyArrow") {
        const { to } = $loopMatch;
        if (n > 0) {
          const $recur0 = n - 1;
          const $recur1 = to;
          n = $recur0;
          te = $recur1;
          continue;
        }
      }
      return te;
    }
  }
};
/**
 * The type in a written `Result<T, HostError>`.
 */
const okOf: (te: TypeExpr) => Option<TypeExpr> = (te: TypeExpr) => {
  const $match = te;
  if (
    typeof $match === "object" &&
    $match._tag === "TyApp" &&
    $match.ctor === "Result" &&
    $match.args.length === 2 &&
    typeof $match.args[1] === "object" &&
    $match.args[1]._tag === "TyName" &&
    $match.args[1].name === "HostError"
  ) {
    const {
      args: [ok],
    } = $match as Extract<TypeExpr, { _tag: "TyApp" }> & {
      args: [
        Extract<TypeExpr, { _tag: "TyApp" }>["args"][number],
        Extract<Extract<TypeExpr, { _tag: "TyApp" }>["args"][number], { _tag: "TyName" }>,
      ];
    };
    return Some(ok) as Option<TypeExpr>;
  }
  return None as Option<TypeExpr>;
};
const isOption: (te: TypeExpr) => boolean = (te: TypeExpr) => {
  const $match = te;
  if (
    typeof $match === "object" &&
    $match._tag === "TyApp" &&
    $match.ctor === "Option" &&
    $match.args.length === 1
  ) {
    return true;
  }
  return false;
};
/**
 * The type `T` that a `lazy` extern of type `Task<T, HostError>` loads.
 */
export const lazyType: (te: TypeExpr) => Option<TypeExpr> = (te: TypeExpr) => {
  const $match = te;
  if (
    typeof $match === "object" &&
    $match._tag === "TyApp" &&
    $match.ctor === "Task" &&
    $match.args.length === 2 &&
    typeof $match.args[1] === "object" &&
    $match.args[1]._tag === "TyName" &&
    $match.args[1].name === "HostError"
  ) {
    const {
      args: [loaded],
    } = $match as Extract<TypeExpr, { _tag: "TyApp" }> & {
      args: [
        Extract<TypeExpr, { _tag: "TyApp" }>["args"][number],
        Extract<Extract<TypeExpr, { _tag: "TyApp" }>["args"][number], { _tag: "TyName" }>,
      ];
    };
    return Some(loaded) as Option<TypeExpr>;
  }
  return None as Option<TypeExpr>;
};
const wordsErr$ = (words: string[], modName: string, te: TypeExpr): Option<string> => {
  const kind: string = _Option_mapOr(
    "",
    (c: { word: string; target: string }) => c.word,
    conventionOf(modName),
  );
  const result: TypeExpr = resultAfter(hostArity$(modName, te), te);
  const tried: boolean = _Array_contains("try", words);
  const value: Option<TypeExpr> = tried ? okOf(result) : (Some(result) as Option<TypeExpr>);
  if (kind === "lazy" && !eq(words, [] as string[])) {
    return Some(
      "'lazy' takes no other word: its Task holds the error of the import",
    ) as Option<string>;
  } else {
    if (kind === "lazy" && lazyType(te)._tag === "None") {
      return Some(
        "'lazy' needs the type Task<T, HostError>, where T is what it loads",
      ) as Option<string>;
    } else {
      if (kind === "meta" && arrowArity(te) > 0) {
        return Some("'meta' reads a value, so its type cannot be a function") as Option<string>;
      } else {
        if (kind === "new" && arrowArity(te) === 0) {
          return Some("'new' needs the type of a function, like () -> Date") as Option<string>;
        } else {
          if (_Array_contains("curried", words) && kind !== "") {
            return Some(
              "'curried' applies to a module extern, not a JS convention — give the host's module and export instead",
            ) as Option<string>;
          } else {
            const $match = value;
            switch ($match._tag) {
              case "None": {
                return Some(
                  "'try' needs a signature that returns Result<T, HostError>, where T is what the host returns",
                ) as Option<string>;
              }
              case "Some": {
                const { value: te1 } = $match;
                return _Array_contains("nullable", words) && !isOption(te1)
                  ? (Some(
                      tried
                        ? "'try nullable' needs a signature that returns Result<Option<T>, HostError>"
                        : "'nullable' needs a signature that returns Option<T>",
                    ) as Option<string>)
                  : (None as Option<string>);
              }
              default: {
                throw new Error("non-exhaustive match");
              }
            }
          }
        }
      }
    }
  }
};
/**
 * Why an extern with these words and this host cannot have the signature `te`,
 * if it cannot. The words promise a type, and only the signature can name it.
 */
export const wordsErr: _Curry<
  [words: string[], modName: string, te: TypeExpr],
  Option<string>
> = _curry(3, wordsErr$);

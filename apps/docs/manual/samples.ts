/**
 * The code blocks of the manual. Each one is compiled, so a sample that stops
 * working stops the build. The language of the fence says what to expect:
 *
 * - `mochi`: it compiles. A comment `// => value` states the value of the binding
 *   before it, and the value is checked.
 * - `mochi,fail`: it does not compile. The page shows the compiler's message.
 * - `mochi:math.mochi`: a file. The files of one page are checked together.
 */

import { compile, compileTargets, formatError } from "@mochi/compiler";
import { type CompilerDiagnostic, checkGraph } from "@mochi/compiler/graph";
import { isErr } from "@onrails/result";
import * as prettier from "prettier";
import { highlightMochiCode } from "../src/lib/highlight.mochi";
import { highlightJsCode, type TokenSpan } from "../src/lib/highlight-js";
import { encodeSharedCode } from "../src/lib/shared-code";
import type { Fence } from "./markdown";

export type Sample = {
  readonly label: string;
  readonly code: readonly TokenSpan[];
  readonly output: readonly TokenSpan[];
  readonly error: string;
  readonly playgroundHref: string;
};
export type SampleOutcome = { readonly sample: Sample; readonly problems: readonly string[] };

const LABELS: Readonly<Record<string, string>> = {
  bash: "terminal",
  js: "JavaScript",
  ts: "TypeScript",
  tsx: "TypeScript",
  json: "JSON",
};

const plain = (text: string): readonly TokenSpan[] => [{ text, kind: "plain", start: -1 }];

const highlight = (language: string, code: string): readonly TokenSpan[] =>
  language.startsWith("mochi")
    ? highlightMochiCode(code)
    : /^(js|ts|tsx|json)$/.test(language)
      ? highlightJsCode(code)
      : plain(code);

export type Target = { readonly id: string; readonly label: string; readonly code: TokenSpan[] };

/** Each text output of the compiler for `code`, as the landing page shows them. */
export const targetsOf = async (code: string): Promise<readonly Target[]> => {
  const result = compileTargets(code, { runtime: false });
  if (isErr(result)) return [];
  const { js, ts, dts } = result.value;
  const target = async (id: string, label: string, output: string): Promise<Target> => {
    const text = await prettier.format(output, { parser: "typescript", printWidth: 60 });
    return { id, label, code: [...highlightJsCode(text.trim())] };
  };
  return Promise.all([
    target("js", "JavaScript", js),
    target("ts", "TypeScript", ts),
    target("dts", "Declarations", dts),
  ]);
};

export type Claim = { readonly name: string; readonly value: string };

/** Each `// => value`, with the name of the `let` that it is about. */
export const claimsOf = (code: string): readonly Claim[] => {
  const claims: Claim[] = [];
  let name = "";
  // The tokens tell a comment from a string that has `// =>` in it.
  for (const { text, kind, start } of highlightMochiCode(code)) {
    if (kind === "comment") {
      for (const [, value = ""] of text.matchAll(/\/\/ => (.+)$/gm)) {
        claims.push({ name, value: value.trim() });
      }
    }
    const isTopLevel = /(^|\n)(export )?$/.test(code.slice(0, Math.max(start, 0)));
    if (kind === "keyword" && text === "let" && isTopLevel) {
      name = /^let (\w+)/.exec(code.slice(start))?.[1] ?? "";
    }
  }
  return claims;
};

/** `claim`, made longer until the sample does not have it. */
const freeName = (code: string, name = "claim"): string =>
  code.includes(name) ? freeName(code, `${name}_`) : name;

/** The claims that are false, or that do not compile. */
const falseClaims = (code: string): readonly string[] => {
  const claims = claimsOf(code);
  if (claims.length === 0) return [];
  const claim = freeName(code);
  // `==` and not `eq`, which a sample can define again.
  const checks = claims.map(({ name, value }, i) => `let ${claim}${i} = (${name}) == (${value})`);
  const js = compile([code, ...checks].join("\n"));
  if (isErr(js)) return js.error.map((e) => `in a "// =>" comment: ${e.message}`);
  const names = claims.map((_, i) => `${claim}${i}`).join(", ");
  const results = new Function("h", `${js.value.replace(/^export /gm, "")}\nreturn [${names}];`)(
    () => null,
  ) as readonly boolean[];
  return claims.flatMap(({ name, value }, i) => (results[i] ? [] : [`${name} is not ${value}`]));
};

/** With no import, the playground can run it. */
const playgroundHref = async (base: string, code: string, js: string): Promise<string> => {
  if (/^import /m.test(js)) return "";
  const shared = await encodeSharedCode(code)();
  return shared._tag === "Ok"
    ? `${base}playground.html?code=${encodeURIComponent(shared.value)}`
    : "";
};

const compiled = async (base: string, code: string, sample: Sample): Promise<SampleOutcome> => {
  const result = compileTargets(code, { runtime: false });
  if (isErr(result)) return { sample, problems: result.error.map((e) => formatError(e, code)) };
  const { js } = result.value;
  const output = await prettier.format(js, { parser: "babel", printWidth: 78 });
  return {
    sample: {
      ...sample,
      output: highlightJsCode(output.trim()),
      playgroundHref: await playgroundHref(base, code, js),
    },
    problems: falseClaims(code),
  };
};

const rejected = (code: string, sample: Sample): SampleOutcome => {
  const result = compile(code);
  return isErr(result)
    ? {
        sample: { ...sample, error: result.error.map((e) => formatError(e, code)).join("\n") },
        problems: [],
      }
    : { sample, problems: ["it compiles, but the fence says `fail`"] };
};

export const sampleOf = async (base: string, { language, code }: Fence): Promise<SampleOutcome> => {
  const file = /^mochi:(.+)$/.exec(language)?.[1];
  const sample: Sample = {
    label:
      file ?? (language === "mochi,fail" ? "does not compile" : (LABELS[language] ?? language)),
    code: highlight(language, code),
    output: [],
    error: "",
    playgroundHref: "",
  };
  if (language === "mochi") return compiled(base, code, sample);
  if (language === "mochi,fail") return rejected(code, sample);
  return { sample, problems: [] };
};

/** The errors of a page's `mochi:<file>` blocks, checked as one program. */
export const fileProblems = async (fences: readonly Fence[]): Promise<readonly string[]> => {
  const files = new Map<string, string>(
    fences.flatMap(({ language, code }) => {
      const file = /^mochi:(.+)$/.exec(language)?.[1];
      return file === undefined ? [] : [[`/${file}`, code] as const];
    }),
  );
  const read = (path: string): Promise<string> => {
    const hit = files.get(path);
    return hit === undefined
      ? Promise.reject(new Error(`no such file ${path}`))
      : Promise.resolve(hit);
  };
  const results = await Promise.all(
    [...files].map(async ([path, code]) => {
      const result = await checkGraph(path, code, read);
      return isErr(result)
        ? result.error.map((e: CompilerDiagnostic) => `${path.slice(1)}: ${e.message}`)
        : [];
    }),
  );
  return results.flat();
};

import { readFileSync } from "node:fs";
import { isAbsolute, relative, resolve } from "node:path";
import { trySync, unwrapOr } from "@onrails/result";
import { type CompilerDiagnostic, decodeModulePath } from "./graph.ts";

/** The source line of an error with a mark under the span, which can go past the line. */
const excerpt = (src: string, line: number, col: number, length: number): string => {
  const text = (src.split("\n")[line - 1] ?? "").trimEnd();
  const gutter = " ".repeat(String(line).length);
  // Tabs stay tabs, so that the mark is under the same column in each terminal.
  const indent = text.slice(0, col - 1).replace(/[^\t]/g, " ");
  const mark = "^".repeat(Math.max(1, Math.min(length, text.length - col + 1)));
  return `${line} | ${text}\n${gutter} | ${indent}${mark}`;
};

/** `path` from the working directory, or as it is when it is not below that directory. */
const shownPath = (path: string): string => {
  const near = relative(process.cwd(), path);
  return near === "" || near.startsWith("..") || isAbsolute(near) ? path : near;
};

/**
 * Each error at its place in the file that has it: `entry`, or a module it imports. The first
 * line of an error stays `path:line:col: message`, which editors read. A caller that has read
 * `entry` passes `entrySrc`, since a pipe reads once.
 */
export const reportErrors = (
  entry: string,
  errors: readonly CompilerDiagnostic[],
  entrySrc?: string,
): string =>
  errors
    .map(decodeModulePath)
    .flatMap(({ path = entry, message, start, end, help, suggestions = [] }) => {
      const isEntry = resolve(path) === resolve(entry);
      const src =
        isEntry && entrySrc !== undefined
          ? entrySrc
          : // The error can be that this path is missing or is a directory.
            unwrapOr(
              trySync(() => readFileSync(path, "utf8")),
              "",
            );
      const before = src.slice(0, start);
      const line = before.split("\n").length;
      const col = start - before.lastIndexOf("\n");
      return [
        `${isEntry ? entry : shownPath(path)}:${line}:${col}: ${message}`,
        ...(src === "" ? [] : [excerpt(src, line, col, end - start)]),
        // A suggestion repeats its help, so it prints only where there is none.
        ...(help?._tag === "Some"
          ? [`help: ${help.value}`]
          : suggestions.map(({ title }) => `help: ${title}`)),
      ];
    })
    .join("\n");

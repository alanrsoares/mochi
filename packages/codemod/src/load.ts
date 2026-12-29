import { pathToFileURL } from "node:url";
import type { CodemodTransform } from "./transform.ts";

/** Load a user transform module (`export default` or named `transform`). */
export const loadTransform = async (path: string): Promise<CodemodTransform> => {
  const mod: { default?: CodemodTransform; transform?: CodemodTransform } = await import(
    pathToFileURL(path).href
  ).catch((cause: unknown) => {
    // The message of a syntax error has no file and no position.
    throw new Error(`${path}: cannot load the transform\n${Bun.inspect(cause)}`, { cause });
  });
  const fn = mod.default ?? mod.transform;
  if (typeof fn !== "function") {
    throw new Error(`${path} must export default or named \`transform\``);
  }
  return fn;
};

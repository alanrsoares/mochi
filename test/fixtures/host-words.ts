// The hosts of `test/host-words.spec.mochi`.
export const find = (part: string, text: string): number | null => {
  if (part === "") throw "empty";
  const at = text.indexOf(part);
  return at < 0 ? null : at;
};
export const over =
  (low: number) =>
  (n: number): number | undefined =>
    n > low ? n : undefined;
export const nothing = (): string | null => null;
export const refused = (when: string): Promise<number> => {
  if (when === "now") throw new Error(when);
  return Promise.reject(new Error(when));
};
export const add = (a: number, b: number): number => a + b;

// The hosts of `main.mochi`.
export const find = (part, text) => {
  if (part === "") throw "empty";
  const at = text.indexOf(part);
  return at < 0 ? null : at;
};
export const over = (low) => (n) => (n > low ? n : undefined);
export const add = (a) => (b) => a + b;
export const curriedUnit = (...args) => (args.length === 0 ? "called" : null);
export const nothing = null;
export const flag = (on) => (on ? false : undefined);
export const points = (n) => (n < 0 ? null : [{ x: n, y: 1 }]);
export const check = (n) => {
  if (n < 0) throw new RangeError(`${n} is negative`);
};

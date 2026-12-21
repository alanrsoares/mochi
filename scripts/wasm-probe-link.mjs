// Probe cross-module GC types (ADR 0230): two modules that each declare the
// same rec group pass struct references through an import, with no shared
// type section. Run with node or bun; with a directory argument it writes
// the modules there for `wasmtime`.
import { writeFileSync } from "node:fs";
const uleb = (n) => { const o = []; do { let b = n & 127; n >>>= 7; if (n) b |= 128; o.push(b); } while (n); return o; };
const vec = (xs) => [...uleb(xs.length), ...xs.flat()];
const sec = (id, body) => [id, ...uleb(body.length), ...body];
const str = (s) => vec([...Buffer.from(s)].map((b) => [b]));
const F64 = 0x7c, I32 = 0x7f, REF = (i) => [0x64, i], NULLREF = (i) => [0x63, i];
const struct = (...fields) => [0x5f, ...vec(fields.map((f) => [...[f].flat(), 0]))];
const func = (ps, rs) => [0x60, ...vec(ps.map((p) => [p].flat())), ...vec(rs.map((r) => [r].flat()))];
const sub = (supers, ct) => [0x50, ...vec(supers.map((s) => uleb(s))), ...ct];
const rec = (...ts) => [0x4e, ...vec(ts)];
const body = (code) => { const b = [0, ...code, 0x0b]; return [...uleb(b.length), ...b]; };
const module = ({ types, imports = [], funcs, exports }) => Uint8Array.from([0, 97, 115, 109, 1, 0, 0, 0,
  ...sec(1, vec(types)),
  ...(imports.length ? sec(2, vec(imports.map(([m, n, t]) => [...str(m), ...str(n), 0, ...uleb(t)]))) : []),
  ...sec(3, vec(funcs.map(([t]) => uleb(t)))),
  ...sec(7, vec(exports.map(([n, i]) => [...str(n), 0, ...uleb(i)]))),
  ...sec(10, vec(funcs.map(([, code]) => body(code))))]);

// A: a list cell (a recursive type), and a variant base with one constructor.
// B declares an unrelated type first, so each of its type indices differs.
const list = (self) => struct(F64, NULLREF(self));
const a = module({
  types: [rec(sub([], list(0))), sub([], struct(I32)), sub([1], struct(I32, F64)),
    func([F64], [REF(0)]), func([F64], [REF(1)])],
  funcs: [
    // (struct.new list (local 0) (struct.new list (local 0) null))
    [3, [0x20, 0, 0x20, 0, 0xd0, 0, 0xfb, 0, 0, 0xfb, 0, 0]],
    [4, [0x41, 7, 0x20, 0, 0xfb, 0, 2]],
  ],
  exports: [["cell", 0], ["ctor", 1]],
});
const b = module({
  types: [struct(F64, F64), rec(sub([], list(1))), sub([], struct(I32)), sub([2], struct(I32, F64)),
    func([F64], [REF(1)]), func([F64], [REF(2)]), func([F64], [F64])],
  imports: [["a", "cell", 4], ["a", "ctor", 5]],
  funcs: [
    // sum of the two cells: x + next.x
    [6, [0x20, 0, 0x10, 0, 0xfb, 2, 1, 0, 0x20, 0, 0x10, 0, 0xfb, 2, 1, 1, 0xfb, 2, 1, 0, 0xa0]],
    // the constructor's f64 after a cast from the base (0xFB 22 ref.cast)
    [6, [0x20, 0, 0x10, 1, 0xfb, 22, 3, 0xfb, 2, 3, 1]],
  ],
  exports: [["sum", 2], ["field", 3]],
});
// C declares the list cell in a two-type rec group: a different type.
const c = module({
  types: [rec(sub([], list(0)), struct(F64)), func([F64], [REF(0)]), func([F64], [F64])],
  imports: [["a", "cell", 2]],
  funcs: [[3, [0x20, 0, 0x10, 0, 0xfb, 2, 0, 0]]],
  exports: [["head", 1]],
});
if (process.argv[2]) for (const [n, m] of Object.entries({ a, b, c })) writeFileSync(`${process.argv[2]}/${n}.wasm`, m);
const A = new WebAssembly.Instance(new WebAssembly.Module(a)).exports;
const B = new WebAssembly.Instance(new WebAssembly.Module(b), { a: A }).exports;
console.log("sum(2.5)", B.sum(2.5), "field(3)", B.field(3));
try { new WebAssembly.Instance(new WebAssembly.Module(c), { a: A }); console.log("c links (unexpected)"); }
catch (e) { console.log("c rejected:", e.constructor.name, e.message); }

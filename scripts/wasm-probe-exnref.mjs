// Probe exnref (docs/wasm/stage0-report.md): a hand-built module with a tag,
// try_table, throw and throw_ref. Run with node or bun; it writes the module
// to argv[2] for `wasmtime run --invoke f <file> -5`.
import { writeFileSync } from "node:fs";
const uleb = (n) => { const o = []; do { let b = n & 127; n >>>= 7; if (n) b |= 128; o.push(b); } while (n); return o; };
const vec = (xs) => [...uleb(xs.length), ...xs.flat()];
const sec = (id, body) => [id, ...uleb(body.length), ...body];
const str = (s) => vec([...Buffer.from(s)].map((b) => [b]));
const F64 = 0x7c, EXN = 0x69;
const f64 = (x) => { const b = Buffer.alloc(8); b.writeDoubleLE(x); return [...b]; };
const types = vec([[0x60, 1, F64, 1, F64], [0x60, 1, F64, 0]]);
// f: block(f64) try_table(f64) catch tag0 ->0 ; x<0 ? throw x : x+1 ; end end
const f = [0x02, F64, 0x1f, F64, ...vec([[0x00, 0, 0]]),
  0x20, 0, 0x44, ...f64(0), 0x63, 0x04, 0x40, 0x20, 0, 0x08, 0, 0x0b,
  0x20, 0, 0x44, ...f64(1), 0xa0, 0x0b, 0x0b, 0x0b];
// g: block(exnref) try_table(empty) catch_all_ref ->0 ; throw x ; end ; unreachable end ; throw_ref
const g = [0x02, EXN, 0x1f, 0x40, ...vec([[0x03, 0]]), 0x20, 0, 0x08, 0, 0x0b, 0x00, 0x0b, 0x0a, 0x0b];
const body = (code) => { const b = [0, ...code]; return [...uleb(b.length), ...b]; };
const bytes = [0, 97, 115, 109, 1, 0, 0, 0,
  ...sec(1, types), ...sec(3, vec([[0], [0]])), ...sec(13, vec([[0, 1]])),
  ...sec(7, vec([[...str("f"), 0, 0], [...str("g"), 0, 1]])),
  ...sec(10, vec([body(f), body(g)]))];
writeFileSync(process.argv[2] ?? "exn.wasm", Uint8Array.from(bytes));
const { instance } = await WebAssembly.instantiate(Uint8Array.from(bytes));
console.log("f(1)", instance.exports.f(1), "f(-5)", instance.exports.f(-5));
try { instance.exports.g(7); } catch (e) { console.log("g rethrows:", e?.constructor?.name); }

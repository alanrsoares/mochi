// The diagnostic for an emitted module that the engine rejects (ADR 0199).
//
// An invalid module is an emitter bug. The message names the function that
// fails, from the module's name section, and gives the engine's message, so
// the bug can be found in a large module graph.

/** The WebAssembly globals this file needs; some consumers build without the DOM lib. */
type WasmHost = {
  WebAssembly: {
    validate: (bytes: Uint8Array<ArrayBuffer>) => boolean;
    Module: new (bytes: Uint8Array<ArrayBuffer>) => unknown;
  };
};

const host = (): WasmHost["WebAssembly"] => (globalThis as unknown as WasmHost).WebAssembly;

/** Whether the engine accepts `bytes`. */
export const wasmValid = (bytes: Uint8Array<ArrayBuffer>): boolean => host().validate(bytes);

type Reader = { bytes: Uint8Array; at: number };

const byte = (r: Reader): number => r.bytes[r.at++] ?? 0;

const uleb = (r: Reader): number => {
  let result = 0;
  let scale = 1;
  for (;;) {
    const b = byte(r);
    result += (b & 0x7f) * scale;
    scale *= 128;
    if (b < 0x80 || r.at >= r.bytes.length) return result;
  }
};

const name = (r: Reader): string => {
  const n = uleb(r);
  const s = new TextDecoder().decode(r.bytes.subarray(r.at, r.at + n));
  r.at += n;
  return s;
};

/** A value type: a ref type with a heap type (0x63, 0x64) has one more LEB. */
const skipValType = (r: Reader): void => {
  const t = byte(r);
  if (t === 0x63 || t === 0x64) uleb(r);
};

const skipLimits = (r: Reader): void => {
  const flags = byte(r);
  uleb(r);
  if (flags & 1) uleb(r);
};

type ModuleNames = { imported: number; names: Map<number, string> };

/** The count of imported functions and the function names of the name section. */
const moduleNames = (bytes: Uint8Array): ModuleNames => {
  const r: Reader = { bytes, at: 8 };
  const names = new Map<number, string>();
  let imported = 0;
  while (r.at < bytes.length) {
    const id = byte(r);
    const size = uleb(r);
    const end = r.at + size;
    if (id === 2) {
      const count = uleb(r);
      for (let i = 0; i < count; i++) {
        name(r);
        name(r);
        const kind = byte(r);
        if (kind === 0) {
          imported++;
          uleb(r);
        } else if (kind === 1) {
          skipValType(r);
          skipLimits(r);
        } else if (kind === 2) skipLimits(r);
        else if (kind === 3) {
          skipValType(r);
          byte(r);
        } else {
          byte(r);
          uleb(r);
        }
      }
    } else if (id === 0 && name(r) === "name") {
      while (r.at < end) {
        const sub = byte(r);
        const subSize = uleb(r);
        const subEnd = r.at + subSize;
        if (sub === 1) {
          const count = uleb(r);
          for (let i = 0; i < count; i++) {
            const index = uleb(r);
            names.set(index, name(r));
          }
        }
        r.at = subEnd;
      }
    }
    r.at = end;
  }
  return { imported, names };
};

/** The engine's message for `bytes`, or an empty string. */
const engineMessage = (bytes: Uint8Array<ArrayBuffer>): string => {
  try {
    new (host().Module)(bytes);
    return "";
  } catch (e) {
    return e instanceof Error ? e.message : String(e);
  }
};

/**
 * The message for a module that does not validate. V8 gives a function's
 * index among all functions (`function #N`); JavaScriptCore gives it among
 * the module's own functions (`function at index N`), after the imports.
 */
export const invalidModuleMessage = (bytes: Uint8Array<ArrayBuffer>): string => {
  const detail = engineMessage(bytes);
  let fn: string | undefined;
  try {
    const { imported, names } = moduleNames(bytes);
    const v8 = /function #(\d+)/.exec(detail);
    const jsc = /function at index (\d+)/.exec(detail);
    const index = v8 ? Number(v8[1]) : jsc ? Number(jsc[1]) + imported : undefined;
    fn = index === undefined ? undefined : (names.get(index) ?? `#${index}`);
  } catch {
    fn = undefined;
  }
  const where = fn === undefined ? "" : ` in function '${fn}'`;
  const why = detail === "" ? "" : `: ${detail}`;
  return `wasm: emitted module failed validation${where} (compiler bug)${why}`;
};

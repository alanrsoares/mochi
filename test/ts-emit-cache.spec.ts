import { expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { BOOTSTRAP_CACHE_GLOBS, bootstrapCacheFiles } from "@mochi-lang/test-support/bootstrap";
import { REPO_ROOT } from "../scripts/lib/repo";
import { cachedTsEmit, RUNTIME_SENTINEL } from "../scripts/lib/ts-emit-cache";

test("ci workflow cache key lists the bootstrap graph inputs", () => {
  const yml = readFileSync(join(REPO_ROOT, ".github/workflows/ci.yml"), "utf8");
  for (const pattern of BOOTSTRAP_CACHE_GLOBS) expect(yml).toContain(pattern);
  const files = bootstrapCacheFiles();
  expect(files.some((file) => file.endsWith(".mochi"))).toBe(true);
  expect(files.some((file) => file.startsWith("bootstrap/seed/"))).toBe(true);
});

test("ts emit cache compiles once and rewrites the runtime import", () => {
  const root = mkdtempSync(join(tmpdir(), "mochi-ts-emit-test-"));
  const modPath = join(root, "mod.mochi");
  let calls = 0;
  const build = (runtime: string) => {
    calls += 1;
    return {
      _tag: "Ok" as const,
      value: [{ path: modPath, js: `import { x } from "${runtime}";\n` }],
    };
  };
  const cache = { root: join(root, "cache"), key: "abc", build };

  try {
    const first = cachedTsEmit("@mochi-lang/compiler/runtime", cache);
    const second = cachedTsEmit(join(root, "runtime.ts"), cache);
    expect(calls).toBe(1);
    expect(first._tag).toBe("Ok");
    expect(second._tag).toBe("Ok");
    if (first._tag !== "Ok" || second._tag !== "Ok") return;
    expect(first.value[0]?.js).toBe('import { x } from "@mochi-lang/compiler/runtime";\n');
    expect(second.value[0]?.js).toBe(`import { x } from "${join(root, "runtime.ts")}";\n`);
    expect(resolve(first.value[0]?.path ?? "")).toBe(resolve(modPath));
    expect(first.value[0]?.js).not.toContain(RUNTIME_SENTINEL);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("ts emit cache steals a claim whose holder is dead", () => {
  const root = mkdtempSync(join(tmpdir(), "mochi-ts-emit-dead-"));
  const cacheRoot = join(root, "cache");
  mkdirSync(cacheRoot);
  writeFileSync(join(cacheRoot, "abc.building"), "2147483646");
  let calls = 0;
  const build = () => {
    calls += 1;
    return {
      _tag: "Ok" as const,
      value: [{ path: join(root, "mod.mochi"), js: "export const x = 1;\n" }],
    };
  };

  const started = Date.now();
  try {
    const result = cachedTsEmit("runtime", { root: cacheRoot, key: "abc", build });
    expect(Date.now() - started).toBeLessThan(5_000);
    expect(result._tag).toBe("Ok");
    expect(calls).toBe(1);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("ts emit cache does not store a failed compile", () => {
  const root = mkdtempSync(join(tmpdir(), "mochi-ts-emit-err-"));
  let calls = 0;
  const build = () => {
    calls += 1;
    return {
      _tag: "Err" as const,
      error: [{ message: "nope", start: 0, end: 0 }],
    };
  };
  const cache = { root: join(root, "cache"), key: "abc", build };

  try {
    expect(cachedTsEmit("runtime", cache)._tag).toBe("Err");
    expect(cachedTsEmit("runtime", cache)._tag).toBe("Err");
    expect(calls).toBe(2);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

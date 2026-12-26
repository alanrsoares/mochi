// `mochi build --emit=wasm` with --watch and --portable (ADR 0234).
import { expect, setDefaultTimeout, test } from "bun:test";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { wasmImports, wasmModule } from "@mochi-lang/compiler/wasm/host";
import { repoPath } from "@mochi-lang/test-support";

const CLI = repoPath(import.meta.url, "packages/cli/src/cli.ts");

// Each test starts CLI processes, which are slow on a loaded CI runner.
setDefaultTimeout(30_000);

const build = (...args: readonly string[]) =>
  Bun.spawnSync([process.execPath, CLI, "build", ...args]);

const inDir = async (run: (dir: string) => void | Promise<void>): Promise<void> => {
  const dir = mkdtempSync(join(tmpdir(), "mochi wasm $cli-"));
  try {
    await run(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
};

test(
  "--watch recovers from a missing import and infers only the edited modules",
  () =>
    inDir(async (dir) => {
      const main = join(dir, "main.mochi");
      const dep = join(dir, "dep.mochi");
      writeFileSync(
        main,
        'import { sq } from // squares\n  "./dep"\nexport let f = (x: number) => sq(x) + 1\n',
      );
      const proc = Bun.spawn([process.execPath, CLI, "build", "--emit=wasm", "--watch", main], {
        stderr: "pipe",
      });
      try {
        const reader = proc.stderr.getReader();
        const text = new TextDecoder();
        let log = "";
        // The output up to and including the first `want`; the rest stays for the next call.
        const until = async (want: string): Promise<void> => {
          while (!log.includes(want)) {
            const { value, done } = await reader.read();
            if (done) throw new Error(`the watcher stopped before "${want}": ${log}`);
            log += text.decode(value, { stream: true });
          }
          log = log.slice(log.indexOf(want) + want.length);
        };
        const f = (): unknown => {
          const m = wasmModule(readFileSync(join(dir, "main.wasm")));
          return (new WebAssembly.Instance(m, wasmImports(m)).exports.f as (x: number) => unknown)(
            3,
          );
        };

        await until("dep.mochi");
        writeFileSync(dep, "export let sq = (x: number) => x * x\n");
        await until("(modules inferred: 2");
        expect(f()).toBe(10);

        writeFileSync(main, 'import { sq } from "./dep"\nexport let f = (x: number) => sq(\n');
        await until("main.mochi:");
        expect(f()).toBe(10);

        writeFileSync(
          main,
          'import { sq } from "./dep"\nexport let f = (x: number) => sq(x) + 20\n',
        );
        await until("(modules inferred: 1");
        expect(f()).toBe(29);
      } finally {
        proc.kill();
        await proc.exited;
      }
    }),
  30_000,
);

test("--portable writes modules that link with no JS", () =>
  inDir((dir) => {
    const main = join(dir, "main.mochi");
    writeFileSync(join(dir, "dep.mochi"), 'export let tag = (n: number) => "n=" ++ show(n / 4)\n');
    writeFileSync(
      main,
      'import { tag } from "./dep"\nexport let f = (n: number) => Str.length(tag(n) |> Str.toUpper)\n',
    );
    const run = build("--emit=wasm", "--portable", main);
    expect(run.exitCode, run.stderr.toString()).toBe(0);
    const link = (name: string, imports: WebAssembly.Imports) =>
      new WebAssembly.Instance(new WebAssembly.Module(readFileSync(join(dir, name))), imports)
        .exports;
    const base = {
      "wasm:js-string": link("main.strings.wasm", {}),
      "'": link("main.literals.wasm", {}),
    };
    const ex = link("main.wasm", { ...base, "mochi:host": link("main.host.wasm", base) });
    expect((ex.f as (n: number) => unknown)(5)).toBe("n=1.25".length);
    // The printed command keeps each path one shell word.
    const command = run.stderr.toString().match(/wasmtime run (.*) <args>/)?.[1] ?? "";
    const words = Bun.spawnSync(["sh", "-c", `printf '%s\\n' ${command.replace("<export>", "f")}`]);
    expect(words.stdout.toString()).toContain(`\n'=${dir}/main.literals.wasm\n`);
    expect(words.stdout.toString()).toContain(`\n${dir}/main.wasm\n`);
  }));

test("--portable refuses an import that only JS can give", () =>
  inDir((dir) => {
    const main = join(dir, "main.mochi");
    writeFileSync(
      main,
      'extern now : number -> number = "./host.mjs" "now"\nexport let f = (n: number) => now(n)\n',
    );
    const run = build("--emit=wasm", "--portable", main);
    expect(run.exitCode).toBe(1);
    expect(run.stderr.toString()).toContain("no portable version of: ./host.mjs.now");
    expect(existsSync(join(dir, "main.wasm"))).toBe(false);
  }));

test.each(["--watch", "--portable"])("%s needs --emit=wasm", (flag) => {
  const run = build(flag, "main.mochi");
  expect(run.exitCode).toBe(1);
  expect(run.stderr.toString()).toContain("need --emit=wasm");
});

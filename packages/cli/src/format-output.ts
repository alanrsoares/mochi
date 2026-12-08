import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { err, isErr, ok, type Result, trySync } from "@onrails/result";

export type OutputLanguage = "js" | "ts" | "tsx";
export type OutputFormatOptions = {
  readonly language: OutputLanguage;
  readonly lineWidth?: number;
};

type BiomeInvocation = {
  readonly cmd: string;
  readonly args: readonly string[];
};

const resolveBiome = (options: OutputFormatOptions): BiomeInvocation | null => {
  const width = options.lineWidth ?? 88;
  try {
    const bin = fileURLToPath(import.meta.resolve("@biomejs/biome/bin/biome"));
    const config = fileURLToPath(new URL("./output-format.json", import.meta.url));
    if (existsSync(bin) && existsSync(config)) {
      return {
        cmd: process.execPath,
        args: [
          bin,
          "format",
          `--config-path=${config}`,
          `--stdin-file-path=emit.${options.language}`,
          `--line-width=${width}`,
        ],
      };
    }
  } catch {}
  const onPath = Bun.which("biome");
  if (!onPath) return null;
  return {
    cmd: onPath,
    args: [
      "format",
      `--stdin-file-path=emit.${options.language}`,
      "--indent-style=space",
      "--indent-width=2",
      `--line-width=${width}`,
    ],
  };
};

/** Format at the host output boundary, independently of the caller's project config. */
export function formatOutput(source: string, options: OutputFormatOptions): Result<string, Error> {
  if (source.trim() === "") return ok(source);
  const invocation = resolveBiome(options);
  if (!invocation) return ok(source);
  const result = trySync(() =>
    spawnSync(invocation.cmd, [...invocation.args], {
      input: source,
      encoding: "utf8",
      maxBuffer: 64 * 1024 * 1024,
    }),
  );
  if (isErr(result)) return result;
  if (result.value.error) return err(result.value.error);
  if (result.value.status !== 0)
    return err(new Error(`Biome output formatting failed: ${result.value.stderr.trim()}`));
  return ok(result.value.stdout);
}

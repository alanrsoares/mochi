import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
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

// Written to disk once: a standalone binary cannot hand an embedded file to an external Biome.
let configDir: string | undefined;
const isolatedConfigDir = (): string => {
  if (!configDir) {
    configDir = mkdtempSync(join(tmpdir(), "mochi-biome-"));
    writeFileSync(
      join(configDir, "biome.json"),
      JSON.stringify({ formatter: { indentStyle: "space", indentWidth: 2, lineWidth: 88 } }),
    );
  }
  return configDir;
};

const resolveBiome = (options: OutputFormatOptions): BiomeInvocation | null => {
  const flags = [
    "format",
    `--config-path=${isolatedConfigDir()}`,
    `--stdin-file-path=emit.${options.language}`,
    `--line-width=${options.lineWidth ?? 88}`,
  ];
  try {
    const bin = fileURLToPath(import.meta.resolve("@biomejs/biome/bin/biome"));
    // A standalone binary resolves into its embedded `$bunfs` (`~BUN` on Windows),
    // and its execPath is not Bun.
    if (!/\$bunfs|~BUN/.test(bin) && existsSync(bin))
      return { cmd: process.execPath, args: [bin, ...flags] };
  } catch {}
  const onPath = Bun.which("biome");
  return onPath ? { cmd: onPath, args: flags } : null;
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

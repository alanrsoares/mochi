import { join, relative } from "node:path";
import { compileMochiGraph } from "@mochi-lang/bun/plugin";
import { preludeJsDefs } from "@mochi-lang/compiler/prelude";
import { REPO_ROOT } from "./lib";

type Coverage = {
  readonly functionsFound: number;
  readonly functionsHit: number;
  readonly linesFound: number;
  readonly linesHit: number;
};

const ROOT = REPO_ROOT;
const COVERAGE_DIR = "coverage/mochi";
const MINIMUM_FUNCTION_PERCENT = 65;
// Bun 1.4.4 maps line hits onto comments, imports, and lines past EOF.
// Function totals match Bun 1.4.2. On 492b8c9, lines were 65.99% under 1.4.2
// and 63.24% under 1.4.4, both at 79.16% functions. 62 keeps that commit's
// headroom under the 1.4.4 reading.
const MINIMUM_LINE_PERCENT = 62;
const MATCH_HEADER = 'import { match } from "@onrails/pattern";\n\n';
const PRELUDE_DEFS: readonly string[] = Object.values(preludeJsDefs);

/**
 * Count the leading lines of inlined runtime boilerplate emitted by the Mochi
 * JS backend (`header` + `preludePreamble` in `codegen.mochi`). Counting those
 * duplicated lines per file dilutes module line coverage whenever runtime
 * helpers grow.
 */
export const preambleLineCount = (js: string): number => {
  let rest = js;
  let offset = 0;
  if (rest.startsWith(MATCH_HEADER)) {
    rest = rest.slice(MATCH_HEADER.length);
    offset += 2;
  }
  let matched = false;
  while (true) {
    let found = false;
    for (const def of PRELUDE_DEFS) {
      if (rest.startsWith(`${def}\n`)) {
        offset += def.split("\n").length;
        rest = rest.slice(def.length + 1);
        matched = true;
        found = true;
        break;
      }
    }
    if (!found) break;
  }
  if (matched && rest.startsWith("\n")) offset += 1;
  return offset;
};

export const bootstrapMochiCoverage = (
  lcov: string,
  preambleLines?: ReadonlyMap<string, number>,
): Coverage => {
  let inMochi = false;
  let skip = 0;
  let functionsFound = 0;
  let functionsHit = 0;
  let linesFound = 0;
  let linesHit = 0;

  for (const line of lcov.split("\n")) {
    if (line.startsWith("SF:")) {
      const path = line.slice(3);
      inMochi =
        (path.startsWith("packages/compiler/src/") || path.startsWith("packages/cli/src/")) &&
        path.endsWith(".mochi");
      skip = inMochi ? (preambleLines?.get(path) ?? 0) : 0;
      continue;
    }
    if (!inMochi) continue;
    if (line.startsWith("FNF:")) functionsFound += Number(line.slice(4));
    if (line.startsWith("FNH:")) functionsHit += Number(line.slice(4));
    if (skip > 0) {
      if (line.startsWith("DA:")) {
        const comma = line.indexOf(",", 3);
        const lineNo = Number(line.slice(3, comma));
        if (lineNo > skip) {
          linesFound += 1;
          if (Number(line.slice(comma + 1)) > 0) linesHit += 1;
        }
      }
    } else {
      if (line.startsWith("LF:")) linesFound += Number(line.slice(3));
      if (line.startsWith("LH:")) linesHit += Number(line.slice(3));
    }
  }

  return { functionsFound, functionsHit, linesFound, linesHit };
};

const collectPreambleLines = async (specs: readonly string[]): Promise<Map<string, number>> => {
  const counts = new Map<string, number>();
  for (const spec of specs) {
    const graph = await compileMochiGraph(spec);
    for (const [abs, js] of graph) {
      const rel = relative(ROOT, abs);
      if (!counts.has(rel)) counts.set(rel, preambleLineCount(js));
    }
  }
  return counts;
};

const percent = (hit: number, found: number): number => (found === 0 ? 0 : (hit / found) * 100);

const main = async (): Promise<void> => {
  const specs: string[] = [];
  for await (const path of new Bun.Glob("packages/{compiler,cli}/src/**/*.spec.mochi").scan({
    cwd: ROOT,
  })) {
    specs.push(path);
  }
  const test = Bun.spawn(
    [
      process.execPath,
      "test",
      ...specs,
      // One spec per worker. A worker that runs a second spec file reloads the
      // modules it shares with the first, and Bun's merged lcov then drops hits:
      // a 4-core CI runner reported ~6 points less line coverage than serial.
      // With one file each, the merge matches the serial totals on any machine.
      `--parallel=${specs.length}`,
      "--coverage",
      "--coverage-reporter=text",
      "--coverage-reporter=lcov",
      `--coverage-dir=${COVERAGE_DIR}`,
    ],
    { cwd: ROOT, stdout: "inherit", stderr: "inherit" },
  );
  const exitCode = await test.exited;
  if (exitCode !== 0) process.exit(exitCode);

  const lcov = await Bun.file(join(ROOT, COVERAGE_DIR, "lcov.info")).text();
  const preambleLines = await collectPreambleLines(specs);
  const coverage = bootstrapMochiCoverage(lcov, preambleLines);
  const functions = percent(coverage.functionsHit, coverage.functionsFound);
  const lines = percent(coverage.linesHit, coverage.linesFound);
  console.log(
    `bootstrap Mochi coverage: functions ${functions.toFixed(2)}% ` +
      `(minimum ${MINIMUM_FUNCTION_PERCENT}%), lines ${lines.toFixed(2)}% ` +
      `(minimum ${MINIMUM_LINE_PERCENT}%)`,
  );

  if (functions < MINIMUM_FUNCTION_PERCENT || lines < MINIMUM_LINE_PERCENT) {
    process.stderr.write(
      "bootstrap Mochi coverage is below the shipping floor " +
        `(functions ${MINIMUM_FUNCTION_PERCENT}%, lines ${MINIMUM_LINE_PERCENT}%)\n`,
    );
    process.exit(1);
  }
};

if (import.meta.main) await main();

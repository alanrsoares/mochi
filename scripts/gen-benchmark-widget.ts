// Recorded measurements, never a live benchmark during a docs build.
import comparison from "../docs/benchmarks/runtime-comparison.json";
import { repoPath, syncGeneratedFile } from "./lib";

type Palette = {
  readonly background: string;
  readonly border: string;
  readonly text: string;
  readonly muted: string;
  readonly bun: string;
  readonly node: string;
};
type Engine = "bun" | "node";

const light: Palette = {
  background: "#ffffff",
  border: "#d1d9e0",
  text: "#1f2328",
  muted: "#59636e",
  bun: "#257de0",
  node: "#f47230",
};
const dark: Palette = {
  background: "#0d1117",
  border: "#30363d",
  text: "#f0f6fc",
  muted: "#9198a1",
  bun: "#338ced",
  node: "#e76624",
};

const names: Readonly<Record<string, string>> = {
  "unique-ids": "Dedupe, unique IDs",
  "repeated-ids": "Dedupe, repeated IDs",
  "tail-sum": "Sum in a tail loop",
  "optional-match": "Match optional fields",
  "record-pipeline": "Record pipeline",
};
const engines: readonly Engine[] = ["bun", "node"];
const engineNames: Readonly<Record<Engine, string>> = { bun: "Bun", node: "Node" };

const xmlEscape = (value: string): string =>
  value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");

// The same statistic as the report: the median of four process medians.
const time = (workload: string, engine: Engine, variant: string): number => {
  const sorted = comparison.runs
    .filter((r) => r.workload === workload && r.engine === engine && r.variant === variant)
    .map((r) => r.median)
    .toSorted((a, b) => a - b);
  return (sorted[1]! + sorted[2]!) / 2;
};

const rows = comparison.workloads.map((workload) => ({
  name: names[workload.name] ?? workload.name,
  size: workload.size,
  ratios: engines.map((engine) => ({
    engine,
    value: time(workload.name, engine, "mochi") / time(workload.name, engine, "javascript"),
  })),
}));
const ratioLabel = (value: number): string => `${value.toFixed(1)}×`;

const barX = 240;
const barHeight = 14;
const rowHeight = 56;
const top = 142;
const scale = 330 / Math.max(...rows.flatMap((row) => row.ratios.map((r) => r.value)));
const parity = barX + scale;
const bottom = top + rows.length * rowHeight;
const height = bottom + 52;

// Square at the baseline, rounded at the data end.
const bar = (y: number, width: number, fill: string): string =>
  `<path d="M${barX} ${y}h${(width - 4).toFixed(1)}a4 4 0 0 1 4 4v${barHeight - 8}a4 4 0 0 1 -4 4H${barX}z" fill="${fill}"/>`;

const renderRows = (palette: Palette): string =>
  rows
    .map((row, i) => {
      const y = top + i * rowHeight;
      const bars = row.ratios
        .map(({ engine, value }, j) => {
          const barY = y + 13 + j * (barHeight + 2);
          const end = barX + value * scale;
          return `
  ${bar(barY, end - barX, palette[engine])}
  <text x="${(Math.max(end, parity) + 8).toFixed(1)}" y="${barY + 12}" class="value">${ratioLabel(value)}</text>`;
        })
        .join("");
      return `
  <text x="32" y="${y + 25}" class="name">${xmlEscape(row.name)}</text>
  <text x="32" y="${y + 43}" class="small">${xmlEscape(row.size)}</text>${bars}`;
    })
    .join("\n");

const description = rows
  .map(
    (row) =>
      `${row.name}: ${row.ratios.map((r) => `${engineNames[r.engine]} ${ratioLabel(r.value)}`).join(", ")}.`,
  )
  .join(" ");
const version = (engine: Engine): string =>
  comparison.runs.find((run) => run.engine === engine)!.version.replace(/^v/, "");
const measured = new Date(comparison.measured).toLocaleDateString("en-US", {
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});
const environment = [
  ...engines.map((engine) => `${engineNames[engine]} ${version(engine)}`),
  comparison.environment.replace("darwin", "macOS"),
  measured,
].join(" · ");

const render = (
  palette: Palette,
): string => `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="${height}" viewBox="0 0 640 ${height}" role="img" aria-labelledby="title description">
  <title id="title">Mochi output compared with handwritten JavaScript</title>
  <desc id="description">Time per operation relative to handwritten JavaScript; lower is better. ${xmlEscape(description)} Microbenchmarks, not application throughput.</desc>
  <style>
    text { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; fill: ${palette.text}; }
    .title { font-size: 20px; font-weight: 600; }
    .name { font-size: 15px; font-weight: 600; }
    .value { font-size: 13px; font-weight: 600; }
    .muted { font-size: 14px; fill: ${palette.muted}; }
    .small { font-size: 12px; fill: ${palette.muted}; }
  </style>
  <rect x="0.5" y="0.5" width="639" height="${height - 1}" rx="6" fill="${palette.background}" stroke="${palette.border}"/>
  <text x="32" y="42" class="title">Mochi output vs handwritten JavaScript</text>
  <text x="32" y="66" class="muted">Time per operation, relative to handwritten JS. Shorter is better.</text>
  <rect x="32" y="88" width="12" height="12" rx="3" fill="${palette.bun}"/>
  <text x="50" y="99" class="muted">Mochi on Bun</text>
  <rect x="156" y="88" width="12" height="12" rx="3" fill="${palette.node}"/>
  <text x="174" y="99" class="muted">Mochi on Node</text>
  <text x="${parity.toFixed(1)}" y="${top - 10}" class="small" text-anchor="middle">Handwritten JS = 1×</text>
${renderRows(palette)}
  <path d="M${barX} ${top}V${bottom}" stroke="${palette.border}"/>
  <path d="M${parity.toFixed(1)} ${top}V${bottom}" stroke="${palette.muted}" stroke-width="1.5" stroke-dasharray="6 4"/>
  <text x="32" y="${bottom + 30}" class="small">${xmlEscape(environment)} · Microbenchmarks, not app throughput</text>
</svg>
`;
syncGeneratedFile(repoPath("apps/docs/public/benchmarks.svg"), render(light), {
  regenCommand: "bun run --cwd apps/docs gen:benchmarks",
});
syncGeneratedFile(repoPath("apps/docs/public/benchmarks-dark.svg"), render(dark), {
  regenCommand: "bun run --cwd apps/docs gen:benchmarks",
});

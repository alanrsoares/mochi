// Measure Flappy Mochi and Mochi Snake in a real browser (issue #432, docs/benchmarks/games-benchmark.md).
// The script builds each game with a probe that plays it, opens it, and waits for the report:
// the time between frames, the time in the frame callback, the sound, and two pictures.
//
//   bun scripts/measure-games.ts --browser Safari
//   bun scripts/measure-games.ts --android com.android.chrome
//   options: [--game snake] [--seconds 60] [--out .cache/measure-games]
//
// On a Mac, click the page once in the first seconds: a browser gives no sound before that. The
// window must stay in front, because a browser slows a hidden page.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { parseArgs } from "node:util";

const root = join(import.meta.dir, "..");
// The games have Vite, and the root does not.
const { build } = await import(Bun.resolveSync("vite", join(root, "examples/snake")));
const { values: args } = parseArgs({
  options: {
    browser: { type: "string", default: "Safari" },
    android: { type: "string" },
    game: { type: "string" },
    seconds: { type: "string", default: "60" },
    out: { type: "string", default: join(root, ".cache/measure-games") },
  },
});

type Frame = readonly [time: number, spent: number, part: number, probe: number];
type Report = {
  readonly agent: string;
  readonly gpu: string;
  readonly canvas: readonly number[];
  readonly hides: number;
  readonly errors: readonly string[];
  readonly sound: Readonly<Record<string, number | string>>;
  readonly game: Readonly<Record<string, number>>;
  readonly frames: readonly Frame[];
  readonly shots: Readonly<Record<string, string>>;
};

const games = args.game ? [args.game] : ["flappy-mochi", "snake"];
const label = basename(args.android ?? args.browser, ".app").replaceAll(/[^\w.-]/g, "_");
mkdirSync(args.out, { recursive: true });

const probe = `globalThis.__seconds = ${Number(args.seconds)};\n${readFileSync(join(import.meta.dir, "lib/game-probe.mjs"), "utf8")}`;

/** Puts the probe in the page, and lets it read the state of Snake. */
const probePlugin = {
  name: "game-probe",
  enforce: "post",
  transformIndexHtml: () => [{ tag: "script", children: probe, injectTo: "head-prepend" }],
  transform: (code: string, id: string) => {
    if (id.endsWith("snake/src/rules.mochi"))
      return `${code}\nglobalThis.__rules = { isBlocked, nextHead };`;
    if (!id.endsWith("snake/src/store.mochi")) return undefined;
    const open = code.replace(
      "createContainer(gameOf",
      "globalThis.__snake = createContainer(gameOf",
    );
    if (open === code) throw new Error("the probe did not find the store of Snake");
    return open;
  },
};

for (const game of games)
  await build({
    root: join(root, "examples", game),
    logLevel: "error",
    plugins: [probePlugin],
    build: { outDir: join(args.out, `build-${label}`, game), emptyOutDir: true },
  });

let onReport: (r: Report) => void = () => {};
const server = Bun.serve({
  port: 0,
  hostname: "127.0.0.1",
  fetch: async (req) => {
    const path = new URL(req.url).pathname;
    if (path === "/report") {
      onReport((await req.json()) as Report);
      return new Response("ok");
    }
    if (path === "/stuck") {
      console.error(`No frames. Bring the page to the front. It is ${await req.text()}`);
      return new Response("ok");
    }
    const file = Bun.file(
      join(args.out, `build-${label}`, path.endsWith("/") ? `${path}index.html` : path),
    );
    // An isolated page has a finer clock.
    return (await file.exists())
      ? new Response(file, {
          headers: {
            "Cross-Origin-Opener-Policy": "same-origin",
            "Cross-Origin-Embedder-Policy": "require-corp",
          },
        })
      : new Response("not found", { status: 404 });
  },
});

const adb = async (...command: readonly string[]): Promise<string> => Bun.$`adb ${command}`.text();

const open = async (url: string): Promise<void> => {
  if (!args.android) {
    await Bun.$`open -a ${args.browser} ${url}`;
    return;
  }
  await adb("reverse", `tcp:${server.port}`, `tcp:${server.port}`);
  await adb(
    "shell",
    "am",
    "start",
    "-a",
    "android.intent.action.VIEW",
    "-d",
    url,
    "--es",
    "com.android.browser.application_id",
    args.android,
    args.android,
  );
  // A real touch in the warm-up, for the sound.
  await Bun.sleep(5000);
  const size = /(\d+)x(\d+)/.exec(await adb("shell", "wm", "size"));
  await adb("shell", "input", "tap", `${Number(size?.[1]) / 2}`, `${Number(size?.[2]) / 2}`);
};

const at = (sorted: readonly number[], part: number): number =>
  sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * part))] ?? 0;
const round = (n: number): number => Math.round(n * 100) / 100;

const summary = (game: string, r: Report) => {
  // The time of the probe after a frame can make the next frame late, so the result says how often.
  const gaps = r.frames.slice(1).flatMap(([time, , part], i) => {
    const before = r.frames[i];
    return before?.[2] === part ? [time - before[0]] : [];
  });
  const sortedGaps = gaps.toSorted((a, b) => a - b);
  const lateByProbe = r.frames.filter(([time, , part, own], i) => {
    const next = r.frames[i + 1];
    return next?.[2] === part && next[0] - time > 20 && own > 2;
  }).length;
  const total = gaps.reduce((sum, gap) => sum + gap, 0);
  const lateInTenSeconds = Array.from({ length: Math.ceil(total / 10000) }, (_, ten) => {
    const first = (r.frames[0]?.[0] ?? 0) + ten * 10000;
    return r.frames.filter(([time, , part], i) => {
      const next = r.frames[i + 1];
      return time >= first && time < first + 10000 && next?.[2] === part && next[0] - time > 20;
    }).length;
  });
  const spent = r.frames.map(([, ms]) => ms).toSorted((a, b) => a - b);
  return {
    game,
    agent: r.agent,
    gpu: r.gpu,
    canvas: r.canvas.join("x"),
    seconds: round(total / 1000),
    framesPerSecond: round((gaps.length * 1000) / total),
    gap: {
      p50: round(at(sortedGaps, 0.5)),
      p99: round(at(sortedGaps, 0.99)),
      max: round(at(sortedGaps, 1)),
    },
    // Longer than one frame at 60 Hz, with room for a coarse clock.
    late: gaps.filter((gap) => gap > 20).length,
    lateByProbe,
    lateInTenSeconds,
    callback: { p50: round(at(spent, 0.5)), p99: round(at(spent, 0.99)), max: round(at(spent, 1)) },
    hides: r.hides,
    sound: r.sound,
    play: r.game,
    errors: r.errors,
  };
};

let failed = false;
for (const game of games) {
  const { promise, resolve } = Promise.withResolvers<Report | undefined>();
  onReport = resolve;
  const timer = setTimeout(() => resolve(undefined), (Number(args.seconds) + 40) * 1000);
  await open(`http://localhost:${server.port}/${game}/`);
  const report = await promise;
  clearTimeout(timer);
  if (!report) {
    console.error(`${game}: no report`);
    failed = true;
    continue;
  }
  const name = join(args.out, `${label}-${game}`);
  for (const [shot, url] of Object.entries(report.shots))
    writeFileSync(`${name}-${shot}.png`, Buffer.from(url.split(",")[1] ?? "", "base64"));
  const result = summary(game, report);
  writeFileSync(`${name}.json`, `${JSON.stringify(result, null, 2)}\n`);
  console.log(JSON.stringify(result, null, 2));
}
if (args.android) await adb("reverse", "--remove", `tcp:${server.port}`);
server.stop(true);
process.exit(failed ? 1 : 0);

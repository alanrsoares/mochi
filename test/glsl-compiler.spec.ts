// A real GLSL compiler accepts what the printer gives (ADR 0284). The compiler is the
// one of an installed Chrome or Chromium: `CHROME_PATH`, or a usual place.
import { afterAll, expect, test } from "bun:test";
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";

const BROWSER = [
  process.env.CHROME_PATH ?? "",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/Applications/Chromium.app/Contents/MacOS/Chromium",
].find(existsSync);
// CI has a browser, so there the test must not skip.
const withBrowser = test.skipIf(BROWSER === undefined && !process.env.CI);

/** The shaders of each game. A file exports `vertex`, and its fragment shader with its own name. */
const GAMES = {
  "flappy-mochi": "scene mochi skewer gate lantern star flame label flakes",
  "dango-swarm": "garden bits dango mochi",
};
const PIECES = Object.entries(GAMES).flatMap(([game, names]) =>
  names.split(" ").map((name) => `${game}/src/shaders/${name}`),
);

const dir = mkdtempSync(join(tmpdir(), "mochi-glsl-"));
afterAll(() => rmSync(dir, { recursive: true, force: true, maxRetries: 5 }));

/** Runs in the page: the messages of the compiler and the linker for each program. */
const PAGE = `const gl = document.createElement("canvas").getContext("webgl2");
const compile = (kind, text) => {
  const s = gl.createShader(kind);
  gl.shaderSource(s, text);
  gl.compileShader(s);
  return s;
};
const errorOf = ([vertex, fragment]) => {
  const [v, f] = [compile(gl.VERTEX_SHADER, vertex), compile(gl.FRAGMENT_SHADER, fragment)];
  const p = gl.createProgram();
  gl.attachShader(p, v);
  gl.attachShader(p, f);
  gl.linkProgram(p);
  if (gl.getProgramParameter(p, gl.LINK_STATUS)) return "";
  return [gl.getShaderInfoLog(v), gl.getShaderInfoLog(f), gl.getProgramInfoLog(p)].join("") || "no message";
};
const out = document.createElement("pre");
out.textContent = encodeURIComponent(JSON.stringify(gl ? programs.map(errorOf) : "no WebGL 2"));
document.body.append(out);`;

/** The text of a vertex shader and of a fragment shader. */
type Pair = readonly [string, string];

/** What the compiler says about each program: "" when it is correct. */
const compilerErrors = async (programs: readonly Pair[]): Promise<unknown> => {
  if (BROWSER === undefined) throw new Error("no Chrome or Chromium: set CHROME_PATH");
  const page = join(dir, "page.html");
  const data = JSON.stringify(programs).replaceAll("<", "\\u003c");
  writeFileSync(page, `<!doctype html><body><script>const programs = ${data};\n${PAGE}</script>`);
  const browser = Bun.spawn(
    [
      BROWSER,
      "--headless",
      "--use-angle=swiftshader",
      "--enable-unsafe-swiftshader",
      "--no-first-run",
      `--user-data-dir=${join(dir, "profile")}`,
      "--dump-dom",
      `file://${page}`,
    ],
    { stdout: "pipe", stderr: "ignore" },
  );
  try {
    // The browser may stay open after it prints the page, so do not wait for its end.
    let html = "";
    for await (const part of browser.stdout.pipeThrough(new TextDecoderStream())) {
      html += part;
      const found = /<pre>([^<]*)<\/pre>/.exec(html);
      if (found) return JSON.parse(decodeURIComponent(found[1] ?? ""));
    }
    throw new Error("the browser gave no result");
  } finally {
    browser.kill();
    await browser.exited;
  }
};

withBrowser(
  "a real compiler accepts the shaders of the games",
  async () => {
    const programs = await Promise.all(
      PIECES.map(async (path): Promise<Pair> => {
        const piece = await import(`${import.meta.dir}/../examples/${path}.mochi`);
        return [piece.vertex, piece[basename(path)]];
      }),
    );
    const [vertex, fragment] = programs[0] ?? ["", ""];
    const wrong: Pair = [vertex, fragment.replace("vec3 ", "vec2 ")];
    const [control, ...errors] = (await compilerErrors([wrong, ...programs])) as string[];
    expect(control).toContain("ERROR");
    expect(Object.fromEntries(PIECES.map((name, i) => [name, errors[i]]))).toEqual(
      Object.fromEntries(PIECES.map((name) => [name, ""])),
    );
  },
  60_000,
);

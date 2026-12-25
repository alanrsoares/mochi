// A real GLSL compiler accepts what the printer gives (ADR 0284). The compiler is the
// one of an installed Chrome or Chromium: `CHROME_PATH`, or a usual place.
import { afterAll, expect, test } from "bun:test";
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

const BROWSER = [
  process.env.CHROME_PATH ?? "",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/Applications/Chromium.app/Contents/MacOS/Chromium",
].find(existsSync);
// CI has a browser, so there the test must not skip.
const withBrowser = test.skipIf(BROWSER === undefined && !process.env.CI);

const SHADERS = `${import.meta.dir}/../examples/flappy-mochi/src/shaders`;
const PIECES = ["scene", "mochi", "skewer", "gate", "lantern", "star", "flame", "label"];

const dir = mkdtempSync(join(tmpdir(), "mochi-glsl-"));
afterAll(() => rmSync(dir, { recursive: true, force: true, maxRetries: 5 }));

/** Runs in the page: the messages of the compiler and the linker for each fragment shader. */
const PAGE = `const gl = document.createElement("canvas").getContext("webgl2");
const compile = (kind, text) => {
  const s = gl.createShader(kind);
  gl.shaderSource(s, text);
  gl.compileShader(s);
  return s;
};
const errorOf = (fragment) => {
  const [v, f] = [compile(gl.VERTEX_SHADER, vertex), compile(gl.FRAGMENT_SHADER, fragment)];
  const p = gl.createProgram();
  gl.attachShader(p, v);
  gl.attachShader(p, f);
  gl.linkProgram(p);
  if (gl.getProgramParameter(p, gl.LINK_STATUS)) return "";
  return [gl.getShaderInfoLog(v), gl.getShaderInfoLog(f), gl.getProgramInfoLog(p)].join("") || "no message";
};
const out = document.createElement("pre");
out.textContent = encodeURIComponent(JSON.stringify(gl ? fragments.map(errorOf) : "no WebGL 2"));
document.body.append(out);`;

/** What the compiler says about each fragment shader: "" when it is correct. */
const compilerErrors = async (vertex: string, fragments: readonly string[]): Promise<unknown> => {
  if (BROWSER === undefined) throw new Error("no Chrome or Chromium: set CHROME_PATH");
  const page = join(dir, "page.html");
  const data = JSON.stringify([vertex, fragments]).replaceAll("<", "\\u003c");
  writeFileSync(
    page,
    `<!doctype html><body><script>const [vertex, fragments] = ${data};\n${PAGE}</script>`,
  );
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
  "a real compiler accepts the shaders of Flappy Mochi",
  async () => {
    const vertex = await readFile(`${SHADERS}/quad.vert`, "utf8");
    const texts = await Promise.all(
      PIECES.map(async (name): Promise<string> => (await import(`${SHADERS}/${name}.mochi`))[name]),
    );
    const wrong = texts[0]?.replace("vec3 ", "vec2 ") ?? "";
    const [control, ...errors] = (await compilerErrors(vertex, [wrong, ...texts])) as string[];
    expect(control).toContain("ERROR");
    expect(Object.fromEntries(PIECES.map((name, i) => [name, errors[i]]))).toEqual(
      Object.fromEntries(PIECES.map((name) => [name, ""])),
    );
  },
  60_000,
);

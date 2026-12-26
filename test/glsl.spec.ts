// A sculpted piece of Flappy Mochi, written in Mochi, as one GLSL shader (ADR 0282).
// `lantern.frag` drew the same pixels as the hand-written GLSL. After a change of the
// printer, draw both again before you accept another text.
import { expect, test } from "bun:test";
import { readFile } from "node:fs/promises";
import { buildGlslWith } from "@mochi-lang/compiler/module";

const LANTERN = `${import.meta.dir}/fixtures/lantern`;
const opts = {
  open: false,
  runtime: true,
  docs: false,
  moduleExt: ".js",
  strictEntry: false,
};

test("the lantern is one fragment shader", async () => {
  const built = buildGlslWith(`${LANTERN}/lantern.mochi`, "fragment", opts);
  expect(built._tag === "Ok" ? built.value : built.error).toBe(
    await readFile(`${LANTERN}/lantern.frag`, "utf8"),
  );
});

test("an error has the place of the code that a shader cannot use", async () => {
  const src = await readFile(`${LANTERN}/lantern.mochi`, "utf8");
  const built = buildGlslWith(`${LANTERN}/lantern.mochi`, "paint", opts);
  expect(built._tag === "Err" && built.error.map((e) => src.slice(e.start, e.end))).toEqual([
    "paint",
  ]);
});

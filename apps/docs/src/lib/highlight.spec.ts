import { expect, test } from "bun:test";
import { highlightMochiCode } from "./highlight.mochi";

test("generic angle brackets highlight as punctuation, not JSX", () => {
  const spans = highlightMochiCode("type Result<T, E> = | Ok(T) | Err(E)");
  expect(
    spans.filter((span) => span.text === "<" || span.text === ">").map((span) => span.kind),
  ).toEqual(["punctuation", "punctuation"]);
});

test("do, loop, and recur highlight as keywords", () => {
  const spans = highlightMochiCode(
    "let count = n => loop (i = 0) { i >= n ? do { i } : recur(i + 1) }",
  );
  const kinds = Object.fromEntries(
    spans
      .filter((span) => ["do", "loop", "recur"].includes(span.text))
      .map((span) => [span.text, span.kind]),
  );
  expect(kinds).toEqual({ do: "keyword", loop: "keyword", recur: "keyword" });
});

test("when highlights as keyword in switch guards and plain/function in calls", () => {
  const guardSpans = highlightMochiCode("switch x { | n when n > 0 => n | _ => 0 }");
  const whenGuard = guardSpans.find((s) => s.text === "when");
  expect(whenGuard?.kind).toBe("keyword");

  const callSpans = highlightMochiCode("when(cond, <Node />)");
  const whenCall = callSpans.find((s) => s.text === "when");
  expect(whenCall?.kind).toBe("plain");

  const importSpans = highlightMochiCode('import { when } from "./vnode"');
  const whenImport = importSpans.find((s) => s.text === "when");
  expect(whenImport?.kind).toBe("plain");

  const exportSpans = highlightMochiCode("export let when = (c, n) => c ? n : <></>");
  const whenExport = exportSpans.find((s) => s.text === "when");
  expect(whenExport?.kind).toBe("plain");

  const namespaceImportSpans = highlightMochiCode('import * as Foo from "./foo"');
  const asSpan = namespaceImportSpans.find((s) => s.text === "as");
  const fromSpan = namespaceImportSpans.find((s) => s.text === "from");
  expect(asSpan?.kind).toBe("keyword");
  expect(fromSpan?.kind).toBe("keyword");
});

test("highlights a stack-sized token stream iteratively", () => {
  const spans = highlightMochiCode(Array(12_000).fill("value").join(" "));
  expect(spans.filter((span) => span.text === "value")).toHaveLength(12_000);
  // ~0.6s uncontended, compile included; a loaded CI runner runs it 10x slower.
}, 30_000);

test("the highlighted text is the source, also with interpolation", () => {
  const sources = [
    `let a = "x \${b + 1} y \${c}" ++ "z" // note\n`,
    `let a = "a \${"b \${c} d"} e"`,
    `let a = "\${b}"`,
  ];
  for (const source of sources) {
    expect(
      highlightMochiCode(source)
        .map(({ text }) => text)
        .join(""),
    ).toBe(source);
  }
});

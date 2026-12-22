// Print a module's shape without its bodies: each top-level name with its line,
// its length and the names that use it, then the groups that call each other. A
// group cannot be split between two modules.
//
//   bun run outline:mochi packages/compiler/src/infer/infer-expr.mochi
const path = process.argv[2];
if (path === undefined) {
  console.error("usage: bun run outline:mochi <file.mochi>");
  process.exit(2);
}

type Decl = { name: string; line: number; length: number; exported: boolean; uses: Set<string> };

const lines = (await Bun.file(path).text()).split("\n");
const starts = lines.flatMap((text, i) => {
  const m = /^(export )?(?:let|type) (\w+)/.exec(text);
  return m?.[2] === undefined ? [] : [{ name: m[2], at: i, exported: m[1] !== undefined }];
});
const names = new Set(starts.map((s) => s.name));
const decls: readonly Decl[] = starts.map(({ name, at, exported }, i) => {
  const end = starts[i + 1]?.at ?? lines.length;
  const body = lines.slice(at, end).map((l) => l.replace(/\/\/.*/, ""));
  const words = new Set(body.join("\n").match(/\w+/g) ?? []);
  words.delete(name);
  return { name, line: at + 1, length: end - at, exported, uses: words.intersection(names) };
});
const byName = new Map(decls.map((d) => [d.name, d]));

const reach = (from: string, seen = new Set<string>()): ReadonlySet<string> => {
  for (const name of byName.get(from)?.uses ?? []) {
    if (seen.has(name)) continue;
    seen.add(name);
    reach(name, seen);
  }
  return seen;
};
const reached = new Map(decls.map((d) => [d.name, reach(d.name)]));

const exportedCount = decls.filter((d) => d.exported).length;
console.log(`${path}: ${lines.length} lines, ${decls.length} names, ${exportedCount} exported`);
for (const d of decls) {
  const users = decls.filter((u) => u.uses.has(d.name)).map((u) => u.name);
  const more = users.length > 6 ? ` +${users.length - 6}` : "";
  const mark = d.exported ? "*" : " ";
  console.log(`${d.line}${mark}${d.name} ${d.length} <- ${users.slice(0, 6).join(" ")}${more}`);
}

const grouped = new Set<string>();
for (const d of decls) {
  if (grouped.has(d.name)) continue;
  const group = decls.filter(
    (o) => reached.get(d.name)?.has(o.name) && reached.get(o.name)?.has(d.name),
  );
  for (const o of group) grouped.add(o.name);
  if (group.length < 2) continue;
  const size = group.reduce((n, o) => n + o.length, 0);
  console.log(`cycle (${size} lines): ${group.map((o) => o.name).join(" ")}`);
}

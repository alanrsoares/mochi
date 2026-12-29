import { describe, expect, it } from "bun:test";
import { join } from "node:path";
import type { CompilerPlugin } from "@mochi-lang/compiler/extensions";
import { tString } from "@mochi-lang/compiler/infer/types";
import { repoRoot } from "@mochi-lang/test-support";
import { languagePluginsComponent, mochiPlugin } from "@mochi-lang/vite-plugin";
import { ResultAsync } from "@onrails/result";
import type { HmrContext, Plugin, ViteDevServer } from "vite";

/**
 * Vite types hooks as `ObjectHook` (and, since Vite 8, with a `this` plugin
 * context); the plugin uses bare functions we call in unit tests, so the hooks
 * are omitted before being redeclared — an intersection would keep Vite's
 * `this`-bound signatures alongside ours.
 */
type TestPlugin = Omit<
  Plugin,
  "transform" | "resolveId" | "buildStart" | "configureServer" | "handleHotUpdate"
> & {
  resolveId: (id: string) => string | null;
  transform: (code: string, id: string) => { code: string; map: null } | null;
  buildStart: () => Promise<void>;
  configureServer: (server: ViteDevServer) => void;
  handleHotUpdate: (ctx: HmrContext) => Promise<undefined | []>;
};

const testPlugin = (...args: Parameters<typeof mochiPlugin>): TestPlugin =>
  mochiPlugin(...args) as TestPlugin;

const runtimeLanguagePlugin: CompilerPlugin = {
  name: "runtime-test",
  inferCall: (fn, _args, _origin, st) =>
    fn._tag === "ERef" && fn.name === "dynamic"
      ? { _tag: "Ok", value: { _tag: "Some", value: [tString, st] } }
      : { _tag: "Ok", value: { _tag: "None" } },
};

describe("vite-plugin-mochi", () => {
  it("finds the compiler's own `mochi:gpu` for an app without the package (ADR 0283)", () => {
    const { resolveId } = testPlugin();
    expect(resolveId("@mochi-lang/compiler/gpu")).toBe(
      join(repoRoot(import.meta.url), "packages/compiler/src/gpu/gpu.mochi"),
    );
    expect(resolveId("./gpu")).toBeNull();
  });

  it("ignores non-mochi files", () => {
    const plugin = testPlugin({ open: true });
    const result = plugin.transform("const x = 1;", "src/main.ts");
    expect(result).toBeNull();
  });

  it("compiles standard .mochi file; only source `export` reaches the emit (ADR 0052)", () => {
    const plugin = testPlugin({ open: true });
    const result = plugin.transform(
      "let hidden = 1\nexport let double = (x) => x * 2",
      "src/math.mochi",
    );
    expect(result).not.toBeNull();
    expect(result?.code).toContain("export const double = ");
    expect(result?.code).not.toContain("export const hidden");
    expect(result?.code).not.toContain("export default");
    expect(result?.code).not.toMatch(/export \{/);
  });

  it("keeps configured non-plugin transforms on the bootstrap compiler", () => {
    const plugin = testPlugin({ open: true, runtime: false });
    const result = plugin.transform("/// Answer.\nexport let answer = max(1, 2)", "src/math.mochi");
    expect(result?.code).toContain("Answer.");
    expect(result?.code).not.toContain("const max = _curry");
    expect(result?.code).toContain("max(1, 2)");
  });

  it("prepends JSX pragma header for files containing JSX elements", () => {
    const plugin = testPlugin();
    const code =
      "export let Button = (props) => <button className={props.kind}>{props.label}</button>";
    const result = plugin.transform(code, "src/Button.mochi");
    expect(result).not.toBeNull();
    expect(result?.code).toContain('import { h as _h, Fragment as _Fragment } from "preact";');
    expect(result?.code).toContain('h("button", { className: props.kind }, [props.label])');
    expect(result?.code).toContain("export const Button");
  });

  it("supports custom JSX pragma header option", () => {
    const plugin = testPlugin({ jsxPragmaHeader: 'import { h } from "custom-jsx";\n' });
    const code = `let Card = (props) => <div className="card">{props.title}</div>`;
    const result = plugin.transform(code, "src/Card.mochi");
    expect(result).not.toBeNull();
    expect(result?.code).toContain('import { h } from "custom-jsx";');
  });

  it("emits .mochi sibling imports so Vite re-enters the plugin", () => {
    const plugin = testPlugin({ open: true });
    const code = `import { BadgeShell } from "../ui/primitives"
let HeaderBadge = props => <BadgeShell>{props.label}</BadgeShell>`;
    const result = plugin.transform(code, "src/HeaderBadge.mochi");
    expect(result?.code).toMatch(
      /^import \{ h as _h, Fragment as _Fragment \} from "preact";\nconst h = [^\n]+;\nimport \{ BadgeShell \} from "\.\.\/ui\/primitives\.mochi";/,
    );
  });

  it("uses the bootstrap graph for default module imports", async () => {
    const entry = join(repoRoot(import.meta.url), "examples/modules/main.mochi");
    const result = testPlugin().transform(await Bun.file(entry).text(), entry);
    expect(result?.code).toContain('from "./geometry.mochi"');
    expect(result?.code).toContain("const circleArea = area(circle)");
  });

  it("does not mistake an extern generic binder for JSX", () => {
    const plugin = testPlugin();
    const result = plugin.transform(
      'export extern identity<T> : T -> T = "./host" "identity"',
      "src/identity.mochi",
    );

    expect(result?.code).not.toContain('from "preact"');
  });

  it("keeps bare package import specs (ADR 0015)", () => {
    const plugin = testPlugin({ open: true });
    const code = `import { useState } from "@mochi-lang/plugin-preact/hooks"
let x = useState`;
    const result = plugin.transform(code, "src/Comp.mochi");
    expect(result?.code).toContain('import { useState } from "@mochi-lang/plugin-preact/hooks";');
    expect(result?.code).not.toContain("@mochi-lang/plugin-preact/hooks.mochi");
  });

  it("still prepends h when emit text mentions import { h } in a string", () => {
    const plugin = testPlugin();
    // Docs copy once suppressed the pragma: the sniff matched a string body.
    const code = `let Row = props => <p>{"We import { h } from preact."}</p>`;
    const result = plugin.transform(code, "src/Row.mochi");
    expect(result?.code).toMatch(/^import \{ h as _h, Fragment as _Fragment \} from "preact";/);
    expect(result?.code).toContain('h("p"');
  });

  it("prepends h when a local binder named h aliases the JSX pragma", () => {
    const plugin = testPlugin();
    const code = `export let bars = [18, 34] |> map(h => <rect height={h} />)`;
    const result = plugin.transform(code, "src/Bars.mochi");
    expect(result?.code).toMatch(/^import \{ h as _h, Fragment as _Fragment \} from "preact";/);
    expect(result?.code).toContain("const _jsx = h;");
    expect(result?.code).toContain('_jsx("rect", { height: h }, [])');
  });

  it("does not re-export names already emitted by codegen (curried extern)", () => {
    const plugin = testPlugin();
    // Arity ≥ 2 extern lowers to `const f = _curry(…); export { f }` — a second
    // `export { f }` from the plugin is a Rollup duplicate-export error.
    const code = `export extern useSelect : a -> (b -> c) -> c = "@re-reduced/preact" "useSelect"`;
    const result = plugin.transform(code, "src/host.mochi");
    expect(result?.code).toContain("export { useSelect };");
    expect(result?.code.match(/export \{ useSelect \}/g)?.length).toBe(1);
  });

  it("throws SyntaxError with diagnostic message when Mochi compilation fails", () => {
    const plugin = testPlugin();
    const badCode = "let invalid = ";
    expect(() => plugin.transform(badCode, "src/bad.mochi")).toThrow(
      /Mochi compilation failed for src\/bad\.mochi:\nsrc\/bad\.mochi:1:\d+: .*\n1 \| let invalid =/,
    );
  });

  it("activates runtime plugins before transforming Mochi modules", async () => {
    const plugin = testPlugin({
      open: true,
      runtimePlugins: {
        component: languagePluginsComponent("runtime-test", [runtimeLanguagePlugin]),
      },
    });
    const code = "export let value = dynamic() + 1";

    expect(plugin.transform(code, "src/runtime.mochi")?.code).toContain("export const value");
    await plugin.buildStart();
    await plugin.buildStart();
    expect(() => plugin.transform(code, "src/runtime.mochi")).toThrow(/Mochi compilation failed/);
  });

  it("replaces watched runtime plugins before reloading the browser", async () => {
    const watched = "/project/mochi.plugins.ts";
    const events: string[] = [];
    let reloads = 0;
    const plugin = testPlugin({
      runtimePlugins: {
        component: languagePluginsComponent("runtime-test", [runtimeLanguagePlugin]),
        watch: [watched],
        reload: () => {
          reloads += 1;
          return ResultAsync.ok(languagePluginsComponent("runtime-test", [runtimeLanguagePlugin]));
        },
      },
    });
    const server = {
      watcher: { add: (file: string) => events.push(`watch:${file}`) },
      ws: { send: () => events.push("reload") },
    } as unknown as ViteDevServer;

    plugin.configureServer(server);
    await plugin.buildStart();
    await plugin.handleHotUpdate({ file: watched, server } as HmrContext);

    expect(reloads).toBe(1);
    expect(events).toEqual([`watch:${watched}`, "reload"]);
  });
});

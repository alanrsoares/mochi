import { afterAll, expect, test } from "bun:test";
import { buildWasmWith } from "@mochi-lang/compiler/module";
import { wasmImports, wasmModule } from "@mochi-lang/compiler/wasm/host";

// The exports of `net.mochi`.
type Net = {
  post: (url: string) => Promise<{ _tag: string; value?: string }>;
  events: () => string[];
  join: (url: string) => void;
  tell: (text: string) => void;
  leave: () => void;
};

const file = new URL("./fixtures/net.mochi", import.meta.url);
const nets: Record<"js" | "wasm", () => Promise<Net>> = {
  js: () => import(file.href),
  wasm: async () => {
    const built = buildWasmWith(file.pathname, {
      open: false,
      runtime: true,
      docs: false,
      moduleExt: ".js",
      strictEntry: false,
    });
    if (built._tag === "Err") throw new Error(built.error.map((e) => e.message).join("\n"));
    const module = wasmModule(built.value);
    return new WebAssembly.Instance(module, wasmImports(module)).exports as Net;
  },
};

const server = Bun.serve({
  port: 0,
  fetch: async (request, self) =>
    self.upgrade(request)
      ? undefined
      : new Response(`${request.method} ${await request.text()}`, {
          status: 201,
          headers: { "x-kind": request.headers.get("x-kind") ?? "" },
        }),
  websocket: { message: (client, data) => void client.send(`echo ${data}`) },
});
afterAll(() => server.stop(true));

const until = async (isDone: () => boolean): Promise<void> => {
  for (let i = 0; i < 200 && !isDone(); i++) await Bun.sleep(10);
};

test.each(["js", "wasm"] as const)("a request and a socket work on %s", async (backend) => {
  const net = await nets[backend]();
  const at = `127.0.0.1:${server.port}/`;
  expect(await net.post(`http://${at}`)).toEqual({ _tag: "Ok", value: "201 POST é test" });
  expect((await net.post("http://127.0.0.1:1/"))._tag).toBe("Err");

  net.join("not an address");
  net.join(`ws://${at}`);
  net.tell("too early");
  await until(() => net.events().includes("opened"));
  net.tell("hi");
  await until(() => net.events().includes("echo hi"));
  net.leave();
  await until(() => net.events().length === 4);
  net.tell("too late");
  expect(net.events()).toEqual([
    "no address",
    "opened",
    "echo hi",
    expect.stringMatching(/^closed/),
  ]);
});

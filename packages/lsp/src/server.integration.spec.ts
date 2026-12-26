import { expect, setDefaultTimeout, test } from "bun:test";

import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

setDefaultTimeout(60_000);

type LspServer = {
  readonly process: Bun.Subprocess<"pipe", "pipe", "pipe">;
  send: (message: unknown) => void;
  waitFor: (text: string) => Promise<string>;
};

type OnChunk = (chunk: Uint8Array) => void;

const readStream = async (stream: ReadableStream<Uint8Array>, onChunk: OnChunk): Promise<void> => {
  const reader = stream.getReader();
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return;
      onChunk(value);
    }
  } finally {
    reader.releaseLock();
  }
};

// One deadline per wait, not per chunk: a cold LSP spawn under parallel load
// can stay silent for over a second.
const WAIT_MS = 15_000;

const waitFor = async (
  read: () => string,
  text: string,
  wake: () => Promise<void>,
): Promise<string> => {
  const deadline = Date.now() + WAIT_MS;
  for (;;) {
    const output = read();
    if (output.includes(text)) return output;
    const left = deadline - Date.now();
    if (left <= 0)
      throw new Error(`Timed out waiting for LSP output containing ${text}: ${output}`);
    let timer: ReturnType<typeof setTimeout> | undefined;
    await Promise.race([
      wake(),
      new Promise<void>((resolve) => (timer = setTimeout(resolve, left))),
    ]);
    clearTimeout(timer);
  }
};

const startLsp = (): LspServer => {
  const child = Bun.spawn([process.execPath, "packages/lsp/src/server.ts", "--stdio"], {
    cwd: join(import.meta.dir, "../../.."),
    stdin: "pipe",
    stdout: "pipe",
    stderr: "pipe",
  });
  let output = "";
  const waiters: Array<() => void> = [];
  const decoder = new TextDecoder();
  const append = (chunk: Uint8Array): void => {
    output += decoder.decode(chunk, { stream: true });
    for (const waiter of waiters.splice(0)) waiter();
  };
  void readStream(child.stdout, append);
  void readStream(child.stderr, append);
  return {
    process: child,
    send: (message) => {
      const body = JSON.stringify(message);
      child.stdin.write(`Content-Length: ${Buffer.byteLength(body)}\r\n\r\n${body}`);
    },
    waitFor: (text) =>
      waitFor(
        () => output,
        text,
        () =>
          new Promise((resolve) => {
            waiters.push(resolve);
          }),
      ),
  };
};

test("watched plugin manifests reload diagnostics without an LSP restart", async () => {
  const root = mkdtempSync(join(import.meta.dir, ".server-plugins-"));
  const manifest = join(root, "mochi.plugins.mjs");
  const source = join(root, "app.mochi");
  const uri = pathToFileURL(source).href;
  const server = startLsp();
  try {
    writeFileSync(manifest, "export default [];\n");
    writeFileSync(source, "let value = dynamic() + 1\n");
    server.send({
      jsonrpc: "2.0",
      id: 1,
      method: "initialize",
      params: {
        rootUri: pathToFileURL(root).href,
        capabilities: { workspace: {} },
        initializationOptions: { loadProjectPlugins: true, workspaceRoots: [root] },
      },
    });
    await server.waitFor('"id":1');
    server.send({ jsonrpc: "2.0", method: "initialized", params: {} });
    server.send({
      jsonrpc: "2.0",
      method: "textDocument/didOpen",
      params: {
        textDocument: { uri, languageId: "mochi", version: 1, text: "let value = dynamic() + 1\n" },
      },
    });
    server.send({
      jsonrpc: "2.0",
      method: "textDocument/didChange",
      params: {
        textDocument: { uri, version: 2 },
        contentChanges: [{ text: "let value = dynamic() + 1\n" }],
      },
    });
    await server.waitFor("unbound variable 'dynamic'");

    writeFileSync(
      manifest,
      [
        'import { tString } from "@mochi-lang/compiler/infer/types";',
        "export default [{",
        '  name: "dynamic-as-string",',
        "  inferCall: (fn, _args, _origin, st) =>",
        '    fn._tag === "ERef" && fn.name === "dynamic"',
        '      ? { _tag: "Ok", value: { _tag: "Some", value: [tString, st] } }',
        '      : { _tag: "Ok", value: { _tag: "None" } },',
        "}];",
        "",
      ].join("\n"),
    );
    server.send({
      jsonrpc: "2.0",
      method: "workspace/didChangeWatchedFiles",
      params: { changes: [{ uri: pathToFileURL(manifest).href, type: 2 }] },
    });
    await server.waitFor("cannot unify number with string");
  } finally {
    server.process.kill();
    await server.process.exited;
    rmSync(root, { recursive: true, force: true });
  }
});

test("unused local bindings publish LSP warnings", async () => {
  const root = mkdtempSync(join(import.meta.dir, ".server-unused-"));
  const source = join(root, "app.mochi");
  const uri = pathToFileURL(source).href;
  const server = startLsp();
  try {
    const text = "let f = unused => 1\n";
    writeFileSync(source, text);
    server.send({
      jsonrpc: "2.0",
      id: 1,
      method: "initialize",
      params: { rootUri: pathToFileURL(root).href, capabilities: {} },
    });
    await server.waitFor('"id":1');
    server.send({ jsonrpc: "2.0", method: "initialized", params: {} });
    server.send({
      jsonrpc: "2.0",
      method: "textDocument/didOpen",
      params: { textDocument: { uri, languageId: "mochi", version: 1, text } },
    });
    const output = await server.waitFor("unused local binding 'unused'");
    expect(output).toContain('"severity":2');
    expect(output).toContain('"code":"unused-local"');
  } finally {
    server.process.kill();
    await server.process.exited;
    rmSync(root, { recursive: true, force: true });
  }
});

test("closing a document retracts its diagnostics", async () => {
  const root = mkdtempSync(join(import.meta.dir, ".server-close-"));
  const source = join(root, "app.mochi");
  const uri = pathToFileURL(source).href;
  const server = startLsp();
  try {
    const text = "let n = nope\n";
    writeFileSync(source, text);
    server.send({
      jsonrpc: "2.0",
      id: 1,
      method: "initialize",
      params: { rootUri: pathToFileURL(root).href, capabilities: {} },
    });
    await server.waitFor('"id":1');
    server.send({ jsonrpc: "2.0", method: "initialized", params: {} });
    server.send({
      jsonrpc: "2.0",
      method: "textDocument/didOpen",
      params: { textDocument: { uri, languageId: "mochi", version: 7, text } },
    });
    const published = await server.waitFor("unbound variable 'nope'");
    // The batch carries the buffer version it describes, so a client can drop
    // a batch that an in-flight edit has already superseded.
    expect(published).toContain('"version":7');

    server.send({
      jsonrpc: "2.0",
      method: "textDocument/didClose",
      params: { textDocument: { uri } },
    });
    const cleared = await server.waitFor('"diagnostics":[]');
    expect(cleared).toContain(uri);
  } finally {
    server.process.kill();
    await server.process.exited;
    rmSync(root, { recursive: true, force: true });
  }
});

test("code actions answer for the requested range, not the whole file", async () => {
  const root = mkdtempSync(join(import.meta.dir, ".server-actions-"));
  const source = join(root, "app.mochi");
  const uri = pathToFileURL(source).href;
  const server = startLsp();
  try {
    // Two did-you-mean diagnostics, on their own lines.
    const text = "let count = 1\nlet alpha = 2\nlet a = coun\nlet b = alphb\n";
    writeFileSync(source, text);
    server.send({
      jsonrpc: "2.0",
      id: 1,
      method: "initialize",
      params: { rootUri: pathToFileURL(root).href, capabilities: {} },
    });
    await server.waitFor('"id":1');
    server.send({ jsonrpc: "2.0", method: "initialized", params: {} });
    server.send({
      jsonrpc: "2.0",
      method: "textDocument/didOpen",
      params: { textDocument: { uri, languageId: "mochi", version: 1, text } },
    });
    await server.waitFor("did you mean 'count'?");
    server.send({
      jsonrpc: "2.0",
      id: 2,
      method: "textDocument/codeAction",
      params: {
        textDocument: { uri },
        // The `coun` on line 3 (0-based line 2).
        range: {
          start: { line: 2, character: 8 },
          end: { line: 2, character: 12 },
        },
        context: { diagnostics: [] },
      },
    });
    const response = await server.waitFor('"id":2');
    const body = response.slice(response.indexOf('"id":2'));
    expect(body).toContain('"count"');
    expect(body).not.toContain('"alpha"');
  } finally {
    server.process.kill();
    await server.process.exited;
    rmSync(root, { recursive: true, force: true });
  }
});

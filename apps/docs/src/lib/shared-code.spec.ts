import { expect, test } from "bun:test";
import { unwrapOk } from "@onrails/result";
import { decodeSharedCode, encodeSharedCode, isSharedCodeWithinLimits } from "./shared-code.mochi";

// Its base64 has each character that base64url changes, and more than one of each.
const source = `let greet = "?>?>?>~~~ÿÿÿ🍡" ++ name\n`.repeat(50);

test("a link holds the source as gzip in base64url", async () => {
  const encoded = unwrapOk(await encodeSharedCode(source)());
  expect(encoded).toMatch(/^z:[\w-]+$/);
  const zipped = Buffer.from(encoded.slice(2), "base64url");
  expect(new TextDecoder().decode(Bun.gunzipSync(zipped))).toBe(source);
  expect(await decodeSharedCode(encoded)()).toEqual({ _tag: "Ok", value: source });
  expect(isSharedCodeWithinLimits(encoded, source)).toBe(true);
});

test("a link of plain bytes and a link from an old version decode", async () => {
  const plain = Buffer.from(source).toString("base64url");
  expect(plain).toMatch(/-.*-/);
  expect(plain).toMatch(/_.*_/);
  expect(await decodeSharedCode(`b:${plain}`)()).toEqual({ _tag: "Ok", value: source });
  expect(await decodeSharedCode(encodeURIComponent(source))()).toEqual({
    _tag: "Ok",
    value: source,
  });
  expect(await decodeSharedCode("100%")()).toEqual({ _tag: "Ok", value: "100%" });
});

test("a damaged link is an error", async () => {
  for (const damaged of ["z:AAAA", "z:*", "b:*"])
    expect((await decodeSharedCode(damaged)())._tag).toBe("Err");
});

// ADR 0090's stage-1 guard: the executable bootstrap seed must emit a complete
// TypeScript graph that `tsc --strict` accepts. The default test suite excludes
// this north-star check; `test:full` and `check:full` run it.
import { expect, test } from "bun:test";
import { BOOTSTRAP_BUILD_HOOK_MS } from "@mochi-lang/test-support/bootstrap";
import { bootstrapSelfTsc, webTsc } from "../scripts/bootstrap-self-tsc";

test(
  "the bootstrap seed emits strict-clean TypeScript",
  async () => {
    const { total, byCode } = await bootstrapSelfTsc();
    expect({ total, byCode }).toEqual({ total: 0, byCode: {} });
    // A cold cache adds the typed graph build (shared with `seed:check`) to this
    // compiler-sized `tsc` process; lower-core CI runners need the build budget.
  },
  BOOTSTRAP_BUILD_HOOK_MS,
);

test(
  "the browser bindings emit strict-clean TypeScript",
  async () => {
    const { total, errors } = await webTsc();
    expect({ total, errors }).toEqual({ total: 0, errors: [] });
  },
  BOOTSTRAP_BUILD_HOOK_MS,
);

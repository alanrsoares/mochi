#!/usr/bin/env bash
# Runs the release binaries on a small program, in a folder outside the repo.
#   scripts/smoke-release.sh <folder with the binaries> <expected version>
set -euo pipefail
bin=$(cd "$1" && pwd)
version=$2
ext=""
[ -f "$bin/mochi.exe" ] && ext=".exe"
mochi="$bin/mochi$ext"
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
cd "$work"

expect() { # <name> <wanted exit code> <wanted output> <command...>
  local name=$1 code=$2 wanted=$3 actual status=0
  shift 3
  actual=$("$@") || status=$?
  [ "$status" = "$code" ] && [ "$actual" = "$wanted" ] || {
    printf 'FAIL %s\n  wanted (exit %s): %s\n  actual (exit %s): %s\n' "$name" "$code" "$wanted" "$status" "$actual" >&2
    exit 1
  }
  echo "ok   $name"
}

expect "mochi --version" 0 "mochi $version" "$mochi" --version
expect "mochi-lsp --version" 0 "mochi-lsp $version" "$bin/mochi-lsp$ext" --version

echo 'export let double = x => x * 2' > lib.mochi
cat > main.mochi <<'M'
import { double } from "./lib.mochi"
type Shape = Circle(number) | Square(number)
let area = s => switch s { | Circle(r) => 3 * r * r | Square(a) => a * a }
export let total = (n: number) => double(n) + area(Square(n))
M
echo '{"type":"module"}' > package.json
echo 'import { total } from "./main.js"; console.log(total(3));' > run.js
"$mochi" build main.mochi
expect "JS output runs" 0 "15" node run.js

"$mochi" build --emit=wasm main.mochi
cat > run-wasm.js <<'J'
import { readFileSync } from "node:fs";
const imports = { "mochi:global:Math": Math };
const { instance } = await WebAssembly.instantiate(readFileSync("main.wasm"), imports);
console.log(instance.exports.total(3));
J
expect "wasm output runs" 0 "15" node run-wasm.js

echo 'import { x } from "./nope.mochi"
export let y = x' > lost.mochi
"$mochi" ts lost.mochi > /dev/null 2>&1 && { echo "FAIL ts accepts an unresolved import" >&2; exit 1; }
# The CLI formats with Biome when it is on PATH, which drops the parentheses.
ts_output() { "$mochi" ts lib.mochi | tr -d '\r' | sed -e '/^$/d' -e 's/=> (\(.*\));$/=> \1;/'; }
expect "TS output" 0 "export const double: (x: number) => number = (x: number) => x * 2;" ts_output

# The binary cannot run the script of a Biome package in the project.
mkdir -p node_modules/@biomejs/biome/bin
echo '{"name":"@biomejs/biome","version":"2.0.0"}' > node_modules/@biomejs/biome/package.json
echo "#!/usr/bin/env node
throw new Error('not this one')" > node_modules/@biomejs/biome/bin/biome
expect "TS output in a project with Biome" 0 "export const double: (x: number) => number = (x: number) => x * 2;" ts_output
"$mochi" build main.mochi
expect "JS output in a project with Biome" 0 "15" node run.js
rm -r node_modules

# A type from another folder: its import needs `/` on Windows too.
mkdir -p shapes app
echo 'export type Side = Side(number)
export let one = Side(1)' > shapes/side.mochi
echo 'import { one } from "../shapes/side.mochi"
export let sides = (n: number) => [one]' > app/sides.mochi
"$mochi" build --emit=ts app/sides.mochi
expect "TS type import" 0 'import type { Side } from "../shapes/side";' grep "import type" app/sides.ts

# The binary has the source of `mochi:gpu` inside (ADR 0283).
echo 'import { Vec2, dot, v2 } from "mochi:gpu"
let square = (p: Vec2) => dot(p, p)
export let total = (n: number) => square(v2(n, 1))' > main.mochi
"$mochi" build main.mochi
expect "mochi:gpu JS output runs" 0 "10" node run.js
"$mochi" build --emit=ts main.mochi
expect "mochi:gpu type import" 0 'import type { Vec2 } from "./mochi-gpu";' grep "import type { Vec2" main.ts
"$mochi" build --emit=wasm main.mochi
expect "mochi:gpu wasm output runs" 0 "10" node run-wasm.js

echo 'let x: number = "s"' > bad.mochi
type_error() { "$mochi" bad.mochi 2>&1; }
expect "type error" 1 'bad.mochi:1:17: cannot unify "s" with number
1 | let x: number = "s"
  |                 ^^^' type_error

# A project from `mochi init` has both `bunfig.toml` and can have `mochi.plugins.ts` (#491).
"$mochi" init proj > /dev/null
echo 'export default [];' > proj/mochi.plugins.ts
expect "mochi check with mochi.plugins.ts and bunfig.toml" 0 "" bash -c 'cd proj && "$1" check greeting.mochi' _ "$mochi"

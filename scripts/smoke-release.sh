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

expect() { # <name> <wanted> <actual>
  [ "$2" = "$3" ] || { printf 'FAIL %s\n  wanted: %s\n  actual: %s\n' "$1" "$2" "$3" >&2; exit 1; }
  echo "ok   $1"
}

expect "mochi --version" "mochi $version" "$("$mochi" --version)"
expect "mochi-lsp --version" "mochi-lsp $version" "$("$bin/mochi-lsp$ext" --version)"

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
expect "JS output runs" "15" "$(node run.js)"

"$mochi" build --emit=wasm main.mochi
cat > run-wasm.js <<'J'
import { readFileSync } from "node:fs";
const { instance } = await WebAssembly.instantiate(readFileSync("main.wasm"));
console.log(instance.exports.total(3));
J
expect "wasm output runs" "15" "$(node run-wasm.js)"

"$mochi" ts main.mochi > /dev/null 2>&1 && { echo "FAIL ts accepts an unresolved import" >&2; exit 1; }
expect "TS output" "export const double: (x: number) => number = (x: number) => (x * 2);" \
  "$("$mochi" ts lib.mochi | tr -d '\r' | sed '/^$/d')"

echo 'let x: number = "s"' > bad.mochi
expect "type error" 'bad.mochi:1:8: cannot unify "s" with number' "$("$mochi" bad.mochi 2>&1 || true)"

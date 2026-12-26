/** Types for `?wasm` imports. Add `"@mochi-lang/vite-plugin/client"` to `types` in `tsconfig.json`. */
declare module "*.mochi?wasm" {
  /** Starts the module. `imports` has the functions of each `extern` from a file or a package. */
  const init: (imports?: WebAssembly.Imports) => Promise<WebAssembly.Instance>;
  export default init;
}

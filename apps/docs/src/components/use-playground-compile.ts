/**
 * Compile orchestration: owns the worker-backed compiler's lifecycle, the
 * stale-result sequence guard, and the debounced auto-run. One interface —
 * `{ …emit, problems, compiling, evaluate }` — so races and fallbacks are
 * testable without the editor UI.
 */
import { useCallback, useEffect, useRef, useState } from "preact/hooks";
import { createPlaygroundCompiler } from "../lib/playground/compiler";
import type { Problem } from "../lib/playground/problem.mochi";
import { formatStatus, type PlaygroundStatus } from "../lib/playground/status.mochi";

const COMPILE_DEBOUNCE_MS = 280;

export type PlaygroundCompile = {
  outputJs: string;
  outputTs: string;
  outputDts: string;
  outputWasm: string;
  outputSource: string | null;
  problems: Problem[];
  compileMs: number | null;
  compiling: boolean;
  evaluate: (source: string) => void;
};

export function usePlaygroundCompile(
  code: string,
  autoRun: boolean,
  bootstrapped: boolean,
): PlaygroundCompile {
  const [outputJs, setOutputJs] = useState("");
  const [outputTs, setOutputTs] = useState("");
  const [outputDts, setOutputDts] = useState("");
  const [outputWasm, setOutputWasm] = useState("");
  const [outputSource, setOutputSource] = useState<string | null>(null);
  const [problems, setProblems] = useState<Problem[]>([]);
  const [compileMs, setCompileMs] = useState<number | null>(null);
  const [compiling, setCompiling] = useState(false);
  const compileSeq = useRef(0);
  const compilerRef = useRef(createPlaygroundCompiler());

  useEffect(() => {
    const compiler = compilerRef.current;
    return () => compiler.dispose();
  }, []);

  const evaluate = useCallback((source: string) => {
    compileSeq.current += 1;
    const seq = compileSeq.current;
    setCompiling(true);
    void compilerRef.current
      .compile(source)()
      .then((result) => {
        if (seq !== compileSeq.current) return;
        setCompiling(false);
        if (result._tag === "Ok") {
          setProblems([]);
          setOutputSource(source);
          setOutputJs(result.value.js);
          setOutputTs(result.value.ts);
          setOutputDts(result.value.dts);
          setOutputWasm(result.value.wasm);
          setCompileMs(result.value.ms);
          return;
        }
        setOutputSource(null);
        setOutputJs("");
        setOutputTs("");
        setOutputDts("");
        setOutputWasm("");
        setCompileMs(result.error.ms);
        setProblems(result.error.problems);
      });
  }, []);

  // Debounced autorun compile.
  useEffect(() => {
    if (!bootstrapped || !autoRun) return;
    const id = window.setTimeout(() => evaluate(code), COMPILE_DEBOUNCE_MS);
    return () => window.clearTimeout(id);
  }, [autoRun, bootstrapped, code, evaluate]);

  return {
    outputJs,
    outputTs,
    outputDts,
    outputWasm,
    outputSource,
    problems,
    compileMs,
    compiling,
    evaluate,
  };
}

export type { PlaygroundStatus };

export const playgroundStatus = (
  compiling: boolean,
  compileMs: number | null,
  ok: boolean,
): PlaygroundStatus =>
  compileMs === null
    ? formatStatus(compiling, { ok })
    : formatStatus(compiling, { timing: compileMs.toFixed(1), ok });

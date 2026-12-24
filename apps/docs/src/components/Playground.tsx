import type { Diagnostic } from "@mochi/compiler";
import { lineCol } from "@mochi/compiler/span";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import { presetEntries } from "../lib/playground/presets.mochi";
import { clearPreview, renderPreview } from "../lib/playground/preview";
import {
  markedRun,
  persistAutorun,
  readAutorun,
  takeUnfinishedRun,
} from "../lib/playground/session.mochi";
import { EditorInput, EditorMirror, PaneTab } from "../ui/primitives.mochi";
import { HighlightedCode } from "./HighlightedCode.mochi";
import { Icon } from "./Icon";
import { PlaygroundProblems, type Problem } from "./PlaygroundProblems.mochi";
import { PlaygroundExamples, PlaygroundRight } from "./PlaygroundRight.mochi";
import { PlaygroundView } from "./PlaygroundView.mochi";
import { playgroundStatus, usePlaygroundCompile } from "./use-playground-compile";
import { usePlaygroundSource } from "./use-playground-source.mochi";

/** `text-xs` (12px) × `leading-relaxed` (1.625); replaced by measured value. */
const EDITOR_LINE_HEIGHT = 19.5;
/** Editor `p-4` top padding — active-line bar + gutter share it. */
const EDITOR_PAD_TOP = 16;

type RightTab = "preview" | "code" | "problems";
type EmitTarget = "js" | "ts" | "dts" | "wasm";

const EMIT_TARGETS = [
  {
    id: "js",
    label: "JavaScript",
    lang: "js",
    file: "app.js",
    detail: "JavaScript executed by the preview.",
  },
  {
    id: "ts",
    label: "TypeScript",
    lang: "ts",
    file: "app.ts",
    detail: "TypeScript with inferred annotations.",
  },
  {
    id: "dts",
    label: "Declarations",
    lang: "ts",
    file: "app.d.mochi.ts",
    detail: "The inferred types available to TypeScript consumers.",
  },
  {
    id: "wasm",
    label: "WebAssembly",
    lang: "js",
    file: "app.wasm",
    detail: "The WasmGC module's size, imports and exports, and each no-argument export run on it.",
  },
] as const;

const RESULT_VIEWS = [
  { id: "preview", label: "Preview", icon: "play" },
  { id: "code", label: "Generated code", icon: "code" },
  { id: "problems", label: "Problems", icon: "circle-alert" },
] as const;

const SPLIT_MIN = 30;
const SPLIT_MAX = 70;
const clampSplit = (pct: number): number => Math.min(SPLIT_MAX, Math.max(SPLIT_MIN, pct));

const problemOf = (d: Diagnostic, code: string): Problem => {
  const at = d.span ? lineCol(code, d.span.start) : null;
  return {
    message: d.message,
    where: at ? `Line ${at.line}, column ${at.col}` : "",
    notes: [
      ...(d.help ? [d.help] : []),
      ...(d.suggestions ?? []).map((s) => s.title ?? `Replace with ${s.replaceWith}`),
    ],
    start: d.span?.start ?? 0,
    end: d.span?.end ?? 0,
  };
};

const diagSpans = (diags: readonly Diagnostic[]): { start: number; end: number }[] =>
  diags.flatMap((d) => (d.span ? [{ start: d.span.start, end: d.span.end }] : []));

export function Playground() {
  const source = usePlaygroundSource();
  const { code, setCode, replaceCode, bootstrapped, syncShareUrl } = source;
  const draft = source.draft._tag === "Some" ? source.draft.value : null;
  const [unfinished] = useState(takeUnfinishedRun);
  const [autoRun, setAutoRun] = useState(() => !unfinished && readAutorun());
  const {
    outputJs,
    outputTs,
    outputDts,
    outputWasm,
    outputSource,
    diagnostics,
    compileMs,
    compiling,
    evaluate,
  } = usePlaygroundCompile(code, autoRun, bootstrapped);
  const [activeTab, setActiveTab] = useState<RightTab>("preview");
  const [emitTarget, setEmitTarget] = useState<EmitTarget>("js");
  const [copyNotice, setCopyNotice] = useState("");
  const copySeq = useRef(0);
  const [shareCopied, setShareCopied] = useState(false);
  const [formatNotice, setFormatNotice] = useState(false);
  const [splitPct, setSplitPct] = useState(50);
  const [mobilePane, setMobilePane] = useState<"code" | "result">("code");
  const previewRef = useRef<HTMLElement>(null);
  const splitRef = useRef<HTMLDivElement>(null);
  const editorRef = useRef<HTMLTextAreaElement>(null);
  const mirrorRef = useRef<HTMLPreElement>(null);
  const gutterRef = useRef<HTMLPreElement>(null);
  /** Escape was the last key, so Tab leaves the editor. */
  const tabLeaves = useRef(false);
  const [activeLine, setActiveLine] = useState(1);
  const [scrollTop, setScrollTop] = useState(0);
  const [lineHeight, setLineHeight] = useState(EDITOR_LINE_HEIGHT);

  const lineCount = code.split("\n").length;
  const gutterText = Array.from({ length: lineCount }, (_, i) => i + 1).join("\n");

  const syncCursor = useCallback((el: HTMLTextAreaElement) => {
    const before = el.value.slice(0, el.selectionStart);
    let line = 1;
    for (let i = 0; i < before.length; i++) if (before[i] === "\n") line++;
    setActiveLine(line);
  }, []);

  // Measure the real line box once mounted so the active-line bar lines up
  // regardless of font metrics; fall back to the Tailwind `leading-relaxed` guess.
  useLayoutEffect(() => {
    const el = editorRef.current;
    if (!el) return;
    const measured = Number.parseFloat(getComputedStyle(el).lineHeight);
    if (Number.isFinite(measured) && measured > 0) setLineHeight(measured);
  }, []);

  useEffect(() => {
    persistAutorun(autoRun);
  }, [autoRun]);

  useEffect(() => {
    ++copySeq.current;
    setCopyNotice("");
  }, [outputJs, outputTs, outputDts, emitTarget]);

  // Keep preview host mounted; imperative render survives parent re-renders.
  useLayoutEffect(() => {
    const el = previewRef.current;
    if (!el) return;
    if (diagnostics.length > 0 || activeTab !== "preview" || !outputJs) {
      clearPreview(el);
      return;
    }
    markedRun(() => renderPreview(el, outputJs));
    return () => clearPreview(el);
  }, [diagnostics, activeTab, outputJs]);

  const handleFormat = useCallback(async () => {
    const { format } = await import("@mochi/dx/format");
    const formatted = format(code);
    if (formatted._tag === "Err") return;
    setCode(formatted.value);
    setFormatNotice(true);
    setTimeout(() => setFormatNotice(false), 1800);
  }, [code, setCode]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      if (e.key === "e" || e.key === "E" || e.key === "Enter") {
        e.preventDefault();
        evaluate(code);
      } else if (e.key === "s" || e.key === "S") {
        e.preventDefault();
        void handleFormat();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [code, evaluate, handleFormat]);

  const handleShare = () => {
    void (async () => {
      await syncShareUrl(code)();
      try {
        await navigator.clipboard.writeText(window.location.href);
        setShareCopied(true);
        setTimeout(() => setShareCopied(false), 2000);
      } catch {
        setShareCopied(false);
      }
    })();
  };

  const handlePresetSelect = (e: Event) => {
    const key = (e.target as HTMLSelectElement).value;
    const next = presetEntries.find(([k]) => k === key)?.[1].code ?? draft;
    if (next === null) return;
    replaceCode(next);
    setActiveTab("preview");
    setMobilePane("result");
  };

  const goToProblem = ({ start, end }: Problem): void => {
    setMobilePane("code");
    // After the render that shows the editor on a phone.
    requestAnimationFrame(() => {
      const el = editorRef.current;
      if (!el) return;
      el.focus();
      el.setSelectionRange(start, end);
      el.scrollTop = (lineCol(code, start).line - 1) * lineHeight - el.clientHeight / 2;
      syncCursor(el);
    });
  };

  const problemCount = diagnostics.length;
  const errorSpans = diagSpans(diagnostics);
  const statusOk = diagnostics.length === 0;
  const { text: statusText, state: statusState } = playgroundStatus(compiling, compileMs, statusOk);
  const tabs = RESULT_VIEWS.map((tab, index) => (
    <PaneTab
      key={tab.id}
      id={`result-tab-${tab.id}`}
      role="tab"
      aria-selected={activeTab === tab.id}
      aria-controls="result-panel"
      tabIndex={activeTab === tab.id ? 0 : -1}
      onClick={() => setActiveTab(tab.id)}
      onKeyDown={(event: KeyboardEvent) => {
        const next =
          event.key === "ArrowRight"
            ? (index + 1) % RESULT_VIEWS.length
            : event.key === "ArrowLeft"
              ? (index + RESULT_VIEWS.length - 1) % RESULT_VIEWS.length
              : event.key === "Home"
                ? 0
                : event.key === "End"
                  ? RESULT_VIEWS.length - 1
                  : null;
        if (next === null) return;
        event.preventDefault();
        const view = RESULT_VIEWS[next]!;
        setActiveTab(view.id);
        document.getElementById(`result-tab-${view.id}`)?.focus();
      }}
      $active={activeTab === tab.id ? "on" : "off"}
      className="px-2.5 focus-visible:outline-2 focus-visible:outline-fur focus-visible:outline-offset-[-2px] sm:px-3"
    >
      <Icon name={tab.icon} className="hidden size-3.5 shrink-0 sm:block" />
      {tab.label}
      {tab.id === "problems" && problemCount > 0 ? (
        <span className="rounded bg-fur/15 px-1.5 text-fur-deep">{problemCount}</span>
      ) : null}
    </PaneTab>
  ));

  const outputHost = (
    <div className={activeTab === "preview" ? "block" : "hidden"}>
      <div className="border-line border-b px-4 py-4 sm:px-6">
        <h2 className="font-semibold text-sm">Live preview</h2>
        <p className="mt-1 text-mute text-xs">
          The UI bound to <code>app</code>, including Task results.
        </p>
      </div>
      {diagnostics.length > 0 ? (
        <div className="space-y-3 px-4 py-6 sm:px-6">
          <p className="font-semibold text-sm">Fix the source to see its result.</p>
          <button
            type="button"
            className="text-fur-deep text-sm underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-fur"
            onClick={() => setActiveTab("problems")}
          >
            View {problemCount} {problemCount === 1 ? "problem" : "problems"}
          </button>
        </div>
      ) : !outputJs ? (
        <p className="px-4 py-6 text-mute text-sm" role="status">
          {compiling ? "Compiling your source…" : "Run your source to see its result."}
        </p>
      ) : null}
      <section
        ref={previewRef}
        className={statusOk && outputJs ? "min-h-48 overflow-auto bg-foam p-4 sm:p-6" : "hidden"}
        aria-label="Live preview"
        aria-live="polite"
      />
    </div>
  );

  const emits: Record<EmitTarget, string> = {
    js: outputJs,
    ts: outputTs,
    dts: outputDts,
    wasm: outputWasm,
  };
  const target = EMIT_TARGETS.find((t) => t.id === emitTarget)!;
  const generated = emits[emitTarget];
  const copyGenerated = async (): Promise<void> => {
    const seq = ++copySeq.current;
    try {
      await navigator.clipboard.writeText(generated);
      if (seq === copySeq.current) setCopyNotice("Copied");
    } catch {
      if (seq === copySeq.current) setCopyNotice("Could not copy. Select the code to copy it.");
    }
  };

  const activePane =
    activeTab === "code" ? (
      <div>
        <div className="space-y-2 border-line border-b px-4 py-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="flex items-center gap-2 text-sm">
              <span className="sr-only">Generated code format</span>
              <select
                aria-label="Generated code format"
                value={emitTarget}
                onChange={(event) => {
                  ++copySeq.current;
                  setCopyNotice("");
                  setEmitTarget(event.currentTarget.value as EmitTarget);
                }}
                className="rounded-lg border border-line bg-foam px-2 py-1.5 text-base text-ink focus-visible:outline-2 focus-visible:outline-fur sm:text-sm"
              >
                {EMIT_TARGETS.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.label}
                  </option>
                ))}
              </select>
              <span className="font-mono text-mute text-xs">{target.file}</span>
            </label>
            <button
              type="button"
              disabled={!generated}
              onClick={() => void copyGenerated()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-line px-2.5 py-1.5 text-sm hover:bg-peach focus-visible:outline-2 focus-visible:outline-fur disabled:opacity-40"
              aria-label="Copy generated code"
            >
              <Icon name={copyNotice === "Copied" ? "check" : "copy"} className="size-3.5" />
              {copyNotice === "Copied" ? "Copied" : "Copy"}
            </button>
          </div>
          <p className="text-mute text-xs">{target.detail}</p>
          {copyNotice ? (
            <p role="status" className="text-mute text-xs">
              {copyNotice}
            </p>
          ) : null}
        </div>
        {generated ? (
          <pre className="m-0 overflow-auto whitespace-pre bg-foam p-4 font-mono text-xs leading-5 [&>code]:min-w-max">
            <HighlightedCode
              code={generated}
              lang={target.lang}
              errorSpans={[]}
              lineHeightPx={20}
            />
          </pre>
        ) : (
          <p role="status" className="px-4 py-6 text-mute text-sm">
            {compiling
              ? "Compiling your source…"
              : diagnostics.length
                ? "Generated code is unavailable until the source compiles."
                : "Run your source to generate code."}
          </p>
        )}
      </div>
    ) : activeTab === "problems" ? (
      <PlaygroundProblems
        problems={diagnostics.map((d) => problemOf(d, code))}
        hasRun={compileMs !== null}
        onSelect={goToProblem}
      />
    ) : null;

  return (
    <PlaygroundView
      autoRun={autoRun}
      formatNotice={formatNotice}
      shareCopied={shareCopied}
      compiling={compiling}
      statusState={statusState}
      statusText={statusText}
      onToggleAutoRun={() => setAutoRun((v) => !v)}
      onRun={() => {
        evaluate(code);
        if (!window.matchMedia("(min-width: 1024px)").matches) setMobilePane("result");
      }}
      onFormat={() => void handleFormat()}
      onShare={handleShare}
      body={
        <>
          <div
            className="grid shrink-0 grid-cols-2 border-line border-b-2 bg-peach lg:hidden"
            role="tablist"
            aria-label="Editor or result"
          >
            <PaneTab
              className="flex justify-center"
              role="tab"
              aria-selected={mobilePane === "code"}
              onClick={() => setMobilePane("code")}
              $active={mobilePane === "code" ? "on" : "off"}
            >
              <Icon name="code" className="size-3.5 shrink-0" />
              Code
            </PaneTab>
            <PaneTab
              className="flex justify-center"
              role="tab"
              aria-selected={mobilePane === "result"}
              onClick={() => setMobilePane("result")}
              $active={mobilePane === "result" ? "on" : "off"}
            >
              <Icon name="panel-right" className="size-3.5 shrink-0" />
              Result
            </PaneTab>
          </div>
          <div ref={splitRef} className="flex min-h-0 flex-1 flex-col lg:flex-row">
            <div
              className={`${mobilePane === "code" ? "flex" : "hidden"} min-h-0 min-w-0 flex-1 flex-col border-line lg:flex lg:w-(--split) lg:flex-none lg:border-r-2`}
              style={{ ["--split" as string]: `${splitPct}%` }}
            >
              <div className="relative flex min-h-0 flex-1 overflow-hidden bg-foam">
                <pre
                  ref={gutterRef}
                  aria-hidden="true"
                  className="m-0 select-none overflow-hidden whitespace-pre border-line border-r px-2 py-4 text-right font-mono text-2xs text-mute"
                  style={{ lineHeight: `${lineHeight}px` }}
                >
                  {gutterText}
                </pre>
                <div className="relative min-w-0 flex-1">
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-x-0 bg-fur/10"
                    style={{
                      height: `${lineHeight}px`,
                      top: `${EDITOR_PAD_TOP + (Math.min(activeLine, lineCount) - 1) * lineHeight - scrollTop}px`,
                    }}
                  />
                  <EditorMirror ref={mirrorRef} style={{ lineHeight: `${lineHeight}px` }}>
                    <HighlightedCode
                      code={code}
                      lang="mochi"
                      errorSpans={errorSpans}
                      lineHeightPx={lineHeight}
                    />
                  </EditorMirror>
                  <EditorInput
                    ref={editorRef}
                    style={{ lineHeight: `${lineHeight}px` }}
                    value={code}
                    onInput={(e: Event) => {
                      const el = e.target as HTMLTextAreaElement;
                      setCode(el.value);
                      syncCursor(el);
                    }}
                    onKeyDown={(e: KeyboardEvent) => {
                      const leaves = tabLeaves.current || e.shiftKey;
                      tabLeaves.current = e.key === "Escape";
                      if (e.key !== "Tab" || leaves) return;
                      e.preventDefault();
                      const el = e.target as HTMLTextAreaElement;
                      const start = el.selectionStart;
                      const end = el.selectionEnd;
                      const next = `${el.value.slice(0, start)}  ${el.value.slice(end)}`;
                      setCode(next);
                      const caret = start + 2;
                      requestAnimationFrame(() => {
                        el.setSelectionRange(caret, caret);
                        syncCursor(el);
                      });
                    }}
                    onClick={(e: Event) => syncCursor(e.target as HTMLTextAreaElement)}
                    onKeyUp={(e: Event) => syncCursor(e.target as HTMLTextAreaElement)}
                    onScroll={(e: Event) => {
                      const el = e.target as HTMLTextAreaElement;
                      setScrollTop(el.scrollTop);
                      if (gutterRef.current) gutterRef.current.scrollTop = el.scrollTop;
                      if (mirrorRef.current) {
                        mirrorRef.current.scrollTop = el.scrollTop;
                        mirrorRef.current.scrollLeft = el.scrollLeft;
                      }
                    }}
                    spellcheck={false}
                    autoComplete="off"
                    autoCorrect="off"
                    ariaLabel="Mochi source"
                    aria-describedby="editor-keys"
                  />
                  <p id="editor-keys" className="sr-only">
                    Tab makes an indent. To leave the editor, press Escape and then Tab.
                  </p>
                </div>
              </div>
            </div>

            <hr
              aria-label="Editor width"
              aria-orientation="vertical"
              aria-valuemin={SPLIT_MIN}
              aria-valuemax={SPLIT_MAX}
              aria-valuenow={Math.round(splitPct)}
              tabIndex={0}
              className="m-0 hidden h-auto w-2 shrink-0 cursor-col-resize touch-none items-center justify-center border-0 bg-peach before:h-8 before:w-1 before:rounded-full before:bg-line-strong hover:bg-fur/20 focus-visible:bg-fur lg:flex"
              onPointerDown={(e) => {
                e.preventDefault();
                e.currentTarget.setPointerCapture(e.pointerId);
              }}
              onPointerMove={(e) => {
                const rect = splitRef.current?.getBoundingClientRect();
                if (!rect || !e.currentTarget.hasPointerCapture(e.pointerId)) return;
                setSplitPct(clampSplit(((e.clientX - rect.left) / rect.width) * 100));
              }}
              onKeyDown={(e) => {
                const step = { ArrowLeft: -5, ArrowRight: 5, Home: -100, End: 100 }[e.key];
                if (step === undefined) return;
                e.preventDefault();
                setSplitPct((pct) => clampSplit(pct + step));
              }}
            />

            <div
              className={`${mobilePane === "result" ? "flex" : "hidden"} min-h-0 min-w-0 flex-1 lg:flex`}
            >
              <PlaygroundRight
                tabs={tabs}
                panelId="result-panel"
                labelledBy={`result-tab-${activeTab}`}
                examples={
                  <PlaygroundExamples
                    hasDraft={draft !== null}
                    onPreset={handlePresetSelect as () => void}
                    presetKey={presetEntries.find(([, p]) => p.code === code)?.[0] ?? ""}
                    presetOptions={presetEntries.map(([key, p]) => (
                      <option key={key} value={key}>
                        {p.name}
                      </option>
                    ))}
                  />
                }
                pane={
                  <>
                    {unfinished && compileMs === null ? (
                      <p role="status" className="border-line border-b bg-peach px-4 py-3 text-sm">
                        This program did not finish the last time, so auto-run is off. Look for a
                        loop that has no end, then select Run.
                      </p>
                    ) : null}
                    {outputSource !== null && outputSource !== code ? (
                      <p role="status" className="border-line border-b bg-peach px-4 py-3 text-sm">
                        {autoRun
                          ? "Updating this result…"
                          : "Source changed. Run to update this result."}
                      </p>
                    ) : null}
                    {outputHost}
                    {activePane}
                  </>
                }
              />
            </div>
          </div>
        </>
      }
    />
  );
}

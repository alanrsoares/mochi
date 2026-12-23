/** Span shape from highlight.mochi (`kind` — `type` is a mochi keyword). */
export type TokenSpan = {
  text: string;
  kind: string;
  start: number;
};

/** RegExp JS/TS highlighter — no RegExp in mochi prelude; stays host-side. */
export function highlightJsCode(code: string): TokenSpan[] {
  const spans: TokenSpan[] = [];
  const tokenRegex =
    /(\/\/.*$|\/\*[\s\S]*?\*\/)|(["'`].*?["'`])|\b(const|let|var|function|return|export|default|import|from|if|else|typeof|type|interface|null|undefined|true|false|as|readonly|declare)\b|\b([A-Z][A-Za-z0-9_]*)\b|(\d+\.?\d*)|([=><!+\-*/%&|:]+)|([{}()[\];,])/gm;

  let lastIndex = 0;
  let match: RegExpExecArray | null = tokenRegex.exec(code);

  while (match !== null) {
    if (match.index > lastIndex) {
      spans.push({ text: code.slice(lastIndex, match.index), kind: "plain", start: -1 });
    }

    const [fullMatch, comment, str, keyword, typeName, num, op, punct] = match;
    const start = match.index;

    if (comment) spans.push({ text: fullMatch, kind: "comment", start });
    else if (str) spans.push({ text: fullMatch, kind: "string", start });
    else if (keyword) spans.push({ text: fullMatch, kind: "keyword", start });
    else if (typeName) spans.push({ text: fullMatch, kind: "type", start });
    else if (num) spans.push({ text: fullMatch, kind: "number", start });
    else if (op) spans.push({ text: fullMatch, kind: "operator", start });
    else if (punct) spans.push({ text: fullMatch, kind: "punctuation", start });
    else spans.push({ text: fullMatch, kind: "plain", start });

    lastIndex = tokenRegex.lastIndex;
    match = tokenRegex.exec(code);
  }

  if (lastIndex < code.length) {
    spans.push({ text: code.slice(lastIndex), kind: "plain", start: -1 });
  }

  return spans;
}

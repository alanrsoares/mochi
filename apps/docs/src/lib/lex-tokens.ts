import { lex } from "@mochi/compiler/syntax";

type SeedToken = { tok: { _tag: string; value?: unknown }; start: number; end: number };
type SeedLexed = { _tag: "Ok"; value: SeedToken[] } | { _tag: "Err"; error: unknown };

/** What `highlight.mochi` reads: the tag (`TLet` → `"let"`), a string payload, the span. */
export type HighlightToken = { t: string; v?: string; span: { start: number; end: number } };

export type LexedTokens = { _tag: "Ok"; value: HighlightToken[] } | { _tag: "Err"; error: unknown };

const toToken = ({ tok, start, end }: SeedToken): HighlightToken => ({
  t: tok._tag.slice(1).toLowerCase(),
  ...(typeof tok.value === "string" ? { v: tok.value } : {}),
  span: { start, end },
});

/**
 * The lexer gives each text part of `"a ${b} c"` the span of the whole string. Here a
 * part goes from the token before it to the token after it, so the spans do not overlap.
 */
const templateSpan = (token: HighlightToken, i: number, all: HighlightToken[]): HighlightToken => {
  const isMiddle = token.t === "tmplmid";
  const start = isMiddle || token.t === "tmplend" ? all[i - 1]?.span.end : undefined;
  const end = isMiddle || token.t === "tmplstart" ? all[i + 1]?.span.start : undefined;
  return { ...token, span: { start: start ?? token.span.start, end: end ?? token.span.end } };
};

/** The seed lexer, flattened to the `{ t, v, span }` tokens the highlighter keys on. */
export const lexTokens = (src: string): LexedTokens => {
  const lexed = lex(src) as SeedLexed;
  return lexed._tag === "Ok"
    ? { _tag: "Ok", value: lexed.value.map(toToken).map(templateSpan) }
    : lexed;
};

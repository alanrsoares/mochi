/**
 * styled-cva typing, declarations and class-string reflow (ADR 0009, 0057,
 * 0109). Those hooks are written in Mochi:
 * `packages/compiler/src/extensions/plugins/styled-cva.mochi`. Member completion
 * is a host-only hook (ADR 0121), so it stays here.
 */
import type {
  CompilerOption,
  CompilerPlugin,
  CompleteMemberHook,
} from "@mochi-lang/compiler/extensions";
import {
  inferStyledCvaCall,
  reflowClassStrings,
  styledCvaDts,
} from "@mochi-lang/compiler/extensions/vendor";

/**
 * HTML element factories `tw.div` / `tw.button` / … — opaque `extern tw : a`
 * carries no member list in HM (ADR 0009); completion is a plugin hook (ADR 0013).
 */
const TW_TAGS = [
  "a",
  "article",
  "aside",
  "button",
  "div",
  "footer",
  "form",
  "h1",
  "h2",
  "h3",
  "header",
  "img",
  "input",
  "label",
  "li",
  "main",
  "nav",
  "p",
  "section",
  "span",
  "ul",
] as const;

export const twMembers: CompleteMemberHook = ({ receiver }) =>
  receiver !== "tw"
    ? null
    : TW_TAGS.map((label) => ({
        label,
        kind: "member" as const,
        detail: "styled-cva factory",
      }));

/** A Mochi hook's answer as hosts write it: `null` in place of `None`. */
const orNull = <T>(o: CompilerOption<T>): T | null => (o._tag === "Some" ? o.value : null);

export const styledCvaPlugin: CompilerPlugin = {
  name: "styled-cva",
  inferCall: inferStyledCvaCall,
  format: (e) => orNull(reflowClassStrings(e)),
  dtsBinding: (name, value, ty, api) => orNull(styledCvaDts(name, value, ty, api)),
  completeMembers: twMembers,
};

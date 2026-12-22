/**
 * Typed façade over the self-hosted editor queries (ADR 0240). A static ESM
 * import of the syntax bundle, so it also runs in the browser.
 */
import type { SeedQueries } from "../../../../bootstrap/seed/host-types";
import * as seedModule from "../../../../bootstrap/seed/syntax.bundle.mjs";

export type {
  AttrTrigger,
  Binding,
  BindingSite,
  Hover,
  MemberTrigger,
} from "../../../../bootstrap/seed/host-types";

const seed = seedModule as unknown as SeedQueries;

export const unusedBindings = seed.unusedBindings;
export const documentSymbols = seed.documentSymbols;
export const tokenHoverAt = seed.tokenHoverAt;
export const syntaxHoverAt = seed.syntaxHoverAt;
export const importHoverAt = seed.importHoverAt;
export const typeHoverAt = seed.typeHoverAt;
export const occurrenceAt = seed.occurrenceAt;
export const occurrencesOf = seed.occurrencesOf;
export const bindingNamed = seed.bindingNamed;
export const bindingsAt = seed.bindingsAt;
export const memberTriggerAt = seed.memberTriggerAt;
export const attrTriggerAt = seed.attrTriggerAt;
export const identPrefixAt = seed.identPrefixAt;

/**
 * Typed façade over the self-hosted editor queries (ADR 0240). A static ESM
 * import of the syntax bundle, so it also runs in the browser.
 */
import type { SeedQueries } from "../../../../bootstrap/seed/host-types";
import * as seedModule from "../../../../bootstrap/seed/syntax.bundle.mjs";

const seed = seedModule as unknown as SeedQueries;

export const unusedBindings = seed.unusedBindings;
export const documentSymbols = seed.documentSymbols;
export const showHoverType = seed.showHoverType;
export const renderHoverType = seed.renderHoverType;
export const renderHoverTypeExpr = seed.renderHoverTypeExpr;
export const renderHoverTypeDecl = seed.renderHoverTypeDecl;
export const renderHoverCtorScheme = seed.renderHoverCtorScheme;

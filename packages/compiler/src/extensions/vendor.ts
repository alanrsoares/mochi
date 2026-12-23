/**
 * Hooks of the vendor plugins that are written in Mochi, for the packages that
 * publish them (ADR 0109). A static ESM import of the syntax bundle, so it also
 * runs in the browser.
 */
import type { SeedVendorHooks } from "../../../../bootstrap/seed/host-types";
import * as seedModule from "../../../../bootstrap/seed/syntax.bundle.mjs";

const seed = seedModule as unknown as SeedVendorHooks;

export const inferPreactCall = seed.inferPreactCall;
export const inferReReducedCall = seed.inferReReducedCall;
export const reReducedDts = seed.reReducedDts;
export const inferStyledCvaCall = seed.inferStyledCvaCall;
export const reflowClassStrings = seed.reflowClassStrings;
export const styledCvaDts = seed.styledCvaDts;

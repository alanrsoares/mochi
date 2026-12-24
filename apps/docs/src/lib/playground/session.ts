/**
 * Playground session state — localStorage persistence and `?code=` share
 * payloads. Persisting the source is an explicit call here, never a side
 * effect of URL encoding: an oversized share payload must not lose the
 * user's local draft.
 */

import {
  decodeSharedCode,
  encodeSharedCode,
  isSharedCodeWithinLimits,
  MAX_ENCODED_CODE_LENGTH,
} from "../shared-code.mochi";
import { DEFAULT_PRESET_CODE, presetEntries } from "./presets.mochi";

const STORAGE_KEY = "mochi_playground_code_v2";
const DRAFT_KEY = "mochi_playground_draft";
const RUNNING_KEY = "mochi_playground_running";
const AUTORUN_KEY = "mochi_playground_autorun";

export const readAutorun = (): boolean => {
  const v = localStorage.getItem(AUTORUN_KEY);
  return v === null ? true : v === "1";
};

export const persistAutorun = (on: boolean): void => {
  localStorage.setItem(AUTORUN_KEY, on ? "1" : "0");
};

export const readInitialCode = (): string =>
  localStorage.getItem(STORAGE_KEY) || DEFAULT_PRESET_CODE;

export const persistSource = (source: string): void => {
  localStorage.setItem(STORAGE_KEY, source);
};

/** The user's own code that an example or a link replaced last; null when there is none. */
export const readDraft = (): string | null => localStorage.getItem(DRAFT_KEY);

/** Keep `source` before something replaces it. An example needs no copy. */
export const keepDraft = (source: string): void => {
  if (source.trim() === "" || presetEntries.some(([, preset]) => preset.code === source)) return;
  localStorage.setItem(DRAFT_KEY, source);
};

/**
 * Run a program on the page. A loop with no end stops the page, so a mark stays in
 * storage until the program returns, and the next visit does not run it again.
 * shortcut: a loop that starts later, in an event or a Task, is not covered.
 */
export const markedRun = (run: () => void): void => {
  localStorage.setItem(RUNNING_KEY, "1");
  try {
    run();
  } finally {
    localStorage.removeItem(RUNNING_KEY);
  }
};

/** True once after a visit whose program did not return. */
export const takeUnfinishedRun = (): boolean => {
  const unfinished = localStorage.getItem(RUNNING_KEY) !== null;
  localStorage.removeItem(RUNNING_KEY);
  return unfinished;
};

/** Decode a `?code=` payload from a search string; null when absent/invalid/oversized. */
export const loadSharedCode = async (search: string): Promise<string | null> => {
  const paramCode = new URLSearchParams(search).get("code");
  if (!paramCode || paramCode.length > MAX_ENCODED_CODE_LENGTH) return null;
  const decoded = await decodeSharedCode(paramCode)();
  if (decoded._tag !== "Ok" || !decoded.value) return null;
  if (!isSharedCodeWithinLimits(paramCode, decoded.value)) return null;
  return decoded.value;
};

/** Encode source for the share URL; null when encoding fails or exceeds limits. */
export const encodeShareParam = async (source: string): Promise<string | null> => {
  const encoded = await encodeSharedCode(source)();
  if (encoded._tag !== "Ok") return null;
  if (!isSharedCodeWithinLimits(encoded.value, source)) return null;
  return encoded.value;
};

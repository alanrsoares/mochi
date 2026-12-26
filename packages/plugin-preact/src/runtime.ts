/** Runtime helpers for `@mochi-lang/plugin-preact` hooks.mochi. */
import type { RefObject } from "preact";

export const hookDeps = (a: unknown, b: unknown, c: unknown): unknown[] => [a, b, c];

export const hookDeps2 = (a: unknown, b: unknown): unknown[] => [a, b];

export const hookDeps1 = (a: unknown): unknown[] => [a];

export const hookDeps0 = (): unknown[] => [];

export const setRef = <A>(ref: RefObject<A>, value: A): void => {
  ref.current = value;
};

import type { _Curry } from "@mochi-lang/runtime";
export type Option<A> = { _tag: "Some"; value: A } | { _tag: "None" };
export type Vec2 = { x: number; y: number };
export type Vec3 = { x: number; y: number; z: number };
export type Vec4 = { x: number; y: number; z: number; w: number };
declare const Texture: unique symbol;
/**
 * An image that a shader reads. It is a uniform. A page gives it a texture of WebGL.
 */
export type Texture = { readonly [Texture]: never };
declare const VertexShader: unique symbol;
/**
 * The GLSL text of a vertex shader. `uniforms` is the record that a page must give it.
 */
export type VertexShader<A> = { readonly [VertexShader]: (_: [A]) => [A] };
/**
 * The number of a vertex in its call, and of the instance that it is in.
 */
export type VertexAt = { vertex: number; instance: number };
declare const Shader: unique symbol;
/**
 * The GLSL text of a fragment shader. `uniforms` is the record that a page must give it.
 */
export type Shader<A> = { readonly [Shader]: (_: [A]) => [A] };
export declare const v2: _Curry<[x: number, y: number], Vec2>;
export declare const v3: _Curry<[x: number, y: number, z: number], Vec3>;
export declare const v4: _Curry<[x: number, y: number, z: number, w: number], Vec4>;
/**
 * `v` with `z` as its last field. GLSL has `vec3(v, z)`.
 */
export declare const withZ: _Curry<[v: Vec2, z: number], Vec3>;
/**
 * `v` with `w` as its last field. GLSL has `vec4(v, w)`.
 */
export declare const withW: _Curry<[v: Vec3, w: number], Vec4>;
export declare const abs: (a: number) => number;
/**
 * 1, 0 or -1.
 */
export declare const sign: (a: number) => number;
export declare const floor: (a: number) => number;
export declare const sqrt: (a: number) => number;
export declare const exp: (a: number) => number;
export declare const pow: _Curry<[a: number, b: number], number>;
export declare const sin: (a: number) => number;
export declare const cos: (a: number) => number;
export declare const asin: (a: number) => number;
/**
 * The angle of the point `x, y`: `atan(y, x)`.
 */
export declare const atan: _Curry<[a: number, b: number], number>;
export declare const min: _Curry<[a: number, b: number], number>;
export declare const max: _Curry<[a: number, b: number], number>;
/**
 * The part of `x` after the point. It is never negative: `fract(-0.25)` is 0.75.
 */
export declare const fract: (x: number) => number;
/**
 * The rest of `x / y`, with the sign of `y`.
 */
export declare const mod: _Curry<[x: number, y: number], number>;
/**
 * `x`, but not less than `low` and not more than `high`.
 */
export declare const clamp: _Curry<[x: number, low: number, high: number], number>;
/**
 * From `a` at `t = 0` to `b` at `t = 1`.
 */
export declare const mix: _Curry<[a: number, b: number, t: number], number>;
/**
 * 0 when `x` is less than `edge`, and 1 from there.
 */
export declare const step: _Curry<[edge: number, x: number], number>;
/**
 * 0 up to `low`, 1 from `high`, and a smooth curve between them.
 */
export declare const smoothstep: _Curry<[low: number, high: number, x: number], number>;
export declare const dot: _Curry<[a: Vec4, b: Vec4], number>;
export declare const length: (v: Vec4) => number;
/**
 * `v` with the length 1.
 */
export declare const normalize: (v: Vec4) => Vec4;
/**
 * The direction of a ray `i` after it hits a surface with the normal `n`.
 */
export declare const reflect: _Curry<[i: Vec4, n: Vec4], Vec4>;
/**
 * The vector at a right angle to `a` and to `b`.
 */
export declare const cross: _Curry<[a: Vec3, b: Vec3], Vec3>;
/**
 * A texture for a test on the CPU: `color` gives the color at a point.
 */
export declare const textureOf: (a: (a: Vec2) => Vec4) => Texture;
/**
 * The color of `image` at the point `at`. The corners of the image are at `0, 0` and `1, 1`.
 * On the CPU it reads only a texture that `textureOf` made.
 */
export declare const texture: _Curry<[image: Texture, at: Vec2], Vec4>;
/**
 * The text of the shader that `corner` is, as for `shader`. The result of `corner` is a
 * record with `position`, the place of the vertex on the screen. Each other field is a
 * varying for the fragment shader.
 */
export declare const vertexShader: <A, B>(
  a: (a: A, b: VertexAt) => B,
) => VertexShader<A>;
/**
 * The text of the shader that `fragment` is. The compiler puts the text in the place of
 * the call, so `fragment` must be the name of a top-level function (ADR 0282).
 */
export declare const shader: <A, B>(a: (a: A, b: B) => Option<Vec4>) => Shader<A>;

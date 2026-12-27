import type { _Curry } from "@mochi-lang/compiler/runtime";

import {
  _Array_some,
  _PSet,
  _P_MIN,
  _Set_fromArray,
  _Set_has,
  _Str_contains,
  _Str_endsWith,
  _Str_length,
  _Str_replace,
  _Str_slice,
  _Str_split,
  _Str_startsWith,
  _curry,
  _eqHash,
  _hashStr,
  _keyOf,
  _own,
  _pBits,
  _pEmpty,
  _pFind,
  _pFindIn,
  _pFrom,
  _pHash,
  _pIns,
  _pLeaves,
  _pMix,
  _pOrder,
  _pPut,
  _pRead,
  _pSame,
  _pTrieOf,
  _setAdd,
  eq,
  show,
} from "@mochi-lang/compiler/runtime";

import { tempMark } from "../ast/names";
const keywords: string =
  "const uniform layout centroid flat smooth break continue do for while switch case default if else in out inout float int void bool true false invariant discard return mat2 mat3 mat4 mat2x2 mat2x3 mat2x4 mat3x2 mat3x3 mat3x4 mat4x2 mat4x3 mat4x4 vec2 vec3 vec4 ivec2 ivec3 ivec4 bvec2 bvec3 bvec4 uint uvec2 uvec3 uvec4 lowp mediump highp precision sampler2D sampler3D samplerCube sampler2DShadow samplerCubeShadow sampler2DArray sampler2DArrayShadow isampler2D isampler3D isamplerCube isampler2DArray usampler2D usampler3D usamplerCube usampler2DArray struct";
const kept: string =
  "attribute varying coherent volatile restrict readonly writeonly resource atomic_uint noperspective patch sample subroutine common partition active asm class union enum typedef template this goto inline noinline volatile public static extern external interface long short double half fixed unsigned superp input output hvec2 hvec3 hvec4 dvec2 dvec3 dvec4 fvec2 fvec3 fvec4 sampler3DRect filter image1D image2D image3D imageCube iimage1D iimage2D iimage3D iimageCube uimage1D uimage2D uimage3D uimageCube image1DArray image2DArray iimage1DArray iimage2DArray uimage1DArray uimage2DArray imageBuffer iimageBuffer uimageBuffer sampler1D sampler1DShadow sampler1DArray sampler1DArrayShadow isampler1D isampler1DArray usampler1D usampler1DArray sampler2DRect sampler2DRectShadow isampler2DRect usampler2DRect samplerBuffer isamplerBuffer usamplerBuffer sampler2DMS isampler2DMS usampler2DMS sampler2DMSArray isampler2DMSArray usampler2DMSArray sizeof cast namespace using";
const functions: string =
  "radians degrees sin cos tan asin acos atan sinh cosh tanh asinh acosh atanh pow exp log exp2 log2 sqrt inversesqrt abs sign floor trunc round roundEven ceil fract mod modf min max clamp mix step smoothstep isnan isinf floatBitsToInt floatBitsToUint intBitsToFloat uintBitsToFloat packSnorm2x16 unpackSnorm2x16 packUnorm2x16 unpackUnorm2x16 packHalf2x16 unpackHalf2x16 length distance dot cross normalize faceforward reflect refract matrixCompMult outerProduct transpose determinant inverse lessThan lessThanEqual greaterThan greaterThanEqual equal notEqual any all not textureSize texture textureProj textureLod textureOffset texelFetch texelFetchOffset textureProjOffset textureLodOffset textureProjLod textureProjLodOffset textureGrad textureGradOffset textureProjGrad textureProjGradOffset dFdx dFdy fwidth main";
/**
 * Every name that a shader cannot declare.
 */
export const glslWords: Set<string> = _Set_fromArray(
  _Str_split(" ", `${keywords} ${kept} ${functions}`),
);
const singleUnderscores: (name: string) => string = (name: string) => {
  while (true) {
    if (_Str_contains("__", name)) {
      name = _Str_replace("__", "_", name);
      continue;
    } else {
      return name;
    }
  }
};
const withoutTail: (name: string) => string = (name: string) => {
  while (true) {
    if (_Str_endsWith("_", name)) {
      name = _Str_slice(0, _Str_length(name) - 1, name);
      continue;
    } else {
      return name;
    }
  }
};
const cleanName: (name: string) => string = (name: string) => {
  const plain: string = withoutTail(
    singleUnderscores(
      _Str_replace("·", "_", _Str_replace("$", "", _Str_replace(tempMark, "", name))),
    ),
  );
  return plain === ""
    ? "v"
    : _Array_some((start: string) => _Str_startsWith(start, plain), ["gl_", "webgl_", "_webgl_"])
      ? `my_${plain}`
      : plain;
};
/**
 * Can the host and the shader both use `name` as it is?
 */
export const isGlslName: (name: string) => boolean = (name: string) =>
  !_Set_has(name, glslWords) && (name === "_" || cleanName(name) === name);
const freshName$ = (name: string, taken: Set<string>): string => {
  const base: string = cleanName(name);
  let n: number = 1;
  while (true) {
    {
      const next: string = n === 1 ? base : `${base}_${show(n)}`;
      if (_Set_has(next, taken)) {
        n = n + 1;
        continue;
      } else {
        return next;
      }
    }
  }
};
/**
 * `name` as a new GLSL name, with a number when `taken` has it.
 */
export const freshName: _Curry<[name: string, taken: Set<string>], string> = _curry(2, freshName$);
/**
 * The name of a struct's field. It depends only on the label, so a read of the field
 * needs no table.
 */
export const fieldName: (label: string) => string = (label: string) =>
  isGlslName(label) && !_Str_endsWith("_f", label) ? label : `${cleanName(label)}_f`;

// @bun
import { Err as Err11, None as None25, Ok as Ok11, Some as Some25, _Array_contains as _Array_contains8, _Array_get as _Array_get24, _Map_get as _Map_get16, _Map_keys as _Map_keys13, _Option_flatMap as _Option_flatMap6, _Option_map as _Option_map7, _Option_match as _Option_match25, _Option_unwrapOr as _Option_unwrapOr17, _Result_flatMap as _Result_flatMap9, _Result_map as _Result_map8, _Result_mapErr, _Result_match as _Result_match7, _Str_join as _Str_join15, _Str_length as _Str_length12, _curry as _curry30, _tuple as _tuple17, eq as eq20, filter as filter14, map as map19, reduce as reduce12 } from "@mochi/compiler/runtime";

import { Err, None as None2, Ok, Some as Some2, _Array_append as _Array_append2, _Array_concat, _Array_flatMap, _Array_get, _Array_head, _Array_tail, _Array_take, _Option_contains as _Option_contains2, _Option_exists, _Option_match as _Option_match2, _Option_unwrapOr, _Result_match, _Set_fromArray, _Set_has, _Str_fromCode, _Str_get as _Str_get2, _Str_join, _Str_length, _Str_slice as _Str_slice2, _Str_split, _Str_toNumber, _curry as _curry2, _done as _done2, _recur as _recur2, length } from "@mochi/compiler/runtime";

import { None, Some, _Array_append, _Option_contains, _Option_match, _Str_get, _Str_slice, _Str_trim, _curry, _done, _recur } from "@mochi/compiler/runtime";
var skipStrLoop = (src, j0) => {
  let j = j0;
  while (true) {
    const _step = ((_v) => _v._tag === "None" ? _done(None) : _v._tag === "Some" && _v.value === '"' ? _done(Some(j + 1)) : _v._tag === "Some" && _v.value === "\\" ? _Option_match(_Str_get(j + 1, src), () => _recur(j + 1), () => _recur(j + 2)) : _v._tag === "Some" && _v.value === "$" && _Option_contains("{", _Str_get(j + 1, src)) ? _Option_match(findHoleEnd$(src, j + 2), () => _done(None), (hEnd) => _recur(hEnd)) : _v._tag === "Some" ? _recur(j + 1) : (() => {
      throw new Error("non-exhaustive match");
    })())(_Str_get(j, src));
    if (_step._tag === "recur") {
      j = _step.args[0];
      continue;
    }
    return _step.value;
  }
};
var skipStringLiteral$ = (src, i) => skipStrLoop(src, i + 1);
var skipStringLiteral = _curry(2, skipStringLiteral$);
var skipLineCommentTo$ = (src, j) => ((_v) => _v._tag === "None" ? j : _v._tag === "Some" && _v.value === `
` ? j : _v._tag === "Some" ? skipLineCommentTo$(src, j + 1) : (() => {
  throw new Error("non-exhaustive match");
})())(_Str_get(j, src));
var skipLineCommentTo = _curry(2, skipLineCommentTo$);
var noDirectives = [];
var scanPrologue$ = (src, limit) => {
  let i = 0;
  let acc = noDirectives;
  let stop = 0;
  while (true) {
    if (i >= limit) {
      return { directives: acc, end: stop };
    } else {
      const _step = ((_v) => _v._tag === "None" ? _done({ directives: acc, end: stop }) : _v._tag === "Some" && _v.value === '"' ? _Option_match(skipStringLiteral$(src, i), () => _done({ directives: acc, end: stop }), (j) => _recur(j, _Array_append(_Str_slice(i, j, src), acc), j)) : _v._tag === "Some" && _v.value === "/" && _Option_contains("/", _Str_get(i + 1, src)) ? _recur(skipLineCommentTo$(src, i), acc, stop) : _v._tag === "Some" ? (({ value: c }) => _Str_trim(c) === "" ? _recur(i + 1, acc, stop) : _done({ directives: acc, end: stop }))(_v) : (() => {
        throw new Error("non-exhaustive match");
      })())(_Str_get(i, src));
      if (_step._tag === "recur") {
        [i, acc, stop] = _step.args;
        continue;
      }
      return _step.value;
    }
  }
};
var scanPrologue = _curry(2, scanPrologue$);
var findHoleLoop = (src, j0, depth0) => {
  let j = j0;
  let depth = depth0;
  while (true) {
    const _step = ((_v) => _v._tag === "None" ? _done(None) : _v._tag === "Some" && _v.value === '"' ? _Option_match(skipStringLiteral$(src, j), () => _done(None), (stop) => _recur(stop, depth)) : _v._tag === "Some" && _v.value === "/" && _Option_contains("/", _Str_get(j + 1, src)) ? _recur(skipLineCommentTo$(src, j), depth) : _v._tag === "Some" && _v.value === "{" ? _recur(j + 1, depth + 1) : _v._tag === "Some" && _v.value === "}" ? depth === 1 ? _done(Some(j + 1)) : _recur(j + 1, depth - 1) : _v._tag === "Some" ? _recur(j + 1, depth) : (() => {
      throw new Error("non-exhaustive match");
    })())(_Str_get(j, src));
    if (_step._tag === "recur") {
      [j, depth] = _step.args;
      continue;
    }
    return _step.value;
  }
};
var findHoleEnd$ = (src, start) => findHoleLoop(src, start, 1);
var findHoleEnd = _curry(2, findHoleEnd$);

var TLet = { _tag: "TLet" };
var TType = { _tag: "TType" };
var TExtern = { _tag: "TExtern" };
var TSwitch = { _tag: "TSwitch" };
var TLoop = { _tag: "TLoop" };
var TRecur = { _tag: "TRecur" };
var TDo = { _tag: "TDo" };
var TImport = { _tag: "TImport" };
var TExport = { _tag: "TExport" };
var TEq = { _tag: "TEq" };
var TArrow = { _tag: "TArrow" };
var TTarrow = { _tag: "TTarrow" };
var TPipe = { _tag: "TPipe" };
var TConcat = { _tag: "TConcat" };
var TBar = { _tag: "TBar" };
var TLparen = { _tag: "TLparen" };
var TRparen = { _tag: "TRparen" };
var TLbrace = { _tag: "TLbrace" };
var TRbrace = { _tag: "TRbrace" };
var TLbracket = { _tag: "TLbracket" };
var TRbracket = { _tag: "TRbracket" };
var TSpread = { _tag: "TSpread" };
var TPlus = { _tag: "TPlus" };
var TMinus = { _tag: "TMinus" };
var TStar = { _tag: "TStar" };
var TSlash = { _tag: "TSlash" };
var TPercent = { _tag: "TPercent" };
var TAt = { _tag: "TAt" };
var THash = { _tag: "THash" };
var TTilde = { _tag: "TTilde" };
var TDot = { _tag: "TDot" };
var TColon = { _tag: "TColon" };
var TQuestion = { _tag: "TQuestion" };
var TEqeq = { _tag: "TEqeq" };
var TNeq = { _tag: "TNeq" };
var TLte = { _tag: "TLte" };
var TGte = { _tag: "TGte" };
var TLt = { _tag: "TLt" };
var TGt = { _tag: "TGt" };
var TAndand = { _tag: "TAndand" };
var TOror = { _tag: "TOror" };
var TBang = { _tag: "TBang" };
var TBacktick = { _tag: "TBacktick" };
var TComma = { _tag: "TComma" };
var TSemi = { _tag: "TSemi" };
var TNum = _curry2(2, (value, raw) => ({ _tag: "TNum", value, raw }));
var TBool = (value) => ({ _tag: "TBool", value });
var TStr = (value) => ({ _tag: "TStr", value });
var TTmplStart = (value) => ({ _tag: "TTmplStart", value });
var TTmplMid = (value) => ({ _tag: "TTmplMid", value });
var TTmplEnd = (value) => ({ _tag: "TTmplEnd", value });
var TId = (value) => ({ _tag: "TId", value });
var TEof = { _tag: "TEof" };
var DocLine = _curry2(2, (text, stop) => ({ _tag: "DocLine", text, stop }));
var PlainOwn = (stop) => ({ _tag: "PlainOwn", stop });
var Trailing = (stop) => ({ _tag: "Trailing", stop });
var cr = _Str_fromCode(13);
var isSpace = (c) => c === " " || (c === "\t" || (c === `
` || c === cr));
var digitChars = _Set_fromArray(_Str_split("", "0123456789"));
var idStartChars = _Set_fromArray(_Str_split("", "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ_$"));
var isDigit = (c) => _Set_has(c, digitChars);
var isIdStart = (c) => _Set_has(c, idStartChars);
var isIdChar = (c) => isIdStart(c) || isDigit(c);
var isNumChar = (c) => isDigit(c) || c === ".";
var keywordTok = (word) => ((_v) => _v === "let" ? Some2(TLet) : _v === "type" ? Some2(TType) : _v === "extern" ? Some2(TExtern) : _v === "switch" ? Some2(TSwitch) : _v === "loop" ? Some2(TLoop) : _v === "recur" ? Some2(TRecur) : _v === "do" ? Some2(TDo) : _v === "import" ? Some2(TImport) : _v === "export" ? Some2(TExport) : _v === "true" ? Some2(TBool(true)) : _v === "false" ? Some2(TBool(false)) : None2)(word);
var identTok = (word) => _Option_unwrapOr(TId(word), keywordTok(word));
var digraphTok = (two) => ((_v) => _v === "|>" ? Some2(TPipe) : _v === "++" ? Some2(TConcat) : _v === "==" ? Some2(TEqeq) : _v === "!=" ? Some2(TNeq) : _v === "<=" ? Some2(TLte) : _v === ">=" ? Some2(TGte) : _v === "&&" ? Some2(TAndand) : _v === "||" ? Some2(TOror) : _v === "=>" ? Some2(TArrow) : _v === "->" ? Some2(TTarrow) : None2)(two);
var punctTok = (c) => ((_v) => _v === "|" ? Some2(TBar) : _v === "=" ? Some2(TEq) : _v === "(" ? Some2(TLparen) : _v === ")" ? Some2(TRparen) : _v === "{" ? Some2(TLbrace) : _v === "}" ? Some2(TRbrace) : _v === "[" ? Some2(TLbracket) : _v === "]" ? Some2(TRbracket) : _v === "," ? Some2(TComma) : _v === ";" ? Some2(TSemi) : _v === "." ? Some2(TDot) : _v === ":" ? Some2(TColon) : _v === "?" ? Some2(TQuestion) : _v === "@" ? Some2(TAt) : _v === "#" ? Some2(THash) : _v === "~" ? Some2(TTilde) : _v === "+" ? Some2(TPlus) : _v === "-" ? Some2(TMinus) : _v === "*" ? Some2(TStar) : _v === "/" ? Some2(TSlash) : _v === "%" ? Some2(TPercent) : _v === "!" ? Some2(TBang) : _v === "`" ? Some2(TBacktick) : _v === "<" ? Some2(TLt) : _v === ">" ? Some2(TGt) : None2)(c);
var scanWhile = (pred, src, j) => ((_v) => _v._tag === "Some" && (({ value: c }) => pred(c))(_v) ? (({ value: c }) => scanWhile(pred, src, j + 1))(_v) : j)(_Str_get2(j, src));
var escChar = (n) => ((_v) => _v === "n" ? `
` : _v === "t" ? "\t" : _v === "r" ? cr : ((c) => c)(_v))(n);
var PLit = (value) => ({ _tag: "PLit", value });
var PHole = _curry2(2, (start, end) => ({ _tag: "PHole", start, end }));
var literalTok = (idx, total, value) => total === 1 ? TStr(value) : idx === 0 ? TTmplStart(value) : idx === total - 1 ? TTmplEnd(value) : TTmplMid(value);
var scanTemplateLoop = (src, j0, value0, parts0) => {
  let j = j0;
  let value = value0;
  let parts = parts0;
  while (true) {
    const _step = ((_v) => _v._tag === "None" ? _done2(None2) : _v._tag === "Some" && _v.value === '"' ? _done2(Some2({ parts: _Array_append2(PLit(value), parts), end: j + 1 })) : _v._tag === "Some" && _v.value === "\\" ? _Option_match2(_Str_get2(j + 1, src), () => _recur2(j + 1, `${value}\\`, parts), (n) => _recur2(j + 2, `${value}${escChar(n)}`, parts)) : _v._tag === "Some" && _v.value === "$" && _Option_contains2("{", _Str_get2(j + 1, src)) ? _Option_match2(findHoleEnd(src, j + 2), () => _done2(None2), (holeEnd) => {
      const withLit = _Array_append2(PLit(value), parts);
      const withHole = _Array_append2(PHole(j + 2, holeEnd - 1), withLit);
      return _recur2(holeEnd, "", withHole);
    }) : _v._tag === "Some" ? (({ value: c }) => _recur2(j + 1, `${value}${c}`, parts))(_v) : (() => {
      throw new Error("non-exhaustive match");
    })())(_Str_get2(j, src));
    if (_step._tag === "recur") {
      [j, value, parts] = _step.args;
      continue;
    }
    return _step.value;
  }
};
var scanTemplate = (src, i) => scanTemplateLoop(src, i + 1, "", []);
var notNewline = (c) => c !== `
`;
var scanComment = (src, start, lineTok) => {
  const stop = scanWhile(notNewline, src, start);
  return lineTok ? Trailing(stop) : _Option_contains2("/", _Str_get2(start + 2, src)) ? ((textStart) => DocLine(_Str_slice2(textStart, stop, src), stop))(_Option_contains2(" ", _Str_get2(start + 3, src)) ? start + 4 : start + 3) : PlainOwn(stop);
};
var mkTok = (tok, start, stop, doc) => ((_v) => _v.length === 0 ? { tok, start, end: stop, doc: None2 } : ((lines) => ({ tok, start, end: stop, doc: Some2(_Str_join(`
`, lines)) }))(_v))(doc);
var pushRun = (run, buf) => {
  const n = length(buf);
  return ((_v) => _v._tag === "Some" && (({ value: top }) => length(top) <= length(run))(_v) ? (({ value: top }) => pushRun(_Array_concat(top, run), _Array_take(n - 1, buf)))(_v) : _Array_append2(run, buf))(_Array_get(n - 1, buf));
};
var pushTok = (t, buf) => pushRun([t], buf);
var bufToks = (buf) => _Array_flatMap((run) => run, buf);
var lexError = _curry2(3, (message, start, stop) => Err({ message, start, end: stop }));
var numValue = (raw) => _Option_unwrapOr(0 / 0, _Str_toNumber(raw));
var numStart = (src, i, c) => isDigit(c) || c === "-" && _Option_exists(isDigit, _Str_get2(i + 1, src));
var offsetLocTok = _curry2(2, (lt, by) => ({ tok: lt.tok, start: lt.start + by, end: lt.end + by, doc: lt.doc }));
var spliceHoleToks = _curry2(3, (holeToks, by, toks) => _Option_match2(_Array_head(holeToks), () => toks, (ht) => {
  const toks2 = ht.tok._tag === "TEof" ? toks : pushTok(offsetLocTok(ht, by), toks);
  return spliceHoleToks(_Array_tail(holeToks), by, toks2);
}));
var spliceHole = (src, start, stop, toks) => _Result_match(lex(_Str_slice2(start, stop, src)), (e) => Err({ message: e.message, start: e.start + start, end: e.end + start }), (holeToks) => Ok(spliceHoleToks(holeToks, start, toks)));
var lexParts = (src, parts, idx, total, wholeStart, wholeEnd, doc, toks) => _Option_match2(_Array_head(parts), () => Ok(toks), (part) => {
  const $match = part;
  switch ($match._tag) {
    case "PLit": {
      const { value } = $match;
      const t = mkTok(literalTok(idx, total, value), wholeStart, wholeEnd, doc);
      return lexParts(src, _Array_tail(parts), idx + 1, total, wholeStart, wholeEnd, [], pushTok(t, toks));
    }
    case "PHole": {
      const { start: hs, end: he } = $match;
      return _Result_match(spliceHole(src, hs, he, toks), (e) => Err(e), (toks2) => lexParts(src, _Array_tail(parts), idx + 1, total, wholeStart, wholeEnd, doc, toks2));
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
});
var emit = (src, tok, start, stop, doc, toks) => go(src, stop, [], 0, true, pushTok(mkTok(tok, start, stop, doc), toks));
var lexString = (src, i, doc, toks) => _Option_match2(scanTemplate(src, i), () => lexError("unterminated string literal", i, _Str_length(src)), (scanned) => _Result_match(lexParts(src, scanned.parts, 0, length(scanned.parts), i, scanned.end, doc, toks), (e) => Err(e), (toks2) => go(src, scanned.end, [], 0, true, toks2)));
var go = (src, i, doc, nlRun, lineTok, toks) => ((_v) => _v._tag === "None" ? Ok(bufToks(pushTok(mkTok(TEof, i, i, doc), toks))) : _v._tag === "Some" && (({ value: c }) => isSpace(c))(_v) ? (({ value: c }) => c === `
` ? ((n) => ((kept) => go(src, i + 1, kept, n, false, toks))(n < 2 ? doc : []))(nlRun + 1) : go(src, i + 1, doc, nlRun, lineTok, toks))(_v) : _v._tag === "Some" && _v.value === "/" && _Option_contains2("/", _Str_get2(i + 1, src)) ? ((_v) => _v._tag === "Trailing" ? (({ stop }) => go(src, stop, doc, nlRun, lineTok, toks))(_v) : _v._tag === "PlainOwn" ? (({ stop }) => go(src, stop, [], 0, lineTok, toks))(_v) : _v._tag === "DocLine" ? (({ text, stop }) => go(src, stop, _Array_append2(text, doc), 0, lineTok, toks))(_v) : (() => {
  throw new Error("non-exhaustive match");
})())(scanComment(src, i, lineTok)) : _v._tag === "Some" ? (({ value: c }) => _Str_slice2(i, i + 3, src) === "..." ? emit(src, TSpread, i, i + 3, doc, toks) : _Option_match2(digraphTok(_Str_slice2(i, i + 2, src)), () => c === '"' ? lexString(src, i, doc, toks) : numStart(src, i, c) ? ((j) => ((raw) => emit(src, TNum(numValue(raw), raw), i, j, doc, toks))(_Str_slice2(i, j, src)))(scanWhile(isNumChar, src, i + 1)) : _Option_match2(punctTok(c), () => isIdStart(c) ? ((j) => emit(src, identTok(_Str_slice2(i, j, src)), i, j, doc, toks))(scanWhile(isIdChar, src, i + 1)) : lexError(`unexpected char '${c}'`, i, i + 1), (t) => emit(src, t, i, i + 1, doc, toks)), (t) => emit(src, t, i, i + 2, doc, toks)))(_v) : (() => {
  throw new Error("non-exhaustive match");
})())(_Str_get2(i, src));
var lex = (src) => go(src, 0, [], 0, false, []);

import { _curry as _curry3 } from "@mochi/compiler/runtime";
var LPName = _curry3(2, (name, annot) => ({ _tag: "LPName", name, annot }));
var LPRecord = (fields) => ({ _tag: "LPRecord", fields });
var LPTuple = (names) => ({ _tag: "LPTuple", names });
var LPLabeled = _curry3(4, (name, annot, optional, defaultValue) => ({ _tag: "LPLabeled", name, annot, optional, defaultValue }));
var LPSpanned = _curry3(2, (param, nameSpans) => ({ _tag: "LPSpanned", param, nameSpans }));
var SEExpr = (expr) => ({ _tag: "SEExpr", expr });
var SESpread = (expr) => ({ _tag: "SESpread", expr });
var ENum = _curry3(3, (value, raw, span) => ({ _tag: "ENum", value, raw, span }));
var EUnit = (span) => ({ _tag: "EUnit", span });
var EBool = _curry3(2, (value, span) => ({ _tag: "EBool", value, span }));
var EStr = _curry3(2, (value, span) => ({ _tag: "EStr", value, span }));
var ERef = _curry3(2, (name, span) => ({ _tag: "ERef", name, span }));
var ECall = _curry3(4, (fn, args, origin, span) => ({ _tag: "ECall", fn, args, origin, span }));
var ELambda = _curry3(3, (params, body, span) => ({ _tag: "ELambda", params, body, span }));
var ELetIn = _curry3(6, (name, nameSpan, annot, value, body, span) => ({ _tag: "ELetIn", name, nameSpan, annot, value, body, span }));
var ELetBind = _curry3(6, (param, paramSpan, monad, value, body, span) => ({ _tag: "ELetBind", param, paramSpan, monad, value, body, span }));
var EPipe = _curry3(4, (left, right, fast, span) => ({ _tag: "EPipe", left, right, fast, span }));
var EDo = _curry3(2, (exprs, span) => ({ _tag: "EDo", exprs, span }));
var ETernary = _curry3(4, (cond, thenE, elseE, span) => ({ _tag: "ETernary", cond, thenE, elseE, span }));
var EMatch = _curry3(3, (scrutinee, arms, span) => ({ _tag: "EMatch", scrutinee, arms, span }));
var ERecord = _curry3(3, (fields, spread, span) => ({ _tag: "ERecord", fields, spread, span }));
var EField = _curry3(4, (target, name, optional, span) => ({ _tag: "EField", target, name, optional, span }));
var ETuple = _curry3(2, (elements, span) => ({ _tag: "ETuple", elements, span }));
var EArr = _curry3(2, (elements, span) => ({ _tag: "EArr", elements, span }));
var EList = _curry3(2, (elements, span) => ({ _tag: "EList", elements, span }));
var ESet = _curry3(2, (elements, span) => ({ _tag: "ESet", elements, span }));
var EMap = _curry3(2, (entries, span) => ({ _tag: "EMap", entries, span }));
var ELoop = _curry3(3, (params, body, span) => ({ _tag: "ELoop", params, body, span }));
var ERecur = _curry3(2, (args, span) => ({ _tag: "ERecur", args, span }));
var EInterp = _curry3(2, (parts, span) => ({ _tag: "EInterp", parts, span }));
var IPLit = (value) => ({ _tag: "IPLit", value });
var IPExpr = (expr) => ({ _tag: "IPExpr", expr });
var PWild = (span) => ({ _tag: "PWild", span });
var PUnit = (span) => ({ _tag: "PUnit", span });
var PBind = _curry3(2, (name, span) => ({ _tag: "PBind", name, span }));
var PAs = _curry3(4, (pat, name, nameSpan, span) => ({ _tag: "PAs", pat, name, nameSpan, span }));
var PLit2 = _curry3(3, (value, raw, span) => ({ _tag: "PLit", value, raw, span }));
var PBool = _curry3(2, (value, span) => ({ _tag: "PBool", value, span }));
var PStr = _curry3(2, (value, span) => ({ _tag: "PStr", value, span }));
var PTuple = _curry3(2, (elems, span) => ({ _tag: "PTuple", elems, span }));
var PRecord = _curry3(2, (fields, span) => ({ _tag: "PRecord", fields, span }));
var PCtor = _curry3(4, (ctor, args, ns, span) => ({ _tag: "PCtor", ctor, args, ns, span }));
var PArr = _curry3(3, (elems, rest, span) => ({ _tag: "PArr", elems, rest, span }));
var PList = _curry3(3, (elems, rest, span) => ({ _tag: "PList", elems, rest, span }));
var POr = _curry3(2, (alts, span) => ({ _tag: "POr", alts, span }));
var TyName = _curry3(2, (name, span) => ({ _tag: "TyName", name, span }));
var TyArrow = _curry3(3, (from, to, span) => ({ _tag: "TyArrow", from, to, span }));
var TyApp = _curry3(3, (ctor, args, span) => ({ _tag: "TyApp", ctor, args, span }));
var TyTuple = _curry3(2, (elems, span) => ({ _tag: "TyTuple", elems, span }));
var TyList = _curry3(2, (elem, span) => ({ _tag: "TyList", elem, span }));
var TyQual = _curry3(5, (alias, name, nameSpan, args, span) => ({ _tag: "TyQual", alias, name, nameSpan, args, span }));
var TyLit = _curry3(2, (value, span) => ({ _tag: "TyLit", value, span }));
var TyUnion = _curry3(2, (members, span) => ({ _tag: "TyUnion", members, span }));
var SLet = _curry3(7, (name, nameSpan, annot, value, exported, doc, span) => ({ _tag: "SLet", name, nameSpan, annot, value, exported, doc, span }));
var SType = _curry3(9, (name, nameSpan, params, ctors, alias, aliasType, exported, doc, span) => ({ _tag: "SType", name, nameSpan, params, ctors, alias, aliasType, exported, doc, span }));
var SExtern = _curry3(10, (name, nameSpan, params, typeExpr, module, imported, curried, exported, doc, span) => ({ _tag: "SExtern", name, nameSpan, params, typeExpr, module, imported, curried, exported, doc, span }));
var SImport = _curry3(3, (names, from, span) => ({ _tag: "SImport", names, from, span }));
var SImportNs = _curry3(3, (alias, from, span) => ({ _tag: "SImportNs", alias, from, span }));
var SExpr = _curry3(2, (value, span) => ({ _tag: "SExpr", value, span }));
var SError = (span) => ({ _tag: "SError", span });
var stmtSpan = (s) => {
  const $match = s;
  switch ($match._tag) {
    case "SLet": {
      const { span: sp } = $match;
      return sp;
    }
    case "SType": {
      const { span: sp } = $match;
      return sp;
    }
    case "SExtern": {
      const { span: sp } = $match;
      return sp;
    }
    case "SImport": {
      const { span: sp } = $match;
      return sp;
    }
    case "SImportNs": {
      const { span: sp } = $match;
      return sp;
    }
    case "SExpr": {
      const { span: sp } = $match;
      return sp;
    }
    case "SError": {
      const { span: sp } = $match;
      return sp;
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};

import { Err as Err7, None as None11, Ok as Ok7, Some as Some11, _Array_append as _Array_append9, _Array_concat as _Array_concat5, _Array_get as _Array_get10, _Array_prepend as _Array_prepend4, _Option_exists as _Option_exists3, _Option_isSome as _Option_isSome2, _Option_match as _Option_match11, _Option_unwrapOr as _Option_unwrapOr6, _Result_flatMap as _Result_flatMap5, _Result_map as _Result_map5, _Str_codeAt as _Str_codeAt4, _Str_contains as _Str_contains2, _Str_fromCode as _Str_fromCode2, _curry as _curry12, _done as _done5, _recur as _recur5, _tuple as _tuple7, eq as eq7, length as length9, map as map6, show as show4 } from "@mochi/compiler/runtime";

import { Err as Err6, None as None10, Ok as Ok6, Some as Some10, _Array_append as _Array_append8, _Array_concat as _Array_concat4, _Array_find as _Array_find3, _Array_get as _Array_get9, _Option_match as _Option_match10, _Result_match as _Result_match3, _curry as _curry11, eq as eq6, filter as filter3, length as length8, map as map5 } from "@mochi/compiler/runtime";

import { Err as Err3, None as None6, Ok as Ok3, Some as Some6, _Array_append as _Array_append6, _Array_concat as _Array_concat3, _Array_find, _Array_get as _Array_get5, _Map_get as _Map_get2, _Map_keys as _Map_keys2, _Option_exists as _Option_exists2, _Option_isSome, _Option_match as _Option_match6, _Option_unwrapOr as _Option_unwrapOr3, _Result_flatMap as _Result_flatMap2, _Result_map as _Result_map2, _Str_codeAt as _Str_codeAt2, _Str_contains, _Str_join as _Str_join3, _Str_length as _Str_length4, _Str_slice as _Str_slice3, _Str_split as _Str_split3, _Str_startsWith as _Str_startsWith2, _curry as _curry7, _tuple as _tuple3, eq as eq4, length as length4, map as map2, reduce, show as show2 } from "@mochi/compiler/runtime";

import { Err as Err2, None as None3, Ok as Ok2, Some as Some3, _Array_append as _Array_append3, _Array_concat as _Array_concat2, _Array_flatMap as _Array_flatMap2, _Array_get as _Array_get2, _Array_prepend, _Array_tail as _Array_tail2, _Map_get, _Map_getOr, _Map_has, _Map_keys, _Map_set, _Map_values, _Option_match as _Option_match3, _Result_flatMap, _Result_map, _Result_match as _Result_match2, _Set_add, _Set_fromArray as _Set_fromArray2, _Set_has as _Set_has2, _Str_join as _Str_join2, _curry as _curry4, _tuple, eq as eq2, floor, length as length2, map, show } from "@mochi/compiler/runtime";
var TyVar = (id) => ({ _tag: "TyVar", id });
var TyCon = _curry4(2, (name, args) => ({ _tag: "TyCon", name, args }));
var TyFn = _curry4(2, (from, to) => ({ _tag: "TyFn", from, to }));
var TyRecord = (row) => ({ _tag: "TyRecord", row });
var TySingleton = _curry4(2, (base, value) => ({ _tag: "TySingleton", base, value }));
var TyOneOf = (members) => ({ _tag: "TyOneOf", members });
var RowEmpty = { _tag: "RowEmpty" };
var RowVar = (id) => ({ _tag: "RowVar", id });
var RowExtend = _curry4(4, (label, fieldType, optional, rest) => ({ _tag: "RowExtend", label, fieldType, optional, rest }));
var tVar = (id) => TyVar(id);
var tCon$ = (name, args) => TyCon(name, args);
var tCon = _curry4(2, tCon$);
var tArrow$ = (fromT, toT) => TyFn(fromT, toT);
var tArrow = _curry4(2, tArrow$);
var tRecord = (row) => TyRecord(row);
var tPrim = (name) => TyCon(name, []);
var tLit = (value) => TySingleton("string", value);
var typeEq = (a, b) => {
  const $match = a;
  switch ($match._tag) {
    case "TyVar": {
      const { id: aid } = $match;
      const $match$ = b;
      switch ($match$._tag) {
        case "TyVar": {
          const { id: bid } = $match$;
          return aid === bid;
        }
        default: {
          return false;
        }
      }
    }
    case "TyCon": {
      const { name: aname, args: aargs } = $match;
      const $match$ = b;
      switch ($match$._tag) {
        case "TyCon": {
          const { name: bname, args: bargs } = $match$;
          return aname === bname && length2(aargs) === length2(bargs) && typeEqList(aargs, bargs, 0);
        }
        default: {
          return false;
        }
      }
    }
    case "TyFn": {
      const { from: af, to: at } = $match;
      const $match$ = b;
      switch ($match$._tag) {
        case "TyFn": {
          const { from: bf, to: bt } = $match$;
          return typeEq(af, bf) && typeEq(at, bt);
        }
        default: {
          return false;
        }
      }
    }
    case "TyRecord": {
      const { row: arow } = $match;
      const $match$ = b;
      switch ($match$._tag) {
        case "TyRecord": {
          const { row: brow } = $match$;
          return rowEq(arow, brow);
        }
        default: {
          return false;
        }
      }
    }
    case "TySingleton": {
      const { base: abase, value: aval } = $match;
      const $match$ = b;
      switch ($match$._tag) {
        case "TySingleton": {
          const { base: bbase, value: bval } = $match$;
          return abase === bbase && aval === bval;
        }
        default: {
          return false;
        }
      }
    }
    case "TyOneOf": {
      const { members: am } = $match;
      const $match$ = b;
      switch ($match$._tag) {
        case "TyOneOf": {
          const { members: bm } = $match$;
          return length2(am) === length2(bm) && allMembersIn(am, bm, 0);
        }
        default: {
          return false;
        }
      }
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
var typeEqList = (as_, bs, i) => _Option_match3(_Array_get2(i, as_), () => true, (a) => _Option_match3(_Array_get2(i, bs), () => false, (b) => typeEq(a, b) && typeEqList(as_, bs, i + 1)));
var memberEqIn = (t, xs, i) => _Option_match3(_Array_get2(i, xs), () => false, (x) => typeEq(t, x) ? true : memberEqIn(t, xs, i + 1));
var allMembersIn = (am, bm, i) => _Option_match3(_Array_get2(i, am), () => true, (m) => memberEqIn(m, bm, 0) && allMembersIn(am, bm, i + 1));
var rowEq = (a, b) => {
  const $match = a;
  switch ($match._tag) {
    case "RowEmpty": {
      const $match$ = b;
      switch ($match$._tag) {
        case "RowEmpty": {
          return true;
        }
        default: {
          return false;
        }
      }
    }
    case "RowVar": {
      const { id: aid } = $match;
      const $match$ = b;
      switch ($match$._tag) {
        case "RowVar": {
          const { id: bid } = $match$;
          return aid === bid;
        }
        default: {
          return false;
        }
      }
    }
    case "RowExtend": {
      const { label: al, fieldType: at, optional: ao, rest: ar } = $match;
      const $match$ = b;
      switch ($match$._tag) {
        case "RowExtend": {
          const { label: bl, fieldType: bt, optional: bo, rest: br } = $match$;
          return al === bl && eq2(ao, bo) && typeEq(at, bt) && rowEq(ar, br);
        }
        default: {
          return false;
        }
      }
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
var flattenUnionFrom = (members, acc, i) => _Option_match3(_Array_get2(i, members), () => acc, (t) => {
  const $match = t;
  switch ($match._tag) {
    case "TyOneOf": {
      const { members: ms } = $match;
      return flattenUnionFrom(members, flattenUnionFrom(ms, acc, 0), i + 1);
    }
    default: {
      return flattenUnionFrom(members, memberEqIn(t, acc, 0) ? acc : _Array_append3(t, acc), i + 1);
    }
  }
});
var tUnion = (members) => {
  const flat = flattenUnionFrom(members, [], 0);
  return ((_v) => _v.length === 0 ? tPrim("string") : _v.length === 1 && _v[0]._tag === "TySingleton" ? TyOneOf(flat) : _v.length === 1 ? (([only]) => only)(_v) : TyOneOf(flat))(flat);
};
var TUPLE = "tuple";
var tTuple = (elems) => TyCon(TUPLE, elems);
var UNIT = "unit";
var tUnit = TyCon(UNIT, []);
var isUnit = (t) => {
  const $match = t;
  switch ($match._tag) {
    case "TyCon": {
      const { name, args } = $match;
      return name === UNIT && length2(args) === 0;
    }
    default: {
      return false;
    }
  }
};
var rVar = (id) => RowVar(id);
var rExtend$ = (label, fieldType, rest) => RowExtend(label, fieldType, false, rest);
var rExtend = _curry4(3, rExtend$);
var rField$ = (label, fieldType, rest, optional) => RowExtend(label, fieldType, optional, rest);
var rField = _curry4(4, rField$);
var showTypeArgs = (args) => _Str_join2(", ", map(showType, args));
var showType = (t) => {
  const $match = t;
  switch ($match._tag) {
    case "TyVar": {
      const { id } = $match;
      return `'t${show(id)}`;
    }
    case "TyCon": {
      const { name, args } = $match;
      return ((_v) => _v.length === 1 && (([elem]) => name === "Array")(_v) ? (([elem]) => `[${showType(elem)}]`)(_v) : _v.length === 0 && name === UNIT ? "()" : name === TUPLE ? `(${showTypeArgs(args)})` : length2(args) === 0 ? name : `${name}<${showTypeArgs(args)}>`)(args);
    }
    case "TyFn": {
      const { from, to } = $match;
      const fromS = ((_v) => _v._tag === "TyFn" ? `(${showType(from)})` : showType(from))(from);
      return `${fromS} -> ${showType(to)}`;
    }
    case "TyRecord": {
      const { row } = $match;
      return showRow(row);
    }
    case "TySingleton": {
      const { base, value } = $match;
      return base === "string" ? show(value) : value;
    }
    case "TyOneOf": {
      const { members } = $match;
      return _Str_join2(" | ", map(showType, members));
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
var showRowFields = (row) => {
  const $match = row;
  switch ($match._tag) {
    case "RowExtend": {
      const { label, fieldType, optional, rest } = $match;
      return (([fields, tailId]) => _tuple(_Array_prepend(`${label}${optional ? "?" : ""}: ${showType(fieldType)}`, fields), tailId))(showRowFields(rest));
    }
    case "RowVar": {
      const { id } = $match;
      return _tuple([], Some3(id));
    }
    case "RowEmpty": {
      return _tuple([], None3);
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
var showRow = (row) => (([fields, tailId]) => {
  const tail = _Option_match3(tailId, () => "", (id) => `${length2(fields) === 0 ? "" : " "}| 'r${show(id)}`);
  return length2(fields) === 0 && tail === "" ? "{}" : `{ ${_Str_join2(", ", fields)}${tail} }`;
})(showRowFields(row));
var someOfFrom = _curry4(3, (f, xs, i) => _Option_match3(_Array_get2(i, xs), () => false, (x) => f(x) ? true : someOfFrom(f, xs, i + 1)));
var someOf = _curry4(2, (f, xs) => someOfFrom(f, xs, 0));
var mkSt = (start) => ({ tv: new Map, rv: new Map, next: start, recorded: { cur: [], full: [] }, letSpans: new Map, letUses: new Map, eqVars: _Set_fromArray2([]), ordVars: _Set_fromArray2([]), eqRows: _Set_fromArray2([]), ordRows: _Set_fromArray2([]), variants: new Map });
var ID_CHUNK = 64;
var idGet = _curry4(2, (id, m) => _Option_match3(_Map_get(floor(id / ID_CHUNK), m), () => None3, (chunk) => _Map_get(id, chunk)));
var idSet = _curry4(3, (id, v, m) => {
  const k = floor(id / ID_CHUNK);
  return _Map_set(k, _Map_set(id, v, _Map_getOr(new Map, k, m)), m);
});
var idKeys = (m) => _Array_flatMap2(_Map_keys, _Map_values(m));
var recordSymAt = (span, t, sym, st) => {
  const rec = st.recorded;
  const at = { span, ty: t, sym };
  return { ...st, recorded: length2(rec.cur) < ID_CHUNK ? { cur: _Array_append3(at, rec.cur), full: rec.full } : { cur: [at], full: _Array_append3(rec.cur, rec.full) } };
};
var recordAt$ = (span, t, st) => recordSymAt(span, t, None3, st);
var recordAt = _curry4(3, recordAt$);
var recordBinder$ = (span, t, kind, name, doc, st) => recordSymAt(span, t, Some3({ kind, name, doc }), st);
var recordBinder = _curry4(6, recordBinder$);
var recordedTypes = (st) => _Array_concat2(_Array_flatMap2((c) => c, st.recorded.full), st.recorded.cur);
var spanKeyOf = (sp) => `${show(sp.start)}:${show(sp.end)}`;
var noteLet$ = (span, st) => {
  const k = spanKeyOf(span);
  return { ...st, letSpans: _Map_set(k, span, st.letSpans), letUses: _Map_set(k, [], st.letUses) };
};
var noteLet = _curry4(2, noteLet$);
var noteUse = _curry4(3, (span, t, st) => {
  const k = spanKeyOf(span);
  return _Option_match3(_Map_get(k, st.letUses), () => st, (uses) => ({ ...st, letUses: _Map_set(k, _Array_append3(t, uses), st.letUses) }));
});
var fail = (message) => Err2({ message });
var freshVar = (st) => _tuple(tVar(st.next), { ...st, next: st.next + 1 });
var freshRowVar = (st) => _tuple(rVar(st.next), { ...st, next: st.next + 1 });
var resolve$ = (t, st) => {
  const $match = t;
  switch ($match._tag) {
    case "TyVar": {
      const { id } = $match;
      return _Option_match3(idGet(id, st.tv), () => t, (next) => resolve$(next, st));
    }
    default: {
      return t;
    }
  }
};
var resolve = _curry4(2, resolve$);
var resolveRow = (r, st) => {
  const $match = r;
  switch ($match._tag) {
    case "RowVar": {
      const { id } = $match;
      return _Option_match3(idGet(id, st.rv), () => r, (next) => resolveRow(next, st));
    }
    default: {
      return r;
    }
  }
};
var zonk$ = (t, st) => {
  const $match = resolve$(t, st);
  switch ($match._tag) {
    case "TyVar": {
      const { id } = $match;
      return tVar(id);
    }
    case "TyCon": {
      const { name, args } = $match;
      return tCon$(name, map((a) => zonk$(a, st), args));
    }
    case "TyFn": {
      const { from, to } = $match;
      return tArrow$(zonk$(from, st), zonk$(to, st));
    }
    case "TyRecord": {
      const { row } = $match;
      return tRecord(zonkRow(row, st));
    }
    case "TySingleton": {
      const { base, value } = $match;
      return TySingleton(base, value);
    }
    case "TyOneOf": {
      const { members } = $match;
      return tUnion(map((m) => zonk$(m, st), members));
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
var zonk = _curry4(2, zonk$);
var zonkRow = (row, st) => {
  const $match = resolveRow(row, st);
  switch ($match._tag) {
    case "RowExtend": {
      const { label, fieldType, optional, rest } = $match;
      return rField$(label, zonk$(fieldType, st), zonkRow(rest, st), optional);
    }
    default: {
      const r = $match;
      return r;
    }
  }
};
var occurs$ = (id, t, st) => {
  const $match = resolve$(t, st);
  switch ($match._tag) {
    case "TyVar": {
      const { id: rid } = $match;
      return rid === id;
    }
    case "TyCon": {
      const { args } = $match;
      return someOf((a) => occurs$(id, a, st), args);
    }
    case "TyFn": {
      const { from, to } = $match;
      return occurs$(id, from, st) || occurs$(id, to, st);
    }
    case "TyRecord": {
      const { row } = $match;
      return occursRow(id, row, st);
    }
    case "TySingleton": {
      return false;
    }
    case "TyOneOf": {
      const { members } = $match;
      return someOf((m) => occurs$(id, m, st), members);
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
var occurs = _curry4(3, occurs$);
var occursRow = (id, row, st) => {
  const $match = resolveRow(row, st);
  switch ($match._tag) {
    case "RowExtend": {
      const { fieldType, rest } = $match;
      return occurs$(id, fieldType, st) || occursRow(id, rest, st);
    }
    default: {
      return false;
    }
  }
};
var rowVarOccurs$ = (id, row, st) => {
  const $match = resolveRow(row, st);
  switch ($match._tag) {
    case "RowVar": {
      const { id: rid } = $match;
      return rid === id;
    }
    case "RowExtend": {
      const { fieldType, rest } = $match;
      return rowVarOccursInType(id, fieldType, st) || rowVarOccurs$(id, rest, st);
    }
    case "RowEmpty": {
      return false;
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
var rowVarOccurs = _curry4(3, rowVarOccurs$);
var rowVarOccursInType = (id, t, st) => {
  const $match = resolve$(t, st);
  switch ($match._tag) {
    case "TyVar": {
      return false;
    }
    case "TyCon": {
      const { args } = $match;
      return someOf((a) => rowVarOccursInType(id, a, st), args);
    }
    case "TyFn": {
      const { from, to } = $match;
      return rowVarOccursInType(id, from, st) || rowVarOccursInType(id, to, st);
    }
    case "TyRecord": {
      const { row } = $match;
      return rowVarOccurs$(id, row, st);
    }
    case "TySingleton": {
      return false;
    }
    case "TyOneOf": {
      const { members } = $match;
      return someOf((m) => rowVarOccursInType(id, m, st), members);
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
var isArrowT = (t) => {
  const $match = t;
  switch ($match._tag) {
    case "TyFn": {
      return true;
    }
    default: {
      return false;
    }
  }
};
var isCollection = (name) => name === "Array" || name === "List" || name === "Set" || name === "Map" || name === "Dict";
var isTupleT = (t) => {
  const $match = t;
  switch ($match._tag) {
    case "TyCon": {
      const { name } = $match;
      return name === TUPLE;
    }
    default: {
      return false;
    }
  }
};
var tupleParenMsg = (a, b, shown) => !eq2(isTupleT(a), isTupleT(b)) ? `${shown} \u2014 ((a, b)) => takes one tuple; (a, b) => takes two arguments` : shown;
var collectionUnifyMsg = (aname, bname, shown) => aname === bname || !isCollection(aname) || !isCollection(bname) ? shown : ((other) => ((hint) => `${shown} \u2014 ${hint}`)(other === "List" ? "unqualified map/filter/length expect Array; use List.map" : other === "Set" ? "unqualified map/filter/length expect Array; convert with Set.toArray or use Set.*" : other === "Map" ? "unqualified map/filter/length expect Array; use Map.*" : `${aname} and ${bname} are distinct collections`))(aname === "Array" ? bname : bname === "Array" ? aname : "");
var unifyMismatch = _curry4(2, (ra, rb) => !eq2(isArrowT(ra), isArrowT(rb)) ? (([fn, val]) => fail(tupleParenMsg(ra, rb, `cannot unify ${showType(ra)} with ${showType(rb)} \u2014 a function (${showType(fn)}) was used where a ${showType(val)} was expected; a call may be missing an argument`)))(isArrowT(ra) ? _tuple(ra, rb) : _tuple(rb, ra)) : fail(tupleParenMsg(ra, rb, `cannot unify ${showType(ra)} with ${showType(rb)}`)));
var unifyArgs = (as_, bs, i, st) => _Option_match3(_Array_get2(i, as_), () => Ok2(st), (a) => _Option_match3(_Array_get2(i, bs), () => Ok2(st), (b) => _Result_flatMap((s1) => unifyArgs(as_, bs, i + 1, s1), unify$(a, b, st))));
var isPrimT = (t, name) => {
  const $match = t;
  switch ($match._tag) {
    case "TyCon": {
      const { name: n, args } = $match;
      return n === name && length2(args) === 0;
    }
    default: {
      return false;
    }
  }
};
var isLitOnlyUnion = (members) => ((_v) => _v.length === 0 ? true : _v.length >= 1 && _v[0]._tag === "TySingleton" ? (([, ...rest]) => isLitOnlyUnion(rest))(_v) : false)(members);
var widenLitBindingsFrom = (ids, i, lit, st) => _Option_match3(_Array_get2(i, ids), () => st, (id) => _Option_match3(idGet(id, st.tv), () => widenLitBindingsFrom(ids, i + 1, lit, st), (t) => {
  const $match = resolve$(t, st);
  switch ($match._tag) {
    case "TySingleton": {
      const { base, value } = $match;
      const $match$ = lit;
      switch ($match$._tag) {
        case "TySingleton": {
          const { base: lbase, value: lvalue } = $match$;
          return base === lbase && value === lvalue ? widenLitBindingsFrom(ids, i + 1, lit, { ...st, tv: idSet(id, tPrim(base), st.tv) }) : widenLitBindingsFrom(ids, i + 1, lit, st);
        }
        default: {
          return widenLitBindingsFrom(ids, i + 1, lit, st);
        }
      }
    }
    default: {
      return widenLitBindingsFrom(ids, i + 1, lit, st);
    }
  }
}));
var widenLitBindings = (lit, st) => widenLitBindingsFrom(idKeys(st.tv), 0, lit, st);
var litInUnionFrom = (lit, members, i, st) => _Option_match3(_Array_get2(i, members), () => fail(`cannot unify ${showType(lit)} with ${showType(TyOneOf(members))}`), (m) => {
  const $match = m;
  switch ($match._tag) {
    case "TySingleton": {
      const { base, value } = $match;
      const $match$ = lit;
      switch ($match$._tag) {
        case "TySingleton": {
          const { base: lbase, value: lvalue } = $match$;
          return base === lbase && value === lvalue ? Ok2(st) : litInUnionFrom(lit, members, i + 1, st);
        }
        default: {
          return litInUnionFrom(lit, members, i + 1, st);
        }
      }
    }
    default: {
      return _Result_match2(unify$(lit, m, st), () => litInUnionFrom(lit, members, i + 1, st), (st1) => Ok2(st1));
    }
  }
});
var unifyMemberAgainstUnionFrom = (member, members, i, st) => {
  const $match = member;
  switch ($match._tag) {
    case "TySingleton": {
      return litInUnionFrom(member, members, 0, st);
    }
    default: {
      return unifyConcreteAgainstUnionFrom(member, members, i, st);
    }
  }
};
var unifyConcreteAgainstUnionFrom = (member, members, i, st) => _Option_match3(_Array_get2(i, members), () => fail(`cannot unify ${showType(member)} with ${showType(TyOneOf(members))}`), (m) => _Result_match2(unify$(member, m, st), () => unifyConcreteAgainstUnionFrom(member, members, i + 1, st), (st1) => Ok2(st1)));
var unifyUnionMembersFrom = (members, u, i, st) => _Option_match3(_Array_get2(i, members), () => Ok2(st), (m) => {
  const $match = u;
  switch ($match._tag) {
    case "TyOneOf": {
      const { members: ums } = $match;
      return _Result_flatMap((s1) => unifyUnionMembersFrom(members, u, i + 1, s1), unifyMemberAgainstUnionFrom(m, ums, 0, st));
    }
    default: {
      return Ok2(st);
    }
  }
});
var unifyLitUnion = (a, b, st) => {
  const $match = a;
  switch ($match._tag) {
    case "TySingleton": {
      const { base: abase, value: aval } = $match;
      const $match$ = b;
      switch ($match$._tag) {
        case "TySingleton": {
          const { base: bbase, value: bval } = $match$;
          return abase === bbase && aval === bval ? Ok2(st) : abase === bbase ? Ok2(widenLitBindings(b, widenLitBindings(a, st))) : fail(`cannot unify ${showType(a)} with ${showType(b)}`);
        }
        case "TyOneOf": {
          const { members } = $match$;
          return litInUnionFrom(a, members, 0, st);
        }
        default: {
          return isPrimT(b, abase) ? Ok2(st) : fail(`cannot unify ${showType(a)} with ${showType(b)}`);
        }
      }
    }
    case "TyOneOf": {
      const { members: amembers } = $match;
      const $match$ = b;
      switch ($match$._tag) {
        case "TySingleton": {
          return litInUnionFrom(b, amembers, 0, st);
        }
        case "TyOneOf": {
          const { members: bmembers } = $match$;
          return _Result_flatMap((s1) => unifyUnionMembersFrom(bmembers, a, 0, s1), unifyUnionMembersFrom(amembers, b, 0, st));
        }
        default: {
          return isLitOnlyUnion(amembers) ? fail(`cannot unify ${showType(a)} with ${showType(b)}`) : unifyMemberAgainstUnionFrom(b, amembers, 0, st);
        }
      }
    }
    default: {
      const $match$ = b;
      switch ($match$._tag) {
        case "TySingleton": {
          const { base: bbase } = $match$;
          return isPrimT(a, bbase) ? Ok2(st) : fail(`cannot unify ${showType(a)} with ${showType(b)}`);
        }
        case "TyOneOf": {
          const { members: bmembers } = $match$;
          return isLitOnlyUnion(bmembers) ? fail(`cannot unify ${showType(a)} with ${showType(b)}`) : unifyMemberAgainstUnionFrom(a, bmembers, 0, st);
        }
        default: {
          return fail(`cannot unify ${showType(a)} with ${showType(b)}`);
        }
      }
    }
  }
};
var unify$ = (a, b, st) => {
  const ra = resolve$(a, st);
  const rb = resolve$(b, st);
  const $match = ra;
  switch ($match._tag) {
    case "TyVar": {
      const { id: aid } = $match;
      const $match$ = rb;
      switch ($match$._tag) {
        case "TyVar": {
          const { id: bid } = $match$;
          return aid === bid ? Ok2(st) : bindVar(aid, rb, st);
        }
        default: {
          return bindVar(aid, rb, st);
        }
      }
    }
    case "TyCon": {
      const { name: aname, args: aargs } = $match;
      const $match$ = rb;
      switch ($match$._tag) {
        case "TyVar": {
          const { id: bid } = $match$;
          return bindVar(bid, ra, st);
        }
        case "TyCon": {
          const { name: bname, args: bargs } = $match$;
          return aname === bname && length2(aargs) === length2(bargs) ? unifyArgs(aargs, bargs, 0, st) : fail(tupleParenMsg(ra, rb, collectionUnifyMsg(aname, bname, `cannot unify ${showType(ra)} with ${showType(rb)}`)));
        }
        case "TySingleton": {
          return unifyLitUnion(ra, rb, st);
        }
        case "TyOneOf": {
          return unifyLitUnion(ra, rb, st);
        }
        default: {
          return unifyMismatch(ra, rb);
        }
      }
    }
    case "TyFn": {
      const { from: afrom, to: ato } = $match;
      const $match$ = rb;
      switch ($match$._tag) {
        case "TyVar": {
          const { id: bid } = $match$;
          return bindVar(bid, ra, st);
        }
        case "TyFn": {
          const { from: bfrom, to: bto } = $match$;
          return _Result_flatMap((s1) => unify$(ato, bto, s1), unify$(afrom, bfrom, st));
        }
        case "TySingleton": {
          return unifyLitUnion(ra, rb, st);
        }
        case "TyOneOf": {
          return unifyLitUnion(ra, rb, st);
        }
        default: {
          return unifyMismatch(ra, rb);
        }
      }
    }
    case "TyRecord": {
      const { row: arow } = $match;
      const $match$ = rb;
      switch ($match$._tag) {
        case "TyVar": {
          const { id: bid } = $match$;
          return bindVar(bid, ra, st);
        }
        case "TyRecord": {
          const { row: brow } = $match$;
          return unifyRows$(arow, brow, st);
        }
        case "TySingleton": {
          return unifyLitUnion(ra, rb, st);
        }
        case "TyOneOf": {
          return unifyLitUnion(ra, rb, st);
        }
        default: {
          return unifyMismatch(ra, rb);
        }
      }
    }
    case "TySingleton": {
      const $match$ = rb;
      switch ($match$._tag) {
        case "TyVar": {
          const { id: bid } = $match$;
          return bindVar(bid, ra, st);
        }
        default: {
          return unifyLitUnion(ra, rb, st);
        }
      }
    }
    case "TyOneOf": {
      const $match$ = rb;
      switch ($match$._tag) {
        case "TyVar": {
          const { id: bid } = $match$;
          return bindVar(bid, ra, st);
        }
        default: {
          return unifyLitUnion(ra, rb, st);
        }
      }
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
var unify = _curry4(3, unify$);
var lazyListMsg = "cannot compare a lazy List: `==` and `compare` walk their operands structurally";
var obligateVar$ = (id, wantEq, wantOrd, st) => ({ ...st, eqVars: wantEq ? _Set_add(id, st.eqVars) : st.eqVars, ordVars: wantOrd ? _Set_add(id, st.ordVars) : st.ordVars });
var obligateVar = _curry4(4, obligateVar$);
var obligateRow$ = (id, wantEq, wantOrd, st) => ({ ...st, eqRows: wantEq ? _Set_add(id, st.eqRows) : st.eqRows, ordRows: wantOrd ? _Set_add(id, st.ordRows) : st.ordRows });
var obligateRow = _curry4(4, obligateRow$);
var varIdOf = (t) => {
  const $match = t;
  switch ($match._tag) {
    case "TyVar": {
      const { id } = $match;
      return id;
    }
    default: {
      return -1;
    }
  }
};
var rowIdOf = (row) => {
  const $match = row;
  switch ($match._tag) {
    case "RowVar": {
      const { id } = $match;
      return id;
    }
    default: {
      return -1;
    }
  }
};
var carryRowFlags = (id, field, tail, st) => {
  const wantEq = _Set_has2(id, st.eqRows);
  const wantOrd = _Set_has2(id, st.ordRows);
  return obligateRow$(rowIdOf(tail), wantEq, wantOrd, obligateVar$(varIdOf(field), wantEq, wantOrd, st));
};
var impose = (wantEq, wantOrd, t, seen, st) => wantEq || wantOrd ? imposeTy(wantEq, wantOrd, resolve$(t, st), seen, st) : Ok2(st);
var imposeArgsFrom = (wantEq, wantOrd, args, i, seen, st) => _Option_match3(_Array_get2(i, args), () => Ok2(st), (a) => _Result_match2(impose(wantEq, wantOrd, a, seen, st), (e) => Err2(e), (st1) => imposeArgsFrom(wantEq, wantOrd, args, i + 1, seen, st1)));
var substTy = (t, tmap) => {
  const $match = t;
  switch ($match._tag) {
    case "TyVar": {
      const { id } = $match;
      return _Map_getOr(t, id, tmap);
    }
    case "TyCon": {
      const { name, args } = $match;
      return tCon$(name, map((a) => substTy(a, tmap), args));
    }
    case "TyFn": {
      const { from, to } = $match;
      return tArrow$(substTy(from, tmap), substTy(to, tmap));
    }
    case "TyRecord": {
      const { row } = $match;
      return tRecord(substRow(row, tmap));
    }
    case "TySingleton": {
      const { base, value } = $match;
      return TySingleton(base, value);
    }
    case "TyOneOf": {
      const { members } = $match;
      return tUnion(map((m) => substTy(m, tmap), members));
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
var substRow = (row, tmap) => {
  const $match = row;
  switch ($match._tag) {
    case "RowEmpty": {
      return row;
    }
    case "RowVar": {
      return row;
    }
    case "RowExtend": {
      const { label, fieldType, optional, rest } = $match;
      return rField$(label, substTy(fieldType, tmap), substRow(rest, tmap), optional);
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
var bindArmParams = _curry4(3, (params, args, acc) => length2(params) === 0 || length2(args) === 0 ? acc : ((_v) => _v._tag === "Some" && _v.value._tag === "TyVar" ? (({ value: { id } }) => _Option_match3(_Array_get2(0, args), () => acc, (a) => bindArmParams(_Array_tail2(params), _Array_tail2(args), _Map_set(id, a, acc))))(_v) : bindArmParams(_Array_tail2(params), _Array_tail2(args), acc))(_Array_get2(0, params)));
var imposeArmFields = (wantEq, wantOrd, fields, i, seen, st) => _Option_match3(_Array_get2(i, fields), () => Ok2(st), (f) => _Result_match2(impose(wantEq, wantOrd, f, seen, st), (e) => Err2(e), (st1) => imposeArmFields(wantEq, wantOrd, fields, i + 1, seen, st1)));
var imposeArmsFrom = (wantEq, wantOrd, arms, args, i, seen, st) => _Option_match3(_Array_get2(i, arms), () => Ok2(st), (arm) => length2(arm.params) === length2(args) ? _Result_match2(imposeArmFields(wantEq, wantOrd, map((f) => substTy(f, bindArmParams(arm.params, args, new Map)), arm.fields), 0, seen, st), (e) => Err2(e), (st1) => imposeArmsFrom(wantEq, wantOrd, arms, args, i + 1, seen, st1)) : imposeArmsFrom(wantEq, wantOrd, arms, args, i + 1, seen, st));
var imposeVariant = (wantEq, wantOrd, name, args, seen, st) => _Set_has2(name, seen) ? Ok2(st) : _Option_match3(_Map_get(name, st.variants), () => Ok2(st), (info) => imposeArmsFrom(wantEq, wantOrd, info.arms, args, 0, _Set_add(name, seen), st));
var isHostOpaque = (name, st) => (name === "Task" || name === "Promise") && _Map_has(name, st.variants) === false;
var imposeTy = (wantEq, wantOrd, t, seen, st) => ((_v) => _v._tag === "TyVar" ? (({ id }) => Ok2(obligateVar$(id, wantEq, wantOrd, st)))(_v) : _v._tag === "TyCon" && _v.name === "List" ? fail(lazyListMsg) : _v._tag === "TyCon" ? (({ name, args }) => isHostOpaque(name, st) ? Ok2(st) : _Result_match2(imposeArgsFrom(wantEq, wantOrd, args, 0, seen, st), (e) => Err2(e), (st1) => imposeVariant(wantEq, wantOrd, name, args, seen, st1)))(_v) : _v._tag === "TyFn" ? Ok2(st) : _v._tag === "TyRecord" ? (({ row }) => imposeRow(wantEq, wantOrd, row, seen, st))(_v) : _v._tag === "TySingleton" ? Ok2(st) : _v._tag === "TyOneOf" ? (({ members }) => imposeArgsFrom(wantEq, wantOrd, members, 0, seen, st))(_v) : (() => {
  throw new Error("non-exhaustive match");
})())(t);
var imposeRow = (wantEq, wantOrd, row, seen, st) => {
  const $match = resolveRow(row, st);
  switch ($match._tag) {
    case "RowExtend": {
      const { fieldType, rest } = $match;
      return _Result_match2(impose(wantEq, wantOrd, fieldType, seen, st), (e) => Err2(e), (st1) => imposeRow(wantEq, wantOrd, rest, seen, st1));
    }
    case "RowVar": {
      const { id } = $match;
      return Ok2(obligateRow$(id, wantEq, wantOrd, st));
    }
    case "RowEmpty": {
      return Ok2(st);
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
var bindVar = (id, t, st) => occurs$(id, t, st) ? fail(`infinite type: 't${show(id)} occurs in ${showType(zonk$(t, st))}`) : ((wantEq) => ((wantOrd) => ((st1) => wantEq || wantOrd ? ((_v) => _v._tag === "TyVar" ? (({ id: bid }) => Ok2(obligateVar$(bid, wantEq, wantOrd, st1)))(_v) : ((bound) => impose(wantEq, wantOrd, bound, _Set_fromArray2([]), st1))(_v))(resolve$(t, st)) : Ok2(st1))({ ...st, tv: idSet(id, t, st.tv) }))(_Set_has2(id, st.ordVars)))(_Set_has2(id, st.eqVars));
var rewriteRow = (row, label, st) => {
  const $match = resolveRow(row, st);
  switch ($match._tag) {
    case "RowEmpty": {
      return fail(`record missing field '${label}'`);
    }
    case "RowExtend": {
      const { label: rlabel, fieldType: rtype, optional: ropt, rest: rrest } = $match;
      return rlabel === label ? Ok2(_tuple(rtype, ropt, rrest, st)) : _Result_map(([subType, subOpt, subRest, subSt]) => _tuple(subType, subOpt, rField$(rlabel, rtype, subRest, ropt), subSt), rewriteRow(rrest, label, st));
    }
    case "RowVar": {
      const { id: rid } = $match;
      return (([freshT, st1]) => (([freshTail, st2]) => {
        const st3 = carryRowFlags(rid, freshT, freshTail, st2);
        return Ok2(_tuple(freshT, false, freshTail, { ...st3, rv: idSet(rid, rExtend$(label, freshT, freshTail), st3.rv) }));
      })(freshRowVar(st1)))(freshVar(st));
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
var unifyRows$ = (r1, r2, st) => {
  const a = resolveRow(r1, st);
  const b = resolveRow(r2, st);
  const $match = a;
  switch ($match._tag) {
    case "RowEmpty": {
      const $match$ = b;
      switch ($match$._tag) {
        case "RowEmpty": {
          return Ok2(st);
        }
        case "RowVar": {
          const { id: bid } = $match$;
          return bindRowVar(bid, a, st);
        }
        case "RowExtend": {
          const { label } = $match$;
          return fail(`record missing field '${label}'`);
        }
        default: {
          throw new Error("non-exhaustive match");
        }
      }
    }
    case "RowVar": {
      const { id: aid } = $match;
      return bindRowVar(aid, b, st);
    }
    case "RowExtend": {
      const { label: alabel, fieldType: atype, optional: aopt, rest: arest } = $match;
      const $match$ = b;
      switch ($match$._tag) {
        case "RowEmpty": {
          return fail(`record has extra field '${alabel}'`);
        }
        case "RowVar": {
          const { id: bid } = $match$;
          return bindRowVar(bid, a, st);
        }
        case "RowExtend": {
          return _Result_flatMap(([btype, bopt, brest, s1]) => eq2(aopt, bopt) ? _Result_flatMap((s2) => unifyRows$(arest, brest, s2), unify$(atype, btype, s1)) : fail(aopt ? `record field '${alabel}' is optional but required on the other side` : `record field '${alabel}' is required but optional on the other side`), rewriteRow(b, alabel, st));
        }
        default: {
          throw new Error("non-exhaustive match");
        }
      }
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
var unifyRows = _curry4(3, unifyRows$);
var bindRowVar = (id, row, st) => ((_v) => _v._tag === "RowVar" && (({ id: rid }) => rid === id)(_v) ? (({ id: rid }) => Ok2(st))(_v) : ((r) => rowVarOccurs$(id, r, st) ? fail("infinite record type") : ((wantEq) => ((wantOrd) => ((st1) => wantEq || wantOrd ? ((_v) => _v._tag === "RowVar" ? (({ id: rid }) => Ok2(obligateRow$(rid, wantEq, wantOrd, st1)))(_v) : imposeRow(wantEq, wantOrd, r, _Set_fromArray2([]), st1))(r) : Ok2(st1))({ ...st, rv: idSet(id, r, st.rv) }))(_Set_has2(id, st.ordRows)))(_Set_has2(id, st.eqRows)))(_v))(resolveRow(row, st));
var fits$ = (actual, expected, st) => {
  const ra = resolve$(actual, st);
  const rb = resolve$(expected, st);
  const $match = ra;
  switch ($match._tag) {
    case "TyVar": {
      const { id: aid } = $match;
      return bindVar(aid, rb, st);
    }
    default: {
      const $match$ = rb;
      switch ($match$._tag) {
        case "TyVar": {
          const { id: bid } = $match$;
          return bindVar(bid, ra, st);
        }
        case "TyRecord": {
          const { row: erow } = $match$;
          const $match$$ = ra;
          switch ($match$$._tag) {
            case "TyRecord": {
              const { row: arow } = $match$$;
              return fitsRows(arow, erow, st);
            }
            default: {
              return unify$(actual, expected, st);
            }
          }
        }
        default: {
          return unify$(actual, expected, st);
        }
      }
    }
  }
};
var fits = _curry4(3, fits$);
var fitsRows = (actual, expected, st) => {
  const exp = resolveRow(expected, st);
  const act = resolveRow(actual, st);
  const $match = exp;
  switch ($match._tag) {
    case "RowVar": {
      const { id: eid } = $match;
      return bindRowVar(eid, act, st);
    }
    case "RowEmpty": {
      const $match$ = act;
      switch ($match$._tag) {
        case "RowEmpty": {
          return Ok2(st);
        }
        case "RowVar": {
          const { id: aid } = $match$;
          return bindRowVar(aid, exp, st);
        }
        case "RowExtend": {
          const { label } = $match$;
          return fail(`record has extra field '${label}'`);
        }
        default: {
          throw new Error("non-exhaustive match");
        }
      }
    }
    case "RowExtend": {
      const { label: elabel, fieldType: etype, optional: eopt, rest: erest } = $match;
      const rw = rewriteRow(act, elabel, st);
      return _Result_match2(rw, () => eopt ? fitsRows(act, erest, st) : fail(`record missing field '${elabel}'`), (hit) => (([htype, hopt, hrest, s1]) => hopt && !eopt ? fail(`record field '${elabel}' is required but missing or optional`) : _Result_flatMap((s2) => fitsRows(hrest, erest, s2), unify$(htype, etype, s1)))(hit));
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};

import { None as None4, Some as Some4, _Array_append as _Array_append4, _Array_get as _Array_get3, _Option_match as _Option_match4, _Str_codeAt, _Str_get as _Str_get3, _Str_length as _Str_length2, _Str_startsWith, _curry as _curry5, _tuple as _tuple2, eq as eq3, floor as floor2, max, min } from "@mochi/compiler/runtime";
var at = _curry5(3, (xs, i, fallback) => _Option_match4(_Array_get3(i, xs), () => fallback, (v) => v));
var charsEq = (a, i, b, j) => ((_v) => _v[0]._tag === "Some" && _v[1]._tag === "Some" ? (([{ value: x }, { value: y }]) => x === y)(_v) : false)(_tuple2(_Str_get3(i, a), _Str_get3(j, b)));
var initRow = (n) => {
  let j = 0;
  let row = [];
  while (true) {
    if (j > n) {
      return row;
    } else {
      {
        const $recur0 = j + 1;
        const $recur1 = _Array_append4(j, row);
        j = $recur0;
        row = $recur1;
        continue;
      }
    }
  }
};
var cellAt = (a, b, i, j, prev, cur) => {
  const cost = charsEq(a, i - 1, b, j - 1) ? 0 : 1;
  return min(min(at(cur, j - 1, 0) + 1, at(prev, j, 0) + 1), at(prev, j - 1, 0) + cost);
};
var fillRow = (a, b, i, prev, n) => {
  let j = 1;
  let cur = [i];
  while (true) {
    if (j > n) {
      return cur;
    } else {
      {
        const $recur0 = j + 1;
        const $recur1 = _Array_append4(cellAt(a, b, i, j, prev, cur), cur);
        j = $recur0;
        cur = $recur1;
        continue;
      }
    }
  }
};
var levFrom = (a, b, m, n) => {
  let i = 1;
  let prev = initRow(n);
  while (true) {
    if (i > m) {
      return at(prev, n, n);
    } else {
      {
        const $recur0 = i + 1;
        const $recur1 = fillRow(a, b, i, prev, n);
        i = $recur0;
        prev = $recur1;
        continue;
      }
    }
  }
};
var lev = (a, b) => {
  const m = _Str_length2(a);
  const n = _Str_length2(b);
  return m === 0 ? n : n === 0 ? m : levFrom(a, b, m, n);
};
var upperStart = (s) => _Option_match4(_Str_codeAt(0, s), () => false, (n) => n >= 65 && n <= 90);
var sameCaseClass = (a, b) => eq3(upperStart(a), upperStart(b));
var skipName = (want, n) => n === "" || n === want || _Str_startsWith("$", n) || _Str_startsWith("_", n) || !sameCaseClass(want, n);
var consider = (want, budget, best, bestDist, n) => skipName(want, n) ? _tuple2(best, bestDist) : ((d) => d <= budget && d < bestDist ? _tuple2(Some4(n), d) : _tuple2(best, bestDist))(lev(want, n));
var closestFrom = (want, names, i, budget, best, bestDist) => _Option_match4(_Array_get3(i, names), () => best, (n) => (([next, dist]) => closestFrom(want, names, i + 1, budget, next, dist))(consider(want, budget, best, bestDist, n)));
var closestName$ = (want, names) => {
  const budget = max(1, floor2(_Str_length2(want) / 3));
  return closestFrom(want, names, 0, budget, None4, _Str_length2(want) + 2);
};
var closestName = _curry5(2, closestName$);

import { _Array_append as _Array_append5, _Array_get as _Array_get4, _Option_match as _Option_match5, _Option_unwrapOr as _Option_unwrapOr2, _Str_length as _Str_length3, _Str_split as _Str_split2, _curry as _curry6, _done as _done3, _recur as _recur3, length as length3 } from "@mochi/compiler/runtime";
var DText = (s) => ({ _tag: "DText", s });
var DLine = _curry6(2, (hard, soft) => ({ _tag: "DLine", hard, soft }));
var DCat = (parts) => ({ _tag: "DCat", parts });
var DIndent = (doc) => ({ _tag: "DIndent", doc });
var DGroup = _curry6(2, (doc, breaks) => ({ _tag: "DGroup", doc, breaks }));
var INDENT = 2;
var txt = (s) => DText(s);
var cat = (parts) => DCat(parts);
var line = DLine(false, false);
var softline = DLine(false, true);
var hardline = DLine(true, false);
var indent = (doc) => DIndent(doc);
var group = (doc) => DGroup(doc, forcesBreak(doc));
var joinFrom = _curry6(4, (sep, parts, i, acc) => _Option_match5(_Array_get4(i, parts), () => acc, (p) => joinFrom(sep, parts, i + 1, i === 0 ? _Array_append5(p, acc) : _Array_append5(p, _Array_append5(sep, acc)))));
var join$ = (sep, parts) => DCat(joinFrom(sep, parts, 0, []));
var join = _curry6(2, join$);
var WNil = { _tag: "WNil" };
var WCons = _curry6(2, (head, tail) => ({ _tag: "WCons", head, tail }));
var consParts = (parts, i, m, tail) => {
  let k = length3(parts) - 1;
  let w = tail;
  while (true) {
    if (k < 0) {
      return w;
    } else {
      {
        const $loopMatch = _Array_get4(k, parts);
        if ($loopMatch._tag === "None") {
          return w;
        }
        if ($loopMatch._tag === "Some") {
          const { value: d } = $loopMatch;
          {
            const $recur0 = k - 1;
            const $recur1 = WCons({ i, m, d }, w);
            k = $recur0;
            w = $recur1;
            continue;
          }
        }
        throw new Error("non-exhaustive match");
      }
    }
  }
};
var fits2 = (width, start) => {
  let rem = width;
  let work = start;
  while (true) {
    if (rem < 0) {
      return false;
    } else {
      const _step = ((_v) => _v._tag === "WNil" ? _done3(true) : _v._tag === "WCons" ? (({ head: { i, m, d }, tail }) => ((_v) => _v._tag === "DText" ? (({ s }) => _recur3(rem - _Str_length3(s), tail))(_v) : _v._tag === "DVerbatim" ? _done3(true) : _v._tag === "DCat" ? (({ parts }) => _recur3(rem, consParts(parts, i, m, tail)))(_v) : _v._tag === "DIndent" ? (({ doc: inner }) => _recur3(rem, WCons({ i: i + INDENT, m, d: inner }, tail)))(_v) : _v._tag === "DGroup" ? (({ doc: inner }) => _recur3(rem, WCons({ i, m: "flat", d: inner }, tail)))(_v) : _v._tag === "DLine" ? (({ hard, soft }) => hard || m === "break" ? _done3(true) : _recur3(rem - (soft ? 0 : 1), tail))(_v) : _v._tag === "DLineSuffix" ? (({ doc: inner }) => _recur3(rem, WCons({ i, m, d: inner }, tail)))(_v) : _v._tag === "DBreakParent" ? _recur3(rem, tail) : (() => {
        throw new Error("non-exhaustive match");
      })())(d))(_v) : (() => {
        throw new Error("non-exhaustive match");
      })())(work);
      if (_step._tag === "recur") {
        [rem, work] = _step.args;
        continue;
      }
      return _step.value;
    }
  }
};
var anyForcesBreak = (parts, i) => _Option_match5(_Array_get4(i, parts), () => false, (p) => forcesBreak(p) || anyForcesBreak(parts, i + 1));
var forcesBreak = (d) => {
  const $match = d;
  switch ($match._tag) {
    case "DBreakParent": {
      return true;
    }
    case "DVerbatim": {
      return true;
    }
    case "DLine": {
      const { hard } = $match;
      return hard;
    }
    case "DCat": {
      const { parts } = $match;
      return anyForcesBreak(parts, 0);
    }
    case "DIndent": {
      const { doc: inner } = $match;
      return forcesBreak(inner);
    }
    case "DGroup": {
      const { breaks } = $match;
      return breaks;
    }
    case "DLineSuffix": {
      return false;
    }
    case "DText": {
      return false;
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
var spaces = (n) => {
  let k = n;
  let acc = "";
  while (true) {
    if (k <= 0) {
      return acc;
    } else {
      {
        const $recur0 = k - 1;
        const $recur1 = `${acc} `;
        k = $recur0;
        acc = $recur1;
        continue;
      }
    }
  }
};
var posAfter = (pos, s) => {
  const parts = _Str_split2(`
`, s);
  return length3(parts) === 1 ? pos + _Str_length3(s) : _Str_length3(_Option_unwrapOr2("", _Array_get4(length3(parts) - 1, parts)));
};
var consItems = (items, tail) => {
  let k = length3(items) - 1;
  let w = tail;
  while (true) {
    if (k < 0) {
      return w;
    } else {
      {
        const $loopMatch = _Array_get4(k, items);
        if ($loopMatch._tag === "None") {
          return w;
        }
        if ($loopMatch._tag === "Some") {
          const { value: it } = $loopMatch;
          {
            const $recur0 = k - 1;
            const $recur1 = WCons(it, w);
            k = $recur0;
            w = $recur1;
            continue;
          }
        }
        throw new Error("non-exhaustive match");
      }
    }
  }
};
var render$ = (root, width) => {
  let out = "";
  let pos = 0;
  let work = WCons({ i: 0, m: "break", d: root }, WNil);
  let sfx = [];
  while (true) {
    const _step = ((_v) => _v._tag === "WNil" ? length3(sfx) === 0 ? _done3(out) : _recur3(out, pos, consItems(sfx, WNil), []) : _v._tag === "WCons" ? (({ head: { i, m, d }, tail }) => ((_v) => _v._tag === "DText" ? (({ s }) => _recur3(`${out}${s}`, pos + _Str_length3(s), tail, sfx))(_v) : _v._tag === "DVerbatim" ? (({ s }) => _recur3(`${out}${s}`, posAfter(pos, s), tail, sfx))(_v) : _v._tag === "DCat" ? (({ parts }) => _recur3(out, pos, consParts(parts, i, m, tail), sfx))(_v) : _v._tag === "DIndent" ? (({ doc: inner }) => _recur3(out, pos, WCons({ i: i + INDENT, m, d: inner }, tail), sfx))(_v) : _v._tag === "DLine" ? (({ hard, soft }) => m === "flat" && !hard ? ((s) => _recur3(`${out}${s}`, pos + _Str_length3(s), tail, sfx))(soft ? "" : " ") : length3(sfx) === 0 ? _recur3(`${out}
${spaces(i)}`, i, tail, []) : _recur3(out, pos, consItems(sfx, WCons({ i, m, d }, tail)), []))(_v) : _v._tag === "DGroup" ? (({ doc: inner, breaks }) => m === "flat" ? _recur3(out, pos, WCons({ i, m, d: inner }, tail), sfx) : breaks ? _recur3(out, pos, WCons({ i, m: "break", d: inner }, tail), sfx) : ((cand) => fits2(width - pos, cand) ? _recur3(out, pos, cand, sfx) : _recur3(out, pos, WCons({ i, m: "break", d: inner }, tail), sfx))(WCons({ i, m: "flat", d: inner }, tail)))(_v) : _v._tag === "DLineSuffix" ? (({ doc: inner }) => _recur3(out, pos, tail, _Array_append5({ i, m, d: inner }, sfx)))(_v) : _v._tag === "DBreakParent" ? _recur3(out, pos, tail, sfx) : (() => {
      throw new Error("non-exhaustive match");
    })())(d))(_v) : (() => {
      throw new Error("non-exhaustive match");
    })())(work);
    if (_step._tag === "recur") {
      [out, pos, work, sfx] = _step.args;
      continue;
    }
    return _step.value;
  }
};
var render = _curry6(2, render$);

var _t0 = new Map([
  ["accessKey", "string"],
  ["ariaAtomic", "string|bool"],
  ["ariaBusy", "string|bool"],
  ["ariaChecked", "string|bool"],
  ["ariaColCount", "number"],
  ["ariaColIndex", "number"],
  ["ariaColSpan", "number"],
  ["ariaControls", "string"],
  ["ariaCurrent", "string|bool"],
  ["ariaDescribedBy", "string"],
  ["ariaDetails", "string"],
  ["ariaDisabled", "string|bool"],
  ["ariaErrorMessage", "string"],
  ["ariaExpanded", "string|bool"],
  ["ariaFlowTo", "string"],
  ["ariaHasPopup", "string|bool"],
  ["ariaHidden", "string|bool"],
  ["ariaInvalid", "string|bool"],
  ["ariaKeyShortcuts", "string"],
  ["ariaLabel", "string"],
  ["ariaLabelledBy", "string"],
  ["ariaLive", "enum:off,polite,assertive"],
  ["ariaModal", "string|bool"],
  ["ariaMultiSelectable", "string|bool"],
  ["ariaMultiline", "string|bool"],
  ["ariaOrientation", "enum:horizontal,vertical"],
  ["ariaPlaceholder", "string"],
  ["ariaPressed", "string|bool"],
  ["ariaReadOnly", "string|bool"],
  ["ariaRelevant", "string"],
  ["ariaRequired", "string|bool"],
  ["ariaRoleDescription", "string"],
  ["ariaRowCount", "number"],
  ["ariaRowIndex", "number"],
  ["ariaRowSpan", "number"],
  ["ariaSelected", "string|bool"],
  ["ariaSort", "enum:none,ascending,descending,other"],
  ["ariaValueMax", "number"],
  ["ariaValueMin", "number"],
  ["ariaValueNow", "number"],
  ["ariaValueText", "string"],
  ["autoCapitalize", "string"],
  ["autoCorrect", "string"],
  ["className", "string"],
  ["contentEditable", "string|bool"],
  ["dir", "enum:ltr,rtl,auto"],
  ["draggable", "bool"],
  ["hidden", "bool"],
  ["id", "string"],
  ["inputMode", "string"],
  ["key", "string|number"],
  ["lang", "string"],
  ["onAnimationEnd", "event"],
  ["onAnimationIteration", "event"],
  ["onAnimationStart", "event"],
  ["onAuxClick", "event"],
  ["onBlur", "event"],
  ["onCancel", "event"],
  ["onChange", "event"],
  ["onClick", "event"],
  ["onClose", "event"],
  ["onContextMenu", "event"],
  ["onCopy", "event"],
  ["onCut", "event"],
  ["onDoubleClick", "event"],
  ["onDrag", "event"],
  ["onDragEnd", "event"],
  ["onDragEnter", "event"],
  ["onDragLeave", "event"],
  ["onDragOver", "event"],
  ["onDragStart", "event"],
  ["onDrop", "event"],
  ["onError", "event"],
  ["onFocus", "event"],
  ["onGotPointerCapture", "event"],
  ["onInput", "event"],
  ["onInvalid", "event"],
  ["onKeyDown", "event"],
  ["onKeyPress", "event"],
  ["onKeyUp", "event"],
  ["onLoad", "event"],
  ["onLostPointerCapture", "event"],
  ["onMouseDown", "event"],
  ["onMouseEnter", "event"],
  ["onMouseLeave", "event"],
  ["onMouseMove", "event"],
  ["onMouseOut", "event"],
  ["onMouseOver", "event"],
  ["onMouseUp", "event"],
  ["onPaste", "event"],
  ["onPointerCancel", "event"],
  ["onPointerDown", "event"],
  ["onPointerEnter", "event"],
  ["onPointerLeave", "event"],
  ["onPointerMove", "event"],
  ["onPointerOut", "event"],
  ["onPointerOver", "event"],
  ["onPointerUp", "event"],
  ["onReset", "event"],
  ["onScroll", "event"],
  ["onScrollEnd", "event"],
  ["onSelect", "event"],
  ["onSubmit", "event"],
  ["onToggle", "event"],
  ["onTouchCancel", "event"],
  ["onTouchEnd", "event"],
  ["onTouchMove", "event"],
  ["onTouchStart", "event"],
  ["onTransitionCancel", "event"],
  ["onTransitionEnd", "event"],
  ["onTransitionRun", "event"],
  ["onTransitionStart", "event"],
  ["onWheel", "event"],
  ["popover", "string|bool"],
  ["popoverTarget", "string"],
  ["popoverTargetAction", "enum:toggle,show,hide"],
  ["ref", "any"],
  ["role", "string"],
  ["slot", "string"],
  ["spellCheck", "bool"],
  ["style", "any"],
  ["tabIndex", "number"],
  ["title", "string"],
  ["translate", "enum:yes,no"]
]);
var _t1 = new Map([
  ["accessKey", "string"],
  ["ariaAtomic", "string|bool"],
  ["ariaBusy", "string|bool"],
  ["ariaChecked", "string|bool"],
  ["ariaColCount", "number"],
  ["ariaColIndex", "number"],
  ["ariaColSpan", "number"],
  ["ariaControls", "string"],
  ["ariaCurrent", "string|bool"],
  ["ariaDescribedBy", "string"],
  ["ariaDetails", "string"],
  ["ariaDisabled", "string|bool"],
  ["ariaErrorMessage", "string"],
  ["ariaExpanded", "string|bool"],
  ["ariaFlowTo", "string"],
  ["ariaHasPopup", "string|bool"],
  ["ariaHidden", "string|bool"],
  ["ariaInvalid", "string|bool"],
  ["ariaKeyShortcuts", "string"],
  ["ariaLabel", "string"],
  ["ariaLabelledBy", "string"],
  ["ariaLive", "enum:off,polite,assertive"],
  ["ariaModal", "string|bool"],
  ["ariaMultiSelectable", "string|bool"],
  ["ariaMultiline", "string|bool"],
  ["ariaOrientation", "enum:horizontal,vertical"],
  ["ariaPlaceholder", "string"],
  ["ariaPressed", "string|bool"],
  ["ariaReadOnly", "string|bool"],
  ["ariaRelevant", "string"],
  ["ariaRequired", "string|bool"],
  ["ariaRoleDescription", "string"],
  ["ariaRowCount", "number"],
  ["ariaRowIndex", "number"],
  ["ariaRowSpan", "number"],
  ["ariaSelected", "string|bool"],
  ["ariaSort", "enum:none,ascending,descending,other"],
  ["ariaValueMax", "number"],
  ["ariaValueMin", "number"],
  ["ariaValueNow", "number"],
  ["ariaValueText", "string"],
  ["autoCapitalize", "string"],
  ["autoCorrect", "string"],
  ["className", "string"],
  ["contentEditable", "string|bool"],
  ["dir", "enum:ltr,rtl,auto"],
  ["draggable", "bool"],
  ["hidden", "bool"],
  ["id", "string"],
  ["inputMode", "string"],
  ["key", "string|number"],
  ["lang", "string"],
  ["onAnimationEnd", "event"],
  ["onAnimationIteration", "event"],
  ["onAnimationStart", "event"],
  ["onAuxClick", "event"],
  ["onBlur", "event"],
  ["onCancel", "event"],
  ["onChange", "event"],
  ["onClick", "event"],
  ["onClose", "event"],
  ["onContextMenu", "event"],
  ["onCopy", "event"],
  ["onCut", "event"],
  ["onDoubleClick", "event"],
  ["onDrag", "event"],
  ["onDragEnd", "event"],
  ["onDragEnter", "event"],
  ["onDragLeave", "event"],
  ["onDragOver", "event"],
  ["onDragStart", "event"],
  ["onDrop", "event"],
  ["onError", "event"],
  ["onFocus", "event"],
  ["onGotPointerCapture", "event"],
  ["onInput", "event"],
  ["onInvalid", "event"],
  ["onKeyDown", "event"],
  ["onKeyPress", "event"],
  ["onKeyUp", "event"],
  ["onLoad", "event"],
  ["onLostPointerCapture", "event"],
  ["onMouseDown", "event"],
  ["onMouseEnter", "event"],
  ["onMouseLeave", "event"],
  ["onMouseMove", "event"],
  ["onMouseOut", "event"],
  ["onMouseOver", "event"],
  ["onMouseUp", "event"],
  ["onPaste", "event"],
  ["onPointerCancel", "event"],
  ["onPointerDown", "event"],
  ["onPointerEnter", "event"],
  ["onPointerLeave", "event"],
  ["onPointerMove", "event"],
  ["onPointerOut", "event"],
  ["onPointerOver", "event"],
  ["onPointerUp", "event"],
  ["onReset", "event"],
  ["onScroll", "event"],
  ["onScrollEnd", "event"],
  ["onSelect", "event"],
  ["onSubmit", "event"],
  ["onToggle", "event"],
  ["onTouchCancel", "event"],
  ["onTouchEnd", "event"],
  ["onTouchMove", "event"],
  ["onTouchStart", "event"],
  ["onTransitionCancel", "event"],
  ["onTransitionEnd", "event"],
  ["onTransitionRun", "event"],
  ["onTransitionStart", "event"],
  ["onWheel", "event"],
  ["popover", "string|bool"],
  ["popoverTarget", "string"],
  ["popoverTargetAction", "enum:toggle,show,hide"],
  ["ref", "any"],
  ["role", "string"],
  ["slot", "string"],
  ["spellCheck", "bool"],
  ["style", "any"],
  ["tabIndex", "number"],
  ["title", "string"],
  ["translate", "enum:yes,no"],
  ["xmlns", "string"]
]);
var _t2 = new Map([
  ["accessKey", "string"],
  ["ariaAtomic", "string|bool"],
  ["ariaBusy", "string|bool"],
  ["ariaChecked", "string|bool"],
  ["ariaColCount", "number"],
  ["ariaColIndex", "number"],
  ["ariaColSpan", "number"],
  ["ariaControls", "string"],
  ["ariaCurrent", "string|bool"],
  ["ariaDescribedBy", "string"],
  ["ariaDetails", "string"],
  ["ariaDisabled", "string|bool"],
  ["ariaErrorMessage", "string"],
  ["ariaExpanded", "string|bool"],
  ["ariaFlowTo", "string"],
  ["ariaHasPopup", "string|bool"],
  ["ariaHidden", "string|bool"],
  ["ariaInvalid", "string|bool"],
  ["ariaKeyShortcuts", "string"],
  ["ariaLabel", "string"],
  ["ariaLabelledBy", "string"],
  ["ariaLive", "enum:off,polite,assertive"],
  ["ariaModal", "string|bool"],
  ["ariaMultiSelectable", "string|bool"],
  ["ariaMultiline", "string|bool"],
  ["ariaOrientation", "enum:horizontal,vertical"],
  ["ariaPlaceholder", "string"],
  ["ariaPressed", "string|bool"],
  ["ariaReadOnly", "string|bool"],
  ["ariaRelevant", "string"],
  ["ariaRequired", "string|bool"],
  ["ariaRoleDescription", "string"],
  ["ariaRowCount", "number"],
  ["ariaRowIndex", "number"],
  ["ariaRowSpan", "number"],
  ["ariaSelected", "string|bool"],
  ["ariaSort", "enum:none,ascending,descending,other"],
  ["ariaValueMax", "number"],
  ["ariaValueMin", "number"],
  ["ariaValueNow", "number"],
  ["ariaValueText", "string"],
  ["autoCapitalize", "string"],
  ["autoCorrect", "string"],
  ["className", "string"],
  ["contentEditable", "string|bool"],
  ["dir", "enum:ltr,rtl,auto"],
  ["draggable", "bool"],
  ["hidden", "bool"],
  ["href", "string"],
  ["id", "string"],
  ["inputMode", "string"],
  ["key", "string|number"],
  ["lang", "string"],
  ["onAnimationEnd", "event"],
  ["onAnimationIteration", "event"],
  ["onAnimationStart", "event"],
  ["onAuxClick", "event"],
  ["onBlur", "event"],
  ["onCancel", "event"],
  ["onChange", "event"],
  ["onClick", "event"],
  ["onClose", "event"],
  ["onContextMenu", "event"],
  ["onCopy", "event"],
  ["onCut", "event"],
  ["onDoubleClick", "event"],
  ["onDrag", "event"],
  ["onDragEnd", "event"],
  ["onDragEnter", "event"],
  ["onDragLeave", "event"],
  ["onDragOver", "event"],
  ["onDragStart", "event"],
  ["onDrop", "event"],
  ["onError", "event"],
  ["onFocus", "event"],
  ["onGotPointerCapture", "event"],
  ["onInput", "event"],
  ["onInvalid", "event"],
  ["onKeyDown", "event"],
  ["onKeyPress", "event"],
  ["onKeyUp", "event"],
  ["onLoad", "event"],
  ["onLostPointerCapture", "event"],
  ["onMouseDown", "event"],
  ["onMouseEnter", "event"],
  ["onMouseLeave", "event"],
  ["onMouseMove", "event"],
  ["onMouseOut", "event"],
  ["onMouseOver", "event"],
  ["onMouseUp", "event"],
  ["onPaste", "event"],
  ["onPointerCancel", "event"],
  ["onPointerDown", "event"],
  ["onPointerEnter", "event"],
  ["onPointerLeave", "event"],
  ["onPointerMove", "event"],
  ["onPointerOut", "event"],
  ["onPointerOver", "event"],
  ["onPointerUp", "event"],
  ["onReset", "event"],
  ["onScroll", "event"],
  ["onScrollEnd", "event"],
  ["onSelect", "event"],
  ["onSubmit", "event"],
  ["onToggle", "event"],
  ["onTouchCancel", "event"],
  ["onTouchEnd", "event"],
  ["onTouchMove", "event"],
  ["onTouchStart", "event"],
  ["onTransitionCancel", "event"],
  ["onTransitionEnd", "event"],
  ["onTransitionRun", "event"],
  ["onTransitionStart", "event"],
  ["onWheel", "event"],
  ["popover", "string|bool"],
  ["popoverTarget", "string"],
  ["popoverTargetAction", "enum:toggle,show,hide"],
  ["ref", "any"],
  ["role", "string"],
  ["slot", "string"],
  ["spellCheck", "bool"],
  ["style", "any"],
  ["tabIndex", "number"],
  ["target", "string"],
  ["title", "string"],
  ["translate", "enum:yes,no"]
]);
var _t3 = new Map([
  ["accessKey", "string"],
  ["ariaAtomic", "string|bool"],
  ["ariaBusy", "string|bool"],
  ["ariaChecked", "string|bool"],
  ["ariaColCount", "number"],
  ["ariaColIndex", "number"],
  ["ariaColSpan", "number"],
  ["ariaControls", "string"],
  ["ariaCurrent", "string|bool"],
  ["ariaDescribedBy", "string"],
  ["ariaDetails", "string"],
  ["ariaDisabled", "string|bool"],
  ["ariaErrorMessage", "string"],
  ["ariaExpanded", "string|bool"],
  ["ariaFlowTo", "string"],
  ["ariaHasPopup", "string|bool"],
  ["ariaHidden", "string|bool"],
  ["ariaInvalid", "string|bool"],
  ["ariaKeyShortcuts", "string"],
  ["ariaLabel", "string"],
  ["ariaLabelledBy", "string"],
  ["ariaLive", "enum:off,polite,assertive"],
  ["ariaModal", "string|bool"],
  ["ariaMultiSelectable", "string|bool"],
  ["ariaMultiline", "string|bool"],
  ["ariaOrientation", "enum:horizontal,vertical"],
  ["ariaPlaceholder", "string"],
  ["ariaPressed", "string|bool"],
  ["ariaReadOnly", "string|bool"],
  ["ariaRelevant", "string"],
  ["ariaRequired", "string|bool"],
  ["ariaRoleDescription", "string"],
  ["ariaRowCount", "number"],
  ["ariaRowIndex", "number"],
  ["ariaRowSpan", "number"],
  ["ariaSelected", "string|bool"],
  ["ariaSort", "enum:none,ascending,descending,other"],
  ["ariaValueMax", "number"],
  ["ariaValueMin", "number"],
  ["ariaValueNow", "number"],
  ["ariaValueText", "string"],
  ["autoCapitalize", "string"],
  ["autoCorrect", "string"],
  ["className", "string"],
  ["contentEditable", "string|bool"],
  ["dir", "enum:ltr,rtl,auto"],
  ["draggable", "bool"],
  ["hidden", "bool"],
  ["id", "string"],
  ["inputMode", "string"],
  ["key", "string|number"],
  ["lang", "string"],
  ["onAnimationEnd", "event"],
  ["onAnimationIteration", "event"],
  ["onAnimationStart", "event"],
  ["onAuxClick", "event"],
  ["onBlur", "event"],
  ["onCancel", "event"],
  ["onChange", "event"],
  ["onClick", "event"],
  ["onClose", "event"],
  ["onContextMenu", "event"],
  ["onCopy", "event"],
  ["onCut", "event"],
  ["onDoubleClick", "event"],
  ["onDrag", "event"],
  ["onDragEnd", "event"],
  ["onDragEnter", "event"],
  ["onDragLeave", "event"],
  ["onDragOver", "event"],
  ["onDragStart", "event"],
  ["onDrop", "event"],
  ["onError", "event"],
  ["onFocus", "event"],
  ["onGotPointerCapture", "event"],
  ["onInput", "event"],
  ["onInvalid", "event"],
  ["onKeyDown", "event"],
  ["onKeyPress", "event"],
  ["onKeyUp", "event"],
  ["onLoad", "event"],
  ["onLostPointerCapture", "event"],
  ["onMouseDown", "event"],
  ["onMouseEnter", "event"],
  ["onMouseLeave", "event"],
  ["onMouseMove", "event"],
  ["onMouseOut", "event"],
  ["onMouseOver", "event"],
  ["onMouseUp", "event"],
  ["onPaste", "event"],
  ["onPointerCancel", "event"],
  ["onPointerDown", "event"],
  ["onPointerEnter", "event"],
  ["onPointerLeave", "event"],
  ["onPointerMove", "event"],
  ["onPointerOut", "event"],
  ["onPointerOver", "event"],
  ["onPointerUp", "event"],
  ["onReset", "event"],
  ["onScroll", "event"],
  ["onScrollEnd", "event"],
  ["onSelect", "event"],
  ["onSubmit", "event"],
  ["onToggle", "event"],
  ["onTouchCancel", "event"],
  ["onTouchEnd", "event"],
  ["onTouchMove", "event"],
  ["onTouchStart", "event"],
  ["onTransitionCancel", "event"],
  ["onTransitionEnd", "event"],
  ["onTransitionRun", "event"],
  ["onTransitionStart", "event"],
  ["onWheel", "event"],
  ["popover", "string|bool"],
  ["popoverTarget", "string"],
  ["popoverTargetAction", "enum:toggle,show,hide"],
  ["ref", "any"],
  ["role", "string"],
  ["slot", "string"],
  ["spellCheck", "bool"],
  ["style", "any"],
  ["tabIndex", "number"],
  ["title", "string"],
  ["translate", "enum:yes,no"],
  ["value", "string|number"]
]);
var _t4 = new Map([
  ["accessKey", "string"],
  ["ariaAtomic", "string|bool"],
  ["ariaBusy", "string|bool"],
  ["ariaChecked", "string|bool"],
  ["ariaColCount", "number"],
  ["ariaColIndex", "number"],
  ["ariaColSpan", "number"],
  ["ariaControls", "string"],
  ["ariaCurrent", "string|bool"],
  ["ariaDescribedBy", "string"],
  ["ariaDetails", "string"],
  ["ariaDisabled", "string|bool"],
  ["ariaErrorMessage", "string"],
  ["ariaExpanded", "string|bool"],
  ["ariaFlowTo", "string"],
  ["ariaHasPopup", "string|bool"],
  ["ariaHidden", "string|bool"],
  ["ariaInvalid", "string|bool"],
  ["ariaKeyShortcuts", "string"],
  ["ariaLabel", "string"],
  ["ariaLabelledBy", "string"],
  ["ariaLive", "enum:off,polite,assertive"],
  ["ariaModal", "string|bool"],
  ["ariaMultiSelectable", "string|bool"],
  ["ariaMultiline", "string|bool"],
  ["ariaOrientation", "enum:horizontal,vertical"],
  ["ariaPlaceholder", "string"],
  ["ariaPressed", "string|bool"],
  ["ariaReadOnly", "string|bool"],
  ["ariaRelevant", "string"],
  ["ariaRequired", "string|bool"],
  ["ariaRoleDescription", "string"],
  ["ariaRowCount", "number"],
  ["ariaRowIndex", "number"],
  ["ariaRowSpan", "number"],
  ["ariaSelected", "string|bool"],
  ["ariaSort", "enum:none,ascending,descending,other"],
  ["ariaValueMax", "number"],
  ["ariaValueMin", "number"],
  ["ariaValueNow", "number"],
  ["ariaValueText", "string"],
  ["autoCapitalize", "string"],
  ["autoCorrect", "string"],
  ["className", "string"],
  ["contentEditable", "string|bool"],
  ["dir", "enum:ltr,rtl,auto"],
  ["draggable", "bool"],
  ["hidden", "bool"],
  ["id", "string"],
  ["inputMode", "string"],
  ["key", "string|number"],
  ["lang", "string"],
  ["name", "string"],
  ["onAnimationEnd", "event"],
  ["onAnimationIteration", "event"],
  ["onAnimationStart", "event"],
  ["onAuxClick", "event"],
  ["onBlur", "event"],
  ["onCancel", "event"],
  ["onChange", "event"],
  ["onClick", "event"],
  ["onClose", "event"],
  ["onContextMenu", "event"],
  ["onCopy", "event"],
  ["onCut", "event"],
  ["onDoubleClick", "event"],
  ["onDrag", "event"],
  ["onDragEnd", "event"],
  ["onDragEnter", "event"],
  ["onDragLeave", "event"],
  ["onDragOver", "event"],
  ["onDragStart", "event"],
  ["onDrop", "event"],
  ["onError", "event"],
  ["onFocus", "event"],
  ["onGotPointerCapture", "event"],
  ["onInput", "event"],
  ["onInvalid", "event"],
  ["onKeyDown", "event"],
  ["onKeyPress", "event"],
  ["onKeyUp", "event"],
  ["onLoad", "event"],
  ["onLostPointerCapture", "event"],
  ["onMouseDown", "event"],
  ["onMouseEnter", "event"],
  ["onMouseLeave", "event"],
  ["onMouseMove", "event"],
  ["onMouseOut", "event"],
  ["onMouseOver", "event"],
  ["onMouseUp", "event"],
  ["onPaste", "event"],
  ["onPointerCancel", "event"],
  ["onPointerDown", "event"],
  ["onPointerEnter", "event"],
  ["onPointerLeave", "event"],
  ["onPointerMove", "event"],
  ["onPointerOut", "event"],
  ["onPointerOver", "event"],
  ["onPointerUp", "event"],
  ["onReset", "event"],
  ["onScroll", "event"],
  ["onScrollEnd", "event"],
  ["onSelect", "event"],
  ["onSubmit", "event"],
  ["onToggle", "event"],
  ["onTouchCancel", "event"],
  ["onTouchEnd", "event"],
  ["onTouchMove", "event"],
  ["onTouchStart", "event"],
  ["onTransitionCancel", "event"],
  ["onTransitionEnd", "event"],
  ["onTransitionRun", "event"],
  ["onTransitionStart", "event"],
  ["onWheel", "event"],
  ["popover", "string|bool"],
  ["popoverTarget", "string"],
  ["popoverTargetAction", "enum:toggle,show,hide"],
  ["ref", "any"],
  ["role", "string"],
  ["slot", "string"],
  ["spellCheck", "bool"],
  ["style", "any"],
  ["tabIndex", "number"],
  ["title", "string"],
  ["translate", "enum:yes,no"]
]);
var _t5 = new Map([
  ["accessKey", "string"],
  ["alt", "string"],
  ["ariaAtomic", "string|bool"],
  ["ariaBusy", "string|bool"],
  ["ariaChecked", "string|bool"],
  ["ariaColCount", "number"],
  ["ariaColIndex", "number"],
  ["ariaColSpan", "number"],
  ["ariaControls", "string"],
  ["ariaCurrent", "string|bool"],
  ["ariaDescribedBy", "string"],
  ["ariaDetails", "string"],
  ["ariaDisabled", "string|bool"],
  ["ariaErrorMessage", "string"],
  ["ariaExpanded", "string|bool"],
  ["ariaFlowTo", "string"],
  ["ariaHasPopup", "string|bool"],
  ["ariaHidden", "string|bool"],
  ["ariaInvalid", "string|bool"],
  ["ariaKeyShortcuts", "string"],
  ["ariaLabel", "string"],
  ["ariaLabelledBy", "string"],
  ["ariaLive", "enum:off,polite,assertive"],
  ["ariaModal", "string|bool"],
  ["ariaMultiSelectable", "string|bool"],
  ["ariaMultiline", "string|bool"],
  ["ariaOrientation", "enum:horizontal,vertical"],
  ["ariaPlaceholder", "string"],
  ["ariaPressed", "string|bool"],
  ["ariaReadOnly", "string|bool"],
  ["ariaRelevant", "string"],
  ["ariaRequired", "string|bool"],
  ["ariaRoleDescription", "string"],
  ["ariaRowCount", "number"],
  ["ariaRowIndex", "number"],
  ["ariaRowSpan", "number"],
  ["ariaSelected", "string|bool"],
  ["ariaSort", "enum:none,ascending,descending,other"],
  ["ariaValueMax", "number"],
  ["ariaValueMin", "number"],
  ["ariaValueNow", "number"],
  ["ariaValueText", "string"],
  ["autoCapitalize", "string"],
  ["autoCorrect", "string"],
  ["className", "string"],
  ["contentEditable", "string|bool"],
  ["coords", "string"],
  ["dir", "enum:ltr,rtl,auto"],
  ["download", "string"],
  ["draggable", "bool"],
  ["hidden", "bool"],
  ["href", "string"],
  ["id", "string"],
  ["inputMode", "string"],
  ["key", "string|number"],
  ["lang", "string"],
  ["onAnimationEnd", "event"],
  ["onAnimationIteration", "event"],
  ["onAnimationStart", "event"],
  ["onAuxClick", "event"],
  ["onBlur", "event"],
  ["onCancel", "event"],
  ["onChange", "event"],
  ["onClick", "event"],
  ["onClose", "event"],
  ["onContextMenu", "event"],
  ["onCopy", "event"],
  ["onCut", "event"],
  ["onDoubleClick", "event"],
  ["onDrag", "event"],
  ["onDragEnd", "event"],
  ["onDragEnter", "event"],
  ["onDragLeave", "event"],
  ["onDragOver", "event"],
  ["onDragStart", "event"],
  ["onDrop", "event"],
  ["onError", "event"],
  ["onFocus", "event"],
  ["onGotPointerCapture", "event"],
  ["onInput", "event"],
  ["onInvalid", "event"],
  ["onKeyDown", "event"],
  ["onKeyPress", "event"],
  ["onKeyUp", "event"],
  ["onLoad", "event"],
  ["onLostPointerCapture", "event"],
  ["onMouseDown", "event"],
  ["onMouseEnter", "event"],
  ["onMouseLeave", "event"],
  ["onMouseMove", "event"],
  ["onMouseOut", "event"],
  ["onMouseOver", "event"],
  ["onMouseUp", "event"],
  ["onPaste", "event"],
  ["onPointerCancel", "event"],
  ["onPointerDown", "event"],
  ["onPointerEnter", "event"],
  ["onPointerLeave", "event"],
  ["onPointerMove", "event"],
  ["onPointerOut", "event"],
  ["onPointerOver", "event"],
  ["onPointerUp", "event"],
  ["onReset", "event"],
  ["onScroll", "event"],
  ["onScrollEnd", "event"],
  ["onSelect", "event"],
  ["onSubmit", "event"],
  ["onToggle", "event"],
  ["onTouchCancel", "event"],
  ["onTouchEnd", "event"],
  ["onTouchMove", "event"],
  ["onTouchStart", "event"],
  ["onTransitionCancel", "event"],
  ["onTransitionEnd", "event"],
  ["onTransitionRun", "event"],
  ["onTransitionStart", "event"],
  ["onWheel", "event"],
  ["popover", "string|bool"],
  ["popoverTarget", "string"],
  ["popoverTargetAction", "enum:toggle,show,hide"],
  ["ref", "any"],
  ["rel", "string"],
  ["role", "string"],
  ["shape", "enum:rect,circle,poly,default"],
  ["slot", "string"],
  ["spellCheck", "bool"],
  ["style", "any"],
  ["tabIndex", "number"],
  ["target", "string"],
  ["title", "string"],
  ["translate", "enum:yes,no"]
]);
var _t6 = new Map([
  ["accessKey", "string"],
  ["ariaAtomic", "string|bool"],
  ["ariaBusy", "string|bool"],
  ["ariaChecked", "string|bool"],
  ["ariaColCount", "number"],
  ["ariaColIndex", "number"],
  ["ariaColSpan", "number"],
  ["ariaControls", "string"],
  ["ariaCurrent", "string|bool"],
  ["ariaDescribedBy", "string"],
  ["ariaDetails", "string"],
  ["ariaDisabled", "string|bool"],
  ["ariaErrorMessage", "string"],
  ["ariaExpanded", "string|bool"],
  ["ariaFlowTo", "string"],
  ["ariaHasPopup", "string|bool"],
  ["ariaHidden", "string|bool"],
  ["ariaInvalid", "string|bool"],
  ["ariaKeyShortcuts", "string"],
  ["ariaLabel", "string"],
  ["ariaLabelledBy", "string"],
  ["ariaLive", "enum:off,polite,assertive"],
  ["ariaModal", "string|bool"],
  ["ariaMultiSelectable", "string|bool"],
  ["ariaMultiline", "string|bool"],
  ["ariaOrientation", "enum:horizontal,vertical"],
  ["ariaPlaceholder", "string"],
  ["ariaPressed", "string|bool"],
  ["ariaReadOnly", "string|bool"],
  ["ariaRelevant", "string"],
  ["ariaRequired", "string|bool"],
  ["ariaRoleDescription", "string"],
  ["ariaRowCount", "number"],
  ["ariaRowIndex", "number"],
  ["ariaRowSpan", "number"],
  ["ariaSelected", "string|bool"],
  ["ariaSort", "enum:none,ascending,descending,other"],
  ["ariaValueMax", "number"],
  ["ariaValueMin", "number"],
  ["ariaValueNow", "number"],
  ["ariaValueText", "string"],
  ["autoCapitalize", "string"],
  ["autoCorrect", "string"],
  ["className", "string"],
  ["contentEditable", "string|bool"],
  ["dir", "enum:ltr,rtl,auto"],
  ["draggable", "bool"],
  ["height", "string|number"],
  ["hidden", "bool"],
  ["id", "string"],
  ["inputMode", "string"],
  ["key", "string|number"],
  ["lang", "string"],
  ["onAnimationEnd", "event"],
  ["onAnimationIteration", "event"],
  ["onAnimationStart", "event"],
  ["onAuxClick", "event"],
  ["onBlur", "event"],
  ["onCancel", "event"],
  ["onChange", "event"],
  ["onClick", "event"],
  ["onClose", "event"],
  ["onContextMenu", "event"],
  ["onCopy", "event"],
  ["onCut", "event"],
  ["onDoubleClick", "event"],
  ["onDrag", "event"],
  ["onDragEnd", "event"],
  ["onDragEnter", "event"],
  ["onDragLeave", "event"],
  ["onDragOver", "event"],
  ["onDragStart", "event"],
  ["onDrop", "event"],
  ["onError", "event"],
  ["onFocus", "event"],
  ["onGotPointerCapture", "event"],
  ["onInput", "event"],
  ["onInvalid", "event"],
  ["onKeyDown", "event"],
  ["onKeyPress", "event"],
  ["onKeyUp", "event"],
  ["onLoad", "event"],
  ["onLostPointerCapture", "event"],
  ["onMouseDown", "event"],
  ["onMouseEnter", "event"],
  ["onMouseLeave", "event"],
  ["onMouseMove", "event"],
  ["onMouseOut", "event"],
  ["onMouseOver", "event"],
  ["onMouseUp", "event"],
  ["onPaste", "event"],
  ["onPointerCancel", "event"],
  ["onPointerDown", "event"],
  ["onPointerEnter", "event"],
  ["onPointerLeave", "event"],
  ["onPointerMove", "event"],
  ["onPointerOut", "event"],
  ["onPointerOver", "event"],
  ["onPointerUp", "event"],
  ["onReset", "event"],
  ["onScroll", "event"],
  ["onScrollEnd", "event"],
  ["onSelect", "event"],
  ["onSubmit", "event"],
  ["onToggle", "event"],
  ["onTouchCancel", "event"],
  ["onTouchEnd", "event"],
  ["onTouchMove", "event"],
  ["onTouchStart", "event"],
  ["onTransitionCancel", "event"],
  ["onTransitionEnd", "event"],
  ["onTransitionRun", "event"],
  ["onTransitionStart", "event"],
  ["onWheel", "event"],
  ["popover", "string|bool"],
  ["popoverTarget", "string"],
  ["popoverTargetAction", "enum:toggle,show,hide"],
  ["ref", "any"],
  ["role", "string"],
  ["slot", "string"],
  ["spellCheck", "bool"],
  ["src", "string"],
  ["style", "any"],
  ["tabIndex", "number"],
  ["title", "string"],
  ["translate", "enum:yes,no"],
  ["type", "string"],
  ["width", "string|number"]
]);
var _t7 = new Map([
  ["accessKey", "string"],
  ["ariaAtomic", "string|bool"],
  ["ariaBusy", "string|bool"],
  ["ariaChecked", "string|bool"],
  ["ariaColCount", "number"],
  ["ariaColIndex", "number"],
  ["ariaColSpan", "number"],
  ["ariaControls", "string"],
  ["ariaCurrent", "string|bool"],
  ["ariaDescribedBy", "string"],
  ["ariaDetails", "string"],
  ["ariaDisabled", "string|bool"],
  ["ariaErrorMessage", "string"],
  ["ariaExpanded", "string|bool"],
  ["ariaFlowTo", "string"],
  ["ariaHasPopup", "string|bool"],
  ["ariaHidden", "string|bool"],
  ["ariaInvalid", "string|bool"],
  ["ariaKeyShortcuts", "string"],
  ["ariaLabel", "string"],
  ["ariaLabelledBy", "string"],
  ["ariaLive", "enum:off,polite,assertive"],
  ["ariaModal", "string|bool"],
  ["ariaMultiSelectable", "string|bool"],
  ["ariaMultiline", "string|bool"],
  ["ariaOrientation", "enum:horizontal,vertical"],
  ["ariaPlaceholder", "string"],
  ["ariaPressed", "string|bool"],
  ["ariaReadOnly", "string|bool"],
  ["ariaRelevant", "string"],
  ["ariaRequired", "string|bool"],
  ["ariaRoleDescription", "string"],
  ["ariaRowCount", "number"],
  ["ariaRowIndex", "number"],
  ["ariaRowSpan", "number"],
  ["ariaSelected", "string|bool"],
  ["ariaSort", "enum:none,ascending,descending,other"],
  ["ariaValueMax", "number"],
  ["ariaValueMin", "number"],
  ["ariaValueNow", "number"],
  ["ariaValueText", "string"],
  ["autoCapitalize", "string"],
  ["autoCorrect", "string"],
  ["className", "string"],
  ["contentEditable", "string|bool"],
  ["data", "string"],
  ["dir", "enum:ltr,rtl,auto"],
  ["draggable", "bool"],
  ["form", "string"],
  ["height", "string|number"],
  ["hidden", "bool"],
  ["id", "string"],
  ["inputMode", "string"],
  ["key", "string|number"],
  ["lang", "string"],
  ["name", "string"],
  ["onAnimationEnd", "event"],
  ["onAnimationIteration", "event"],
  ["onAnimationStart", "event"],
  ["onAuxClick", "event"],
  ["onBlur", "event"],
  ["onCancel", "event"],
  ["onChange", "event"],
  ["onClick", "event"],
  ["onClose", "event"],
  ["onContextMenu", "event"],
  ["onCopy", "event"],
  ["onCut", "event"],
  ["onDoubleClick", "event"],
  ["onDrag", "event"],
  ["onDragEnd", "event"],
  ["onDragEnter", "event"],
  ["onDragLeave", "event"],
  ["onDragOver", "event"],
  ["onDragStart", "event"],
  ["onDrop", "event"],
  ["onError", "event"],
  ["onFocus", "event"],
  ["onGotPointerCapture", "event"],
  ["onInput", "event"],
  ["onInvalid", "event"],
  ["onKeyDown", "event"],
  ["onKeyPress", "event"],
  ["onKeyUp", "event"],
  ["onLoad", "event"],
  ["onLostPointerCapture", "event"],
  ["onMouseDown", "event"],
  ["onMouseEnter", "event"],
  ["onMouseLeave", "event"],
  ["onMouseMove", "event"],
  ["onMouseOut", "event"],
  ["onMouseOver", "event"],
  ["onMouseUp", "event"],
  ["onPaste", "event"],
  ["onPointerCancel", "event"],
  ["onPointerDown", "event"],
  ["onPointerEnter", "event"],
  ["onPointerLeave", "event"],
  ["onPointerMove", "event"],
  ["onPointerOut", "event"],
  ["onPointerOver", "event"],
  ["onPointerUp", "event"],
  ["onReset", "event"],
  ["onScroll", "event"],
  ["onScrollEnd", "event"],
  ["onSelect", "event"],
  ["onSubmit", "event"],
  ["onToggle", "event"],
  ["onTouchCancel", "event"],
  ["onTouchEnd", "event"],
  ["onTouchMove", "event"],
  ["onTouchStart", "event"],
  ["onTransitionCancel", "event"],
  ["onTransitionEnd", "event"],
  ["onTransitionRun", "event"],
  ["onTransitionStart", "event"],
  ["onWheel", "event"],
  ["popover", "string|bool"],
  ["popoverTarget", "string"],
  ["popoverTargetAction", "enum:toggle,show,hide"],
  ["ref", "any"],
  ["role", "string"],
  ["slot", "string"],
  ["spellCheck", "bool"],
  ["style", "any"],
  ["tabIndex", "number"],
  ["title", "string"],
  ["translate", "enum:yes,no"],
  ["type", "string"],
  ["width", "string|number"]
]);
var _t8 = new Map([
  ["accessKey", "string"],
  ["ariaAtomic", "string|bool"],
  ["ariaBusy", "string|bool"],
  ["ariaChecked", "string|bool"],
  ["ariaColCount", "number"],
  ["ariaColIndex", "number"],
  ["ariaColSpan", "number"],
  ["ariaControls", "string"],
  ["ariaCurrent", "string|bool"],
  ["ariaDescribedBy", "string"],
  ["ariaDetails", "string"],
  ["ariaDisabled", "string|bool"],
  ["ariaErrorMessage", "string"],
  ["ariaExpanded", "string|bool"],
  ["ariaFlowTo", "string"],
  ["ariaHasPopup", "string|bool"],
  ["ariaHidden", "string|bool"],
  ["ariaInvalid", "string|bool"],
  ["ariaKeyShortcuts", "string"],
  ["ariaLabel", "string"],
  ["ariaLabelledBy", "string"],
  ["ariaLive", "enum:off,polite,assertive"],
  ["ariaModal", "string|bool"],
  ["ariaMultiSelectable", "string|bool"],
  ["ariaMultiline", "string|bool"],
  ["ariaOrientation", "enum:horizontal,vertical"],
  ["ariaPlaceholder", "string"],
  ["ariaPressed", "string|bool"],
  ["ariaReadOnly", "string|bool"],
  ["ariaRelevant", "string"],
  ["ariaRequired", "string|bool"],
  ["ariaRoleDescription", "string"],
  ["ariaRowCount", "number"],
  ["ariaRowIndex", "number"],
  ["ariaRowSpan", "number"],
  ["ariaSelected", "string|bool"],
  ["ariaSort", "enum:none,ascending,descending,other"],
  ["ariaValueMax", "number"],
  ["ariaValueMin", "number"],
  ["ariaValueNow", "number"],
  ["ariaValueText", "string"],
  ["autoCapitalize", "string"],
  ["autoCorrect", "string"],
  ["className", "string"],
  ["contentEditable", "string|bool"],
  ["dir", "enum:ltr,rtl,auto"],
  ["draggable", "bool"],
  ["form", "string"],
  ["hidden", "bool"],
  ["htmlFor", "string"],
  ["id", "string"],
  ["inputMode", "string"],
  ["key", "string|number"],
  ["lang", "string"],
  ["name", "string"],
  ["onAnimationEnd", "event"],
  ["onAnimationIteration", "event"],
  ["onAnimationStart", "event"],
  ["onAuxClick", "event"],
  ["onBlur", "event"],
  ["onCancel", "event"],
  ["onChange", "event"],
  ["onClick", "event"],
  ["onClose", "event"],
  ["onContextMenu", "event"],
  ["onCopy", "event"],
  ["onCut", "event"],
  ["onDoubleClick", "event"],
  ["onDrag", "event"],
  ["onDragEnd", "event"],
  ["onDragEnter", "event"],
  ["onDragLeave", "event"],
  ["onDragOver", "event"],
  ["onDragStart", "event"],
  ["onDrop", "event"],
  ["onError", "event"],
  ["onFocus", "event"],
  ["onGotPointerCapture", "event"],
  ["onInput", "event"],
  ["onInvalid", "event"],
  ["onKeyDown", "event"],
  ["onKeyPress", "event"],
  ["onKeyUp", "event"],
  ["onLoad", "event"],
  ["onLostPointerCapture", "event"],
  ["onMouseDown", "event"],
  ["onMouseEnter", "event"],
  ["onMouseLeave", "event"],
  ["onMouseMove", "event"],
  ["onMouseOut", "event"],
  ["onMouseOver", "event"],
  ["onMouseUp", "event"],
  ["onPaste", "event"],
  ["onPointerCancel", "event"],
  ["onPointerDown", "event"],
  ["onPointerEnter", "event"],
  ["onPointerLeave", "event"],
  ["onPointerMove", "event"],
  ["onPointerOut", "event"],
  ["onPointerOver", "event"],
  ["onPointerUp", "event"],
  ["onReset", "event"],
  ["onScroll", "event"],
  ["onScrollEnd", "event"],
  ["onSelect", "event"],
  ["onSubmit", "event"],
  ["onToggle", "event"],
  ["onTouchCancel", "event"],
  ["onTouchEnd", "event"],
  ["onTouchMove", "event"],
  ["onTouchStart", "event"],
  ["onTransitionCancel", "event"],
  ["onTransitionEnd", "event"],
  ["onTransitionRun", "event"],
  ["onTransitionStart", "event"],
  ["onWheel", "event"],
  ["popover", "string|bool"],
  ["popoverTarget", "string"],
  ["popoverTargetAction", "enum:toggle,show,hide"],
  ["ref", "any"],
  ["role", "string"],
  ["slot", "string"],
  ["spellCheck", "bool"],
  ["style", "any"],
  ["tabIndex", "number"],
  ["title", "string"],
  ["translate", "enum:yes,no"]
]);
var _t9 = new Map([
  ["accessKey", "string"],
  ["ariaAtomic", "string|bool"],
  ["ariaBusy", "string|bool"],
  ["ariaChecked", "string|bool"],
  ["ariaColCount", "number"],
  ["ariaColIndex", "number"],
  ["ariaColSpan", "number"],
  ["ariaControls", "string"],
  ["ariaCurrent", "string|bool"],
  ["ariaDescribedBy", "string"],
  ["ariaDetails", "string"],
  ["ariaDisabled", "string|bool"],
  ["ariaErrorMessage", "string"],
  ["ariaExpanded", "string|bool"],
  ["ariaFlowTo", "string"],
  ["ariaHasPopup", "string|bool"],
  ["ariaHidden", "string|bool"],
  ["ariaInvalid", "string|bool"],
  ["ariaKeyShortcuts", "string"],
  ["ariaLabel", "string"],
  ["ariaLabelledBy", "string"],
  ["ariaLive", "enum:off,polite,assertive"],
  ["ariaModal", "string|bool"],
  ["ariaMultiSelectable", "string|bool"],
  ["ariaMultiline", "string|bool"],
  ["ariaOrientation", "enum:horizontal,vertical"],
  ["ariaPlaceholder", "string"],
  ["ariaPressed", "string|bool"],
  ["ariaReadOnly", "string|bool"],
  ["ariaRelevant", "string"],
  ["ariaRequired", "string|bool"],
  ["ariaRoleDescription", "string"],
  ["ariaRowCount", "number"],
  ["ariaRowIndex", "number"],
  ["ariaRowSpan", "number"],
  ["ariaSelected", "string|bool"],
  ["ariaSort", "enum:none,ascending,descending,other"],
  ["ariaValueMax", "number"],
  ["ariaValueMin", "number"],
  ["ariaValueNow", "number"],
  ["ariaValueText", "string"],
  ["autoCapitalize", "string"],
  ["autoCorrect", "string"],
  ["className", "string"],
  ["contentEditable", "string|bool"],
  ["dir", "enum:ltr,rtl,auto"],
  ["disabled", "bool"],
  ["draggable", "bool"],
  ["form", "string"],
  ["hidden", "bool"],
  ["id", "string"],
  ["inputMode", "string"],
  ["key", "string|number"],
  ["lang", "string"],
  ["name", "string"],
  ["onAnimationEnd", "event"],
  ["onAnimationIteration", "event"],
  ["onAnimationStart", "event"],
  ["onAuxClick", "event"],
  ["onBlur", "event"],
  ["onCancel", "event"],
  ["onChange", "event"],
  ["onClick", "event"],
  ["onClose", "event"],
  ["onContextMenu", "event"],
  ["onCopy", "event"],
  ["onCut", "event"],
  ["onDoubleClick", "event"],
  ["onDrag", "event"],
  ["onDragEnd", "event"],
  ["onDragEnter", "event"],
  ["onDragLeave", "event"],
  ["onDragOver", "event"],
  ["onDragStart", "event"],
  ["onDrop", "event"],
  ["onError", "event"],
  ["onFocus", "event"],
  ["onGotPointerCapture", "event"],
  ["onInput", "event"],
  ["onInvalid", "event"],
  ["onKeyDown", "event"],
  ["onKeyPress", "event"],
  ["onKeyUp", "event"],
  ["onLoad", "event"],
  ["onLostPointerCapture", "event"],
  ["onMouseDown", "event"],
  ["onMouseEnter", "event"],
  ["onMouseLeave", "event"],
  ["onMouseMove", "event"],
  ["onMouseOut", "event"],
  ["onMouseOver", "event"],
  ["onMouseUp", "event"],
  ["onPaste", "event"],
  ["onPointerCancel", "event"],
  ["onPointerDown", "event"],
  ["onPointerEnter", "event"],
  ["onPointerLeave", "event"],
  ["onPointerMove", "event"],
  ["onPointerOut", "event"],
  ["onPointerOver", "event"],
  ["onPointerUp", "event"],
  ["onReset", "event"],
  ["onScroll", "event"],
  ["onScrollEnd", "event"],
  ["onSelect", "event"],
  ["onSubmit", "event"],
  ["onToggle", "event"],
  ["onTouchCancel", "event"],
  ["onTouchEnd", "event"],
  ["onTouchMove", "event"],
  ["onTouchStart", "event"],
  ["onTransitionCancel", "event"],
  ["onTransitionEnd", "event"],
  ["onTransitionRun", "event"],
  ["onTransitionStart", "event"],
  ["onWheel", "event"],
  ["popover", "string|bool"],
  ["popoverTarget", "string"],
  ["popoverTargetAction", "enum:toggle,show,hide"],
  ["ref", "any"],
  ["role", "string"],
  ["slot", "string"],
  ["spellCheck", "bool"],
  ["style", "any"],
  ["tabIndex", "number"],
  ["title", "string"],
  ["translate", "enum:yes,no"]
]);
var _t10 = new Map([
  ["accessKey", "string"],
  ["ariaAtomic", "string|bool"],
  ["ariaBusy", "string|bool"],
  ["ariaChecked", "string|bool"],
  ["ariaColCount", "number"],
  ["ariaColIndex", "number"],
  ["ariaColSpan", "number"],
  ["ariaControls", "string"],
  ["ariaCurrent", "string|bool"],
  ["ariaDescribedBy", "string"],
  ["ariaDetails", "string"],
  ["ariaDisabled", "string|bool"],
  ["ariaErrorMessage", "string"],
  ["ariaExpanded", "string|bool"],
  ["ariaFlowTo", "string"],
  ["ariaHasPopup", "string|bool"],
  ["ariaHidden", "string|bool"],
  ["ariaInvalid", "string|bool"],
  ["ariaKeyShortcuts", "string"],
  ["ariaLabel", "string"],
  ["ariaLabelledBy", "string"],
  ["ariaLive", "enum:off,polite,assertive"],
  ["ariaModal", "string|bool"],
  ["ariaMultiSelectable", "string|bool"],
  ["ariaMultiline", "string|bool"],
  ["ariaOrientation", "enum:horizontal,vertical"],
  ["ariaPlaceholder", "string"],
  ["ariaPressed", "string|bool"],
  ["ariaReadOnly", "string|bool"],
  ["ariaRelevant", "string"],
  ["ariaRequired", "string|bool"],
  ["ariaRoleDescription", "string"],
  ["ariaRowCount", "number"],
  ["ariaRowIndex", "number"],
  ["ariaRowSpan", "number"],
  ["ariaSelected", "string|bool"],
  ["ariaSort", "enum:none,ascending,descending,other"],
  ["ariaValueMax", "number"],
  ["ariaValueMin", "number"],
  ["ariaValueNow", "number"],
  ["ariaValueText", "string"],
  ["autoCapitalize", "string"],
  ["autoCorrect", "string"],
  ["autoFocus", "bool"],
  ["className", "string"],
  ["contentEditable", "string|bool"],
  ["dir", "enum:ltr,rtl,auto"],
  ["disabled", "bool"],
  ["draggable", "bool"],
  ["form", "string"],
  ["formAction", "string"],
  ["formMethod", "string"],
  ["formNoValidate", "bool"],
  ["formTarget", "string"],
  ["hidden", "bool"],
  ["id", "string"],
  ["inputMode", "string"],
  ["key", "string|number"],
  ["lang", "string"],
  ["name", "string"],
  ["onAnimationEnd", "event"],
  ["onAnimationIteration", "event"],
  ["onAnimationStart", "event"],
  ["onAuxClick", "event"],
  ["onBlur", "event"],
  ["onCancel", "event"],
  ["onChange", "event"],
  ["onClick", "event"],
  ["onClose", "event"],
  ["onContextMenu", "event"],
  ["onCopy", "event"],
  ["onCut", "event"],
  ["onDoubleClick", "event"],
  ["onDrag", "event"],
  ["onDragEnd", "event"],
  ["onDragEnter", "event"],
  ["onDragLeave", "event"],
  ["onDragOver", "event"],
  ["onDragStart", "event"],
  ["onDrop", "event"],
  ["onError", "event"],
  ["onFocus", "event"],
  ["onGotPointerCapture", "event"],
  ["onInput", "event"],
  ["onInvalid", "event"],
  ["onKeyDown", "event"],
  ["onKeyPress", "event"],
  ["onKeyUp", "event"],
  ["onLoad", "event"],
  ["onLostPointerCapture", "event"],
  ["onMouseDown", "event"],
  ["onMouseEnter", "event"],
  ["onMouseLeave", "event"],
  ["onMouseMove", "event"],
  ["onMouseOut", "event"],
  ["onMouseOver", "event"],
  ["onMouseUp", "event"],
  ["onPaste", "event"],
  ["onPointerCancel", "event"],
  ["onPointerDown", "event"],
  ["onPointerEnter", "event"],
  ["onPointerLeave", "event"],
  ["onPointerMove", "event"],
  ["onPointerOut", "event"],
  ["onPointerOver", "event"],
  ["onPointerUp", "event"],
  ["onReset", "event"],
  ["onScroll", "event"],
  ["onScrollEnd", "event"],
  ["onSelect", "event"],
  ["onSubmit", "event"],
  ["onToggle", "event"],
  ["onTouchCancel", "event"],
  ["onTouchEnd", "event"],
  ["onTouchMove", "event"],
  ["onTouchStart", "event"],
  ["onTransitionCancel", "event"],
  ["onTransitionEnd", "event"],
  ["onTransitionRun", "event"],
  ["onTransitionStart", "event"],
  ["onWheel", "event"],
  ["popover", "string|bool"],
  ["popoverTarget", "string"],
  ["popoverTargetAction", "enum:toggle,show,hide"],
  ["ref", "any"],
  ["role", "string"],
  ["slot", "string"],
  ["spellCheck", "bool"],
  ["style", "any"],
  ["tabIndex", "number"],
  ["title", "string"],
  ["translate", "enum:yes,no"],
  ["type", "enum:button,submit,reset"],
  ["value", "string"]
]);
var _t11 = new Map([
  ["accept", "string"],
  ["accessKey", "string"],
  ["alt", "string"],
  ["ariaAtomic", "string|bool"],
  ["ariaBusy", "string|bool"],
  ["ariaChecked", "string|bool"],
  ["ariaColCount", "number"],
  ["ariaColIndex", "number"],
  ["ariaColSpan", "number"],
  ["ariaControls", "string"],
  ["ariaCurrent", "string|bool"],
  ["ariaDescribedBy", "string"],
  ["ariaDetails", "string"],
  ["ariaDisabled", "string|bool"],
  ["ariaErrorMessage", "string"],
  ["ariaExpanded", "string|bool"],
  ["ariaFlowTo", "string"],
  ["ariaHasPopup", "string|bool"],
  ["ariaHidden", "string|bool"],
  ["ariaInvalid", "string|bool"],
  ["ariaKeyShortcuts", "string"],
  ["ariaLabel", "string"],
  ["ariaLabelledBy", "string"],
  ["ariaLive", "enum:off,polite,assertive"],
  ["ariaModal", "string|bool"],
  ["ariaMultiSelectable", "string|bool"],
  ["ariaMultiline", "string|bool"],
  ["ariaOrientation", "enum:horizontal,vertical"],
  ["ariaPlaceholder", "string"],
  ["ariaPressed", "string|bool"],
  ["ariaReadOnly", "string|bool"],
  ["ariaRelevant", "string"],
  ["ariaRequired", "string|bool"],
  ["ariaRoleDescription", "string"],
  ["ariaRowCount", "number"],
  ["ariaRowIndex", "number"],
  ["ariaRowSpan", "number"],
  ["ariaSelected", "string|bool"],
  ["ariaSort", "enum:none,ascending,descending,other"],
  ["ariaValueMax", "number"],
  ["ariaValueMin", "number"],
  ["ariaValueNow", "number"],
  ["ariaValueText", "string"],
  ["autoCapitalize", "string"],
  ["autoComplete", "string"],
  ["autoCorrect", "string"],
  ["autoFocus", "bool"],
  ["capture", "string|bool"],
  ["checked", "bool"],
  ["className", "string"],
  ["contentEditable", "string|bool"],
  ["defaultChecked", "bool"],
  ["defaultValue", "string|number"],
  ["dir", "enum:ltr,rtl,auto"],
  ["disabled", "bool"],
  ["draggable", "bool"],
  ["form", "string"],
  ["formAction", "string"],
  ["formMethod", "string"],
  ["formNoValidate", "bool"],
  ["formTarget", "string"],
  ["height", "string|number"],
  ["hidden", "bool"],
  ["id", "string"],
  ["inputMode", "string"],
  ["key", "string|number"],
  ["lang", "string"],
  ["list", "string"],
  ["max", "string|number"],
  ["maxLength", "number"],
  ["min", "string|number"],
  ["minLength", "number"],
  ["multiple", "bool"],
  ["name", "string"],
  ["onAnimationEnd", "event"],
  ["onAnimationIteration", "event"],
  ["onAnimationStart", "event"],
  ["onAuxClick", "event"],
  ["onBlur", "event"],
  ["onCancel", "event"],
  ["onChange", "event"],
  ["onClick", "event"],
  ["onClose", "event"],
  ["onContextMenu", "event"],
  ["onCopy", "event"],
  ["onCut", "event"],
  ["onDoubleClick", "event"],
  ["onDrag", "event"],
  ["onDragEnd", "event"],
  ["onDragEnter", "event"],
  ["onDragLeave", "event"],
  ["onDragOver", "event"],
  ["onDragStart", "event"],
  ["onDrop", "event"],
  ["onError", "event"],
  ["onFocus", "event"],
  ["onGotPointerCapture", "event"],
  ["onInput", "event"],
  ["onInvalid", "event"],
  ["onKeyDown", "event"],
  ["onKeyPress", "event"],
  ["onKeyUp", "event"],
  ["onLoad", "event"],
  ["onLostPointerCapture", "event"],
  ["onMouseDown", "event"],
  ["onMouseEnter", "event"],
  ["onMouseLeave", "event"],
  ["onMouseMove", "event"],
  ["onMouseOut", "event"],
  ["onMouseOver", "event"],
  ["onMouseUp", "event"],
  ["onPaste", "event"],
  ["onPointerCancel", "event"],
  ["onPointerDown", "event"],
  ["onPointerEnter", "event"],
  ["onPointerLeave", "event"],
  ["onPointerMove", "event"],
  ["onPointerOut", "event"],
  ["onPointerOver", "event"],
  ["onPointerUp", "event"],
  ["onReset", "event"],
  ["onScroll", "event"],
  ["onScrollEnd", "event"],
  ["onSelect", "event"],
  ["onSubmit", "event"],
  ["onToggle", "event"],
  ["onTouchCancel", "event"],
  ["onTouchEnd", "event"],
  ["onTouchMove", "event"],
  ["onTouchStart", "event"],
  ["onTransitionCancel", "event"],
  ["onTransitionEnd", "event"],
  ["onTransitionRun", "event"],
  ["onTransitionStart", "event"],
  ["onWheel", "event"],
  ["pattern", "string"],
  ["placeholder", "string"],
  ["popover", "string|bool"],
  ["popoverTarget", "string"],
  ["popoverTargetAction", "enum:toggle,show,hide"],
  ["readOnly", "bool"],
  ["ref", "any"],
  ["required", "bool"],
  ["role", "string"],
  ["slot", "string"],
  ["spellCheck", "bool"],
  ["src", "string"],
  ["step", "string|number"],
  ["style", "any"],
  ["tabIndex", "number"],
  ["title", "string"],
  ["translate", "enum:yes,no"],
  ["type", "enum:text,password,checkbox,radio,number,email,file,hidden,image,range,reset,search,submit,tel,url,date,datetime-local,month,time,week,color"],
  ["value", "string|number"],
  ["width", "string|number"]
]);
var _t12 = new Map([
  ["accessKey", "string"],
  ["ariaAtomic", "string|bool"],
  ["ariaBusy", "string|bool"],
  ["ariaChecked", "string|bool"],
  ["ariaColCount", "number"],
  ["ariaColIndex", "number"],
  ["ariaColSpan", "number"],
  ["ariaControls", "string"],
  ["ariaCurrent", "string|bool"],
  ["ariaDescribedBy", "string"],
  ["ariaDetails", "string"],
  ["ariaDisabled", "string|bool"],
  ["ariaErrorMessage", "string"],
  ["ariaExpanded", "string|bool"],
  ["ariaFlowTo", "string"],
  ["ariaHasPopup", "string|bool"],
  ["ariaHidden", "string|bool"],
  ["ariaInvalid", "string|bool"],
  ["ariaKeyShortcuts", "string"],
  ["ariaLabel", "string"],
  ["ariaLabelledBy", "string"],
  ["ariaLive", "enum:off,polite,assertive"],
  ["ariaModal", "string|bool"],
  ["ariaMultiSelectable", "string|bool"],
  ["ariaMultiline", "string|bool"],
  ["ariaOrientation", "enum:horizontal,vertical"],
  ["ariaPlaceholder", "string"],
  ["ariaPressed", "string|bool"],
  ["ariaReadOnly", "string|bool"],
  ["ariaRelevant", "string"],
  ["ariaRequired", "string|bool"],
  ["ariaRoleDescription", "string"],
  ["ariaRowCount", "number"],
  ["ariaRowIndex", "number"],
  ["ariaRowSpan", "number"],
  ["ariaSelected", "string|bool"],
  ["ariaSort", "enum:none,ascending,descending,other"],
  ["ariaValueMax", "number"],
  ["ariaValueMin", "number"],
  ["ariaValueNow", "number"],
  ["ariaValueText", "string"],
  ["autoCapitalize", "string"],
  ["autoCorrect", "string"],
  ["className", "string"],
  ["contentEditable", "string|bool"],
  ["dir", "enum:ltr,rtl,auto"],
  ["download", "string|bool"],
  ["draggable", "bool"],
  ["hidden", "bool"],
  ["href", "string"],
  ["hrefLang", "string"],
  ["id", "string"],
  ["inputMode", "string"],
  ["key", "string|number"],
  ["lang", "string"],
  ["onAnimationEnd", "event"],
  ["onAnimationIteration", "event"],
  ["onAnimationStart", "event"],
  ["onAuxClick", "event"],
  ["onBlur", "event"],
  ["onCancel", "event"],
  ["onChange", "event"],
  ["onClick", "event"],
  ["onClose", "event"],
  ["onContextMenu", "event"],
  ["onCopy", "event"],
  ["onCut", "event"],
  ["onDoubleClick", "event"],
  ["onDrag", "event"],
  ["onDragEnd", "event"],
  ["onDragEnter", "event"],
  ["onDragLeave", "event"],
  ["onDragOver", "event"],
  ["onDragStart", "event"],
  ["onDrop", "event"],
  ["onError", "event"],
  ["onFocus", "event"],
  ["onGotPointerCapture", "event"],
  ["onInput", "event"],
  ["onInvalid", "event"],
  ["onKeyDown", "event"],
  ["onKeyPress", "event"],
  ["onKeyUp", "event"],
  ["onLoad", "event"],
  ["onLostPointerCapture", "event"],
  ["onMouseDown", "event"],
  ["onMouseEnter", "event"],
  ["onMouseLeave", "event"],
  ["onMouseMove", "event"],
  ["onMouseOut", "event"],
  ["onMouseOver", "event"],
  ["onMouseUp", "event"],
  ["onPaste", "event"],
  ["onPointerCancel", "event"],
  ["onPointerDown", "event"],
  ["onPointerEnter", "event"],
  ["onPointerLeave", "event"],
  ["onPointerMove", "event"],
  ["onPointerOut", "event"],
  ["onPointerOver", "event"],
  ["onPointerUp", "event"],
  ["onReset", "event"],
  ["onScroll", "event"],
  ["onScrollEnd", "event"],
  ["onSelect", "event"],
  ["onSubmit", "event"],
  ["onToggle", "event"],
  ["onTouchCancel", "event"],
  ["onTouchEnd", "event"],
  ["onTouchMove", "event"],
  ["onTouchStart", "event"],
  ["onTransitionCancel", "event"],
  ["onTransitionEnd", "event"],
  ["onTransitionRun", "event"],
  ["onTransitionStart", "event"],
  ["onWheel", "event"],
  ["ping", "string"],
  ["popover", "string|bool"],
  ["popoverTarget", "string"],
  ["popoverTargetAction", "enum:toggle,show,hide"],
  ["ref", "any"],
  ["referrerPolicy", "string"],
  ["rel", "string"],
  ["role", "string"],
  ["slot", "string"],
  ["spellCheck", "bool"],
  ["style", "any"],
  ["tabIndex", "number"],
  ["target", "enum:_blank,_self,_parent,_top"],
  ["title", "string"],
  ["translate", "enum:yes,no"],
  ["type", "string"]
]);
var _t13 = new Map([
  ["accessKey", "string"],
  ["alt", "string"],
  ["ariaAtomic", "string|bool"],
  ["ariaBusy", "string|bool"],
  ["ariaChecked", "string|bool"],
  ["ariaColCount", "number"],
  ["ariaColIndex", "number"],
  ["ariaColSpan", "number"],
  ["ariaControls", "string"],
  ["ariaCurrent", "string|bool"],
  ["ariaDescribedBy", "string"],
  ["ariaDetails", "string"],
  ["ariaDisabled", "string|bool"],
  ["ariaErrorMessage", "string"],
  ["ariaExpanded", "string|bool"],
  ["ariaFlowTo", "string"],
  ["ariaHasPopup", "string|bool"],
  ["ariaHidden", "string|bool"],
  ["ariaInvalid", "string|bool"],
  ["ariaKeyShortcuts", "string"],
  ["ariaLabel", "string"],
  ["ariaLabelledBy", "string"],
  ["ariaLive", "enum:off,polite,assertive"],
  ["ariaModal", "string|bool"],
  ["ariaMultiSelectable", "string|bool"],
  ["ariaMultiline", "string|bool"],
  ["ariaOrientation", "enum:horizontal,vertical"],
  ["ariaPlaceholder", "string"],
  ["ariaPressed", "string|bool"],
  ["ariaReadOnly", "string|bool"],
  ["ariaRelevant", "string"],
  ["ariaRequired", "string|bool"],
  ["ariaRoleDescription", "string"],
  ["ariaRowCount", "number"],
  ["ariaRowIndex", "number"],
  ["ariaRowSpan", "number"],
  ["ariaSelected", "string|bool"],
  ["ariaSort", "enum:none,ascending,descending,other"],
  ["ariaValueMax", "number"],
  ["ariaValueMin", "number"],
  ["ariaValueNow", "number"],
  ["ariaValueText", "string"],
  ["autoCapitalize", "string"],
  ["autoCorrect", "string"],
  ["className", "string"],
  ["contentEditable", "string|bool"],
  ["crossOrigin", "enum:anonymous,use-credentials,"],
  ["decoding", "enum:async,sync,auto"],
  ["dir", "enum:ltr,rtl,auto"],
  ["draggable", "bool"],
  ["height", "string|number"],
  ["hidden", "bool"],
  ["id", "string"],
  ["inputMode", "string"],
  ["isMap", "bool"],
  ["key", "string|number"],
  ["lang", "string"],
  ["loading", "enum:lazy,eager"],
  ["onAnimationEnd", "event"],
  ["onAnimationIteration", "event"],
  ["onAnimationStart", "event"],
  ["onAuxClick", "event"],
  ["onBlur", "event"],
  ["onCancel", "event"],
  ["onChange", "event"],
  ["onClick", "event"],
  ["onClose", "event"],
  ["onContextMenu", "event"],
  ["onCopy", "event"],
  ["onCut", "event"],
  ["onDoubleClick", "event"],
  ["onDrag", "event"],
  ["onDragEnd", "event"],
  ["onDragEnter", "event"],
  ["onDragLeave", "event"],
  ["onDragOver", "event"],
  ["onDragStart", "event"],
  ["onDrop", "event"],
  ["onError", "event"],
  ["onFocus", "event"],
  ["onGotPointerCapture", "event"],
  ["onInput", "event"],
  ["onInvalid", "event"],
  ["onKeyDown", "event"],
  ["onKeyPress", "event"],
  ["onKeyUp", "event"],
  ["onLoad", "event"],
  ["onLostPointerCapture", "event"],
  ["onMouseDown", "event"],
  ["onMouseEnter", "event"],
  ["onMouseLeave", "event"],
  ["onMouseMove", "event"],
  ["onMouseOut", "event"],
  ["onMouseOver", "event"],
  ["onMouseUp", "event"],
  ["onPaste", "event"],
  ["onPointerCancel", "event"],
  ["onPointerDown", "event"],
  ["onPointerEnter", "event"],
  ["onPointerLeave", "event"],
  ["onPointerMove", "event"],
  ["onPointerOut", "event"],
  ["onPointerOver", "event"],
  ["onPointerUp", "event"],
  ["onReset", "event"],
  ["onScroll", "event"],
  ["onScrollEnd", "event"],
  ["onSelect", "event"],
  ["onSubmit", "event"],
  ["onToggle", "event"],
  ["onTouchCancel", "event"],
  ["onTouchEnd", "event"],
  ["onTouchMove", "event"],
  ["onTouchStart", "event"],
  ["onTransitionCancel", "event"],
  ["onTransitionEnd", "event"],
  ["onTransitionRun", "event"],
  ["onTransitionStart", "event"],
  ["onWheel", "event"],
  ["popover", "string|bool"],
  ["popoverTarget", "string"],
  ["popoverTargetAction", "enum:toggle,show,hide"],
  ["ref", "any"],
  ["referrerPolicy", "string"],
  ["role", "string"],
  ["sizes", "string"],
  ["slot", "string"],
  ["spellCheck", "bool"],
  ["src", "string"],
  ["srcSet", "string"],
  ["style", "any"],
  ["tabIndex", "number"],
  ["title", "string"],
  ["translate", "enum:yes,no"],
  ["useMap", "string"],
  ["width", "string|number"]
]);
var _t14 = new Map([
  ["accessKey", "string"],
  ["action", "string"],
  ["ariaAtomic", "string|bool"],
  ["ariaBusy", "string|bool"],
  ["ariaChecked", "string|bool"],
  ["ariaColCount", "number"],
  ["ariaColIndex", "number"],
  ["ariaColSpan", "number"],
  ["ariaControls", "string"],
  ["ariaCurrent", "string|bool"],
  ["ariaDescribedBy", "string"],
  ["ariaDetails", "string"],
  ["ariaDisabled", "string|bool"],
  ["ariaErrorMessage", "string"],
  ["ariaExpanded", "string|bool"],
  ["ariaFlowTo", "string"],
  ["ariaHasPopup", "string|bool"],
  ["ariaHidden", "string|bool"],
  ["ariaInvalid", "string|bool"],
  ["ariaKeyShortcuts", "string"],
  ["ariaLabel", "string"],
  ["ariaLabelledBy", "string"],
  ["ariaLive", "enum:off,polite,assertive"],
  ["ariaModal", "string|bool"],
  ["ariaMultiSelectable", "string|bool"],
  ["ariaMultiline", "string|bool"],
  ["ariaOrientation", "enum:horizontal,vertical"],
  ["ariaPlaceholder", "string"],
  ["ariaPressed", "string|bool"],
  ["ariaReadOnly", "string|bool"],
  ["ariaRelevant", "string"],
  ["ariaRequired", "string|bool"],
  ["ariaRoleDescription", "string"],
  ["ariaRowCount", "number"],
  ["ariaRowIndex", "number"],
  ["ariaRowSpan", "number"],
  ["ariaSelected", "string|bool"],
  ["ariaSort", "enum:none,ascending,descending,other"],
  ["ariaValueMax", "number"],
  ["ariaValueMin", "number"],
  ["ariaValueNow", "number"],
  ["ariaValueText", "string"],
  ["autoCapitalize", "string"],
  ["autoComplete", "string"],
  ["autoCorrect", "string"],
  ["className", "string"],
  ["contentEditable", "string|bool"],
  ["dir", "enum:ltr,rtl,auto"],
  ["draggable", "bool"],
  ["encType", "string"],
  ["hidden", "bool"],
  ["id", "string"],
  ["inputMode", "string"],
  ["key", "string|number"],
  ["lang", "string"],
  ["method", "enum:get,post,dialog"],
  ["name", "string"],
  ["noValidate", "bool"],
  ["onAnimationEnd", "event"],
  ["onAnimationIteration", "event"],
  ["onAnimationStart", "event"],
  ["onAuxClick", "event"],
  ["onBlur", "event"],
  ["onCancel", "event"],
  ["onChange", "event"],
  ["onClick", "event"],
  ["onClose", "event"],
  ["onContextMenu", "event"],
  ["onCopy", "event"],
  ["onCut", "event"],
  ["onDoubleClick", "event"],
  ["onDrag", "event"],
  ["onDragEnd", "event"],
  ["onDragEnter", "event"],
  ["onDragLeave", "event"],
  ["onDragOver", "event"],
  ["onDragStart", "event"],
  ["onDrop", "event"],
  ["onError", "event"],
  ["onFocus", "event"],
  ["onGotPointerCapture", "event"],
  ["onInput", "event"],
  ["onInvalid", "event"],
  ["onKeyDown", "event"],
  ["onKeyPress", "event"],
  ["onKeyUp", "event"],
  ["onLoad", "event"],
  ["onLostPointerCapture", "event"],
  ["onMouseDown", "event"],
  ["onMouseEnter", "event"],
  ["onMouseLeave", "event"],
  ["onMouseMove", "event"],
  ["onMouseOut", "event"],
  ["onMouseOver", "event"],
  ["onMouseUp", "event"],
  ["onPaste", "event"],
  ["onPointerCancel", "event"],
  ["onPointerDown", "event"],
  ["onPointerEnter", "event"],
  ["onPointerLeave", "event"],
  ["onPointerMove", "event"],
  ["onPointerOut", "event"],
  ["onPointerOver", "event"],
  ["onPointerUp", "event"],
  ["onReset", "event"],
  ["onScroll", "event"],
  ["onScrollEnd", "event"],
  ["onSelect", "event"],
  ["onSubmit", "event"],
  ["onToggle", "event"],
  ["onTouchCancel", "event"],
  ["onTouchEnd", "event"],
  ["onTouchMove", "event"],
  ["onTouchStart", "event"],
  ["onTransitionCancel", "event"],
  ["onTransitionEnd", "event"],
  ["onTransitionRun", "event"],
  ["onTransitionStart", "event"],
  ["onWheel", "event"],
  ["popover", "string|bool"],
  ["popoverTarget", "string"],
  ["popoverTargetAction", "enum:toggle,show,hide"],
  ["ref", "any"],
  ["role", "string"],
  ["slot", "string"],
  ["spellCheck", "bool"],
  ["style", "any"],
  ["tabIndex", "number"],
  ["target", "string"],
  ["title", "string"],
  ["translate", "enum:yes,no"]
]);
var _t15 = new Map([
  ["accessKey", "string"],
  ["ariaAtomic", "string|bool"],
  ["ariaBusy", "string|bool"],
  ["ariaChecked", "string|bool"],
  ["ariaColCount", "number"],
  ["ariaColIndex", "number"],
  ["ariaColSpan", "number"],
  ["ariaControls", "string"],
  ["ariaCurrent", "string|bool"],
  ["ariaDescribedBy", "string"],
  ["ariaDetails", "string"],
  ["ariaDisabled", "string|bool"],
  ["ariaErrorMessage", "string"],
  ["ariaExpanded", "string|bool"],
  ["ariaFlowTo", "string"],
  ["ariaHasPopup", "string|bool"],
  ["ariaHidden", "string|bool"],
  ["ariaInvalid", "string|bool"],
  ["ariaKeyShortcuts", "string"],
  ["ariaLabel", "string"],
  ["ariaLabelledBy", "string"],
  ["ariaLive", "enum:off,polite,assertive"],
  ["ariaModal", "string|bool"],
  ["ariaMultiSelectable", "string|bool"],
  ["ariaMultiline", "string|bool"],
  ["ariaOrientation", "enum:horizontal,vertical"],
  ["ariaPlaceholder", "string"],
  ["ariaPressed", "string|bool"],
  ["ariaReadOnly", "string|bool"],
  ["ariaRelevant", "string"],
  ["ariaRequired", "string|bool"],
  ["ariaRoleDescription", "string"],
  ["ariaRowCount", "number"],
  ["ariaRowIndex", "number"],
  ["ariaRowSpan", "number"],
  ["ariaSelected", "string|bool"],
  ["ariaSort", "enum:none,ascending,descending,other"],
  ["ariaValueMax", "number"],
  ["ariaValueMin", "number"],
  ["ariaValueNow", "number"],
  ["ariaValueText", "string"],
  ["autoCapitalize", "string"],
  ["autoComplete", "string"],
  ["autoCorrect", "string"],
  ["autoFocus", "bool"],
  ["className", "string"],
  ["cols", "number"],
  ["contentEditable", "string|bool"],
  ["defaultValue", "string"],
  ["dir", "enum:ltr,rtl,auto"],
  ["disabled", "bool"],
  ["draggable", "bool"],
  ["form", "string"],
  ["hidden", "bool"],
  ["id", "string"],
  ["inputMode", "string"],
  ["key", "string|number"],
  ["lang", "string"],
  ["maxLength", "number"],
  ["minLength", "number"],
  ["name", "string"],
  ["onAnimationEnd", "event"],
  ["onAnimationIteration", "event"],
  ["onAnimationStart", "event"],
  ["onAuxClick", "event"],
  ["onBlur", "event"],
  ["onCancel", "event"],
  ["onChange", "event"],
  ["onClick", "event"],
  ["onClose", "event"],
  ["onContextMenu", "event"],
  ["onCopy", "event"],
  ["onCut", "event"],
  ["onDoubleClick", "event"],
  ["onDrag", "event"],
  ["onDragEnd", "event"],
  ["onDragEnter", "event"],
  ["onDragLeave", "event"],
  ["onDragOver", "event"],
  ["onDragStart", "event"],
  ["onDrop", "event"],
  ["onError", "event"],
  ["onFocus", "event"],
  ["onGotPointerCapture", "event"],
  ["onInput", "event"],
  ["onInvalid", "event"],
  ["onKeyDown", "event"],
  ["onKeyPress", "event"],
  ["onKeyUp", "event"],
  ["onLoad", "event"],
  ["onLostPointerCapture", "event"],
  ["onMouseDown", "event"],
  ["onMouseEnter", "event"],
  ["onMouseLeave", "event"],
  ["onMouseMove", "event"],
  ["onMouseOut", "event"],
  ["onMouseOver", "event"],
  ["onMouseUp", "event"],
  ["onPaste", "event"],
  ["onPointerCancel", "event"],
  ["onPointerDown", "event"],
  ["onPointerEnter", "event"],
  ["onPointerLeave", "event"],
  ["onPointerMove", "event"],
  ["onPointerOut", "event"],
  ["onPointerOver", "event"],
  ["onPointerUp", "event"],
  ["onReset", "event"],
  ["onScroll", "event"],
  ["onScrollEnd", "event"],
  ["onSelect", "event"],
  ["onSubmit", "event"],
  ["onToggle", "event"],
  ["onTouchCancel", "event"],
  ["onTouchEnd", "event"],
  ["onTouchMove", "event"],
  ["onTouchStart", "event"],
  ["onTransitionCancel", "event"],
  ["onTransitionEnd", "event"],
  ["onTransitionRun", "event"],
  ["onTransitionStart", "event"],
  ["onWheel", "event"],
  ["placeholder", "string"],
  ["popover", "string|bool"],
  ["popoverTarget", "string"],
  ["popoverTargetAction", "enum:toggle,show,hide"],
  ["readOnly", "bool"],
  ["ref", "any"],
  ["required", "bool"],
  ["role", "string"],
  ["rows", "number"],
  ["slot", "string"],
  ["spellCheck", "bool"],
  ["style", "any"],
  ["tabIndex", "number"],
  ["title", "string"],
  ["translate", "enum:yes,no"],
  ["value", "string"],
  ["wrap", "string"]
]);
var _t16 = new Map([
  ["accessKey", "string"],
  ["ariaAtomic", "string|bool"],
  ["ariaBusy", "string|bool"],
  ["ariaChecked", "string|bool"],
  ["ariaColCount", "number"],
  ["ariaColIndex", "number"],
  ["ariaColSpan", "number"],
  ["ariaControls", "string"],
  ["ariaCurrent", "string|bool"],
  ["ariaDescribedBy", "string"],
  ["ariaDetails", "string"],
  ["ariaDisabled", "string|bool"],
  ["ariaErrorMessage", "string"],
  ["ariaExpanded", "string|bool"],
  ["ariaFlowTo", "string"],
  ["ariaHasPopup", "string|bool"],
  ["ariaHidden", "string|bool"],
  ["ariaInvalid", "string|bool"],
  ["ariaKeyShortcuts", "string"],
  ["ariaLabel", "string"],
  ["ariaLabelledBy", "string"],
  ["ariaLive", "enum:off,polite,assertive"],
  ["ariaModal", "string|bool"],
  ["ariaMultiSelectable", "string|bool"],
  ["ariaMultiline", "string|bool"],
  ["ariaOrientation", "enum:horizontal,vertical"],
  ["ariaPlaceholder", "string"],
  ["ariaPressed", "string|bool"],
  ["ariaReadOnly", "string|bool"],
  ["ariaRelevant", "string"],
  ["ariaRequired", "string|bool"],
  ["ariaRoleDescription", "string"],
  ["ariaRowCount", "number"],
  ["ariaRowIndex", "number"],
  ["ariaRowSpan", "number"],
  ["ariaSelected", "string|bool"],
  ["ariaSort", "enum:none,ascending,descending,other"],
  ["ariaValueMax", "number"],
  ["ariaValueMin", "number"],
  ["ariaValueNow", "number"],
  ["ariaValueText", "string"],
  ["autoCapitalize", "string"],
  ["autoComplete", "string"],
  ["autoCorrect", "string"],
  ["autoFocus", "bool"],
  ["className", "string"],
  ["contentEditable", "string|bool"],
  ["defaultValue", "string|number"],
  ["dir", "enum:ltr,rtl,auto"],
  ["disabled", "bool"],
  ["draggable", "bool"],
  ["form", "string"],
  ["hidden", "bool"],
  ["id", "string"],
  ["inputMode", "string"],
  ["key", "string|number"],
  ["lang", "string"],
  ["multiple", "bool"],
  ["name", "string"],
  ["onAnimationEnd", "event"],
  ["onAnimationIteration", "event"],
  ["onAnimationStart", "event"],
  ["onAuxClick", "event"],
  ["onBlur", "event"],
  ["onCancel", "event"],
  ["onChange", "event"],
  ["onClick", "event"],
  ["onClose", "event"],
  ["onContextMenu", "event"],
  ["onCopy", "event"],
  ["onCut", "event"],
  ["onDoubleClick", "event"],
  ["onDrag", "event"],
  ["onDragEnd", "event"],
  ["onDragEnter", "event"],
  ["onDragLeave", "event"],
  ["onDragOver", "event"],
  ["onDragStart", "event"],
  ["onDrop", "event"],
  ["onError", "event"],
  ["onFocus", "event"],
  ["onGotPointerCapture", "event"],
  ["onInput", "event"],
  ["onInvalid", "event"],
  ["onKeyDown", "event"],
  ["onKeyPress", "event"],
  ["onKeyUp", "event"],
  ["onLoad", "event"],
  ["onLostPointerCapture", "event"],
  ["onMouseDown", "event"],
  ["onMouseEnter", "event"],
  ["onMouseLeave", "event"],
  ["onMouseMove", "event"],
  ["onMouseOut", "event"],
  ["onMouseOver", "event"],
  ["onMouseUp", "event"],
  ["onPaste", "event"],
  ["onPointerCancel", "event"],
  ["onPointerDown", "event"],
  ["onPointerEnter", "event"],
  ["onPointerLeave", "event"],
  ["onPointerMove", "event"],
  ["onPointerOut", "event"],
  ["onPointerOver", "event"],
  ["onPointerUp", "event"],
  ["onReset", "event"],
  ["onScroll", "event"],
  ["onScrollEnd", "event"],
  ["onSelect", "event"],
  ["onSubmit", "event"],
  ["onToggle", "event"],
  ["onTouchCancel", "event"],
  ["onTouchEnd", "event"],
  ["onTouchMove", "event"],
  ["onTouchStart", "event"],
  ["onTransitionCancel", "event"],
  ["onTransitionEnd", "event"],
  ["onTransitionRun", "event"],
  ["onTransitionStart", "event"],
  ["onWheel", "event"],
  ["popover", "string|bool"],
  ["popoverTarget", "string"],
  ["popoverTargetAction", "enum:toggle,show,hide"],
  ["ref", "any"],
  ["required", "bool"],
  ["role", "string"],
  ["size", "number"],
  ["slot", "string"],
  ["spellCheck", "bool"],
  ["style", "any"],
  ["tabIndex", "number"],
  ["title", "string"],
  ["translate", "enum:yes,no"],
  ["value", "string|number"]
]);
var _t17 = new Map([
  ["accessKey", "string"],
  ["ariaAtomic", "string|bool"],
  ["ariaBusy", "string|bool"],
  ["ariaChecked", "string|bool"],
  ["ariaColCount", "number"],
  ["ariaColIndex", "number"],
  ["ariaColSpan", "number"],
  ["ariaControls", "string"],
  ["ariaCurrent", "string|bool"],
  ["ariaDescribedBy", "string"],
  ["ariaDetails", "string"],
  ["ariaDisabled", "string|bool"],
  ["ariaErrorMessage", "string"],
  ["ariaExpanded", "string|bool"],
  ["ariaFlowTo", "string"],
  ["ariaHasPopup", "string|bool"],
  ["ariaHidden", "string|bool"],
  ["ariaInvalid", "string|bool"],
  ["ariaKeyShortcuts", "string"],
  ["ariaLabel", "string"],
  ["ariaLabelledBy", "string"],
  ["ariaLive", "enum:off,polite,assertive"],
  ["ariaModal", "string|bool"],
  ["ariaMultiSelectable", "string|bool"],
  ["ariaMultiline", "string|bool"],
  ["ariaOrientation", "enum:horizontal,vertical"],
  ["ariaPlaceholder", "string"],
  ["ariaPressed", "string|bool"],
  ["ariaReadOnly", "string|bool"],
  ["ariaRelevant", "string"],
  ["ariaRequired", "string|bool"],
  ["ariaRoleDescription", "string"],
  ["ariaRowCount", "number"],
  ["ariaRowIndex", "number"],
  ["ariaRowSpan", "number"],
  ["ariaSelected", "string|bool"],
  ["ariaSort", "enum:none,ascending,descending,other"],
  ["ariaValueMax", "number"],
  ["ariaValueMin", "number"],
  ["ariaValueNow", "number"],
  ["ariaValueText", "string"],
  ["autoCapitalize", "string"],
  ["autoCorrect", "string"],
  ["className", "string"],
  ["contentEditable", "string|bool"],
  ["dir", "enum:ltr,rtl,auto"],
  ["disabled", "bool"],
  ["draggable", "bool"],
  ["hidden", "bool"],
  ["id", "string"],
  ["inputMode", "string"],
  ["key", "string|number"],
  ["label", "string"],
  ["lang", "string"],
  ["onAnimationEnd", "event"],
  ["onAnimationIteration", "event"],
  ["onAnimationStart", "event"],
  ["onAuxClick", "event"],
  ["onBlur", "event"],
  ["onCancel", "event"],
  ["onChange", "event"],
  ["onClick", "event"],
  ["onClose", "event"],
  ["onContextMenu", "event"],
  ["onCopy", "event"],
  ["onCut", "event"],
  ["onDoubleClick", "event"],
  ["onDrag", "event"],
  ["onDragEnd", "event"],
  ["onDragEnter", "event"],
  ["onDragLeave", "event"],
  ["onDragOver", "event"],
  ["onDragStart", "event"],
  ["onDrop", "event"],
  ["onError", "event"],
  ["onFocus", "event"],
  ["onGotPointerCapture", "event"],
  ["onInput", "event"],
  ["onInvalid", "event"],
  ["onKeyDown", "event"],
  ["onKeyPress", "event"],
  ["onKeyUp", "event"],
  ["onLoad", "event"],
  ["onLostPointerCapture", "event"],
  ["onMouseDown", "event"],
  ["onMouseEnter", "event"],
  ["onMouseLeave", "event"],
  ["onMouseMove", "event"],
  ["onMouseOut", "event"],
  ["onMouseOver", "event"],
  ["onMouseUp", "event"],
  ["onPaste", "event"],
  ["onPointerCancel", "event"],
  ["onPointerDown", "event"],
  ["onPointerEnter", "event"],
  ["onPointerLeave", "event"],
  ["onPointerMove", "event"],
  ["onPointerOut", "event"],
  ["onPointerOver", "event"],
  ["onPointerUp", "event"],
  ["onReset", "event"],
  ["onScroll", "event"],
  ["onScrollEnd", "event"],
  ["onSelect", "event"],
  ["onSubmit", "event"],
  ["onToggle", "event"],
  ["onTouchCancel", "event"],
  ["onTouchEnd", "event"],
  ["onTouchMove", "event"],
  ["onTouchStart", "event"],
  ["onTransitionCancel", "event"],
  ["onTransitionEnd", "event"],
  ["onTransitionRun", "event"],
  ["onTransitionStart", "event"],
  ["onWheel", "event"],
  ["popover", "string|bool"],
  ["popoverTarget", "string"],
  ["popoverTargetAction", "enum:toggle,show,hide"],
  ["ref", "any"],
  ["role", "string"],
  ["selected", "bool"],
  ["slot", "string"],
  ["spellCheck", "bool"],
  ["style", "any"],
  ["tabIndex", "number"],
  ["title", "string"],
  ["translate", "enum:yes,no"],
  ["value", "string|number"]
]);
var _t18 = new Map([
  ["accessKey", "string"],
  ["ariaAtomic", "string|bool"],
  ["ariaBusy", "string|bool"],
  ["ariaChecked", "string|bool"],
  ["ariaColCount", "number"],
  ["ariaColIndex", "number"],
  ["ariaColSpan", "number"],
  ["ariaControls", "string"],
  ["ariaCurrent", "string|bool"],
  ["ariaDescribedBy", "string"],
  ["ariaDetails", "string"],
  ["ariaDisabled", "string|bool"],
  ["ariaErrorMessage", "string"],
  ["ariaExpanded", "string|bool"],
  ["ariaFlowTo", "string"],
  ["ariaHasPopup", "string|bool"],
  ["ariaHidden", "string|bool"],
  ["ariaInvalid", "string|bool"],
  ["ariaKeyShortcuts", "string"],
  ["ariaLabel", "string"],
  ["ariaLabelledBy", "string"],
  ["ariaLive", "enum:off,polite,assertive"],
  ["ariaModal", "string|bool"],
  ["ariaMultiSelectable", "string|bool"],
  ["ariaMultiline", "string|bool"],
  ["ariaOrientation", "enum:horizontal,vertical"],
  ["ariaPlaceholder", "string"],
  ["ariaPressed", "string|bool"],
  ["ariaReadOnly", "string|bool"],
  ["ariaRelevant", "string"],
  ["ariaRequired", "string|bool"],
  ["ariaRoleDescription", "string"],
  ["ariaRowCount", "number"],
  ["ariaRowIndex", "number"],
  ["ariaRowSpan", "number"],
  ["ariaSelected", "string|bool"],
  ["ariaSort", "enum:none,ascending,descending,other"],
  ["ariaValueMax", "number"],
  ["ariaValueMin", "number"],
  ["ariaValueNow", "number"],
  ["ariaValueText", "string"],
  ["autoCapitalize", "string"],
  ["autoCorrect", "string"],
  ["className", "string"],
  ["contentEditable", "string|bool"],
  ["dir", "enum:ltr,rtl,auto"],
  ["disabled", "bool"],
  ["draggable", "bool"],
  ["hidden", "bool"],
  ["id", "string"],
  ["inputMode", "string"],
  ["key", "string|number"],
  ["label", "string"],
  ["lang", "string"],
  ["onAnimationEnd", "event"],
  ["onAnimationIteration", "event"],
  ["onAnimationStart", "event"],
  ["onAuxClick", "event"],
  ["onBlur", "event"],
  ["onCancel", "event"],
  ["onChange", "event"],
  ["onClick", "event"],
  ["onClose", "event"],
  ["onContextMenu", "event"],
  ["onCopy", "event"],
  ["onCut", "event"],
  ["onDoubleClick", "event"],
  ["onDrag", "event"],
  ["onDragEnd", "event"],
  ["onDragEnter", "event"],
  ["onDragLeave", "event"],
  ["onDragOver", "event"],
  ["onDragStart", "event"],
  ["onDrop", "event"],
  ["onError", "event"],
  ["onFocus", "event"],
  ["onGotPointerCapture", "event"],
  ["onInput", "event"],
  ["onInvalid", "event"],
  ["onKeyDown", "event"],
  ["onKeyPress", "event"],
  ["onKeyUp", "event"],
  ["onLoad", "event"],
  ["onLostPointerCapture", "event"],
  ["onMouseDown", "event"],
  ["onMouseEnter", "event"],
  ["onMouseLeave", "event"],
  ["onMouseMove", "event"],
  ["onMouseOut", "event"],
  ["onMouseOver", "event"],
  ["onMouseUp", "event"],
  ["onPaste", "event"],
  ["onPointerCancel", "event"],
  ["onPointerDown", "event"],
  ["onPointerEnter", "event"],
  ["onPointerLeave", "event"],
  ["onPointerMove", "event"],
  ["onPointerOut", "event"],
  ["onPointerOver", "event"],
  ["onPointerUp", "event"],
  ["onReset", "event"],
  ["onScroll", "event"],
  ["onScrollEnd", "event"],
  ["onSelect", "event"],
  ["onSubmit", "event"],
  ["onToggle", "event"],
  ["onTouchCancel", "event"],
  ["onTouchEnd", "event"],
  ["onTouchMove", "event"],
  ["onTouchStart", "event"],
  ["onTransitionCancel", "event"],
  ["onTransitionEnd", "event"],
  ["onTransitionRun", "event"],
  ["onTransitionStart", "event"],
  ["onWheel", "event"],
  ["popover", "string|bool"],
  ["popoverTarget", "string"],
  ["popoverTargetAction", "enum:toggle,show,hide"],
  ["ref", "any"],
  ["role", "string"],
  ["slot", "string"],
  ["spellCheck", "bool"],
  ["style", "any"],
  ["tabIndex", "number"],
  ["title", "string"],
  ["translate", "enum:yes,no"]
]);
var _t19 = new Map([
  ["accessKey", "string"],
  ["ariaAtomic", "string|bool"],
  ["ariaBusy", "string|bool"],
  ["ariaChecked", "string|bool"],
  ["ariaColCount", "number"],
  ["ariaColIndex", "number"],
  ["ariaColSpan", "number"],
  ["ariaControls", "string"],
  ["ariaCurrent", "string|bool"],
  ["ariaDescribedBy", "string"],
  ["ariaDetails", "string"],
  ["ariaDisabled", "string|bool"],
  ["ariaErrorMessage", "string"],
  ["ariaExpanded", "string|bool"],
  ["ariaFlowTo", "string"],
  ["ariaHasPopup", "string|bool"],
  ["ariaHidden", "string|bool"],
  ["ariaInvalid", "string|bool"],
  ["ariaKeyShortcuts", "string"],
  ["ariaLabel", "string"],
  ["ariaLabelledBy", "string"],
  ["ariaLive", "enum:off,polite,assertive"],
  ["ariaModal", "string|bool"],
  ["ariaMultiSelectable", "string|bool"],
  ["ariaMultiline", "string|bool"],
  ["ariaOrientation", "enum:horizontal,vertical"],
  ["ariaPlaceholder", "string"],
  ["ariaPressed", "string|bool"],
  ["ariaReadOnly", "string|bool"],
  ["ariaRelevant", "string"],
  ["ariaRequired", "string|bool"],
  ["ariaRoleDescription", "string"],
  ["ariaRowCount", "number"],
  ["ariaRowIndex", "number"],
  ["ariaRowSpan", "number"],
  ["ariaSelected", "string|bool"],
  ["ariaSort", "enum:none,ascending,descending,other"],
  ["ariaValueMax", "number"],
  ["ariaValueMin", "number"],
  ["ariaValueNow", "number"],
  ["ariaValueText", "string"],
  ["autoCapitalize", "string"],
  ["autoCorrect", "string"],
  ["className", "string"],
  ["contentEditable", "string|bool"],
  ["dir", "enum:ltr,rtl,auto"],
  ["draggable", "bool"],
  ["form", "string"],
  ["hidden", "bool"],
  ["htmlFor", "string"],
  ["id", "string"],
  ["inputMode", "string"],
  ["key", "string|number"],
  ["lang", "string"],
  ["onAnimationEnd", "event"],
  ["onAnimationIteration", "event"],
  ["onAnimationStart", "event"],
  ["onAuxClick", "event"],
  ["onBlur", "event"],
  ["onCancel", "event"],
  ["onChange", "event"],
  ["onClick", "event"],
  ["onClose", "event"],
  ["onContextMenu", "event"],
  ["onCopy", "event"],
  ["onCut", "event"],
  ["onDoubleClick", "event"],
  ["onDrag", "event"],
  ["onDragEnd", "event"],
  ["onDragEnter", "event"],
  ["onDragLeave", "event"],
  ["onDragOver", "event"],
  ["onDragStart", "event"],
  ["onDrop", "event"],
  ["onError", "event"],
  ["onFocus", "event"],
  ["onGotPointerCapture", "event"],
  ["onInput", "event"],
  ["onInvalid", "event"],
  ["onKeyDown", "event"],
  ["onKeyPress", "event"],
  ["onKeyUp", "event"],
  ["onLoad", "event"],
  ["onLostPointerCapture", "event"],
  ["onMouseDown", "event"],
  ["onMouseEnter", "event"],
  ["onMouseLeave", "event"],
  ["onMouseMove", "event"],
  ["onMouseOut", "event"],
  ["onMouseOver", "event"],
  ["onMouseUp", "event"],
  ["onPaste", "event"],
  ["onPointerCancel", "event"],
  ["onPointerDown", "event"],
  ["onPointerEnter", "event"],
  ["onPointerLeave", "event"],
  ["onPointerMove", "event"],
  ["onPointerOut", "event"],
  ["onPointerOver", "event"],
  ["onPointerUp", "event"],
  ["onReset", "event"],
  ["onScroll", "event"],
  ["onScrollEnd", "event"],
  ["onSelect", "event"],
  ["onSubmit", "event"],
  ["onToggle", "event"],
  ["onTouchCancel", "event"],
  ["onTouchEnd", "event"],
  ["onTouchMove", "event"],
  ["onTouchStart", "event"],
  ["onTransitionCancel", "event"],
  ["onTransitionEnd", "event"],
  ["onTransitionRun", "event"],
  ["onTransitionStart", "event"],
  ["onWheel", "event"],
  ["popover", "string|bool"],
  ["popoverTarget", "string"],
  ["popoverTargetAction", "enum:toggle,show,hide"],
  ["ref", "any"],
  ["role", "string"],
  ["slot", "string"],
  ["spellCheck", "bool"],
  ["style", "any"],
  ["tabIndex", "number"],
  ["title", "string"],
  ["translate", "enum:yes,no"]
]);
var _t20 = new Map([
  ["accessKey", "string"],
  ["ariaAtomic", "string|bool"],
  ["ariaBusy", "string|bool"],
  ["ariaChecked", "string|bool"],
  ["ariaColCount", "number"],
  ["ariaColIndex", "number"],
  ["ariaColSpan", "number"],
  ["ariaControls", "string"],
  ["ariaCurrent", "string|bool"],
  ["ariaDescribedBy", "string"],
  ["ariaDetails", "string"],
  ["ariaDisabled", "string|bool"],
  ["ariaErrorMessage", "string"],
  ["ariaExpanded", "string|bool"],
  ["ariaFlowTo", "string"],
  ["ariaHasPopup", "string|bool"],
  ["ariaHidden", "string|bool"],
  ["ariaInvalid", "string|bool"],
  ["ariaKeyShortcuts", "string"],
  ["ariaLabel", "string"],
  ["ariaLabelledBy", "string"],
  ["ariaLive", "enum:off,polite,assertive"],
  ["ariaModal", "string|bool"],
  ["ariaMultiSelectable", "string|bool"],
  ["ariaMultiline", "string|bool"],
  ["ariaOrientation", "enum:horizontal,vertical"],
  ["ariaPlaceholder", "string"],
  ["ariaPressed", "string|bool"],
  ["ariaReadOnly", "string|bool"],
  ["ariaRelevant", "string"],
  ["ariaRequired", "string|bool"],
  ["ariaRoleDescription", "string"],
  ["ariaRowCount", "number"],
  ["ariaRowIndex", "number"],
  ["ariaRowSpan", "number"],
  ["ariaSelected", "string|bool"],
  ["ariaSort", "enum:none,ascending,descending,other"],
  ["ariaValueMax", "number"],
  ["ariaValueMin", "number"],
  ["ariaValueNow", "number"],
  ["ariaValueText", "string"],
  ["autoCapitalize", "string"],
  ["autoCorrect", "string"],
  ["className", "string"],
  ["contentEditable", "string|bool"],
  ["dir", "enum:ltr,rtl,auto"],
  ["draggable", "bool"],
  ["height", "string|number"],
  ["hidden", "bool"],
  ["id", "string"],
  ["inputMode", "string"],
  ["key", "string|number"],
  ["lang", "string"],
  ["onAnimationEnd", "event"],
  ["onAnimationIteration", "event"],
  ["onAnimationStart", "event"],
  ["onAuxClick", "event"],
  ["onBlur", "event"],
  ["onCancel", "event"],
  ["onChange", "event"],
  ["onClick", "event"],
  ["onClose", "event"],
  ["onContextMenu", "event"],
  ["onCopy", "event"],
  ["onCut", "event"],
  ["onDoubleClick", "event"],
  ["onDrag", "event"],
  ["onDragEnd", "event"],
  ["onDragEnter", "event"],
  ["onDragLeave", "event"],
  ["onDragOver", "event"],
  ["onDragStart", "event"],
  ["onDrop", "event"],
  ["onError", "event"],
  ["onFocus", "event"],
  ["onGotPointerCapture", "event"],
  ["onInput", "event"],
  ["onInvalid", "event"],
  ["onKeyDown", "event"],
  ["onKeyPress", "event"],
  ["onKeyUp", "event"],
  ["onLoad", "event"],
  ["onLostPointerCapture", "event"],
  ["onMouseDown", "event"],
  ["onMouseEnter", "event"],
  ["onMouseLeave", "event"],
  ["onMouseMove", "event"],
  ["onMouseOut", "event"],
  ["onMouseOver", "event"],
  ["onMouseUp", "event"],
  ["onPaste", "event"],
  ["onPointerCancel", "event"],
  ["onPointerDown", "event"],
  ["onPointerEnter", "event"],
  ["onPointerLeave", "event"],
  ["onPointerMove", "event"],
  ["onPointerOut", "event"],
  ["onPointerOver", "event"],
  ["onPointerUp", "event"],
  ["onReset", "event"],
  ["onScroll", "event"],
  ["onScrollEnd", "event"],
  ["onSelect", "event"],
  ["onSubmit", "event"],
  ["onToggle", "event"],
  ["onTouchCancel", "event"],
  ["onTouchEnd", "event"],
  ["onTouchMove", "event"],
  ["onTouchStart", "event"],
  ["onTransitionCancel", "event"],
  ["onTransitionEnd", "event"],
  ["onTransitionRun", "event"],
  ["onTransitionStart", "event"],
  ["onWheel", "event"],
  ["popover", "string|bool"],
  ["popoverTarget", "string"],
  ["popoverTargetAction", "enum:toggle,show,hide"],
  ["ref", "any"],
  ["role", "string"],
  ["slot", "string"],
  ["spellCheck", "bool"],
  ["style", "any"],
  ["tabIndex", "number"],
  ["title", "string"],
  ["translate", "enum:yes,no"],
  ["width", "string|number"]
]);
var _t21 = new Map([
  ["accessKey", "string"],
  ["ariaAtomic", "string|bool"],
  ["ariaBusy", "string|bool"],
  ["ariaChecked", "string|bool"],
  ["ariaColCount", "number"],
  ["ariaColIndex", "number"],
  ["ariaColSpan", "number"],
  ["ariaControls", "string"],
  ["ariaCurrent", "string|bool"],
  ["ariaDescribedBy", "string"],
  ["ariaDetails", "string"],
  ["ariaDisabled", "string|bool"],
  ["ariaErrorMessage", "string"],
  ["ariaExpanded", "string|bool"],
  ["ariaFlowTo", "string"],
  ["ariaHasPopup", "string|bool"],
  ["ariaHidden", "string|bool"],
  ["ariaInvalid", "string|bool"],
  ["ariaKeyShortcuts", "string"],
  ["ariaLabel", "string"],
  ["ariaLabelledBy", "string"],
  ["ariaLive", "enum:off,polite,assertive"],
  ["ariaModal", "string|bool"],
  ["ariaMultiSelectable", "string|bool"],
  ["ariaMultiline", "string|bool"],
  ["ariaOrientation", "enum:horizontal,vertical"],
  ["ariaPlaceholder", "string"],
  ["ariaPressed", "string|bool"],
  ["ariaReadOnly", "string|bool"],
  ["ariaRelevant", "string"],
  ["ariaRequired", "string|bool"],
  ["ariaRoleDescription", "string"],
  ["ariaRowCount", "number"],
  ["ariaRowIndex", "number"],
  ["ariaRowSpan", "number"],
  ["ariaSelected", "string|bool"],
  ["ariaSort", "enum:none,ascending,descending,other"],
  ["ariaValueMax", "number"],
  ["ariaValueMin", "number"],
  ["ariaValueNow", "number"],
  ["ariaValueText", "string"],
  ["autoCapitalize", "string"],
  ["autoCorrect", "string"],
  ["className", "string"],
  ["contentEditable", "string|bool"],
  ["dir", "enum:ltr,rtl,auto"],
  ["draggable", "bool"],
  ["hidden", "bool"],
  ["id", "string"],
  ["inputMode", "string"],
  ["key", "string|number"],
  ["lang", "string"],
  ["onAnimationEnd", "event"],
  ["onAnimationIteration", "event"],
  ["onAnimationStart", "event"],
  ["onAuxClick", "event"],
  ["onBlur", "event"],
  ["onCancel", "event"],
  ["onChange", "event"],
  ["onClick", "event"],
  ["onClose", "event"],
  ["onContextMenu", "event"],
  ["onCopy", "event"],
  ["onCut", "event"],
  ["onDoubleClick", "event"],
  ["onDrag", "event"],
  ["onDragEnd", "event"],
  ["onDragEnter", "event"],
  ["onDragLeave", "event"],
  ["onDragOver", "event"],
  ["onDragStart", "event"],
  ["onDrop", "event"],
  ["onError", "event"],
  ["onFocus", "event"],
  ["onGotPointerCapture", "event"],
  ["onInput", "event"],
  ["onInvalid", "event"],
  ["onKeyDown", "event"],
  ["onKeyPress", "event"],
  ["onKeyUp", "event"],
  ["onLoad", "event"],
  ["onLostPointerCapture", "event"],
  ["onMouseDown", "event"],
  ["onMouseEnter", "event"],
  ["onMouseLeave", "event"],
  ["onMouseMove", "event"],
  ["onMouseOut", "event"],
  ["onMouseOver", "event"],
  ["onMouseUp", "event"],
  ["onPaste", "event"],
  ["onPointerCancel", "event"],
  ["onPointerDown", "event"],
  ["onPointerEnter", "event"],
  ["onPointerLeave", "event"],
  ["onPointerMove", "event"],
  ["onPointerOut", "event"],
  ["onPointerOver", "event"],
  ["onPointerUp", "event"],
  ["onReset", "event"],
  ["onScroll", "event"],
  ["onScrollEnd", "event"],
  ["onSelect", "event"],
  ["onSubmit", "event"],
  ["onToggle", "event"],
  ["onTouchCancel", "event"],
  ["onTouchEnd", "event"],
  ["onTouchMove", "event"],
  ["onTouchStart", "event"],
  ["onTransitionCancel", "event"],
  ["onTransitionEnd", "event"],
  ["onTransitionRun", "event"],
  ["onTransitionStart", "event"],
  ["onWheel", "event"],
  ["open", "bool"],
  ["popover", "string|bool"],
  ["popoverTarget", "string"],
  ["popoverTargetAction", "enum:toggle,show,hide"],
  ["ref", "any"],
  ["role", "string"],
  ["slot", "string"],
  ["spellCheck", "bool"],
  ["style", "any"],
  ["tabIndex", "number"],
  ["title", "string"],
  ["translate", "enum:yes,no"]
]);
var _t22 = new Map([
  ["accessKey", "string"],
  ["ariaAtomic", "string|bool"],
  ["ariaBusy", "string|bool"],
  ["ariaChecked", "string|bool"],
  ["ariaColCount", "number"],
  ["ariaColIndex", "number"],
  ["ariaColSpan", "number"],
  ["ariaControls", "string"],
  ["ariaCurrent", "string|bool"],
  ["ariaDescribedBy", "string"],
  ["ariaDetails", "string"],
  ["ariaDisabled", "string|bool"],
  ["ariaErrorMessage", "string"],
  ["ariaExpanded", "string|bool"],
  ["ariaFlowTo", "string"],
  ["ariaHasPopup", "string|bool"],
  ["ariaHidden", "string|bool"],
  ["ariaInvalid", "string|bool"],
  ["ariaKeyShortcuts", "string"],
  ["ariaLabel", "string"],
  ["ariaLabelledBy", "string"],
  ["ariaLive", "enum:off,polite,assertive"],
  ["ariaModal", "string|bool"],
  ["ariaMultiSelectable", "string|bool"],
  ["ariaMultiline", "string|bool"],
  ["ariaOrientation", "enum:horizontal,vertical"],
  ["ariaPlaceholder", "string"],
  ["ariaPressed", "string|bool"],
  ["ariaReadOnly", "string|bool"],
  ["ariaRelevant", "string"],
  ["ariaRequired", "string|bool"],
  ["ariaRoleDescription", "string"],
  ["ariaRowCount", "number"],
  ["ariaRowIndex", "number"],
  ["ariaRowSpan", "number"],
  ["ariaSelected", "string|bool"],
  ["ariaSort", "enum:none,ascending,descending,other"],
  ["ariaValueMax", "number"],
  ["ariaValueMin", "number"],
  ["ariaValueNow", "number"],
  ["ariaValueText", "string"],
  ["autoCapitalize", "string"],
  ["autoCorrect", "string"],
  ["autoPlay", "bool"],
  ["className", "string"],
  ["contentEditable", "string|bool"],
  ["controls", "bool"],
  ["crossOrigin", "string"],
  ["dir", "enum:ltr,rtl,auto"],
  ["draggable", "bool"],
  ["hidden", "bool"],
  ["id", "string"],
  ["inputMode", "string"],
  ["key", "string|number"],
  ["lang", "string"],
  ["loop", "bool"],
  ["muted", "bool"],
  ["onAnimationEnd", "event"],
  ["onAnimationIteration", "event"],
  ["onAnimationStart", "event"],
  ["onAuxClick", "event"],
  ["onBlur", "event"],
  ["onCancel", "event"],
  ["onChange", "event"],
  ["onClick", "event"],
  ["onClose", "event"],
  ["onContextMenu", "event"],
  ["onCopy", "event"],
  ["onCut", "event"],
  ["onDoubleClick", "event"],
  ["onDrag", "event"],
  ["onDragEnd", "event"],
  ["onDragEnter", "event"],
  ["onDragLeave", "event"],
  ["onDragOver", "event"],
  ["onDragStart", "event"],
  ["onDrop", "event"],
  ["onError", "event"],
  ["onFocus", "event"],
  ["onGotPointerCapture", "event"],
  ["onInput", "event"],
  ["onInvalid", "event"],
  ["onKeyDown", "event"],
  ["onKeyPress", "event"],
  ["onKeyUp", "event"],
  ["onLoad", "event"],
  ["onLostPointerCapture", "event"],
  ["onMouseDown", "event"],
  ["onMouseEnter", "event"],
  ["onMouseLeave", "event"],
  ["onMouseMove", "event"],
  ["onMouseOut", "event"],
  ["onMouseOver", "event"],
  ["onMouseUp", "event"],
  ["onPaste", "event"],
  ["onPointerCancel", "event"],
  ["onPointerDown", "event"],
  ["onPointerEnter", "event"],
  ["onPointerLeave", "event"],
  ["onPointerMove", "event"],
  ["onPointerOut", "event"],
  ["onPointerOver", "event"],
  ["onPointerUp", "event"],
  ["onReset", "event"],
  ["onScroll", "event"],
  ["onScrollEnd", "event"],
  ["onSelect", "event"],
  ["onSubmit", "event"],
  ["onToggle", "event"],
  ["onTouchCancel", "event"],
  ["onTouchEnd", "event"],
  ["onTouchMove", "event"],
  ["onTouchStart", "event"],
  ["onTransitionCancel", "event"],
  ["onTransitionEnd", "event"],
  ["onTransitionRun", "event"],
  ["onTransitionStart", "event"],
  ["onWheel", "event"],
  ["popover", "string|bool"],
  ["popoverTarget", "string"],
  ["popoverTargetAction", "enum:toggle,show,hide"],
  ["preload", "enum:none,metadata,auto,"],
  ["ref", "any"],
  ["role", "string"],
  ["slot", "string"],
  ["spellCheck", "bool"],
  ["src", "string"],
  ["style", "any"],
  ["tabIndex", "number"],
  ["title", "string"],
  ["translate", "enum:yes,no"]
]);
var _t23 = new Map([
  ["accessKey", "string"],
  ["ariaAtomic", "string|bool"],
  ["ariaBusy", "string|bool"],
  ["ariaChecked", "string|bool"],
  ["ariaColCount", "number"],
  ["ariaColIndex", "number"],
  ["ariaColSpan", "number"],
  ["ariaControls", "string"],
  ["ariaCurrent", "string|bool"],
  ["ariaDescribedBy", "string"],
  ["ariaDetails", "string"],
  ["ariaDisabled", "string|bool"],
  ["ariaErrorMessage", "string"],
  ["ariaExpanded", "string|bool"],
  ["ariaFlowTo", "string"],
  ["ariaHasPopup", "string|bool"],
  ["ariaHidden", "string|bool"],
  ["ariaInvalid", "string|bool"],
  ["ariaKeyShortcuts", "string"],
  ["ariaLabel", "string"],
  ["ariaLabelledBy", "string"],
  ["ariaLive", "enum:off,polite,assertive"],
  ["ariaModal", "string|bool"],
  ["ariaMultiSelectable", "string|bool"],
  ["ariaMultiline", "string|bool"],
  ["ariaOrientation", "enum:horizontal,vertical"],
  ["ariaPlaceholder", "string"],
  ["ariaPressed", "string|bool"],
  ["ariaReadOnly", "string|bool"],
  ["ariaRelevant", "string"],
  ["ariaRequired", "string|bool"],
  ["ariaRoleDescription", "string"],
  ["ariaRowCount", "number"],
  ["ariaRowIndex", "number"],
  ["ariaRowSpan", "number"],
  ["ariaSelected", "string|bool"],
  ["ariaSort", "enum:none,ascending,descending,other"],
  ["ariaValueMax", "number"],
  ["ariaValueMin", "number"],
  ["ariaValueNow", "number"],
  ["ariaValueText", "string"],
  ["autoCapitalize", "string"],
  ["autoCorrect", "string"],
  ["autoPlay", "bool"],
  ["className", "string"],
  ["contentEditable", "string|bool"],
  ["controls", "bool"],
  ["crossOrigin", "string"],
  ["dir", "enum:ltr,rtl,auto"],
  ["disablePictureInPicture", "bool"],
  ["disableRemotePlayback", "bool"],
  ["draggable", "bool"],
  ["height", "string|number"],
  ["hidden", "bool"],
  ["id", "string"],
  ["inputMode", "string"],
  ["key", "string|number"],
  ["lang", "string"],
  ["loop", "bool"],
  ["muted", "bool"],
  ["onAnimationEnd", "event"],
  ["onAnimationIteration", "event"],
  ["onAnimationStart", "event"],
  ["onAuxClick", "event"],
  ["onBlur", "event"],
  ["onCancel", "event"],
  ["onChange", "event"],
  ["onClick", "event"],
  ["onClose", "event"],
  ["onContextMenu", "event"],
  ["onCopy", "event"],
  ["onCut", "event"],
  ["onDoubleClick", "event"],
  ["onDrag", "event"],
  ["onDragEnd", "event"],
  ["onDragEnter", "event"],
  ["onDragLeave", "event"],
  ["onDragOver", "event"],
  ["onDragStart", "event"],
  ["onDrop", "event"],
  ["onError", "event"],
  ["onFocus", "event"],
  ["onGotPointerCapture", "event"],
  ["onInput", "event"],
  ["onInvalid", "event"],
  ["onKeyDown", "event"],
  ["onKeyPress", "event"],
  ["onKeyUp", "event"],
  ["onLoad", "event"],
  ["onLostPointerCapture", "event"],
  ["onMouseDown", "event"],
  ["onMouseEnter", "event"],
  ["onMouseLeave", "event"],
  ["onMouseMove", "event"],
  ["onMouseOut", "event"],
  ["onMouseOver", "event"],
  ["onMouseUp", "event"],
  ["onPaste", "event"],
  ["onPointerCancel", "event"],
  ["onPointerDown", "event"],
  ["onPointerEnter", "event"],
  ["onPointerLeave", "event"],
  ["onPointerMove", "event"],
  ["onPointerOut", "event"],
  ["onPointerOver", "event"],
  ["onPointerUp", "event"],
  ["onReset", "event"],
  ["onScroll", "event"],
  ["onScrollEnd", "event"],
  ["onSelect", "event"],
  ["onSubmit", "event"],
  ["onToggle", "event"],
  ["onTouchCancel", "event"],
  ["onTouchEnd", "event"],
  ["onTouchMove", "event"],
  ["onTouchStart", "event"],
  ["onTransitionCancel", "event"],
  ["onTransitionEnd", "event"],
  ["onTransitionRun", "event"],
  ["onTransitionStart", "event"],
  ["onWheel", "event"],
  ["playsInline", "bool"],
  ["popover", "string|bool"],
  ["popoverTarget", "string"],
  ["popoverTargetAction", "enum:toggle,show,hide"],
  ["poster", "string"],
  ["preload", "enum:none,metadata,auto,"],
  ["ref", "any"],
  ["role", "string"],
  ["slot", "string"],
  ["spellCheck", "bool"],
  ["src", "string"],
  ["style", "any"],
  ["tabIndex", "number"],
  ["title", "string"],
  ["translate", "enum:yes,no"],
  ["width", "string|number"]
]);
var _t24 = new Map([
  ["accessKey", "string"],
  ["ariaAtomic", "string|bool"],
  ["ariaBusy", "string|bool"],
  ["ariaChecked", "string|bool"],
  ["ariaColCount", "number"],
  ["ariaColIndex", "number"],
  ["ariaColSpan", "number"],
  ["ariaControls", "string"],
  ["ariaCurrent", "string|bool"],
  ["ariaDescribedBy", "string"],
  ["ariaDetails", "string"],
  ["ariaDisabled", "string|bool"],
  ["ariaErrorMessage", "string"],
  ["ariaExpanded", "string|bool"],
  ["ariaFlowTo", "string"],
  ["ariaHasPopup", "string|bool"],
  ["ariaHidden", "string|bool"],
  ["ariaInvalid", "string|bool"],
  ["ariaKeyShortcuts", "string"],
  ["ariaLabel", "string"],
  ["ariaLabelledBy", "string"],
  ["ariaLive", "enum:off,polite,assertive"],
  ["ariaModal", "string|bool"],
  ["ariaMultiSelectable", "string|bool"],
  ["ariaMultiline", "string|bool"],
  ["ariaOrientation", "enum:horizontal,vertical"],
  ["ariaPlaceholder", "string"],
  ["ariaPressed", "string|bool"],
  ["ariaReadOnly", "string|bool"],
  ["ariaRelevant", "string"],
  ["ariaRequired", "string|bool"],
  ["ariaRoleDescription", "string"],
  ["ariaRowCount", "number"],
  ["ariaRowIndex", "number"],
  ["ariaRowSpan", "number"],
  ["ariaSelected", "string|bool"],
  ["ariaSort", "enum:none,ascending,descending,other"],
  ["ariaValueMax", "number"],
  ["ariaValueMin", "number"],
  ["ariaValueNow", "number"],
  ["ariaValueText", "string"],
  ["autoCapitalize", "string"],
  ["autoCorrect", "string"],
  ["className", "string"],
  ["contentEditable", "string|bool"],
  ["dir", "enum:ltr,rtl,auto"],
  ["draggable", "bool"],
  ["height", "string|number"],
  ["hidden", "bool"],
  ["id", "string"],
  ["inputMode", "string"],
  ["key", "string|number"],
  ["lang", "string"],
  ["media", "string"],
  ["onAnimationEnd", "event"],
  ["onAnimationIteration", "event"],
  ["onAnimationStart", "event"],
  ["onAuxClick", "event"],
  ["onBlur", "event"],
  ["onCancel", "event"],
  ["onChange", "event"],
  ["onClick", "event"],
  ["onClose", "event"],
  ["onContextMenu", "event"],
  ["onCopy", "event"],
  ["onCut", "event"],
  ["onDoubleClick", "event"],
  ["onDrag", "event"],
  ["onDragEnd", "event"],
  ["onDragEnter", "event"],
  ["onDragLeave", "event"],
  ["onDragOver", "event"],
  ["onDragStart", "event"],
  ["onDrop", "event"],
  ["onError", "event"],
  ["onFocus", "event"],
  ["onGotPointerCapture", "event"],
  ["onInput", "event"],
  ["onInvalid", "event"],
  ["onKeyDown", "event"],
  ["onKeyPress", "event"],
  ["onKeyUp", "event"],
  ["onLoad", "event"],
  ["onLostPointerCapture", "event"],
  ["onMouseDown", "event"],
  ["onMouseEnter", "event"],
  ["onMouseLeave", "event"],
  ["onMouseMove", "event"],
  ["onMouseOut", "event"],
  ["onMouseOver", "event"],
  ["onMouseUp", "event"],
  ["onPaste", "event"],
  ["onPointerCancel", "event"],
  ["onPointerDown", "event"],
  ["onPointerEnter", "event"],
  ["onPointerLeave", "event"],
  ["onPointerMove", "event"],
  ["onPointerOut", "event"],
  ["onPointerOver", "event"],
  ["onPointerUp", "event"],
  ["onReset", "event"],
  ["onScroll", "event"],
  ["onScrollEnd", "event"],
  ["onSelect", "event"],
  ["onSubmit", "event"],
  ["onToggle", "event"],
  ["onTouchCancel", "event"],
  ["onTouchEnd", "event"],
  ["onTouchMove", "event"],
  ["onTouchStart", "event"],
  ["onTransitionCancel", "event"],
  ["onTransitionEnd", "event"],
  ["onTransitionRun", "event"],
  ["onTransitionStart", "event"],
  ["onWheel", "event"],
  ["popover", "string|bool"],
  ["popoverTarget", "string"],
  ["popoverTargetAction", "enum:toggle,show,hide"],
  ["ref", "any"],
  ["role", "string"],
  ["sizes", "string"],
  ["slot", "string"],
  ["spellCheck", "bool"],
  ["src", "string"],
  ["srcSet", "string"],
  ["style", "any"],
  ["tabIndex", "number"],
  ["title", "string"],
  ["translate", "enum:yes,no"],
  ["type", "string"],
  ["width", "string|number"]
]);
var _t25 = new Map([
  ["accessKey", "string"],
  ["ariaAtomic", "string|bool"],
  ["ariaBusy", "string|bool"],
  ["ariaChecked", "string|bool"],
  ["ariaColCount", "number"],
  ["ariaColIndex", "number"],
  ["ariaColSpan", "number"],
  ["ariaControls", "string"],
  ["ariaCurrent", "string|bool"],
  ["ariaDescribedBy", "string"],
  ["ariaDetails", "string"],
  ["ariaDisabled", "string|bool"],
  ["ariaErrorMessage", "string"],
  ["ariaExpanded", "string|bool"],
  ["ariaFlowTo", "string"],
  ["ariaHasPopup", "string|bool"],
  ["ariaHidden", "string|bool"],
  ["ariaInvalid", "string|bool"],
  ["ariaKeyShortcuts", "string"],
  ["ariaLabel", "string"],
  ["ariaLabelledBy", "string"],
  ["ariaLive", "enum:off,polite,assertive"],
  ["ariaModal", "string|bool"],
  ["ariaMultiSelectable", "string|bool"],
  ["ariaMultiline", "string|bool"],
  ["ariaOrientation", "enum:horizontal,vertical"],
  ["ariaPlaceholder", "string"],
  ["ariaPressed", "string|bool"],
  ["ariaReadOnly", "string|bool"],
  ["ariaRelevant", "string"],
  ["ariaRequired", "string|bool"],
  ["ariaRoleDescription", "string"],
  ["ariaRowCount", "number"],
  ["ariaRowIndex", "number"],
  ["ariaRowSpan", "number"],
  ["ariaSelected", "string|bool"],
  ["ariaSort", "enum:none,ascending,descending,other"],
  ["ariaValueMax", "number"],
  ["ariaValueMin", "number"],
  ["ariaValueNow", "number"],
  ["ariaValueText", "string"],
  ["autoCapitalize", "string"],
  ["autoCorrect", "string"],
  ["className", "string"],
  ["contentEditable", "string|bool"],
  ["default", "bool"],
  ["dir", "enum:ltr,rtl,auto"],
  ["draggable", "bool"],
  ["hidden", "bool"],
  ["id", "string"],
  ["inputMode", "string"],
  ["key", "string|number"],
  ["kind", "enum:subtitles,captions,descriptions,chapters,metadata"],
  ["label", "string"],
  ["lang", "string"],
  ["onAnimationEnd", "event"],
  ["onAnimationIteration", "event"],
  ["onAnimationStart", "event"],
  ["onAuxClick", "event"],
  ["onBlur", "event"],
  ["onCancel", "event"],
  ["onChange", "event"],
  ["onClick", "event"],
  ["onClose", "event"],
  ["onContextMenu", "event"],
  ["onCopy", "event"],
  ["onCut", "event"],
  ["onDoubleClick", "event"],
  ["onDrag", "event"],
  ["onDragEnd", "event"],
  ["onDragEnter", "event"],
  ["onDragLeave", "event"],
  ["onDragOver", "event"],
  ["onDragStart", "event"],
  ["onDrop", "event"],
  ["onError", "event"],
  ["onFocus", "event"],
  ["onGotPointerCapture", "event"],
  ["onInput", "event"],
  ["onInvalid", "event"],
  ["onKeyDown", "event"],
  ["onKeyPress", "event"],
  ["onKeyUp", "event"],
  ["onLoad", "event"],
  ["onLostPointerCapture", "event"],
  ["onMouseDown", "event"],
  ["onMouseEnter", "event"],
  ["onMouseLeave", "event"],
  ["onMouseMove", "event"],
  ["onMouseOut", "event"],
  ["onMouseOver", "event"],
  ["onMouseUp", "event"],
  ["onPaste", "event"],
  ["onPointerCancel", "event"],
  ["onPointerDown", "event"],
  ["onPointerEnter", "event"],
  ["onPointerLeave", "event"],
  ["onPointerMove", "event"],
  ["onPointerOut", "event"],
  ["onPointerOver", "event"],
  ["onPointerUp", "event"],
  ["onReset", "event"],
  ["onScroll", "event"],
  ["onScrollEnd", "event"],
  ["onSelect", "event"],
  ["onSubmit", "event"],
  ["onToggle", "event"],
  ["onTouchCancel", "event"],
  ["onTouchEnd", "event"],
  ["onTouchMove", "event"],
  ["onTouchStart", "event"],
  ["onTransitionCancel", "event"],
  ["onTransitionEnd", "event"],
  ["onTransitionRun", "event"],
  ["onTransitionStart", "event"],
  ["onWheel", "event"],
  ["popover", "string|bool"],
  ["popoverTarget", "string"],
  ["popoverTargetAction", "enum:toggle,show,hide"],
  ["ref", "any"],
  ["role", "string"],
  ["slot", "string"],
  ["spellCheck", "bool"],
  ["src", "string"],
  ["srclang", "string"],
  ["style", "any"],
  ["tabIndex", "number"],
  ["title", "string"],
  ["translate", "enum:yes,no"]
]);
var _t26 = new Map([
  ["accessKey", "string"],
  ["allow", "string"],
  ["allowFullScreen", "bool"],
  ["ariaAtomic", "string|bool"],
  ["ariaBusy", "string|bool"],
  ["ariaChecked", "string|bool"],
  ["ariaColCount", "number"],
  ["ariaColIndex", "number"],
  ["ariaColSpan", "number"],
  ["ariaControls", "string"],
  ["ariaCurrent", "string|bool"],
  ["ariaDescribedBy", "string"],
  ["ariaDetails", "string"],
  ["ariaDisabled", "string|bool"],
  ["ariaErrorMessage", "string"],
  ["ariaExpanded", "string|bool"],
  ["ariaFlowTo", "string"],
  ["ariaHasPopup", "string|bool"],
  ["ariaHidden", "string|bool"],
  ["ariaInvalid", "string|bool"],
  ["ariaKeyShortcuts", "string"],
  ["ariaLabel", "string"],
  ["ariaLabelledBy", "string"],
  ["ariaLive", "enum:off,polite,assertive"],
  ["ariaModal", "string|bool"],
  ["ariaMultiSelectable", "string|bool"],
  ["ariaMultiline", "string|bool"],
  ["ariaOrientation", "enum:horizontal,vertical"],
  ["ariaPlaceholder", "string"],
  ["ariaPressed", "string|bool"],
  ["ariaReadOnly", "string|bool"],
  ["ariaRelevant", "string"],
  ["ariaRequired", "string|bool"],
  ["ariaRoleDescription", "string"],
  ["ariaRowCount", "number"],
  ["ariaRowIndex", "number"],
  ["ariaRowSpan", "number"],
  ["ariaSelected", "string|bool"],
  ["ariaSort", "enum:none,ascending,descending,other"],
  ["ariaValueMax", "number"],
  ["ariaValueMin", "number"],
  ["ariaValueNow", "number"],
  ["ariaValueText", "string"],
  ["autoCapitalize", "string"],
  ["autoCorrect", "string"],
  ["className", "string"],
  ["contentEditable", "string|bool"],
  ["dir", "enum:ltr,rtl,auto"],
  ["draggable", "bool"],
  ["height", "string|number"],
  ["hidden", "bool"],
  ["id", "string"],
  ["inputMode", "string"],
  ["key", "string|number"],
  ["lang", "string"],
  ["loading", "enum:lazy,eager"],
  ["name", "string"],
  ["onAnimationEnd", "event"],
  ["onAnimationIteration", "event"],
  ["onAnimationStart", "event"],
  ["onAuxClick", "event"],
  ["onBlur", "event"],
  ["onCancel", "event"],
  ["onChange", "event"],
  ["onClick", "event"],
  ["onClose", "event"],
  ["onContextMenu", "event"],
  ["onCopy", "event"],
  ["onCut", "event"],
  ["onDoubleClick", "event"],
  ["onDrag", "event"],
  ["onDragEnd", "event"],
  ["onDragEnter", "event"],
  ["onDragLeave", "event"],
  ["onDragOver", "event"],
  ["onDragStart", "event"],
  ["onDrop", "event"],
  ["onError", "event"],
  ["onFocus", "event"],
  ["onGotPointerCapture", "event"],
  ["onInput", "event"],
  ["onInvalid", "event"],
  ["onKeyDown", "event"],
  ["onKeyPress", "event"],
  ["onKeyUp", "event"],
  ["onLoad", "event"],
  ["onLostPointerCapture", "event"],
  ["onMouseDown", "event"],
  ["onMouseEnter", "event"],
  ["onMouseLeave", "event"],
  ["onMouseMove", "event"],
  ["onMouseOut", "event"],
  ["onMouseOver", "event"],
  ["onMouseUp", "event"],
  ["onPaste", "event"],
  ["onPointerCancel", "event"],
  ["onPointerDown", "event"],
  ["onPointerEnter", "event"],
  ["onPointerLeave", "event"],
  ["onPointerMove", "event"],
  ["onPointerOut", "event"],
  ["onPointerOver", "event"],
  ["onPointerUp", "event"],
  ["onReset", "event"],
  ["onScroll", "event"],
  ["onScrollEnd", "event"],
  ["onSelect", "event"],
  ["onSubmit", "event"],
  ["onToggle", "event"],
  ["onTouchCancel", "event"],
  ["onTouchEnd", "event"],
  ["onTouchMove", "event"],
  ["onTouchStart", "event"],
  ["onTransitionCancel", "event"],
  ["onTransitionEnd", "event"],
  ["onTransitionRun", "event"],
  ["onTransitionStart", "event"],
  ["onWheel", "event"],
  ["popover", "string|bool"],
  ["popoverTarget", "string"],
  ["popoverTargetAction", "enum:toggle,show,hide"],
  ["ref", "any"],
  ["referrerPolicy", "string"],
  ["role", "string"],
  ["sandbox", "string"],
  ["slot", "string"],
  ["spellCheck", "bool"],
  ["src", "string"],
  ["srcDoc", "string"],
  ["style", "any"],
  ["tabIndex", "number"],
  ["title", "string"],
  ["translate", "enum:yes,no"],
  ["width", "string|number"]
]);
var _t27 = new Map([
  ["accessKey", "string"],
  ["ariaAtomic", "string|bool"],
  ["ariaBusy", "string|bool"],
  ["ariaChecked", "string|bool"],
  ["ariaColCount", "number"],
  ["ariaColIndex", "number"],
  ["ariaColSpan", "number"],
  ["ariaControls", "string"],
  ["ariaCurrent", "string|bool"],
  ["ariaDescribedBy", "string"],
  ["ariaDetails", "string"],
  ["ariaDisabled", "string|bool"],
  ["ariaErrorMessage", "string"],
  ["ariaExpanded", "string|bool"],
  ["ariaFlowTo", "string"],
  ["ariaHasPopup", "string|bool"],
  ["ariaHidden", "string|bool"],
  ["ariaInvalid", "string|bool"],
  ["ariaKeyShortcuts", "string"],
  ["ariaLabel", "string"],
  ["ariaLabelledBy", "string"],
  ["ariaLive", "enum:off,polite,assertive"],
  ["ariaModal", "string|bool"],
  ["ariaMultiSelectable", "string|bool"],
  ["ariaMultiline", "string|bool"],
  ["ariaOrientation", "enum:horizontal,vertical"],
  ["ariaPlaceholder", "string"],
  ["ariaPressed", "string|bool"],
  ["ariaReadOnly", "string|bool"],
  ["ariaRelevant", "string"],
  ["ariaRequired", "string|bool"],
  ["ariaRoleDescription", "string"],
  ["ariaRowCount", "number"],
  ["ariaRowIndex", "number"],
  ["ariaRowSpan", "number"],
  ["ariaSelected", "string|bool"],
  ["ariaSort", "enum:none,ascending,descending,other"],
  ["ariaValueMax", "number"],
  ["ariaValueMin", "number"],
  ["ariaValueNow", "number"],
  ["ariaValueText", "string"],
  ["autoCapitalize", "string"],
  ["autoCorrect", "string"],
  ["cellPadding", "string|number"],
  ["cellSpacing", "string|number"],
  ["className", "string"],
  ["contentEditable", "string|bool"],
  ["dir", "enum:ltr,rtl,auto"],
  ["draggable", "bool"],
  ["hidden", "bool"],
  ["id", "string"],
  ["inputMode", "string"],
  ["key", "string|number"],
  ["lang", "string"],
  ["onAnimationEnd", "event"],
  ["onAnimationIteration", "event"],
  ["onAnimationStart", "event"],
  ["onAuxClick", "event"],
  ["onBlur", "event"],
  ["onCancel", "event"],
  ["onChange", "event"],
  ["onClick", "event"],
  ["onClose", "event"],
  ["onContextMenu", "event"],
  ["onCopy", "event"],
  ["onCut", "event"],
  ["onDoubleClick", "event"],
  ["onDrag", "event"],
  ["onDragEnd", "event"],
  ["onDragEnter", "event"],
  ["onDragLeave", "event"],
  ["onDragOver", "event"],
  ["onDragStart", "event"],
  ["onDrop", "event"],
  ["onError", "event"],
  ["onFocus", "event"],
  ["onGotPointerCapture", "event"],
  ["onInput", "event"],
  ["onInvalid", "event"],
  ["onKeyDown", "event"],
  ["onKeyPress", "event"],
  ["onKeyUp", "event"],
  ["onLoad", "event"],
  ["onLostPointerCapture", "event"],
  ["onMouseDown", "event"],
  ["onMouseEnter", "event"],
  ["onMouseLeave", "event"],
  ["onMouseMove", "event"],
  ["onMouseOut", "event"],
  ["onMouseOver", "event"],
  ["onMouseUp", "event"],
  ["onPaste", "event"],
  ["onPointerCancel", "event"],
  ["onPointerDown", "event"],
  ["onPointerEnter", "event"],
  ["onPointerLeave", "event"],
  ["onPointerMove", "event"],
  ["onPointerOut", "event"],
  ["onPointerOver", "event"],
  ["onPointerUp", "event"],
  ["onReset", "event"],
  ["onScroll", "event"],
  ["onScrollEnd", "event"],
  ["onSelect", "event"],
  ["onSubmit", "event"],
  ["onToggle", "event"],
  ["onTouchCancel", "event"],
  ["onTouchEnd", "event"],
  ["onTouchMove", "event"],
  ["onTouchStart", "event"],
  ["onTransitionCancel", "event"],
  ["onTransitionEnd", "event"],
  ["onTransitionRun", "event"],
  ["onTransitionStart", "event"],
  ["onWheel", "event"],
  ["popover", "string|bool"],
  ["popoverTarget", "string"],
  ["popoverTargetAction", "enum:toggle,show,hide"],
  ["ref", "any"],
  ["role", "string"],
  ["slot", "string"],
  ["spellCheck", "bool"],
  ["style", "any"],
  ["tabIndex", "number"],
  ["title", "string"],
  ["translate", "enum:yes,no"]
]);
var _t28 = new Map([
  ["accessKey", "string"],
  ["ariaAtomic", "string|bool"],
  ["ariaBusy", "string|bool"],
  ["ariaChecked", "string|bool"],
  ["ariaColCount", "number"],
  ["ariaColIndex", "number"],
  ["ariaColSpan", "number"],
  ["ariaControls", "string"],
  ["ariaCurrent", "string|bool"],
  ["ariaDescribedBy", "string"],
  ["ariaDetails", "string"],
  ["ariaDisabled", "string|bool"],
  ["ariaErrorMessage", "string"],
  ["ariaExpanded", "string|bool"],
  ["ariaFlowTo", "string"],
  ["ariaHasPopup", "string|bool"],
  ["ariaHidden", "string|bool"],
  ["ariaInvalid", "string|bool"],
  ["ariaKeyShortcuts", "string"],
  ["ariaLabel", "string"],
  ["ariaLabelledBy", "string"],
  ["ariaLive", "enum:off,polite,assertive"],
  ["ariaModal", "string|bool"],
  ["ariaMultiSelectable", "string|bool"],
  ["ariaMultiline", "string|bool"],
  ["ariaOrientation", "enum:horizontal,vertical"],
  ["ariaPlaceholder", "string"],
  ["ariaPressed", "string|bool"],
  ["ariaReadOnly", "string|bool"],
  ["ariaRelevant", "string"],
  ["ariaRequired", "string|bool"],
  ["ariaRoleDescription", "string"],
  ["ariaRowCount", "number"],
  ["ariaRowIndex", "number"],
  ["ariaRowSpan", "number"],
  ["ariaSelected", "string|bool"],
  ["ariaSort", "enum:none,ascending,descending,other"],
  ["ariaValueMax", "number"],
  ["ariaValueMin", "number"],
  ["ariaValueNow", "number"],
  ["ariaValueText", "string"],
  ["autoCapitalize", "string"],
  ["autoCorrect", "string"],
  ["className", "string"],
  ["colSpan", "number"],
  ["contentEditable", "string|bool"],
  ["dir", "enum:ltr,rtl,auto"],
  ["draggable", "bool"],
  ["headers", "string"],
  ["hidden", "bool"],
  ["id", "string"],
  ["inputMode", "string"],
  ["key", "string|number"],
  ["lang", "string"],
  ["onAnimationEnd", "event"],
  ["onAnimationIteration", "event"],
  ["onAnimationStart", "event"],
  ["onAuxClick", "event"],
  ["onBlur", "event"],
  ["onCancel", "event"],
  ["onChange", "event"],
  ["onClick", "event"],
  ["onClose", "event"],
  ["onContextMenu", "event"],
  ["onCopy", "event"],
  ["onCut", "event"],
  ["onDoubleClick", "event"],
  ["onDrag", "event"],
  ["onDragEnd", "event"],
  ["onDragEnter", "event"],
  ["onDragLeave", "event"],
  ["onDragOver", "event"],
  ["onDragStart", "event"],
  ["onDrop", "event"],
  ["onError", "event"],
  ["onFocus", "event"],
  ["onGotPointerCapture", "event"],
  ["onInput", "event"],
  ["onInvalid", "event"],
  ["onKeyDown", "event"],
  ["onKeyPress", "event"],
  ["onKeyUp", "event"],
  ["onLoad", "event"],
  ["onLostPointerCapture", "event"],
  ["onMouseDown", "event"],
  ["onMouseEnter", "event"],
  ["onMouseLeave", "event"],
  ["onMouseMove", "event"],
  ["onMouseOut", "event"],
  ["onMouseOver", "event"],
  ["onMouseUp", "event"],
  ["onPaste", "event"],
  ["onPointerCancel", "event"],
  ["onPointerDown", "event"],
  ["onPointerEnter", "event"],
  ["onPointerLeave", "event"],
  ["onPointerMove", "event"],
  ["onPointerOut", "event"],
  ["onPointerOver", "event"],
  ["onPointerUp", "event"],
  ["onReset", "event"],
  ["onScroll", "event"],
  ["onScrollEnd", "event"],
  ["onSelect", "event"],
  ["onSubmit", "event"],
  ["onToggle", "event"],
  ["onTouchCancel", "event"],
  ["onTouchEnd", "event"],
  ["onTouchMove", "event"],
  ["onTouchStart", "event"],
  ["onTransitionCancel", "event"],
  ["onTransitionEnd", "event"],
  ["onTransitionRun", "event"],
  ["onTransitionStart", "event"],
  ["onWheel", "event"],
  ["popover", "string|bool"],
  ["popoverTarget", "string"],
  ["popoverTargetAction", "enum:toggle,show,hide"],
  ["ref", "any"],
  ["role", "string"],
  ["rowSpan", "number"],
  ["scope", "string"],
  ["slot", "string"],
  ["spellCheck", "bool"],
  ["style", "any"],
  ["tabIndex", "number"],
  ["title", "string"],
  ["translate", "enum:yes,no"]
]);
var _t29 = new Map([
  ["accessKey", "string"],
  ["ariaAtomic", "string|bool"],
  ["ariaBusy", "string|bool"],
  ["ariaChecked", "string|bool"],
  ["ariaColCount", "number"],
  ["ariaColIndex", "number"],
  ["ariaColSpan", "number"],
  ["ariaControls", "string"],
  ["ariaCurrent", "string|bool"],
  ["ariaDescribedBy", "string"],
  ["ariaDetails", "string"],
  ["ariaDisabled", "string|bool"],
  ["ariaErrorMessage", "string"],
  ["ariaExpanded", "string|bool"],
  ["ariaFlowTo", "string"],
  ["ariaHasPopup", "string|bool"],
  ["ariaHidden", "string|bool"],
  ["ariaInvalid", "string|bool"],
  ["ariaKeyShortcuts", "string"],
  ["ariaLabel", "string"],
  ["ariaLabelledBy", "string"],
  ["ariaLive", "enum:off,polite,assertive"],
  ["ariaModal", "string|bool"],
  ["ariaMultiSelectable", "string|bool"],
  ["ariaMultiline", "string|bool"],
  ["ariaOrientation", "enum:horizontal,vertical"],
  ["ariaPlaceholder", "string"],
  ["ariaPressed", "string|bool"],
  ["ariaReadOnly", "string|bool"],
  ["ariaRelevant", "string"],
  ["ariaRequired", "string|bool"],
  ["ariaRoleDescription", "string"],
  ["ariaRowCount", "number"],
  ["ariaRowIndex", "number"],
  ["ariaRowSpan", "number"],
  ["ariaSelected", "string|bool"],
  ["ariaSort", "enum:none,ascending,descending,other"],
  ["ariaValueMax", "number"],
  ["ariaValueMin", "number"],
  ["ariaValueNow", "number"],
  ["ariaValueText", "string"],
  ["autoCapitalize", "string"],
  ["autoCorrect", "string"],
  ["className", "string"],
  ["colSpan", "number"],
  ["contentEditable", "string|bool"],
  ["dir", "enum:ltr,rtl,auto"],
  ["draggable", "bool"],
  ["headers", "string"],
  ["hidden", "bool"],
  ["id", "string"],
  ["inputMode", "string"],
  ["key", "string|number"],
  ["lang", "string"],
  ["onAnimationEnd", "event"],
  ["onAnimationIteration", "event"],
  ["onAnimationStart", "event"],
  ["onAuxClick", "event"],
  ["onBlur", "event"],
  ["onCancel", "event"],
  ["onChange", "event"],
  ["onClick", "event"],
  ["onClose", "event"],
  ["onContextMenu", "event"],
  ["onCopy", "event"],
  ["onCut", "event"],
  ["onDoubleClick", "event"],
  ["onDrag", "event"],
  ["onDragEnd", "event"],
  ["onDragEnter", "event"],
  ["onDragLeave", "event"],
  ["onDragOver", "event"],
  ["onDragStart", "event"],
  ["onDrop", "event"],
  ["onError", "event"],
  ["onFocus", "event"],
  ["onGotPointerCapture", "event"],
  ["onInput", "event"],
  ["onInvalid", "event"],
  ["onKeyDown", "event"],
  ["onKeyPress", "event"],
  ["onKeyUp", "event"],
  ["onLoad", "event"],
  ["onLostPointerCapture", "event"],
  ["onMouseDown", "event"],
  ["onMouseEnter", "event"],
  ["onMouseLeave", "event"],
  ["onMouseMove", "event"],
  ["onMouseOut", "event"],
  ["onMouseOver", "event"],
  ["onMouseUp", "event"],
  ["onPaste", "event"],
  ["onPointerCancel", "event"],
  ["onPointerDown", "event"],
  ["onPointerEnter", "event"],
  ["onPointerLeave", "event"],
  ["onPointerMove", "event"],
  ["onPointerOut", "event"],
  ["onPointerOver", "event"],
  ["onPointerUp", "event"],
  ["onReset", "event"],
  ["onScroll", "event"],
  ["onScrollEnd", "event"],
  ["onSelect", "event"],
  ["onSubmit", "event"],
  ["onToggle", "event"],
  ["onTouchCancel", "event"],
  ["onTouchEnd", "event"],
  ["onTouchMove", "event"],
  ["onTouchStart", "event"],
  ["onTransitionCancel", "event"],
  ["onTransitionEnd", "event"],
  ["onTransitionRun", "event"],
  ["onTransitionStart", "event"],
  ["onWheel", "event"],
  ["popover", "string|bool"],
  ["popoverTarget", "string"],
  ["popoverTargetAction", "enum:toggle,show,hide"],
  ["ref", "any"],
  ["role", "string"],
  ["rowSpan", "number"],
  ["slot", "string"],
  ["spellCheck", "bool"],
  ["style", "any"],
  ["tabIndex", "number"],
  ["title", "string"],
  ["translate", "enum:yes,no"]
]);
var _t30 = new Map([
  ["accessKey", "string"],
  ["ariaAtomic", "string|bool"],
  ["ariaBusy", "string|bool"],
  ["ariaChecked", "string|bool"],
  ["ariaColCount", "number"],
  ["ariaColIndex", "number"],
  ["ariaColSpan", "number"],
  ["ariaControls", "string"],
  ["ariaCurrent", "string|bool"],
  ["ariaDescribedBy", "string"],
  ["ariaDetails", "string"],
  ["ariaDisabled", "string|bool"],
  ["ariaErrorMessage", "string"],
  ["ariaExpanded", "string|bool"],
  ["ariaFlowTo", "string"],
  ["ariaHasPopup", "string|bool"],
  ["ariaHidden", "string|bool"],
  ["ariaInvalid", "string|bool"],
  ["ariaKeyShortcuts", "string"],
  ["ariaLabel", "string"],
  ["ariaLabelledBy", "string"],
  ["ariaLive", "enum:off,polite,assertive"],
  ["ariaModal", "string|bool"],
  ["ariaMultiSelectable", "string|bool"],
  ["ariaMultiline", "string|bool"],
  ["ariaOrientation", "enum:horizontal,vertical"],
  ["ariaPlaceholder", "string"],
  ["ariaPressed", "string|bool"],
  ["ariaReadOnly", "string|bool"],
  ["ariaRelevant", "string"],
  ["ariaRequired", "string|bool"],
  ["ariaRoleDescription", "string"],
  ["ariaRowCount", "number"],
  ["ariaRowIndex", "number"],
  ["ariaRowSpan", "number"],
  ["ariaSelected", "string|bool"],
  ["ariaSort", "enum:none,ascending,descending,other"],
  ["ariaValueMax", "number"],
  ["ariaValueMin", "number"],
  ["ariaValueNow", "number"],
  ["ariaValueText", "string"],
  ["autoCapitalize", "string"],
  ["autoCorrect", "string"],
  ["className", "string"],
  ["contentEditable", "string|bool"],
  ["dir", "enum:ltr,rtl,auto"],
  ["draggable", "bool"],
  ["hidden", "bool"],
  ["id", "string"],
  ["inputMode", "string"],
  ["key", "string|number"],
  ["lang", "string"],
  ["onAnimationEnd", "event"],
  ["onAnimationIteration", "event"],
  ["onAnimationStart", "event"],
  ["onAuxClick", "event"],
  ["onBlur", "event"],
  ["onCancel", "event"],
  ["onChange", "event"],
  ["onClick", "event"],
  ["onClose", "event"],
  ["onContextMenu", "event"],
  ["onCopy", "event"],
  ["onCut", "event"],
  ["onDoubleClick", "event"],
  ["onDrag", "event"],
  ["onDragEnd", "event"],
  ["onDragEnter", "event"],
  ["onDragLeave", "event"],
  ["onDragOver", "event"],
  ["onDragStart", "event"],
  ["onDrop", "event"],
  ["onError", "event"],
  ["onFocus", "event"],
  ["onGotPointerCapture", "event"],
  ["onInput", "event"],
  ["onInvalid", "event"],
  ["onKeyDown", "event"],
  ["onKeyPress", "event"],
  ["onKeyUp", "event"],
  ["onLoad", "event"],
  ["onLostPointerCapture", "event"],
  ["onMouseDown", "event"],
  ["onMouseEnter", "event"],
  ["onMouseLeave", "event"],
  ["onMouseMove", "event"],
  ["onMouseOut", "event"],
  ["onMouseOver", "event"],
  ["onMouseUp", "event"],
  ["onPaste", "event"],
  ["onPointerCancel", "event"],
  ["onPointerDown", "event"],
  ["onPointerEnter", "event"],
  ["onPointerLeave", "event"],
  ["onPointerMove", "event"],
  ["onPointerOut", "event"],
  ["onPointerOver", "event"],
  ["onPointerUp", "event"],
  ["onReset", "event"],
  ["onScroll", "event"],
  ["onScrollEnd", "event"],
  ["onSelect", "event"],
  ["onSubmit", "event"],
  ["onToggle", "event"],
  ["onTouchCancel", "event"],
  ["onTouchEnd", "event"],
  ["onTouchMove", "event"],
  ["onTouchStart", "event"],
  ["onTransitionCancel", "event"],
  ["onTransitionEnd", "event"],
  ["onTransitionRun", "event"],
  ["onTransitionStart", "event"],
  ["onWheel", "event"],
  ["popover", "string|bool"],
  ["popoverTarget", "string"],
  ["popoverTargetAction", "enum:toggle,show,hide"],
  ["ref", "any"],
  ["role", "string"],
  ["slot", "string"],
  ["span", "number"],
  ["spellCheck", "bool"],
  ["style", "any"],
  ["tabIndex", "number"],
  ["title", "string"],
  ["translate", "enum:yes,no"]
]);
var _t31 = new Map([
  ["accessKey", "string"],
  ["ariaAtomic", "string|bool"],
  ["ariaBusy", "string|bool"],
  ["ariaChecked", "string|bool"],
  ["ariaColCount", "number"],
  ["ariaColIndex", "number"],
  ["ariaColSpan", "number"],
  ["ariaControls", "string"],
  ["ariaCurrent", "string|bool"],
  ["ariaDescribedBy", "string"],
  ["ariaDetails", "string"],
  ["ariaDisabled", "string|bool"],
  ["ariaErrorMessage", "string"],
  ["ariaExpanded", "string|bool"],
  ["ariaFlowTo", "string"],
  ["ariaHasPopup", "string|bool"],
  ["ariaHidden", "string|bool"],
  ["ariaInvalid", "string|bool"],
  ["ariaKeyShortcuts", "string"],
  ["ariaLabel", "string"],
  ["ariaLabelledBy", "string"],
  ["ariaLive", "enum:off,polite,assertive"],
  ["ariaModal", "string|bool"],
  ["ariaMultiSelectable", "string|bool"],
  ["ariaMultiline", "string|bool"],
  ["ariaOrientation", "enum:horizontal,vertical"],
  ["ariaPlaceholder", "string"],
  ["ariaPressed", "string|bool"],
  ["ariaReadOnly", "string|bool"],
  ["ariaRelevant", "string"],
  ["ariaRequired", "string|bool"],
  ["ariaRoleDescription", "string"],
  ["ariaRowCount", "number"],
  ["ariaRowIndex", "number"],
  ["ariaRowSpan", "number"],
  ["ariaSelected", "string|bool"],
  ["ariaSort", "enum:none,ascending,descending,other"],
  ["ariaValueMax", "number"],
  ["ariaValueMin", "number"],
  ["ariaValueNow", "number"],
  ["ariaValueText", "string"],
  ["autoCapitalize", "string"],
  ["autoCorrect", "string"],
  ["className", "string"],
  ["contentEditable", "string|bool"],
  ["dir", "enum:ltr,rtl,auto"],
  ["draggable", "bool"],
  ["hidden", "bool"],
  ["id", "string"],
  ["inputMode", "string"],
  ["key", "string|number"],
  ["lang", "string"],
  ["onAnimationEnd", "event"],
  ["onAnimationIteration", "event"],
  ["onAnimationStart", "event"],
  ["onAuxClick", "event"],
  ["onBlur", "event"],
  ["onCancel", "event"],
  ["onChange", "event"],
  ["onClick", "event"],
  ["onClose", "event"],
  ["onContextMenu", "event"],
  ["onCopy", "event"],
  ["onCut", "event"],
  ["onDoubleClick", "event"],
  ["onDrag", "event"],
  ["onDragEnd", "event"],
  ["onDragEnter", "event"],
  ["onDragLeave", "event"],
  ["onDragOver", "event"],
  ["onDragStart", "event"],
  ["onDrop", "event"],
  ["onError", "event"],
  ["onFocus", "event"],
  ["onGotPointerCapture", "event"],
  ["onInput", "event"],
  ["onInvalid", "event"],
  ["onKeyDown", "event"],
  ["onKeyPress", "event"],
  ["onKeyUp", "event"],
  ["onLoad", "event"],
  ["onLostPointerCapture", "event"],
  ["onMouseDown", "event"],
  ["onMouseEnter", "event"],
  ["onMouseLeave", "event"],
  ["onMouseMove", "event"],
  ["onMouseOut", "event"],
  ["onMouseOver", "event"],
  ["onMouseUp", "event"],
  ["onPaste", "event"],
  ["onPointerCancel", "event"],
  ["onPointerDown", "event"],
  ["onPointerEnter", "event"],
  ["onPointerLeave", "event"],
  ["onPointerMove", "event"],
  ["onPointerOut", "event"],
  ["onPointerOver", "event"],
  ["onPointerUp", "event"],
  ["onReset", "event"],
  ["onScroll", "event"],
  ["onScrollEnd", "event"],
  ["onSelect", "event"],
  ["onSubmit", "event"],
  ["onToggle", "event"],
  ["onTouchCancel", "event"],
  ["onTouchEnd", "event"],
  ["onTouchMove", "event"],
  ["onTouchStart", "event"],
  ["onTransitionCancel", "event"],
  ["onTransitionEnd", "event"],
  ["onTransitionRun", "event"],
  ["onTransitionStart", "event"],
  ["onWheel", "event"],
  ["popover", "string|bool"],
  ["popoverTarget", "string"],
  ["popoverTargetAction", "enum:toggle,show,hide"],
  ["ref", "any"],
  ["reversed", "bool"],
  ["role", "string"],
  ["slot", "string"],
  ["spellCheck", "bool"],
  ["start", "number"],
  ["style", "any"],
  ["tabIndex", "number"],
  ["title", "string"],
  ["translate", "enum:yes,no"],
  ["type", "string"]
]);
var _t32 = new Map([
  ["accessKey", "string"],
  ["ariaAtomic", "string|bool"],
  ["ariaBusy", "string|bool"],
  ["ariaChecked", "string|bool"],
  ["ariaColCount", "number"],
  ["ariaColIndex", "number"],
  ["ariaColSpan", "number"],
  ["ariaControls", "string"],
  ["ariaCurrent", "string|bool"],
  ["ariaDescribedBy", "string"],
  ["ariaDetails", "string"],
  ["ariaDisabled", "string|bool"],
  ["ariaErrorMessage", "string"],
  ["ariaExpanded", "string|bool"],
  ["ariaFlowTo", "string"],
  ["ariaHasPopup", "string|bool"],
  ["ariaHidden", "string|bool"],
  ["ariaInvalid", "string|bool"],
  ["ariaKeyShortcuts", "string"],
  ["ariaLabel", "string"],
  ["ariaLabelledBy", "string"],
  ["ariaLive", "enum:off,polite,assertive"],
  ["ariaModal", "string|bool"],
  ["ariaMultiSelectable", "string|bool"],
  ["ariaMultiline", "string|bool"],
  ["ariaOrientation", "enum:horizontal,vertical"],
  ["ariaPlaceholder", "string"],
  ["ariaPressed", "string|bool"],
  ["ariaReadOnly", "string|bool"],
  ["ariaRelevant", "string"],
  ["ariaRequired", "string|bool"],
  ["ariaRoleDescription", "string"],
  ["ariaRowCount", "number"],
  ["ariaRowIndex", "number"],
  ["ariaRowSpan", "number"],
  ["ariaSelected", "string|bool"],
  ["ariaSort", "enum:none,ascending,descending,other"],
  ["ariaValueMax", "number"],
  ["ariaValueMin", "number"],
  ["ariaValueNow", "number"],
  ["ariaValueText", "string"],
  ["autoCapitalize", "string"],
  ["autoCorrect", "string"],
  ["className", "string"],
  ["contentEditable", "string|bool"],
  ["dir", "enum:ltr,rtl,auto"],
  ["draggable", "bool"],
  ["hidden", "bool"],
  ["id", "string"],
  ["inputMode", "string"],
  ["key", "string|number"],
  ["lang", "string"],
  ["onAnimationEnd", "event"],
  ["onAnimationIteration", "event"],
  ["onAnimationStart", "event"],
  ["onAuxClick", "event"],
  ["onBlur", "event"],
  ["onCancel", "event"],
  ["onChange", "event"],
  ["onClick", "event"],
  ["onClose", "event"],
  ["onContextMenu", "event"],
  ["onCopy", "event"],
  ["onCut", "event"],
  ["onDoubleClick", "event"],
  ["onDrag", "event"],
  ["onDragEnd", "event"],
  ["onDragEnter", "event"],
  ["onDragLeave", "event"],
  ["onDragOver", "event"],
  ["onDragStart", "event"],
  ["onDrop", "event"],
  ["onError", "event"],
  ["onFocus", "event"],
  ["onGotPointerCapture", "event"],
  ["onInput", "event"],
  ["onInvalid", "event"],
  ["onKeyDown", "event"],
  ["onKeyPress", "event"],
  ["onKeyUp", "event"],
  ["onLoad", "event"],
  ["onLostPointerCapture", "event"],
  ["onMouseDown", "event"],
  ["onMouseEnter", "event"],
  ["onMouseLeave", "event"],
  ["onMouseMove", "event"],
  ["onMouseOut", "event"],
  ["onMouseOver", "event"],
  ["onMouseUp", "event"],
  ["onPaste", "event"],
  ["onPointerCancel", "event"],
  ["onPointerDown", "event"],
  ["onPointerEnter", "event"],
  ["onPointerLeave", "event"],
  ["onPointerMove", "event"],
  ["onPointerOut", "event"],
  ["onPointerOver", "event"],
  ["onPointerUp", "event"],
  ["onReset", "event"],
  ["onScroll", "event"],
  ["onScrollEnd", "event"],
  ["onSelect", "event"],
  ["onSubmit", "event"],
  ["onToggle", "event"],
  ["onTouchCancel", "event"],
  ["onTouchEnd", "event"],
  ["onTouchMove", "event"],
  ["onTouchStart", "event"],
  ["onTransitionCancel", "event"],
  ["onTransitionEnd", "event"],
  ["onTransitionRun", "event"],
  ["onTransitionStart", "event"],
  ["onWheel", "event"],
  ["popover", "string|bool"],
  ["popoverTarget", "string"],
  ["popoverTargetAction", "enum:toggle,show,hide"],
  ["ref", "any"],
  ["role", "string"],
  ["slot", "string"],
  ["spellCheck", "bool"],
  ["style", "any"],
  ["tabIndex", "number"],
  ["title", "string"],
  ["translate", "enum:yes,no"],
  ["value", "number"]
]);
var _t33 = new Map([
  ["accessKey", "string"],
  ["ariaAtomic", "string|bool"],
  ["ariaBusy", "string|bool"],
  ["ariaChecked", "string|bool"],
  ["ariaColCount", "number"],
  ["ariaColIndex", "number"],
  ["ariaColSpan", "number"],
  ["ariaControls", "string"],
  ["ariaCurrent", "string|bool"],
  ["ariaDescribedBy", "string"],
  ["ariaDetails", "string"],
  ["ariaDisabled", "string|bool"],
  ["ariaErrorMessage", "string"],
  ["ariaExpanded", "string|bool"],
  ["ariaFlowTo", "string"],
  ["ariaHasPopup", "string|bool"],
  ["ariaHidden", "string|bool"],
  ["ariaInvalid", "string|bool"],
  ["ariaKeyShortcuts", "string"],
  ["ariaLabel", "string"],
  ["ariaLabelledBy", "string"],
  ["ariaLive", "enum:off,polite,assertive"],
  ["ariaModal", "string|bool"],
  ["ariaMultiSelectable", "string|bool"],
  ["ariaMultiline", "string|bool"],
  ["ariaOrientation", "enum:horizontal,vertical"],
  ["ariaPlaceholder", "string"],
  ["ariaPressed", "string|bool"],
  ["ariaReadOnly", "string|bool"],
  ["ariaRelevant", "string"],
  ["ariaRequired", "string|bool"],
  ["ariaRoleDescription", "string"],
  ["ariaRowCount", "number"],
  ["ariaRowIndex", "number"],
  ["ariaRowSpan", "number"],
  ["ariaSelected", "string|bool"],
  ["ariaSort", "enum:none,ascending,descending,other"],
  ["ariaValueMax", "number"],
  ["ariaValueMin", "number"],
  ["ariaValueNow", "number"],
  ["ariaValueText", "string"],
  ["autoCapitalize", "string"],
  ["autoCorrect", "string"],
  ["charSet", "string"],
  ["className", "string"],
  ["content", "string"],
  ["contentEditable", "string|bool"],
  ["dir", "enum:ltr,rtl,auto"],
  ["draggable", "bool"],
  ["hidden", "bool"],
  ["httpEquiv", "string"],
  ["id", "string"],
  ["inputMode", "string"],
  ["key", "string|number"],
  ["lang", "string"],
  ["name", "string"],
  ["onAnimationEnd", "event"],
  ["onAnimationIteration", "event"],
  ["onAnimationStart", "event"],
  ["onAuxClick", "event"],
  ["onBlur", "event"],
  ["onCancel", "event"],
  ["onChange", "event"],
  ["onClick", "event"],
  ["onClose", "event"],
  ["onContextMenu", "event"],
  ["onCopy", "event"],
  ["onCut", "event"],
  ["onDoubleClick", "event"],
  ["onDrag", "event"],
  ["onDragEnd", "event"],
  ["onDragEnter", "event"],
  ["onDragLeave", "event"],
  ["onDragOver", "event"],
  ["onDragStart", "event"],
  ["onDrop", "event"],
  ["onError", "event"],
  ["onFocus", "event"],
  ["onGotPointerCapture", "event"],
  ["onInput", "event"],
  ["onInvalid", "event"],
  ["onKeyDown", "event"],
  ["onKeyPress", "event"],
  ["onKeyUp", "event"],
  ["onLoad", "event"],
  ["onLostPointerCapture", "event"],
  ["onMouseDown", "event"],
  ["onMouseEnter", "event"],
  ["onMouseLeave", "event"],
  ["onMouseMove", "event"],
  ["onMouseOut", "event"],
  ["onMouseOver", "event"],
  ["onMouseUp", "event"],
  ["onPaste", "event"],
  ["onPointerCancel", "event"],
  ["onPointerDown", "event"],
  ["onPointerEnter", "event"],
  ["onPointerLeave", "event"],
  ["onPointerMove", "event"],
  ["onPointerOut", "event"],
  ["onPointerOver", "event"],
  ["onPointerUp", "event"],
  ["onReset", "event"],
  ["onScroll", "event"],
  ["onScrollEnd", "event"],
  ["onSelect", "event"],
  ["onSubmit", "event"],
  ["onToggle", "event"],
  ["onTouchCancel", "event"],
  ["onTouchEnd", "event"],
  ["onTouchMove", "event"],
  ["onTouchStart", "event"],
  ["onTransitionCancel", "event"],
  ["onTransitionEnd", "event"],
  ["onTransitionRun", "event"],
  ["onTransitionStart", "event"],
  ["onWheel", "event"],
  ["popover", "string|bool"],
  ["popoverTarget", "string"],
  ["popoverTargetAction", "enum:toggle,show,hide"],
  ["property", "string"],
  ["ref", "any"],
  ["role", "string"],
  ["slot", "string"],
  ["spellCheck", "bool"],
  ["style", "any"],
  ["tabIndex", "number"],
  ["title", "string"],
  ["translate", "enum:yes,no"]
]);
var _t34 = new Map([
  ["accessKey", "string"],
  ["ariaAtomic", "string|bool"],
  ["ariaBusy", "string|bool"],
  ["ariaChecked", "string|bool"],
  ["ariaColCount", "number"],
  ["ariaColIndex", "number"],
  ["ariaColSpan", "number"],
  ["ariaControls", "string"],
  ["ariaCurrent", "string|bool"],
  ["ariaDescribedBy", "string"],
  ["ariaDetails", "string"],
  ["ariaDisabled", "string|bool"],
  ["ariaErrorMessage", "string"],
  ["ariaExpanded", "string|bool"],
  ["ariaFlowTo", "string"],
  ["ariaHasPopup", "string|bool"],
  ["ariaHidden", "string|bool"],
  ["ariaInvalid", "string|bool"],
  ["ariaKeyShortcuts", "string"],
  ["ariaLabel", "string"],
  ["ariaLabelledBy", "string"],
  ["ariaLive", "enum:off,polite,assertive"],
  ["ariaModal", "string|bool"],
  ["ariaMultiSelectable", "string|bool"],
  ["ariaMultiline", "string|bool"],
  ["ariaOrientation", "enum:horizontal,vertical"],
  ["ariaPlaceholder", "string"],
  ["ariaPressed", "string|bool"],
  ["ariaReadOnly", "string|bool"],
  ["ariaRelevant", "string"],
  ["ariaRequired", "string|bool"],
  ["ariaRoleDescription", "string"],
  ["ariaRowCount", "number"],
  ["ariaRowIndex", "number"],
  ["ariaRowSpan", "number"],
  ["ariaSelected", "string|bool"],
  ["ariaSort", "enum:none,ascending,descending,other"],
  ["ariaValueMax", "number"],
  ["ariaValueMin", "number"],
  ["ariaValueNow", "number"],
  ["ariaValueText", "string"],
  ["as", "string"],
  ["autoCapitalize", "string"],
  ["autoCorrect", "string"],
  ["className", "string"],
  ["contentEditable", "string|bool"],
  ["crossOrigin", "string"],
  ["dir", "enum:ltr,rtl,auto"],
  ["draggable", "bool"],
  ["hidden", "bool"],
  ["href", "string"],
  ["hrefLang", "string"],
  ["id", "string"],
  ["inputMode", "string"],
  ["integrity", "string"],
  ["key", "string|number"],
  ["lang", "string"],
  ["media", "string"],
  ["onAnimationEnd", "event"],
  ["onAnimationIteration", "event"],
  ["onAnimationStart", "event"],
  ["onAuxClick", "event"],
  ["onBlur", "event"],
  ["onCancel", "event"],
  ["onChange", "event"],
  ["onClick", "event"],
  ["onClose", "event"],
  ["onContextMenu", "event"],
  ["onCopy", "event"],
  ["onCut", "event"],
  ["onDoubleClick", "event"],
  ["onDrag", "event"],
  ["onDragEnd", "event"],
  ["onDragEnter", "event"],
  ["onDragLeave", "event"],
  ["onDragOver", "event"],
  ["onDragStart", "event"],
  ["onDrop", "event"],
  ["onError", "event"],
  ["onFocus", "event"],
  ["onGotPointerCapture", "event"],
  ["onInput", "event"],
  ["onInvalid", "event"],
  ["onKeyDown", "event"],
  ["onKeyPress", "event"],
  ["onKeyUp", "event"],
  ["onLoad", "event"],
  ["onLostPointerCapture", "event"],
  ["onMouseDown", "event"],
  ["onMouseEnter", "event"],
  ["onMouseLeave", "event"],
  ["onMouseMove", "event"],
  ["onMouseOut", "event"],
  ["onMouseOver", "event"],
  ["onMouseUp", "event"],
  ["onPaste", "event"],
  ["onPointerCancel", "event"],
  ["onPointerDown", "event"],
  ["onPointerEnter", "event"],
  ["onPointerLeave", "event"],
  ["onPointerMove", "event"],
  ["onPointerOut", "event"],
  ["onPointerOver", "event"],
  ["onPointerUp", "event"],
  ["onReset", "event"],
  ["onScroll", "event"],
  ["onScrollEnd", "event"],
  ["onSelect", "event"],
  ["onSubmit", "event"],
  ["onToggle", "event"],
  ["onTouchCancel", "event"],
  ["onTouchEnd", "event"],
  ["onTouchMove", "event"],
  ["onTouchStart", "event"],
  ["onTransitionCancel", "event"],
  ["onTransitionEnd", "event"],
  ["onTransitionRun", "event"],
  ["onTransitionStart", "event"],
  ["onWheel", "event"],
  ["popover", "string|bool"],
  ["popoverTarget", "string"],
  ["popoverTargetAction", "enum:toggle,show,hide"],
  ["ref", "any"],
  ["referrerPolicy", "string"],
  ["rel", "string"],
  ["role", "string"],
  ["sizes", "string"],
  ["slot", "string"],
  ["spellCheck", "bool"],
  ["style", "any"],
  ["tabIndex", "number"],
  ["title", "string"],
  ["translate", "enum:yes,no"],
  ["type", "string"]
]);
var _t35 = new Map([
  ["accessKey", "string"],
  ["ariaAtomic", "string|bool"],
  ["ariaBusy", "string|bool"],
  ["ariaChecked", "string|bool"],
  ["ariaColCount", "number"],
  ["ariaColIndex", "number"],
  ["ariaColSpan", "number"],
  ["ariaControls", "string"],
  ["ariaCurrent", "string|bool"],
  ["ariaDescribedBy", "string"],
  ["ariaDetails", "string"],
  ["ariaDisabled", "string|bool"],
  ["ariaErrorMessage", "string"],
  ["ariaExpanded", "string|bool"],
  ["ariaFlowTo", "string"],
  ["ariaHasPopup", "string|bool"],
  ["ariaHidden", "string|bool"],
  ["ariaInvalid", "string|bool"],
  ["ariaKeyShortcuts", "string"],
  ["ariaLabel", "string"],
  ["ariaLabelledBy", "string"],
  ["ariaLive", "enum:off,polite,assertive"],
  ["ariaModal", "string|bool"],
  ["ariaMultiSelectable", "string|bool"],
  ["ariaMultiline", "string|bool"],
  ["ariaOrientation", "enum:horizontal,vertical"],
  ["ariaPlaceholder", "string"],
  ["ariaPressed", "string|bool"],
  ["ariaReadOnly", "string|bool"],
  ["ariaRelevant", "string"],
  ["ariaRequired", "string|bool"],
  ["ariaRoleDescription", "string"],
  ["ariaRowCount", "number"],
  ["ariaRowIndex", "number"],
  ["ariaRowSpan", "number"],
  ["ariaSelected", "string|bool"],
  ["ariaSort", "enum:none,ascending,descending,other"],
  ["ariaValueMax", "number"],
  ["ariaValueMin", "number"],
  ["ariaValueNow", "number"],
  ["ariaValueText", "string"],
  ["async", "bool"],
  ["autoCapitalize", "string"],
  ["autoCorrect", "string"],
  ["className", "string"],
  ["contentEditable", "string|bool"],
  ["crossOrigin", "string"],
  ["defer", "bool"],
  ["dir", "enum:ltr,rtl,auto"],
  ["draggable", "bool"],
  ["hidden", "bool"],
  ["id", "string"],
  ["inputMode", "string"],
  ["integrity", "string"],
  ["key", "string|number"],
  ["lang", "string"],
  ["noModule", "bool"],
  ["onAnimationEnd", "event"],
  ["onAnimationIteration", "event"],
  ["onAnimationStart", "event"],
  ["onAuxClick", "event"],
  ["onBlur", "event"],
  ["onCancel", "event"],
  ["onChange", "event"],
  ["onClick", "event"],
  ["onClose", "event"],
  ["onContextMenu", "event"],
  ["onCopy", "event"],
  ["onCut", "event"],
  ["onDoubleClick", "event"],
  ["onDrag", "event"],
  ["onDragEnd", "event"],
  ["onDragEnter", "event"],
  ["onDragLeave", "event"],
  ["onDragOver", "event"],
  ["onDragStart", "event"],
  ["onDrop", "event"],
  ["onError", "event"],
  ["onFocus", "event"],
  ["onGotPointerCapture", "event"],
  ["onInput", "event"],
  ["onInvalid", "event"],
  ["onKeyDown", "event"],
  ["onKeyPress", "event"],
  ["onKeyUp", "event"],
  ["onLoad", "event"],
  ["onLostPointerCapture", "event"],
  ["onMouseDown", "event"],
  ["onMouseEnter", "event"],
  ["onMouseLeave", "event"],
  ["onMouseMove", "event"],
  ["onMouseOut", "event"],
  ["onMouseOver", "event"],
  ["onMouseUp", "event"],
  ["onPaste", "event"],
  ["onPointerCancel", "event"],
  ["onPointerDown", "event"],
  ["onPointerEnter", "event"],
  ["onPointerLeave", "event"],
  ["onPointerMove", "event"],
  ["onPointerOut", "event"],
  ["onPointerOver", "event"],
  ["onPointerUp", "event"],
  ["onReset", "event"],
  ["onScroll", "event"],
  ["onScrollEnd", "event"],
  ["onSelect", "event"],
  ["onSubmit", "event"],
  ["onToggle", "event"],
  ["onTouchCancel", "event"],
  ["onTouchEnd", "event"],
  ["onTouchMove", "event"],
  ["onTouchStart", "event"],
  ["onTransitionCancel", "event"],
  ["onTransitionEnd", "event"],
  ["onTransitionRun", "event"],
  ["onTransitionStart", "event"],
  ["onWheel", "event"],
  ["popover", "string|bool"],
  ["popoverTarget", "string"],
  ["popoverTargetAction", "enum:toggle,show,hide"],
  ["ref", "any"],
  ["referrerPolicy", "string"],
  ["role", "string"],
  ["slot", "string"],
  ["spellCheck", "bool"],
  ["src", "string"],
  ["style", "any"],
  ["tabIndex", "number"],
  ["title", "string"],
  ["translate", "enum:yes,no"],
  ["type", "string"]
]);
var _t36 = new Map([
  ["accessKey", "string"],
  ["ariaAtomic", "string|bool"],
  ["ariaBusy", "string|bool"],
  ["ariaChecked", "string|bool"],
  ["ariaColCount", "number"],
  ["ariaColIndex", "number"],
  ["ariaColSpan", "number"],
  ["ariaControls", "string"],
  ["ariaCurrent", "string|bool"],
  ["ariaDescribedBy", "string"],
  ["ariaDetails", "string"],
  ["ariaDisabled", "string|bool"],
  ["ariaErrorMessage", "string"],
  ["ariaExpanded", "string|bool"],
  ["ariaFlowTo", "string"],
  ["ariaHasPopup", "string|bool"],
  ["ariaHidden", "string|bool"],
  ["ariaInvalid", "string|bool"],
  ["ariaKeyShortcuts", "string"],
  ["ariaLabel", "string"],
  ["ariaLabelledBy", "string"],
  ["ariaLive", "enum:off,polite,assertive"],
  ["ariaModal", "string|bool"],
  ["ariaMultiSelectable", "string|bool"],
  ["ariaMultiline", "string|bool"],
  ["ariaOrientation", "enum:horizontal,vertical"],
  ["ariaPlaceholder", "string"],
  ["ariaPressed", "string|bool"],
  ["ariaReadOnly", "string|bool"],
  ["ariaRelevant", "string"],
  ["ariaRequired", "string|bool"],
  ["ariaRoleDescription", "string"],
  ["ariaRowCount", "number"],
  ["ariaRowIndex", "number"],
  ["ariaRowSpan", "number"],
  ["ariaSelected", "string|bool"],
  ["ariaSort", "enum:none,ascending,descending,other"],
  ["ariaValueMax", "number"],
  ["ariaValueMin", "number"],
  ["ariaValueNow", "number"],
  ["ariaValueText", "string"],
  ["autoCapitalize", "string"],
  ["autoCorrect", "string"],
  ["className", "string"],
  ["contentEditable", "string|bool"],
  ["dir", "enum:ltr,rtl,auto"],
  ["draggable", "bool"],
  ["hidden", "bool"],
  ["id", "string"],
  ["inputMode", "string"],
  ["key", "string|number"],
  ["lang", "string"],
  ["media", "string"],
  ["nonce", "string"],
  ["onAnimationEnd", "event"],
  ["onAnimationIteration", "event"],
  ["onAnimationStart", "event"],
  ["onAuxClick", "event"],
  ["onBlur", "event"],
  ["onCancel", "event"],
  ["onChange", "event"],
  ["onClick", "event"],
  ["onClose", "event"],
  ["onContextMenu", "event"],
  ["onCopy", "event"],
  ["onCut", "event"],
  ["onDoubleClick", "event"],
  ["onDrag", "event"],
  ["onDragEnd", "event"],
  ["onDragEnter", "event"],
  ["onDragLeave", "event"],
  ["onDragOver", "event"],
  ["onDragStart", "event"],
  ["onDrop", "event"],
  ["onError", "event"],
  ["onFocus", "event"],
  ["onGotPointerCapture", "event"],
  ["onInput", "event"],
  ["onInvalid", "event"],
  ["onKeyDown", "event"],
  ["onKeyPress", "event"],
  ["onKeyUp", "event"],
  ["onLoad", "event"],
  ["onLostPointerCapture", "event"],
  ["onMouseDown", "event"],
  ["onMouseEnter", "event"],
  ["onMouseLeave", "event"],
  ["onMouseMove", "event"],
  ["onMouseOut", "event"],
  ["onMouseOver", "event"],
  ["onMouseUp", "event"],
  ["onPaste", "event"],
  ["onPointerCancel", "event"],
  ["onPointerDown", "event"],
  ["onPointerEnter", "event"],
  ["onPointerLeave", "event"],
  ["onPointerMove", "event"],
  ["onPointerOut", "event"],
  ["onPointerOver", "event"],
  ["onPointerUp", "event"],
  ["onReset", "event"],
  ["onScroll", "event"],
  ["onScrollEnd", "event"],
  ["onSelect", "event"],
  ["onSubmit", "event"],
  ["onToggle", "event"],
  ["onTouchCancel", "event"],
  ["onTouchEnd", "event"],
  ["onTouchMove", "event"],
  ["onTouchStart", "event"],
  ["onTransitionCancel", "event"],
  ["onTransitionEnd", "event"],
  ["onTransitionRun", "event"],
  ["onTransitionStart", "event"],
  ["onWheel", "event"],
  ["popover", "string|bool"],
  ["popoverTarget", "string"],
  ["popoverTargetAction", "enum:toggle,show,hide"],
  ["ref", "any"],
  ["role", "string"],
  ["slot", "string"],
  ["spellCheck", "bool"],
  ["style", "any"],
  ["tabIndex", "number"],
  ["title", "string"],
  ["translate", "enum:yes,no"]
]);
var _t37 = new Map([
  ["accessKey", "string"],
  ["ariaAtomic", "string|bool"],
  ["ariaBusy", "string|bool"],
  ["ariaChecked", "string|bool"],
  ["ariaColCount", "number"],
  ["ariaColIndex", "number"],
  ["ariaColSpan", "number"],
  ["ariaControls", "string"],
  ["ariaCurrent", "string|bool"],
  ["ariaDescribedBy", "string"],
  ["ariaDetails", "string"],
  ["ariaDisabled", "string|bool"],
  ["ariaErrorMessage", "string"],
  ["ariaExpanded", "string|bool"],
  ["ariaFlowTo", "string"],
  ["ariaHasPopup", "string|bool"],
  ["ariaHidden", "string|bool"],
  ["ariaInvalid", "string|bool"],
  ["ariaKeyShortcuts", "string"],
  ["ariaLabel", "string"],
  ["ariaLabelledBy", "string"],
  ["ariaLive", "enum:off,polite,assertive"],
  ["ariaModal", "string|bool"],
  ["ariaMultiSelectable", "string|bool"],
  ["ariaMultiline", "string|bool"],
  ["ariaOrientation", "enum:horizontal,vertical"],
  ["ariaPlaceholder", "string"],
  ["ariaPressed", "string|bool"],
  ["ariaReadOnly", "string|bool"],
  ["ariaRelevant", "string"],
  ["ariaRequired", "string|bool"],
  ["ariaRoleDescription", "string"],
  ["ariaRowCount", "number"],
  ["ariaRowIndex", "number"],
  ["ariaRowSpan", "number"],
  ["ariaSelected", "string|bool"],
  ["ariaSort", "enum:none,ascending,descending,other"],
  ["ariaValueMax", "number"],
  ["ariaValueMin", "number"],
  ["ariaValueNow", "number"],
  ["ariaValueText", "string"],
  ["autoCapitalize", "string"],
  ["autoCorrect", "string"],
  ["className", "string"],
  ["contentEditable", "string|bool"],
  ["dir", "enum:ltr,rtl,auto"],
  ["draggable", "bool"],
  ["hidden", "bool"],
  ["id", "string"],
  ["inputMode", "string"],
  ["key", "string|number"],
  ["lang", "string"],
  ["max", "string|number"],
  ["onAnimationEnd", "event"],
  ["onAnimationIteration", "event"],
  ["onAnimationStart", "event"],
  ["onAuxClick", "event"],
  ["onBlur", "event"],
  ["onCancel", "event"],
  ["onChange", "event"],
  ["onClick", "event"],
  ["onClose", "event"],
  ["onContextMenu", "event"],
  ["onCopy", "event"],
  ["onCut", "event"],
  ["onDoubleClick", "event"],
  ["onDrag", "event"],
  ["onDragEnd", "event"],
  ["onDragEnter", "event"],
  ["onDragLeave", "event"],
  ["onDragOver", "event"],
  ["onDragStart", "event"],
  ["onDrop", "event"],
  ["onError", "event"],
  ["onFocus", "event"],
  ["onGotPointerCapture", "event"],
  ["onInput", "event"],
  ["onInvalid", "event"],
  ["onKeyDown", "event"],
  ["onKeyPress", "event"],
  ["onKeyUp", "event"],
  ["onLoad", "event"],
  ["onLostPointerCapture", "event"],
  ["onMouseDown", "event"],
  ["onMouseEnter", "event"],
  ["onMouseLeave", "event"],
  ["onMouseMove", "event"],
  ["onMouseOut", "event"],
  ["onMouseOver", "event"],
  ["onMouseUp", "event"],
  ["onPaste", "event"],
  ["onPointerCancel", "event"],
  ["onPointerDown", "event"],
  ["onPointerEnter", "event"],
  ["onPointerLeave", "event"],
  ["onPointerMove", "event"],
  ["onPointerOut", "event"],
  ["onPointerOver", "event"],
  ["onPointerUp", "event"],
  ["onReset", "event"],
  ["onScroll", "event"],
  ["onScrollEnd", "event"],
  ["onSelect", "event"],
  ["onSubmit", "event"],
  ["onToggle", "event"],
  ["onTouchCancel", "event"],
  ["onTouchEnd", "event"],
  ["onTouchMove", "event"],
  ["onTouchStart", "event"],
  ["onTransitionCancel", "event"],
  ["onTransitionEnd", "event"],
  ["onTransitionRun", "event"],
  ["onTransitionStart", "event"],
  ["onWheel", "event"],
  ["popover", "string|bool"],
  ["popoverTarget", "string"],
  ["popoverTargetAction", "enum:toggle,show,hide"],
  ["ref", "any"],
  ["role", "string"],
  ["slot", "string"],
  ["spellCheck", "bool"],
  ["style", "any"],
  ["tabIndex", "number"],
  ["title", "string"],
  ["translate", "enum:yes,no"],
  ["value", "string|number"]
]);
var _t38 = new Map([
  ["accessKey", "string"],
  ["ariaAtomic", "string|bool"],
  ["ariaBusy", "string|bool"],
  ["ariaChecked", "string|bool"],
  ["ariaColCount", "number"],
  ["ariaColIndex", "number"],
  ["ariaColSpan", "number"],
  ["ariaControls", "string"],
  ["ariaCurrent", "string|bool"],
  ["ariaDescribedBy", "string"],
  ["ariaDetails", "string"],
  ["ariaDisabled", "string|bool"],
  ["ariaErrorMessage", "string"],
  ["ariaExpanded", "string|bool"],
  ["ariaFlowTo", "string"],
  ["ariaHasPopup", "string|bool"],
  ["ariaHidden", "string|bool"],
  ["ariaInvalid", "string|bool"],
  ["ariaKeyShortcuts", "string"],
  ["ariaLabel", "string"],
  ["ariaLabelledBy", "string"],
  ["ariaLive", "enum:off,polite,assertive"],
  ["ariaModal", "string|bool"],
  ["ariaMultiSelectable", "string|bool"],
  ["ariaMultiline", "string|bool"],
  ["ariaOrientation", "enum:horizontal,vertical"],
  ["ariaPlaceholder", "string"],
  ["ariaPressed", "string|bool"],
  ["ariaReadOnly", "string|bool"],
  ["ariaRelevant", "string"],
  ["ariaRequired", "string|bool"],
  ["ariaRoleDescription", "string"],
  ["ariaRowCount", "number"],
  ["ariaRowIndex", "number"],
  ["ariaRowSpan", "number"],
  ["ariaSelected", "string|bool"],
  ["ariaSort", "enum:none,ascending,descending,other"],
  ["ariaValueMax", "number"],
  ["ariaValueMin", "number"],
  ["ariaValueNow", "number"],
  ["ariaValueText", "string"],
  ["autoCapitalize", "string"],
  ["autoCorrect", "string"],
  ["className", "string"],
  ["contentEditable", "string|bool"],
  ["dir", "enum:ltr,rtl,auto"],
  ["draggable", "bool"],
  ["form", "string"],
  ["hidden", "bool"],
  ["high", "string|number"],
  ["id", "string"],
  ["inputMode", "string"],
  ["key", "string|number"],
  ["lang", "string"],
  ["low", "string|number"],
  ["max", "string|number"],
  ["min", "string|number"],
  ["onAnimationEnd", "event"],
  ["onAnimationIteration", "event"],
  ["onAnimationStart", "event"],
  ["onAuxClick", "event"],
  ["onBlur", "event"],
  ["onCancel", "event"],
  ["onChange", "event"],
  ["onClick", "event"],
  ["onClose", "event"],
  ["onContextMenu", "event"],
  ["onCopy", "event"],
  ["onCut", "event"],
  ["onDoubleClick", "event"],
  ["onDrag", "event"],
  ["onDragEnd", "event"],
  ["onDragEnter", "event"],
  ["onDragLeave", "event"],
  ["onDragOver", "event"],
  ["onDragStart", "event"],
  ["onDrop", "event"],
  ["onError", "event"],
  ["onFocus", "event"],
  ["onGotPointerCapture", "event"],
  ["onInput", "event"],
  ["onInvalid", "event"],
  ["onKeyDown", "event"],
  ["onKeyPress", "event"],
  ["onKeyUp", "event"],
  ["onLoad", "event"],
  ["onLostPointerCapture", "event"],
  ["onMouseDown", "event"],
  ["onMouseEnter", "event"],
  ["onMouseLeave", "event"],
  ["onMouseMove", "event"],
  ["onMouseOut", "event"],
  ["onMouseOver", "event"],
  ["onMouseUp", "event"],
  ["onPaste", "event"],
  ["onPointerCancel", "event"],
  ["onPointerDown", "event"],
  ["onPointerEnter", "event"],
  ["onPointerLeave", "event"],
  ["onPointerMove", "event"],
  ["onPointerOut", "event"],
  ["onPointerOver", "event"],
  ["onPointerUp", "event"],
  ["onReset", "event"],
  ["onScroll", "event"],
  ["onScrollEnd", "event"],
  ["onSelect", "event"],
  ["onSubmit", "event"],
  ["onToggle", "event"],
  ["onTouchCancel", "event"],
  ["onTouchEnd", "event"],
  ["onTouchMove", "event"],
  ["onTouchStart", "event"],
  ["onTransitionCancel", "event"],
  ["onTransitionEnd", "event"],
  ["onTransitionRun", "event"],
  ["onTransitionStart", "event"],
  ["onWheel", "event"],
  ["optimum", "string|number"],
  ["popover", "string|bool"],
  ["popoverTarget", "string"],
  ["popoverTargetAction", "enum:toggle,show,hide"],
  ["ref", "any"],
  ["role", "string"],
  ["slot", "string"],
  ["spellCheck", "bool"],
  ["style", "any"],
  ["tabIndex", "number"],
  ["title", "string"],
  ["translate", "enum:yes,no"],
  ["value", "string|number"]
]);
var _t39 = new Map([
  ["accessKey", "string"],
  ["ariaAtomic", "string|bool"],
  ["ariaBusy", "string|bool"],
  ["ariaChecked", "string|bool"],
  ["ariaColCount", "number"],
  ["ariaColIndex", "number"],
  ["ariaColSpan", "number"],
  ["ariaControls", "string"],
  ["ariaCurrent", "string|bool"],
  ["ariaDescribedBy", "string"],
  ["ariaDetails", "string"],
  ["ariaDisabled", "string|bool"],
  ["ariaErrorMessage", "string"],
  ["ariaExpanded", "string|bool"],
  ["ariaFlowTo", "string"],
  ["ariaHasPopup", "string|bool"],
  ["ariaHidden", "string|bool"],
  ["ariaInvalid", "string|bool"],
  ["ariaKeyShortcuts", "string"],
  ["ariaLabel", "string"],
  ["ariaLabelledBy", "string"],
  ["ariaLive", "enum:off,polite,assertive"],
  ["ariaModal", "string|bool"],
  ["ariaMultiSelectable", "string|bool"],
  ["ariaMultiline", "string|bool"],
  ["ariaOrientation", "enum:horizontal,vertical"],
  ["ariaPlaceholder", "string"],
  ["ariaPressed", "string|bool"],
  ["ariaReadOnly", "string|bool"],
  ["ariaRelevant", "string"],
  ["ariaRequired", "string|bool"],
  ["ariaRoleDescription", "string"],
  ["ariaRowCount", "number"],
  ["ariaRowIndex", "number"],
  ["ariaRowSpan", "number"],
  ["ariaSelected", "string|bool"],
  ["ariaSort", "enum:none,ascending,descending,other"],
  ["ariaValueMax", "number"],
  ["ariaValueMin", "number"],
  ["ariaValueNow", "number"],
  ["ariaValueText", "string"],
  ["autoCapitalize", "string"],
  ["autoCorrect", "string"],
  ["className", "string"],
  ["contentEditable", "string|bool"],
  ["dateTime", "string"],
  ["dir", "enum:ltr,rtl,auto"],
  ["draggable", "bool"],
  ["hidden", "bool"],
  ["id", "string"],
  ["inputMode", "string"],
  ["key", "string|number"],
  ["lang", "string"],
  ["onAnimationEnd", "event"],
  ["onAnimationIteration", "event"],
  ["onAnimationStart", "event"],
  ["onAuxClick", "event"],
  ["onBlur", "event"],
  ["onCancel", "event"],
  ["onChange", "event"],
  ["onClick", "event"],
  ["onClose", "event"],
  ["onContextMenu", "event"],
  ["onCopy", "event"],
  ["onCut", "event"],
  ["onDoubleClick", "event"],
  ["onDrag", "event"],
  ["onDragEnd", "event"],
  ["onDragEnter", "event"],
  ["onDragLeave", "event"],
  ["onDragOver", "event"],
  ["onDragStart", "event"],
  ["onDrop", "event"],
  ["onError", "event"],
  ["onFocus", "event"],
  ["onGotPointerCapture", "event"],
  ["onInput", "event"],
  ["onInvalid", "event"],
  ["onKeyDown", "event"],
  ["onKeyPress", "event"],
  ["onKeyUp", "event"],
  ["onLoad", "event"],
  ["onLostPointerCapture", "event"],
  ["onMouseDown", "event"],
  ["onMouseEnter", "event"],
  ["onMouseLeave", "event"],
  ["onMouseMove", "event"],
  ["onMouseOut", "event"],
  ["onMouseOver", "event"],
  ["onMouseUp", "event"],
  ["onPaste", "event"],
  ["onPointerCancel", "event"],
  ["onPointerDown", "event"],
  ["onPointerEnter", "event"],
  ["onPointerLeave", "event"],
  ["onPointerMove", "event"],
  ["onPointerOut", "event"],
  ["onPointerOver", "event"],
  ["onPointerUp", "event"],
  ["onReset", "event"],
  ["onScroll", "event"],
  ["onScrollEnd", "event"],
  ["onSelect", "event"],
  ["onSubmit", "event"],
  ["onToggle", "event"],
  ["onTouchCancel", "event"],
  ["onTouchEnd", "event"],
  ["onTouchMove", "event"],
  ["onTouchStart", "event"],
  ["onTransitionCancel", "event"],
  ["onTransitionEnd", "event"],
  ["onTransitionRun", "event"],
  ["onTransitionStart", "event"],
  ["onWheel", "event"],
  ["popover", "string|bool"],
  ["popoverTarget", "string"],
  ["popoverTargetAction", "enum:toggle,show,hide"],
  ["ref", "any"],
  ["role", "string"],
  ["slot", "string"],
  ["spellCheck", "bool"],
  ["style", "any"],
  ["tabIndex", "number"],
  ["title", "string"],
  ["translate", "enum:yes,no"]
]);
var _t40 = new Map([
  ["accessKey", "string"],
  ["ariaAtomic", "string|bool"],
  ["ariaBusy", "string|bool"],
  ["ariaChecked", "string|bool"],
  ["ariaColCount", "number"],
  ["ariaColIndex", "number"],
  ["ariaColSpan", "number"],
  ["ariaControls", "string"],
  ["ariaCurrent", "string|bool"],
  ["ariaDescribedBy", "string"],
  ["ariaDetails", "string"],
  ["ariaDisabled", "string|bool"],
  ["ariaErrorMessage", "string"],
  ["ariaExpanded", "string|bool"],
  ["ariaFlowTo", "string"],
  ["ariaHasPopup", "string|bool"],
  ["ariaHidden", "string|bool"],
  ["ariaInvalid", "string|bool"],
  ["ariaKeyShortcuts", "string"],
  ["ariaLabel", "string"],
  ["ariaLabelledBy", "string"],
  ["ariaLive", "enum:off,polite,assertive"],
  ["ariaModal", "string|bool"],
  ["ariaMultiSelectable", "string|bool"],
  ["ariaMultiline", "string|bool"],
  ["ariaOrientation", "enum:horizontal,vertical"],
  ["ariaPlaceholder", "string"],
  ["ariaPressed", "string|bool"],
  ["ariaReadOnly", "string|bool"],
  ["ariaRelevant", "string"],
  ["ariaRequired", "string|bool"],
  ["ariaRoleDescription", "string"],
  ["ariaRowCount", "number"],
  ["ariaRowIndex", "number"],
  ["ariaRowSpan", "number"],
  ["ariaSelected", "string|bool"],
  ["ariaSort", "enum:none,ascending,descending,other"],
  ["ariaValueMax", "number"],
  ["ariaValueMin", "number"],
  ["ariaValueNow", "number"],
  ["ariaValueText", "string"],
  ["autoCapitalize", "string"],
  ["autoCorrect", "string"],
  ["cite", "string"],
  ["className", "string"],
  ["contentEditable", "string|bool"],
  ["dir", "enum:ltr,rtl,auto"],
  ["draggable", "bool"],
  ["hidden", "bool"],
  ["id", "string"],
  ["inputMode", "string"],
  ["key", "string|number"],
  ["lang", "string"],
  ["onAnimationEnd", "event"],
  ["onAnimationIteration", "event"],
  ["onAnimationStart", "event"],
  ["onAuxClick", "event"],
  ["onBlur", "event"],
  ["onCancel", "event"],
  ["onChange", "event"],
  ["onClick", "event"],
  ["onClose", "event"],
  ["onContextMenu", "event"],
  ["onCopy", "event"],
  ["onCut", "event"],
  ["onDoubleClick", "event"],
  ["onDrag", "event"],
  ["onDragEnd", "event"],
  ["onDragEnter", "event"],
  ["onDragLeave", "event"],
  ["onDragOver", "event"],
  ["onDragStart", "event"],
  ["onDrop", "event"],
  ["onError", "event"],
  ["onFocus", "event"],
  ["onGotPointerCapture", "event"],
  ["onInput", "event"],
  ["onInvalid", "event"],
  ["onKeyDown", "event"],
  ["onKeyPress", "event"],
  ["onKeyUp", "event"],
  ["onLoad", "event"],
  ["onLostPointerCapture", "event"],
  ["onMouseDown", "event"],
  ["onMouseEnter", "event"],
  ["onMouseLeave", "event"],
  ["onMouseMove", "event"],
  ["onMouseOut", "event"],
  ["onMouseOver", "event"],
  ["onMouseUp", "event"],
  ["onPaste", "event"],
  ["onPointerCancel", "event"],
  ["onPointerDown", "event"],
  ["onPointerEnter", "event"],
  ["onPointerLeave", "event"],
  ["onPointerMove", "event"],
  ["onPointerOut", "event"],
  ["onPointerOver", "event"],
  ["onPointerUp", "event"],
  ["onReset", "event"],
  ["onScroll", "event"],
  ["onScrollEnd", "event"],
  ["onSelect", "event"],
  ["onSubmit", "event"],
  ["onToggle", "event"],
  ["onTouchCancel", "event"],
  ["onTouchEnd", "event"],
  ["onTouchMove", "event"],
  ["onTouchStart", "event"],
  ["onTransitionCancel", "event"],
  ["onTransitionEnd", "event"],
  ["onTransitionRun", "event"],
  ["onTransitionStart", "event"],
  ["onWheel", "event"],
  ["popover", "string|bool"],
  ["popoverTarget", "string"],
  ["popoverTargetAction", "enum:toggle,show,hide"],
  ["ref", "any"],
  ["role", "string"],
  ["slot", "string"],
  ["spellCheck", "bool"],
  ["style", "any"],
  ["tabIndex", "number"],
  ["title", "string"],
  ["translate", "enum:yes,no"]
]);
var _t41 = new Map([
  ["accessKey", "string"],
  ["ariaAtomic", "string|bool"],
  ["ariaBusy", "string|bool"],
  ["ariaChecked", "string|bool"],
  ["ariaColCount", "number"],
  ["ariaColIndex", "number"],
  ["ariaColSpan", "number"],
  ["ariaControls", "string"],
  ["ariaCurrent", "string|bool"],
  ["ariaDescribedBy", "string"],
  ["ariaDetails", "string"],
  ["ariaDisabled", "string|bool"],
  ["ariaErrorMessage", "string"],
  ["ariaExpanded", "string|bool"],
  ["ariaFlowTo", "string"],
  ["ariaHasPopup", "string|bool"],
  ["ariaHidden", "string|bool"],
  ["ariaInvalid", "string|bool"],
  ["ariaKeyShortcuts", "string"],
  ["ariaLabel", "string"],
  ["ariaLabelledBy", "string"],
  ["ariaLive", "enum:off,polite,assertive"],
  ["ariaModal", "string|bool"],
  ["ariaMultiSelectable", "string|bool"],
  ["ariaMultiline", "string|bool"],
  ["ariaOrientation", "enum:horizontal,vertical"],
  ["ariaPlaceholder", "string"],
  ["ariaPressed", "string|bool"],
  ["ariaReadOnly", "string|bool"],
  ["ariaRelevant", "string"],
  ["ariaRequired", "string|bool"],
  ["ariaRoleDescription", "string"],
  ["ariaRowCount", "number"],
  ["ariaRowIndex", "number"],
  ["ariaRowSpan", "number"],
  ["ariaSelected", "string|bool"],
  ["ariaSort", "enum:none,ascending,descending,other"],
  ["ariaValueMax", "number"],
  ["ariaValueMin", "number"],
  ["ariaValueNow", "number"],
  ["ariaValueText", "string"],
  ["autoCapitalize", "string"],
  ["autoCorrect", "string"],
  ["cite", "string"],
  ["className", "string"],
  ["contentEditable", "string|bool"],
  ["dateTime", "string"],
  ["dir", "enum:ltr,rtl,auto"],
  ["draggable", "bool"],
  ["hidden", "bool"],
  ["id", "string"],
  ["inputMode", "string"],
  ["key", "string|number"],
  ["lang", "string"],
  ["onAnimationEnd", "event"],
  ["onAnimationIteration", "event"],
  ["onAnimationStart", "event"],
  ["onAuxClick", "event"],
  ["onBlur", "event"],
  ["onCancel", "event"],
  ["onChange", "event"],
  ["onClick", "event"],
  ["onClose", "event"],
  ["onContextMenu", "event"],
  ["onCopy", "event"],
  ["onCut", "event"],
  ["onDoubleClick", "event"],
  ["onDrag", "event"],
  ["onDragEnd", "event"],
  ["onDragEnter", "event"],
  ["onDragLeave", "event"],
  ["onDragOver", "event"],
  ["onDragStart", "event"],
  ["onDrop", "event"],
  ["onError", "event"],
  ["onFocus", "event"],
  ["onGotPointerCapture", "event"],
  ["onInput", "event"],
  ["onInvalid", "event"],
  ["onKeyDown", "event"],
  ["onKeyPress", "event"],
  ["onKeyUp", "event"],
  ["onLoad", "event"],
  ["onLostPointerCapture", "event"],
  ["onMouseDown", "event"],
  ["onMouseEnter", "event"],
  ["onMouseLeave", "event"],
  ["onMouseMove", "event"],
  ["onMouseOut", "event"],
  ["onMouseOver", "event"],
  ["onMouseUp", "event"],
  ["onPaste", "event"],
  ["onPointerCancel", "event"],
  ["onPointerDown", "event"],
  ["onPointerEnter", "event"],
  ["onPointerLeave", "event"],
  ["onPointerMove", "event"],
  ["onPointerOut", "event"],
  ["onPointerOver", "event"],
  ["onPointerUp", "event"],
  ["onReset", "event"],
  ["onScroll", "event"],
  ["onScrollEnd", "event"],
  ["onSelect", "event"],
  ["onSubmit", "event"],
  ["onToggle", "event"],
  ["onTouchCancel", "event"],
  ["onTouchEnd", "event"],
  ["onTouchMove", "event"],
  ["onTouchStart", "event"],
  ["onTransitionCancel", "event"],
  ["onTransitionEnd", "event"],
  ["onTransitionRun", "event"],
  ["onTransitionStart", "event"],
  ["onWheel", "event"],
  ["popover", "string|bool"],
  ["popoverTarget", "string"],
  ["popoverTargetAction", "enum:toggle,show,hide"],
  ["ref", "any"],
  ["role", "string"],
  ["slot", "string"],
  ["spellCheck", "bool"],
  ["style", "any"],
  ["tabIndex", "number"],
  ["title", "string"],
  ["translate", "enum:yes,no"]
]);
var _t42 = new Map([
  ["accessKey", "string"],
  ["ariaAtomic", "string|bool"],
  ["ariaBusy", "string|bool"],
  ["ariaChecked", "string|bool"],
  ["ariaColCount", "number"],
  ["ariaColIndex", "number"],
  ["ariaColSpan", "number"],
  ["ariaControls", "string"],
  ["ariaCurrent", "string|bool"],
  ["ariaDescribedBy", "string"],
  ["ariaDetails", "string"],
  ["ariaDisabled", "string|bool"],
  ["ariaErrorMessage", "string"],
  ["ariaExpanded", "string|bool"],
  ["ariaFlowTo", "string"],
  ["ariaHasPopup", "string|bool"],
  ["ariaHidden", "string|bool"],
  ["ariaInvalid", "string|bool"],
  ["ariaKeyShortcuts", "string"],
  ["ariaLabel", "string"],
  ["ariaLabelledBy", "string"],
  ["ariaLive", "enum:off,polite,assertive"],
  ["ariaModal", "string|bool"],
  ["ariaMultiSelectable", "string|bool"],
  ["ariaMultiline", "string|bool"],
  ["ariaOrientation", "enum:horizontal,vertical"],
  ["ariaPlaceholder", "string"],
  ["ariaPressed", "string|bool"],
  ["ariaReadOnly", "string|bool"],
  ["ariaRelevant", "string"],
  ["ariaRequired", "string|bool"],
  ["ariaRoleDescription", "string"],
  ["ariaRowCount", "number"],
  ["ariaRowIndex", "number"],
  ["ariaRowSpan", "number"],
  ["ariaSelected", "string|bool"],
  ["ariaSort", "enum:none,ascending,descending,other"],
  ["ariaValueMax", "number"],
  ["ariaValueMin", "number"],
  ["ariaValueNow", "number"],
  ["ariaValueText", "string"],
  ["autoCapitalize", "string"],
  ["autoCorrect", "string"],
  ["className", "string"],
  ["clipPath", "string"],
  ["contentEditable", "string|bool"],
  ["cx", "string|number"],
  ["cy", "string|number"],
  ["d", "string"],
  ["dir", "enum:ltr,rtl,auto"],
  ["dominantBaseline", "string"],
  ["draggable", "bool"],
  ["fill", "string"],
  ["fillOpacity", "string|number"],
  ["fillRule", "enum:nonzero,evenodd,inherit"],
  ["fontFamily", "string"],
  ["fontSize", "string|number"],
  ["fontWeight", "string|number"],
  ["gradientTransform", "string"],
  ["gradientUnits", "enum:userSpaceOnUse,objectBoundingBox"],
  ["height", "string|number"],
  ["hidden", "bool"],
  ["href", "string"],
  ["id", "string"],
  ["inputMode", "string"],
  ["key", "string|number"],
  ["lang", "string"],
  ["markerHeight", "string|number"],
  ["markerWidth", "string|number"],
  ["mask", "string"],
  ["offset", "string|number"],
  ["onAnimationEnd", "event"],
  ["onAnimationIteration", "event"],
  ["onAnimationStart", "event"],
  ["onAuxClick", "event"],
  ["onBlur", "event"],
  ["onCancel", "event"],
  ["onChange", "event"],
  ["onClick", "event"],
  ["onClose", "event"],
  ["onContextMenu", "event"],
  ["onCopy", "event"],
  ["onCut", "event"],
  ["onDoubleClick", "event"],
  ["onDrag", "event"],
  ["onDragEnd", "event"],
  ["onDragEnter", "event"],
  ["onDragLeave", "event"],
  ["onDragOver", "event"],
  ["onDragStart", "event"],
  ["onDrop", "event"],
  ["onError", "event"],
  ["onFocus", "event"],
  ["onGotPointerCapture", "event"],
  ["onInput", "event"],
  ["onInvalid", "event"],
  ["onKeyDown", "event"],
  ["onKeyPress", "event"],
  ["onKeyUp", "event"],
  ["onLoad", "event"],
  ["onLostPointerCapture", "event"],
  ["onMouseDown", "event"],
  ["onMouseEnter", "event"],
  ["onMouseLeave", "event"],
  ["onMouseMove", "event"],
  ["onMouseOut", "event"],
  ["onMouseOver", "event"],
  ["onMouseUp", "event"],
  ["onPaste", "event"],
  ["onPointerCancel", "event"],
  ["onPointerDown", "event"],
  ["onPointerEnter", "event"],
  ["onPointerLeave", "event"],
  ["onPointerMove", "event"],
  ["onPointerOut", "event"],
  ["onPointerOver", "event"],
  ["onPointerUp", "event"],
  ["onReset", "event"],
  ["onScroll", "event"],
  ["onScrollEnd", "event"],
  ["onSelect", "event"],
  ["onSubmit", "event"],
  ["onToggle", "event"],
  ["onTouchCancel", "event"],
  ["onTouchEnd", "event"],
  ["onTouchMove", "event"],
  ["onTouchStart", "event"],
  ["onTransitionCancel", "event"],
  ["onTransitionEnd", "event"],
  ["onTransitionRun", "event"],
  ["onTransitionStart", "event"],
  ["onWheel", "event"],
  ["opacity", "string|number"],
  ["orient", "string"],
  ["patternContentUnits", "enum:userSpaceOnUse,objectBoundingBox"],
  ["patternUnits", "enum:userSpaceOnUse,objectBoundingBox"],
  ["points", "string"],
  ["popover", "string|bool"],
  ["popoverTarget", "string"],
  ["popoverTargetAction", "enum:toggle,show,hide"],
  ["preserveAspectRatio", "string"],
  ["r", "string|number"],
  ["ref", "any"],
  ["refX", "string|number"],
  ["refY", "string|number"],
  ["role", "string"],
  ["rx", "string|number"],
  ["ry", "string|number"],
  ["slot", "string"],
  ["spellCheck", "bool"],
  ["spreadMethod", "enum:pad,reflect,repeat"],
  ["stopColor", "string"],
  ["stopOpacity", "string|number"],
  ["stroke", "string"],
  ["strokeDasharray", "string|number"],
  ["strokeDashoffset", "string|number"],
  ["strokeLinecap", "enum:butt,round,square,inherit"],
  ["strokeLinejoin", "enum:miter,round,bevel,inherit"],
  ["strokeOpacity", "string|number"],
  ["strokeWidth", "string|number"],
  ["style", "any"],
  ["tabIndex", "number"],
  ["textAnchor", "enum:start,middle,end,inherit"],
  ["title", "string"],
  ["transform", "string"],
  ["translate", "enum:yes,no"],
  ["viewBox", "string"],
  ["width", "string|number"],
  ["x", "string|number"],
  ["x1", "string|number"],
  ["x2", "string|number"],
  ["xlinkHref", "string"],
  ["xmlns", "string"],
  ["y", "string|number"],
  ["y1", "string|number"],
  ["y2", "string|number"]
]);
var intrinsicElements = new Map([
  ["a", _t12],
  ["abbr", _t0],
  ["address", _t0],
  ["area", _t5],
  ["article", _t0],
  ["aside", _t0],
  ["audio", _t22],
  ["b", _t0],
  ["base", _t2],
  ["bdi", _t0],
  ["bdo", _t0],
  ["blockquote", _t40],
  ["body", _t0],
  ["br", _t0],
  ["button", _t10],
  ["canvas", _t20],
  ["caption", _t0],
  ["circle", _t42],
  ["cite", _t0],
  ["clipPath", _t42],
  ["code", _t0],
  ["col", _t30],
  ["colgroup", _t30],
  ["data", _t3],
  ["datalist", _t0],
  ["dd", _t0],
  ["defs", _t42],
  ["del", _t41],
  ["details", _t21],
  ["dfn", _t0],
  ["dialog", _t21],
  ["div", _t0],
  ["dl", _t0],
  ["dt", _t0],
  ["em", _t0],
  ["embed", _t6],
  ["fieldset", _t9],
  ["figcaption", _t0],
  ["figure", _t0],
  ["footer", _t0],
  ["foreignObject", _t42],
  ["form", _t14],
  ["g", _t42],
  ["h1", _t0],
  ["h2", _t0],
  ["h3", _t0],
  ["h4", _t0],
  ["h5", _t0],
  ["h6", _t0],
  ["head", _t0],
  ["header", _t0],
  ["hgroup", _t0],
  ["hr", _t0],
  ["html", _t1],
  ["i", _t0],
  ["iframe", _t26],
  ["image", _t42],
  ["img", _t13],
  ["input", _t11],
  ["ins", _t41],
  ["kbd", _t0],
  ["label", _t19],
  ["legend", _t0],
  ["li", _t32],
  ["line", _t42],
  ["linearGradient", _t42],
  ["link", _t34],
  ["main", _t0],
  ["map", _t4],
  ["mark", _t0],
  ["marker", _t42],
  ["mask", _t42],
  ["menu", _t0],
  ["meta", _t33],
  ["meter", _t38],
  ["nav", _t0],
  ["noscript", _t0],
  ["object", _t7],
  ["ol", _t31],
  ["optgroup", _t18],
  ["option", _t17],
  ["output", _t8],
  ["p", _t0],
  ["path", _t42],
  ["pattern", _t42],
  ["picture", _t0],
  ["polygon", _t42],
  ["polyline", _t42],
  ["pre", _t0],
  ["progress", _t37],
  ["q", _t40],
  ["radialGradient", _t42],
  ["rect", _t42],
  ["rp", _t0],
  ["rt", _t0],
  ["ruby", _t0],
  ["s", _t0],
  ["samp", _t0],
  ["script", _t35],
  ["search", _t0],
  ["section", _t0],
  ["select", _t16],
  ["slot", _t4],
  ["small", _t0],
  ["source", _t24],
  ["span", _t0],
  ["stop", _t42],
  ["strong", _t0],
  ["style", _t36],
  ["sub", _t0],
  ["summary", _t0],
  ["sup", _t0],
  ["svg", _t42],
  ["symbol", _t42],
  ["table", _t27],
  ["tbody", _t0],
  ["td", _t29],
  ["template", _t0],
  ["text", _t42],
  ["textarea", _t15],
  ["tfoot", _t0],
  ["th", _t28],
  ["thead", _t0],
  ["time", _t39],
  ["title", _t0],
  ["tr", _t0],
  ["track", _t25],
  ["tspan", _t42],
  ["u", _t0],
  ["ul", _t0],
  ["use", _t42],
  ["var", _t0],
  ["video", _t23],
  ["wbr", _t0]
]);
var jsxMismatchHints = new Map([
  ["autocomplete", "In JSX, use 'autoComplete' instead of 'autocomplete'."],
  ["autofocus", "In JSX, use 'autoFocus' instead of 'autofocus'."],
  ["class", "In JSX, use 'className' instead of 'class'."],
  ["contenteditable", "In JSX, use 'contentEditable' instead of 'contenteditable'."],
  ["for", "In JSX, use 'htmlFor' instead of 'for'."],
  ["maxlength", "In JSX, use 'maxLength' instead of 'maxlength'."],
  ["minlength", "In JSX, use 'minLength' instead of 'minlength'."],
  ["onblur", "In JSX, event handlers are camelCase: use 'onBlur' instead of 'onblur'."],
  ["onchange", "In JSX, event handlers are camelCase: use 'onChange' instead of 'onchange'."],
  ["onclick", "In JSX, event handlers are camelCase: use 'onClick' instead of 'onclick'."],
  ["onfocus", "In JSX, event handlers are camelCase: use 'onFocus' instead of 'onfocus'."],
  ["oninput", "In JSX, event handlers are camelCase: use 'onInput' instead of 'oninput'."],
  ["onkeydown", "In JSX, event handlers are camelCase: use 'onKeyDown' instead of 'onkeydown'."],
  ["onkeyup", "In JSX, event handlers are camelCase: use 'onKeyUp' instead of 'onkeyup'."],
  ["onsubmit", "In JSX, event handlers are camelCase: use 'onSubmit' instead of 'onsubmit'."],
  ["readonly", "In JSX, use 'readOnly' instead of 'readonly'."],
  ["spellcheck", "In JSX, use 'spellCheck' instead of 'spellcheck'."],
  ["strokelinecap", "In JSX, use 'strokeLinecap' instead of 'strokelinecap'."],
  ["strokelinejoin", "In JSX, use 'strokeLinejoin' instead of 'strokelinejoin'."],
  ["strokewidth", "In JSX, use 'strokeWidth' instead of 'strokewidth'."],
  ["tabindex", "In JSX, use 'tabIndex' instead of 'tabindex'."],
  ["viewbox", "In JSX, use 'viewBox' instead of 'viewbox'."]
]);

var jxTokName = (t) => {
  const $match = t;
  switch ($match._tag) {
    case "TEq": {
      return "eq";
    }
    case "TLbrace": {
      return "lbrace";
    }
    case "TRbrace": {
      return "rbrace";
    }
    case "TSpread": {
      return "spread";
    }
    case "TSlash": {
      return "slash";
    }
    case "TLt": {
      return "lt";
    }
    case "TGt": {
      return "gt";
    }
    case "TId": {
      return "id";
    }
    case "TStr": {
      return "str";
    }
    case "TNum": {
      return "num";
    }
    case "TBool": {
      return "bool";
    }
    case "TEof": {
      return "eof";
    }
    default: {
      return "tok";
    }
  }
};
var jxEofTok = { tok: TEof, start: 0, end: 0, doc: None6 };
var jxTokAt = (toks, i) => _Option_unwrapOr3(jxEofTok, _Array_get5(i, toks));
var jxSpanOf = (lt) => ({ start: lt.start, end: lt.end });
var jxToEnd = _curry7(3, (start, toks, pos) => ({ start: start.start, end: jxTokAt(toks, pos - 1).end }));
var jxErrAt = _curry7(2, (message, lt) => Err3({ message, start: lt.start, end: lt.end }));
var jxExpectTok = (t, toks, pos) => {
  const lt = jxTokAt(toks, pos);
  return eq4(lt.tok, t) ? Ok3(pos + 1) : jxErrAt(`expected ${jxTokName(t)}, got ${jxTokName(lt.tok)}`, lt);
};
var jxExpectId = (toks, pos) => {
  const lt = jxTokAt(toks, pos);
  const $match = lt.tok;
  switch ($match._tag) {
    case "TId": {
      const { value: name } = $match;
      return Ok3(_tuple3({ name, span: jxSpanOf(lt) }, pos + 1));
    }
    default: {
      const t = $match;
      return jxErrAt(`expected id, got ${jxTokName(t)}`, lt);
    }
  }
};
var jxKeywordText = (t) => {
  const $match = t;
  switch ($match._tag) {
    case "TLet": {
      return Some6("let");
    }
    case "TType": {
      return Some6("type");
    }
    case "TExtern": {
      return Some6("extern");
    }
    case "TSwitch": {
      return Some6("switch");
    }
    case "TLoop": {
      return Some6("loop");
    }
    case "TRecur": {
      return Some6("recur");
    }
    case "TDo": {
      return Some6("do");
    }
    case "TImport": {
      return Some6("import");
    }
    case "TExport": {
      return Some6("export");
    }
    default: {
      return None6;
    }
  }
};
var jxExpectLabel = (toks, pos) => {
  const lt = jxTokAt(toks, pos);
  return _Option_match6(jxKeywordText(lt.tok), () => jxExpectId(toks, pos), (name) => Ok3(_tuple3({ name, span: jxSpanOf(lt) }, pos + 1)));
};
var jxAttrNameFrom = (toks, pos, acc) => {
  const minusTok = jxTokAt(toks, pos);
  const partTok = jxTokAt(toks, pos + 1);
  return minusTok.tok._tag === "TMinus" && minusTok.start === acc.span.end && partTok.start === minusTok.end ? ((_v) => _v._tag === "Ok" ? (({ value: [part, p1] }) => jxAttrNameFrom(toks, p1, { name: `${acc.name}-${part.name}`, span: { start: acc.span.start, end: part.span.end } }))(_v) : _v._tag === "Err" ? _tuple3(acc, pos) : (() => {
    throw new Error("non-exhaustive match");
  })())(jxExpectLabel(toks, pos + 1)) : _tuple3(acc, pos);
};
var jxExpectAttrName = (toks, pos) => _Result_map2(([head, p1]) => jxAttrNameFrom(toks, p1, head), jxExpectLabel(toks, pos));
var jxIsUpper = (s) => _Option_exists2((n) => n >= 65 && n <= 90, _Str_codeAt2(0, s));
var jxExprSpan = (e) => {
  const $match = e;
  switch ($match._tag) {
    case "ENum": {
      const { span: sp } = $match;
      return sp;
    }
    case "EUnit": {
      const { span: sp } = $match;
      return sp;
    }
    case "EBool": {
      const { span: sp } = $match;
      return sp;
    }
    case "EStr": {
      const { span: sp } = $match;
      return sp;
    }
    case "ERef": {
      const { span: sp } = $match;
      return sp;
    }
    case "ECall": {
      const { span: sp } = $match;
      return sp;
    }
    case "ELambda": {
      const { span: sp } = $match;
      return sp;
    }
    case "ELetIn": {
      const { span: sp } = $match;
      return sp;
    }
    case "ELetBind": {
      const { span: sp } = $match;
      return sp;
    }
    case "EPipe": {
      const { span: sp } = $match;
      return sp;
    }
    case "EDo": {
      const { span: sp } = $match;
      return sp;
    }
    case "ETernary": {
      const { span: sp } = $match;
      return sp;
    }
    case "EMatch": {
      const { span: sp } = $match;
      return sp;
    }
    case "ELoop": {
      const { span: sp } = $match;
      return sp;
    }
    case "ERecur": {
      const { span: sp } = $match;
      return sp;
    }
    case "ERecord": {
      const { span: sp } = $match;
      return sp;
    }
    case "EField": {
      const { span: sp } = $match;
      return sp;
    }
    case "ETuple": {
      const { span: sp } = $match;
      return sp;
    }
    case "EArr": {
      const { span: sp } = $match;
      return sp;
    }
    case "EList": {
      const { span: sp } = $match;
      return sp;
    }
    case "ESet": {
      const { span: sp } = $match;
      return sp;
    }
    case "EMap": {
      const { span: sp } = $match;
      return sp;
    }
    case "EInterp": {
      const { span: sp } = $match;
      return sp;
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
var makeJsxCall = _curry7(7, (tagExpr, fields, spreadOpt, children, startTok, toks, endPos) => {
  const fullSpan = jxToEnd(jxSpanOf(startTok), toks, endPos);
  const pragmaRef = ERef("h", jxSpanOf(startTok));
  const propsRecord = ERecord(fields, spreadOpt, fullSpan);
  const childrenArr = EArr(children, fullSpan);
  return ECall(pragmaRef, [tagExpr, propsRecord, childrenArr], Some6("jsx"), fullSpan);
});
var parseJsxAttributes = (toks, pos, fieldsAcc, spreadAcc, parseExpr) => {
  const tk = jxTokAt(toks, pos).tok;
  const nxt = jxTokAt(toks, pos + 1).tok;
  return tk._tag === "TGt" || tk._tag === "TSlash" && nxt._tag === "TGt" ? Ok3(_tuple3(fieldsAcc, spreadAcc, pos)) : tk._tag === "TLbrace" ? _Result_flatMap2((p1) => _Result_flatMap2(([spExpr, p2]) => _Result_flatMap2((p3) => parseJsxAttributes(toks, p3, fieldsAcc, Some6(spExpr), parseExpr), jxExpectTok(TRbrace, toks, p2)), parseExpr(toks, p1)), jxExpectTok(TSpread, toks, pos + 1)) : _Result_flatMap2(([attrId, p1]) => (([valExpr, p2]) => {
    const field = { name: attrId.name, nameSpan: attrId.span, value: valExpr };
    return parseJsxAttributes(toks, p2, _Array_append6(field, fieldsAcc), spreadAcc, parseExpr);
  })(jxTokAt(toks, p1).tok._tag === "TEq" ? ((pEq) => ((_v) => _v._tag === "TStr" ? (({ value: v }) => _tuple3(EStr(v, jxSpanOf(jxTokAt(toks, pEq))), pEq + 1))(_v) : _v._tag === "TLbrace" ? ((_v) => _v._tag === "Ok" ? (({ value: [e, pR] }) => _tuple3(e, pR + 1))(_v) : _v._tag === "Err" ? _tuple3(EBool(true, attrId.span), pEq) : (() => {
    throw new Error("non-exhaustive match");
  })())(parseExpr(toks, pEq + 1)) : _tuple3(EBool(true, attrId.span), pEq))(jxTokAt(toks, pEq).tok))(p1 + 1) : _tuple3(EBool(true, attrId.span), p1)), jxExpectAttrName(toks, pos));
};
var parseJsxChildren = (expectedTag, toks, pos, acc, parseExpr) => {
  const lt = jxTokAt(toks, pos);
  const nxt = jxTokAt(toks, pos + 1);
  return lt.tok._tag === "TEof" ? jxErrAt(expectedTag === "" ? "unclosed JSX fragment" : "unclosed JSX tag", lt) : lt.tok._tag === "TLt" && nxt.tok._tag === "TSlash" ? expectedTag === "" ? _Result_flatMap2((p1) => Ok3(_tuple3(acc, p1)), jxExpectTok(TGt, toks, pos + 2)) : _Result_flatMap2(([closingId, p1]) => _Result_flatMap2((p2) => closingId.name === expectedTag ? Ok3(_tuple3(acc, p2)) : jxErrAt("mismatched JSX closing tag", lt), jxExpectTok(TGt, toks, p1)), jxExpectId(toks, pos + 2)) : lt.tok._tag === "TLt" ? _Result_flatMap2(([childJsx, p1]) => parseJsxChildren(expectedTag, toks, p1, _Array_append6(SEExpr(childJsx), acc), parseExpr), parseJsx(toks, pos, parseExpr)) : lt.tok._tag === "TLbrace" ? nxt.tok._tag === "TSpread" ? _Result_flatMap2(([spChild, p1]) => _Result_flatMap2((p2) => parseJsxChildren(expectedTag, toks, p2, _Array_append6(SESpread(spChild), acc), parseExpr), jxExpectTok(TRbrace, toks, p1)), parseExpr(toks, pos + 2)) : _Result_flatMap2(([childExpr, p1]) => _Result_flatMap2((p2) => parseJsxChildren(expectedTag, toks, p2, _Array_append6(SEExpr(childExpr), acc), parseExpr), jxExpectTok(TRbrace, toks, p1)), parseExpr(toks, pos + 1)) : ((_v) => _v._tag === "TStr" ? (({ value: v }) => parseJsxChildren(expectedTag, toks, pos + 1, _Array_append6(SEExpr(EStr(v, jxSpanOf(lt))), acc), parseExpr))(_v) : _v._tag === "TNum" ? (({ value: v, raw }) => parseJsxChildren(expectedTag, toks, pos + 1, _Array_append6(SEExpr(ENum(v, raw, jxSpanOf(lt))), acc), parseExpr))(_v) : _v._tag === "TBool" ? (({ value: v }) => parseJsxChildren(expectedTag, toks, pos + 1, _Array_append6(SEExpr(EBool(v, jxSpanOf(lt))), acc), parseExpr))(_v) : _v._tag === "TId" ? (({ value: v }) => parseJsxChildren(expectedTag, toks, pos + 1, _Array_append6(SEExpr(EStr(v, jxSpanOf(lt))), acc), parseExpr))(_v) : jxErrAt("unexpected token in JSX children", lt))(lt.tok);
};
var parseJsx = (toks, pos, parseExpr) => {
  const startTok = jxTokAt(toks, pos);
  const nxt = jxTokAt(toks, pos + 1);
  return nxt.tok._tag === "TGt" ? _Result_flatMap2(([children, p1]) => Ok3(_tuple3(makeJsxCall(EStr("Fragment", jxSpanOf(startTok)), [], None6, children, startTok, toks, p1), p1)), parseJsxChildren("", toks, pos + 2, [], parseExpr)) : _Result_flatMap2(([firstId, p1]) => ((tagRef) => ((tagNameStr) => _Result_flatMap2(([fields, spreadOpt, p2]) => {
    const isSelfClosing = jxTokAt(toks, p2).tok._tag === "TSlash";
    return _Result_flatMap2((p3) => isSelfClosing ? Ok3(_tuple3(makeJsxCall(tagRef, fields, spreadOpt, [], startTok, toks, p3), p3)) : _Result_flatMap2(([children, p4]) => Ok3(_tuple3(makeJsxCall(tagRef, fields, spreadOpt, children, startTok, toks, p4), p4)), parseJsxChildren(tagNameStr, toks, p3, [], parseExpr)), isSelfClosing ? jxExpectTok(TGt, toks, p2 + 1) : jxExpectTok(TGt, toks, p2));
  }, parseJsxAttributes(toks, p1, [], None6, parseExpr)))(firstId.name))(jxIsUpper(firstId.name) ? ERef(firstId.name, firstId.span) : EStr(firstId.name, firstId.span)), jxExpectId(toks, pos + 1));
};
var parseJsxAtom$ = (toks, pos, parseExpr) => jxTokAt(toks, pos).tok._tag === "TLt" ? _Result_map2((claim) => Some6(claim), parseJsx(toks, pos, parseExpr)) : Ok3(None6);
var parseJsxAtom = _curry7(3, parseJsxAtom$);
var seqElemExpr = (el) => {
  const $match = el;
  switch ($match._tag) {
    case "SEExpr": {
      const { expr: e } = $match;
      return e;
    }
    case "SESpread": {
      const { expr: e } = $match;
      return e;
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
var inferJsxArrElems = _curry7(3, (elements, st, inferExpr) => ((_v) => _v.length === 0 ? Ok3(st) : _v.length >= 1 ? (([el, ...rest]) => _Result_flatMap2(([, st1]) => inferJsxArrElems(rest, st1, inferExpr), inferExpr(seqElemExpr(el), st)))(_v) : (() => {
  throw new Error("non-exhaustive match");
})())(elements));
var inferJsxChildren = _curry7(3, (children, st, inferExpr) => ((_v) => _v.length === 0 ? Ok3(st) : _v.length >= 1 && _v[0]._tag === "EArr" ? (([{ elements }, ...rest]) => _Result_flatMap2((st1) => inferJsxChildren(rest, st1, inferExpr), inferJsxArrElems(elements, st, inferExpr)))(_v) : _v.length >= 1 ? (([child, ...rest]) => _Result_flatMap2(([, st1]) => inferJsxChildren(rest, st1, inferExpr), inferExpr(child, st)))(_v) : (() => {
  throw new Error("non-exhaustive match");
})())(children));
var rowField = (row, label) => {
  const $match = row;
  switch ($match._tag) {
    case "RowExtend": {
      const { label: l, fieldType, rest } = $match;
      return l === label ? Some6(fieldType) : rowField(rest, label);
    }
    case "RowEmpty": {
      return None6;
    }
    case "RowVar": {
      return None6;
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
var fieldNamed = _curry7(2, (label, fields) => ((_v) => _v.length === 0 ? false : _v.length >= 1 ? (([f, ...rest]) => eq4(f.name, label) || fieldNamed(label, rest))(_v) : (() => {
  throw new Error("non-exhaustive match");
})())(fields));
var recordHasAttr = (expr, label) => {
  const $match = expr;
  switch ($match._tag) {
    case "ERecord": {
      const { fields } = $match;
      return fieldNamed(label, fields);
    }
    default: {
      return false;
    }
  }
};
var jsxChildCount = (restArgs) => ((_v) => _v.length >= 1 && _v[0]._tag === "EArr" ? (([{ elements }]) => length4(elements))(_v) : 0)(restArgs);
var jsxPropsWithSynthesizedChildren = (propsT, propsExpr, expectedRow, restArgs) => _Option_match6(rowField(expectedRow, "children"), () => propsT, (expectedChildren) => {
  const $match = propsT;
  switch ($match._tag) {
    case "TyRecord": {
      const { row: prow } = $match;
      return recordHasAttr(propsExpr, "children") || jsxChildCount(restArgs) === 0 ? propsT : tRecord(rExtend("children", expectedChildren, prow));
    }
    default: {
      return propsT;
    }
  }
});
var attrKindType = (kind) => kind === "string" ? Some6(tPrim("string")) : kind === "number" ? Some6(tPrim("number")) : kind === "bool" ? Some6(tPrim("bool")) : kind === "string|number" ? Some6(tUnion([tPrim("string"), tPrim("number")])) : kind === "string|bool" ? Some6(tUnion([tPrim("string"), tPrim("bool")])) : _Str_startsWith2("enum:", kind) ? Some6(tUnion(map2(tLit, _Str_split3(",", _Str_slice3(5, _Str_length4(kind), kind))))) : None6;
var mismatchHint = (name) => ((_v) => _v === "class" ? Some6("In JSX, use 'className' instead of 'class'.") : _v === "for" ? Some6("In JSX, use 'htmlFor' instead of 'for'.") : _v === "tabindex" ? Some6("In JSX, use 'tabIndex' instead of 'tabindex'.") : _v === "autofocus" ? Some6("In JSX, use 'autoFocus' instead of 'autofocus'.") : _v === "autocomplete" ? Some6("In JSX, use 'autoComplete' instead of 'autocomplete'.") : _v === "readonly" ? Some6("In JSX, use 'readOnly' instead of 'readonly'.") : _v === "maxlength" ? Some6("In JSX, use 'maxLength' instead of 'maxlength'.") : _v === "minlength" ? Some6("In JSX, use 'minLength' instead of 'minlength'.") : _v === "spellcheck" ? Some6("In JSX, use 'spellCheck' instead of 'spellcheck'.") : _v === "contenteditable" ? Some6("In JSX, use 'contentEditable' instead of 'contenteditable'.") : _v === "viewbox" ? Some6("In JSX, use 'viewBox' instead of 'viewbox'.") : _v === "strokewidth" ? Some6("In JSX, use 'strokeWidth' instead of 'strokewidth'.") : _v === "strokelinecap" ? Some6("In JSX, use 'strokeLinecap' instead of 'strokelinecap'.") : _v === "strokelinejoin" ? Some6("In JSX, use 'strokeLinejoin' instead of 'strokelinejoin'.") : _v === "onclick" ? Some6("In JSX, event handlers are camelCase: use 'onClick' instead of 'onclick'.") : _v === "onchange" ? Some6("In JSX, event handlers are camelCase: use 'onChange' instead of 'onchange'.") : _v === "oninput" ? Some6("In JSX, event handlers are camelCase: use 'onInput' instead of 'oninput'.") : _v === "onkeydown" ? Some6("In JSX, event handlers are camelCase: use 'onKeyDown' instead of 'onkeydown'.") : _v === "onkeyup" ? Some6("In JSX, event handlers are camelCase: use 'onKeyUp' instead of 'onkeyup'.") : _v === "onsubmit" ? Some6("In JSX, event handlers are camelCase: use 'onSubmit' instead of 'onsubmit'.") : _v === "onfocus" ? Some6("In JSX, event handlers are camelCase: use 'onFocus' instead of 'onfocus'.") : _v === "onblur" ? Some6("In JSX, event handlers are camelCase: use 'onBlur' instead of 'onblur'.") : None6)(name);
var noJxSuggestions = [];
var jxTypeErr = _curry7(2, (message, sp) => Err3({ message, start: sp.start, end: sp.end, help: None6, suggestions: noJxSuggestions }));
var isHandlerName = (name) => _Str_startsWith2("on", name) && _Str_length4(name) > 2 && jxIsUpper(_Str_slice3(2, 3, name));
var isFnOrOpen = (t) => {
  const $match = t;
  switch ($match._tag) {
    case "TyFn": {
      return true;
    }
    case "TyVar": {
      return true;
    }
    case "TyCon": {
      const { name } = $match;
      return name === "any";
    }
    default: {
      return false;
    }
  }
};
var checkHandler = _curry7(5, (name, value, st, api, cont) => _Result_flatMap2(([valT, st1]) => isFnOrOpen(zonk(valT, st1)) ? cont(st1) : jxTypeErr(`Expected function for event handler '${name}'`, jxExprSpan(value)), api.inferExpr(value, st)));
var unknownProp = _curry7(4, (tag, name, value, schema) => {
  const hint = closestName(name, _Map_keys2(schema));
  const did = _Option_match6(hint, () => "", (s) => ` Did you mean '${s}'?`);
  return jxTypeErr(`Property '${name}' does not exist on '<${tag}>'.${did}`, jxExprSpan(value));
});
var noteProp = (f, t, st) => recordBinder(f.nameSpan, t, "property", f.name, None6, st);
var handlerType = TyFn(tPrim("Event"), tPrim("unit"));
var inferIntrinsicFields = _curry7(5, (tag, fields, st, api, schema) => ((_v) => _v.length === 0 ? Ok3(st) : _v.length >= 1 ? (([f, ...rest]) => ((cont) => _Option_match6(mismatchHint(f.name), () => _Str_startsWith2("data-", f.name) || _Str_startsWith2("aria-", f.name) ? _Result_flatMap2(([valT, st1]) => cont(noteProp(f, valT, st1)), api.inferExpr(f.value, st)) : _Option_match6(schema, () => _Result_flatMap2(([valT, st1]) => cont(noteProp(f, valT, st1)), api.inferExpr(f.value, st)), (m) => {
  const expected = _Option_match6(_Map_get2(f.name, m), () => isHandlerName(f.name) ? Some6("event") : None6, (k) => Some6(k));
  return _Option_match6(expected, () => unknownProp(tag, f.name, f.value, m), (kind) => kind === "event" ? checkHandler(f.name, f.value, st, api, (st1) => cont(noteProp(f, handlerType, st1))) : kind === "any" ? _Result_flatMap2(([, st1]) => cont(noteProp(f, tPrim("any"), st1)), api.inferExpr(f.value, st)) : _Option_match6(attrKindType(kind), () => _Result_flatMap2(([, st1]) => cont(st1), api.inferExpr(f.value, st)), (expectedT) => _Result_flatMap2(([valT, st1]) => _Result_flatMap2((st2) => cont(noteProp(f, expectedT, st2)), api.unify(valT, expectedT, st1, jxExprSpan(f.value))), api.inferExpr(f.value, st))));
}), (msg) => jxTypeErr(msg, jxExprSpan(f.value))))((st1) => inferIntrinsicFields(tag, rest, st1, api, schema)))(_v) : (() => {
  throw new Error("non-exhaustive match");
})())(fields));
var inferFragmentFields = _curry7(3, (fields, st, api) => ((_v) => _v.length === 0 ? Ok3(st) : _v.length >= 1 ? (([f, ...rest]) => f.name === "key" ? _Result_flatMap2(([, st1]) => inferFragmentFields(rest, st1, api), api.inferExpr(f.value, st)) : jxTypeErr(`JSX fragments only accept the 'key' prop, got '${f.name}'`, jxExprSpan(f.value)))(_v) : (() => {
  throw new Error("non-exhaustive match");
})())(fields));
var unknownTagErr = _curry7(2, (tagName, sp) => {
  const hint = closestName(tagName, _Map_keys2(intrinsicElements));
  const did = _Option_match6(hint, () => "", (s) => ` Did you mean '<${s}>'?`);
  return jxTypeErr(`Unknown JSX element '<${tagName}>'.${did}`, sp);
});
var inferStringTag = _curry7(5, (tagName, tagExpr, fields, st, api) => tagName === "Fragment" ? inferFragmentFields(fields, st, api) : _Option_match6(_Map_get2(tagName, intrinsicElements), () => _Str_contains("-", tagName) ? inferIntrinsicFields(tagName, fields, st, api, None6) : unknownTagErr(tagName, jxExprSpan(tagExpr)), (schema) => inferIntrinsicFields(tagName, fields, st, api, Some6(schema))));
var noteComponentProps = (propsExpr, expectedRow, st) => {
  const $match = propsExpr;
  switch ($match._tag) {
    case "ERecord": {
      const { fields } = $match;
      return reduce(_curry7(2, (acc, f) => _Option_match6(rowField(expectedRow, f.name), () => acc, (t) => noteProp(f, zonk(t, acc), acc))), st, fields);
    }
    default: {
      return st;
    }
  }
};
var inferJsxCall = _curry7(5, (tagExpr, propsExpr, restArgs, st, api) => _Result_flatMap2(([tagT, st1]) => _Result_flatMap2(([propsT, st2]) => _Result_flatMap2((st3) => {
  const zonkedTag = zonk(tagT, st3);
  const $match = zonkedTag;
  switch ($match._tag) {
    case "TyFn": {
      const { from, to } = $match;
      const $match$ = from;
      switch ($match$._tag) {
        case "TyRecord": {
          const { row: expectedRow } = $match$;
          const propsForCheck = jsxPropsWithSynthesizedChildren(propsT, propsExpr, expectedRow, restArgs);
          return _Result_map2((st4) => _tuple3(zonk(to, st4), noteComponentProps(propsExpr, expectedRow, st4)), api.unify(propsForCheck, from, st3, jxExprSpan(propsExpr)));
        }
        default: {
          return Ok3(_tuple3(tPrim("VNode"), st3));
        }
      }
    }
    default: {
      const $match$ = tagExpr;
      switch ($match$._tag) {
        case "EStr": {
          const { value: tagName } = $match$;
          const $match$$ = propsExpr;
          switch ($match$$._tag) {
            case "ERecord": {
              const { fields } = $match$$;
              return _Result_map2((st4) => _tuple3(tPrim("VNode"), st4), inferStringTag(tagName, tagExpr, fields, st3, api));
            }
            default: {
              return Ok3(_tuple3(tPrim("VNode"), st3));
            }
          }
        }
        default: {
          return Ok3(_tuple3(tPrim("VNode"), st3));
        }
      }
    }
  }
}, inferJsxChildren(restArgs, st2, api.inferExpr)), api.inferExpr(propsExpr, st1)), api.inferExpr(tagExpr, st)));
var inferJsxCallHook = _curry7(5, (_fn, args, origin, st, api) => _Option_match6(origin, () => Ok3(None6), (o) => o === "jsx" ? ((_v) => _v.length >= 2 ? (([tagExpr, propsExpr, ...rest]) => _Result_map2((r) => Some6(r), inferJsxCall(tagExpr, propsExpr, rest, st, api)))(_v) : Ok3(None6))(args) : Ok3(None6)));
var vnodeTs = (api) => {
  const printed = api.tsType(TyCon("VNode", []));
  return printed === "VNode" ? "any" : printed;
};
var returnsVNode = (t) => ((_v) => _v._tag === "TyFn" ? (({ to: toT }) => returnsVNode(toT))(_v) : _v._tag === "TyCon" && _v.name === "VNode" ? true : false)(t);
var isComponentType = (t) => {
  const $match = t;
  switch ($match._tag) {
    case "TyFn": {
      const { to: toT } = $match;
      return returnsVNode(toT);
    }
    default: {
      return false;
    }
  }
};
var jsxBodied = (body) => ((_v) => _v._tag === "ELambda" ? (({ body: inner }) => jsxBodied(inner))(_v) : _v._tag === "ECall" && _v.origin._tag === "Some" && _v.origin.value === "jsx" ? true : false)(body);
var isJsxComponentLambda = (value) => {
  const $match = value;
  switch ($match._tag) {
    case "ELambda": {
      const { body } = $match;
      return jsxBodied(body);
    }
    default: {
      return false;
    }
  }
};
var isHandlerLabel = (label) => {
  const third = _Option_exists2((n) => n >= 65 && n <= 90, _Str_codeAt2(2, label));
  return _Str_startsWith2("on", label) && third;
};
var componentPropFieldTs = _curry7(3, (label, t, api) => ((_v) => _v._tag === "TyVar" ? isHandlerLabel(label) ? "() => void" : "unknown" : _v._tag === "TyCon" && _v.name === "VNode" ? ((printed) => printed === "any" ? "unknown" : printed)(vnodeTs(api)) : api.tsType(t))(t));
var propFieldsFrom = _curry7(3, (row, api, acc) => {
  const $match = row;
  switch ($match._tag) {
    case "RowExtend": {
      const { label, fieldType, rest } = $match;
      return propFieldsFrom(rest, api, _Array_append6(`${label}: ${componentPropFieldTs(label, fieldType, api)}`, acc));
    }
    case "RowVar": {
      return _tuple3(acc, true);
    }
    default: {
      return _tuple3(acc, false);
    }
  }
});
var hasField = (fields, name) => _Option_isSome(_Array_find((f) => _Str_startsWith2(`${name}:`, f), fields));
var componentPropsTs = _curry7(2, (row, api) => (([fields0, open]) => {
  const fields1 = open && !hasField(fields0, "children") ? _Array_append6("children?: any", fields0) : fields0;
  const fields = open && !hasField(fields1, "className") ? _Array_append6("className?: string", fields1) : fields1;
  return length4(fields) === 0 ? "{}" : `{ ${_Str_join3("; ", fields)} }`;
})(propFieldsFrom(row, api, [])));
var componentPropsParamTs = _curry7(2, (t, api) => {
  const $match = t;
  switch ($match._tag) {
    case "TyRecord": {
      const { row } = $match;
      return _Option_match6(api.aliasOf(row), () => componentPropsTs(row, api), (name) => name);
    }
    case "TyVar": {
      return "Record<string, unknown>";
    }
    default: {
      return api.tsType(t);
    }
  }
});
var extraParamTs = _curry7(2, (t, api) => ((_v) => _v._tag === "TyVar" ? "unknown" : _v._tag === "TyCon" && _v.name === "VNode" ? vnodeTs(api) : api.tsType(t))(t));
var extraParamsFrom = _curry7(4, (t, api, i, acc) => {
  const $match = t;
  switch ($match._tag) {
    case "TyFn": {
      const { from: fromT, to: toT } = $match;
      return extraParamsFrom(toT, api, i + 1, _Array_append6(`_${show2(i)}: ${extraParamTs(fromT, api)}`, acc));
    }
    default: {
      return acc;
    }
  }
});
var componentSig = _curry7(2, (t, api) => {
  const $match = t;
  switch ($match._tag) {
    case "TyFn": {
      const { from: fromT, to: toT } = $match;
      const props = `props: ${componentPropsParamTs(fromT, api)}`;
      const extras = extraParamsFrom(toT, api, 1, []);
      return length4(extras) === 0 ? `(${props}) => ${vnodeTs(api)}` : `_Curry<[${_Str_join3(", ", _Array_concat3([props], extras))}], ${vnodeTs(api)}>`;
    }
    default: {
      return `(props: Record<string, unknown>) => ${vnodeTs(api)}`;
    }
  }
});
var componentBindingTs = _curry7(3, (value, t, api) => ((_v) => _v._tag === "TyCon" && _v.name === "VNode" && _v.args.length === 0 ? Some6(vnodeTs(api)) : isComponentType(t) || isJsxComponentLambda(value) ? Some6(componentSig(t, api)) : None6)(t));
var jsxShape = (e) => ((_v) => _v._tag === "ECall" && _v.fn._tag === "ERef" && _v.fn.name === "h" && _v.args.length === 3 && _v.args[1]._tag === "ERecord" && _v.args[2]._tag === "EArr" && _v.origin._tag === "Some" && _v.origin.value === "jsx" ? (({ args: [tag, { fields, spread }, { elements: children }] }) => Some6({ tag, fields, spread, children }))(_v) : None6)(e);
var isFragment = (tag) => ((_v) => _v._tag === "EStr" && _v.value === "Fragment" ? true : false)(tag);
var jsxTag = (tag, api) => {
  const $match = tag;
  switch ($match._tag) {
    case "EStr": {
      const { value } = $match;
      return value;
    }
    default: {
      return api.flat(api.memberD(tag));
    }
  }
};
var jsxHoleD = (open, e, api) => cat([txt(open), api.exprD(e), txt("}")]);
var jsxAttrD = (name, value, api) => ((_v) => _v._tag === "EBool" && _v.value === true ? (({ span: sp }) => api.sourceText(sp.start, sp.end) === name ? txt(name) : jsxHoleD(`${name}={`, value, api))(_v) : _v._tag === "EStr" ? (({ value: v }) => txt(`${name}=${api.strLit(v)}`))(_v) : jsxHoleD(`${name}={`, value, api))(value);
var jsxOpenD = (tag, attrs, selfClosing) => length4(attrs) === 0 ? txt(selfClosing ? `<${tag} />` : `<${tag}>`) : group(cat([txt(`<${tag}`), indent(cat(map2((attr) => cat([line, attr]), attrs))), selfClosing ? line : softline, txt(selfClosing ? "/>" : ">")]));
var jsxChildD = (child, api) => {
  const $match = child;
  switch ($match._tag) {
    case "SEExpr": {
      const { expr: e } = $match;
      return _Option_isSome(jsxShape(e)) ? api.exprD(e) : jsxHoleD("{", e, api);
    }
    case "SESpread": {
      const { expr: e } = $match;
      return jsxHoleD("{...", e, api);
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
var jsxAttrsD = (shape, api) => {
  const spreadD = _Option_match6(shape.spread, () => [], (sp) => [jsxHoleD("{...", sp, api)]);
  return _Array_concat3(spreadD, map2((f) => jsxAttrD(f.name, f.value, api), shape.fields));
};
var formatJsx$ = (e, api) => _Option_match6(jsxShape(e), () => None6, (shape) => {
  const fragment = isFragment(shape.tag);
  const tag = fragment ? "" : jsxTag(shape.tag, api);
  const attrs = jsxAttrsD(shape, api);
  return length4(shape.children) === 0 && !fragment ? Some6(jsxOpenD(tag, attrs, true)) : Some6(group(cat([fragment ? txt("<>") : jsxOpenD(tag, attrs, false), indent(cat(map2((child) => cat([softline, jsxChildD(child, api)]), shape.children))), softline, txt(fragment ? "</>" : `</${tag}>`)])));
});
var formatJsx = _curry7(2, formatJsx$);
var jsxPlugin = { name: "jsx", parse: Some6(parseJsxAtom), inferCall: Some6(inferJsxCallHook), format: None6, formatDoc: Some6(formatJsx), dtsBinding: None6, bindingType: Some6(componentBindingTs) };

import { Err as Err5, None as None9, Ok as Ok5, Some as Some9, _Array_get as _Array_get8, _Option_match as _Option_match9, _Result_flatMap as _Result_flatMap4, _Result_map as _Result_map4, _curry as _curry10, _tuple as _tuple6, length as length7 } from "@mochi/compiler/runtime";

import { None as None8, Some as Some8, _Array_append as _Array_append7, _Array_contains, _Array_find as _Array_find2, _Array_get as _Array_get7, _Array_prepend as _Array_prepend3, _Map_get as _Map_get4, _Map_getOr as _Map_getOr2, _Map_has as _Map_has3, _Map_keys as _Map_keys3, _Map_set as _Map_set3, _Map_values as _Map_values2, _Option_flatMap, _Option_match as _Option_match8, _Option_unwrapOr as _Option_unwrapOr5, _Set_add as _Set_add2, _Set_diff, _Set_fromArray as _Set_fromArray3, _Set_has as _Set_has3, _Set_size, _Set_toArray, _Str_codeAt as _Str_codeAt3, _Str_split as _Str_split5, _curry as _curry9, _tuple as _tuple5, eq as eq5, filter as filter2, length as length6, map as map4, reduce as reduce2 } from "@mochi/compiler/runtime";

import { Err as Err4, Ok as Ok4, Some as Some7, _Array_get as _Array_get6, _Array_prepend as _Array_prepend2, _Map_delete, _Map_get as _Map_get3, _Map_has as _Map_has2, _Map_set as _Map_set2, _Option_match as _Option_match7, _Option_unwrapOr as _Option_unwrapOr4, _Result_flatMap as _Result_flatMap3, _Result_map as _Result_map3, _Str_split as _Str_split4, _curry as _curry8, _done as _done4, _recur as _recur4, _tuple as _tuple4, filter, length as length5, map as map3, show as show3 } from "@mochi/compiler/runtime";
var emptyRegistry = { ctors: new Map, types: new Map };
var primTypeNames = ["number", "int", "float", "string", "bool", "unit"];
var keysOfFrom = _curry8(2, (fields, i) => _Option_match7(_Array_get6(i, fields), () => [], (f) => _Array_prepend2(_Option_unwrapOr4(`_${show3(i)}`, f.name), keysOfFrom(fields, i + 1))));
var keysOf = (fields) => keysOfFrom(fields, 0);
var builtinSpan = { start: 0, end: 0 };
var builtinCtor = (name, fields) => ({ name, fields, tagKey: "_tag", tagLit: name, span: builtinSpan });
var valueField = (label, ty) => [{ name: Some7(label), fieldType: TyName(ty, builtinSpan) }];
var builtinTypeDecls = [{ name: "Option", params: ["a"], ctors: [builtinCtor("Some", valueField("value", "a")), builtinCtor("None", [])] }, { name: "Result", params: ["a", "e"], ctors: [builtinCtor("Ok", valueField("value", "a")), builtinCtor("Err", valueField("error", "e"))] }];
var declaresType = (stmts, i, name) => ((_v) => _v._tag === "None" ? false : _v._tag === "Some" && _v.value._tag === "SType" ? (({ value: { name: n } }) => n === name ? true : declaresType(stmts, i + 1, name))(_v) : _v._tag === "Some" ? declaresType(stmts, i + 1, name) : (() => {
  throw new Error("non-exhaustive match");
})())(_Array_get6(i, stmts));
var builtinDeclsFor = (stmts) => filter((bt) => !declaresType(stmts, 0, bt.name), builtinTypeDecls);
var seedRegCtorsFrom = _curry8(4, (ctors, i, owner, acc) => _Option_match7(_Array_get6(i, ctors), () => acc, (c) => seedRegCtorsFrom(ctors, i + 1, owner, _Map_has2(c.name, acc) ? acc : _Map_set2(c.name, { owner, arity: length5(c.fields) }, acc))));
var seedRegDeclsFrom = _curry8(3, (decls, i, reg) => _Option_match7(_Array_get6(i, decls), () => reg, (bt) => seedRegDeclsFrom(decls, i + 1, { ctors: seedRegCtorsFrom(bt.ctors, 0, bt.name, reg.ctors), types: _Map_set2(bt.name, map3((c) => c.name, bt.ctors), reg.types) })));
var ctorErr = _curry8(2, (message, sp) => ({ message, start: sp.start, end: sp.end }));
var ctorsInto = _curry8(5, (ctors, i, owner, sp, acc) => _Option_match7(_Array_get6(i, ctors), () => Ok4(acc), (c) => _Map_has2(c.name, acc) ? Err4(ctorErr(`duplicate constructor '${c.name}'`, sp)) : ctorsInto(ctors, i + 1, owner, sp, _Map_set2(c.name, { owner, arity: length5(c.fields) }, acc))));
var buildLoop = (stmts, i, reg) => ((_v) => _v._tag === "None" ? Ok4(reg) : _v._tag === "Some" && _v.value._tag === "SType" ? (({ value: { name, ctors, span: sp } }) => _Map_has2(name, reg.types) ? Err4(ctorErr(`duplicate type '${name}'`, sp)) : _Result_flatMap3((cs) => buildLoop(stmts, i + 1, { ctors: cs, types: _Map_set2(name, map3((c) => c.name, ctors), reg.types) }), ctorsInto(ctors, 0, name, sp, reg.ctors)))(_v) : _v._tag === "Some" ? buildLoop(stmts, i + 1, reg) : (() => {
  throw new Error("non-exhaustive match");
})())(_Array_get6(i, stmts));
var buildRegistry = (stmts) => _Result_map3((reg) => seedRegDeclsFrom(builtinDeclsFor(stmts), 0, reg), buildLoop(stmts, 0, emptyRegistry));
var tagEntryOf = (name) => `@tag:${name}`;
var withTag = (m, name, tagKey, tagLit) => tagKey === "_tag" && tagLit === name ? _Map_delete(tagEntryOf(name), m) : _Map_set2(tagEntryOf(name), [tagKey, tagLit], m);
var ctorKeysInto = _curry8(3, (ctors, i, m) => ((_v) => _v._tag === "None" ? m : _v._tag === "Some" ? (({ value: { name, fields, tagKey, tagLit } }) => ctorKeysInto(ctors, i + 1, withTag(_Map_set2(name, keysOf(fields), m), name, tagKey, tagLit)))(_v) : (() => {
  throw new Error("non-exhaustive match");
})())(_Array_get6(i, ctors)));
var ctorKeyOf$ = (ctor, ns) => _Option_match7(ns, () => ctor, (alias) => `${alias}.${ctor}`);
var ctorKeyOf = _curry8(2, ctorKeyOf$);
var bareCtor = (ctor) => ((_v) => _v.length === 2 ? (([, name]) => name)(_v) : ctor)(_Str_split4(".", ctor));
var tagOf$ = (keys, ctor) => ((_v) => _v._tag === "Some" && _v.value.length === 2 ? (({ value: [key, lit] }) => _tuple4(key, lit))(_v) : _tuple4("_tag", bareCtor(ctor)))(_Map_get3(tagEntryOf(ctor), keys));
var tagOf = _curry8(2, tagOf$);
var ctorKeysFrom = (stmts, i, m) => ((_v) => _v._tag === "None" ? m : _v._tag === "Some" && _v.value._tag === "SType" ? (({ value: { ctors } }) => ctorKeysFrom(stmts, i + 1, ctorKeysInto(ctors, 0, m)))(_v) : _v._tag === "Some" ? ctorKeysFrom(stmts, i + 1, m) : (() => {
  throw new Error("non-exhaustive match");
})())(_Array_get6(i, stmts));
var ctorKeysFromStmts$ = (stmts, m) => ctorKeysFrom(stmts, 0, m);
var ctorKeysFromStmts = _curry8(2, ctorKeysFromStmts$);
var seedKeyCtorsFrom = _curry8(3, (ctors, i, m) => ((_v) => _v._tag === "None" ? m : _v._tag === "Some" ? (({ value: { name, fields } }) => seedKeyCtorsFrom(ctors, i + 1, _Map_has2(name, m) ? m : _Map_set2(name, keysOf(fields), m)))(_v) : (() => {
  throw new Error("non-exhaustive match");
})())(_Array_get6(i, ctors)));
var seedKeyDeclsFrom = _curry8(3, (decls, i, m) => ((_v) => _v._tag === "None" ? m : _v._tag === "Some" ? (({ value: { ctors } }) => seedKeyDeclsFrom(decls, i + 1, seedKeyCtorsFrom(ctors, 0, m)))(_v) : (() => {
  throw new Error("non-exhaustive match");
})())(_Array_get6(i, decls)));
var seedBuiltinCtorKeys$ = (stmts, m) => seedKeyDeclsFrom(builtinDeclsFor(stmts), 0, m);
var seedBuiltinCtorKeys = _curry8(2, seedBuiltinCtorKeys$);

var bareScheme = (vars, rvars, ty) => ({ vars, rvars, ty, eq: [], ord: [], eqRows: [], ordRows: [] });
var mono = (t) => bareScheme([], [], t);
var tNumber = tPrim("number");
var tBool = tPrim("bool");
var tString = tPrim("string");
var primType = (name) => ((_v) => _v === "float" ? tNumber : _v === "int" ? tNumber : _v === "string" ? tString : _v === "bool" ? tBool : tPrim(name))(name);
var emptyVarSets = { tv: _Set_fromArray3([]), rv: _Set_fromArray3([]) };
var diffVarSets = _curry9(2, (a, b) => ({ tv: _Set_diff(a.tv, b.tv), rv: _Set_diff(a.rv, b.rv) }));
var collect$ = (t, acc) => {
  const $match = t;
  switch ($match._tag) {
    case "TyVar": {
      const { id } = $match;
      return { tv: _Set_add2(id, acc.tv), rv: acc.rv };
    }
    case "TyCon": {
      const { args } = $match;
      return collectArgs(args, acc);
    }
    case "TyFn": {
      const { from: fromT, to: toT } = $match;
      return collect$(toT, collect$(fromT, acc));
    }
    case "TyRecord": {
      const { row } = $match;
      return collectRow(row, acc);
    }
    case "TySingleton": {
      return acc;
    }
    case "TyOneOf": {
      const { members } = $match;
      return collectArgs(members, acc);
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
var collect = _curry9(2, collect$);
var collectArgs = (args, acc) => collectArgsFrom(args, 0, acc);
var collectArgsFrom = (args, i, acc) => _Option_match8(_Array_get7(i, args), () => acc, (a) => collectArgsFrom(args, i + 1, collect$(a, acc)));
var collectRow = (row, acc) => {
  const $match = row;
  switch ($match._tag) {
    case "RowVar": {
      const { id } = $match;
      return { tv: acc.tv, rv: _Set_add2(id, acc.rv) };
    }
    case "RowExtend": {
      const { fieldType, rest } = $match;
      return collectRow(rest, collect$(fieldType, acc));
    }
    case "RowEmpty": {
      return acc;
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
var freeInType = (t) => collect$(t, emptyVarSets);
var collectFree = (t, bound, st, acc) => {
  const $match = t;
  switch ($match._tag) {
    case "TyVar": {
      const { id } = $match;
      return _Set_has3(id, bound.tv) ? acc : _Option_match8(idGet(id, st.tv), () => ({ tv: _Set_add2(id, acc.tv), rv: acc.rv }), (next) => collectFree(next, bound, st, acc));
    }
    case "TyCon": {
      const { args } = $match;
      return collectFreeArgs(args, bound, st, acc);
    }
    case "TyFn": {
      const { from: fromT, to: toT } = $match;
      return collectFree(toT, bound, st, collectFree(fromT, bound, st, acc));
    }
    case "TyRecord": {
      const { row } = $match;
      return collectFreeRow(row, bound, st, acc);
    }
    case "TySingleton": {
      return acc;
    }
    case "TyOneOf": {
      const { members } = $match;
      return collectFreeArgs(members, bound, st, acc);
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
var collectFreeArgs = (args, bound, st, acc) => collectFreeArgsFrom(args, 0, bound, st, acc);
var collectFreeArgsFrom = (args, i, bound, st, acc) => _Option_match8(_Array_get7(i, args), () => acc, (a) => collectFreeArgsFrom(args, i + 1, bound, st, collectFree(a, bound, st, acc)));
var collectFreeRow = (row, bound, st, acc) => {
  const $match = row;
  switch ($match._tag) {
    case "RowVar": {
      const { id } = $match;
      return _Set_has3(id, bound.rv) ? acc : _Option_match8(idGet(id, st.rv), () => ({ tv: acc.tv, rv: _Set_add2(id, acc.rv) }), (next) => collectFreeRow(next, bound, st, acc));
    }
    case "RowExtend": {
      const { fieldType, rest } = $match;
      return collectFreeRow(rest, bound, st, collectFree(fieldType, bound, st, acc));
    }
    case "RowEmpty": {
      return acc;
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
var freeInScheme = _curry9(3, (sc, st, acc) => collectFree(sc.ty, { tv: _Set_fromArray3(sc.vars), rv: _Set_fromArray3(sc.rvars) }, st, acc));
var freeInEnvFrom = _curry9(4, (schemes, i, st, acc) => _Option_match8(_Array_get7(i, schemes), () => acc, (sc) => freeInEnvFrom(schemes, i + 1, st, freeInScheme(sc, st, acc))));
var freeInEnv = _curry9(2, (env, st) => freeInEnvFrom(_Map_values2(env), 0, st, emptyVarSets));
var freeInNamedFrom = _curry9(5, (names, i, env, st, acc) => _Option_match8(_Array_get7(i, names), () => acc, (n) => freeInNamedFrom(names, i + 1, env, st, _Option_match8(_Map_get4(n, env), () => acc, (sc) => freeInScheme(sc, st, acc)))));
var keepFlagged = _curry9(2, (ids, flags) => filter2((id) => _Set_has3(id, flags), ids));
var generalizeAgainst = _curry9(4, (envFree, t, st, widen) => {
  const zt = widen ? widenLits(zonk(t, st)) : zonk(t, st);
  const own = freeInType(zt);
  const free = _Set_size(own.tv) === 0 && _Set_size(own.rv) === 0 ? own : diffVarSets(own, envFree());
  const vars = _Set_toArray(free.tv);
  const rvars = _Set_toArray(free.rv);
  return { vars, rvars, ty: zt, eq: keepFlagged(vars, st.eqVars), ord: keepFlagged(vars, st.ordVars), eqRows: keepFlagged(rvars, st.eqRows), ordRows: keepFlagged(rvars, st.ordRows) };
});
var generalize = _curry9(4, (env, t, st, widen) => generalizeAgainst(() => freeInEnv(env, st), t, st, widen));
var generalizeOver = _curry9(5, (env, names, t, st, widen) => generalizeAgainst(() => freeInNamedFrom(names, 0, env, st, emptyVarSets), t, st, widen));
var widenLits = (t) => ((_v) => _v._tag === "TySingleton" && _v.base === "string" ? tString : _v._tag === "TySingleton" ? tNumber : _v._tag === "TyOneOf" ? (({ members }) => tUnion(map4((m) => {
  const $match = m;
  switch ($match._tag) {
    case "TySingleton": {
      return m;
    }
    default: {
      return widenLits(m);
    }
  }
}, members)))(_v) : _v._tag === "TyCon" ? (({ name, args }) => tCon(name, map4(widenLits, args)))(_v) : _v._tag === "TyFn" ? (({ from: fromT, to: toT }) => tArrow(widenLits(fromT), widenLits(toT)))(_v) : _v._tag === "TyRecord" ? (({ row }) => tRecord(widenRow(row)))(_v) : _v._tag === "TyVar" ? t : (() => {
  throw new Error("non-exhaustive match");
})())(t);
var widenRow = (row) => {
  const $match = row;
  switch ($match._tag) {
    case "RowEmpty": {
      return row;
    }
    case "RowVar": {
      return row;
    }
    case "RowExtend": {
      const { label, fieldType, optional, rest } = $match;
      return rField(label, widenLits(fieldType), widenRow(rest), optional);
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
var instMapFrom = _curry9(5, (vars, eqIds, ordIds, acc, st) => ((_v) => _v.length === 0 ? _tuple5(acc, st) : _v.length >= 1 ? (([v, ...rest]) => (([fv, st1]) => {
  const st2 = ((_v) => _v._tag === "TyVar" ? (({ id }) => obligateVar(id, _Set_has3(v, eqIds), _Set_has3(v, ordIds), st1))(_v) : st1)(fv);
  return instMapFrom(rest, eqIds, ordIds, _Map_set3(v, fv, acc), st2);
})(freshVar(st)))(_v) : (() => {
  throw new Error("non-exhaustive match");
})())(vars));
var instRowMapFrom = _curry9(5, (vars, eqIds, ordIds, acc, st) => ((_v) => _v.length === 0 ? _tuple5(acc, st) : _v.length >= 1 ? (([v, ...rest]) => (([fr, st1]) => {
  const st2 = ((_v) => _v._tag === "RowVar" ? (({ id }) => obligateRow(id, _Set_has3(v, eqIds), _Set_has3(v, ordIds), st1))(_v) : st1)(fr);
  return instRowMapFrom(rest, eqIds, ordIds, _Map_set3(v, fr, acc), st2);
})(freshRowVar(st)))(_v) : (() => {
  throw new Error("non-exhaustive match");
})())(vars));
var instSub = (t, tmap, rmap) => {
  const $match = t;
  switch ($match._tag) {
    case "TyVar": {
      const { id } = $match;
      return _Map_getOr2(t, id, tmap);
    }
    case "TyCon": {
      const { name, args } = $match;
      return tCon(name, map4((a) => instSub(a, tmap, rmap), args));
    }
    case "TyFn": {
      const { from: fromT, to: toT } = $match;
      return tArrow(instSub(fromT, tmap, rmap), instSub(toT, tmap, rmap));
    }
    case "TyRecord": {
      const { row } = $match;
      return tRecord(instSubRow(row, tmap, rmap));
    }
    case "TySingleton": {
      const { base, value } = $match;
      return TySingleton(base, value);
    }
    case "TyOneOf": {
      const { members } = $match;
      return tUnion(map4((m) => instSub(m, tmap, rmap), members));
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
var instSubRow = (row, tmap, rmap) => {
  const $match = row;
  switch ($match._tag) {
    case "RowVar": {
      const { id } = $match;
      return _Map_getOr2(row, id, rmap);
    }
    case "RowExtend": {
      const { label, fieldType, optional, rest } = $match;
      return rField(label, instSub(fieldType, tmap, rmap), instSubRow(rest, tmap, rmap), optional);
    }
    case "RowEmpty": {
      return row;
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
var instantiate = _curry9(2, (sc, st) => (([tmap, st1]) => (([rmap, st2]) => _tuple5(instSub(sc.ty, tmap, rmap), st2))(instRowMapFrom(sc.rvars, _Set_fromArray3(sc.eqRows), _Set_fromArray3(sc.ordRows), new Map, st1)))(instMapFrom(sc.vars, _Set_fromArray3(sc.eq), _Set_fromArray3(sc.ord), new Map, st)));
var isUpperStart = (s) => _Option_match8(_Str_codeAt3(0, s), () => false, (c) => c >= 65 && c <= 90);
var typeExprListToType$ = (tes, vars, st, aliases, expanding) => ((_v) => _v.length === 0 ? _tuple5([], vars, st) : _v.length >= 1 ? (([te, ...rest]) => (([t, vars1, st1]) => (([restTs, vars2, st2]) => _tuple5(_Array_prepend3(t, restTs), vars2, st2))(typeExprListToType$(rest, vars1, st1, aliases, expanding)))(typeExprToType$(te, vars, st, aliases, expanding)))(_v) : (() => {
  throw new Error("non-exhaustive match");
})())(tes);
var typeExprListToType = _curry9(5, typeExprListToType$);
var typeExprName$ = (name, vars, st, aliases, expanding) => _Array_contains(name, primTypeNames) ? _tuple5(primType(name), vars, st) : _Option_match8(_Map_get4(name, vars), () => _Option_match8(_Map_get4(name, aliases), () => isUpperStart(name) ? _tuple5(tPrim(name), vars, st) : (([v, st1]) => _tuple5(v, _Map_set3(name, v, vars), st1))(freshVar(st)), (info) => (([t, st1]) => _tuple5(t, vars, st1))(aliasRow$(name, info, [], st, aliases, expanding))), (v) => _tuple5(v, vars, st));
var typeExprName = _curry9(5, typeExprName$);
var typeExprToType$ = (te, vars, st, aliases, expanding) => {
  const $match = te;
  switch ($match._tag) {
    case "TyArrow": {
      const { from: fromTe, to: toTe } = $match;
      return (([fromT, vars1, st1]) => (([toT, vars2, st2]) => _tuple5(tArrow(fromT, toT), vars2, st2))(typeExprToType$(toTe, vars1, st1, aliases, expanding)))(typeExprToType$(fromTe, vars, st, aliases, expanding));
    }
    case "TyApp": {
      const { ctor, args: argTes } = $match;
      return (([args, vars1, st1]) => _Option_match8(_Map_get4(ctor, aliases), () => _tuple5(tCon(ctor, args), vars1, st1), (info) => (([t, st2]) => _tuple5(t, vars1, st2))(aliasRow$(ctor, info, args, st1, aliases, expanding))))(typeExprListToType$(argTes, vars, st, aliases, expanding));
    }
    case "TyTuple": {
      const { elems: elemTes } = $match;
      return (([elems, vars1, st1]) => _tuple5(tTuple(elems), vars1, st1))(typeExprListToType$(elemTes, vars, st, aliases, expanding));
    }
    case "TyList": {
      const { elem: elemTe } = $match;
      return (([elemT, vars1, st1]) => _tuple5(tCon("Array", [elemT]), vars1, st1))(typeExprToType$(elemTe, vars, st, aliases, expanding));
    }
    case "TyName": {
      const { name } = $match;
      return typeExprName$(name, vars, st, aliases, expanding);
    }
    case "TyQual": {
      const { alias, name, args: argTes } = $match;
      return (([args, vars1, st1]) => _Option_match8(_Map_get4(`${alias}.${name}`, aliases), () => _tuple5(tCon(name, args), vars1, st1), (info) => (([t, st2]) => _tuple5(t, vars1, st2))(aliasRow$(name, info, args, st1, aliases, expanding))))(typeExprListToType$(argTes, vars, st, aliases, expanding));
    }
    case "TyLit": {
      const { value } = $match;
      return _tuple5(tLit(value), vars, st);
    }
    case "TyUnion": {
      const { members } = $match;
      return (([ts, vars1, st1]) => _tuple5(tUnion(ts), vars1, st1))(typeExprListToType$(members, vars, st, aliases, expanding));
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
var typeExprToType = _curry9(5, typeExprToType$);
var aliasLocalVarsFrom = _curry9(3, (params, args, st) => ((_v) => _v.length === 0 ? _tuple5(new Map, st) : _v.length >= 1 ? (([p, ...restParams]) => ((_v) => _v.length >= 1 ? (([a, ...restArgs]) => (([restMap, st1]) => _tuple5(_Map_set3(p, a, restMap), st1))(aliasLocalVarsFrom(restParams, restArgs, st)))(_v) : _v.length === 0 ? (([v, st1]) => (([restMap, st2]) => _tuple5(_Map_set3(p, v, restMap), st2))(aliasLocalVarsFrom(restParams, [], st1)))(freshVar(st)) : (() => {
  throw new Error("non-exhaustive match");
})())(args))(_v) : (() => {
  throw new Error("non-exhaustive match");
})())(params));
var rowHasLabel$ = (label, row) => {
  const $match = row;
  switch ($match._tag) {
    case "RowExtend": {
      const { label: l, rest } = $match;
      return l === label || rowHasLabel$(label, rest);
    }
    default: {
      return false;
    }
  }
};
var rowHasLabel = _curry9(2, rowHasLabel$);
var spreadRowInto$ = (spread, rest) => {
  const $match = spread;
  switch ($match._tag) {
    case "TyRecord": {
      const { row } = $match;
      return spreadFieldsInto(row, rest);
    }
    default: {
      return rest;
    }
  }
};
var spreadRowInto = _curry9(2, spreadRowInto$);
var spreadFieldsInto = (row, rest) => {
  const $match = row;
  switch ($match._tag) {
    case "RowExtend": {
      const { label: l, fieldType: t, optional: o, rest: tail } = $match;
      return rowHasLabel$(l, rest) ? spreadFieldsInto(tail, rest) : RowExtend(l, t, o, spreadFieldsInto(tail, rest));
    }
    default: {
      return rest;
    }
  }
};
var aliasFieldsFrom = (fields, vars, st, aliases, expanding) => ((_v) => _v.length === 0 ? _tuple5(RowEmpty, st) : _v.length >= 1 ? (([fld, ...rest]) => (([ft, vars1, st1]) => (([restRow, st2]) => fld.spread ? _tuple5(spreadRowInto$(ft, restRow), st2) : rowHasLabel$(fld.name, restRow) ? _tuple5(restRow, st2) : _tuple5(rField(fld.name, ft, restRow, fld.optional), st2))(aliasFieldsFrom(rest, vars1, st1, aliases, expanding)))(typeExprToType$(fld.fieldType, vars, st, aliases, expanding)))(_v) : (() => {
  throw new Error("non-exhaustive match");
})())(fields);
var aliasRow$ = (name, info, args, st, aliases, expanding) => _Set_has3(name, expanding) ? _tuple5(tCon(name, args), st) : _Option_match8(info.expr, () => (([local, st1]) => {
  const next = _Set_add2(name, expanding);
  return (([row, st2]) => _tuple5(tRecord(row), st2))(aliasFieldsFrom(info.fields, local, st1, aliases, next));
})(aliasLocalVarsFrom(info.params, args, st)), (te) => (([local, st1]) => (([t, , st2]) => _tuple5(t, st2))(typeExprToType$(te, local, st1, aliases, _Set_add2(name, expanding))))(aliasLocalVarsFrom(info.params, args, st)));
var aliasRow = _curry9(6, aliasRow$);
var pvarsFrom = _curry9(2, (params, st) => ((_v) => _v.length === 0 ? _tuple5(new Map, [], st) : _v.length >= 1 ? (([p, ...rest]) => (([v, st1]) => (([restMap, restVars, st2]) => _tuple5(_Map_set3(p, v, restMap), _Array_prepend3(v, restVars), st2))(pvarsFrom(rest, st1)))(freshVar(st)))(_v) : (() => {
  throw new Error("non-exhaustive match");
})())(params));
var ctorFieldsArrowFrom = (fields, pvars, st, aliases, result) => ((_v) => _v.length === 0 ? _tuple5(result, st) : _v.length >= 1 ? (([fld, ...rest]) => (([ft, , st1]) => (([restT, st2]) => _tuple5(tArrow(ft, restT), st2))(ctorFieldsArrowFrom(rest, pvars, st1, aliases, result)))(typeExprToType$(fld.fieldType, pvars, st, aliases, _Set_fromArray3([]))))(_v) : (() => {
  throw new Error("non-exhaustive match");
})())(fields);
var ctorScheme = _curry9(5, (typeName, params, c, st, aliases) => (([pvars, pvarTypes, st1]) => {
  const result = tCon(typeName, pvarTypes);
  return (([ty, st2]) => {
    const sets = collect$(ty, emptyVarSets);
    return _tuple5(bareScheme(_Set_toArray(sets.tv), _Set_toArray(sets.rv), ty), st2);
  })(ctorFieldsArrowFrom(c.fields, pvars, st1, aliases, result));
})(pvarsFrom(params, st)));
var variantArm = _curry9(4, (params, ctors, st, aliases) => (([pvars, pvarTypes, st1]) => (([fields, st2]) => _tuple5({ params: pvarTypes, fields }, st2))(armFieldsFrom(ctors, pvars, st1, aliases, [])))(pvarsFrom(params, st)));
var armFieldsFrom = _curry9(5, (ctors, pvars, st, aliases, acc) => ((_v) => _v.length === 0 ? _tuple5(acc, st) : _v.length >= 1 ? (([c, ...rest]) => (([acc1, st1]) => armFieldsFrom(rest, pvars, st1, aliases, acc1))(armFieldTypes(c.fields, pvars, st, aliases, acc)))(_v) : (() => {
  throw new Error("non-exhaustive match");
})())(ctors));
var armFieldTypes = _curry9(5, (fields, pvars, st, aliases, acc) => ((_v) => _v.length === 0 ? _tuple5(acc, st) : _v.length >= 1 ? (([fld, ...rest]) => (([ft, , st1]) => armFieldTypes(rest, pvars, st1, aliases, _Array_append7(ft, acc)))(typeExprToType$(fld.fieldType, pvars, st, aliases, _Set_fromArray3([]))))(_v) : (() => {
  throw new Error("non-exhaustive match");
})())(fields));
var matchTysFrom = (tpls, actuals, params, binds, i) => ((_v) => _v[0]._tag === "Some" && _v[1]._tag === "Some" ? (([{ value: tpl }, { value: actual }]) => _Option_flatMap((b) => matchTysFrom(tpls, actuals, params, b, i + 1), matchTy(tpl, actual, params, binds)))(_v) : Some8(binds))(_tuple5(_Array_get7(i, tpls), _Array_get7(i, actuals)));
var closedFieldsOf = (row, acc) => {
  const $match = row;
  switch ($match._tag) {
    case "RowEmpty": {
      return Some8(acc);
    }
    case "RowVar": {
      return None8;
    }
    case "RowExtend": {
      const { label, fieldType, optional, rest } = $match;
      return closedFieldsOf(rest, _Array_append7({ label, fieldType, optional }, acc));
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
var matchFieldsFrom = (tpls, actuals, params, binds, i) => _Option_match8(_Array_get7(i, tpls), () => Some8(binds), (t) => _Option_match8(_Array_find2((a) => a.label === t.label, actuals), () => None8, (a) => eq5(a.optional, t.optional) ? _Option_flatMap((b) => matchFieldsFrom(tpls, actuals, params, b, i + 1), matchTy(t.fieldType, a.fieldType, params, binds)) : None8));
var matchTy = (tpl, actual, params, binds) => ((_v) => _v[0]._tag === "TyVar" && (([{ id }]) => _Set_has3(id, params))(_v) ? (([{ id }]) => _Option_match8(_Map_get4(id, binds), () => Some8(_Map_set3(id, actual, binds)), (prev) => eq5(prev, actual) ? Some8(binds) : None8))(_v) : _v[0]._tag === "TyVar" && _v[1]._tag === "TyVar" ? (([{ id: a }, { id: b }]) => a === b ? Some8(binds) : None8)(_v) : _v[0]._tag === "TyCon" && _v[1]._tag === "TyCon" ? (([{ name: n, args: targs }, { name: m, args: aargs }]) => n === m && length6(targs) === length6(aargs) ? matchTysFrom(targs, aargs, params, binds, 0) : None8)(_v) : _v[0]._tag === "TyFn" && _v[1]._tag === "TyFn" ? (([{ from: tf, to: tt }, { from: af, to: at }]) => _Option_flatMap((b) => matchTy(tt, at, params, b), matchTy(tf, af, params, binds)))(_v) : _v[0]._tag === "TyRecord" && _v[1]._tag === "TyRecord" ? (([{ row: trow }, { row: arow }]) => ((_v) => _v[0]._tag === "Some" && _v[1]._tag === "Some" ? (([{ value: tfs }, { value: afs }]) => length6(tfs) === length6(afs) ? matchFieldsFrom(tfs, afs, params, binds, 0) : None8)(_v) : None8)(_tuple5(closedFieldsOf(trow, []), closedFieldsOf(arow, []))))(_v) : _v[0]._tag === "TySingleton" && _v[1]._tag === "TySingleton" ? (([{ base: tb, value: tv }, { base: ab, value: av }]) => tb === ab && tv === av ? Some8(binds) : None8)(_v) : _v[0]._tag === "TyOneOf" && _v[1]._tag === "TyOneOf" ? eq5(tpl, actual) ? Some8(binds) : None8 : None8)(_tuple5(tpl, actual));
var templateRowFrom = (fields, vars, aliases, i) => _Option_match8(_Array_get7(i, fields), () => RowEmpty, (f) => (([t, _vars, _st]) => {
  const rest = templateRowFrom(fields, vars, aliases, i + 1);
  return f.spread ? spreadRowInto$(t, rest) : rowHasLabel$(f.name, rest) ? rest : RowExtend(f.name, t, f.optional, rest);
})(typeExprToType$(f.fieldType, vars, mkSt(0), aliases, _Set_fromArray3([]))));
var templateVars = (params) => reduce2(_curry9(2, ([vs, ids], p) => {
  const id = -1e6 - length6(ids);
  return _tuple5(_Map_set3(p, TyVar(id), vs), _Array_append7(id, ids));
}), _tuple5(new Map, []), params);
var allBound = (ids, binds) => length6(filter2((id) => !_Map_has3(id, binds), ids)) === 0;
var bareAliasName = (key) => {
  const parts = _Str_split5(".", key);
  return _Option_unwrapOr5(key, _Array_get7(length6(parts) - 1, parts));
};
var foldingAliasFrom = (t, keys, aliases, i) => _Option_match8(_Array_get7(i, keys), () => None8, (key) => {
  const next = () => foldingAliasFrom(t, keys, aliases, i + 1);
  return _Option_match8(_Map_get4(key, aliases), () => next(), (info) => _Option_match8(info.expr, () => (([vars, ids]) => {
    const tpl = TyRecord(templateRowFrom(info.fields, vars, aliases, 0));
    return _Option_match8(matchTy(tpl, t, _Set_fromArray3(ids), new Map), () => next(), (binds) => allBound(ids, binds) ? Some8(bareAliasName(key)) : next());
  })(templateVars(info.params)), () => next()));
});
var nominalTypeName$ = (t, aliases) => {
  const $match = widenLits(t);
  switch ($match._tag) {
    case "TyCon": {
      const { name } = $match;
      return isUpperStart(name) ? Some8(name) : None8;
    }
    case "TyRecord": {
      const { row } = $match;
      return foldingAliasFrom(TyRecord(row), _Map_keys3(aliases), aliases, 0);
    }
    default: {
      return None8;
    }
  }
};
var nominalTypeName = _curry9(2, nominalTypeName$);
var foldTemplatesFrom = (keys, aliases, i, acc) => _Option_match8(_Array_get7(i, keys), () => acc, (key) => _Option_match8(_Map_get4(key, aliases), () => foldTemplatesFrom(keys, aliases, i + 1, acc), (info) => (([_vars, ids]) => {
  const name = bareAliasName(key);
  return (([tpl, _st]) => foldTemplatesFrom(keys, aliases, i + 1, _Array_append7({ name, ids, tpl }, acc)))(aliasRow$(name, info, map4((id) => TyVar(id), ids), mkSt(0), aliases, _Set_fromArray3([])));
})(templateVars(info.params))));
var foldHeadFrom = (t, tpls, i) => _Option_match8(_Array_get7(i, tpls), () => None8, (a) => _Option_match8(matchTy(a.tpl, t, _Set_fromArray3(a.ids), new Map), () => foldHeadFrom(t, tpls, i + 1), (binds) => allBound(a.ids, binds) ? Some8(_tuple5(a.name, map4((id) => _Map_getOr2(t, id, binds), a.ids))) : foldHeadFrom(t, tpls, i + 1)));
var foldWith = (t, tpls) => ((_v) => _v._tag === "Some" ? (({ value: [name, args] }) => tCon(name, map4((a) => foldWith(a, tpls), args)))(_v) : _v._tag === "None" ? ((_v) => _v._tag === "TyCon" ? (({ name, args }) => tCon(name, map4((a) => foldWith(a, tpls), args)))(_v) : _v._tag === "TyFn" ? (({ from: fromT, to: toT }) => tArrow(foldWith(fromT, tpls), foldWith(toT, tpls)))(_v) : _v._tag === "TyRecord" ? (({ row }) => tRecord(foldRowWith(row, tpls)))(_v) : _v._tag === "TyOneOf" ? (({ members }) => tUnion(map4((m) => foldWith(m, tpls), members)))(_v) : t)(t) : (() => {
  throw new Error("non-exhaustive match");
})())(foldHeadFrom(t, tpls, 0));
var foldRowWith = (row, tpls) => {
  const $match = row;
  switch ($match._tag) {
    case "RowExtend": {
      const { label, fieldType, optional, rest } = $match;
      return RowExtend(label, foldWith(fieldType, tpls), optional, foldRowWith(rest, tpls));
    }
    default: {
      return row;
    }
  }
};
var foldAliases$ = (t, aliases) => foldAliasesAt$(t, _Map_keys3(aliases), aliases);
var foldAliases = _curry9(2, foldAliases$);
var foldAliasesAt$ = (t, keys, aliases) => foldWith(t, foldTemplatesFrom(keys, aliases, 0, []));
var foldAliasesAt = _curry9(3, foldAliasesAt$);

var arrOf = (elem) => tCon("Array", [elem]);
var setStateDomain = (state) => tUnion([state, tArrow(state, state)]);
var isRef = (fn, name) => {
  const $match = fn;
  switch ($match._tag) {
    case "ERef": {
      const { name: actual } = $match;
      return actual === name;
    }
    default: {
      return false;
    }
  }
};
var preactSpan = (e) => {
  const $match = e;
  switch ($match._tag) {
    case "ENum": {
      const { span: sp } = $match;
      return sp;
    }
    case "EUnit": {
      const { span: sp } = $match;
      return sp;
    }
    case "EBool": {
      const { span: sp } = $match;
      return sp;
    }
    case "EStr": {
      const { span: sp } = $match;
      return sp;
    }
    case "ERef": {
      const { span: sp } = $match;
      return sp;
    }
    case "ECall": {
      const { span: sp } = $match;
      return sp;
    }
    case "ELambda": {
      const { span: sp } = $match;
      return sp;
    }
    case "ELetIn": {
      const { span: sp } = $match;
      return sp;
    }
    case "ELetBind": {
      const { span: sp } = $match;
      return sp;
    }
    case "EPipe": {
      const { span: sp } = $match;
      return sp;
    }
    case "EDo": {
      const { span: sp } = $match;
      return sp;
    }
    case "ETernary": {
      const { span: sp } = $match;
      return sp;
    }
    case "EMatch": {
      const { span: sp } = $match;
      return sp;
    }
    case "ELoop": {
      const { span: sp } = $match;
      return sp;
    }
    case "ERecur": {
      const { span: sp } = $match;
      return sp;
    }
    case "ERecord": {
      const { span: sp } = $match;
      return sp;
    }
    case "EField": {
      const { span: sp } = $match;
      return sp;
    }
    case "ETuple": {
      const { span: sp } = $match;
      return sp;
    }
    case "EArr": {
      const { span: sp } = $match;
      return sp;
    }
    case "EList": {
      const { span: sp } = $match;
      return sp;
    }
    case "ESet": {
      const { span: sp } = $match;
      return sp;
    }
    case "EMap": {
      const { span: sp } = $match;
      return sp;
    }
    case "EInterp": {
      const { span: sp } = $match;
      return sp;
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
var inferArgs = _curry10(3, (args, st, inferExpr) => ((_v) => _v.length === 0 ? Ok5(st) : _v.length >= 1 ? (([arg, ...rest]) => _Result_flatMap4(([, st1]) => inferArgs(rest, st1, inferExpr), inferExpr(arg, st)))(_v) : (() => {
  throw new Error("non-exhaustive match");
})())(args));
var inferUseState = _curry10(4, (fn, args, st, api) => isRef(fn, "useState") && length7(args) === 1 ? _Option_match9(_Array_get8(0, args), () => Ok5(None9), (init) => _Result_map4(([state, st1]) => {
  const value = widenLits(zonk(state, st1));
  return Some9(_tuple6(tTuple([value, tArrow(setStateDomain(value), tUnit)]), st1));
}, api.inferExpr(init, st))) : Ok5(None9));
var inferUseLazyState = _curry10(4, (fn, args, st, api) => isRef(fn, "useLazyState") && length7(args) === 1 ? _Option_match9(_Array_get8(0, args), () => Ok5(None9), (thunk) => (([state, st1]) => _Result_flatMap4(([thunkT, st2]) => _Result_map4((st3) => {
  const value = widenLits(zonk(state, st3));
  return Some9(_tuple6(tTuple([value, tArrow(setStateDomain(value), tUnit)]), st3));
}, api.unify(thunkT, tArrow(tUnit, state), st2, preactSpan(thunk))), api.inferExpr(thunk, st1)))(freshVar(st))) : Ok5(None9));
var inferUseRef = _curry10(4, (fn, args, st, api) => isRef(fn, "useRef") && length7(args) === 1 ? _Option_match9(_Array_get8(0, args), () => Ok5(None9), (init) => _Result_map4(([state, st1]) => Some9(_tuple6(tRecord(rExtend("current", zonk(state, st1), RowEmpty)), st1)), api.inferExpr(init, st))) : Ok5(None9));
var inferDeps = _curry10(4, (args, st, api, name) => _Option_match9(_Array_get8(2, args), () => _Option_match9(_Array_get8(1, args), () => Ok5(st), (deps) => _Result_flatMap4(([depsT, st1]) => (([elem, st2]) => api.unify(depsT, arrOf(elem), st2, preactSpan(deps)))(freshVar(st1)), api.inferExpr(deps, st))), (surplus) => {
  const sp = preactSpan(surplus);
  return Err5({ message: `${name} takes one dependency array after its callback`, start: sp.start, end: sp.end, help: None9, suggestions: [] });
}));
var inferEffectLike = _curry10(5, (fn, args, st, api, name) => isRef(fn, name) && length7(args) >= 1 ? _Option_match9(_Array_get8(0, args), () => Ok5(None9), (effect) => (([cleanup, st1]) => _Result_flatMap4(([effectT, st2]) => _Result_flatMap4((st3) => length7(args) === 1 ? (([dep, st4]) => Ok5(Some9(_tuple6(tArrow(arrOf(dep), tUnit), st4))))(freshVar(st3)) : _Result_map4((st4) => Some9(_tuple6(tUnit, st4)), inferDeps(args, st3, api, name)), api.unify(effectT, tArrow(tUnit, cleanup), st2, preactSpan(effect))), api.inferExpr(effect, st1)))(freshVar(st))) : Ok5(None9));
var inferUseCallback = _curry10(4, (fn, args, st, api) => isRef(fn, "useCallback") && length7(args) >= 1 ? _Option_match9(_Array_get8(0, args), () => Ok5(None9), (callback) => _Result_flatMap4(([callbackT, st1]) => length7(args) === 1 ? (([dep, st2]) => Ok5(Some9(_tuple6(tArrow(arrOf(dep), zonk(callbackT, st2)), st2))))(freshVar(st1)) : _Result_map4((st2) => Some9(_tuple6(zonk(callbackT, st2), st2)), inferDeps(args, st1, api, "useCallback")), api.inferExpr(callback, st))) : Ok5(None9));
var inferUseMemo = _curry10(4, (fn, args, st, api) => isRef(fn, "useMemo") && length7(args) >= 1 ? _Option_match9(_Array_get8(0, args), () => Ok5(None9), (thunk) => (([value, st1]) => _Result_flatMap4(([thunkT, st2]) => _Result_flatMap4((st3) => length7(args) === 1 ? (([dep, st4]) => Ok5(Some9(_tuple6(tArrow(arrOf(dep), zonk(value, st4)), st4))))(freshVar(st3)) : _Result_map4((st4) => Some9(_tuple6(zonk(value, st4), st4)), inferDeps(args, st3, api, "useMemo")), api.unify(thunkT, tArrow(tUnit, value), st2, preactSpan(thunk))), api.inferExpr(thunk, st1)))(freshVar(st))) : Ok5(None9));
var inferHookDeps = _curry10(4, (fn, args, st, api) => {
  const expected = isRef(fn, "hookDeps0") ? Some9(0) : isRef(fn, "hookDeps1") ? Some9(1) : isRef(fn, "hookDeps2") ? Some9(2) : isRef(fn, "hookDeps") ? Some9(3) : None9;
  return _Option_match9(expected, () => Ok5(None9), (n) => length7(args) === n ? _Result_map4((st1) => (([elem, st2]) => Some9(_tuple6(arrOf(elem), st2)))(freshVar(st1)), inferArgs(args, st, api.inferExpr)) : Ok5(None9));
});
var inferPreactCall = _curry10(5, (fn, args, _origin, st, api) => _Result_flatMap4((first) => _Option_match9(first, () => _Result_flatMap4((lazy) => _Option_match9(lazy, () => _Result_flatMap4((ref) => _Option_match9(ref, () => _Result_flatMap4((effect) => _Option_match9(effect, () => _Result_flatMap4((layout) => _Option_match9(layout, () => _Result_flatMap4((callback) => _Option_match9(callback, () => _Result_flatMap4((memo) => _Option_match9(memo, () => inferHookDeps(fn, args, st, api), () => Ok5(memo)), inferUseMemo(fn, args, st, api)), () => Ok5(callback)), inferUseCallback(fn, args, st, api)), () => Ok5(layout)), inferEffectLike(fn, args, st, api, "useLayoutEffect")), () => Ok5(effect)), inferEffectLike(fn, args, st, api, "useEffect")), () => Ok5(ref)), inferUseRef(fn, args, st, api)), () => Ok5(lazy)), inferUseLazyState(fn, args, st, api)), () => Ok5(first)), inferUseState(fn, args, st, api)));
var preactPlugin = { name: "preact", parse: None9, inferCall: Some9(inferPreactCall), format: None9, formatDoc: None9, dtsBinding: None9, bindingType: None9 };

var DEFAULT_PLUGINS = [jsxPlugin];
var shadowing = _curry11(2, (ps, b) => _Option_match10(_Array_find3((p) => eq6(p.name, b.name), ps), () => b, (p) => p));
var resolvePlugins = _curry11(2, (pluginsOpt, builtins) => _Option_match10(pluginsOpt, () => builtins, (ps) => length8(ps) === 0 ? [] : _Array_concat4(map5((b) => shadowing(ps, b), builtins), filter3((p) => length8(filter3((b) => eq6(b.name, p.name), builtins)) === 0, ps))));
var resolvePluginsDefault = (pluginsOpt) => resolvePlugins(pluginsOpt, DEFAULT_PLUGINS);
var parseHooksFrom = _curry11(3, (plugins, i, acc) => ((_v) => _v._tag === "None" ? acc : _v._tag === "Some" ? (({ value: { parse } }) => _Option_match10(parse, () => parseHooksFrom(plugins, i + 1, acc), (hook) => parseHooksFrom(plugins, i + 1, _Array_append8(hook, acc))))(_v) : (() => {
  throw new Error("non-exhaustive match");
})())(_Array_get9(i, plugins)));
var parseHooksOf = (plugins) => parseHooksFrom(plugins, 0, []);
var inferHooksFrom = _curry11(3, (plugins, i, acc) => _Option_match10(_Array_get9(i, plugins), () => acc, (p) => _Option_match10(p.inferCall, () => inferHooksFrom(plugins, i + 1, acc), (hook) => inferHooksFrom(plugins, i + 1, _Array_append8(hook, acc)))));
var inferCallHooksOf = (plugins) => inferHooksFrom(plugins, 0, []);
var runParseHooks = _curry11(4, (hooks, toks, pos, parseExpr) => ((_v) => _v.length === 0 ? Ok6(None10) : _v.length >= 1 ? (([hook, ...rest]) => _Result_match3(hook(toks, pos, parseExpr), (e) => Err6(e), (v) => _Option_match10(v, () => runParseHooks(rest, toks, pos, parseExpr), (claim) => Ok6(Some10(claim)))))(_v) : (() => {
  throw new Error("non-exhaustive match");
})())(hooks));
var runInferCallHooks = _curry11(6, (hooks, fn, args, origin, st, api) => ((_v) => _v.length === 0 ? Ok6(None10) : _v.length >= 1 ? (([hook, ...rest]) => _Result_match3(hook(fn, args, origin, st, api), (e) => Err6(e), (v) => _Option_match10(v, () => runInferCallHooks(rest, fn, args, origin, st, api), (claim) => Ok6(Some10(claim)))))(_v) : (() => {
  throw new Error("non-exhaustive match");
})())(hooks));
var formatHooksFrom = _curry11(3, (plugins, i, acc) => _Option_match10(_Array_get9(i, plugins), () => acc, (p) => _Option_match10(p.format, () => formatHooksFrom(plugins, i + 1, acc), (hook) => formatHooksFrom(plugins, i + 1, _Array_append8(hook, acc)))));
var formatDocHooksFrom = _curry11(3, (plugins, i, acc) => _Option_match10(_Array_get9(i, plugins), () => acc, (p) => _Option_match10(p.formatDoc, () => formatDocHooksFrom(plugins, i + 1, acc), (hook) => formatDocHooksFrom(plugins, i + 1, _Array_append8(hook, acc)))));
var dtsHooksFrom = _curry11(3, (plugins, i, acc) => _Option_match10(_Array_get9(i, plugins), () => acc, (p) => _Option_match10(p.dtsBinding, () => dtsHooksFrom(plugins, i + 1, acc), (hook) => dtsHooksFrom(plugins, i + 1, _Array_append8(hook, acc)))));
var dtsHooksFor = (pluginsOpt) => dtsHooksFrom(resolvePluginsDefault(pluginsOpt), 0, []);
var runFormatHooks = _curry11(2, (hooks, e) => ((_v) => _v.length === 0 ? None10 : _v.length >= 1 ? (([hook, ...rest]) => _Option_match10(hook(e), () => runFormatHooks(rest, e), (out) => Some10(out)))(_v) : (() => {
  throw new Error("non-exhaustive match");
})())(hooks));
var runFormatDocHooks = _curry11(3, (hooks, e, api) => ((_v) => _v.length === 0 ? None10 : _v.length >= 1 ? (([hook, ...rest]) => _Option_match10(hook(e, api), () => runFormatDocHooks(rest, e, api), (doc) => Some10(doc)))(_v) : (() => {
  throw new Error("non-exhaustive match");
})())(hooks));
var runDtsHooks = _curry11(5, (hooks, name, value, ty, api) => ((_v) => _v.length === 0 ? None10 : _v.length >= 1 ? (([hook, ...rest]) => _Option_match10(hook(name, value, ty, api), () => runDtsHooks(rest, name, value, ty, api), (ts) => Some10(ts)))(_v) : (() => {
  throw new Error("non-exhaustive match");
})())(hooks));
var bindingHooksFrom = _curry11(3, (plugins, i, acc) => _Option_match10(_Array_get9(i, plugins), () => acc, (p) => _Option_match10(p.bindingType, () => bindingHooksFrom(plugins, i + 1, acc), (hook) => bindingHooksFrom(plugins, i + 1, _Array_append8(hook, acc)))));
var bindingHooksFor = (pluginsOpt) => bindingHooksFrom(resolvePluginsDefault(pluginsOpt), 0, []);
var runBindingHooks = _curry11(4, (hooks, value, ty, api) => ((_v) => _v.length === 0 ? None10 : _v.length >= 1 ? (([hook, ...rest]) => _Option_match10(hook(value, ty, api), () => runBindingHooks(rest, value, ty, api), (ts) => Some10(ts)))(_v) : (() => {
  throw new Error("non-exhaustive match");
})())(hooks));

var tokName = (t) => {
  const $match = t;
  switch ($match._tag) {
    case "TLet": {
      return "let";
    }
    case "TType": {
      return "type";
    }
    case "TExtern": {
      return "extern";
    }
    case "TSwitch": {
      return "switch";
    }
    case "TLoop": {
      return "loop";
    }
    case "TRecur": {
      return "recur";
    }
    case "TDo": {
      return "do";
    }
    case "TImport": {
      return "import";
    }
    case "TExport": {
      return "export";
    }
    case "TEq": {
      return "eq";
    }
    case "TArrow": {
      return "arrow";
    }
    case "TTarrow": {
      return "tarrow";
    }
    case "TPipe": {
      return "pipe";
    }
    case "TConcat": {
      return "concat";
    }
    case "TBar": {
      return "bar";
    }
    case "TLparen": {
      return "lparen";
    }
    case "TRparen": {
      return "rparen";
    }
    case "TLbrace": {
      return "lbrace";
    }
    case "TRbrace": {
      return "rbrace";
    }
    case "TLbracket": {
      return "lbracket";
    }
    case "TRbracket": {
      return "rbracket";
    }
    case "TSpread": {
      return "spread";
    }
    case "TPlus": {
      return "plus";
    }
    case "TMinus": {
      return "minus";
    }
    case "TStar": {
      return "star";
    }
    case "TSlash": {
      return "slash";
    }
    case "TPercent": {
      return "percent";
    }
    case "TAt": {
      return "at";
    }
    case "THash": {
      return "hash";
    }
    case "TTilde": {
      return "tilde";
    }
    case "TDot": {
      return "dot";
    }
    case "TColon": {
      return "colon";
    }
    case "TQuestion": {
      return "question";
    }
    case "TEqeq": {
      return "eqeq";
    }
    case "TNeq": {
      return "neq";
    }
    case "TLte": {
      return "lte";
    }
    case "TGte": {
      return "gte";
    }
    case "TLt": {
      return "lt";
    }
    case "TGt": {
      return "gt";
    }
    case "TAndand": {
      return "andand";
    }
    case "TOror": {
      return "oror";
    }
    case "TBang": {
      return "bang";
    }
    case "TBacktick": {
      return "backtick";
    }
    case "TComma": {
      return "comma";
    }
    case "TSemi": {
      return "semi";
    }
    case "TNum": {
      return "num";
    }
    case "TBool": {
      return "bool";
    }
    case "TStr": {
      return "str";
    }
    case "TTmplStart": {
      return "tmplstart";
    }
    case "TTmplMid": {
      return "tmplmid";
    }
    case "TTmplEnd": {
      return "tmplend";
    }
    case "TId": {
      return "id";
    }
    case "TEof": {
      return "eof";
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
var eofTok = { tok: TEof, start: 0, end: 0, doc: None11 };
var tokAt = (toks, i) => _Option_unwrapOr6(eofTok, _Array_get10(i, toks));
var spanOf = (lt) => ({ start: lt.start, end: lt.end });
var spanning = _curry12(2, (a, b) => ({ start: a.start, end: b.end }));
var toEnd = _curry12(3, (start, toks, pos) => ({ start: start.start, end: tokAt(toks, pos - 1).end }));
var isSpreadSig = (te) => ((_v) => _v._tag === "TyArrow" && _v.from._tag === "TyList" && _v.to._tag === "TyArrow" ? false : _v._tag === "TyArrow" && _v.from._tag === "TyList" ? true : false)(te);
var arrowArity = (te) => {
  const $match = te;
  switch ($match._tag) {
    case "TyArrow": {
      const { to } = $match;
      return 1 + arrowArity(to);
    }
    default: {
      return 0;
    }
  }
};
var errAt = _curry12(2, (message, lt) => Err7({ message, start: lt.start, end: lt.end }));
var expectTok = (t, toks, pos) => {
  const lt = tokAt(toks, pos);
  return eq7(lt.tok, t) ? Ok7(pos + 1) : errAt(`expected ${tokName(t)}, got ${tokName(lt.tok)}`, lt);
};
var expectId$ = (toks, pos) => {
  const lt = tokAt(toks, pos);
  const $match = lt.tok;
  switch ($match._tag) {
    case "TId": {
      const { value: name } = $match;
      return Ok7(_tuple7({ name, span: spanOf(lt) }, pos + 1));
    }
    default: {
      const t = $match;
      return errAt(`expected id, got ${tokName(t)}`, lt);
    }
  }
};
var expectId = _curry12(2, expectId$);
var keywordText = (t) => {
  const $match = t;
  switch ($match._tag) {
    case "TLet": {
      return Some11("let");
    }
    case "TType": {
      return Some11("type");
    }
    case "TExtern": {
      return Some11("extern");
    }
    case "TSwitch": {
      return Some11("switch");
    }
    case "TLoop": {
      return Some11("loop");
    }
    case "TRecur": {
      return Some11("recur");
    }
    case "TDo": {
      return Some11("do");
    }
    case "TImport": {
      return Some11("import");
    }
    case "TExport": {
      return Some11("export");
    }
    default: {
      return None11;
    }
  }
};
var expectLabel = (toks, pos) => {
  const lt = tokAt(toks, pos);
  return _Option_match11(keywordText(lt.tok), () => expectId$(toks, pos), (name) => Ok7(_tuple7({ name, span: spanOf(lt) }, pos + 1)));
};
var expectStr = (toks, pos) => {
  const lt = tokAt(toks, pos);
  const $match = lt.tok;
  switch ($match._tag) {
    case "TStr": {
      const { value } = $match;
      return Ok7(_tuple7(value, pos + 1));
    }
    default: {
      const t = $match;
      return errAt(`expected str, got ${tokName(t)}`, lt);
    }
  }
};
var expectIn = (toks, pos) => _Result_flatMap5(([kw, p]) => kw.name === "in" ? Ok7(p) : errAt(`expected 'in' after let binding, got '${kw.name}'`, tokAt(toks, p)), expectId$(toks, pos));
var isUpper = (s) => _Option_exists3((n) => n >= 65 && n <= 90, _Str_codeAt4(0, s));
var sepBy = _curry12(4, (parseItem, toks, pos, acc) => _Result_flatMap5(([item, p]) => {
  const items = _Array_append9(item, acc);
  return tokAt(toks, p).tok._tag === "TComma" ? sepBy(parseItem, toks, p + 1, items) : Ok7(_tuple7(items, p));
}, parseItem(toks, pos)));
var sepByH = _curry12(5, (parseItem, toks, pos, acc, hooks) => _Result_flatMap5(([item, p]) => {
  const items = _Array_append9(item, acc);
  return tokAt(toks, p).tok._tag === "TComma" ? sepByH(parseItem, toks, p + 1, items, hooks) : Ok7(_tuple7(items, p));
}, parseItem(toks, pos, hooks)));
var listUntil = _curry12(4, (close, parseItem, toks, pos) => eq7(tokAt(toks, pos).tok, close) ? Ok7(_tuple7([], pos)) : sepBy(parseItem, toks, pos, []));
var listUntilH = _curry12(5, (close, parseItem, toks, pos, hooks) => eq7(tokAt(toks, pos).tok, close) ? Ok7(_tuple7([], pos)) : sepByH(parseItem, toks, pos, [], hooks));
var scanLambdaDepth = (toks, k, depth) => {
  const $match = tokAt(toks, k).tok;
  switch ($match._tag) {
    case "TLparen": {
      return scanLambdaDepth(toks, k + 1, depth + 1);
    }
    case "TRparen": {
      return depth === 1 ? tokAt(toks, k + 1).tok._tag === "TArrow" : scanLambdaDepth(toks, k + 1, depth - 1);
    }
    case "TEof": {
      return false;
    }
    default: {
      return scanLambdaDepth(toks, k + 1, depth);
    }
  }
};
var looksLikeLambda = (toks, pos) => {
  const $match = tokAt(toks, pos).tok;
  switch ($match._tag) {
    case "TId": {
      return tokAt(toks, pos + 1).tok._tag === "TArrow";
    }
    case "TLparen": {
      return scanLambdaDepth(toks, pos, 0);
    }
    default: {
      return false;
    }
  }
};
var exprSpan = (e) => {
  const $match = e;
  switch ($match._tag) {
    case "ENum": {
      const { span: sp } = $match;
      return sp;
    }
    case "EUnit": {
      const { span: sp } = $match;
      return sp;
    }
    case "EBool": {
      const { span: sp } = $match;
      return sp;
    }
    case "EStr": {
      const { span: sp } = $match;
      return sp;
    }
    case "ERef": {
      const { span: sp } = $match;
      return sp;
    }
    case "ECall": {
      const { span: sp } = $match;
      return sp;
    }
    case "ELambda": {
      const { span: sp } = $match;
      return sp;
    }
    case "ELetIn": {
      const { span: sp } = $match;
      return sp;
    }
    case "ELetBind": {
      const { span: sp } = $match;
      return sp;
    }
    case "EPipe": {
      const { span: sp } = $match;
      return sp;
    }
    case "EDo": {
      const { span: sp } = $match;
      return sp;
    }
    case "ETernary": {
      const { span: sp } = $match;
      return sp;
    }
    case "EMatch": {
      const { span: sp } = $match;
      return sp;
    }
    case "ELoop": {
      const { span: sp } = $match;
      return sp;
    }
    case "ERecur": {
      const { span: sp } = $match;
      return sp;
    }
    case "ERecord": {
      const { span: sp } = $match;
      return sp;
    }
    case "EField": {
      const { span: sp } = $match;
      return sp;
    }
    case "ETuple": {
      const { span: sp } = $match;
      return sp;
    }
    case "EArr": {
      const { span: sp } = $match;
      return sp;
    }
    case "EList": {
      const { span: sp } = $match;
      return sp;
    }
    case "ESet": {
      const { span: sp } = $match;
      return sp;
    }
    case "EMap": {
      const { span: sp } = $match;
      return sp;
    }
    case "EInterp": {
      const { span: sp } = $match;
      return sp;
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
var tySpan = (t) => {
  const $match = t;
  switch ($match._tag) {
    case "TyName": {
      const { span: sp } = $match;
      return sp;
    }
    case "TyArrow": {
      const { span: sp } = $match;
      return sp;
    }
    case "TyApp": {
      const { span: sp } = $match;
      return sp;
    }
    case "TyTuple": {
      const { span: sp } = $match;
      return sp;
    }
    case "TyList": {
      const { span: sp } = $match;
      return sp;
    }
    case "TyQual": {
      const { span: sp } = $match;
      return sp;
    }
    case "TyLit": {
      const { span: sp } = $match;
      return sp;
    }
    case "TyUnion": {
      const { span: sp } = $match;
      return sp;
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
var parseParam = (toks, pos) => {
  const $match = tokAt(toks, pos).tok;
  switch ($match._tag) {
    case "TLbrace": {
      return _Result_flatMap5(([fields, p]) => _Result_flatMap5((p2) => Ok7(_tuple7(LPSpanned(LPRecord(map6((f) => f.name, fields)), map6((f) => f.span, fields)), p2)), expectTok(TRbrace, toks, p)), listUntil(TRbrace, expectId, toks, pos + 1));
    }
    case "TLparen": {
      return _Result_flatMap5(([names, p]) => _Result_flatMap5((p2) => Ok7(((_v) => _v.length === 1 ? (([single]) => _tuple7(LPSpanned(LPName(single.name, None11), [single.span]), p2))(_v) : ((many) => _tuple7(LPSpanned(LPTuple(map6((n) => n.name, many)), map6((n) => n.span, many)), p2))(_v))(names)), expectTok(TRparen, toks, p)), sepBy(expectId, toks, pos + 1, []));
    }
    default: {
      return _Result_flatMap5(([nm, p]) => tokAt(toks, p).tok._tag === "TColon" ? _Result_map5(([annot, p2]) => _tuple7(LPSpanned(LPName(nm.name, Some11(annot)), [nm.span]), p2), parseTypeExpr$(toks, p + 1)) : Ok7(_tuple7(LPSpanned(LPName(nm.name, None11), [nm.span]), p)), expectId$(toks, pos));
    }
  }
};
var parseLabeledParam = (toks, pos, hooks) => _Result_flatMap5((p0) => _Result_flatMap5(([nm, p1]) => ((optional) => ((p2) => _Result_flatMap5(([annot, p3]) => tokAt(toks, p3).tok._tag === "TEq" ? _Result_map5(([d, k]) => _tuple7(LPSpanned(LPLabeled(nm.name, annot, optional, Some11(d)), [nm.span]), k), parseExpr$(toks, p3 + 1, hooks)) : Ok7(_tuple7(LPSpanned(LPLabeled(nm.name, annot, optional, None11), [nm.span]), p3)), tokAt(toks, p2).tok._tag === "TColon" ? _Result_map5(([t, k]) => _tuple7(Some11(t), k), parseTypeExpr$(toks, p2 + 1)) : Ok7(_tuple7(None11, p2))))(optional ? p1 + 1 : p1))(tokAt(toks, p1).tok._tag === "TQuestion"), expectLabel(toks, p0)), expectTok(TTilde, toks, pos));
var parseLamParam$ = (toks, pos, hooks) => tokAt(toks, pos).tok._tag === "TTilde" ? parseLabeledParam(toks, pos, hooks) : parseParam(toks, pos);
var parseLamParam = _curry12(3, parseLamParam$);
var isLabeledParam = (p) => {
  const $match = p;
  switch ($match._tag) {
    case "LPLabeled": {
      return true;
    }
    case "LPSpanned": {
      const { param: inner } = $match;
      return isLabeledParam(inner);
    }
    default: {
      return false;
    }
  }
};
var labeledTrailing = (params, seen) => ((_v) => _v.length === 0 ? true : _v.length >= 1 ? (([p, ...rest]) => isLabeledParam(p) ? labeledTrailing(rest, true) : !seen && labeledTrailing(rest, false))(_v) : (() => {
  throw new Error("non-exhaustive match");
})())(params);
var parseLambda = (toks, pos, hooks) => {
  const start = spanOf(tokAt(toks, pos));
  const $match = tokAt(toks, pos).tok;
  switch ($match._tag) {
    case "TId": {
      const { value: name } = $match;
      return _Result_flatMap5((p) => _Result_flatMap5(([body, p2]) => Ok7(_tuple7(ELambda([LPSpanned(LPName(name, None11), [spanOf(tokAt(toks, pos))])], body, toEnd(start, toks, p2)), p2)), parseLambdaBody(toks, p, hooks)), expectTok(TArrow, toks, pos + 1));
    }
    default: {
      return _Result_flatMap5((p) => _Result_flatMap5(([params, p2]) => _Result_flatMap5((p3) => labeledTrailing(params, false) ? _Result_flatMap5((p4) => _Result_flatMap5(([body, p5]) => Ok7(_tuple7(ELambda(params, body, toEnd(start, toks, p5)), p5)), parseLambdaBody(toks, p4, hooks)), expectTok(TArrow, toks, p3)) : errAt("labeled parameters must be a trailing group", tokAt(toks, p)), expectTok(TRparen, toks, p2)), listUntilH(TRparen, parseLamParam, toks, p, hooks)), expectTok(TLparen, toks, pos));
    }
  }
};
var parseLambdaBody = (toks, pos, hooks) => tokAt(toks, pos).tok._tag === "TLbrace" && arrowBodyIsDoBlock(toks, pos, 0) ? parseDoBlock(toks, pos, hooks) : parseExpr$(toks, pos, hooks);
var arrowBodyIsDoBlock = (toks, pos, depth) => {
  const $match = tokAt(toks, pos).tok;
  switch ($match._tag) {
    case "TLbrace": {
      return arrowBodyIsDoBlock(toks, pos + 1, depth + 1);
    }
    case "TRbrace": {
      return depth === 1 ? false : arrowBodyIsDoBlock(toks, pos + 1, depth - 1);
    }
    case "TSemi": {
      return depth === 1 || arrowBodyIsDoBlock(toks, pos + 1, depth);
    }
    case "TEof": {
      return false;
    }
    default: {
      return arrowBodyIsDoBlock(toks, pos + 1, depth);
    }
  }
};
var parseLetIn = (toks, pos, hooks) => {
  const start = spanOf(tokAt(toks, pos));
  return _Result_flatMap5((p) => tokAt(toks, p).tok._tag === "TQuestion" || tokAt(toks, p).tok._tag === "TBang" ? ((monad) => ((paramSpan) => _Result_flatMap5(([param, p1]) => _Result_flatMap5((p2) => _Result_flatMap5(([value, p3]) => _Result_flatMap5((p4) => _Result_flatMap5(([body, p5]) => Ok7(_tuple7(ELetBind(param, paramSpan, monad, value, body, toEnd(start, toks, p5)), p5)), parseExpr$(toks, p4, hooks)), expectIn(toks, p3)), parseExpr$(toks, p2, hooks)), expectTok(TEq, toks, p1)), parseParam(toks, p + 1)))(spanOf(tokAt(toks, p + 1))))(tokAt(toks, p).tok._tag === "TQuestion" ? "Result" : "Task") : tokAt(toks, p).tok._tag === "TLparen" ? ((paramStart) => _Result_flatMap5(([param, p1]) => _Result_flatMap5((p2) => _Result_flatMap5(([value, p3]) => _Result_flatMap5((p4) => _Result_flatMap5(([body, p5]) => ((fn) => Ok7(_tuple7(ECall(fn, [value], None11, toEnd(start, toks, p5)), p5)))(ELambda([param], body, toEnd(paramStart, toks, p5))), parseExpr$(toks, p4, hooks)), expectIn(toks, p3)), parseExpr$(toks, p2, hooks)), expectTok(TEq, toks, p1)), parseParam(toks, p)))(spanOf(tokAt(toks, p))) : _Result_flatMap5(([nm, p1]) => _Result_flatMap5(([annot, pA]) => _Result_flatMap5((p2) => _Result_flatMap5(([value, p3]) => _Result_flatMap5((p4) => _Result_flatMap5(([body, p5]) => Ok7(_tuple7(ELetIn(nm.name, nm.span, annot, value, body, toEnd(start, toks, p5)), p5)), parseExpr$(toks, p4, hooks)), expectIn(toks, p3)), parseExpr$(toks, p2, hooks)), expectTok(TEq, toks, pA)), tokAt(toks, p1).tok._tag === "TColon" ? _Result_map5(([ty, k]) => _tuple7(Some11(ty), k), parseTypeExpr$(toks, p1 + 1)) : Ok7(_tuple7(None11, p1))), expectId$(toks, p)), expectTok(TLet, toks, pos));
};
var composeAt = (toks, pos) => {
  const a = tokAt(toks, pos);
  const b = tokAt(toks, pos + 1);
  return a.tok._tag === "TGt" && b.tok._tag === "TGt" && a.end === b.start;
};
var PIPE_BP = 5;
var COMPOSE_BP = 6;
var OR_BP = 7;
var AND_BP = 7;
var CMP_BP = 8;
var CONCAT_BP = 10;
var ADD_BP = 10;
var BACKTICK_BP = 15;
var MUL_BP = 20;
var FAST_PIPE_BP = 21;
var mkBinCall = (fnName, opSpan, left, right) => ECall(ERef(fnName, opSpan), [left, right], Some11("op"), spanning(exprSpan(left), exprSpan(right)));
var opFnName = (t) => {
  const $match = t;
  switch ($match._tag) {
    case "TPlus": {
      return "add";
    }
    case "TMinus": {
      return "sub";
    }
    case "TStar": {
      return "mul";
    }
    case "TSlash": {
      return "div";
    }
    case "TPercent": {
      return "mod";
    }
    case "TAndand": {
      return "and";
    }
    case "TOror": {
      return "or";
    }
    case "TConcat": {
      return "concat";
    }
    case "TEqeq": {
      return "eq";
    }
    case "TLt": {
      return "lt";
    }
    case "TLte": {
      return "lte";
    }
    case "TGt": {
      return "gt";
    }
    case "TGte": {
      return "gte";
    }
    default: {
      return "eq";
    }
  }
};
var isSectionOp = (t) => {
  const $match = t;
  switch ($match._tag) {
    case "TPlus": {
      return true;
    }
    case "TMinus": {
      return true;
    }
    case "TStar": {
      return true;
    }
    case "TSlash": {
      return true;
    }
    case "TPercent": {
      return true;
    }
    case "TAndand": {
      return true;
    }
    case "TOror": {
      return true;
    }
    case "TConcat": {
      return true;
    }
    case "TEqeq": {
      return true;
    }
    case "TNeq": {
      return true;
    }
    case "TLt": {
      return true;
    }
    case "TLte": {
      return true;
    }
    case "TGt": {
      return true;
    }
    case "TGte": {
      return true;
    }
    default: {
      return false;
    }
  }
};
var sectionBody = (opTok, x, y, opSpan) => {
  const full = spanning(exprSpan(x), exprSpan(y));
  return opTok._tag === "TNeq" ? ECall(ERef("not", opSpan), [mkBinCall("eq", opSpan, x, y)], Some11("op"), full) : mkBinCall(opFnName(opTok), opSpan, x, y);
};
var sectionLeft = _curry12(2, (provided, opLt) => {
  const opSpan = spanOf(opLt);
  const paramRef = ERef("$s", opSpan);
  return ELambda([LPName("$s", None11)], sectionBody(opLt.tok, provided, paramRef, opSpan), spanning(exprSpan(provided), opSpan));
});
var parseRightSection = (toks, lparenSpan, pos, hooks) => {
  const lt = tokAt(toks, pos);
  return _Result_flatMap5(([y, p1]) => _Result_flatMap5((p2) => ((paramRef) => Ok7(_tuple7(ELambda([LPName("$s", None11)], sectionBody(lt.tok, paramRef, y, spanOf(lt)), toEnd(lparenSpan, toks, p2)), p2)))(ERef("$s", spanOf(lt))), expectTok(TRparen, toks, p1)), parseExpr$(toks, pos + 1, hooks));
};
var binCallOrLeftSection = (toks, left, lt, pos, bp, fnName, hooks) => tokAt(toks, pos + 1).tok._tag === "TRparen" ? Ok7({ left: sectionLeft(left, lt), p: pos + 1, matched: true }) : _Result_flatMap5(([right, p]) => Ok7({ left: mkBinCall(fnName, spanOf(lt), left, right), p, matched: true }), parseExprBp(toks, bp + 1, pos + 1, hooks));
var isCmpTok = (t) => {
  const $match = t;
  switch ($match._tag) {
    case "TEqeq": {
      return true;
    }
    case "TNeq": {
      return true;
    }
    case "TLt": {
      return true;
    }
    case "TLte": {
      return true;
    }
    case "TGt": {
      return true;
    }
    case "TGte": {
      return true;
    }
    default: {
      return false;
    }
  }
};
var cmpFnName = (t) => {
  const $match = t;
  switch ($match._tag) {
    case "TLt": {
      return "lt";
    }
    case "TLte": {
      return "lte";
    }
    case "TGt": {
      return "gt";
    }
    case "TGte": {
      return "gte";
    }
    default: {
      return "eq";
    }
  }
};
var parseInfix = (toks, minBp, left, pos, hooks) => {
  const lt = tokAt(toks, pos);
  return lt.tok._tag === "TPipe" && PIPE_BP >= minBp ? _Result_flatMap5(([right, p]) => Ok7({ left: EPipe(left, right, false, spanning(exprSpan(left), exprSpan(right))), p, matched: true }), parseAtomOrCall(toks, pos + 1, hooks)) : lt.tok._tag === "TTarrow" && FAST_PIPE_BP >= minBp ? _Result_flatMap5(([right, p]) => ((_v) => _v._tag === "ECall" ? (({ span: rightSpan }) => Ok7({ left: EPipe(left, right, true, spanning(exprSpan(left), rightSpan)), p, matched: true }))(_v) : errAt("fast pipe needs a call on the right, like `a -> f(b)`; use `|>` for a bare function or operator section, like `a |> f` or `a |> (+ 3)`", lt))(right), parseAtomOrCall(toks, pos + 1, hooks)) : composeAt(toks, pos) && COMPOSE_BP >= minBp ? _Result_flatMap5(([right, p]) => ((opSpan) => ((xRef) => ((innerCall) => ((outerCall) => ((fn) => Ok7({ left: fn, p, matched: true }))(ELambda([LPName("$x", None11)], outerCall, spanning(exprSpan(left), exprSpan(right)))))(ECall(right, [innerCall], None11, spanning(exprSpan(left), exprSpan(right)))))(ECall(left, [xRef], None11, spanning(exprSpan(left), opSpan))))(ERef("$x", opSpan)))({ start: lt.start, end: lt.start + 2 }), parseExprBp(toks, COMPOSE_BP + 1, pos + 2, hooks)) : isCmpTok(lt.tok) && !composeAt(toks, pos) && CMP_BP >= minBp ? tokAt(toks, pos + 1).tok._tag === "TRparen" ? Ok7({ left: sectionLeft(left, lt), p: pos + 1, matched: true }) : _Result_flatMap5(([right, p]) => ((opSpan) => ((inner) => ((result) => Ok7({ left: result, p, matched: true }))(lt.tok._tag === "TNeq" ? ECall(ERef("not", opSpan), [inner], Some11("op"), spanning(exprSpan(left), exprSpan(right))) : inner))(mkBinCall(cmpFnName(lt.tok), opSpan, left, right)))(spanOf(lt)), parseExprBp(toks, CMP_BP + 1, pos + 1, hooks)) : (lt.tok._tag === "TAndand" || lt.tok._tag === "TOror") && (lt.tok._tag === "TAndand" ? AND_BP : OR_BP) >= minBp ? ((bp) => ((fnName) => binCallOrLeftSection(toks, left, lt, pos, bp, fnName, hooks))(lt.tok._tag === "TAndand" ? "and" : "or"))(lt.tok._tag === "TAndand" ? AND_BP : OR_BP) : lt.tok._tag === "TConcat" && CONCAT_BP >= minBp ? binCallOrLeftSection(toks, left, lt, pos, CONCAT_BP, "concat", hooks) : lt.tok._tag === "TBacktick" && BACKTICK_BP >= minBp ? _Result_flatMap5(([fnExpr, p1]) => _Result_flatMap5((p2) => _Result_flatMap5(([right, p3]) => Ok7({ left: ECall(fnExpr, [left, right], None11, spanning(exprSpan(left), exprSpan(right))), p: p3, matched: true }), parseExprBp(toks, BACKTICK_BP + 1, p2, hooks)), expectTok(TBacktick, toks, p1)), parseAtomOrCall(toks, pos + 1, hooks)) : (lt.tok._tag === "TPlus" || lt.tok._tag === "TMinus") && ADD_BP >= minBp ? ((fnName) => binCallOrLeftSection(toks, left, lt, pos, ADD_BP, fnName, hooks))(lt.tok._tag === "TPlus" ? "add" : "sub") : (lt.tok._tag === "TStar" || (lt.tok._tag === "TSlash" || lt.tok._tag === "TPercent")) && MUL_BP >= minBp ? ((fnName) => binCallOrLeftSection(toks, left, lt, pos, MUL_BP, fnName, hooks))(lt.tok._tag === "TStar" ? "mul" : lt.tok._tag === "TSlash" ? "div" : "mod") : Ok7({ left, p: pos, matched: false });
};
var infixLoop = (toks, minBp, left, pos, hooks) => _Result_flatMap5((res) => res.matched ? infixLoop(toks, minBp, res.left, res.p, hooks) : Ok7(_tuple7(res.left, res.p)), parseInfix(toks, minBp, left, pos, hooks));
var ternaryTail = (toks, cond, pos, hooks) => tokAt(toks, pos).tok._tag === "TQuestion" ? _Result_flatMap5(([thenE, p1]) => _Result_flatMap5((p2) => _Result_flatMap5(([elseE, p3]) => Ok7(_tuple7(ETernary(cond, thenE, elseE, spanning(exprSpan(cond), exprSpan(elseE))), p3)), parseExpr$(toks, p2, hooks)), expectTok(TColon, toks, p1)), parseExpr$(toks, pos + 1, hooks)) : Ok7(_tuple7(cond, pos));
var parseExprBp = (toks, minBp, pos, hooks) => {
  const $match = tokAt(toks, pos).tok;
  switch ($match._tag) {
    case "TLet": {
      return parseLetIn(toks, pos, hooks);
    }
    default: {
      return minBp === 0 && looksLikeLambda(toks, pos) ? parseLambda(toks, pos, hooks) : _Result_flatMap5(([left, p]) => _Result_flatMap5(([left2, p2]) => minBp === 0 ? ternaryTail(toks, left2, p2, hooks) : Ok7(_tuple7(left2, p2)), infixLoop(toks, minBp, left, p, hooks)), parseAtomOrCall(toks, pos, hooks));
    }
  }
};
var parseExpr$ = (toks, pos, hooks) => parseExprBp(toks, 0, pos, hooks);
var parseExpr = _curry12(3, parseExpr$);
var CPPos = (value) => ({ _tag: "CPPos", value });
var CPLab = _curry12(3, (name, value, labelSpan) => ({ _tag: "CPLab", name, value, labelSpan }));
var parseCallPart$ = (toks, pos, hooks) => tokAt(toks, pos).tok._tag === "TTilde" ? _Result_flatMap5(([nm, p]) => tokAt(toks, p).tok._tag === "TEq" ? _Result_map5(([v, k]) => _tuple7(CPLab(nm.name, v, nm.span), k), parseExpr$(toks, p + 1, hooks)) : Ok7(_tuple7(CPLab(nm.name, ERef(nm.name, nm.span), nm.span), p)), expectLabel(toks, pos + 1)) : _Result_map5(([v, k]) => _tuple7(CPPos(v), k), parseExpr$(toks, pos, hooks));
var parseCallPart = _curry12(3, parseCallPart$);
var callPartSpan = (p) => {
  const $match = p;
  switch ($match._tag) {
    case "CPPos": {
      const { value } = $match;
      return exprSpan(value);
    }
    case "CPLab": {
      const { value, labelSpan } = $match;
      return spanning(labelSpan, exprSpan(value));
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
var splitCallParts = (parts, positional, labeled) => ((_v) => _v.length === 0 ? Ok7(_tuple7(positional, labeled)) : _v.length >= 1 ? (([p, ...rest]) => ((_v) => _v._tag === "CPLab" ? splitCallParts(rest, positional, _Array_append9(p, labeled)) : _v._tag === "CPPos" ? (({ value }) => ((_v) => _v.length === 0 ? splitCallParts(rest, _Array_append9(value, positional), labeled) : errAt("labeled arguments must be a trailing group", callPartSpan(p)))(labeled))(_v) : (() => {
  throw new Error("non-exhaustive match");
})())(p))(_v) : (() => {
  throw new Error("non-exhaustive match");
})())(parts);
var labeledField = (p) => {
  const $match = p;
  switch ($match._tag) {
    case "CPLab": {
      const { name, value, labelSpan } = $match;
      return { name, nameSpan: labelSpan, value };
    }
    case "CPPos": {
      const { value } = $match;
      return { name: "", nameSpan: exprSpan(value), value };
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
var unionSpans = (parts, acc) => ((_v) => _v.length === 0 ? acc : _v.length >= 1 ? (([p, ...rest]) => unionSpans(rest, spanning(acc, callPartSpan(p))))(_v) : (() => {
  throw new Error("non-exhaustive match");
})())(parts);
var callArgsOf = (parts) => _Result_map5(([positional, labeled]) => ((_v) => _v.length === 0 ? _tuple7(positional, None11) : _v.length >= 1 ? (([first, ...rest]) => _tuple7(_Array_append9(ERecord(map6(labeledField, labeled), None11, unionSpans(rest, callPartSpan(first))), positional), Some11("labeled")))(_v) : (() => {
  throw new Error("non-exhaustive match");
})())(labeled), splitCallParts(parts, [], []));
var postfixLoop = (toks, e, pos, hooks) => {
  const $match = tokAt(toks, pos).tok;
  switch ($match._tag) {
    case "TLparen": {
      return _Result_flatMap5(([parts, p]) => _Result_flatMap5((p2) => _Result_flatMap5(([args, origin]) => postfixLoop(toks, ECall(e, args, origin, toEnd(exprSpan(e), toks, p2)), p2, hooks), callArgsOf(parts)), expectTok(TRparen, toks, p)), listUntilH(TRparen, parseCallPart, toks, pos + 1, hooks));
    }
    case "TDot": {
      return _Result_flatMap5(([id, p]) => postfixLoop(toks, EField(e, id.name, false, spanning(exprSpan(e), id.span)), p, hooks), expectLabel(toks, pos + 1));
    }
    default: {
      return Ok7(_tuple7(e, pos));
    }
  }
};
var parseAtomOrCall = (toks, pos, hooks) => {
  const lt = tokAt(toks, pos);
  return lt.tok._tag === "TMinus" || lt.tok._tag === "TBang" ? _Result_flatMap5(([operand, p]) => ((fnName) => Ok7(_tuple7(ECall(ERef(fnName, spanOf(lt)), [operand], Some11("op"), spanning(spanOf(lt), exprSpan(operand))), p)))(lt.tok._tag === "TMinus" ? "negate" : "not"), parseAtomOrCall(toks, pos + 1, hooks)) : _Result_flatMap5(([e, p]) => postfixLoop(toks, e, p, hooks), parseAtom(toks, pos, hooks));
};
var parseAtom = (toks, pos, hooks) => {
  const lt = tokAt(toks, pos);
  const sp = spanOf(lt);
  const $match = lt.tok;
  switch ($match._tag) {
    case "TSwitch": {
      return parseMatch(toks, pos, hooks);
    }
    case "TDo": {
      return parseDo(toks, pos, hooks);
    }
    case "TLoop": {
      return parseLoop(toks, pos, hooks);
    }
    case "TRecur": {
      return parseRecur(toks, pos, hooks);
    }
    case "TLbrace": {
      return parseRecord(toks, pos, hooks);
    }
    case "TLbracket": {
      return parseArr(toks, pos, hooks);
    }
    case "TAt": {
      return parseList(toks, pos, hooks);
    }
    case "THash": {
      return parseHash(toks, pos, hooks);
    }
    case "TTmplStart": {
      return parseInterp(toks, pos, hooks);
    }
    default: {
      return _Result_flatMap5((claimed) => ((_v) => _v._tag === "Some" ? (({ value: [e, p] }) => Ok7(_tuple7(e, p)))(_v) : _v._tag === "None" ? ((_v) => _v._tag === "TNum" ? (({ value, raw }) => Ok7(_tuple7(ENum(value, raw, sp), pos + 1)))(_v) : _v._tag === "TBool" ? (({ value }) => Ok7(_tuple7(EBool(value, sp), pos + 1)))(_v) : _v._tag === "TStr" ? (({ value }) => Ok7(_tuple7(EStr(value, sp), pos + 1)))(_v) : _v._tag === "TId" ? (({ value: name }) => Ok7(_tuple7(ERef(name, sp), pos + 1)))(_v) : _v._tag === "TLparen" ? ((nxt) => nxt.tok._tag === "TRparen" ? Ok7(_tuple7(EUnit(toEnd(sp, toks, pos + 2)), pos + 2)) : isSectionOp(nxt.tok) && nxt.tok._tag !== "TMinus" ? parseRightSection(toks, sp, pos + 1, hooks) : _Result_flatMap5(([first, p]) => tokAt(toks, p).tok._tag === "TComma" ? _Result_flatMap5(([elements, p2]) => _Result_flatMap5((p3) => Ok7(_tuple7(ETuple(elements, toEnd(sp, toks, p3)), p3)), expectTok(TRparen, toks, p2)), sepByH(parseExpr, toks, p + 1, [first], hooks)) : _Result_map5((p2) => _tuple7(first, p2), expectTok(TRparen, toks, p)), parseExpr$(toks, pos + 1, hooks)))(tokAt(toks, pos + 1)) : ((t) => errAt(`unexpected token ${tokName(t)}`, lt))(_v))(lt.tok) : (() => {
        throw new Error("non-exhaustive match");
      })())(claimed), runParseHooks(hooks, toks, pos, _curry12(2, (t, p) => parseExpr$(t, p, hooks))));
    }
  }
};
var parseInterpLoop = (toks, pos, start, acc, hooks) => _Result_flatMap5(([holeExpr, p]) => ((acc2) => ((lt) => ((_v) => _v._tag === "TTmplMid" ? (({ value }) => parseInterpLoop(toks, p + 1, start, _Array_append9(IPLit(value), acc2), hooks))(_v) : _v._tag === "TTmplEnd" ? (({ value }) => Ok7(_tuple7(EInterp(_Array_append9(IPLit(value), acc2), toEnd(start, toks, p + 1)), p + 1)))(_v) : ((t) => errAt(`expected \${...} to close, got ${tokName(t)}`, lt))(_v))(lt.tok))(tokAt(toks, p)))(_Array_append9(IPExpr(holeExpr), acc)), parseExpr$(toks, pos, hooks));
var parseInterp = (toks, pos, hooks) => {
  const lt = tokAt(toks, pos);
  const $match = lt.tok;
  switch ($match._tag) {
    case "TTmplStart": {
      const { value } = $match;
      return parseInterpLoop(toks, pos + 1, spanOf(lt), [IPLit(value)], hooks);
    }
    default: {
      const t = $match;
      return errAt(`expected tmplstart, got ${tokName(t)}`, lt);
    }
  }
};
var parseField$ = (toks, pos, hooks) => {
  const lt = tokAt(toks, pos);
  return _Result_flatMap5(([nm, p]) => tokAt(toks, p).tok._tag === "TColon" ? _Result_flatMap5(([value, p2]) => Ok7(_tuple7({ name: nm.name, nameSpan: nm.span, value }, p2)), parseExpr$(toks, p + 1, hooks)) : keywordText(lt.tok)._tag !== "None" ? errAt(`'${nm.name}' is a keyword \u2014 write '${nm.name}: <expr>'`, lt) : Ok7(_tuple7({ name: nm.name, nameSpan: nm.span, value: ERef(nm.name, nm.span) }, p)), expectLabel(toks, pos));
};
var parseField = _curry12(3, parseField$);
var parseRecord = (toks, pos, hooks) => {
  const start = spanOf(tokAt(toks, pos));
  return _Result_flatMap5((p) => tokAt(toks, p).tok._tag === "TSpread" ? _Result_flatMap5(([spreadExpr, p1]) => _Result_flatMap5((p2) => _Result_flatMap5(([fields, p3]) => _Result_flatMap5((p4) => Ok7(_tuple7(ERecord(fields, Some11(spreadExpr), toEnd(start, toks, p4)), p4)), expectTok(TRbrace, toks, p3)), listUntilH(TRbrace, parseField, toks, p2, hooks)), tokAt(toks, p1).tok._tag === "TRbrace" ? Ok7(p1) : expectTok(TComma, toks, p1)), parseExpr$(toks, p + 1, hooks)) : _Result_flatMap5(([fields, p1]) => _Result_flatMap5((p2) => Ok7(_tuple7(ERecord(fields, None11, toEnd(start, toks, p2)), p2)), expectTok(TRbrace, toks, p1)), listUntilH(TRbrace, parseField, toks, p, hooks)), expectTok(TLbrace, toks, pos));
};
var parseSeqElem$ = (toks, pos, hooks) => tokAt(toks, pos).tok._tag === "TSpread" ? _Result_flatMap5(([ex, p]) => Ok7(_tuple7(SESpread(ex), p)), parseExpr$(toks, pos + 1, hooks)) : _Result_flatMap5(([ex, p]) => Ok7(_tuple7(SEExpr(ex), p)), parseExpr$(toks, pos, hooks));
var parseSeqElem = _curry12(3, parseSeqElem$);
var parseArr = (toks, pos, hooks) => {
  const start = spanOf(tokAt(toks, pos));
  return _Result_flatMap5((p) => _Result_flatMap5(([elements, p2]) => _Result_flatMap5((p3) => Ok7(_tuple7(EArr(elements, toEnd(start, toks, p3)), p3)), expectTok(TRbracket, toks, p2)), listUntilH(TRbracket, parseSeqElem, toks, p, hooks)), expectTok(TLbracket, toks, pos));
};
var parseList = (toks, pos, hooks) => {
  const start = spanOf(tokAt(toks, pos));
  return _Result_flatMap5((p) => _Result_flatMap5((p1) => _Result_flatMap5(([elements, p2]) => _Result_flatMap5((p3) => Ok7(_tuple7(EList(elements, toEnd(start, toks, p3)), p3)), expectTok(TRbrace, toks, p2)), listUntilH(TRbrace, parseSeqElem, toks, p1, hooks)), expectTok(TLbrace, toks, p)), expectTok(TAt, toks, pos));
};
var parseMapEntry$ = (toks, pos, hooks) => _Result_flatMap5(([key, p]) => _Result_flatMap5((p2) => _Result_flatMap5(([value, p3]) => Ok7(_tuple7({ key, value }, p3)), parseExpr$(toks, p2, hooks)), expectTok(TColon, toks, p)), parseExpr$(toks, pos, hooks));
var parseMapEntry = _curry12(3, parseMapEntry$);
var parseHash = (toks, pos, hooks) => {
  const start = spanOf(tokAt(toks, pos));
  return _Result_flatMap5((p) => _Result_flatMap5((p1) => tokAt(toks, p1).tok._tag === "TRbrace" ? _Result_flatMap5((p2) => Ok7(_tuple7(EMap([], toEnd(start, toks, p2)), p2)), expectTok(TRbrace, toks, p1)) : tokAt(toks, p1).tok._tag === "TSpread" ? _Result_flatMap5(([elements, p2]) => _Result_flatMap5((p3) => Ok7(_tuple7(ESet(elements, toEnd(start, toks, p3)), p3)), expectTok(TRbrace, toks, p2)), listUntilH(TRbrace, parseSeqElem, toks, p1, hooks)) : _Result_flatMap5(([first, p2]) => tokAt(toks, p2).tok._tag === "TColon" ? _Result_flatMap5((p3) => _Result_flatMap5(([value, p4]) => _Result_flatMap5(([rest, p5]) => _Result_flatMap5((p6) => Ok7(_tuple7(EMap(_Array_prepend4({ key: first, value }, rest), toEnd(start, toks, p6)), p6)), expectTok(TRbrace, toks, p5)), tokAt(toks, p4).tok._tag === "TComma" ? listUntilH(TRbrace, parseMapEntry, toks, p4 + 1, hooks) : Ok7(_tuple7([], p4))), parseExpr$(toks, p3, hooks)), expectTok(TColon, toks, p2)) : _Result_flatMap5(([rest, p3]) => _Result_flatMap5((p4) => Ok7(_tuple7(ESet(_Array_prepend4(SEExpr(first), rest), toEnd(start, toks, p4)), p4)), expectTok(TRbrace, toks, p3)), tokAt(toks, p2).tok._tag === "TComma" ? listUntilH(TRbrace, parseSeqElem, toks, p2 + 1, hooks) : Ok7(_tuple7([], p2))), parseExpr$(toks, p1, hooks)), expectTok(TLbrace, toks, p)), expectTok(THash, toks, pos));
};
var parseGuard = (toks, pos, hooks) => ((_v) => _v._tag === "TId" && _v.value === "when" ? _Result_map5(([g, p]) => _tuple7(Some11(g), p), parseExpr$(toks, pos + 1, hooks)) : Ok7(_tuple7(None11, pos)))(tokAt(toks, pos).tok);
var patSpan = (p) => {
  const $match = p;
  switch ($match._tag) {
    case "PWild": {
      const { span: sp } = $match;
      return sp;
    }
    case "PUnit": {
      const { span: sp } = $match;
      return sp;
    }
    case "PBind": {
      const { span: sp } = $match;
      return sp;
    }
    case "PAs": {
      const { span: sp } = $match;
      return sp;
    }
    case "PLit": {
      const { span: sp } = $match;
      return sp;
    }
    case "PBool": {
      const { span: sp } = $match;
      return sp;
    }
    case "PStr": {
      const { span: sp } = $match;
      return sp;
    }
    case "PTuple": {
      const { span: sp } = $match;
      return sp;
    }
    case "PRecord": {
      const { span: sp } = $match;
      return sp;
    }
    case "PCtor": {
      const { span: sp } = $match;
      return sp;
    }
    case "PArr": {
      const { span: sp } = $match;
      return sp;
    }
    case "PList": {
      const { span: sp } = $match;
      return sp;
    }
    case "POr": {
      const { span: sp } = $match;
      return sp;
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
var altsLoop = (toks, pos, acc, lastSpan) => tokAt(toks, pos).tok._tag === "TBar" ? _Result_flatMap5(([alt, p1]) => altsLoop(toks, p1, _Array_append9(alt, acc), patSpan(alt)), parsePattern$(toks, pos + 1)) : Ok7(_tuple7(acc, pos, lastSpan));
var armsLoop = (toks, pos, acc, hooks) => tokAt(toks, pos).tok._tag === "TBar" ? _Result_flatMap5(([first, p1]) => _Result_flatMap5(([alts, p2, lastSpan]) => ((pattern) => _Result_flatMap5(([guard, p3]) => _Result_flatMap5((p4) => _Result_flatMap5(([body, p5]) => armsLoop(toks, p5, _Array_append9({ pattern, guard, body }, acc), hooks), parseExpr$(toks, p4, hooks)), expectTok(TArrow, toks, p3)), parseGuard(toks, p2, hooks)))(length9(alts) === 1 ? first : POr(alts, spanning(patSpan(first), lastSpan))), altsLoop(toks, p1, [first], patSpan(first))), parsePattern$(toks, pos + 1)) : Ok7(_tuple7(acc, pos));
var parseDo = (toks, pos, hooks) => {
  const start = spanOf(tokAt(toks, pos));
  return _Result_flatMap5((p) => parseDoBlockFrom(toks, start, p, hooks), expectTok(TDo, toks, pos));
};
var parseDoBlock = (toks, pos, hooks) => parseDoBlockFrom(toks, spanOf(tokAt(toks, pos)), pos, hooks);
var parseDoBlockFrom = (toks, start, pos, hooks) => _Result_flatMap5((p1) => tokAt(toks, p1).tok._tag === "TRbrace" ? errAt("do block needs a final expression", tokAt(toks, p1)) : _Result_flatMap5(([exprs, p2]) => tokAt(toks, p2).tok._tag === "TSemi" ? errAt("do block cannot end with a semicolon", tokAt(toks, p2)) : _Result_flatMap5((p3) => Ok7(_tuple7(EDo(exprs, toEnd(start, toks, p3)), p3)), expectTok(TRbrace, toks, p2)), parseDoExprs(toks, p1, [], hooks)), expectTok(TLbrace, toks, pos));
var parseDoExprs = (toks, pos, acc, hooks) => _Result_flatMap5(([expr, p]) => ((next) => tokAt(toks, p).tok._tag === "TSemi" ? parseDoExprs(toks, p + 1, next, hooks) : Ok7(_tuple7(next, p)))(_Array_append9(expr, acc)), parseExpr$(toks, pos, hooks));
var parseLoop = (toks, pos, hooks) => {
  const start = spanOf(tokAt(toks, pos));
  return _Result_flatMap5((p) => _Result_flatMap5((p1) => _Result_flatMap5(([params, p2]) => _Result_flatMap5((p3) => _Result_flatMap5((p4) => _Result_flatMap5(([body, p5]) => _Result_map5((p6) => _tuple7(ELoop(params, body, toEnd(start, toks, p6)), p6), expectTok(TRbrace, toks, p5)), parseExpr$(toks, p4, hooks)), expectTok(TLbrace, toks, p3)), expectTok(TRparen, toks, p2)), loopParamsLoop(toks, p1, [], hooks)), expectTok(TLparen, toks, p)), expectTok(TLoop, toks, pos));
};
var loopParamsLoop = (toks, pos, acc, hooks) => _Result_flatMap5(([id, pid]) => _Result_flatMap5((p) => _Result_flatMap5(([init, p1]) => ((next) => ((_v) => _v._tag === "TComma" ? loopParamsLoop(toks, p1 + 1, next, hooks) : Ok7(_tuple7(next, p1)))(tokAt(toks, p1).tok))(_Array_append9({ name: id.name, nameSpan: id.span, init }, acc)), parseExpr$(toks, p, hooks)), expectTok(TEq, toks, pid)), expectId$(toks, pos));
var parseRecur = (toks, pos, hooks) => {
  const start = spanOf(tokAt(toks, pos));
  return _Result_flatMap5((p) => _Result_flatMap5((p1) => ((_v) => _v._tag === "TRparen" ? Ok7(_tuple7(ERecur([], toEnd(start, toks, p1 + 1)), p1 + 1)) : _Result_flatMap5(([args, p2]) => _Result_map5((p3) => _tuple7(ERecur(args, toEnd(start, toks, p3)), p3), expectTok(TRparen, toks, p2)), sepByH(parseExpr, toks, p1, [], hooks)))(tokAt(toks, p1).tok), expectTok(TLparen, toks, p)), expectTok(TRecur, toks, pos));
};
var parseMatch = (toks, pos, hooks) => {
  const start = spanOf(tokAt(toks, pos));
  return _Result_flatMap5((p) => _Result_flatMap5(([scrutinee, p1]) => _Result_flatMap5((p2) => _Result_flatMap5(([arms, p3]) => ((_v) => _v === 0 ? errAt("switch needs at least one | arm", tokAt(toks, p3)) : _Result_map5((p4) => _tuple7(EMatch(scrutinee, arms, toEnd(start, toks, p4)), p4), expectTok(TRbrace, toks, p3)))(length9(arms)), armsLoop(toks, p2, [], hooks)), expectTok(TLbrace, toks, p1)), parseExpr$(toks, p, hooks)), expectTok(TSwitch, toks, pos));
};
var parseCtorArgs = (toks, ctor, ns, nameSpan, pos) => tokAt(toks, pos).tok._tag === "TLparen" ? _Result_flatMap5(([args, p]) => _Result_flatMap5((p2) => Ok7(_tuple7(PCtor(ctor, args, ns, toEnd(nameSpan, toks, p2)), p2)), expectTok(TRparen, toks, p)), listUntil(TRparen, parsePattern, toks, pos + 1)) : Ok7(_tuple7(PCtor(ctor, [], ns, toEnd(nameSpan, toks, pos)), pos));
var parsePatternAtom = (toks, pos) => {
  const lt = tokAt(toks, pos);
  const sp = spanOf(lt);
  return ((_v) => _v._tag === "TNum" ? (({ value, raw }) => Ok7(_tuple7(PLit2(value, raw, sp), pos + 1)))(_v) : _v._tag === "TBool" ? (({ value }) => Ok7(_tuple7(PBool(value, sp), pos + 1)))(_v) : _v._tag === "TStr" ? (({ value }) => Ok7(_tuple7(PStr(value, sp), pos + 1)))(_v) : _v._tag === "TLparen" ? tokAt(toks, pos + 1).tok._tag === "TRparen" ? Ok7(_tuple7(PUnit(toEnd(sp, toks, pos + 2)), pos + 2)) : _Result_flatMap5(([elems, p]) => _Result_flatMap5((p2) => Ok7(((_v) => _v.length === 1 ? (([single]) => _tuple7(single, p2))(_v) : ((many) => _tuple7(PTuple(many, toEnd(sp, toks, p2)), p2))(_v))(elems)), expectTok(TRparen, toks, p)), sepBy(parsePattern, toks, pos + 1, [])) : _v._tag === "TLbrace" ? _Result_flatMap5(([fields, p]) => _Result_flatMap5((p2) => Ok7(_tuple7(PRecord(fields, toEnd(sp, toks, p2)), p2)), expectTok(TRbrace, toks, p)), listUntil(TRbrace, parsePatField, toks, pos + 1)) : _v._tag === "TLbracket" ? parseArrPattern(toks, pos) : _v._tag === "TAt" ? parseListPattern(toks, pos) : _v._tag === "TId" && _v.value === "_" ? Ok7(_tuple7(PWild(sp), pos + 1)) : _v._tag === "TId" ? (({ value: name }) => tokAt(toks, pos + 1).tok._tag === "TDot" ? _Result_flatMap5(([c, p1]) => isUpper(c.name) ? parseCtorArgs(toks, c.name, Some11(name), sp, p1) : errAt(`expected constructor after '${name}.', got '${c.name}'`, tokAt(toks, p1)), expectId$(toks, pos + 2)) : isUpper(name) ? parseCtorArgs(toks, name, None11, sp, pos + 1) : Ok7(_tuple7(PBind(name, sp), pos + 1)))(_v) : ((t) => errAt(`unexpected token in pattern: ${tokName(t)}`, lt))(_v))(lt.tok);
};
var parsePattern$ = (toks, pos) => _Result_flatMap5(([pat, p]) => ((_v) => _v._tag === "TId" && _v.value === "as" ? _Result_flatMap5(([nm, p2]) => Ok7(_tuple7(PAs(pat, nm.name, nm.span, spanning(patSpan(pat), nm.span)), p2)), expectId$(toks, p + 1)) : Ok7(_tuple7(pat, p)))(tokAt(toks, p).tok), parsePatternAtom(toks, pos));
var parsePattern = _curry12(2, parsePattern$);
var restOk = (rest) => ((_v) => _v._tag === "None" ? true : _v._tag === "Some" && _v.value._tag === "PBind" ? true : _v._tag === "Some" && _v.value._tag === "PWild" ? true : _v._tag === "Some" ? false : (() => {
  throw new Error("non-exhaustive match");
})())(rest);
var patElemsLoop = (toks, pos, acc) => {
  const $match = tokAt(toks, pos).tok;
  switch ($match._tag) {
    case "TSpread": {
      return _Result_flatMap5(([rest, p]) => Ok7(_tuple7(acc, Some11(rest), p)), parsePattern$(toks, pos + 1));
    }
    default: {
      return _Result_flatMap5(([pat, p]) => ((elems) => tokAt(toks, p).tok._tag === "TComma" ? patElemsLoop(toks, p + 1, elems) : Ok7(_tuple7(elems, None11, p)))(_Array_append9(pat, acc)), parsePattern$(toks, pos));
    }
  }
};
var parseArrPattern = (toks, pos) => {
  const start = spanOf(tokAt(toks, pos));
  return _Result_flatMap5((p) => tokAt(toks, p).tok._tag === "TRbracket" ? Ok7(_tuple7(PArr([], None11, toEnd(start, toks, p + 1)), p + 1)) : _Result_flatMap5(([elems, rest, p2]) => restOk(rest) ? _Result_map5((p3) => _tuple7(PArr(elems, rest, toEnd(start, toks, p3)), p3), expectTok(TRbracket, toks, p2)) : errAt("list `...` rest must bind a name or `_`", tokAt(toks, p2)), patElemsLoop(toks, p, [])), expectTok(TLbracket, toks, pos));
};
var parseListPattern = (toks, pos) => {
  const start = spanOf(tokAt(toks, pos));
  return _Result_flatMap5((p) => _Result_flatMap5((p1) => tokAt(toks, p1).tok._tag === "TRbrace" ? Ok7(_tuple7(PList([], None11, toEnd(start, toks, p1 + 1)), p1 + 1)) : _Result_flatMap5(([elems, rest, p2]) => restOk(rest) ? _Result_map5((p3) => _tuple7(PList(elems, rest, toEnd(start, toks, p3)), p3), expectTok(TRbrace, toks, p2)) : errAt("list `...` rest must bind a name or `_`", tokAt(toks, p2)), patElemsLoop(toks, p1, [])), expectTok(TLbrace, toks, p)), expectTok(TAt, toks, pos));
};
var parsePatField$ = (toks, pos) => {
  const lt = tokAt(toks, pos);
  return _Result_flatMap5(([nm, p]) => tokAt(toks, p).tok._tag === "TColon" ? _Result_flatMap5(([pat, p2]) => Ok7(_tuple7({ label: nm.name, labelSpan: nm.span, pat }, p2)), parsePattern$(toks, p + 1)) : keywordText(lt.tok)._tag !== "None" ? errAt(`'${nm.name}' is a keyword \u2014 write '${nm.name}: <pattern>'`, lt) : Ok7(_tuple7({ label: nm.name, labelSpan: nm.span, pat: PBind(nm.name, nm.span) }, p)), expectLabel(toks, pos));
};
var parsePatField = _curry12(2, parsePatField$);
var parseTypeAtom = (toks, pos) => {
  const lt = tokAt(toks, pos);
  const sp = spanOf(lt);
  const $match = lt.tok;
  switch ($match._tag) {
    case "TLparen": {
      return tokAt(toks, pos + 1).tok._tag === "TRparen" ? Ok7(_tuple7(TyName("unit", toEnd(sp, toks, pos + 2)), pos + 2)) : _Result_flatMap5(([inner, p]) => tokAt(toks, p).tok._tag === "TComma" ? _Result_flatMap5(([elems, p2]) => _Result_flatMap5((p3) => Ok7(_tuple7(TyTuple(elems, toEnd(sp, toks, p3)), p3)), expectTok(TRparen, toks, p2)), sepBy(parseTypeExpr, toks, p + 1, [inner])) : _Result_map5((p2) => _tuple7(inner, p2), expectTok(TRparen, toks, p)), parseTypeExpr$(toks, pos + 1));
    }
    case "TLbracket": {
      return _Result_flatMap5(([elem, p]) => _Result_flatMap5((p2) => Ok7(_tuple7(TyList(elem, toEnd(sp, toks, p2)), p2)), expectTok(TRbracket, toks, p)), parseTypeExpr$(toks, pos + 1));
    }
    case "TStr": {
      const { value } = $match;
      return Ok7(_tuple7(TyLit(value, sp), pos + 1));
    }
    default: {
      return _Result_flatMap5(([nm, p]) => isUpper(nm.name) && tokAt(toks, p).tok._tag === "TDot" ? _Result_flatMap5(([q, p2]) => isUpper(q.name) ? Ok7(_tuple7(TyQual(nm.name, q.name, q.span, [], spanning(nm.span, q.span)), p2)) : errAt(`a type variable cannot be qualified; expected a constructor after '${nm.name}.', got '${q.name}'`, tokAt(toks, p2)), expectId$(toks, p + 1)) : Ok7(_tuple7(TyName(nm.name, nm.span), p)), expectId$(toks, pos));
    }
  }
};
var startsTypeAtom = (t) => {
  const $match = t;
  switch ($match._tag) {
    case "TId": {
      return true;
    }
    case "TLparen": {
      return true;
    }
    case "TLbracket": {
      return true;
    }
    case "TStr": {
      return true;
    }
    default: {
      return false;
    }
  }
};
var legacyTypeArgsLoop = (toks, pos, acc, lastSp) => startsTypeAtom(tokAt(toks, pos).tok) ? _Result_flatMap5(([a, p]) => legacyTypeArgsLoop(toks, p, _Array_append9(a, acc), Some11(tySpan(a))), parseTypeAtom(toks, pos)) : Ok7(_tuple7(acc, lastSp, pos));
var parseTypeApp = (toks, pos) => _Result_flatMap5(([head, p]) => ((_v) => _v._tag === "TyName" && (({ name, span: sp }) => isUpper(name))(_v) ? (({ name, span: sp }) => tokAt(toks, p).tok._tag === "TLt" ? _Result_flatMap5(([args, p1]) => _Result_flatMap5((p2) => Ok7(_tuple7(TyApp(name, args, toEnd(sp, toks, p2)), p2)), expectTok(TGt, toks, p1)), listUntil(TGt, parseTypeExpr, toks, p + 1)) : _Result_flatMap5(([args, lastSp, p2]) => Ok7(_Option_match11(lastSp, () => _tuple7(head, p2), (ls) => _tuple7(TyApp(name, args, spanning(sp, ls)), p2))), legacyTypeArgsLoop(toks, p, [], None11)))(_v) : _v._tag === "TyQual" ? (({ alias, name: nm, nameSpan, span: sp }) => tokAt(toks, p).tok._tag === "TLt" ? _Result_flatMap5(([args, p1]) => _Result_flatMap5((p2) => Ok7(_tuple7(TyQual(alias, nm, nameSpan, args, toEnd(sp, toks, p2)), p2)), expectTok(TGt, toks, p1)), listUntil(TGt, parseTypeExpr, toks, p + 1)) : _Result_flatMap5(([args, lastSp, p2]) => Ok7(_Option_match11(lastSp, () => _tuple7(head, p2), (ls) => _tuple7(TyQual(alias, nm, nameSpan, args, spanning(sp, ls)), p2))), legacyTypeArgsLoop(toks, p, [], None11)))(_v) : Ok7(_tuple7(head, p)))(head), parseTypeAtom(toks, pos));
var parseTypeUnionRest = (toks, pos, acc, lastSp) => tokAt(toks, pos).tok._tag === "TBar" ? _Result_flatMap5(([m, p]) => parseTypeUnionRest(toks, p, _Array_append9(m, acc), tySpan(m)), parseTypeApp(toks, pos + 1)) : Ok7(_tuple7(acc, lastSp, pos));
var parseTypeUnion = (toks, pos) => _Result_flatMap5(([first, p]) => tokAt(toks, p).tok._tag === "TBar" ? _Result_flatMap5(([members, lastSp, p2]) => Ok7(_tuple7(TyUnion(members, spanning(tySpan(first), lastSp)), p2)), parseTypeUnionRest(toks, p, [first], tySpan(first))) : Ok7(_tuple7(first, p)), parseTypeApp(toks, pos));
var parseTypeExpr$ = (toks, pos) => _Result_flatMap5(([from, p]) => tokAt(toks, p).tok._tag === "TTarrow" ? _Result_flatMap5(([to, p2]) => Ok7(_tuple7(TyArrow(from, to, spanning(tySpan(from), tySpan(to))), p2)), parseTypeExpr$(toks, p + 1)) : Ok7(_tuple7(from, p)), parseTypeUnion(toks, pos));
var parseTypeExpr = _curry12(2, parseTypeExpr$);
var parseCtorField$ = (toks, pos) => {
  const isLabel = ((_v) => _v._tag === "TId" ? tokAt(toks, pos + 1).tok._tag === "TColon" : false)(tokAt(toks, pos).tok);
  return isLabel ? _Result_flatMap5(([nm, p]) => _Result_flatMap5(([t, p2]) => Ok7(_tuple7({ name: Some11(nm.name), fieldType: t }, p2)), parseTypeExpr$(toks, p + 1)), expectId$(toks, pos)) : _Result_map5(([t, p]) => _tuple7({ name: None11, fieldType: t }, p), parseTypeExpr$(toks, pos));
};
var parseCtorField = _curry12(2, parseCtorField$);
var parseAttr = (name, toks, pos) => _Result_flatMap5((p) => _Result_flatMap5(([id, p1]) => id.name !== name ? errAt(`expected \`@${name}\`, found \`@${id.name}\``, tokAt(toks, p)) : _Result_flatMap5((p2) => _Result_flatMap5(([lit, p3]) => _Result_flatMap5((p4) => Ok7(_tuple7(lit, p4)), expectTok(TRparen, toks, p3)), expectStr(toks, p2)), expectTok(TLparen, toks, p1)), expectId$(toks, p)), expectTok(TAt, toks, pos));
var parseCtor = (toks, pos) => {
  const tagged = tokAt(toks, pos).tok._tag === "TAt";
  return _Result_flatMap5(([lit, p0]) => _Result_flatMap5(([nm, p]) => ((tagLit) => tokAt(toks, p).tok._tag === "TLparen" ? _Result_flatMap5(([fields, p2]) => _Result_flatMap5((p3) => Ok7(_tuple7({ name: nm.name, fields, tagKey: "_tag", tagLit, span: toEnd(nm.span, toks, p3) }, p3)), expectTok(TRparen, toks, p2)), listUntil(TRparen, parseCtorField, toks, p + 1)) : Ok7(_tuple7({ name: nm.name, fields: [], tagKey: "_tag", tagLit, span: nm.span }, p)))(tagged ? lit : nm.name), expectId$(toks, p0)), tagged ? parseAttr("as", toks, pos) : Ok7(_tuple7("", pos)));
};
var ctorsLoop = (toks, pos, acc) => _Result_flatMap5(([c, p]) => ((cs) => tokAt(toks, p).tok._tag === "TBar" ? ctorsLoop(toks, p + 1, cs) : Ok7(_tuple7(cs, p)))(_Array_append9(c, acc)), parseCtor(toks, pos));
var parseAliasField$ = (toks, pos) => tokAt(toks, pos).tok._tag === "TSpread" ? _Result_flatMap5(([t, p]) => Ok7(_tuple7({ name: "", nameSpan: tySpan(t), fieldType: t, optional: false, spread: true }, p)), parseTypeApp(toks, pos + 1)) : _Result_flatMap5(([nm, p]) => ((optional) => ((p1) => _Result_flatMap5((p2) => _Result_flatMap5(([t, p3]) => Ok7(_tuple7({ name: nm.name, nameSpan: nm.span, fieldType: t, optional, spread: false }, p3)), parseTypeExpr$(toks, p2)), expectTok(TColon, toks, p1)))(optional ? p + 1 : p))(tokAt(toks, p).tok._tag === "TQuestion"), expectLabel(toks, pos));
var parseAliasField = _curry12(2, parseAliasField$);
var parseAliasBody = (toks, pos) => _Result_flatMap5((p) => _Result_flatMap5(([fields, p2]) => _Result_flatMap5((p3) => Ok7(_tuple7(fields, p3)), expectTok(TRbrace, toks, p2)), listUntil(TRbrace, parseAliasField, toks, p)), expectTok(TLbrace, toks, pos));
var typeParamsLoop = _curry12(3, (toks, pos, acc) => {
  const $match = tokAt(toks, pos).tok;
  switch ($match._tag) {
    case "TId": {
      const { value: name } = $match;
      return typeParamsLoop(toks, pos + 1, _Array_append9(name, acc));
    }
    default: {
      return Ok7(_tuple7(acc, pos));
    }
  }
});
var parseTypeParams = (toks, pos) => tokAt(toks, pos).tok._tag === "TLt" ? _Result_flatMap5(([names, p]) => _Result_map5((p2) => _tuple7(map6((n) => n.name, names), p2), expectTok(TGt, toks, p)), listUntil(TGt, expectId, toks, pos + 1)) : typeParamsLoop(toks, pos, []);
var startsTypeSynonym = (t) => {
  const $match = t;
  switch ($match._tag) {
    case "TStr": {
      return true;
    }
    case "TLparen": {
      return true;
    }
    case "TLbracket": {
      return true;
    }
    default: {
      return false;
    }
  }
};
var parseType = (toks, pos) => {
  const start = spanOf(tokAt(toks, pos));
  return _Result_flatMap5((p) => _Result_flatMap5(([nm, p1]) => _Result_flatMap5(([params, p2]) => _Result_flatMap5((p3) => tokAt(toks, p3).tok._tag === "TLbrace" ? _Result_map5(([alias, p4]) => _tuple7(SType(nm.name, nm.span, params, [], Some11(alias), None11, false, None11, toEnd(start, toks, p4)), p4), parseAliasBody(toks, p3)) : startsTypeSynonym(tokAt(toks, p3).tok) ? _Result_flatMap5(([te, p4]) => Ok7(_tuple7(SType(nm.name, nm.span, params, [], None11, Some11(te), false, None11, toEnd(start, toks, p4)), p4)), parseTypeExpr$(toks, p3)) : ((afterBar) => _Result_map5(([ctors, p4]) => _tuple7(SType(nm.name, nm.span, params, ctors, None11, None11, false, None11, toEnd(start, toks, p4)), p4), ctorsLoop(toks, afterBar, [])))(tokAt(toks, p3).tok._tag === "TBar" ? p3 + 1 : p3), expectTok(TEq, toks, p2)), parseTypeParams(toks, p1)), expectId$(toks, p)), expectTok(TType, toks, pos));
};
var parseExtern = (toks, pos) => {
  const start = spanOf(tokAt(toks, pos));
  return _Result_flatMap5((p) => tokAt(toks, p).tok._tag === "TType" ? _Result_flatMap5((p1) => _Result_flatMap5(([nm, p2]) => Ok7(_tuple7(SType(nm.name, nm.span, [], [], None11, None11, false, None11, toEnd(start, toks, p2)), p2)), expectId$(toks, p1)), expectTok(TType, toks, p)) : _Result_flatMap5(([nm, p1]) => _Result_flatMap5(([params, p2]) => _Result_flatMap5((p3) => _Result_flatMap5(([t, p4]) => _Result_flatMap5((p5) => ((isCurried) => ((pConv) => ((nextTok) => eq7(nextTok, TId("global")) || eq7(nextTok, TId("send")) || eq7(nextTok, TId("get")) || eq7(nextTok, TId("set")) || eq7(nextTok, TId("new")) || eq7(nextTok, TId("variadic")) || eq7(nextTok, TId("get_index")) || eq7(nextTok, TId("set_index")) ? isCurried ? errAt("'curried' applies to a module extern, not a JS convention \u2014 give the host's module and export instead", tokAt(toks, pConv)) : eq7(nextTok, TId("get_index")) && arrowArity(t) !== 2 ? errAt("'get_index' needs a signature of two parameters, like Obj -> string -> number", tokAt(toks, pConv)) : eq7(nextTok, TId("set_index")) && arrowArity(t) !== 3 ? errAt("'set_index' needs a signature of three parameters, like Obj -> string -> number -> number", tokAt(toks, pConv)) : eq7(nextTok, TId("variadic")) && !isSpreadSig(t) ? errAt("'variadic' needs a signature of one list parameter, like [number] -> number", tokAt(toks, pConv)) : _Result_flatMap5(([convention, p6]) => ((isIndex) => _Result_flatMap5(([first, p7]) => ((hasSecond) => _Result_flatMap5(([second, p8]) => Ok7(_tuple7(SExtern(nm.name, nm.span, params, t, `mochi:${convention.name}:${first}`, second, false, false, None11, toEnd(start, toks, p8)), p8)), hasSecond ? expectStr(toks, p7) : Ok7(_tuple7("", p7))))(((_v) => _v._tag === "TStr" ? convention.name === "global" || convention.name === "new" || convention.name === "variadic" : false)(tokAt(toks, p7).tok)), isIndex ? Ok7(_tuple7("", p6)) : expectStr(toks, p6)))(convention.name === "get_index" || convention.name === "set_index"), expectId$(toks, pConv)) : _Result_flatMap5(([moduleName, p6]) => _Result_flatMap5(([importedName, p7]) => Ok7(_tuple7(SExtern(nm.name, nm.span, params, t, moduleName, importedName, isCurried, false, None11, toEnd(start, toks, p7)), p7)), expectStr(toks, p6)), expectStr(toks, pConv)))(tokAt(toks, pConv).tok))(isCurried ? p5 + 1 : p5))(eq7(tokAt(toks, p5).tok, TId("curried"))), expectTok(TEq, toks, p4)), parseTypeExpr$(toks, p3)), expectTok(TColon, toks, p2)), tokAt(toks, p1).tok._tag === "TLt" ? _Result_flatMap5(([names, pParams]) => _Result_flatMap5((pAfter) => Ok7(_tuple7(map6((n) => n.name, names), pAfter)), expectTok(TGt, toks, pParams)), listUntil(TGt, expectId, toks, p1 + 1)) : Ok7(_tuple7([], p1))), expectId$(toks, p)), expectTok(TExtern, toks, pos));
};
var parseImportNs = _curry12(3, (toks, start, pos) => _Result_flatMap5(([asKw, p1]) => asKw.name === "as" ? _Result_flatMap5(([alias, p2]) => _Result_flatMap5(([kw, p3]) => kw.name === "from" ? _Result_map5(([path, p4]) => _tuple7(SImportNs(alias, path, toEnd(start, toks, p4)), p4), expectStr(toks, p3)) : errAt(`expected 'from' in import, got '${kw.name}'`, tokAt(toks, p3)), expectId$(toks, p2)), expectId$(toks, p1)) : errAt(`expected 'as' in namespace import, got '${asKw.name}'`, tokAt(toks, p1)), expectId$(toks, pos)));
var parseImport = (toks, pos) => {
  const start = spanOf(tokAt(toks, pos));
  return _Result_flatMap5((p) => tokAt(toks, p).tok._tag === "TStar" ? _Result_flatMap5((p1) => parseImportNs(toks, start, p1), expectTok(TStar, toks, p)) : _Result_flatMap5((p1) => _Result_flatMap5(([names, p2]) => _Result_flatMap5((p3) => _Result_flatMap5(([kw, p4]) => kw.name === "from" ? _Result_map5(([path, p5]) => _tuple7(SImport(names, path, toEnd(start, toks, p5)), p5), expectStr(toks, p4)) : errAt(`expected 'from' in import, got '${kw.name}'`, tokAt(toks, p4)), expectId$(toks, p3)), expectTok(TRbrace, toks, p2)), listUntil(TRbrace, expectId, toks, p1)), expectTok(TLbrace, toks, p)), expectTok(TImport, toks, pos));
};
var parseRecordDestructure = _curry12(5, (toks, start, pos, tmp, hooks) => {
  const openSp = spanOf(tokAt(toks, pos));
  return _Result_flatMap5((p) => _Result_flatMap5(([fields, p1]) => ((closeSp) => _Result_flatMap5((p2) => _Result_flatMap5((p3) => _Result_flatMap5(([value, p4]) => ((whole) => ((patSpan) => ((tmpName) => ((header) => ((access) => Ok7(_tuple7(_Array_prepend4(header, map6(access, fields)), p4, tmp + 1)))((f) => SLet(f.name, f.span, None11, EField(ERef(tmpName, f.span), f.name, false, f.span), false, None11, f.span)))(SLet(tmpName, patSpan, None11, value, false, None11, whole)))(`$d${show4(tmp)}`))(spanning(openSp, closeSp)))(toEnd(start, toks, p4)), parseExpr$(toks, p3, hooks)), expectTok(TEq, toks, p2)), expectTok(TRbrace, toks, p1)))(spanOf(tokAt(toks, p1))), listUntil(TRbrace, expectId, toks, p)), expectTok(TLbrace, toks, pos));
});
var parseLet = (toks, pos, tmp, hooks) => {
  const start = spanOf(tokAt(toks, pos));
  return _Result_flatMap5((p) => tokAt(toks, p).tok._tag === "TLbrace" ? parseRecordDestructure(toks, start, p, tmp, hooks) : _Result_flatMap5(([nm, p1]) => _Result_flatMap5(([annot, pA]) => _Result_flatMap5((p2) => _Result_flatMap5(([value, p3]) => Ok7(_tuple7([SLet(nm.name, nm.span, annot, value, false, None11, toEnd(start, toks, p3))], p3, tmp)), parseExpr$(toks, p2, hooks)), expectTok(TEq, toks, pA)), tokAt(toks, p1).tok._tag === "TColon" ? _Result_map5(([ty, p]) => _tuple7(Some11(ty), p), parseTypeExpr$(toks, p1 + 1)) : Ok7(_tuple7(None11, p1))), expectId$(toks, p)), expectTok(TLet, toks, pos));
};
var setLetMeta$ = (exported, doc, s) => {
  const $match = s;
  switch ($match._tag) {
    case "SLet": {
      const { name, nameSpan, annot, value, span } = $match;
      return SLet(name, nameSpan, annot, value, exported, doc, span);
    }
    default: {
      const other = $match;
      return other;
    }
  }
};
var setLetMeta = _curry12(3, setLetMeta$);
var setTypeMeta = (exported, doc, s) => {
  const $match = s;
  switch ($match._tag) {
    case "SType": {
      const { name, nameSpan, params, ctors, alias, aliasType, span } = $match;
      return SType(name, nameSpan, params, ctors, alias, aliasType, exported, doc, span);
    }
    default: {
      const other = $match;
      return other;
    }
  }
};
var setExternMeta = (exported, doc, s) => {
  const $match = s;
  switch ($match._tag) {
    case "SExtern": {
      const { name, nameSpan, params, typeExpr: t, module: m, imported: i, curried, span } = $match;
      return SExtern(name, nameSpan, params, t, m, i, curried, exported, doc, span);
    }
    case "SType": {
      const { name, nameSpan, params, ctors, alias, aliasType, span } = $match;
      return SType(name, nameSpan, params, ctors, alias, aliasType, exported, doc, span);
    }
    default: {
      const other = $match;
      return other;
    }
  }
};
var parseExprStmt = _curry12(4, (toks, pos, tmp, hooks) => {
  const start = tokAt(toks, pos);
  return _Result_flatMap5(([value, p]) => ((p2) => Ok7(_tuple7([SExpr(value, toEnd(spanOf(start), toks, p))], p2, tmp)))(tokAt(toks, p).tok._tag === "TSemi" ? p + 1 : p), parseExpr$(toks, pos, hooks));
});
var applyTag = _curry12(4, (key, doc, lt, stmts) => ((_v) => _v.length >= 1 && _v[0]._tag === "SType" ? (([{ name, nameSpan, params, ctors, alias, aliasType, exported, doc: d, span }, ...rest]) => length9(ctors) === 0 ? errAt("`@tag` applies to a variant type", lt) : Ok7(_Array_prepend4(SType(name, nameSpan, params, map6((c) => ({ name: c.name, fields: c.fields, tagKey: key, tagLit: c.tagLit, span: c.span }), ctors), alias, aliasType, exported, _Option_isSome2(doc) ? doc : d, spanning(spanOf(lt), span)), rest)))(_v) : errAt("`@tag` must precede a variant type", lt))(stmts));
var parseStmt = (toks, pos, tmp, hooks) => {
  const lt = tokAt(toks, pos);
  const doc = lt.doc;
  const $match = lt.tok;
  switch ($match._tag) {
    case "TImport": {
      return _Result_map5(([s, p]) => _tuple7([s], p, tmp), parseImport(toks, pos));
    }
    case "TAt": {
      return ((_v) => _v._tag === "TId" && _v.value === "tag" ? _Result_flatMap5(([key, p]) => _Result_flatMap5(([stmts, p2, tmp2]) => _Result_map5((out) => _tuple7(out, p2, tmp2), applyTag(key, doc, lt, stmts)), parseStmt(toks, p, tmp, hooks)), parseAttr("tag", toks, pos)) : parseExprStmt(toks, pos, tmp, hooks))(tokAt(toks, pos + 1).tok);
    }
    case "TExport": {
      const exportSp = spanOf(lt);
      const $match$ = tokAt(toks, pos + 1).tok;
      switch ($match$._tag) {
        case "TType": {
          return _Result_map5(([s, p]) => _tuple7([widenToExport(exportSp, setTypeMeta(true, doc, s))], p, tmp), parseType(toks, pos + 1));
        }
        case "TExtern": {
          return _Result_map5(([s, p]) => _tuple7([widenToExport(exportSp, setExternMeta(true, doc, s))], p, tmp), parseExtern(toks, pos + 1));
        }
        case "TLet": {
          return _Result_map5(([stmts, p, tmp2]) => _tuple7(widenHeadToExport(exportSp, map6(setLetMeta(true, doc), stmts)), p, tmp2), parseLet(toks, pos + 1, tmp, hooks));
        }
        default: {
          return errAt("`export` must precede let, type, or extern", tokAt(toks, pos + 1));
        }
      }
    }
    case "TType": {
      return _Result_map5(([s, p]) => _tuple7([setTypeMeta(false, doc, s)], p, tmp), parseType(toks, pos));
    }
    case "TExtern": {
      return _Result_map5(([s, p]) => _tuple7([setExternMeta(false, doc, s)], p, tmp), parseExtern(toks, pos));
    }
    case "TLet": {
      return _Result_map5(([stmts, p, tmp2]) => _tuple7(map6(setLetMeta(false, doc), stmts), p, tmp2), parseLet(toks, pos, tmp, hooks));
    }
    default: {
      return parseExprStmt(toks, pos, tmp, hooks);
    }
  }
};
var widenToExport = _curry12(2, (start, s) => {
  const $match = s;
  switch ($match._tag) {
    case "SLet": {
      const { name, nameSpan, annot, value, exported, doc, span } = $match;
      return SLet(name, nameSpan, annot, value, exported, doc, spanning(start, span));
    }
    case "SType": {
      const { name, nameSpan, params, ctors, alias, aliasType, exported, doc, span } = $match;
      return SType(name, nameSpan, params, ctors, alias, aliasType, exported, doc, spanning(start, span));
    }
    case "SExtern": {
      const { name, nameSpan, params, typeExpr, module, imported, curried, exported, doc, span } = $match;
      return SExtern(name, nameSpan, params, typeExpr, module, imported, curried, exported, doc, spanning(start, span));
    }
    default: {
      const other = $match;
      return other;
    }
  }
});
var widenHeadToExport = _curry12(2, (start, stmts) => ((_v) => _v.length >= 1 ? (([head, ...rest]) => _Array_prepend4(widenToExport(start, head), rest))(_v) : stmts)(stmts));
var isSyncTok = (t) => {
  const $match = t;
  switch ($match._tag) {
    case "TLet": {
      return true;
    }
    case "TType": {
      return true;
    }
    case "TExtern": {
      return true;
    }
    case "TImport": {
      return true;
    }
    case "TExport": {
      return true;
    }
    default: {
      return false;
    }
  }
};
var isOpener = (t) => t._tag === "TLparen" || t._tag === "TLbrace" || t._tag === "TLbracket";
var isCloser = (t) => t._tag === "TRparen" || t._tag === "TRbrace" || t._tag === "TRbracket";
var maxParseErrors = 100;
var resumeAt = (toks, pos, at) => pos + 1 < length9(toks) && tokAt(toks, pos).start < at ? resumeAt(toks, pos + 1, at) : pos;
var skipToSync = (toks, pos, depth) => {
  const t = tokAt(toks, pos).tok;
  return t._tag === "TEof" || depth === 0 && isSyncTok(t) ? pos : skipToSync(toks, pos + 1, isOpener(t) ? depth + 1 : isCloser(t) && depth > 0 ? depth - 1 : depth);
};
var recoverFrom = _curry12(4, (toks, before, failedAt, at) => {
  const resume = resumeAt(toks, before, at);
  const start = resume === before ? before + 1 : resume;
  const final = skipToSync(toks, start, 0);
  return { node: SError({ start: failedAt.start, end: tokAt(toks, final - 1).end }), pos: final };
});
var stmtsLoop = (toks, pos0, tmp0, acc0, diags0, hooks) => {
  let pos = pos0;
  let tmp = tmp0;
  let acc = acc0;
  let diags = diags0;
  while (true) {
    if (tokAt(toks, pos).tok._tag === "TEof") {
      return { stmts: acc, diagnostics: diags };
    } else {
      {
        const failedAt = tokAt(toks, pos);
        const _step = ((_v) => _v._tag === "Ok" ? (({ value: [stmts, p, tmp2] }) => p === pos ? ((r) => _recur5(r.pos, tmp, _Array_append9(r.node, acc), _Array_append9({ message: `unexpected token ${tokName(failedAt.tok)}`, start: failedAt.start, end: failedAt.end }, diags)))(recoverFrom(toks, pos, failedAt, failedAt.start)) : _recur5(p, tmp2, _Array_concat5(acc, stmts), diags))(_v) : _v._tag === "Err" ? (({ error: d }) => ((ds) => length9(ds) >= maxParseErrors ? _done5({ stmts: _Array_append9(SError({ start: failedAt.start, end: tokAt(toks, length9(toks) - 1).end }), acc), diagnostics: _Array_append9({ message: "too many parse errors; stopping", start: failedAt.start, end: failedAt.end }, ds) }) : ((r) => _recur5(r.pos, tmp, _Array_append9(r.node, acc), ds))(recoverFrom(toks, pos, failedAt, d.start)))(_Array_append9(d, diags)))(_v) : (() => {
          throw new Error("non-exhaustive match");
        })())(parseStmt(toks, pos, tmp, hooks));
        if (_step._tag === "recur") {
          [pos, tmp, acc, diags] = _step.args;
          continue;
        }
        return _step.value;
      }
    }
  }
};
var opensStmt = (tok) => {
  const $match = tok;
  switch ($match._tag) {
    case "TStr": {
      return true;
    }
    case "TTmplStart": {
      return true;
    }
    case "TId": {
      return true;
    }
    case "TNum": {
      return true;
    }
    case "TBool": {
      return true;
    }
    case "TLbracket": {
      return true;
    }
    case "TLbrace": {
      return true;
    }
    case "TAt": {
      return true;
    }
    case "THash": {
      return true;
    }
    case "TBang": {
      return true;
    }
    case "TLet": {
      return true;
    }
    case "TType": {
      return true;
    }
    case "TExtern": {
      return true;
    }
    case "TImport": {
      return true;
    }
    case "TExport": {
      return true;
    }
    case "TSwitch": {
      return true;
    }
    case "TLoop": {
      return true;
    }
    case "TDo": {
      return true;
    }
    case "TEof": {
      return true;
    }
    default: {
      return false;
    }
  }
};
var isOneLine = (v) => !_Str_contains2(`
`, v) && !_Str_contains2(_Str_fromCode2(13), v);
var directiveCount = (toks) => {
  let i = 0;
  while (true) {
    const _step = ((_v) => _v._tag === "TStr" && (({ value: v }) => isOneLine(v))(_v) ? (({ value: v }) => opensStmt(tokAt(toks, i + 1).tok) ? _recur5(i + 1) : _done5(i))(_v) : _done5(i))(tokAt(toks, i).tok);
    if (_step._tag === "recur") {
      i = _step.args[0];
      continue;
    }
    return _step.value;
  }
};
var parseRecovering = _curry12(2, (toks, pluginsOpt) => {
  const hooks = parseHooksOf(resolvePluginsDefault(pluginsOpt));
  return stmtsLoop(toks, directiveCount(toks), 0, [], [], hooks);
});
var parseWith = _curry12(2, (toks, pluginsOpt) => {
  const r = parseRecovering(toks, pluginsOpt);
  return _Option_match11(_Array_get10(0, r.diagnostics), () => Ok7(r.stmts), (d) => Err7(d));
});

import { Err as Err8, None as None13, Ok as Ok8, Some as Some13, _Array_append as _Array_append11, _Array_contains as _Array_contains3, _Array_flatMap as _Array_flatMap4, _Array_get as _Array_get12, _Array_head as _Array_head3, _Map_get as _Map_get6, _Map_getOr as _Map_getOr4, _Map_has as _Map_has4, _Map_keys as _Map_keys5, _Map_set as _Map_set4, _Option_isNone, _Option_isSome as _Option_isSome4, _Option_match as _Option_match13, _Option_orElse, _Option_unwrapOr as _Option_unwrapOr8, _Result_flatMap as _Result_flatMap6, _Result_match as _Result_match4, _Set_add as _Set_add3, _Set_fromArray as _Set_fromArray4, _Set_has as _Set_has4, _Str_codeAt as _Str_codeAt5, _Str_contains as _Str_contains3, _Str_get as _Str_get4, _Str_join as _Str_join5, _Str_length as _Str_length5, _Str_toLower, _Str_toUpper, _curry as _curry14, _tuple as _tuple8, filter as filter5, length as length11, map as map8, show as show6 } from "@mochi/compiler/runtime";

import { None as None12, Some as Some12, _Array_append as _Array_append10, _Array_concat as _Array_concat6, _Array_contains as _Array_contains2, _Array_drop, _Array_flatMap as _Array_flatMap3, _Array_get as _Array_get11, _Array_head as _Array_head2, _Array_prepend as _Array_prepend5, _Array_tail as _Array_tail3, _Array_take as _Array_take2, _Map_get as _Map_get5, _Map_getOr as _Map_getOr3, _Map_keys as _Map_keys4, _Option_isSome as _Option_isSome3, _Option_match as _Option_match12, _Option_unwrapOr as _Option_unwrapOr7, _Str_concat, _Str_endsWith, _Str_join as _Str_join4, _Str_split as _Str_split6, _curry as _curry13, eq as eq8, filter as filter4, length as length10, map as map7, reduce as reduce3, show as show5 } from "@mochi/compiler/runtime";
var MWild = { _tag: "MWild" };
var MCtor = _curry13(2, (name, args) => ({ _tag: "MCtor", name, args }));
var MBool = (value) => ({ _tag: "MBool", value });
var MNum = (value) => ({ _tag: "MNum", value });
var MStr = (value) => ({ _tag: "MStr", value });
var MTuple = (elems) => ({ _tag: "MTuple", elems });
var MRecord = _curry13(2, (labels, pats) => ({ _tag: "MRecord", labels, pats }));
var MArr = _curry13(2, (elems, rest) => ({ _tag: "MArr", elems, rest }));
var MOpaque = { _tag: "MOpaque" };
var HCtor = (name) => ({ _tag: "HCtor", name });
var HBool = (value) => ({ _tag: "HBool", value });
var HNum = (value) => ({ _tag: "HNum", value });
var HStr = (value) => ({ _tag: "HStr", value });
var HTuple = (arity) => ({ _tag: "HTuple", arity });
var HRecord = { _tag: "HRecord" };
var HArr = (len) => ({ _tag: "HArr", len });
var UNone = (fuel) => ({ _tag: "UNone", fuel });
var USome = _curry13(2, (row, fuel) => ({ _tag: "USome", row, fuel }));
var UFuel = { _tag: "UFuel" };
var ExOk = { _tag: "ExOk" };
var ExWitness = (witness) => ({ _tag: "ExWitness", witness });
var ExFuel = { _tag: "ExFuel" };
var mWilds = (n) => n <= 0 ? [] : _Array_prepend5(MWild, mWilds(n - 1));
var isWildMP = (mp) => {
  const $match = mp;
  switch ($match._tag) {
    case "MWild": {
      return true;
    }
    default: {
      return false;
    }
  }
};
var explodePat = (p) => {
  const $match = p;
  switch ($match._tag) {
    case "PAs": {
      const { pat } = $match;
      return explodePat(pat);
    }
    case "POr": {
      const { alts } = $match;
      return _Array_flatMap3(explodePat, alts);
    }
    default: {
      return [p];
    }
  }
};
var toMP = (p) => {
  const $match = p;
  switch ($match._tag) {
    case "PAs": {
      const { pat } = $match;
      return toMP(pat);
    }
    case "PWild": {
      return MWild;
    }
    case "PUnit": {
      return MWild;
    }
    case "PBind": {
      return MWild;
    }
    case "PLit": {
      const { value: v } = $match;
      return MNum(v);
    }
    case "PBool": {
      const { value: v } = $match;
      return MBool(v);
    }
    case "PStr": {
      const { value: v } = $match;
      return MStr(v);
    }
    case "PTuple": {
      const { elems } = $match;
      return MTuple(map7(toMP, elems));
    }
    case "PCtor": {
      const { ctor: name, args, ns } = $match;
      return MCtor(_Option_match12(ns, () => name, (alias) => `${alias}.${name}`), map7(toMP, args));
    }
    case "PRecord": {
      const { fields } = $match;
      return MRecord(map7((f) => f.label, fields), map7((f) => toMP(f.pat), fields));
    }
    case "PArr": {
      const { elems, rest } = $match;
      return MArr(map7(toMP, elems), _Option_isSome3(rest));
    }
    case "PList": {
      return MOpaque;
    }
    case "POr": {
      return MOpaque;
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
var headOf = (mp) => {
  const $match = mp;
  switch ($match._tag) {
    case "MWild": {
      return None12;
    }
    case "MOpaque": {
      return None12;
    }
    case "MCtor": {
      const { name: n } = $match;
      return Some12(HCtor(n));
    }
    case "MBool": {
      const { value: v } = $match;
      return Some12(HBool(v));
    }
    case "MNum": {
      const { value: v } = $match;
      return Some12(HNum(v));
    }
    case "MStr": {
      const { value: v } = $match;
      return Some12(HStr(v));
    }
    case "MTuple": {
      const { elems } = $match;
      return Some12(HTuple(length10(elems)));
    }
    case "MRecord": {
      return Some12(HRecord);
    }
    case "MArr": {
      const { elems } = $match;
      return Some12(HArr(length10(elems)));
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
var colOf = (m) => _Array_flatMap3((row) => _Option_match12(_Array_head2(row), () => [], (hd) => [hd]), m);
var headsOf = (col) => _Array_flatMap3((mp) => _Option_match12(headOf(mp), () => [], (h) => [h]), col);
var addLabel = _curry13(2, (acc, l) => _Array_contains2(l, acc) ? acc : _Array_append10(l, acc));
var labelsOfMP$ = (acc, mp) => {
  const $match = mp;
  switch ($match._tag) {
    case "MRecord": {
      const { labels: ls } = $match;
      return reduce3(addLabel, acc, ls);
    }
    default: {
      return acc;
    }
  }
};
var labelsOfMP = _curry13(2, labelsOfMP$);
var recordLabelsOf = (col) => reduce3(labelsOfMP, [], col);
var indexOfLabel = _curry13(3, (l, labels, i) => _Option_match12(_Array_get11(i, labels), () => 0 - 1, (x) => eq8(x, l) ? i : indexOfLabel(l, labels, i + 1)));
var fieldOf = _curry13(3, (l, labels, pats) => {
  const i = indexOfLabel(l, labels, 0);
  return i < 0 ? MWild : _Option_unwrapOr7(MWild, _Array_get11(i, pats));
});
var arrShapeStep$ = (acc, mp) => {
  const $match = mp;
  switch ($match._tag) {
    case "MArr": {
      const { elems, rest } = $match;
      const n = length10(elems);
      return rest ? { fixed: acc.fixed, restFrom: _Option_match12(acc.restFrom, () => Some12(n), (m) => Some12(m < n ? m : n)) } : { fixed: _Array_contains2(n, acc.fixed) ? acc.fixed : _Array_append10(n, acc.fixed), restFrom: acc.restFrom };
    }
    default: {
      return acc;
    }
  }
};
var arrShapeStep = _curry13(2, arrShapeStep$);
var arrShapeOf = (col) => reduce3(arrShapeStep, { fixed: [], restFrom: None12 }, col);
var rangeCovered = _curry13(3, (shape, i, n) => i >= n ? true : _Array_contains2(i, shape.fixed) && rangeCovered(shape, i + 1, n));
var arrComplete = (shape) => _Option_match12(shape.restFrom, () => false, (r) => rangeCovered(shape, 0, r));
var arrMissingLen = _curry13(2, (shape, n) => !_Array_contains2(n, shape.fixed) && _Option_match12(shape.restFrom, () => true, (r) => n < r) ? n : arrMissingLen(shape, n + 1));
var rangeArr = (i, top) => i > top ? [] : _Array_prepend5(i, rangeArr(i + 1, top));
var arrLengths = (shape) => {
  const top = reduce3(_curry13(2, (a, x) => x > a ? x : a), _Option_unwrapOr7(0, shape.restFrom), shape.fixed);
  return rangeArr(0, top);
};
var specializeRow = (h, mp, labels) => {
  const $match = h;
  switch ($match._tag) {
    case "HCtor": {
      const { name } = $match;
      const $match$ = mp;
      switch ($match$._tag) {
        case "MCtor": {
          const { name: n, args } = $match$;
          return n === name ? Some12(args) : None12;
        }
        default: {
          return None12;
        }
      }
    }
    case "HBool": {
      const { value: v } = $match;
      const $match$ = mp;
      switch ($match$._tag) {
        case "MBool": {
          const { value: b } = $match$;
          return eq8(b, v) ? Some12([]) : None12;
        }
        default: {
          return None12;
        }
      }
    }
    case "HNum": {
      const { value: v } = $match;
      const $match$ = mp;
      switch ($match$._tag) {
        case "MNum": {
          const { value: x } = $match$;
          return x === v ? Some12([]) : None12;
        }
        default: {
          return None12;
        }
      }
    }
    case "HStr": {
      const { value: v } = $match;
      const $match$ = mp;
      switch ($match$._tag) {
        case "MStr": {
          const { value: x } = $match$;
          return x === v ? Some12([]) : None12;
        }
        default: {
          return None12;
        }
      }
    }
    case "HTuple": {
      const $match$ = mp;
      switch ($match$._tag) {
        case "MTuple": {
          const { elems } = $match$;
          return Some12(elems);
        }
        default: {
          return None12;
        }
      }
    }
    case "HRecord": {
      const $match$ = mp;
      switch ($match$._tag) {
        case "MRecord": {
          const { labels: ls, pats: ps } = $match$;
          return Some12(map7((l) => fieldOf(l, ls, ps), labels));
        }
        default: {
          return None12;
        }
      }
    }
    case "HArr": {
      const { len } = $match;
      const $match$ = mp;
      switch ($match$._tag) {
        case "MArr": {
          const { elems, rest } = $match$;
          const k = length10(elems);
          return rest ? k <= len ? Some12(_Array_concat6(elems, mWilds(len - k))) : None12 : k === len ? Some12(elems) : None12;
        }
        default: {
          return None12;
        }
      }
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
var specializeOne = (h, arity, labels, row) => _Option_match12(_Array_head2(row), () => [], (hd) => {
  const rest = _Array_tail3(row);
  return isWildMP(hd) ? [_Array_concat6(mWilds(arity), rest)] : _Option_match12(specializeRow(h, hd, labels), () => [], (sub) => [_Array_concat6(sub, rest)]);
});
var specializeM = (m, h, arity, labels) => _Array_flatMap3((row) => specializeOne(h, arity, labels, row), m);
var defaultM = (m) => _Array_flatMap3((row) => _Option_match12(_Array_head2(row), () => [], (hd) => isWildMP(hd) ? [_Array_tail3(row)] : []), m);
var rebuild = (h, args, labels) => {
  const $match = h;
  switch ($match._tag) {
    case "HCtor": {
      const { name } = $match;
      return MCtor(name, args);
    }
    case "HTuple": {
      return MTuple(args);
    }
    case "HRecord": {
      return MRecord(labels, args);
    }
    case "HArr": {
      return MArr(args, false);
    }
    case "HBool": {
      const { value: v } = $match;
      return MBool(v);
    }
    case "HNum": {
      const { value: v } = $match;
      return MNum(v);
    }
    case "HStr": {
      const { value: v } = $match;
      return MStr(v);
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
var takenNums = (heads) => _Array_flatMap3((h) => {
  const $match = h;
  switch ($match._tag) {
    case "HNum": {
      const { value: v } = $match;
      return [v];
    }
    default: {
      return [];
    }
  }
}, heads);
var freshNum = (taken, i) => _Array_contains2(i, taken) ? freshNum(taken, i + 1) : i;
var takenStrs = (heads) => _Array_flatMap3((h) => {
  const $match = h;
  switch ($match._tag) {
    case "HStr": {
      const { value: v } = $match;
      return [v];
    }
    default: {
      return [];
    }
  }
}, heads);
var starsOf = (n) => n <= 0 ? "" : _Str_concat("*", starsOf(n - 1));
var freshStr = (taken, i) => {
  const s = starsOf(i);
  return _Array_contains2(s, taken) ? freshStr(taken, i + 1) : s;
};
var ctorNames = (heads) => _Array_flatMap3((h) => {
  const $match = h;
  switch ($match._tag) {
    case "HCtor": {
      const { name: n } = $match;
      return [n];
    }
    default: {
      return [];
    }
  }
}, heads);
var boolVals = (heads) => _Array_flatMap3((h) => {
  const $match = h;
  switch ($match._tag) {
    case "HBool": {
      const { value: v } = $match;
      return [v];
    }
    default: {
      return [];
    }
  }
}, heads);
var ctorInfoSuffixed = (keys, reg, n) => ((_v) => _v.length === 0 ? None12 : _v.length >= 1 ? (([k, ...rest]) => _Str_endsWith(`.${n}`, k) ? _Map_get5(k, reg.ctors) : ctorInfoSuffixed(rest, reg, n))(_v) : (() => {
  throw new Error("non-exhaustive match");
})())(keys);
var qualifierOf = (n) => ((_v) => _v.length === 2 ? (([alias]) => `${alias}.`)(_v) : "")(_Str_split6(".", n));
var ctorInfoOf = (reg, n) => _Option_match12(_Map_get5(n, reg.ctors), () => ctorInfoSuffixed(_Map_keys4(reg.ctors), reg, n), (info) => Some12(info));
var arityOfCtor = (reg, n) => _Option_match12(ctorInfoOf(reg, n), () => 0, (info) => info.arity);
var ownerOfCtor = (reg, n) => _Option_match12(ctorInfoOf(reg, n), () => None12, (info) => Some12(info.owner));
var allNamesIn = _curry13(2, (all, names) => reduce3(_curry13(2, (acc, n) => acc && _Array_contains2(n, names)), true, all));
var useful = (m, width, reg, fuel) => fuel <= 0 ? UFuel : width === 0 ? length10(m) === 0 ? USome([], fuel - 1) : UNone(fuel - 1) : length10(m) === 0 ? USome(mWilds(width), fuel - 1) : usefulSplit(m, width, reg, fuel - 1);
var usefulSplit = (m, width, reg, fuel) => {
  const col = colOf(m);
  const heads = headsOf(col);
  return _Option_match12(_Array_head2(heads), () => prependWitness(MWild, useful(defaultM(m), width - 1, reg, fuel)), (h0) => usefulHead(m, col, heads, h0, width, reg, fuel));
};
var prependWitness = (mp, r) => {
  const $match = r;
  switch ($match._tag) {
    case "UFuel": {
      return UFuel;
    }
    case "UNone": {
      const { fuel: f } = $match;
      return UNone(f);
    }
    case "USome": {
      const { row, fuel: f } = $match;
      return USome(_Array_prepend5(mp, row), f);
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
var tryHeads = (m, heads, arities, labels, width, reg, fuel, i) => _Option_match12(_Array_get11(i, heads), () => UNone(fuel), (h) => {
  const arity = _Option_unwrapOr7(0, _Array_get11(i, arities));
  const $match = useful(specializeM(m, h, arity, labels), arity + width - 1, reg, fuel);
  switch ($match._tag) {
    case "UFuel": {
      return UFuel;
    }
    case "UNone": {
      const { fuel: f2 } = $match;
      return tryHeads(m, heads, arities, labels, width, reg, f2, i + 1);
    }
    case "USome": {
      const { row, fuel: f2 } = $match;
      return USome(_Array_prepend5(rebuild(h, _Array_take2(arity, row), labels), _Array_drop(arity, row)), f2);
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
});
var usefulHead = (m, col, heads, h0, width, reg, fuel) => {
  const $match = h0;
  switch ($match._tag) {
    case "HTuple": {
      const { arity } = $match;
      return tryHeads(m, [HTuple(arity)], [arity], [], width, reg, fuel, 0);
    }
    case "HRecord": {
      const labels = recordLabelsOf(col);
      return tryHeads(m, [HRecord], [length10(labels)], labels, width, reg, fuel, 0);
    }
    case "HCtor": {
      return usefulCtor(m, heads, width, reg, fuel);
    }
    case "HBool": {
      return usefulBool(m, heads, width, reg, fuel);
    }
    case "HArr": {
      return usefulArr(m, col, width, reg, fuel);
    }
    case "HNum": {
      return prependWitness(MNum(freshNum(takenNums(heads), 0)), useful(defaultM(m), width - 1, reg, fuel));
    }
    case "HStr": {
      return prependWitness(MStr(freshStr(takenStrs(heads), 0)), useful(defaultM(m), width - 1, reg, fuel));
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
var usefulCtor = (m, heads, width, reg, fuel) => {
  const names = ctorNames(heads);
  const ownerOpt = _Option_match12(_Array_head2(names), () => None12, (n) => ownerOfCtor(reg, n));
  const q = _Option_match12(_Array_head2(names), () => "", (n) => qualifierOf(n));
  const all = _Option_match12(ownerOpt, () => [], (o) => map7((n) => `${q}${n}`, _Map_getOr3([], o, reg.types)));
  return length10(all) > 0 && allNamesIn(all, names) ? tryHeads(m, map7((n) => HCtor(n), all), map7((n) => arityOfCtor(reg, n), all), [], width, reg, fuel, 0) : prependWitness(_Option_match12(_Array_head2(filter4((n) => !_Array_contains2(n, names), all)), () => MWild, (n) => MCtor(n, mWilds(arityOfCtor(reg, n)))), useful(defaultM(m), width - 1, reg, fuel));
};
var usefulBool = (m, heads, width, reg, fuel) => {
  const vs = boolVals(heads);
  const hasTrue = _Array_contains2(true, vs);
  return hasTrue && _Array_contains2(false, vs) ? tryHeads(m, [HBool(true), HBool(false)], [0, 0], [], width, reg, fuel, 0) : prependWitness(MBool(!hasTrue), useful(defaultM(m), width - 1, reg, fuel));
};
var usefulArr = (m, col, width, reg, fuel) => {
  const shape = arrShapeOf(col);
  return arrComplete(shape) ? ((lens) => tryHeads(m, map7((n) => HArr(n), lens), lens, [], width, reg, fuel, 0))(arrLengths(shape)) : prependWitness(MArr(mWilds(arrMissingLen(shape, 0)), false), useful(defaultM(m), width - 1, reg, fuel));
};
var showFields = (labels, pats, i) => _Option_match12(_Array_get11(i, labels), () => [], (l) => _Array_prepend5(`${l}: ${showWitness(_Option_unwrapOr7(MWild, _Array_get11(i, pats)))}`, showFields(labels, pats, i + 1)));
var showWitness = (mp) => {
  const $match = mp;
  switch ($match._tag) {
    case "MWild": {
      return "_";
    }
    case "MOpaque": {
      return "_";
    }
    case "MBool": {
      const { value: v } = $match;
      return show5(v);
    }
    case "MNum": {
      const { value: v } = $match;
      return show5(v);
    }
    case "MStr": {
      const { value: v } = $match;
      return show5(v);
    }
    case "MCtor": {
      const { name: n, args } = $match;
      return length10(args) === 0 ? n : `${n}(${_Str_join4(", ", map7(showWitness, args))})`;
    }
    case "MTuple": {
      const { elems } = $match;
      return `(${_Str_join4(", ", map7(showWitness, elems))})`;
    }
    case "MRecord": {
      const { labels, pats } = $match;
      return `{ ${_Str_join4(", ", showFields(labels, pats, 0))} }`;
    }
    case "MArr": {
      const { elems, rest } = $match;
      return `[${_Str_join4(", ", _Array_concat6(map7(showWitness, elems), rest ? ["..."] : []))}]`;
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
var isWideWitnessM = (mp) => {
  const $match = mp;
  switch ($match._tag) {
    case "MWild": {
      return true;
    }
    case "MCtor": {
      const { args } = $match;
      return reduce3(_curry13(2, (acc, a) => acc && isWildMP(a)), true, args);
    }
    default: {
      return false;
    }
  }
};
var checkExhaustiveM$ = (patterns, reg) => {
  const rows = _Array_flatMap3((p) => map7((alt) => [toMP(alt)], explodePat(p)), patterns);
  const $match = useful(rows, 1, reg, 20000);
  switch ($match._tag) {
    case "UFuel": {
      return ExFuel;
    }
    case "UNone": {
      return ExOk;
    }
    case "USome": {
      const { row } = $match;
      return ExWitness(_Option_unwrapOr7(MWild, _Array_head2(row)));
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
var checkExhaustiveM = _curry13(2, checkExhaustiveM$);

var checkErr = _curry14(2, (message, sp) => ({ message, start: sp.start, end: sp.end }));
var firstSomeFrom = _curry14(3, (f, xs, i0) => {
  let i = i0;
  while (true) {
    {
      const $loopMatch = _Array_get12(i, xs);
      if ($loopMatch._tag === "None") {
        return None13;
      }
      if ($loopMatch._tag === "Some") {
        const { value: x } = $loopMatch;
        {
          const $loopMatch = f(x);
          if ($loopMatch._tag === "Some") {
            const { value: e } = $loopMatch;
            return Some13(e);
          }
          if ($loopMatch._tag === "None") {
            i = i + 1;
            continue;
          }
          throw new Error("non-exhaustive match");
        }
      }
      throw new Error("non-exhaustive match");
    }
  }
});
var firstSome = _curry14(2, (f, xs) => firstSomeFrom(f, xs, 0));
var allOfFrom = _curry14(3, (f, xs, i0) => {
  let i = i0;
  while (true) {
    {
      const $loopMatch = _Array_get12(i, xs);
      if ($loopMatch._tag === "None") {
        return true;
      }
      if ($loopMatch._tag === "Some") {
        const { value: x } = $loopMatch;
        if (f(x)) {
          i = i + 1;
          continue;
        } else {
          return false;
        }
      }
      throw new Error("non-exhaustive match");
    }
  }
});
var allOf = _curry14(2, (f, xs) => allOfFrom(f, xs, 0));
var someOfFrom2 = _curry14(3, (f, xs, i0) => {
  let i = i0;
  while (true) {
    {
      const $loopMatch = _Array_get12(i, xs);
      if ($loopMatch._tag === "None") {
        return false;
      }
      if ($loopMatch._tag === "Some") {
        const { value: x } = $loopMatch;
        if (f(x)) {
          return true;
        } else {
          i = i + 1;
          continue;
        }
      }
      throw new Error("non-exhaustive match");
    }
  }
});
var someOf2 = _curry14(2, (f, xs) => someOfFrom2(f, xs, 0));
var exprSpan2 = (e) => {
  const $match = e;
  switch ($match._tag) {
    case "ENum": {
      const { span: sp } = $match;
      return sp;
    }
    case "EUnit": {
      const { span: sp } = $match;
      return sp;
    }
    case "EBool": {
      const { span: sp } = $match;
      return sp;
    }
    case "EStr": {
      const { span: sp } = $match;
      return sp;
    }
    case "ERef": {
      const { span: sp } = $match;
      return sp;
    }
    case "ECall": {
      const { span: sp } = $match;
      return sp;
    }
    case "ELambda": {
      const { span: sp } = $match;
      return sp;
    }
    case "ELetIn": {
      const { span: sp } = $match;
      return sp;
    }
    case "ELetBind": {
      const { span: sp } = $match;
      return sp;
    }
    case "EPipe": {
      const { span: sp } = $match;
      return sp;
    }
    case "EDo": {
      const { span: sp } = $match;
      return sp;
    }
    case "ETernary": {
      const { span: sp } = $match;
      return sp;
    }
    case "EMatch": {
      const { span: sp } = $match;
      return sp;
    }
    case "ELoop": {
      const { span: sp } = $match;
      return sp;
    }
    case "ERecur": {
      const { span: sp } = $match;
      return sp;
    }
    case "ERecord": {
      const { span: sp } = $match;
      return sp;
    }
    case "EField": {
      const { span: sp } = $match;
      return sp;
    }
    case "ETuple": {
      const { span: sp } = $match;
      return sp;
    }
    case "EArr": {
      const { span: sp } = $match;
      return sp;
    }
    case "EList": {
      const { span: sp } = $match;
      return sp;
    }
    case "ESet": {
      const { span: sp } = $match;
      return sp;
    }
    case "EMap": {
      const { span: sp } = $match;
      return sp;
    }
    case "EInterp": {
      const { span: sp } = $match;
      return sp;
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
var patSpan2 = (p) => {
  const $match = p;
  switch ($match._tag) {
    case "PWild": {
      const { span: sp } = $match;
      return sp;
    }
    case "PUnit": {
      const { span: sp } = $match;
      return sp;
    }
    case "PBind": {
      const { span: sp } = $match;
      return sp;
    }
    case "PAs": {
      const { span: sp } = $match;
      return sp;
    }
    case "PLit": {
      const { span: sp } = $match;
      return sp;
    }
    case "PBool": {
      const { span: sp } = $match;
      return sp;
    }
    case "PStr": {
      const { span: sp } = $match;
      return sp;
    }
    case "PTuple": {
      const { span: sp } = $match;
      return sp;
    }
    case "PRecord": {
      const { span: sp } = $match;
      return sp;
    }
    case "PCtor": {
      const { span: sp } = $match;
      return sp;
    }
    case "PArr": {
      const { span: sp } = $match;
      return sp;
    }
    case "PList": {
      const { span: sp } = $match;
      return sp;
    }
    case "POr": {
      const { span: sp } = $match;
      return sp;
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
var isCatchAll = (p) => {
  const $match = p;
  switch ($match._tag) {
    case "PWild": {
      return true;
    }
    case "PUnit": {
      return true;
    }
    case "PBind": {
      return true;
    }
    case "PAs": {
      const { pat } = $match;
      return isCatchAll(pat);
    }
    case "PRecord": {
      const { fields } = $match;
      return allOf((f) => isCatchAll(f.pat), fields);
    }
    case "PTuple": {
      const { elems } = $match;
      return allOf(isCatchAll, elems);
    }
    case "PArr": {
      const { elems, rest } = $match;
      return length11(elems) === 0 && _Option_isSome4(rest);
    }
    case "PList": {
      const { elems, rest } = $match;
      return length11(elems) === 0 && _Option_isSome4(rest);
    }
    default: {
      return false;
    }
  }
};
var isPList = (p) => {
  const $match = p;
  switch ($match._tag) {
    case "PList": {
      return true;
    }
    default: {
      return false;
    }
  }
};
var isPCtor = (p) => {
  const $match = p;
  switch ($match._tag) {
    case "PCtor": {
      return true;
    }
    default: {
      return false;
    }
  }
};
var ctorNameOf = (p) => {
  const $match = p;
  switch ($match._tag) {
    case "PCtor": {
      const { ctor: name } = $match;
      return name;
    }
    default: {
      return "";
    }
  }
};
var patCtorKey = (ctor, ns) => _Option_match13(ns, () => ctor, (alias) => `${alias}.${ctor}`);
var seqElemsRest = (p) => {
  const $match = p;
  switch ($match._tag) {
    case "PArr": {
      const { elems, rest } = $match;
      return Some13(_tuple8(elems, rest));
    }
    case "PList": {
      const { elems, rest } = $match;
      return Some13(_tuple8(elems, rest));
    }
    default: {
      return None13;
    }
  }
};
var checkPattern = _curry14(3, (p, reg, top) => {
  const $match = p;
  switch ($match._tag) {
    case "PAs": {
      const { pat } = $match;
      return checkPattern(pat, reg, top);
    }
    case "PCtor": {
      const { ctor, args, ns, span: sp } = $match;
      const key = patCtorKey(ctor, ns);
      return _Option_match13(_Map_get6(key, reg.ctors), () => Some13(checkErr(`unknown constructor '${key}'`, sp)), (info) => length11(args) === info.arity ? firstSome((a) => checkPattern(a, reg, false), args) : Some13(checkErr(`constructor '${ctor}' expects ${show6(info.arity)} arg(s), got ${show6(length11(args))}`, sp)));
    }
    case "PRecord": {
      const { fields } = $match;
      return firstSome((f) => checkPattern(f.pat, reg, false), fields);
    }
    case "PTuple": {
      const { elems } = $match;
      return firstSome((el) => checkPattern(el, reg, false), elems);
    }
    case "PArr": {
      const { elems, rest } = $match;
      return _Option_orElse(_Option_match13(rest, () => None13, (r) => checkPattern(r, reg, false)), firstSome((el) => checkPattern(el, reg, false), elems));
    }
    case "PList": {
      const { elems, rest, span: sp } = $match;
      return top ? _Option_orElse(_Option_match13(rest, () => None13, (r) => checkPattern(r, reg, false)), firstSome((el) => checkPattern(el, reg, false), elems)) : Some13(checkErr("lazy-List pattern cannot nest inside another pattern (matching pulls from the sequence)", sp));
    }
    case "POr": {
      const { alts, span: sp } = $match;
      return checkOrPattern(alts, sp, reg);
    }
    default: {
      return None13;
    }
  }
});
var binderPathsArgs = (args, i, at, acc) => _Option_match13(_Array_get12(i, args), () => Ok8(acc), (a) => _Result_flatMap6((acc2) => binderPathsArgs(args, i + 1, at, acc2), binderPaths(a, `${at}.a${show6(i)}`, acc)));
var binderPathsFields = (fields, i, at, acc) => _Option_match13(_Array_get12(i, fields), () => Ok8(acc), (f) => _Result_flatMap6((acc2) => binderPathsFields(fields, i + 1, at, acc2), binderPaths(f.pat, `${at}.${f.label}`, acc)));
var binderPathsElems = (elems, i, at, acc) => _Option_match13(_Array_get12(i, elems), () => Ok8(acc), (e) => _Result_flatMap6((acc2) => binderPathsElems(elems, i + 1, at, acc2), binderPaths(e, `${at}.t${show6(i)}`, acc)));
var binderPaths = (p, at, acc) => {
  const $match = p;
  switch ($match._tag) {
    case "PAs": {
      const { pat, name, nameSpan: nameSp } = $match;
      return _Result_flatMap6((acc1) => _Map_has4(name, acc1) ? Err8(checkErr(`pattern binds '${name}' more than once`, nameSp)) : Ok8(_Map_set4(name, at, acc1)), binderPaths(pat, at, acc));
    }
    case "PBind": {
      const { name, span: sp } = $match;
      return _Map_has4(name, acc) ? Err8(checkErr(`pattern binds '${name}' more than once`, sp)) : Ok8(_Map_set4(name, at, acc));
    }
    case "PCtor": {
      const { args } = $match;
      return binderPathsArgs(args, 0, at, acc);
    }
    case "PRecord": {
      const { fields } = $match;
      return binderPathsFields(fields, 0, at, acc);
    }
    case "PTuple": {
      const { elems } = $match;
      return binderPathsElems(elems, 0, at, acc);
    }
    case "PArr": {
      const { elems, rest } = $match;
      return _Result_flatMap6((acc1) => _Option_match13(rest, () => Ok8(acc1), (r) => binderPaths(r, `${at}.rest`, acc1)), binderPathsElems(elems, 0, at, acc));
    }
    default: {
      return Ok8(acc);
    }
  }
};
var altMapsFrom = _curry14(4, (alts, i, reg, acc) => _Option_match13(_Array_get12(i, alts), () => Ok8(acc), (alt) => isCatchAll(alt) ? Err8(checkErr("an or-pattern alternative can't be a catch-all (`_` or a bare binding)", patSpan2(alt))) : _Option_isSome4(seqElemsRest(alt)) ? Err8(checkErr("array/list patterns can't appear as an or-pattern alternative", patSpan2(alt))) : _Option_match13(checkPattern(alt, reg, false), () => _Result_flatMap6((m) => altMapsFrom(alts, i + 1, reg, _Array_append11(m, acc)), binderPaths(alt, "", new Map)), (e) => Err8(e))));
var missingNameErr = _curry14(2, (name, sp) => checkErr(`or-pattern alternatives must bind the same names ('${name}' is missing in an alternative)`, sp));
var consistentBindsFrom = _curry14(4, (maps, i, ref, sp) => _Option_match13(_Array_get12(i, maps), () => None13, (m) => _Option_orElse(consistentBindsFrom(maps, i + 1, ref, sp), _Option_orElse(firstSome((name) => _Map_has4(name, ref) ? _Map_getOr4("", name, ref) === _Map_getOr4("", name, m) ? None13 : Some13(checkErr(`or-pattern binds '${name}' at a differing position across alternatives`, sp)) : Some13(missingNameErr(name, sp)), _Map_keys5(m)), firstSome((name) => _Map_has4(name, m) ? None13 : Some13(missingNameErr(name, sp)), _Map_keys5(ref))))));
var checkOrPattern = _curry14(3, (alts, sp, reg) => _Result_match4(altMapsFrom(alts, 0, reg, []), (e) => Some13(e), (maps) => _Option_match13(_Array_head3(maps), () => None13, (ref) => consistentBindsFrom(maps, 1, ref, sp))));
var armUnguardedCatchAll = (a) => isCatchAll(a.pattern) && _Option_isNone(a.guard);
var guardErrs = (arms, listSwitch) => firstSome((a) => _Option_match13(a.guard, () => None13, (g) => isPList(a.pattern) || listSwitch ? Some13(checkErr("`when` guards are unsupported in a lazy-List switch (matching pulls from the sequence)", exprSpan2(g))) : None13), arms);
var firstCatchIdx = (arms, i0) => {
  let i = i0;
  while (true) {
    {
      const $loopMatch = _Array_get12(i, arms);
      if ($loopMatch._tag === "None") {
        return None13;
      }
      if ($loopMatch._tag === "Some") {
        const { value: a } = $loopMatch;
        if (armUnguardedCatchAll(a)) {
          return Some13(i);
        } else {
          i = i + 1;
          continue;
        }
      }
      throw new Error("non-exhaustive match");
    }
  }
};
var unreachableAfterCatch = (arms) => _Option_match13(firstCatchIdx(arms, 0), () => None13, (i) => _Option_match13(_Array_get12(i + 1, arms), () => None13, (a) => Some13(checkErr("unreachable arm: a catch-all arm above it matches first", patSpan2(a.pattern)))));
var SeqNotSeq = { _tag: "SeqNotSeq" };
var SeqTotal = { _tag: "SeqTotal" };
var SeqFail = (e) => ({ _tag: "SeqFail", e });
var checkSeqExhaustive = _curry14(2, (arms, mSpan) => {
  const seqs = map8((a) => a.pattern, filter5((a) => _Option_isNone(a.guard) && _Option_isSome4(seqElemsRest(a.pattern)), arms));
  return length11(seqs) === 0 ? SeqNotSeq : ((hasEmpty) => ((hasCons) => hasEmpty && hasCons ? SeqTotal : SeqFail(checkErr("non-exhaustive list switch: cover `[]` and `[x, ...xs]` (or add `_`)", mSpan)))(someOf2((p) => ((_v) => _v._tag === "Some" ? (({ value: [elems, rest] }) => length11(elems) === 1 && _Option_isSome4(rest))(_v) : _v._tag === "None" ? false : (() => {
    throw new Error("non-exhaustive match");
  })())(seqElemsRest(p)), seqs)))(someOf2((p) => ((_v) => _v._tag === "Some" ? (({ value: [elems, rest] }) => length11(elems) === 0 && _Option_isNone(rest))(_v) : _v._tag === "None" ? false : (() => {
    throw new Error("non-exhaustive match");
  })())(seqElemsRest(p)), seqs));
});
var ctorLoop = _curry14(5, (arms, i, reg, owner, covered) => _Option_match13(_Array_get12(i, arms), () => Ok8(_tuple8(owner, covered)), (a) => {
  const $match = a.pattern;
  switch ($match._tag) {
    case "PCtor": {
      const { ctor, args, ns, span: sp } = $match;
      const key = patCtorKey(ctor, ns);
      return _Option_match13(_Map_get6(key, reg.ctors), () => Err8(checkErr(`unknown constructor '${key}'`, sp)), (info) => length11(args) !== info.arity ? Err8(checkErr(`constructor '${ctor}' expects ${show6(info.arity)} arg(s), got ${show6(length11(args))}`, sp)) : ((_v) => _v._tag === "Some" && (({ value: own }) => own !== info.owner)(_v) ? (({ value: own }) => Err8(checkErr(`switch mixes variants of '${own}' and '${info.owner}'`, sp)))(_v) : ((covered2) => ctorLoop(arms, i + 1, reg, Some13(info.owner), covered2))(allOf(isCatchAll, args) && _Option_isNone(a.guard) ? _Set_add3(ctor, covered) : covered))(owner));
    }
    default: {
      return ctorLoop(arms, i + 1, reg, owner, covered);
    }
  }
}));
var seqVerdict = _curry14(2, (arms, mSpan) => {
  const $match = checkSeqExhaustive(arms, mSpan);
  switch ($match._tag) {
    case "SeqTotal": {
      return None13;
    }
    case "SeqFail": {
      const { e } = $match;
      return Some13(e);
    }
    case "SeqNotSeq": {
      return None13;
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
});
var unguardedPatterns = (arms) => _Array_flatMap4((a) => _Option_isNone(a.guard) ? [a.pattern] : [], arms);
var namedUnguarded = (leaves) => _Set_fromArray4(_Array_flatMap4((a) => isPCtor(a.pattern) && _Option_isNone(a.guard) ? [ctorNameOf(a.pattern)] : [], leaves));
var matrixVerdict = _curry14(5, (arms, leaves, ownerOpt, mSpan, reg) => {
  const $match = checkExhaustiveM(unguardedPatterns(arms), reg);
  switch ($match._tag) {
    case "ExOk": {
      return None13;
    }
    case "ExFuel": {
      return Some13(checkErr("switch too complex to prove exhaustive \u2014 add a `_` catch-all arm", mSpan));
    }
    case "ExWitness": {
      const { witness: w } = $match;
      const own = _Option_unwrapOr8("", ownerOpt);
      const named = namedUnguarded(leaves);
      const absent = filter5((c) => !_Set_has4(c, named), _Map_getOr4([], own, reg.types));
      return isWideWitnessM(w) && own !== "" && length11(absent) > 0 ? Some13(checkErr(`non-exhaustive switch on '${own}': missing ${_Str_join5(", ", absent)}`, mSpan)) : Some13(checkErr(`non-exhaustive switch: '${showWitness(w)}' is not matched`, mSpan));
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
});
var leavesOfArm = (a) => {
  const $match = a.pattern;
  switch ($match._tag) {
    case "POr": {
      const { alts } = $match;
      return map8((alt) => ({ pattern: alt, guard: a.guard }), alts);
    }
    default: {
      return [{ pattern: a.pattern, guard: a.guard }];
    }
  }
};
var checkMatch = _curry14(3, (arms, mSpan, reg) => _Option_match13(firstSome((a) => checkPattern(a.pattern, reg, true), arms), () => {
  const listSwitch = someOf2((a) => isPList(a.pattern) && !isCatchAll(a.pattern), arms);
  return _Option_match13(guardErrs(arms, listSwitch), () => _Option_match13(unreachableAfterCatch(arms), () => {
    const hasCatchAll = someOf2(armUnguardedCatchAll, arms);
    const leaves = _Array_flatMap4(leavesOfArm, arms);
    const ctorArms = filter5((a) => isPCtor(a.pattern), leaves);
    return someOf2((a) => isPList(a.pattern), arms) ? hasCatchAll ? None13 : seqVerdict(arms, mSpan) : ((_v) => _v._tag === "Err" ? (({ error: e }) => Some13(e))(_v) : _v._tag === "Ok" ? (({ value: [ownerOpt] }) => matrixVerdict(arms, leaves, ownerOpt, mSpan, reg))(_v) : (() => {
      throw new Error("non-exhaustive match");
    })())(ctorLoop(ctorArms, 0, reg, None13, _Set_fromArray4([])));
  }, (e) => Some13(e)), (e) => Some13(e));
}, (e) => Some13(e)));
var checkExpr = (e, reg) => {
  const $match = e;
  switch ($match._tag) {
    case "ENum": {
      return None13;
    }
    case "EUnit": {
      return None13;
    }
    case "EBool": {
      return None13;
    }
    case "EStr": {
      return None13;
    }
    case "ERef": {
      return None13;
    }
    case "ECall": {
      const { fn, args } = $match;
      return _Option_orElse(firstSome((a) => checkExpr(a, reg), args), checkExpr(fn, reg));
    }
    case "ELambda": {
      const { body } = $match;
      return checkExpr(body, reg);
    }
    case "ELetIn": {
      const { value, body } = $match;
      return _Option_orElse(checkExpr(body, reg), checkExpr(value, reg));
    }
    case "ELetBind": {
      const { value, body } = $match;
      return _Option_orElse(checkExpr(body, reg), checkExpr(value, reg));
    }
    case "EPipe": {
      const { left, right } = $match;
      return _Option_orElse(checkExpr(right, reg), checkExpr(left, reg));
    }
    case "EDo": {
      const { exprs } = $match;
      return firstSome((x) => checkExpr(x, reg), exprs);
    }
    case "ETernary": {
      const { cond, thenE, elseE } = $match;
      return _Option_orElse(checkExpr(elseE, reg), _Option_orElse(checkExpr(thenE, reg), checkExpr(cond, reg)));
    }
    case "EMatch": {
      const { scrutinee, arms, span: sp } = $match;
      return _Option_orElse(checkMatch(arms, sp, reg), _Option_orElse(firstSome((a) => _Option_orElse(checkExpr(a.body, reg), _Option_match13(a.guard, () => None13, (g) => checkExpr(g, reg))), arms), checkExpr(scrutinee, reg)));
    }
    case "ERecord": {
      const { fields, spread } = $match;
      return _Option_orElse(firstSome((f) => checkExpr(f.value, reg), fields), _Option_match13(spread, () => None13, (s) => checkExpr(s, reg)));
    }
    case "EField": {
      const { target } = $match;
      return checkExpr(target, reg);
    }
    case "ELoop": {
      const { params, body } = $match;
      return _Option_orElse(checkExpr(body, reg), firstSome((p) => checkExpr(p.init, reg), params));
    }
    case "ERecur": {
      const { args } = $match;
      return firstSome((a) => checkExpr(a, reg), args);
    }
    case "ETuple": {
      const { elements } = $match;
      return firstSome((el) => checkExpr(el, reg), elements);
    }
    case "EArr": {
      const { elements } = $match;
      return firstSome((el) => checkExpr(((_v) => _v._tag === "SEExpr" ? (({ expr: e }) => e)(_v) : _v._tag === "SESpread" ? (({ expr: e }) => e)(_v) : (() => {
        throw new Error("non-exhaustive match");
      })())(el), reg), elements);
    }
    case "EList": {
      const { elements } = $match;
      return firstSome((el) => checkExpr(((_v) => _v._tag === "SEExpr" ? (({ expr: e }) => e)(_v) : _v._tag === "SESpread" ? (({ expr: e }) => e)(_v) : (() => {
        throw new Error("non-exhaustive match");
      })())(el), reg), elements);
    }
    case "ESet": {
      const { elements } = $match;
      return firstSome((el) => checkExpr(((_v) => _v._tag === "SEExpr" ? (({ expr: e }) => e)(_v) : _v._tag === "SESpread" ? (({ expr: e }) => e)(_v) : (() => {
        throw new Error("non-exhaustive match");
      })())(el), reg), elements);
    }
    case "EMap": {
      const { entries } = $match;
      return firstSome((en) => _Option_orElse(checkExpr(en.value, reg), checkExpr(en.key, reg)), entries);
    }
    case "EInterp": {
      const { parts } = $match;
      return firstSome((p) => {
        const $match$ = p;
        switch ($match$._tag) {
          case "IPLit": {
            return None13;
          }
          case "IPExpr": {
            const { expr: ex } = $match$;
            return checkExpr(ex, reg);
          }
          default: {
            throw new Error("non-exhaustive match");
          }
        }
      }, parts);
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
var checkExprs = (e, reg) => {
  const $match = e;
  switch ($match._tag) {
    case "ENum": {
      return [];
    }
    case "EUnit": {
      return [];
    }
    case "EBool": {
      return [];
    }
    case "EStr": {
      return [];
    }
    case "ERef": {
      return [];
    }
    case "ECall": {
      const { fn, args } = $match;
      return [...checkExprs(fn, reg), ..._Array_flatMap4((a) => checkExprs(a, reg), args)];
    }
    case "ELambda": {
      const { body } = $match;
      return checkExprs(body, reg);
    }
    case "ELetIn": {
      const { value, body } = $match;
      return [...checkExprs(value, reg), ...checkExprs(body, reg)];
    }
    case "ELetBind": {
      const { value, body } = $match;
      return [...checkExprs(value, reg), ...checkExprs(body, reg)];
    }
    case "EPipe": {
      const { left, right } = $match;
      return [...checkExprs(left, reg), ...checkExprs(right, reg)];
    }
    case "EDo": {
      const { exprs } = $match;
      return _Array_flatMap4((x) => checkExprs(x, reg), exprs);
    }
    case "ETernary": {
      const { cond, thenE, elseE } = $match;
      return [...checkExprs(cond, reg), ...checkExprs(thenE, reg), ...checkExprs(elseE, reg)];
    }
    case "EMatch": {
      const { scrutinee, arms, span: sp } = $match;
      return [...checkExprs(scrutinee, reg), ..._Array_flatMap4((a) => [..._Option_match13(a.guard, () => [], (g) => checkExprs(g, reg)), ...checkExprs(a.body, reg)], arms), ..._Option_match13(checkMatch(arms, sp, reg), () => [], (e) => [e])];
    }
    case "ERecord": {
      const { fields, spread } = $match;
      return [..._Option_match13(spread, () => [], (s) => checkExprs(s, reg)), ..._Array_flatMap4((f) => checkExprs(f.value, reg), fields)];
    }
    case "EField": {
      const { target } = $match;
      return checkExprs(target, reg);
    }
    case "ELoop": {
      const { params, body } = $match;
      return [..._Array_flatMap4((p) => checkExprs(p.init, reg), params), ...checkExprs(body, reg)];
    }
    case "ERecur": {
      const { args } = $match;
      return _Array_flatMap4((a) => checkExprs(a, reg), args);
    }
    case "ETuple": {
      const { elements } = $match;
      return _Array_flatMap4((el) => checkExprs(el, reg), elements);
    }
    case "EArr": {
      const { elements } = $match;
      return _Array_flatMap4((el) => {
        const $match$ = el;
        switch ($match$._tag) {
          case "SEExpr": {
            const { expr: value } = $match$;
            return checkExprs(value, reg);
          }
          case "SESpread": {
            const { expr: value } = $match$;
            return checkExprs(value, reg);
          }
          default: {
            throw new Error("non-exhaustive match");
          }
        }
      }, elements);
    }
    case "EList": {
      const { elements } = $match;
      return _Array_flatMap4((el) => {
        const $match$ = el;
        switch ($match$._tag) {
          case "SEExpr": {
            const { expr: value } = $match$;
            return checkExprs(value, reg);
          }
          case "SESpread": {
            const { expr: value } = $match$;
            return checkExprs(value, reg);
          }
          default: {
            throw new Error("non-exhaustive match");
          }
        }
      }, elements);
    }
    case "ESet": {
      const { elements } = $match;
      return _Array_flatMap4((el) => {
        const $match$ = el;
        switch ($match$._tag) {
          case "SEExpr": {
            const { expr: value } = $match$;
            return checkExprs(value, reg);
          }
          case "SESpread": {
            const { expr: value } = $match$;
            return checkExprs(value, reg);
          }
          default: {
            throw new Error("non-exhaustive match");
          }
        }
      }, elements);
    }
    case "EMap": {
      const { entries } = $match;
      return _Array_flatMap4((entry) => [...checkExprs(entry.key, reg), ...checkExprs(entry.value, reg)], entries);
    }
    case "EInterp": {
      const { parts } = $match;
      return _Array_flatMap4((part) => {
        const $match$ = part;
        switch ($match$._tag) {
          case "IPLit": {
            return [];
          }
          case "IPExpr": {
            const { expr: value } = $match$;
            return checkExprs(value, reg);
          }
          default: {
            throw new Error("non-exhaustive match");
          }
        }
      }, parts);
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
var reservedNames = ["Array", "List", "Set", "Map", "Dict", "Option", "Result", "Task", "Str"];
var redeclarableTypes = ["Option", "Result"];
var reservedErr = _curry14(2, (name, sp) => checkErr(`'${name}' is a reserved collection namespace and cannot be bound`, sp));
var checkReservedNames = (stmts) => firstSome((s) => {
  const $match = s;
  switch ($match._tag) {
    case "SType": {
      const { name, span: sp } = $match;
      return _Array_contains3(name, redeclarableTypes) ? None13 : _Array_contains3(name, reservedNames) ? Some13(reservedErr(name, sp)) : None13;
    }
    case "SLet": {
      const { name, span: sp } = $match;
      return _Array_contains3(name, reservedNames) ? Some13(reservedErr(name, sp)) : None13;
    }
    case "SExtern": {
      const { name, span: sp } = $match;
      return _Array_contains3(name, reservedNames) ? Some13(reservedErr(name, sp)) : None13;
    }
    case "SImport": {
      const { names } = $match;
      return firstSome((n) => _Array_contains3(n.name, reservedNames) ? Some13(checkErr(`'${n.name}' is a reserved collection namespace and cannot be imported`, n.span)) : None13, names);
    }
    case "SImportNs": {
      const { alias } = $match;
      return _Array_contains3(alias.name, reservedNames) ? Some13(checkErr(`'${alias.name}' is a reserved collection namespace and cannot be imported`, alias.span)) : None13;
    }
    case "SError": {
      return None13;
    }
    case "SExpr": {
      return None13;
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
}, stmts);
var checkReservedNamesAll = (stmts) => _Array_flatMap4((s) => {
  const $match = s;
  switch ($match._tag) {
    case "SType": {
      const { name, span: sp } = $match;
      return _Array_contains3(name, redeclarableTypes) ? [] : _Array_contains3(name, reservedNames) ? [reservedErr(name, sp)] : [];
    }
    case "SLet": {
      const { name, span: sp } = $match;
      return _Array_contains3(name, reservedNames) ? [reservedErr(name, sp)] : [];
    }
    case "SExtern": {
      const { name, span: sp } = $match;
      return _Array_contains3(name, reservedNames) ? [reservedErr(name, sp)] : [];
    }
    case "SImport": {
      const { names } = $match;
      return _Array_flatMap4((n) => _Array_contains3(n.name, reservedNames) ? [checkErr(`'${n.name}' is a reserved collection namespace and cannot be imported`, n.span)] : [], names);
    }
    case "SImportNs": {
      const { alias } = $match;
      return _Array_contains3(alias.name, reservedNames) ? [checkErr(`'${alias.name}' is a reserved collection namespace and cannot be imported`, alias.span)] : [];
    }
    default: {
      return [];
    }
  }
}, stmts);
var jsReserved = ["break", "case", "catch", "class", "const", "continue", "debugger", "default", "delete", "do", "else", "enum", "export", "extends", "false", "finally", "for", "function", "if", "import", "in", "instanceof", "new", "null", "return", "super", "switch", "this", "throw", "true", "try", "typeof", "var", "void", "while", "with", "yield", "let", "static", "implements", "interface", "package", "private", "protected", "public", "await", "eval", "arguments"];
var reservedWord = _curry14(2, (name, sp) => _Array_contains3(name, jsReserved) ? [checkErr(`'${name}' is a JavaScript reserved word and can't be used as a binding name; rename it`, sp)] : []);
var typeExprSpan = (te) => {
  const $match = te;
  switch ($match._tag) {
    case "TyName": {
      const { span: sp } = $match;
      return sp;
    }
    case "TyArrow": {
      const { span: sp } = $match;
      return sp;
    }
    case "TyApp": {
      const { span: sp } = $match;
      return sp;
    }
    case "TyTuple": {
      const { span: sp } = $match;
      return sp;
    }
    case "TyList": {
      const { span: sp } = $match;
      return sp;
    }
    case "TyQual": {
      const { span: sp } = $match;
      return sp;
    }
    case "TyLit": {
      const { span: sp } = $match;
      return sp;
    }
    case "TyUnion": {
      const { span: sp } = $match;
      return sp;
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
var checkReservedParam = (param, sp) => {
  const $match = param;
  switch ($match._tag) {
    case "LPName": {
      const { name } = $match;
      return reservedWord(name, sp);
    }
    case "LPRecord": {
      const { fields } = $match;
      return _Array_flatMap4((name) => reservedWord(name, sp), fields);
    }
    case "LPTuple": {
      const { names } = $match;
      return _Array_flatMap4((name) => reservedWord(name, sp), names);
    }
    case "LPLabeled": {
      const { name, defaultValue } = $match;
      return [...reservedWord(name, sp), ..._Option_match13(defaultValue, () => [], (value) => checkReservedExpr(value))];
    }
    case "LPSpanned": {
      const { param: inner } = $match;
      return checkReservedParam(inner, sp);
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
var checkReservedPattern = (pat) => {
  const $match = pat;
  switch ($match._tag) {
    case "PAs": {
      const { pat: inner, name, nameSpan: nameSp } = $match;
      return [...checkReservedPattern(inner), ...reservedWord(name, nameSp)];
    }
    case "PBind": {
      const { name, span: sp } = $match;
      return reservedWord(name, sp);
    }
    case "PTuple": {
      const { elems } = $match;
      return _Array_flatMap4(checkReservedPattern, elems);
    }
    case "PRecord": {
      const { fields } = $match;
      return _Array_flatMap4((field) => checkReservedPattern(field.pat), fields);
    }
    case "PCtor": {
      const { args } = $match;
      return _Array_flatMap4(checkReservedPattern, args);
    }
    case "PArr": {
      const { elems, rest } = $match;
      return [..._Array_flatMap4(checkReservedPattern, elems), ..._Option_match13(rest, () => [], (value) => checkReservedPattern(value))];
    }
    case "PList": {
      const { elems, rest } = $match;
      return [..._Array_flatMap4(checkReservedPattern, elems), ..._Option_match13(rest, () => [], (value) => checkReservedPattern(value))];
    }
    case "POr": {
      const { alts } = $match;
      return _Array_flatMap4(checkReservedPattern, alts);
    }
    default: {
      return [];
    }
  }
};
var checkReservedSeqElem = (el) => {
  const $match = el;
  switch ($match._tag) {
    case "SEExpr": {
      const { expr: value } = $match;
      return checkReservedExpr(value);
    }
    case "SESpread": {
      const { expr: value } = $match;
      return checkReservedExpr(value);
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
var checkReservedExpr = (expr) => {
  const $match = expr;
  switch ($match._tag) {
    case "ECall": {
      const { fn, args } = $match;
      return [...checkReservedExpr(fn), ..._Array_flatMap4(checkReservedExpr, args)];
    }
    case "ELambda": {
      const { params, body, span: sp } = $match;
      return [..._Array_flatMap4((param) => checkReservedParam(param, sp), params), ...checkReservedExpr(body)];
    }
    case "ELetIn": {
      const { name, nameSpan: nameSp, value, body } = $match;
      return [...reservedWord(name, nameSp), ...checkReservedExpr(value), ...checkReservedExpr(body)];
    }
    case "ELetBind": {
      const { param, paramSpan: paramSp, value, body } = $match;
      return [...checkReservedParam(param, paramSp), ...checkReservedExpr(value), ...checkReservedExpr(body)];
    }
    case "EPipe": {
      const { left, right } = $match;
      return [...checkReservedExpr(left), ...checkReservedExpr(right)];
    }
    case "EDo": {
      const { exprs } = $match;
      return _Array_flatMap4(checkReservedExpr, exprs);
    }
    case "ETernary": {
      const { cond, thenE, elseE } = $match;
      return [...checkReservedExpr(cond), ...checkReservedExpr(thenE), ...checkReservedExpr(elseE)];
    }
    case "EMatch": {
      const { scrutinee, arms } = $match;
      return [...checkReservedExpr(scrutinee), ..._Array_flatMap4((arm) => [...checkReservedPattern(arm.pattern), ..._Option_match13(arm.guard, () => [], (guard) => checkReservedExpr(guard)), ...checkReservedExpr(arm.body)], arms)];
    }
    case "ERecord": {
      const { fields, spread } = $match;
      return [..._Option_match13(spread, () => [], (value) => checkReservedExpr(value)), ..._Array_flatMap4((field) => checkReservedExpr(field.value), fields)];
    }
    case "EField": {
      const { target } = $match;
      return checkReservedExpr(target);
    }
    case "ELoop": {
      const { params, body } = $match;
      return [..._Array_flatMap4((param) => reservedWord(param.name, param.nameSpan), params), ..._Array_flatMap4((param) => checkReservedExpr(param.init), params), ...checkReservedExpr(body)];
    }
    case "ERecur": {
      const { args } = $match;
      return _Array_flatMap4(checkReservedExpr, args);
    }
    case "ETuple": {
      const { elements } = $match;
      return _Array_flatMap4(checkReservedExpr, elements);
    }
    case "EArr": {
      const { elements } = $match;
      return _Array_flatMap4(checkReservedSeqElem, elements);
    }
    case "EList": {
      const { elements } = $match;
      return _Array_flatMap4(checkReservedSeqElem, elements);
    }
    case "ESet": {
      const { elements } = $match;
      return _Array_flatMap4(checkReservedSeqElem, elements);
    }
    case "EMap": {
      const { entries } = $match;
      return _Array_flatMap4((entry) => [...checkReservedExpr(entry.key), ...checkReservedExpr(entry.value)], entries);
    }
    case "EInterp": {
      const { parts } = $match;
      return _Array_flatMap4((part) => {
        const $match$ = part;
        switch ($match$._tag) {
          case "IPLit": {
            return [];
          }
          case "IPExpr": {
            const { expr: value } = $match$;
            return checkReservedExpr(value);
          }
          default: {
            throw new Error("non-exhaustive match");
          }
        }
      }, parts);
    }
    default: {
      return [];
    }
  }
};
var checkReservedWordsAll = (stmts) => _Array_flatMap4((stmt) => {
  const $match = stmt;
  switch ($match._tag) {
    case "SLet": {
      const { name, nameSpan: nameSp, value } = $match;
      return [...reservedWord(name, nameSp), ...checkReservedExpr(value)];
    }
    case "SExpr": {
      const { value } = $match;
      return checkReservedExpr(value);
    }
    case "SExtern": {
      const { name, nameSpan: nameSp } = $match;
      return reservedWord(name, nameSp);
    }
    case "SType": {
      const { ctors } = $match;
      return _Array_flatMap4((ctor) => _Array_flatMap4((field) => _Option_match13(field.name, () => [], (name) => reservedWord(name, typeExprSpan(field.fieldType))), ctor.fields), ctors);
    }
    default: {
      return [];
    }
  }
}, stmts);
var checkReservedWords = (stmts) => _Array_head3(checkReservedWordsAll(stmts));
var isUpperStart2 = (s) => _Option_match13(_Str_codeAt5(0, s), () => false, (c) => c >= 65 && c <= 90);
var strayTypeVar$ = (params, te) => {
  const $match = te;
  switch ($match._tag) {
    case "TyName": {
      const { name, span: sp } = $match;
      return isUpperStart2(name) || (_Array_contains3(name, primTypeNames) || _Array_contains3(name, params)) ? None13 : Some13(_tuple8(name, sp));
    }
    case "TyArrow": {
      const { from, to } = $match;
      return _Option_orElse(strayTypeVar$(params, to), strayTypeVar$(params, from));
    }
    case "TyApp": {
      const { args } = $match;
      return firstSome(strayTypeVar(params), args);
    }
    case "TyTuple": {
      const { elems } = $match;
      return firstSome(strayTypeVar(params), elems);
    }
    case "TyList": {
      const { elem } = $match;
      return strayTypeVar$(params, elem);
    }
    case "TyQual": {
      const { args } = $match;
      return firstSome(strayTypeVar(params), args);
    }
    case "TyLit": {
      return None13;
    }
    case "TyUnion": {
      const { members } = $match;
      return firstSome(strayTypeVar(params), members);
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
var strayTypeVar = _curry14(2, strayTypeVar$);
var checkCtorFieldVars = (stmts) => firstSome((s) => {
  const $match = s;
  switch ($match._tag) {
    case "SType": {
      const { name, params, ctors } = $match;
      return firstSome((c) => firstSome((f) => ((_v) => _v._tag === "Some" ? (({ value: [vn, vsp] }) => Some13(checkErr(`unknown type parameter '${vn}' in constructor '${c.name}' \u2014 declare it: type ${name} ${_Str_join5(" ", _Array_append11(vn, params))} = ...`, vsp)))(_v) : _v._tag === "None" ? None13 : (() => {
        throw new Error("non-exhaustive match");
      })())(strayTypeVar$(params, f.fieldType)), c.fields), ctors);
    }
    default: {
      return None13;
    }
  }
}, stmts);
var checkCtorFieldVarsAll = (stmts) => _Array_flatMap4((s) => {
  const $match = s;
  switch ($match._tag) {
    case "SType": {
      const { name, params, ctors } = $match;
      return _Array_flatMap4((c) => _Array_flatMap4((f) => ((_v) => _v._tag === "Some" ? (({ value: [vn, vsp] }) => [checkErr(`unknown type parameter '${vn}' in constructor '${c.name}' \u2014 declare it: type ${name} ${_Str_join5(" ", _Array_append11(vn, params))} = ...`, vsp)])(_v) : _v._tag === "None" ? [] : (() => {
        throw new Error("non-exhaustive match");
      })())(strayTypeVar$(params, f.fieldType)), c.fields), ctors);
    }
    default: {
      return [];
    }
  }
}, stmts);
var identChar = (c, first) => c === "_" || c === "$" || _Str_toLower(c) !== _Str_toUpper(c) || !first && _Str_contains3(c, "0123456789");
var identFrom = (s, i) => i >= _Str_length5(s) ? true : identChar(_Option_unwrapOr8("", _Str_get4(i, s)), i === 0) && identFrom(s, i + 1);
var dupTags = _curry14(2, (ctors, seen) => ((_v) => _v.length === 0 ? [] : _v.length >= 1 ? (([c, ...rest]) => _Set_has4(c.tagLit, seen) ? [checkErr(`duplicate discriminant "${c.tagLit}" \u2014 constructor '${c.name}' reuses it`, c.span), ...dupTags(rest, seen)] : dupTags(rest, _Set_add3(c.tagLit, seen)))(_v) : (() => {
  throw new Error("non-exhaustive match");
})())(ctors));
var ctorTagErrs = _curry14(3, (name, nameSpan, ctors) => _Option_match13(_Array_get12(0, ctors), () => [], (first) => [...first.tagKey === "_tag" || identFrom(first.tagKey, 0) ? [] : [checkErr(`\`@tag("${first.tagKey}")\` on '${name}' is not a valid property name`, nameSpan)], ..._Array_flatMap4((c) => _Array_contains3(first.tagKey, keysOf(c.fields)) ? [checkErr(`constructor '${c.name}' has a field named '${first.tagKey}', which is also \`${name}\`'s discriminant`, c.span)] : [], ctors), ...dupTags(ctors, _Set_fromArray4([]))]));
var checkCtorTagsAll = (stmts) => _Array_flatMap4((s) => {
  const $match = s;
  switch ($match._tag) {
    case "SType": {
      const { name, nameSpan, ctors } = $match;
      return ctorTagErrs(name, nameSpan, ctors);
    }
    default: {
      return [];
    }
  }
}, stmts);
var checkCtorTags = (stmts) => _Array_get12(0, checkCtorTagsAll(stmts));
var topName = _curry14(3, (name, span, ctor) => ({ name, span, ctor }));
var topNames = (stmts) => _Array_flatMap4((s) => {
  const $match = s;
  switch ($match._tag) {
    case "SLet": {
      const { name, nameSpan } = $match;
      return [topName(name, nameSpan, false)];
    }
    case "SExtern": {
      const { name, nameSpan } = $match;
      return [topName(name, nameSpan, false)];
    }
    case "SType": {
      const { ctors } = $match;
      return map8((c) => topName(c.name, c.span, true), ctors);
    }
    case "SImport": {
      const { names } = $match;
      return map8((n) => topName(n.name, n.span, false), names);
    }
    case "SImportNs": {
      const { alias } = $match;
      return [topName(alias.name, alias.span, false)];
    }
    default: {
      return [];
    }
  }
}, stmts);
var checkDuplicateNamesAll = (stmts) => {
  const names = topNames(stmts);
  let i = 0;
  let seen = new Map;
  let errors = [];
  while (true) {
    {
      const $loopMatch = _Array_get12(i, names);
      if ($loopMatch._tag === "None") {
        return errors;
      }
      if ($loopMatch._tag === "Some") {
        const { value: n } = $loopMatch;
        {
          const $loopMatch = _Map_get6(n.name, seen);
          if ($loopMatch._tag === "None") {
            {
              const $recur0 = i + 1;
              const $recur1 = _Map_set4(n.name, n.ctor, seen);
              const $recur2 = errors;
              i = $recur0;
              seen = $recur1;
              errors = $recur2;
              continue;
            }
          }
          if ($loopMatch._tag === "Some") {
            const { value: prevCtor } = $loopMatch;
            {
              const $recur0 = i + 1;
              const $recur1 = seen;
              const $recur2 = prevCtor && n.ctor ? errors : [...errors, checkErr(`duplicate top-level name '${n.name}'`, n.span)];
              i = $recur0;
              seen = $recur1;
              errors = $recur2;
              continue;
            }
          }
          throw new Error("non-exhaustive match");
        }
      }
      throw new Error("non-exhaustive match");
    }
  }
};
var checkDuplicateNames = (stmts) => _Array_get12(0, checkDuplicateNamesAll(stmts));
var qualRefsFrom = (te) => {
  const $match = te;
  switch ($match._tag) {
    case "TyName": {
      return [];
    }
    case "TyArrow": {
      const { from, to } = $match;
      return [...qualRefsFrom(from), ...qualRefsFrom(to)];
    }
    case "TyApp": {
      const { args } = $match;
      return _Array_flatMap4(qualRefsFrom, args);
    }
    case "TyTuple": {
      const { elems } = $match;
      return _Array_flatMap4(qualRefsFrom, elems);
    }
    case "TyList": {
      const { elem } = $match;
      return qualRefsFrom(elem);
    }
    case "TyQual": {
      const { alias, name, nameSpan, args, span: sp } = $match;
      return [{ alias, name, nameSpan, qualSpan: sp }, ..._Array_flatMap4(qualRefsFrom, args)];
    }
    case "TyLit": {
      return [];
    }
    case "TyUnion": {
      const { members } = $match;
      return _Array_flatMap4(qualRefsFrom, members);
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
var letInAnnots = (e) => {
  const $match = e;
  switch ($match._tag) {
    case "ENum": {
      return [];
    }
    case "EUnit": {
      return [];
    }
    case "EBool": {
      return [];
    }
    case "EStr": {
      return [];
    }
    case "ERef": {
      return [];
    }
    case "ECall": {
      const { fn, args } = $match;
      return [...letInAnnots(fn), ..._Array_flatMap4(letInAnnots, args)];
    }
    case "ELambda": {
      const { params, body } = $match;
      return [...letInAnnots(body), ..._Array_flatMap4((p) => ((_v) => _v._tag === "LPSpanned" && _v.param._tag === "LPLabeled" && _v.param.defaultValue._tag === "Some" ? (({ param: { defaultValue: { value: d } } }) => letInAnnots(d))(_v) : _v._tag === "LPLabeled" && _v.defaultValue._tag === "Some" ? (({ defaultValue: { value: d } }) => letInAnnots(d))(_v) : [])(p), params)];
    }
    case "ELetIn": {
      const { annot, value, body } = $match;
      return [...letInAnnots(value), ...letInAnnots(body), ..._Option_match13(annot, () => [], (te) => [te])];
    }
    case "ELetBind": {
      const { value, body } = $match;
      return [...letInAnnots(value), ...letInAnnots(body)];
    }
    case "EPipe": {
      const { left, right } = $match;
      return [...letInAnnots(left), ...letInAnnots(right)];
    }
    case "EDo": {
      const { exprs } = $match;
      return _Array_flatMap4(letInAnnots, exprs);
    }
    case "ETernary": {
      const { cond, thenE, elseE } = $match;
      return [...letInAnnots(cond), ...letInAnnots(thenE), ...letInAnnots(elseE)];
    }
    case "EMatch": {
      const { scrutinee, arms } = $match;
      return [...letInAnnots(scrutinee), ..._Array_flatMap4((a) => [..._Option_match13(a.guard, () => [], (g) => letInAnnots(g)), ...letInAnnots(a.body)], arms)];
    }
    case "ERecord": {
      const { fields, spread } = $match;
      return [..._Option_match13(spread, () => [], (sp) => letInAnnots(sp)), ..._Array_flatMap4((f) => letInAnnots(f.value), fields)];
    }
    case "EField": {
      const { target } = $match;
      return letInAnnots(target);
    }
    case "ELoop": {
      const { params, body } = $match;
      return [..._Array_flatMap4((prm) => letInAnnots(prm.init), params), ...letInAnnots(body)];
    }
    case "ERecur": {
      const { args } = $match;
      return _Array_flatMap4(letInAnnots, args);
    }
    case "ETuple": {
      const { elements } = $match;
      return _Array_flatMap4(letInAnnots, elements);
    }
    case "EArr": {
      const { elements } = $match;
      return _Array_flatMap4(seqElemAnnots, elements);
    }
    case "EList": {
      const { elements } = $match;
      return _Array_flatMap4(seqElemAnnots, elements);
    }
    case "ESet": {
      const { elements } = $match;
      return _Array_flatMap4(seqElemAnnots, elements);
    }
    case "EMap": {
      const { entries } = $match;
      return _Array_flatMap4((en) => [...letInAnnots(en.key), ...letInAnnots(en.value)], entries);
    }
    case "EInterp": {
      const { parts } = $match;
      return _Array_flatMap4((prt) => {
        const $match$ = prt;
        switch ($match$._tag) {
          case "IPLit": {
            return [];
          }
          case "IPExpr": {
            const { expr: ex } = $match$;
            return letInAnnots(ex);
          }
          default: {
            throw new Error("non-exhaustive match");
          }
        }
      }, parts);
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
var seqElemAnnots = (el) => {
  const $match = el;
  switch ($match._tag) {
    case "SEExpr": {
      const { expr: e } = $match;
      return letInAnnots(e);
    }
    case "SESpread": {
      const { expr: e } = $match;
      return letInAnnots(e);
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
var writtenTypeExprs = (stmts) => _Array_flatMap4((s) => {
  const $match = s;
  switch ($match._tag) {
    case "SExtern": {
      const { typeExpr: te } = $match;
      return [te];
    }
    case "SLet": {
      const { annot, value } = $match;
      return [..._Option_match13(annot, () => [], (te) => [te]), ...letInAnnots(value)];
    }
    case "SExpr": {
      const { value } = $match;
      return letInAnnots(value);
    }
    case "SType": {
      const { ctors, alias, aliasType } = $match;
      return [..._Array_flatMap4((c) => map8((f) => f.fieldType, c.fields), ctors), ..._Option_match13(alias, () => [], (fields) => map8((f) => f.fieldType, fields)), ..._Option_match13(aliasType, () => [], (te) => [te])];
    }
    default: {
      return [];
    }
  }
}, stmts);
var emptyQuals = new Map;
var checkQualifiedTypeNames = _curry14(2, (stmts, quals) => {
  const nsAliases = _Set_fromArray4(_Array_flatMap4((s) => {
    const $match = s;
    switch ($match._tag) {
      case "SImportNs": {
        const { alias } = $match;
        return [alias.name];
      }
      default: {
        return [];
      }
    }
  }, stmts));
  return firstSome((q) => _Set_has4(q.alias, nsAliases) ? _Option_match13(_Map_get6(q.alias, quals), () => None13, (dep) => _Set_has4(q.name, dep.types) ? None13 : Some13(checkErr(`module alias '${q.alias}' has no exported type '${q.name}' \u2014 export it from the imported module ('export type ${q.name} = \u2026')`, q.nameSpan))) : Some13(checkErr(`unknown module alias '${q.alias}' in type '${q.alias}.${q.name}' \u2014 a qualified type name needs a matching 'import * as ${q.alias} from "\u2026"'`, q.qualSpan)), _Array_flatMap4(qualRefsFrom, writtenTypeExprs(stmts)));
});
var checkQualifiedTypeNamesAll = _curry14(2, (stmts, quals) => {
  const nsAliases = _Set_fromArray4(_Array_flatMap4((s) => {
    const $match = s;
    switch ($match._tag) {
      case "SImportNs": {
        const { alias } = $match;
        return [alias.name];
      }
      default: {
        return [];
      }
    }
  }, stmts));
  return _Array_flatMap4((q) => _Set_has4(q.alias, nsAliases) ? _Option_match13(_Map_get6(q.alias, quals), () => [], (dep) => _Set_has4(q.name, dep.types) ? [] : [checkErr(`module alias '${q.alias}' has no exported type '${q.name}' \u2014 export it from the imported module ('export type ${q.name} = \u2026')`, q.nameSpan)]) : [checkErr(`unknown module alias '${q.alias}' in type '${q.alias}.${q.name}' \u2014 a qualified type name needs a matching 'import * as ${q.alias} from "\u2026"'`, q.qualSpan)], _Array_flatMap4(qualRefsFrom, writtenTypeExprs(stmts)));
});
var duplicateLoopParam = (params) => {
  let i = 0;
  let seen = _Set_fromArray4([]);
  while (true) {
    {
      const $loopMatch = _Array_get12(i, params);
      if ($loopMatch._tag === "None") {
        return None13;
      }
      if ($loopMatch._tag === "Some") {
        const { value: p } = $loopMatch;
        if (_Set_has4(p.name, seen)) {
          return Some13(checkErr(`duplicate loop param '${p.name}'`, p.nameSpan));
        } else {
          {
            const $recur0 = i + 1;
            const $recur1 = _Set_add3(p.name, seen);
            i = $recur0;
            seen = $recur1;
            continue;
          }
        }
      }
      throw new Error("non-exhaustive match");
    }
  }
};
var checkLoopDo = (exprs, frame, tail) => {
  let i = 0;
  while (true) {
    {
      const $loopMatch = _Array_get12(i, exprs);
      if ($loopMatch._tag === "None") {
        return None13;
      }
      if ($loopMatch._tag === "Some") {
        const { value: expr } = $loopMatch;
        if (_Option_isNone(_Array_get12(i + 1, exprs))) {
          return checkLoopExpr(expr, frame, tail);
        } else {
          {
            const $loopMatch = checkLoopExpr(expr, frame, false);
            if ($loopMatch._tag === "Some") {
              const { value: error } = $loopMatch;
              return Some13(error);
            }
            if ($loopMatch._tag === "None") {
              i = i + 1;
              continue;
            }
            throw new Error("non-exhaustive match");
          }
        }
      }
      throw new Error("non-exhaustive match");
    }
  }
};
var checkLoopExpr = (e, frame, tail) => {
  const $match = e;
  switch ($match._tag) {
    case "ELoop": {
      const { params, body } = $match;
      return _Option_orElse(checkLoopExpr(body, Some13({ arity: length11(params), names: _Set_fromArray4(map8((p) => p.name, params)) }), true), _Option_orElse(firstSome((p) => checkLoopExpr(p.init, frame, false), params), duplicateLoopParam(params)));
    }
    case "ERecur": {
      const { args, span: sp } = $match;
      return _Option_match13(frame, () => Some13(checkErr("'recur' is only legal inside a loop body", sp)), (current) => !tail ? Some13(checkErr("'recur' must be in tail position of its enclosing loop", sp)) : length11(args) !== current.arity ? Some13(checkErr(`'recur' takes ${show6(current.arity)} argument${current.arity === 1 ? "" : "s"} (one per loop param), got ${show6(length11(args))}`, sp)) : firstSome((a) => checkLoopExpr(a, frame, false), args));
    }
    case "ETernary": {
      const { cond, thenE, elseE } = $match;
      return _Option_orElse(checkLoopExpr(elseE, frame, tail), _Option_orElse(checkLoopExpr(thenE, frame, tail), checkLoopExpr(cond, frame, false)));
    }
    case "EMatch": {
      const { scrutinee, arms } = $match;
      return _Option_orElse(firstSome((arm) => _Option_match13(arm.guard, () => checkLoopExpr(arm.body, frame, tail), (guard) => _Option_orElse(checkLoopExpr(arm.body, frame, tail), checkLoopExpr(guard, frame, false))), arms), checkLoopExpr(scrutinee, frame, false));
    }
    case "ELetIn": {
      const { name, nameSpan: nameSp, value, body } = $match;
      return _Option_orElse(checkLoopExpr(body, frame, tail), _Option_orElse(((_v) => _v._tag === "Some" && (({ value: current }) => _Set_has4(name, current.names))(_v) ? (({ value: current }) => Some13(checkErr(`'${name}' shadows a loop param inside the loop body; rename it`, nameSp)))(_v) : None13)(frame), checkLoopExpr(value, frame, false)));
    }
    case "ELetBind": {
      const { value, body } = $match;
      return _Option_orElse(checkLoopExpr(body, None13, false), checkLoopExpr(value, frame, false));
    }
    case "ELambda": {
      const { body } = $match;
      return checkLoopExpr(body, None13, false);
    }
    case "ECall": {
      const { fn, args } = $match;
      return _Option_orElse(firstSome((a) => checkLoopExpr(a, frame, false), args), checkLoopExpr(fn, frame, false));
    }
    case "EPipe": {
      const { left, right } = $match;
      return _Option_orElse(checkLoopExpr(right, frame, false), checkLoopExpr(left, frame, false));
    }
    case "EDo": {
      const { exprs } = $match;
      return checkLoopDo(exprs, frame, tail);
    }
    case "ERecord": {
      const { fields, spread } = $match;
      return _Option_orElse(firstSome((field) => checkLoopExpr(field.value, frame, false), fields), _Option_match13(spread, () => None13, (value) => checkLoopExpr(value, frame, false)));
    }
    case "EField": {
      const { target } = $match;
      return checkLoopExpr(target, frame, false);
    }
    case "ETuple": {
      const { elements } = $match;
      return firstSome((el) => checkLoopExpr(el, frame, false), elements);
    }
    case "EArr": {
      const { elements } = $match;
      return firstSome((el) => {
        const $match$ = el;
        switch ($match$._tag) {
          case "SEExpr": {
            const { expr: value } = $match$;
            return checkLoopExpr(value, frame, false);
          }
          case "SESpread": {
            const { expr: value } = $match$;
            return checkLoopExpr(value, frame, false);
          }
          default: {
            throw new Error("non-exhaustive match");
          }
        }
      }, elements);
    }
    case "EList": {
      const { elements } = $match;
      return firstSome((el) => {
        const $match$ = el;
        switch ($match$._tag) {
          case "SEExpr": {
            const { expr: value } = $match$;
            return checkLoopExpr(value, frame, false);
          }
          case "SESpread": {
            const { expr: value } = $match$;
            return checkLoopExpr(value, frame, false);
          }
          default: {
            throw new Error("non-exhaustive match");
          }
        }
      }, elements);
    }
    case "ESet": {
      const { elements } = $match;
      return firstSome((el) => {
        const $match$ = el;
        switch ($match$._tag) {
          case "SEExpr": {
            const { expr: value } = $match$;
            return checkLoopExpr(value, frame, false);
          }
          case "SESpread": {
            const { expr: value } = $match$;
            return checkLoopExpr(value, frame, false);
          }
          default: {
            throw new Error("non-exhaustive match");
          }
        }
      }, elements);
    }
    case "EMap": {
      const { entries } = $match;
      return firstSome((entry) => _Option_orElse(checkLoopExpr(entry.value, frame, false), checkLoopExpr(entry.key, frame, false)), entries);
    }
    case "EInterp": {
      const { parts } = $match;
      return firstSome((part) => {
        const $match$ = part;
        switch ($match$._tag) {
          case "IPLit": {
            return None13;
          }
          case "IPExpr": {
            const { expr: value } = $match$;
            return checkLoopExpr(value, frame, false);
          }
          default: {
            throw new Error("non-exhaustive match");
          }
        }
      }, parts);
    }
    default: {
      return None13;
    }
  }
};
var checkLoops = (stmts) => firstSome((stmt) => {
  const $match = stmt;
  switch ($match._tag) {
    case "SLet": {
      const { value } = $match;
      return checkLoopExpr(value, None13, false);
    }
    case "SExpr": {
      const { value } = $match;
      return checkLoopExpr(value, None13, false);
    }
    default: {
      return None13;
    }
  }
}, stmts);
var loopParamErrors = (params) => {
  let i = 0;
  let seen = _Set_fromArray4([]);
  let errors = [];
  while (true) {
    {
      const $loopMatch = _Array_get12(i, params);
      if ($loopMatch._tag === "None") {
        return errors;
      }
      if ($loopMatch._tag === "Some") {
        const { value: p } = $loopMatch;
        {
          const $recur0 = i + 1;
          const $recur1 = _Set_add3(p.name, seen);
          const $recur2 = _Set_has4(p.name, seen) ? [...errors, checkErr(`duplicate loop param '${p.name}'`, p.nameSpan)] : errors;
          i = $recur0;
          seen = $recur1;
          errors = $recur2;
          continue;
        }
      }
      throw new Error("non-exhaustive match");
    }
  }
};
var checkLoopDoAll = (exprs, frame, tail) => {
  let i = 0;
  let errors = [];
  while (true) {
    {
      const $loopMatch = _Array_get12(i, exprs);
      if ($loopMatch._tag === "None") {
        return errors;
      }
      if ($loopMatch._tag === "Some") {
        const { value: expr } = $loopMatch;
        {
          const isLast = _Option_isNone(_Array_get12(i + 1, exprs));
          {
            const $recur0 = i + 1;
            const $recur1 = [...errors, ...checkLoopExprs(expr, frame, isLast ? tail : false)];
            i = $recur0;
            errors = $recur1;
            continue;
          }
        }
      }
      throw new Error("non-exhaustive match");
    }
  }
};
var checkLoopExprs = (e, frame, tail) => {
  const $match = e;
  switch ($match._tag) {
    case "ELoop": {
      const { params, body } = $match;
      return [...loopParamErrors(params), ..._Array_flatMap4((p) => checkLoopExprs(p.init, frame, false), params), ...checkLoopExprs(body, Some13({ arity: length11(params), names: _Set_fromArray4(map8((p) => p.name, params)) }), true)];
    }
    case "ERecur": {
      const { args, span: sp } = $match;
      const siteErrors = _Option_match13(frame, () => [checkErr("'recur' is only legal inside a loop body", sp)], (current) => [...!tail ? [checkErr("'recur' must be in tail position of its enclosing loop", sp)] : [], ...length11(args) !== current.arity ? [checkErr(`'recur' takes ${show6(current.arity)} argument${current.arity === 1 ? "" : "s"} (one per loop param), got ${show6(length11(args))}`, sp)] : []]);
      return [...siteErrors, ..._Array_flatMap4((a) => checkLoopExprs(a, frame, false), args)];
    }
    case "ETernary": {
      const { cond, thenE, elseE } = $match;
      return [...checkLoopExprs(cond, frame, false), ...checkLoopExprs(thenE, frame, tail), ...checkLoopExprs(elseE, frame, tail)];
    }
    case "EMatch": {
      const { scrutinee, arms } = $match;
      return [...checkLoopExprs(scrutinee, frame, false), ..._Array_flatMap4((arm) => [..._Option_match13(arm.guard, () => [], (guard) => checkLoopExprs(guard, frame, false)), ...checkLoopExprs(arm.body, frame, tail)], arms)];
    }
    case "ELetIn": {
      const { name, nameSpan: nameSp, value, body } = $match;
      return [...((_v) => _v._tag === "Some" && (({ value: current }) => _Set_has4(name, current.names))(_v) ? (({ value: current }) => [checkErr(`'${name}' shadows a loop param inside the loop body; rename it`, nameSp)])(_v) : [])(frame), ...checkLoopExprs(value, frame, false), ...checkLoopExprs(body, frame, tail)];
    }
    case "ELetBind": {
      const { value, body } = $match;
      return [...checkLoopExprs(value, frame, false), ...checkLoopExprs(body, None13, false)];
    }
    case "ELambda": {
      const { body } = $match;
      return checkLoopExprs(body, None13, false);
    }
    case "ECall": {
      const { fn, args } = $match;
      return [...checkLoopExprs(fn, frame, false), ..._Array_flatMap4((a) => checkLoopExprs(a, frame, false), args)];
    }
    case "EPipe": {
      const { left, right } = $match;
      return [...checkLoopExprs(left, frame, false), ...checkLoopExprs(right, frame, false)];
    }
    case "EDo": {
      const { exprs } = $match;
      return checkLoopDoAll(exprs, frame, tail);
    }
    case "ERecord": {
      const { fields, spread } = $match;
      return [..._Option_match13(spread, () => [], (value) => checkLoopExprs(value, frame, false)), ..._Array_flatMap4((field) => checkLoopExprs(field.value, frame, false), fields)];
    }
    case "EField": {
      const { target } = $match;
      return checkLoopExprs(target, frame, false);
    }
    case "ETuple": {
      const { elements } = $match;
      return _Array_flatMap4((el) => checkLoopExprs(el, frame, false), elements);
    }
    case "EArr": {
      const { elements } = $match;
      return _Array_flatMap4((el) => {
        const $match$ = el;
        switch ($match$._tag) {
          case "SEExpr": {
            const { expr: value } = $match$;
            return checkLoopExprs(value, frame, false);
          }
          case "SESpread": {
            const { expr: value } = $match$;
            return checkLoopExprs(value, frame, false);
          }
          default: {
            throw new Error("non-exhaustive match");
          }
        }
      }, elements);
    }
    case "EList": {
      const { elements } = $match;
      return _Array_flatMap4((el) => {
        const $match$ = el;
        switch ($match$._tag) {
          case "SEExpr": {
            const { expr: value } = $match$;
            return checkLoopExprs(value, frame, false);
          }
          case "SESpread": {
            const { expr: value } = $match$;
            return checkLoopExprs(value, frame, false);
          }
          default: {
            throw new Error("non-exhaustive match");
          }
        }
      }, elements);
    }
    case "ESet": {
      const { elements } = $match;
      return _Array_flatMap4((el) => {
        const $match$ = el;
        switch ($match$._tag) {
          case "SEExpr": {
            const { expr: value } = $match$;
            return checkLoopExprs(value, frame, false);
          }
          case "SESpread": {
            const { expr: value } = $match$;
            return checkLoopExprs(value, frame, false);
          }
          default: {
            throw new Error("non-exhaustive match");
          }
        }
      }, elements);
    }
    case "EMap": {
      const { entries } = $match;
      return _Array_flatMap4((entry) => [...checkLoopExprs(entry.key, frame, false), ...checkLoopExprs(entry.value, frame, false)], entries);
    }
    case "EInterp": {
      const { parts } = $match;
      return _Array_flatMap4((part) => {
        const $match$ = part;
        switch ($match$._tag) {
          case "IPLit": {
            return [];
          }
          case "IPExpr": {
            const { expr: value } = $match$;
            return checkLoopExprs(value, frame, false);
          }
          default: {
            throw new Error("non-exhaustive match");
          }
        }
      }, parts);
    }
    default: {
      return [];
    }
  }
};
var checkLoopsAll = (stmts) => _Array_flatMap4((stmt) => {
  const $match = stmt;
  switch ($match._tag) {
    case "SLet": {
      const { value } = $match;
      return checkLoopExprs(value, None13, false);
    }
    case "SExpr": {
      const { value } = $match;
      return checkLoopExprs(value, None13, false);
    }
    default: {
      return [];
    }
  }
}, stmts);
var mergeMissing = _curry14(3, (keys, from, into) => ((_v) => _v.length === 0 ? into : _v.length >= 1 ? (([k, ...rest]) => _Option_match13(_Map_get6(k, from), () => mergeMissing(rest, from, into), (v) => mergeMissing(rest, from, _Map_has4(k, into) ? into : _Map_set4(k, v, into))))(_v) : (() => {
  throw new Error("non-exhaustive match");
})())(keys));
var checkWith = _curry14(3, (stmts, imported, quals) => _Option_match13(checkReservedNames(stmts), () => _Option_match13(checkReservedWords(stmts), () => _Option_match13(_Option_orElse(checkDuplicateNames(stmts), _Option_orElse(checkCtorTags(stmts), checkCtorFieldVars(stmts))), () => _Option_match13(checkQualifiedTypeNames(stmts, quals), () => _Option_match13(checkLoops(stmts), () => _Result_flatMap6((reg0) => ((reg) => _Option_match13(firstSome((s) => {
  const $match = s;
  switch ($match._tag) {
    case "SLet": {
      const { value } = $match;
      return checkExpr(value, reg);
    }
    case "SExpr": {
      const { value } = $match;
      return checkExpr(value, reg);
    }
    default: {
      return None13;
    }
  }
}, stmts), () => Ok8(stmts), (e) => Err8(e)))({ ctors: mergeMissing(_Map_keys5(imported.ctors), imported.ctors, reg0.ctors), types: mergeMissing(_Map_keys5(imported.types), imported.types, reg0.types) }), buildRegistry(stmts)), (e) => Err8(e)), (e) => Err8(e)), (e) => Err8(e)), (e) => Err8(e)), (e) => Err8(e)));
var checkAllWith = _curry14(3, (stmts, imported, quals) => _Result_match4(buildRegistry(stmts), (e) => {
  const errors = [...checkReservedNamesAll(stmts), ...checkReservedWordsAll(stmts), ...checkCtorFieldVarsAll(stmts), ...checkCtorTagsAll(stmts), ...checkDuplicateNamesAll(stmts), ...checkQualifiedTypeNamesAll(stmts, quals), ...checkLoopsAll(stmts), e];
  return length11(errors) === 0 ? Ok8(stmts) : Err8(errors);
}, (reg0) => {
  const reg = { ctors: mergeMissing(_Map_keys5(imported.ctors), imported.ctors, reg0.ctors), types: mergeMissing(_Map_keys5(imported.types), imported.types, reg0.types) };
  const errors = [...checkReservedNamesAll(stmts), ...checkReservedWordsAll(stmts), ...checkCtorFieldVarsAll(stmts), ...checkCtorTagsAll(stmts), ...checkDuplicateNamesAll(stmts), ...checkQualifiedTypeNamesAll(stmts, quals), ...checkLoopsAll(stmts), ..._Array_flatMap4((stmt) => {
    const $match = stmt;
    switch ($match._tag) {
      case "SLet": {
        const { value } = $match;
        return checkExprs(value, reg);
      }
      case "SExpr": {
        const { value } = $match;
        return checkExprs(value, reg);
      }
      default: {
        return [];
      }
    }
  }, stmts)];
  return length11(errors) === 0 ? Ok8(stmts) : Err8(errors);
}));
var checkAll = (stmts) => checkAllWith(stmts, { ctors: new Map, types: new Map }, emptyQuals);

import { Err as Err9, None as None16, Ok as Ok9, Some as Some16, _Array_append as _Array_append13, _Array_concat as _Array_concat7, _Array_find as _Array_find4, _Array_flatMap as _Array_flatMap5, _Array_get as _Array_get15, _Array_head as _Array_head4, _Array_prepend as _Array_prepend6, _Map_delete as _Map_delete2, _Map_get as _Map_get7, _Map_getOr as _Map_getOr6, _Map_has as _Map_has6, _Map_keys as _Map_keys6, _Map_set as _Map_set6, _Option_map, _Option_match as _Option_match16, _Option_unwrapOr as _Option_unwrapOr9, _Result_flatMap as _Result_flatMap7, _Result_map as _Result_map6, _Result_match as _Result_match5, _Set_add as _Set_add6, _Set_fromArray as _Set_fromArray7, _Set_has as _Set_has6, _Set_size as _Set_size2, _Set_toArray as _Set_toArray2, _Str_length as _Str_length6, _Str_replace, _Str_split as _Str_split7, _Str_startsWith as _Str_startsWith3, _curry as _curry17, _done as _done7, _recur as _recur7, _tuple as _tuple9, eq as eq12, filter as filter6, length as length13, map as map9, reduce as reduce4 } from "@mochi/compiler/runtime";

import { _Array_get as _Array_get13, _Option_match as _Option_match14, _Set_add as _Set_add4, _Set_fromArray as _Set_fromArray5, _curry as _curry15 } from "@mochi/compiler/runtime";
var addBinderNames = _curry15(2, (names, out) => ((_v) => _v.length === 0 ? out : _v.length >= 1 ? (([n, ...rest]) => addBinderNames(rest, _Set_add4(n, out)))(_v) : (() => {
  throw new Error("non-exhaustive match");
})())(names));
var patternNamesOpt = (p, out) => _Option_match14(p, () => out, (pat) => patternNames(pat, out));
var patternNamesAll = (pats, out) => ((_v) => _v.length === 0 ? out : _v.length >= 1 ? (([p, ...rest]) => patternNamesAll(rest, patternNames(p, out)))(_v) : (() => {
  throw new Error("non-exhaustive match");
})())(pats);
var patternNamesFields = (fields, out) => ((_v) => _v.length === 0 ? out : _v.length >= 1 ? (([f, ...rest]) => patternNamesFields(rest, patternNames(f.pat, out)))(_v) : (() => {
  throw new Error("non-exhaustive match");
})())(fields);
var patternNames = (p, out) => {
  const $match = p;
  switch ($match._tag) {
    case "PAs": {
      const { pat, name } = $match;
      return patternNames(pat, _Set_add4(name, out));
    }
    case "PBind": {
      const { name } = $match;
      return _Set_add4(name, out);
    }
    case "PTuple": {
      const { elems } = $match;
      return patternNamesAll(elems, out);
    }
    case "PRecord": {
      const { fields } = $match;
      return patternNamesFields(fields, out);
    }
    case "PCtor": {
      const { args } = $match;
      return patternNamesAll(args, out);
    }
    case "PArr": {
      const { elems, rest } = $match;
      return patternNamesOpt(rest, patternNamesAll(elems, out));
    }
    case "PList": {
      const { elems, rest } = $match;
      return patternNamesOpt(rest, patternNamesAll(elems, out));
    }
    case "POr": {
      const { alts } = $match;
      return patternNamesAll(alts, out);
    }
    case "PWild": {
      return out;
    }
    case "PUnit": {
      return out;
    }
    case "PLit": {
      return out;
    }
    case "PBool": {
      return out;
    }
    case "PStr": {
      return out;
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
var exprNamesAll = (exprs, out) => ((_v) => _v.length === 0 ? out : _v.length >= 1 ? (([e, ...rest]) => exprNamesAll(rest, exprNames(e, out)))(_v) : (() => {
  throw new Error("non-exhaustive match");
})())(exprs);
var exprNamesOpt = (e, out) => _Option_match14(e, () => out, (ex) => exprNames(ex, out));
var seqNames = (elems, out) => ((_v) => _v.length === 0 ? out : _v.length >= 1 && _v[0]._tag === "SEExpr" ? (([{ expr: e }, ...rest]) => seqNames(rest, exprNames(e, out)))(_v) : _v.length >= 1 && _v[0]._tag === "SESpread" ? (([{ expr: e }, ...rest]) => seqNames(rest, exprNames(e, out)))(_v) : (() => {
  throw new Error("non-exhaustive match");
})())(elems);
var fieldNames = (fields, out) => ((_v) => _v.length === 0 ? out : _v.length >= 1 ? (([f, ...rest]) => fieldNames(rest, exprNames(f.value, out)))(_v) : (() => {
  throw new Error("non-exhaustive match");
})())(fields);
var entryNames = (entries, out) => ((_v) => _v.length === 0 ? out : _v.length >= 1 ? (([ent, ...rest]) => entryNames(rest, exprNames(ent.value, exprNames(ent.key, out))))(_v) : (() => {
  throw new Error("non-exhaustive match");
})())(entries);
var interpNames = (parts, out) => ((_v) => _v.length === 0 ? out : _v.length >= 1 && _v[0]._tag === "IPLit" ? (([, ...rest]) => interpNames(rest, out))(_v) : _v.length >= 1 && _v[0]._tag === "IPExpr" ? (([{ expr: e }, ...rest]) => interpNames(rest, exprNames(e, out)))(_v) : (() => {
  throw new Error("non-exhaustive match");
})())(parts);
var armNames = (arms, out) => ((_v) => _v.length === 0 ? out : _v.length >= 1 ? (([arm, ...rest]) => ((out1) => ((out2) => armNames(rest, exprNames(arm.body, out2)))(exprNamesOpt(arm.guard, out1)))(patternNames(arm.pattern, out)))(_v) : (() => {
  throw new Error("non-exhaustive match");
})())(arms);
var loopBinderNames = (params, out) => ((_v) => _v.length === 0 ? out : _v.length >= 1 ? (([p, ...rest]) => loopBinderNames(rest, exprNames(p.init, _Set_add4(p.name, out))))(_v) : (() => {
  throw new Error("non-exhaustive match");
})())(params);
var paramBinderNames = (p, out) => {
  const $match = p;
  switch ($match._tag) {
    case "LPSpanned": {
      const { param: inner } = $match;
      return paramBinderNames(inner, out);
    }
    case "LPName": {
      const { name } = $match;
      return _Set_add4(name, out);
    }
    case "LPTuple": {
      const { names } = $match;
      return addBinderNames(names, out);
    }
    case "LPRecord": {
      const { fields } = $match;
      return addBinderNames(fields, out);
    }
    case "LPLabeled": {
      const { name, defaultValue } = $match;
      return exprNamesOpt(defaultValue, _Set_add4(name, out));
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
var paramNamesAll = (params, out) => ((_v) => _v.length === 0 ? out : _v.length >= 1 ? (([p, ...rest]) => paramNamesAll(rest, paramBinderNames(p, out)))(_v) : (() => {
  throw new Error("non-exhaustive match");
})())(params);
var exprNames = (e, out) => {
  const $match = e;
  switch ($match._tag) {
    case "ENum": {
      return out;
    }
    case "EUnit": {
      return out;
    }
    case "EBool": {
      return out;
    }
    case "EStr": {
      return out;
    }
    case "ERef": {
      return out;
    }
    case "EInterp": {
      const { parts } = $match;
      return interpNames(parts, out);
    }
    case "ECall": {
      const { fn, args } = $match;
      return exprNamesAll(args, exprNames(fn, out));
    }
    case "ELambda": {
      const { params, body } = $match;
      return exprNames(body, paramNamesAll(params, out));
    }
    case "ELetIn": {
      const { name, value, body } = $match;
      return exprNames(body, exprNames(value, _Set_add4(name, out)));
    }
    case "ELetBind": {
      const { param, value, body } = $match;
      return exprNames(body, paramBinderNames(param, exprNames(value, out)));
    }
    case "EPipe": {
      const { left, right } = $match;
      return exprNames(right, exprNames(left, out));
    }
    case "EDo": {
      const { exprs } = $match;
      return exprNamesAll(exprs, out);
    }
    case "ETernary": {
      const { cond, thenE, elseE } = $match;
      return exprNames(elseE, exprNames(thenE, exprNames(cond, out)));
    }
    case "EMatch": {
      const { scrutinee, arms } = $match;
      return armNames(arms, exprNames(scrutinee, out));
    }
    case "ERecord": {
      const { fields, spread } = $match;
      return fieldNames(fields, exprNamesOpt(spread, out));
    }
    case "EField": {
      const { target } = $match;
      return exprNames(target, out);
    }
    case "ELoop": {
      const { params, body } = $match;
      return exprNames(body, loopBinderNames(params, out));
    }
    case "ERecur": {
      const { args } = $match;
      return exprNamesAll(args, out);
    }
    case "ETuple": {
      const { elements } = $match;
      return exprNamesAll(elements, out);
    }
    case "EArr": {
      const { elements } = $match;
      return seqNames(elements, out);
    }
    case "EList": {
      const { elements } = $match;
      return seqNames(elements, out);
    }
    case "ESet": {
      const { elements } = $match;
      return seqNames(elements, out);
    }
    case "EMap": {
      const { entries } = $match;
      return entryNames(entries, out);
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
var namesFromStmts = (stmts, i, out) => ((_v) => _v._tag === "None" ? out : _v._tag === "Some" && _v.value._tag === "SLet" ? (({ value: { value } }) => namesFromStmts(stmts, i + 1, exprNames(value, out)))(_v) : _v._tag === "Some" && _v.value._tag === "SExpr" ? (({ value: { value } }) => namesFromStmts(stmts, i + 1, exprNames(value, out)))(_v) : _v._tag === "Some" ? namesFromStmts(stmts, i + 1, out) : (() => {
  throw new Error("non-exhaustive match");
})())(_Array_get13(i, stmts));
var localBinderNames = (stmts) => namesFromStmts(stmts, 0, _Set_fromArray5([]));

import { _Array_append as _Array_append12, _Array_drop as _Array_drop2, _Array_get as _Array_get14, _Array_take as _Array_take3, _Map_getOr as _Map_getOr5, _Map_has as _Map_has5, _Map_set as _Map_set5, _Option_match as _Option_match15, _Set_add as _Set_add5, _Set_diff as _Set_diff2, _Set_fromArray as _Set_fromArray6, _Set_has as _Set_has5, _curry as _curry16, _done as _done6, _recur as _recur6, eq as eq11, length as length12, min as min2 } from "@mochi/compiler/runtime";
var hasIndex = _curry16(2, (v, st) => _Map_has5(v, st.index));
var indexOfV = _curry16(2, (v, st) => _Map_getOr5(-1, v, st.index));
var lowOfV = _curry16(2, (v, st) => _Map_getOr5(-1, v, st.low));
var neighborsOf = _curry16(2, (v, adj) => _Option_match15(_Array_get14(v, adj), () => [], (ws) => ws));
var indexOfFrom = _curry16(3, (v, xs, i) => {
  let j = i;
  while (true) {
    {
      const $loopMatch = _Array_get14(j, xs);
      if ($loopMatch._tag === "None") {
        return -1;
      }
      if ($loopMatch._tag === "Some") {
        const { value: x } = $loopMatch;
        if (eq11(x, v)) {
          return j;
        } else {
          j = j + 1;
          continue;
        }
      }
      throw new Error("non-exhaustive match");
    }
  }
});
var visitNeighbors = (v, ws, adj, st) => {
  let remaining = ws;
  let current = st;
  while (true) {
    const _step = ((_v) => _v.length === 0 ? _done6(current) : _v.length >= 1 ? (([w, ...rest]) => hasIndex(w, current) ? _Set_has5(w, current.onStack) ? _recur6(rest, { ...current, low: _Map_set5(v, min2(lowOfV(v, current), indexOfV(w, current)), current.low) }) : _recur6(rest, current) : ((next) => _recur6(rest, { ...next, low: _Map_set5(v, min2(lowOfV(v, next), lowOfV(w, next)), next.low) }))(connect(w, adj, current)))(_v) : (() => {
      throw new Error("non-exhaustive match");
    })())(remaining);
    if (_step._tag === "recur") {
      [remaining, current] = _step.args;
      continue;
    }
    return _step.value;
  }
};
var connect = (v, adj, st) => {
  const st1 = { ...st, index: _Map_set5(v, st.counter, st.index), low: _Map_set5(v, st.counter, st.low), onStack: _Set_add5(v, st.onStack), stack: _Array_append12(v, st.stack), counter: st.counter + 1 };
  const st2 = visitNeighbors(v, neighborsOf(v, adj), adj, st1);
  return lowOfV(v, st2) === indexOfV(v, st2) ? ((start) => ((comp) => ({ ...st2, onStack: _Set_diff2(st2.onStack, _Set_fromArray6(comp)), stack: _Array_take3(start, st2.stack), sccs: _Array_append12(comp, st2.sccs) }))(_Array_drop2(start, st2.stack)))(indexOfFrom(v, st2.stack, 0)) : st2;
};
var connectAllFrom = (i, n, adj, st) => {
  let j = i;
  let current = st;
  while (true) {
    if (j >= n) {
      return current;
    } else {
      {
        const $recur0 = j + 1;
        const $recur1 = hasIndex(j, current) ? current : connect(j, adj, current);
        j = $recur0;
        current = $recur1;
        continue;
      }
    }
  }
};
var stronglyConnected = (adj) => {
  const n = length12(adj);
  const initSt = { index: new Map([]), low: new Map([]), onStack: _Set_fromArray6([]), stack: [], counter: 0, sccs: [] };
  return connectAllFrom(0, n, adj, initSt).sccs;
};

var setLetBindMonad = _curry17(2, ($receiver, $value) => $receiver["monad"] = $value);
var setFieldOptional = _curry17(2, ($receiver, $value) => $receiver["optional"] = $value);
var exprSpan3 = (e) => {
  const $match = e;
  switch ($match._tag) {
    case "ENum": {
      const { span: sp } = $match;
      return sp;
    }
    case "EUnit": {
      const { span: sp } = $match;
      return sp;
    }
    case "EBool": {
      const { span: sp } = $match;
      return sp;
    }
    case "EStr": {
      const { span: sp } = $match;
      return sp;
    }
    case "ERef": {
      const { span: sp } = $match;
      return sp;
    }
    case "ECall": {
      const { span: sp } = $match;
      return sp;
    }
    case "ELambda": {
      const { span: sp } = $match;
      return sp;
    }
    case "ELetIn": {
      const { span: sp } = $match;
      return sp;
    }
    case "ELetBind": {
      const { span: sp } = $match;
      return sp;
    }
    case "EPipe": {
      const { span: sp } = $match;
      return sp;
    }
    case "EDo": {
      const { span: sp } = $match;
      return sp;
    }
    case "ETernary": {
      const { span: sp } = $match;
      return sp;
    }
    case "EMatch": {
      const { span: sp } = $match;
      return sp;
    }
    case "ELoop": {
      const { span: sp } = $match;
      return sp;
    }
    case "ERecur": {
      const { span: sp } = $match;
      return sp;
    }
    case "ERecord": {
      const { span: sp } = $match;
      return sp;
    }
    case "EField": {
      const { span: sp } = $match;
      return sp;
    }
    case "ETuple": {
      const { span: sp } = $match;
      return sp;
    }
    case "EArr": {
      const { span: sp } = $match;
      return sp;
    }
    case "EList": {
      const { span: sp } = $match;
      return sp;
    }
    case "ESet": {
      const { span: sp } = $match;
      return sp;
    }
    case "EMap": {
      const { span: sp } = $match;
      return sp;
    }
    case "EInterp": {
      const { span: sp } = $match;
      return sp;
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
var patSpan3 = (p) => {
  const $match = p;
  switch ($match._tag) {
    case "PWild": {
      const { span: sp } = $match;
      return sp;
    }
    case "PUnit": {
      const { span: sp } = $match;
      return sp;
    }
    case "PBind": {
      const { span: sp } = $match;
      return sp;
    }
    case "PAs": {
      const { span: sp } = $match;
      return sp;
    }
    case "PLit": {
      const { span: sp } = $match;
      return sp;
    }
    case "PBool": {
      const { span: sp } = $match;
      return sp;
    }
    case "PStr": {
      const { span: sp } = $match;
      return sp;
    }
    case "PTuple": {
      const { span: sp } = $match;
      return sp;
    }
    case "PRecord": {
      const { span: sp } = $match;
      return sp;
    }
    case "PCtor": {
      const { span: sp } = $match;
      return sp;
    }
    case "PArr": {
      const { span: sp } = $match;
      return sp;
    }
    case "PList": {
      const { span: sp } = $match;
      return sp;
    }
    case "POr": {
      const { span: sp } = $match;
      return sp;
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
var noSuggestions = [];
var noErrs = [];
var annotSpan = (t) => {
  const $match = t;
  switch ($match._tag) {
    case "TyName": {
      const { span: sp } = $match;
      return sp;
    }
    case "TyArrow": {
      const { span: sp } = $match;
      return sp;
    }
    case "TyApp": {
      const { span: sp } = $match;
      return sp;
    }
    case "TyTuple": {
      const { span: sp } = $match;
      return sp;
    }
    case "TyList": {
      const { span: sp } = $match;
      return sp;
    }
    case "TyQual": {
      const { span: sp } = $match;
      return sp;
    }
    case "TyLit": {
      const { span: sp } = $match;
      return sp;
    }
    case "TyUnion": {
      const { span: sp } = $match;
      return sp;
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
var typeErr = (msg, sp) => ({ message: msg, start: sp.start, end: sp.end, help: None16, suggestions: noSuggestions });
var typeErrHelp = (msg, sp, help) => ({ message: msg, start: sp.start, end: sp.end, help: Some16(help), suggestions: noSuggestions });
var typeErrSuggest = (msg, sp, help, hint) => ({ message: msg, start: sp.start, end: sp.end, help: Some16(help), suggestions: [{ title: `Did you mean '${hint}'?`, start: sp.start, end: sp.end, replaceWith: hint }] });
var lastSeg = (name) => {
  const parts = _Str_split7(".", name);
  return _Option_unwrapOr9(name, _Array_get15(length13(parts) - 1, parts));
};
var aliasRowFrom = _curry17(3, (fields, aliases, i) => _Option_match16(_Array_get15(i, fields), () => RowEmpty, (f) => (([t, _vars, _st]) => rField(f.name, t, aliasRowFrom(fields, aliases, i + 1), f.optional))(typeExprToType(f.fieldType, new Map, mkSt(0), aliases, _Set_fromArray7([])))));
var shownOfAlias = _curry17(2, (info, aliases) => length13(info.params) !== 0 ? None16 : _Option_match16(info.expr, () => length13(info.fields) === 0 ? None16 : Some16(showType(tRecord(aliasRowFrom(info.fields, aliases, 0)))), () => None16));
var longerPrint = _curry17(2, (p, q) => _Str_length6(p.shown) >= _Str_length6(q.shown));
var insertPrint = _curry17(2, (p, xs) => ((_v) => _v.length === 0 ? [p] : _v.length >= 1 ? (([q, ...rest]) => longerPrint(p, q) ? _Array_prepend6(p, xs) : _Array_prepend6(q, insertPrint(p, rest)))(_v) : (() => {
  throw new Error("non-exhaustive match");
})())(xs));
var printsFrom = (keys, aliases, i, acc) => _Option_match16(_Array_get15(i, keys), () => acc, (key) => _Option_match16(_Map_get7(key, aliases), () => printsFrom(keys, aliases, i + 1, acc), (info) => _Option_match16(shownOfAlias(info, aliases), () => printsFrom(keys, aliases, i + 1, acc), (shown) => printsFrom(keys, aliases, i + 1, insertPrint({ shown, name: lastSeg(key) }, acc)))));
var applyPrints = _curry17(3, (msg, prints, i) => _Option_match16(_Array_get15(i, prints), () => msg, (p) => applyPrints(_Str_replace(p.shown, p.name, msg), prints, i + 1)));
var nameAliases = (msg, aliases) => applyPrints(msg, printsFrom(_Map_keys6(aliases), aliases, 0, []), 0);
var u = (ctx, left, right, st, sp) => _Result_match5(unify(left, right, st), (e) => e.message === lazyListMsg ? Err9(typeErrHelp(e.message, sp, "force it first with `List.toArray`")) : Err9(typeErr(nameAliases(e.message, ctx.aliasMap), sp)), (newSt) => Ok9(newSt));
var checkFits = (ctx, actual, expected, st, sp) => _Result_match5(fits(actual, expected, st), (e) => Err9(typeErr(nameAliases(e.message, ctx.aliasMap), sp)), (newSt) => Ok9(newSt));
var bindParamNamesFrom = _curry17(3, (names, env, st) => ((_v) => _v.length === 0 ? _tuple9([], env, st) : _v.length >= 1 ? (([n, ...rest]) => (([t, st1]) => (([restTs, env2, st2]) => _tuple9(_Array_prepend6(t, restTs), env2, st2))(bindParamNamesFrom(rest, _Map_set6(n, mono(t), env), st1)))(freshVar(st)))(_v) : (() => {
  throw new Error("non-exhaustive match");
})())(names));
var bindParamFieldsFrom = (fields, env, row, st) => ((_v) => _v.length === 0 ? _tuple9(row, env, st) : _v.length >= 1 ? (([f, ...rest]) => (([ft, st1]) => bindParamFieldsFrom(rest, _Map_set6(f, mono(ft), env), rExtend(f, ft, row), st1))(freshVar(st)))(_v) : (() => {
  throw new Error("non-exhaustive match");
})())(fields);
var recordParamNamesFrom = (names, spans, types, i, st) => ((_v) => _v[0]._tag === "Some" && _v[1]._tag === "Some" && _v[2]._tag === "Some" ? (([{ value: n }, { value: sp }, { value: t }]) => recordParamNamesFrom(names, spans, types, i + 1, recordBinder(sp, t, "parameter", n, None16, st)))(_v) : st)(_tuple9(_Array_get15(i, names), _Array_get15(i, spans), _Array_get15(i, types)));
var envTypesOf = _curry17(2, (names, env) => _Array_flatMap5((n) => _Option_match16(_Map_get7(n, env), () => [], (sc) => [sc.ty]), names));
var bindParam = (p, env, st) => {
  const $match = p;
  switch ($match._tag) {
    case "LPSpanned": {
      const { param: inner, nameSpans: spans } = $match;
      return (([t, env1, st1]) => {
        const $match$ = inner;
        switch ($match$._tag) {
          case "LPTuple": {
            const { names } = $match$;
            const elems = ((_v) => _v._tag === "TyCon" ? (({ args: ts }) => ts)(_v) : [])(t);
            return _tuple9(t, env1, recordParamNamesFrom(names, spans, elems, 0, st1));
          }
          case "LPRecord": {
            const { fields } = $match$;
            return _tuple9(t, env1, recordParamNamesFrom(fields, spans, envTypesOf(fields, env1), 0, st1));
          }
          default: {
            return _tuple9(t, env1, st1);
          }
        }
      })(bindParam(inner, env, st));
    }
    case "LPName": {
      const { name } = $match;
      return (([t, st1]) => _tuple9(t, _Map_set6(name, mono(t), env), st1))(freshVar(st));
    }
    case "LPTuple": {
      const { names } = $match;
      return (([elems, env1, st1]) => _tuple9(tTuple(elems), env1, st1))(bindParamNamesFrom(names, env, st));
    }
    case "LPRecord": {
      const { fields } = $match;
      return (([rowBase, st1]) => (([row, env1, st2]) => _tuple9(tRecord(row), env1, st2))(bindParamFieldsFrom(fields, env, rowBase, st1)))(freshRowVar(st));
    }
    case "LPLabeled": {
      const { name } = $match;
      return (([t, st1]) => _tuple9(t, _Map_set6(name, mono(t), env), st1))(freshVar(st));
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
var bindParamsFrom = (params, env, st) => ((_v) => _v.length === 0 ? _tuple9([], env, st) : _v.length >= 1 ? (([p, ...rest]) => (([t, env1, st1]) => (([restTs, env2, st2]) => _tuple9(_Array_prepend6(t, restTs), env2, st2))(bindParamsFrom(rest, env1, st1)))(bindParam(p, env, st)))(_v) : (() => {
  throw new Error("non-exhaustive match");
})())(params);
var constrainParamAnnotsFrom = (ctx, params, paramTypes, vars, st) => ((_v) => _v.length === 0 ? Ok9(_tuple9(vars, st)) : _v.length >= 1 ? (([param, ...rest]) => ((_v) => _v.length === 0 ? Ok9(_tuple9(vars, st)) : _v.length >= 1 ? (([paramT, ...restTypes]) => ((_v) => _v._tag === "LPSpanned" && _v.param._tag === "LPName" && _v.param.annot._tag === "Some" ? (({ param: { annot: { value: te } } }) => (([annotT, vars1, st1]) => _Result_flatMap7((st2) => constrainParamAnnotsFrom(ctx, rest, restTypes, vars1, st2), checkFits(ctx, paramT, annotT, st1, annotSpan(te))))(typeExprToType(te, vars, st, ctx.aliasMap, _Set_fromArray7([]))))(_v) : constrainParamAnnotsFrom(ctx, rest, restTypes, vars, st))(param))(_v) : (() => {
  throw new Error("non-exhaustive match");
})())(paramTypes))(_v) : (() => {
  throw new Error("non-exhaustive match");
})())(params);
var arrowChain = (paramTypes, resultT) => ((_v) => _v.length === 0 ? tArrow(tUnit, resultT) : _v.length === 1 ? (([p]) => tArrow(p, resultT))(_v) : _v.length >= 1 ? (([p, ...rest]) => tArrow(p, arrowChain(rest, resultT)))(_v) : (() => {
  throw new Error("non-exhaustive match");
})())(paramTypes);
var ctxWithEnv = _curry17(2, (ctx, env) => ({ env, open: ctx.open, ns: ctx.ns, aliasMap: ctx.aliasMap, plugins: ctx.plugins, ops: ctx.ops, loopStack: ctx.loopStack, letOwner: ctx.letOwner, localNames: ctx.localNames, scopeNames: ctx.scopeNames }));
var ctxWithGroup = _curry17(3, (ctx, env, names) => ({ env, open: ctx.open, ns: ctx.ns, aliasMap: ctx.aliasMap, plugins: ctx.plugins, ops: ctx.ops, loopStack: ctx.loopStack, letOwner: ctx.letOwner, localNames: ctx.localNames, scopeNames: _Array_concat7(names, ctx.scopeNames) }));
var ctxWithLets = _curry17(3, (ctx, env, letOwner) => ({ env, open: ctx.open, ns: ctx.ns, aliasMap: ctx.aliasMap, plugins: ctx.plugins, ops: ctx.ops, loopStack: ctx.loopStack, letOwner, localNames: ctx.localNames, scopeNames: ctx.scopeNames }));
var ctxWithLoop = _curry17(4, (ctx, env, frame, letOwner) => ({ env, open: ctx.open, ns: ctx.ns, aliasMap: ctx.aliasMap, plugins: ctx.plugins, ops: ctx.ops, loopStack: _Array_prepend6(frame, ctx.loopStack), letOwner, localNames: ctx.localNames, scopeNames: ctx.scopeNames }));
var inferLoopParamsFrom = (ctx, params, i, envAcc, frameAcc, ownerAcc, st) => _Option_match16(_Array_get15(i, params), () => Ok9(_tuple9(frameAcc, envAcc, ownerAcc, st)), (p) => _Result_flatMap7(([t, st1]) => ((sp) => inferLoopParamsFrom(ctx, params, i + 1, _Map_set6(p.name, mono(t), envAcc), _Array_append13(t, frameAcc), _Map_set6(p.name, sp, ownerAcc), noteLet(sp, recordBinder(p.nameSpan, t, "let", p.name, None16, st1))))(exprSpan3(p.init)), inferExpr(ctx, p.init, st)));
var unifyRecurArgsFrom = (ctx, args, frame, i, st) => _Option_match16(_Array_get15(i, args), () => Ok9(st), (a) => _Result_flatMap7(([at, st1]) => _Option_match16(_Array_get15(i, frame), () => unifyRecurArgsFrom(ctx, args, frame, i + 1, st1), (pt) => _Result_flatMap7((st2) => unifyRecurArgsFrom(ctx, args, frame, i + 1, st2), u(ctx, at, pt, st1, exprSpan3(a)))), inferExpr(ctx, a, st)));
var inferRecur = (ctx, args, sp, st) => ((_v) => _v.length === 0 ? Err9(typeErr("'recur' is only legal inside a loop body", sp)) : _v.length >= 1 ? (([frame]) => _Result_flatMap7((st1) => (([t, st2]) => Ok9(_tuple9(t, st2)))(freshVar(st1)), unifyRecurArgsFrom(ctx, args, frame, 0, st)))(_v) : (() => {
  throw new Error("non-exhaustive match");
})())(ctx.loopStack);
var rowHasOptional = (row) => {
  const $match = row;
  switch ($match._tag) {
    case "RowExtend": {
      const { optional, rest } = $match;
      return optional || rowHasOptional(rest);
    }
    default: {
      return false;
    }
  }
};
var domainNeedsFits = (t, st) => {
  const $match = zonk(t, st);
  switch ($match._tag) {
    case "TyRecord": {
      const { row } = $match;
      return rowHasOptional(row);
    }
    default: {
      return false;
    }
  }
};
var rowAllOptional = (row) => {
  const $match = row;
  switch ($match._tag) {
    case "RowExtend": {
      const { optional, rest } = $match;
      return optional && rowAllOptional(rest);
    }
    default: {
      return true;
    }
  }
};
var domainIsOmittableRecord = (t, st) => {
  const $match = zonk(t, st);
  switch ($match._tag) {
    case "TyRecord": {
      const { row } = $match;
      return rowAllOptional(row);
    }
    default: {
      return false;
    }
  }
};
var isLabeledParam2 = (p) => {
  const $match = p;
  switch ($match._tag) {
    case "LPLabeled": {
      return true;
    }
    case "LPSpanned": {
      const { param: inner } = $match;
      return isLabeledParam2(inner);
    }
    default: {
      return false;
    }
  }
};
var splitLamParams = (params, positional, labeled) => ((_v) => _v.length === 0 ? _tuple9(positional, labeled) : _v.length >= 1 ? (([p, ...rest]) => isLabeledParam2(p) ? splitLamParams(rest, positional, _Array_append13(p, labeled)) : splitLamParams(rest, _Array_append13(p, positional), labeled))(_v) : (() => {
  throw new Error("non-exhaustive match");
})())(params);
var labFieldsFrom = (ctx, labs, env, vars, st) => ((_v) => _v.length === 0 ? Ok9(_tuple9([], st)) : _v.length >= 1 ? (([lab, ...rest]) => ((_v) => _v._tag === "LPSpanned" ? (({ param: inner }) => labFieldsFrom(ctx, [inner, ...rest], env, vars, st))(_v) : _v._tag === "LPLabeled" ? (({ name, annot, optional, defaultValue }) => (([fieldT, vars1, st1]) => _Result_flatMap7(([fieldT1, st2]) => ((bodyT) => ((omittable) => _Result_flatMap7(([fields, stN]) => Ok9(_tuple9(_Array_prepend6({ name, fieldType: fieldT1, omittable, bodyType: bodyT }, fields), stN)), labFieldsFrom(ctx, rest, env, vars1, st2)))(optional || _Option_match16(defaultValue, () => false, () => true)))(_Option_match16(defaultValue, () => optional ? tCon("Option", [fieldT1]) : fieldT1, () => fieldT1)), _Option_match16(defaultValue, () => Ok9(_tuple9(fieldT, st1)), (d) => _Result_flatMap7(([dt, s2]) => _Option_match16(annot, () => {
  const widened = widenLits(zonk(dt, s2));
  return _Result_flatMap7((s3) => Ok9(_tuple9(widened, s3)), u(ctx, fieldT, widened, s2, exprSpan3(d)));
}, () => _Result_flatMap7((s3) => Ok9(_tuple9(fieldT, s3)), checkFits(ctx, dt, fieldT, s2, exprSpan3(d)))), inferExpr(ctxWithEnv(ctx, env), d, st1)))))(_Option_match16(annot, () => (([t, s1]) => _tuple9(t, vars, s1))(freshVar(st)), (te) => typeExprToType(te, vars, st, ctx.aliasMap, _Set_fromArray7([])))))(_v) : labFieldsFrom(ctx, rest, env, vars, st))(lab))(_v) : (() => {
  throw new Error("non-exhaustive match");
})())(labs);
var rowOfLabFields = (fields) => ((_v) => _v.length === 0 ? RowEmpty : _v.length >= 1 ? (([f, ...rest]) => rField(f.name, f.fieldType, rowOfLabFields(rest), f.omittable))(_v) : (() => {
  throw new Error("non-exhaustive match");
})())(fields);
var envWithLabFields = _curry17(2, (fields, env) => ((_v) => _v.length === 0 ? env : _v.length >= 1 ? (([f, ...rest]) => envWithLabFields(rest, _Map_set6(f.name, mono(f.bodyType), env)))(_v) : (() => {
  throw new Error("non-exhaustive match");
})())(fields));
var recordLabParamsFrom = _curry17(3, (labs, fields, st) => ((_v) => _v.length === 0 ? st : _v.length >= 1 && _v[0]._tag === "LPSpanned" && _v[0].param._tag === "LPLabeled" && _v[0].nameSpans.length >= 1 ? (([{ param: { name }, nameSpans: [sp] }, ...rest]) => recordLabParamsFrom(rest, fields, _Option_match16(_Array_find4((f) => f.name === name, fields), () => st, (f) => recordBinder(sp, f.bodyType, "parameter", name, None16, st))))(_v) : _v.length >= 1 ? (([, ...rest]) => recordLabParamsFrom(rest, fields, st))(_v) : (() => {
  throw new Error("non-exhaustive match");
})())(labs));
var recordNameParamsFrom = (params, types, st) => ((_v) => _v[0].length >= 1 && _v[0][0]._tag === "LPSpanned" && _v[0][0].param._tag === "LPName" && _v[0][0].nameSpans.length >= 1 && _v[1].length >= 1 ? (([[{ param: { name }, nameSpans: [sp] }, ...rest], [t, ...ts]]) => recordNameParamsFrom(rest, ts, recordBinder(sp, t, "parameter", name, None16, st)))(_v) : _v[0].length >= 1 && _v[1].length >= 1 ? (([[, ...rest], [, ...ts]]) => recordNameParamsFrom(rest, ts, st))(_v) : st)(_tuple9(params, types));
var inferCallArgs = (ctx, fnT, args, st, callSpan) => ((_v) => _v.length === 0 ? Ok9(_tuple9(fnT, st)) : _v.length >= 1 ? (([arg, ...rest]) => _Result_flatMap7(([argT, st1]) => ((_v) => _v._tag === "TyFn" ? (({ from: fromT, to: toT }) => domainNeedsFits(fromT, st1) ? _Result_flatMap7((st2) => inferCallArgs(ctx, toT, rest, st2, callSpan), checkFits(ctx, argT, fromT, st1, exprSpan3(arg))) : (([resultT, st2]) => _Result_flatMap7((st3) => inferCallArgs(ctx, resultT, rest, st3, callSpan), u(ctx, fnT, tArrow(argT, resultT), st2, exprSpan3(arg))))(freshVar(st1)))(_v) : (([resultT, st2]) => _Result_flatMap7((st3) => inferCallArgs(ctx, resultT, rest, st3, callSpan), u(ctx, fnT, tArrow(argT, resultT), st2, exprSpan3(arg))))(freshVar(st1)))(resolve(fnT, st1)), inferExpr(ctx, arg, st)))(_v) : (() => {
  throw new Error("non-exhaustive match");
})())(args);
var isBuiltinCall = (ctx, name) => _Map_has6(name, ctx.letOwner) === false && _Set_has6(name, ctx.localNames) === false;
var reachesList = (t) => ((_v) => _v._tag === "TyCon" && _v.name === "List" ? true : _v._tag === "TyCon" && _v.name === "Task" ? false : _v._tag === "TyCon" && _v.name === "Promise" ? false : _v._tag === "TyCon" ? (({ args: targs }) => length13(filter6(reachesList, targs)) > 0)(_v) : _v._tag === "TyRecord" ? (({ row }) => rowReachesList(row))(_v) : false)(t);
var rowReachesList = (row) => {
  const $match = row;
  switch ($match._tag) {
    case "RowExtend": {
      const { fieldType: ft, rest } = $match;
      return reachesList(ft) || rowReachesList(rest);
    }
    default: {
      return false;
    }
  }
};
var checkEqEligible = (ctx, fn, fnT, st, builtin) => {
  const $match = fn;
  switch ($match._tag) {
    case "ERef": {
      const { name } = $match;
      return (name === "eq" || name === "compare") && (builtin || isBuiltinCall(ctx, name)) ? ((_v) => _v._tag === "TyFn" ? (({ from: operandT }) => reachesList(zonk(operandT, st)) ? Err9(typeErrHelp(lazyListMsg, exprSpan3(fn), "force it first with `List.toArray`")) : Ok9(undefined))(_v) : Ok9(undefined))(resolve(fnT, st)) : Ok9(undefined);
    }
    default: {
      return Ok9(undefined);
    }
  }
};
var isTupleParam = (p) => {
  const $match = p;
  switch ($match._tag) {
    case "LPSpanned": {
      const { param: inner } = $match;
      return isTupleParam(inner);
    }
    case "LPTuple": {
      return true;
    }
    default: {
      return false;
    }
  }
};
var inferTupleLet = (ctx, param, body, lamSpan, value, st) => _Result_flatMap7(([valueT, st1]) => (([paramT, bodyEnv, st2]) => _Result_flatMap7((st3) => _Result_flatMap7(([bodyT, st4]) => Ok9(_tuple9(bodyT, recordAt(lamSpan, tArrow(paramT, bodyT), st4))), inferExpr(ctxWithEnv(ctx, bodyEnv), body, st3)), u(ctx, paramT, valueT, st2, exprSpan3(value))))(bindParam(param, ctx.env, st1)), inferExpr(ctx, value, st));
var inferAppliedAt = (ctx, fn, fnT, args, builtin, st1) => ((_v) => _v.length === 0 ? ((_v) => _v._tag === "TyFn" ? (({ from: fromT, to: toT }) => domainIsOmittableRecord(fromT, st1) ? _Result_flatMap7((st2) => Ok9(_tuple9(toT, st2)), checkFits(ctx, tRecord(RowEmpty), fromT, st1, exprSpan3(fn))) : (([resultT, st2]) => _Result_flatMap7((st3) => Ok9(_tuple9(resultT, st3)), u(ctx, fnT, tArrow(tUnit, resultT), st2, exprSpan3(fn))))(freshVar(st1)))(_v) : (([resultT, st2]) => _Result_flatMap7((st3) => Ok9(_tuple9(resultT, st3)), u(ctx, fnT, tArrow(tUnit, resultT), st2, exprSpan3(fn))))(freshVar(st1)))(resolve(fnT, st1)) : _Result_flatMap7(([resultT, st2]) => _Result_map6((_) => _tuple9(resultT, st2), checkEqEligible(ctx, fn, fnT, st2, builtin)), inferCallArgs(ctx, fnT, args, st1, exprSpan3(fn))))(args);
var inferApplied = (ctx, fn, args, st) => _Result_flatMap7(([fnT, st1]) => inferAppliedAt(ctx, fn, fnT, args, false, st1), inferExpr(ctx, fn, st));
var inferOpCall = (ctx, fn, args, st) => {
  const $match = fn;
  switch ($match._tag) {
    case "ERef": {
      const { name } = $match;
      return _Option_match16(_Map_get7(name, ctx.ops), () => inferApplied(ctx, fn, args, st), (sc) => (([t, st1]) => inferAppliedAt(ctx, fn, t, args, true, recordAt(exprSpan3(fn), t, st1)))(instantiate(sc, st)));
    }
    default: {
      return inferApplied(ctx, fn, args, st);
    }
  }
};
var inferNormalCall = (ctx, fn, args, st) => ((_v) => _v[0]._tag === "ELambda" && _v[0].params.length === 1 && _v[1].length === 1 ? (([{ params: [param], body, span: lamSpan }, [value]]) => isTupleParam(param) ? inferTupleLet(ctx, param, body, lamSpan, value, st) : inferApplied(ctx, fn, args, st))(_v) : inferApplied(ctx, fn, args, st))(_tuple9(fn, args));
var inferTernary = (ctx, cond, thenE, elseE, st) => _Result_flatMap7(([condT, st1]) => _Result_flatMap7((st2) => _Result_flatMap7(([thenT, st3]) => _Result_flatMap7(([elseT, st4]) => _Result_flatMap7((st5) => Ok9(_tuple9(thenT, st5)), u(ctx, thenT, elseT, st4, exprSpan3(elseE))), inferExpr(ctx, elseE, st3)), inferExpr(ctx, thenE, st2)), u(ctx, condT, tBool, st1, exprSpan3(cond))), inferExpr(ctx, cond, st));
var bindNameOf = (p) => {
  const $match = p;
  switch ($match._tag) {
    case "LPSpanned": {
      const { param: inner } = $match;
      return bindNameOf(inner);
    }
    case "LPName": {
      const { name } = $match;
      return Some16(name);
    }
    default: {
      return None16;
    }
  }
};
var inferBindBody = (ctx, param, paramSpan, body, payloadT, mkBody, st) => (([paramT, bodyEnv, st1]) => _Result_flatMap7((st2) => ((stNamed) => _Result_flatMap7(([bodyT, st3]) => (([resT, st4]) => {
  const wantBody = mkBody(resT);
  return _Result_flatMap7((st5) => Ok9(_tuple9(wantBody, st5)), u(ctx, bodyT, wantBody, st4, exprSpan3(body)));
})(freshVar(st3)), inferExpr(ctxWithEnv(ctx, bodyEnv), body, stNamed)))(_Option_match16(bindNameOf(param), () => st2, (name) => recordBinder(paramSpan, payloadT, "let", name, None16, st2))), u(ctx, paramT, payloadT, st1, paramSpan)))(bindParam(param, ctx.env, st));
var inferTwoSlotBind = (ctx, param, paramSpan, value, body, valT, ctor, st) => (([payloadT, st1]) => (([errT, st2]) => _Result_flatMap7((st3) => inferBindBody(ctx, param, paramSpan, body, payloadT, (resT) => tCon(ctor, [resT, errT]), st3), u(ctx, valT, tCon(ctor, [payloadT, errT]), st2, exprSpan3(value))))(freshVar(st1)))(freshVar(st));
var inferQuestionBind = (ctx, bind, param, paramSpan, value, body, valT, st) => {
  const $match = resolve(valT, st);
  switch ($match._tag) {
    case "TyVar": {
      const $written = setLetBindMonad(bind, "Result");
      return inferTwoSlotBind(ctx, param, paramSpan, value, body, valT, "Result", st);
    }
    case "TyCon": {
      const { name } = $match;
      return name === "Option" ? (($written) => (([payloadT, st1]) => _Result_flatMap7((st2) => inferBindBody(ctx, param, paramSpan, body, payloadT, (resT) => tCon("Option", [resT]), st2), u(ctx, valT, tCon("Option", [payloadT]), st1, exprSpan3(value))))(freshVar(st)))(setLetBindMonad(bind, "Option")) : name === "Result" ? (($written) => inferTwoSlotBind(ctx, param, paramSpan, value, body, valT, "Result", st))(setLetBindMonad(bind, "Result")) : Err9(typeErr(`let? requires Option or Result, got ${showType(zonk(valT, st))}`, exprSpan3(value)));
    }
    default: {
      return Err9(typeErr(`let? requires Option or Result, got ${showType(zonk(valT, st))}`, exprSpan3(value)));
    }
  }
};
var inferLetBind = (ctx, bind, param, paramSpan, monad, value, body, st) => _Result_flatMap7(([valT, st1]) => monad === "Task" ? inferTwoSlotBind(ctx, param, paramSpan, value, body, valT, "Task", st1) : inferQuestionBind(ctx, bind, param, paramSpan, value, body, valT, st1), inferExpr(ctx, value, st));
var inferRecordRow = (ctx, fields, st) => ((_v) => _v.length === 0 ? Ok9(_tuple9(RowEmpty, st)) : _v.length >= 1 ? (([f, ...rest]) => _Result_flatMap7(([restRow, st1]) => _Result_flatMap7(([ft, st2]) => Ok9(_tuple9(rExtend(f.name, ft, restRow), st2)), inferExpr(ctx, f.value, st1)), inferRecordRow(ctx, rest, st)))(_v) : (() => {
  throw new Error("non-exhaustive match");
})())(fields);
var rWithTail = (row, tail) => {
  const $match = row;
  switch ($match._tag) {
    case "RowEmpty": {
      return tail;
    }
    case "RowVar": {
      const { id } = $match;
      return rVar(id);
    }
    case "RowExtend": {
      const { label, fieldType, optional, rest } = $match;
      return rField(label, fieldType, rWithTail(rest, tail), optional);
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
var lookupField = (row, name) => {
  const $match = row;
  switch ($match._tag) {
    case "RowExtend": {
      const { label, fieldType, optional, rest } = $match;
      return label === name ? Some16(_tuple9(fieldType, optional)) : lookupField(rest, name);
    }
    default: {
      return None16;
    }
  }
};
var rowEndsEmpty = (row) => {
  const $match = row;
  switch ($match._tag) {
    case "RowEmpty": {
      return true;
    }
    case "RowExtend": {
      const { rest } = $match;
      return rowEndsEmpty(rest);
    }
    case "RowVar": {
      return false;
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
var inferFieldAccess = (ctx, field, target, name, sp, st) => _Result_flatMap7(([targetT, st1]) => ((zonked) => ((_v) => _v._tag === "TyRecord" ? (({ row }) => ((_v) => _v._tag === "Some" ? (({ value: [ft, optional] }) => optional ? (($written) => Ok9(_tuple9(tCon("Option", [ft]), st1)))(setFieldOptional(field, true)) : Ok9(_tuple9(ft, st1)))(_v) : _v._tag === "None" ? rowEndsEmpty(row) ? Err9(typeErr(`record missing field '${name}'`, sp)) : inferDuckField(ctx, targetT, name, sp, st1) : (() => {
  throw new Error("non-exhaustive match");
})())(lookupField(row, name)))(_v) : inferDuckField(ctx, targetT, name, sp, st1))(zonked))(zonk(targetT, st1)), inferExpr(ctx, target, st));
var inferDuckField = (ctx, targetT, name, sp, st) => (([fieldT, st2]) => (([restRow, st3]) => _Result_flatMap7((st4) => Ok9(_tuple9(fieldT, st4)), u(ctx, targetT, tRecord(rExtend(name, fieldT, restRow)), st3, sp)))(freshRowVar(st2)))(freshVar(st));
var inferNsField = (ctx, tname, name, sp, st) => _Option_match16(_Map_get7(name, _Map_getOr6(new Map, tname, ctx.ns)), () => Err9(typeErr(`'${tname}' has no member '${name}'`, sp)), (sc) => (([t, st1]) => Ok9(_tuple9(t, st1)))(instantiate(sc, st)));
var inferInterpParts = (ctx, parts, st) => ((_v) => _v.length === 0 ? Ok9(st) : _v.length >= 1 && _v[0]._tag === "IPLit" ? (([, ...rest]) => inferInterpParts(ctx, rest, st))(_v) : _v.length >= 1 && _v[0]._tag === "IPExpr" ? (([{ expr: ex }, ...rest]) => _Result_flatMap7(([t, st1]) => _Result_flatMap7((st2) => inferInterpParts(ctx, rest, st2), u(ctx, t, tString, st1, exprSpan3(ex))), inferExpr(ctx, ex, st)))(_v) : (() => {
  throw new Error("non-exhaustive match");
})())(parts);
var inferTupleElems = (ctx, elements, st) => ((_v) => _v.length === 0 ? Ok9(_tuple9([], st)) : _v.length >= 1 ? (([el, ...rest]) => _Result_flatMap7(([t, st1]) => _Result_flatMap7(([restTs, st2]) => Ok9(_tuple9(_Array_prepend6(t, restTs), st2)), inferTupleElems(ctx, rest, st1)), inferExpr(ctx, el, st)))(_v) : (() => {
  throw new Error("non-exhaustive match");
})())(elements);
var seqElemExpr2 = (el) => {
  const $match = el;
  switch ($match._tag) {
    case "SEExpr": {
      const { expr: e } = $match;
      return e;
    }
    case "SESpread": {
      const { expr: e } = $match;
      return e;
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
var inferSeqSlotsElems = (ctx, con, elem, elements, st) => ((_v) => _v.length === 0 ? Ok9(st) : _v.length >= 1 ? (([slot, ...rest]) => ((ex) => _Result_flatMap7(([et, st1]) => ((want) => _Result_flatMap7((st2) => inferSeqSlotsElems(ctx, con, elem, rest, st2), u(ctx, want, et, st1, exprSpan3(ex))))(((_v) => _v._tag === "SEExpr" ? elem : _v._tag === "SESpread" ? tCon(con, [elem]) : (() => {
  throw new Error("non-exhaustive match");
})())(slot)), inferExpr(ctx, ex, st)))(seqElemExpr2(slot)))(_v) : (() => {
  throw new Error("non-exhaustive match");
})())(elements);
var inferSeqSlots = (ctx, con, elements, st) => (([elem, st1]) => _Result_flatMap7((st2) => Ok9(_tuple9(tCon(con, [elem]), st2)), inferSeqSlotsElems(ctx, con, elem, elements, st1)))(freshVar(st));
var inferMapEntries = (ctx, k, v, entries, st) => ((_v) => _v.length === 0 ? Ok9(st) : _v.length >= 1 ? (([ent, ...rest]) => _Result_flatMap7(([kt, st1]) => _Result_flatMap7((st2) => _Result_flatMap7(([vt, st3]) => _Result_flatMap7((st4) => inferMapEntries(ctx, k, v, rest, st4), u(ctx, v, vt, st3, exprSpan3(ent.value))), inferExpr(ctx, ent.value, st2)), u(ctx, k, kt, st1, exprSpan3(ent.key))), inferExpr(ctx, ent.key, st)))(_v) : (() => {
  throw new Error("non-exhaustive match");
})())(entries);
var inferMapExpr = (ctx, entries, st) => (([k, st1]) => (([v, st2]) => _Result_flatMap7((st3) => Ok9(_tuple9(tCon("Map", [k, v]), st3)), inferMapEntries(ctx, k, v, entries, st2)))(freshVar(st1)))(freshVar(st));
var mergeBindingMapsFrom = _curry17(3, (keys, src, dest) => ((_v) => _v.length === 0 ? dest : _v.length >= 1 ? (([k, ...rest]) => _Option_match16(_Map_get7(k, src), () => mergeBindingMapsFrom(rest, src, dest), (v) => mergeBindingMapsFrom(rest, src, _Map_set6(k, v, dest))))(_v) : (() => {
  throw new Error("non-exhaustive match");
})())(keys));
var mergeBindingMaps = _curry17(2, (dest, src) => mergeBindingMapsFrom(_Map_keys6(src), src, dest));
var mergeEnvBindingsFrom = _curry17(3, (keys, bindings, env) => ((_v) => _v.length === 0 ? env : _v.length >= 1 ? (([k, ...rest]) => _Option_match16(_Map_get7(k, bindings), () => mergeEnvBindingsFrom(rest, bindings, env), (t) => mergeEnvBindingsFrom(rest, bindings, _Map_set6(k, mono(t), env))))(_v) : (() => {
  throw new Error("non-exhaustive match");
})())(keys));
var mergeEnvBindings = _curry17(2, (bindings, env) => mergeEnvBindingsFrom(_Map_keys6(bindings), bindings, env));
var inferArms = (ctx, scrutT, resultT, arms, st) => ((_v) => _v.length === 0 ? Ok9(st) : _v.length >= 1 ? (([arm, ...rest]) => _Result_flatMap7(([patT, bindings, st1]) => _Result_flatMap7((st2) => ((armCtx) => _Result_flatMap7((st3) => _Result_flatMap7(([bodyT, st4]) => _Result_flatMap7((st5) => inferArms(ctx, scrutT, resultT, rest, st5), u(ctx, resultT, bodyT, st4, exprSpan3(arm.body))), inferExpr(armCtx, arm.body, st3)), _Option_match16(arm.guard, () => Ok9(st2), (g) => _Result_flatMap7(([guardT, stg]) => u(ctx, tBool, guardT, stg, exprSpan3(g)), inferExpr(armCtx, g, st2)))))(ctxWithEnv(ctx, mergeEnvBindings(bindings, ctx.env))), u(ctx, scrutT, patT, st1, patSpan3(arm.pattern))), inferPat(ctx, arm.pattern, st)))(_v) : (() => {
  throw new Error("non-exhaustive match");
})())(arms);
var isPipeHole = (a) => ((_v) => _v._tag === "ERef" && _v.name === "_" ? true : false)(a);
var hasPipeHole = (right) => {
  const $match = right;
  switch ($match._tag) {
    case "ECall": {
      const { args: rargs } = $match;
      return length13(filter6(isPipeHole, rargs)) > 0;
    }
    default: {
      return false;
    }
  }
};
var isPipeAtom = (e) => {
  const $match = e;
  switch ($match._tag) {
    case "ERef": {
      return true;
    }
    case "ENum": {
      return true;
    }
    case "EStr": {
      return true;
    }
    case "EBool": {
      return true;
    }
    default: {
      return false;
    }
  }
};
var fillPipeHole = (left, right, sp) => {
  const $match = right;
  switch ($match._tag) {
    case "ECall": {
      const { fn: rfn, args: rargs, origin } = $match;
      const v = isPipeAtom(left) ? left : ERef("$pipe", sp);
      const call = ECall(rfn, map9((a) => isPipeHole(a) ? v : a, rargs), origin, sp);
      return isPipeAtom(left) ? call : ELetIn("$pipe", sp, None16, left, call, sp);
    }
    default: {
      return right;
    }
  }
};
var inferMatch = (ctx, scrutinee, arms, st) => _Result_flatMap7(([scrutT, st1]) => (([resultT, st2]) => _Result_flatMap7((st3) => Ok9(_tuple9(resultT, st3)), inferArms(ctx, scrutT, resultT, arms, st2)))(freshVar(st1)), inferExpr(ctx, scrutinee, st));
var inferExpr = (ctx, e, st) => _Result_flatMap7(([t, st1]) => Ok9(_tuple9(t, ((_v) => _v._tag === "EField" ? (({ name, span: sp }) => recordBinder(sp, t, "property", name, None16, st1))(_v) : recordAt(exprSpan3(e), t, st1))(e))), inferExprRaw(ctx, e, st));
var inferExprRaw = (ctx, e, st) => {
  const $match = e;
  switch ($match._tag) {
    case "ENum": {
      return Ok9(_tuple9(tNumber, st));
    }
    case "EUnit": {
      return Ok9(_tuple9(tUnit, st));
    }
    case "EBool": {
      return Ok9(_tuple9(tBool, st));
    }
    case "EStr": {
      const { value } = $match;
      return Ok9(_tuple9(tLit(value), st));
    }
    case "ERef": {
      const { name, span: sp } = $match;
      return _Option_match16(_Map_get7(name, ctx.env), () => ctx.open ? _Set_has6(name, ctx.localNames) ? Err9(typeErrHelp(`'${name}' is not in scope here`, sp, "it is bound elsewhere in this file, but not around this use \u2014 check the binder's extent")) : (([t, st1]) => Ok9(_tuple9(t, st1)))(freshVar(st)) : _Option_match16(closestName(name, _Map_keys6(ctx.env)), () => Err9(typeErrHelp(`unbound variable '${name}'`, sp, "bind the name before using it, or check the spelling")), (hint) => Err9(typeErrSuggest(`unbound variable '${name}'`, sp, `did you mean '${hint}'?`, hint))), (sc) => (([t, st1]) => Ok9(_tuple9(t, _Option_match16(_Map_get7(name, ctx.letOwner), () => st1, (vsp) => noteUse(vsp, t, st1)))))(instantiate(sc, st)));
    }
    case "ELambda": {
      const { params, body } = $match;
      return (([posParams, labParams]) => (([paramTypes, bodyEnv, st1]) => _Result_flatMap7(([annotVars, st2]) => _Result_flatMap7(([labFields, st3]) => ((allTypes) => ((st3Labs) => _Result_flatMap7(([bodyT, st4]) => Ok9(_tuple9(arrowChain(allTypes, bodyT), recordNameParamsFrom(posParams, paramTypes, st4))), inferExpr(ctxWithEnv(ctx, envWithLabFields(labFields, bodyEnv)), body, st3Labs)))(recordLabParamsFrom(labParams, labFields, st3)))(((_v) => _v.length === 0 ? paramTypes : _Array_append13(tRecord(rowOfLabFields(labFields)), paramTypes))(labParams)), labFieldsFrom(ctx, labParams, bodyEnv, annotVars, st2)), constrainParamAnnotsFrom(ctx, posParams, paramTypes, new Map, st1)))(bindParamsFrom(posParams, ctx.env, st)))(splitLamParams(params, [], []));
    }
    case "ELetIn": {
      const { name, nameSpan, annot, value, body, span: _span } = $match;
      const $match$ = value;
      switch ($match$._tag) {
        case "ELambda": {
          const lets = localLetsFrom(e);
          const idxOf = idxOfMap(lets);
          const tail = localTail(e);
          return (([localCtx, localSt, localErrs]) => _Option_match16(_Array_get15(0, localErrs), () => inferExpr(localCtx, tail, localSt), (firstErr) => Err9(firstErr)))(processGroupsFrom(ctx, stronglyConnected(adjOf(lets, idxOf)), lets, st, noErrs));
        }
        default: {
          return _Result_flatMap7(([valT, st1]) => _Result_flatMap7(([pinned, st2]) => ((widen) => ((sc) => ((vsp) => (($ctx) => inferExpr($ctx, body, noteLet(vsp, recordBinder(nameSpan, pinned, "let", name, None16, st2))))(ctxWithLets(ctx, _Map_set6(name, sc, ctx.env), _Map_set6(name, vsp, ctx.letOwner))))(exprSpan3(value)))(generalizeOver(ctx.env, ctx.scopeNames, pinned, st2, widen)))(_Option_match16(annot, () => true, () => false)), _Option_match16(annot, () => Ok9(_tuple9(valT, st1)), (te) => (([at, , stA]) => _Result_map6((stB) => _tuple9(at, stB), checkFits(ctx, valT, at, stA, annotSpan(te))))(typeExprToType(te, new Map, st1, ctx.aliasMap, _Set_fromArray7([]))))), inferExpr(ctx, value, st));
        }
      }
    }
    case "ELetBind": {
      const { param, paramSpan, monad, value, body } = $match;
      return inferLetBind(ctx, e, param, paramSpan, monad, value, body, st);
    }
    case "ECall": {
      const { fn, args, origin } = $match;
      const api = { inferExpr: _curry17(2, (e, st0) => inferExpr(ctx, e, st0)), unify: _curry17(4, (left, right, st0, sp) => u(ctx, left, right, st0, sp)) };
      return _Result_flatMap7((claimed) => _Option_match16(claimed, () => eq12(origin, Some16("op")) ? inferOpCall(ctx, fn, args, st) : inferNormalCall(ctx, fn, args, st), (r) => Ok9(r)), runInferCallHooks(inferCallHooksOf(ctx.plugins), fn, args, origin, st, api));
    }
    case "EPipe": {
      const { left, right, fast, span: sp } = $match;
      return inferExpr(ctx, hasPipeHole(right) ? fillPipeHole(left, right, sp) : fast ? ((_v) => _v._tag === "ECall" ? (({ fn: rfn, args: rargs, origin }) => ECall(rfn, _Array_prepend6(left, rargs), origin, sp))(_v) : ECall(right, [left], None16, sp))(right) : ECall(right, [left], None16, sp), st);
    }
    case "EDo": {
      const { exprs } = $match;
      return inferDo(ctx, exprs, st);
    }
    case "ETernary": {
      const { cond, thenE, elseE } = $match;
      return inferTernary(ctx, cond, thenE, elseE, st);
    }
    case "ERecord": {
      const { fields, spread, span: sp } = $match;
      return _Option_match16(spread, () => _Result_flatMap7(([row, st1]) => Ok9(_tuple9(tRecord(row), st1)), inferRecordRow(ctx, fields, st)), (spreadExpr) => _Result_flatMap7(([row, st1]) => _Result_flatMap7(([baseT, st2]) => (([tailVar, st3]) => _Result_flatMap7((st4) => Ok9(_tuple9(baseT, st4)), u(ctx, baseT, tRecord(rWithTail(row, tailVar)), st3, sp)))(freshRowVar(st2)), inferExpr(ctx, spreadExpr, st1)), inferRecordRow(ctx, fields, st)));
    }
    case "EField": {
      const { target, name, span: sp } = $match;
      const $match$ = target;
      switch ($match$._tag) {
        case "ERef": {
          const { name: tname } = $match$;
          return _Map_has6(tname, ctx.ns) && !_Map_has6(tname, ctx.env) ? inferNsField(ctx, tname, name, sp, st) : inferFieldAccess(ctx, e, target, name, sp, st);
        }
        default: {
          return inferFieldAccess(ctx, e, target, name, sp, st);
        }
      }
    }
    case "ETuple": {
      const { elements } = $match;
      return _Result_flatMap7(([elems, st1]) => Ok9(_tuple9(tTuple(elems), st1)), inferTupleElems(ctx, elements, st));
    }
    case "EArr": {
      const { elements } = $match;
      return inferSeqSlots(ctx, "Array", elements, st);
    }
    case "EList": {
      const { elements } = $match;
      return inferSeqSlots(ctx, "List", elements, st);
    }
    case "ESet": {
      const { elements } = $match;
      return inferSeqSlots(ctx, "Set", elements, st);
    }
    case "EMap": {
      const { entries } = $match;
      return inferMapExpr(ctx, entries, st);
    }
    case "EMatch": {
      const { scrutinee, arms } = $match;
      return inferMatch(ctx, scrutinee, arms, st);
    }
    case "ELoop": {
      const { params, body } = $match;
      return _Result_flatMap7(([frame, bodyEnv, bodyOwner, st1]) => inferExpr(ctxWithLoop(ctx, bodyEnv, frame, bodyOwner), body, st1), inferLoopParamsFrom(ctx, params, 0, ctx.env, [], ctx.letOwner, st));
    }
    case "ERecur": {
      const { args, span: sp } = $match;
      return inferRecur(ctx, args, sp, st);
    }
    case "EInterp": {
      const { parts } = $match;
      return _Result_flatMap7((st1) => Ok9(_tuple9(tString, st1)), inferInterpParts(ctx, parts, st));
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
var inferDo = (ctx, exprs, st) => ((_v) => _v.length === 0 ? Err9(typeErr("internal: empty do block", { start: 0, end: 0 })) : _v.length === 1 ? (([last]) => inferExpr(ctx, last, st))(_v) : _v.length >= 1 ? (([first, ...rest]) => _Result_flatMap7(([, st1]) => inferDo(ctx, rest, st1), inferExpr(ctx, first, st)))(_v) : (() => {
  throw new Error("non-exhaustive match");
})())(exprs);
var inferPatRecordFrom = (ctx, fields, row, bindings, st) => ((_v) => _v.length === 0 ? Ok9(_tuple9(row, bindings, st)) : _v.length >= 1 ? (([f, ...rest]) => _Result_flatMap7(([subT, subBindings, st1]) => inferPatRecordFrom(ctx, rest, rExtend(f.label, subT, row), mergeBindingMaps(bindings, subBindings), recordBinder(f.labelSpan, subT, "property", f.label, None16, st1)), inferPat(ctx, f.pat, st)))(_v) : (() => {
  throw new Error("non-exhaustive match");
})())(fields);
var inferPatRecord = (ctx, fields, st) => (([rowBase, st1]) => _Result_flatMap7(([row, bindings, st2]) => Ok9(_tuple9(tRecord(row), bindings, st2)), inferPatRecordFrom(ctx, fields, rowBase, new Map, st1)))(freshRowVar(st));
var inferPatCtorArgs = (ctx, ctor, curT, args, st, bindings, sp) => ((_v) => _v.length === 0 ? Ok9(_tuple9(curT, bindings, st)) : _v.length >= 1 ? (([argPat, ...rest]) => ((_v) => _v._tag === "TyFn" ? (({ from: fromT, to: toT }) => _Result_flatMap7(([subT, subBindings, st1]) => _Result_flatMap7((st2) => inferPatCtorArgs(ctx, ctor, toT, rest, st2, mergeBindingMaps(bindings, subBindings), sp), u(ctx, fromT, subT, st1, patSpan3(argPat))), inferPat(ctx, argPat, st)))(_v) : Err9(typeErr(`constructor '${ctor}' applied to too many arguments`, sp)))(resolve(curT, st)))(_v) : (() => {
  throw new Error("non-exhaustive match");
})())(args);
var inferPatTupleFrom = (ctx, elems, st) => ((_v) => _v.length === 0 ? Ok9(_tuple9([], new Map, st)) : _v.length >= 1 ? (([ep, ...rest]) => _Result_flatMap7(([t, bindings, st1]) => _Result_flatMap7(([restTs, restBindings, st2]) => Ok9(_tuple9(_Array_prepend6(t, restTs), mergeBindingMaps(restBindings, bindings), st2)), inferPatTupleFrom(ctx, rest, st1)), inferPat(ctx, ep, st)))(_v) : (() => {
  throw new Error("non-exhaustive match");
})())(elems);
var inferPatTuple = (ctx, elems, st) => _Result_flatMap7(([elemTs, bindings, st1]) => Ok9(_tuple9(tTuple(elemTs), bindings, st1)), inferPatTupleFrom(ctx, elems, st));
var inferSeqPatElems = (ctx, elem, elems, st) => ((_v) => _v.length === 0 ? Ok9(_tuple9(new Map, st)) : _v.length >= 1 ? (([ep, ...rest]) => _Result_flatMap7(([subT, subBindings, st1]) => _Result_flatMap7((st2) => _Result_flatMap7(([restBindings, st3]) => Ok9(_tuple9(mergeBindingMaps(restBindings, subBindings), st3)), inferSeqPatElems(ctx, elem, rest, st2)), u(ctx, elem, subT, st1, patSpan3(ep))), inferPat(ctx, ep, st)))(_v) : (() => {
  throw new Error("non-exhaustive match");
})())(elems);
var inferSeqPat = (ctx, con, elems, restPat, st) => (([elem, st1]) => {
  const seqT = tCon(con, [elem]);
  return _Result_flatMap7(([bindings, st2]) => _Option_match16(restPat, () => Ok9(_tuple9(seqT, bindings, st2)), (r) => _Result_flatMap7(([subT, subBindings, st3]) => _Result_flatMap7((st4) => Ok9(_tuple9(seqT, mergeBindingMaps(bindings, subBindings), st4)), u(ctx, subT, seqT, st3, patSpan3(r))), inferPat(ctx, r, st2))), inferSeqPatElems(ctx, elem, elems, st1));
})(freshVar(st));
var inferPat = (ctx, p, st) => _Result_flatMap7(([t, bindings, st1]) => Ok9(_tuple9(t, bindings, ((_v) => _v._tag === "PBind" ? (({ name, span: sp }) => recordBinder(sp, t, "parameter", name, None16, st1))(_v) : recordAt(patSpan3(p), t, st1))(p))), inferPatRaw(ctx, p, st));
var inferPatRaw = (ctx, p, st) => {
  const $match = p;
  switch ($match._tag) {
    case "PAs": {
      const { pat, name, nameSpan } = $match;
      return _Result_flatMap7(([t, bindings, st1]) => Ok9(_tuple9(t, _Map_set6(name, t, bindings), recordBinder(nameSpan, t, "parameter", name, None16, st1))), inferPat(ctx, pat, st));
    }
    case "PWild": {
      return (([t, st1]) => Ok9(_tuple9(t, new Map, st1)))(freshVar(st));
    }
    case "PUnit": {
      return Ok9(_tuple9(tUnit, new Map, st));
    }
    case "PLit": {
      return Ok9(_tuple9(tNumber, new Map, st));
    }
    case "PBool": {
      return Ok9(_tuple9(tBool, new Map, st));
    }
    case "PStr": {
      const { value } = $match;
      return Ok9(_tuple9(tLit(value), new Map, st));
    }
    case "PBind": {
      const { name } = $match;
      return (([t, st1]) => Ok9(_tuple9(t, _Map_set6(name, t, new Map), st1)))(freshVar(st));
    }
    case "PRecord": {
      const { fields } = $match;
      return inferPatRecord(ctx, fields, st);
    }
    case "PCtor": {
      const { ctor, args, ns, span: sp } = $match;
      return _Option_match16(ns, () => _Option_match16(_Map_get7(ctor, ctx.env), () => Err9(typeErr(`unknown constructor '${ctor}'`, sp)), (sc) => (([curT, st1]) => inferPatCtorArgs(ctx, ctor, curT, args, st1, new Map, sp))(instantiate(sc, st))), (alias) => _Option_match16(_Map_get7(ctor, _Map_getOr6(new Map, alias, ctx.ns)), () => Err9(typeErr(`'${alias}' has no member '${ctor}'`, sp)), (sc) => (([curT, st1]) => inferPatCtorArgs(ctx, ctor, curT, args, st1, new Map, sp))(instantiate(sc, st))));
    }
    case "PTuple": {
      const { elems } = $match;
      return inferPatTuple(ctx, elems, st);
    }
    case "PArr": {
      const { elems, rest } = $match;
      return inferSeqPat(ctx, "Array", elems, rest, st);
    }
    case "PList": {
      const { elems, rest } = $match;
      return inferSeqPat(ctx, "List", elems, rest, st);
    }
    case "POr": {
      const { alts, span: sp } = $match;
      return inferOrPat(ctx, alts, sp, st);
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
var unifyOrPatBinding = _curry17(6, (ctx, name, altBindings, bindings, st, sp) => _Option_match16(_Map_get7(name, bindings), () => Ok9(st), (prevT) => _Option_match16(_Map_get7(name, altBindings), () => Ok9(st), (ty) => u(ctx, prevT, ty, st, sp))));
var unifyOrPatBindings = _curry17(6, (ctx, names, altBindings, bindings, st, sp) => ((_v) => _v.length === 0 ? Ok9(st) : _v.length >= 1 ? (([name, ...rest]) => _Result_flatMap7((st1) => unifyOrPatBindings(ctx, rest, altBindings, bindings, st1, sp), unifyOrPatBinding(ctx, name, altBindings, bindings, st, sp)))(_v) : (() => {
  throw new Error("non-exhaustive match");
})())(names));
var inferOrPatAlts = (ctx, alts, i, t, bindings, st) => _Option_match16(_Array_get15(i, alts), () => Ok9(st), (alt) => _Result_flatMap7(([altT, altBindings, st1]) => _Result_flatMap7((st2) => _Result_flatMap7((st3) => inferOrPatAlts(ctx, alts, i + 1, t, bindings, st3), unifyOrPatBindings(ctx, _Map_keys6(altBindings), altBindings, bindings, st2, patSpan3(alt))), u(ctx, t, altT, st1, patSpan3(alt))), inferPat(ctx, alt, st)));
var inferOrPat = (ctx, alts, sp, st) => ((_v) => _v.length === 0 ? Err9(typeErr("or-pattern needs at least one alternative", sp)) : _v.length >= 1 ? (([first, ...rest]) => _Result_flatMap7(([t, bindings, st1]) => _Result_flatMap7((st2) => Ok9(_tuple9(t, bindings, st2)), inferOrPatAlts(ctx, rest, 0, t, bindings, st1)), inferPat(ctx, first, st)))(_v) : (() => {
  throw new Error("non-exhaustive match");
})())(alts);
var patternBindsOpt = (rest) => _Option_match16(rest, () => [], (r) => patternBinds(r));
var patternBinds = (p) => {
  const $match = p;
  switch ($match._tag) {
    case "PAs": {
      const { pat, name } = $match;
      return _Array_append13(name, patternBinds(pat));
    }
    case "PBind": {
      const { name } = $match;
      return [name];
    }
    case "PRecord": {
      const { fields } = $match;
      return _Array_flatMap5((f) => patternBinds(f.pat), fields);
    }
    case "PCtor": {
      const { args } = $match;
      return _Array_flatMap5(patternBinds, args);
    }
    case "PTuple": {
      const { elems } = $match;
      return _Array_flatMap5(patternBinds, elems);
    }
    case "PArr": {
      const { elems, rest } = $match;
      return _Array_concat7(_Array_flatMap5(patternBinds, elems), patternBindsOpt(rest));
    }
    case "PList": {
      const { elems, rest } = $match;
      return _Array_concat7(_Array_flatMap5(patternBinds, elems), patternBindsOpt(rest));
    }
    case "POr": {
      const { alts } = $match;
      return _Option_match16(_Array_head4(alts), () => [], (first) => patternBinds(first));
    }
    default: {
      return [];
    }
  }
};
var addAllFrom = _curry17(2, (names, set) => ((_v) => _v.length === 0 ? set : _v.length >= 1 ? (([n, ...rest]) => addAllFrom(rest, _Set_add6(n, set)))(_v) : (() => {
  throw new Error("non-exhaustive match");
})())(names));
var paramBound = (p, bound) => {
  const $match = p;
  switch ($match._tag) {
    case "LPSpanned": {
      const { param: inner } = $match;
      return paramBound(inner, bound);
    }
    case "LPName": {
      const { name } = $match;
      return _Set_add6(name, bound);
    }
    case "LPTuple": {
      const { names } = $match;
      return addAllFrom(names, bound);
    }
    case "LPRecord": {
      const { fields } = $match;
      return addAllFrom(fields, bound);
    }
    case "LPLabeled": {
      const { name } = $match;
      return _Set_add6(name, bound);
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
var lambdaBound = (params, bound) => ((_v) => _v.length === 0 ? bound : _v.length >= 1 ? (([p, ...rest]) => lambdaBound(rest, paramBound(p, bound)))(_v) : (() => {
  throw new Error("non-exhaustive match");
})())(params);
var labeledDefaultRefs = (params, bound, acc) => ((_v) => _v.length === 0 ? acc : _v.length >= 1 ? (([p, ...rest]) => ((_v) => _v._tag === "LPSpanned" ? (({ param: inner }) => labeledDefaultRefs([inner, ...rest], bound, acc))(_v) : _v._tag === "LPLabeled" && _v.defaultValue._tag === "Some" ? (({ defaultValue: { value: d } }) => labeledDefaultRefs(rest, bound, freeRefs(d, bound, acc)))(_v) : labeledDefaultRefs(rest, bound, acc))(p))(_v) : (() => {
  throw new Error("non-exhaustive match");
})())(params);
var loopBound = _curry17(2, (params, bound) => reduce4(_curry17(2, (b, p) => _Set_add6(p.name, b)), bound, params));
var loopInitRefsFrom = (params, i, bound, acc) => _Option_match16(_Array_get15(i, params), () => acc, (p) => loopInitRefsFrom(params, i + 1, bound, freeRefs(p.init, bound, acc)));
var freeRefsList = (es, bound, acc) => ((_v) => _v.length === 0 ? acc : _v.length >= 1 ? (([e, ...rest]) => freeRefsList(rest, bound, freeRefs(e, bound, acc)))(_v) : (() => {
  throw new Error("non-exhaustive match");
})())(es);
var freeRefsFields = (fields, bound, acc) => ((_v) => _v.length === 0 ? acc : _v.length >= 1 ? (([f, ...rest]) => freeRefsFields(rest, bound, freeRefs(f.value, bound, acc)))(_v) : (() => {
  throw new Error("non-exhaustive match");
})())(fields);
var freeRefsEntries = (entries, bound, acc) => ((_v) => _v.length === 0 ? acc : _v.length >= 1 ? (([ent, ...rest]) => freeRefsEntries(rest, bound, freeRefs(ent.value, bound, freeRefs(ent.key, bound, acc))))(_v) : (() => {
  throw new Error("non-exhaustive match");
})())(entries);
var freeRefsInterpParts = (parts, bound, acc) => ((_v) => _v.length === 0 ? acc : _v.length >= 1 && _v[0]._tag === "IPLit" ? (([, ...rest]) => freeRefsInterpParts(rest, bound, acc))(_v) : _v.length >= 1 && _v[0]._tag === "IPExpr" ? (([{ expr: ex }, ...rest]) => freeRefsInterpParts(rest, bound, freeRefs(ex, bound, acc)))(_v) : (() => {
  throw new Error("non-exhaustive match");
})())(parts);
var freeRefsArms = (arms, bound, acc) => ((_v) => _v.length === 0 ? acc : _v.length >= 1 ? (([arm, ...rest]) => ((armBound) => ((acc1) => freeRefsArms(rest, bound, freeRefs(arm.body, armBound, acc1)))(_Option_match16(arm.guard, () => acc, (g) => freeRefs(g, armBound, acc))))(addAllFrom(patternBinds(arm.pattern), bound)))(_v) : (() => {
  throw new Error("non-exhaustive match");
})())(arms);
var freeRefs = (e, bound, acc) => ((_v) => _v._tag === "ENum" ? acc : _v._tag === "EUnit" ? acc : _v._tag === "EBool" ? acc : _v._tag === "EStr" ? acc : _v._tag === "ERef" ? (({ name }) => _Set_has6(name, bound) ? acc : _Set_add6(name, acc))(_v) : _v._tag === "ECall" && _v.origin._tag === "Some" && _v.origin.value === "op" ? (({ args }) => freeRefsList(args, bound, acc))(_v) : _v._tag === "ECall" ? (({ fn, args }) => freeRefsList(args, bound, freeRefs(fn, bound, acc)))(_v) : _v._tag === "ELambda" ? (({ params, body }) => freeRefs(body, lambdaBound(params, bound), labeledDefaultRefs(params, bound, acc)))(_v) : _v._tag === "ELetIn" ? (({ name, value, body }) => ((valueBound) => ((acc1) => freeRefs(body, _Set_add6(name, bound), acc1))(freeRefs(value, valueBound, acc)))(((_v) => _v._tag === "ELambda" ? _Set_add6(name, bound) : bound)(value)))(_v) : _v._tag === "ELetBind" ? (({ param, value, body }) => ((acc1) => freeRefs(body, paramBound(param, bound), acc1))(freeRefs(value, bound, acc)))(_v) : _v._tag === "EPipe" ? (({ left, right }) => freeRefs(right, bound, freeRefs(left, bound, acc)))(_v) : _v._tag === "EDo" ? (({ exprs }) => freeRefsList(exprs, bound, acc))(_v) : _v._tag === "ETernary" ? (({ cond, thenE, elseE }) => freeRefs(elseE, bound, freeRefs(thenE, bound, freeRefs(cond, bound, acc))))(_v) : _v._tag === "EMatch" ? (({ scrutinee, arms }) => freeRefsArms(arms, bound, freeRefs(scrutinee, bound, acc)))(_v) : _v._tag === "ELoop" ? (({ params, body }) => freeRefs(body, loopBound(params, bound), loopInitRefsFrom(params, 0, bound, acc)))(_v) : _v._tag === "ERecur" ? (({ args }) => freeRefsList(args, bound, acc))(_v) : _v._tag === "ERecord" ? (({ fields, spread }) => freeRefsFields(fields, bound, _Option_match16(spread, () => acc, (s) => freeRefs(s, bound, acc))))(_v) : _v._tag === "EField" ? (({ target }) => freeRefs(target, bound, acc))(_v) : _v._tag === "ETuple" ? (({ elements }) => freeRefsList(elements, bound, acc))(_v) : _v._tag === "EArr" ? (({ elements }) => freeRefsList(map9(seqElemExpr2, elements), bound, acc))(_v) : _v._tag === "EList" ? (({ elements }) => freeRefsList(map9(seqElemExpr2, elements), bound, acc))(_v) : _v._tag === "ESet" ? (({ elements }) => freeRefsList(map9(seqElemExpr2, elements), bound, acc))(_v) : _v._tag === "EMap" ? (({ entries }) => freeRefsEntries(entries, bound, acc))(_v) : _v._tag === "EInterp" ? (({ parts }) => freeRefsInterpParts(parts, bound, acc))(_v) : (() => {
  throw new Error("non-exhaustive match");
})())(e);
var obligateBuiltin = _curry17(2, (name, sc) => name === "eq" ? { ...sc, eq: sc.vars, eqRows: sc.rvars } : name === "compare" ? { ...sc, ord: sc.vars, ordRows: sc.rvars } : sc);
var seedBuiltinsFrom = (keys, builtins, env, st) => ((_v) => _v.length === 0 ? env : _v.length >= 1 ? (([n, ...rest]) => _Option_match16(_Map_get7(n, builtins), () => seedBuiltinsFrom(rest, builtins, env, st), (t) => seedBuiltinsFrom(rest, builtins, _Map_set6(n, obligateBuiltin(n, generalize(env, t, st, true)), env), st)))(_v) : (() => {
  throw new Error("non-exhaustive match");
})())(keys);
var seedBuiltins = (builtins, env, st) => seedBuiltinsFrom(_Map_keys6(builtins), builtins, env, st);
var seedNsMembersFrom = _curry17(5, (keys, members, env, st, acc) => ((_v) => _v.length === 0 ? acc : _v.length >= 1 ? (([m, ...rest]) => _Option_match16(_Map_get7(m, members), () => seedNsMembersFrom(rest, members, env, st, acc), (t) => seedNsMembersFrom(rest, members, env, st, _Map_set6(m, generalize(env, t, st, true), acc))))(_v) : (() => {
  throw new Error("non-exhaustive match");
})())(keys));
var seedNsFrom = _curry17(5, (nsNames, namespaces, env, st, acc) => ((_v) => _v.length === 0 ? acc : _v.length >= 1 ? (([nsName, ...rest]) => _Option_match16(_Map_get7(nsName, namespaces), () => seedNsFrom(rest, namespaces, env, st, acc), (members) => seedNsFrom(rest, namespaces, env, st, _Map_set6(nsName, seedNsMembersFrom(_Map_keys6(members), members, env, st, new Map), acc))))(_v) : (() => {
  throw new Error("non-exhaustive match");
})())(nsNames));
var seedNs = _curry17(3, (namespaces, env, st) => seedNsFrom(_Map_keys6(namespaces), namespaces, env, st, new Map));
var seedNsImportsFrom = _curry17(3, (aliases, nsImports, ns) => ((_v) => _v.length === 0 ? ns : _v.length >= 1 ? (([alias, ...rest]) => _Option_match16(_Map_get7(alias, nsImports), () => seedNsImportsFrom(rest, nsImports, ns), (members) => seedNsImportsFrom(rest, nsImports, _Map_set6(alias, members, ns))))(_v) : (() => {
  throw new Error("non-exhaustive match");
})())(aliases));
var seedNsImports = _curry17(2, (nsImports, ns) => seedNsImportsFrom(_Map_keys6(nsImports), nsImports, ns));
var aliasMapFrom = (stmts, acc) => ((_v) => _v.length === 0 ? acc : _v.length >= 1 ? (([s, ...rest]) => ((_v) => _v._tag === "SType" && _v.alias._tag === "Some" ? (({ name, params, alias: { value: fields } }) => aliasMapFrom(rest, _Map_set6(name, { params, fields, expr: None16 }, acc)))(_v) : _v._tag === "SType" && _v.aliasType._tag === "Some" ? (({ name, params, aliasType: { value: te } }) => aliasMapFrom(rest, _Map_set6(name, { params, fields: [], expr: Some16(te) }, acc)))(_v) : aliasMapFrom(rest, acc))(s))(_v) : (() => {
  throw new Error("non-exhaustive match");
})())(stmts);
var noteVariant = _curry17(5, (name, params, ctors, aliasMap, st) => ((_v) => _v.length === 0 ? st : (([arm, st1]) => ({ ...st1, variants: _Map_set6(name, { arms: [arm] }, st1.variants) }))(variantArm(params, ctors, st, aliasMap)))(ctors));
var mergeVariantFrom = _curry17(3, (keys, extra, acc) => ((_v) => _v.length === 0 ? acc : _v.length >= 1 ? (([k, ...rest]) => _Map_has6(k, acc) ? mergeVariantFrom(rest, extra, acc) : _Option_match16(_Map_get7(k, extra), () => mergeVariantFrom(rest, extra, acc), (info) => mergeVariantFrom(rest, extra, _Map_set6(k, info, acc))))(_v) : (() => {
  throw new Error("non-exhaustive match");
})())(keys));
var registerCtorsFrom = _curry17(6, (ctors, typeName, params, aliasMap, env, st) => ((_v) => _v.length === 0 ? _tuple9(env, st) : _v.length >= 1 ? (([c, ...rest]) => (([sc, st1]) => registerCtorsFrom(rest, typeName, params, aliasMap, _Map_set6(c.name, sc, env), st1))(ctorScheme(typeName, params, c, st, aliasMap)))(_v) : (() => {
  throw new Error("non-exhaustive match");
})())(ctors));
var registerUserCtorsFrom = (stmts, aliasMap, env, st) => ((_v) => _v.length === 0 ? _tuple9(env, st) : _v.length >= 1 ? (([s, ...rest]) => ((_v) => _v._tag === "SType" ? (({ name, params, ctors }) => (([env1, st1]) => {
  const st2 = noteVariant(name, params, ctors, aliasMap, st1);
  return registerUserCtorsFrom(rest, aliasMap, env1, st2);
})(registerCtorsFrom(ctors, name, params, aliasMap, env, st)))(_v) : registerUserCtorsFrom(rest, aliasMap, env, st))(s))(_v) : (() => {
  throw new Error("non-exhaustive match");
})())(stmts);
var registerBuiltinCtorGroup = _curry17(6, (ctors, typeName, params, aliasMap, env, st) => ((_v) => _v.length === 0 ? _tuple9(env, st) : _v.length >= 1 ? (([c, ...rest]) => _Map_has6(c.name, env) ? registerBuiltinCtorGroup(rest, typeName, params, aliasMap, env, st) : (([sc, st1]) => registerBuiltinCtorGroup(rest, typeName, params, aliasMap, _Map_set6(c.name, sc, env), st1))(ctorScheme(typeName, params, c, st, aliasMap)))(_v) : (() => {
  throw new Error("non-exhaustive match");
})())(ctors));
var registerBuiltinCtorsFrom = _curry17(4, (decls, aliasMap, env, st) => ((_v) => _v.length === 0 ? _tuple9(env, st) : _v.length >= 1 ? (([d, ...rest]) => (([env1, st1]) => registerBuiltinCtorsFrom(rest, aliasMap, env1, st1))(registerBuiltinCtorGroup(d.ctors, d.name, d.params, aliasMap, env, st)))(_v) : (() => {
  throw new Error("non-exhaustive match");
})())(decls));
var registerExternsFrom = (stmts, aliasMap, env, st) => ((_v) => _v.length === 0 ? _tuple9(env, st) : _v.length >= 1 ? (([s, ...rest]) => ((_v) => _v._tag === "SExtern" ? (({ name, nameSpan, params, typeExpr, doc }) => (([vars, st0]) => (([t, , st1]) => {
  const sc = generalize(env, t, st1, false);
  return registerExternsFrom(rest, aliasMap, _Map_set6(name, sc, env), recordBinder(nameSpan, sc.ty, "extern", name, doc, st1));
})(typeExprToType(typeExpr, vars, st0, aliasMap, _Set_fromArray7([]))))(reduce4(_curry17(2, ([vs, s], param) => (([v, s1]) => _tuple9(_Map_set6(param, v, vs), s1))(freshVar(s))), _tuple9(new Map, st), params)))(_v) : registerExternsFrom(rest, aliasMap, env, st))(s))(_v) : (() => {
  throw new Error("non-exhaustive match");
})())(stmts);
var letsOfFrom = (stmts) => ((_v) => _v.length === 0 ? [] : _v.length >= 1 ? (([s, ...rest]) => ((_v) => _v._tag === "SLet" ? _Array_prepend6(s, letsOfFrom(rest)) : letsOfFrom(rest))(s))(_v) : (() => {
  throw new Error("non-exhaustive match");
})())(stmts);
var localLetsFrom = (e) => {
  const collect = _curry17(2, (current, acc) => {
    const $match = current;
    switch ($match._tag) {
      case "ELetIn": {
        const { name, nameSpan, annot, value, body, span } = $match;
        const $match$ = value;
        switch ($match$._tag) {
          case "ELambda": {
            return collect(body, _Array_append13(SLet(name, nameSpan, annot, value, false, None16, span), acc));
          }
          default: {
            return acc;
          }
        }
      }
      default: {
        return acc;
      }
    }
  });
  return collect(e, []);
};
var localTail = (e) => ((_v) => _v._tag === "ELetIn" && _v.value._tag === "ELambda" ? (({ body }) => localTail(body))(_v) : e)(e);
var idxOfFrom = (lets, i0, acc0) => {
  let i = i0;
  let acc = acc0;
  while (true) {
    const _step = ((_v) => _v._tag === "None" ? _done7(acc) : _v._tag === "Some" && _v.value._tag === "SLet" ? (({ value: { name } }) => _recur7(i + 1, _Map_set6(name, i, acc)))(_v) : _v._tag === "Some" ? _recur7(i + 1, acc) : (() => {
      throw new Error("non-exhaustive match");
    })())(_Array_get15(i, lets));
    if (_step._tag === "recur") {
      [i, acc] = _step.args;
      continue;
    }
    return _step.value;
  }
};
var idxOfMap = (lets) => idxOfFrom(lets, 0, new Map);
var depsOf = _curry17(2, (letStmt, idxOf) => {
  const $match = letStmt;
  switch ($match._tag) {
    case "SLet": {
      const { value } = $match;
      return _Array_flatMap5((r) => _Option_match16(_Map_get7(r, idxOf), () => [], (j) => [j]), _Set_toArray2(freeRefs(value, _Set_fromArray7([]), _Set_fromArray7([]))));
    }
    default: {
      return [];
    }
  }
});
var adjOf = _curry17(2, (lets, idxOf) => map9((s) => depsOf(s, idxOf), lets));
var groupOfFrom = _curry17(2, (idxs, lets) => ((_v) => _v.length === 0 ? [] : _v.length >= 1 ? (([i, ...rest]) => _Option_match16(_Array_get15(i, lets), () => groupOfFrom(rest, lets), (s) => _Array_prepend6(s, groupOfFrom(rest, lets))))(_v) : (() => {
  throw new Error("non-exhaustive match");
})())(idxs));
var preBindGroupFrom = (group, env, st) => ((_v) => _v.length === 0 ? _tuple9(env, st) : _v.length >= 1 ? (([s, ...rest]) => ((_v) => _v._tag === "SLet" ? (({ name }) => (([v, st1]) => preBindGroupFrom(rest, _Map_set6(name, mono(v), env), st1))(freshVar(st)))(_v) : preBindGroupFrom(rest, env, st))(s))(_v) : (() => {
  throw new Error("non-exhaustive match");
})())(group);
var inferMember = (ctx, name, annot, value, span, st) => ((_v) => _v._tag === "Err" ? (({ error: e }) => Err9({ err: e, st }))(_v) : _v._tag === "Ok" ? (({ value: [t, st1] }) => _Option_match16(_Map_get7(name, ctx.env), () => Err9({ err: typeErr(`internal: missing self-binding for '${name}'`, span), st: st1 }), (selfSc) => _Result_match5(u(ctx, selfSc.ty, t, st1, span), (e) => Err9({ err: e, st: st1 }), (st2) => _Option_match16(annot, () => Ok9(_tuple9(t, st2)), (te) => (([at, , stA]) => _Result_match5(checkFits(ctx, t, at, stA, annotSpan(te)), (e) => Err9({ err: e, st: stA }), (stB) => Ok9(_tuple9(at, stB))))(typeExprToType(te, new Map, st2, ctx.aliasMap, _Set_fromArray7([])))))))(_v) : (() => {
  throw new Error("non-exhaustive match");
})())(inferExpr(ctx, value, st));
var inferGroupFrom = (ctx, group, st, errs) => ((_v) => _v.length === 0 ? _tuple9(new Map, st, errs) : _v.length >= 1 ? (([s, ...rest]) => ((_v) => _v._tag === "SLet" ? (({ name, nameSpan, annot, value, doc, span }) => ((_v) => _v._tag === "Err" ? (({ error: me }) => inferGroupFrom(ctx, rest, me.st, _Array_append13(me.err, errs)))(_v) : _v._tag === "Ok" ? (({ value: [pinned, st3] }) => ((stNamed) => (([restTypes, st4, errs1]) => _tuple9(_Map_set6(name, pinned, restTypes), st4, errs1))(inferGroupFrom(ctx, rest, stNamed, errs)))(_Str_startsWith3("$", name) ? st3 : recordBinder(nameSpan, pinned, "let", name, doc, st3)))(_v) : (() => {
  throw new Error("non-exhaustive match");
})())(inferMember(ctx, name, annot, value, span, st)))(_v) : inferGroupFrom(ctx, rest, st, errs))(s))(_v) : (() => {
  throw new Error("non-exhaustive match");
})())(group);
var dropGroupFrom = _curry17(2, (group, env) => ((_v) => _v.length === 0 ? env : _v.length >= 1 ? (([s, ...rest]) => ((_v) => _v._tag === "SLet" ? (({ name }) => dropGroupFrom(rest, _Map_delete2(name, env)))(_v) : dropGroupFrom(rest, env))(s))(_v) : (() => {
  throw new Error("non-exhaustive match");
})())(group));
var groupNamesFrom = (group, acc) => ((_v) => _v.length === 0 ? acc : _v.length >= 1 ? (([s, ...rest]) => ((_v) => _v._tag === "SLet" ? (({ name }) => groupNamesFrom(rest, _Array_append13(name, acc)))(_v) : groupNamesFrom(rest, acc))(s))(_v) : (() => {
  throw new Error("non-exhaustive match");
})())(group);
var generalizeGroupFrom = (group, bodyTypes, preEnv, env, names, st) => ((_v) => _v.length === 0 ? env : _v.length >= 1 ? (([s, ...rest]) => ((_v) => _v._tag === "SLet" ? (({ name, annot }) => _Option_match16(_Map_get7(name, bodyTypes), () => generalizeGroupFrom(rest, bodyTypes, preEnv, _Option_match16(_Map_get7(name, preEnv), () => env, (sc) => _Map_set6(name, sc, env)), names, st), (t) => {
  const widen = _Option_match16(annot, () => true, () => false);
  return generalizeGroupFrom(rest, bodyTypes, preEnv, _Map_set6(name, generalizeOver(env, names, t, st, widen), env), names, st);
}))(_v) : generalizeGroupFrom(rest, bodyTypes, preEnv, env, names, st))(s))(_v) : (() => {
  throw new Error("non-exhaustive match");
})())(group);
var noteGroupLets = (group, letOwner, st) => ((_v) => _v.length === 0 ? _tuple9(letOwner, st) : _v.length >= 1 ? (([s, ...rest]) => ((_v) => _v._tag === "SLet" && (({ name, value }) => !_Str_startsWith3("$", name))(_v) ? (({ name, value }) => ((sp) => noteGroupLets(rest, _Map_set6(name, sp, letOwner), noteLet(sp, st)))(exprSpan3(value)))(_v) : noteGroupLets(rest, letOwner, st))(s))(_v) : (() => {
  throw new Error("non-exhaustive match");
})())(group);
var processGroupsFrom = (ctx, sccs, lets, st, errs) => ((_v) => _v.length === 0 ? _tuple9(ctx, st, errs) : _v.length >= 1 ? (([comp, ...restSccs]) => ((group) => (([preEnv, st1]) => {
  const preCtx = ctxWithGroup(ctx, preEnv, groupNamesFrom(group, []));
  return (([bodyTypes, st2, errs1]) => {
    const finalEnv = generalizeGroupFrom(group, bodyTypes, preEnv, dropGroupFrom(group, preEnv), ctx.scopeNames, st2);
    return (([finalOwner, st3]) => processGroupsFrom(ctxWithLets(ctx, finalEnv, finalOwner), restSccs, lets, st3, errs1))(noteGroupLets(group, ctx.letOwner, st2));
  })(inferGroupFrom(preCtx, group, st1, errs));
})(preBindGroupFrom(group, ctx.env, st)))(groupOfFrom(comp, lets)))(_v) : (() => {
  throw new Error("non-exhaustive match");
})())(sccs);
var inferExprStmtsFrom = (ctx, stmts, st, errs) => ((_v) => _v.length === 0 ? _tuple9(st, errs) : _v.length >= 1 ? (([s, ...rest]) => ((_v) => _v._tag === "SExpr" ? (({ value, span }) => ((_v) => _v._tag === "Err" ? (({ error: e }) => inferExprStmtsFrom(ctx, rest, st, _Array_append13(e, errs)))(_v) : _v._tag === "Ok" ? (({ value: [t, st1] }) => _Result_match5(u(ctx, t, tUnit, st1, span), (e) => inferExprStmtsFrom(ctx, rest, st1, _Array_append13(e, errs)), (st2) => inferExprStmtsFrom(ctx, rest, st2, errs)))(_v) : (() => {
  throw new Error("non-exhaustive match");
})())(inferExpr(ctx, value, st)))(_v) : inferExprStmtsFrom(ctx, rest, st, errs))(s))(_v) : (() => {
  throw new Error("non-exhaustive match");
})())(stmts);
var seedImportsFrom = _curry17(3, (keys, imports, env) => ((_v) => _v.length === 0 ? env : _v.length >= 1 ? (([k, ...rest]) => _Option_match16(_Map_get7(k, imports), () => seedImportsFrom(rest, imports, env), (sc) => seedImportsFrom(rest, imports, _Map_set6(k, sc, env))))(_v) : (() => {
  throw new Error("non-exhaustive match");
})())(keys));
var qualifyTe = _curry17(3, (te, alias, from) => {
  const $match = te;
  switch ($match._tag) {
    case "TyName": {
      const { name, span: sp } = $match;
      return _Map_has6(name, from) ? TyQual(alias, name, sp, [], sp) : te;
    }
    case "TyApp": {
      const { ctor, args, span: sp } = $match;
      const args1 = map9((a) => qualifyTe(a, alias, from), args);
      return _Map_has6(ctor, from) ? TyQual(alias, ctor, sp, args1, sp) : TyApp(ctor, args1, sp);
    }
    case "TyArrow": {
      const { from: fromTe, to: toTe, span: sp } = $match;
      return TyArrow(qualifyTe(fromTe, alias, from), qualifyTe(toTe, alias, from), sp);
    }
    case "TyTuple": {
      const { elems, span: sp } = $match;
      return TyTuple(map9((e) => qualifyTe(e, alias, from), elems), sp);
    }
    case "TyList": {
      const { elem, span: sp } = $match;
      return TyList(qualifyTe(elem, alias, from), sp);
    }
    case "TyUnion": {
      const { members, span: sp } = $match;
      return TyUnion(map9((m) => qualifyTe(m, alias, from), members), sp);
    }
    case "TyQual": {
      const { alias: inner, name, nameSpan: nsp, args, span: sp } = $match;
      const args1 = map9((a) => qualifyTe(a, alias, from), args);
      return _Map_has6(`${inner}.${name}`, from) ? TyQual(alias, `${inner}.${name}`, nsp, args1, sp) : TyQual(inner, name, nsp, args1, sp);
    }
    default: {
      return te;
    }
  }
});
var qualifyField = _curry17(3, (fld, alias, from) => ({ ...fld, fieldType: qualifyTe(fld.fieldType, alias, from) }));
var qualifyInfo = _curry17(3, (info, alias, from) => ({ params: info.params, fields: map9((f) => qualifyField(f, alias, from), info.fields), expr: _Option_map((te) => qualifyTe(te, alias, from), info.expr) }));
var qualAliasSeedFrom = _curry17(4, (names, alias, from, acc) => ((_v) => _v.length === 0 ? acc : _v.length >= 1 ? (([n, ...rest]) => qualAliasSeedFrom(rest, alias, from, _Option_match16(_Map_get7(n, from), () => acc, (info) => _Map_set6(`${alias}.${n}`, qualifyInfo(info, alias, from), acc))))(_v) : (() => {
  throw new Error("non-exhaustive match");
})())(names));
var qualAliasSeed = _curry17(3, (stmts, quals, acc) => ((_v) => _v.length === 0 ? acc : _v.length >= 1 ? (([s, ...rest]) => qualAliasSeed(rest, quals, ((_v) => _v._tag === "SImportNs" ? (({ alias }) => _Option_match16(_Map_get7(alias.name, quals), () => acc, (dep) => qualAliasSeedFrom(_Map_keys6(dep.aliases), alias.name, dep.aliases, acc)))(_v) : acc)(s)))(_v) : (() => {
  throw new Error("non-exhaustive match");
})())(stmts));
var zonkRecorded = (st) => map9((r) => ({ span: r.span, ty: zonk(r.ty, st), sym: r.sym }), recordedTypes(st));
var isConcrete = (t) => {
  const f = freeInType(t);
  return _Set_size2(f.tv) === 0 && _Set_size2(f.rv) === 0;
};
var allSameConcreteFrom = (shown, uses, i) => _Option_match16(_Array_get15(i, uses), () => true, (t) => isConcrete(t) && showType(t) === shown ? allSameConcreteFrom(shown, uses, i + 1) : false);
var allSameConcrete = (shown, uses) => allSameConcreteFrom(shown, uses, 0);
var resolveLetParamsFrom = (keys, st) => ((_v) => _v.length === 0 ? [] : _v.length >= 1 ? (([k, ...rest]) => ((tail) => ((uses) => _Option_match16(_Array_get15(0, uses), () => tail, (first) => allSameConcrete(showType(first), uses) ? _Option_match16(_Map_get7(k, st.letSpans), () => tail, (span) => _Array_prepend6({ span, ty: first, sym: None16 }, tail)) : tail))(map9((t) => zonk(t, st), _Map_getOr6([], k, st.letUses))))(resolveLetParamsFrom(rest, st)))(_v) : (() => {
  throw new Error("non-exhaustive match");
})())(keys);
var resolveLetParams = (st) => resolveLetParamsFrom(_Map_keys6(st.letSpans), st);
var runInferImports = _curry17(9, (stmts, builtins, namespaces, openMode, imports, nsImports, quals, pluginsOpt, importedVariants) => {
  const plugins = resolvePluginsDefault(pluginsOpt);
  const st0 = mkSt(1000);
  const env0 = seedBuiltins(builtins, new Map, st0);
  const ns0 = seedNsImports(nsImports, seedNs(namespaces, env0, st0));
  const aliasMap = aliasMapFrom(stmts, qualAliasSeed(stmts, quals, new Map));
  return (([env1, st1]) => (([env2, st2]) => (([env3, st3]) => {
    const env4 = seedImportsFrom(_Map_keys6(imports), imports, env3);
    const st3b = { ...st3, variants: mergeVariantFrom(_Map_keys6(importedVariants), importedVariants, st3.variants) };
    const lets = letsOfFrom(stmts);
    const idxOf = idxOfMap(lets);
    const sccs = stronglyConnected(adjOf(lets, idxOf));
    const localNames = localBinderNames(stmts);
    return (([finalCtx, st4, errs]) => (([st5, errs1]) => ((_v) => _v.length === 0 ? Ok9({ env: finalCtx.env, types: zonkRecorded(st5), aliases: aliasMap, letParams: resolveLetParams(st5), variants: st5.variants }) : Err9(errs1))(errs1))(inferExprStmtsFrom(finalCtx, stmts, st4, errs)))(processGroupsFrom({ env: env4, open: openMode, ns: ns0, aliasMap, plugins, ops: env0, loopStack: [], letOwner: new Map, localNames, scopeNames: _Set_toArray2(localNames) }, sccs, lets, st3b, noErrs));
  })(registerExternsFrom(stmts, aliasMap, env2, st2)))(registerBuiltinCtorsFrom(builtinDeclsFor(stmts), aliasMap, env1, st1)))(registerUserCtorsFrom(stmts, aliasMap, env0, st0));
});
var scopeAliases = _curry17(2, (stmts, quals) => aliasMapFrom(stmts, qualAliasSeed(stmts, quals, new Map)));
var inferProgramImports = _curry17(9, (stmts, builtins, namespaces, openMode, imports, nsImports, quals, pluginsOpt, importedVariants) => _Result_map6((r) => r.env, runInferImports(stmts, builtins, namespaces, openMode, imports, nsImports, quals, pluginsOpt, importedVariants)));
var emptyQuals2 = new Map;
var noVariants = new Map;
var inferProgram$ = (stmts, builtins, namespaces, openMode) => inferProgramImports(stmts, builtins, namespaces, openMode, new Map, new Map, emptyQuals2, None16, noVariants);
var inferProgram = _curry17(4, inferProgram$);
var inferProgramImportsTypes = _curry17(9, (stmts, builtins, namespaces, openMode, imports, nsImports, quals, pluginsOpt, importedVariants) => runInferImports(stmts, builtins, namespaces, openMode, imports, nsImports, quals, pluginsOpt, importedVariants));
var inferProgramTypes$ = (stmts, builtins, namespaces, openMode) => runInferImports(stmts, builtins, namespaces, openMode, new Map, new Map, emptyQuals2, None16, noVariants);
var inferProgramTypes = _curry17(4, inferProgramTypes$);
var inferProgramTypesWith$ = (stmts, builtins, namespaces, openMode, pluginsOpt) => runInferImports(stmts, builtins, namespaces, openMode, new Map, new Map, emptyQuals2, pluginsOpt, noVariants);
var inferProgramTypesWith = _curry17(5, inferProgramTypesWith$);
var inferProgramWith$ = (stmts, builtins, namespaces, openMode, pluginsOpt) => inferProgramImports(stmts, builtins, namespaces, openMode, new Map, new Map, emptyQuals2, pluginsOpt, noVariants);
var inferProgramWith = _curry17(5, inferProgramWith$);
var takeScheme = _curry17(3, (name, env, acc) => _Option_match16(_Map_get7(name, env), () => acc, (sc) => _Map_set6(name, sc, acc)));
var exportCtorsInto = _curry17(4, (ctors, i, env, acc) => _Option_match16(_Array_get15(i, ctors), () => acc, (c) => exportCtorsInto(ctors, i + 1, env, takeScheme(c.name, env, acc))));
var exportedSchemesFrom = _curry17(4, (stmts, i0, env, acc0) => {
  let i = i0;
  let acc = acc0;
  while (true) {
    const _step = ((_v) => _v._tag === "None" ? _done7(acc) : _v._tag === "Some" && _v.value._tag === "SLet" && _v.value.exported === true ? (({ value: { name } }) => _recur7(i + 1, takeScheme(name, env, acc)))(_v) : _v._tag === "Some" && _v.value._tag === "SExtern" && _v.value.exported === true ? (({ value: { name } }) => _recur7(i + 1, takeScheme(name, env, acc)))(_v) : _v._tag === "Some" && _v.value._tag === "SType" && _v.value.exported === true ? (({ value: { ctors } }) => _recur7(i + 1, exportCtorsInto(ctors, 0, env, acc)))(_v) : _v._tag === "Some" ? _recur7(i + 1, acc) : (() => {
      throw new Error("non-exhaustive match");
    })())(_Array_get15(i, stmts));
    if (_step._tag === "recur") {
      [i, acc] = _step.args;
      continue;
    }
    return _step.value;
  }
});
var exportedSchemes = _curry17(2, (stmts, env) => exportedSchemesFrom(stmts, 0, env, new Map));

import { None as None18, Some as Some18, _Array_append as _Array_append15, _Array_concat as _Array_concat9, _Array_find as _Array_find5, _Array_flatMap as _Array_flatMap6, _Array_get as _Array_get17, _Array_prepend as _Array_prepend8, _Array_sort, _Map_fromEntries, _Map_get as _Map_get9, _Map_getOr as _Map_getOr7, _Map_has as _Map_has7, _Map_keys as _Map_keys7, _Map_set as _Map_set7, _Option_contains as _Option_contains3, _Option_exists as _Option_exists4, _Option_isNone as _Option_isNone2, _Option_isSome as _Option_isSome6, _Option_match as _Option_match18, _Option_unwrapOr as _Option_unwrapOr11, _Set_add as _Set_add7, _Set_fromArray as _Set_fromArray8, _Set_has as _Set_has7, _Set_size as _Set_size3, _Set_toArray as _Set_toArray3, _Set_union, _Str_chars as _Str_chars2, _Str_codeAt as _Str_codeAt6, _Str_concat as _Str_concat2, _Str_endsWith as _Str_endsWith2, _Str_join as _Str_join8, _Str_length as _Str_length7, _Str_replace as _Str_replace2, _Str_slice as _Str_slice4, _Str_split as _Str_split8, _Str_startsWith as _Str_startsWith4, _curry as _curry20, _done as _done8, _recur as _recur8, _tuple as _tuple10, concat, eq as eq13, filter as filter7, length as length15, map as map12, reduce as reduce6, show as show8 } from "@mochi/compiler/runtime";

import { None as None17, Some as Some17, _Array_append as _Array_append14, _Array_concat as _Array_concat8, _Array_get as _Array_get16, _Array_head as _Array_head5, _Array_prepend as _Array_prepend7, _Map_get as _Map_get8, _Option_isSome as _Option_isSome5, _Option_match as _Option_match17, _Option_unwrapOr as _Option_unwrapOr10, _Str_join as _Str_join7, _curry as _curry19, length as length14, map as map11, reduce as reduce5, show as show7 } from "@mochi/compiler/runtime";

import { _Str_chars, _Str_fromCode as _Str_fromCode3, _Str_join as _Str_join6, map as map10 } from "@mochi/compiler/runtime";
var cr2 = _Str_fromCode3(13);
var escChar2 = (c) => ((_v) => _v === "\\" ? "\\\\" : _v === '"' ? "\\\"" : _v === `
` ? "\\n" : _v === "\t" ? "\\t" : c === cr2 ? "\\r" : c)(c);
var jsStringLit = (s) => `"${_Str_join6("", map10(escChar2, _Str_chars(s)))}"`;
var litValue = (p) => {
  const $match = p;
  switch ($match._tag) {
    case "PStr": {
      const { value: v } = $match;
      return jsStringLit(v);
    }
    case "PLit": {
      const { raw } = $match;
      return raw;
    }
    case "PBool": {
      const { value: v } = $match;
      return v ? "true" : "false";
    }
    default: {
      return "";
    }
  }
};

var someOfFrom3 = _curry19(3, (f, xs, i) => _Option_match17(_Array_get16(i, xs), () => false, (x) => f(x) ? true : someOfFrom3(f, xs, i + 1)));
var someOf3 = _curry19(2, (f, xs) => someOfFrom3(f, xs, 0));
var patternKeyAt = (ctorKeys, ctor, i) => _Option_match17(_Map_get8(ctor, ctorKeys), () => `_${show7(i)}`, (ks) => _Option_unwrapOr10(`_${show7(i)}`, _Array_get16(i, ks)));
var keyedSlot = (key, sub) => sub === key ? key : `${key}: ${sub}`;
var pctorEntries = (ctorKeys, ctor, args, i) => _Option_match17(_Array_get16(i, args), () => [], (a) => {
  const s = patSlot$(ctorKeys, a);
  const restEntries = pctorEntries(ctorKeys, ctor, args, i + 1);
  return s === "" ? restEntries : _Array_prepend7(keyedSlot(patternKeyAt(ctorKeys, ctor, i), s), restEntries);
});
var precordEntries = (ctorKeys, fields, i) => _Option_match17(_Array_get16(i, fields), () => [], (f) => {
  const s = patSlot$(ctorKeys, f.pat);
  const restEntries = precordEntries(ctorKeys, fields, i + 1);
  return s === "" ? restEntries : _Array_prepend7(keyedSlot(f.label, s), restEntries);
});
var patSlot$ = (ctorKeys, p) => {
  const $match = p;
  switch ($match._tag) {
    case "PAs": {
      const { pat, name } = $match;
      const inner = patSlot$(ctorKeys, pat);
      return inner === "" ? name : `${inner}, ${name}`;
    }
    case "PBind": {
      const { name } = $match;
      return name;
    }
    case "PWild": {
      return "";
    }
    case "PUnit": {
      return "";
    }
    case "PLit": {
      return "";
    }
    case "PBool": {
      return "";
    }
    case "PStr": {
      return "";
    }
    case "PList": {
      return "";
    }
    case "PCtor": {
      const { ctor, args, ns } = $match;
      const entries = pctorEntries(ctorKeys, ctorKeyOf(ctor, ns), args, 0);
      return length14(entries) === 0 ? "" : `{ ${_Str_join7(", ", entries)} }`;
    }
    case "PRecord": {
      const { fields } = $match;
      const entries = precordEntries(ctorKeys, fields, 0);
      return length14(entries) === 0 ? "" : `{ ${_Str_join7(", ", entries)} }`;
    }
    case "PTuple": {
      const { elems } = $match;
      const slots = map11((el) => patSlot$(ctorKeys, el), elems);
      return someOf3((s) => s !== "", slots) ? `[${_Str_join7(", ", slots)}]` : "";
    }
    case "PArr": {
      const { elems, rest } = $match;
      const slots = map11((el) => patSlot$(ctorKeys, el), elems);
      const slots2 = ((_v) => _v._tag === "Some" && _v.value._tag === "PBind" ? (({ value: { name } }) => _Array_append14(`...${name}`, slots))(_v) : slots)(rest);
      return someOf3((s) => s !== "", slots2) ? `[${_Str_join7(", ", slots2)}]` : "";
    }
    case "POr": {
      const { alts } = $match;
      return _Option_match17(_Array_head5(alts), () => "", (first) => patSlot$(ctorKeys, first));
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
var patSlot = _curry19(2, patSlot$);
var pctorConds = (ctorKeys, ctor, args, i, path) => _Option_match17(_Array_get16(i, args), () => [], (a) => _Array_concat8(patConds$(ctorKeys, a, `${path}.${patternKeyAt(ctorKeys, ctor, i)}`), pctorConds(ctorKeys, ctor, args, i + 1, path)));
var precordConds = (ctorKeys, fields, i, path) => _Option_match17(_Array_get16(i, fields), () => [], (f) => _Array_concat8(patConds$(ctorKeys, f.pat, `${path}.${f.label}`), precordConds(ctorKeys, fields, i + 1, path)));
var ptupleConds = (ctorKeys, elems, i, path) => _Option_match17(_Array_get16(i, elems), () => [], (el) => _Array_concat8(patConds$(ctorKeys, el, `${path}[${show7(i)}]`), ptupleConds(ctorKeys, elems, i + 1, path)));
var parrConds = (ctorKeys, elems, i, path) => _Option_match17(_Array_get16(i, elems), () => [], (el) => _Array_concat8(patConds$(ctorKeys, el, `${path}[${show7(i)}]`), parrConds(ctorKeys, elems, i + 1, path)));
var patConds$ = (ctorKeys, p, path) => {
  const $match = p;
  switch ($match._tag) {
    case "PAs": {
      const { pat } = $match;
      return patConds$(ctorKeys, pat, path);
    }
    case "PWild": {
      return [];
    }
    case "PUnit": {
      return [];
    }
    case "PBind": {
      return [];
    }
    case "PList": {
      return [];
    }
    case "PLit": {
      return [`${path} === ${litValue(p)}`];
    }
    case "PBool": {
      return [`${path} === ${litValue(p)}`];
    }
    case "PStr": {
      return [`${path} === ${litValue(p)}`];
    }
    case "PCtor": {
      const { ctor, args, ns } = $match;
      const ck = ctorKeyOf(ctor, ns);
      return (([key, lit]) => _Array_prepend7(`${path}.${key} === ${jsStringLit(lit)}`, pctorConds(ctorKeys, ck, args, 0, path)))(tagOf(ctorKeys, ck));
    }
    case "PRecord": {
      const { fields } = $match;
      return precordConds(ctorKeys, fields, 0, path);
    }
    case "PTuple": {
      const { elems } = $match;
      return ptupleConds(ctorKeys, elems, 0, path);
    }
    case "PArr": {
      const { elems, rest } = $match;
      return _Array_prepend7(`${path}.length ${_Option_isSome5(rest) ? ">=" : "==="} ${show7(length14(elems))}`, parrConds(ctorKeys, elems, 0, path));
    }
    case "POr": {
      const { alts } = $match;
      const altCond = (alt) => {
        const conds = patConds$(ctorKeys, alt, path);
        return length14(conds) === 0 ? "true" : _Str_join7(" && ", map11((c) => `(${c})`, conds));
      };
      return [`(${_Str_join7(" || ", map11((alt) => `(${altCond(alt)})`, alts))})`];
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
var patConds = _curry19(3, patConds$);
var orNeedsSplit = (ctorKeys, p) => {
  const $match = p;
  switch ($match._tag) {
    case "POr": {
      const { alts } = $match;
      return _Option_match17(_Array_head5(alts), () => false, (first) => someOf3((alt) => patSlot$(ctorKeys, alt) !== patSlot$(ctorKeys, first), alts));
    }
    case "PAs": {
      const { pat } = $match;
      return orNeedsSplit(ctorKeys, pat);
    }
    default: {
      return false;
    }
  }
};
var orAlts = (p) => {
  const $match = p;
  switch ($match._tag) {
    case "POr": {
      const { alts } = $match;
      return alts;
    }
    case "PAs": {
      const { pat, name, nameSpan, span: sp } = $match;
      const $match$ = pat;
      switch ($match$._tag) {
        case "POr": {
          const { alts } = $match$;
          return map11((q) => PAs(q, name, nameSpan, sp), alts);
        }
        default: {
          return [p];
        }
      }
    }
    default: {
      return [p];
    }
  }
};
var splitOrArms = _curry19(2, (ctorKeys, arms) => reduce5(_curry19(2, (acc, a) => orNeedsSplit(ctorKeys, a.pattern) ? _Array_concat8(acc, map11((q) => ({ ...a, pattern: q }), orAlts(a.pattern))) : _Array_append14(a, acc)), [], arms));
var fieldRefine = (ctorKeys, p, fieldBase) => {
  const $match = p;
  switch ($match._tag) {
    case "PCtor": {
      return Some17(patTarget$(ctorKeys, p, fieldBase));
    }
    case "PRecord": {
      const t = patTarget$(ctorKeys, p, fieldBase);
      return t === fieldBase ? None17 : Some17(t);
    }
    case "PTuple": {
      const t = patTarget$(ctorKeys, p, fieldBase);
      return t === fieldBase ? None17 : Some17(t);
    }
    case "PArr": {
      const t = patTarget$(ctorKeys, p, fieldBase);
      return t === fieldBase ? None17 : Some17(t);
    }
    default: {
      return None17;
    }
  }
};
var ctorRefines = (ctorKeys, args, keys, member, i) => _Option_match17(_Array_get16(i, args), () => [], (a) => {
  const rest = ctorRefines(ctorKeys, args, keys, member, i + 1);
  const key = _Option_unwrapOr10(`_${show7(i)}`, _Array_get16(i, keys));
  return _Option_match17(fieldRefine(ctorKeys, a, `${member}[${jsStringLit(key)}]`), () => rest, (sub) => _Array_prepend7(`${jsStringLit(key)}: ${sub}`, rest));
});
var recordRefines = (ctorKeys, fields, base, i) => _Option_match17(_Array_get16(i, fields), () => [], (f) => {
  const rest = recordRefines(ctorKeys, fields, base, i + 1);
  return _Option_match17(fieldRefine(ctorKeys, f.pat, `${base}[${jsStringLit(f.label)}]`), () => rest, (sub) => _Array_prepend7(`${jsStringLit(f.label)}: ${sub}`, rest));
});
var tupleSlotBase = _curry19(2, (base, i) => `(${base})[${show7(i)}]`);
var tupleTargets = (ctorKeys, elems, base, i) => _Option_match17(_Array_get16(i, elems), () => [], (el) => {
  const slotBase = tupleSlotBase(base, i);
  return _Array_prepend7(_Option_unwrapOr10(slotBase, fieldRefine(ctorKeys, el, slotBase)), tupleTargets(ctorKeys, elems, base, i + 1));
});
var tupleRefines = (ctorKeys, elems, base, i) => _Option_match17(_Array_get16(i, elems), () => false, (el) => _Option_isSome5(fieldRefine(ctorKeys, el, tupleSlotBase(base, i))) || tupleRefines(ctorKeys, elems, base, i + 1));
var arrTargets = (ctorKeys, elems, elemBase, i) => _Option_match17(_Array_get16(i, elems), () => [], (el) => _Array_prepend7(_Option_unwrapOr10(elemBase, fieldRefine(ctorKeys, el, elemBase)), arrTargets(ctorKeys, elems, elemBase, i + 1)));
var arrRefines = (ctorKeys, elems, elemBase, i) => _Option_match17(_Array_get16(i, elems), () => false, (el) => _Option_isSome5(fieldRefine(ctorKeys, el, elemBase)) || arrRefines(ctorKeys, elems, elemBase, i + 1));
var patTarget$ = (ctorKeys, p, base) => {
  const $match = p;
  switch ($match._tag) {
    case "PAs": {
      const { pat } = $match;
      return patTarget$(ctorKeys, pat, base);
    }
    case "PCtor": {
      const { ctor, args, ns } = $match;
      const ck = ctorKeyOf(ctor, ns);
      return (([key, lit]) => {
        const member = `Extract<${base}, { ${key}: ${jsStringLit(lit)} }>`;
        const keys = _Option_unwrapOr10([], _Map_get8(ck, ctorKeys));
        const refines = ctorRefines(ctorKeys, args, keys, member, 0);
        return length14(refines) === 0 ? member : `${member} & { ${_Str_join7("; ", refines)} }`;
      })(tagOf(ctorKeys, ck));
    }
    case "PRecord": {
      const { fields } = $match;
      const refines = recordRefines(ctorKeys, fields, base, 0);
      return length14(refines) === 0 ? base : `${base} & { ${_Str_join7("; ", refines)} }`;
    }
    case "PTuple": {
      const { elems } = $match;
      return !tupleRefines(ctorKeys, elems, base, 0) ? base : `[${_Str_join7(", ", tupleTargets(ctorKeys, elems, base, 0))}]`;
    }
    case "PArr": {
      const { elems, rest: restOpt } = $match;
      const elemBase = `(${base})[number]`;
      return !arrRefines(ctorKeys, elems, elemBase, 0) ? base : ((heads) => _Option_match17(restOpt, () => `[${heads}]`, () => `[${heads}, ...${base}]`))(_Str_join7(", ", arrTargets(ctorKeys, elems, elemBase, 0)));
    }
    default: {
      return base;
    }
  }
};
var patTarget = _curry19(3, patTarget$);

var jsGenOpts = { annotateLet: None18, annotateRaw: None18, annotateCtor: None18, annotateParams: None18, annotateEmpty: None18, annotateLetin: None18, annotateCall: None18, guardBaseType: None18, flattenPipe: false, tupleHelper: false, preserveInfix: false, preserveJsx: false, primOperand: None18, moduleExt: ".js", docs: true };
var spanKey = (sp) => `${show8(sp.start)}:${show8(sp.end)}`;
var typeAtTable = (types) => _Map_fromEntries(map12((r) => _tuple10(spanKey(r.span), r.ty), types));
var isPrimTy = (t) => ((_v) => _v._tag === "TyCon" && _v.name === "number" && _v.args.length === 0 ? true : _v._tag === "TyCon" && _v.name === "string" && _v.args.length === 0 ? true : _v._tag === "TyCon" && _v.name === "bool" && _v.args.length === 0 ? true : _v._tag === "TySingleton" ? true : _v._tag === "TyOneOf" ? (({ members }) => _Option_isNone2(_Array_find5((m) => !isPrimTy(m), members)))(_v) : false)(t);
var isTsPrimTy = (t) => ((_v) => _v._tag === "TyCon" && _v.name === "bool" && _v.args.length === 0 ? false : _v._tag === "TySingleton" && _v.base === "bool" ? false : _v._tag === "TyOneOf" ? (({ members }) => _Option_isNone2(_Array_find5((m) => !isTsPrimTy(m), members)))(_v) : isPrimTy(t))(t);
var primOperandAt = _curry20(2, (prim, types) => {
  const keysWhere = (p) => _Set_fromArray8(map12((r) => spanKey(r.span), filter7((r) => p(r.ty), types)));
  const prims = keysWhere(prim);
  const others = keysWhere((t) => !prim(t));
  return Some18((e) => {
    const key = spanKey(exprSpan3(e));
    return _Set_has7(key, prims) && !_Set_has7(key, others);
  });
});
var typedJsGenOpts = (types) => ({ ...jsGenOpts, primOperand: primOperandAt(isPrimTy, types) });
var hook1 = _curry20(2, (h, x) => _Option_match18(h, () => None18, (f) => f(x)));
var hook2 = _curry20(3, (h, x, y) => _Option_match18(h, () => None18, (f) => f(x, y)));
var emptyNsCtor = (con, ann) => _Option_match18(ann, () => `new ${con}()`, (t) => `new ${t}()`);
var isIdentStart = (c) => c >= 65 && c <= 90 || c >= 97 && c <= 122 || c === 95 || c === 36;
var isIdentPart = (c) => isIdentStart(c) || c >= 48 && c <= 57;
var identPartsFrom = (s, i) => _Option_match18(_Str_codeAt6(i, s), () => true, (c) => isIdentPart(c) && identPartsFrom(s, i + 1));
var isJsIdent = (s) => _Option_match18(_Str_codeAt6(0, s), () => false, (c) => isIdentStart(c) && identPartsFrom(s, 1));
var isUpperStart3 = (s) => _Option_exists4((n) => n >= 65 && n <= 90, _Str_codeAt6(0, s));
var isNullaryCtor = _curry20(2, (name, keys) => _Option_exists4((ks) => length15(ks) === 0, _Map_get9(name, keys)));
var isRefCallee = (fn) => {
  const $match = fn;
  switch ($match._tag) {
    case "ERef": {
      return true;
    }
    default: {
      return false;
    }
  }
};
var suffixOr = (name, ann) => _Option_match18(ann, () => name, (t) => `${name}: ${t}`);
var bareParamAnnots = { generics: "", params: [] };
var paramAnnotsFor = _curry20(3, (h, sp, arity) => _Option_match18(h, () => bareParamAnnots, (f) => f(sp, arity)));
var annotatedParams = (cparams, annots, i) => _Option_match18(_Array_get17(i, cparams), () => [], (p) => _Array_prepend8(suffixOr(genParam(p), _Option_unwrapOr11(None18, _Array_get17(i, annots))), annotatedParams(cparams, annots, i + 1)));
var castOr = (js, ann) => _Option_match18(ann, () => js, (t) => `(${js} as ${t})`);
var bindRuntime = (monad) => monad === "Option" ? "_Option_flatMap" : monad === "Result" ? "_Result_flatMap" : "_Task_andThen";
var allOfFrom2 = _curry20(3, (f, xs, i) => _Option_match18(_Array_get17(i, xs), () => true, (x) => f(x) ? allOfFrom2(f, xs, i + 1) : false));
var allOf2 = _curry20(2, (f, xs) => allOfFrom2(f, xs, 0));
var someOfFrom4 = _curry20(3, (f, xs, i) => _Option_match18(_Array_get17(i, xs), () => false, (x) => f(x) ? true : someOfFrom4(f, xs, i + 1)));
var someOf4 = _curry20(2, (f, xs) => someOfFrom4(f, xs, 0));
var escTemplateLoop = (chars, i0, acc0) => {
  let i = i0;
  let acc = acc0;
  while (true) {
    const _step = ((_v) => _v._tag === "None" ? _done8(acc) : _v._tag === "Some" && _v.value === "\\" ? _recur8(i + 1, `${acc}\\\\`) : _v._tag === "Some" && _v.value === "`" ? _recur8(i + 1, `${acc}\\\``) : _v._tag === "Some" && _v.value === "$" && _Option_contains3("{", _Array_get17(i + 1, chars)) ? _recur8(i + 2, `${acc}\\\${`) : _v._tag === "Some" ? (({ value: c }) => _recur8(i + 1, `${acc}${c}`))(_v) : (() => {
      throw new Error("non-exhaustive match");
    })())(_Array_get17(i, chars));
    if (_step._tag === "recur") {
      [i, acc] = _step.args;
      continue;
    }
    return _step.value;
  }
};
var escapeTemplateLiteral = (s) => escTemplateLoop(_Str_chars2(s), 0, "");
var keyAt = (ctx, ctor, i) => _Option_match18(_Map_get9(ctor, ctx.keys), () => `_${show8(i)}`, (ks) => _Option_unwrapOr11(`_${show8(i)}`, _Array_get17(i, ks)));
var nsRuntimeId = (ctx, target, name) => {
  const $match = target;
  switch ($match._tag) {
    case "ERef": {
      const { name: refName } = $match;
      return _Option_match18(_Map_get9(refName, ctx.ns), () => None18, (members) => _Map_get9(name, members));
    }
    default: {
      return None18;
    }
  }
};
var emptyNsEmit = (target, name, ann) => {
  const $match = target;
  switch ($match._tag) {
    case "ERef": {
      const { name: refName } = $match;
      return name === "empty" ? refName === "Set" ? Some18(emptyNsCtor("Set", ann)) : refName === "Map" ? Some18(emptyNsCtor("Map", ann)) : refName === "List" ? Some18("_list(function* () {})") : None18 : None18;
    }
    default: {
      return None18;
    }
  }
};
var isLabeledParam3 = (p) => {
  const $match = p;
  switch ($match._tag) {
    case "LPLabeled": {
      return true;
    }
    case "LPSpanned": {
      const { param: inner } = $match;
      return isLabeledParam3(inner);
    }
    default: {
      return false;
    }
  }
};
var splitLamParams2 = (params, positional, labeled) => ((_v) => _v.length === 0 ? _tuple10(positional, labeled) : _v.length >= 1 ? (([p, ...rest]) => isLabeledParam3(p) ? splitLamParams2(rest, positional, _Array_append15(p, labeled)) : splitLamParams2(rest, _Array_append15(p, positional), labeled))(_v) : (() => {
  throw new Error("non-exhaustive match");
})())(params);
var absorbParams = (params, acc, fills, labN) => (([positional, labeled]) => {
  const acc1 = _Array_concat9(acc, positional);
  return ((_v) => _v.length === 0 ? _tuple10(acc1, fills, labN) : ((labVar) => _tuple10(_Array_append15(LPName(labVar, None18), acc1), _Array_append15({ labVar, labs: labeled }, fills), labN + 1))(labN === 0 ? "$lab" : `$lab${show8(labN)}`))(labeled);
})(splitLamParams2(params, [], []));
var collapseLambdaFrom = (params, body, acc, fills, labN) => (([acc1, fills1, labN1]) => {
  const $match = body;
  switch ($match._tag) {
    case "ELambda": {
      const { params: params2, body: body2 } = $match;
      return collapseLambdaFrom(params2, body2, acc1, fills1, labN1);
    }
    default: {
      return _tuple10(acc1, body, fills1);
    }
  }
})(absorbParams(params, acc, fills, labN));
var collapseLambda = (params, body) => collapseLambdaFrom(params, body, [], [], 0);
var isPrimLit = (e) => {
  const $match = e;
  switch ($match._tag) {
    case "ENum": {
      return true;
    }
    case "EStr": {
      return true;
    }
    case "EBool": {
      return true;
    }
    default: {
      return false;
    }
  }
};
var primOperands = (ctx, left, right) => isPrimLit(left) || isPrimLit(right) || _Option_exists4((f) => f(left) && f(right), ctx.primOperand);
var isFreeNullaryCtor = (ctx, c) => isNullaryCtor(c, ctx.keys) && !_Set_has7(c, ctx.localBinders);
var eqTest = (ctx, left, right, op) => ((_v) => _v[1]._tag === "ERef" && (([, { name: c }]) => isFreeNullaryCtor(ctx, c))(_v) ? (([, { name: c }]) => (([key, lit]) => Some18(`(${genMember(ctx, left)}.${key} ${op} ${jsStringLit(lit)})`))(tagOf(ctx.keys, c)))(_v) : _v[0]._tag === "ERef" && (([{ name: c }]) => isFreeNullaryCtor(ctx, c))(_v) ? (([{ name: c }]) => (([key, lit]) => Some18(`(${genMember(ctx, right)}.${key} ${op} ${jsStringLit(lit)})`))(tagOf(ctx.keys, c)))(_v) : primOperands(ctx, left, right) ? Some18(`(${genExpr(ctx, left)} ${op} ${genExpr(ctx, right)})`) : None18)(_tuple10(left, right));
var eqFolds = (ctx, left, right) => ((_v) => _v[1]._tag === "ERef" && (([, { name: c }]) => isFreeNullaryCtor(ctx, c))(_v) ? (([, { name: c }]) => true)(_v) : _v[0]._tag === "ERef" && (([{ name: c }]) => isFreeNullaryCtor(ctx, c))(_v) ? (([{ name: c }]) => true)(_v) : primOperands(ctx, left, right))(_tuple10(left, right));
var isUserCall = (ctx, fn) => {
  const $match = fn;
  switch ($match._tag) {
    case "ERef": {
      const { name } = $match;
      return _Set_has7(name, ctx.userNames);
    }
    default: {
      return false;
    }
  }
};
var nativeInfix = (ctx, fn, args, origin) => !eq13(origin, Some18("op")) && isUserCall(ctx, fn) ? None18 : ((_v) => _v[0]._tag === "ERef" && _v[0].name === "eq" && _v[1].length === 2 ? (([, [left, right]]) => eqTest(ctx, left, right, "==="))(_v) : _v[0]._tag === "ERef" && _v[0].name === "not" && _v[1].length === 1 ? (([, [operand]]) => ((_v) => _v._tag === "ECall" && _v.fn._tag === "ERef" && _v.fn.name === "eq" && _v.args.length === 2 && (({ args: [left, right], origin: eqOrigin }) => eq13(eqOrigin, Some18("op")) || !_Set_has7("eq", ctx.userNames))(_v) ? (({ args: [left, right], origin: eqOrigin }) => _Option_match18(eqTest(ctx, left, right, "!=="), () => Some18(`!(${genExpr(ctx, operand)})`), (test) => Some18(test)))(_v) : Some18(`!(${genExpr(ctx, operand)})`))(operand))(_v) : _v[0]._tag === "ERef" && _v[1].length === 2 ? (([{ name }, [left, right]]) => ((_v) => _v === "add" ? Some18(`(${genExpr(ctx, left)} + ${genExpr(ctx, right)})`) : _v === "sub" ? Some18(`(${genExpr(ctx, left)} - ${genExpr(ctx, right)})`) : _v === "mul" ? Some18(`(${genExpr(ctx, left)} * ${genExpr(ctx, right)})`) : _v === "div" ? Some18(`(${genExpr(ctx, left)} / ${genExpr(ctx, right)})`) : _v === "lt" ? Some18(`(${genExpr(ctx, left)} < ${genExpr(ctx, right)})`) : _v === "lte" ? Some18(`(${genExpr(ctx, left)} <= ${genExpr(ctx, right)})`) : _v === "gt" ? Some18(`(${genExpr(ctx, left)} > ${genExpr(ctx, right)})`) : _v === "gte" ? Some18(`(${genExpr(ctx, left)} >= ${genExpr(ctx, right)})`) : None18)(name))(_v) : None18)(_tuple10(fn, args));
var numericOps = _Set_fromArray8(["add", "sub", "mul", "div", "lt", "lte", "gt", "gte"]);
var folds = (ctx, fn, args, origin) => !(!eq13(origin, Some18("op")) && isUserCall(ctx, fn)) && ((_v) => _v[0]._tag === "ERef" && _v[0].name === "eq" && _v[1].length === 2 ? (([, [left, right]]) => eqFolds(ctx, left, right))(_v) : _v[0]._tag === "ERef" && _v[0].name === "not" && _v[1].length === 1 ? true : _v[0]._tag === "ERef" && _v[1].length === 2 ? (([{ name }]) => _Set_has7(name, numericOps))(_v) : false)(_tuple10(fn, args));
var shortCircuit = (ctx, fn, args, origin) => ((_v) => _v[0]._tag === "Some" && _v[0].value === "op" && _v[1]._tag === "ERef" && _v[1].name === "and" && _v[2].length === 2 ? (([, , [left, right]]) => Some18(`(${genExpr(ctx, left)} && ${genExpr(ctx, right)})`))(_v) : _v[0]._tag === "Some" && _v[0].value === "op" && _v[1]._tag === "ERef" && _v[1].name === "or" && _v[2].length === 2 ? (([, , [left, right]]) => Some18(`(${genExpr(ctx, left)} || ${genExpr(ctx, right)})`))(_v) : None18)(_tuple10(origin, fn, args));
var isShortCircuit = _curry20(3, (fn, args, origin) => ((_v) => _v[0]._tag === "Some" && _v[0].value === "op" && _v[1]._tag === "ERef" && _v[1].name === "and" && _v[2].length === 2 ? true : _v[0]._tag === "Some" && _v[0].value === "op" && _v[1]._tag === "ERef" && _v[1].name === "or" && _v[2].length === 2 ? true : false)(_tuple10(origin, fn, args)));
var opCallee = (ctx, fn) => {
  const $match = fn;
  switch ($match._tag) {
    case "ERef": {
      const { name } = $match;
      return _Option_unwrapOr11(name, _Map_get9(name, ctx.opAliases));
    }
    default: {
      return genCallee(ctx, fn);
    }
  }
};
var freshName = _curry20(4, (taken, jsDefs, base, k) => {
  const n = k === 1 ? base : `${base}_${show8(k)}`;
  return _Set_has7(n, taken) || _Map_has7(n, jsDefs) ? freshName(taken, jsDefs, base, k + 1) : n;
});
var noOpAliases = new Map;
var opAliasMap = _curry20(5, (userNames, taken, topNames, jsDefs, caller) => reduce6(_curry20(2, (m, n) => _Map_has7(n, jsDefs) && !(caller && _Set_has7(n, topNames)) ? _Map_set7(n, freshName(taken, jsDefs, `_op_${n}`, 1), m) : m), noOpAliases, _Set_toArray3(userNames)));
var opMarker = "@op:";
var jsxHasSpread = (children) => ((_v) => _v.length === 0 ? false : _v.length >= 1 && _v[0]._tag === "SESpread" ? true : _v.length >= 1 ? (([, ...rest]) => jsxHasSpread(rest))(_v) : (() => {
  throw new Error("non-exhaustive match");
})())(children);
var jsxAttrs = (ctx, fields, spread) => {
  const head = _Option_match18(spread, () => "", (value) => ` {...${genExpr(ctx, value)}}`);
  return `${head}${_Str_join8("", map12((f) => ((_v) => _v._tag === "EBool" && _v.value === true ? ` ${f.name}` : ((value) => ` ${f.name}={${genExpr(ctx, value)}}`)(_v))(f.value), fields))}`;
};
var tsxArgs = (ctx, args) => ((_v) => _v.length === 3 && _v[1]._tag === "ERecord" && _v[2]._tag === "EArr" ? (([tag, { fields, spread }, { elements: children }]) => jsxHasSpread(children) ? None18 : ((fragment) => ((name) => ((attrs) => length15(children) === 0 && !fragment ? Some18(`<${name}${attrs} />`) : ((body) => fragment ? Some18(`<>${body}</>`) : Some18(`<${name}${attrs}>${body}</${name}>`))(_Str_join8("", map12((child) => {
  const $match = child;
  switch ($match._tag) {
    case "SEExpr": {
      const { expr: value } = $match;
      return `{${genExpr(ctx, value)}}`;
    }
    case "SESpread": {
      return "";
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
}, children))))(jsxAttrs(ctx, fields, spread)))(fragment ? "" : ((_v) => _v._tag === "EStr" ? (({ value }) => value)(_v) : genMember(ctx, tag))(tag)))(((_v) => _v._tag === "EStr" && _v.value === "Fragment" ? true : false)(tag)))(_v) : None18)(args);
var tsxCall = (ctx, fn, args, origin) => !ctx.preserveJsx ? None18 : ((_v) => _v._tag === "Some" && _v.value === "jsx" ? ((_v) => _v._tag === "ERef" && _v.name === "h" ? tsxArgs(ctx, args) : None18)(fn) : None18)(origin);
var genArrow = (ctx, params, body, sp, ret) => (([cparams, cbody, fills]) => {
  const bound = fillNames(fills, paramNameSet(cparams, 0, _Set_fromArray8([])));
  const annots = paramAnnotsFor(ctx.annotateParams, sp, length15(cparams));
  return _tuple10(`${annots.generics}(${_Str_join8(", ", annotatedParams(cparams, annots.params, 0))})${ret} => ${genLambdaBodyIn(ctx, cbody, bound, genFillDecls(ctx, fills))}`, length15(cparams));
})(collapseLambda(params, body));
var genCalleeFor = (ctx, fn, argc) => {
  const $match = fn;
  switch ($match._tag) {
    case "ERef": {
      const { name } = $match;
      return ((_v) => _v[0]._tag === "Some" && _v[1]._tag === "Some" && (([{ value: n }, { value: raw }]) => n === argc)(_v) ? (([{ value: n }, { value: raw }]) => raw)(_v) : genCallee(ctx, fn))(_tuple10(_Map_get9(name, ctx.rawArity), _Map_get9(name, ctx.rawNames)));
    }
    default: {
      return genCallee(ctx, fn);
    }
  }
};
var isPipeHole2 = (a) => ((_v) => _v._tag === "ERef" && _v.name === "_" ? true : false)(a);
var hasPipeHole2 = (right) => {
  const $match = right;
  switch ($match._tag) {
    case "ECall": {
      const { args: rargs } = $match;
      return someOf4(isPipeHole2, rargs);
    }
    default: {
      return false;
    }
  }
};
var isPipeAtom2 = (e) => {
  const $match = e;
  switch ($match._tag) {
    case "ERef": {
      return true;
    }
    case "ENum": {
      return true;
    }
    case "EStr": {
      return true;
    }
    case "EBool": {
      return true;
    }
    default: {
      return false;
    }
  }
};
var fillPipeHole2 = (left, right, sp) => {
  const $match = right;
  switch ($match._tag) {
    case "ECall": {
      const { fn: rfn, args: rargs, origin } = $match;
      const v = isPipeAtom2(left) ? left : ERef("$pipe", sp);
      const call = ECall(rfn, map12((a) => isPipeHole2(a) ? v : a, rargs), origin, sp);
      return isPipeAtom2(left) ? call : ELetIn("$pipe", sp, None18, left, call, sp);
    }
    default: {
      return right;
    }
  }
};
var genExpr = (ctx, e) => {
  const $match = e;
  switch ($match._tag) {
    case "ENum": {
      const { raw } = $match;
      return raw;
    }
    case "EUnit": {
      return "undefined";
    }
    case "EBool": {
      const { value } = $match;
      return value ? "true" : "false";
    }
    case "EStr": {
      const { value } = $match;
      return jsStringLit(value);
    }
    case "ERef": {
      const { name } = $match;
      return castOr(name, isNullaryCtor(name, ctx.keys) ? hook1(ctx.annotateEmpty, e) : None18);
    }
    case "ECall": {
      const { fn, args, origin } = $match;
      return _Option_match18(tsxCall(ctx, fn, args, origin), () => _Option_match18(shortCircuit(ctx, fn, args, origin), () => _Option_match18(nativeInfix(ctx, fn, args, origin), () => {
        const callee = eq13(origin, Some18("op")) ? opCallee(ctx, fn) : genCalleeFor(ctx, fn, length15(args));
        const inner = `${callee}(${_Str_join8(", ", map12((a) => genExpr(ctx, a), args))})`;
        return castOr(inner, isRefCallee(fn) ? hook1(ctx.annotateCall, e) : None18);
      }, (infix) => infix), (logic) => logic), (jsx) => jsx);
    }
    case "ELambda": {
      const { params, body, span: sp } = $match;
      return (([arrow, arity]) => arity >= 2 ? `_curry(${show8(arity)}, ${arrow})` : arrow)(genArrow(ctx, params, body, sp, ""));
    }
    case "ELetIn": {
      const { name, value, body } = $match;
      const param = suffixOr(name, hook1(ctx.annotateLetin, value));
      return `((${param}) => ${genLambdaBody(ctx, body)})(${genExpr(ctx, value)})`;
    }
    case "ELetBind": {
      const { param, monad, value, body } = $match;
      const rt = bindRuntime(monad);
      const f = `(${genParam(param)}) => ${genLambdaBody(ctx, body)}`;
      const v = genExpr(ctx, value);
      return ctx.flattenPipe ? `${rt}(${f}, ${v})` : `${rt}(${f})(${v})`;
    }
    case "EPipe": {
      const { left, right, fast, span: sp } = $match;
      return hasPipeHole2(right) ? genExpr(ctx, fillPipeHole2(left, right, sp)) : fast ? ((_v) => _v._tag === "ECall" ? (({ fn: rfn, args: rargs, origin }) => genExpr(ctx, ECall(rfn, _Array_prepend8(left, rargs), origin, sp)))(_v) : genExpr(ctx, ECall(right, [left], None18, sp)))(right) : ((_v) => _v._tag === "ECall" && (({ fn: rfn, args: rargs }) => ctx.flattenPipe)(_v) ? (({ fn: rfn, args: rargs }) => `${genCalleeFor(ctx, rfn, length15(rargs) + 1)}(${_Str_join8(", ", map12((a) => genExpr(ctx, a), _Array_append15(left, rargs)))})`)(_v) : `${genCallee(ctx, right)}(${genExpr(ctx, left)})`)(right);
    }
    case "EDo": {
      const { exprs } = $match;
      return genDo(ctx, exprs);
    }
    case "ETernary": {
      const { cond, thenE, elseE } = $match;
      return `(${genExpr(ctx, cond)} ? ${genExpr(ctx, thenE)} : ${genExpr(ctx, elseE)})`;
    }
    case "EMatch": {
      const { scrutinee, arms } = $match;
      return genMatch(ctx, scrutinee, arms);
    }
    case "ELoop": {
      const { params, body } = $match;
      return `(() => { ${genLoopBlock(ctx, params, body)} })()`;
    }
    case "ERecur": {
      const { args } = $match;
      return `_recur(${_Str_join8(", ", map12((a) => genExpr(ctx, a), args))})`;
    }
    case "ERecord": {
      const { fields, spread } = $match;
      const fieldStrs = _Str_join8(", ", map12((f) => `${isJsIdent(f.name) ? f.name : jsStringLit(f.name)}: ${genExpr(ctx, f.value)}`, fields));
      return _Option_match18(spread, () => length15(fields) === 0 ? "{}" : `{ ${fieldStrs} }`, (s) => {
        const spreadStr = `...${genExpr(ctx, s)}`;
        return length15(fields) === 0 ? `{ ${spreadStr} }` : `{ ${spreadStr}, ${fieldStrs} }`;
      });
    }
    case "EField": {
      const { target, name, optional } = $match;
      return _Option_match18(emptyNsEmit(target, name, hook1(ctx.annotateEmpty, e)), () => _Option_match18(nsRuntimeId(ctx, target, name), () => {
        const member = `${genMember(ctx, target)}.${name}`;
        return optional ? `_opt(${member})` : member;
      }, (rt) => rt), (js) => js);
    }
    case "ETuple": {
      const { elements } = $match;
      const elems = _Str_join8(", ", map12((el) => genExpr(ctx, el), elements));
      return ctx.tupleHelper ? `_tuple(${elems})` : `[${elems}]`;
    }
    case "EArr": {
      const { elements } = $match;
      const body = `[${_Str_join8(", ", map12((el) => genSeqSlot(ctx, el), elements))}]`;
      return castOr(body, length15(elements) === 0 ? hook1(ctx.annotateEmpty, e) : None18);
    }
    case "EList": {
      const { elements } = $match;
      return genList(ctx, elements);
    }
    case "ESet": {
      const { elements } = $match;
      return `new Set([${_Str_join8(", ", map12((el) => genSeqSlot(ctx, el), elements))}])`;
    }
    case "EMap": {
      const { entries } = $match;
      return _Option_match18(length15(entries) === 0 ? hook1(ctx.annotateEmpty, e) : None18, () => `new Map([${_Str_join8(", ", map12((en) => `[${genExpr(ctx, en.key)}, ${genExpr(ctx, en.value)}]`, entries))}])`, (t) => `new ${t}()`);
    }
    case "EInterp": {
      const { parts } = $match;
      const body = _Str_join8("", map12((p) => {
        const $match$ = p;
        switch ($match$._tag) {
          case "IPLit": {
            const { value } = $match$;
            return escapeTemplateLiteral(value);
          }
          case "IPExpr": {
            const { expr: ex } = $match$;
            return `\${${genExpr(ctx, ex)}}`;
          }
          default: {
            throw new Error("non-exhaustive match");
          }
        }
      }, parts));
      return `\`${body}\``;
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
var genDo = (ctx, exprs) => `(() => { ${genDoSteps(ctx, exprs)} })()`;
var genDoSteps = (ctx, exprs) => ((_v) => _v.length === 1 ? (([last]) => `return ${genExpr(ctx, last)};`)(_v) : _v.length >= 1 ? (([first, ...rest]) => `${genExpr(ctx, first)}; ${genDoSteps(ctx, rest)}`)(_v) : _v.length === 0 ? 'throw new Error("empty do block");' : (() => {
  throw new Error("non-exhaustive match");
})())(exprs);
var genSeqSlot = (ctx, el) => {
  const $match = el;
  switch ($match._tag) {
    case "SEExpr": {
      const { expr: ex } = $match;
      return genExpr(ctx, ex);
    }
    case "SESpread": {
      const { expr: ex } = $match;
      return `...${genExpr(ctx, ex)}`;
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
var genList = (ctx, elements) => {
  const yields = _Str_join8(" ", map12((el) => {
    const $match = el;
    switch ($match._tag) {
      case "SEExpr": {
        const { expr: ex } = $match;
        return `yield (${genExpr(ctx, ex)});`;
      }
      case "SESpread": {
        const { expr: ex } = $match;
        return `yield* (${genExpr(ctx, ex)});`;
      }
      default: {
        throw new Error("non-exhaustive match");
      }
    }
  }, elements));
  return `_list(function* () {${yields === "" ? "" : ` ${yields} `}})`;
};
var genParam = (p) => {
  const $match = p;
  switch ($match._tag) {
    case "LPSpanned": {
      const { param: inner } = $match;
      return genParam(inner);
    }
    case "LPName": {
      const { name } = $match;
      return name;
    }
    case "LPTuple": {
      const { names } = $match;
      const slots = _Str_join8(", ", map12((name) => name === "_" ? "" : name, names));
      const tail = ((_v) => _v._tag === "Some" && _v.value === "_" ? "," : "")(_Array_get17(length15(names) - 1, names));
      return `[${slots}${tail}]`;
    }
    case "LPRecord": {
      const { fields } = $match;
      return `{ ${_Str_join8(", ", fields)} }`;
    }
    case "LPLabeled": {
      const { name } = $match;
      return name;
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
var genCallee = (ctx, e) => {
  const $match = e;
  switch ($match._tag) {
    case "ELambda": {
      return `(${genExpr(ctx, e)})`;
    }
    default: {
      return genExpr(ctx, e);
    }
  }
};
var genMember = (ctx, e) => {
  const $match = e;
  switch ($match._tag) {
    case "ERecord": {
      return `(${genExpr(ctx, e)})`;
    }
    case "ELambda": {
      return `(${genExpr(ctx, e)})`;
    }
    default: {
      return genExpr(ctx, e);
    }
  }
};
var seqElemExpr3 = (el) => {
  const $match = el;
  switch ($match._tag) {
    case "SEExpr": {
      const { expr: e } = $match;
      return e;
    }
    case "SESpread": {
      const { expr: e } = $match;
      return e;
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
var hasRecur = (e) => {
  const $match = e;
  switch ($match._tag) {
    case "ERecur": {
      return true;
    }
    case "ELoop": {
      return false;
    }
    case "ELambda": {
      return false;
    }
    case "ELetBind": {
      return false;
    }
    case "EInterp": {
      const { parts } = $match;
      return someOf4((p) => {
        const $match$ = p;
        switch ($match$._tag) {
          case "IPExpr": {
            const { expr: x } = $match$;
            return hasRecur(x);
          }
          case "IPLit": {
            return false;
          }
          default: {
            throw new Error("non-exhaustive match");
          }
        }
      }, parts);
    }
    case "ECall": {
      const { fn, args } = $match;
      return hasRecur(fn) || someOf4(hasRecur, args);
    }
    case "ELetIn": {
      const { value, body } = $match;
      return hasRecur(value) || hasRecur(body);
    }
    case "EPipe": {
      const { left, right } = $match;
      return hasRecur(left) || hasRecur(right);
    }
    case "EDo": {
      const { exprs } = $match;
      return someOf4(hasRecur, exprs);
    }
    case "ETernary": {
      const { cond, thenE, elseE } = $match;
      return hasRecur(cond) || (hasRecur(thenE) || hasRecur(elseE));
    }
    case "EMatch": {
      const { scrutinee, arms } = $match;
      return hasRecur(scrutinee) || someOf4((a) => _Option_match18(a.guard, () => false, (g) => hasRecur(g)) || hasRecur(a.body), arms);
    }
    case "ERecord": {
      const { fields, spread } = $match;
      return _Option_match18(spread, () => false, (sp) => hasRecur(sp)) || someOf4((f) => hasRecur(f.value), fields);
    }
    case "EField": {
      const { target } = $match;
      return hasRecur(target);
    }
    case "ETuple": {
      const { elements } = $match;
      return someOf4(hasRecur, elements);
    }
    case "EArr": {
      const { elements } = $match;
      return someOf4((el) => hasRecur(seqElemExpr3(el)), elements);
    }
    case "EList": {
      const { elements } = $match;
      return someOf4((el) => hasRecur(seqElemExpr3(el)), elements);
    }
    case "ESet": {
      const { elements } = $match;
      return someOf4((el) => hasRecur(seqElemExpr3(el)), elements);
    }
    case "EMap": {
      const { entries } = $match;
      return someOf4((en) => hasRecur(en.key) || hasRecur(en.value), entries);
    }
    default: {
      return false;
    }
  }
};
var loopNeedsStep = _curry20(3, (ctx, e, params) => {
  const $match = e;
  switch ($match._tag) {
    case "ETernary": {
      const { thenE, elseE } = $match;
      return loopNeedsStep(ctx, thenE, params) || loopNeedsStep(ctx, elseE, params);
    }
    case "ELetIn": {
      const { body } = $match;
      return loopNeedsStep(ctx, body, params);
    }
    case "EDo": {
      const { exprs } = $match;
      return loopNeedsStep(ctx, lastDoExpr(exprs), params);
    }
    case "EMatch": {
      const { arms } = $match;
      return hasRecur(e) && (!canStatementMatch(arms, params) || someOf4((a) => loopNeedsStep(ctx, a.body, params), arms));
    }
    default: {
      return false;
    }
  }
});
var loopBindingSafe = _curry20(2, (name, params) => !someOf4((p) => eq13(p.name, name), params));
var loopPayloadSafe = _curry20(2, (pattern, params) => {
  const $match = pattern;
  switch ($match._tag) {
    case "PBind": {
      const { name } = $match;
      return loopBindingSafe(name, params);
    }
    case "PWild": {
      return true;
    }
    default: {
      return false;
    }
  }
});
var loopPatternSafe = _curry20(2, (pattern, params) => {
  const $match = pattern;
  switch ($match._tag) {
    case "PCtor": {
      const { args } = $match;
      return allOf2((p) => loopPayloadSafe(p, params), args);
    }
    case "PBind": {
      const { name } = $match;
      return loopBindingSafe(name, params);
    }
    case "PWild": {
      return true;
    }
    case "PBool": {
      return true;
    }
    case "PLit": {
      return true;
    }
    case "PStr": {
      return true;
    }
    case "PUnit": {
      return true;
    }
    default: {
      return false;
    }
  }
});
var canStatementMatch = _curry20(2, (arms, params) => allOf2((a) => _Option_isNone2(a.guard) && loopPatternSafe(a.pattern, params), arms));
var genLoopMatchArms = (ctx, arms, i, root, params) => _Option_match18(_Array_get17(i, arms), () => 'throw new Error("non-exhaustive match");', (a) => {
  const slot = patSlot(ctx.keys, a.pattern);
  const bind = slot === "" ? "" : `const ${slot} = ${root}; `;
  const body = `{ ${bind}${genLoopTail(ctx, a.body, params)} }`;
  return isCatchAll2(a.pattern) ? body : ((conds) => `if (${_Str_join8(" && ", conds)}) ${body} ${genLoopMatchArms(ctx, arms, i + 1, root, params)}`)(patConds(ctx.keys, a.pattern, root));
});
var genLoopMatch = (ctx, scrutinee, arms, params) => _Option_match18(genOptionalLoopMatch(ctx, scrutinee, arms, params), () => {
  const root = tempName(ctx, "$loopMatch");
  return `{ const ${root} = ${genExpr(ctx, scrutinee)}; ${genLoopMatchArms(ctx, arms, 0, root, params)} }`;
}, (fused) => fused);
var genOptionalLoopMatch = (ctx, scrutinee, arms, params) => ((_v) => _v._tag === "EField" && _v.optional === true ? (({ target, name }) => ((_v) => _v[0]._tag === "Some" && _v[0].value.length === 1 && _v[0].value[0] === "value" && _v[1]._tag === "Some" && _v[1].value.length === 0 ? _Option_match18(optionalMatch(arms), () => None18, (plan) => {
  const value = tempName(ctx, "$optional");
  const bind = plan.binding === "" ? "" : `const ${plan.binding} = ${value}; `;
  return Some18(`{ const ${value} = ${genMember(ctx, target)}.${name}; if (${value} != null) { ${bind}${genLoopTail(ctx, plan.present, params)} } else { ${genLoopTail(ctx, plan.absent, params)} } }`);
}) : None18)(_tuple10(_Map_get9("Some", ctx.keys), _Map_get9("None", ctx.keys))))(_v) : None18)(scrutinee);
var alwaysRecur = (e) => {
  const $match = e;
  switch ($match._tag) {
    case "ERecur": {
      return true;
    }
    case "ETernary": {
      const { thenE: a, elseE: b } = $match;
      return alwaysRecur(a) && alwaysRecur(b);
    }
    case "ELetIn": {
      const { body } = $match;
      return alwaysRecur(body);
    }
    case "EDo": {
      const { exprs } = $match;
      return alwaysRecur(lastDoExpr(exprs));
    }
    case "EMatch": {
      const { arms } = $match;
      return length15(arms) > 0 && allOf2((a) => alwaysRecur(a.body), arms);
    }
    default: {
      return false;
    }
  }
};
var lastDoExpr = (exprs) => ((_v) => _v.length === 1 ? (([last]) => last)(_v) : _v.length >= 1 ? (([, ...rest]) => lastDoExpr(rest))(_v) : _v.length === 0 ? EUnit({ start: 0, end: 0 }) : (() => {
  throw new Error("non-exhaustive match");
})())(exprs);
var wrapStepTails = (e, sp) => {
  const $match = e;
  switch ($match._tag) {
    case "ERecur": {
      return e;
    }
    case "ETernary": {
      const { cond, thenE, elseE, span: tsp } = $match;
      return ETernary(cond, wrapStepTails(thenE, sp), wrapStepTails(elseE, sp), tsp);
    }
    case "ELetIn": {
      const { name, nameSpan, annot, value, body, span: lsp } = $match;
      return ELetIn(name, nameSpan, annot, value, wrapStepTails(body, sp), lsp);
    }
    case "EDo": {
      const { exprs, span: dsp } = $match;
      return EDo(wrapDoStepTail(exprs, sp), dsp);
    }
    case "EMatch": {
      const { scrutinee, arms, span: msp } = $match;
      return EMatch(scrutinee, map12((a) => ({ pattern: a.pattern, guard: a.guard, body: wrapStepTails(a.body, sp) }), arms), msp);
    }
    default: {
      return ECall(ERef("_done", sp), [e], None18, sp);
    }
  }
};
var wrapDoStepTail = (exprs, sp) => ((_v) => _v.length === 1 ? (([last]) => [wrapStepTails(last, sp)])(_v) : _v.length >= 1 ? (([first, ...rest]) => [first, ...wrapDoStepTail(rest, sp)])(_v) : _v.length === 0 ? [] : (() => {
  throw new Error("non-exhaustive match");
})())(exprs);
var loopParamNames = (params) => _Str_join8(", ", map12((p) => p.name, params));
var tempName = (ctx, name) => _Set_has7(name, ctx.userNames) || _Set_has7(name, ctx.valueRefs) ? tempName(ctx, `${name}$`) : name;
var genRecurTemps = (ctx, args, params, i) => ((_v) => _v[0]._tag === "Some" && _v[1]._tag === "Some" ? (([{ value: a }, { value: p }]) => ((name) => `const ${suffixOr(name, hook1(ctx.annotateLetin, p.init))} = ${genExpr(ctx, a)}; ${genRecurTemps(ctx, args, params, i + 1)}`)(tempName(ctx, `$recur${show8(i)}`)))(_v) : "")(_tuple10(_Array_get17(i, args), _Array_get17(i, params)));
var genRecurAssignments = _curry20(3, (ctx, params, i) => _Option_match18(_Array_get17(i, params), () => "", (p) => `${p.name} = ${tempName(ctx, `$recur${show8(i)}`)}; ${genRecurAssignments(ctx, params, i + 1)}`));
var genLoopTail = (ctx, e, params) => {
  const $match = e;
  switch ($match._tag) {
    case "ERecur": {
      const { args } = $match;
      return ((_v) => _v[0].length === 1 && _v[1].length === 1 ? (([[p], [a]]) => `${p.name} = ${genExpr(ctx, a)}; continue;`)(_v) : `{ ${genRecurTemps(ctx, args, params, 0)}${genRecurAssignments(ctx, params, 0)}continue; }`)(_tuple10(params, args));
    }
    case "ETernary": {
      const { cond, thenE, elseE } = $match;
      return hasRecur(e) ? `if (${genExpr(ctx, cond)}) { ${genLoopTail(ctx, thenE, params)} } else { ${genLoopTail(ctx, elseE, params)} }` : `return ${genExpr(ctx, e)};`;
    }
    case "ELetIn": {
      const { name, value, body } = $match;
      return hasRecur(e) ? `{ const ${suffixOr(name, hook1(ctx.annotateLetin, value))} = ${genExpr(ctx, value)}; ${genLoopTail(ctx, body, params)} }` : `return ${genExpr(ctx, e)};`;
    }
    case "EDo": {
      const { exprs } = $match;
      return hasRecur(e) ? `{ ${genDoLoopTail(ctx, exprs, params)} }` : `return ${genExpr(ctx, e)};`;
    }
    case "EMatch": {
      const { scrutinee, arms, span: sp } = $match;
      return hasRecur(e) ? canStatementMatch(arms, params) ? genLoopMatch(ctx, scrutinee, arms, params) : ((step) => ((rebind) => alwaysRecur(e) ? `const _step = ${step}; ${rebind} continue;` : `const _step = ${step}; if (_step._tag === ${jsStringLit("recur")}) { ${rebind} continue; } return _step.value;`)(((_v) => _v.length === 1 ? (([p]) => `${p.name} = _step.args[0];`)(_v) : `[${loopParamNames(params)}] = _step.args;`)(params)))(genExpr(ctx, wrapStepTails(e, sp))) : `return ${genExpr(ctx, e)};`;
    }
    default: {
      return `return ${genExpr(ctx, e)};`;
    }
  }
};
var genDoLoopTail = (ctx, exprs, params) => ((_v) => _v.length === 1 ? (([last]) => genLoopTail(ctx, last, params))(_v) : _v.length >= 1 ? (([first, ...rest]) => `${genExpr(ctx, first)}; ${genDoLoopTail(ctx, rest, params)}`)(_v) : _v.length === 0 ? "return undefined;" : (() => {
  throw new Error("non-exhaustive match");
})())(exprs);
var genLoopBlock = (ctx, params, body) => {
  const decls = _Str_join8(" ", map12((p) => `let ${suffixOr(p.name, hook1(ctx.annotateLetin, p.init))} = ${genExpr(ctx, p.init)};`, params));
  return `${decls} while (true) { ${genLoopTail(ctx, body, params)} }`;
};
var loopParamFree = _curry20(3, (params, i, seen) => _Option_match18(_Array_get17(i, params), () => true, (p) => _Set_has7(p.name, seen) ? false : loopParamFree(params, i + 1, seen)));
var genLambdaBody = (ctx, e) => {
  const $match = e;
  switch ($match._tag) {
    case "ERecord": {
      return `(${genExpr(ctx, e)})`;
    }
    default: {
      return genExpr(ctx, e);
    }
  }
};
var paramNames = (p) => {
  const $match = p;
  switch ($match._tag) {
    case "LPSpanned": {
      const { param: inner } = $match;
      return paramNames(inner);
    }
    case "LPName": {
      const { name } = $match;
      return [name];
    }
    case "LPTuple": {
      const { names } = $match;
      return names;
    }
    case "LPRecord": {
      const { fields } = $match;
      return fields;
    }
    case "LPLabeled": {
      const { name } = $match;
      return [name];
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
var genLabeledFill = (ctx, labVar, lab) => {
  const $match = lab;
  switch ($match._tag) {
    case "LPSpanned": {
      const { param: inner } = $match;
      return genLabeledFill(ctx, labVar, inner);
    }
    case "LPLabeled": {
      const { name, optional, defaultValue } = $match;
      const access = `(${labVar} ?? {}).${name}`;
      return _Option_match18(defaultValue, () => optional ? `const ${name} = ${access} != null ? { _tag: "Some", value: ${access} } : { _tag: "None" };` : `const ${name} = ${access};`, (d) => `const ${name} = ${access} != null ? ${access} : ${genExpr(ctx, d)};`);
    }
    default: {
      return "";
    }
  }
};
var genFillDecls = (ctx, fills) => ((_v) => _v.length === 0 ? "" : `${_Str_join8(" ", map12((g) => _Str_join8(" ", map12((lab) => genLabeledFill(ctx, g.labVar, lab), g.labs)), fills))} `)(fills);
var fillNames = _curry20(2, (fills, acc) => ((_v) => _v.length === 0 ? acc : _v.length >= 1 ? (([g, ...rest]) => fillNames(rest, reduce6(_curry20(2, (s, lab) => {
  const $match = lab;
  switch ($match._tag) {
    case "LPSpanned": {
      const { param: inner } = $match;
      const $match$ = inner;
      switch ($match$._tag) {
        case "LPLabeled": {
          const { name } = $match$;
          return _Set_add7(name, s);
        }
        default: {
          return s;
        }
      }
    }
    case "LPLabeled": {
      const { name } = $match;
      return _Set_add7(name, s);
    }
    default: {
      return s;
    }
  }
}), acc, g.labs)))(_v) : (() => {
  throw new Error("non-exhaustive match");
})())(fills));
var addNames = _curry20(3, (names, i, acc) => _Option_match18(_Array_get17(i, names), () => acc, (n) => addNames(names, i + 1, _Set_add7(n, acc))));
var paramNameSet = (params, i, acc) => _Option_match18(_Array_get17(i, params), () => acc, (p) => paramNameSet(params, i + 1, addNames(paramNames(p), 0, acc)));
var letBlockLoop = (ctx, e, seen, decls) => {
  const $match = e;
  switch ($match._tag) {
    case "ELetIn": {
      const { name, value, body } = $match;
      return _Set_has7(name, seen) || ((_v) => _v._tag === "ELambda" ? false : _Set_has7(name, exprRefs(ctx, value, _Set_fromArray8([]))))(value) ? _tuple10(decls, e, seen) : letBlockLoop(ctx, body, _Set_add7(name, seen), _Array_append15(`const ${suffixOr(name, hook1(ctx.annotateLetin, value))} = ${genExpr(ctx, value)};`, decls));
    }
    default: {
      return _tuple10(decls, e, seen);
    }
  }
};
var genLambdaBodyIn = (ctx, e, bound, prefix) => (([decls, rest, seen]) => length15(decls) === 0 ? ((_v) => _v._tag === "ELoop" ? (({ params, body }) => loopParamFree(params, 0, bound) ? `{ ${prefix}${genLoopBlock(ctx, params, body)} }` : prefix === "" ? genLambdaBody(ctx, e) : `{ ${prefix}return ${genLambdaBody(ctx, e)}; }`)(_v) : _v._tag === "EMatch" ? (({ scrutinee, arms }) => canFunctionMatch(ctx, scrutinee, arms) ? `{ ${prefix}${genFunctionMatch(ctx, scrutinee, arms)} }` : prefix === "" ? genLambdaBody(ctx, e) : `{ ${prefix}return ${genLambdaBody(ctx, e)}; }`)(_v) : prefix === "" ? genLambdaBody(ctx, e) : `{ ${prefix}return ${genLambdaBody(ctx, e)}; }`)(e) : ((block) => ((_v) => _v._tag === "ELoop" ? (({ params, body }) => loopParamFree(params, 0, seen) ? `{ ${prefix}${block} ${genLoopBlock(ctx, params, body)} }` : `{ ${prefix}${block} return ${genExpr(ctx, rest)}; }`)(_v) : _v._tag === "EMatch" ? (({ scrutinee, arms }) => canFunctionMatch(ctx, scrutinee, arms) ? `{ ${prefix}${block} ${genFunctionMatch(ctx, scrutinee, arms)} }` : `{ ${prefix}${block} return ${genExpr(ctx, rest)}; }`)(_v) : `{ ${prefix}${block} return ${genExpr(ctx, rest)}; }`)(rest))(_Str_join8(" ", decls)))(letBlockLoop(ctx, e, bound, []));
var functionMatchArms = _curry20(2, (arms, tags) => ((_v) => _v.length === 0 ? _Set_size3(tags) > 0 : _v.length >= 1 ? (([a, ...rest]) => _Option_isNone2(a.guard) && ((_v) => _v._tag === "PCtor" ? (({ ctor: name, args }) => !_Set_has7(name, tags) && allOf2((p) => {
  const $match = p;
  switch ($match._tag) {
    case "PBind": {
      return true;
    }
    case "PWild": {
      return true;
    }
    default: {
      return false;
    }
  }
}, args) && functionMatchArms(rest, _Set_add7(name, tags)))(_v) : _v._tag === "PBind" ? length15(rest) === 0 && _Set_size3(tags) > 0 : _v._tag === "PWild" ? length15(rest) === 0 && _Set_size3(tags) > 0 : false)(a.pattern))(_v) : (() => {
  throw new Error("non-exhaustive match");
})())(arms));
var canFunctionMatch = (ctx, scrutinee, arms) => _Option_isNone2(builtinMatchPlan(ctx, scrutinee, arms)) && ((_v) => _v._tag === "EField" && _v.optional === true ? false : functionMatchArms(arms, _Set_fromArray8([])))(scrutinee);
var functionPatternNames = (pattern) => {
  const $match = pattern;
  switch ($match._tag) {
    case "PCtor": {
      const { args } = $match;
      return _Array_flatMap6((p) => {
        const $match$ = p;
        switch ($match$._tag) {
          case "PBind": {
            const { name } = $match$;
            return [name];
          }
          default: {
            return [];
          }
        }
      }, args);
    }
    case "PBind": {
      const { name } = $match;
      return [name];
    }
    default: {
      return [];
    }
  }
};
var genFunctionTail = (ctx, e, bound) => (([decls, rest, seen]) => {
  const prefix = _Str_join8(" ", decls);
  const $match = rest;
  switch ($match._tag) {
    case "EMatch": {
      const { scrutinee, arms } = $match;
      return canFunctionMatch(ctx, scrutinee, arms) ? `${prefix} ${genFunctionMatch(ctx, scrutinee, arms)}` : `${prefix} return ${genExpr(ctx, rest)};`;
    }
    case "ELoop": {
      const { params, body } = $match;
      return loopParamFree(params, 0, seen) ? `${prefix} ${genLoopBlock(ctx, params, body)}` : `${prefix} return ${genExpr(ctx, rest)};`;
    }
    default: {
      return `${prefix} return ${genExpr(ctx, rest)};`;
    }
  }
})(letBlockLoop(ctx, e, bound, []));
var genFunctionCases = (ctx, arms, root) => _Str_join8(" ", map12((a) => {
  const label = ((_v) => _v._tag === "PCtor" ? (({ ctor: name, ns }) => (([, lit]) => `case ${jsStringLit(lit)}:`)(tagOf(ctx.keys, ctorKeyOf(name, ns))))(_v) : "default:")(a.pattern);
  const slot = patSlot(ctx.keys, a.pattern);
  const bind = slot === "" ? "" : `const ${slot} = ${root}; `;
  const bound = _Set_fromArray8(functionPatternNames(a.pattern));
  return `${label} { ${bind}${genFunctionTail(ctx, a.body, bound)} }`;
}, arms));
var switchKey = _curry20(2, (ctx, arms) => ((_v) => _v.length === 0 ? "_tag" : _v.length >= 1 ? (([a, ...rest]) => ((_v) => _v._tag === "PCtor" ? (({ ctor: name, ns }) => (([key, ,]) => key)(tagOf(ctx.keys, ctorKeyOf(name, ns))))(_v) : switchKey(ctx, rest))(a.pattern))(_v) : (() => {
  throw new Error("non-exhaustive match");
})())(arms));
var genFunctionMatch = (ctx, scrutinee, arms) => {
  const root = tempName(ctx, "$match");
  const nestedCtx = { ...ctx, userNames: _Set_add7(root, ctx.userNames) };
  const fallback = someOf4((a) => isCatchAll2(a.pattern), arms) ? "" : 'default: { throw new Error("non-exhaustive match"); }';
  return `const ${root} = ${genExpr(ctx, scrutinee)}; switch (${root}.${switchKey(ctx, arms)}) { ${genFunctionCases(nestedCtx, arms, root)} ${fallback} }`;
};
var isCatchAll2 = (p) => {
  const $match = p;
  switch ($match._tag) {
    case "PAs": {
      const { pat } = $match;
      return isCatchAll2(pat);
    }
    case "PWild": {
      return true;
    }
    case "PUnit": {
      return true;
    }
    case "PBind": {
      return true;
    }
    case "PRecord": {
      const { fields } = $match;
      return allOf2((f) => isCatchAll2(f.pat), fields);
    }
    case "PTuple": {
      const { elems } = $match;
      return allOf2(isCatchAll2, elems);
    }
    case "PArr": {
      const { elems, rest } = $match;
      return length15(elems) === 0 && _Option_isSome6(rest);
    }
    case "PList": {
      const { elems, rest } = $match;
      return length15(elems) === 0 && _Option_isSome6(rest);
    }
    default: {
      return false;
    }
  }
};
var isPList2 = (p) => {
  const $match = p;
  switch ($match._tag) {
    case "PList": {
      return true;
    }
    default: {
      return false;
    }
  }
};
var catchAllParam = (ctx, p) => {
  const $match = p;
  switch ($match._tag) {
    case "PArr": {
      const { rest } = $match;
      return ((_v) => _v._tag === "Some" && _v.value._tag === "PBind" ? (({ value: { name } }) => `(${name})`)(_v) : "()")(rest);
    }
    case "PList": {
      const { rest } = $match;
      return ((_v) => _v._tag === "Some" && _v.value._tag === "PBind" ? (({ value: { name } }) => `(${name})`)(_v) : "()")(rest);
    }
    default: {
      const slot = patSlot(ctx.keys, p);
      return slot === "" ? "()" : `(${slot})`;
    }
  }
};
var isListMatch = (arms) => someOf4((a) => isPList2(a.pattern) && !isCatchAll2(a.pattern), arms);
var listTail = (from) => concat(concat(concat("_list(function* () { for (let _i = ", show8(from)), "; _i < _b.length; _i++) yield _b[_i]; "), "if (!_done) { let _s; while (!(_s = _it.next()).done) yield _s.value; } })");
var listArmGuards = (ctx, elems, i) => _Option_match18(_Array_get17(i, elems), () => [], (el) => _Array_concat9(patConds(ctx.keys, el, `_b[${show8(i)}]`), listArmGuards(ctx, elems, i + 1)));
var listArmBinds = (ctx, elems, i) => _Option_match18(_Array_get17(i, elems), () => _tuple10([], []), (el) => (([restParams, restArgs]) => {
  const slot = patSlot(ctx.keys, el);
  return slot === "" ? _tuple10(restParams, restArgs) : _tuple10(_Array_prepend8(slot, restParams), _Array_prepend8(`_b[${show8(i)}]`, restArgs));
})(listArmBinds(ctx, elems, i + 1)));
var genListArm = (ctx, p, body) => {
  const $match = p;
  switch ($match._tag) {
    case "PList": {
      const { elems, rest } = $match;
      const n = length15(elems);
      const guards = listArmGuards(ctx, elems, 0);
      const head = _Option_isSome6(rest) ? `_pull(${show8(n)})` : `!_pull(${show8(n + 1)}) && _b.length === ${show8(n)}`;
      const cond = _Str_join8(" && ", _Array_prepend8(head, guards));
      return (([params0, args0]) => (([params, args]) => `  if (${cond}) return ((${_Str_join8(", ", params)}) => ${genLambdaBody(ctx, body)})(${_Str_join8(", ", args)});`)(((_v) => _v._tag === "Some" && _v.value._tag === "PBind" ? (({ value: { name } }) => _tuple10(_Array_append15(name, params0), _Array_append15(listTail(n), args0)))(_v) : _tuple10(params0, args0))(rest)))(listArmBinds(ctx, elems, 0));
    }
    default: {
      return "";
    }
  }
};
var listMatchLoop = (ctx, arms, i) => _Option_match18(_Array_get17(i, arms), () => _tuple10([], '(() => { throw new Error("non-exhaustive lazy-list switch"); })()'), (a) => isPList2(a.pattern) && !isCatchAll2(a.pattern) ? (([restLines, fallback]) => _tuple10(_Array_prepend8(genListArm(ctx, a.pattern, a.body), restLines), fallback))(listMatchLoop(ctx, arms, i + 1)) : isCatchAll2(a.pattern) ? ((restName) => ((fallback) => _tuple10([], fallback))(_Option_match18(restName, () => genExpr(ctx, a.body), (name) => `((${name}) => ${genLambdaBody(ctx, a.body)})(${listTail(0)})`)))(((_v) => _v._tag === "PList" && _v.rest._tag === "Some" && _v.rest.value._tag === "PBind" ? (({ rest: { value: { name } } }) => Some18(name))(_v) : None18)(a.pattern)) : listMatchLoop(ctx, arms, i + 1));
var genListMatch = (ctx, scrutinee, arms) => (([armLines, fallback]) => concat(concat(concat(concat(concat(concat(concat(concat("((_it) => { const _b = []; let _done = false; ", "const _pull = (_n) => { while (_b.length < _n && !_done) { const _s = _it.next(); "), `if (_s.done) _done = true; else _b.push(_s.value); } return _b.length >= _n; };
`), _Str_join8(`
`, armLines)), `
  return `), fallback), `;
})(`), genExpr(ctx, scrutinee)), "[Symbol.iterator]())"))(listMatchLoop(ctx, arms, 0));
var matchArmsLoop = (ctx, arms, i, base) => _Option_match18(_Array_get17(i, arms), () => _tuple10([], None18), (a) => (([restLines, restCatch]) => _Option_match18(a.guard, () => isCatchAll2(a.pattern) ? _tuple10(restLines, Some18(_tuple10(a.pattern, a.body))) : _tuple10(_Array_prepend8(`  ${genWithArm(ctx, a.pattern, a.body, base)}`, restLines), restCatch), (g) => _tuple10(_Array_prepend8(`  ${genGuardArm(ctx, a.pattern, a.body, Some18(g), base)}`, restLines), restCatch)))(matchArmsLoop(ctx, arms, i + 1, base)));
var hasArrArm = (arms) => someOf4((a) => {
  const $match = a.pattern;
  switch ($match._tag) {
    case "PArr": {
      return true;
    }
    default: {
      return false;
    }
  }
}, arms);
var isShallowArm = (ctx, p) => {
  const $match = p;
  switch ($match._tag) {
    case "PAs": {
      const { pat } = $match;
      return isShallowPat(pat);
    }
    default: {
      return isShallowPat(p) || patSlot(ctx.keys, p) === "";
    }
  }
};
var isShallowPat = (p) => {
  const $match = p;
  switch ($match._tag) {
    case "PCtor": {
      const { args } = $match;
      return allOf2(isFlatSub, args);
    }
    case "PRecord": {
      const { fields } = $match;
      return allOf2((f) => isFlatSub(f.pat), fields);
    }
    case "PLit": {
      return true;
    }
    case "PBool": {
      return true;
    }
    case "PStr": {
      return true;
    }
    default: {
      return isCatchAll2(p);
    }
  }
};
var armView = (ctx, p, base) => ((_v) => _v._tag === "Some" && (({ value: b }) => !isShallowArm(ctx, p))(_v) ? (({ value: b }) => ((target) => target === b ? "_v" : `(_v as ${target})`)(patTarget(ctx.keys, p, b)))(_v) : "_v")(base);
var underBinds = (ctx, p, view, body) => {
  const $match = p;
  switch ($match._tag) {
    case "PAs": {
      const { pat, name } = $match;
      const slot = patSlot(ctx.keys, pat);
      return slot === "" ? `((${name}) => ${body})(${view})` : `((${name}) => ((${slot}) => ${body})(${name}))(${view})`;
    }
    default: {
      const slot = patSlot(ctx.keys, p);
      return slot === "" ? body : `((${slot}) => ${body})(${view})`;
    }
  }
};
var ternArmTest = (ctx, p, guardOpt, base) => {
  const conds = patConds(ctx.keys, p, "_v");
  const all = _Option_match18(guardOpt, () => conds, (g) => _Array_append15(underBinds(ctx, p, armView(ctx, p, base), `(${genExpr(ctx, g)})`), conds));
  return length15(all) === 0 ? "true" : _Str_join8(" && ", all);
};
var ternArms = (ctx, arms, i, base) => _Option_match18(_Array_get17(i, arms), () => '(() => { throw new Error("non-exhaustive match"); })()', (a) => {
  const body = `(${genLambdaBody(ctx, a.body)})`;
  return _Option_isNone2(a.guard) && isCatchAll2(a.pattern) ? ((_v) => _v === "()" ? body : ((param) => `(${param} => ${body})(_v)`)(_v))(catchAllParam(ctx, a.pattern)) : `${ternArmTest(ctx, a.pattern, a.guard, base)}
    ? ${underBinds(ctx, a.pattern, armView(ctx, a.pattern, base), body)}
    : ${ternArms(ctx, arms, i + 1, base)}`;
});
var ternaryTypes = _curry20(3, (ctx, arms, base) => _Option_isNone2(ctx.guardBaseType) || _Option_isSome6(base) || allOf2((a) => isShallowArm(ctx, a.pattern), arms));
var isOptionalNone = (pattern) => ((_v) => _v._tag === "PCtor" && _v.ctor === "None" ? (({ args, ns }) => length15(args) === 0 && _Option_isNone2(ns))(_v) : false)(pattern);
var optionalMatchPair = _curry20(2, (present, absent) => _Option_isSome6(present.guard) || _Option_isSome6(absent.guard) || !isOptionalNone(absent.pattern) ? None18 : ((_v) => _v._tag === "PCtor" && _v.ctor === "Some" ? (({ args, ns }) => length15(args) === 1 && _Option_isNone2(ns) ? ((_v) => _v._tag === "Some" && _v.value._tag === "PBind" ? (({ value: { name } }) => Some18({ binding: name, present: present.body, absent: absent.body }))(_v) : _v._tag === "Some" && _v.value._tag === "PWild" ? Some18({ binding: "", present: present.body, absent: absent.body }) : None18)(_Array_get17(0, args)) : None18)(_v) : None18)(present.pattern));
var optionalMatch = (arms) => ((_v) => _v.length === 2 ? (([a, b]) => _Option_match18(optionalMatchPair(a, b), () => optionalMatchPair(b, a), (plan) => Some18(plan)))(_v) : None18)(arms);
var fusesOptionalMatch = (ctx, arms) => ((_v) => _v[0]._tag === "Some" && _v[0].value.length === 1 && _v[0].value[0] === "value" && _v[1]._tag === "Some" && _v[1].value.length === 0 ? _Option_isSome6(optionalMatch(arms)) : false)(_tuple10(_Map_get9("Some", ctx.keys), _Map_get9("None", ctx.keys)));
var genOptionalMatch = (ctx, scrutinee, arms) => ((_v) => _v._tag === "EField" && _v.optional === true ? (({ target, name }) => ((_v) => _v[0]._tag === "Some" && _v[0].value.length === 1 && _v[0].value[0] === "value" && _v[1]._tag === "Some" && _v[1].value.length === 0 ? _Option_match18(optionalMatch(arms), () => None18, (plan) => Some18(genOptionalBranches(ctx, target, name, plan))) : None18)(_tuple10(_Map_get9("Some", ctx.keys), _Map_get9("None", ctx.keys))))(_v) : None18)(scrutinee);
var genOptionalBranches = (ctx, target, name, plan) => {
  const value = tempName(ctx, "$optional");
  const bind = plan.binding === "" ? "" : `const ${plan.binding} = ${value}; `;
  return `((${value}) => { if (${value} != null) { ${bind}return ${genExpr(ctx, plan.present)}; } return ${genExpr(ctx, plan.absent)}; })(${genMember(ctx, target)}.${name})`;
};
var genMatch = (ctx, scrutinee, arms0) => {
  const arms = splitOrArms(ctx.keys, arms0);
  return _Option_match18(genOptionalMatch(ctx, scrutinee, arms), () => genOrdinaryMatch(ctx, scrutinee, arms), (fused) => fused);
};
var genOrdinaryMatch = (ctx, scrutinee, arms) => _Option_match18(builtinMatchPlan(ctx, scrutinee, arms), () => isListMatch(arms) ? genListMatch(ctx, scrutinee, arms) : ((base) => ternaryTypes(ctx, arms, base) ? `((_v) => ${ternArms(ctx, arms, 0, base)})(${genExpr(ctx, scrutinee)})` : genMatchChain(ctx, scrutinee, arms, base))(hook1(ctx.guardBaseType, scrutinee)), (plan) => genBuiltinMatch(ctx, scrutinee, plan));
var builtinPayload = (pattern, ctor, arity) => ((_v) => _v._tag === "PCtor" && _v.ns._tag === "None" && (({ ctor: name, args }) => name === ctor)(_v) ? (({ ctor: name, args }) => ((_v) => _v[0] === 0 && _v[1].length === 0 ? Some18("") : _v[0] === 1 && _v[1].length === 1 && _v[1][0]._tag === "PBind" ? (([, [{ name }]]) => Some18(name))(_v) : _v[0] === 1 && _v[1].length === 1 && _v[1][0]._tag === "PWild" ? Some18("") : None18)(_tuple10(arity, args)))(_v) : None18)(pattern);
var builtinPair = _curry20(7, (ctx, left, right, helper, leftCtor, rightCtor, leftArity) => _Option_isSome6(left.guard) || _Option_isSome6(right.guard) || _Map_has7(leftCtor, ctx.customCtorKeys) || _Map_has7(rightCtor, ctx.customCtorKeys) || _Set_has7(helper, ctx.userNames) ? None18 : ((_v) => _v[0]._tag === "Some" && _v[1]._tag === "Some" ? (([{ value: leftBinding }, { value: rightBinding }]) => Some18({ helper, leftBinding, left: left.body, rightBinding, right: right.body }))(_v) : None18)(_tuple10(builtinPayload(left.pattern, leftCtor, leftArity), builtinPayload(right.pattern, rightCtor, 1))));
var builtinMatchPair = _curry20(3, (ctx, left, right) => ((_v) => _v[0]._tag === "Some" && _v[0].value.length === 1 && _v[0].value[0] === "error" && _v[1]._tag === "Some" && _v[1].value.length === 1 && _v[1].value[0] === "value" ? _Option_match18(builtinPair(ctx, left, right, "_Result_match", "Err", "Ok", 1), () => builtinOptionPair(ctx, left, right), (plan) => Some18(plan)) : builtinOptionPair(ctx, left, right))(_tuple10(_Map_get9("Err", ctx.keys), _Map_get9("Ok", ctx.keys))));
var builtinOptionPair = _curry20(3, (ctx, left, right) => ((_v) => _v[0]._tag === "Some" && _v[0].value.length === 0 && _v[1]._tag === "Some" && _v[1].value.length === 1 && _v[1].value[0] === "value" ? builtinPair(ctx, left, right, "_Option_match", "None", "Some", 0) : None18)(_tuple10(_Map_get9("None", ctx.keys), _Map_get9("Some", ctx.keys))));
var builtinMatchPlan = _curry20(3, (ctx, scrutinee, arms) => ((_v) => _v._tag === "EField" && _v.optional === true && _Option_isSome6(optionalMatch(arms)) ? None18 : ((_v) => _v.length === 2 ? (([left, right]) => _Option_match18(builtinMatchPair(ctx, left, right), () => builtinMatchPair(ctx, right, left), (plan) => Some18(plan)))(_v) : None18)(arms))(scrutinee));
var genBuiltinHandler = (ctx, binding, body) => {
  const bound = binding === "" ? _Set_fromArray8([]) : _Set_fromArray8([binding]);
  return `(${binding}) => ${genLambdaBodyIn(ctx, body, bound, "")}`;
};
var genBuiltinMatch = (ctx, scrutinee, plan) => `${plan.helper}(${genExpr(ctx, scrutinee)}, ${genBuiltinHandler(ctx, plan.leftBinding, plan.left)}, ${genBuiltinHandler(ctx, plan.rightBinding, plan.right)})`;
var genMatchChain = (ctx, scrutinee, arms, base) => (([armLines, catchAll]) => {
  const tail = ((_v) => _v._tag === "Some" ? (({ value: [p, body] }) => `  .otherwise(${catchAllParam(ctx, p)} => ${genLambdaBody(ctx, body)})`)(_v) : _v._tag === "None" ? _Option_isSome6(ctx.guardBaseType) && hasArrArm(arms) ? '  .otherwise(() => { throw new Error("non-exhaustive match"); })' : "  .exhaustive()" : (() => {
    throw new Error("non-exhaustive match");
  })())(catchAll);
  return _Str_join8(`
`, _Array_concat9(_Array_prepend8(`match(${genExpr(ctx, scrutinee)})`, armLines), [tail]));
})(matchArmsLoop(ctx, arms, 0, base));
var genGuardArm = (ctx, p, body, guardOpt, base) => {
  const root = _Option_isSome6(base) ? "_g" : "_v";
  const conds0 = patConds(ctx.keys, p, root);
  const slot = ((_v) => _v._tag === "PAs" ? (({ pat }) => patSlot(ctx.keys, pat))(_v) : patSlot(ctx.keys, p))(p);
  const conds = _Option_match18(guardOpt, () => conds0, (g) => {
    const $match = p;
    switch ($match._tag) {
      case "PAs": {
        const { name } = $match;
        return _Array_append15(slot === "" ? `((${name}) => ${genExpr(ctx, g)})(${root})` : `((${name}) => ((${slot}) => ${genExpr(ctx, g)})(${name}))(${root})`, conds0);
      }
      default: {
        return _Array_append15(slot === "" ? `(${genExpr(ctx, g)})` : `((${slot}) => ${genExpr(ctx, g)})(${root})`, conds0);
      }
    }
  });
  const test = length15(conds) === 0 ? "true" : _Str_join8(" && ", conds);
  const handler = ((_v) => _v._tag === "PAs" ? (({ name }) => `(${name}) => ${slot === "" ? genLambdaBody(ctx, body) : `((${slot}) => ${genLambdaBody(ctx, body)})(${name})`}`)(_v) : `${slot === "" ? "()" : `(${slot})`} => ${genLambdaBody(ctx, body)}`)(p);
  return _Option_match18(base, () => `.with((_v) => ${test}, ${handler})`, (b) => {
    const target = patTarget(ctx.keys, p, b);
    return target === b ? `.with((_v) => { const _g: any = _v; return ${test}; }, ${handler})` : `.with((_v): _v is ${target} => { const _g: any = _v; return ${test}; }, ${handler})`;
  });
};
var isFlatSub = (p) => {
  const $match = p;
  switch ($match._tag) {
    case "PAs": {
      return false;
    }
    case "PBind": {
      return true;
    }
    case "PWild": {
      return true;
    }
    case "PLit": {
      return true;
    }
    case "PBool": {
      return true;
    }
    case "PStr": {
      return true;
    }
    default: {
      return false;
    }
  }
};
var recordLits = _curry20(2, (fields, i) => _Option_match18(_Array_get17(i, fields), () => [], (f) => {
  const rest = recordLits(fields, i + 1);
  const $match = f.pat;
  switch ($match._tag) {
    case "PLit": {
      return _Array_prepend8(`${f.label}: ${litValue(f.pat)}`, rest);
    }
    case "PBool": {
      return _Array_prepend8(`${f.label}: ${litValue(f.pat)}`, rest);
    }
    case "PStr": {
      return _Array_prepend8(`${f.label}: ${litValue(f.pat)}`, rest);
    }
    default: {
      return rest;
    }
  }
}));
var ctorArgParts = (ctx, ctor, args, i) => _Option_match18(_Array_get17(i, args), () => _tuple10([], []), (a) => (([restBinds, restLits]) => {
  const key = keyAt(ctx, ctor, i);
  const $match = a;
  switch ($match._tag) {
    case "PBind": {
      const { name } = $match;
      return _tuple10(_Array_prepend8(key === name ? key : `${key}: ${name}`, restBinds), restLits);
    }
    case "PLit": {
      return _tuple10(restBinds, _Array_prepend8(`${key}: ${litValue(a)}`, restLits));
    }
    case "PBool": {
      return _tuple10(restBinds, _Array_prepend8(`${key}: ${litValue(a)}`, restLits));
    }
    case "PStr": {
      return _tuple10(restBinds, _Array_prepend8(`${key}: ${litValue(a)}`, restLits));
    }
    default: {
      return _tuple10(restBinds, restLits);
    }
  }
})(ctorArgParts(ctx, ctor, args, i + 1)));
var genWithArm = (ctx, p, body, base) => {
  const $match = p;
  switch ($match._tag) {
    case "PAs": {
      return genGuardArm(ctx, p, body, None18, base);
    }
    case "PArr": {
      return genGuardArm(ctx, p, body, None18, base);
    }
    case "PTuple": {
      return genGuardArm(ctx, p, body, None18, base);
    }
    case "POr": {
      return genGuardArm(ctx, p, body, None18, base);
    }
    case "PLit": {
      return `.with(${litValue(p)}, () => ${genLambdaBody(ctx, body)})`;
    }
    case "PBool": {
      return `.with(${litValue(p)}, () => ${genLambdaBody(ctx, body)})`;
    }
    case "PStr": {
      return `.with(${litValue(p)}, () => ${genLambdaBody(ctx, body)})`;
    }
    case "PRecord": {
      const { fields } = $match;
      return allOf2((f) => isFlatSub(f.pat), fields) ? ((lits) => ((slot) => `.with({ ${_Str_join8(", ", lits)} }, ${slot === "" ? "()" : `(${slot})`} => ${genLambdaBody(ctx, body)})`)(patSlot(ctx.keys, p)))(recordLits(fields, 0)) : genGuardArm(ctx, p, body, None18, base);
    }
    case "PCtor": {
      const { ctor: ctor0, args, ns } = $match;
      return allOf2(isFlatSub, args) ? ((ctor) => (([binds, litFields]) => (([key, lit]) => {
        const patObj = _Str_join8(", ", _Array_prepend8(`${key}: ${jsStringLit(lit)}`, litFields));
        const param = length15(binds) === 0 ? "()" : `({ ${_Str_join8(", ", binds)} })`;
        return `.with({ ${patObj} }, ${param} => ${genLambdaBody(ctx, body)})`;
      })(tagOf(ctx.keys, ctor)))(ctorArgParts(ctx, ctor, args, 0)))(ctorKeyOf(ctor0, ns)) : genGuardArm(ctx, p, body, None18, base);
    }
    default: {
      return genGuardArm(ctx, p, body, None18, base);
    }
  }
};
var typedCtorParams = (keys, paramTypes, i) => _Option_match18(_Array_get17(i, keys), () => [], (k) => _Array_prepend8(`${k}: ${_Option_unwrapOr11("unknown", _Array_get17(i, paramTypes))}`, typedCtorParams(keys, paramTypes, i + 1)));
var genCtor = _curry20(2, (c, ts) => {
  const tag = jsStringLit(c.tagLit);
  return length15(c.fields) === 0 ? _Option_match18(ts, () => `const ${c.name} = { ${c.tagKey}: ${tag} };`, (t) => `const ${c.name}: ${t.retMono} = { ${c.tagKey}: ${tag} };`) : ((keys) => ((params) => ((impl) => length15(c.fields) >= 2 ? ((curried) => _Option_match18(ts, () => `const ${c.name} = ${curried};`, (t) => `const ${c.name} = ${curried} as ${t.generics}(${_Str_join8(", ", typedCtorParams(keys, t.paramTypes, 0))}) => ${t.ret};`))(`_curry(${show8(length15(c.fields))}, ${impl})`) : _Option_match18(ts, () => `const ${c.name} = ${impl};`, (t) => `const ${c.name} = ${t.generics}(${_Str_join8(", ", typedCtorParams(keys, t.paramTypes, 0))}): ${t.ret} => ({ ${c.tagKey}: ${tag}, ${params} });`))(`(${params}) => ({ ${c.tagKey}: ${tag}, ${params} })`))(_Str_join8(", ", keys)))(keysOf(c.fields));
});
var genCtorsFrom = _curry20(6, (s, ctors, h, refs, exported, i) => _Option_match18(_Array_get17(i, ctors), () => [], (c) => {
  const rest = genCtorsFrom(s, ctors, h, refs, exported, i + 1);
  return exported || _Set_has7(c.name, refs) ? _Array_prepend8(genCtor(c, hook2(h, s, c)), rest) : rest;
}));
var genType = (ctx, s) => {
  const $match = s;
  switch ($match._tag) {
    case "SType": {
      const { ctors, exported } = $match;
      return _Str_join8(`
`, genCtorsFrom(s, ctors, ctx.annotateCtor, ctx.valueRefs, exported, 0));
    }
    default: {
      return "";
    }
  }
};
var typeExprArity = (te) => {
  const $match = te;
  switch ($match._tag) {
    case "TyArrow": {
      const { to } = $match;
      return 1 + typeExprArity(to);
    }
    default: {
      return 0;
    }
  }
};
var externArgs = (n) => {
  let i = 0;
  let acc = "";
  while (true) {
    if (i >= n) {
      return acc;
    } else {
      {
        const $recur0 = i + 1;
        const $recur1 = acc === "" ? `$a${show8(i)}` : `${acc}, $a${show8(i)}`;
        i = $recur0;
        acc = $recur1;
        continue;
      }
    }
  }
};
var externApplied = (n) => {
  let i = 0;
  let acc = "";
  while (true) {
    if (i >= n) {
      return acc;
    } else {
      {
        const $recur0 = i + 1;
        const $recur1 = `${acc}($a${show8(i)})`;
        i = $recur0;
        acc = $recur1;
        continue;
      }
    }
  }
};
var genExtern = (s) => {
  const $match = s;
  switch ($match._tag) {
    case "SExtern": {
      const { name, typeExpr, module: modName, imported, curried } = $match;
      return _Str_startsWith4("mochi:global:", modName) ? ((target) => ((base) => `const ${name} = ${imported === "" ? base : `${base}[${jsStringLit(imported)}]`};`)(`globalThis[${jsStringLit(target)}]`))(_Str_slice4(13, _Str_length7(modName), modName)) : _Str_startsWith4("mochi:get:", modName) ? ((target) => `const ${name} = ($receiver) => $receiver[${jsStringLit(target)}];`)(_Str_slice4(10, _Str_length7(modName), modName)) : _Str_startsWith4("mochi:set:", modName) ? ((target) => `const ${name} = _curry(2, ($receiver, $value) => ($receiver[${jsStringLit(target)}] = $value));`)(_Str_slice4(10, _Str_length7(modName), modName)) : _Str_startsWith4("mochi:new:", modName) ? ((target) => ((arity) => ((args) => imported !== "" ? ((raw) => ((importLine) => ((ctor) => arity === 0 ? `${importLine}
const ${name} = () => ${ctor};` : `${importLine}
const ${name} = _curry(${show8(arity)}, (${args}) => ${ctor});`)(`new ${raw}(${args})`))(`import { ${imported} as ${raw} } from ${jsStringLit(target)};`))(_Str_concat2("$", name)) : arity === 0 ? `const ${name} = () => new globalThis[${jsStringLit(target)}]();` : `const ${name} = _curry(${show8(arity)}, (${args}) => new globalThis[${jsStringLit(target)}](${args}));`)(externArgs(arity)))(typeExprArity(typeExpr)))(_Str_slice4(10, _Str_length7(modName), modName)) : _Str_startsWith4("mochi:variadic:", modName) ? ((target) => ((base) => ((callee) => `const ${name} = ($a0) => ${callee}(...$a0);`)(imported === "" ? base : `${base}[${jsStringLit(imported)}]`))(`globalThis[${jsStringLit(target)}]`))(_Str_slice4(15, _Str_length7(modName), modName)) : _Str_startsWith4("mochi:get_index:", modName) ? `const ${name} = _curry(2, ($receiver, $key) => $receiver[$key]);` : _Str_startsWith4("mochi:set_index:", modName) ? `const ${name} = _curry(3, ($receiver, $key, $value) => ($receiver[$key] = $value));` : _Str_startsWith4("mochi:send:", modName) ? ((target) => ((arity) => ((args) => ((fn) => arity < 2 ? `const ${name} = ${fn};` : `const ${name} = _curry(${show8(arity)}, ${fn});`)(args === "" ? `($receiver) => $receiver[${jsStringLit(target)}]()` : `($receiver, ${args}) => $receiver[${jsStringLit(target)}](${args})`))(externArgs(arity - 1)))(typeExprArity(typeExpr)))(_Str_slice4(11, _Str_length7(modName), modName)) : imported === "default" ? `import ${name} from ${jsStringLit(modName)};` : ((arity) => arity <= 1 ? ((spec) => `import { ${spec} } from ${jsStringLit(modName)};`)(imported === name ? name : `${imported} as ${name}`) : ((raw) => ((flat) => `import { ${imported} as ${raw} } from ${jsStringLit(modName)};
const ${name} = _curry(${show8(arity)}, ${flat});`)(curried ? `(${externArgs(arity)}) => ${raw}${externApplied(arity)}` : raw))(_Str_concat2("$", name)))(typeExprArity(typeExpr));
    }
    default: {
      return "";
    }
  }
};
var stripAlExt = (s) => _Str_endsWith2(".mochi", s) ? _Str_slice4(0, _Str_length7(s) - 6, s) : s;
var rewriteImportPath = (from, ext) => {
  const bare = stripAlExt(from);
  return _Str_startsWith4("./", bare) || _Str_startsWith4("../", bare) ? `${bare}${ext}` : bare;
};
var genImport = (s, ext) => {
  const $match = s;
  switch ($match._tag) {
    case "SImport": {
      const { names, from } = $match;
      const nameList = _Str_join8(", ", map12((n) => n.name, names));
      const path = rewriteImportPath(from, ext);
      return `import { ${nameList} } from ${jsStringLit(path)};`;
    }
    case "SImportNs": {
      const { alias, from } = $match;
      const path = rewriteImportPath(from, ext);
      return `import * as ${alias.name} from ${jsStringLit(path)};`;
    }
    default: {
      return "";
    }
  }
};
var exportLine = (l) => `export ${l}`;
var jsDocLine = (l) => _Str_length7(l) > 0 ? ` * ${_Str_replace2("*/", "*\\/", l)}` : " *";
var jsDoc = (docOpt) => _Option_match18(docOpt, () => "", (doc) => {
  const lines = map12(jsDocLine, _Str_split8(`
`, doc));
  return `/**
${_Str_join8(`
`, lines)}
 */
`;
});
var rawArityOf = (locals, s) => ((_v) => _v._tag === "SLet" && _v.value._tag === "ELambda" && (({ name, value: { params, body } }) => !_Str_startsWith4("$", name) && !_Set_has7(name, locals))(_v) ? (({ name, value: { params, body } }) => (([cparams, , fills]) => length15(cparams) >= 2 && length15(fills) === 0 ? Some18(length15(cparams)) : None18)(collapseLambda(params, body)))(_v) : None18)(s);
var rawTwinAllowed = (ctx, name, value) => _Option_match18(ctx.annotateRaw, () => true, (h) => _Option_isSome6(h(name, value)));
var withRawTwins = (ctx, locals, stmts, i) => _Option_match18(_Array_get17(i, stmts), () => ctx, (s) => ((_v) => _v[0]._tag === "SLet" && _v[1]._tag === "Some" && (([{ name, value }, { value: n }]) => rawTwinAllowed(ctx, name, value))(_v) ? (([{ name, value }, { value: n }]) => ((next) => withRawTwins(next, locals, stmts, i + 1))({ ...ctx, rawNames: _Map_set7(name, tempName(ctx, `${name}$`), ctx.rawNames), rawArity: _Map_set7(name, n, ctx.rawArity) }))(_v) : withRawTwins(ctx, locals, stmts, i + 1))(_tuple10(s, rawArityOf(locals, s))));
var genStmt = (ctx, s) => {
  const $match = s;
  switch ($match._tag) {
    case "SError": {
      const { span: sp } = $match;
      return `throw new Error("codegen invariant: error node reached codegen at ${show8(sp.start)}");`;
    }
    case "SImport": {
      return genImport(s, ctx.moduleExt);
    }
    case "SImportNs": {
      return genImport(s, ctx.moduleExt);
    }
    case "SType": {
      const { exported } = $match;
      const decls = genType(ctx, s);
      return decls === "" ? "" : exported ? _Str_join8(`
`, map12(exportLine, _Str_split8(`
`, decls))) : decls;
    }
    case "SExtern": {
      const { name, exported, doc } = $match;
      const docComment = ctx.docs ? jsDoc(doc) : "";
      return exported ? `${docComment}${genExtern(s)}
export { ${name} };` : `${docComment}${genExtern(s)}`;
    }
    case "SLet": {
      const { name, value, exported, doc } = $match;
      const doExport = exported && !_Str_startsWith4("$", name);
      const docComment = ctx.docs && !_Str_startsWith4("$", name) ? jsDoc(doc) : "";
      const annot = _Option_unwrapOr11("", hook2(ctx.annotateLet, name, value));
      const head = `${docComment}${doExport ? "export " : ""}const ${name}${annot} = `;
      return ((_v) => _v[0]._tag === "Some" && _v[1]._tag === "ELambda" ? (([{ value: raw }, { params, body, span: sp }]) => (([arrow, arity]) => !exported && !_Set_has7(name, ctx.publicRefs) ? `${docComment}const ${raw} = ${arrow};` : `const ${raw} = ${arrow};
${head}_curry(${show8(arity)}, ${raw});`)(genArrow(ctx, params, body, sp, _Option_unwrapOr11("", hook2(ctx.annotateRaw, name, value)))))(_v) : `${head}${genExpr(ctx, value)};`)(_tuple10(_Map_get9(name, ctx.rawNames), value));
    }
    case "SExpr": {
      const { value } = $match;
      return `${genExpr(ctx, value)};`;
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
var usesMatchLibArm = (ctx, a) => _Option_match18(a.guard, () => false, (g) => usesMatchLib(ctx, g)) || usesMatchLib(ctx, a.body);
var usesMatchLib = (ctx, e) => {
  const $match = e;
  switch ($match._tag) {
    case "ENum": {
      return false;
    }
    case "EUnit": {
      return false;
    }
    case "EBool": {
      return false;
    }
    case "EStr": {
      return false;
    }
    case "ERef": {
      return false;
    }
    case "ECall": {
      const { fn, args } = $match;
      return usesMatchLib(ctx, fn) || someOf4((x) => usesMatchLib(ctx, x), args);
    }
    case "ELambda": {
      const { body } = $match;
      return usesMatchLib(ctx, body);
    }
    case "ELetIn": {
      const { value, body } = $match;
      return usesMatchLib(ctx, value) || usesMatchLib(ctx, body);
    }
    case "ELetBind": {
      const { value, body } = $match;
      return usesMatchLib(ctx, value) || usesMatchLib(ctx, body);
    }
    case "EPipe": {
      const { left, right } = $match;
      return usesMatchLib(ctx, left) || usesMatchLib(ctx, right);
    }
    case "EDo": {
      const { exprs } = $match;
      return someOf4((x) => usesMatchLib(ctx, x), exprs);
    }
    case "ETernary": {
      const { cond, thenE, elseE } = $match;
      return usesMatchLib(ctx, cond) || (usesMatchLib(ctx, thenE) || usesMatchLib(ctx, elseE));
    }
    case "EMatch": {
      const { scrutinee, arms: arms0 } = $match;
      const arms = splitOrArms(ctx.keys, arms0);
      return !isListMatch(arms) && !ternaryTypes(ctx, arms, hook1(ctx.guardBaseType, scrutinee)) || (usesMatchLib(ctx, scrutinee) || someOf4((a) => usesMatchLibArm(ctx, a), arms));
    }
    case "ELoop": {
      const { params, body } = $match;
      return someOf4((p) => usesMatchLib(ctx, p.init), params) || usesMatchLib(ctx, body);
    }
    case "ERecur": {
      const { args } = $match;
      return someOf4((x) => usesMatchLib(ctx, x), args);
    }
    case "ERecord": {
      const { fields, spread } = $match;
      return _Option_match18(spread, () => false, (s) => usesMatchLib(ctx, s)) || someOf4((f) => usesMatchLib(ctx, f.value), fields);
    }
    case "EField": {
      const { target } = $match;
      return usesMatchLib(ctx, target);
    }
    case "ETuple": {
      const { elements } = $match;
      return someOf4((x) => usesMatchLib(ctx, x), elements);
    }
    case "EArr": {
      const { elements } = $match;
      return someOf4((el) => usesMatchLib(ctx, ((_v) => _v._tag === "SEExpr" ? (({ expr: e }) => e)(_v) : _v._tag === "SESpread" ? (({ expr: e }) => e)(_v) : (() => {
        throw new Error("non-exhaustive match");
      })())(el)), elements);
    }
    case "EList": {
      const { elements } = $match;
      return someOf4((el) => usesMatchLib(ctx, ((_v) => _v._tag === "SEExpr" ? (({ expr: e }) => e)(_v) : _v._tag === "SESpread" ? (({ expr: e }) => e)(_v) : (() => {
        throw new Error("non-exhaustive match");
      })())(el)), elements);
    }
    case "ESet": {
      const { elements } = $match;
      return someOf4((el) => usesMatchLib(ctx, ((_v) => _v._tag === "SEExpr" ? (({ expr: e }) => e)(_v) : _v._tag === "SESpread" ? (({ expr: e }) => e)(_v) : (() => {
        throw new Error("non-exhaustive match");
      })())(el)), elements);
    }
    case "EMap": {
      const { entries } = $match;
      return someOf4((en) => usesMatchLib(ctx, en.key) || usesMatchLib(ctx, en.value), entries);
    }
    case "EInterp": {
      const { parts } = $match;
      return someOf4((p) => {
        const $match$ = p;
        switch ($match$._tag) {
          case "IPLit": {
            return false;
          }
          case "IPExpr": {
            const { expr: ex } = $match$;
            return usesMatchLib(ctx, ex);
          }
          default: {
            throw new Error("non-exhaustive match");
          }
        }
      }, parts);
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
var loopInitRefsFrom2 = (ctx, params, i, acc) => _Option_match18(_Array_get17(i, params), () => acc, (p) => loopInitRefsFrom2(ctx, params, i + 1, exprRefs(ctx, p.init, acc)));
var exprRefsListFrom = (ctx, xs, i, acc) => _Option_match18(_Array_get17(i, xs), () => acc, (x) => exprRefsListFrom(ctx, xs, i + 1, exprRefs(ctx, x, acc)));
var exprRefsInterpPartsFrom = (ctx, parts, i, acc) => _Option_match18(_Array_get17(i, parts), () => acc, (p) => exprRefsInterpPartsFrom(ctx, parts, i + 1, ((_v) => _v._tag === "IPLit" ? acc : _v._tag === "IPExpr" ? (({ expr: ex }) => exprRefs(ctx, ex, acc))(_v) : (() => {
  throw new Error("non-exhaustive match");
})())(p)));
var exprRefsArmsFrom = (ctx, arms, i, acc) => _Option_match18(_Array_get17(i, arms), () => acc, (a) => {
  const acc1 = _Option_match18(a.guard, () => acc, (g) => exprRefs(ctx, g, acc));
  return exprRefsArmsFrom(ctx, arms, i + 1, exprRefs(ctx, a.body, acc1));
});
var exprRefsFieldsFrom = (ctx, fields, i, acc) => _Option_match18(_Array_get17(i, fields), () => acc, (f) => exprRefsFieldsFrom(ctx, fields, i + 1, exprRefs(ctx, f.value, acc)));
var exprRefsEntriesFrom = (ctx, entries, i, acc) => _Option_match18(_Array_get17(i, entries), () => acc, (en) => exprRefsEntriesFrom(ctx, entries, i + 1, exprRefs(ctx, en.value, exprRefs(ctx, en.key, acc))));
var isTwinCall = _curry20(4, (ctx, fn, argc, origin) => {
  const $match = fn;
  switch ($match._tag) {
    case "ERef": {
      const { name } = $match;
      return _Option_match18(origin, () => _Option_match18(_Map_get9(name, ctx.rawArity), () => false, (n) => n === argc), () => false);
    }
    default: {
      return false;
    }
  }
});
var exprRefs = (ctx, e, acc) => ((_v) => _v._tag === "ENum" ? acc : _v._tag === "EUnit" ? acc : _v._tag === "EBool" ? acc : _v._tag === "EStr" ? acc : _v._tag === "ERef" ? (({ name }) => _Set_add7(name, acc))(_v) : _v._tag === "ECall" && (({ fn, args, origin }) => isShortCircuit(fn, args, origin))(_v) ? (({ fn, args, origin }) => exprRefsListFrom(ctx, args, 0, acc))(_v) : _v._tag === "ECall" && (({ fn, args, origin }) => folds(ctx, fn, args, origin))(_v) ? (({ fn, args, origin }) => exprRefsListFrom(ctx, args, 0, acc))(_v) : _v._tag === "ECall" && _v.fn._tag === "ERef" && _v.origin._tag === "Some" && _v.origin.value === "op" && (({ fn: { name }, args }) => _Map_has7(name, ctx.opAliases))(_v) ? (({ fn: { name }, args }) => exprRefsListFrom(ctx, args, 0, _Set_add7(`${opMarker}${name}`, acc)))(_v) : _v._tag === "ECall" ? (({ fn, args, origin }) => isTwinCall(ctx, fn, length15(args), origin) ? exprRefsListFrom(ctx, args, 0, acc) : exprRefsListFrom(ctx, args, 0, exprRefs(ctx, fn, acc)))(_v) : _v._tag === "ELambda" ? (({ params, body }) => (([cparams, cbody, fills]) => {
  const acc2 = length15(cparams) >= 2 ? _Set_add7("_curry", acc) : acc;
  const acc3 = reduce6(_curry20(2, (a, g) => reduce6(_curry20(2, (b, lab) => ((_v) => _v._tag === "LPSpanned" && _v.param._tag === "LPLabeled" && _v.param.defaultValue._tag === "Some" ? (({ param: { defaultValue: { value: d } } }) => exprRefs(ctx, d, b))(_v) : _v._tag === "LPLabeled" && _v.defaultValue._tag === "Some" ? (({ defaultValue: { value: d } }) => exprRefs(ctx, d, b))(_v) : b)(lab)), a, g.labs)), acc2, fills);
  return exprRefs(ctx, cbody, acc3);
})(collapseLambda(params, body)))(_v) : _v._tag === "ELetIn" ? (({ value, body }) => exprRefs(ctx, body, exprRefs(ctx, value, acc)))(_v) : _v._tag === "ELetBind" ? (({ monad, value, body }) => exprRefs(ctx, body, exprRefs(ctx, value, _Set_add7(bindRuntime(monad), acc))))(_v) : _v._tag === "EPipe" ? (({ left, right, fast }) => ((acc1) => ((_v) => _v._tag === "ECall" && (({ fn: rfn, args: rargs, origin }) => !hasPipeHole2(right) && (fast || ctx.flattenPipe) && isTwinCall(ctx, rfn, length15(rargs) + 1, origin))(_v) ? (({ fn: rfn, args: rargs, origin }) => exprRefsListFrom(ctx, rargs, 0, acc1))(_v) : exprRefs(ctx, right, acc1))(right))(exprRefs(ctx, left, acc)))(_v) : _v._tag === "EDo" ? (({ exprs }) => exprRefsListFrom(ctx, exprs, 0, acc))(_v) : _v._tag === "ETernary" ? (({ cond, thenE, elseE }) => exprRefs(ctx, elseE, exprRefs(ctx, thenE, exprRefs(ctx, cond, acc))))(_v) : _v._tag === "EMatch" ? (({ scrutinee, arms }) => ((acc1) => ((acc2) => exprRefsArmsFrom(ctx, arms, 0, _Option_match18(builtinMatchPlan(ctx, scrutinee, arms), () => acc2, (plan) => _Set_add7(plan.helper, acc2))))(someOf4((a) => ((_v) => _v._tag === "PList" && _v.rest._tag === "Some" && _v.rest.value._tag === "PBind" ? true : false)(a.pattern), arms) ? _Set_add7("_list", acc1) : acc1))(((_v) => _v._tag === "EField" && _v.optional === true && (({ target }) => fusesOptionalMatch(ctx, arms))(_v) ? (({ target }) => exprRefs(ctx, target, acc))(_v) : exprRefs(ctx, scrutinee, acc))(scrutinee)))(_v) : _v._tag === "ERecord" ? (({ fields, spread }) => exprRefsFieldsFrom(ctx, fields, 0, _Option_match18(spread, () => acc, (s) => exprRefs(ctx, s, acc))))(_v) : _v._tag === "EField" ? (({ target, name, optional }) => _Option_match18(emptyNsEmit(target, name, None18), () => _Option_match18(nsRuntimeId(ctx, target, name), () => exprRefs(ctx, target, optional ? _Set_add7("_opt", acc) : acc), (rt) => _Set_add7(rt, acc)), () => ((_v) => _v._tag === "ERef" && _v.name === "List" ? _Set_add7("_list", acc) : acc)(target)))(_v) : _v._tag === "ELoop" ? (({ params, body }) => ((acc1) => ((acc2) => exprRefs(ctx, body, acc2))(loopInitRefsFrom2(ctx, params, 0, acc1)))(loopNeedsStep(ctx, body, params) ? _Set_add7("_recur", _Set_add7("_done", acc)) : acc))(_v) : _v._tag === "ERecur" ? (({ args }) => exprRefsListFrom(ctx, args, 0, acc))(_v) : _v._tag === "ETuple" ? (({ elements }) => exprRefsListFrom(ctx, elements, 0, acc))(_v) : _v._tag === "EArr" ? (({ elements }) => exprRefsListFrom(ctx, map12((el) => {
  const $match = el;
  switch ($match._tag) {
    case "SEExpr": {
      const { expr: e } = $match;
      return e;
    }
    case "SESpread": {
      const { expr: e } = $match;
      return e;
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
}, elements), 0, acc))(_v) : _v._tag === "EList" ? (({ elements }) => exprRefsListFrom(ctx, map12((el) => {
  const $match = el;
  switch ($match._tag) {
    case "SEExpr": {
      const { expr: e } = $match;
      return e;
    }
    case "SESpread": {
      const { expr: e } = $match;
      return e;
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
}, elements), 0, _Set_add7("_list", acc)))(_v) : _v._tag === "ESet" ? (({ elements }) => exprRefsListFrom(ctx, map12((el) => {
  const $match = el;
  switch ($match._tag) {
    case "SEExpr": {
      const { expr: e } = $match;
      return e;
    }
    case "SESpread": {
      const { expr: e } = $match;
      return e;
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
}, elements), 0, acc))(_v) : _v._tag === "EMap" ? (({ entries }) => exprRefsEntriesFrom(ctx, entries, 0, acc))(_v) : _v._tag === "EInterp" ? (({ parts }) => exprRefsInterpPartsFrom(ctx, parts, 0, acc))(_v) : (() => {
  throw new Error("non-exhaustive match");
})())(e);
var boundNamesFrom = (valueRefs, stmts, i, acc) => _Option_match18(_Array_get17(i, stmts), () => acc, (s) => boundNamesFrom(valueRefs, stmts, i + 1, ((_v) => _v._tag === "SLet" ? (({ name }) => _Set_add7(name, acc))(_v) : _v._tag === "SExtern" ? (({ name }) => _Set_add7(name, acc))(_v) : _v._tag === "SType" ? (({ ctors, exported }) => _Set_union(acc, _Set_fromArray8(map12((c) => c.name, filter7((c) => exported || _Set_has7(c.name, valueRefs), ctors)))))(_v) : _v._tag === "SImport" ? (({ names }) => _Set_union(acc, _Set_fromArray8(map12((n) => n.name, names))))(_v) : _v._tag === "SImportNs" ? (({ alias }) => _Set_add7(alias.name, acc))(_v) : _v._tag === "SError" ? acc : _v._tag === "SExpr" ? acc : (() => {
  throw new Error("non-exhaustive match");
})())(s)));
var boundNames = (valueRefs, stmts) => boundNamesFrom(valueRefs, stmts, 0, _Set_fromArray8([]));
var collectValueRefs = (ctx, stmts, i, acc) => _Option_match18(_Array_get17(i, stmts), () => acc, (s) => collectValueRefs(ctx, stmts, i + 1, ((_v) => _v._tag === "SLet" ? (({ value }) => exprRefs(ctx, value, acc))(_v) : _v._tag === "SExpr" ? (({ value }) => exprRefs(ctx, value, acc))(_v) : acc)(s)));
var refsForStmt = (ctx, s) => ((_v) => _v._tag === "SLet" && _v.value._tag === "ELambda" && (({ name, value: { params, body } }) => eq13(_Map_get9(name, ctx.rawNames), Some18(name)))(_v) ? (({ name, value: { params, body } }) => (([, cbody, ,]) => exprRefs(ctx, cbody, _Set_fromArray8([])))(collapseLambda(params, body)))(_v) : _v._tag === "SLet" ? (({ value }) => exprRefs(ctx, value, _Set_fromArray8([])))(_v) : _v._tag === "SExpr" ? (({ value }) => exprRefs(ctx, value, _Set_fromArray8([])))(_v) : _v._tag === "SType" ? (({ ctors, exported }) => someOf4((c) => length15(c.fields) >= 2 && (exported || _Set_has7(c.name, ctx.valueRefs)), ctors) ? _Set_add7("_curry", _Set_fromArray8([])) : _Set_fromArray8([]))(_v) : _v._tag === "SExtern" ? (({ typeExpr }) => typeExprArity(typeExpr) >= 2 ? _Set_add7("_curry", _Set_fromArray8([])) : _Set_fromArray8([]))(_v) : _Set_fromArray8([]))(s);
var collectRefsFrom = (ctx, stmts, i, acc) => _Option_match18(_Array_get17(i, stmts), () => acc, (s) => collectRefsFrom(ctx, stmts, i + 1, _Set_union(acc, refsForStmt(ctx, s))));
var addDepsFrom = _curry20(4, (deps, j, refs, queue) => _Option_match18(_Array_get17(j, deps), () => _tuple10(refs, queue), (d) => _Set_has7(d, refs) ? addDepsFrom(deps, j + 1, refs, queue) : addDepsFrom(deps, j + 1, _Set_add7(d, refs), _Array_append15(d, queue))));
var closeRefsFrom = _curry20(4, (queue, i, refs, runtimeDeps) => _Option_match18(_Array_get17(i, queue), () => refs, (r) => {
  const deps = _Option_unwrapOr11([], _Map_get9(r, runtimeDeps));
  return (([refs2, queue2]) => closeRefsFrom(queue2, i + 1, refs2, runtimeDeps))(addDepsFrom(deps, 0, refs, queue));
}));
var runtimeRefNames = _curry20(4, (ctx, stmts, jsDefs, runtimeDeps) => {
  const refs0 = collectRefsFrom(ctx, stmts, 0, _Set_fromArray8([]));
  const refs = closeRefsFrom(_Set_toArray3(refs0), 0, refs0, runtimeDeps);
  const bound = boundNames(ctx.valueRefs, stmts);
  return filter7((n) => _Set_has7(n, refs) && !_Set_has7(n, bound), _Map_keys7(jsDefs));
});
var preludePreamble = (ctx, stmts, jsDefs, runtimeDeps) => {
  const names = runtimeRefNames(ctx, stmts, jsDefs, runtimeDeps);
  const defs = map12((n) => _Map_getOr7("", n, jsDefs), names);
  return length15(defs) === 0 ? "" : `${_Str_join8(`
`, defs)}

`;
};
var opUses = (ctx, stmts) => _Array_sort(map12((n) => _Str_slice4(_Str_length7(opMarker), _Str_length7(n), n), filter7(_Str_startsWith4(opMarker), _Set_toArray3(collectRefsFrom(ctx, stmts, 0, _Set_fromArray8([]))))));
var opAliasDef = (ctx, useRuntime, jsDefs, runtimeDeps, base) => {
  const alias = _Map_getOr7(base, base, ctx.opAliases);
  return useRuntime ? ((refs) => ((defs) => `const ${alias} = (() => {
${_Str_join8(`
`, defs)}
return ${base};
})();`)(map12((n) => _Map_getOr7("", n, jsDefs), filter7((n) => _Set_has7(n, refs), _Map_keys7(jsDefs)))))(closeRefsFrom([base], 0, _Set_fromArray8([base]), runtimeDeps)) : `const ${alias} = ${base};`;
};
var withOpAliases = _curry20(4, (ctx, stmts, jsDefs, caller) => {
  const refs = collectValueRefs({ ...ctx, opAliases: noOpAliases }, stmts, 0, _Set_fromArray8([]));
  return { ...ctx, opAliases: opAliasMap(ctx.userNames, _Set_union(ctx.userNames, refs), boundNames(_Set_fromArray8([]), stmts), jsDefs, caller) };
});
var opAliasPreamble = (ctx, stmts, useRuntime, jsDefs, runtimeDeps) => {
  const defs = ctx.preserveInfix ? [] : map12((b) => opAliasDef(ctx, useRuntime, jsDefs, runtimeDeps, b), opUses(ctx, stmts));
  return length15(defs) === 0 ? "" : `${_Str_join8(`
`, defs)}

`;
};
var genStmtAllFrom = (ctx, stmts, i) => _Option_match18(_Array_get17(i, stmts), () => [], (s) => _Array_prepend8(genStmt(ctx, s), genStmtAllFrom(ctx, stmts, i + 1)));
var codegenWith = _curry20(7, (stmts, imported, useRuntime, ns, jsDefs, runtimeDeps, opts) => {
  const keys0 = ctorKeysFromStmts(stmts, imported);
  const keys = seedBuiltinCtorKeys(stmts, keys0);
  const userNames0 = _Set_union(boundNames(_Set_fromArray8([]), stmts), localBinderNames(stmts));
  const ctx0 = withOpAliases({ keys, customCtorKeys: keys0, ns, annotateLet: opts.annotateLet, annotateRaw: opts.annotateRaw, annotateCtor: opts.annotateCtor, annotateParams: opts.annotateParams, annotateEmpty: opts.annotateEmpty, annotateLetin: opts.annotateLetin, annotateCall: opts.annotateCall, guardBaseType: opts.guardBaseType, flattenPipe: opts.flattenPipe, tupleHelper: opts.tupleHelper, preserveInfix: opts.preserveInfix, preserveJsx: opts.preserveJsx, primOperand: opts.primOperand, moduleExt: opts.moduleExt, rawNames: new Map, rawArity: new Map, valueRefs: _Set_fromArray8([]), publicRefs: _Set_fromArray8([]), userNames: userNames0, localBinders: localBinderNames(stmts), opAliases: noOpAliases, docs: opts.docs }, stmts, jsDefs, !useRuntime && !opts.preserveInfix);
  const valueRefs = collectValueRefs(ctx0, stmts, 0, _Set_fromArray8([]));
  const userNames = _Set_union(boundNames(valueRefs, stmts), localBinderNames(stmts));
  const ctx1 = withRawTwins({ ...ctx0, valueRefs, userNames }, localBinderNames(stmts), stmts, 0);
  const publicRefs = collectValueRefs(ctx1, stmts, 0, _Set_fromArray8([]));
  const exportedNames = reduce6(_curry20(2, (acc, s) => ((_v) => _v._tag === "SLet" && _v.exported === true ? (({ name }) => _Set_add7(name, acc))(_v) : acc)(s)), _Set_fromArray8([]), stmts);
  const ctx = { ...ctx1, publicRefs, rawNames: reduce6(_curry20(2, (m, n) => _Set_has7(n, exportedNames) || _Set_has7(n, publicRefs) ? m : _Map_set7(n, n, m)), ctx1.rawNames, _Map_keys7(ctx1.rawNames)) };
  const needsMatch = someOf4((s) => {
    const $match = s;
    switch ($match._tag) {
      case "SLet": {
        const { value } = $match;
        return usesMatchLib(ctx, value);
      }
      case "SExpr": {
        const { value } = $match;
        return usesMatchLib(ctx, value);
      }
      default: {
        return false;
      }
    }
  }, stmts);
  const header = needsMatch ? `import { match } from "@onrails/pattern";

` : "";
  const preamble = concat(useRuntime ? preludePreamble(ctx, stmts, jsDefs, runtimeDeps) : "", opAliasPreamble(ctx, stmts, useRuntime, jsDefs, runtimeDeps));
  const body = _Str_join8(`
`, genStmtAllFrom(ctx, stmts, 0));
  return `${header}${preamble}${body}
`;
});
var opDepCtx = _curry20(4, (stmts, imported, ns, jsDefs) => {
  const keys0 = ctorKeysFromStmts(stmts, imported);
  const keys = seedBuiltinCtorKeys(stmts, keys0);
  const userNames0 = _Set_union(boundNames(_Set_fromArray8([]), stmts), localBinderNames(stmts));
  const ctx0 = withOpAliases({ keys, customCtorKeys: keys0, ns, annotateLet: None18, annotateRaw: None18, annotateCtor: None18, annotateParams: None18, annotateEmpty: None18, annotateLetin: None18, annotateCall: None18, guardBaseType: None18, flattenPipe: false, tupleHelper: false, preserveInfix: false, preserveJsx: false, primOperand: None18, moduleExt: ".js", rawNames: new Map, rawArity: new Map, valueRefs: _Set_fromArray8([]), publicRefs: _Set_fromArray8([]), userNames: userNames0, localBinders: localBinderNames(stmts), opAliases: noOpAliases, docs: false }, stmts, jsDefs, false);
  const valueRefs = collectValueRefs(ctx0, stmts, 0, _Set_fromArray8([]));
  return { ...ctx0, valueRefs };
});
var runtimeDepNames = _curry20(5, (stmts, imported, ns, jsDefs, runtimeDeps) => {
  const ctx = opDepCtx(stmts, imported, ns, jsDefs);
  return _Array_concat9(runtimeRefNames(ctx, stmts, jsDefs, runtimeDeps), map12((b) => `${b} as ${_Map_getOr7(b, b, ctx.opAliases)}`, opUses(ctx, stmts)));
});
var callerOpCollisions = _curry20(3, (stmts, ns, jsDefs) => {
  const used = _Set_fromArray8(opUses(opDepCtx(stmts, new Map, ns, jsDefs), stmts));
  return _Array_flatMap6((s) => map12((n) => ({ message: `\`${n}\` hides the prelude helper an operator calls: with \`runtime: false\` the module cannot reach the caller's \`${n}\`. Rename the binding, or compile with the runtime`, start: stmtSpan(s).start, end: stmtSpan(s).end }), filter7((n) => _Set_has7(n, used), _Set_toArray3(boundNames(_Set_fromArray8([]), [s])))), stmts);
});
var codegen$ = (stmts, imported, useRuntime, ns, jsDefs, runtimeDeps) => codegenWith(stmts, imported, useRuntime, ns, jsDefs, runtimeDeps, jsGenOpts);
var codegen = _curry20(6, codegen$);

import { None as None20, Some as Some20, _Array_append as _Array_append17, _Array_concat as _Array_concat11, _Array_contains as _Array_contains4, _Array_dedupeBy, _Array_drop as _Array_drop3, _Array_get as _Array_get19, _Array_prepend as _Array_prepend10, _Array_reverse, _Array_sort as _Array_sort3, _Array_sortBy, _Array_take as _Array_take4, _Map_delete as _Map_delete4, _Map_get as _Map_get11, _Map_keys as _Map_keys9, _Map_set as _Map_set9, _Map_size as _Map_size2, _Map_values as _Map_values3, _Option_exists as _Option_exists5, _Option_flatMap as _Option_flatMap3, _Option_isSome as _Option_isSome7, _Option_map as _Option_map3, _Option_match as _Option_match20, _Option_unwrapOr as _Option_unwrapOr13, _Set_add as _Set_add9, _Set_fromArray as _Set_fromArray10, _Set_has as _Set_has9, _Set_toArray as _Set_toArray4, _Set_union as _Set_union2, _Str_contains as _Str_contains4, _Str_fromCode as _Str_fromCode5, _Str_join as _Str_join10, _Str_split as _Str_split9, _Str_startsWith as _Str_startsWith6, _curry as _curry22, _tuple as _tuple12, concat as concat2, filter as filter9, length as length17, map as map14, reduce as reduce7, show as show10 } from "@mochi/compiler/runtime";

import { None as None19, Some as Some19, _Array_append as _Array_append16, _Array_concat as _Array_concat10, _Array_get as _Array_get18, _Array_prepend as _Array_prepend9, _Array_sort as _Array_sort2, _Map_delete as _Map_delete3, _Map_get as _Map_get10, _Map_has as _Map_has8, _Map_keys as _Map_keys8, _Map_set as _Map_set8, _Map_size, _Option_flatMap as _Option_flatMap2, _Option_map as _Option_map2, _Option_match as _Option_match19, _Option_unwrapOr as _Option_unwrapOr12, _Set_add as _Set_add8, _Set_fromArray as _Set_fromArray9, _Set_has as _Set_has8, _Str_codeAt as _Str_codeAt7, _Str_fromCode as _Str_fromCode4, _Str_get as _Str_get5, _Str_join as _Str_join9, _Str_length as _Str_length8, _Str_slice as _Str_slice5, _Str_startsWith as _Str_startsWith5, _Str_trim as _Str_trim2, _curry as _curry21, _tuple as _tuple11, eq as eq14, filter as filter8, length as length16, map as map13, show as show9 } from "@mochi/compiler/runtime";
var tsEnv$ = (vars, recs) => ({ vars, recs });
var tsEnv = _curry21(2, tsEnv$);
var noVars = new Map;
var noRecs = new Map;
var plainEnv = (vars) => tsEnv$(vars, noRecs);
var recsEnv = (recs) => tsEnv$(noVars, recs);
var letters = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
var letterAt = (i) => _Option_unwrapOr12(`T${show9(i)}`, _Str_get5(i, letters));
var genericNames = (sc) => genericNamesFrom(_Array_concat10(sc.vars, sc.rvars), 0, new Map);
var genericNamesFrom = _curry21(3, (ids, i, names) => _Option_match19(_Array_get18(i, ids), () => names, (id) => genericNamesFrom(ids, i + 1, _Map_set8(id, letterAt(i), names))));
var primitiveTs = (name) => ((_v) => _v === "number" ? "number" : _v === "int" ? "number" : _v === "float" ? "number" : _v === "string" ? "string" : _v === "bool" ? "boolean" : _v === "unit" ? "undefined" : name)(name);
var namesOf = (ts, env) => _Str_join9(", ", map13((t) => tsOfRaw(t, env), ts));
var qualifiedCon = (name, env) => ((_v) => _v._tag === "Some" && (({ value: qual }) => qual !== "")(_v) ? (({ value: qual }) => qual)(_v) : primitiveTs(name))(_Map_get10(name, env.recs));
var nominal = (name, args, env) => {
  const shown = qualifiedCon(name, env);
  return length16(args) === 0 ? shown : `${shown}<${namesOf(args, env)}>`;
};
var tsRowFields = (row, env) => {
  const $match = row;
  switch ($match._tag) {
    case "RowEmpty": {
      return _tuple11([], None19);
    }
    case "RowVar": {
      const { id } = $match;
      return _tuple11([], Some19(id));
    }
    case "RowExtend": {
      const { label, fieldType, optional, rest } = $match;
      return (([fields, tail]) => _tuple11(_Array_prepend9(`${label}${optional ? "?" : ""}: ${tsOfRaw(fieldType, env)}`, fields), tail))(tsRowFields(rest, env));
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
var shapeFieldsFrom = (row, vars) => {
  const $match = row;
  switch ($match._tag) {
    case "RowEmpty": {
      return Some19([]);
    }
    case "RowVar": {
      return None19;
    }
    case "RowExtend": {
      const { label, fieldType, optional, rest } = $match;
      return _Option_map2((fs) => _Array_prepend9(`${label}${optional ? "?" : ""}: ${shapeType(fieldType, vars)}`, fs), shapeFieldsFrom(rest, vars));
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
var shapeJoined = (ts, vars) => _Str_join9(", ", map13((t) => shapeType(t, vars), ts));
var shapeType = (t, vars) => ((_v) => _v._tag === "TyRecord" ? (({ row }) => _Option_match19(shapeFieldsFrom(row, vars), () => tsOf$(t, plainEnv(vars)), (fs) => length16(fs) === 0 ? "{}" : `{ ${_Str_join9("; ", _Array_sort2(fs))} }`))(_v) : _v._tag === "TyCon" && _v.name === "Array" && _v.args.length === 1 ? (({ args: [elem] }) => ((inner) => ((_v) => _v._tag === "TyCon" && _v.name === "Task" && _v.args.length === 2 ? `(${inner})[]` : _v._tag === "TyFn" ? `(${inner})[]` : _v._tag === "TyOneOf" ? `(${inner})[]` : `${inner}[]`)(widenLits(elem)))(shapeType(elem, vars)))(_v) : _v._tag === "TyCon" && _v.name === "List" && _v.args.length === 1 ? (({ args: [elem] }) => `Iterable<${shapeType(elem, vars)}>`)(_v) : _v._tag === "TyCon" && _v.name === "Dict" && _v.args.length === 1 ? (({ args: [elem] }) => `Record<string, ${shapeType(elem, vars)}>`)(_v) : _v._tag === "TyCon" && _v.name === "Task" && _v.args.length === 2 ? (({ args: [value, error] }) => `() => Promise<Result<${shapeType(value, vars)}, ${shapeType(error, vars)}>>`)(_v) : _v._tag === "TyCon" && _v.name === "tuple" ? (({ args: elems }) => `[${shapeJoined(elems, vars)}]`)(_v) : _v._tag === "TyCon" ? (({ name, args }) => length16(args) === 0 ? primitiveTs(name) : `${name}<${shapeJoined(args, vars)}>`)(_v) : _v._tag === "TyOneOf" ? (({ members }) => _Str_join9(" | ", map13((m) => ((_v) => _v._tag === "TySingleton" && _v.base === "string" ? (({ value }) => `"${value}"`)(_v) : _v._tag === "TySingleton" ? (({ value }) => value)(_v) : shapeType(m, vars))(m), members)))(_v) : tsOf$(t, plainEnv(vars)))(widenLits(t));
var rowShapeKey$ = (row, vars) => _Option_map2((fs) => _Str_join9("; ", _Array_sort2(fs)), shapeFieldsFrom(row, vars));
var rowShapeKey = _curry21(2, rowShapeKey$);
var aliasNameFor = (row, env) => _Map_size(env.recs) === 0 ? None19 : _Option_flatMap2((k) => ((_v) => _v._tag === "Some" && _v.value === "" ? None19 : _v._tag === "Some" ? (({ value: name }) => Some19(name))(_v) : _v._tag === "None" ? None19 : (() => {
  throw new Error("non-exhaustive match");
})())(_Map_get10(k, env.recs)), rowShapeKey$(row, env.vars));
var rowAliasName$ = (row, recs) => aliasNameFor(row, recsEnv(recs));
var rowAliasName = _curry21(2, rowAliasName$);
var tsRow = (row, env) => _Option_match19(aliasNameFor(row, env), () => (([fields, tail]) => {
  const body = length16(fields) === 0 ? "{}" : `{ ${_Str_join9("; ", fields)} }`;
  return _Option_match19(tail, () => body, (id) => _Option_match19(_Map_get10(id, env.vars), () => body, (name) => length16(fields) === 0 ? name : `(${body} & ${name})`));
})(tsRowFields(row, env)), (alias) => alias);
var tsReturn = (t, env) => isUnit(t) ? "void" : tsOfRaw(t, env);
var tsArrow = (fromT, toT, env) => isUnit(fromT) ? `() => ${tsReturn(toT, env)}` : tsArrowParams(fromT, toT, env, 0, []);
var tsArrowParams = (fromT, toT, env, i, params) => {
  const params1 = _Array_append16(`${_Str_fromCode4(97 + i)}: ${tsOfRaw(fromT, env)}`, params);
  return ((_v) => _v._tag === "TyFn" && (({ from: nextFrom, to: nextTo }) => !isUnit(nextFrom))(_v) ? (({ from: nextFrom, to: nextTo }) => tsArrowParams(nextFrom, nextTo, env, i + 1, params1))(_v) : `(${_Str_join9(", ", params1)}) => ${tsReturn(toT, env)}`)(toT);
};
var tsOf$ = (t, env) => tsOfRaw(widenLits(t), env);
var tsOf = _curry21(2, tsOf$);
var tsOfRaw = (t, env) => ((_v) => _v._tag === "TyVar" ? (({ id }) => _Option_unwrapOr12("unknown", _Map_get10(id, env.vars)))(_v) : _v._tag === "TyCon" && _v.name === "Array" && _v.args.length === 1 ? (({ args: [elem] }) => ((inner) => ((_v) => _v._tag === "TyCon" && _v.name === "Task" && _v.args.length === 2 ? `(${inner})[]` : _v._tag === "TyFn" ? `(${inner})[]` : _v._tag === "TyOneOf" ? `(${inner})[]` : `${inner}[]`)(elem))(tsOfRaw(elem, env)))(_v) : _v._tag === "TyCon" && _v.name === "List" && _v.args.length === 1 ? (({ args: [elem] }) => `Iterable<${tsOfRaw(elem, env)}>`)(_v) : _v._tag === "TyCon" && _v.name === "Dict" && _v.args.length === 1 ? (({ args: [elem] }) => `Record<string, ${tsOfRaw(elem, env)}>`)(_v) : _v._tag === "TyCon" && _v.name === "Task" && _v.args.length === 2 ? (({ args: [value, error] }) => `() => Promise<Result<${tsOfRaw(value, env)}, ${tsOfRaw(error, env)}>>`)(_v) : _v._tag === "TyCon" && _v.name === "tuple" ? (({ args: elems }) => `[${namesOf(elems, env)}]`)(_v) : _v._tag === "TyCon" ? (({ name, args }) => nominal(name, args, env))(_v) : _v._tag === "TyFn" ? (({ from: fromT, to: toT }) => tsArrow(fromT, toT, env))(_v) : _v._tag === "TyRecord" ? (({ row }) => tsRow(row, env))(_v) : _v._tag === "TySingleton" && _v.base === "string" ? (({ value }) => `"${value}"`)(_v) : _v._tag === "TySingleton" ? (({ value }) => value)(_v) : _v._tag === "TyOneOf" ? (({ members }) => _Str_join9(" | ", map13((m) => tsOfRaw(m, env), members)))(_v) : (() => {
  throw new Error("non-exhaustive match");
})())(t);
var isDigitChar = (ch) => _Option_match19(_Str_codeAt7(0, ch), () => false, (n) => n >= 48 && n <= 57);
var isUpperChar = (ch) => _Option_match19(_Str_codeAt7(0, ch), () => false, (n) => n >= 65 && n <= 90);
var allDigitsFrom = (s, i) => i >= _Str_length8(s) ? i > 1 : isDigitChar(_Str_slice5(i, i + 1, s)) && allDigitsFrom(s, i + 1);
var isTypeLetter = (s) => _Str_length8(s) === 1 ? isUpperChar(s) : _Str_length8(s) > 1 && _Str_slice5(0, 1, s) === "T" && allDigitsFrom(s, 1);
var depthStep = (s, i, depth) => {
  const ch = _Str_slice5(i, i + 1, s);
  return ch === "<" || ch === "{" || ch === "(" || ch === "[" ? depth + 1 : ch === "}" || ch === ")" || ch === "]" ? depth - 1 : ch === ">" && (i === 0 || _Str_slice5(i - 1, i, s) !== "=") ? depth - 1 : depth;
};
var hasSuffix = (suf, s) => {
  const n = _Str_length8(suf);
  const m = _Str_length8(s);
  return m >= n && _Str_slice5(m - n, m, s) === suf;
};
var splitTop = (sep, s) => splitTopAt(sep, s, 0, 0, 0, []);
var splitTopAt = (sep, s, i, depth, start, acc) => i >= _Str_length8(s) ? _Array_append16(_Str_slice5(start, _Str_length8(s), s), acc) : ((n) => depth === 0 && i + n <= _Str_length8(s) && _Str_slice5(i, i + n, s) === sep ? splitTopAt(sep, s, i + n, 0, i + n, _Array_append16(_Str_slice5(start, i, s), acc)) : splitTopAt(sep, s, i + 1, depthStep(s, i, depth), start, acc))(_Str_length8(sep));
var findTop = (ch, s, i, depth) => i >= _Str_length8(s) ? None19 : depth === 0 && _Str_slice5(i, i + 1, s) === ch ? Some19(i) : findTop(ch, s, i + 1, depthStep(s, i, depth));
var bindLetter = _curry21(3, (letter, concrete, subst) => _Option_match19(_Map_get10(letter, subst), () => Some19(_Map_set8(letter, concrete, subst)), (prev) => eq14(prev, concrete) ? Some19(subst) : None19));
var agreeList = (useTs, aliasTs, subst, i) => length16(useTs) !== length16(aliasTs) ? None19 : i >= length16(useTs) ? Some19(subst) : _Option_match19(_Array_get18(i, useTs), () => None19, (u) => _Option_match19(_Array_get18(i, aliasTs), () => None19, (a) => _Option_match19(typesAgree(u, a, subst), () => None19, (subst1) => agreeList(useTs, aliasTs, subst1, i + 1))));
var peelApp = (s) => _Option_match19(findTop("<", s, 0, 0), () => None19, (i) => hasSuffix(">", s) && i > 0 ? Some19({ name: _Str_slice5(0, i, s), args: _Str_slice5(i + 1, _Str_length8(s) - 1, s) }) : None19);
var wrapped = (open, close, s) => _Str_startsWith5(open, s) && hasSuffix(close, s) && _Str_length8(s) >= 2;
var innerOf = (s) => _Str_slice5(1, _Str_length8(s) - 1, s);
var stripParens = (s) => wrapped("(", ")", s) ? _Str_slice5(1, _Str_length8(s) - 1, s) : s;
var agreeArray = (useT, aliasT, subst) => hasSuffix("[]", useT) && hasSuffix("[]", aliasT) ? typesAgree(stripParens(_Str_slice5(0, _Str_length8(useT) - 2, useT)), stripParens(_Str_slice5(0, _Str_length8(aliasT) - 2, aliasT)), subst) : None19;
var agreeApp = (useT, aliasT, subst) => _Option_match19(peelApp(useT), () => None19, (u) => _Option_match19(peelApp(aliasT), () => None19, (a) => u.name === a.name ? agreeList(splitTop(", ", u.args), splitTop(", ", a.args), subst, 0) : None19));
var splitLabel = (s) => _Option_match19(findTop(":", s, 0, 0), () => None19, (i) => Some19({ label: _Str_slice5(0, i, s), ty: _Str_slice5(i + 1, _Str_length8(s), s) }));
var fieldAgree = (useF, aliasF, subst) => _Option_match19(splitLabel(useF), () => None19, (u) => _Option_match19(splitLabel(aliasF), () => None19, (a) => _Str_trim2(u.label) === _Str_trim2(a.label) ? typesAgree(_Str_trim2(u.ty), _Str_trim2(a.ty), subst) : None19));
var fieldsAgree = (useFs, aliasFs, subst) => agreeFields(useFs, aliasFs, subst, 0);
var agreeFields = (useFs, aliasFs, subst, i) => length16(useFs) !== length16(aliasFs) ? None19 : i >= length16(useFs) ? Some19(subst) : _Option_match19(_Array_get18(i, useFs), () => None19, (u) => _Option_match19(_Array_get18(i, aliasFs), () => None19, (a) => _Option_match19(fieldAgree(u, a, subst), () => None19, (subst1) => agreeFields(useFs, aliasFs, subst1, i + 1))));
var agreeBrace = (useT, aliasT, subst) => wrapped("{", "}", useT) && wrapped("{", "}", aliasT) ? fieldsAgree(splitTop("; ", innerOf(useT)), splitTop("; ", innerOf(aliasT)), subst) : None19;
var agreeTuple = (useT, aliasT, subst) => wrapped("[", "]", useT) && wrapped("[", "]", aliasT) ? agreeList(splitTop(", ", innerOf(useT)), splitTop(", ", innerOf(aliasT)), subst, 0) : None19;
var agreeUnion = (useT, aliasT, subst) => {
  const us = splitTop(" | ", useT);
  const als = splitTop(" | ", aliasT);
  return length16(us) > 1 && length16(us) === length16(als) ? agreeList(us, als, subst, 0) : None19;
};
var firstSome2 = _curry21(2, (a, b) => _Option_match19(a, () => b, () => a));
var typesAgree = (useT, aliasT, subst) => useT === aliasT ? Some19(subst) : isTypeLetter(useT) ? bindLetter(useT, aliasT, subst) : firstSome2(agreeArray(useT, aliasT, subst), firstSome2(agreeApp(useT, aliasT, subst), firstSome2(agreeBrace(useT, aliasT, subst), firstSome2(agreeTuple(useT, aliasT, subst), agreeUnion(useT, aliasT, subst)))));
var uniqueSubst = (useKey, keys, i, found) => _Option_match19(_Array_get18(i, keys), () => found, (k) => _Option_match19(fieldsAgree(splitTop("; ", useKey), splitTop("; ", k), new Map), () => uniqueSubst(useKey, keys, i + 1, found), (subst) => _Option_match19(found, () => uniqueSubst(useKey, keys, i + 1, Some19(subst)), () => uniqueSubst(useKey, keys, i + 1, Some19(new Map([["*", ""]]))))));
var substOf = _curry21(2, (useKey, env) => _Option_match19(uniqueSubst(useKey, _Map_keys8(env.recs), 0, None19), () => None19, (subst) => _Map_has8("*", subst) ? None19 : Some19(subst)));
var idForLetter = _curry21(4, (letter, ids, vars, i) => _Option_match19(_Array_get18(i, ids), () => None19, (id) => _Option_match19(_Map_get10(id, vars), () => idForLetter(letter, ids, vars, i + 1), (name) => eq14(name, letter) ? Some19(id) : idForLetter(letter, ids, vars, i + 1))));
var notePin = _curry21(3, (id, concrete, st) => _Set_has8(id, st.bad) ? st : _Option_match19(_Map_get10(id, st.pins), () => ({ pins: _Map_set8(id, concrete, st.pins), bad: st.bad }), (prev) => eq14(prev, concrete) ? st : { pins: _Map_delete3(id, st.pins), bad: _Set_add8(id, st.bad) }));
var mergeSubst = _curry21(6, (letters, subst, vars, ids, st, i) => _Option_match19(_Array_get18(i, letters), () => st, (letter) => _Option_match19(_Map_get10(letter, subst), () => mergeSubst(letters, subst, vars, ids, st, i + 1), (concrete) => _Option_match19(idForLetter(letter, ids, vars, 0), () => mergeSubst(letters, subst, vars, ids, st, i + 1), (id) => mergeSubst(letters, subst, vars, ids, notePin(id, concrete, st), i + 1)))));
var emptyPins = { pins: new Map([]), bad: _Set_fromArray9([]) };
var considerClosed = _curry21(3, (row, env, st) => _Option_match19(rowShapeKey$(row, env.vars), () => st, (key) => _Option_match19(_Map_get10(key, env.recs), () => _Option_match19(substOf(key, env), () => st, (subst) => mergeSubst(_Map_keys8(subst), subst, env.vars, _Map_keys8(env.vars), st, 0)), () => st)));
var pinInTys = _curry21(4, (ts, env, st, i) => _Option_match19(_Array_get18(i, ts), () => st, (t) => pinInTys(ts, env, pinInTy(t, env, st), i + 1)));
var pinInRow = _curry21(3, (row, env, st) => {
  const $match = row;
  switch ($match._tag) {
    case "RowExtend": {
      const { fieldType: ft, rest } = $match;
      return pinInRow(rest, env, pinInTy(ft, env, st));
    }
    default: {
      return st;
    }
  }
});
var pinInTy = _curry21(3, (t, env, st) => {
  const $match = t;
  switch ($match._tag) {
    case "TyRecord": {
      const { row } = $match;
      return pinInRow(row, env, considerClosed(row, env, st));
    }
    case "TyFn": {
      const { from: a, to: b } = $match;
      return pinInTy(b, env, pinInTy(a, env, st));
    }
    case "TyCon": {
      const { args } = $match;
      return pinInTys(args, env, st, 0);
    }
    case "TyOneOf": {
      const { members: ms } = $match;
      return pinInTys(ms, env, st, 0);
    }
    default: {
      return st;
    }
  }
});
var pinAliasVars = _curry21(2, (t, env) => pinInTy(t, env, emptyPins).pins);
var overlayPins = _curry21(4, (ids, pins, names, i) => _Option_match19(_Array_get18(i, ids), () => names, (id) => _Option_match19(_Map_get10(id, pins), () => overlayPins(ids, pins, names, i + 1), (concrete) => overlayPins(ids, pins, _Map_set8(id, concrete, names), i + 1))));
var headLetters = _curry21(2, (names, pins) => {
  const letters = map13((id) => _Option_unwrapOr12("", _Map_get10(id, names)), filter8((id) => !_Map_has8(id, pins), _Map_keys8(names)));
  return length16(letters) === 0 ? "" : `<${_Str_join9(", ", letters)}>`;
});
var schemeRender = _curry21(2, (sc, recs) => {
  const names = genericNames(sc);
  const pins = pinAliasVars(sc.ty, tsEnv$(names, recs));
  return { env: tsEnv$(overlayPins(_Map_keys8(pins), pins, names, 0), recs), head: headLetters(names, pins), pins };
});

var paramVarsFrom = _curry22(2, (params, i) => _Option_match20(_Array_get19(i, params), () => new Map, (p) => _Map_set9(p, tVar(i), paramVarsFrom(params, i + 1))));
var paramNamesFrom = _curry22(2, (params, i) => _Option_match20(_Array_get19(i, params), () => new Map, () => _Map_set9(i, letterAt(i), paramNamesFrom(params, i + 1))));
var genericHead = _curry22(3, (params, i, acc) => _Option_match20(_Array_get19(i, params), () => length17(acc) === 0 ? "" : `<${_Str_join10(", ", acc)}>`, () => genericHead(params, i + 1, _Array_append17(letterAt(i), acc))));
var fieldTs = (te, params, aliases, recs) => {
  const vars = paramVarsFrom(params, 0);
  const names = paramNamesFrom(params, 0);
  return (([t, _vars, _st]) => tsOf(t, tsEnv(names, recs)))(typeExprToType(te, vars, mkSt(length17(params)), aliases, _Set_fromArray10([])));
};
var ctorFieldsFrom = (fields, keys, params, aliases, recs, i) => _Option_match20(_Array_get19(i, fields), () => [], (fld) => _Array_prepend10(`${_Option_unwrapOr13(`_${show10(i)}`, _Array_get19(i, keys))}: ${fieldTs(fld.fieldType, params, aliases, recs)}`, ctorFieldsFrom(fields, keys, params, aliases, recs, i + 1)));
var ctorVariant = (c, params, aliases, recs) => {
  const fields = ctorFieldsFrom(c.fields, keysOf(c.fields), params, aliases, recs, 0);
  return length17(fields) === 0 ? `{ ${c.tagKey}: ${jsStringLit(c.tagLit)} }` : `{ ${c.tagKey}: ${jsStringLit(c.tagLit)}; ${_Str_join10("; ", fields)} }`;
};
var ctorVariantsFrom = (ctors, params, aliases, recs, i) => _Option_match20(_Array_get19(i, ctors), () => [], (c) => _Array_prepend10(`  | ${ctorVariant(c, params, aliases, recs)}`, ctorVariantsFrom(ctors, params, aliases, recs, i + 1)));
var typeDecl$ = (name, params, ctors, aliases, recs) => {
  const head = `${name}${genericHead(params, 0, [])}`;
  return `export type ${head} =
${_Str_join10(`
`, ctorVariantsFrom(ctors, params, aliases, recs, 0))};`;
};
var typeDecl = _curry22(5, typeDecl$);
var aliasFieldsFrom2 = (fields, params, aliases, recs, i) => _Option_match20(_Array_get19(i, fields), () => [], (f) => f.spread || _Array_contains4(f.name, laterSpreadLabelsFrom(fields, params, aliases, i + 1)) ? aliasFieldsFrom2(fields, params, aliases, recs, i + 1) : _Array_prepend10(`${f.name}${f.optional ? "?" : ""}: ${fieldTs(f.fieldType, params, aliases, recs)}`, aliasFieldsFrom2(fields, params, aliases, recs, i + 1)));
var spreadLabelsOf = (te, params, aliases) => (([t, _vars, _st]) => {
  const $match = t;
  switch ($match._tag) {
    case "TyRecord": {
      const { row } = $match;
      return rowLabelsOf(row, []);
    }
    default: {
      return [];
    }
  }
})(typeExprToType(te, paramVarsFrom(params, 0), mkSt(length17(params)), aliases, _Set_fromArray10([])));
var rowLabelsOf = (row, acc) => {
  const $match = row;
  switch ($match._tag) {
    case "RowExtend": {
      const { label: l, rest } = $match;
      return rowLabelsOf(rest, _Array_append17(l, acc));
    }
    default: {
      return acc;
    }
  }
};
var laterLabelsFrom = (fields, params, aliases, i) => _Option_match20(_Array_get19(i, fields), () => [], (f) => _Array_concat11(f.spread ? spreadLabelsOf(f.fieldType, params, aliases) : [f.name], laterLabelsFrom(fields, params, aliases, i + 1)));
var laterSpreadLabelsFrom = (fields, params, aliases, i) => _Option_match20(_Array_get19(i, fields), () => [], (f) => _Array_concat11(f.spread ? spreadLabelsOf(f.fieldType, params, aliases) : [], laterSpreadLabelsFrom(fields, params, aliases, i + 1)));
var spreadPartsFrom = (fields, params, aliases, recs, i) => _Option_match20(_Array_get19(i, fields), () => [], (f) => {
  const rest = spreadPartsFrom(fields, params, aliases, recs, i + 1);
  return f.spread ? ((own) => ((shadowed) => _Array_prepend10(length17(shadowed) === 0 ? own : `Omit<${own}, ${_Str_join10(" | ", map14((l) => `"${l}"`, shadowed))}>`, rest))(filter9((l) => _Array_contains4(l, laterLabelsFrom(fields, params, aliases, i + 1)), spreadLabelsOf(f.fieldType, params, aliases))))(fieldTs(f.fieldType, params, aliases, recs)) : rest;
});
var recordAliasDecl$ = (name, params, fields, aliases, recs) => {
  const head = `${name}${genericHead(params, 0, [])}`;
  const body = aliasFieldsFrom2(fields, params, aliases, recs, 0);
  const spreads = spreadPartsFrom(fields, params, aliases, recs, 0);
  const own = length17(body) === 0 ? length17(spreads) === 0 ? ["{}"] : [] : [`{ ${_Str_join10("; ", body)} }`];
  return `export type ${head} = ${_Str_join10(" & ", _Array_concat11(spreads, own))};`;
};
var recordAliasDecl = _curry22(5, recordAliasDecl$);
var aliasTsDecl$ = (name, params, template, aliases, recs) => {
  const head = `${name}${genericHead(params, 0, [])}`;
  return `export type ${head} = ${fieldTs(template, params, aliases, recs)};`;
};
var aliasTsDecl = _curry22(5, aliasTsDecl$);
var opaqueTypeDecl = (name) => `declare const ${name}: unique symbol;
export type ${name} = { readonly [${name}]: never };`;
var mergeInto = _curry22(4, (keys, src, acc, i) => _Option_match20(_Array_get19(i, keys), () => acc, (k) => mergeInto(keys, src, _Option_match20(_Map_get11(k, src), () => acc, (v) => _Map_set9(k, v, acc)), i + 1)));
var unionNamesFrom = _curry22(3, (schemes, i, acc) => _Option_match20(_Array_get19(i, schemes), () => acc, (sc) => {
  const names = genericNames(sc);
  return unionNamesFrom(schemes, i + 1, mergeInto(_Map_keys9(names), names, acc, 0));
}));
var allVarsIn = _curry22(2, (t, names) => {
  const $match = t;
  switch ($match._tag) {
    case "TyVar": {
      const { id } = $match;
      return _Option_isSome7(_Map_get11(id, names));
    }
    case "TyCon": {
      const { args } = $match;
      return allVarsInAll(args, names, 0);
    }
    case "TyFn": {
      const { from: fromT, to: toT } = $match;
      return allVarsIn(fromT, names) && allVarsIn(toT, names);
    }
    case "TyRecord": {
      const { row } = $match;
      return allVarsInRow(row, names);
    }
    case "TySingleton": {
      return true;
    }
    case "TyOneOf": {
      const { members } = $match;
      return allVarsInAll(members, names, 0);
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
});
var allVarsInAll = _curry22(3, (ts, names, i) => _Option_match20(_Array_get19(i, ts), () => true, (t) => allVarsIn(t, names) && allVarsInAll(ts, names, i + 1)));
var allVarsInRow = _curry22(2, (row, names) => {
  const $match = row;
  switch ($match._tag) {
    case "RowEmpty": {
      return true;
    }
    case "RowVar": {
      const { id } = $match;
      return _Option_isSome7(_Map_get11(id, names));
    }
    case "RowExtend": {
      const { fieldType, rest } = $match;
      return allVarsIn(fieldType, names) && allVarsInRow(rest, names);
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
});
var isConcrete2 = (t) => allVarsIn(t, new Map([]));
var emptyCollTs$ = (t, env) => allVarsIn(t, env.vars) ? Some20(tsOf(t, env)) : None20;
var emptyCollTs = _curry22(2, emptyCollTs$);
var ctorCallTs$ = (t, env) => {
  const $match = t;
  switch ($match._tag) {
    case "TyCon": {
      const { args } = $match;
      return length17(args) === 0 || !allVarsIn(t, env.vars) ? None20 : Some20(tsOf(t, env));
    }
    default: {
      return None20;
    }
  }
};
var ctorCallTs = _curry22(2, ctorCallTs$);
var guardParamTs$ = (t, env) => allVarsIn(t, env.vars) ? Some20(tsOf(t, env)) : None20;
var guardParamTs = _curry22(2, guardParamTs$);
var hasPhantomResult = _curry22(2, (sc, n) => phantomFrom(sc.ty, n, _Set_fromArray10(sc.vars), _Set_fromArray10([])));
var phantomFrom = (t, n, quantified, seen) => n > 0 ? ((_v) => _v._tag === "TyFn" ? (({ from: fromT, to: toT }) => phantomFrom(toT, n - 1, quantified, _Set_union2(seen, collect(fromT, emptyVarSets).tv)))(_v) : false)(t) : ((_v) => _v._tag === "TyFn" ? false : anyOf((v) => _Set_has9(v, quantified) && !_Set_has9(v, seen), _Set_toArray4(collect(t, emptyVarSets).tv)))(t);
var lambdaParamsFrom = (t, arity, env, i) => i >= arity ? [] : ((_v) => _v._tag === "TyFn" ? (({ from: fromT, to: toT }) => _Array_prepend10(allVarsIn(fromT, env.vars) ? Some20(tsOf(fromT, env)) : isConcrete2(fromT) ? Some20(tsOf(fromT, recsEnv(env.recs))) : None20, lambdaParamsFrom(toT, arity, env, i + 1)))(_v) : _Array_prepend10(None20, lambdaParamsFrom(t, arity, env, i + 1)))(t);
var lambdaParamTypesTs$ = (lamType, arity, env) => lambdaParamsFrom(lamType, arity, env, 0);
var lambdaParamTypesTs = _curry22(3, lambdaParamTypesTs$);
var genericParamsFrom = (t, arity, env, i) => i >= arity ? [] : ((_v) => _v._tag === "TyFn" ? (({ from: fromT, to: toT }) => _Array_prepend10(Some20(tsOf(fromT, env)), genericParamsFrom(toT, arity, env, i + 1)))(_v) : _Array_prepend10(None20, genericParamsFrom(t, arity, env, i + 1)))(t);
var genericLambdaParams = _curry22(3, (sc, arity, recs) => _Map_size2(genericNames(sc)) === 0 ? None20 : ((rendered) => Some20({ generics: rendered.head, params: genericParamsFrom(sc.ty, arity, rendered.env, 0) }))(schemeRender(sc, recs)));
var neverArgs = _curry22(3, (params, i, acc) => _Option_match20(_Array_get19(i, params), () => acc, () => neverArgs(params, i + 1, _Array_append17("never", acc))));
var ctorParamTypes = (fields, params, aliases, recs, i) => _Option_match20(_Array_get19(i, fields), () => [], (fld) => _Array_prepend10(fieldTs(fld.fieldType, params, aliases, recs), ctorParamTypes(fields, params, aliases, recs, i + 1)));
var ctorFactoryTs$ = (typeName, params, c, aliases, recs) => {
  const head = genericHead(params, 0, []);
  const monos = neverArgs(params, 0, []);
  return { generics: head, paramTypes: ctorParamTypes(c.fields, params, aliases, recs, 0), ret: `${typeName}${head}`, retMono: length17(monos) === 0 ? typeName : `${typeName}<${_Str_join10(", ", monos)}>` };
};
var ctorFactoryTs = _curry22(5, ctorFactoryTs$);
var paramDeclName = _curry22(2, (p, i) => {
  const $match = p;
  switch ($match._tag) {
    case "LPSpanned": {
      const { param: inner } = $match;
      return paramDeclName(inner, i);
    }
    case "LPName": {
      const { name } = $match;
      return name;
    }
    case "LPLabeled": {
      return "$lab";
    }
    default: {
      return `_${show10(i)}`;
    }
  }
});
var compositions = (n) => n === 0 ? [[]] : compositionsFrom(n, 1);
var compositionsFrom = (n, k) => k > n ? [] : _Array_concat11(map14(_Array_prepend10(k), compositions(n - k)), compositionsFrom(n, k + 1));
var sliceGroups = _curry22(4, (params, groups, i, at) => _Option_match20(_Array_get19(i, groups), () => [], (g) => _Array_prepend10(_Array_take4(g, _Array_drop3(at, params)), sliceGroups(params, groups, i + 1, at + g))));
var curriedTail = (slices, i, acc) => i < 1 ? acc : curriedTail(slices, i - 1, `(${_Str_join10(", ", _Option_unwrapOr13([], _Array_get19(i, slices)))}) => ${acc}`);
var overloadSig$ = (head, params, ret, groups) => {
  const slices = sliceGroups(params, groups, 0, 0);
  const tail = curriedTail(slices, length17(slices) - 1, ret);
  return `${head}(${_Str_join10(", ", _Option_unwrapOr13([], _Array_get19(0, slices)))}): ${tail};`;
};
var overloadSig = _curry22(4, overloadSig$);
var curriedOverloads$ = (head, params, ret) => length17(params) <= 1 ? `${head}(${_Str_join10(", ", params)}) => ${ret}` : `{ ${_Str_join10(" ", map14(overloadSig(head, params, ret), _Array_sortBy((g) => 0 - length17(g), compositions(length17(params)))))} }`;
var curriedOverloads = _curry22(3, curriedOverloads$);
var curriedFnType$ = (params, ret) => length17(params) <= 1 ? `(${_Str_join10(", ", params)}) => ${ret}` : `_Curry<[${_Str_join10(", ", params)}], ${ret}>`;
var curriedFnType = _curry22(2, curriedFnType$);
var flatParamsFrom = (t, value, env, n, acc) => {
  const $match = value;
  switch ($match._tag) {
    case "ELambda": {
      const { params, body } = $match;
      return length17(params) === 0 ? ((next) => flatParamsFrom(next, body, env, n, acc))(((_v) => _v._tag === "TyFn" && (({ from: fromT, to: toT }) => isUnit(fromT))(_v) ? (({ from: fromT, to: toT }) => toT)(_v) : t)(t)) : (([t1, n1, acc1]) => flatParamsFrom(t1, body, env, n1, acc1))(takeParams(t, params, env, 0, n, acc));
    }
    default: {
      return _tuple12(acc, tsOf(t, env));
    }
  }
};
var takeParams = (t, params, env, i, n, acc) => _Option_match20(_Array_get19(i, params), () => _tuple12(t, n, acc), (p) => {
  const $match = t;
  switch ($match._tag) {
    case "TyFn": {
      const { from: fromT, to: toT } = $match;
      return takeParams(toT, params, env, i + 1, n + 1, _Array_append17(`${paramDeclName(p, n)}: ${tsOf(fromT, env)}`, acc));
    }
    default: {
      return _tuple12(t, n, acc);
    }
  }
});
var declType = (t, value, env) => {
  const $match = value;
  switch ($match._tag) {
    case "ELambda": {
      const { params, body } = $match;
      return length17(params) === 0 ? ((next) => `() => ${declType(next, body, env)}`)(((_v) => _v._tag === "TyFn" && (({ from: fromT, to: toT }) => isUnit(fromT))(_v) ? (({ from: fromT, to: toT }) => toT)(_v) : t)(t)) : (([t1, _n, ps]) => `(${_Str_join10(", ", ps)}) => ${declType(t1, body, env)}`)(takeParams(t, params, env, 0, 0, []));
    }
    default: {
      return tsOf(t, env);
    }
  }
};
var tsApiFor = (recs) => ({ tsType: (t) => tsOf(t, recsEnv(recs)), aliasOf: (row) => rowAliasName(row, recs) });
var bindingTsType = _curry22(4, (sc, value, recs, bindingHooks) => _Option_match20(runBindingHooks(bindingHooks, value, sc.ty, tsApiFor(recs)), () => coreBindingTsType(sc, value, recs), (ts) => ts));
var rawReturnTs = _curry22(3, (sc, value, recs) => {
  const rendered = schemeRender(sc, recs);
  return rendered.head === "" ? (([_params, ret]) => Some20(`: ${ret}`))(flatParamsFrom(sc.ty, value, rendered.env, 0, [])) : None20;
});
var coreBindingTsType = _curry22(3, (sc, value, recs) => {
  const rendered = schemeRender(sc, recs);
  const $match = value;
  switch ($match._tag) {
    case "ELambda": {
      return rendered.head === "" ? (([params, ret]) => curriedFnType$(params, ret))(flatParamsFrom(sc.ty, value, rendered.env, 0, [])) : `${rendered.head}${declType(sc.ty, value, rendered.env)}`;
    }
    default: {
      return tsOf(sc.ty, tsEnv(rendered.pins, recs));
    }
  }
});
var consInTy = (t, acc) => ((_v) => _v._tag === "TyCon" && _v.name === "Task" && _v.args.length === 2 ? (({ args: [value, error] }) => consInTy(error, consInTy(value, _Set_add9("Result", _Set_add9("Task", acc)))))(_v) : _v._tag === "TyCon" ? (({ name, args }) => consInAll(args, _Set_add9(name, acc), 0))(_v) : _v._tag === "TyFn" ? (({ from: fromT, to: toT }) => consInTy(toT, consInTy(fromT, acc)))(_v) : _v._tag === "TyRecord" ? (({ row }) => consInRow(row, acc))(_v) : _v._tag === "TyOneOf" ? (({ members }) => consInAll(members, acc, 0))(_v) : acc)(t);
var consInAll = (ts, acc, i) => _Option_match20(_Array_get19(i, ts), () => acc, (t) => consInAll(ts, consInTy(t, acc), i + 1));
var consInRow = (row, acc) => {
  const $match = row;
  switch ($match._tag) {
    case "RowExtend": {
      const { fieldType, rest } = $match;
      return consInRow(rest, consInTy(fieldType, acc));
    }
    default: {
      return acc;
    }
  }
};
var declaredTypeNames$ = (stmts, i, acc) => ((_v) => _v._tag === "None" ? acc : _v._tag === "Some" && _v.value._tag === "SType" ? (({ value: { name } }) => declaredTypeNames$(stmts, i + 1, _Set_add9(name, acc)))(_v) : _v._tag === "Some" ? declaredTypeNames$(stmts, i + 1, acc) : (() => {
  throw new Error("non-exhaustive match");
})())(_Array_get19(i, stmts));
var declaredTypeNames = _curry22(3, declaredTypeNames$);
var nullaryLocalNames$ = (stmts, i, acc) => ((_v) => _v._tag === "None" ? acc : _v._tag === "Some" && _v.value._tag === "SType" && _v.value.alias._tag === "Some" ? (({ value: { name, params, alias: { value: fields } } }) => nullaryLocalNames$(stmts, i + 1, length17(params) === 0 && length17(fields) > 0 ? _Set_add9(name, acc) : acc))(_v) : _v._tag === "Some" ? nullaryLocalNames$(stmts, i + 1, acc) : (() => {
  throw new Error("non-exhaustive match");
})())(_Array_get19(i, stmts));
var nullaryLocalNames = _curry22(3, nullaryLocalNames$);
var referencedCons = _curry22(4, (stmts, env, i, acc) => ((_v) => _v._tag === "None" ? acc : _v._tag === "Some" && _v.value._tag === "SLet" ? (({ value: { name } }) => referencedCons(stmts, env, i + 1, _Str_startsWith6("$", name) ? acc : _Option_match20(_Map_get11(name, env), () => acc, (sc) => consInTy(sc.ty, acc))))(_v) : _v._tag === "Some" ? referencedCons(stmts, env, i + 1, acc) : (() => {
  throw new Error("non-exhaustive match");
})())(_Array_get19(i, stmts)));
var builtinTypeNamesFor$ = (declared, wanted, body, i) => _Option_match20(_Array_get19(i, builtinTypeDecls), () => [], (bt) => {
  const rest = builtinTypeNamesFor$(declared, wanted, body, i + 1);
  return !_Set_has9(bt.name, declared) && (_Set_has9(bt.name, wanted) || _Str_contains4(bt.name, body)) ? _Array_prepend10(bt.name, rest) : rest;
});
var builtinTypeNamesFor = _curry22(4, builtinTypeNamesFor$);
var aliasRowOf = (fields, aliases, i) => _Option_match20(_Array_get19(i, fields), () => RowEmpty, (f) => (([t, _vars, _st]) => {
  const rest = aliasRowOf(fields, aliases, i + 1);
  return f.spread ? spreadRowInto(t, rest) : rowHasLabel(f.name, rest) ? rest : RowExtend(f.name, t, f.optional, rest);
})(typeExprToType(f.fieldType, new Map, mkSt(0), aliases, _Set_fromArray10([]))));
var aliasShapeKey = (fields, aliases) => rowShapeKey(aliasRowOf(fields, aliases, 0), new Map);
var bareName = (name) => {
  const parts = _Str_split9(".", name);
  return _Option_unwrapOr13(name, _Array_get19(length17(parts) - 1, parts));
};
var indexAlias = _curry22(4, (key, name, aliases, acc) => _Option_match20(_Map_get11(key, aliases), () => acc, (info) => _Option_match20(info.expr, () => length17(info.params) !== 0 || length17(info.fields) === 0 ? acc : _Option_match20(aliasShapeKey(info.fields, aliases), () => acc, (k) => _Map_set9(k, name, acc)), () => acc)));
var recordAliasIndexFrom = (keys, aliases, i, acc) => _Option_match20(_Array_get19(i, keys), () => acc, (key) => recordAliasIndexFrom(keys, aliases, i + 1, indexAlias(key, bareName(key), aliases, acc)));
var recordAliasIndex = (aliases) => recordAliasIndexFrom(_Array_sort3(_Map_keys9(aliases)), aliases, 0, new Map);
var parameterizedBares = (keys, aliases, i, acc) => _Option_match20(_Array_get19(i, keys), () => acc, (key) => _Option_match20(_Map_get11(key, aliases), () => parameterizedBares(keys, aliases, i + 1, acc), (info) => parameterizedBares(keys, aliases, i + 1, length17(info.params) > 0 ? _Set_add9(bareName(key), acc) : acc)));
var printableName = (keys, shape, aliases, bad, acc, i) => _Option_match20(_Array_get19(i, keys), () => acc, (key) => {
  const bare = bareName(key);
  return _Option_match20(_Map_get11(key, aliases), () => printableName(keys, shape, aliases, bad, acc, i + 1), (info) => printableName(keys, shape, aliases, bad, _Option_match20(info.expr, () => _Set_has9(bare, bad) || length17(info.params) !== 0 || length17(info.fields) === 0 ? acc : _Option_match20(aliasShapeKey(info.fields, aliases), () => acc, (k) => k === shape ? bare : acc), () => acc), i + 1));
});
var dropAmbiguous = (keys, recs, aliases, bad, localNames, aliasKeys, i) => _Option_match20(_Array_get19(i, keys), () => recs, (k) => _Option_match20(_Map_get11(k, recs), () => dropAmbiguous(keys, recs, aliases, bad, localNames, aliasKeys, i + 1), (name) => dropAmbiguous(keys, _Set_has9(name, bad) && !_Set_has9(name, localNames) ? _Map_set9(k, printableName(aliasKeys, k, aliases, bad, "", 0), recs) : recs, aliases, bad, localNames, aliasKeys, i + 1)));
var withoutAmbiguousAlias$ = (recs, aliases, localNames) => {
  const aliasKeys = _Array_sort3(_Map_keys9(aliases));
  return dropAmbiguous(_Map_keys9(recs), recs, aliases, parameterizedBares(aliasKeys, aliases, 0, _Set_fromArray10([])), localNames, aliasKeys, 0);
};
var withoutAmbiguousAlias = _curry22(3, withoutAmbiguousAlias$);
var withoutOwnShape = _curry22(4, (fields, params, aliases, recs) => _Option_match20(_Array_get19(0, params), () => _Option_match20(aliasShapeKey(fields, aliases), () => recs, (k) => _Map_delete4(k, recs)), () => recs));
var typeHeaderFrom = (stmts, aliases, recs, docs, i) => ((_v) => _v._tag === "None" ? [] : _v._tag === "Some" && _v.value._tag === "SType" ? (({ value: { name, params, ctors, alias, aliasType, doc } }) => ((rest) => ((docComment) => _Option_match20(alias, () => _Option_match20(aliasType, () => length17(ctors) === 0 ? _Array_prepend10(`declare const ${name}: unique symbol;
${docComment}type ${name} = { readonly [${name}]: never };`, rest) : _Array_prepend10(`${docComment}${typeDecl$(name, params, ctors, aliases, recs)}`, rest), (te) => _Array_prepend10(`${docComment}${aliasTsDecl$(name, params, te, aliases, recs)}`, rest)), (fields) => _Array_prepend10(`${docComment}${recordAliasDecl$(name, params, fields, aliases, withoutOwnShape(fields, params, aliases, recs))}`, rest)))(docs ? jsDoc(doc) : ""))(typeHeaderFrom(stmts, aliases, recs, docs, i + 1)))(_v) : _v._tag === "Some" ? typeHeaderFrom(stmts, aliases, recs, docs, i + 1) : (() => {
  throw new Error("non-exhaustive match");
})())(_Array_get19(i, stmts));
var genericLambdasFrom = _curry22(4, (stmts, env, i, acc) => ((_v) => _v._tag === "None" ? acc : _v._tag === "Some" && _v.value._tag === "SLet" ? (({ value: { name, value } }) => genericLambdasFrom(stmts, env, i + 1, ((_v) => _v._tag === "ELambda" && (({ span: sp }) => !_Str_startsWith6("$", name))(_v) ? (({ span: sp }) => _Option_match20(_Map_get11(name, env), () => acc, (sc) => length17(sc.vars) > 0 || length17(sc.rvars) > 0 ? _Map_set9(spanKey(sp), sc, acc) : acc))(_v) : acc)(value)))(_v) : _v._tag === "Some" ? genericLambdasFrom(stmts, env, i + 1, acc) : (() => {
  throw new Error("non-exhaustive match");
})())(_Array_get19(i, stmts)));
var scopedSpans = (e) => {
  const $match = e;
  switch ($match._tag) {
    case "ELambda": {
      const { body, span: sp } = $match;
      return _Array_prepend10(sp, scopedSpans(body));
    }
    case "ECall": {
      const { fn, args, span: sp } = $match;
      return _Array_prepend10(sp, _Array_concat11(scopedSpans(fn), scopedSpansAt(args, 0)));
    }
    case "ELetIn": {
      const { value, body } = $match;
      return _Array_concat11(scopedSpans(value), scopedSpans(body));
    }
    case "ELetBind": {
      const { value, body } = $match;
      return _Array_concat11(scopedSpans(value), scopedSpans(body));
    }
    case "EPipe": {
      const { left, right } = $match;
      return _Array_concat11(scopedSpans(left), scopedSpans(right));
    }
    case "EDo": {
      const { exprs } = $match;
      return scopedSpansAt(exprs, 0);
    }
    case "ETernary": {
      const { cond, thenE, elseE } = $match;
      return _Array_concat11(scopedSpans(cond), _Array_concat11(scopedSpans(thenE), scopedSpans(elseE)));
    }
    case "EMatch": {
      const { scrutinee, arms } = $match;
      return _Array_concat11(_Array_prepend10(exprSpan3(scrutinee), scopedSpans(scrutinee)), scopedSpansInArms(arms, 0));
    }
    case "ERecord": {
      const { fields, spread } = $match;
      return _Array_concat11(scopedSpansInFields(fields, 0), _Option_match20(spread, () => [], (s) => scopedSpans(s)));
    }
    case "EField": {
      const { target, name, span: sp } = $match;
      const rest = scopedSpans(target);
      return name === "empty" && isRefExpr(target) ? _Array_prepend10(sp, rest) : rest;
    }
    case "ETuple": {
      const { elements } = $match;
      return scopedSpansAt(elements, 0);
    }
    case "EArr": {
      const { elements, span: sp } = $match;
      return scopedSpansInSeq(elements, sp);
    }
    case "EList": {
      const { elements, span: sp } = $match;
      return scopedSpansInSeq(elements, sp);
    }
    case "ESet": {
      const { elements, span: sp } = $match;
      return scopedSpansInSeq(elements, sp);
    }
    case "EMap": {
      const { entries, span: sp } = $match;
      const inner = scopedSpansInEntries(entries, 0);
      return length17(entries) === 0 ? _Array_prepend10(sp, inner) : inner;
    }
    case "ELoop": {
      const { params, body } = $match;
      return _Array_concat11(scopedSpansInLoop(params, 0), scopedSpans(body));
    }
    case "ERecur": {
      const { args } = $match;
      return scopedSpansAt(args, 0);
    }
    case "EInterp": {
      const { parts } = $match;
      return scopedSpansInParts(parts, 0);
    }
    default: {
      return [];
    }
  }
};
var isRefExpr = (e) => {
  const $match = e;
  switch ($match._tag) {
    case "ERef": {
      return true;
    }
    default: {
      return false;
    }
  }
};
var scopedSpansAt = (exprs, i) => _Option_match20(_Array_get19(i, exprs), () => [], (e) => _Array_concat11(scopedSpans(e), scopedSpansAt(exprs, i + 1)));
var scopedSpansInArms = (arms, i) => _Option_match20(_Array_get19(i, arms), () => [], (a) => _Array_concat11(_Option_match20(a.guard, () => [], (g) => scopedSpans(g)), _Array_concat11(scopedSpans(a.body), scopedSpansInArms(arms, i + 1))));
var scopedSpansInFields = (fields, i) => _Option_match20(_Array_get19(i, fields), () => [], (f) => _Array_concat11(scopedSpans(f.value), scopedSpansInFields(fields, i + 1)));
var scopedSpansInEntries = (entries, i) => _Option_match20(_Array_get19(i, entries), () => [], (en) => _Array_concat11(scopedSpans(en.key), _Array_concat11(scopedSpans(en.value), scopedSpansInEntries(entries, i + 1))));
var scopedSpansInElems = (elements, i) => ((_v) => _v._tag === "None" ? [] : _v._tag === "Some" && _v.value._tag === "SEExpr" ? (({ value: { expr: e } }) => _Array_concat11(scopedSpans(e), scopedSpansInElems(elements, i + 1)))(_v) : _v._tag === "Some" && _v.value._tag === "SESpread" ? (({ value: { expr: e } }) => _Array_concat11(scopedSpans(e), scopedSpansInElems(elements, i + 1)))(_v) : (() => {
  throw new Error("non-exhaustive match");
})())(_Array_get19(i, elements));
var scopedSpansInSeq = (elements, sp) => {
  const inner = scopedSpansInElems(elements, 0);
  return length17(elements) === 0 ? _Array_prepend10(sp, inner) : inner;
};
var scopedSpansInLoop = (params, i) => _Option_match20(_Array_get19(i, params), () => [], (p) => _Array_concat11(scopedSpans(p.init), scopedSpansInLoop(params, i + 1)));
var scopedSpansInParts = (parts, i) => ((_v) => _v._tag === "None" ? [] : _v._tag === "Some" && _v.value._tag === "IPExpr" ? (({ value: { expr: e } }) => _Array_concat11(scopedSpans(e), scopedSpansInParts(parts, i + 1)))(_v) : _v._tag === "Some" ? scopedSpansInParts(parts, i + 1) : (() => {
  throw new Error("non-exhaustive match");
})())(_Array_get19(i, parts));
var scopedNamesAt = _curry22(4, (spans, i, names, acc) => _Option_match20(_Array_get19(i, spans), () => acc, (sp) => scopedNamesAt(spans, i + 1, names, _Map_set9(spanKey(sp), names, acc))));
var scopedNamesFrom = _curry22(5, (stmts, env, recs, i, acc) => ((_v) => _v._tag === "None" ? acc : _v._tag === "Some" && _v.value._tag === "SLet" ? (({ value: { name, value } }) => scopedNamesFrom(stmts, env, recs, i + 1, ((_v) => _v._tag === "ELambda" && !_Str_startsWith6("$", name) ? _Option_match20(_Map_get11(name, env), () => acc, (sc) => length17(sc.vars) > 0 || length17(sc.rvars) > 0 ? scopedNamesAt(scopedSpans(value), 0, schemeRender(sc, recs).env.vars, acc) : acc) : acc)(value)))(_v) : _v._tag === "Some" ? scopedNamesFrom(stmts, env, recs, i + 1, acc) : (() => {
  throw new Error("non-exhaustive match");
})())(_Array_get19(i, stmts)));
var tsGenOpts = _curry22(6, (stmts, env, types, letParams, aliases, bindingHooks) => {
  const typeAt = typeAtTable(types);
  const letParamAt = typeAtTable(letParams);
  const genericLams = genericLambdasFrom(stmts, env, 0, new Map);
  const recs = withoutAmbiguousAlias$(recordAliasIndex(aliases), aliases, nullaryLocalNames$(stmts, 0, _Set_fromArray10([])));
  const scopedNames = scopedNamesFrom(stmts, env, recs, 0, new Map);
  const envAt = (key) => _Option_match20(_Map_get11(key, scopedNames), () => recsEnv(recs), (vars) => tsEnv(vars, recs));
  return { ...jsGenOpts, annotateLet: Some20(_curry22(2, (name, value) => _Str_startsWith6("$", name) ? None20 : ((_v) => _v._tag === "ELambda" ? _Option_match20(_Map_get11(name, env), () => None20, (sc) => Some20(`: ${bindingTsType(sc, value, recs, bindingHooks)}`)) : _Option_map3((ts) => `: ${ts}`, _Option_flatMap3((t) => emptyCollTs$(t, recsEnv(recs)), _Map_get11(spanKey(exprSpan3(value)), letParamAt))))(value))), annotateRaw: Some20(_curry22(2, (name, value) => _Str_startsWith6("$", name) ? None20 : ((_v) => _v._tag === "ELambda" ? _Option_match20(_Map_get11(name, env), () => None20, (sc) => rawReturnTs(sc, value, recs)) : None20)(value))), annotateCtor: Some20(_curry22(2, (s, c) => {
    const $match = s;
    switch ($match._tag) {
      case "SType": {
        const { name, params } = $match;
        return Some20(ctorFactoryTs$(name, params, c, aliases, recs));
      }
      default: {
        return None20;
      }
    }
  })), annotateParams: Some20(_curry22(2, (sp, arity) => _Option_match20(_Map_get11(spanKey(sp), genericLams), () => ({ generics: "", params: _Option_match20(_Map_get11(spanKey(sp), typeAt), () => [], (t) => lambdaParamTypesTs$(t, arity, envAt(spanKey(sp)))) }), (sc) => _Option_unwrapOr13({ generics: "", params: [] }, genericLambdaParams(sc, arity, recs))))), annotateEmpty: Some20((e) => {
    const key = spanKey(exprSpan3(e));
    return _Option_flatMap3((t) => emptyCollTs$(t, envAt(key)), _Map_get11(key, typeAt));
  }), annotateLetin: Some20((value) => _Option_flatMap3((t) => emptyCollTs$(t, recsEnv(recs)), _Map_get11(spanKey(exprSpan3(value)), letParamAt))), annotateCall: Some20((e) => ((_v) => _v._tag === "ECall" && _v.fn._tag === "ERef" ? (({ fn: { name }, args }) => isUpperStart3(name) || _Option_exists5((sc) => hasPhantomResult(sc, length17(args)), _Map_get11(name, env)) ? ((key) => _Option_flatMap3((t) => ctorCallTs$(t, envAt(key)), _Map_get11(key, typeAt)))(spanKey(exprSpan3(e))) : None20)(_v) : None20)(e)), guardBaseType: Some20((e) => {
    const key = spanKey(exprSpan3(e));
    return _Option_flatMap3((t) => guardParamTs$(t, envAt(key)), _Map_get11(key, typeAt));
  }), flattenPipe: true, tupleHelper: true, preserveInfix: true, preserveJsx: true, primOperand: primOperandAt(isTsPrimTy, types), moduleExt: "" };
});
var anyOf = _curry22(2, (f, xs) => reduce7(_curry22(2, (acc, x) => acc || f(x)), false, xs));
var hasJsxExpr = (e) => ((_v) => _v._tag === "ECall" && _v.origin._tag === "Some" && _v.origin.value === "jsx" ? true : _v._tag === "ECall" ? (({ fn, args }) => hasJsxExpr(fn) || anyOf(hasJsxExpr, args))(_v) : _v._tag === "ELambda" ? (({ body }) => hasJsxExpr(body))(_v) : _v._tag === "ELetIn" ? (({ value, body }) => hasJsxExpr(value) || hasJsxExpr(body))(_v) : _v._tag === "ELetBind" ? (({ value, body }) => hasJsxExpr(value) || hasJsxExpr(body))(_v) : _v._tag === "EPipe" ? (({ left, right }) => hasJsxExpr(left) || hasJsxExpr(right))(_v) : _v._tag === "EDo" ? (({ exprs }) => anyOf(hasJsxExpr, exprs))(_v) : _v._tag === "ETernary" ? (({ cond, thenE, elseE }) => hasJsxExpr(cond) || hasJsxExpr(thenE) || hasJsxExpr(elseE))(_v) : _v._tag === "EMatch" ? (({ scrutinee, arms }) => hasJsxExpr(scrutinee) || anyOf((a) => _Option_match20(a.guard, () => false, (g) => hasJsxExpr(g)) || hasJsxExpr(a.body), arms))(_v) : _v._tag === "ERecord" ? (({ fields, spread }) => anyOf((f) => hasJsxExpr(f.value), fields) || _Option_match20(spread, () => false, (value) => hasJsxExpr(value)))(_v) : _v._tag === "EField" ? (({ target }) => hasJsxExpr(target))(_v) : _v._tag === "ETuple" ? (({ elements }) => anyOf(hasJsxExpr, elements))(_v) : _v._tag === "EArr" ? (({ elements }) => anyOf((el) => {
  const $match = el;
  switch ($match._tag) {
    case "SEExpr": {
      const { expr: value } = $match;
      return hasJsxExpr(value);
    }
    case "SESpread": {
      const { expr: value } = $match;
      return hasJsxExpr(value);
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
}, elements))(_v) : _v._tag === "EList" ? (({ elements }) => anyOf((el) => {
  const $match = el;
  switch ($match._tag) {
    case "SEExpr": {
      const { expr: value } = $match;
      return hasJsxExpr(value);
    }
    case "SESpread": {
      const { expr: value } = $match;
      return hasJsxExpr(value);
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
}, elements))(_v) : _v._tag === "ESet" ? (({ elements }) => anyOf((el) => {
  const $match = el;
  switch ($match._tag) {
    case "SEExpr": {
      const { expr: value } = $match;
      return hasJsxExpr(value);
    }
    case "SESpread": {
      const { expr: value } = $match;
      return hasJsxExpr(value);
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
}, elements))(_v) : _v._tag === "EMap" ? (({ entries }) => anyOf((entry) => hasJsxExpr(entry.key) || hasJsxExpr(entry.value), entries))(_v) : _v._tag === "ELoop" ? (({ params, body }) => anyOf((p) => hasJsxExpr(p.init), params) || hasJsxExpr(body))(_v) : _v._tag === "ERecur" ? (({ args }) => anyOf(hasJsxExpr, args))(_v) : _v._tag === "EInterp" ? (({ parts }) => anyOf((part) => {
  const $match = part;
  switch ($match._tag) {
    case "IPLit": {
      return false;
    }
    case "IPExpr": {
      const { expr: value } = $match;
      return hasJsxExpr(value);
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
}, parts))(_v) : false)(e);
var hasJsxStmts = (stmts) => anyOf((stmt) => {
  const $match = stmt;
  switch ($match._tag) {
    case "SLet": {
      const { value } = $match;
      return hasJsxExpr(value);
    }
    case "SExpr": {
      const { value } = $match;
      return hasJsxExpr(value);
    }
    default: {
      return false;
    }
  }
}, stmts);
var emitTsModuleWith = _curry22(13, (stmts, env, types, letParams, aliases, imported, importLines, ns, jsDefs, runtimeDeps, runtimeImport, docs, bindingHooks) => {
  const declared = declaredTypeNames$(stmts, 0, _Set_fromArray10([]));
  const wanted = referencedCons(stmts, env, 0, _Set_fromArray10([]));
  const recs = withoutAmbiguousAlias$(recordAliasIndex(aliases), aliases, nullaryLocalNames$(stmts, 0, _Set_fromArray10([])));
  const typeHeader = typeHeaderFrom(stmts, aliases, recs, docs, 0);
  const body = codegenWith(stmts, imported, false, ns, jsDefs, runtimeDeps, { ...tsGenOpts(stmts, env, types, letParams, aliases, bindingHooks), docs });
  const deps0 = runtimeDepNames(stmts, imported, ns, jsDefs, runtimeDeps);
  const deps = _Str_contains4("_tuple(", body) ? _Array_append17("_tuple", deps0) : deps0;
  return ((deps) => ((runtimeLine) => ((header) => ((typeDeps) => ((typeImportLine) => concat2(`${hasJsxStmts(stmts) ? `/** @jsx h */

` : ""}${_Str_join10(`

`, filter9((part) => part !== "", [_Str_join10(`
`, header), _Str_join10(`
`, importLines), typeImportLine, runtimeLine, body]))}`, `
`))(length17(typeDeps) === 0 ? "" : `import type { ${_Str_join10(", ", _Array_sort3(typeDeps))} } from "${runtimeImport}";`))(_Array_concat11(_Str_contains4("_Curry<", `${_Str_join10(`
`, header)}
${body}`) ? ["_Curry"] : [], builtinTypeNamesFor$(declared, wanted, body, 0))))(typeHeader))(length17(deps) === 0 ? "" : `import { ${_Str_join10(", ", _Array_sort3(deps))} } from "${runtimeImport}";`))(filter9((d) => ((_v) => _v.length === 2 ? (([, alias]) => _Str_contains4(`${alias}(`, body))(_v) : d !== "add" && d !== "sub" && d !== "mul" && d !== "div" && d !== "lt" && d !== "lte" && d !== "gt" && d !== "gte" && d !== "eq" && d !== "not" || _Str_contains4(d, body))(_Str_split9(" as ", d)), deps));
});
var emitTsModule = _curry22(11, (stmts, env, types, letParams, aliases, imported, importLines, ns, jsDefs, runtimeDeps, runtimeImport) => emitTsModuleWith(stmts, env, types, letParams, aliases, imported, importLines, ns, jsDefs, runtimeDeps, runtimeImport, true, bindingHooksFor(None20)));
var freeIdsIn = (t, acc) => {
  const $match = t;
  switch ($match._tag) {
    case "TyVar": {
      const { id } = $match;
      return _Array_contains4(id, acc) ? acc : _Array_append17(id, acc);
    }
    case "TyCon": {
      const { args } = $match;
      return freeIdsInAll(args, acc);
    }
    case "TyFn": {
      const { from: fromT, to: toT } = $match;
      return freeIdsIn(toT, freeIdsIn(fromT, acc));
    }
    case "TyRecord": {
      const { row } = $match;
      return freeIdsInRow(row, acc);
    }
    case "TySingleton": {
      return acc;
    }
    case "TyOneOf": {
      const { members } = $match;
      return freeIdsInAll(members, acc);
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
var freeIdsInAll = (ts, acc) => reduce7(_curry22(2, (a, t) => freeIdsIn(t, a)), acc, ts);
var freeIdsInRow = (row, acc) => {
  const $match = row;
  switch ($match._tag) {
    case "RowExtend": {
      const { fieldType, rest } = $match;
      return freeIdsInRow(rest, freeIdsIn(fieldType, acc));
    }
    default: {
      return acc;
    }
  }
};
var lettersFor = _curry22(3, (ids, i, acc) => _Option_match20(_Array_get19(i, ids), () => acc, (id) => lettersFor(ids, i + 1, _Map_set9(id, letterAt(i), acc))));
var anyFor = (ids) => reduce7(_curry22(2, (acc, id) => _Map_set9(id, "any", acc)), new Map, ids);
var genericHeadOf = _curry22(2, (ids, names) => length17(ids) === 0 ? "" : `<${_Str_join10(", ", _Map_values3(names))}>`);
var arrowCount = (t) => {
  const $match = t;
  switch ($match._tag) {
    case "TyFn": {
      const { to: toT } = $match;
      return 1 + arrowCount(toT);
    }
    default: {
      return 0;
    }
  }
};
var hostParams = (t, arity, names, i) => i >= arity ? [] : ((_v) => _v._tag === "TyFn" ? (({ from: fromT, to: toT }) => _Array_prepend10(`${_Str_fromCode5(97 + i)}: ${tsOf(fromT, plainEnv(names))}`, hostParams(toT, arity, names, i + 1)))(_v) : [])(t);
var hostReturn = (t, arity, i) => i >= arity ? t : ((_v) => _v._tag === "TyFn" ? (({ to: toT }) => hostReturn(toT, arity, i + 1))(_v) : t)(t);
var curriedHostType = (t, arity) => {
  const ids = freeIdsIn(t, []);
  const names = lettersFor(ids, 0, new Map);
  return `${genericHeadOf(ids, names)}${reduce7(_curry22(2, (acc, p) => `(${p}) => ${acc}`), tsOf(hostReturn(t, arity, 0), plainEnv(names)), _Array_reverse(hostParams(t, arity, names, 0)))}`;
};
var flatHostType$ = (t, arity) => {
  const ids = freeIdsIn(t, []);
  const names = lettersFor(ids, 0, new Map);
  const head = genericHeadOf(ids, names);
  return arity === 0 ? `${head}${tsOf(t, plainEnv(names))}` : curriedOverloads$(head, hostParams(t, arity, names, 0), tsOf(hostReturn(t, arity, 0), plainEnv(names)));
};
var flatHostType = _curry22(2, flatHostType$);
var externDecl = (e) => {
  const t = e.scheme.ty;
  const n = arrowCount(t);
  return n >= 1 && e.curried ? `export declare const ${e.imported}: ${curriedHostType(t, n)};` : n === 0 ? `export declare const ${e.imported}: ${tsOf(t, plainEnv(anyFor(freeIdsIn(t, []))))};` : `export declare const ${e.imported}: ${flatHostType$(t, n)};`;
};
var externModuleDts = _curry22(2, (externs, aliases) => {
  const wanted = reduce7(_curry22(2, (acc, e) => consInTy(e.scheme.ty, acc)), _Set_fromArray10([]), externs);
  return concat2(_Str_join10(`
`, _Array_concat11(map14((bt) => typeDecl$(bt.name, bt.params, bt.ctors, aliases, new Map), filter9((bt) => _Set_has9(bt.name, wanted), builtinTypeDecls)), map14(externDecl, _Array_dedupeBy((e) => e.imported, externs)))), `
`);
});

import { None as None21, Some as Some21, _Array_append as _Array_append18, _Array_concat as _Array_concat12, _Array_contains as _Array_contains5, _Array_flatMap as _Array_flatMap7, _Array_get as _Array_get20, _Map_get as _Map_get12, _Map_keys as _Map_keys10, _Map_set as _Map_set10, _Map_size as _Map_size3, _Option_match as _Option_match21, _Str_codeAt as _Str_codeAt8, _Str_length as _Str_length9, _Str_startsWith as _Str_startsWith7, _curry as _curry23, _tuple as _tuple13, filter as filter10, map as map15, reduce as reduce8 } from "@mochi/compiler/runtime";
var emptyOrigins = { values: new Map, types: new Map, ctors: new Map };
var occ = (name, space, def, span, role) => ({ name, space, defPath: def.path, defStart: def.start, defEnd: def.end, start: span.start, end: span.end, role });
var locOf = (env, span) => ({ path: env.path, start: span.start, end: span.end });
var upperStart2 = (s) => _Option_match21(_Str_codeAt8(0, s), () => false, (c) => c >= 65 && c <= 90);
var parked = _Str_startsWith7("$");
var orElse = (first, second) => _Option_match21(first, () => second(), (loc) => Some21(loc));
var lookup = (env, space, name) => ((_v) => _v === "value" ? orElse(_Map_get12(name, env.locals), () => orElse(_Map_get12(name, env.top.values), () => _Map_get12(name, env.prelude.origins.values))) : _v === "type" ? orElse(_Map_get12(name, env.top.types), () => _Map_get12(name, env.prelude.origins.types)) : orElse(_Map_get12(name, env.top.ctors), () => _Map_get12(name, env.prelude.origins.ctors)))(space);
var use = (env, space, name, span) => _Option_match21(lookup(env, space, name), () => [], (def) => [occ(name, space, def, span, "use")]);
var walked = (occs, fields) => ({ occs, fields, frames: [] });
var none = (fields) => walked([], fields);
var andThen = (first, rest) => {
  const second = rest(first.fields);
  return { occs: _Array_concat12(first.occs, second.occs), fields: second.fields, frames: _Array_concat12(first.frames, second.frames) };
};
var prefixed = (occs, w) => ({ occs: _Array_concat12(occs, w.occs), fields: w.fields, frames: w.frames });
var sameLoc = (a, b) => ((_v) => _v[0]._tag === "Some" && _v[1]._tag === "Some" ? (([{ value: x }, { value: y }]) => x.start === y.start && x.end === y.end && x.path === y.path)(_v) : _v[0]._tag === "None" && _v[1]._tag === "None" ? true : false)(_tuple13(a, b));
var newBinds = (outer, inner) => reduce8(_curry23(2, (acc, name) => sameLoc(_Map_get12(name, outer.locals), _Map_get12(name, inner.locals)) || parked(name) ? acc : _Option_match21(_Map_get12(name, inner.locals), () => acc, (def) => _Map_set10(name, def, acc))), new Map, _Map_keys10(inner.locals));
var framed = (outer, inner, sp, w) => {
  const binds = newBinds(outer, inner);
  return _Map_size3(binds) === 0 ? w : { occs: w.occs, fields: w.fields, frames: _Array_append18({ start: sp.start, end: sp.end, binds }, w.frames) };
};
var touchField = (env, name, span, fields) => _Option_match21(_Map_get12(name, fields), () => {
  const def = locOf(env, span);
  return walked([occ(name, "field", def, span, "def")], _Map_set10(name, def, fields));
}, (def) => walked([occ(name, "field", def, span, "use")], fields));
var bindLocal = (env, name, span) => {
  const def = locOf(env, span);
  return { env: { path: env.path, top: env.top, prelude: env.prelude, locals: _Map_set10(name, def, env.locals) }, occ: occ(name, "value", def, span, "def") };
};
var bound = (env, occs, fields) => ({ env, occs, fields, frames: [] });
var boundWith = (env, occs, w) => ({ env, occs, fields: w.fields, frames: w.frames });
var bindName = (env, name, span, fields) => {
  const b = bindLocal(env, name, span);
  return bound(b.env, [b.occ], fields);
};
var boundThen = (first, rest) => {
  const second = rest(first.env, first.fields);
  return { env: second.env, occs: _Array_concat12(first.occs, second.occs), fields: second.fields, frames: _Array_concat12(first.frames, second.frames) };
};
var bindNames = (env, names, spans, i, fields) => ((_v) => _v[0]._tag === "Some" && _v[1]._tag === "Some" ? (([{ value: name }, { value: span }]) => boundThen(bindName(env, name, span, fields), _curry23(2, (e, fs) => bindNames(e, names, spans, i + 1, fs))))(_v) : bound(env, [], fields))(_tuple13(_Array_get20(i, names), _Array_get20(i, spans)));
var walkTypes = (env, types, i) => _Option_match21(_Array_get20(i, types), () => [], (t) => _Array_concat12(walkType(env, t), walkTypes(env, types, i + 1)));
var walkType = (env, t) => {
  const $match = t;
  switch ($match._tag) {
    case "TyName": {
      const { name, span } = $match;
      return upperStart2(name) ? use(env, "type", name, span) : [];
    }
    case "TyArrow": {
      const { from, to } = $match;
      return _Array_concat12(walkType(env, from), walkType(env, to));
    }
    case "TyApp": {
      const { ctor, args, span } = $match;
      return _Array_concat12(use(env, "type", ctor, span), walkTypes(env, args, 0));
    }
    case "TyTuple": {
      const { elems } = $match;
      return walkTypes(env, elems, 0);
    }
    case "TyList": {
      const { elem } = $match;
      return walkType(env, elem);
    }
    case "TyQual": {
      const { alias, name, nameSpan, args } = $match;
      return _Array_concat12(use(env, "type", `${alias}.${name}`, nameSpan), walkTypes(env, args, 0));
    }
    case "TyLit": {
      return [];
    }
    case "TyUnion": {
      const { members } = $match;
      return walkTypes(env, members, 0);
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
var walkAnnot = (env, annot) => _Option_match21(annot, () => [], (t) => walkType(env, t));
var bindParam2 = (env, param, fields) => ((_v) => _v._tag === "LPSpanned" && _v.param._tag === "LPName" && _v.nameSpans.length === 1 ? (({ param: { name, annot }, nameSpans: [span] }) => ((annotOccs) => parked(name) ? bound(env, annotOccs, fields) : ((b) => bound(b.env, _Array_append18(b.occ, annotOccs), fields))(bindLocal(env, name, span)))(walkAnnot(env, annot)))(_v) : _v._tag === "LPSpanned" && _v.param._tag === "LPLabeled" && _v.nameSpans.length === 1 ? (({ param: { name, annot, defaultValue }, nameSpans: [span] }) => ((annotOccs) => ((dflt) => ((before) => parked(name) ? boundWith(env, before, dflt) : ((b) => boundWith(b.env, _Array_append18(b.occ, before), dflt))(bindLocal(env, name, span)))(_Array_concat12(annotOccs, dflt.occs)))(_Option_match21(defaultValue, () => none(fields), (e) => walkExpr(env, e, fields))))(walkAnnot(env, annot)))(_v) : _v._tag === "LPSpanned" && _v.param._tag === "LPTuple" ? (({ param: { names }, nameSpans: spans }) => bindNames(env, names, spans, 0, fields))(_v) : _v._tag === "LPSpanned" && _v.param._tag === "LPRecord" ? (({ param: { fields: names }, nameSpans: spans }) => bindNames(env, names, spans, 0, fields))(_v) : _v._tag === "LPName" ? (({ annot }) => bound(env, walkAnnot(env, annot), fields))(_v) : _v._tag === "LPLabeled" ? (({ annot, defaultValue }) => ((dflt) => boundWith(env, _Array_concat12(walkAnnot(env, annot), dflt.occs), dflt))(_Option_match21(defaultValue, () => none(fields), (e) => walkExpr(env, e, fields))))(_v) : bound(env, [], fields))(param);
var bindParams = (env, params, i, fields) => _Option_match21(_Array_get20(i, params), () => bound(env, [], fields), (param) => boundThen(bindParam2(env, param, fields), _curry23(2, (e, fs) => bindParams(e, params, i + 1, fs))));
var walkPatOpt = (env, pat, fields) => _Option_match21(pat, () => bound(env, [], fields), (p) => walkPat(env, p, fields));
var walkPats = (env, pats, i, fields) => _Option_match21(_Array_get20(i, pats), () => bound(env, [], fields), (p) => boundThen(walkPat(env, p, fields), _curry23(2, (e, fs) => walkPats(e, pats, i + 1, fs))));
var walkPatFields = (env, pfs, i, fields) => _Option_match21(_Array_get20(i, pfs), () => bound(env, [], fields), (pf) => {
  const label = touchField(env, pf.label, pf.labelSpan, fields);
  return boundThen(boundThen(bound(env, label.occs, label.fields), _curry23(2, (e, fs) => walkPat(e, pf.pat, fs))), _curry23(2, (e, fs) => walkPatFields(e, pfs, i + 1, fs)));
});
var walkPat = (env, pat, fields) => {
  const $match = pat;
  switch ($match._tag) {
    case "PAs": {
      const { pat: inner, name, nameSpan } = $match;
      return boundThen(walkPat(env, inner, fields), _curry23(2, (e, fs) => bindName(e, name, nameSpan, fs)));
    }
    case "PBind": {
      const { name, span } = $match;
      return name === "_" ? bound(env, [], fields) : bindName(env, name, span, fields);
    }
    case "PCtor": {
      const { ctor, args, span } = $match;
      return boundThen(bound(env, use(env, "ctor", ctor, span), fields), _curry23(2, (e, fs) => walkPats(e, args, 0, fs)));
    }
    case "PRecord": {
      const { fields: pfs } = $match;
      return walkPatFields(env, pfs, 0, fields);
    }
    case "PTuple": {
      const { elems } = $match;
      return walkPats(env, elems, 0, fields);
    }
    case "PArr": {
      const { elems, rest } = $match;
      return boundThen(walkPats(env, elems, 0, fields), _curry23(2, (e, fs) => walkPatOpt(e, rest, fs)));
    }
    case "PList": {
      const { elems, rest } = $match;
      return boundThen(walkPats(env, elems, 0, fields), _curry23(2, (e, fs) => walkPatOpt(e, rest, fs)));
    }
    case "POr": {
      const { alts } = $match;
      return ((_v) => _v.length >= 1 ? (([first, ...rest]) => boundThen(walkPat(env, first, fields), _curry23(2, (e, fs) => {
        const uses = walkPatUsesList(e, rest, 0, fs);
        return bound(e, uses.occs, uses.fields);
      })))(_v) : _v.length === 0 ? bound(env, [], fields) : (() => {
        throw new Error("non-exhaustive match");
      })())(alts);
    }
    default: {
      return bound(env, [], fields);
    }
  }
};
var walkPatUsesList = (env, pats, i, fields) => _Option_match21(_Array_get20(i, pats), () => none(fields), (p) => andThen(walkPatUses(env, p, fields), (fs) => walkPatUsesList(env, pats, i + 1, fs)));
var walkPatUsesOpt = (env, pat, fields) => _Option_match21(pat, () => none(fields), (p) => walkPatUses(env, p, fields));
var walkPatFieldUses = (env, pfs, i, fields) => _Option_match21(_Array_get20(i, pfs), () => none(fields), (pf) => andThen(andThen(touchField(env, pf.label, pf.labelSpan, fields), (fs) => walkPatUses(env, pf.pat, fs)), (fs) => walkPatFieldUses(env, pfs, i + 1, fs)));
var walkPatUses = (env, pat, fields) => {
  const $match = pat;
  switch ($match._tag) {
    case "PAs": {
      const { pat: inner } = $match;
      return walkPatUses(env, inner, fields);
    }
    case "PCtor": {
      const { ctor, args, span } = $match;
      return prefixed(use(env, "ctor", ctor, span), walkPatUsesList(env, args, 0, fields));
    }
    case "PRecord": {
      const { fields: pfs } = $match;
      return walkPatFieldUses(env, pfs, 0, fields);
    }
    case "PTuple": {
      const { elems } = $match;
      return walkPatUsesList(env, elems, 0, fields);
    }
    case "PArr": {
      const { elems, rest } = $match;
      return andThen(walkPatUsesList(env, elems, 0, fields), (fs) => walkPatUsesOpt(env, rest, fs));
    }
    case "PList": {
      const { elems, rest } = $match;
      return andThen(walkPatUsesList(env, elems, 0, fields), (fs) => walkPatUsesOpt(env, rest, fs));
    }
    case "POr": {
      const { alts } = $match;
      return walkPatUsesList(env, alts, 0, fields);
    }
    default: {
      return none(fields);
    }
  }
};
var walkExprs = (env, exprs, i, fields) => _Option_match21(_Array_get20(i, exprs), () => none(fields), (e) => andThen(walkExpr(env, e, fields), (fs) => walkExprs(env, exprs, i + 1, fs)));
var walkSeqs = (env, elems, i, fields) => ((_v) => _v._tag === "None" ? none(fields) : _v._tag === "Some" && _v.value._tag === "SEExpr" ? (({ value: { expr: e } }) => andThen(walkExpr(env, e, fields), (fs) => walkSeqs(env, elems, i + 1, fs)))(_v) : _v._tag === "Some" && _v.value._tag === "SESpread" ? (({ value: { expr: e } }) => andThen(walkExpr(env, e, fields), (fs) => walkSeqs(env, elems, i + 1, fs)))(_v) : (() => {
  throw new Error("non-exhaustive match");
})())(_Array_get20(i, elems));
var walkInterp = (env, parts, i, fields) => ((_v) => _v._tag === "None" ? none(fields) : _v._tag === "Some" && _v.value._tag === "IPLit" ? walkInterp(env, parts, i + 1, fields) : _v._tag === "Some" && _v.value._tag === "IPExpr" ? (({ value: { expr: e } }) => andThen(walkExpr(env, e, fields), (fs) => walkInterp(env, parts, i + 1, fs)))(_v) : (() => {
  throw new Error("non-exhaustive match");
})())(_Array_get20(i, parts));
var walkRecordFields = (env, rfs, i, fields) => _Option_match21(_Array_get20(i, rfs), () => none(fields), (f) => andThen(andThen(touchField(env, f.name, f.nameSpan, fields), (fs) => walkExpr(env, f.value, fs)), (fs) => walkRecordFields(env, rfs, i + 1, fs)));
var walkEntries = (env, entries, i, fields) => _Option_match21(_Array_get20(i, entries), () => none(fields), (entry) => andThen(andThen(walkExpr(env, entry.key, fields), (fs) => walkExpr(env, entry.value, fs)), (fs) => walkEntries(env, entries, i + 1, fs)));
var walkArms = (env, arms, i, fields) => _Option_match21(_Array_get20(i, arms), () => none(fields), (arm) => {
  const pat = walkPat(env, arm.pattern, fields);
  const guard = _Option_match21(arm.guard, () => none(pat.fields), (g) => walkExpr(pat.env, g, pat.fields));
  const body = andThen(prefixed(pat.occs, guard), (fs) => walkExpr(pat.env, arm.body, fs));
  const armSpan = { start: patSpan3(arm.pattern).start, end: exprSpan3(arm.body).end };
  return andThen(framed(env, pat.env, armSpan, body), (fs) => walkArms(env, arms, i + 1, fs));
});
var walkLoopInits = (env, params, i, fields) => _Option_match21(_Array_get20(i, params), () => none(fields), (param) => andThen(walkExpr(env, param.init, fields), (fs) => walkLoopInits(env, params, i + 1, fs)));
var bindLoopParams = _curry23(4, (env, params, i, fields) => _Option_match21(_Array_get20(i, params), () => bound(env, [], fields), (param) => boundThen(bindName(env, param.name, param.nameSpan, fields), _curry23(2, (e, fs) => bindLoopParams(e, params, i + 1, fs)))));
var letRun = (e, acc) => {
  const $match = e;
  switch ($match._tag) {
    case "ELetIn": {
      const { name, nameSpan, annot, value, body } = $match;
      const $match$ = value;
      switch ($match$._tag) {
        case "ELambda": {
          return letRun(body, _Array_append18(_tuple13(name, nameSpan, annot, value), acc));
        }
        default: {
          return { binders: acc, tail: e };
        }
      }
    }
    default: {
      return { binders: acc, tail: e };
    }
  }
};
var bindRun = _curry23(4, (env, binders, i, fields) => ((_v) => _v._tag === "None" ? bound(env, [], fields) : _v._tag === "Some" ? (({ value: [name, nameSpan, ,] }) => boundThen(bindName(env, name, nameSpan, fields), _curry23(2, (e, fs) => bindRun(e, binders, i + 1, fs))))(_v) : (() => {
  throw new Error("non-exhaustive match");
})())(_Array_get20(i, binders)));
var walkRunValues = (env, binders, i, fields) => ((_v) => _v._tag === "None" ? none(fields) : _v._tag === "Some" ? (({ value: [, , annot, value] }) => andThen(prefixed(walkAnnot(env, annot), walkExpr(env, value, fields)), (fs) => walkRunValues(env, binders, i + 1, fs)))(_v) : (() => {
  throw new Error("non-exhaustive match");
})())(_Array_get20(i, binders));
var walkLetRun = (env, run, fields) => {
  const scope = bindRun(env, run.binders, 0, fields);
  return framed(env, scope.env, exprSpan3(run.tail), prefixed(scope.occs, andThen(walkRunValues(scope.env, run.binders, 0, scope.fields), (fs) => walkExpr(scope.env, run.tail, fs))));
};
var fieldNameSpan = (span, name) => ({ start: span.end - _Str_length9(name), end: span.end });
var walkFieldAccess = (env, target, name, span, fields) => {
  const nameSpan = fieldNameSpan(span, name);
  const member = ((_v) => _v._tag === "ERef" ? (({ name: ns }) => _Map_get12(`${ns}.${name}`, env.prelude.members))(_v) : None21)(target);
  return andThen(walkExpr(env, target, fields), (fs) => _Option_match21(member, () => touchField(env, name, nameSpan, fs), (def) => walked([occ(name, "value", def, nameSpan, "use")], fs)));
};
var walkExpr = (env, expr, fields) => ((_v) => _v._tag === "ERef" ? (({ name, span }) => parked(name) ? none(fields) : upperStart2(name) && lookup(env, "ctor", name)._tag !== "None" ? walked(use(env, "ctor", name, span), fields) : walked(use(env, "value", name, span), fields))(_v) : _v._tag === "EInterp" ? (({ parts }) => walkInterp(env, parts, 0, fields))(_v) : _v._tag === "ECall" && _v.fn._tag === "ERef" && _v.origin._tag === "Some" && _v.origin.value === "op" ? (({ fn: { name, span: opSpan }, args }) => ((callee) => andThen(callee, (fs) => walkExprs(env, args, 0, fs)))(_Option_match21(_Map_get12(name, env.prelude.origins.values), () => none(fields), (def) => walked([occ(name, "value", def, opSpan, "use")], fields))))(_v) : _v._tag === "ECall" ? (({ fn, args }) => andThen(walkExpr(env, fn, fields), (fs) => walkExprs(env, args, 0, fs)))(_v) : _v._tag === "ELambda" ? (({ params, body, span: sp }) => ((scope) => ((inner) => framed(env, scope.env, sp, { occs: _Array_concat12(scope.occs, inner.occs), fields: inner.fields, frames: _Array_concat12(scope.frames, inner.frames) }))(walkExpr(scope.env, body, scope.fields)))(bindParams(env, params, 0, fields)))(_v) : _v._tag === "ELetIn" ? (({ name, nameSpan, annot, value, body }) => ((_v) => _v._tag === "ELambda" ? walkLetRun(env, letRun(expr, []), fields) : ((v) => ((scope) => ((inner) => ({ occs: _Array_concat12(_Array_concat12(v.occs, _Array_concat12(walkAnnot(env, annot), scope.occs)), inner.occs), fields: inner.fields, frames: _Array_concat12(v.frames, inner.frames) }))(framed(env, scope.env, exprSpan3(body), walkExpr(scope.env, body, scope.fields))))(bindName(env, name, nameSpan, v.fields)))(walkExpr(env, value, fields)))(value))(_v) : _v._tag === "ELetBind" ? (({ param, value, body }) => ((v) => ((scope) => ((inner) => ({ occs: _Array_concat12(_Array_concat12(v.occs, scope.occs), inner.occs), fields: inner.fields, frames: _Array_concat12(_Array_concat12(v.frames, scope.frames), inner.frames) }))(framed(env, scope.env, exprSpan3(body), walkExpr(scope.env, body, scope.fields))))(bindParam2(env, param, v.fields)))(walkExpr(env, value, fields)))(_v) : _v._tag === "ELoop" ? (({ params, body }) => ((inits) => ((scope) => ((inner) => ({ occs: _Array_concat12(_Array_concat12(inits.occs, scope.occs), inner.occs), fields: inner.fields, frames: _Array_concat12(inits.frames, inner.frames) }))(framed(env, scope.env, exprSpan3(body), walkExpr(scope.env, body, scope.fields))))(bindLoopParams(env, params, 0, inits.fields)))(walkLoopInits(env, params, 0, fields)))(_v) : _v._tag === "ERecur" ? (({ args }) => walkExprs(env, args, 0, fields))(_v) : _v._tag === "EPipe" ? (({ left, right }) => andThen(walkExpr(env, left, fields), (fs) => walkExpr(env, right, fs)))(_v) : _v._tag === "EDo" ? (({ exprs }) => walkExprs(env, exprs, 0, fields))(_v) : _v._tag === "ETernary" ? (({ cond, thenE, elseE }) => walkExprs(env, [cond, thenE, elseE], 0, fields))(_v) : _v._tag === "EMatch" ? (({ scrutinee, arms }) => andThen(walkExpr(env, scrutinee, fields), (fs) => walkArms(env, arms, 0, fs)))(_v) : _v._tag === "ERecord" ? (({ fields: rfs, spread }) => _Option_match21(spread, () => walkRecordFields(env, rfs, 0, fields), (base) => andThen(walkExpr(env, base, fields), (fs) => walkRecordFields(env, rfs, 0, fs))))(_v) : _v._tag === "EField" ? (({ target, name, span }) => walkFieldAccess(env, target, name, span, fields))(_v) : _v._tag === "ETuple" ? (({ elements }) => walkExprs(env, elements, 0, fields))(_v) : _v._tag === "EArr" ? (({ elements }) => walkSeqs(env, elements, 0, fields))(_v) : _v._tag === "EList" ? (({ elements }) => walkSeqs(env, elements, 0, fields))(_v) : _v._tag === "ESet" ? (({ elements }) => walkSeqs(env, elements, 0, fields))(_v) : _v._tag === "EMap" ? (({ entries }) => walkEntries(env, entries, 0, fields))(_v) : none(fields))(expr);
var withValue = (o, name, def) => ({ values: _Map_set10(name, def, o.values), types: o.types, ctors: o.ctors });
var withType = (o, name, def) => ({ values: o.values, types: _Map_set10(name, def, o.types), ctors: o.ctors });
var withCtor = (o, name, def) => ({ values: o.values, types: o.types, ctors: _Map_set10(name, def, o.ctors) });
var topThen = (first, occs, top, fields) => ({ top, occs: _Array_concat12(first.occs, occs), fields });
var bindImport = (env, origins, acc, name, span) => ((_v) => _v[0]._tag === "Some" ? (([{ value: def }, ,]) => topThen(acc, [occ(name, "ctor", def, span, "use")], withValue(withCtor(acc.top, name, def), name, def), acc.fields))(_v) : _v[0]._tag === "None" && _v[1]._tag === "Some" ? (([, { value: def }]) => topThen(acc, [occ(name, "value", def, span, "use")], withValue(acc.top, name, def), acc.fields))(_v) : _v[0]._tag === "None" && _v[1]._tag === "None" && _v[2]._tag === "Some" ? (([, , { value: def }]) => topThen(acc, [occ(name, "type", def, span, "use")], withType(acc.top, name, def), acc.fields))(_v) : ((def) => topThen(acc, [occ(name, "value", def, span, "def")], withValue(acc.top, name, def), acc.fields))(locOf(env, span)))(_tuple13(_Map_get12(name, origins.ctors), _Map_get12(name, origins.values), _Map_get12(name, origins.types)));
var bindImports = _curry23(5, (env, origins, acc, names, i) => _Option_match21(_Array_get20(i, names), () => acc, (n) => bindImports(env, origins, bindImport(env, origins, acc, n.name, n.span), names, i + 1)));
var bindCtors = (env, acc, ctors, i) => _Option_match21(_Array_get20(i, ctors), () => acc, (c) => {
  const def = locOf(env, c.span);
  return bindCtors(env, topThen(acc, [occ(c.name, "ctor", def, c.span, "def")], withCtor(acc.top, c.name, def), acc.fields), ctors, i + 1);
});
var touchAliasFields = (env, acc, afs, i) => _Option_match21(_Array_get20(i, afs), () => acc, (f) => {
  const w = touchField(env, f.name, f.nameSpan, acc.fields);
  return touchAliasFields(env, topThen(acc, w.occs, acc.top, w.fields), afs, i + 1);
});
var bindTopValue = (env, acc, name, span) => {
  const def = locOf(env, span);
  return topThen(acc, [occ(name, "value", def, span, "def")], withValue(acc.top, name, def), acc.fields);
};
var bindTopLevels = (env, origins, stmts, i, acc) => _Option_match21(_Array_get20(i, stmts), () => acc, (stmt) => bindTopLevels(env, origins, stmts, i + 1, ((_v) => _v._tag === "SImportNs" ? (({ alias }) => bindTopValue(env, acc, alias.name, alias.span))(_v) : _v._tag === "SImport" ? (({ names }) => bindImports(env, origins, acc, names, 0))(_v) : _v._tag === "SType" ? (({ name, nameSpan, ctors, alias }) => ((def) => ((withCtors) => _Option_match21(alias, () => withCtors, (afs) => touchAliasFields(env, withCtors, afs, 0)))(bindCtors(env, topThen(acc, [occ(name, "type", def, nameSpan, "def")], withType(acc.top, name, def), acc.fields), ctors, 0)))(locOf(env, nameSpan)))(_v) : _v._tag === "SLet" ? (({ name, nameSpan }) => parked(name) ? acc : bindTopValue(env, acc, name, nameSpan))(_v) : _v._tag === "SExtern" ? (({ name, nameSpan }) => bindTopValue(env, acc, name, nameSpan))(_v) : acc)(stmt)));
var ctorFieldTypes = (ctors) => _Array_flatMap7((c) => map15((f) => f.fieldType, c.fields), ctors);
var walkStmt = (env, stmt, fields) => {
  const $match = stmt;
  switch ($match._tag) {
    case "SLet": {
      const { annot, value } = $match;
      return prefixed(walkAnnot(env, annot), walkExpr(env, value, fields));
    }
    case "SExpr": {
      const { value } = $match;
      return walkExpr(env, value, fields);
    }
    case "SExtern": {
      const { typeExpr } = $match;
      return walked(walkType(env, typeExpr), fields);
    }
    case "SType": {
      const { ctors, alias, aliasType } = $match;
      const aliasTypes = _Option_match21(alias, () => [], (afs) => map15((f) => f.fieldType, afs));
      return walked(_Array_concat12(walkTypes(env, _Array_concat12(ctorFieldTypes(ctors), aliasTypes), 0), walkAnnot(env, aliasType)), fields);
    }
    default: {
      return none(fields);
    }
  }
};
var walkStmts = (env, stmts, i, fields) => _Option_match21(_Array_get20(i, stmts), () => none(fields), (stmt) => andThen(walkStmt(env, stmt, fields), (fs) => walkStmts(env, stmts, i + 1, fs)));
var indexWith$ = (path, origins, prelude, stmts) => {
  const env0 = { path, top: emptyOrigins, prelude, locals: new Map([]) };
  const tops = bindTopLevels(env0, origins, stmts, 0, { top: emptyOrigins, occs: [], fields: new Map });
  const body = walkStmts({ path, top: tops.top, prelude, locals: new Map }, stmts, 0, tops.fields);
  return { occurrences: _Array_concat12(tops.occs, body.occs), top: tops.top, fields: body.fields, frames: body.frames };
};
var indexWith = _curry23(4, indexWith$);
var originsFrom = (path, stmts, i, acc) => ((_v) => _v._tag === "None" ? acc : _v._tag === "Some" && _v.value._tag === "SLet" && _v.value.exported === true ? (({ value: { name, nameSpan } }) => originsFrom(path, stmts, i + 1, withValue(acc, name, { path, start: nameSpan.start, end: nameSpan.end })))(_v) : _v._tag === "Some" && _v.value._tag === "SExtern" && _v.value.exported === true ? (({ value: { name, nameSpan } }) => originsFrom(path, stmts, i + 1, withValue(acc, name, { path, start: nameSpan.start, end: nameSpan.end })))(_v) : _v._tag === "Some" && _v.value._tag === "SType" && _v.value.exported === true ? (({ value: { name, nameSpan, ctors } }) => originsFrom(path, stmts, i + 1, reduce8(_curry23(2, (o, c) => {
  const at = { path, start: c.span.start, end: c.span.end };
  return withValue(withCtor(o, c.name, at), c.name, at);
}), withType(acc, name, { path, start: nameSpan.start, end: nameSpan.end }), ctors)))(_v) : _v._tag === "Some" ? originsFrom(path, stmts, i + 1, acc) : (() => {
  throw new Error("non-exhaustive match");
})())(_Array_get20(i, stmts));
var originsOf$ = (path, stmts) => originsFrom(path, stmts, 0, emptyOrigins);
var originsOf = _curry23(2, originsOf$);

import { Err as Err10, None as None24, Ok as Ok10, Some as Some24, _Array_contains as _Array_contains7, _Array_drop as _Array_drop4, _Array_find as _Array_find8, _Array_flatMap as _Array_flatMap10, _Array_get as _Array_get23, _Array_head as _Array_head7, _Array_reverse as _Array_reverse4, _Array_sort as _Array_sort4, _Array_take as _Array_take5, _Map_fromEntries as _Map_fromEntries4, _Map_get as _Map_get15, _Map_has as _Map_has10, _Map_keys as _Map_keys12, _Map_set as _Map_set12, _Map_values as _Map_values5, _Option_flatMap as _Option_flatMap5, _Option_isNone as _Option_isNone4, _Option_isSome as _Option_isSome9, _Option_map as _Option_map6, _Option_mapOr as _Option_mapOr3, _Option_match as _Option_match24, _Option_unwrapOr as _Option_unwrapOr16, _Result_flatMap as _Result_flatMap8, _Result_map as _Result_map7, _Result_match as _Result_match6, _Set_fromArray as _Set_fromArray13, _Set_has as _Set_has12, _Str_chars as _Str_chars3, _Str_codeAt as _Str_codeAt9, _Str_join as _Str_join13, _Str_length as _Str_length11, _Str_startsWith as _Str_startsWith9, _curry as _curry28, _done as _done11, _recur as _recur11, _tuple as _tuple16, abs, concat as concat5, eq as eq19, filter as filter13, floor as floor3, length as length20, map as map18, mod, reduce as reduce11, show as show13 } from "@mochi/compiler/runtime";

import { None as None22, Some as Some22, _Array_find as _Array_find6, _Array_flatMap as _Array_flatMap8, _Array_get as _Array_get21, _Array_head as _Array_head6, _Array_reverse as _Array_reverse2, _Map_delete as _Map_delete5, _Map_fromEntries as _Map_fromEntries2, _Map_get as _Map_get13, _Option_isSome as _Option_isSome8, _Option_map as _Option_map4, _Option_mapOr, _Option_match as _Option_match22, _Option_unwrapOr as _Option_unwrapOr14, _Set_add as _Set_add10, _Set_fromArray as _Set_fromArray11, _Set_has as _Set_has10, _curry as _curry24, _done as _done9, _recur as _recur9, _tuple as _tuple14, concat as concat3, eq as eq17, filter as filter11, length as length18, map as map16, reduce as reduce9, show as show11 } from "@mochi/compiler/runtime";
var spanKey2 = (sp) => `${show11(sp.start)}:${show11(sp.end)}`;
var paramName = (p) => {
  const $match = p;
  switch ($match._tag) {
    case "LPName": {
      const { name } = $match;
      return Some22(name);
    }
    case "LPSpanned": {
      const { param: inner } = $match;
      return paramName(inner);
    }
    default: {
      return None22;
    }
  }
};
var paramNames2 = (params) => _Array_flatMap8((p) => _Option_mapOr([], (n) => [n], paramName(p)), params);
var addAll = _curry24(2, (names, set) => reduce9(_curry24(2, (acc, n) => _Set_add10(n, acc)), set, names));
var patNames = (p) => {
  const $match = p;
  switch ($match._tag) {
    case "PBind": {
      const { name } = $match;
      return [name];
    }
    case "PAs": {
      const { pat: inner, name } = $match;
      return concat3([name], patNames(inner));
    }
    case "PTuple": {
      const { elems: ps } = $match;
      return _Array_flatMap8(patNames, ps);
    }
    case "PRecord": {
      const { fields: fs } = $match;
      return _Array_flatMap8((f) => patNames(f.pat), fs);
    }
    case "PCtor": {
      const { args: ps } = $match;
      return _Array_flatMap8(patNames, ps);
    }
    case "PArr": {
      const { elems: ps, rest } = $match;
      return concat3(_Array_flatMap8(patNames, ps), _Option_mapOr([], patNames, rest));
    }
    case "PList": {
      const { elems: ps, rest } = $match;
      return concat3(_Array_flatMap8(patNames, ps), _Option_mapOr([], patNames, rest));
    }
    case "POr": {
      const { alts } = $match;
      return _Option_mapOr([], patNames, _Array_head6(alts));
    }
    default: {
      return [];
    }
  }
};
var interpExprs = (parts) => _Array_flatMap8((p) => {
  const $match = p;
  switch ($match._tag) {
    case "IPExpr": {
      const { expr: x } = $match;
      return [x];
    }
    case "IPLit": {
      return [];
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
}, parts);
var withInterpExprs = (parts, xs) => (([out, ,]) => out)(reduce9(_curry24(2, (acc, p) => (([done, i]) => {
  const $match = p;
  switch ($match._tag) {
    case "IPExpr": {
      const { expr: x } = $match;
      return _tuple14(concat3(done, [IPExpr(_Option_unwrapOr14(x, _Array_get21(i, xs)))]), i + 1);
    }
    default: {
      const lit = $match;
      return _tuple14(concat3(done, [lit]), i);
    }
  }
})(acc)), _tuple14([], 0), parts));
var freeRefs$ = (e, bound) => {
  const $match = e;
  switch ($match._tag) {
    case "ERef": {
      const { name, span: sp } = $match;
      return _Set_has10(name, bound) ? [] : [_tuple14(name, sp)];
    }
    case "ECall": {
      const { fn, args, origin } = $match;
      return concat3(_Option_isSome8(origin) ? [] : freeRefs$(fn, bound), _Array_flatMap8((a) => freeRefs$(a, bound), args));
    }
    case "ELambda": {
      const { params, body } = $match;
      return freeRefs$(body, addAll(paramNames2(params), bound));
    }
    case "ELetIn": {
      const { name, value, body } = $match;
      return concat3(freeRefs$(value, ((_v) => _v._tag === "ELambda" ? addAll(letNames(e), bound) : bound)(value)), freeRefs$(body, _Set_add10(name, bound)));
    }
    case "EPipe": {
      const { left, right } = $match;
      return concat3(freeRefs$(left, bound), freeRefs$(right, bound));
    }
    case "ETernary": {
      const { cond: c, thenE: t, elseE: f } = $match;
      return concat3(concat3(freeRefs$(c, bound), freeRefs$(t, bound)), freeRefs$(f, bound));
    }
    case "EMatch": {
      const { scrutinee: scrut, arms } = $match;
      return concat3(freeRefs$(scrut, bound), _Array_flatMap8((arm) => {
        const inner = addAll(patNames(arm.pattern), bound);
        return concat3(_Option_mapOr([], (g) => freeRefs$(g, inner), arm.guard), freeRefs$(arm.body, inner));
      }, arms));
    }
    case "ERecord": {
      const { fields, spread } = $match;
      return concat3(_Array_flatMap8((f) => freeRefs$(f.value, bound), fields), _Option_mapOr([], (s) => freeRefs$(s, bound), spread));
    }
    case "EField": {
      const { target, name, span: sp } = $match;
      const $match$ = target;
      switch ($match$._tag) {
        case "ERef": {
          const { name: ns, span: nsp } = $match$;
          return _Set_has10(ns, bound) ? [] : [_tuple14(ns, nsp), _tuple14(`${ns}.${name}`, sp)];
        }
        default: {
          return freeRefs$(target, bound);
        }
      }
    }
    case "EArr": {
      const { elements: elems } = $match;
      return _Array_flatMap8((x) => freeRefs$(x, bound), elemExprs(elems));
    }
    case "ELoop": {
      const { params, body } = $match;
      return concat3(_Array_flatMap8((p) => freeRefs$(p.init, bound), params), freeRefs$(body, addAll(map16((p) => p.name, params), bound)));
    }
    case "ERecur": {
      const { args } = $match;
      return _Array_flatMap8((a) => freeRefs$(a, bound), args);
    }
    case "ETuple": {
      const { elements: es } = $match;
      return _Array_flatMap8((a) => freeRefs$(a, bound), es);
    }
    case "EDo": {
      const { exprs: es } = $match;
      return _Array_flatMap8((a) => freeRefs$(a, bound), es);
    }
    case "EInterp": {
      const { parts } = $match;
      return _Array_flatMap8((a) => freeRefs$(a, bound), interpExprs(parts));
    }
    default: {
      return [];
    }
  }
};
var freeRefs2 = _curry24(2, freeRefs$);
var elemExprs = (elems) => map16((el) => {
  const $match = el;
  switch ($match._tag) {
    case "SEExpr": {
      const { expr: x } = $match;
      return x;
    }
    case "SESpread": {
      const { expr: x } = $match;
      return x;
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
}, elems);
var mapElems = (elems, f) => map16((el) => {
  const $match = el;
  switch ($match._tag) {
    case "SEExpr": {
      const { expr: x } = $match;
      return SEExpr(f(x));
    }
    case "SESpread": {
      const { expr: x } = $match;
      return SESpread(f(x));
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
}, elems);
var zipWith = _curry24(3, (f, xs, ys) => {
  let i = 0;
  let acc = [];
  while (true) {
    const _step = ((_v) => _v[0]._tag === "Some" && _v[1]._tag === "Some" ? (([{ value: x }, { value: y }]) => _recur9(i + 1, concat3(acc, [f(x, y)])))(_v) : _done9(acc))(_tuple14(_Array_get21(i, xs), _Array_get21(i, ys)));
    if (_step._tag === "recur") {
      [i, acc] = _step.args;
      continue;
    }
    return _step.value;
  }
});
var firstRefs = (refs) => reduce9(_curry24(2, (acc, r) => (([n, ,]) => _Option_isSome8(_Array_find6((x) => (([m, ,]) => eq17(m, n))(x), acc)) ? acc : concat3(acc, [r]))(r)), [], refs);
var liftAll = (es, locals, owner, tys, st) => reduce9(_curry24(2, (acc, e) => (([done, s]) => (([e2, s2]) => _tuple14(concat3(done, [e2]), s2))(lift(e, locals, owner, tys, s)))(acc)), _tuple14([], st), es);
var liftOpt = (o, locals, owner, tys, st) => _Option_match22(o, () => _tuple14(None22, st), (e) => (([e2, s2]) => _tuple14(Some22(e2), s2))(lift(e, locals, owner, tys, st)));
var mapChildren$ = (e, f) => {
  const $match = e;
  switch ($match._tag) {
    case "ECall": {
      const { fn, args, origin, span: sp } = $match;
      return ECall(_Option_isSome8(origin) ? fn : f(fn), map16(f, args), origin, sp);
    }
    case "ELambda": {
      const { params, body, span: sp } = $match;
      return ELambda(params, f(body), sp);
    }
    case "ELetIn": {
      const { name, nameSpan: ns, annot, value, body, span: sp } = $match;
      return ELetIn(name, ns, annot, f(value), f(body), sp);
    }
    case "EPipe": {
      const { left, right, fast, span: sp } = $match;
      return EPipe(f(left), f(right), fast, sp);
    }
    case "ETernary": {
      const { cond: c, thenE: t, elseE: x, span: sp } = $match;
      return ETernary(f(c), f(t), f(x), sp);
    }
    case "EMatch": {
      const { scrutinee: scrut, arms, span: sp } = $match;
      return EMatch(f(scrut), map16((a) => ({ ...a, guard: _Option_map4(f, a.guard), body: f(a.body) }), arms), sp);
    }
    case "ERecord": {
      const { fields, spread, span: sp } = $match;
      return ERecord(map16((x) => ({ ...x, value: f(x.value) }), fields), _Option_map4(f, spread), sp);
    }
    case "EField": {
      const { target, name, optional, span: sp } = $match;
      return EField(f(target), name, optional, sp);
    }
    case "ELoop": {
      const { params, body, span: sp } = $match;
      return ELoop(map16((p) => ({ ...p, init: f(p.init) }), params), f(body), sp);
    }
    case "ERecur": {
      const { args, span: sp } = $match;
      return ERecur(map16(f, args), sp);
    }
    case "ETuple": {
      const { elements: es, span: sp } = $match;
      return ETuple(map16(f, es), sp);
    }
    case "EDo": {
      const { exprs: es, span: sp } = $match;
      return EDo(map16(f, es), sp);
    }
    case "EArr": {
      const { elements: elems, span: sp } = $match;
      return EArr(mapElems(elems, f), sp);
    }
    case "EInterp": {
      const { parts, span: sp } = $match;
      return EInterp(withInterpExprs(parts, map16(f, interpExprs(parts))), sp);
    }
    default: {
      return e;
    }
  }
};
var mapChildren = _curry24(2, mapChildren$);
var localGroup = (e) => {
  let cur = e;
  let acc = [];
  while (true) {
    const _step = ((_v) => _v._tag === "ELetIn" && _v.value._tag === "ELambda" ? (({ name, nameSpan: ns, annot, value: { params, body, span: lsp }, body: rest, span: sp }) => _recur9(rest, concat3(acc, [{ name, ns, annot, fn: { params, body, sp: lsp }, sp }])))(_v) : _done9(_tuple14(acc, cur)))(cur);
    if (_step._tag === "recur") {
      [cur, acc] = _step.args;
      continue;
    }
    return _step.value;
  }
};
var letNames = (e) => ((_v) => _v._tag === "ELetIn" && _v.value._tag === "ELambda" ? (([g, ,]) => map16((x) => x.name, g))(localGroup(e)) : _v._tag === "ELetIn" ? (({ name }) => [name])(_v) : [])(e);
var without = (names, m) => reduce9(_curry24(2, (acc, n) => _Map_delete5(n, acc)), m, names);
var callLifted = (e, renames, caps) => ((_v) => _v._tag === "ERef" ? (({ name: n, span: sp }) => _Option_match22(_Map_get13(n, renames), () => e, (l) => length18(caps) === 0 ? ERef(l, sp) : ECall(ERef(l, sp), caps, None22, sp)))(_v) : _v._tag === "ECall" && _v.fn._tag === "ERef" && _v.origin._tag === "None" ? (({ fn: { name: n, span: nsp }, args, span: sp }) => ((args2) => _Option_match22(_Map_get13(n, renames), () => ECall(ERef(n, nsp), args2, None22, sp), (l) => ECall(ERef(l, nsp), concat3(caps, args2), None22, sp)))(map16((a) => callLifted(a, renames, caps), args)))(_v) : _v._tag === "ELambda" ? (({ params, body, span: sp }) => ELambda(params, callLifted(body, without(paramNames2(params), renames), caps), sp))(_v) : _v._tag === "ELetIn" ? (({ name, nameSpan: ns, annot, value, body, span: sp }) => ((inner) => ((own) => ELetIn(name, ns, annot, callLifted(value, own, caps), callLifted(body, inner, caps), sp))(((_v) => _v._tag === "ELambda" ? inner : renames)(value)))(without(letNames(e), renames)))(_v) : _v._tag === "ELoop" ? (({ params, body, span: sp }) => ELoop(map16((p) => ({ ...p, init: callLifted(p.init, renames, caps) }), params), callLifted(body, without(map16((p) => p.name, params), renames), caps), sp))(_v) : _v._tag === "EMatch" ? (({ scrutinee: scrut, arms, span: sp }) => EMatch(callLifted(scrut, renames, caps), map16((a) => {
  const inner = without(patNames(a.pattern), renames);
  return { ...a, guard: _Option_map4((g) => callLifted(g, inner, caps), a.guard), body: callLifted(a.body, inner, caps) };
}, arms), sp))(_v) : mapChildren$(e, (x) => callLifted(x, renames, caps)))(e);
var liftFns = (fns, group, locals, owner, tys, st) => {
  const caps = filter11((r) => (([n, ,]) => _Set_has10(n, locals))(r), firstRefs(_Array_flatMap8((f) => freeRefs$(f.body, _Set_fromArray11(concat3(group, paramNames2(f.params)))), fns)));
  const capNames = map16((r) => (([n, ,]) => n)(r), caps);
  const capRefs = map16((r) => (([n, s]) => ERef(n, s))(r), caps);
  const capTys = _Array_flatMap8((r) => (([, s]) => _Option_mapOr([], (t) => [t], _Map_get13(spanKey2(s), tys)))(r), caps);
  const lamTys = _Array_flatMap8((f) => _Option_mapOr([], (t) => [t], _Map_get13(spanKey2(f.sp), tys)), fns);
  const patterned = filter11((f) => length18(paramNames2(f.params)) !== length18(f.params), fns);
  const names = reduce9(_curry24(2, (acc, _) => concat3(acc, [`${owner}#lam${show11(st.next + length18(acc))}`])), [], fns);
  const renames = _Map_fromEntries2(zipWith(_curry24(2, (g, n) => _tuple14(g, n)), group, names));
  const parts = zipWith(_curry24(2, (f, l) => ({ params: f.params, body: f.body, sp: f.sp, name: l.name, ty: l.ty })), fns, zipWith(_curry24(2, (n, t) => ({ name: n, ty: t })), names, lamTys));
  return length18(lamTys) === length18(fns) && length18(capTys) === length18(caps) && length18(patterned) === 0 ? Some22({ values: map16((p) => length18(caps) === 0 ? ERef(p.name, p.sp) : ECall(ERef(p.name, p.sp), map16((n) => ERef(n, p.sp), capNames), None22, p.sp), parts), st: reduce9(_curry24(2, (s, p) => {
    const body1 = callLifted(p.body, without(paramNames2(p.params), renames), capRefs);
    return (([body2, s2]) => {
      const ty = reduce9(_curry24(2, (acc, t) => TyFn(t, acc)), p.ty, _Array_reverse2(capTys));
      const stmt = SLet(p.name, p.sp, None22, ELambda(concat3(map16((n) => LPName(n, None22), capNames), p.params), body2, p.sp), false, None22, p.sp);
      return { next: s2.next, out: concat3(s2.out, [{ name: p.name, stmt, ty, tys }]) };
    })(lift(body1, _Set_fromArray11(concat3(capNames, paramNames2(p.params))), owner, tys, s));
  }), { next: st.next + length18(fns), out: st.out }, parts) }) : None22;
};
var liftLambda = (e, params, body, sp, locals, owner, tys, st) => _Option_match22(liftFns([{ params, body, sp }], [], locals, owner, tys, st), () => _tuple14(e, st), (r) => _tuple14(_Option_unwrapOr14(e, _Array_head6(r.values)), r.st));
var liftGroup = (e, locals, owner, tys, st) => (([group, rest]) => {
  const names = map16((g) => g.name, group);
  return _Option_match22(liftFns(map16((g) => g.fn, group), names, locals, owner, tys, st), () => _tuple14(e, st), (r) => (([rest2, st2]) => _tuple14(reduce9(_curry24(2, (acc, gv) => (([g, v]) => ELetIn(g.name, g.ns, g.annot, v, acc, g.sp))(gv)), rest2, _Array_reverse2(zipWith(_curry24(2, (g, v) => _tuple14(g, v)), group, r.values))), st2))(lift(rest, addAll(names, locals), owner, tys, r.st)));
})(localGroup(e));
var lift = (e, locals, owner, tys, st) => ((_v) => _v._tag === "ELambda" ? (({ params, body, span: sp }) => liftLambda(e, params, body, sp, locals, owner, tys, st))(_v) : _v._tag === "ECall" ? (({ fn, args, origin, span: sp }) => (([fn2, s1]) => (([args2, s2]) => _tuple14(ECall(fn2, args2, origin, sp), s2))(liftAll(args, locals, owner, tys, s1)))(lift(fn, locals, owner, tys, st)))(_v) : _v._tag === "ELetIn" && _v.value._tag === "ELambda" ? liftGroup(e, locals, owner, tys, st) : _v._tag === "ELetIn" ? (({ name, nameSpan: ns, annot, value, body, span: sp }) => (([v2, s1]) => (([b2, s2]) => _tuple14(ELetIn(name, ns, annot, v2, b2, sp), s2))(lift(body, _Set_add10(name, locals), owner, tys, s1)))(lift(value, locals, owner, tys, st)))(_v) : _v._tag === "EPipe" ? (({ left, right, fast, span: sp }) => (([l2, s1]) => (([r2, s2]) => _tuple14(EPipe(l2, r2, fast, sp), s2))(lift(right, locals, owner, tys, s1)))(lift(left, locals, owner, tys, st)))(_v) : _v._tag === "ETernary" ? (({ cond: c, thenE: t, elseE: f, span: sp }) => (([xs, s]) => ((_v) => _v.length === 3 ? (([c2, t2, f2]) => _tuple14(ETernary(c2, t2, f2, sp), s))(_v) : _tuple14(e, st))(xs))(liftAll([c, t, f], locals, owner, tys, st)))(_v) : _v._tag === "EMatch" ? (({ scrutinee: scrut, arms, span: sp }) => (([s2, st1]) => (([arms2, st2]) => _tuple14(EMatch(s2, arms2, sp), st2))(reduce9(_curry24(2, (acc, arm) => (([done, s]) => {
  const inner = addAll(patNames(arm.pattern), locals);
  return (([g2, sg]) => (([b2, sb]) => _tuple14(concat3(done, [{ pattern: arm.pattern, guard: g2, body: b2 }]), sb))(lift(arm.body, inner, owner, tys, sg)))(liftOpt(arm.guard, inner, owner, tys, s));
})(acc)), _tuple14([], st1), arms)))(lift(scrut, locals, owner, tys, st)))(_v) : _v._tag === "ERecord" ? (({ fields, spread, span: sp }) => (([vs, s1]) => (([sp2, s2]) => {
  const fields2 = zipWith(_curry24(2, (f, v) => ({ ...f, value: v })), fields, vs);
  return _tuple14(ERecord(fields2, sp2, sp), s2);
})(liftOpt(spread, locals, owner, tys, s1)))(liftAll(map16((f) => f.value, fields), locals, owner, tys, st)))(_v) : _v._tag === "EField" ? (({ target, name, optional, span: sp }) => (([t2, s]) => _tuple14(EField(t2, name, optional, sp), s))(lift(target, locals, owner, tys, st)))(_v) : _v._tag === "ELoop" ? (({ params, body, span: sp }) => (([inits, s1]) => {
  const params2 = zipWith(_curry24(2, (p, v) => ({ ...p, init: v })), params, inits);
  return (([b2, s2]) => _tuple14(ELoop(params2, b2, sp), s2))(lift(body, addAll(map16((p) => p.name, params), locals), owner, tys, s1));
})(liftAll(map16((p) => p.init, params), locals, owner, tys, st)))(_v) : _v._tag === "ERecur" ? (({ args, span: sp }) => (([args2, s]) => _tuple14(ERecur(args2, sp), s))(liftAll(args, locals, owner, tys, st)))(_v) : _v._tag === "EArr" ? (({ elements: elems, span: sp }) => (([xs, s]) => _tuple14(EArr(zipWith(_curry24(2, (el, x) => {
  const $match = el;
  switch ($match._tag) {
    case "SEExpr": {
      return SEExpr(x);
    }
    case "SESpread": {
      return SESpread(x);
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
}), elems, xs), sp), s))(liftAll(elemExprs(elems), locals, owner, tys, st)))(_v) : _v._tag === "EInterp" ? (({ parts, span: sp }) => (([xs, s]) => _tuple14(EInterp(withInterpExprs(parts, xs), sp), s))(liftAll(interpExprs(parts), locals, owner, tys, st)))(_v) : _tuple14(e, st))(e);
var liftProgram = (items) => ((r) => (([done, st]) => ({ stmts: done, lifted: st.out }))(r))(reduce9(_curry24(2, (acc, item) => (([done, st]) => ((_v) => _v._tag === "SLet" && _v.value._tag === "ELambda" ? (({ name, nameSpan: ns, annot, value: { params, body, span: lsp }, exported, doc, span: sp }) => (([b2, st2]) => _tuple14(concat3(done, [SLet(name, ns, annot, ELambda(params, b2, lsp), exported, doc, sp)]), st2))(lift(body, _Set_fromArray11(paramNames2(params)), name, item.tys, st)))(_v) : ((other) => _tuple14(concat3(done, [other]), st))(_v))(item.stmt))(acc)), _tuple14([], { next: 0, out: [] }), items));
var children = (e) => {
  const $match = e;
  switch ($match._tag) {
    case "ECall": {
      const { fn, args, origin } = $match;
      return concat3(_Option_isSome8(origin) ? [] : [fn], args);
    }
    case "ELambda": {
      const { body } = $match;
      return [body];
    }
    case "ELetIn": {
      const { value, body } = $match;
      return [value, body];
    }
    case "EPipe": {
      const { left, right } = $match;
      return [left, right];
    }
    case "ETernary": {
      const { cond: c, thenE: t, elseE: f } = $match;
      return [c, t, f];
    }
    case "EMatch": {
      const { scrutinee: scrut, arms } = $match;
      return concat3([scrut], _Array_flatMap8((arm) => concat3(_Option_mapOr([], (g) => [g], arm.guard), [arm.body]), arms));
    }
    case "ERecord": {
      const { fields, spread } = $match;
      return concat3(map16((f) => f.value, fields), _Option_mapOr([], (s) => [s], spread));
    }
    case "EField": {
      const { target } = $match;
      return [target];
    }
    case "ELoop": {
      const { params, body } = $match;
      return concat3(map16((p) => p.init, params), [body]);
    }
    case "ERecur": {
      const { args } = $match;
      return args;
    }
    case "ETuple": {
      const { elements: es } = $match;
      return es;
    }
    case "EDo": {
      const { exprs: es } = $match;
      return es;
    }
    case "EArr": {
      const { elements: elems } = $match;
      return elemExprs(elems);
    }
    case "EInterp": {
      const { parts } = $match;
      return interpExprs(parts);
    }
    default: {
      return [];
    }
  }
};
var uses = (e) => ((_v) => _v._tag === "ERef" ? (({ name }) => [_tuple14(name, -1)])(_v) : _v._tag === "ECall" && _v.fn._tag === "ERef" && _v.origin._tag === "None" ? (({ fn: { name }, args }) => concat3([_tuple14(name, length18(args))], _Array_flatMap8(uses, args)))(_v) : _v._tag === "EPipe" && _v.right._tag === "ERef" ? (({ left, right: { name } }) => concat3([_tuple14(name, 1)], uses(left)))(_v) : _v._tag === "EPipe" && _v.right._tag === "ECall" && _v.right.fn._tag === "ERef" && _v.right.origin._tag === "None" ? (({ left, right: { fn: { name }, args } }) => concat3(concat3([_tuple14(name, length18(args) + 1)], uses(left)), _Array_flatMap8(uses, args)))(_v) : _Array_flatMap8(uses, children(e)))(e);

import { None as None23, Some as Some23, _Array_contains as _Array_contains6, _Array_find as _Array_find7, _Array_flatMap as _Array_flatMap9, _Array_get as _Array_get22, _Array_reverse as _Array_reverse3, _Array_sortBy as _Array_sortBy2, _Map_fromEntries as _Map_fromEntries3, _Map_get as _Map_get14, _Map_has as _Map_has9, _Map_keys as _Map_keys11, _Map_set as _Map_set11, _Map_size as _Map_size4, _Map_values as _Map_values4, _Option_flatMap as _Option_flatMap4, _Option_isNone as _Option_isNone3, _Option_map as _Option_map5, _Option_mapOr as _Option_mapOr2, _Option_match as _Option_match23, _Option_unwrapOr as _Option_unwrapOr15, _Set_fromArray as _Set_fromArray12, _Set_has as _Set_has11, _Set_size as _Set_size4, _Str_length as _Str_length10, _Str_slice as _Str_slice6, _Str_startsWith as _Str_startsWith8, _curry as _curry27, _done as _done10, _recur as _recur10, _tuple as _tuple15, concat as concat4, filter as filter12, length as length19, map as map17, reduce as reduce10, show as show12 } from "@mochi/compiler/runtime";

import { _Str_join as _Str_join11 } from "@mochi/compiler/runtime";
var arraysSrc = _Str_join11(`
`, ['extern __wasm_len : [a] -> number = "wasm" "len"', 'extern __wasm_get : [a] -> number -> a = "wasm" "get"', 'extern __wasm_new : number -> [a] = "wasm" "new"', 'extern __wasm_set : [a] -> number -> a -> [a] = "wasm" "set"', 'extern __wasm_copy : [a] -> number -> [a] -> number -> number -> [a] = "wasm" "copy"', "let __wasm_length = xs => __wasm_len(xs)", "let __wasm_slice = (from, to, xs) => let n = to > from ? to - from : 0 in __wasm_copy(__wasm_new(n), 0, xs, from, n)", "let __wasm_cut = (k, n) => let t = k != k ? 0 : k < 0 ? ceil(k) : floor(k) in t < 0 ? (n + t < 0 ? 0 : n + t) : (t > n ? n : t)", "let __wasm_map = (f, xs) =>", "  let n = __wasm_len(xs) in", "    loop (i = 0, out = __wasm_new(n)) { i == n ? out : recur(i + 1, __wasm_set(out, i, f(__wasm_get(xs, i)))) }", "let __wasm_filter = (p, xs) =>", "  let n = __wasm_len(xs) in", "    loop (i = 0, j = 0, out = __wasm_new(n)) {", "      i == n", "        ? __wasm_slice(0, j, out)", "        : let x = __wasm_get(xs, i) in p(x) ? recur(i + 1, j + 1, __wasm_set(out, j, x)) : recur(i + 1, j, out)", "    }", "let __wasm_reduce = (f, init, xs) =>", "  let n = __wasm_len(xs) in", "    loop (i = 0, acc = init) { i == n ? acc : recur(i + 1, f(acc, __wasm_get(xs, i))) }", "let __wasm_concat = (xs, ys) =>", "  let m = __wasm_len(xs) in", "  let n = __wasm_len(ys) in", "    __wasm_copy(__wasm_copy(__wasm_new(m + n), 0, xs, 0, m), m, ys, 0, n)", "let __wasm_flatMap = (f, xs) =>", "  let parts = __wasm_map(f, xs) in", "  let n = __wasm_len(parts) in", "  let total = loop (i = 0, t = 0) { i == n ? t : recur(i + 1, t + __wasm_len(__wasm_get(parts, i))) } in", "    loop (i = 0, at = 0, out = __wasm_new(total)) {", "      i == n", "        ? out", "        : let p = __wasm_get(parts, i) in", "          let k = __wasm_len(p) in recur(i + 1, at + k, __wasm_copy(out, at, p, 0, k))", "    }", "let __wasm_reverse = xs =>", "  let n = __wasm_len(xs) in", "    loop (i = 0, out = __wasm_new(n)) { i == n ? out : recur(i + 1, __wasm_set(out, i, __wasm_get(xs, n - 1 - i))) }", "let __wasm_append = (x, xs) => let n = __wasm_len(xs) in __wasm_set(__wasm_copy(__wasm_new(n + 1), 0, xs, 0, n), n, x)", "let __wasm_prepend = (x, xs) => let n = __wasm_len(xs) in __wasm_set(__wasm_copy(__wasm_new(n + 1), 1, xs, 0, n), 0, x)", "let __wasm_take = (k, xs) => let n = __wasm_len(xs) in __wasm_slice(0, __wasm_cut(k, n), xs)", "let __wasm_drop = (k, xs) => let n = __wasm_len(xs) in __wasm_slice(__wasm_cut(k, n), n, xs)", "let __wasm_tail = xs => let n = __wasm_len(xs) in __wasm_slice(n == 0 ? 0 : 1, n, xs)", "let __wasm_head = xs => __wasm_len(xs) > 0 ? Some(__wasm_get(xs, 0)) : None", "let __wasm_find = (p, xs) =>", "  let n = __wasm_len(xs) in", "    loop (i = 0) { i == n ? None : let x = __wasm_get(xs, i) in p(x) ? Some(x) : recur(i + 1) }"]);
var globals = ["map", "filter", "reduce", "length"];
var members = ["map", "filter", "reduce", "length", "concat", "flatMap", "reverse", "append", "prepend", "take", "drop", "tail", "head", "find"];

import { _Str_join as _Str_join12 } from "@mochi/compiler/runtime";
var stringsSrc = _Str_join12(`
`, ['extern __wasm_strLen : string -> number = "wasm" "strLen"', 'extern __wasm_strCode : string -> number -> number = "wasm" "strCode"', 'extern __wasm_strSub : string -> number -> number -> string = "wasm" "strSub"', 'extern __wasm_strFrom : number -> string = "wasm" "strFrom"', "let __wasm_Str_length = s => __wasm_strLen(s)", "let __wasm_Str_codeAt = (i, s) => i >= 0 && i < __wasm_strLen(s) ? Some(__wasm_strCode(s, i)) : None", "let __wasm_Str_slice = (a, b, s) =>", "  let n = __wasm_strLen(s) in", "  let from = __wasm_cut(a, n) in", "  let to = __wasm_cut(b, n) in __wasm_strSub(s, from, to > from ? to : from)", "let __wasm_Str_fromCode = n => __wasm_strFrom((n != n || n - n != 0 ? 0 : n < 0 ? ceil(n) : floor(n)) % 65536)"]);
var members2 = ["length", "codeAt", "slice", "fromCode"];

var noSubst = { tv: new Map([]), rv: new Map([]) };
var applyTy$ = (s, t) => {
  const $match = t;
  switch ($match._tag) {
    case "TyVar": {
      const { id } = $match;
      return _Option_unwrapOr15(t, _Map_get14(id, s.tv));
    }
    case "TyCon": {
      const { name: n, args } = $match;
      return TyCon(n, map17((a) => applyTy$(s, a), args));
    }
    case "TyFn": {
      const { from: a, to: b } = $match;
      return TyFn(applyTy$(s, a), applyTy$(s, b));
    }
    case "TyRecord": {
      const { row } = $match;
      return TyRecord(applyRow(s, row));
    }
    case "TyOneOf": {
      const { members: ms } = $match;
      return TyOneOf(map17((m) => applyTy$(s, m), ms));
    }
    case "TySingleton": {
      return t;
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
var applyTy = _curry27(2, applyTy$);
var applyRow = (s, row) => {
  const $match = row;
  switch ($match._tag) {
    case "RowExtend": {
      const { label: l, fieldType: t, optional: o, rest } = $match;
      return RowExtend(l, applyTy$(s, t), o, applyRow(s, rest));
    }
    case "RowVar": {
      const { id } = $match;
      return _Option_unwrapOr15(row, _Map_get14(id, s.rv));
    }
    case "RowEmpty": {
      return row;
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
var rowParts = (row) => {
  let r = row;
  let acc = [];
  while (true) {
    {
      const $loopMatch = r;
      if ($loopMatch._tag === "RowExtend") {
        const { label, fieldType: ty, optional, rest } = $loopMatch;
        {
          const $recur0 = rest;
          const $recur1 = concat4(acc, [{ label, ty, optional }]);
          r = $recur0;
          acc = $recur1;
          continue;
        }
      }
      {
        const tail = $loopMatch;
        return _tuple15(acc, tail);
      }
    }
  }
};
var matchTy$ = (p, c, s) => ((_v) => _v[0]._tag === "TyVar" ? (([{ id }]) => Some23(_Map_has9(id, s.tv) ? s : { ...s, tv: _Map_set11(id, c, s.tv) }))(_v) : _v[0]._tag === "TyCon" && _v[1]._tag === "TyCon" ? (([{ name: n, args: ps }, { name: m, args: cs }]) => n === m && length19(ps) === length19(cs) ? (() => {
  let i = 0;
  let acc = Some23(s);
  while (true) {
    const _step = ((_v) => _v[0]._tag === "Some" && _v[1]._tag === "Some" && _v[2]._tag === "Some" ? (([{ value: a }, { value: b }, { value: sa }]) => _recur10(i + 1, matchTy$(a, b, sa)))(_v) : _done10(acc))(_tuple15(_Array_get22(i, ps), _Array_get22(i, cs), acc));
    if (_step._tag === "recur") {
      [i, acc] = _step.args;
      continue;
    }
    return _step.value;
  }
})() : None23)(_v) : _v[0]._tag === "TyFn" && _v[1]._tag === "TyFn" ? (([{ from: pa, to: pb }, { from: ca, to: cb }]) => _Option_flatMap4((s1) => matchTy$(pb, cb, s1), matchTy$(pa, ca, s)))(_v) : _v[0]._tag === "TyRecord" && _v[1]._tag === "TyRecord" ? (([{ row: pr }, { row: cr }]) => matchRow(pr, cr, s))(_v) : _v[0]._tag === "TySingleton" ? Some23(s) : _v[0]._tag === "TyOneOf" ? Some23(s) : None23)(_tuple15(p, c));
var matchTy2 = _curry27(3, matchTy$);
var matchRow = (p, c, s) => (([pfs, ptail]) => (([cfs, ctail]) => {
  const matched = reduce10(_curry27(2, (acc, f) => _Option_flatMap4((a) => _Option_flatMap4((g) => matchTy$(f.ty, g.ty, a), _Array_find7((g) => g.label === f.label, cfs)), acc)), Some23(s), pfs);
  const rest = reduce10(_curry27(2, (acc, g) => RowExtend(g.label, g.ty, g.optional, acc)), ctail, _Array_reverse3(filter12((g) => _Option_isNone3(_Array_find7((f) => f.label === g.label, pfs)), cfs)));
  const $match = ptail;
  switch ($match._tag) {
    case "RowVar": {
      const { id } = $match;
      return _Option_map5((m) => ({ ...m, rv: _Map_set11(id, rest, m.rv) }), matched);
    }
    default: {
      return matched;
    }
  }
})(rowParts(c)))(rowParts(p));
var canon = (t) => {
  const $match = t;
  switch ($match._tag) {
    case "TyCon": {
      const { name: n, args } = $match;
      return TyCon(n, map17(canon, args));
    }
    case "TyFn": {
      const { from: a, to: b } = $match;
      return TyFn(canon(a), canon(b));
    }
    case "TyRecord": {
      const { row } = $match;
      return (([fs, tail]) => TyRecord(reduce10(_curry27(2, (acc, f) => RowExtend(f.label, canon(f.ty), f.optional, acc)), tail, _Array_reverse3(_Array_sortBy2((f) => f.label, fs)))))(rowParts(row));
    }
    case "TyOneOf": {
      const { members: ms } = $match;
      return TyOneOf(map17(canon, ms));
    }
    default: {
      return t;
    }
  }
};
var maxInsts = 1024;
var fail2 = _curry27(3, (st, message, sp) => ({ ...st, errs: concat4(st.errs, [{ message, start: sp.start, end: sp.end }]) }));
var concrete = (t) => {
  const f = freeInType(t);
  return _Set_size4(f.tv) === 0 && _Set_size4(f.rv) === 0;
};
var refKey = (name, sp) => `${name}@${spanKey2(sp)}`;
var rename = (e, renames) => {
  const $match = e;
  switch ($match._tag) {
    case "ERef": {
      const { name: n, span: sp } = $match;
      return _Option_mapOr2(e, (m) => ERef(m, sp), _Map_get14(refKey(n, sp), renames));
    }
    case "EField": {
      const { target, name: n, span: sp } = $match;
      const qualified = ((_v) => _v._tag === "ERef" ? (({ name: ns }) => _Map_get14(refKey(`${ns}.${n}`, sp), renames))(_v) : None23)(target);
      return _Option_mapOr2(mapChildren(e, (x) => rename(x, renames)), (m) => ERef(m, sp), qualified);
    }
    default: {
      return mapChildren(e, (x) => rename(x, renames));
    }
  }
};
var instTable = (typed, lsp, s) => _Map_fromEntries3(map17((t) => _tuple15(spanKey2(t.span), applyTy$(s, t.ty)), filter12((t) => t.span.start >= lsp.start && t.span.end <= lsp.end, typed)));
var scheme = (ty) => ({ vars: [], rvars: [], ty, eq: [], ord: [], eqRows: [], ordRows: [] });
var walk = _curry27(6, (stmt, name, tys, generic, resolve, st) => ((_v) => _v._tag === "SLet" && _v.value._tag === "ELambda" ? (({ nameSpan: ns, value: { params, body, span: lsp }, exported, doc, span: sp }) => ((found) => ((body2) => ({ item: { stmt: SLet(name, ns, None23, ELambda(params, body2, lsp), exported, doc, sp), tys }, st: found.st }))(_Map_size4(found.renames) === 0 ? body : rename(body, found.renames)))(reduce10(_curry27(2, (acc, r) => (([g, f, rsp]) => ((_v) => _v._tag === "Some" && (({ value: t }) => concrete(t))(_v) ? (({ value: t }) => ((key) => ((_v) => _v._tag === "Some" ? (({ value: inst }) => ({ ...acc, renames: _Map_set11(refKey(g, rsp), inst, acc.renames) }))(_v) : _v._tag === "None" && _Map_size4(acc.st.insts) >= maxInsts ? { ...acc, st: fail2(acc.st, `wasm: more than ${show12(maxInsts)} instances of generic functions`, rsp) } : _v._tag === "None" ? ((inst) => _Option_match23(_Option_flatMap4((gt) => matchTy$(widenLits(gt), t, noSubst), _Map_get14(f, generic)), () => acc, (subst) => ({ renames: _Map_set11(refKey(g, rsp), inst, acc.renames), st: { ...acc.st, insts: _Map_set11(key, inst, acc.st.insts), queue: concat4(acc.st.queue, [{ name: inst, generic: f, subst }]), env: _Map_set11(inst, scheme(t), acc.st.env) } })))(`${f}#${show12(_Map_size4(acc.st.insts))}`) : (() => {
  throw new Error("non-exhaustive match");
})())(_Map_get14(key, acc.st.insts)))(`${f}:${showType(canon(t))}`))(_v) : { ...acc, st: fail2(acc.st, `wasm: unsupported type of '${g}' here (its uses must fix every type variable)`, rsp) })(_Option_map5(widenLits, _Map_get14(spanKey2(rsp), tys))))(r)), { renames: new Map, st }, _Array_flatMap9((r) => (([g, rsp]) => _Option_mapOr2([], (f) => [_tuple15(g, f, rsp)], resolve(g)))(r), freeRefs2(body, _Set_fromArray12(paramNames2(params)))))))(_v) : ((other) => ({ item: { stmt: other, tys }, st }))(_v))(stmt));
var fnsOf = (stmts, env, typed, keep) => _Array_flatMap9((s) => ((_v) => _v._tag === "SLet" && _v.value._tag === "ELambda" ? (({ name }) => ((_v) => _v._tag === "Some" && (({ value: sc }) => keep(sc))(_v) ? (({ value: sc }) => [_tuple15(name, { stmt: s, ty: sc.ty, typed })])(_v) : [])(_Map_get14(name, env)))(_v) : [])(s), stmts);
var monomorphize$ = (stmts, env, typed, lib) => {
  const spanTys = _Map_fromEntries3(map17((t) => _tuple15(spanKey2(t.span), t.ty), typed));
  const fns = _Map_fromEntries3(concat4(fnsOf(stmts, env, typed, (sc) => length19(sc.vars) + length19(sc.rvars) > 0), fnsOf(lib.stmts, lib.env, lib.typed, (_) => true)));
  const generic = _Map_fromEntries3(_Array_flatMap9((n) => _Option_mapOr2([], (f) => [_tuple15(n, f.ty)], _Map_get14(n, fns)), _Map_keys11(fns)));
  const own = _Set_fromArray12(_Array_flatMap9((s) => {
    const $match = s;
    switch ($match._tag) {
      case "SLet": {
        const { name } = $match;
        return [name];
      }
      default: {
        return [];
      }
    }
  }, stmts));
  const reserved = reduce10(_curry27(2, (st, r) => (([n, rsp]) => fail2(st, `wasm: the name '${n}' is reserved (prefix '__wasm_')`, rsp))(r)), { insts: new Map([]), queue: [], env, errs: [] }, filter12((r) => (([n, ,]) => _Str_startsWith8("__wasm_", n))(r), _Array_flatMap9((s) => {
    const $match = s;
    switch ($match._tag) {
      case "SLet": {
        const { name, value, span: sp } = $match;
        return concat4([_tuple15(name, sp)], freeRefs2(value, own));
      }
      default: {
        return [];
      }
    }
  }, stmts)));
  const resolve = (g) => _Map_has9(g, generic) ? Some23(g) : _Array_contains6(g, globals) && !_Set_has11(g, own) ? Some23(`__wasm_${g}`) : _Str_startsWith8("Array.", g) && _Array_contains6(_Str_slice6(6, _Str_length10(g), g), members) ? Some23(`__wasm_${_Str_slice6(6, _Str_length10(g), g)}`) : _Str_startsWith8("Str.", g) && _Array_contains6(_Str_slice6(4, _Str_length10(g), g), members2) ? Some23(`__wasm_Str_${_Str_slice6(4, _Str_length10(g), g)}`) : None23;
  const roots = reduce10(_curry27(2, (acc, s) => (([items, st]) => ((_v) => _v._tag === "SLet" && (({ name, exported }) => _Map_has9(name, generic))(_v) ? (({ name, exported }) => exported ? _tuple15(concat4(items, [{ stmt: s, tys: spanTys }]), st) : acc)(_v) : _v._tag === "SLet" ? (({ name }) => ((next) => _tuple15(concat4(items, [next.item]), next.st))(walk(s, name, spanTys, generic, resolve, st)))(_v) : ((other) => _tuple15(concat4(items, [{ stmt: other, tys: spanTys }]), st))(_v))(s))(acc)), _tuple15([], reserved), stmts);
  return (([items0, st0]) => {
    let i = 0;
    let items = items0;
    let st = st0;
    let instTys = [];
    while (true) {
      {
        const $loopMatch = _Array_get22(i, st.queue);
        if ($loopMatch._tag === "Some") {
          const { value: q } = $loopMatch;
          {
            const $loopMatch = _Map_get14(q.generic, fns);
            if ($loopMatch._tag === "Some") {
              const { value: f } = $loopMatch;
              {
                const tys = ((_v) => _v._tag === "SLet" && _v.value._tag === "ELambda" ? (({ value: { span: lsp } }) => instTable(f.typed, lsp, q.subst))(_v) : spanTys)(f.stmt);
                {
                  const unexported = ((_v) => _v._tag === "SLet" ? (({ name: n, nameSpan: ns, annot, value, doc, span: sp }) => SLet(n, ns, annot, value, false, doc, sp))(_v) : ((other) => other)(_v))(f.stmt);
                  {
                    const next = walk(unexported, q.name, tys, generic, resolve, st);
                    {
                      const $recur0 = i + 1;
                      const $recur1 = concat4(items, [next.item]);
                      const $recur2 = next.st;
                      const $recur3 = concat4(instTys, _Map_values4(tys));
                      i = $recur0;
                      items = $recur1;
                      st = $recur2;
                      instTys = $recur3;
                      continue;
                    }
                  }
                }
              }
            }
            if ($loopMatch._tag === "None") {
              {
                const $recur0 = i + 1;
                const $recur1 = items;
                const $recur2 = st;
                const $recur3 = instTys;
                i = $recur0;
                items = $recur1;
                st = $recur2;
                instTys = $recur3;
                continue;
              }
            }
            throw new Error("non-exhaustive match");
          }
        }
        if ($loopMatch._tag === "None") {
          return { items, env: st.env, errs: st.errs, generic: _Map_keys11(generic), instTys };
        }
        throw new Error("non-exhaustive match");
      }
    }
  })(roots);
};
var monomorphize = _curry27(4, monomorphize$);

var RF64 = { _tag: "RF64" };
var RI32 = { _tag: "RI32" };
var RStr = { _tag: "RStr" };
var RRef = (base) => ({ _tag: "RRef", base });
var RNever = { _tag: "RNever" };
var unsupportedAt = (what, sp) => [{ message: `wasm: unsupported ${what}`, start: sp.start, end: sp.end }];
var unsupported = _curry28(2, (what, sp) => Err10(unsupportedAt(what, sp)));
var sleb = (n) => {
  let rest = n;
  let acc = [];
  while (true) {
    if (rest < 64) {
      return concat5(acc, [rest]);
    } else {
      {
        const $recur0 = floor3(rest / 128);
        const $recur1 = concat5(acc, [mod(rest, 128) + 128]);
        rest = $recur0;
        acc = $recur1;
        continue;
      }
    }
  }
};
var valType = (r) => {
  const $match = r;
  switch ($match._tag) {
    case "RF64": {
      return [124];
    }
    case "RI32": {
      return [127];
    }
    case "RStr": {
      return [111];
    }
    case "RRef": {
      const { base } = $match;
      return concat5([100], sleb(base));
    }
    case "RNever": {
      return [127];
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
var orF64 = (r) => r._tag === "RNever" ? RF64 : r;
var isRef2 = (r) => {
  const $match = r;
  switch ($match._tag) {
    case "RRef": {
      return true;
    }
    default: {
      return false;
    }
  }
};
var join$2 = (a, b) => a._tag === "RNever" ? b : a;
var join2 = _curry28(2, join$2);
var block = (op, rep, body) => rep._tag === "RNever" ? concat5(concat5([op, 64], body), [11, 0]) : concat5(concat5(concat5([op], valType(rep)), body), [11]);
var uleb = (n) => {
  let rest = n;
  let acc = [];
  while (true) {
    if (rest < 128) {
      return concat5(acc, [rest]);
    } else {
      {
        const $recur0 = floor3(rest / 128);
        const $recur1 = concat5(acc, [mod(rest, 128) + 128]);
        rest = $recur0;
        acc = $recur1;
        continue;
      }
    }
  }
};
var byteScales = [1, 256, 65536, 16777216, 4294967296, 1099511627776];
var two48 = 281474976710656;
var two52 = 4503599627370496;
var infinity = 1 / 0;
var expFrac = (a) => (([m, e]) => m < 1 ? _tuple16(0, m * two52) : _tuple16(e + 1023, (m - 1) * two52))((() => {
  let m = a;
  let e = 0;
  while (true) {
    if (m >= 2) {
      {
        const $recur0 = m / 2;
        const $recur1 = e + 1;
        m = $recur0;
        e = $recur1;
        continue;
      }
    } else {
      if (m < 1 && e > -1022) {
        {
          const $recur0 = m * 2;
          const $recur1 = e - 1;
          m = $recur0;
          e = $recur1;
          continue;
        }
      } else {
        return _tuple16(m, e);
      }
    }
  }
})());
var f64Bytes = (x) => {
  const neg = x < 0 || x === 0 && 1 / x < 0;
  const a = abs(x);
  return (([biased, frac]) => concat5(map18((s) => mod(floor3(frac / s), 256), byteScales), [mod(floor3(frac / two48), 16) + mod(biased, 16) * 16, floor3(biased / 16) + (neg ? 128 : 0)]))(x !== x ? _tuple16(2047, 2251799813685248) : a === infinity ? _tuple16(2047, 0) : a === 0 ? _tuple16(0, 0) : expFrac(a));
};
var nameBytes = (s) => {
  const units = map18((c) => _Option_unwrapOr16(0, _Str_codeAt9(0, c)), _Str_chars3(s));
  return concat5(uleb(length20(units)), units);
};
var flat = (chunks) => _Array_flatMap10((c) => c, chunks);
var vec = (items) => concat5(uleb(length20(items)), flat(items));
var section = (id, content) => concat5(concat5([id], uleb(length20(content))), content);
var strImports = [{ name: "length", module: "wasm:js-string", ty: [96, 1, 111, 1, 127] }, { name: "charCodeAt", module: "wasm:js-string", ty: [96, 2, 111, 127, 1, 127] }, { name: "substring", module: "wasm:js-string", ty: [96, 3, 111, 127, 127, 1, 100, 111] }, { name: "concat", module: "wasm:js-string", ty: [96, 2, 111, 111, 1, 100, 111] }, { name: "equals", module: "wasm:js-string", ty: [96, 2, 111, 111, 1, 127] }, { name: "fromCharCode", module: "wasm:js-string", ty: [96, 1, 127, 1, 100, 111] }];
var utf8 = (s) => {
  const n = _Str_length11(s);
  let i = 0;
  let acc = [];
  while (true) {
    if (i >= n) {
      return Some24(acc);
    } else {
      {
        const c = _Option_unwrapOr16(0, _Str_codeAt9(i, s));
        {
          const d = _Option_unwrapOr16(0, _Str_codeAt9(i + 1, s));
          if (c < 128) {
            {
              const $recur0 = i + 1;
              const $recur1 = concat5(acc, [c]);
              i = $recur0;
              acc = $recur1;
              continue;
            }
          } else {
            if (c < 2048) {
              {
                const $recur0 = i + 1;
                const $recur1 = concat5(acc, [192 + floor3(c / 64), 128 + mod(c, 64)]);
                i = $recur0;
                acc = $recur1;
                continue;
              }
            } else {
              if (c >= 55296 && c < 56320 && d >= 56320 && d < 57344) {
                {
                  const p = (c - 55296) * 1024 + (d - 56320) + 65536;
                  {
                    const $recur0 = i + 2;
                    const $recur1 = concat5(acc, [240 + floor3(p / 262144), 128 + mod(floor3(p / 4096), 64), 128 + mod(floor3(p / 64), 64), 128 + mod(p, 64)]);
                    i = $recur0;
                    acc = $recur1;
                    continue;
                  }
                }
              } else {
                if (c >= 55296 && c < 57344) {
                  return None24;
                } else {
                  {
                    const $recur0 = i + 1;
                    const $recur1 = concat5(acc, [224 + floor3(c / 4096), 128 + mod(floor3(c / 64), 64), 128 + mod(c, 64)]);
                    i = $recur0;
                    acc = $recur1;
                    continue;
                  }
                }
              }
            }
          }
        }
      }
    }
  }
};
var rowFields = (row) => ((_v) => _v._tag === "RowEmpty" ? Some24([]) : _v._tag === "RowExtend" && _v.optional === false ? (({ label, fieldType: ty, rest }) => _Option_map6((fs) => concat5([_tuple16(label, ty)], fs), rowFields(rest)))(_v) : None24)(row);
var allSome = (os) => length20(filter13(_Option_isNone4, os)) === 0 ? Some24(_Array_flatMap10((o) => _Option_mapOr3([], (x) => [x], o), os)) : None24;
var recKey = (fields) => _Option_map6((ks) => `{${_Str_join13(",", ks)}}`, allSome(map18((l) => _Option_map6((k) => `${l}:${k}`, _Option_flatMap5((lk) => (([, k]) => k)(lk), _Array_find8((lk) => (([m, ,]) => m === l)(lk), fields))), _Array_sort4(map18((lk) => (([l, ,]) => l)(lk), fields)))));
var tyKey = (ty, bases) => ((_v) => _v._tag === "TyCon" && _v.name === "number" && _v.args.length === 0 ? Some24("number") : _v._tag === "TyCon" && _v.name === "bool" && _v.args.length === 0 ? Some24("bool") : _v._tag === "TyCon" && _v.name === "string" && _v.args.length === 0 ? Some24("string") : _v._tag === "TyCon" && _v.args.length === 0 && (({ name }) => _Map_has10(name, bases))(_v) ? (({ name }) => Some24(name))(_v) : _v._tag === "TyCon" && _v.name === "Array" && _v.args.length === 1 ? (({ args: [t] }) => _Option_map6((k) => `[${k}]`, tyKey(t, bases)))(_v) : _v._tag === "TyCon" && _v.args.length >= 1 ? (({ name }) => _Option_flatMap5((k) => _Map_has10(k, bases) || _Map_has10(name, bases) ? Some24(k) : None24, _Option_map6((ks) => `${name}<${_Str_join13(",", ks)}>`, allSome(map18((a) => tyKey(a, bases), tyArgs(ty))))))(_v) : _v._tag === "TyRecord" ? (({ row }) => _Option_flatMap5((fs) => recKey(map18((lt) => (([l, t]) => _tuple16(l, tyKey(t, bases)))(lt), fs)), rowFields(row)))(_v) : _v._tag === "TyFn" ? (({ from: a, to: b }) => ((_v) => _v[0]._tag === "Some" && _v[1]._tag === "Some" ? (([{ value: ka }, { value: kb }]) => Some24(`(${ka}->${kb})`))(_v) : None24)(_tuple16(tyKey(a, bases), tyKey(b, bases))))(_v) : None24)(widenLits(ty));
var repKey = (rep, names) => {
  const $match = rep;
  switch ($match._tag) {
    case "RF64": {
      return Some24("number");
    }
    case "RI32": {
      return Some24("bool");
    }
    case "RStr": {
      return Some24("string");
    }
    case "RRef": {
      const { base: i } = $match;
      return _Map_get15(i, names);
    }
    case "RNever": {
      return None24;
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
var tyArgs = (ty) => {
  const $match = ty;
  switch ($match._tag) {
    case "TyCon": {
      const { args: xs } = $match;
      return xs;
    }
    default: {
      return [];
    }
  }
};
var repOf = (ty, bases) => ((_v) => _v._tag === "TyCon" && _v.name === "number" && _v.args.length === 0 ? Some24(RF64) : _v._tag === "TyCon" && _v.name === "bool" && _v.args.length === 0 ? Some24(RI32) : _v._tag === "TyCon" && _v.name === "string" && _v.args.length === 0 ? Some24(RStr) : _v._tag === "TyCon" && _v.args.length === 0 ? (({ name }) => _Option_map6((b) => RRef(b), _Map_get15(name, bases)))(_v) : _v._tag === "TyCon" && _v.args.length >= 1 ? _Option_map6((b) => RRef(b), _Option_flatMap5((k) => _Map_get15(k, bases), tyKey(ty, bases))) : _v._tag === "TyRecord" ? _Option_map6((b) => RRef(b), _Option_flatMap5((k) => _Map_get15(k, bases), tyKey(ty, bases))) : _v._tag === "TyFn" ? _Option_map6((b) => RRef(b), _Option_flatMap5((k) => _Map_get15(k, bases), tyKey(ty, bases))) : None24)(widenLits(ty));
var recsIn = (ty, bases) => {
  const $match = widenLits(ty);
  switch ($match._tag) {
    case "TyFn": {
      const { from: a, to: b } = $match;
      return concat5(recsIn(a, bases), recsIn(b, bases));
    }
    case "TyCon": {
      const { args } = $match;
      return _Array_flatMap10((a) => recsIn(a, bases), args);
    }
    case "TyRecord": {
      const { row } = $match;
      const here = ((_v) => _v[0]._tag === "Some" && _v[1]._tag === "Some" ? (([{ value: k }, { value: fs }]) => [_tuple16(k, fs)])(_v) : [])(_tuple16(tyKey(ty, bases), rowFields(row)));
      return concat5(here, rowTys(row, bases));
    }
    default: {
      return [];
    }
  }
};
var rowTys = (row, bases) => {
  const $match = row;
  switch ($match._tag) {
    case "RowExtend": {
      const { fieldType: ty, rest } = $match;
      return concat5(recsIn(ty, bases), rowTys(rest, bases));
    }
    default: {
      return [];
    }
  }
};
var arrowsIn = (ty, bases) => {
  const $match = widenLits(ty);
  switch ($match._tag) {
    case "TyFn": {
      const { from: a, to: b } = $match;
      return concat5(concat5(_Option_mapOr3([], (k) => [{ key: k, from: a, to: b }], tyKey(ty, bases)), arrowsIn(a, bases)), arrowsIn(b, bases));
    }
    case "TyCon": {
      const { args } = $match;
      return _Array_flatMap10((a) => arrowsIn(a, bases), args);
    }
    case "TyRecord": {
      const { row } = $match;
      return rowArrows(row, bases);
    }
    default: {
      return [];
    }
  }
};
var rowArrows = (row, bases) => {
  const $match = row;
  switch ($match._tag) {
    case "RowExtend": {
      const { fieldType: ty, rest } = $match;
      return concat5(arrowsIn(ty, bases), rowArrows(rest, bases));
    }
    default: {
      return [];
    }
  }
};
var arrsIn = (ty, bases) => ((_v) => _v._tag === "TyCon" && _v.name === "Array" && _v.args.length === 1 ? (({ args: [t] }) => concat5(_Option_mapOr3([], (k) => [_tuple16(k, t)], tyKey(ty, bases)), arrsIn(t, bases)))(_v) : _v._tag === "TyFn" ? (({ from: a, to: b }) => concat5(arrsIn(a, bases), arrsIn(b, bases)))(_v) : _v._tag === "TyCon" ? (({ args }) => _Array_flatMap10((a) => arrsIn(a, bases), args))(_v) : _v._tag === "TyRecord" ? (({ row }) => rowArrs(row, bases))(_v) : [])(widenLits(ty));
var rowArrs = (row, bases) => {
  const $match = row;
  switch ($match._tag) {
    case "RowExtend": {
      const { fieldType: ty, rest } = $match;
      return concat5(arrsIn(ty, bases), rowArrs(rest, bases));
    }
    default: {
      return [];
    }
  }
};
var sigOf = (ty, arity, bases) => arity === 0 ? _Option_map6((result) => ({ params: [], result }), repOf(ty, bases)) : ((_v) => _v._tag === "TyFn" ? (({ from, to }) => _Option_flatMap5((r) => _Option_map6((s) => ({ ...s, params: concat5([r], s.params) }), sigOf(to, arity - 1, bases)), repOf(from, bases)))(_v) : None24)(ty);
var indexed = (xs) => {
  let i = 0;
  let acc = [];
  while (true) {
    {
      const $loopMatch = _Array_get23(i, xs);
      if ($loopMatch._tag === "Some") {
        const { value: x } = $loopMatch;
        {
          const $recur0 = i + 1;
          const $recur1 = concat5(acc, [_tuple16(i, x)]);
          i = $recur0;
          acc = $recur1;
          continue;
        }
      }
      if ($loopMatch._tag === "None") {
        return acc;
      }
      throw new Error("non-exhaustive match");
    }
  }
};
var paramTys = (ty, n) => n === 0 ? Some24([]) : ((_v) => _v._tag === "TyFn" ? (({ from: a, to: b }) => _Option_map6((ps) => concat5([a], ps), paramTys(b, n - 1)))(_v) : None24)(ty);
var payloadOf = (c, inst, env) => {
  const n = length20(c.fields);
  return _Option_flatMap5((sc) => _Option_flatMap5((ps) => _Option_match24(inst, () => Some24(ps), (t) => _Option_map6((sub) => map18((p) => applyTy(sub, p), ps), _Option_flatMap5((r) => matchTy2(r, t, noSubst), dropParams(sc.ty, n)))), paramTys(sc.ty, n)), _Map_get15(c.name, env));
};
var ctorOf = (c, tag, base, siblings, payload, bases) => {
  const reps = _Option_mapOr3([], (ts) => _Array_flatMap10((t) => _Option_mapOr3([], (r) => [r], repOf(t, bases)), ts), payload);
  return length20(reps) === length20(c.fields) ? Ok10({ tag, idx: base + 1 + tag, base, siblings, fields: reps }) : unsupported(`payload of '${c.name}' (only number, bool, string, closed records and variants of these)`, c.span);
};
var recType = (r) => concat5([95], vec(map18((f) => concat5(valType(f), [0]), r.fields)));
var codeType = (a) => concat5(concat5(concat5([96], vec([valType(RRef(a.clo)), valType(a.param)])), [1]), valType(a.result));
var cloType = (a) => concat5(concat5([80, 0, 95, 1], valType(RRef(a.code))), [0]);
var arrType = (a) => concat5(concat5([94], ((_v) => _v._tag === "RRef" ? (({ base: b }) => concat5([99], sleb(b)))(_v) : ((r) => valType(r))(_v))(a.elem)), [1]);
var baseType = [80, 0, 95, 1, 127, 0];
var ctorType = (c) => concat5(concat5(concat5([79, 1], uleb(c.base)), [95]), vec(concat5([[127, 0]], map18((r) => concat5(valType(r), [0]), c.fields))));
var maxVariantInsts = 256;
var maxTyNodes = 4096;
var tyBudget = (ty, budget) => budget < 1 ? budget : ((_v) => _v._tag === "TyCon" ? (({ args: xs }) => reduce11(_curry28(2, (b, x) => tyBudget(x, b)), budget - 1, xs))(_v) : _v._tag === "TyFn" ? (({ from: a, to: b }) => tyBudget(b, tyBudget(a, budget - 1)))(_v) : _v._tag === "TyRecord" ? (({ row }) => rowBudget(row, budget - 1))(_v) : budget - 1)(ty);
var rowBudget = (row, budget) => budget < 1 ? budget : ((_v) => _v._tag === "RowExtend" ? (({ fieldType: ty, rest }) => rowBudget(rest, tyBudget(ty, budget)))(_v) : budget)(row);
var instsIn = (ty, gens, keys) => {
  const $match = widenLits(ty);
  switch ($match._tag) {
    case "TyCon": {
      const { name, args: xs } = $match;
      return concat5(_Option_mapOr3([], (g) => _Option_mapOr3([], (k) => [{ key: k, ctors: g.ctors, inst: Some24(widenLits(ty)), env: g.env }], tyKey(ty, keys)), _Map_get15(name, gens)), _Array_flatMap10((a) => instsIn(a, gens, keys), xs));
    }
    case "TyFn": {
      const { from: a, to: b } = $match;
      return concat5(instsIn(a, gens, keys), instsIn(b, gens, keys));
    }
    case "TyRecord": {
      const { row } = $match;
      return rowInsts(row, gens, keys);
    }
    default: {
      return [];
    }
  }
};
var rowInsts = (row, gens, keys) => {
  const $match = row;
  switch ($match._tag) {
    case "RowExtend": {
      const { fieldType: ty, rest } = $match;
      return concat5(instsIn(ty, gens, keys), rowInsts(rest, gens, keys));
    }
    default: {
      return [];
    }
  }
};
var ctorKey = (v, c) => _Option_match24(v.inst, () => c.name, () => `${c.name}@${v.key}`);
var payloadsOf = (v) => _Array_flatMap10((c) => _Option_unwrapOr16([], payloadOf(c, v.inst, v.env)), v.ctors);
var collectTypes$ = (stmts, env, builtinEnv, types) => {
  const plain = _Array_flatMap10((s) => ((_v) => _v._tag === "SType" && _v.params.length === 0 && _v.alias._tag === "None" && _v.aliasType._tag === "None" ? (({ name, ctors }) => [{ key: name, ctors, inst: None24, env }])(_v) : [])(s), stmts);
  const gens = _Map_fromEntries4(concat5(_Array_flatMap10((s) => ((_v) => _v._tag === "SType" && _v.params.length >= 1 && _v.alias._tag === "None" && _v.aliasType._tag === "None" ? (({ name, ctors, span: sp }) => [_tuple16(name, { ctors, span: sp, env })])(_v) : [])(s), stmts), map18((d) => _tuple16(d.name, { ctors: d.ctors, span: { start: 0, end: 0 }, env: builtinEnv }), builtinDeclsFor(stmts))));
  const keys0 = reduce11(_curry28(2, (m, k) => _Map_set12(k, -1, m)), new Map, concat5(map18((v) => v.key, plain), _Map_keys12(gens)));
  return (([found, grew]) => {
    const errs = grew || length20(found) > maxVariantInsts ? unsupportedAt(grew ? `instance of a generic variant with more than ${show13(maxTyNodes)} type nodes` : `more than ${show13(maxVariantInsts)} instances of generic variants`, _Option_mapOr3({ start: 0, end: 0 }, (g) => g.span, _Option_flatMap5((t) => {
      const $match = t;
      switch ($match._tag) {
        case "TyCon": {
          const { name: n } = $match;
          return _Map_get15(n, gens);
        }
        default: {
          return None24;
        }
      }
    }, _Option_flatMap5((v) => v.inst, _Array_get23(length20(found) - 1, found))))) : [];
    const variants = concat5(plain, length20(errs) > 0 ? [] : found);
    return (([vbases, count]) => {
      const ctorTys = _Array_flatMap10((v) => payloadsOf(v), variants);
      const shapes = reduce11(_curry28(2, (acc, kf) => (([k, ,]) => _Option_isSome9(_Array_find8((x) => (([j, ,]) => j === k)(x), acc)) ? acc : concat5(acc, [kf]))(kf)), [], _Array_flatMap10((t) => recsIn(t, vbases), concat5(types, ctorTys)));
      const fnShapes = reduce11(_curry28(2, (acc, a) => _Option_isSome9(_Array_find8((x) => x.key === a.key, acc)) ? acc : concat5(acc, [a])), [], _Array_flatMap10((t) => arrowsIn(t, vbases), concat5(types, ctorTys)));
      const arrShapes = reduce11(_curry28(2, (acc, kt) => (([k, ,]) => _Option_isSome9(_Array_find8((x) => (([j, ,]) => j === k)(x), acc)) ? acc : concat5(acc, [kt]))(kt)), [], _Array_flatMap10((t) => arrsIn(t, vbases), concat5(types, ctorTys)));
      const fnBase = count + length20(shapes);
      const arrBase = fnBase + 2 * length20(fnShapes);
      const rbases = reduce11(_curry28(2, (m, ik) => (([i, kf]) => (([k, ,]) => _Map_set12(k, count + i, m))(kf))(ik)), vbases, indexed(shapes));
      const abases = reduce11(_curry28(2, (m, ia) => (([i, a]) => _Map_set12(a.key, fnBase + 2 * i + 1, m))(ia)), rbases, indexed(fnShapes));
      const bases = reduce11(_curry28(2, (m, ik) => (([i, kt]) => (([k, ,]) => _Map_set12(k, arrBase + i, m))(kt))(ik)), abases, indexed(arrShapes));
      const arrList = map18((ik) => (([i, kt]) => (([, t]) => ({ idx: arrBase + i, elem: _Option_unwrapOr16(RNever, repOf(t, bases)) }))(kt))(ik), indexed(arrShapes));
      const arrowList = map18((ia) => (([i, a]) => ({ clo: fnBase + 2 * i + 1, code: fnBase + 2 * i, param: _Option_unwrapOr16(RNever, repOf(a.from, bases)), result: _Option_unwrapOr16(RNever, repOf(a.to, bases)) }))(ia), indexed(fnShapes));
      const recList = map18((ik) => (([i, kf]) => (([k, fs]) => {
        const labels = _Array_sort4(map18((lt) => (([l, ,]) => l)(lt), fs));
        return _tuple16(k, { idx: count + i, labels, fields: _Array_flatMap10((l) => _Option_mapOr3([], (r) => [r], _Option_flatMap5((lt) => (([, t]) => repOf(t, bases))(lt), _Array_find8((lt) => (([m, ,]) => m === l)(lt), fs))), labels) });
      })(kf))(ik), indexed(shapes));
      const made = _Array_flatMap10((v) => {
        const base = _Option_unwrapOr16(0, _Map_get15(v.key, bases));
        return map18((tc) => (([tag, c]) => _tuple16(ctorKey(v, c), ctorOf(c, tag, base, length20(v.ctors), payloadOf(c, v.inst, v.env), bases)))(tc), indexed(v.ctors));
      }, variants);
      const ctors = _Map_fromEntries4(_Array_flatMap10((nc) => (([name, r]) => _Result_match6(r, () => [], (c) => [_tuple16(name, c)]))(nc), made));
      return { ctors, recs: _Map_fromEntries4(recList), arrows: _Map_fromEntries4(map18((a) => _tuple16(a.clo, a), arrowList)), arrs: _Map_fromEntries4(map18((a) => _tuple16(a.idx, a), arrList)), bases, names: _Map_fromEntries4(_Array_flatMap10((k) => _Option_mapOr3([], (i) => [_tuple16(i, k)], _Map_get15(k, bases)), _Map_keys12(bases))), types: concat5(concat5(concat5(_Array_flatMap10((v) => concat5([baseType], _Array_flatMap10((c) => _Option_mapOr3([], (x) => [ctorType(x)], _Map_get15(ctorKey(v, c), ctors)), v.ctors)), variants), map18((kr) => (([, r]) => recType(r))(kr), recList)), _Array_flatMap10((a) => [codeType(a), cloType(a)], arrowList)), map18(arrType, arrList)), errs: concat5(errs, _Array_flatMap10((nc) => (([, r]) => errsOf(r))(nc), made)), capped: length20(errs) > 0 };
    })((() => {
      let i = 0;
      let next = 0;
      let acc = new Map;
      while (true) {
        {
          const $loopMatch = _Array_get23(i, variants);
          if ($loopMatch._tag === "Some") {
            const { value: v } = $loopMatch;
            {
              const $recur0 = i + 1;
              const $recur1 = next + 1 + length20(v.ctors);
              const $recur2 = _Map_set12(v.key, next, acc);
              i = $recur0;
              next = $recur1;
              acc = $recur2;
              continue;
            }
          }
          if ($loopMatch._tag === "None") {
            return _tuple16(acc, next);
          }
          throw new Error("non-exhaustive match");
        }
      }
    })());
  })((() => {
    let pool = concat5(types, _Array_flatMap10(payloadsOf, plain));
    let keys = keys0;
    let acc = [];
    while (true) {
      {
        const fresh = _Map_values5(reduce11(_curry28(2, (m, v) => _Map_has10(v.key, keys) || _Map_has10(v.key, m) ? m : _Map_set12(v.key, v, m)), new Map, _Array_flatMap10((t) => instsIn(t, gens, keys), pool)));
        if (length20(fresh) === 0 || length20(acc) > maxVariantInsts) {
          return _tuple16(acc, false);
        } else {
          {
            const next = _Array_flatMap10(payloadsOf, fresh);
            if (_Option_isSome9(_Array_find8((t) => tyBudget(t, maxTyNodes) < 1, next))) {
              return _tuple16(concat5(acc, fresh), true);
            } else {
              {
                const $recur0 = next;
                const $recur1 = reduce11(_curry28(2, (m, v) => _Map_set12(v.key, -1, m)), keys, fresh);
                const $recur2 = concat5(acc, fresh);
                pool = $recur0;
                keys = $recur1;
                acc = $recur2;
                continue;
              }
            }
          }
        }
      }
    }
  })());
};
var collectTypes = _curry28(4, collectTypes$);
var paramName2 = (p) => {
  const $match = p;
  switch ($match._tag) {
    case "LPName": {
      const { name } = $match;
      return Some24(name);
    }
    case "LPSpanned": {
      const { param: inner } = $match;
      return paramName2(inner);
    }
    default: {
      return None24;
    }
  }
};
var stmtKind = (s) => {
  const $match = s;
  switch ($match._tag) {
    case "SLet": {
      return "top-level value (only functions)";
    }
    case "SType": {
      return "type declaration";
    }
    case "SExtern": {
      return "extern";
    }
    case "SImport": {
      return "import";
    }
    case "SImportNs": {
      return "import";
    }
    case "SExpr": {
      return "top-level expression";
    }
    case "SError": {
      return "syntax error";
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
var exprKind = (e) => ((_v) => _v._tag === "EUnit" ? "unit" : _v._tag === "ELambda" ? "lambda with a parameter pattern" : _v._tag === "EField" && _v.optional === true ? "optional field access" : _v._tag === "ETuple" ? "tuple" : _v._tag === "EDo" ? "do block" : "expression")(e);
var fnOf = (name, params, body, exported, index, env, bases, tys, sp) => {
  const names = _Array_flatMap10((p) => _Option_mapOr3([], (n) => [n], paramName2(p)), params);
  return length20(params) === 0 ? unsupported(`nullary function '${name}'`, sp) : length20(names) !== length20(params) ? unsupported(`parameter pattern in '${name}'`, sp) : ((_v) => _v._tag === "Some" && (({ value: sig }) => exported && length20(filter13(isRef2, concat5([sig.result], sig.params))) > 0)(_v) ? (({ value: sig }) => unsupported(`variant, record, array or function in the signature of exported '${name}' (exports take number, bool and string)`, sp))(_v) : _v._tag === "Some" ? (({ value: sig }) => Ok10({ name, index, sig, params: names, body, exported, tys }))(_v) : _v._tag === "None" ? unsupported(`type of '${name}' (only number, bool, string, closed records and variants of these, monomorphic)`, sp) : (() => {
    throw new Error("non-exhaustive match");
  })())(_Option_flatMap5((s) => sigOf(s.ty, length20(names), bases), _Map_get15(name, env)));
};
var collectFns = _curry28(5, (items, env, bases, first, exportable) => reduce11(_curry28(2, (acc, item) => ((_v) => _v._tag === "SLet" && _v.value._tag === "ELambda" ? (({ name, value: { params, body }, exported, span: sp }) => _Result_match6(fnOf(name, params, body, exported && exportable, first + length20(acc.fns), env, bases, item.tys, sp), (es) => ({ ...acc, errs: concat5(acc.errs, es), failed: concat5(acc.failed, [name]) }), (f) => ({ ...acc, fns: concat5(acc.fns, [f]) })))(_v) : _v._tag === "SType" ? acc : ((other) => ({ ...acc, errs: concat5(acc.errs, unsupportedAt(stmtKind(other), stmtSpan(other))) }))(_v))(item.stmt)), { fns: [], errs: [], failed: [] }, items));
var errsOf = (r) => _Result_match6(r, (es) => es, () => []);
var extraOr = _curry28(2, (r, fallback) => _Result_match6(r, () => fallback, (g) => g.extra));
var both = _curry28(3, (ra, rb, build) => ((_v) => _v[0]._tag === "Ok" && _v[1]._tag === "Ok" ? (([{ value: a }, { value: b }]) => Ok10(build(a, b)))(_v) : Err10(concat5(errsOf(ra), errsOf(rb))))(_tuple16(ra, rb)));
var setAll = (slots) => _Array_flatMap10((s) => concat5([33], uleb(s)), _Array_reverse4(slots));
var genSeq = (ctx, es, extra0) => {
  const inner = { ...ctx, tail: false };
  return (([seq, errs]) => ((_v) => _v.length === 0 ? Ok10(seq) : Err10(errs))(errs))(reduce11(_curry28(2, (acc, e) => (([s, errs]) => _Result_match6(gen(inner, e, s.extra), (more) => _tuple16(s, concat5(errs, more)), (g) => _tuple16({ codes: concat5(s.codes, [g.code]), reps: concat5(s.reps, [g.rep]), extra: g.extra }, errs)))(acc)), _tuple16({ codes: [], reps: [], extra: extra0 }, []), es));
};
var binOp = (name, rep) => ((_v) => _v[0] === "add" && _v[1]._tag === "RF64" ? Some24(_tuple16(160, RF64)) : _v[0] === "sub" && _v[1]._tag === "RF64" ? Some24(_tuple16(161, RF64)) : _v[0] === "mul" && _v[1]._tag === "RF64" ? Some24(_tuple16(162, RF64)) : _v[0] === "div" && _v[1]._tag === "RF64" ? Some24(_tuple16(163, RF64)) : _v[0] === "lt" && _v[1]._tag === "RF64" ? Some24(_tuple16(99, RI32)) : _v[0] === "gt" && _v[1]._tag === "RF64" ? Some24(_tuple16(100, RI32)) : _v[0] === "lte" && _v[1]._tag === "RF64" ? Some24(_tuple16(101, RI32)) : _v[0] === "gte" && _v[1]._tag === "RF64" ? Some24(_tuple16(102, RI32)) : _v[0] === "eq" && _v[1]._tag === "RF64" ? Some24(_tuple16(97, RI32)) : _v[0] === "eq" && _v[1]._tag === "RI32" ? Some24(_tuple16(70, RI32)) : None24)(_tuple16(name, rep));
var structNew = (idx) => concat5([251, 0], uleb(idx));
var structGet = (idx, field) => concat5(concat5([251, 2], uleb(idx)), uleb(field));
var refCast = (idx) => concat5([251, 22], sleb(idx));
var arrNewFixed = (idx, n) => concat5(concat5([251, 8], uleb(idx)), uleb(n));
var arrNewDefault = (idx) => concat5([251, 7], uleb(idx));
var arrGet = (a) => concat5(concat5([251, 11], uleb(a.idx)), isRef2(a.elem) ? [212] : []);
var arrSet = (idx) => concat5([251, 14], uleb(idx));
var arrLen = [251, 15];
var arrCopy = (idx) => concat5(concat5([251, 17], uleb(idx)), uleb(idx));
var toI32 = [252, 3];
var toF64 = [184];
var get = (slot) => concat5([32], uleb(slot));
var tee = (slot) => concat5([34], uleb(slot));
var arrOf2 = (ctx, rep) => {
  const $match = rep;
  switch ($match._tag) {
    case "RRef": {
      const { base: i } = $match;
      return _Map_get15(i, ctx.arrs);
    }
    default: {
      return None24;
    }
  }
};
var arrAt = (ctx, sp) => _Option_flatMap5((r) => arrOf2(ctx, r), _Option_flatMap5((t) => repOf(t, ctx.bases), _Map_get15(spanKey2(sp), ctx.tys)));
var concatArrs = (ctx, a, ca, cb, extra) => {
  const sa = ctx.base + length20(extra);
  const sb = sa + 1;
  const d = sa + 2;
  return { code: concat5(concat5(concat5(concat5(concat5(concat5(concat5(concat5(concat5(concat5(concat5(concat5(concat5(concat5(concat5(concat5(concat5(concat5(concat5(concat5(concat5(concat5(concat5(concat5(ca, cb), setAll([sa, sb])), get(sa)), arrLen), get(sb)), arrLen), [106]), arrNewDefault(a.idx)), tee(d)), [65, 0]), get(sa)), [65, 0]), get(sa)), arrLen), arrCopy(a.idx)), get(d)), get(sa)), arrLen), get(sb)), [65, 0]), get(sb)), arrLen), arrCopy(a.idx)), get(d)), rep: RRef(a.idx), extra: concat5(extra, [RRef(a.idx), RRef(a.idx), RRef(a.idx)]) };
};
var genArr = (ctx, elems, extra, sp) => _Option_match24(arrAt(ctx, sp), () => unsupported("array (only arrays of number, bool, string, closed records, variants, functions and arrays)", sp), (a) => {
  const parts = reduce11(_curry28(2, (acc, el) => ((_v) => _v[0]._tag === "SEExpr" && _v[1]._tag === "Some" && _v[1].value._tag === "Ok" ? (([{ expr: x }, { value: { value: run } }]) => concat5(_Array_take5(length20(acc) - 1, acc), [Ok10(concat5(run, [x]))]))(_v) : _v[0]._tag === "SEExpr" ? (([{ expr: x }]) => concat5(acc, [Ok10([x])]))(_v) : _v[0]._tag === "SESpread" ? (([{ expr: x }]) => concat5(acc, [Err10(x)]))(_v) : (() => {
    throw new Error("non-exhaustive match");
  })())(_tuple16(el, _Array_get23(length20(acc) - 1, acc)))), [], elems);
  const inner = { ...ctx, tail: false };
  const one = _curry28(2, (part, ex) => _Result_match6(part, (x) => gen(inner, x, ex), (xs) => _Result_map7((q) => ({ code: concat5(flat(q.codes), arrNewFixed(a.idx, length20(xs))), rep: RRef(a.idx), extra: q.extra }), genSeq(inner, xs, ex))));
  return ((_v) => _v.length === 0 ? Ok10({ code: arrNewFixed(a.idx, 0), rep: RRef(a.idx), extra }) : _v.length >= 1 ? (([first, ...rest]) => _Result_flatMap8((g0) => reduce11(_curry28(2, (acc, part) => _Result_flatMap8((g) => _Result_flatMap8((h) => Ok10(concatArrs(ctx, a, g.code, h.code, h.extra)), one(part, g.extra)), acc)), Ok10(g0), rest), one(first, extra)))(_v) : (() => {
    throw new Error("non-exhaustive match");
  })())(parts);
});
var genIntrinsic = _curry28(4, (ctx, name, s, sp) => {
  const slot = ctx.base + length20(s.extra);
  const firstArr = _Option_flatMap5((r) => arrOf2(ctx, r), _Array_head7(s.reps));
  return ((_v) => _v[0] === "__wasm_len" && _v[1].length === 1 ? (([, [xs]]) => Ok10({ code: concat5(concat5(xs, arrLen), toF64), rep: RF64, extra: s.extra }))(_v) : _v[0] === "__wasm_get" && _v[1].length === 2 && _v[2]._tag === "Some" ? (([, [xs, i], { value: a }]) => Ok10({ code: concat5(concat5(concat5(xs, i), toI32), arrGet(a)), rep: a.elem, extra: s.extra }))(_v) : _v[0] === "__wasm_new" && _v[1].length === 1 ? (([, [n]]) => _Option_match24(arrAt(ctx, sp), () => unsupported(`array type of '${name}'`, sp), (a) => Ok10({ code: concat5(concat5(n, toI32), arrNewDefault(a.idx)), rep: RRef(a.idx), extra: s.extra })))(_v) : _v[0] === "__wasm_set" && _v[1].length === 3 && _v[2]._tag === "Some" ? (([, [xs, i, v], { value: a }]) => Ok10({ code: concat5(concat5(concat5(concat5(concat5(concat5(xs, tee(slot)), i), toI32), v), arrSet(a.idx)), get(slot)), rep: RRef(a.idx), extra: concat5(s.extra, [RRef(a.idx)]) }))(_v) : _v[0] === "__wasm_copy" && _v[1].length === 5 && _v[2]._tag === "Some" ? (([, [dst, at, src, from, n], { value: a }]) => Ok10({ code: concat5(concat5(concat5(concat5(concat5(concat5(concat5(concat5(concat5(concat5(dst, tee(slot)), at), toI32), src), from), toI32), n), toI32), arrCopy(a.idx)), get(slot)), rep: RRef(a.idx), extra: concat5(s.extra, [RRef(a.idx)]) }))(_v) : _v[0] === "__wasm_strLen" && _v[1].length === 1 ? (([, [x]]) => strCall(ctx, "length", x, toF64, RF64, s.extra, sp))(_v) : _v[0] === "__wasm_strCode" && _v[1].length === 2 ? (([, [x, i]]) => strCall(ctx, "charCodeAt", concat5(concat5(x, i), toI32), toF64, RF64, s.extra, sp))(_v) : _v[0] === "__wasm_strSub" && _v[1].length === 3 ? (([, [x, a, b]]) => strCall(ctx, "substring", concat5(concat5(concat5(concat5(x, a), toI32), b), toI32), [], RStr, s.extra, sp))(_v) : _v[0] === "__wasm_strFrom" && _v[1].length === 1 ? (([, [n]]) => strCall(ctx, "fromCharCode", concat5(n, toI32), [], RStr, s.extra, sp))(_v) : unsupported(`intrinsic '${name}'`, sp))(_tuple16(name, s.codes, firstArr));
});
var strCall = (ctx, name, code, after, rep, extra, sp) => _Option_match24(_Map_get15(name, ctx.imports), () => unsupported(`string operation '${name}' (import missing)`, sp), (i) => Ok10({ code: concat5(concat5(concat5(code, [16]), uleb(i)), after), rep, extra }));
var strConst = (ctx, v) => _Option_map6((g) => concat5([35], uleb(g)), _Map_get15(v, ctx.strs));
var mathOp = (name) => ((_v) => _v === "floor" ? Some24(156) : _v === "ceil" ? Some24(155) : _v === "abs" ? Some24(153) : None24)(name);
var ctorAt = (ctx, name, rep) => {
  const $match = rep;
  switch ($match._tag) {
    case "RRef": {
      const { base: b } = $match;
      return _Option_match24(_Option_flatMap5((k) => _Map_get15(`${name}@${k}`, ctx.ctors), _Map_get15(b, ctx.names)), () => ((_v) => _v._tag === "Some" && (({ value: c }) => c.base === b)(_v) ? (({ value: c }) => Some24(c))(_v) : None24)(_Map_get15(name, ctx.ctors)), (c) => Some24(c));
    }
    default: {
      return None24;
    }
  }
};
var repAt = (ctx, sp) => _Option_unwrapOr16(RNever, _Option_flatMap5((t) => repOf(t, ctx.bases), _Map_get15(spanKey2(sp), ctx.tys)));
var newCtor = (c, payload, extra) => ({ code: concat5(concat5(concat5([65], sleb(c.tag)), payload), structNew(c.idx)), rep: RRef(c.base), extra });
var callOp = (ctx, f) => concat5([ctx.tail ? 18 : 16], uleb(f.index));
var genOp = (ctx, op, args, extra, sp) => ((_v) => _v[0] === "and" && _v[1].length === 2 ? (([, [a, b]]) => ((ga) => ((gb) => both(ga, gb, _curry28(2, (x, y) => ({ code: concat5(concat5(concat5(x.code, [4, 127]), y.code), [5, 65, 0, 11]), rep: RI32, extra: y.extra }))))(gen({ ...ctx, tail: false, depth: ctx.depth + 1 }, b, extraOr(ga, extra))))(gen({ ...ctx, tail: false }, a, extra)))(_v) : _v[0] === "or" && _v[1].length === 2 ? (([, [a, b]]) => ((ga) => ((gb) => both(ga, gb, _curry28(2, (x, y) => ({ code: concat5(concat5(concat5(x.code, [4, 127, 65, 1, 5]), y.code), [11]), rep: RI32, extra: y.extra }))))(gen({ ...ctx, tail: false, depth: ctx.depth + 1 }, b, extraOr(ga, extra))))(gen({ ...ctx, tail: false }, a, extra)))(_v) : _v[0] === "negate" && _v[1].length === 1 ? (([, [a]]) => _Result_flatMap8((ga) => Ok10({ code: concat5(ga.code, [154]), rep: RF64, extra: ga.extra }), gen({ ...ctx, tail: false }, a, extra)))(_v) : _v[0] === "not" && _v[1].length === 1 ? (([, [a]]) => _Result_flatMap8((ga) => Ok10({ code: concat5(ga.code, [69]), rep: RI32, extra: ga.extra }), gen({ ...ctx, tail: false }, a, extra)))(_v) : _v[0] === "mod" && _v[1].length === 2 ? _Result_flatMap8((s) => _Option_match24(_Map_get15("floorMod", ctx.rt), () => unsupported("operator 'mod' (runtime helper missing)", sp), (f) => Ok10({ code: concat5(flat(s.codes), callOp(ctx, f)), rep: RF64, extra: s.extra })), genSeq(ctx, args, extra)) : _v[0] === "concat" && _v[1].length === 2 ? _Result_flatMap8((s) => ((rep) => ((_v) => _v[0].length === 2 && _v[1]._tag === "Some" ? (([[ca, cb], { value: a }]) => Ok10(concatArrs(ctx, a, ca, cb, s.extra)))(_v) : rep._tag === "RStr" ? strCall(ctx, "concat", flat(s.codes), [], RStr, s.extra, sp) : unsupported("operator 'concat' (only on arrays and strings)", sp))(_tuple16(s.codes, arrOf2(ctx, rep))))(reduce11(join2, RNever, s.reps)), genSeq(ctx, args, extra)) : _v[0] === "eq" && _v[1].length === 2 && argsRep(ctx, args)._tag === "RStr" ? _Result_flatMap8((s) => strCall(ctx, "equals", flat(s.codes), [], RI32, s.extra, sp), genSeq(ctx, args, extra)) : _v[1].length === 2 ? _Result_flatMap8((s) => ((_v) => _v._tag === "Some" ? (({ value: [code, rep] }) => Ok10({ code: concat5(flat(s.codes), [code]), rep, extra: s.extra }))(_v) : _v._tag === "None" ? unsupported(`operator '${op}'`, sp) : (() => {
  throw new Error("non-exhaustive match");
})())(binOp(op, orF64(reduce11(join2, RNever, s.reps)))), genSeq(ctx, args, extra)) : unsupported(`operator '${op}'`, sp))(_tuple16(op, args));
var argsRep = (ctx, args) => reduce11(join2, RNever, map18((a) => repAt(ctx, exprSpan3(a)), args));
var genCall = (ctx, name, args, extra, sp) => {
  const s = genSeq(ctx, args, extra);
  const bound = _Map_has10(name, ctx.scope) || _Map_has10(name, ctx.fns) || _Set_has12(name, ctx.failed);
  return ((_v) => _v._tag === "None" && (!bound && _Str_startsWith9("__wasm_", name)) ? _Result_flatMap8((ok) => genIntrinsic(ctx, name, ok, sp), s) : _v._tag === "None" && (!bound && _Option_isSome9(mathOp(name)) && length20(args) === 1) ? _Result_flatMap8((ok) => ((_v) => _v[0]._tag === "Some" && _v[1].length === 1 && _v[1][0]._tag === "RF64" ? (([{ value: op }]) => Ok10({ code: concat5(flat(ok.codes), [op]), rep: RF64, extra: ok.extra }))(_v) : unsupported(`call to '${name}' (only on a number)`, sp))(_tuple16(mathOp(name), ok.reps)), s) : _v._tag === "Some" && (({ value: c }) => length20(args) === length20(c.fields))(_v) ? (({ value: c }) => _Result_map7((ok) => newCtor(c, flat(ok.codes), ok.extra), s))(_v) : _v._tag === "Some" ? Err10(concat5(unsupportedAt(`partial application of constructor '${name}'`, sp), errsOf(s))) : _v._tag === "None" ? genFnCall(ctx, name, args, s, sp) : (() => {
    throw new Error("non-exhaustive match");
  })())(bound ? None24 : ctorAt(ctx, name, repAt(ctx, sp)));
};
var genFnCall = _curry28(5, (ctx, name, args, s, sp) => _Option_match24(_Map_get15(name, ctx.scope), () => _Option_match24(_Map_get15(name, ctx.fns), () => Err10(concat5(_Set_has12(name, ctx.failed) ? [] : unsupportedAt(`call to '${name}' (only functions of this module and closures)`, sp), errsOf(s))), (f) => {
  const n = length20(f.sig.params);
  return ((_v) => _v._tag === "Ok" && (({ value: ok }) => length20(args) < n)(_v) ? (({ value: ok }) => genPap(ctx, f, ok, sp))(_v) : _v._tag === "Ok" && (({ value: ok }) => length20(args) === n)(_v) ? (({ value: ok }) => Ok10({ code: concat5(flat(ok.codes), callOp(ctx, f)), rep: f.sig.result, extra: ok.extra }))(_v) : _v._tag === "Ok" ? (({ value: ok }) => ((rest) => genApply(ctx, concat5(concat5(concat5(flat(_Array_take5(n, ok.codes)), rest.code), [16]), uleb(f.index)), f.sig.result, rest.gets, rest.extra, sp))(stash(ctx, _Array_drop4(n, ok.codes), _Array_drop4(n, ok.reps), ok.extra)))(_v) : _v._tag === "Err" ? (({ error: es }) => Err10(es))(_v) : (() => {
    throw new Error("non-exhaustive match");
  })())(s);
}), (l) => _Result_flatMap8((ok) => applyAll(ctx, concat5([32], uleb(l.slot)), l.rep, ok, sp), s)));
var genPap = _curry28(4, (ctx, f, s, sp) => {
  const k = length20(s.codes);
  return ((_v) => _v._tag === "Some" ? (({ value: [stub, env, clo] }) => Ok10({ code: concat5(concat5(concat5([210], uleb(stub)), flat(s.codes)), structNew(env)), rep: RRef(clo), extra: s.extra }))(_v) : _v._tag === "None" ? unsupported(`'${f.name}' as a value`, sp) : (() => {
    throw new Error("non-exhaustive match");
  })())(_Option_flatMap5((p) => ((_v) => _v[0]._tag === "Some" && _v[1]._tag === "Some" ? (([{ value: env }, { value: clo }]) => Some24(_tuple16(p.first + k, env, clo)))(_v) : None24)(_tuple16(_Array_get23(k, p.envs), _Array_get23(k, p.clos))), _Map_get15(f.name, ctx.paps)));
});
var stash = (ctx, codes, reps, extra) => {
  const slots = map18((i) => ctx.base + length20(extra) + i, upTo(length20(codes)));
  return { code: concat5(flat(codes), setAll(slots)), gets: map18((sl) => concat5([32], uleb(sl)), slots), extra: concat5(extra, reps) };
};
var applyAll = _curry28(5, (ctx, code, rep, s, sp) => length20(s.codes) < 2 ? genApply(ctx, code, rep, s.codes, s.extra, sp) : ((st) => genApply(ctx, concat5(code, st.code), rep, st.gets, st.extra, sp))(stash(ctx, s.codes, s.reps, s.extra)));
var genApply = (ctx, code, rep, args, extra, sp) => {
  let i = 0;
  let acc = { code, rep, extra };
  while (true) {
    {
      const $loopMatch = _Array_get23(i, args);
      if ($loopMatch._tag === "None") {
        return Ok10(acc);
      }
      if ($loopMatch._tag === "Some") {
        const { value: arg } = $loopMatch;
        const _step = ((_v) => _v._tag === "Some" ? (({ value: a }) => ((slot) => ((last) => _recur11(i + 1, { code: concat5(concat5(concat5(concat5(concat5(concat5(concat5(concat5(concat5(concat5(acc.code, [33]), uleb(slot)), [32]), uleb(slot)), arg), [32]), uleb(slot)), structGet(a.clo, 0)), [last && ctx.tail ? 21 : 20]), uleb(a.code)), rep: a.result, extra: concat5(acc.extra, [acc.rep]) }))(i === length20(args) - 1))(ctx.base + length20(acc.extra)))(_v) : _v._tag === "None" && acc.rep._tag === "RNever" ? _done11(Ok10({ code: concat5(acc.code, [0]), rep: RNever, extra: acc.extra })) : _v._tag === "None" ? _done11(unsupported("call of a value that is not a function", sp)) : (() => {
          throw new Error("non-exhaustive match");
        })())(recOfArrow(ctx, acc.rep));
        if (_step._tag === "recur") {
          [i, acc] = _step.args;
          continue;
        }
        return _step.value;
      }
      throw new Error("non-exhaustive match");
    }
  }
};
var recOfArrow = (ctx, rep) => {
  const $match = rep;
  switch ($match._tag) {
    case "RRef": {
      const { base: i } = $match;
      return _Map_get15(i, ctx.arrows);
    }
    default: {
      return None24;
    }
  }
};
var genLoop = (ctx, params, body, extra) => {
  const inits = genSeq(ctx, map18((p) => p.init, params), extra);
  return (([ie, reps]) => {
    const first = ctx.base + length20(ie);
    return (([scope, slots]) => {
      const label = ctx.depth + 1;
      const gb = gen({ ...ctx, scope, depth: label, loopAt: Some24({ label, slots }) }, body, concat5(ie, reps));
      return both(inits, gb, _curry28(2, (s, b) => ({ code: concat5(concat5(flat(s.codes), setAll(slots)), block(3, b.rep, b.code)), rep: b.rep, extra: b.extra })));
    })((() => {
      let i = 0;
      let scope = ctx.scope;
      let slots = [];
      while (true) {
        const _step = ((_v) => _v[0]._tag === "Some" && _v[1]._tag === "Some" ? (([{ value: p }, { value: rep }]) => _recur11(i + 1, _Map_set12(p.name, { slot: first + i, rep }, scope), concat5(slots, [first + i])))(_v) : _done11(_tuple16(scope, slots)))(_tuple16(_Array_get23(i, params), _Array_get23(i, reps)));
        if (_step._tag === "recur") {
          [i, scope, slots] = _step.args;
          continue;
        }
        return _step.value;
      }
    })());
  })(_Result_match6(inits, () => _tuple16(extra, map18((_) => RF64, params)), (s) => _tuple16(s.extra, s.reps)));
};
var recOf = (ctx, rep) => {
  const $match = rep;
  switch ($match._tag) {
    case "RRef": {
      const { base: i } = $match;
      return _Option_flatMap5((k) => _Map_get15(k, ctx.recs), _Map_get15(i, ctx.names));
    }
    default: {
      return None24;
    }
  }
};
var fieldOf2 = (r, label) => _Option_flatMap5((il) => (([j, ,]) => _Option_map6((rep) => _tuple16(j, rep), _Array_get23(j, r.fields)))(il), _Array_find8((il) => (([, l]) => l === label)(il), indexed(r.labels)));
var genRecord = (ctx, fields, spread, extra, sp) => {
  const inner = { ...ctx, tail: false };
  const gb = _Option_match24(spread, () => Ok10(None24), (b) => _Result_map7((g) => Some24(g), gen(inner, b, extra)));
  const be = ((_v) => _v._tag === "Ok" && _v.value._tag === "Some" ? (({ value: { value: g } }) => g.extra)(_v) : extra)(gb);
  const labels = map18((f) => f.name, fields);
  const vals = genSeq(ctx, map18((f) => f.value, fields), be);
  return ((_v) => _v[0]._tag === "Ok" && _v[1]._tag === "Ok" ? (([{ value: b }, { value: s }]) => ((found) => ((_v) => _v._tag === "Some" && (({ value: r }) => _Option_isNone4(b) && eq19(labels, r.labels))(_v) ? (({ value: r }) => Ok10({ code: concat5(flat(s.codes), structNew(r.idx)), rep: RRef(r.idx), extra: s.extra }))(_v) : _v._tag === "Some" ? (({ value: r }) => ((first) => ((bslot) => ((slots) => ((load) => Ok10({ code: concat5(concat5(concat5(concat5(concat5(_Option_mapOr3([], (g) => g.code, b), flat(s.codes)), setAll(slots)), _Option_mapOr3([], (_) => concat5([33], uleb(bslot)), b)), load), structNew(r.idx)), rep: RRef(r.idx), extra: concat5(concat5(s.extra, s.reps), _Option_mapOr3([], (g) => [g.rep], b)) }))(_Array_flatMap10((l) => ((_v) => _v._tag === "Some" ? (({ value: [i] }) => concat5([32], uleb(first + i)))(_v) : _v._tag === "None" ? concat5(concat5([32], uleb(bslot)), _Option_mapOr3([], (jr) => (([j, ,]) => structGet(r.idx, j))(jr), fieldOf2(r, l))) : (() => {
    throw new Error("non-exhaustive match");
  })())(_Array_find8((il) => (([, m]) => m === l)(il), indexed(labels))), r.labels)))(map18((il) => (([i, ,]) => first + i)(il), indexed(labels))))(first + length20(labels)))(ctx.base + length20(s.extra)))(_v) : _v._tag === "None" ? unsupported("record (only closed records of number, bool, string, records and variants)", sp) : (() => {
    throw new Error("non-exhaustive match");
  })())(found))(_Option_match24(b, () => _Option_flatMap5((k) => _Map_get15(k, ctx.recs), recKey(map18((il) => (([i, l]) => _tuple16(l, _Option_flatMap5((r) => repKey(r, ctx.names), _Array_get23(i, s.reps))))(il), indexed(labels)))), (g) => recOf(ctx, g.rep))))(_v) : Err10(concat5(_Result_match6(gb, (es) => es, () => []), errsOf(vals))))(_tuple16(gb, vals));
};
var patKind = (p) => ((_v) => _v._tag === "PUnit" ? "unit pattern" : _v._tag === "PStr" ? "string pattern" : _v._tag === "PTuple" ? "tuple pattern" : _v._tag === "PRecord" ? "record pattern" : _v._tag === "PArr" ? "array pattern" : _v._tag === "PList" ? "list pattern" : _v._tag === "PCtor" && _v.ns._tag === "Some" ? "qualified constructor pattern" : _v._tag === "PCtor" && _v.ns._tag === "None" ? (({ ctor: name }) => `constructor pattern '${name}' (only on a variant of a known type)`)(_v) : "pattern")(p);
var patSpan4 = (p) => {
  const $match = p;
  switch ($match._tag) {
    case "PWild": {
      const { span: sp } = $match;
      return sp;
    }
    case "PUnit": {
      const { span: sp } = $match;
      return sp;
    }
    case "PBind": {
      const { span: sp } = $match;
      return sp;
    }
    case "PAs": {
      const { span: sp } = $match;
      return sp;
    }
    case "PLit": {
      const { span: sp } = $match;
      return sp;
    }
    case "PBool": {
      const { span: sp } = $match;
      return sp;
    }
    case "PStr": {
      const { span: sp } = $match;
      return sp;
    }
    case "PTuple": {
      const { span: sp } = $match;
      return sp;
    }
    case "PRecord": {
      const { span: sp } = $match;
      return sp;
    }
    case "PCtor": {
      const { span: sp } = $match;
      return sp;
    }
    case "PArr": {
      const { span: sp } = $match;
      return sp;
    }
    case "PList": {
      const { span: sp } = $match;
      return sp;
    }
    case "POr": {
      const { span: sp } = $match;
      return sp;
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
var allOk = (rs) => ((_v) => _v.length === 0 ? Ok10(_Array_flatMap10((r) => _Result_match6(r, () => [], (x) => [x]), rs)) : ((errs) => Err10(errs))(_v))(_Array_flatMap10(errsOf, rs));
var andAll = (cs) => ((_v) => _v.length === 0 ? [65, 1] : _v.length === 1 ? (([c]) => c)(_v) : _v.length >= 1 ? (([c, ...rest]) => concat5(concat5(concat5(c, [4, 127]), andAll(rest)), [5, 65, 0, 11]))(_v) : (() => {
  throw new Error("non-exhaustive match");
})())(cs);
var orAll = (cs) => ((_v) => _v.length === 0 ? [65, 0] : _v.length === 1 ? (([c]) => c)(_v) : _v.length >= 1 ? (([c, ...rest]) => concat5(concat5(concat5(c, [4, 127, 65, 1, 5]), orAll(rest)), [11]))(_v) : (() => {
  throw new Error("non-exhaustive match");
})())(cs);
var patPlan = (ctx, p, path, rep) => ((_v) => _v._tag === "PWild" ? Ok10({ checks: [], binds: [] }) : _v._tag === "PBind" ? (({ name }) => Ok10({ checks: [], binds: [{ name, path, rep, slice: None24 }] }))(_v) : _v._tag === "PAs" ? (({ pat: inner, name }) => _Result_map7((pl) => ({ ...pl, binds: concat5(pl.binds, [{ name, path, rep, slice: None24 }]) }), patPlan(ctx, inner, path, rep)))(_v) : _v._tag === "PLit" && (({ value: v }) => rep._tag === "RF64" || rep._tag === "RNever")(_v) ? (({ value: v }) => Ok10({ checks: [concat5(concat5(concat5(path, [68]), f64Bytes(v)), [97])], binds: [] }))(_v) : _v._tag === "PBool" && (({ value: v }) => rep._tag === "RI32" || rep._tag === "RNever")(_v) ? (({ value: v }) => Ok10({ checks: [v ? path : concat5(path, [69])], binds: [] }))(_v) : _v._tag === "PStr" && (({ value: v, span: sp }) => rep._tag === "RStr" || rep._tag === "RNever")(_v) ? (({ value: v, span: sp }) => ((_v) => _v[0]._tag === "Some" && _v[1]._tag === "Some" ? (([{ value: c }, { value: i }]) => Ok10({ checks: [concat5(concat5(concat5(path, c), [16]), uleb(i))], binds: [] }))(_v) : unsupported("string pattern (import missing)", sp))(_tuple16(strConst(ctx, v), _Map_get15("equals", ctx.imports))))(_v) : _v._tag === "PCtor" && _v.ns._tag === "None" ? (({ ctor: name, args, span: sp }) => _Option_match24(ctorAt(ctx, name, rep), () => unsupported(patKind(p), sp), (c) => {
  const field = concat5(path, refCast(c.idx));
  return _Result_flatMap8((subs) => Ok10({ checks: concat5([concat5(concat5(concat5(concat5(path, structGet(c.base, 0)), [65]), sleb(c.tag)), [70])], _Array_flatMap10((pl) => pl.checks, subs)), binds: _Array_flatMap10((pl) => pl.binds, subs) }), allOk(map18((ja) => (([j, a]) => patPlan(ctx, a, concat5(field, structGet(c.idx, j + 1)), _Option_unwrapOr16(RF64, _Array_get23(j, c.fields))))(ja), indexed(args))));
}))(_v) : _v._tag === "PRecord" ? (({ fields: pfs, span: sp }) => ((sub) => _Result_flatMap8((subs) => Ok10({ checks: _Array_flatMap10((pl) => pl.checks, subs), binds: _Array_flatMap10((pl) => pl.binds, subs) }), allOk(map18(sub, pfs))))((pf) => ((_v) => _v[0]._tag === "RNever" ? patPlan(ctx, pf.pat, path, RNever) : _v[1]._tag === "Some" ? (([, { value: r }]) => ((_v) => _v._tag === "Some" ? (({ value: [j, frep] }) => patPlan(ctx, pf.pat, concat5(path, structGet(r.idx, j)), frep))(_v) : _v._tag === "None" ? unsupported(`record pattern field '${pf.label}'`, pf.labelSpan) : (() => {
  throw new Error("non-exhaustive match");
})())(fieldOf2(r, pf.label)))(_v) : unsupported(patKind(p), sp))(_tuple16(rep, recOf(ctx, rep)))))(_v) : _v._tag === "PArr" ? (({ elems, rest, span: sp }) => ((_v) => _v[0]._tag === "RNever" ? _Result_flatMap8((subs) => Ok10({ checks: [], binds: _Array_flatMap10((pl) => pl.binds, subs) }), allOk(map18((e) => patPlan(ctx, e, path, RNever), elems))) : _v[1]._tag === "Some" ? (([, { value: a }]) => ((n) => _Result_flatMap8((subs) => _Result_flatMap8((restBinds) => Ok10({ checks: concat5([concat5(concat5(concat5(concat5(path, arrLen), [65]), sleb(n)), [_Option_isSome9(rest) ? 79 : 70])], _Array_flatMap10((pl) => pl.checks, subs)), binds: concat5(_Array_flatMap10((pl) => pl.binds, subs), restBinds) }), ((_v) => _v._tag === "None" ? Ok10([]) : _v._tag === "Some" && _v.value._tag === "PWild" ? Ok10([]) : _v._tag === "Some" && _v.value._tag === "PBind" ? (({ value: { name } }) => Ok10([{ name, path, rep: RRef(a.idx), slice: Some24({ from: n, arr: a.idx }) }]))(_v) : _v._tag === "Some" ? (({ value: other }) => unsupported("array rest pattern", patSpan4(other)))(_v) : (() => {
  throw new Error("non-exhaustive match");
})())(rest)), allOk(map18((je) => (([j, e]) => patPlan(ctx, e, concat5(concat5(concat5(path, [65]), sleb(j)), arrGet(a)), a.elem))(je), indexed(elems)))))(length20(elems)))(_v) : unsupported(patKind(p), sp))(_tuple16(rep, arrOf2(ctx, rep))))(_v) : _v._tag === "POr" ? (({ alts, span: sp }) => _Result_flatMap8((plans) => length20(_Array_flatMap10((pl) => pl.binds, plans)) > 0 ? unsupported("or-pattern with variables", sp) : length20(filter13((pl) => length20(pl.checks) === 0, plans)) > 0 ? Ok10({ checks: [], binds: [] }) : Ok10({ checks: [orAll(map18((pl) => andAll(pl.checks), plans))], binds: [] }), allOk(map18((a) => patPlan(ctx, a, path, rep), alts))))(_v) : ((other) => unsupported(patKind(other), patSpan4(other)))(_v))(p);
var canMatch = (ctx, p, rep, t) => {
  const $match = p;
  switch ($match._tag) {
    case "PCtor": {
      const { ctor: name } = $match;
      return _Option_mapOr3(false, (c) => c.tag === t, ctorAt(ctx, name, rep));
    }
    case "PWild": {
      return true;
    }
    case "PBind": {
      return true;
    }
    case "PAs": {
      const { pat: inner } = $match;
      return canMatch(ctx, inner, rep, t);
    }
    case "POr": {
      const { alts } = $match;
      return length20(filter13((a) => canMatch(ctx, a, rep, t), alts)) > 0;
    }
    default: {
      return false;
    }
  }
};
var headCount = (ctx, p, rep) => {
  const $match = p;
  switch ($match._tag) {
    case "PCtor": {
      const { ctor: name } = $match;
      return _Option_mapOr3([], (c) => [c.siblings], ctorAt(ctx, name, rep));
    }
    case "PAs": {
      const { pat: inner } = $match;
      return headCount(ctx, inner, rep);
    }
    case "POr": {
      const { alts } = $match;
      return _Array_flatMap10((a) => headCount(ctx, a, rep), alts);
    }
    default: {
      return [];
    }
  }
};
var dispatch = _curry28(5, (ctx, arms, slot, srep, n) => ((_v) => _v[0]._tag === "RRef" && _v[1]._tag === "Some" ? (([{ base }, { value: count }]) => ((firstArm) => ((targets) => concat5(concat5(concat5(concat5(concat5([32], uleb(slot)), structGet(base, 0)), [14]), vec(targets)), uleb(n)))((() => {
  let t = 0;
  let acc = [];
  while (true) {
    if (t === count) {
      return acc;
    } else {
      {
        const $recur0 = t + 1;
        const $recur1 = concat5(acc, [uleb(firstArm(t))]);
        t = $recur0;
        acc = $recur1;
        continue;
      }
    }
  }
})()))((t) => {
  let k = 0;
  while (true) {
    {
      const $loopMatch = _Array_get23(k, arms);
      if ($loopMatch._tag === "Some") {
        const { value: a } = $loopMatch;
        if (canMatch(ctx, a.pattern, srep, t)) {
          return k;
        } else {
          k = k + 1;
          continue;
        }
      }
      if ($loopMatch._tag === "None") {
        return n;
      }
      throw new Error("non-exhaustive match");
    }
  }
}))(_v) : [])(_tuple16(srep, _Array_head7(_Array_flatMap10((a) => headCount(ctx, a.pattern, srep), arms)))));
var bindCode = (b, slot) => _Option_match24(b.slice, () => concat5(concat5(b.path, [33]), uleb(slot)), (sl) => concat5(concat5(concat5(concat5(concat5(concat5(concat5(concat5(concat5(concat5(concat5(concat5(concat5(b.path, arrLen), [65]), sleb(sl.from)), [107]), arrNewDefault(sl.arr)), tee(slot)), [65, 0]), b.path), [65]), sleb(sl.from)), get(slot)), arrLen), arrCopy(sl.arr)));
var genArm = (ctx, arm, slot, srep, out, extra) => _Result_flatMap8((plan) => ((first) => ((binds) => ((scope) => ((inner) => ((ex) => ((gg) => ((gb) => both(gg, gb, _curry28(2, (g, b) => ({ code: concat5(concat5(concat5(concat5(concat5(flat(map18((c) => concat5(c, [69, 13, 0]), plan.checks)), flat(map18((jb) => (([j, bd]) => bindCode(bd, first + j))(jb), binds))), g.code), b.code), [12]), uleb(out)), rep: b.rep, extra: b.extra }))))(gen(inner, arm.body, extraOr(gg, ex))))(_Option_match24(arm.guard, () => Ok10({ code: [], rep: RI32, extra: ex }), (g) => _Result_map7((x) => ({ ...x, code: concat5(x.code, [69, 13, 0]) }), gen({ ...inner, tail: false }, g, ex)))))(concat5(extra, map18((b) => b.rep, plan.binds))))({ ...ctx, scope, depth: ctx.depth + 1 + out }))(reduce11(_curry28(2, (m, jb) => (([j, b]) => _Map_set12(b.name, { slot: first + j, rep: b.rep }, m))(jb)), ctx.scope, binds)))(indexed(plan.binds)))(ctx.base + length20(extra)), patPlan(ctx, arm.pattern, concat5([32], uleb(slot)), srep));
var genMatch2 = (ctx, scrut, arms, extra) => {
  const gs = gen({ ...ctx, tail: false }, scrut, extra);
  const se = extraOr(gs, extra);
  const srep = _Result_match6(gs, () => RF64, (g) => g.rep);
  const slot = ctx.base + length20(se);
  const n = length20(arms);
  return (([gens, errs, ex]) => ((_v) => _v[0]._tag === "Ok" && _v[1].length === 0 && (([{ value: s }]) => srep._tag === "RNever")(_v) ? (([{ value: s }]) => Ok10(s))(_v) : _v[0]._tag === "Ok" && _v[1].length === 0 ? (([{ value: s }]) => ((rep) => Ok10({ code: concat5(concat5(concat5(s.code, [33]), uleb(slot)), block(2, rep, concat5(concat5(concat5(concat5(concat5(flat(map18((_) => [2, 64], arms)), [2, 64]), dispatch(ctx, arms, slot, srep, n)), [11]), flat(map18((g) => concat5(g.code, [11]), gens))), [0]))), rep, extra: ex }))(reduce11(_curry28(2, (r, g) => join$2(r, g.rep)), RNever, gens)))(_v) : Err10(concat5(errsOf(gs), errs)))(_tuple16(gs, errs)))(reduce11(_curry28(2, (acc, ka) => (([gens, errs, ex]) => (([k, arm]) => _Result_match6(genArm(ctx, arm, slot, srep, n - k, ex), (more) => _tuple16(gens, concat5(errs, more), ex), (g) => _tuple16(concat5(gens, [g]), errs, g.extra)))(ka))(acc)), _tuple16([], [], concat5(se, [srep])), indexed(arms)));
};
var genInterp = (ctx, parts, extra, sp) => _Result_flatMap8((s) => (([pieces, ,]) => _Result_flatMap8((codes) => ((_v) => _v[0].length === 0 && _v[2]._tag === "Some" ? (([, , { value: c }]) => Ok10({ code: c, rep: RStr, extra: s.extra }))(_v) : _v[0].length >= 1 && _v[1]._tag === "Some" ? (([[first, ...rest], { value: i }]) => Ok10({ code: concat5(first, flat(map18((c) => concat5(concat5(c, [16]), uleb(i)), rest))), rep: RStr, extra: s.extra }))(_v) : unsupported("interpolation (import missing)", sp))(_tuple16(codes, _Map_get15("concat", ctx.imports), strConst(ctx, ""))), allOk(pieces)))(reduce11(_curry28(2, (acc, p) => (([done, i]) => ((_v) => _v._tag === "IPLit" && _v.value === "" ? acc : _v._tag === "IPLit" ? (({ value: v }) => _tuple16(concat5(done, [_Option_mapOr3(unsupported("interpolation (import missing)", sp), (c) => Ok10(c), strConst(ctx, v))]), i))(_v) : _v._tag === "IPExpr" ? _tuple16(concat5(done, [Ok10(_Option_unwrapOr16([], _Array_get23(i, s.codes)))]), i + 1) : (() => {
  throw new Error("non-exhaustive match");
})())(p))(acc)), _tuple16([], 0), parts)), genSeq(ctx, interpExprs(parts), extra));
var gen = (ctx, e, extra) => ((_v) => _v._tag === "ENum" ? (({ value: v }) => Ok10({ code: concat5([68], f64Bytes(v)), rep: RF64, extra }))(_v) : _v._tag === "EBool" ? (({ value: v }) => Ok10({ code: [65, v ? 1 : 0], rep: RI32, extra }))(_v) : _v._tag === "EStr" ? (({ value: v, span: sp }) => _Option_match24(strConst(ctx, v), () => unsupported("string literal (import missing)", sp), (c) => Ok10({ code: c, rep: RStr, extra })))(_v) : _v._tag === "EInterp" ? (({ parts, span: sp }) => genInterp(ctx, parts, extra, sp))(_v) : _v._tag === "ERef" ? (({ name, span: sp }) => ((_v) => _v[0]._tag === "Some" ? (([{ value: l }]) => Ok10({ code: concat5([32], uleb(l.slot)), rep: l.rep, extra }))(_v) : _v[0]._tag === "None" && _v[1]._tag === "Some" && (([, { value: c }]) => length20(c.fields) === 0)(_v) ? (([, { value: c }]) => Ok10(newCtor(c, [], extra)))(_v) : ((_v) => _v._tag === "Some" ? (({ value: f }) => genPap(ctx, f, { codes: [], reps: [], extra }, sp))(_v) : _v._tag === "None" && _Set_has12(name, ctx.failed) ? Err10([]) : _v._tag === "None" ? unsupported(`reference to '${name}' (only locals, functions of this module and nullary constructors)`, sp) : (() => {
  throw new Error("non-exhaustive match");
})())(_Map_get15(name, ctx.fns)))(_tuple16(_Map_get15(name, ctx.scope), ctorAt(ctx, name, repAt(ctx, sp)))))(_v) : _v._tag === "ECall" && _v.fn._tag === "ERef" && _v.origin._tag === "Some" && _v.origin.value === "op" ? (({ fn: { name: op }, args, span: sp }) => genOp(ctx, op, args, extra, sp))(_v) : _v._tag === "ECall" && _v.fn._tag === "ERef" && _v.origin._tag === "None" ? (({ fn: { name }, args, span: sp }) => genCall(ctx, name, args, extra, sp))(_v) : _v._tag === "ECall" && _v.fn._tag === "EField" && _v.fn.target._tag === "ERef" && _v.origin._tag === "None" && (({ fn: { target: { name: ns }, name }, span: sp }) => !_Map_has10(ns, ctx.scope))(_v) ? (({ fn: { target: { name: ns }, name }, span: sp }) => unsupported(`call to '${ns}.${name}' (prelude namespaces)`, sp))(_v) : _v._tag === "ECall" && _v.origin._tag === "None" ? (({ fn, args, span: sp }) => _Result_flatMap8((gf) => _Result_flatMap8((s) => applyAll(ctx, gf.code, gf.rep, s, sp), genSeq(ctx, args, gf.extra)), gen({ ...ctx, tail: false }, fn, extra)))(_v) : _v._tag === "EPipe" ? (({ left, right, fast, span: sp }) => ((_v) => _v._tag === "ERef" ? gen(ctx, ECall(right, [left], None24, sp), extra) : _v._tag === "ECall" ? (({ fn, args, origin }) => gen(ctx, ECall(fn, fast ? concat5([left], args) : concat5(args, [left]), origin, sp), extra))(_v) : gen(ctx, ECall(right, [left], None24, sp), extra))(right))(_v) : _v._tag === "ETernary" ? (({ cond: c, thenE: t, elseE: f }) => ((branch) => ((gc) => ((gt) => ((gf) => ((_v) => _v[0]._tag === "Ok" && _v[1]._tag === "Ok" && _v[2]._tag === "Ok" ? (([{ value: a }, { value: b }, { value: d }]) => ((rep) => Ok10({ code: concat5(a.code, block(4, rep, concat5(concat5(b.code, [5]), d.code))), rep, extra: d.extra }))(join$2(b.rep, d.rep)))(_v) : Err10(concat5(concat5(errsOf(gc), errsOf(gt)), errsOf(gf))))(_tuple16(gc, gt, gf)))(gen(branch, f, extraOr(gt, extraOr(gc, extra)))))(gen(branch, t, extraOr(gc, extra))))(gen({ ...ctx, tail: false }, c, extra)))({ ...ctx, depth: ctx.depth + 1 }))(_v) : _v._tag === "ELetIn" ? (({ name, value, body }) => ((gv) => ((ve) => ((rep) => ((slot) => ((gb) => both(gv, gb, _curry28(2, (v, b) => ({ code: concat5(concat5(concat5(v.code, [33]), uleb(slot)), b.code), rep: b.rep, extra: b.extra }))))(gen({ ...ctx, scope: _Map_set12(name, { slot, rep }, ctx.scope) }, body, concat5(ve, [rep]))))(ctx.base + length20(ve)))(_Result_match6(gv, () => RNever, (g) => g.rep)))(extraOr(gv, extra)))(gen({ ...ctx, tail: false }, value, extra)))(_v) : _v._tag === "ELoop" ? (({ params, body }) => genLoop(ctx, params, body, extra))(_v) : _v._tag === "ERecord" ? (({ fields, spread, span: sp }) => genRecord(ctx, fields, spread, extra, sp))(_v) : _v._tag === "EField" && _v.optional === false ? (({ target, name, span: sp }) => _Result_flatMap8((g) => ((_v) => _v._tag === "Some" ? (({ value: [r, [j, rep]] }) => Ok10({ code: concat5(g.code, structGet(r.idx, j)), rep, extra: g.extra }))(_v) : _v._tag === "None" ? unsupported(`field access '.${name}'`, sp) : (() => {
  throw new Error("non-exhaustive match");
})())(_Option_flatMap5((r) => _Option_map6((jr) => _tuple16(r, jr), fieldOf2(r, name)), recOf(ctx, g.rep))), gen({ ...ctx, tail: false }, target, extra)))(_v) : _v._tag === "EMatch" ? (({ scrutinee: scrut, arms }) => genMatch2(ctx, scrut, arms, extra))(_v) : _v._tag === "EArr" ? (({ elements: elems, span: sp }) => genArr(ctx, elems, extra, sp))(_v) : _v._tag === "ERecur" ? (({ args, span: sp }) => _Option_match24(ctx.loopAt, () => unsupported("recur outside a loop", sp), (l) => _Result_map7((s) => ({ code: concat5(concat5(concat5(flat(s.codes), setAll(l.slots)), [12]), uleb(ctx.depth - l.label)), rep: RNever, extra: s.extra }), genSeq(ctx, args, extra))))(_v) : ((other) => unsupported(exprKind(other), exprSpan3(other)))(_v))(e);
var entry = (locals, code) => {
  const body = concat5(concat5(vec(map18((r) => concat5([1], valType(r)), locals)), code), [11]);
  return concat5(uleb(length20(body)), body);
};
var fnBody = _curry28(2, (shared, f) => {
  const scope = (() => {
    let i = 0;
    let acc = new Map;
    while (true) {
      const _step = ((_v) => _v[0]._tag === "Some" && _v[1]._tag === "Some" ? (([{ value: n }, { value: rep }]) => _recur11(i + 1, _Map_set12(n, { slot: i, rep }, acc)))(_v) : _done11(acc))(_tuple16(_Array_get23(i, f.params), _Array_get23(i, f.sig.params)));
      if (_step._tag === "recur") {
        [i, acc] = _step.args;
        continue;
      }
      return _step.value;
    }
  })();
  const ctx = { fns: shared.fns, rt: shared.rt, ctors: shared.ctors, recs: shared.recs, names: shared.names, bases: shared.bases, arrows: shared.arrows, arrs: shared.arrs, paps: shared.paps, tys: f.tys, failed: shared.failed, strs: shared.strs, imports: shared.imports, scope, base: length20(f.params), depth: 0, loopAt: None24, tail: true };
  return _Result_map7((g) => entry(g.extra, g.code), gen(ctx, f.body, []));
});
var tableOf = (fns) => _Map_fromEntries4(map18((f) => _tuple16(f.name, f), fns));
var nameSection = (entries) => {
  const names = vec(map18((e) => (([index, name]) => concat5(uleb(index), nameBytes(name)))(e), entries));
  return section(0, concat5(concat5(concat5(nameBytes("name"), [1]), uleb(length20(names))), names));
};
var upTo = (n) => {
  let i = 0;
  let acc = [];
  while (true) {
    if (i >= n) {
      return acc;
    } else {
      {
        const $recur0 = i + 1;
        const $recur1 = concat5(acc, [i]);
        i = $recur0;
        acc = $recur1;
        continue;
      }
    }
  }
};
var dropParams = (ty, k) => k === 0 ? Some24(ty) : ((_v) => _v._tag === "TyFn" ? (({ to: b }) => dropParams(b, k - 1))(_v) : None24)(ty);
var envType = (s) => concat5(concat5(concat5([79, 1], uleb(s.arrow.clo)), [95]), vec(concat5([concat5(valType(RRef(s.arrow.code)), [0])], map18((r) => concat5(valType(r), [0]), _Array_take5(s.k, s.f.sig.params)))));
var stubBody = (s, next) => {
  const cast = s.k === 0 ? [] : concat5(concat5([32, 0], refCast(s.env)), [33, 2]);
  const loads = _Array_flatMap10((i) => concat5([32, 2], structGet(s.env, i + 1)), upTo(s.k));
  return entry(s.k === 0 ? [] : [RRef(s.env)], _Option_match24(next, () => concat5(concat5(concat5(cast, loads), [32, 1, 18]), uleb(s.f.index)), (n) => concat5(concat5(concat5(concat5(concat5(cast, [210]), uleb(n.index)), loads), [32, 1]), structNew(n.env))));
};
var stubsOf = _curry28(6, (fns, used, env, tys, envBase, stubBase) => reduce11(_curry28(2, (acc, f) => {
  const n = length20(f.sig.params);
  const found = map18((k) => _Option_flatMap5((r) => recOfArrowIn(tys.arrows, r), _Option_flatMap5((t) => repOf(t, tys.bases), _Option_flatMap5((sc) => dropParams(sc.ty, k), _Map_get15(f.name, env)))), upTo(n));
  return _Option_match24(allSome(found), () => ({ ...acc, errs: concat5(acc.errs, unsupportedAt(`'${f.name}' as a value`, exprSpan3(f.body))) }), (arrows) => {
    const at = length20(acc.stubs);
    return { ...acc, stubs: concat5(acc.stubs, map18((ka) => (([k, arrow]) => ({ name: `${f.name}#pap${show13(k)}`, index: stubBase + at + k, f, k, env: envBase + at + k, arrow }))(ka), indexed(arrows))) };
  });
}), { stubs: [], errs: [] }, filter13((f) => _Option_isSome9(_Array_find8((u) => (([n, k]) => n === f.name && k < length20(f.sig.params))(u), used)), fns)));
var zipItems = _curry28(2, (stmts, items) => map18((is) => (([i, st]) => ({ stmt: st, tys: _Option_mapOr3(new Map, (it) => it.tys, _Array_get23(i, items)) }))(is), indexed(stmts)));
var recOfArrowIn = (arrows, rep) => {
  const $match = rep;
  switch ($match._tag) {
    case "RRef": {
      const { base: i } = $match;
      return _Map_get15(i, arrows);
    }
    default: {
      return None24;
    }
  }
};
var patStrs = (p) => {
  const $match = p;
  switch ($match._tag) {
    case "PStr": {
      const { value: v, span: sp } = $match;
      return [_tuple16(v, sp)];
    }
    case "PAs": {
      const { pat: inner } = $match;
      return patStrs(inner);
    }
    case "PTuple": {
      const { elems: ps } = $match;
      return _Array_flatMap10(patStrs, ps);
    }
    case "PRecord": {
      const { fields: fs } = $match;
      return _Array_flatMap10((f) => patStrs(f.pat), fs);
    }
    case "PCtor": {
      const { args: ps } = $match;
      return _Array_flatMap10(patStrs, ps);
    }
    case "PArr": {
      const { elems: ps, rest } = $match;
      return concat5(_Array_flatMap10(patStrs, ps), _Option_mapOr3([], patStrs, rest));
    }
    case "PList": {
      const { elems: ps, rest } = $match;
      return concat5(_Array_flatMap10(patStrs, ps), _Option_mapOr3([], patStrs, rest));
    }
    case "POr": {
      const { alts } = $match;
      return _Array_flatMap10(patStrs, alts);
    }
    default: {
      return [];
    }
  }
};
var strLits = (e) => {
  const $match = e;
  switch ($match._tag) {
    case "EStr": {
      const { value: v, span: sp } = $match;
      return [_tuple16(v, sp)];
    }
    case "EInterp": {
      const { parts, span: sp } = $match;
      return concat5(concat5([_tuple16("", sp)], _Array_flatMap10((p) => {
        const $match$ = p;
        switch ($match$._tag) {
          case "IPLit": {
            const { value: v } = $match$;
            return [_tuple16(v, sp)];
          }
          case "IPExpr": {
            return [];
          }
          default: {
            throw new Error("non-exhaustive match");
          }
        }
      }, parts)), _Array_flatMap10(strLits, interpExprs(parts)));
    }
    case "EMatch": {
      const { arms } = $match;
      return concat5(_Array_flatMap10((a) => patStrs(a.pattern), arms), _Array_flatMap10(strLits, children(e)));
    }
    default: {
      return _Array_flatMap10(strLits, children(e));
    }
  }
};
var hasStr = (ty) => ((_v) => _v._tag === "TyCon" && _v.name === "string" && _v.args.length === 0 ? true : _v._tag === "TyCon" ? (({ args: xs }) => _Option_isSome9(_Array_find8(hasStr, xs)))(_v) : _v._tag === "TyFn" ? (({ from: a, to: b }) => hasStr(a) || hasStr(b))(_v) : _v._tag === "TyRecord" ? (({ row }) => rowHasStr(row))(_v) : false)(widenLits(ty));
var rowHasStr = (row) => {
  const $match = row;
  switch ($match._tag) {
    case "RowExtend": {
      const { fieldType: ty, rest } = $match;
      return hasStr(ty) || rowHasStr(rest);
    }
    default: {
      return false;
    }
  }
};
var emitWasm$ = (stmts, env, typed, rtStmts, rtEnv, lib) => {
  const mono = monomorphize(stmts, env, typed, lib);
  const lifted = liftProgram(mono.items);
  const progItems = concat5(zipItems(lifted.stmts, mono.items), map18((l) => ({ stmt: l.stmt, tys: l.tys }), lifted.lifted));
  const progEnv = reduce11(_curry28(2, (m, l) => _Map_set12(l.name, { vars: [], rvars: [], ty: l.ty, eq: [], ord: [], eqRows: [], ordRows: [] }, m)), mono.env, lifted.lifted);
  const allTys = concat5(concat5(map18((t) => t.ty, typed), mono.instTys), map18((l) => l.ty, lifted.lifted));
  const tys = collectTypes$(stmts, progEnv, lib.env, allTys);
  const lits = _Array_flatMap10((it) => ((_v) => _v._tag === "SLet" && _v.value._tag === "ELambda" ? (({ value: { body } }) => strLits(body))(_v) : [])(it.stmt), progItems);
  const litNames = reduce11(_curry28(2, (acc, ls) => (([v, ,]) => _Array_contains7(v, acc) ? acc : concat5(acc, [v]))(ls)), [], lits);
  const litErrs = _Array_flatMap10((ls) => (([v, sp]) => _Option_isSome9(utf8(v)) ? [] : unsupportedAt("string literal with a lone surrogate", sp))(ls), lits);
  const usesStr = length20(lits) > 0 || _Option_isSome9(_Array_find8(hasStr, allTys));
  const imported = usesStr ? strImports : [];
  const k = length20(imported);
  const user = collectFns(progItems, progEnv, tys.bases, k, true);
  const helpers = collectFns(map18((st) => ({ stmt: st, tys: new Map }), rtStmts), rtEnv, new Map, k + length20(user.fns), false);
  const all = concat5(user.fns, helpers.fns);
  const made = stubsOf(user.fns, _Array_flatMap10((f) => uses(f.body), user.fns), progEnv, tys, length20(tys.types), k + length20(all));
  const stubs = made.stubs;
  const paps = _Map_fromEntries4(map18((st) => _tuple16(st.f.name, { first: st.index, envs: map18((x) => x.env, filter13((x) => x.f.name === st.f.name, stubs)), clos: map18((x) => x.arrow.clo, filter13((x) => x.f.name === st.f.name, stubs)) }), filter13((st) => st.k === 0, stubs)));
  const shared = { fns: tableOf(user.fns), rt: tableOf(helpers.fns), ctors: tys.ctors, recs: tys.recs, names: tys.names, bases: tys.bases, arrows: tys.arrows, arrs: tys.arrs, paps, failed: _Set_fromArray13(concat5(user.failed, mono.generic)), strs: _Map_fromEntries4(map18((iv) => (([i, v]) => _tuple16(v, i))(iv), indexed(litNames))), imports: _Map_fromEntries4(map18((im) => (([i, m]) => _tuple16(m.name, i))(im), indexed(imported))) };
  const bodies = tys.capped ? [] : concat5(map18((f) => fnBody(shared, f), user.fns), map18((f) => fnBody({ ...shared, fns: shared.rt, ctors: new Map, recs: new Map, names: new Map, bases: new Map, arrows: new Map, arrs: new Map, paps: new Map, failed: new Set }, f), helpers.fns));
  const stubBodies = map18((is) => (([i, st]) => stubBody(st, _Option_flatMap5((n) => n.f.name === st.f.name ? Some24(n) : None24, _Array_get23(i + 1, stubs))))(is), indexed(stubs));
  const structTys = concat5(tys.types, map18(envType, stubs));
  const structs = length20(structTys);
  const recGroup = structs === 0 ? [] : [concat5([78], vec(structTys))];
  return ((_v) => _v.length === 0 ? Ok10(concat5(concat5(concat5(concat5(concat5(concat5(concat5([0, 97, 115, 109, 1, 0, 0, 0], section(1, vec(concat5(concat5(recGroup, map18((im) => im.ty, imported)), map18((f) => concat5(concat5(concat5([96], vec(map18(valType, f.sig.params))), [1]), valType(f.sig.result)), all))))), k === 0 ? [] : section(2, vec(concat5(map18((im) => (([i, m]) => concat5(concat5(concat5(nameBytes(m.module), nameBytes(m.name)), [0]), uleb(structs + i)))(im), indexed(imported)), map18((v) => concat5(concat5(nameBytes("'"), vec(map18((b) => [b], _Option_unwrapOr16([], utf8(v))))), [3, 111, 0]), litNames))))), section(3, vec(concat5(map18((f) => uleb(structs + f.index), all), map18((st) => uleb(st.arrow.code), stubs))))), section(7, vec(map18((f) => concat5(concat5(nameBytes(f.name), [0]), uleb(f.index)), filter13((f) => f.exported, all))))), length20(stubs) === 0 ? [] : section(9, vec([concat5([3, 0], vec(map18((st) => uleb(st.index), stubs)))]))), section(10, vec(concat5(_Array_flatMap10((b) => _Result_match6(b, () => [], (x) => [x]), bodies), stubBodies)))), nameSection(concat5(map18((f) => _tuple16(f.index, f.name), all), map18((st) => _tuple16(st.index, st.name), stubs))))) : ((errs) => Err10(errs))(_v))(concat5(concat5(concat5(concat5(concat5(concat5(mono.errs, tys.errs), litErrs), user.errs), helpers.errs), made.errs), _Array_flatMap10(errsOf, bodies)));
};
var emitWasm = _curry28(6, emitWasm$);

import { _Str_join as _Str_join14 } from "@mochi/compiler/runtime";
var runtimeSrc = _Str_join14(`
`, ["let scaleTo = (y, r) => loop (t = y) { t * 2 <= r ? recur(t * 2) : t }", "let fmodSteps = (r0, t0, y) => loop (r = r0, t = t0) { t < y ? r : recur(r >= t ? r - t : r, t / 2) }", "let fmod = (x, y) =>", "  let ax = x < 0 ? -x : x in", "  let ay = y < 0 ? -y : y in", "    x != x || y != y || ay == 0 || ax - ax != 0", "      ? 0 / 0", "      : ay - ay != 0 || ax < ay", "      ? x", "      : let r = fmodSteps(ax, scaleTo(ay, ax), ay) in x < 0 ? -r : r", "let isSafeInt = x => floor(x) == x && abs(x) <= 4503599627370496", "let floorMod = (a, b) =>", "  isSafeInt(a) && isSafeInt(b) && b != 0", "    ? let r = a - b * floor(a / b) in r == 0 ? (b < 0 ? -0 : 0) : r", "    : fmod(fmod(a, b) + b, b)"]);

var _builtins = {
  add: {
    _tag: "TyFn",
    from: {
      _tag: "TyCon",
      name: "number",
      args: []
    },
    to: {
      _tag: "TyFn",
      from: {
        _tag: "TyCon",
        name: "number",
        args: []
      },
      to: {
        _tag: "TyCon",
        name: "number",
        args: []
      }
    }
  },
  sub: {
    _tag: "TyFn",
    from: {
      _tag: "TyCon",
      name: "number",
      args: []
    },
    to: {
      _tag: "TyFn",
      from: {
        _tag: "TyCon",
        name: "number",
        args: []
      },
      to: {
        _tag: "TyCon",
        name: "number",
        args: []
      }
    }
  },
  mul: {
    _tag: "TyFn",
    from: {
      _tag: "TyCon",
      name: "number",
      args: []
    },
    to: {
      _tag: "TyFn",
      from: {
        _tag: "TyCon",
        name: "number",
        args: []
      },
      to: {
        _tag: "TyCon",
        name: "number",
        args: []
      }
    }
  },
  div: {
    _tag: "TyFn",
    from: {
      _tag: "TyCon",
      name: "number",
      args: []
    },
    to: {
      _tag: "TyFn",
      from: {
        _tag: "TyCon",
        name: "number",
        args: []
      },
      to: {
        _tag: "TyCon",
        name: "number",
        args: []
      }
    }
  },
  square: {
    _tag: "TyFn",
    from: {
      _tag: "TyCon",
      name: "number",
      args: []
    },
    to: {
      _tag: "TyCon",
      name: "number",
      args: []
    }
  },
  sqrt: {
    _tag: "TyFn",
    from: {
      _tag: "TyCon",
      name: "number",
      args: []
    },
    to: {
      _tag: "TyCon",
      name: "number",
      args: []
    }
  },
  hypot: {
    _tag: "TyFn",
    from: {
      _tag: "TyCon",
      name: "number",
      args: []
    },
    to: {
      _tag: "TyFn",
      from: {
        _tag: "TyCon",
        name: "number",
        args: []
      },
      to: {
        _tag: "TyCon",
        name: "number",
        args: []
      }
    }
  },
  pi: {
    _tag: "TyCon",
    name: "number",
    args: []
  },
  concat: {
    _tag: "TyFn",
    from: {
      _tag: "TyVar",
      id: 0
    },
    to: {
      _tag: "TyFn",
      from: {
        _tag: "TyVar",
        id: 0
      },
      to: {
        _tag: "TyVar",
        id: 0
      }
    }
  },
  eq: {
    _tag: "TyFn",
    from: {
      _tag: "TyVar",
      id: 0
    },
    to: {
      _tag: "TyFn",
      from: {
        _tag: "TyVar",
        id: 0
      },
      to: {
        _tag: "TyCon",
        name: "bool",
        args: []
      }
    }
  },
  compare: {
    _tag: "TyFn",
    from: {
      _tag: "TyVar",
      id: 0
    },
    to: {
      _tag: "TyFn",
      from: {
        _tag: "TyVar",
        id: 0
      },
      to: {
        _tag: "TyCon",
        name: "number",
        args: []
      }
    }
  },
  show: {
    _tag: "TyFn",
    from: {
      _tag: "TyVar",
      id: 0
    },
    to: {
      _tag: "TyCon",
      name: "string",
      args: []
    }
  },
  ignore: {
    _tag: "TyFn",
    from: {
      _tag: "TyVar",
      id: 0
    },
    to: {
      _tag: "TyCon",
      name: "unit",
      args: []
    }
  },
  lt: {
    _tag: "TyFn",
    from: {
      _tag: "TyCon",
      name: "number",
      args: []
    },
    to: {
      _tag: "TyFn",
      from: {
        _tag: "TyCon",
        name: "number",
        args: []
      },
      to: {
        _tag: "TyCon",
        name: "bool",
        args: []
      }
    }
  },
  gt: {
    _tag: "TyFn",
    from: {
      _tag: "TyCon",
      name: "number",
      args: []
    },
    to: {
      _tag: "TyFn",
      from: {
        _tag: "TyCon",
        name: "number",
        args: []
      },
      to: {
        _tag: "TyCon",
        name: "bool",
        args: []
      }
    }
  },
  gte: {
    _tag: "TyFn",
    from: {
      _tag: "TyCon",
      name: "number",
      args: []
    },
    to: {
      _tag: "TyFn",
      from: {
        _tag: "TyCon",
        name: "number",
        args: []
      },
      to: {
        _tag: "TyCon",
        name: "bool",
        args: []
      }
    }
  },
  lte: {
    _tag: "TyFn",
    from: {
      _tag: "TyCon",
      name: "number",
      args: []
    },
    to: {
      _tag: "TyFn",
      from: {
        _tag: "TyCon",
        name: "number",
        args: []
      },
      to: {
        _tag: "TyCon",
        name: "bool",
        args: []
      }
    }
  },
  not: {
    _tag: "TyFn",
    from: {
      _tag: "TyCon",
      name: "bool",
      args: []
    },
    to: {
      _tag: "TyCon",
      name: "bool",
      args: []
    }
  },
  and: {
    _tag: "TyFn",
    from: {
      _tag: "TyCon",
      name: "bool",
      args: []
    },
    to: {
      _tag: "TyFn",
      from: {
        _tag: "TyCon",
        name: "bool",
        args: []
      },
      to: {
        _tag: "TyCon",
        name: "bool",
        args: []
      }
    }
  },
  or: {
    _tag: "TyFn",
    from: {
      _tag: "TyCon",
      name: "bool",
      args: []
    },
    to: {
      _tag: "TyFn",
      from: {
        _tag: "TyCon",
        name: "bool",
        args: []
      },
      to: {
        _tag: "TyCon",
        name: "bool",
        args: []
      }
    }
  },
  min: {
    _tag: "TyFn",
    from: {
      _tag: "TyCon",
      name: "number",
      args: []
    },
    to: {
      _tag: "TyFn",
      from: {
        _tag: "TyCon",
        name: "number",
        args: []
      },
      to: {
        _tag: "TyCon",
        name: "number",
        args: []
      }
    }
  },
  max: {
    _tag: "TyFn",
    from: {
      _tag: "TyCon",
      name: "number",
      args: []
    },
    to: {
      _tag: "TyFn",
      from: {
        _tag: "TyCon",
        name: "number",
        args: []
      },
      to: {
        _tag: "TyCon",
        name: "number",
        args: []
      }
    }
  },
  pow: {
    _tag: "TyFn",
    from: {
      _tag: "TyCon",
      name: "number",
      args: []
    },
    to: {
      _tag: "TyFn",
      from: {
        _tag: "TyCon",
        name: "number",
        args: []
      },
      to: {
        _tag: "TyCon",
        name: "number",
        args: []
      }
    }
  },
  mod: {
    _tag: "TyFn",
    from: {
      _tag: "TyCon",
      name: "number",
      args: []
    },
    to: {
      _tag: "TyFn",
      from: {
        _tag: "TyCon",
        name: "number",
        args: []
      },
      to: {
        _tag: "TyCon",
        name: "number",
        args: []
      }
    }
  },
  abs: {
    _tag: "TyFn",
    from: {
      _tag: "TyCon",
      name: "number",
      args: []
    },
    to: {
      _tag: "TyCon",
      name: "number",
      args: []
    }
  },
  floor: {
    _tag: "TyFn",
    from: {
      _tag: "TyCon",
      name: "number",
      args: []
    },
    to: {
      _tag: "TyCon",
      name: "number",
      args: []
    }
  },
  ceil: {
    _tag: "TyFn",
    from: {
      _tag: "TyCon",
      name: "number",
      args: []
    },
    to: {
      _tag: "TyCon",
      name: "number",
      args: []
    }
  },
  round: {
    _tag: "TyFn",
    from: {
      _tag: "TyCon",
      name: "number",
      args: []
    },
    to: {
      _tag: "TyCon",
      name: "number",
      args: []
    }
  },
  sign: {
    _tag: "TyFn",
    from: {
      _tag: "TyCon",
      name: "number",
      args: []
    },
    to: {
      _tag: "TyCon",
      name: "number",
      args: []
    }
  },
  negate: {
    _tag: "TyFn",
    from: {
      _tag: "TyCon",
      name: "number",
      args: []
    },
    to: {
      _tag: "TyCon",
      name: "number",
      args: []
    }
  },
  length: {
    _tag: "TyFn",
    from: {
      _tag: "TyCon",
      name: "Array",
      args: [
        {
          _tag: "TyVar",
          id: 0
        }
      ]
    },
    to: {
      _tag: "TyCon",
      name: "number",
      args: []
    }
  },
  map: {
    _tag: "TyFn",
    from: {
      _tag: "TyFn",
      from: {
        _tag: "TyVar",
        id: 0
      },
      to: {
        _tag: "TyVar",
        id: 1
      }
    },
    to: {
      _tag: "TyFn",
      from: {
        _tag: "TyCon",
        name: "Array",
        args: [
          {
            _tag: "TyVar",
            id: 0
          }
        ]
      },
      to: {
        _tag: "TyCon",
        name: "Array",
        args: [
          {
            _tag: "TyVar",
            id: 1
          }
        ]
      }
    }
  },
  filter: {
    _tag: "TyFn",
    from: {
      _tag: "TyFn",
      from: {
        _tag: "TyVar",
        id: 0
      },
      to: {
        _tag: "TyCon",
        name: "bool",
        args: []
      }
    },
    to: {
      _tag: "TyFn",
      from: {
        _tag: "TyCon",
        name: "Array",
        args: [
          {
            _tag: "TyVar",
            id: 0
          }
        ]
      },
      to: {
        _tag: "TyCon",
        name: "Array",
        args: [
          {
            _tag: "TyVar",
            id: 0
          }
        ]
      }
    }
  },
  reduce: {
    _tag: "TyFn",
    from: {
      _tag: "TyFn",
      from: {
        _tag: "TyVar",
        id: 1
      },
      to: {
        _tag: "TyFn",
        from: {
          _tag: "TyVar",
          id: 0
        },
        to: {
          _tag: "TyVar",
          id: 1
        }
      }
    },
    to: {
      _tag: "TyFn",
      from: {
        _tag: "TyVar",
        id: 1
      },
      to: {
        _tag: "TyFn",
        from: {
          _tag: "TyCon",
          name: "Array",
          args: [
            {
              _tag: "TyVar",
              id: 0
            }
          ]
        },
        to: {
          _tag: "TyVar",
          id: 1
        }
      }
    }
  },
  identity: {
    _tag: "TyFn",
    from: {
      _tag: "TyVar",
      id: 0
    },
    to: {
      _tag: "TyVar",
      id: 0
    }
  },
  always: {
    _tag: "TyFn",
    from: {
      _tag: "TyVar",
      id: 0
    },
    to: {
      _tag: "TyFn",
      from: {
        _tag: "TyVar",
        id: 1
      },
      to: {
        _tag: "TyVar",
        id: 0
      }
    }
  },
  compose: {
    _tag: "TyFn",
    from: {
      _tag: "TyFn",
      from: {
        _tag: "TyVar",
        id: 1
      },
      to: {
        _tag: "TyVar",
        id: 2
      }
    },
    to: {
      _tag: "TyFn",
      from: {
        _tag: "TyFn",
        from: {
          _tag: "TyVar",
          id: 0
        },
        to: {
          _tag: "TyVar",
          id: 1
        }
      },
      to: {
        _tag: "TyFn",
        from: {
          _tag: "TyVar",
          id: 0
        },
        to: {
          _tag: "TyVar",
          id: 2
        }
      }
    }
  },
  capitalize: {
    _tag: "TyFn",
    from: {
      _tag: "TyCon",
      name: "string",
      args: []
    },
    to: {
      _tag: "TyCon",
      name: "string",
      args: []
    }
  },
  range: {
    _tag: "TyFn",
    from: {
      _tag: "TyCon",
      name: "number",
      args: []
    },
    to: {
      _tag: "TyFn",
      from: {
        _tag: "TyCon",
        name: "number",
        args: []
      },
      to: {
        _tag: "TyCon",
        name: "List",
        args: [
          {
            _tag: "TyCon",
            name: "number",
            args: []
          }
        ]
      }
    }
  },
  iterate: {
    _tag: "TyFn",
    from: {
      _tag: "TyFn",
      from: {
        _tag: "TyVar",
        id: 0
      },
      to: {
        _tag: "TyVar",
        id: 0
      }
    },
    to: {
      _tag: "TyFn",
      from: {
        _tag: "TyVar",
        id: 0
      },
      to: {
        _tag: "TyCon",
        name: "List",
        args: [
          {
            _tag: "TyVar",
            id: 0
          }
        ]
      }
    }
  },
  repeat: {
    _tag: "TyFn",
    from: {
      _tag: "TyVar",
      id: 0
    },
    to: {
      _tag: "TyCon",
      name: "List",
      args: [
        {
          _tag: "TyVar",
          id: 0
        }
      ]
    }
  },
  take: {
    _tag: "TyFn",
    from: {
      _tag: "TyCon",
      name: "number",
      args: []
    },
    to: {
      _tag: "TyFn",
      from: {
        _tag: "TyCon",
        name: "List",
        args: [
          {
            _tag: "TyVar",
            id: 0
          }
        ]
      },
      to: {
        _tag: "TyCon",
        name: "List",
        args: [
          {
            _tag: "TyVar",
            id: 0
          }
        ]
      }
    }
  },
  takeWhile: {
    _tag: "TyFn",
    from: {
      _tag: "TyFn",
      from: {
        _tag: "TyVar",
        id: 0
      },
      to: {
        _tag: "TyCon",
        name: "bool",
        args: []
      }
    },
    to: {
      _tag: "TyFn",
      from: {
        _tag: "TyCon",
        name: "List",
        args: [
          {
            _tag: "TyVar",
            id: 0
          }
        ]
      },
      to: {
        _tag: "TyCon",
        name: "List",
        args: [
          {
            _tag: "TyVar",
            id: 0
          }
        ]
      }
    }
  },
  drop: {
    _tag: "TyFn",
    from: {
      _tag: "TyCon",
      name: "number",
      args: []
    },
    to: {
      _tag: "TyFn",
      from: {
        _tag: "TyCon",
        name: "List",
        args: [
          {
            _tag: "TyVar",
            id: 0
          }
        ]
      },
      to: {
        _tag: "TyCon",
        name: "List",
        args: [
          {
            _tag: "TyVar",
            id: 0
          }
        ]
      }
    }
  },
  fromArray: {
    _tag: "TyFn",
    from: {
      _tag: "TyCon",
      name: "Array",
      args: [
        {
          _tag: "TyVar",
          id: 0
        }
      ]
    },
    to: {
      _tag: "TyCon",
      name: "List",
      args: [
        {
          _tag: "TyVar",
          id: 0
        }
      ]
    }
  },
  toArray: {
    _tag: "TyFn",
    from: {
      _tag: "TyCon",
      name: "List",
      args: [
        {
          _tag: "TyVar",
          id: 0
        }
      ]
    },
    to: {
      _tag: "TyCon",
      name: "Array",
      args: [
        {
          _tag: "TyVar",
          id: 0
        }
      ]
    }
  }
};
var _namespaces = {
  Array: {
    map: {
      _tag: "TyFn",
      from: {
        _tag: "TyFn",
        from: {
          _tag: "TyVar",
          id: 0
        },
        to: {
          _tag: "TyVar",
          id: 1
        }
      },
      to: {
        _tag: "TyFn",
        from: {
          _tag: "TyCon",
          name: "Array",
          args: [
            {
              _tag: "TyVar",
              id: 0
            }
          ]
        },
        to: {
          _tag: "TyCon",
          name: "Array",
          args: [
            {
              _tag: "TyVar",
              id: 1
            }
          ]
        }
      }
    },
    filter: {
      _tag: "TyFn",
      from: {
        _tag: "TyFn",
        from: {
          _tag: "TyVar",
          id: 0
        },
        to: {
          _tag: "TyCon",
          name: "bool",
          args: []
        }
      },
      to: {
        _tag: "TyFn",
        from: {
          _tag: "TyCon",
          name: "Array",
          args: [
            {
              _tag: "TyVar",
              id: 0
            }
          ]
        },
        to: {
          _tag: "TyCon",
          name: "Array",
          args: [
            {
              _tag: "TyVar",
              id: 0
            }
          ]
        }
      }
    },
    reduce: {
      _tag: "TyFn",
      from: {
        _tag: "TyFn",
        from: {
          _tag: "TyVar",
          id: 1
        },
        to: {
          _tag: "TyFn",
          from: {
            _tag: "TyVar",
            id: 0
          },
          to: {
            _tag: "TyVar",
            id: 1
          }
        }
      },
      to: {
        _tag: "TyFn",
        from: {
          _tag: "TyVar",
          id: 1
        },
        to: {
          _tag: "TyFn",
          from: {
            _tag: "TyCon",
            name: "Array",
            args: [
              {
                _tag: "TyVar",
                id: 0
              }
            ]
          },
          to: {
            _tag: "TyVar",
            id: 1
          }
        }
      }
    },
    length: {
      _tag: "TyFn",
      from: {
        _tag: "TyCon",
        name: "Array",
        args: [
          {
            _tag: "TyVar",
            id: 0
          }
        ]
      },
      to: {
        _tag: "TyCon",
        name: "number",
        args: []
      }
    },
    head: {
      _tag: "TyFn",
      from: {
        _tag: "TyCon",
        name: "Array",
        args: [
          {
            _tag: "TyVar",
            id: 0
          }
        ]
      },
      to: {
        _tag: "TyCon",
        name: "Option",
        args: [
          {
            _tag: "TyVar",
            id: 0
          }
        ]
      }
    },
    get: {
      _tag: "TyFn",
      from: {
        _tag: "TyCon",
        name: "number",
        args: []
      },
      to: {
        _tag: "TyFn",
        from: {
          _tag: "TyCon",
          name: "Array",
          args: [
            {
              _tag: "TyVar",
              id: 0
            }
          ]
        },
        to: {
          _tag: "TyCon",
          name: "Option",
          args: [
            {
              _tag: "TyVar",
              id: 0
            }
          ]
        }
      }
    },
    forEach: {
      _tag: "TyFn",
      from: {
        _tag: "TyFn",
        from: {
          _tag: "TyVar",
          id: 0
        },
        to: {
          _tag: "TyCon",
          name: "unit",
          args: []
        }
      },
      to: {
        _tag: "TyFn",
        from: {
          _tag: "TyCon",
          name: "Array",
          args: [
            {
              _tag: "TyVar",
              id: 0
            }
          ]
        },
        to: {
          _tag: "TyCon",
          name: "unit",
          args: []
        }
      }
    },
    find: {
      _tag: "TyFn",
      from: {
        _tag: "TyFn",
        from: {
          _tag: "TyVar",
          id: 0
        },
        to: {
          _tag: "TyCon",
          name: "bool",
          args: []
        }
      },
      to: {
        _tag: "TyFn",
        from: {
          _tag: "TyCon",
          name: "Array",
          args: [
            {
              _tag: "TyVar",
              id: 0
            }
          ]
        },
        to: {
          _tag: "TyCon",
          name: "Option",
          args: [
            {
              _tag: "TyVar",
              id: 0
            }
          ]
        }
      }
    },
    reverse: {
      _tag: "TyFn",
      from: {
        _tag: "TyCon",
        name: "Array",
        args: [
          {
            _tag: "TyVar",
            id: 0
          }
        ]
      },
      to: {
        _tag: "TyCon",
        name: "Array",
        args: [
          {
            _tag: "TyVar",
            id: 0
          }
        ]
      }
    },
    concat: {
      _tag: "TyFn",
      from: {
        _tag: "TyCon",
        name: "Array",
        args: [
          {
            _tag: "TyVar",
            id: 0
          }
        ]
      },
      to: {
        _tag: "TyFn",
        from: {
          _tag: "TyCon",
          name: "Array",
          args: [
            {
              _tag: "TyVar",
              id: 0
            }
          ]
        },
        to: {
          _tag: "TyCon",
          name: "Array",
          args: [
            {
              _tag: "TyVar",
              id: 0
            }
          ]
        }
      }
    },
    append: {
      _tag: "TyFn",
      from: {
        _tag: "TyVar",
        id: 0
      },
      to: {
        _tag: "TyFn",
        from: {
          _tag: "TyCon",
          name: "Array",
          args: [
            {
              _tag: "TyVar",
              id: 0
            }
          ]
        },
        to: {
          _tag: "TyCon",
          name: "Array",
          args: [
            {
              _tag: "TyVar",
              id: 0
            }
          ]
        }
      }
    },
    prepend: {
      _tag: "TyFn",
      from: {
        _tag: "TyVar",
        id: 0
      },
      to: {
        _tag: "TyFn",
        from: {
          _tag: "TyCon",
          name: "Array",
          args: [
            {
              _tag: "TyVar",
              id: 0
            }
          ]
        },
        to: {
          _tag: "TyCon",
          name: "Array",
          args: [
            {
              _tag: "TyVar",
              id: 0
            }
          ]
        }
      }
    },
    flatMap: {
      _tag: "TyFn",
      from: {
        _tag: "TyFn",
        from: {
          _tag: "TyVar",
          id: 0
        },
        to: {
          _tag: "TyCon",
          name: "Array",
          args: [
            {
              _tag: "TyVar",
              id: 1
            }
          ]
        }
      },
      to: {
        _tag: "TyFn",
        from: {
          _tag: "TyCon",
          name: "Array",
          args: [
            {
              _tag: "TyVar",
              id: 0
            }
          ]
        },
        to: {
          _tag: "TyCon",
          name: "Array",
          args: [
            {
              _tag: "TyVar",
              id: 1
            }
          ]
        }
      }
    },
    take: {
      _tag: "TyFn",
      from: {
        _tag: "TyCon",
        name: "number",
        args: []
      },
      to: {
        _tag: "TyFn",
        from: {
          _tag: "TyCon",
          name: "Array",
          args: [
            {
              _tag: "TyVar",
              id: 0
            }
          ]
        },
        to: {
          _tag: "TyCon",
          name: "Array",
          args: [
            {
              _tag: "TyVar",
              id: 0
            }
          ]
        }
      }
    },
    drop: {
      _tag: "TyFn",
      from: {
        _tag: "TyCon",
        name: "number",
        args: []
      },
      to: {
        _tag: "TyFn",
        from: {
          _tag: "TyCon",
          name: "Array",
          args: [
            {
              _tag: "TyVar",
              id: 0
            }
          ]
        },
        to: {
          _tag: "TyCon",
          name: "Array",
          args: [
            {
              _tag: "TyVar",
              id: 0
            }
          ]
        }
      }
    },
    tail: {
      _tag: "TyFn",
      from: {
        _tag: "TyCon",
        name: "Array",
        args: [
          {
            _tag: "TyVar",
            id: 0
          }
        ]
      },
      to: {
        _tag: "TyCon",
        name: "Array",
        args: [
          {
            _tag: "TyVar",
            id: 0
          }
        ]
      }
    },
    contains: {
      _tag: "TyFn",
      from: {
        _tag: "TyVar",
        id: 0
      },
      to: {
        _tag: "TyFn",
        from: {
          _tag: "TyCon",
          name: "Array",
          args: [
            {
              _tag: "TyVar",
              id: 0
            }
          ]
        },
        to: {
          _tag: "TyCon",
          name: "bool",
          args: []
        }
      }
    },
    sort: {
      _tag: "TyFn",
      from: {
        _tag: "TyCon",
        name: "Array",
        args: [
          {
            _tag: "TyVar",
            id: 0
          }
        ]
      },
      to: {
        _tag: "TyCon",
        name: "Array",
        args: [
          {
            _tag: "TyVar",
            id: 0
          }
        ]
      }
    },
    sortBy: {
      _tag: "TyFn",
      from: {
        _tag: "TyFn",
        from: {
          _tag: "TyVar",
          id: 0
        },
        to: {
          _tag: "TyVar",
          id: 1
        }
      },
      to: {
        _tag: "TyFn",
        from: {
          _tag: "TyCon",
          name: "Array",
          args: [
            {
              _tag: "TyVar",
              id: 0
            }
          ]
        },
        to: {
          _tag: "TyCon",
          name: "Array",
          args: [
            {
              _tag: "TyVar",
              id: 0
            }
          ]
        }
      }
    },
    dedupe: {
      _tag: "TyFn",
      from: {
        _tag: "TyCon",
        name: "Array",
        args: [
          {
            _tag: "TyVar",
            id: 0
          }
        ]
      },
      to: {
        _tag: "TyCon",
        name: "Array",
        args: [
          {
            _tag: "TyVar",
            id: 0
          }
        ]
      }
    },
    dedupeBy: {
      _tag: "TyFn",
      from: {
        _tag: "TyFn",
        from: {
          _tag: "TyVar",
          id: 0
        },
        to: {
          _tag: "TyVar",
          id: 1
        }
      },
      to: {
        _tag: "TyFn",
        from: {
          _tag: "TyCon",
          name: "Array",
          args: [
            {
              _tag: "TyVar",
              id: 0
            }
          ]
        },
        to: {
          _tag: "TyCon",
          name: "Array",
          args: [
            {
              _tag: "TyVar",
              id: 0
            }
          ]
        }
      }
    },
    max: {
      _tag: "TyFn",
      from: {
        _tag: "TyCon",
        name: "Array",
        args: [
          {
            _tag: "TyVar",
            id: 0
          }
        ]
      },
      to: {
        _tag: "TyCon",
        name: "Option",
        args: [
          {
            _tag: "TyVar",
            id: 0
          }
        ]
      }
    },
    min: {
      _tag: "TyFn",
      from: {
        _tag: "TyCon",
        name: "Array",
        args: [
          {
            _tag: "TyVar",
            id: 0
          }
        ]
      },
      to: {
        _tag: "TyCon",
        name: "Option",
        args: [
          {
            _tag: "TyVar",
            id: 0
          }
        ]
      }
    },
    maxBy: {
      _tag: "TyFn",
      from: {
        _tag: "TyFn",
        from: {
          _tag: "TyVar",
          id: 0
        },
        to: {
          _tag: "TyVar",
          id: 1
        }
      },
      to: {
        _tag: "TyFn",
        from: {
          _tag: "TyCon",
          name: "Array",
          args: [
            {
              _tag: "TyVar",
              id: 0
            }
          ]
        },
        to: {
          _tag: "TyCon",
          name: "Option",
          args: [
            {
              _tag: "TyVar",
              id: 0
            }
          ]
        }
      }
    },
    minBy: {
      _tag: "TyFn",
      from: {
        _tag: "TyFn",
        from: {
          _tag: "TyVar",
          id: 0
        },
        to: {
          _tag: "TyVar",
          id: 1
        }
      },
      to: {
        _tag: "TyFn",
        from: {
          _tag: "TyCon",
          name: "Array",
          args: [
            {
              _tag: "TyVar",
              id: 0
            }
          ]
        },
        to: {
          _tag: "TyCon",
          name: "Option",
          args: [
            {
              _tag: "TyVar",
              id: 0
            }
          ]
        }
      }
    }
  },
  List: {
    map: {
      _tag: "TyFn",
      from: {
        _tag: "TyFn",
        from: {
          _tag: "TyVar",
          id: 0
        },
        to: {
          _tag: "TyVar",
          id: 1
        }
      },
      to: {
        _tag: "TyFn",
        from: {
          _tag: "TyCon",
          name: "List",
          args: [
            {
              _tag: "TyVar",
              id: 0
            }
          ]
        },
        to: {
          _tag: "TyCon",
          name: "List",
          args: [
            {
              _tag: "TyVar",
              id: 1
            }
          ]
        }
      }
    },
    filter: {
      _tag: "TyFn",
      from: {
        _tag: "TyFn",
        from: {
          _tag: "TyVar",
          id: 0
        },
        to: {
          _tag: "TyCon",
          name: "bool",
          args: []
        }
      },
      to: {
        _tag: "TyFn",
        from: {
          _tag: "TyCon",
          name: "List",
          args: [
            {
              _tag: "TyVar",
              id: 0
            }
          ]
        },
        to: {
          _tag: "TyCon",
          name: "List",
          args: [
            {
              _tag: "TyVar",
              id: 0
            }
          ]
        }
      }
    },
    concat: {
      _tag: "TyFn",
      from: {
        _tag: "TyCon",
        name: "List",
        args: [
          {
            _tag: "TyVar",
            id: 0
          }
        ]
      },
      to: {
        _tag: "TyFn",
        from: {
          _tag: "TyCon",
          name: "List",
          args: [
            {
              _tag: "TyVar",
              id: 0
            }
          ]
        },
        to: {
          _tag: "TyCon",
          name: "List",
          args: [
            {
              _tag: "TyVar",
              id: 0
            }
          ]
        }
      }
    },
    flatMap: {
      _tag: "TyFn",
      from: {
        _tag: "TyFn",
        from: {
          _tag: "TyVar",
          id: 0
        },
        to: {
          _tag: "TyCon",
          name: "List",
          args: [
            {
              _tag: "TyVar",
              id: 1
            }
          ]
        }
      },
      to: {
        _tag: "TyFn",
        from: {
          _tag: "TyCon",
          name: "List",
          args: [
            {
              _tag: "TyVar",
              id: 0
            }
          ]
        },
        to: {
          _tag: "TyCon",
          name: "List",
          args: [
            {
              _tag: "TyVar",
              id: 1
            }
          ]
        }
      }
    },
    head: {
      _tag: "TyFn",
      from: {
        _tag: "TyCon",
        name: "List",
        args: [
          {
            _tag: "TyVar",
            id: 0
          }
        ]
      },
      to: {
        _tag: "TyCon",
        name: "Option",
        args: [
          {
            _tag: "TyVar",
            id: 0
          }
        ]
      }
    },
    empty: {
      _tag: "TyCon",
      name: "List",
      args: [
        {
          _tag: "TyVar",
          id: 0
        }
      ]
    }
  },
  Set: {
    has: {
      _tag: "TyFn",
      from: {
        _tag: "TyVar",
        id: 0
      },
      to: {
        _tag: "TyFn",
        from: {
          _tag: "TyCon",
          name: "Set",
          args: [
            {
              _tag: "TyVar",
              id: 0
            }
          ]
        },
        to: {
          _tag: "TyCon",
          name: "bool",
          args: []
        }
      }
    },
    add: {
      _tag: "TyFn",
      from: {
        _tag: "TyVar",
        id: 0
      },
      to: {
        _tag: "TyFn",
        from: {
          _tag: "TyCon",
          name: "Set",
          args: [
            {
              _tag: "TyVar",
              id: 0
            }
          ]
        },
        to: {
          _tag: "TyCon",
          name: "Set",
          args: [
            {
              _tag: "TyVar",
              id: 0
            }
          ]
        }
      }
    },
    delete: {
      _tag: "TyFn",
      from: {
        _tag: "TyVar",
        id: 0
      },
      to: {
        _tag: "TyFn",
        from: {
          _tag: "TyCon",
          name: "Set",
          args: [
            {
              _tag: "TyVar",
              id: 0
            }
          ]
        },
        to: {
          _tag: "TyCon",
          name: "Set",
          args: [
            {
              _tag: "TyVar",
              id: 0
            }
          ]
        }
      }
    },
    size: {
      _tag: "TyFn",
      from: {
        _tag: "TyCon",
        name: "Set",
        args: [
          {
            _tag: "TyVar",
            id: 0
          }
        ]
      },
      to: {
        _tag: "TyCon",
        name: "number",
        args: []
      }
    },
    toArray: {
      _tag: "TyFn",
      from: {
        _tag: "TyCon",
        name: "Set",
        args: [
          {
            _tag: "TyVar",
            id: 0
          }
        ]
      },
      to: {
        _tag: "TyCon",
        name: "Array",
        args: [
          {
            _tag: "TyVar",
            id: 0
          }
        ]
      }
    },
    fromArray: {
      _tag: "TyFn",
      from: {
        _tag: "TyCon",
        name: "Array",
        args: [
          {
            _tag: "TyVar",
            id: 0
          }
        ]
      },
      to: {
        _tag: "TyCon",
        name: "Set",
        args: [
          {
            _tag: "TyVar",
            id: 0
          }
        ]
      }
    },
    empty: {
      _tag: "TyCon",
      name: "Set",
      args: [
        {
          _tag: "TyVar",
          id: 0
        }
      ]
    },
    union: {
      _tag: "TyFn",
      from: {
        _tag: "TyCon",
        name: "Set",
        args: [
          {
            _tag: "TyVar",
            id: 0
          }
        ]
      },
      to: {
        _tag: "TyFn",
        from: {
          _tag: "TyCon",
          name: "Set",
          args: [
            {
              _tag: "TyVar",
              id: 0
            }
          ]
        },
        to: {
          _tag: "TyCon",
          name: "Set",
          args: [
            {
              _tag: "TyVar",
              id: 0
            }
          ]
        }
      }
    },
    intersect: {
      _tag: "TyFn",
      from: {
        _tag: "TyCon",
        name: "Set",
        args: [
          {
            _tag: "TyVar",
            id: 0
          }
        ]
      },
      to: {
        _tag: "TyFn",
        from: {
          _tag: "TyCon",
          name: "Set",
          args: [
            {
              _tag: "TyVar",
              id: 0
            }
          ]
        },
        to: {
          _tag: "TyCon",
          name: "Set",
          args: [
            {
              _tag: "TyVar",
              id: 0
            }
          ]
        }
      }
    },
    diff: {
      _tag: "TyFn",
      from: {
        _tag: "TyCon",
        name: "Set",
        args: [
          {
            _tag: "TyVar",
            id: 0
          }
        ]
      },
      to: {
        _tag: "TyFn",
        from: {
          _tag: "TyCon",
          name: "Set",
          args: [
            {
              _tag: "TyVar",
              id: 0
            }
          ]
        },
        to: {
          _tag: "TyCon",
          name: "Set",
          args: [
            {
              _tag: "TyVar",
              id: 0
            }
          ]
        }
      }
    }
  },
  Map: {
    has: {
      _tag: "TyFn",
      from: {
        _tag: "TyVar",
        id: 0
      },
      to: {
        _tag: "TyFn",
        from: {
          _tag: "TyCon",
          name: "Map",
          args: [
            {
              _tag: "TyVar",
              id: 0
            },
            {
              _tag: "TyVar",
              id: 1
            }
          ]
        },
        to: {
          _tag: "TyCon",
          name: "bool",
          args: []
        }
      }
    },
    getOr: {
      _tag: "TyFn",
      from: {
        _tag: "TyVar",
        id: 1
      },
      to: {
        _tag: "TyFn",
        from: {
          _tag: "TyVar",
          id: 0
        },
        to: {
          _tag: "TyFn",
          from: {
            _tag: "TyCon",
            name: "Map",
            args: [
              {
                _tag: "TyVar",
                id: 0
              },
              {
                _tag: "TyVar",
                id: 1
              }
            ]
          },
          to: {
            _tag: "TyVar",
            id: 1
          }
        }
      }
    },
    set: {
      _tag: "TyFn",
      from: {
        _tag: "TyVar",
        id: 0
      },
      to: {
        _tag: "TyFn",
        from: {
          _tag: "TyVar",
          id: 1
        },
        to: {
          _tag: "TyFn",
          from: {
            _tag: "TyCon",
            name: "Map",
            args: [
              {
                _tag: "TyVar",
                id: 0
              },
              {
                _tag: "TyVar",
                id: 1
              }
            ]
          },
          to: {
            _tag: "TyCon",
            name: "Map",
            args: [
              {
                _tag: "TyVar",
                id: 0
              },
              {
                _tag: "TyVar",
                id: 1
              }
            ]
          }
        }
      }
    },
    delete: {
      _tag: "TyFn",
      from: {
        _tag: "TyVar",
        id: 0
      },
      to: {
        _tag: "TyFn",
        from: {
          _tag: "TyCon",
          name: "Map",
          args: [
            {
              _tag: "TyVar",
              id: 0
            },
            {
              _tag: "TyVar",
              id: 1
            }
          ]
        },
        to: {
          _tag: "TyCon",
          name: "Map",
          args: [
            {
              _tag: "TyVar",
              id: 0
            },
            {
              _tag: "TyVar",
              id: 1
            }
          ]
        }
      }
    },
    size: {
      _tag: "TyFn",
      from: {
        _tag: "TyCon",
        name: "Map",
        args: [
          {
            _tag: "TyVar",
            id: 0
          },
          {
            _tag: "TyVar",
            id: 1
          }
        ]
      },
      to: {
        _tag: "TyCon",
        name: "number",
        args: []
      }
    },
    keys: {
      _tag: "TyFn",
      from: {
        _tag: "TyCon",
        name: "Map",
        args: [
          {
            _tag: "TyVar",
            id: 0
          },
          {
            _tag: "TyVar",
            id: 1
          }
        ]
      },
      to: {
        _tag: "TyCon",
        name: "Array",
        args: [
          {
            _tag: "TyVar",
            id: 0
          }
        ]
      }
    },
    values: {
      _tag: "TyFn",
      from: {
        _tag: "TyCon",
        name: "Map",
        args: [
          {
            _tag: "TyVar",
            id: 0
          },
          {
            _tag: "TyVar",
            id: 1
          }
        ]
      },
      to: {
        _tag: "TyCon",
        name: "Array",
        args: [
          {
            _tag: "TyVar",
            id: 1
          }
        ]
      }
    },
    get: {
      _tag: "TyFn",
      from: {
        _tag: "TyVar",
        id: 0
      },
      to: {
        _tag: "TyFn",
        from: {
          _tag: "TyCon",
          name: "Map",
          args: [
            {
              _tag: "TyVar",
              id: 0
            },
            {
              _tag: "TyVar",
              id: 1
            }
          ]
        },
        to: {
          _tag: "TyCon",
          name: "Option",
          args: [
            {
              _tag: "TyVar",
              id: 1
            }
          ]
        }
      }
    },
    fromEntries: {
      _tag: "TyFn",
      from: {
        _tag: "TyCon",
        name: "Array",
        args: [
          {
            _tag: "TyCon",
            name: "tuple",
            args: [
              {
                _tag: "TyVar",
                id: 0
              },
              {
                _tag: "TyVar",
                id: 1
              }
            ]
          }
        ]
      },
      to: {
        _tag: "TyCon",
        name: "Map",
        args: [
          {
            _tag: "TyVar",
            id: 0
          },
          {
            _tag: "TyVar",
            id: 1
          }
        ]
      }
    },
    empty: {
      _tag: "TyCon",
      name: "Map",
      args: [
        {
          _tag: "TyVar",
          id: 0
        },
        {
          _tag: "TyVar",
          id: 1
        }
      ]
    }
  },
  Dict: {
    empty: {
      _tag: "TyCon",
      name: "Dict",
      args: [
        {
          _tag: "TyVar",
          id: 0
        }
      ]
    },
    has: {
      _tag: "TyFn",
      from: {
        _tag: "TyCon",
        name: "string",
        args: []
      },
      to: {
        _tag: "TyFn",
        from: {
          _tag: "TyCon",
          name: "Dict",
          args: [
            {
              _tag: "TyVar",
              id: 0
            }
          ]
        },
        to: {
          _tag: "TyCon",
          name: "bool",
          args: []
        }
      }
    },
    get: {
      _tag: "TyFn",
      from: {
        _tag: "TyCon",
        name: "string",
        args: []
      },
      to: {
        _tag: "TyFn",
        from: {
          _tag: "TyCon",
          name: "Dict",
          args: [
            {
              _tag: "TyVar",
              id: 0
            }
          ]
        },
        to: {
          _tag: "TyCon",
          name: "Option",
          args: [
            {
              _tag: "TyVar",
              id: 0
            }
          ]
        }
      }
    },
    getOr: {
      _tag: "TyFn",
      from: {
        _tag: "TyVar",
        id: 0
      },
      to: {
        _tag: "TyFn",
        from: {
          _tag: "TyCon",
          name: "string",
          args: []
        },
        to: {
          _tag: "TyFn",
          from: {
            _tag: "TyCon",
            name: "Dict",
            args: [
              {
                _tag: "TyVar",
                id: 0
              }
            ]
          },
          to: {
            _tag: "TyVar",
            id: 0
          }
        }
      }
    },
    set: {
      _tag: "TyFn",
      from: {
        _tag: "TyCon",
        name: "string",
        args: []
      },
      to: {
        _tag: "TyFn",
        from: {
          _tag: "TyVar",
          id: 0
        },
        to: {
          _tag: "TyFn",
          from: {
            _tag: "TyCon",
            name: "Dict",
            args: [
              {
                _tag: "TyVar",
                id: 0
              }
            ]
          },
          to: {
            _tag: "TyCon",
            name: "Dict",
            args: [
              {
                _tag: "TyVar",
                id: 0
              }
            ]
          }
        }
      }
    },
    remove: {
      _tag: "TyFn",
      from: {
        _tag: "TyCon",
        name: "string",
        args: []
      },
      to: {
        _tag: "TyFn",
        from: {
          _tag: "TyCon",
          name: "Dict",
          args: [
            {
              _tag: "TyVar",
              id: 0
            }
          ]
        },
        to: {
          _tag: "TyCon",
          name: "Dict",
          args: [
            {
              _tag: "TyVar",
              id: 0
            }
          ]
        }
      }
    },
    size: {
      _tag: "TyFn",
      from: {
        _tag: "TyCon",
        name: "Dict",
        args: [
          {
            _tag: "TyVar",
            id: 0
          }
        ]
      },
      to: {
        _tag: "TyCon",
        name: "number",
        args: []
      }
    },
    keys: {
      _tag: "TyFn",
      from: {
        _tag: "TyCon",
        name: "Dict",
        args: [
          {
            _tag: "TyVar",
            id: 0
          }
        ]
      },
      to: {
        _tag: "TyCon",
        name: "Array",
        args: [
          {
            _tag: "TyCon",
            name: "string",
            args: []
          }
        ]
      }
    },
    values: {
      _tag: "TyFn",
      from: {
        _tag: "TyCon",
        name: "Dict",
        args: [
          {
            _tag: "TyVar",
            id: 0
          }
        ]
      },
      to: {
        _tag: "TyCon",
        name: "Array",
        args: [
          {
            _tag: "TyVar",
            id: 0
          }
        ]
      }
    },
    entries: {
      _tag: "TyFn",
      from: {
        _tag: "TyCon",
        name: "Dict",
        args: [
          {
            _tag: "TyVar",
            id: 0
          }
        ]
      },
      to: {
        _tag: "TyCon",
        name: "Array",
        args: [
          {
            _tag: "TyCon",
            name: "tuple",
            args: [
              {
                _tag: "TyCon",
                name: "string",
                args: []
              },
              {
                _tag: "TyVar",
                id: 0
              }
            ]
          }
        ]
      }
    },
    fromEntries: {
      _tag: "TyFn",
      from: {
        _tag: "TyCon",
        name: "Array",
        args: [
          {
            _tag: "TyCon",
            name: "tuple",
            args: [
              {
                _tag: "TyCon",
                name: "string",
                args: []
              },
              {
                _tag: "TyVar",
                id: 0
              }
            ]
          }
        ]
      },
      to: {
        _tag: "TyCon",
        name: "Dict",
        args: [
          {
            _tag: "TyVar",
            id: 0
          }
        ]
      }
    },
    map: {
      _tag: "TyFn",
      from: {
        _tag: "TyFn",
        from: {
          _tag: "TyVar",
          id: 0
        },
        to: {
          _tag: "TyVar",
          id: 1
        }
      },
      to: {
        _tag: "TyFn",
        from: {
          _tag: "TyCon",
          name: "Dict",
          args: [
            {
              _tag: "TyVar",
              id: 0
            }
          ]
        },
        to: {
          _tag: "TyCon",
          name: "Dict",
          args: [
            {
              _tag: "TyVar",
              id: 1
            }
          ]
        }
      }
    }
  },
  Option: {
    map: {
      _tag: "TyFn",
      from: {
        _tag: "TyFn",
        from: {
          _tag: "TyVar",
          id: 0
        },
        to: {
          _tag: "TyVar",
          id: 1
        }
      },
      to: {
        _tag: "TyFn",
        from: {
          _tag: "TyCon",
          name: "Option",
          args: [
            {
              _tag: "TyVar",
              id: 0
            }
          ]
        },
        to: {
          _tag: "TyCon",
          name: "Option",
          args: [
            {
              _tag: "TyVar",
              id: 1
            }
          ]
        }
      }
    },
    flatMap: {
      _tag: "TyFn",
      from: {
        _tag: "TyFn",
        from: {
          _tag: "TyVar",
          id: 0
        },
        to: {
          _tag: "TyCon",
          name: "Option",
          args: [
            {
              _tag: "TyVar",
              id: 1
            }
          ]
        }
      },
      to: {
        _tag: "TyFn",
        from: {
          _tag: "TyCon",
          name: "Option",
          args: [
            {
              _tag: "TyVar",
              id: 0
            }
          ]
        },
        to: {
          _tag: "TyCon",
          name: "Option",
          args: [
            {
              _tag: "TyVar",
              id: 1
            }
          ]
        }
      }
    },
    mapOr: {
      _tag: "TyFn",
      from: {
        _tag: "TyVar",
        id: 1
      },
      to: {
        _tag: "TyFn",
        from: {
          _tag: "TyFn",
          from: {
            _tag: "TyVar",
            id: 0
          },
          to: {
            _tag: "TyVar",
            id: 1
          }
        },
        to: {
          _tag: "TyFn",
          from: {
            _tag: "TyCon",
            name: "Option",
            args: [
              {
                _tag: "TyVar",
                id: 0
              }
            ]
          },
          to: {
            _tag: "TyVar",
            id: 1
          }
        }
      }
    },
    exists: {
      _tag: "TyFn",
      from: {
        _tag: "TyFn",
        from: {
          _tag: "TyVar",
          id: 0
        },
        to: {
          _tag: "TyCon",
          name: "bool",
          args: []
        }
      },
      to: {
        _tag: "TyFn",
        from: {
          _tag: "TyCon",
          name: "Option",
          args: [
            {
              _tag: "TyVar",
              id: 0
            }
          ]
        },
        to: {
          _tag: "TyCon",
          name: "bool",
          args: []
        }
      }
    },
    contains: {
      _tag: "TyFn",
      from: {
        _tag: "TyVar",
        id: 0
      },
      to: {
        _tag: "TyFn",
        from: {
          _tag: "TyCon",
          name: "Option",
          args: [
            {
              _tag: "TyVar",
              id: 0
            }
          ]
        },
        to: {
          _tag: "TyCon",
          name: "bool",
          args: []
        }
      }
    },
    unwrapOr: {
      _tag: "TyFn",
      from: {
        _tag: "TyVar",
        id: 0
      },
      to: {
        _tag: "TyFn",
        from: {
          _tag: "TyCon",
          name: "Option",
          args: [
            {
              _tag: "TyVar",
              id: 0
            }
          ]
        },
        to: {
          _tag: "TyVar",
          id: 0
        }
      }
    },
    orElse: {
      _tag: "TyFn",
      from: {
        _tag: "TyCon",
        name: "Option",
        args: [
          {
            _tag: "TyVar",
            id: 0
          }
        ]
      },
      to: {
        _tag: "TyFn",
        from: {
          _tag: "TyCon",
          name: "Option",
          args: [
            {
              _tag: "TyVar",
              id: 0
            }
          ]
        },
        to: {
          _tag: "TyCon",
          name: "Option",
          args: [
            {
              _tag: "TyVar",
              id: 0
            }
          ]
        }
      }
    },
    isSome: {
      _tag: "TyFn",
      from: {
        _tag: "TyCon",
        name: "Option",
        args: [
          {
            _tag: "TyVar",
            id: 0
          }
        ]
      },
      to: {
        _tag: "TyCon",
        name: "bool",
        args: []
      }
    },
    isNone: {
      _tag: "TyFn",
      from: {
        _tag: "TyCon",
        name: "Option",
        args: [
          {
            _tag: "TyVar",
            id: 0
          }
        ]
      },
      to: {
        _tag: "TyCon",
        name: "bool",
        args: []
      }
    }
  },
  Result: {
    map: {
      _tag: "TyFn",
      from: {
        _tag: "TyFn",
        from: {
          _tag: "TyVar",
          id: 0
        },
        to: {
          _tag: "TyVar",
          id: 1
        }
      },
      to: {
        _tag: "TyFn",
        from: {
          _tag: "TyCon",
          name: "Result",
          args: [
            {
              _tag: "TyVar",
              id: 0
            },
            {
              _tag: "TyVar",
              id: 2
            }
          ]
        },
        to: {
          _tag: "TyCon",
          name: "Result",
          args: [
            {
              _tag: "TyVar",
              id: 1
            },
            {
              _tag: "TyVar",
              id: 2
            }
          ]
        }
      }
    },
    mapErr: {
      _tag: "TyFn",
      from: {
        _tag: "TyFn",
        from: {
          _tag: "TyVar",
          id: 2
        },
        to: {
          _tag: "TyVar",
          id: 1
        }
      },
      to: {
        _tag: "TyFn",
        from: {
          _tag: "TyCon",
          name: "Result",
          args: [
            {
              _tag: "TyVar",
              id: 0
            },
            {
              _tag: "TyVar",
              id: 2
            }
          ]
        },
        to: {
          _tag: "TyCon",
          name: "Result",
          args: [
            {
              _tag: "TyVar",
              id: 0
            },
            {
              _tag: "TyVar",
              id: 1
            }
          ]
        }
      }
    },
    flatMap: {
      _tag: "TyFn",
      from: {
        _tag: "TyFn",
        from: {
          _tag: "TyVar",
          id: 0
        },
        to: {
          _tag: "TyCon",
          name: "Result",
          args: [
            {
              _tag: "TyVar",
              id: 1
            },
            {
              _tag: "TyVar",
              id: 2
            }
          ]
        }
      },
      to: {
        _tag: "TyFn",
        from: {
          _tag: "TyCon",
          name: "Result",
          args: [
            {
              _tag: "TyVar",
              id: 0
            },
            {
              _tag: "TyVar",
              id: 2
            }
          ]
        },
        to: {
          _tag: "TyCon",
          name: "Result",
          args: [
            {
              _tag: "TyVar",
              id: 1
            },
            {
              _tag: "TyVar",
              id: 2
            }
          ]
        }
      }
    },
    unwrapOr: {
      _tag: "TyFn",
      from: {
        _tag: "TyVar",
        id: 0
      },
      to: {
        _tag: "TyFn",
        from: {
          _tag: "TyCon",
          name: "Result",
          args: [
            {
              _tag: "TyVar",
              id: 0
            },
            {
              _tag: "TyVar",
              id: 2
            }
          ]
        },
        to: {
          _tag: "TyVar",
          id: 0
        }
      }
    },
    isOk: {
      _tag: "TyFn",
      from: {
        _tag: "TyCon",
        name: "Result",
        args: [
          {
            _tag: "TyVar",
            id: 0
          },
          {
            _tag: "TyVar",
            id: 2
          }
        ]
      },
      to: {
        _tag: "TyCon",
        name: "bool",
        args: []
      }
    },
    isErr: {
      _tag: "TyFn",
      from: {
        _tag: "TyCon",
        name: "Result",
        args: [
          {
            _tag: "TyVar",
            id: 0
          },
          {
            _tag: "TyVar",
            id: 2
          }
        ]
      },
      to: {
        _tag: "TyCon",
        name: "bool",
        args: []
      }
    }
  },
  Task: {
    of: {
      _tag: "TyFn",
      from: {
        _tag: "TyVar",
        id: 0
      },
      to: {
        _tag: "TyCon",
        name: "Task",
        args: [
          {
            _tag: "TyVar",
            id: 0
          },
          {
            _tag: "TyVar",
            id: 2
          }
        ]
      }
    },
    fail: {
      _tag: "TyFn",
      from: {
        _tag: "TyVar",
        id: 2
      },
      to: {
        _tag: "TyCon",
        name: "Task",
        args: [
          {
            _tag: "TyVar",
            id: 0
          },
          {
            _tag: "TyVar",
            id: 2
          }
        ]
      }
    },
    map: {
      _tag: "TyFn",
      from: {
        _tag: "TyFn",
        from: {
          _tag: "TyVar",
          id: 0
        },
        to: {
          _tag: "TyVar",
          id: 1
        }
      },
      to: {
        _tag: "TyFn",
        from: {
          _tag: "TyCon",
          name: "Task",
          args: [
            {
              _tag: "TyVar",
              id: 0
            },
            {
              _tag: "TyVar",
              id: 2
            }
          ]
        },
        to: {
          _tag: "TyCon",
          name: "Task",
          args: [
            {
              _tag: "TyVar",
              id: 1
            },
            {
              _tag: "TyVar",
              id: 2
            }
          ]
        }
      }
    },
    mapErr: {
      _tag: "TyFn",
      from: {
        _tag: "TyFn",
        from: {
          _tag: "TyVar",
          id: 2
        },
        to: {
          _tag: "TyVar",
          id: 1
        }
      },
      to: {
        _tag: "TyFn",
        from: {
          _tag: "TyCon",
          name: "Task",
          args: [
            {
              _tag: "TyVar",
              id: 0
            },
            {
              _tag: "TyVar",
              id: 2
            }
          ]
        },
        to: {
          _tag: "TyCon",
          name: "Task",
          args: [
            {
              _tag: "TyVar",
              id: 0
            },
            {
              _tag: "TyVar",
              id: 1
            }
          ]
        }
      }
    },
    andThen: {
      _tag: "TyFn",
      from: {
        _tag: "TyFn",
        from: {
          _tag: "TyVar",
          id: 0
        },
        to: {
          _tag: "TyCon",
          name: "Task",
          args: [
            {
              _tag: "TyVar",
              id: 1
            },
            {
              _tag: "TyVar",
              id: 2
            }
          ]
        }
      },
      to: {
        _tag: "TyFn",
        from: {
          _tag: "TyCon",
          name: "Task",
          args: [
            {
              _tag: "TyVar",
              id: 0
            },
            {
              _tag: "TyVar",
              id: 2
            }
          ]
        },
        to: {
          _tag: "TyCon",
          name: "Task",
          args: [
            {
              _tag: "TyVar",
              id: 1
            },
            {
              _tag: "TyVar",
              id: 2
            }
          ]
        }
      }
    },
    recover: {
      _tag: "TyFn",
      from: {
        _tag: "TyFn",
        from: {
          _tag: "TyVar",
          id: 2
        },
        to: {
          _tag: "TyCon",
          name: "Task",
          args: [
            {
              _tag: "TyVar",
              id: 0
            },
            {
              _tag: "TyVar",
              id: 1
            }
          ]
        }
      },
      to: {
        _tag: "TyFn",
        from: {
          _tag: "TyCon",
          name: "Task",
          args: [
            {
              _tag: "TyVar",
              id: 0
            },
            {
              _tag: "TyVar",
              id: 2
            }
          ]
        },
        to: {
          _tag: "TyCon",
          name: "Task",
          args: [
            {
              _tag: "TyVar",
              id: 0
            },
            {
              _tag: "TyVar",
              id: 1
            }
          ]
        }
      }
    },
    fromResult: {
      _tag: "TyFn",
      from: {
        _tag: "TyCon",
        name: "Result",
        args: [
          {
            _tag: "TyVar",
            id: 0
          },
          {
            _tag: "TyVar",
            id: 2
          }
        ]
      },
      to: {
        _tag: "TyCon",
        name: "Task",
        args: [
          {
            _tag: "TyVar",
            id: 0
          },
          {
            _tag: "TyVar",
            id: 2
          }
        ]
      }
    },
    match: {
      _tag: "TyFn",
      from: {
        _tag: "TyFn",
        from: {
          _tag: "TyVar",
          id: 0
        },
        to: {
          _tag: "TyVar",
          id: 1
        }
      },
      to: {
        _tag: "TyFn",
        from: {
          _tag: "TyFn",
          from: {
            _tag: "TyVar",
            id: 2
          },
          to: {
            _tag: "TyVar",
            id: 1
          }
        },
        to: {
          _tag: "TyFn",
          from: {
            _tag: "TyCon",
            name: "Task",
            args: [
              {
                _tag: "TyVar",
                id: 0
              },
              {
                _tag: "TyVar",
                id: 2
              }
            ]
          },
          to: {
            _tag: "TyCon",
            name: "Task",
            args: [
              {
                _tag: "TyVar",
                id: 1
              },
              {
                _tag: "TyVar",
                id: 3
              }
            ]
          }
        }
      }
    },
    delay: {
      _tag: "TyFn",
      from: {
        _tag: "TyCon",
        name: "number",
        args: []
      },
      to: {
        _tag: "TyFn",
        from: {
          _tag: "TyVar",
          id: 0
        },
        to: {
          _tag: "TyCon",
          name: "Task",
          args: [
            {
              _tag: "TyVar",
              id: 0
            },
            {
              _tag: "TyVar",
              id: 2
            }
          ]
        }
      }
    },
    run: {
      _tag: "TyFn",
      from: {
        _tag: "TyCon",
        name: "Task",
        args: [
          {
            _tag: "TyVar",
            id: 0
          },
          {
            _tag: "TyVar",
            id: 2
          }
        ]
      },
      to: {
        _tag: "TyCon",
        name: "Promise",
        args: [
          {
            _tag: "TyCon",
            name: "Result",
            args: [
              {
                _tag: "TyVar",
                id: 0
              },
              {
                _tag: "TyVar",
                id: 2
              }
            ]
          }
        ]
      }
    },
    runWith: {
      _tag: "TyFn",
      from: {
        _tag: "TyCon",
        name: "AbortSignal",
        args: []
      },
      to: {
        _tag: "TyFn",
        from: {
          _tag: "TyCon",
          name: "Task",
          args: [
            {
              _tag: "TyVar",
              id: 0
            },
            {
              _tag: "TyVar",
              id: 2
            }
          ]
        },
        to: {
          _tag: "TyCon",
          name: "Promise",
          args: [
            {
              _tag: "TyCon",
              name: "Result",
              args: [
                {
                  _tag: "TyVar",
                  id: 0
                },
                {
                  _tag: "TyVar",
                  id: 2
                }
              ]
            }
          ]
        }
      }
    },
    all: {
      _tag: "TyFn",
      from: {
        _tag: "TyCon",
        name: "Array",
        args: [
          {
            _tag: "TyCon",
            name: "Task",
            args: [
              {
                _tag: "TyVar",
                id: 0
              },
              {
                _tag: "TyVar",
                id: 2
              }
            ]
          }
        ]
      },
      to: {
        _tag: "TyCon",
        name: "Task",
        args: [
          {
            _tag: "TyCon",
            name: "Array",
            args: [
              {
                _tag: "TyVar",
                id: 0
              }
            ]
          },
          {
            _tag: "TyVar",
            id: 2
          }
        ]
      }
    },
    race: {
      _tag: "TyFn",
      from: {
        _tag: "TyCon",
        name: "Array",
        args: [
          {
            _tag: "TyCon",
            name: "Task",
            args: [
              {
                _tag: "TyVar",
                id: 0
              },
              {
                _tag: "TyVar",
                id: 2
              }
            ]
          }
        ]
      },
      to: {
        _tag: "TyCon",
        name: "Task",
        args: [
          {
            _tag: "TyVar",
            id: 0
          },
          {
            _tag: "TyVar",
            id: 2
          }
        ]
      }
    },
    traverse: {
      _tag: "TyFn",
      from: {
        _tag: "TyFn",
        from: {
          _tag: "TyVar",
          id: 0
        },
        to: {
          _tag: "TyCon",
          name: "Task",
          args: [
            {
              _tag: "TyVar",
              id: 1
            },
            {
              _tag: "TyVar",
              id: 2
            }
          ]
        }
      },
      to: {
        _tag: "TyFn",
        from: {
          _tag: "TyCon",
          name: "Array",
          args: [
            {
              _tag: "TyVar",
              id: 0
            }
          ]
        },
        to: {
          _tag: "TyCon",
          name: "Task",
          args: [
            {
              _tag: "TyCon",
              name: "Array",
              args: [
                {
                  _tag: "TyVar",
                  id: 1
                }
              ]
            },
            {
              _tag: "TyVar",
              id: 2
            }
          ]
        }
      }
    }
  },
  Str: {
    length: {
      _tag: "TyFn",
      from: {
        _tag: "TyCon",
        name: "string",
        args: []
      },
      to: {
        _tag: "TyCon",
        name: "number",
        args: []
      }
    },
    concat: {
      _tag: "TyFn",
      from: {
        _tag: "TyCon",
        name: "string",
        args: []
      },
      to: {
        _tag: "TyFn",
        from: {
          _tag: "TyCon",
          name: "string",
          args: []
        },
        to: {
          _tag: "TyCon",
          name: "string",
          args: []
        }
      }
    },
    toUpper: {
      _tag: "TyFn",
      from: {
        _tag: "TyCon",
        name: "string",
        args: []
      },
      to: {
        _tag: "TyCon",
        name: "string",
        args: []
      }
    },
    toLower: {
      _tag: "TyFn",
      from: {
        _tag: "TyCon",
        name: "string",
        args: []
      },
      to: {
        _tag: "TyCon",
        name: "string",
        args: []
      }
    },
    trim: {
      _tag: "TyFn",
      from: {
        _tag: "TyCon",
        name: "string",
        args: []
      },
      to: {
        _tag: "TyCon",
        name: "string",
        args: []
      }
    },
    split: {
      _tag: "TyFn",
      from: {
        _tag: "TyCon",
        name: "string",
        args: []
      },
      to: {
        _tag: "TyFn",
        from: {
          _tag: "TyCon",
          name: "string",
          args: []
        },
        to: {
          _tag: "TyCon",
          name: "Array",
          args: [
            {
              _tag: "TyCon",
              name: "string",
              args: []
            }
          ]
        }
      }
    },
    join: {
      _tag: "TyFn",
      from: {
        _tag: "TyCon",
        name: "string",
        args: []
      },
      to: {
        _tag: "TyFn",
        from: {
          _tag: "TyCon",
          name: "Array",
          args: [
            {
              _tag: "TyCon",
              name: "string",
              args: []
            }
          ]
        },
        to: {
          _tag: "TyCon",
          name: "string",
          args: []
        }
      }
    },
    contains: {
      _tag: "TyFn",
      from: {
        _tag: "TyCon",
        name: "string",
        args: []
      },
      to: {
        _tag: "TyFn",
        from: {
          _tag: "TyCon",
          name: "string",
          args: []
        },
        to: {
          _tag: "TyCon",
          name: "bool",
          args: []
        }
      }
    },
    startsWith: {
      _tag: "TyFn",
      from: {
        _tag: "TyCon",
        name: "string",
        args: []
      },
      to: {
        _tag: "TyFn",
        from: {
          _tag: "TyCon",
          name: "string",
          args: []
        },
        to: {
          _tag: "TyCon",
          name: "bool",
          args: []
        }
      }
    },
    endsWith: {
      _tag: "TyFn",
      from: {
        _tag: "TyCon",
        name: "string",
        args: []
      },
      to: {
        _tag: "TyFn",
        from: {
          _tag: "TyCon",
          name: "string",
          args: []
        },
        to: {
          _tag: "TyCon",
          name: "bool",
          args: []
        }
      }
    },
    slice: {
      _tag: "TyFn",
      from: {
        _tag: "TyCon",
        name: "number",
        args: []
      },
      to: {
        _tag: "TyFn",
        from: {
          _tag: "TyCon",
          name: "number",
          args: []
        },
        to: {
          _tag: "TyFn",
          from: {
            _tag: "TyCon",
            name: "string",
            args: []
          },
          to: {
            _tag: "TyCon",
            name: "string",
            args: []
          }
        }
      }
    },
    replace: {
      _tag: "TyFn",
      from: {
        _tag: "TyCon",
        name: "string",
        args: []
      },
      to: {
        _tag: "TyFn",
        from: {
          _tag: "TyCon",
          name: "string",
          args: []
        },
        to: {
          _tag: "TyFn",
          from: {
            _tag: "TyCon",
            name: "string",
            args: []
          },
          to: {
            _tag: "TyCon",
            name: "string",
            args: []
          }
        }
      }
    },
    get: {
      _tag: "TyFn",
      from: {
        _tag: "TyCon",
        name: "number",
        args: []
      },
      to: {
        _tag: "TyFn",
        from: {
          _tag: "TyCon",
          name: "string",
          args: []
        },
        to: {
          _tag: "TyCon",
          name: "Option",
          args: [
            {
              _tag: "TyCon",
              name: "string",
              args: []
            }
          ]
        }
      }
    },
    codeAt: {
      _tag: "TyFn",
      from: {
        _tag: "TyCon",
        name: "number",
        args: []
      },
      to: {
        _tag: "TyFn",
        from: {
          _tag: "TyCon",
          name: "string",
          args: []
        },
        to: {
          _tag: "TyCon",
          name: "Option",
          args: [
            {
              _tag: "TyCon",
              name: "number",
              args: []
            }
          ]
        }
      }
    },
    fromCode: {
      _tag: "TyFn",
      from: {
        _tag: "TyCon",
        name: "number",
        args: []
      },
      to: {
        _tag: "TyCon",
        name: "string",
        args: []
      }
    },
    chars: {
      _tag: "TyFn",
      from: {
        _tag: "TyCon",
        name: "string",
        args: []
      },
      to: {
        _tag: "TyCon",
        name: "Array",
        args: [
          {
            _tag: "TyCon",
            name: "string",
            args: []
          }
        ]
      }
    },
    toNumber: {
      _tag: "TyFn",
      from: {
        _tag: "TyCon",
        name: "string",
        args: []
      },
      to: {
        _tag: "TyCon",
        name: "Option",
        args: [
          {
            _tag: "TyCon",
            name: "number",
            args: []
          }
        ]
      }
    }
  }
};
var _namespaceRuntime = {
  Array: {
    map: "map",
    filter: "filter",
    reduce: "reduce",
    length: "length",
    head: "_Array_head",
    get: "_Array_get",
    forEach: "_Array_forEach",
    find: "_Array_find",
    reverse: "_Array_reverse",
    concat: "_Array_concat",
    append: "_Array_append",
    prepend: "_Array_prepend",
    flatMap: "_Array_flatMap",
    take: "_Array_take",
    drop: "_Array_drop",
    tail: "_Array_tail",
    contains: "_Array_contains",
    sort: "_Array_sort",
    sortBy: "_Array_sortBy",
    dedupe: "_Array_dedupe",
    dedupeBy: "_Array_dedupeBy",
    max: "_Array_max",
    min: "_Array_min",
    maxBy: "_Array_maxBy",
    minBy: "_Array_minBy"
  },
  List: {
    map: "_List_map",
    filter: "_List_filter",
    concat: "_List_concat",
    flatMap: "_List_flatMap",
    head: "_List_head"
  },
  Set: {
    has: "_Set_has",
    add: "_Set_add",
    delete: "_Set_delete",
    size: "_Set_size",
    toArray: "_Set_toArray",
    fromArray: "_Set_fromArray",
    union: "_Set_union",
    intersect: "_Set_intersect",
    diff: "_Set_diff"
  },
  Map: {
    has: "_Map_has",
    getOr: "_Map_getOr",
    set: "_Map_set",
    delete: "_Map_delete",
    size: "_Map_size",
    keys: "_Map_keys",
    values: "_Map_values",
    get: "_Map_get",
    fromEntries: "_Map_fromEntries"
  },
  Dict: {
    empty: "_Dict_empty",
    has: "_Dict_has",
    get: "_Dict_get",
    getOr: "_Dict_getOr",
    set: "_Dict_set",
    remove: "_Dict_remove",
    size: "_Dict_size",
    keys: "_Dict_keys",
    values: "_Dict_values",
    entries: "_Dict_entries",
    fromEntries: "_Dict_fromEntries",
    map: "_Dict_map"
  },
  Option: {
    map: "_Option_map",
    flatMap: "_Option_flatMap",
    mapOr: "_Option_mapOr",
    exists: "_Option_exists",
    contains: "_Option_contains",
    unwrapOr: "_Option_unwrapOr",
    orElse: "_Option_orElse",
    isSome: "_Option_isSome",
    isNone: "_Option_isNone"
  },
  Result: {
    map: "_Result_map",
    mapErr: "_Result_mapErr",
    flatMap: "_Result_flatMap",
    unwrapOr: "_Result_unwrapOr",
    isOk: "_Result_isOk",
    isErr: "_Result_isErr"
  },
  Task: {
    of: "_Task_of",
    fail: "_Task_fail",
    map: "_Task_map",
    mapErr: "_Task_mapErr",
    andThen: "_Task_andThen",
    recover: "_Task_recover",
    fromResult: "_Task_fromResult",
    match: "_Task_match",
    delay: "_Task_delay",
    run: "_Task_run",
    runWith: "_Task_runWith",
    all: "_Task_all",
    race: "_Task_race",
    traverse: "_Task_traverse"
  },
  Str: {
    length: "_Str_length",
    concat: "_Str_concat",
    toUpper: "_Str_toUpper",
    toLower: "_Str_toLower",
    trim: "_Str_trim",
    split: "_Str_split",
    join: "_Str_join",
    contains: "_Str_contains",
    startsWith: "_Str_startsWith",
    endsWith: "_Str_endsWith",
    slice: "_Str_slice",
    replace: "_Str_replace",
    get: "_Str_get",
    codeAt: "_Str_codeAt",
    fromCode: "_Str_fromCode",
    chars: "_Str_chars",
    toNumber: "_Str_toNumber"
  }
};
var _preludeJsDefs = {
  _Result_match: `const _Result_match = (result, onErr, onOk) => {
  if (result._tag === "Err")
    return onErr(result.error);
  if (result._tag === "Ok")
    return onOk(result.value);
  throw new Error("non-exhaustive match");
};`,
  _Option_match: `const _Option_match = (option, onNone, onSome) => {
  if (option._tag === "None")
    return onNone();
  if (option._tag === "Some")
    return onSome(option.value);
  throw new Error("non-exhaustive match");
};`,
  _list: "const _list = (g) => ({ [Symbol.iterator]: g });",
  _curry: `const _curry = (n, f) => {
  const apply = (a) => {
    switch (a.length) {
      case 2:
        return f(a[0], a[1]);
      case 3:
        return f(a[0], a[1], a[2]);
      case 4:
        return f(a[0], a[1], a[2], a[3]);
      case 5:
        return f(a[0], a[1], a[2], a[3], a[4]);
      case 6:
        return f(a[0], a[1], a[2], a[3], a[4], a[5]);
      default:
        return f(...a);
    }
  };
  function c(...a) {
    if (a.length === n)
      return apply(a);
    if (a.length < n)
      return (...b) => c(...a, ...b);
    return a.slice(n).reduce((g, x) => g(x), apply(a.slice(0, n)));
  }
  if (n === 2)
    return (...a) => {
      if (a.length === 2)
        return f(a[0], a[1]);
      if (a.length !== 1)
        return c(...a);
      const x = a[0];
      return (...b) => b.length === 1 ? f(x, b[0]) : c(x, ...b);
    };
  if (n === 3)
    return (...a) => {
      if (a.length === 3)
        return f(a[0], a[1], a[2]);
      if (a.length === 2) {
        const [x, y] = a;
        return (...b) => b.length === 1 ? f(x, y, b[0]) : c(x, y, ...b);
      }
      if (a.length !== 1)
        return c(...a);
      const x = a[0];
      return _curry(2, (y, z) => f(x, y, z));
    };
  return c;
};`,
  _tuple: "const _tuple = (...xs) => xs;",
  _recur: `const _recur = (...args) => ({
  _tag: "recur",
  args
});`,
  _done: 'const _done = (value) => ({ _tag: "done", value });',
  Some: 'const Some = (value) => ({ _tag: "Some", value });',
  None: 'const None = { _tag: "None" };',
  _opt: 'const _opt = (v) => v != null ? { _tag: "Some", value: v } : { _tag: "None" };',
  Ok: 'const Ok = (value) => ({ _tag: "Ok", value });',
  Err: 'const Err = (error) => ({ _tag: "Err", error });',
  add: "const add = _curry(2, (a, b) => a + b);",
  sub: "const sub = _curry(2, (a, b) => a - b);",
  mul: "const mul = _curry(2, (a, b) => a * b);",
  div: "const div = _curry(2, (a, b) => a / b);",
  square: "const square = (x) => x * x;",
  sqrt: "const sqrt = (x) => Math.sqrt(x);",
  hypot: "const hypot = _curry(2, (a, b) => Math.hypot(a, b));",
  pi: "const pi = Math.PI;",
  concat: 'const concat = _curry(2, (a, b) => typeof a === "string" ? a + b : Array.isArray(a) ? a.concat(b) : _List_concat(a, b));',
  eq: `const eq = _curry(2, (x, y) => {
  if (x === y)
    return true;
  if (typeof x !== "object" || x === null || typeof y !== "object" || y === null)
    return false;
  const ax = Array.isArray(x);
  if (ax !== Array.isArray(y))
    return false;
  if (ax) {
    if (x.length !== y.length)
      return false;
    for (let i = 0;i < x.length; i++)
      if (!eq(x[i], y[i]))
        return false;
    return true;
  }
  if (x instanceof Map || y instanceof Map) {
    if (!(x instanceof Map) || !(y instanceof Map))
      return false;
    if (x.size !== y.size)
      return false;
    for (const [k, v] of x) {
      const key = _keyOf(y, k);
      if (!y.has(key) || !eq(v, y.get(key)))
        return false;
    }
    return true;
  }
  if (x instanceof Set || y instanceof Set) {
    if (!(x instanceof Set) || !(y instanceof Set))
      return false;
    if (x.size !== y.size)
      return false;
    for (const v of x)
      if (!y.has(_keyOf(y, v)))
        return false;
    return true;
  }
  if (typeof x[Symbol.iterator] === "function" || typeof y[Symbol.iterator] === "function")
    throw new TypeError("eq on List: force it first with List.toArray");
  const own = Object.prototype.hasOwnProperty;
  let nx = 0, ny = 0;
  for (const k in x)
    if (own.call(x, k)) {
      nx++;
      if (!Object.prototype.propertyIsEnumerable.call(y, k) || !eq(x[k], y[k]))
        return false;
    }
  for (const k in y)
    if (own.call(y, k))
      ny++;
  return nx === ny;
});`,
  _compareFieldNames: `const _compareFieldNames = (a, b) => {
  const ax = /^_(0|[1-9]\\d*)$/.test(a), bx = /^_(0|[1-9]\\d*)$/.test(b);
  if (ax !== bx)
    return ax ? -1 : 1;
  if (ax && a.length !== b.length)
    return a.length < b.length ? -1 : 1;
  return a < b ? -1 : a > b ? 1 : 0;
};`,
  _compareSortedKeys: `const _compareSortedKeys = (keys, tagged) => {
  for (let i = 1;i < keys.length; i++) {
    const order = tagged ? _compareFieldNames(keys[i - 1], keys[i]) : keys[i - 1] < keys[i] ? -1 : 1;
    if (order > 0) {
      if (keys.length > 16)
        return keys.slice().sort(tagged ? _compareFieldNames : undefined);
      const sorted = keys.slice();
      for (let at = i;at < sorted.length; at++) {
        const key = sorted[at];
        let before = at - 1;
        while (before >= 0 && (tagged ? _compareFieldNames(sorted[before], key) > 0 : sorted[before] > key)) {
          sorted[before + 1] = sorted[before];
          before -= 1;
        }
        sorted[before + 1] = key;
      }
      return sorted;
    }
  }
  return keys;
};`,
  _compareFirstKey: `const _compareFirstKey = (keys, tagged) => {
  let first = keys[0];
  for (let i = 1;i < keys.length; i++) {
    const key = keys[i];
    if (tagged ? _compareFieldNames(key, first) < 0 : key < first)
      first = key;
  }
  return first;
};`,
  _compareRecords: `const _compareRecords = (x, y) => {
  const keysX = Object.keys(x), keysY = Object.keys(y);
  const tx = Object.getPrototypeOf(x) !== null && keysX.includes("_tag") ? x._tag : undefined, ty = Object.getPrototypeOf(y) !== null && keysY.includes("_tag") ? y._tag : undefined;
  const tagged = typeof tx === "string", otherTagged = typeof ty === "string";
  if (tagged !== otherTagged)
    return tagged ? -1 : 1;
  if (tagged) {
    const tag = _compare(tx, ty);
    if (tag !== 0)
      return tag;
  }
  const fieldsX = tagged ? keysX.filter((k) => k !== "_tag") : keysX, fieldsY = tagged ? keysY.filter((k) => k !== "_tag") : keysY;
  if (fieldsX.length === 0 || fieldsY.length === 0)
    return _compare(fieldsX.length, fieldsY.length);
  let sameKeys = fieldsX.length === fieldsY.length;
  for (let i = 0;sameKeys && i < fieldsX.length; i++) {
    if (fieldsX[i] !== fieldsY[i])
      sameKeys = false;
  }
  const firstX = _compareFirstKey(fieldsX, tagged), firstY = sameKeys ? firstX : _compareFirstKey(fieldsY, tagged);
  if (firstX !== firstY)
    return tagged ? _compareFieldNames(firstX, firstY) : _compare(firstX, firstY);
  const firstLeft = x[firstX], firstRight = y[firstY];
  if (firstLeft !== firstRight) {
    const firstValue = _compare(firstLeft, firstRight);
    if (firstValue !== 0)
      return firstValue;
  }
  const kx = _compareSortedKeys(fieldsX, tagged), ky = sameKeys ? kx : _compareSortedKeys(fieldsY, tagged);
  const n = Math.min(kx.length, ky.length);
  for (let i = 1;i < n; i++) {
    if (kx[i] !== ky[i])
      return tagged ? _compareFieldNames(kx[i], ky[i]) : _compare(kx[i], ky[i]);
    const left = x[kx[i]], right = y[ky[i]];
    if (left !== right) {
      const value = _compare(left, right);
      if (value !== 0)
        return value;
    }
  }
  return _compare(kx.length, ky.length);
};`,
  _compare: `const _compare = (x, y) => {
  if (x === y)
    return 0;
  if (x === undefined || y === undefined)
    return x === undefined ? -1 : 1;
  if (x === null || y === null)
    return x === null ? -1 : 1;
  const t = typeof x;
  if (t === "number" || t === "string" || t === "boolean")
    return x < y ? -1 : x > y ? 1 : 0;
  if (Array.isArray(x) && Array.isArray(y)) {
    const n = Math.min(x.length, y.length);
    for (let i = 0;i < n; i++) {
      const c = _compare(x[i], y[i]);
      if (c !== 0)
        return c;
    }
    return _compare(x.length, y.length);
  }
  if (x instanceof Map && y instanceof Map) {
    const kx = [...x.keys()].sort(_compare), ky = [...y.keys()].sort(_compare);
    const n = Math.min(kx.length, ky.length);
    for (let i = 0;i < n; i++) {
      const kc = _compare(kx[i], ky[i]);
      if (kc !== 0)
        return kc;
      const vc = _compare(x.get(kx[i]), y.get(ky[i]));
      if (vc !== 0)
        return vc;
    }
    return _compare(kx.length, ky.length);
  }
  if (x instanceof Set && y instanceof Set) {
    const ex = [...x].sort(_compare), ey = [...y].sort(_compare);
    const n = Math.min(ex.length, ey.length);
    for (let i = 0;i < n; i++) {
      const c = _compare(ex[i], ey[i]);
      if (c !== 0)
        return c;
    }
    return _compare(ex.length, ey.length);
  }
  if (typeof x === "object" && x !== null && (!Array.isArray(x) && typeof x[Symbol.iterator] === "function" || typeof y === "object" && !Array.isArray(y) && typeof y[Symbol.iterator] === "function"))
    throw new TypeError("compare on List: force it first with List.toArray");
  if (typeof x !== "object" || typeof y !== "object")
    return 0;
  return _compareRecords(x, y);
};`,
  compare: "const compare = _curry(2, _compare);",
  show: 'const show = (x) => {\n  const t = typeof x;\n  if (t === "string")\n    return JSON.stringify(x);\n  if (t !== "object" || x === null)\n    return String(x);\n  if (Array.isArray(x))\n    return `[${x.map(show).join(", ")}]`;\n  if (x instanceof Map)\n    return `#{${[...x.entries()].map((e) => `${show(e[0])}: ${show(e[1])}`).join(", ")}}`;\n  if (x instanceof Set)\n    return `#{${[...x].map(show).join(", ")}}`;\n  if (typeof x[Symbol.iterator] === "function")\n    return "<List>";\n  const dict = Object.getPrototypeOf(x) === null;\n  if (!dict && typeof x._tag === "string") {\n    const ks = Object.keys(x).filter((k) => k !== "_tag");\n    return ks.length === 0 ? x._tag : `${x._tag}(${ks.map((k) => show(x[k])).join(", ")})`;\n  }\n  const ks = Object.keys(x);\n  return ks.length === 0 ? dict ? "{}" : String(x) : `{ ${ks.map((k) => `${k}: ${show(x[k])}`).join(", ")} }`;\n};',
  ignore: `const ignore = (_x) => {
  return;
};`,
  lt: "const lt = _curry(2, (a, b) => a < b);",
  gt: "const gt = _curry(2, (a, b) => a > b);",
  gte: "const gte = _curry(2, (a, b) => a >= b);",
  lte: "const lte = _curry(2, (a, b) => a <= b);",
  not: "const not = (b) => !b;",
  and: "const and = _curry(2, (a, b) => a && b);",
  or: "const or = _curry(2, (a, b) => a || b);",
  min: "const min = _curry(2, (a, b) => Math.min(a, b));",
  max: "const max = _curry(2, (a, b) => Math.max(a, b));",
  pow: "const pow = _curry(2, (a, b) => a ** b);",
  mod: "const mod = _curry(2, (a, b) => (a % b + b) % b);",
  abs: "const abs = (x) => Math.abs(x);",
  floor: "const floor = (x) => Math.floor(x);",
  ceil: "const ceil = (x) => Math.ceil(x);",
  round: "const round = (x) => Math.round(x);",
  sign: "const sign = (x) => Math.sign(x);",
  negate: "const negate = (x) => -x;",
  length: "const length = (xs) => xs.length;",
  map: "const map = _curry(2, (f, xs) => xs.map((x) => f(x)));",
  filter: "const filter = _curry(2, (f, xs) => xs.filter((x) => f(x)));",
  reduce: "const reduce = _curry(3, (f, init, xs) => xs.reduce((acc, x) => f(acc)(x), init));",
  identity: "const identity = (x) => x;",
  always: "const always = _curry(2, (x, _y) => x);",
  compose: "const compose = _curry(3, (f, g, x) => f(g(x)));",
  capitalize: "const capitalize = (s) => s.charAt(0).toUpperCase() + s.slice(1);",
  range: `const range = _curry(2, (lo, hi) => _list(function* () {
  for (let i = lo;i < hi; i++)
    yield i;
}));`,
  iterate: `const iterate = _curry(2, (f, x) => _list(function* () {
  let v = x;
  for (;; ) {
    yield v;
    v = f(v);
  }
}));`,
  repeat: `const repeat = (x) => _list(function* () {
  for (;; )
    yield x;
});`,
  take: `const take = _curry(2, (n, xs) => _list(function* () {
  let i = 0;
  for (const x of xs) {
    if (i >= n)
      break;
    yield x;
    i++;
  }
}));`,
  takeWhile: `const takeWhile = _curry(2, (p, xs) => _list(function* () {
  for (const x of xs) {
    if (!p(x))
      break;
    yield x;
  }
}));`,
  drop: `const drop = _curry(2, (n, xs) => _list(function* () {
  let i = 0;
  for (const x of xs) {
    if (i < n) {
      i++;
      continue;
    }
    yield x;
  }
}));`,
  fromArray: `const fromArray = (xs) => _list(function* () {
  yield* xs;
});`,
  toArray: "const toArray = (xs) => [...xs];",
  _List_map: `const _List_map = _curry(2, (f, xs) => _list(function* () {
  for (const x of xs)
    yield f(x);
}));`,
  _List_filter: `const _List_filter = _curry(2, (p, xs) => _list(function* () {
  for (const x of xs)
    if (p(x))
      yield x;
}));`,
  _List_concat: `const _List_concat = _curry(2, (xs, ys) => _list(function* () {
  yield* xs;
  yield* ys;
}));`,
  _List_flatMap: `const _List_flatMap = _curry(2, (f, xs) => _list(function* () {
  for (const x of xs)
    yield* f(x);
}));`,
  _keyOf: `const _keyOf = (c, k) => {
  if (k === null || typeof k !== "object" || c.has(k))
    return k;
  for (const x of c.keys())
    if (eq(k, x))
      return x;
  return k;
};`,
  _setAdd: "const _setAdd = (s, x) => s.add(_keyOf(s, x));",
  _Set_has: "const _Set_has = _curry(2, (x, s) => s.has(_keyOf(s, x)));",
  _Set_add: `const _Set_add = _curry(2, (x, s) => {
  const k = _keyOf(s, x);
  return s.has(k) ? s : new Set(s).add(k);
});`,
  _Set_delete: `const _Set_delete = _curry(2, (x, s) => {
  const n = new Set(s);
  n.delete(_keyOf(s, x));
  return n;
});`,
  _Set_size: "const _Set_size = (s) => s.size;",
  _Set_toArray: "const _Set_toArray = (s) => [...s];",
  _Set_fromArray: `const _Set_fromArray = (xs) => {
  const n = new Set;
  for (const x of xs)
    _setAdd(n, x);
  return n;
};`,
  _Set_union: `const _Set_union = _curry(2, (a, b) => {
  const n = new Set(a);
  for (const x of b)
    _setAdd(n, x);
  return n;
});`,
  _Set_intersect: "const _Set_intersect = _curry(2, (a, b) => new Set([...a].filter((x) => b.has(_keyOf(b, x)))));",
  _Set_diff: "const _Set_diff = _curry(2, (a, b) => new Set([...a].filter((x) => !b.has(_keyOf(b, x)))));",
  _Map_has: "const _Map_has = _curry(2, (k, m) => m.has(_keyOf(m, k)));",
  _Map_getOr: `const _Map_getOr = _curry(3, (d, k, m) => {
  const key = _keyOf(m, k);
  return m.has(key) ? m.get(key) : d;
});`,
  _Map_set: `const _Map_set = _curry(3, (k, v, m) => {
  const key = _keyOf(m, k);
  if (m.has(key) && Object.is(m.get(key), v))
    return m;
  return new Map(m).set(key, v);
});`,
  _Map_delete: `const _Map_delete = _curry(2, (k, m) => {
  const n = new Map(m);
  n.delete(_keyOf(m, k));
  return n;
});`,
  _Map_fromEntries: `const _Map_fromEntries = (es) => {
  const n = new Map;
  for (const [k, v] of es)
    n.set(_keyOf(n, k), v);
  return n;
};`,
  _Map_size: "const _Map_size = (m) => m.size;",
  _Map_keys: "const _Map_keys = (m) => [...m.keys()];",
  _Map_values: "const _Map_values = (m) => [...m.values()];",
  _Map_get: `const _Map_get = _curry(2, (k, m) => {
  const key = _keyOf(m, k);
  return m.has(key) ? Some(m.get(key)) : None;
});`,
  _dictFrom: `const _dictFrom = (entries) => {
  const d = Object.create(null);
  for (const [k, v] of entries)
    d[k] = v;
  return d;
};`,
  _dictHas: "const _dictHas = (k, d) => Object.getOwnPropertyDescriptor(d, k) !== undefined;",
  _Dict_empty: "const _Dict_empty = Object.freeze(Object.create(null));",
  _Dict_has: "const _Dict_has = _curry(2, (k, d) => _dictHas(k, d));",
  _Dict_get: "const _Dict_get = _curry(2, (k, d) => _dictHas(k, d) ? Some(d[k]) : None);",
  _Dict_getOr: "const _Dict_getOr = _curry(3, (def, k, d) => _dictHas(k, d) ? d[k] : def);",
  _Dict_set: `const _Dict_set = _curry(3, (k, v, d) => {
  const n = _dictFrom(Object.entries(d));
  n[k] = v;
  return n;
});`,
  _Dict_remove: `const _Dict_remove = _curry(2, (k, d) => {
  const n = _dictFrom(Object.entries(d));
  delete n[k];
  return n;
});`,
  _Dict_size: "const _Dict_size = (d) => Object.keys(d).length;",
  _Dict_keys: "const _Dict_keys = (d) => Object.keys(d);",
  _Dict_values: "const _Dict_values = (d) => Object.values(d);",
  _Dict_entries: "const _Dict_entries = (d) => Object.entries(d);",
  _Dict_fromEntries: "const _Dict_fromEntries = (es) => _dictFrom(es);",
  _Dict_map: "const _Dict_map = _curry(2, (f, d) => _dictFrom(Object.entries(d).map(([k, v]) => [k, f(v)])));",
  _Option_map: 'const _Option_map = _curry(2, (f, o) => o._tag === "Some" ? Some(f(o.value)) : None);',
  _Option_flatMap: 'const _Option_flatMap = _curry(2, (f, o) => o._tag === "Some" ? f(o.value) : None);',
  _Option_mapOr: 'const _Option_mapOr = _curry(3, (d, f, o) => o._tag === "Some" ? f(o.value) : d);',
  _Option_exists: 'const _Option_exists = _curry(2, (p, o) => o._tag === "Some" && p(o.value));',
  _Option_contains: 'const _Option_contains = _curry(2, (x, o) => o._tag === "Some" && eq(x, o.value));',
  _Option_unwrapOr: 'const _Option_unwrapOr = _curry(2, (d, o) => o._tag === "Some" ? o.value : d);',
  _Option_orElse: 'const _Option_orElse = _curry(2, (fb, o) => o._tag === "Some" ? o : fb);',
  _Option_isSome: 'const _Option_isSome = (o) => o._tag === "Some";',
  _Option_isNone: 'const _Option_isNone = (o) => o._tag === "None";',
  _Result_map: 'const _Result_map = _curry(2, (f, r) => r._tag === "Ok" ? Ok(f(r.value)) : r);',
  _Result_mapErr: 'const _Result_mapErr = _curry(2, (f, r) => r._tag === "Err" ? Err(f(r.error)) : r);',
  _Result_flatMap: 'const _Result_flatMap = _curry(2, (f, r) => r._tag === "Ok" ? f(r.value) : r);',
  _Result_unwrapOr: 'const _Result_unwrapOr = _curry(2, (d, r) => r._tag === "Ok" ? r.value : d);',
  _Result_isOk: 'const _Result_isOk = (r) => r._tag === "Ok";',
  _Result_isErr: 'const _Result_isErr = (r) => r._tag === "Err";',
  _List_head: `const _List_head = (xs) => {
  for (const x of xs)
    return Some(x);
  return None;
};`,
  _Array_head: "const _Array_head = (xs) => xs.length > 0 ? Some(xs[0]) : None;",
  _Array_forEach: `const _Array_forEach = _curry(2, (f, xs) => {
  for (const x of xs)
    f(x);
});`,
  _Array_get: "const _Array_get = _curry(2, (i, xs) => i >= 0 && i < xs.length ? Some(xs[i]) : None);",
  _Array_find: `const _Array_find = _curry(2, (p, xs) => {
  for (const x of xs)
    if (p(x))
      return Some(x);
  return None;
});`,
  _Array_reverse: "const _Array_reverse = (xs) => [...xs].reverse();",
  _Array_concat: "const _Array_concat = _curry(2, (xs, ys) => xs.concat(ys));",
  _Array_append: "const _Array_append = _curry(2, (x, xs) => [...xs, x]);",
  _Array_prepend: "const _Array_prepend = _curry(2, (x, xs) => [x, ...xs]);",
  _Array_flatMap: "const _Array_flatMap = _curry(2, (f, xs) => xs.flatMap((x) => f(x)));",
  _Array_take: "const _Array_take = _curry(2, (n, xs) => xs.slice(0, n));",
  _Array_drop: "const _Array_drop = _curry(2, (n, xs) => xs.slice(n));",
  _Array_tail: "const _Array_tail = (xs) => xs.slice(1);",
  _Array_contains: "const _Array_contains = _curry(2, (x, xs) => xs.some((y) => eq(x, y)));",
  _Array_sort: "const _Array_sort = (xs) => [...xs].sort(compare);",
  _Array_sortBy: "const _Array_sortBy = _curry(2, (f, xs) => [...xs].sort((a, b) => compare(f(a), f(b))));",
  _Array_dedupe: "const _Array_dedupe = (xs) => xs.filter((x, i) => xs.findIndex((y) => eq(x, y)) === i);",
  _hashStr: `const _hashStr = (s) => {
  let h = 5381;
  for (let i = 0;i < s.length; i++)
    h = Math.imul(h, 33) ^ s.charCodeAt(i);
  return h | 0;
};`,
  _eqHash: `const _eqHash = (x, depth) => {
  switch (typeof x) {
    case "number":
      return Number.isInteger(x) && x > -2147483648 && x < 2147483647 ? x | 0 : _hashStr(String(x));
    case "string":
      return _hashStr(x) ^ 23505;
    case "boolean":
      return x ? 10 : 11;
    case "undefined":
      return 12;
    case "bigint":
      return _hashStr(String(x)) + 13;
    case "symbol":
      return 14;
    case "function":
      return 15;
  }
  if (x === null)
    return 1;
  if (depth <= 0)
    return 2;
  if (Array.isArray(x)) {
    let h = 3 + x.length * 7;
    for (let i = 0;i < x.length; i++) {
      if (!(i in x))
        return;
      const d = Object.getOwnPropertyDescriptor(x, i);
      if (d.get || d.set)
        return;
      const v = _eqHash(d.value, depth - 1);
      if (v === undefined)
        return;
      h = Math.imul(h, 31) + v | 0;
    }
    return h;
  }
  if (x instanceof Map || x instanceof Set || typeof x[Symbol.iterator] === "function")
    return;
  const keys = Object.keys(x);
  let sum = 0;
  for (let i = 0;i < keys.length; i++) {
    const k = keys[i];
    const d = Object.getOwnPropertyDescriptor(x, k);
    if (d.get || d.set)
      return;
    const v = _eqHash(d.value, depth - 1);
    if (v === undefined)
      return;
    sum = sum + (_hashStr(k) ^ Math.imul(v, 16777619)) | 0;
  }
  return 4 + keys.length + sum | 0;
};`,
  _Array_dedupeBy: `const _Array_dedupeBy = _curry(2, (f, xs) => {
  const primitive = new Set;
  const structural = [];
  const buckets = new Map;
  const unhashable = [];
  return xs.filter((x) => {
    const k = f(x);
    if (k !== null && typeof k === "object") {
      const h = _eqHash(k, 3);
      if (h === undefined) {
        if (structural.some((s) => eq(s, k)))
          return false;
        unhashable.push({ k, idx: structural.length });
        structural.push(k);
        return true;
      }
      const bucket = buckets.get(h);
      let first = 1 / 0;
      if (bucket) {
        for (const e of bucket)
          if (eq(e.k, k)) {
            first = e.idx;
            break;
          }
      }
      for (const u of unhashable) {
        if (u.idx >= first)
          break;
        if (eq(u.k, k))
          return false;
      }
      if (first !== 1 / 0)
        return false;
      const entry = { k, idx: structural.length };
      structural.push(k);
      if (bucket)
        bucket.push(entry);
      else
        buckets.set(h, [entry]);
      return true;
    }
    if (Number.isNaN(k))
      return true;
    if (primitive.has(k))
      return false;
    primitive.add(k);
    return true;
  });
});`,
  _Array_max: "const _Array_max = (xs) => xs.length ? Some(xs.reduce((a, b) => compare(a, b) >= 0 ? a : b)) : None;",
  _Array_min: "const _Array_min = (xs) => xs.length ? Some(xs.reduce((a, b) => compare(a, b) <= 0 ? a : b)) : None;",
  _Array_maxBy: "const _Array_maxBy = _curry(2, (f, xs) => xs.length ? Some(xs.reduce((a, b) => compare(f(a), f(b)) >= 0 ? a : b)) : None);",
  _Array_minBy: "const _Array_minBy = _curry(2, (f, xs) => xs.length ? Some(xs.reduce((a, b) => compare(f(a), f(b)) <= 0 ? a : b)) : None);",
  _Str_length: "const _Str_length = (s) => s.length;",
  _Str_concat: "const _Str_concat = _curry(2, (a, b) => a + b);",
  _Str_toUpper: "const _Str_toUpper = (s) => s.toUpperCase();",
  _Str_toLower: "const _Str_toLower = (s) => s.toLowerCase();",
  _Str_trim: "const _Str_trim = (s) => s.trim();",
  _Str_split: "const _Str_split = _curry(2, (sep, s) => s.split(sep));",
  _Str_join: "const _Str_join = _curry(2, (sep, xs) => xs.join(sep));",
  _Str_contains: "const _Str_contains = _curry(2, (needle, s) => s.includes(needle));",
  _Str_startsWith: "const _Str_startsWith = _curry(2, (p, s) => s.startsWith(p));",
  _Str_endsWith: "const _Str_endsWith = _curry(2, (p, s) => s.endsWith(p));",
  _Str_slice: "const _Str_slice = _curry(3, (start, end, s) => s.slice(start, end));",
  _Str_replace: "const _Str_replace = _curry(3, (find, repl, s) => s.replaceAll(find, repl));",
  _Str_get: "const _Str_get = _curry(2, (i, s) => i >= 0 && i < s.length ? Some(s[i]) : None);",
  _Str_codeAt: "const _Str_codeAt = _curry(2, (i, s) => i >= 0 && i < s.length ? Some(s.charCodeAt(i)) : None);",
  _Str_fromCode: "const _Str_fromCode = (n) => String.fromCharCode(n);",
  _Str_chars: "const _Str_chars = (s) => [...s];",
  _Str_toNumber: `const _Str_toNumber = (s) => {
  const n = Number(s);
  return Number.isNaN(n) ? None : Some(n);
};`,
  _Task_of: "const _Task_of = (x) => () => Promise.resolve(Ok(x));",
  _Task_fail: "const _Task_fail = (e) => () => Promise.resolve(Err(e));",
  _Task_map: 'const _Task_map = _curry(2, (f, t) => (signal) => t(signal).then((r) => r._tag === "Ok" ? Ok(f(r.value)) : r));',
  _Task_mapErr: 'const _Task_mapErr = _curry(2, (f, t) => (signal) => t(signal).then((r) => r._tag === "Err" ? Err(f(r.error)) : r));',
  _Task_andThen: 'const _Task_andThen = _curry(2, (f, t) => (signal) => t(signal).then((r) => r._tag === "Ok" ? f(r.value)(signal) : r));',
  _Task_recover: 'const _Task_recover = _curry(2, (f, t) => (signal) => t(signal).then((r) => r._tag === "Err" ? f(r.error)(signal) : r));',
  _Task_fromResult: "const _Task_fromResult = (r) => () => Promise.resolve(r);",
  _Task_match: 'const _Task_match = _curry(3, (onOk, onErr, t) => (signal) => t(signal).then((r) => Ok(r._tag === "Ok" ? onOk(r.value) : onErr(r.error))));',
  _Task_delay: `const _Task_delay = _curry(2, (ms, x) => (signal) => new Promise((res) => {
  if (signal?.aborted)
    return;
  const id = setTimeout(() => res(Ok(x)), ms);
  signal?.addEventListener("abort", () => clearTimeout(id), { once: true });
}));`,
  _Task_run: "const _Task_run = (t) => t();",
  _Task_all: `const _Task_all = (ts) => (signal) => new Promise((res) => {
  const ctl = new AbortController;
  if (signal?.aborted)
    ctl.abort();
  signal?.addEventListener("abort", () => ctl.abort(), { once: true });
  const out = new Array(ts.length);
  let left = ts.length;
  let settled = false;
  if (left === 0) {
    res(Ok(out));
    return;
  }
  ts.forEach((t, i) => {
    t(ctl.signal).then((r) => {
      if (settled)
        return;
      if (r._tag === "Err") {
        settled = true;
        ctl.abort();
        res(r);
        return;
      }
      out[i] = r.value;
      left -= 1;
      if (left === 0) {
        settled = true;
        res(Ok(out));
      }
    });
  });
});`,
  _Task_race: `const _Task_race = (ts) => (signal) => new Promise((res) => {
  const ctl = new AbortController;
  if (signal?.aborted)
    ctl.abort();
  signal?.addEventListener("abort", () => ctl.abort(), { once: true });
  let settled = false;
  ts.forEach((t) => {
    t(ctl.signal).then((r) => {
      if (settled)
        return;
      settled = true;
      ctl.abort();
      res(r);
    });
  });
});`,
  _Task_runWith: "const _Task_runWith = _curry(2, (signal, t) => t(signal));",
  _Task_traverse: "const _Task_traverse = _curry(2, (f, xs) => _Task_all(xs.map(f)));"
};
var _runtimeDeps = {
  add: [
    "_curry"
  ],
  sub: [
    "_curry"
  ],
  mul: [
    "_curry"
  ],
  div: [
    "_curry"
  ],
  hypot: [
    "_curry"
  ],
  concat: [
    "_curry",
    "_List_concat"
  ],
  eq: [
    "_curry",
    "_keyOf"
  ],
  _compareSortedKeys: [
    "_compareFieldNames"
  ],
  _compareFirstKey: [
    "_compareFieldNames"
  ],
  _compareRecords: [
    "_compareFieldNames",
    "_compareSortedKeys",
    "_compareFirstKey",
    "_compare"
  ],
  _compare: [
    "_compareRecords"
  ],
  compare: [
    "_curry",
    "_compare"
  ],
  lt: [
    "_curry"
  ],
  gt: [
    "_curry"
  ],
  gte: [
    "_curry"
  ],
  lte: [
    "_curry"
  ],
  and: [
    "_curry"
  ],
  or: [
    "_curry"
  ],
  min: [
    "_curry"
  ],
  max: [
    "_curry"
  ],
  pow: [
    "_curry"
  ],
  mod: [
    "_curry"
  ],
  map: [
    "_curry"
  ],
  filter: [
    "_curry"
  ],
  reduce: [
    "_curry"
  ],
  always: [
    "_curry"
  ],
  compose: [
    "_curry"
  ],
  range: [
    "_list",
    "_curry"
  ],
  iterate: [
    "_list",
    "_curry"
  ],
  repeat: [
    "_list"
  ],
  take: [
    "_list",
    "_curry"
  ],
  takeWhile: [
    "_list",
    "_curry"
  ],
  drop: [
    "_list",
    "_curry"
  ],
  fromArray: [
    "_list"
  ],
  _List_map: [
    "_list",
    "_curry"
  ],
  _List_filter: [
    "_list",
    "_curry"
  ],
  _List_concat: [
    "_list",
    "_curry"
  ],
  _List_flatMap: [
    "_list",
    "_curry"
  ],
  _keyOf: [
    "eq"
  ],
  _setAdd: [
    "_keyOf"
  ],
  _Set_has: [
    "_curry",
    "_keyOf"
  ],
  _Set_add: [
    "_curry",
    "_keyOf"
  ],
  _Set_delete: [
    "_curry",
    "_keyOf"
  ],
  _Set_fromArray: [
    "_setAdd"
  ],
  _Set_union: [
    "_curry",
    "_setAdd"
  ],
  _Set_intersect: [
    "_curry",
    "_keyOf"
  ],
  _Set_diff: [
    "_curry",
    "_keyOf"
  ],
  _Map_has: [
    "_curry",
    "_keyOf"
  ],
  _Map_getOr: [
    "_curry",
    "_keyOf"
  ],
  _Map_set: [
    "_curry",
    "_keyOf"
  ],
  _Map_delete: [
    "_curry",
    "_keyOf"
  ],
  _Map_fromEntries: [
    "_keyOf"
  ],
  _Map_get: [
    "_curry",
    "Some",
    "None",
    "_keyOf"
  ],
  _Dict_has: [
    "_curry",
    "_dictHas"
  ],
  _Dict_get: [
    "_curry",
    "Some",
    "None",
    "_dictHas"
  ],
  _Dict_getOr: [
    "_curry",
    "_dictHas"
  ],
  _Dict_set: [
    "_curry",
    "_dictFrom"
  ],
  _Dict_remove: [
    "_curry",
    "_dictFrom"
  ],
  _Dict_fromEntries: [
    "_dictFrom"
  ],
  _Dict_map: [
    "_curry",
    "_dictFrom"
  ],
  _Option_map: [
    "_curry",
    "Some",
    "None"
  ],
  _Option_flatMap: [
    "_curry",
    "None"
  ],
  _Option_mapOr: [
    "_curry"
  ],
  _Option_exists: [
    "_curry"
  ],
  _Option_contains: [
    "_curry",
    "eq"
  ],
  _Option_unwrapOr: [
    "_curry"
  ],
  _Option_orElse: [
    "_curry"
  ],
  _Result_map: [
    "_curry",
    "Ok"
  ],
  _Result_mapErr: [
    "_curry",
    "Err"
  ],
  _Result_flatMap: [
    "_curry"
  ],
  _Result_unwrapOr: [
    "_curry"
  ],
  _List_head: [
    "Some",
    "None"
  ],
  _Array_head: [
    "Some",
    "None"
  ],
  _Array_forEach: [
    "_curry"
  ],
  _Array_get: [
    "_curry",
    "Some",
    "None"
  ],
  _Array_find: [
    "_curry",
    "Some",
    "None"
  ],
  _Array_concat: [
    "_curry"
  ],
  _Array_append: [
    "_curry"
  ],
  _Array_prepend: [
    "_curry"
  ],
  _Array_flatMap: [
    "_curry"
  ],
  _Array_take: [
    "_curry"
  ],
  _Array_drop: [
    "_curry"
  ],
  _Array_contains: [
    "_curry",
    "eq"
  ],
  _Array_sort: [
    "compare"
  ],
  _Array_sortBy: [
    "_curry",
    "compare"
  ],
  _Array_dedupe: [
    "eq"
  ],
  _eqHash: [
    "_hashStr"
  ],
  _Array_dedupeBy: [
    "_curry",
    "eq",
    "_eqHash"
  ],
  _Array_max: [
    "Some",
    "None",
    "compare"
  ],
  _Array_min: [
    "Some",
    "None",
    "compare"
  ],
  _Array_maxBy: [
    "_curry",
    "Some",
    "None",
    "compare"
  ],
  _Array_minBy: [
    "_curry",
    "Some",
    "None",
    "compare"
  ],
  _Str_concat: [
    "_curry"
  ],
  _Str_split: [
    "_curry"
  ],
  _Str_join: [
    "_curry"
  ],
  _Str_contains: [
    "_curry"
  ],
  _Str_startsWith: [
    "_curry"
  ],
  _Str_endsWith: [
    "_curry"
  ],
  _Str_slice: [
    "_curry"
  ],
  _Str_replace: [
    "_curry"
  ],
  _Str_get: [
    "_curry",
    "Some",
    "None"
  ],
  _Str_codeAt: [
    "_curry",
    "Some",
    "None"
  ],
  _Str_toNumber: [
    "Some",
    "None"
  ],
  _Task_of: [
    "Ok"
  ],
  _Task_fail: [
    "Err"
  ],
  _Task_map: [
    "_curry",
    "Ok"
  ],
  _Task_mapErr: [
    "_curry",
    "Err"
  ],
  _Task_andThen: [
    "_curry"
  ],
  _Task_recover: [
    "_curry"
  ],
  _Task_match: [
    "_curry",
    "Ok"
  ],
  _Task_delay: [
    "_curry",
    "Ok"
  ],
  _Task_all: [
    "Ok"
  ],
  _Task_runWith: [
    "_curry"
  ],
  _Task_traverse: [
    "_curry",
    "_Task_all"
  ]
};
var _map = (o) => new Map(Object.entries(o));
var _mapmap = (o) => new Map(Object.entries(o).map(([k, v]) => [k, _map(v)]));
var builtins = _map(_builtins);
var namespaces = _mapmap(_namespaces);
var namespaceRuntime = _mapmap(_namespaceRuntime);
var preludeJsDefs = _map(_preludeJsDefs);
var runtimeDeps = _map(_runtimeDeps);

var runtimeAnnotation$ = (name, arity) => {
  const ty = _Option_match25(_Map_get16(name, builtins), () => reduce12(_curry30(2, (found, ns) => {
    const members = _Option_unwrapOr17(new Map, _Map_get16(ns, namespaceRuntime));
    return reduce12(_curry30(2, (acc, key) => eq20(_Map_get16(key, members), Some25(name)) ? _Option_flatMap6(_Map_get16(key), _Map_get16(ns, namespaces)) : acc), found, _Map_keys13(members));
  }), None25, _Map_keys13(namespaceRuntime)), (t) => Some25(t));
  return _Option_map7((t) => flatHostType(t, arity), ty);
};
var runtimeAnnotation = _curry30(2, runtimeAnnotation$);
var defaultOpts = { open: false, runtime: true, docs: true, moduleExt: ".js", strictEntry: false, plugins: None25, dtsTypeNames: new Map };
var directivesOf$ = (src, stmts) => scanPrologue(src, _Option_match25(_Array_get24(0, stmts), () => _Str_length12(src), (s) => stmtSpan(s).start)).directives;
var directivesOf = _curry30(2, directivesOf$);
var openDirective$ = (src, stmts) => _Array_contains8('"use open"', directivesOf$(src, stmts));
var openDirective = _curry30(2, openDirective$);
var openMode$ = (src, stmts, requested) => requested || openDirective$(src, stmts);
var openMode = _curry30(3, openMode$);
var withDirectives$ = (out, src, stmts) => ((_v) => _v.length === 0 ? out : ((ds) => `${_Str_join15(`
`, map19((d) => `${d};`, ds))}
${out}`)(_v))(filter14((d) => d !== '"use open"', directivesOf$(src, stmts)));
var withDirectives = _curry30(3, withDirectives$);
var noSuggestions2 = [];
var stampStage$ = (kind, e) => ({ kind, message: e.message, start: e.start, end: e.end, help: None25, suggestions: noSuggestions2 });
var stampStage = _curry30(2, stampStage$);
var stampType = (e) => ({ kind: "type", message: e.message, start: e.start, end: e.end, help: e.help, suggestions: e.suggestions });
var frontend = (src, plugins) => _Result_match7(lex(src), (e) => Err11([stampStage$("lex", e)]), (tokens) => {
  const parsed = parseRecovering(tokens, plugins);
  return ((_v) => _v.length === 0 ? _Result_mapErr((es) => map19((e) => stampStage$("check", e), es), checkAll(parsed.stmts)) : ((ds) => Err11(map19((e) => stampStage$("parse", e), ds)))(_v))(parsed.diagnostics);
});
var typedProgramWith$ = (src, opts) => _Result_flatMap9((stmts) => _Result_mapErr((es) => map19(stampType, es), _Result_map8((r) => _tuple17(stmts, r), inferProgramTypesWith(stmts, builtins, namespaces, openMode$(src, stmts, opts.open), opts.plugins))), frontend(src, opts.plugins));
var typedProgramWith = _curry30(2, typedProgramWith$);
var typedProgram = (src) => typedProgramWith$(src, defaultOpts);
var typedQuery = (src, stmts, opts) => _Result_mapErr((es) => map19(stampType, es), _Result_map8((r) => ({ env: r.env, types: map19((hit) => ({ span: hit.span, ty: hit.ty, display: showType(widenLits(hit.ty)), sym: hit.sym }), r.types), aliases: r.aliases, letParams: r.letParams }), inferProgramTypesWith(stmts, builtins, namespaces, openMode$(src, stmts, opts.open), opts.plugins)));
var inferTypesWith$ = (src, opts) => _Result_flatMap9((stmts) => typedQuery(src, stmts, opts), frontend(src, opts.plugins));
var inferTypesWith = _curry30(2, inferTypesWith$);
var inferTypesRecoveringWith$ = (src, opts) => _Result_match7(lex(src), (e) => Err11([stampStage$("lex", e)]), (tokens) => {
  const parsed = parseRecovering(tokens, opts.plugins);
  return _Result_flatMap9((stmts) => typedQuery(src, stmts, opts), _Result_mapErr((es) => map19((e) => stampStage$("check", e), es), checkAll(parsed.stmts)));
});
var inferTypesRecoveringWith = _curry30(2, inferTypesRecoveringWith$);
var inferTypes = (src) => inferTypesWith$(src, defaultOpts);
var nominalTypeName$2 = (ty, aliases) => nominalTypeName(ty, aliases);
var nominalTypeName2 = _curry30(2, nominalTypeName$2);
var symbolIndexSync$ = (path, origins, prelude, stmts) => indexWith(path, origins, prelude, stmts);
var symbolIndexSync = _curry30(4, symbolIndexSync$);
var emitJsWith = _curry30(3, (stmts, types, opts) => codegenWith(stmts, new Map, opts.runtime, namespaceRuntime, preludeJsDefs, runtimeDeps, { ...typedJsGenOpts(types), docs: opts.docs, moduleExt: opts.moduleExt }));
var callerOpErrors$ = (stmts, opts) => opts.runtime ? [] : map19((e) => stampStage$("type", e), callerOpCollisions(stmts, namespaceRuntime, preludeJsDefs));
var callerOpErrors = _curry30(2, callerOpErrors$);
var compileWith$ = (src, opts) => _Result_flatMap9(([prog, r]) => ((_v) => _v.length === 0 ? Ok11(withDirectives$(emitJsWith(prog, r.types, opts), src, prog)) : ((es) => Err11(es))(_v))(callerOpErrors$(prog, opts)), typedProgramWith$(src, opts));
var compileWith = _curry30(2, compileWith$);
var compile = (src) => compileWith$(src, defaultOpts);
var noImportedKeys = new Map;
var emitTsWith = _curry30(4, (stmts, r, runtimeImport, opts) => emitTsModuleWith(stmts, r.env, r.types, r.letParams, r.aliases, noImportedKeys, [], namespaceRuntime, preludeJsDefs, runtimeDeps, runtimeImport, opts.docs, bindingHooksFor(opts.plugins)));
var compileTsWith$ = (src, runtimeImport, opts) => _Result_flatMap9((stmts) => _Result_mapErr((es) => map19(stampType, es), _Result_map8((r) => withDirectives$(emitTsWith(stmts, r, runtimeImport, opts), src, stmts), inferProgramTypesWith(stmts, builtins, namespaces, openMode$(src, stmts, opts.open), opts.plugins))), frontend(src, opts.plugins));
var compileTsWith = _curry30(3, compileTsWith$);
var compileTs$ = (src, runtimeImport) => compileTsWith$(src, runtimeImport, defaultOpts);
var compileTs = _curry30(2, compileTs$);
var compileWasmWith$ = (src, opts) => _Result_flatMap9(([stmts, r]) => _Result_flatMap9(([rtStmts, rt]) => _Result_flatMap9(([libStmts, lib]) => _Result_mapErr((es) => map19(stampStage("check"), es), emitWasm(stmts, r.env, r.types, rtStmts, rt.env, { stmts: libStmts, env: lib.env, typed: lib.types })), typedProgramWith$(_Str_join15(`
`, [arraysSrc, stringsSrc]), defaultOpts)), typedProgramWith$(runtimeSrc, defaultOpts)), typedProgramWith$(src, opts));
var compileWasmWith = _curry30(2, compileWasmWith$);
var compileWasm = (src) => compileWasmWith$(src, defaultOpts);
import { Err as Err12, None as None26, Ok as Ok12, _Array_append as _Array_append19, _Array_concat as _Array_concat13, _Array_contains as _Array_contains9, _Array_get as _Array_get25, _Array_prepend as _Array_prepend11, _Map_get as _Map_get17, _Map_getOr as _Map_getOr8, _Map_has as _Map_has11, _Map_keys as _Map_keys14, _Map_set as _Map_set13, _Option_isSome as _Option_isSome10, _Option_match as _Option_match26, _Option_unwrapOr as _Option_unwrapOr18, _Result_flatMap as _Result_flatMap10, _Result_map as _Result_map9, _Set_add as _Set_add11, _Set_fromArray as _Set_fromArray14, _Set_has as _Set_has13, _Set_toArray as _Set_toArray5, _Str_contains as _Str_contains5, _Str_endsWith as _Str_endsWith3, _Str_join as _Str_join16, _Str_length as _Str_length13, _Str_slice as _Str_slice7, _Str_startsWith as _Str_startsWith10, _curry as _curry31, _tuple as _tuple18, length as length21, map as map20, reduce as reduce13 } from "@mochi/compiler/runtime";
var writtenQualsIn = (te, local, acc) => {
  const $match = te;
  switch ($match._tag) {
    case "TyName": {
      return acc;
    }
    case "TyLit": {
      return acc;
    }
    case "TyArrow": {
      const { from, to } = $match;
      return writtenQualsIn(to, local, writtenQualsIn(from, local, acc));
    }
    case "TyApp": {
      const { args } = $match;
      return writtenQualsInAll(args, local, acc, 0);
    }
    case "TyTuple": {
      const { elems } = $match;
      return writtenQualsInAll(elems, local, acc, 0);
    }
    case "TyList": {
      const { elem } = $match;
      return writtenQualsIn(elem, local, acc);
    }
    case "TyUnion": {
      const { members } = $match;
      return writtenQualsInAll(members, local, acc, 0);
    }
    case "TyQual": {
      const { alias, name, args } = $match;
      const acc1 = _Set_has13(name, local) || _Map_has11(name, acc) ? acc : _Map_set13(name, `${alias}.${name}`, acc);
      return writtenQualsInAll(args, local, acc1, 0);
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
var writtenQualsInAll = (tes, local, acc, i) => _Option_match26(_Array_get25(i, tes), () => acc, (te) => writtenQualsInAll(tes, local, writtenQualsIn(te, local, acc), i + 1));
var ctorQualsFrom = (ctors, local, acc, i) => _Option_match26(_Array_get25(i, ctors), () => acc, (c) => ctorQualsFrom(ctors, local, writtenQualsInAll(map20((f) => f.fieldType, c.fields), local, acc, 0), i + 1));
var writtenQualsFrom = (stmts, local, acc, i) => ((_v) => _v._tag === "None" ? acc : _v._tag === "Some" && _v.value._tag === "SExtern" ? (({ value: { typeExpr: te } }) => writtenQualsFrom(stmts, local, writtenQualsIn(te, local, acc), i + 1))(_v) : _v._tag === "Some" && _v.value._tag === "SLet" ? (({ value: { annot } }) => writtenQualsFrom(stmts, local, _Option_match26(annot, () => acc, (te) => writtenQualsIn(te, local, acc)), i + 1))(_v) : _v._tag === "Some" && _v.value._tag === "SType" ? (({ value: { ctors, alias, aliasType } }) => ((acc1) => ((acc2) => ((acc3) => writtenQualsFrom(stmts, local, acc3, i + 1))(_Option_match26(aliasType, () => acc2, (te) => writtenQualsIn(te, local, acc2))))(_Option_match26(alias, () => acc1, (fields) => writtenQualsInAll(map20((f) => f.fieldType, fields), local, acc1, 0))))(ctorQualsFrom(ctors, local, acc, 0)))(_v) : _v._tag === "Some" ? writtenQualsFrom(stmts, local, acc, i + 1) : (() => {
  throw new Error("non-exhaustive match");
})())(_Array_get25(i, stmts));
var qualifyRow = (row, qualify) => {
  const $match = row;
  switch ($match._tag) {
    case "RowEmpty": {
      return RowEmpty;
    }
    case "RowVar": {
      const { id } = $match;
      return RowVar(id);
    }
    case "RowExtend": {
      const { label, fieldType, optional, rest } = $match;
      return RowExtend(label, qualifyTy(fieldType, qualify), optional, qualifyRow(rest, qualify));
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
var qualifyTy = (t, qualify) => {
  const $match = t;
  switch ($match._tag) {
    case "TyVar": {
      const { id } = $match;
      return TyVar(id);
    }
    case "TyCon": {
      const { name, args } = $match;
      return TyCon(_Map_getOr8(name, name, qualify), map20((a) => qualifyTy(a, qualify), args));
    }
    case "TyFn": {
      const { from, to } = $match;
      return TyFn(qualifyTy(from, qualify), qualifyTy(to, qualify));
    }
    case "TyRecord": {
      const { row } = $match;
      return TyRecord(qualifyRow(row, qualify));
    }
    case "TySingleton": {
      const { base, value } = $match;
      return TySingleton(base, value);
    }
    case "TyOneOf": {
      const { members } = $match;
      return TyOneOf(map20((m) => qualifyTy(m, qualify), members));
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
var qualifyTe2 = (te, qualify) => {
  const $match = te;
  switch ($match._tag) {
    case "TyName": {
      const { name, span } = $match;
      return TyName(_Map_getOr8(name, name, qualify), span);
    }
    case "TyArrow": {
      const { from, to, span } = $match;
      return TyArrow(qualifyTe2(from, qualify), qualifyTe2(to, qualify), span);
    }
    case "TyApp": {
      const { ctor, args, span } = $match;
      return TyApp(_Map_getOr8(ctor, ctor, qualify), map20((a) => qualifyTe2(a, qualify), args), span);
    }
    case "TyTuple": {
      const { elems, span } = $match;
      return TyTuple(map20((e) => qualifyTe2(e, qualify), elems), span);
    }
    case "TyList": {
      const { elem, span } = $match;
      return TyList(qualifyTe2(elem, qualify), span);
    }
    case "TyQual": {
      const { alias, name, nameSpan, args, span } = $match;
      return TyQual(alias, name, nameSpan, map20((a) => qualifyTe2(a, qualify), args), span);
    }
    case "TyLit": {
      const { value, span } = $match;
      return TyLit(value, span);
    }
    case "TyUnion": {
      const { members, span } = $match;
      return TyUnion(map20((m) => qualifyTe2(m, qualify), members), span);
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
var qualifyField2 = (f, qualify) => ({ name: f.name, fieldType: qualifyTe2(f.fieldType, qualify) });
var qualifyCtor = (c, qualify) => ({ name: c.name, fields: map20((f) => qualifyField2(f, qualify), c.fields), tagKey: c.tagKey, tagLit: c.tagLit, span: c.span });
var qualifyAliasField = (f, qualify) => ({ name: f.name, nameSpan: f.nameSpan, fieldType: qualifyTe2(f.fieldType, qualify), optional: f.optional, spread: f.spread });
var typeDeclsFrom = (stmts, aliases, recs, qualify, docs, i) => ((_v) => _v._tag === "None" ? [] : _v._tag === "Some" && _v.value._tag === "SType" ? (({ value: { name, params, ctors, alias, aliasType, doc } }) => ((rest) => ((docComment) => _Option_match26(alias, () => _Option_match26(aliasType, () => length21(ctors) === 0 ? _Array_prepend11(`${docComment}${opaqueTypeDecl(name)}`, rest) : _Array_prepend11(`${docComment}${typeDecl(name, params, map20((c) => qualifyCtor(c, qualify), ctors), aliases, recs)}`, rest), (te) => _Array_prepend11(`${docComment}${aliasTsDecl(name, params, qualifyTe2(te, qualify), aliases, recs)}`, rest)), (fields) => _Array_prepend11(`${docComment}${recordAliasDecl(name, params, map20((f) => qualifyAliasField(f, qualify), fields), aliases, withoutOwnShape(fields, params, aliases, recs))}`, rest)))(docs ? jsDoc(doc) : ""))(typeDeclsFrom(stmts, aliases, recs, qualify, docs, i + 1)))(_v) : _v._tag === "Some" ? typeDeclsFrom(stmts, aliases, recs, qualify, docs, i + 1) : (() => {
  throw new Error("non-exhaustive match");
})())(_Array_get25(i, stmts));
var localAliasKeys = (stmts, i, acc) => ((_v) => _v._tag === "None" ? acc : _v._tag === "Some" && _v.value._tag === "SType" ? (({ value: { name, alias, aliasType } }) => localAliasKeys(stmts, i + 1, _Option_isSome10(alias) || _Option_isSome10(aliasType) ? _Array_append19(name, acc) : acc))(_v) : _v._tag === "Some" ? localAliasKeys(stmts, i + 1, acc) : (() => {
  throw new Error("non-exhaustive match");
})())(_Array_get25(i, stmts));
var obligParts = _curry31(4, (ids, word, names, acc) => ((_v) => _v.length === 0 ? acc : _v.length >= 1 ? (([id, ...rest]) => _Option_match26(_Map_get17(id, names), () => obligParts(rest, word, names, acc), (letter) => obligParts(rest, word, names, _Array_append19(`${word} <${letter}>`, acc))))(_v) : (() => {
  throw new Error("non-exhaustive match");
})())(ids));
var requiresComment = (sc) => {
  const names = genericNames(sc);
  const parts = obligParts(sc.eqRows, "Eq", names, obligParts(sc.ordRows, "Ord", names, obligParts(sc.ord, "Ord", names, obligParts(sc.eq, "Eq", names, []))));
  return length21(parts) === 0 ? "" : `/** @requires ${_Str_join16(", ", parts)} */
`;
};
var bindingDeclsFrom = _curry31(10, (stmts, env, aliases, keys, recs, qualify, docs, dtsHooks, bindingHooks, i) => ((_v) => _v._tag === "None" ? [] : _v._tag === "Some" && _v.value._tag === "SLet" ? (({ value: { name, value, doc } }) => ((rest) => ((decl) => _Str_startsWith10("$", name) ? rest : _Option_match26(_Map_get17(name, env), () => rest, (sc) => {
  const ty = qualifyTy(sc.ty, qualify);
  return _Array_prepend11(decl(_Option_unwrapOr18(bindingTsType({ vars: sc.vars, rvars: sc.rvars, ty: foldAliasesAt(ty, keys, aliases) }, value, recs, bindingHooks), runDtsHooks(dtsHooks, name, value, ty, tsApiFor(recs))), sc), rest);
}))(_curry31(2, (ts, sc) => `${requiresComment(sc)}${docs ? jsDoc(doc) : ""}export declare const ${name}: ${ts};`)))(bindingDeclsFrom(stmts, env, aliases, keys, recs, qualify, docs, dtsHooks, bindingHooks, i + 1)))(_v) : _v._tag === "Some" ? bindingDeclsFrom(stmts, env, aliases, keys, recs, qualify, docs, dtsHooks, bindingHooks, i + 1) : (() => {
  throw new Error("non-exhaustive match");
})())(_Array_get25(i, stmts)));
var builtinDeclsFor2 = (names, aliases, recs, i) => _Option_match26(_Array_get25(i, builtinTypeDecls), () => [], (bt) => {
  const rest = builtinDeclsFor2(names, aliases, recs, i + 1);
  return _Array_contains9(bt.name, names) ? _Array_prepend11(typeDecl(bt.name, bt.params, bt.ctors, aliases, recs), rest) : rest;
});
var mochiDtsSpec = (from) => {
  const bare = _Str_endsWith3(".mochi", from) ? _Str_slice7(0, _Str_length13(from) - 6, from) : from;
  return _Str_startsWith10("./", bare) || _Str_startsWith10("../", bare) ? `${bare}.mochi` : from;
};
var nsTypeImportsFrom = (stmts, body, seen, i) => ((_v) => _v._tag === "None" ? [] : _v._tag === "Some" && _v.value._tag === "SImportNs" ? (({ value: { alias, from } }) => _Set_has13(alias.name, seen) || !_Str_contains5(`${alias.name}.`, body) ? nsTypeImportsFrom(stmts, body, seen, i + 1) : _Array_prepend11(`import type * as ${alias.name} from "${mochiDtsSpec(from)}";`, nsTypeImportsFrom(stmts, body, _Set_add11(alias.name, seen), i + 1)))(_v) : _v._tag === "Some" ? nsTypeImportsFrom(stmts, body, seen, i + 1) : (() => {
  throw new Error("non-exhaustive match");
})())(_Array_get25(i, stmts));
var blankNonLocal = _curry31(4, (keys, recs, locals, i) => _Option_match26(_Array_get25(i, keys), () => recs, (k) => _Option_match26(_Map_get17(k, recs), () => blankNonLocal(keys, recs, locals, i + 1), (name) => blankNonLocal(keys, name !== "" && !_Set_has13(name, locals) ? _Map_set13(k, "", recs) : recs, locals, i + 1))));
var declarationRecs$ = (stmts, aliases) => {
  const locals = nullaryLocalNames(stmts, 0, _Set_fromArray14([]));
  const indexed = recordAliasIndex(aliases);
  return blankNonLocal(_Map_keys14(indexed), withoutAmbiguousAlias(indexed, aliases, locals), locals, 0);
};
var declarationRecs = _curry31(2, declarationRecs$);
var qualConRecs = _curry31(5, (keys, qualify, aliases, recs, i) => _Option_match26(_Array_get25(i, keys), () => recs, (name) => qualConRecs(keys, qualify, aliases, _Option_match26(_Map_get17(name, qualify), () => recs, (qual) => _Option_match26(_Map_get17(qual, aliases), () => recs, (info) => _Option_match26(info.expr, () => length21(info.fields) > 0 && !_Map_has11(name, recs) ? _Map_set13(name, qual, recs) : recs, () => recs))), i + 1)));
var hostTypeRecs = _curry31(3, (names, local, recs) => reduce13(_curry31(2, (acc, name) => _Set_has13(name, local) || _Map_has11(name, acc) ? acc : _Map_set13(name, _Map_getOr8("", name, names), acc)), recs, _Map_keys14(names)));
var emitDtsFromTypedWith = _curry31(9, (stmts, env, aliases, qualify, runtimeImport, docs, dtsHooks, bindingHooks, dtsTypeNames) => {
  const local = declaredTypeNames(stmts, 0, _Set_fromArray14([]));
  const quals = writtenQualsFrom(stmts, local, qualify, 0);
  const recs = hostTypeRecs(dtsTypeNames, local, qualConRecs(_Map_keys14(quals), quals, aliases, declarationRecs$(stmts, aliases), 0));
  const types = typeDeclsFrom(stmts, aliases, recs, quals, docs, 0);
  const bindings = bindingDeclsFrom(stmts, env, aliases, localAliasKeys(stmts, 0, []), recs, quals, docs, dtsHooks, bindingHooks, 0);
  const declared = declaredTypeNames(stmts, 0, _Set_fromArray14([]));
  const wanted = referencedCons(stmts, env, 0, _Set_fromArray14([]));
  const core = _Str_join16(`
`, _Array_concat13(types, bindings));
  const builtinNames = builtinTypeNamesFor(declared, wanted, core, 0);
  const body = `${_Str_join16(`
`, _Array_concat13(builtinDeclsFor2(builtinNames, aliases, recs, 0), _Array_concat13(types, bindings)))}
`;
  const curry = _Str_contains5("_Curry<", body) ? [`import type { _Curry } from "${runtimeImport}";`] : [];
  const imports = _Array_concat13(curry, nsTypeImportsFrom(stmts, body, _Set_fromArray14([]), 0));
  return length21(imports) === 0 ? body : `${_Str_join16(`
`, imports)}
${body}`;
});
var addQuals = (alias, names, local, acc, i) => _Option_match26(_Array_get25(i, names), () => acc, (name) => addQuals(alias, names, local, _Set_has13(name, local) || _Map_has11(name, acc) ? acc : _Map_set13(name, `${alias}.${name}`, acc), i + 1));
var qualsFromAliases = _curry31(5, (aliases, quals, local, acc, i) => _Option_match26(_Array_get25(i, aliases), () => acc, (alias) => _Option_match26(_Map_get17(alias, quals), () => qualsFromAliases(aliases, quals, local, acc, i + 1), (scope) => qualsFromAliases(aliases, quals, local, addQuals(alias, _Set_toArray5(scope.types), local, acc, 0), i + 1))));
var qualifierMapOf = _curry31(2, (quals, local) => qualsFromAliases(_Map_keys14(quals), quals, local, new Map, 0));
var emitDtsFromTyped = _curry31(5, (stmts, env, aliases, qualify, runtimeImport) => emitDtsFromTypedWith(stmts, env, aliases, qualify, runtimeImport, true, [], bindingHooksFor(None26), new Map));
var emitDtsTextWith$ = (src, runtimeImport, opts) => _Result_map9(([stmts, r]) => emitDtsFromTypedWith(stmts, r.env, r.aliases, new Map, runtimeImport, opts.docs, dtsHooksFor(opts.plugins), bindingHooksFor(opts.plugins), opts.dtsTypeNames), typedProgramWith(src, opts));
var emitDtsTextWith = _curry31(3, emitDtsTextWith$);
var emitDtsText$ = (src, runtimeImport) => emitDtsTextWith$(src, runtimeImport, defaultOpts);
var emitDtsText = _curry31(2, emitDtsText$);
var compileTargetsWith$ = (src, runtimeImport, opts) => _Result_map9(([stmts, r]) => ({ js: withDirectives(emitJsWith(stmts, r.types, opts), src, stmts), ts: withDirectives(emitTsWith(stmts, r, runtimeImport, opts), src, stmts), dts: emitDtsFromTypedWith(stmts, r.env, r.aliases, new Map, runtimeImport, opts.docs, dtsHooksFor(opts.plugins), bindingHooksFor(opts.plugins), opts.dtsTypeNames) }), _Result_flatMap10(([stmts, r]) => ((_v) => _v.length === 0 ? Ok12(_tuple18(stmts, r)) : ((es) => Err12(es))(_v))(callerOpErrors(stmts, opts)), typedProgramWith(src, opts)));
var compileTargetsWith = _curry31(3, compileTargetsWith$);
export {
  callerOpErrors,
  compile,
  compileTargetsWith,
  compileTs,
  compileTsWith,
  compileWasm,
  compileWasmWith,
  compileWith,
  defaultOpts,
  directivesOf,
  emitDtsTextWith,
  emitJsWith,
  emitTsWith,
  inferTypes,
  inferTypesRecoveringWith,
  inferTypesWith,
  nominalTypeName2 as nominalTypeName,
  openDirective,
  openMode,
  runtimeAnnotation,
  symbolIndexSync,
  typedProgram,
  typedProgramWith,
  withDirectives
};

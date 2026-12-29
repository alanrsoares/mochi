import type { Ty } from "../infer/types";

import type { Option, Result } from "@mochi-lang/compiler/runtime";

import * as Types from "../infer/types";
/**
 * name -> Ty, the inferrer's builtin environment.
 */
export const builtins = new Map([
  [
    "add",
    Types.TyFn(
      Types.TyCon("number", [] as Ty[]),
      Types.TyFn(Types.TyCon("number", [] as Ty[]), Types.TyCon("number", [] as Ty[])),
    ),
  ],
  [
    "sub",
    Types.TyFn(
      Types.TyCon("number", [] as Ty[]),
      Types.TyFn(Types.TyCon("number", [] as Ty[]), Types.TyCon("number", [] as Ty[])),
    ),
  ],
  [
    "mul",
    Types.TyFn(
      Types.TyCon("number", [] as Ty[]),
      Types.TyFn(Types.TyCon("number", [] as Ty[]), Types.TyCon("number", [] as Ty[])),
    ),
  ],
  [
    "div",
    Types.TyFn(
      Types.TyCon("number", [] as Ty[]),
      Types.TyFn(Types.TyCon("number", [] as Ty[]), Types.TyCon("number", [] as Ty[])),
    ),
  ],
  ["square", Types.TyFn(Types.TyCon("number", [] as Ty[]), Types.TyCon("number", [] as Ty[]))],
  ["sqrt", Types.TyFn(Types.TyCon("number", [] as Ty[]), Types.TyCon("number", [] as Ty[]))],
  [
    "hypot",
    Types.TyFn(
      Types.TyCon("number", [] as Ty[]),
      Types.TyFn(Types.TyCon("number", [] as Ty[]), Types.TyCon("number", [] as Ty[])),
    ),
  ],
  ["sin", Types.TyFn(Types.TyCon("number", [] as Ty[]), Types.TyCon("number", [] as Ty[]))],
  ["cos", Types.TyFn(Types.TyCon("number", [] as Ty[]), Types.TyCon("number", [] as Ty[]))],
  [
    "atan",
    Types.TyFn(
      Types.TyCon("number", [] as Ty[]),
      Types.TyFn(Types.TyCon("number", [] as Ty[]), Types.TyCon("number", [] as Ty[])),
    ),
  ],
  ["exp", Types.TyFn(Types.TyCon("number", [] as Ty[]), Types.TyCon("number", [] as Ty[]))],
  ["pi", Types.TyCon("number", [] as Ty[])],
  ["concat", Types.TyFn(Types.TyVar(0), Types.TyFn(Types.TyVar(0), Types.TyVar(0)))],
  ["eq", Types.TyFn(Types.TyVar(0), Types.TyFn(Types.TyVar(0), Types.TyCon("bool", [] as Ty[])))],
  [
    "compare",
    Types.TyFn(Types.TyVar(0), Types.TyFn(Types.TyVar(0), Types.TyCon("number", [] as Ty[]))),
  ],
  ["show", Types.TyFn(Types.TyVar(0), Types.TyCon("string", [] as Ty[]))],
  ["ignore", Types.TyFn(Types.TyVar(0), Types.TyCon("unit", [] as Ty[]))],
  [
    "lt",
    Types.TyFn(
      Types.TyCon("number", [] as Ty[]),
      Types.TyFn(Types.TyCon("number", [] as Ty[]), Types.TyCon("bool", [] as Ty[])),
    ),
  ],
  [
    "gt",
    Types.TyFn(
      Types.TyCon("number", [] as Ty[]),
      Types.TyFn(Types.TyCon("number", [] as Ty[]), Types.TyCon("bool", [] as Ty[])),
    ),
  ],
  [
    "gte",
    Types.TyFn(
      Types.TyCon("number", [] as Ty[]),
      Types.TyFn(Types.TyCon("number", [] as Ty[]), Types.TyCon("bool", [] as Ty[])),
    ),
  ],
  [
    "lte",
    Types.TyFn(
      Types.TyCon("number", [] as Ty[]),
      Types.TyFn(Types.TyCon("number", [] as Ty[]), Types.TyCon("bool", [] as Ty[])),
    ),
  ],
  ["not", Types.TyFn(Types.TyCon("bool", [] as Ty[]), Types.TyCon("bool", [] as Ty[]))],
  [
    "and",
    Types.TyFn(
      Types.TyCon("bool", [] as Ty[]),
      Types.TyFn(Types.TyCon("bool", [] as Ty[]), Types.TyCon("bool", [] as Ty[])),
    ),
  ],
  [
    "or",
    Types.TyFn(
      Types.TyCon("bool", [] as Ty[]),
      Types.TyFn(Types.TyCon("bool", [] as Ty[]), Types.TyCon("bool", [] as Ty[])),
    ),
  ],
  [
    "min",
    Types.TyFn(
      Types.TyCon("number", [] as Ty[]),
      Types.TyFn(Types.TyCon("number", [] as Ty[]), Types.TyCon("number", [] as Ty[])),
    ),
  ],
  [
    "max",
    Types.TyFn(
      Types.TyCon("number", [] as Ty[]),
      Types.TyFn(Types.TyCon("number", [] as Ty[]), Types.TyCon("number", [] as Ty[])),
    ),
  ],
  [
    "pow",
    Types.TyFn(
      Types.TyCon("number", [] as Ty[]),
      Types.TyFn(Types.TyCon("number", [] as Ty[]), Types.TyCon("number", [] as Ty[])),
    ),
  ],
  [
    "mod",
    Types.TyFn(
      Types.TyCon("number", [] as Ty[]),
      Types.TyFn(Types.TyCon("number", [] as Ty[]), Types.TyCon("number", [] as Ty[])),
    ),
  ],
  ["abs", Types.TyFn(Types.TyCon("number", [] as Ty[]), Types.TyCon("number", [] as Ty[]))],
  ["floor", Types.TyFn(Types.TyCon("number", [] as Ty[]), Types.TyCon("number", [] as Ty[]))],
  ["ceil", Types.TyFn(Types.TyCon("number", [] as Ty[]), Types.TyCon("number", [] as Ty[]))],
  ["round", Types.TyFn(Types.TyCon("number", [] as Ty[]), Types.TyCon("number", [] as Ty[]))],
  ["sign", Types.TyFn(Types.TyCon("number", [] as Ty[]), Types.TyCon("number", [] as Ty[]))],
  ["negate", Types.TyFn(Types.TyCon("number", [] as Ty[]), Types.TyCon("number", [] as Ty[]))],
  ["length", Types.TyFn(Types.TyCon("Array", [Types.TyVar(0)]), Types.TyCon("number", [] as Ty[]))],
  [
    "map",
    Types.TyFn(
      Types.TyFn(Types.TyVar(0), Types.TyVar(1)),
      Types.TyFn(Types.TyCon("Array", [Types.TyVar(0)]), Types.TyCon("Array", [Types.TyVar(1)])),
    ),
  ],
  [
    "filter",
    Types.TyFn(
      Types.TyFn(Types.TyVar(0), Types.TyCon("bool", [] as Ty[])),
      Types.TyFn(Types.TyCon("Array", [Types.TyVar(0)]), Types.TyCon("Array", [Types.TyVar(0)])),
    ),
  ],
  [
    "reduce",
    Types.TyFn(
      Types.TyFn(Types.TyVar(1), Types.TyFn(Types.TyVar(0), Types.TyVar(1))),
      Types.TyFn(
        Types.TyVar(1),
        Types.TyFn(Types.TyCon("Array", [Types.TyVar(0)]), Types.TyVar(1)),
      ),
    ),
  ],
  ["identity", Types.TyFn(Types.TyVar(0), Types.TyVar(0))],
  ["always", Types.TyFn(Types.TyVar(0), Types.TyFn(Types.TyVar(1), Types.TyVar(0)))],
  [
    "compose",
    Types.TyFn(
      Types.TyFn(Types.TyVar(1), Types.TyVar(2)),
      Types.TyFn(
        Types.TyFn(Types.TyVar(0), Types.TyVar(1)),
        Types.TyFn(Types.TyVar(0), Types.TyVar(2)),
      ),
    ),
  ],
  ["capitalize", Types.TyFn(Types.TyCon("string", [] as Ty[]), Types.TyCon("string", [] as Ty[]))],
  [
    "range",
    Types.TyFn(
      Types.TyCon("number", [] as Ty[]),
      Types.TyFn(
        Types.TyCon("number", [] as Ty[]),
        Types.TyCon("List", [Types.TyCon("number", [] as Ty[])]),
      ),
    ),
  ],
  [
    "iterate",
    Types.TyFn(
      Types.TyFn(Types.TyVar(0), Types.TyVar(0)),
      Types.TyFn(Types.TyVar(0), Types.TyCon("List", [Types.TyVar(0)])),
    ),
  ],
  ["repeat", Types.TyFn(Types.TyVar(0), Types.TyCon("List", [Types.TyVar(0)]))],
  [
    "take",
    Types.TyFn(
      Types.TyCon("number", [] as Ty[]),
      Types.TyFn(Types.TyCon("List", [Types.TyVar(0)]), Types.TyCon("List", [Types.TyVar(0)])),
    ),
  ],
  [
    "takeWhile",
    Types.TyFn(
      Types.TyFn(Types.TyVar(0), Types.TyCon("bool", [] as Ty[])),
      Types.TyFn(Types.TyCon("List", [Types.TyVar(0)]), Types.TyCon("List", [Types.TyVar(0)])),
    ),
  ],
  [
    "drop",
    Types.TyFn(
      Types.TyCon("number", [] as Ty[]),
      Types.TyFn(Types.TyCon("List", [Types.TyVar(0)]), Types.TyCon("List", [Types.TyVar(0)])),
    ),
  ],
  [
    "fromArray",
    Types.TyFn(Types.TyCon("Array", [Types.TyVar(0)]), Types.TyCon("List", [Types.TyVar(0)])),
  ],
  [
    "toArray",
    Types.TyFn(Types.TyCon("List", [Types.TyVar(0)]), Types.TyCon("Array", [Types.TyVar(0)])),
  ],
]);
/**
 * namespace -> member -> Ty, for namespaced builtins such as `Array.map`.
 */
export const namespaces = new Map([
  [
    "Array",
    new Map([
      [
        "map",
        Types.TyFn(
          Types.TyFn(Types.TyVar(0), Types.TyVar(1)),
          Types.TyFn(
            Types.TyCon("Array", [Types.TyVar(0)]),
            Types.TyCon("Array", [Types.TyVar(1)]),
          ),
        ),
      ],
      [
        "filter",
        Types.TyFn(
          Types.TyFn(Types.TyVar(0), Types.TyCon("bool", [] as Ty[])),
          Types.TyFn(
            Types.TyCon("Array", [Types.TyVar(0)]),
            Types.TyCon("Array", [Types.TyVar(0)]),
          ),
        ),
      ],
      [
        "reduce",
        Types.TyFn(
          Types.TyFn(Types.TyVar(1), Types.TyFn(Types.TyVar(0), Types.TyVar(1))),
          Types.TyFn(
            Types.TyVar(1),
            Types.TyFn(Types.TyCon("Array", [Types.TyVar(0)]), Types.TyVar(1)),
          ),
        ),
      ],
      [
        "length",
        Types.TyFn(Types.TyCon("Array", [Types.TyVar(0)]), Types.TyCon("number", [] as Ty[])),
      ],
      [
        "head",
        Types.TyFn(Types.TyCon("Array", [Types.TyVar(0)]), Types.TyCon("Option", [Types.TyVar(0)])),
      ],
      [
        "get",
        Types.TyFn(
          Types.TyCon("number", [] as Ty[]),
          Types.TyFn(
            Types.TyCon("Array", [Types.TyVar(0)]),
            Types.TyCon("Option", [Types.TyVar(0)]),
          ),
        ),
      ],
      [
        "forEach",
        Types.TyFn(
          Types.TyFn(Types.TyVar(0), Types.TyCon("unit", [] as Ty[])),
          Types.TyFn(Types.TyCon("Array", [Types.TyVar(0)]), Types.TyCon("unit", [] as Ty[])),
        ),
      ],
      [
        "mapIndexed",
        Types.TyFn(
          Types.TyFn(Types.TyVar(0), Types.TyFn(Types.TyCon("number", [] as Ty[]), Types.TyVar(1))),
          Types.TyFn(
            Types.TyCon("Array", [Types.TyVar(0)]),
            Types.TyCon("Array", [Types.TyVar(1)]),
          ),
        ),
      ],
      [
        "find",
        Types.TyFn(
          Types.TyFn(Types.TyVar(0), Types.TyCon("bool", [] as Ty[])),
          Types.TyFn(
            Types.TyCon("Array", [Types.TyVar(0)]),
            Types.TyCon("Option", [Types.TyVar(0)]),
          ),
        ),
      ],
      [
        "findIndex",
        Types.TyFn(
          Types.TyFn(Types.TyVar(0), Types.TyCon("bool", [] as Ty[])),
          Types.TyFn(
            Types.TyCon("Array", [Types.TyVar(0)]),
            Types.TyCon("Option", [Types.TyCon("number", [] as Ty[])]),
          ),
        ),
      ],
      [
        "some",
        Types.TyFn(
          Types.TyFn(Types.TyVar(0), Types.TyCon("bool", [] as Ty[])),
          Types.TyFn(Types.TyCon("Array", [Types.TyVar(0)]), Types.TyCon("bool", [] as Ty[])),
        ),
      ],
      [
        "every",
        Types.TyFn(
          Types.TyFn(Types.TyVar(0), Types.TyCon("bool", [] as Ty[])),
          Types.TyFn(Types.TyCon("Array", [Types.TyVar(0)]), Types.TyCon("bool", [] as Ty[])),
        ),
      ],
      [
        "reverse",
        Types.TyFn(Types.TyCon("Array", [Types.TyVar(0)]), Types.TyCon("Array", [Types.TyVar(0)])),
      ],
      [
        "range",
        Types.TyFn(
          Types.TyCon("number", [] as Ty[]),
          Types.TyFn(
            Types.TyCon("number", [] as Ty[]),
            Types.TyCon("Array", [Types.TyCon("number", [] as Ty[])]),
          ),
        ),
      ],
      [
        "concat",
        Types.TyFn(
          Types.TyCon("Array", [Types.TyVar(0)]),
          Types.TyFn(
            Types.TyCon("Array", [Types.TyVar(0)]),
            Types.TyCon("Array", [Types.TyVar(0)]),
          ),
        ),
      ],
      [
        "append",
        Types.TyFn(
          Types.TyVar(0),
          Types.TyFn(
            Types.TyCon("Array", [Types.TyVar(0)]),
            Types.TyCon("Array", [Types.TyVar(0)]),
          ),
        ),
      ],
      [
        "prepend",
        Types.TyFn(
          Types.TyVar(0),
          Types.TyFn(
            Types.TyCon("Array", [Types.TyVar(0)]),
            Types.TyCon("Array", [Types.TyVar(0)]),
          ),
        ),
      ],
      [
        "flatMap",
        Types.TyFn(
          Types.TyFn(Types.TyVar(0), Types.TyCon("Array", [Types.TyVar(1)])),
          Types.TyFn(
            Types.TyCon("Array", [Types.TyVar(0)]),
            Types.TyCon("Array", [Types.TyVar(1)]),
          ),
        ),
      ],
      [
        "take",
        Types.TyFn(
          Types.TyCon("number", [] as Ty[]),
          Types.TyFn(
            Types.TyCon("Array", [Types.TyVar(0)]),
            Types.TyCon("Array", [Types.TyVar(0)]),
          ),
        ),
      ],
      [
        "drop",
        Types.TyFn(
          Types.TyCon("number", [] as Ty[]),
          Types.TyFn(
            Types.TyCon("Array", [Types.TyVar(0)]),
            Types.TyCon("Array", [Types.TyVar(0)]),
          ),
        ),
      ],
      [
        "tail",
        Types.TyFn(Types.TyCon("Array", [Types.TyVar(0)]), Types.TyCon("Array", [Types.TyVar(0)])),
      ],
      [
        "contains",
        Types.TyFn(
          Types.TyVar(0),
          Types.TyFn(Types.TyCon("Array", [Types.TyVar(0)]), Types.TyCon("bool", [] as Ty[])),
        ),
      ],
      [
        "sort",
        Types.TyFn(Types.TyCon("Array", [Types.TyVar(0)]), Types.TyCon("Array", [Types.TyVar(0)])),
      ],
      [
        "sortBy",
        Types.TyFn(
          Types.TyFn(Types.TyVar(0), Types.TyVar(1)),
          Types.TyFn(
            Types.TyCon("Array", [Types.TyVar(0)]),
            Types.TyCon("Array", [Types.TyVar(0)]),
          ),
        ),
      ],
      [
        "dedupe",
        Types.TyFn(Types.TyCon("Array", [Types.TyVar(0)]), Types.TyCon("Array", [Types.TyVar(0)])),
      ],
      [
        "dedupeBy",
        Types.TyFn(
          Types.TyFn(Types.TyVar(0), Types.TyVar(1)),
          Types.TyFn(
            Types.TyCon("Array", [Types.TyVar(0)]),
            Types.TyCon("Array", [Types.TyVar(0)]),
          ),
        ),
      ],
      [
        "max",
        Types.TyFn(Types.TyCon("Array", [Types.TyVar(0)]), Types.TyCon("Option", [Types.TyVar(0)])),
      ],
      [
        "min",
        Types.TyFn(Types.TyCon("Array", [Types.TyVar(0)]), Types.TyCon("Option", [Types.TyVar(0)])),
      ],
      [
        "maxBy",
        Types.TyFn(
          Types.TyFn(Types.TyVar(0), Types.TyVar(1)),
          Types.TyFn(
            Types.TyCon("Array", [Types.TyVar(0)]),
            Types.TyCon("Option", [Types.TyVar(0)]),
          ),
        ),
      ],
      [
        "minBy",
        Types.TyFn(
          Types.TyFn(Types.TyVar(0), Types.TyVar(1)),
          Types.TyFn(
            Types.TyCon("Array", [Types.TyVar(0)]),
            Types.TyCon("Option", [Types.TyVar(0)]),
          ),
        ),
      ],
    ]),
  ],
  [
    "List",
    new Map([
      [
        "map",
        Types.TyFn(
          Types.TyFn(Types.TyVar(0), Types.TyVar(1)),
          Types.TyFn(Types.TyCon("List", [Types.TyVar(0)]), Types.TyCon("List", [Types.TyVar(1)])),
        ),
      ],
      [
        "filter",
        Types.TyFn(
          Types.TyFn(Types.TyVar(0), Types.TyCon("bool", [] as Ty[])),
          Types.TyFn(Types.TyCon("List", [Types.TyVar(0)]), Types.TyCon("List", [Types.TyVar(0)])),
        ),
      ],
      [
        "concat",
        Types.TyFn(
          Types.TyCon("List", [Types.TyVar(0)]),
          Types.TyFn(Types.TyCon("List", [Types.TyVar(0)]), Types.TyCon("List", [Types.TyVar(0)])),
        ),
      ],
      [
        "flatMap",
        Types.TyFn(
          Types.TyFn(Types.TyVar(0), Types.TyCon("List", [Types.TyVar(1)])),
          Types.TyFn(Types.TyCon("List", [Types.TyVar(0)]), Types.TyCon("List", [Types.TyVar(1)])),
        ),
      ],
      [
        "head",
        Types.TyFn(Types.TyCon("List", [Types.TyVar(0)]), Types.TyCon("Option", [Types.TyVar(0)])),
      ],
      ["empty", Types.TyCon("List", [Types.TyVar(0)])],
    ]),
  ],
  [
    "Set",
    new Map([
      [
        "has",
        Types.TyFn(
          Types.TyVar(0),
          Types.TyFn(Types.TyCon("Set", [Types.TyVar(0)]), Types.TyCon("bool", [] as Ty[])),
        ),
      ],
      [
        "add",
        Types.TyFn(
          Types.TyVar(0),
          Types.TyFn(Types.TyCon("Set", [Types.TyVar(0)]), Types.TyCon("Set", [Types.TyVar(0)])),
        ),
      ],
      [
        "delete",
        Types.TyFn(
          Types.TyVar(0),
          Types.TyFn(Types.TyCon("Set", [Types.TyVar(0)]), Types.TyCon("Set", [Types.TyVar(0)])),
        ),
      ],
      ["size", Types.TyFn(Types.TyCon("Set", [Types.TyVar(0)]), Types.TyCon("number", [] as Ty[]))],
      [
        "toArray",
        Types.TyFn(Types.TyCon("Set", [Types.TyVar(0)]), Types.TyCon("Array", [Types.TyVar(0)])),
      ],
      [
        "fromArray",
        Types.TyFn(Types.TyCon("Array", [Types.TyVar(0)]), Types.TyCon("Set", [Types.TyVar(0)])),
      ],
      ["empty", Types.TyCon("Set", [Types.TyVar(0)])],
      [
        "union",
        Types.TyFn(
          Types.TyCon("Set", [Types.TyVar(0)]),
          Types.TyFn(Types.TyCon("Set", [Types.TyVar(0)]), Types.TyCon("Set", [Types.TyVar(0)])),
        ),
      ],
      [
        "intersect",
        Types.TyFn(
          Types.TyCon("Set", [Types.TyVar(0)]),
          Types.TyFn(Types.TyCon("Set", [Types.TyVar(0)]), Types.TyCon("Set", [Types.TyVar(0)])),
        ),
      ],
      [
        "diff",
        Types.TyFn(
          Types.TyCon("Set", [Types.TyVar(0)]),
          Types.TyFn(Types.TyCon("Set", [Types.TyVar(0)]), Types.TyCon("Set", [Types.TyVar(0)])),
        ),
      ],
    ]),
  ],
  [
    "Map",
    new Map([
      [
        "has",
        Types.TyFn(
          Types.TyVar(0),
          Types.TyFn(
            Types.TyCon("Map", [Types.TyVar(0), Types.TyVar(1)]),
            Types.TyCon("bool", [] as Ty[]),
          ),
        ),
      ],
      [
        "getOr",
        Types.TyFn(
          Types.TyVar(1),
          Types.TyFn(
            Types.TyVar(0),
            Types.TyFn(Types.TyCon("Map", [Types.TyVar(0), Types.TyVar(1)]), Types.TyVar(1)),
          ),
        ),
      ],
      [
        "set",
        Types.TyFn(
          Types.TyVar(0),
          Types.TyFn(
            Types.TyVar(1),
            Types.TyFn(
              Types.TyCon("Map", [Types.TyVar(0), Types.TyVar(1)]),
              Types.TyCon("Map", [Types.TyVar(0), Types.TyVar(1)]),
            ),
          ),
        ),
      ],
      [
        "delete",
        Types.TyFn(
          Types.TyVar(0),
          Types.TyFn(
            Types.TyCon("Map", [Types.TyVar(0), Types.TyVar(1)]),
            Types.TyCon("Map", [Types.TyVar(0), Types.TyVar(1)]),
          ),
        ),
      ],
      [
        "size",
        Types.TyFn(
          Types.TyCon("Map", [Types.TyVar(0), Types.TyVar(1)]),
          Types.TyCon("number", [] as Ty[]),
        ),
      ],
      [
        "keys",
        Types.TyFn(
          Types.TyCon("Map", [Types.TyVar(0), Types.TyVar(1)]),
          Types.TyCon("Array", [Types.TyVar(0)]),
        ),
      ],
      [
        "values",
        Types.TyFn(
          Types.TyCon("Map", [Types.TyVar(0), Types.TyVar(1)]),
          Types.TyCon("Array", [Types.TyVar(1)]),
        ),
      ],
      [
        "entries",
        Types.TyFn(
          Types.TyCon("Map", [Types.TyVar(0), Types.TyVar(1)]),
          Types.TyCon("Array", [Types.TyCon("tuple", [Types.TyVar(0), Types.TyVar(1)])]),
        ),
      ],
      [
        "get",
        Types.TyFn(
          Types.TyVar(0),
          Types.TyFn(
            Types.TyCon("Map", [Types.TyVar(0), Types.TyVar(1)]),
            Types.TyCon("Option", [Types.TyVar(1)]),
          ),
        ),
      ],
      [
        "fromEntries",
        Types.TyFn(
          Types.TyCon("Array", [Types.TyCon("tuple", [Types.TyVar(0), Types.TyVar(1)])]),
          Types.TyCon("Map", [Types.TyVar(0), Types.TyVar(1)]),
        ),
      ],
      ["empty", Types.TyCon("Map", [Types.TyVar(0), Types.TyVar(1)])],
    ]),
  ],
  [
    "Dict",
    new Map([
      ["empty", Types.TyCon("Dict", [Types.TyVar(0)])],
      [
        "has",
        Types.TyFn(
          Types.TyCon("string", [] as Ty[]),
          Types.TyFn(Types.TyCon("Dict", [Types.TyVar(0)]), Types.TyCon("bool", [] as Ty[])),
        ),
      ],
      [
        "get",
        Types.TyFn(
          Types.TyCon("string", [] as Ty[]),
          Types.TyFn(
            Types.TyCon("Dict", [Types.TyVar(0)]),
            Types.TyCon("Option", [Types.TyVar(0)]),
          ),
        ),
      ],
      [
        "getOr",
        Types.TyFn(
          Types.TyVar(0),
          Types.TyFn(
            Types.TyCon("string", [] as Ty[]),
            Types.TyFn(Types.TyCon("Dict", [Types.TyVar(0)]), Types.TyVar(0)),
          ),
        ),
      ],
      [
        "set",
        Types.TyFn(
          Types.TyCon("string", [] as Ty[]),
          Types.TyFn(
            Types.TyVar(0),
            Types.TyFn(
              Types.TyCon("Dict", [Types.TyVar(0)]),
              Types.TyCon("Dict", [Types.TyVar(0)]),
            ),
          ),
        ),
      ],
      [
        "remove",
        Types.TyFn(
          Types.TyCon("string", [] as Ty[]),
          Types.TyFn(Types.TyCon("Dict", [Types.TyVar(0)]), Types.TyCon("Dict", [Types.TyVar(0)])),
        ),
      ],
      [
        "size",
        Types.TyFn(Types.TyCon("Dict", [Types.TyVar(0)]), Types.TyCon("number", [] as Ty[])),
      ],
      [
        "keys",
        Types.TyFn(
          Types.TyCon("Dict", [Types.TyVar(0)]),
          Types.TyCon("Array", [Types.TyCon("string", [] as Ty[])]),
        ),
      ],
      [
        "values",
        Types.TyFn(Types.TyCon("Dict", [Types.TyVar(0)]), Types.TyCon("Array", [Types.TyVar(0)])),
      ],
      [
        "entries",
        Types.TyFn(
          Types.TyCon("Dict", [Types.TyVar(0)]),
          Types.TyCon("Array", [
            Types.TyCon("tuple", [Types.TyCon("string", [] as Ty[]), Types.TyVar(0)]),
          ]),
        ),
      ],
      [
        "fromEntries",
        Types.TyFn(
          Types.TyCon("Array", [
            Types.TyCon("tuple", [Types.TyCon("string", [] as Ty[]), Types.TyVar(0)]),
          ]),
          Types.TyCon("Dict", [Types.TyVar(0)]),
        ),
      ],
      [
        "map",
        Types.TyFn(
          Types.TyFn(Types.TyVar(0), Types.TyVar(1)),
          Types.TyFn(Types.TyCon("Dict", [Types.TyVar(0)]), Types.TyCon("Dict", [Types.TyVar(1)])),
        ),
      ],
    ]),
  ],
  [
    "Option",
    new Map([
      [
        "map",
        Types.TyFn(
          Types.TyFn(Types.TyVar(0), Types.TyVar(1)),
          Types.TyFn(
            Types.TyCon("Option", [Types.TyVar(0)]),
            Types.TyCon("Option", [Types.TyVar(1)]),
          ),
        ),
      ],
      [
        "flatMap",
        Types.TyFn(
          Types.TyFn(Types.TyVar(0), Types.TyCon("Option", [Types.TyVar(1)])),
          Types.TyFn(
            Types.TyCon("Option", [Types.TyVar(0)]),
            Types.TyCon("Option", [Types.TyVar(1)]),
          ),
        ),
      ],
      [
        "mapOr",
        Types.TyFn(
          Types.TyVar(1),
          Types.TyFn(
            Types.TyFn(Types.TyVar(0), Types.TyVar(1)),
            Types.TyFn(Types.TyCon("Option", [Types.TyVar(0)]), Types.TyVar(1)),
          ),
        ),
      ],
      [
        "exists",
        Types.TyFn(
          Types.TyFn(Types.TyVar(0), Types.TyCon("bool", [] as Ty[])),
          Types.TyFn(Types.TyCon("Option", [Types.TyVar(0)]), Types.TyCon("bool", [] as Ty[])),
        ),
      ],
      [
        "contains",
        Types.TyFn(
          Types.TyVar(0),
          Types.TyFn(Types.TyCon("Option", [Types.TyVar(0)]), Types.TyCon("bool", [] as Ty[])),
        ),
      ],
      [
        "unwrapOr",
        Types.TyFn(
          Types.TyVar(0),
          Types.TyFn(Types.TyCon("Option", [Types.TyVar(0)]), Types.TyVar(0)),
        ),
      ],
      [
        "orElse",
        Types.TyFn(
          Types.TyCon("Option", [Types.TyVar(0)]),
          Types.TyFn(
            Types.TyCon("Option", [Types.TyVar(0)]),
            Types.TyCon("Option", [Types.TyVar(0)]),
          ),
        ),
      ],
      [
        "isSome",
        Types.TyFn(Types.TyCon("Option", [Types.TyVar(0)]), Types.TyCon("bool", [] as Ty[])),
      ],
      [
        "isNone",
        Types.TyFn(Types.TyCon("Option", [Types.TyVar(0)]), Types.TyCon("bool", [] as Ty[])),
      ],
    ]),
  ],
  [
    "Result",
    new Map([
      [
        "map",
        Types.TyFn(
          Types.TyFn(Types.TyVar(0), Types.TyVar(1)),
          Types.TyFn(
            Types.TyCon("Result", [Types.TyVar(0), Types.TyVar(2)]),
            Types.TyCon("Result", [Types.TyVar(1), Types.TyVar(2)]),
          ),
        ),
      ],
      [
        "mapErr",
        Types.TyFn(
          Types.TyFn(Types.TyVar(2), Types.TyVar(1)),
          Types.TyFn(
            Types.TyCon("Result", [Types.TyVar(0), Types.TyVar(2)]),
            Types.TyCon("Result", [Types.TyVar(0), Types.TyVar(1)]),
          ),
        ),
      ],
      [
        "flatMap",
        Types.TyFn(
          Types.TyFn(Types.TyVar(0), Types.TyCon("Result", [Types.TyVar(1), Types.TyVar(2)])),
          Types.TyFn(
            Types.TyCon("Result", [Types.TyVar(0), Types.TyVar(2)]),
            Types.TyCon("Result", [Types.TyVar(1), Types.TyVar(2)]),
          ),
        ),
      ],
      [
        "unwrapOr",
        Types.TyFn(
          Types.TyVar(0),
          Types.TyFn(Types.TyCon("Result", [Types.TyVar(0), Types.TyVar(2)]), Types.TyVar(0)),
        ),
      ],
      [
        "isOk",
        Types.TyFn(
          Types.TyCon("Result", [Types.TyVar(0), Types.TyVar(2)]),
          Types.TyCon("bool", [] as Ty[]),
        ),
      ],
      [
        "isErr",
        Types.TyFn(
          Types.TyCon("Result", [Types.TyVar(0), Types.TyVar(2)]),
          Types.TyCon("bool", [] as Ty[]),
        ),
      ],
    ]),
  ],
  [
    "Task",
    new Map([
      ["of", Types.TyFn(Types.TyVar(0), Types.TyCon("Task", [Types.TyVar(0), Types.TyVar(2)]))],
      ["fail", Types.TyFn(Types.TyVar(2), Types.TyCon("Task", [Types.TyVar(0), Types.TyVar(2)]))],
      [
        "map",
        Types.TyFn(
          Types.TyFn(Types.TyVar(0), Types.TyVar(1)),
          Types.TyFn(
            Types.TyCon("Task", [Types.TyVar(0), Types.TyVar(2)]),
            Types.TyCon("Task", [Types.TyVar(1), Types.TyVar(2)]),
          ),
        ),
      ],
      [
        "mapErr",
        Types.TyFn(
          Types.TyFn(Types.TyVar(2), Types.TyVar(1)),
          Types.TyFn(
            Types.TyCon("Task", [Types.TyVar(0), Types.TyVar(2)]),
            Types.TyCon("Task", [Types.TyVar(0), Types.TyVar(1)]),
          ),
        ),
      ],
      [
        "andThen",
        Types.TyFn(
          Types.TyFn(Types.TyVar(0), Types.TyCon("Task", [Types.TyVar(1), Types.TyVar(2)])),
          Types.TyFn(
            Types.TyCon("Task", [Types.TyVar(0), Types.TyVar(2)]),
            Types.TyCon("Task", [Types.TyVar(1), Types.TyVar(2)]),
          ),
        ),
      ],
      [
        "recover",
        Types.TyFn(
          Types.TyFn(Types.TyVar(2), Types.TyCon("Task", [Types.TyVar(0), Types.TyVar(1)])),
          Types.TyFn(
            Types.TyCon("Task", [Types.TyVar(0), Types.TyVar(2)]),
            Types.TyCon("Task", [Types.TyVar(0), Types.TyVar(1)]),
          ),
        ),
      ],
      [
        "fromResult",
        Types.TyFn(
          Types.TyCon("Result", [Types.TyVar(0), Types.TyVar(2)]),
          Types.TyCon("Task", [Types.TyVar(0), Types.TyVar(2)]),
        ),
      ],
      [
        "match",
        Types.TyFn(
          Types.TyFn(Types.TyVar(0), Types.TyVar(1)),
          Types.TyFn(
            Types.TyFn(Types.TyVar(2), Types.TyVar(1)),
            Types.TyFn(
              Types.TyCon("Task", [Types.TyVar(0), Types.TyVar(2)]),
              Types.TyCon("Task", [Types.TyVar(1), Types.TyVar(3)]),
            ),
          ),
        ),
      ],
      [
        "fromPromise",
        Types.TyFn(
          Types.TyFn(Types.TyCon("unit", [] as Ty[]), Types.TyCon("Promise", [Types.TyVar(0)])),
          Types.TyCon("Task", [
            Types.TyVar(0),
            Types.TyRecord(
              Types.RowExtend(
                "name",
                Types.TyCon("string", [] as Ty[]),
                false,
                Types.RowExtend(
                  "message",
                  Types.TyCon("string", [] as Ty[]),
                  false,
                  Types.RowEmpty,
                ),
              ),
            ),
          ]),
        ),
      ],
      [
        "delay",
        Types.TyFn(
          Types.TyCon("number", [] as Ty[]),
          Types.TyFn(Types.TyVar(0), Types.TyCon("Task", [Types.TyVar(0), Types.TyVar(2)])),
        ),
      ],
      [
        "run",
        Types.TyFn(
          Types.TyCon("Task", [Types.TyVar(0), Types.TyVar(2)]),
          Types.TyCon("Promise", [Types.TyCon("Result", [Types.TyVar(0), Types.TyVar(2)])]),
        ),
      ],
      [
        "runWith",
        Types.TyFn(
          Types.TyCon("AbortSignal", [] as Ty[]),
          Types.TyFn(
            Types.TyCon("Task", [Types.TyVar(0), Types.TyVar(2)]),
            Types.TyCon("Promise", [Types.TyCon("Result", [Types.TyVar(0), Types.TyVar(2)])]),
          ),
        ),
      ],
      [
        "all",
        Types.TyFn(
          Types.TyCon("Array", [Types.TyCon("Task", [Types.TyVar(0), Types.TyVar(2)])]),
          Types.TyCon("Task", [Types.TyCon("Array", [Types.TyVar(0)]), Types.TyVar(2)]),
        ),
      ],
      [
        "race",
        Types.TyFn(
          Types.TyCon("Array", [Types.TyCon("Task", [Types.TyVar(0), Types.TyVar(2)])]),
          Types.TyCon("Task", [Types.TyVar(0), Types.TyVar(2)]),
        ),
      ],
      [
        "traverse",
        Types.TyFn(
          Types.TyFn(Types.TyVar(0), Types.TyCon("Task", [Types.TyVar(1), Types.TyVar(2)])),
          Types.TyFn(
            Types.TyCon("Array", [Types.TyVar(0)]),
            Types.TyCon("Task", [Types.TyCon("Array", [Types.TyVar(1)]), Types.TyVar(2)]),
          ),
        ),
      ],
    ]),
  ],
  [
    "Str",
    new Map([
      ["length", Types.TyFn(Types.TyCon("string", [] as Ty[]), Types.TyCon("number", [] as Ty[]))],
      [
        "concat",
        Types.TyFn(
          Types.TyCon("string", [] as Ty[]),
          Types.TyFn(Types.TyCon("string", [] as Ty[]), Types.TyCon("string", [] as Ty[])),
        ),
      ],
      ["toUpper", Types.TyFn(Types.TyCon("string", [] as Ty[]), Types.TyCon("string", [] as Ty[]))],
      ["toLower", Types.TyFn(Types.TyCon("string", [] as Ty[]), Types.TyCon("string", [] as Ty[]))],
      ["trim", Types.TyFn(Types.TyCon("string", [] as Ty[]), Types.TyCon("string", [] as Ty[]))],
      [
        "split",
        Types.TyFn(
          Types.TyCon("string", [] as Ty[]),
          Types.TyFn(
            Types.TyCon("string", [] as Ty[]),
            Types.TyCon("Array", [Types.TyCon("string", [] as Ty[])]),
          ),
        ),
      ],
      [
        "join",
        Types.TyFn(
          Types.TyCon("string", [] as Ty[]),
          Types.TyFn(
            Types.TyCon("Array", [Types.TyCon("string", [] as Ty[])]),
            Types.TyCon("string", [] as Ty[]),
          ),
        ),
      ],
      [
        "contains",
        Types.TyFn(
          Types.TyCon("string", [] as Ty[]),
          Types.TyFn(Types.TyCon("string", [] as Ty[]), Types.TyCon("bool", [] as Ty[])),
        ),
      ],
      [
        "startsWith",
        Types.TyFn(
          Types.TyCon("string", [] as Ty[]),
          Types.TyFn(Types.TyCon("string", [] as Ty[]), Types.TyCon("bool", [] as Ty[])),
        ),
      ],
      [
        "endsWith",
        Types.TyFn(
          Types.TyCon("string", [] as Ty[]),
          Types.TyFn(Types.TyCon("string", [] as Ty[]), Types.TyCon("bool", [] as Ty[])),
        ),
      ],
      [
        "slice",
        Types.TyFn(
          Types.TyCon("number", [] as Ty[]),
          Types.TyFn(
            Types.TyCon("number", [] as Ty[]),
            Types.TyFn(Types.TyCon("string", [] as Ty[]), Types.TyCon("string", [] as Ty[])),
          ),
        ),
      ],
      [
        "replace",
        Types.TyFn(
          Types.TyCon("string", [] as Ty[]),
          Types.TyFn(
            Types.TyCon("string", [] as Ty[]),
            Types.TyFn(Types.TyCon("string", [] as Ty[]), Types.TyCon("string", [] as Ty[])),
          ),
        ),
      ],
      [
        "get",
        Types.TyFn(
          Types.TyCon("number", [] as Ty[]),
          Types.TyFn(
            Types.TyCon("string", [] as Ty[]),
            Types.TyCon("Option", [Types.TyCon("string", [] as Ty[])]),
          ),
        ),
      ],
      [
        "codeAt",
        Types.TyFn(
          Types.TyCon("number", [] as Ty[]),
          Types.TyFn(
            Types.TyCon("string", [] as Ty[]),
            Types.TyCon("Option", [Types.TyCon("number", [] as Ty[])]),
          ),
        ),
      ],
      [
        "fromCode",
        Types.TyFn(Types.TyCon("number", [] as Ty[]), Types.TyCon("string", [] as Ty[])),
      ],
      [
        "chars",
        Types.TyFn(
          Types.TyCon("string", [] as Ty[]),
          Types.TyCon("Array", [Types.TyCon("string", [] as Ty[])]),
        ),
      ],
      [
        "toNumber",
        Types.TyFn(
          Types.TyCon("string", [] as Ty[]),
          Types.TyCon("Option", [Types.TyCon("number", [] as Ty[])]),
        ),
      ],
    ]),
  ],
  [
    "Regex",
    new Map([
      [
        "make",
        Types.TyFn(
          Types.TyCon("string", [] as Ty[]),
          Types.TyFn(Types.TyCon("string", [] as Ty[]), Types.TyCon("Regex", [] as Ty[])),
        ),
      ],
      [
        "parse",
        Types.TyFn(
          Types.TyCon("string", [] as Ty[]),
          Types.TyFn(
            Types.TyCon("string", [] as Ty[]),
            Types.TyCon("Result", [
              Types.TyCon("Regex", [] as Ty[]),
              Types.TyRecord(
                Types.RowExtend(
                  "name",
                  Types.TyCon("string", [] as Ty[]),
                  false,
                  Types.RowExtend(
                    "message",
                    Types.TyCon("string", [] as Ty[]),
                    false,
                    Types.RowEmpty,
                  ),
                ),
              ),
            ]),
          ),
        ),
      ],
      [
        "test",
        Types.TyFn(
          Types.TyCon("Regex", [] as Ty[]),
          Types.TyFn(Types.TyCon("string", [] as Ty[]), Types.TyCon("bool", [] as Ty[])),
        ),
      ],
      [
        "find",
        Types.TyFn(
          Types.TyCon("Regex", [] as Ty[]),
          Types.TyFn(
            Types.TyCon("string", [] as Ty[]),
            Types.TyCon("Option", [
              Types.TyRecord(
                Types.RowExtend(
                  "text",
                  Types.TyCon("string", [] as Ty[]),
                  false,
                  Types.RowExtend(
                    "index",
                    Types.TyCon("number", [] as Ty[]),
                    false,
                    Types.RowExtend(
                      "groups",
                      Types.TyCon("Array", [
                        Types.TyCon("Option", [Types.TyCon("string", [] as Ty[])]),
                      ]),
                      false,
                      Types.RowEmpty,
                    ),
                  ),
                ),
              ),
            ]),
          ),
        ),
      ],
      [
        "findAll",
        Types.TyFn(
          Types.TyCon("Regex", [] as Ty[]),
          Types.TyFn(
            Types.TyCon("string", [] as Ty[]),
            Types.TyCon("Array", [
              Types.TyRecord(
                Types.RowExtend(
                  "text",
                  Types.TyCon("string", [] as Ty[]),
                  false,
                  Types.RowExtend(
                    "index",
                    Types.TyCon("number", [] as Ty[]),
                    false,
                    Types.RowExtend(
                      "groups",
                      Types.TyCon("Array", [
                        Types.TyCon("Option", [Types.TyCon("string", [] as Ty[])]),
                      ]),
                      false,
                      Types.RowEmpty,
                    ),
                  ),
                ),
              ),
            ]),
          ),
        ),
      ],
      [
        "replace",
        Types.TyFn(
          Types.TyCon("Regex", [] as Ty[]),
          Types.TyFn(
            Types.TyCon("string", [] as Ty[]),
            Types.TyFn(Types.TyCon("string", [] as Ty[]), Types.TyCon("string", [] as Ty[])),
          ),
        ),
      ],
      [
        "replaceWith",
        Types.TyFn(
          Types.TyCon("Regex", [] as Ty[]),
          Types.TyFn(
            Types.TyFn(
              Types.TyRecord(
                Types.RowExtend(
                  "text",
                  Types.TyCon("string", [] as Ty[]),
                  false,
                  Types.RowExtend(
                    "index",
                    Types.TyCon("number", [] as Ty[]),
                    false,
                    Types.RowExtend(
                      "groups",
                      Types.TyCon("Array", [
                        Types.TyCon("Option", [Types.TyCon("string", [] as Ty[])]),
                      ]),
                      false,
                      Types.RowEmpty,
                    ),
                  ),
                ),
              ),
              Types.TyCon("string", [] as Ty[]),
            ),
            Types.TyFn(Types.TyCon("string", [] as Ty[]), Types.TyCon("string", [] as Ty[])),
          ),
        ),
      ],
    ]),
  ],
]);
/**
 * namespace -> member -> emitted JS name, for codegen.
 */
export const namespaceRuntime = new Map([
  [
    "Array",
    new Map([
      ["map", "map"],
      ["filter", "filter"],
      ["reduce", "reduce"],
      ["length", "length"],
      ["head", "_Array_head"],
      ["get", "_Array_get"],
      ["forEach", "_Array_forEach"],
      ["mapIndexed", "_Array_mapIndexed"],
      ["find", "_Array_find"],
      ["findIndex", "_Array_findIndex"],
      ["some", "_Array_some"],
      ["every", "_Array_every"],
      ["reverse", "_Array_reverse"],
      ["range", "_Array_range"],
      ["concat", "_Array_concat"],
      ["append", "_Array_append"],
      ["prepend", "_Array_prepend"],
      ["flatMap", "_Array_flatMap"],
      ["take", "_Array_take"],
      ["drop", "_Array_drop"],
      ["tail", "_Array_tail"],
      ["contains", "_Array_contains"],
      ["sort", "_Array_sort"],
      ["sortBy", "_Array_sortBy"],
      ["dedupe", "_Array_dedupe"],
      ["dedupeBy", "_Array_dedupeBy"],
      ["max", "_Array_max"],
      ["min", "_Array_min"],
      ["maxBy", "_Array_maxBy"],
      ["minBy", "_Array_minBy"],
    ]),
  ],
  [
    "List",
    new Map([
      ["map", "_List_map"],
      ["filter", "_List_filter"],
      ["concat", "_List_concat"],
      ["flatMap", "_List_flatMap"],
      ["head", "_List_head"],
    ]),
  ],
  [
    "Set",
    new Map([
      ["has", "_Set_has"],
      ["add", "_Set_add"],
      ["delete", "_Set_delete"],
      ["size", "_Set_size"],
      ["toArray", "_Set_toArray"],
      ["fromArray", "_Set_fromArray"],
      ["union", "_Set_union"],
      ["intersect", "_Set_intersect"],
      ["diff", "_Set_diff"],
    ]),
  ],
  [
    "Map",
    new Map([
      ["has", "_Map_has"],
      ["getOr", "_Map_getOr"],
      ["set", "_Map_set"],
      ["delete", "_Map_delete"],
      ["size", "_Map_size"],
      ["keys", "_Map_keys"],
      ["values", "_Map_values"],
      ["entries", "_Map_entries"],
      ["get", "_Map_get"],
      ["fromEntries", "_Map_fromEntries"],
    ]),
  ],
  [
    "Dict",
    new Map([
      ["empty", "_Dict_empty"],
      ["has", "_Dict_has"],
      ["get", "_Dict_get"],
      ["getOr", "_Dict_getOr"],
      ["set", "_Dict_set"],
      ["remove", "_Dict_remove"],
      ["size", "_Dict_size"],
      ["keys", "_Dict_keys"],
      ["values", "_Dict_values"],
      ["entries", "_Dict_entries"],
      ["fromEntries", "_Dict_fromEntries"],
      ["map", "_Dict_map"],
    ]),
  ],
  [
    "Option",
    new Map([
      ["map", "_Option_map"],
      ["flatMap", "_Option_flatMap"],
      ["mapOr", "_Option_mapOr"],
      ["exists", "_Option_exists"],
      ["contains", "_Option_contains"],
      ["unwrapOr", "_Option_unwrapOr"],
      ["orElse", "_Option_orElse"],
      ["isSome", "_Option_isSome"],
      ["isNone", "_Option_isNone"],
    ]),
  ],
  [
    "Result",
    new Map([
      ["map", "_Result_map"],
      ["mapErr", "_Result_mapErr"],
      ["flatMap", "_Result_flatMap"],
      ["unwrapOr", "_Result_unwrapOr"],
      ["isOk", "_Result_isOk"],
      ["isErr", "_Result_isErr"],
    ]),
  ],
  [
    "Task",
    new Map([
      ["of", "_Task_of"],
      ["fail", "_Task_fail"],
      ["map", "_Task_map"],
      ["mapErr", "_Task_mapErr"],
      ["andThen", "_Task_andThen"],
      ["recover", "_Task_recover"],
      ["fromResult", "_Task_fromResult"],
      ["match", "_Task_match"],
      ["fromPromise", "_Task_fromPromise"],
      ["delay", "_Task_delay"],
      ["run", "_Task_run"],
      ["runWith", "_Task_runWith"],
      ["all", "_Task_all"],
      ["race", "_Task_race"],
      ["traverse", "_Task_traverse"],
    ]),
  ],
  [
    "Str",
    new Map([
      ["length", "_Str_length"],
      ["concat", "_Str_concat"],
      ["toUpper", "_Str_toUpper"],
      ["toLower", "_Str_toLower"],
      ["trim", "_Str_trim"],
      ["split", "_Str_split"],
      ["join", "_Str_join"],
      ["contains", "_Str_contains"],
      ["startsWith", "_Str_startsWith"],
      ["endsWith", "_Str_endsWith"],
      ["slice", "_Str_slice"],
      ["replace", "_Str_replace"],
      ["get", "_Str_get"],
      ["codeAt", "_Str_codeAt"],
      ["fromCode", "_Str_fromCode"],
      ["chars", "_Str_chars"],
      ["toNumber", "_Str_toNumber"],
    ]),
  ],
  [
    "Regex",
    new Map([
      ["make", "_Regex_make"],
      ["parse", "_Regex_parse"],
      ["test", "_Regex_test"],
      ["find", "_Regex_find"],
      ["findAll", "_Regex_findAll"],
      ["replace", "_Regex_replace"],
      ["replaceWith", "_Regex_replaceWith"],
    ]),
  ],
]);
/**
 * name -> emitted JS runtime definition, for codegen.
 */
export const preludeJsDefs = new Map([
  [
    "_Result_match",
    'const _Result_match = (result, onErr, onOk) => {\n  if (result._tag === "Err")\n    return onErr(result.error);\n  if (result._tag === "Ok")\n    return onOk(result.value);\n  throw new Error("non-exhaustive match");\n};',
  ],
  [
    "_Option_match",
    'const _Option_match = (option, onNone, onSome) => {\n  if (option._tag === "None")\n    return onNone();\n  if (option._tag === "Some")\n    return onSome(option.value);\n  throw new Error("non-exhaustive match");\n};',
  ],
  ["_list", "const _list = (g) => ({ [Symbol.iterator]: g });"],
  [
    "_curry",
    'const _curry = (n, f) => {\n  const apply = (a) => {\n    switch (a.length) {\n      case 1:\n        return f(a[0]);\n      case 2:\n        return f(a[0], a[1]);\n      case 3:\n        return f(a[0], a[1], a[2]);\n      case 4:\n        return f(a[0], a[1], a[2], a[3]);\n      case 5:\n        return f(a[0], a[1], a[2], a[3], a[4]);\n      case 6:\n        return f(a[0], a[1], a[2], a[3], a[4], a[5]);\n      default:\n        return f(...a);\n    }\n  };\n  const c = (...a) => {\n    if (a.length === n)\n      return apply(a);\n    if (a.length === 0)\n      return c(undefined);\n    if (a.length < n)\n      return (...b) => c(...a, ...b.length === 0 ? [undefined] : b);\n    return a.slice(n).reduce((g, x) => typeof g === "function" ? g(x) : g, apply(a.slice(0, n)));\n  };\n  if (n === 1)\n    return (...a) => a.length <= 1 ? f(a[0]) : c(...a);\n  if (n === 2)\n    return (...a) => {\n      if (a.length === 2)\n        return f(a[0], a[1]);\n      if (a.length !== 1)\n        return c(...a);\n      const x = a[0];\n      return (...b) => b.length < 2 ? f(x, b[0]) : c(x, ...b);\n    };\n  if (n === 3)\n    return (...a) => {\n      if (a.length === 3)\n        return f(a[0], a[1], a[2]);\n      if (a.length === 2) {\n        const [x, y] = a;\n        return (...b) => b.length < 2 ? f(x, y, b[0]) : c(x, y, ...b);\n      }\n      if (a.length !== 1)\n        return c(...a);\n      const x = a[0];\n      return _curry(2, (y, z) => f(x, y, z));\n    };\n  return c;\n};',
  ],
  ["_hosts", "const _hosts = new WeakMap;"],
  [
    "_host",
    'const _host = (n, f) => {\n  if (typeof f !== "function")\n    return f;\n  const key = `_host${n}`;\n  if (f[key])\n    return f[key];\n  if (f.length === n)\n    return f;\n  const made = _hosts.get(f)?.[key];\n  if (made)\n    return made;\n  if (n === 1 && Reflect.ownKeys(f).some((k) => !/^(name|length|_host\\d+)$/.test(String(k))))\n    return f;\n  const g = n === 2 ? (x, y) => f(x, y) : (...a) => {\n    while (a.length < n)\n      a.push(undefined);\n    return f(...a.slice(0, n));\n  };\n  if (n === 1)\n    Object.setPrototypeOf(g, f);\n  if (Object.isExtensible(f))\n    Object.defineProperty(f, key, { value: g });\n  else\n    _hosts.set(f, { ..._hosts.get(f), [key]: g });\n  return g;\n};',
  ],
  ["_tuple", "const _tuple = (...xs) => xs;"],
  ["_recur", 'const _recur = (...args) => ({\n  _tag: "recur",\n  args\n});'],
  ["_done", 'const _done = (value) => ({ _tag: "done", value });'],
  ["Some", 'const Some = (value) => ({ _tag: "Some", value });'],
  ["None", 'const None = { _tag: "None" };'],
  ["_opt", 'const _opt = (v) => v != null ? { _tag: "Some", value: v } : { _tag: "None" };'],
  [
    "_hostError",
    'const _hostError = (e) => {\n  try {\n    const message = e?.message;\n    return typeof message === "string" ? { name: String(e.name ?? "Error"), message } : { name: "Error", message: String(e) };\n  } catch {\n    return { name: "Error", message: "the host threw a value that has no text" };\n  }\n};',
  ],
  [
    "_try",
    "const _try = (f) => {\n  try {\n    return Ok(f());\n  } catch (e) {\n    return Err(_hostError(e));\n  }\n};",
  ],
  ["Ok", 'const Ok = (value) => ({ _tag: "Ok", value });'],
  ["Err", 'const Err = (error) => ({ _tag: "Err", error });'],
  ["add$", "const add$ = (a, b) => a + b;"],
  ["add", "const add = _curry(2, add$);"],
  ["sub$", "const sub$ = (a, b) => a - b;"],
  ["sub", "const sub = _curry(2, sub$);"],
  ["mul$", "const mul$ = (a, b) => a * b;"],
  ["mul", "const mul = _curry(2, mul$);"],
  ["div$", "const div$ = (a, b) => a / b;"],
  ["div", "const div = _curry(2, div$);"],
  ["square", "const square = (x) => x * x;"],
  ["sqrt", "const sqrt = (x) => Math.sqrt(x);"],
  ["hypot$", "const hypot$ = (a, b) => Math.hypot(a, b);"],
  ["hypot", "const hypot = _curry(2, hypot$);"],
  ["sin", "const sin = (x) => Math.sin(x);"],
  ["cos", "const cos = (x) => Math.cos(x);"],
  ["atan$", "const atan$ = (y, x) => Math.atan2(y, x);"],
  ["atan", "const atan = _curry(2, atan$);"],
  ["exp", "const exp = (x) => Math.exp(x);"],
  ["pi", "const pi = Math.PI;"],
  [
    "concat$",
    'const concat$ = (a, b) => typeof a === "string" ? a + b : Array.isArray(a) ? a.concat(b) : _List_concat(a, b);',
  ],
  ["concat", "const concat = _curry(2, concat$);"],
  [
    "eq$",
    'const eq$ = (x, y) => {\n  if (x === y)\n    return true;\n  if (typeof x !== "object" || x === null || typeof y !== "object" || y === null)\n    return false;\n  const ax = Array.isArray(x);\n  if (ax !== Array.isArray(y))\n    return false;\n  if (ax) {\n    if (x.length !== y.length)\n      return false;\n    for (let i = 0;i < x.length; i++)\n      if (!eq(x[i], y[i]))\n        return false;\n    return true;\n  }\n  if (x instanceof Map || y instanceof Map) {\n    if (!(x instanceof Map) || !(y instanceof Map))\n      return false;\n    if (x.size !== y.size)\n      return false;\n    for (const [k, v] of x) {\n      const key = _keyOf(y, k);\n      if (!y.has(key) || !eq(v, y.get(key)))\n        return false;\n    }\n    return true;\n  }\n  if (x instanceof Set || y instanceof Set) {\n    if (!(x instanceof Set) || !(y instanceof Set))\n      return false;\n    if (x.size !== y.size)\n      return false;\n    for (const v of x)\n      if (!y.has(_keyOf(y, v)))\n        return false;\n    return true;\n  }\n  if (typeof x[Symbol.iterator] === "function" || typeof y[Symbol.iterator] === "function")\n    throw new TypeError("eq on List: force it first with toArray");\n  const own = Object.prototype.hasOwnProperty;\n  let nx = 0, ny = 0;\n  for (const k in x)\n    if (own.call(x, k)) {\n      nx++;\n      if (!Object.prototype.propertyIsEnumerable.call(y, k) || !eq(x[k], y[k]))\n        return false;\n    }\n  for (const k in y)\n    if (own.call(y, k))\n      ny++;\n  return nx === ny;\n};',
  ],
  ["eq", "const eq = _curry(2, eq$);"],
  [
    "_compareFieldNames",
    "const _compareFieldNames = (a, b) => {\n  const ax = /^_(0|[1-9]\\d*)$/.test(a), bx = /^_(0|[1-9]\\d*)$/.test(b);\n  if (ax !== bx)\n    return ax ? -1 : 1;\n  if (ax && a.length !== b.length)\n    return a.length < b.length ? -1 : 1;\n  return a < b ? -1 : a > b ? 1 : 0;\n};",
  ],
  [
    "_compareSortedKeys",
    "const _compareSortedKeys = (keys, tagged) => {\n  for (let i = 1;i < keys.length; i++) {\n    const order = tagged ? _compareFieldNames(keys[i - 1], keys[i]) : keys[i - 1] < keys[i] ? -1 : 1;\n    if (order > 0) {\n      if (keys.length > 16)\n        return keys.slice().sort(tagged ? _compareFieldNames : undefined);\n      const sorted = keys.slice();\n      for (let at = i;at < sorted.length; at++) {\n        const key = sorted[at];\n        let before = at - 1;\n        while (before >= 0 && (tagged ? _compareFieldNames(sorted[before], key) > 0 : sorted[before] > key)) {\n          sorted[before + 1] = sorted[before];\n          before -= 1;\n        }\n        sorted[before + 1] = key;\n      }\n      return sorted;\n    }\n  }\n  return keys;\n};",
  ],
  [
    "_compareFirstKey",
    "const _compareFirstKey = (keys, tagged) => {\n  let first = keys[0];\n  for (let i = 1;i < keys.length; i++) {\n    const key = keys[i];\n    if (tagged ? _compareFieldNames(key, first) < 0 : key < first)\n      first = key;\n  }\n  return first;\n};",
  ],
  [
    "_compareKeyUnion",
    "const _compareKeyUnion = (x, y, fieldsX, fieldsY, tagged) => {\n  const kx = _compareSortedKeys(fieldsX, tagged), ky = _compareSortedKeys(fieldsY, tagged);\n  let i = 0, j = 0;\n  while (i < kx.length || j < ky.length) {\n    const order = i === kx.length ? 1 : j === ky.length ? -1 : tagged ? _compareFieldNames(kx[i], ky[j]) : kx[i] < ky[j] ? -1 : kx[i] > ky[j] ? 1 : 0;\n    if (order < 0)\n      return 1;\n    if (order > 0)\n      return -1;\n    const value = _compare(x[kx[i]], y[ky[j]]);\n    if (value !== 0)\n      return value;\n    i++;\n    j++;\n  }\n  return 0;\n};",
  ],
  [
    "_compareRecords",
    'const _compareRecords = (x, y) => {\n  const keysX = Object.keys(x), keysY = Object.keys(y);\n  const tx = Object.getPrototypeOf(x) !== null && keysX.includes("_tag") ? x._tag : undefined, ty = Object.getPrototypeOf(y) !== null && keysY.includes("_tag") ? y._tag : undefined;\n  const tagged = typeof tx === "string", otherTagged = typeof ty === "string";\n  if (tagged !== otherTagged)\n    return tagged ? -1 : 1;\n  if (tagged) {\n    const tag = _compare(tx, ty);\n    if (tag !== 0)\n      return tag;\n  }\n  const fieldsX = tagged ? keysX.filter((k) => k !== "_tag") : keysX, fieldsY = tagged ? keysY.filter((k) => k !== "_tag") : keysY;\n  if (fieldsX.length === 0 || fieldsY.length === 0)\n    return _compare(fieldsX.length, fieldsY.length);\n  let sameKeys = fieldsX.length === fieldsY.length;\n  for (let i = 0;sameKeys && i < fieldsX.length; i++) {\n    if (fieldsX[i] !== fieldsY[i])\n      sameKeys = false;\n  }\n  if (!sameKeys)\n    return _compareKeyUnion(x, y, fieldsX, fieldsY, tagged);\n  const firstX = _compareFirstKey(fieldsX, tagged), firstY = sameKeys ? firstX : _compareFirstKey(fieldsY, tagged);\n  if (firstX !== firstY)\n    return tagged ? _compareFieldNames(firstX, firstY) : _compare(firstX, firstY);\n  const firstLeft = x[firstX], firstRight = y[firstY];\n  if (firstLeft !== firstRight) {\n    const firstValue = _compare(firstLeft, firstRight);\n    if (firstValue !== 0)\n      return firstValue;\n  }\n  const kx = _compareSortedKeys(fieldsX, tagged), ky = sameKeys ? kx : _compareSortedKeys(fieldsY, tagged);\n  const n = Math.min(kx.length, ky.length);\n  for (let i = 1;i < n; i++) {\n    if (kx[i] !== ky[i])\n      return tagged ? _compareFieldNames(kx[i], ky[i]) : _compare(kx[i], ky[i]);\n    const left = x[kx[i]], right = y[ky[i]];\n    if (left !== right) {\n      const value = _compare(left, right);\n      if (value !== 0)\n        return value;\n    }\n  }\n  return _compare(kx.length, ky.length);\n};',
  ],
  [
    "_compareListError",
    'const _compareListError = "compare on List: force it first with toArray";',
  ],
  [
    "_isLazyList",
    'const _isLazyList = (v) => typeof v === "object" && !Array.isArray(v) && !(v instanceof Map) && !(v instanceof Set) && typeof v[Symbol.iterator] === "function";',
  ],
  [
    "_compareKinds",
    "const _compareKinds = (x, y) => {\n  if (_isLazyList(x) || _isLazyList(y))\n    throw new TypeError(_compareListError);\n  return typeof x < typeof y ? -1 : 1;\n};",
  ],
  [
    "_compare",
    'const _compare = (x, y) => {\n  if (x === y)\n    return 0;\n  if (x === undefined || y === undefined)\n    return x === undefined ? -1 : 1;\n  if (x === null || y === null)\n    return x === null ? -1 : 1;\n  const t = typeof x, u = typeof y;\n  if (t !== u)\n    return _compareKinds(x, y);\n  if (t === "number" || t === "string" || t === "boolean")\n    return x < y ? -1 : x > y ? 1 : 0;\n  if (Array.isArray(x) && Array.isArray(y)) {\n    const n = Math.min(x.length, y.length);\n    for (let i = 0;i < n; i++) {\n      const c = _compare(x[i], y[i]);\n      if (c !== 0)\n        return c;\n    }\n    return _compare(x.length, y.length);\n  }\n  if (x instanceof Map && y instanceof Map) {\n    const kx = [...x.keys()].sort(_compare), ky = [...y.keys()].sort(_compare);\n    const n = Math.min(kx.length, ky.length);\n    for (let i = 0;i < n; i++) {\n      const kc = _compare(kx[i], ky[i]);\n      if (kc !== 0)\n        return kc;\n      const vc = _compare(x.get(kx[i]), y.get(ky[i]));\n      if (vc !== 0)\n        return vc;\n    }\n    return _compare(kx.length, ky.length);\n  }\n  if (x instanceof Set && y instanceof Set) {\n    const ex = [...x].sort(_compare), ey = [...y].sort(_compare);\n    const n = Math.min(ex.length, ey.length);\n    for (let i = 0;i < n; i++) {\n      const c = _compare(ex[i], ey[i]);\n      if (c !== 0)\n        return c;\n    }\n    return _compare(ex.length, ey.length);\n  }\n  if (typeof x === "object" && x !== null && (!Array.isArray(x) && typeof x[Symbol.iterator] === "function" || typeof y === "object" && !Array.isArray(y) && typeof y[Symbol.iterator] === "function"))\n    throw new TypeError(_compareListError);\n  if (typeof x !== "object" || typeof y !== "object")\n    return 0;\n  return _compareRecords(x, y);\n};',
  ],
  ["compare$", "const compare$ = _compare;"],
  ["compare", "const compare = _curry(2, compare$);"],
  [
    "show",
    'const show = (x) => {\n  const t = typeof x;\n  if (t === "string")\n    return JSON.stringify(x);\n  if (t !== "object" || x === null)\n    return String(x);\n  if (Array.isArray(x))\n    return `[${x.map(show).join(", ")}]`;\n  if (x instanceof Map)\n    return `#{${[...x.entries()].map((e) => `${show(e[0])}: ${show(e[1])}`).join(", ")}}`;\n  if (x instanceof Set)\n    return `#{${[...x].map(show).join(", ")}}`;\n  if (typeof x[Symbol.iterator] === "function")\n    return "<List>";\n  const dict = Object.getPrototypeOf(x) === null;\n  if (!dict && typeof x._tag === "string") {\n    const ks = Object.keys(x).filter((k) => k !== "_tag");\n    return ks.length === 0 ? x._tag : `${x._tag}(${ks.map((k) => show(x[k])).join(", ")})`;\n  }\n  const ks = Object.keys(x);\n  return ks.length === 0 ? dict ? "{}" : String(x) : `{ ${ks.map((k) => `${k}: ${show(x[k])}`).join(", ")} }`;\n};',
  ],
  ["ignore", "const ignore = (_x) => {\n  return;\n};"],
  ["lt$", "const lt$ = (a, b) => a < b;"],
  ["lt", "const lt = _curry(2, lt$);"],
  ["gt$", "const gt$ = (a, b) => a > b;"],
  ["gt", "const gt = _curry(2, gt$);"],
  ["gte$", "const gte$ = (a, b) => a >= b;"],
  ["gte", "const gte = _curry(2, gte$);"],
  ["lte$", "const lte$ = (a, b) => a <= b;"],
  ["lte", "const lte = _curry(2, lte$);"],
  ["not", "const not = (b) => !b;"],
  ["and$", "const and$ = (a, b) => a && b;"],
  ["and", "const and = _curry(2, and$);"],
  ["or$", "const or$ = (a, b) => a || b;"],
  ["or", "const or = _curry(2, or$);"],
  ["min$", "const min$ = (a, b) => Math.min(a, b);"],
  ["min", "const min = _curry(2, min$);"],
  ["max$", "const max$ = (a, b) => Math.max(a, b);"],
  ["max", "const max = _curry(2, max$);"],
  ["pow$", "const pow$ = (a, b) => a ** b;"],
  ["pow", "const pow = _curry(2, pow$);"],
  ["mod$", "const mod$ = (a, b) => (a % b + b) % b;"],
  ["mod", "const mod = _curry(2, mod$);"],
  ["abs", "const abs = (x) => Math.abs(x);"],
  ["floor", "const floor = (x) => Math.floor(x);"],
  ["ceil", "const ceil = (x) => Math.ceil(x);"],
  ["round", "const round = (x) => Math.round(x);"],
  ["sign", "const sign = (x) => Math.sign(x);"],
  ["negate", "const negate = (x) => -x;"],
  ["length", "const length = (xs) => xs.length;"],
  ["map$", "const map$ = (f, xs) => xs.map((x) => f(x));"],
  ["map", "const map = _curry(2, map$);"],
  ["filter$", "const filter$ = (f, xs) => xs.filter((x) => f(x));"],
  ["filter", "const filter = _curry(2, filter$);"],
  ["reduce$", "const reduce$ = (f, init, xs) => xs.reduce((acc, x) => f(acc)(x), init);"],
  ["reduce", "const reduce = _curry(3, reduce$);"],
  ["identity", "const identity = (x) => x;"],
  ["always$", "const always$ = (x, _y) => x;"],
  ["always", "const always = _curry(2, always$);"],
  ["compose$", "const compose$ = (f, g, x) => f(g(x));"],
  ["compose", "const compose = _curry(3, compose$);"],
  ["capitalize", "const capitalize = (s) => s.charAt(0).toUpperCase() + s.slice(1);"],
  [
    "range$",
    "const range$ = (lo, hi) => _list(function* () {\n  for (let i = lo;i < hi; i++)\n    yield i;\n});",
  ],
  ["range", "const range = _curry(2, range$);"],
  [
    "iterate$",
    "const iterate$ = (f, x) => _list(function* () {\n  let v = x;\n  for (;; ) {\n    yield v;\n    v = f(v);\n  }\n});",
  ],
  ["iterate", "const iterate = _curry(2, iterate$);"],
  ["repeat", "const repeat = (x) => _list(function* () {\n  for (;; )\n    yield x;\n});"],
  [
    "take$",
    "const take$ = (n, xs) => _list(function* () {\n  let i = 0;\n  for (const x of xs) {\n    if (i >= n)\n      break;\n    yield x;\n    i++;\n  }\n});",
  ],
  ["take", "const take = _curry(2, take$);"],
  [
    "takeWhile$",
    "const takeWhile$ = (p, xs) => _list(function* () {\n  for (const x of xs) {\n    if (!p(x))\n      break;\n    yield x;\n  }\n});",
  ],
  ["takeWhile", "const takeWhile = _curry(2, takeWhile$);"],
  [
    "drop$",
    "const drop$ = (n, xs) => _list(function* () {\n  let i = 0;\n  for (const x of xs) {\n    if (i < n) {\n      i++;\n      continue;\n    }\n    yield x;\n  }\n});",
  ],
  ["drop", "const drop = _curry(2, drop$);"],
  ["fromArray", "const fromArray = (xs) => _list(function* () {\n  yield* xs;\n});"],
  ["toArray", "const toArray = (xs) => [...xs];"],
  [
    "_List_map$",
    "const _List_map$ = (f, xs) => _list(function* () {\n  for (const x of xs)\n    yield f(x);\n});",
  ],
  ["_List_map", "const _List_map = _curry(2, _List_map$);"],
  [
    "_List_filter$",
    "const _List_filter$ = (p, xs) => _list(function* () {\n  for (const x of xs)\n    if (p(x))\n      yield x;\n});",
  ],
  ["_List_filter", "const _List_filter = _curry(2, _List_filter$);"],
  [
    "_List_concat$",
    "const _List_concat$ = (xs, ys) => _list(function* () {\n  yield* xs;\n  yield* ys;\n});",
  ],
  ["_List_concat", "const _List_concat = _curry(2, _List_concat$);"],
  [
    "_List_flatMap$",
    "const _List_flatMap$ = (f, xs) => _list(function* () {\n  for (const x of xs)\n    yield* f(x);\n});",
  ],
  ["_List_flatMap", "const _List_flatMap = _curry(2, _List_flatMap$);"],
  ["_P_MIN", "const _P_MIN = 512;"],
  [
    "_pMix",
    "const _pMix = (x) => {\n  let h = x ^ x >>> 16;\n  h = Math.imul(h, 2246822507);\n  h ^= h >>> 13;\n  h = Math.imul(h, 3266489909);\n  return h ^ h >>> 16 | 0;\n};",
  ],
  [
    "_pHash",
    "const _pHash = (k) => {\n  const h = _eqHash(k, 3);\n  return h === undefined ? undefined : _pMix(h);\n};",
  ],
  [
    "_pSame",
    'const _pSame = (a, b) => a === b || Number.isNaN(a) && Number.isNaN(b) || a !== null && b !== null && typeof a === "object" && typeof b === "object" && eq(a, b);',
  ],
  [
    "_pBits",
    "const _pBits = (n) => {\n  const a = n - (n >>> 1 & 1431655765);\n  const b = (a & 858993459) + (a >>> 2 & 858993459);\n  return Math.imul(b + (b >>> 4) & 252645135, 16843009) >>> 24;\n};",
  ],
  ["_pEmpty", "const _pEmpty = { t: 1, bm: 0, a: [] };"],
  [
    "_pFindIn",
    "const _pFindIn = (root, h, k) => {\n  let n = root;\n  for (let sh = 0;; sh += 5) {\n    const bit = 1 << (h >>> sh & 31);\n    if (!(n.bm & bit))\n      return;\n    const c = n.a[_pBits(n.bm & bit - 1)];\n    if (c.t === 0)\n      return c.h === h && _pSame(c.k, k) ? c : undefined;\n    if (c.t === 2)\n      return c.h === h ? c.ls.find((l) => _pSame(l.k, k)) : undefined;\n    n = c;\n  }\n};",
  ],
  [
    "_pIns",
    "const _pIns = (n, l, sh) => {\n  const bit = 1 << (l.h >>> sh & 31);\n  const i = _pBits(n.bm & bit - 1);\n  const a = n.a.slice();\n  if (!(n.bm & bit)) {\n    a.splice(i, 0, l);\n    return { t: 1, bm: n.bm | bit, a };\n  }\n  const c = n.a[i];\n  a[i] = c.t === 1 ? _pIns(c, l, sh + 5) : c.h !== l.h ? _pIns(_pIns(_pEmpty, c, sh + 5), l, sh + 5) : c.t === 0 ? _pSame(c.k, l.k) ? l : { t: 2, h: l.h, ls: [c, l] } : { t: 2, h: l.h, ls: [...c.ls.filter((x) => !_pSame(x.k, l.k)), l] };\n  return { t: 1, bm: n.bm, a };\n};",
  ],
  [
    "_pDel",
    "const _pDel = (n, h, k, sh) => {\n  const bit = 1 << (h >>> sh & 31);\n  if (!(n.bm & bit))\n    return n;\n  const i = _pBits(n.bm & bit - 1);\n  const c = n.a[i];\n  const r = c.t === 1 ? _pDel(c, h, k, sh + 5) : c.t === 0 ? c.h === h && _pSame(c.k, k) ? undefined : c : c.h !== h ? c : ((ls) => ls.length === 1 ? ls[0] : { t: 2, h, ls })(c.ls.filter((x) => !_pSame(x.k, k)));\n  if (r === c)\n    return n;\n  const a = n.a.slice();\n  if (r === undefined || r.t === 1 && r.bm === 0) {\n    a.splice(i, 1);\n    return { t: 1, bm: n.bm & ~bit, a };\n  }\n  a[i] = r;\n  return { t: 1, bm: n.bm, a };\n};",
  ],
  [
    "_pLeaves",
    "const _pLeaves = (n, out) => {\n  for (const c of n.a)\n    if (c.t === 0)\n      out[c.s] = c;\n    else if (c.t === 1)\n      _pLeaves(c, out);\n    else\n      for (const l of c.ls)\n        out[l.s] = l;\n};",
  ],
  [
    "_pOrder",
    "const _pOrder = (p) => {\n  if (p.o)\n    return p.o;\n  const out = new Array(p.q);\n  _pLeaves(p.r, out);\n  for (const l of p.u)\n    out[l.s] = l;\n  const o = out.filter((l) => l !== undefined);\n  if (!Object.isFrozen(p))\n    p.o = o;\n  return o;\n};",
  ],
  [
    "_pFind",
    'const _pFind = (p, k, h = _pHash(k)) => {\n  if (h === undefined)\n    return _pOrder(p).find((l) => _pSame(l.k, k));\n  const l = _pFindIn(p.r, h, k);\n  return l !== undefined || p.u.length === 0 || k === null || typeof k !== "object" ? l : p.u.find((x) => _pSame(x.k, k));\n};',
  ],
  [
    "_pRead",
    'const _pRead = (p, k) => {\n  if (k !== null && typeof k === "object")\n    return _pFind(p, k);\n  if (p.m)\n    return p.m.get(k);\n  if (!Object.isFrozen(p) && ++p.g > p.n)\n    p.m = new Map(_pOrder(p).map((l) => [l.k, l]));\n  return _pFind(p, k);\n};',
  ],
  [
    "_pPut",
    "const _pPut = (p, k, v) => {\n  const h = _pHash(k);\n  const old = _pFind(p, k, h);\n  if (old !== undefined && Object.is(old.v, v))\n    return p;\n  const l = old ? { t: 0, h: old.h, k: old.k, v, s: old.s } : { t: 0, h, k: k === 0 ? 0 : k, v, s: p.q };\n  const make = p.constructor;\n  const n = old ? p.n : p.n + 1;\n  const q = old ? p.q : p.q + 1;\n  return l.h === undefined ? new make(p.r, n, q, old ? p.u.map((x) => x === old ? l : x) : [...p.u, l]) : new make(_pIns(p.r, l, 0), n, q, p.u);\n};",
  ],
  [
    "_pFrom",
    "const _pFrom = (make, es) => {\n  let r = _pEmpty;\n  const u = [];\n  let q = 0;\n  for (const [k, v] of es) {\n    const h = _pHash(k);\n    const old = h === undefined ? u.find((x) => _pSame(x.k, k)) : _pFindIn(r, h, k);\n    const l = { t: 0, h, k: old ? old.k : k === 0 ? 0 : k, v, s: old ? old.s : q++ };\n    if (h !== undefined)\n      r = _pIns(r, l, 0);\n    else if (old)\n      u[u.indexOf(old)] = l;\n    else\n      u.push(l);\n  }\n  return new make(r, q, q, u);\n};",
  ],
  [
    "_pDrop",
    "const _pDrop = (p, k, native) => {\n  const old = _pFind(p, k);\n  if (old === undefined)\n    return p;\n  const make = p.constructor;\n  const next = old.h === undefined ? new make(p.r, p.n - 1, p.q, p.u.filter((x) => x !== old)) : new make(_pDel(p.r, old.h, old.k, 0), p.n - 1, p.q, p.u);\n  if (next.n < _P_MIN / 2)\n    return native(_pOrder(next));\n  return next.q > 2 * next.n + 64 ? _pFrom(make, _pOrder(next).map((l) => [l.k, l.v])) : next;\n};",
  ],
  [
    "_PMap",
    'const _PMap = (() => {\n\n  class PMap extends Map {\n    r;\n    n;\n    q;\n    u;\n    o;\n    m;\n    g;\n    constructor(r, n, q, u) {\n      super();\n      this.r = r;\n      this.n = n;\n      this.q = q;\n      this.u = u;\n      this.o = undefined;\n      this.m = undefined;\n      this.g = 0;\n    }\n    has(k) {\n      return _pRead(this, k) !== undefined;\n    }\n    get(k) {\n      return _pRead(this, k)?.v;\n    }\n    set() {\n      throw new TypeError("a Mochi Map is persistent: use Map.set");\n    }\n    delete() {\n      throw new TypeError("a Mochi Map is persistent: use Map.delete");\n    }\n    clear() {\n      throw new TypeError("a Mochi Map is persistent");\n    }\n    forEach(f, self) {\n      for (const l of _pOrder(this))\n        f.call(self, l.v, l.k, this);\n    }\n    entries() {\n      return _pOrder(this).map((l) => [l.k, l.v]).values();\n    }\n    keys() {\n      return _pOrder(this).map((l) => l.k).values();\n    }\n    values() {\n      return _pOrder(this).map((l) => l.v).values();\n    }\n    [Symbol.iterator]() {\n      return this.entries();\n    }\n  }\n  Object.defineProperties(PMap.prototype, {\n    size: {\n      get() {\n        return this.n;\n      }\n    },\n    _pPersistent: { value: true }\n  });\n  return PMap;\n})();',
  ],
  [
    "_PSet",
    'const _PSet = (() => {\n\n  class PSet extends Set {\n    r;\n    n;\n    q;\n    u;\n    o;\n    m;\n    g;\n    constructor(r, n, q, u) {\n      super();\n      this.r = r;\n      this.n = n;\n      this.q = q;\n      this.u = u;\n      this.o = undefined;\n      this.m = undefined;\n      this.g = 0;\n    }\n    has(k) {\n      return _pRead(this, k) !== undefined;\n    }\n    add() {\n      throw new TypeError("a Mochi Set is persistent: use Set.add");\n    }\n    delete() {\n      throw new TypeError("a Mochi Set is persistent: use Set.delete");\n    }\n    clear() {\n      throw new TypeError("a Mochi Set is persistent");\n    }\n    forEach(f, self) {\n      for (const l of _pOrder(this))\n        f.call(self, l.k, l.k, this);\n    }\n    values() {\n      return _pOrder(this).map((l) => l.k).values();\n    }\n    keys() {\n      return this.values();\n    }\n    entries() {\n      return _pOrder(this).map((l) => [l.k, l.k]).values();\n    }\n    [Symbol.iterator]() {\n      return this.values();\n    }\n  }\n  Object.defineProperties(PSet.prototype, {\n    size: {\n      get() {\n        return this.n;\n      }\n    },\n    _pPersistent: { value: true }\n  });\n  return PSet;\n})();',
  ],
  ["_push", "const _push = (xs, x) => {\n  xs.push(x);\n  return xs;\n};"],
  [
    "_pushAll",
    "const _pushAll = (xs, ys) => {\n  for (const y of ys)\n    xs.push(y);\n  return xs;\n};",
  ],
  [
    "_built",
    'const _built = (c) => c.size < _P_MIN || "_pTrie" in c ? c : Object.defineProperty(c, "_pTrie", { value: null, writable: true });',
  ],
  [
    "_pTrieOf",
    "const _pTrieOf = (make, c) => _pFrom(make, c instanceof Map ? c : [...c].map((x) => [x, true]));",
  ],
  [
    "_pOf",
    "const _pOf = (make, c) => {\n  if (c._pTrie === undefined)\n    return c;\n  c._pTrie ??= _pTrieOf(make, c);\n  return c._pTrie;\n};",
  ],
  [
    "_keyOf",
    'const _keyOf = (c, k) => {\n  if (k === null || typeof k !== "object" || c._pPersistent || c.has(k))\n    return k;\n  if (c._pKeys !== undefined)\n    return c._pKeys.find(k) ?? k;\n  for (const x of c.keys())\n    if (eq(k, x))\n      return x;\n  return k;\n};',
  ],
  [
    "_keyIndex",
    'const _keyIndex = (c) => {\n  let at;\n  let scans = 0;\n  let n = 0;\n  const put = (k) => {\n    const h = _eqHash(k, 3);\n    const same = at.get(h);\n    if (same)\n      same.push(k);\n    else\n      at.set(h, [k]);\n  };\n  const make = () => {\n    at = new Map;\n    for (const x of c.keys())\n      if (x !== null && typeof x === "object")\n        put(x);\n    n = c.size;\n  };\n  const scan = (k) => {\n    for (const x of c.keys())\n      if (eq(k, x))\n        return x;\n    return;\n  };\n  return {\n    find(k) {\n      const h = _eqHash(k, 3);\n      if (at !== undefined && n !== c.size) {\n        at = undefined;\n        scans = 0;\n      }\n      if (h === undefined || at === undefined && ++scans < 8)\n        return scan(k);\n      if (at === undefined)\n        make();\n      const is = (x) => eq(k, x);\n      const found = at.get(h)?.find(is) ?? at.get(undefined)?.find(is);\n      if (found === undefined || c.has(found))\n        return found;\n      make();\n      return scan(k);\n    },\n    add(k) {\n      if (at !== undefined && k !== null && typeof k === "object")\n        put(k);\n      n++;\n    }\n  };\n};',
  ],
  [
    "_indexed",
    'const _indexed = (c) => Object.defineProperty(c, "_pKeys", { value: _keyIndex(c) });',
  ],
  [
    "_ownKey",
    'const _ownKey = (c, k) => {\n  if (c.has(k))\n    return k;\n  const object = k !== null && typeof k === "object";\n  if (object && c._pKeys === undefined && c.size >= 64)\n    _indexed(c);\n  const key = object ? _keyOf(c, k) : k;\n  if (c._pKeys !== undefined && key === k)\n    c._pKeys.add(k);\n  return key;\n};',
  ],
  [
    "_distinct",
    'const _distinct = (xs) => xs.length >= 64 && xs.some((x) => x !== null && typeof x === "object") ? _indexed(new Set(xs)) : new Set(xs);',
  ],
  ["_Set_has$", "const _Set_has$ = (x, s) => s.has(_keyOf(s, x));"],
  ["_Set_has", "const _Set_has = _curry(2, _Set_has$);"],
  [
    "_Set_add$",
    "const _Set_add$ = (x, given) => {\n  const s = _pOf(_PSet, given);\n  if (s._pPersistent === true)\n    return _pPut(s, x, true);\n  const k = _keyOf(s, x);\n  if (s.has(k))\n    return s;\n  return s.size >= _P_MIN ? _pPut(_pTrieOf(_PSet, s), k, true) : new Set(s).add(k);\n};",
  ],
  ["_Set_add", "const _Set_add = _curry(2, _Set_add$);"],
  [
    "_Set_delete$",
    "const _Set_delete$ = (x, given) => {\n  const s = _pOf(_PSet, given);\n  if (s._pPersistent === true)\n    return _pDrop(s, x, (ls) => new Set(ls.map((l) => l.k)));\n  const n = new Set(s);\n  n.delete(_keyOf(s, x));\n  return n;\n};",
  ],
  ["_Set_delete", "const _Set_delete = _curry(2, _Set_delete$);"],
  ["_Set_size", "const _Set_size = (s) => s.size;"],
  ["_Set_toArray", "const _Set_toArray = (s) => [...s];"],
  [
    "_Set_fromArray",
    "const _Set_fromArray = (xs) => {\n  const n = new Set;\n  for (const x of xs)\n    n.add(_ownKey(n, x));\n  return n;\n};",
  ],
  [
    "_Set_union$",
    'const _Set_union$ = (a, b) => {\n  const n = new Set(a);\n  for (const x of b)\n    n.add(_ownKey(n, x));\n  return a._pKeys !== undefined && !("_pKeys" in n) ? _indexed(n) : n;\n};',
  ],
  ["_Set_union", "const _Set_union = _curry(2, _Set_union$);"],
  [
    "_Set_intersect$",
    "const _Set_intersect$ = (a, b) => _distinct([...a].filter((x) => b.has(_keyOf(b, x))));",
  ],
  ["_Set_intersect", "const _Set_intersect = _curry(2, _Set_intersect$);"],
  [
    "_Set_diff$",
    "const _Set_diff$ = (a, b) => _distinct([...a].filter((x) => !b.has(_keyOf(b, x))));",
  ],
  ["_Set_diff", "const _Set_diff = _curry(2, _Set_diff$);"],
  ["_Map_has$", "const _Map_has$ = (k, m) => m.has(_keyOf(m, k));"],
  ["_Map_has", "const _Map_has = _curry(2, _Map_has$);"],
  [
    "_Map_getOr$",
    "const _Map_getOr$ = (d, k, m) => {\n  const key = _keyOf(m, k);\n  const v = m.get(key);\n  return v !== undefined || m.has(key) ? v : d;\n};",
  ],
  ["_Map_getOr", "const _Map_getOr = _curry(3, _Map_getOr$);"],
  [
    "_Map_set$",
    "const _Map_set$ = (k, v, given) => {\n  const m = _pOf(_PMap, given);\n  if (m._pPersistent === true)\n    return _pPut(m, k, v);\n  const key = _keyOf(m, k);\n  if (m.has(key) && Object.is(m.get(key), v))\n    return m;\n  return m.size >= _P_MIN ? _pPut(_pTrieOf(_PMap, m), key, v) : new Map(m).set(key, v);\n};",
  ],
  ["_Map_set", "const _Map_set = _curry(3, _Map_set$);"],
  [
    "_Map_delete$",
    "const _Map_delete$ = (k, given) => {\n  const m = _pOf(_PMap, given);\n  if (m._pPersistent === true)\n    return _pDrop(m, k, (ls) => new Map(ls.map((l) => [l.k, l.v])));\n  const n = new Map(m);\n  n.delete(_keyOf(m, k));\n  return n;\n};",
  ],
  ["_Map_delete", "const _Map_delete = _curry(2, _Map_delete$);"],
  [
    "_Map_fromEntries",
    "const _Map_fromEntries = (es) => {\n  const n = new Map;\n  for (const [k, v] of es)\n    n.set(_ownKey(n, k), v);\n  return n;\n};",
  ],
  ["_Map_size", "const _Map_size = (m) => m.size;"],
  ["_Map_keys", "const _Map_keys = (m) => [...m.keys()];"],
  ["_Map_values", "const _Map_values = (m) => [...m.values()];"],
  ["_Map_entries", "const _Map_entries = (m) => [...m.entries()];"],
  [
    "_Map_get$",
    "const _Map_get$ = (k, m) => {\n  const key = _keyOf(m, k);\n  const v = m.get(key);\n  return v !== undefined || m.has(key) ? Some(v) : None;\n};",
  ],
  ["_Map_get", "const _Map_get = _curry(2, _Map_get$);"],
  [
    "_dictFrom",
    "const _dictFrom = (entries) => {\n  const d = Object.create(null);\n  for (const [k, v] of entries)\n    d[k] = v;\n  return d;\n};",
  ],
  ["_dictHas", "const _dictHas = (k, d) => Object.getOwnPropertyDescriptor(d, k) !== undefined;"],
  ["_Dict_empty", "const _Dict_empty = Object.freeze(Object.create(null));"],
  ["_Dict_has$", "const _Dict_has$ = (k, d) => _dictHas(k, d);"],
  ["_Dict_has", "const _Dict_has = _curry(2, _Dict_has$);"],
  ["_Dict_get$", "const _Dict_get$ = (k, d) => _dictHas(k, d) ? Some(d[k]) : None;"],
  ["_Dict_get", "const _Dict_get = _curry(2, _Dict_get$);"],
  ["_Dict_getOr$", "const _Dict_getOr$ = (def, k, d) => _dictHas(k, d) ? d[k] : def;"],
  ["_Dict_getOr", "const _Dict_getOr = _curry(3, _Dict_getOr$);"],
  [
    "_Dict_set$",
    "const _Dict_set$ = (k, v, d) => {\n  const n = _dictFrom(Object.entries(d));\n  n[k] = v;\n  return n;\n};",
  ],
  ["_Dict_set", "const _Dict_set = _curry(3, _Dict_set$);"],
  [
    "_Dict_remove$",
    "const _Dict_remove$ = (k, d) => {\n  const n = _dictFrom(Object.entries(d));\n  delete n[k];\n  return n;\n};",
  ],
  ["_Dict_remove", "const _Dict_remove = _curry(2, _Dict_remove$);"],
  ["_Dict_size", "const _Dict_size = (d) => Object.keys(d).length;"],
  ["_Dict_keys", "const _Dict_keys = (d) => Object.keys(d);"],
  ["_Dict_values", "const _Dict_values = (d) => Object.values(d);"],
  ["_Dict_entries", "const _Dict_entries = (d) => Object.entries(d);"],
  ["_Dict_fromEntries", "const _Dict_fromEntries = (es) => _dictFrom(es);"],
  [
    "_Dict_map$",
    "const _Dict_map$ = (f, d) => _dictFrom(Object.entries(d).map(([k, v]) => [k, f(v)]));",
  ],
  ["_Dict_map", "const _Dict_map = _curry(2, _Dict_map$);"],
  ["_Option_map$", 'const _Option_map$ = (f, o) => o._tag === "Some" ? Some(f(o.value)) : None;'],
  ["_Option_map", "const _Option_map = _curry(2, _Option_map$);"],
  ["_Option_flatMap$", 'const _Option_flatMap$ = (f, o) => o._tag === "Some" ? f(o.value) : None;'],
  ["_Option_flatMap", "const _Option_flatMap = _curry(2, _Option_flatMap$);"],
  ["_Option_mapOr$", 'const _Option_mapOr$ = (d, f, o) => o._tag === "Some" ? f(o.value) : d;'],
  ["_Option_mapOr", "const _Option_mapOr = _curry(3, _Option_mapOr$);"],
  ["_Option_exists$", 'const _Option_exists$ = (p, o) => o._tag === "Some" && p(o.value);'],
  ["_Option_exists", "const _Option_exists = _curry(2, _Option_exists$);"],
  ["_Option_contains$", 'const _Option_contains$ = (x, o) => o._tag === "Some" && eq(x, o.value);'],
  ["_Option_contains", "const _Option_contains = _curry(2, _Option_contains$);"],
  ["_Option_unwrapOr$", 'const _Option_unwrapOr$ = (d, o) => o._tag === "Some" ? o.value : d;'],
  ["_Option_unwrapOr", "const _Option_unwrapOr = _curry(2, _Option_unwrapOr$);"],
  ["_Option_orElse$", 'const _Option_orElse$ = (fb, o) => o._tag === "Some" ? o : fb;'],
  ["_Option_orElse", "const _Option_orElse = _curry(2, _Option_orElse$);"],
  ["_Option_isSome", 'const _Option_isSome = (o) => o._tag === "Some";'],
  ["_Option_isNone", 'const _Option_isNone = (o) => o._tag === "None";'],
  ["_Result_map$", 'const _Result_map$ = (f, r) => r._tag === "Ok" ? Ok(f(r.value)) : r;'],
  ["_Result_map", "const _Result_map = _curry(2, _Result_map$);"],
  ["_Result_mapErr$", 'const _Result_mapErr$ = (f, r) => r._tag === "Err" ? Err(f(r.error)) : r;'],
  ["_Result_mapErr", "const _Result_mapErr = _curry(2, _Result_mapErr$);"],
  ["_Result_flatMap$", 'const _Result_flatMap$ = (f, r) => r._tag === "Ok" ? f(r.value) : r;'],
  ["_Result_flatMap", "const _Result_flatMap = _curry(2, _Result_flatMap$);"],
  ["_Result_unwrapOr$", 'const _Result_unwrapOr$ = (d, r) => r._tag === "Ok" ? r.value : d;'],
  ["_Result_unwrapOr", "const _Result_unwrapOr = _curry(2, _Result_unwrapOr$);"],
  ["_Result_isOk", 'const _Result_isOk = (r) => r._tag === "Ok";'],
  ["_Result_isErr", 'const _Result_isErr = (r) => r._tag === "Err";'],
  [
    "_List_head",
    "const _List_head = (xs) => {\n  for (const x of xs)\n    return Some(x);\n  return None;\n};",
  ],
  ["_Array_head", "const _Array_head = (xs) => xs.length > 0 ? Some(xs[0]) : None;"],
  ["_Array_forEach$", "const _Array_forEach$ = (f, xs) => {\n  for (const x of xs)\n    f(x);\n};"],
  ["_Array_forEach", "const _Array_forEach = _curry(2, _Array_forEach$);"],
  [
    "_Array_get$",
    "const _Array_get$ = (i, xs) => Number.isInteger(i) && i >= 0 && i < xs.length ? Some(xs[i]) : None;",
  ],
  ["_Array_get", "const _Array_get = _curry(2, _Array_get$);"],
  [
    "_Array_find$",
    "const _Array_find$ = (p, xs) => {\n  for (const x of xs)\n    if (p(x))\n      return Some(x);\n  return None;\n};",
  ],
  ["_Array_find", "const _Array_find = _curry(2, _Array_find$);"],
  [
    "_Array_findIndex$",
    "const _Array_findIndex$ = (p, xs) => {\n  const i = xs.findIndex((x) => p(x));\n  return i < 0 ? None : Some(i);\n};",
  ],
  ["_Array_findIndex", "const _Array_findIndex = _curry(2, _Array_findIndex$);"],
  ["_Array_some$", "const _Array_some$ = (p, xs) => xs.some((x) => p(x));"],
  ["_Array_some", "const _Array_some = _curry(2, _Array_some$);"],
  ["_Array_every$", "const _Array_every$ = (p, xs) => xs.every((x) => p(x));"],
  ["_Array_every", "const _Array_every = _curry(2, _Array_every$);"],
  ["_Array_mapIndexed$", "const _Array_mapIndexed$ = (f, xs) => xs.map((x, i) => f(x)(i));"],
  ["_Array_mapIndexed", "const _Array_mapIndexed = _curry(2, _Array_mapIndexed$);"],
  ["_Array_reverse", "const _Array_reverse = (xs) => [...xs].reverse();"],
  [
    "_Array_range$",
    "const _Array_range$ = (lo, hi) => {\n  const out = [];\n  for (let i = lo;i < hi; i++) {\n    out.push(i);\n    if (i + 1 === i)\n      break;\n  }\n  return out;\n};",
  ],
  ["_Array_range", "const _Array_range = _curry(2, _Array_range$);"],
  ["_Array_concat$", "const _Array_concat$ = (xs, ys) => xs.concat(ys);"],
  ["_Array_concat", "const _Array_concat = _curry(2, _Array_concat$);"],
  ["_Array_append$", "const _Array_append$ = (x, xs) => [...xs, x];"],
  ["_Array_append", "const _Array_append = _curry(2, _Array_append$);"],
  ["_Array_prepend$", "const _Array_prepend$ = (x, xs) => [x, ...xs];"],
  ["_Array_prepend", "const _Array_prepend = _curry(2, _Array_prepend$);"],
  ["_Array_flatMap$", "const _Array_flatMap$ = (f, xs) => xs.flatMap((x) => f(x));"],
  ["_Array_flatMap", "const _Array_flatMap = _curry(2, _Array_flatMap$);"],
  ["_Array_take$", "const _Array_take$ = (n, xs) => xs.slice(0, n);"],
  ["_Array_take", "const _Array_take = _curry(2, _Array_take$);"],
  ["_Array_drop$", "const _Array_drop$ = (n, xs) => xs.slice(n);"],
  ["_Array_drop", "const _Array_drop = _curry(2, _Array_drop$);"],
  ["_Array_tail", "const _Array_tail = (xs) => xs.slice(1);"],
  [
    "_Array_contains$",
    'const _Array_contains$ = (x, xs) => typeof x !== "object" ? xs.length !== 0 && xs.indexOf(x) !== -1 : xs.some((y) => eq(x, y));',
  ],
  ["_Array_contains", "const _Array_contains = _curry(2, _Array_contains$);"],
  ["_Array_sort", "const _Array_sort = (xs) => [...xs].sort(compare);"],
  [
    "_Array_sortBy$",
    "const _Array_sortBy$ = (f, xs) => [...xs].sort((a, b) => compare(f(a), f(b)));",
  ],
  ["_Array_sortBy", "const _Array_sortBy = _curry(2, _Array_sortBy$);"],
  [
    "_Array_dedupe",
    "const _Array_dedupe = (xs) => _Array_dedupeBy((x) => x, xs.filter((x) => eq(x, x)));",
  ],
  [
    "_hashStr",
    "const _hashStr = (s) => {\n  let h = 5381;\n  for (let i = 0;i < s.length; i++)\n    h = Math.imul(h, 33) ^ s.charCodeAt(i);\n  return h | 0;\n};",
  ],
  [
    "_eqHash",
    'const _eqHash = (x, depth) => {\n  switch (typeof x) {\n    case "number":\n      return Number.isInteger(x) && x > -2147483648 && x < 2147483647 ? x | 0 : _hashStr(String(x));\n    case "string":\n      return _hashStr(x) ^ 23505;\n    case "boolean":\n      return x ? 10 : 11;\n    case "undefined":\n      return 12;\n    case "bigint":\n      return _hashStr(String(x)) + 13;\n    case "symbol":\n      return 14;\n    case "function":\n      return 15;\n  }\n  if (x === null)\n    return 1;\n  if (depth <= 0)\n    return 2;\n  if (Array.isArray(x)) {\n    let h = 3 + x.length * 7;\n    for (let i = 0;i < x.length; i++) {\n      const d = Object.getOwnPropertyDescriptor(x, i);\n      if (d === undefined || d.get || d.set)\n        return;\n      const v = _eqHash(d.value, depth - 1);\n      if (v === undefined)\n        return;\n      h = Math.imul(h, 31) + v | 0;\n    }\n    return h;\n  }\n  if (x instanceof Map || x instanceof Set || typeof x[Symbol.iterator] === "function")\n    return;\n  const keys = Object.keys(x);\n  let sum = 0;\n  for (let i = 0;i < keys.length; i++) {\n    const k = keys[i];\n    const d = Object.getOwnPropertyDescriptor(x, k);\n    if (d.get || d.set)\n      return;\n    const v = _eqHash(d.value, depth - 1);\n    if (v === undefined)\n      return;\n    sum = sum + (_hashStr(k) ^ Math.imul(v, 16777619)) | 0;\n  }\n  return 4 + keys.length + sum | 0;\n};',
  ],
  [
    "_Array_dedupeBy$",
    'const _Array_dedupeBy$ = (f, xs) => {\n  const primitive = new Set;\n  const structural = [];\n  const buckets = new Map;\n  const unhashable = [];\n  return xs.filter((x) => {\n    const k = f(x);\n    if (k !== null && typeof k === "object") {\n      const h = _eqHash(k, 3);\n      if (h === undefined) {\n        if (structural.some((s) => eq(s, k)))\n          return false;\n        unhashable.push({ k, idx: structural.length });\n        structural.push(k);\n        return true;\n      }\n      const bucket = buckets.get(h);\n      let first = 1 / 0;\n      if (bucket) {\n        for (const e of bucket)\n          if (eq(e.k, k)) {\n            first = e.idx;\n            break;\n          }\n      }\n      for (const u of unhashable) {\n        if (u.idx >= first)\n          break;\n        if (eq(u.k, k))\n          return false;\n      }\n      if (first !== 1 / 0)\n        return false;\n      const entry = { k, idx: structural.length };\n      structural.push(k);\n      if (bucket)\n        bucket.push(entry);\n      else\n        buckets.set(h, [entry]);\n      return true;\n    }\n    if (Number.isNaN(k))\n      return true;\n    if (primitive.has(k))\n      return false;\n    primitive.add(k);\n    return true;\n  });\n};',
  ],
  ["_Array_dedupeBy", "const _Array_dedupeBy = _curry(2, _Array_dedupeBy$);"],
  [
    "_Array_max",
    "const _Array_max = (xs) => xs.length ? Some(xs.reduce((a, b) => compare(a, b) >= 0 ? a : b)) : None;",
  ],
  [
    "_Array_min",
    "const _Array_min = (xs) => xs.length ? Some(xs.reduce((a, b) => compare(a, b) <= 0 ? a : b)) : None;",
  ],
  [
    "_Array_maxBy$",
    "const _Array_maxBy$ = (f, xs) => xs.length ? Some(xs.reduce((a, b) => compare(f(a), f(b)) >= 0 ? a : b)) : None;",
  ],
  ["_Array_maxBy", "const _Array_maxBy = _curry(2, _Array_maxBy$);"],
  [
    "_Array_minBy$",
    "const _Array_minBy$ = (f, xs) => xs.length ? Some(xs.reduce((a, b) => compare(f(a), f(b)) <= 0 ? a : b)) : None;",
  ],
  ["_Array_minBy", "const _Array_minBy = _curry(2, _Array_minBy$);"],
  ["_Str_length", "const _Str_length = (s) => s.length;"],
  ["_Str_concat$", "const _Str_concat$ = (a, b) => a + b;"],
  ["_Str_concat", "const _Str_concat = _curry(2, _Str_concat$);"],
  ["_Str_toUpper", "const _Str_toUpper = (s) => s.toUpperCase();"],
  ["_Str_toLower", "const _Str_toLower = (s) => s.toLowerCase();"],
  ["_Str_trim", "const _Str_trim = (s) => s.trim();"],
  ["_Str_split$", "const _Str_split$ = (sep, s) => s.split(sep);"],
  ["_Str_split", "const _Str_split = _curry(2, _Str_split$);"],
  ["_Str_join$", "const _Str_join$ = (sep, xs) => xs.join(sep);"],
  ["_Str_join", "const _Str_join = _curry(2, _Str_join$);"],
  ["_Str_contains$", "const _Str_contains$ = (needle, s) => s.includes(needle);"],
  ["_Str_contains", "const _Str_contains = _curry(2, _Str_contains$);"],
  ["_Str_startsWith$", "const _Str_startsWith$ = (p, s) => s.startsWith(p);"],
  ["_Str_startsWith", "const _Str_startsWith = _curry(2, _Str_startsWith$);"],
  ["_Str_endsWith$", "const _Str_endsWith$ = (p, s) => s.endsWith(p);"],
  ["_Str_endsWith", "const _Str_endsWith = _curry(2, _Str_endsWith$);"],
  ["_Str_slice$", "const _Str_slice$ = (start, end, s) => s.slice(start, end);"],
  ["_Str_slice", "const _Str_slice = _curry(3, _Str_slice$);"],
  ["_Str_replace$", "const _Str_replace$ = (find, repl, s) => s.replaceAll(find, () => repl);"],
  ["_Str_replace", "const _Str_replace = _curry(3, _Str_replace$);"],
  [
    "_Str_get$",
    "const _Str_get$ = (i, s) => Number.isInteger(i) && i >= 0 && i < s.length ? Some(s[i]) : None;",
  ],
  ["_Str_get", "const _Str_get = _curry(2, _Str_get$);"],
  [
    "_Str_codeAt$",
    "const _Str_codeAt$ = (i, s) => Number.isInteger(i) && i >= 0 && i < s.length ? Some(s.charCodeAt(i)) : None;",
  ],
  ["_Str_codeAt", "const _Str_codeAt = _curry(2, _Str_codeAt$);"],
  ["_Str_fromCode", "const _Str_fromCode = (n) => String.fromCharCode(n);"],
  ["_Str_chars", "const _Str_chars = (s) => [...s];"],
  [
    "_Str_toNumber",
    "const _Str_toNumber = (s) => {\n  const n = Number(s);\n  return Number.isNaN(n) ? None : Some(n);\n};",
  ],
  [
    "_Regex_make$",
    "const _Regex_make$ = (pattern, flags) => Object.assign(new RegExp(pattern, flags), { pattern, options: flags });",
  ],
  ["_Regex_make", "const _Regex_make = _curry(2, _Regex_make$);"],
  [
    "_Regex_parse$",
    "const _Regex_parse$ = (pattern, flags) => _try(() => _Regex_make(pattern, flags));",
  ],
  ["_Regex_parse", "const _Regex_parse = _curry(2, _Regex_parse$);"],
  ["_Regex_test$", "const _Regex_test$ = (r, s) => s.search(r) >= 0;"],
  ["_Regex_test", "const _Regex_test = _curry(2, _Regex_test$);"],
  [
    "_regexMatch",
    "const _regexMatch = (m) => ({\n  text: m[0],\n  index: m.index,\n  groups: m.slice(1).map(_opt)\n});",
  ],
  [
    "_regexAll",
    "const _regexAll = (r, s) => [\n  ...s.matchAll(new RegExp(r.source, r.global ? r.flags : `${r.flags}g`))\n];",
  ],
  ["_Regex_findAll$", "const _Regex_findAll$ = (r, s) => _regexAll(r, s).map(_regexMatch);"],
  ["_Regex_findAll", "const _Regex_findAll = _curry(2, _Regex_findAll$);"],
  [
    "_Regex_find$",
    'const _Regex_find$ = (r, s) => {\n  const at = s.search(r);\n  if (at < 0)\n    return None;\n  const y = new RegExp(r.source, `${r.flags.replace(/[gy]/g, "")}y`);\n  y.lastIndex = at;\n  return Some(_regexMatch(y.exec(s)));\n};',
  ],
  ["_Regex_find", "const _Regex_find = _curry(2, _Regex_find$);"],
  [
    "_Regex_replaceWith$",
    'const _Regex_replaceWith$ = (r, f, s) => {\n  let out = "";\n  let end = 0;\n  for (const m of _regexAll(r, s)) {\n    out += s.slice(end, m.index) + f(_regexMatch(m));\n    end = m.index + m[0].length;\n  }\n  return out + s.slice(end);\n};',
  ],
  ["_Regex_replaceWith", "const _Regex_replaceWith = _curry(3, _Regex_replaceWith$);"],
  [
    "_Regex_replace$",
    "const _Regex_replace$ = (r, repl, s) => _Regex_replaceWith(r, () => repl, s);",
  ],
  ["_Regex_replace", "const _Regex_replace = _curry(3, _Regex_replace$);"],
  ["_Task_of", "const _Task_of = (x) => () => Promise.resolve(Ok(x));"],
  ["_Task_fail", "const _Task_fail = (e) => () => Promise.resolve(Err(e));"],
  [
    "_Task_map$",
    'const _Task_map$ = (f, t) => (signal) => t(signal).then((r) => r._tag === "Ok" ? Ok(f(r.value)) : r);',
  ],
  ["_Task_map", "const _Task_map = _curry(2, _Task_map$);"],
  [
    "_Task_mapErr$",
    'const _Task_mapErr$ = (f, t) => (signal) => t(signal).then((r) => r._tag === "Err" ? Err(f(r.error)) : r);',
  ],
  ["_Task_mapErr", "const _Task_mapErr = _curry(2, _Task_mapErr$);"],
  [
    "_Task_andThen$",
    'const _Task_andThen$ = (f, t) => (signal) => t(signal).then((r) => r._tag === "Ok" ? f(r.value)(signal) : r);',
  ],
  ["_Task_andThen", "const _Task_andThen = _curry(2, _Task_andThen$);"],
  [
    "_Task_recover$",
    'const _Task_recover$ = (f, t) => (signal) => t(signal).then((r) => r._tag === "Err" ? f(r.error)(signal) : r);',
  ],
  ["_Task_recover", "const _Task_recover = _curry(2, _Task_recover$);"],
  ["_Task_fromResult", "const _Task_fromResult = (r) => () => Promise.resolve(r);"],
  [
    "_Task_fromPromise",
    "const _Task_fromPromise = (f) => () => new Promise((res) => res(f())).then(Ok, (e) => Err(_hostError(e)));",
  ],
  [
    "_Task_match$",
    'const _Task_match$ = (onOk, onErr, t) => (signal) => t(signal).then((r) => Ok(r._tag === "Ok" ? onOk(r.value) : onErr(r.error)));',
  ],
  ["_Task_match", "const _Task_match = _curry(3, _Task_match$);"],
  [
    "_Task_delay$",
    'const _Task_delay$ = (ms, x) => (signal) => new Promise((res) => {\n  if (signal?.aborted)\n    return;\n  const stop = () => clearTimeout(id);\n  const id = setTimeout(() => {\n    signal?.removeEventListener("abort", stop);\n    res(Ok(x));\n  }, ms);\n  signal?.addEventListener("abort", stop, { once: true });\n});',
  ],
  ["_Task_delay", "const _Task_delay = _curry(2, _Task_delay$);"],
  ["_Task_run", "const _Task_run = (t) => t();"],
  [
    "_Task_all",
    'const _Task_all = (ts) => (signal) => new Promise((res) => {\n  const ctl = new AbortController;\n  if (signal?.aborted)\n    ctl.abort();\n  const out = new Array(ts.length);\n  let left = ts.length;\n  let settled = false;\n  if (left === 0) {\n    res(Ok(out));\n    return;\n  }\n  const fwd = () => ctl.abort();\n  const settle = (r) => {\n    settled = true;\n    signal?.removeEventListener("abort", fwd);\n    res(r);\n  };\n  signal?.addEventListener("abort", fwd, { once: true });\n  ts.forEach((t, i) => {\n    t(ctl.signal).then((r) => {\n      if (settled)\n        return;\n      if (r._tag === "Err") {\n        ctl.abort();\n        settle(r);\n        return;\n      }\n      out[i] = r.value;\n      left -= 1;\n      if (left === 0)\n        settle(Ok(out));\n    });\n  });\n});',
  ],
  [
    "_Task_race",
    'const _Task_race = (ts) => (signal) => new Promise((res) => {\n  const ctl = new AbortController;\n  if (signal?.aborted)\n    ctl.abort();\n  const fwd = () => ctl.abort();\n  signal?.addEventListener("abort", fwd, { once: true });\n  let settled = false;\n  ts.forEach((t) => {\n    t(ctl.signal).then((r) => {\n      if (settled)\n        return;\n      settled = true;\n      signal?.removeEventListener("abort", fwd);\n      ctl.abort();\n      res(r);\n    });\n  });\n});',
  ],
  ["_Task_runWith$", "const _Task_runWith$ = (signal, t) => t(signal);"],
  ["_Task_runWith", "const _Task_runWith = _curry(2, _Task_runWith$);"],
  ["_Task_traverse$", "const _Task_traverse$ = (f, xs) => _Task_all(xs.map(f));"],
  ["_Task_traverse", "const _Task_traverse = _curry(2, _Task_traverse$);"],
]);
/**
 * name -> how many arguments the runtime definition takes in one flat call,
 * when that is two or more, for the formatter.
 */
export const runtimeArity = new Map([
  ["_Result_match", 3],
  ["_Option_match", 3],
  ["_curry", 2],
  ["_host", 2],
  ["add", 2],
  ["sub", 2],
  ["mul", 2],
  ["div", 2],
  ["hypot", 2],
  ["atan", 2],
  ["concat", 2],
  ["eq", 2],
  ["_compareFieldNames", 2],
  ["_compareSortedKeys", 2],
  ["_compareFirstKey", 2],
  ["_compareKeyUnion", 5],
  ["_compareRecords", 2],
  ["_compareKinds", 2],
  ["_compare", 2],
  ["compare", 2],
  ["lt", 2],
  ["gt", 2],
  ["gte", 2],
  ["lte", 2],
  ["and", 2],
  ["or", 2],
  ["min", 2],
  ["max", 2],
  ["pow", 2],
  ["mod", 2],
  ["map", 2],
  ["filter", 2],
  ["reduce", 3],
  ["always", 2],
  ["compose", 3],
  ["range", 2],
  ["iterate", 2],
  ["take", 2],
  ["takeWhile", 2],
  ["drop", 2],
  ["_List_map", 2],
  ["_List_filter", 2],
  ["_List_concat", 2],
  ["_List_flatMap", 2],
  ["_pSame", 2],
  ["_pFindIn", 3],
  ["_pIns", 3],
  ["_pDel", 4],
  ["_pLeaves", 2],
  ["_pRead", 2],
  ["_pPut", 3],
  ["_pFrom", 2],
  ["_pDrop", 3],
  ["_push", 2],
  ["_pushAll", 2],
  ["_pTrieOf", 2],
  ["_pOf", 2],
  ["_keyOf", 2],
  ["_ownKey", 2],
  ["_Set_has", 2],
  ["_Set_add", 2],
  ["_Set_delete", 2],
  ["_Set_union", 2],
  ["_Set_intersect", 2],
  ["_Set_diff", 2],
  ["_Map_has", 2],
  ["_Map_getOr", 3],
  ["_Map_set", 3],
  ["_Map_delete", 2],
  ["_Map_get", 2],
  ["_dictHas", 2],
  ["_Dict_has", 2],
  ["_Dict_get", 2],
  ["_Dict_getOr", 3],
  ["_Dict_set", 3],
  ["_Dict_remove", 2],
  ["_Dict_map", 2],
  ["_Option_map", 2],
  ["_Option_flatMap", 2],
  ["_Option_mapOr", 3],
  ["_Option_exists", 2],
  ["_Option_contains", 2],
  ["_Option_unwrapOr", 2],
  ["_Option_orElse", 2],
  ["_Result_map", 2],
  ["_Result_mapErr", 2],
  ["_Result_flatMap", 2],
  ["_Result_unwrapOr", 2],
  ["_Array_forEach", 2],
  ["_Array_get", 2],
  ["_Array_find", 2],
  ["_Array_findIndex", 2],
  ["_Array_some", 2],
  ["_Array_every", 2],
  ["_Array_mapIndexed", 2],
  ["_Array_range", 2],
  ["_Array_concat", 2],
  ["_Array_append", 2],
  ["_Array_prepend", 2],
  ["_Array_flatMap", 2],
  ["_Array_take", 2],
  ["_Array_drop", 2],
  ["_Array_contains", 2],
  ["_Array_sortBy", 2],
  ["_eqHash", 2],
  ["_Array_dedupeBy", 2],
  ["_Array_maxBy", 2],
  ["_Array_minBy", 2],
  ["_Str_concat", 2],
  ["_Str_split", 2],
  ["_Str_join", 2],
  ["_Str_contains", 2],
  ["_Str_startsWith", 2],
  ["_Str_endsWith", 2],
  ["_Str_slice", 3],
  ["_Str_replace", 3],
  ["_Str_get", 2],
  ["_Str_codeAt", 2],
  ["_Regex_make", 2],
  ["_Regex_parse", 2],
  ["_Regex_test", 2],
  ["_regexAll", 2],
  ["_Regex_findAll", 2],
  ["_Regex_find", 2],
  ["_Regex_replaceWith", 3],
  ["_Regex_replace", 3],
  ["_Task_map", 2],
  ["_Task_mapErr", 2],
  ["_Task_andThen", 2],
  ["_Task_recover", 2],
  ["_Task_match", 3],
  ["_Task_delay", 2],
  ["_Task_runWith", 2],
  ["_Task_traverse", 2],
]);
/**
 * name -> the runtime definitions it references, for codegen.
 */
export const runtimeDeps = new Map([
  ["_Result_match", ["Error"]],
  ["_Option_match", ["Error"]],
  ["_list", ["Symbol"]],
  ["_hosts", ["WeakMap"]],
  ["_host", ["_hosts", "length", "Object", "Reflect", "String"]],
  ["_hostError", ["String"]],
  ["_try", ["_hostError", "Ok", "Err"]],
  ["add", ["_curry", "add$"]],
  ["sub", ["_curry", "sub$"]],
  ["mul", ["_curry", "mul$"]],
  ["div", ["_curry", "div$"]],
  ["sqrt", ["Math"]],
  ["hypot$", ["Math"]],
  ["hypot", ["_curry", "hypot$"]],
  ["sin", ["Math"]],
  ["cos", ["Math"]],
  ["atan$", ["Math"]],
  ["atan", ["_curry", "atan$"]],
  ["exp", ["Math"]],
  ["pi", ["Math"]],
  ["concat$", ["_List_concat", "Array"]],
  ["concat", ["_curry", "concat$"]],
  ["eq$", ["eq", "_keyOf", "Array", "Map", "Object", "Set", "Symbol", "TypeError"]],
  ["eq", ["_curry", "eq$"]],
  ["_compareSortedKeys", ["_compareFieldNames"]],
  ["_compareFirstKey", ["_compareFieldNames"]],
  ["_compareKeyUnion", ["_compareFieldNames", "_compareSortedKeys", "_compare"]],
  [
    "_compareRecords",
    [
      "_compareFieldNames",
      "_compareSortedKeys",
      "_compareFirstKey",
      "_compareKeyUnion",
      "_compare",
      "Math",
      "Object",
    ],
  ],
  ["_isLazyList", ["Array", "Map", "Set", "Symbol"]],
  ["_compareKinds", ["_compareListError", "_isLazyList", "TypeError"]],
  [
    "_compare",
    [
      "_compareRecords",
      "_compareListError",
      "_compareKinds",
      "Array",
      "Map",
      "Math",
      "Set",
      "Symbol",
      "TypeError",
    ],
  ],
  ["compare$", ["_compare"]],
  ["compare", ["_curry", "compare$"]],
  ["show", ["Array", "JSON", "Map", "Object", "Set", "String", "Symbol"]],
  ["lt", ["_curry", "lt$"]],
  ["gt", ["_curry", "gt$"]],
  ["gte", ["_curry", "gte$"]],
  ["lte", ["_curry", "lte$"]],
  ["and", ["_curry", "and$"]],
  ["or", ["_curry", "or$"]],
  ["min$", ["Math"]],
  ["min", ["_curry", "min$"]],
  ["max$", ["Math"]],
  ["max", ["_curry", "max$"]],
  ["pow", ["_curry", "pow$"]],
  ["mod", ["_curry", "mod$"]],
  ["abs", ["Math"]],
  ["floor", ["Math"]],
  ["ceil", ["Math"]],
  ["round", ["Math"]],
  ["sign", ["Math"]],
  ["map", ["_curry", "map$"]],
  ["filter", ["_curry", "filter$"]],
  ["reduce", ["_curry", "reduce$"]],
  ["always", ["_curry", "always$"]],
  ["compose", ["_curry", "compose$"]],
  ["range$", ["_list"]],
  ["range", ["_curry", "range$"]],
  ["iterate$", ["_list"]],
  ["iterate", ["_curry", "iterate$"]],
  ["repeat", ["_list"]],
  ["take$", ["_list"]],
  ["take", ["_curry", "take$"]],
  ["takeWhile$", ["_list"]],
  ["takeWhile", ["_curry", "takeWhile$"]],
  ["drop$", ["_list"]],
  ["drop", ["_curry", "drop$"]],
  ["fromArray", ["_list"]],
  ["_List_map$", ["_list"]],
  ["_List_map", ["_curry", "_List_map$"]],
  ["_List_filter$", ["_list"]],
  ["_List_filter", ["_curry", "_List_filter$"]],
  ["_List_concat$", ["_list"]],
  ["_List_concat", ["_curry", "_List_concat$"]],
  ["_List_flatMap$", ["_list"]],
  ["_List_flatMap", ["_curry", "_List_flatMap$"]],
  ["_pMix", ["Math"]],
  ["_pHash", ["_pMix", "_eqHash"]],
  ["_pSame", ["eq", "Number"]],
  ["_pBits", ["Math"]],
  ["_pFindIn", ["_pSame", "_pBits"]],
  ["_pIns", ["_pSame", "_pBits", "_pEmpty"]],
  ["_pDel", ["_pSame", "_pBits"]],
  ["_pOrder", ["_pLeaves", "Array", "Object"]],
  ["_pFind", ["_pHash", "_pSame", "_pFindIn", "_pOrder"]],
  ["_pRead", ["_pOrder", "_pFind", "Map", "Object"]],
  ["_pPut", ["_pHash", "_pIns", "_pFind", "Object"]],
  ["_pFrom", ["_pHash", "_pSame", "_pEmpty", "_pFindIn", "_pIns"]],
  ["_pDrop", ["_P_MIN", "_pDel", "_pOrder", "_pFind", "_pFrom"]],
  ["_PMap", ["_pOrder", "_pRead", "Map", "Object", "Symbol", "TypeError"]],
  ["_PSet", ["add", "_pOrder", "_pRead", "Object", "Set", "Symbol", "TypeError"]],
  ["_built", ["_P_MIN", "Object"]],
  ["_pTrieOf", ["_pFrom", "Map"]],
  ["_pOf", ["_pTrieOf"]],
  ["_keyOf", ["eq"]],
  ["_keyIndex", ["add", "eq", "_eqHash", "Map"]],
  ["_indexed", ["_keyIndex", "Object"]],
  ["_ownKey", ["_keyOf", "_indexed"]],
  ["_distinct", ["_indexed", "Set"]],
  ["_Set_has$", ["_keyOf"]],
  ["_Set_has", ["_curry", "_Set_has$"]],
  ["_Set_add$", ["_P_MIN", "_pPut", "_PSet", "_pTrieOf", "_pOf", "_keyOf", "Set"]],
  ["_Set_add", ["_curry", "_Set_add$"]],
  ["_Set_delete$", ["_pDrop", "_PSet", "_pOf", "_keyOf", "Set"]],
  ["_Set_delete", ["_curry", "_Set_delete$"]],
  ["_Set_fromArray", ["_ownKey", "Set"]],
  ["_Set_union$", ["_indexed", "_ownKey", "Set"]],
  ["_Set_union", ["_curry", "_Set_union$"]],
  ["_Set_intersect$", ["_keyOf", "_distinct"]],
  ["_Set_intersect", ["_curry", "_Set_intersect$"]],
  ["_Set_diff$", ["_keyOf", "_distinct"]],
  ["_Set_diff", ["_curry", "_Set_diff$"]],
  ["_Map_has$", ["_keyOf"]],
  ["_Map_has", ["_curry", "_Map_has$"]],
  ["_Map_getOr$", ["_keyOf"]],
  ["_Map_getOr", ["_curry", "_Map_getOr$"]],
  ["_Map_set$", ["_P_MIN", "_pPut", "_PMap", "_pTrieOf", "_pOf", "_keyOf", "Map", "Object"]],
  ["_Map_set", ["_curry", "_Map_set$"]],
  ["_Map_delete$", ["_pDrop", "_PMap", "_pOf", "_keyOf", "Map"]],
  ["_Map_delete", ["_curry", "_Map_delete$"]],
  ["_Map_fromEntries", ["_ownKey", "Map"]],
  ["_Map_get$", ["Some", "None", "_keyOf"]],
  ["_Map_get", ["_curry", "_Map_get$"]],
  ["_dictFrom", ["Object"]],
  ["_dictHas", ["Object"]],
  ["_Dict_empty", ["Object"]],
  ["_Dict_has$", ["_dictHas"]],
  ["_Dict_has", ["_curry", "_Dict_has$"]],
  ["_Dict_get$", ["Some", "None", "_dictHas"]],
  ["_Dict_get", ["_curry", "_Dict_get$"]],
  ["_Dict_getOr$", ["_dictHas"]],
  ["_Dict_getOr", ["_curry", "_Dict_getOr$"]],
  ["_Dict_set$", ["_dictFrom", "Object"]],
  ["_Dict_set", ["_curry", "_Dict_set$"]],
  ["_Dict_remove$", ["_dictFrom", "Object"]],
  ["_Dict_remove", ["_curry", "_Dict_remove$"]],
  ["_Dict_size", ["Object"]],
  ["_Dict_keys", ["Object"]],
  ["_Dict_values", ["Object"]],
  ["_Dict_entries", ["Object"]],
  ["_Dict_fromEntries", ["_dictFrom"]],
  ["_Dict_map$", ["_dictFrom", "Object"]],
  ["_Dict_map", ["_curry", "_Dict_map$"]],
  ["_Option_map$", ["Some", "None"]],
  ["_Option_map", ["_curry", "_Option_map$"]],
  ["_Option_flatMap$", ["None"]],
  ["_Option_flatMap", ["_curry", "_Option_flatMap$"]],
  ["_Option_mapOr", ["_curry", "_Option_mapOr$"]],
  ["_Option_exists", ["_curry", "_Option_exists$"]],
  ["_Option_contains$", ["eq"]],
  ["_Option_contains", ["_curry", "_Option_contains$"]],
  ["_Option_unwrapOr", ["_curry", "_Option_unwrapOr$"]],
  ["_Option_orElse", ["_curry", "_Option_orElse$"]],
  ["_Result_map$", ["Ok"]],
  ["_Result_map", ["_curry", "_Result_map$"]],
  ["_Result_mapErr$", ["Err"]],
  ["_Result_mapErr", ["_curry", "_Result_mapErr$"]],
  ["_Result_flatMap", ["_curry", "_Result_flatMap$"]],
  ["_Result_unwrapOr", ["_curry", "_Result_unwrapOr$"]],
  ["_List_head", ["Some", "None"]],
  ["_Array_head", ["Some", "None"]],
  ["_Array_forEach", ["_curry", "_Array_forEach$"]],
  ["_Array_get$", ["Some", "None", "Number"]],
  ["_Array_get", ["_curry", "_Array_get$"]],
  ["_Array_find$", ["Some", "None"]],
  ["_Array_find", ["_curry", "_Array_find$"]],
  ["_Array_findIndex$", ["Some", "None"]],
  ["_Array_findIndex", ["_curry", "_Array_findIndex$"]],
  ["_Array_some", ["_curry", "_Array_some$"]],
  ["_Array_every", ["_curry", "_Array_every$"]],
  ["_Array_mapIndexed", ["_curry", "_Array_mapIndexed$"]],
  ["_Array_range", ["_curry", "_Array_range$"]],
  ["_Array_concat", ["_curry", "_Array_concat$"]],
  ["_Array_append", ["_curry", "_Array_append$"]],
  ["_Array_prepend", ["_curry", "_Array_prepend$"]],
  ["_Array_flatMap", ["_curry", "_Array_flatMap$"]],
  ["_Array_take", ["_curry", "_Array_take$"]],
  ["_Array_drop", ["_curry", "_Array_drop$"]],
  ["_Array_contains$", ["eq"]],
  ["_Array_contains", ["_curry", "_Array_contains$"]],
  ["_Array_sort", ["compare"]],
  ["_Array_sortBy$", ["compare"]],
  ["_Array_sortBy", ["_curry", "_Array_sortBy$"]],
  ["_Array_dedupe", ["eq", "_Array_dedupeBy"]],
  ["_hashStr", ["Math"]],
  ["_eqHash", ["_hashStr", "Array", "Map", "Math", "Number", "Object", "Set", "String", "Symbol"]],
  ["_Array_dedupeBy$", ["eq", "_eqHash", "Map", "Number", "Set"]],
  ["_Array_dedupeBy", ["_curry", "_Array_dedupeBy$"]],
  ["_Array_max", ["Some", "None", "compare"]],
  ["_Array_min", ["Some", "None", "compare"]],
  ["_Array_maxBy$", ["Some", "None", "compare"]],
  ["_Array_maxBy", ["_curry", "_Array_maxBy$"]],
  ["_Array_minBy$", ["Some", "None", "compare"]],
  ["_Array_minBy", ["_curry", "_Array_minBy$"]],
  ["_Str_concat", ["_curry", "_Str_concat$"]],
  ["_Str_split", ["_curry", "_Str_split$"]],
  ["_Str_join", ["_curry", "_Str_join$"]],
  ["_Str_contains", ["_curry", "_Str_contains$"]],
  ["_Str_startsWith", ["_curry", "_Str_startsWith$"]],
  ["_Str_endsWith", ["_curry", "_Str_endsWith$"]],
  ["_Str_slice", ["_curry", "_Str_slice$"]],
  ["_Str_replace", ["_curry", "_Str_replace$"]],
  ["_Str_get$", ["Some", "None", "Number"]],
  ["_Str_get", ["_curry", "_Str_get$"]],
  ["_Str_codeAt$", ["Some", "None", "Number"]],
  ["_Str_codeAt", ["_curry", "_Str_codeAt$"]],
  ["_Str_fromCode", ["String"]],
  ["_Str_toNumber", ["Some", "None", "Number"]],
  ["_Regex_make$", ["Object", "RegExp"]],
  ["_Regex_make", ["_curry", "_Regex_make$"]],
  ["_Regex_parse$", ["_try", "_Regex_make"]],
  ["_Regex_parse", ["_curry", "_Regex_parse$"]],
  ["_Regex_test", ["_curry", "_Regex_test$"]],
  ["_regexMatch", ["_opt"]],
  ["_regexAll", ["RegExp"]],
  ["_Regex_findAll$", ["_regexMatch", "_regexAll"]],
  ["_Regex_findAll", ["_curry", "_Regex_findAll$"]],
  ["_Regex_find$", ["Some", "None", "_regexMatch", "RegExp"]],
  ["_Regex_find", ["_curry", "_Regex_find$"]],
  ["_Regex_replaceWith$", ["_regexMatch", "_regexAll"]],
  ["_Regex_replaceWith", ["_curry", "_Regex_replaceWith$"]],
  ["_Regex_replace$", ["_Regex_replaceWith"]],
  ["_Regex_replace", ["_curry", "_Regex_replace$"]],
  ["_Task_of", ["Ok", "Promise"]],
  ["_Task_fail", ["Err", "Promise"]],
  ["_Task_map$", ["Ok"]],
  ["_Task_map", ["_curry", "_Task_map$"]],
  ["_Task_mapErr$", ["Err"]],
  ["_Task_mapErr", ["_curry", "_Task_mapErr$"]],
  ["_Task_andThen", ["_curry", "_Task_andThen$"]],
  ["_Task_recover", ["_curry", "_Task_recover$"]],
  ["_Task_fromResult", ["Promise"]],
  ["_Task_fromPromise", ["_hostError", "Ok", "Err", "Promise"]],
  ["_Task_match$", ["Ok"]],
  ["_Task_match", ["_curry", "_Task_match$"]],
  ["_Task_delay$", ["Ok", "Promise"]],
  ["_Task_delay", ["_curry", "_Task_delay$"]],
  ["_Task_all", ["Ok", "AbortController", "Array", "Promise"]],
  ["_Task_race", ["AbortController", "Promise"]],
  ["_Task_runWith", ["_curry", "_Task_runWith$"]],
  ["_Task_traverse$", ["_Task_all"]],
  ["_Task_traverse", ["_curry", "_Task_traverse$"]],
]);

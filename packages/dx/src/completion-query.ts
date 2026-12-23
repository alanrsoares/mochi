/**
 * Completion answered by the self-hosted core (ADR 0120): the bootstrap symbol
 * index's scope frames for values, the bootstrap type table for record members
 * and JSX props, and the graph's export origins for `import * as` members.
 * `query/completion.mochi` builds the items (ADR 0240); this file types the
 * buffer, asks the plugins and picks the answer. Node-only.
 */
import { resolve } from "node:path";
import type { CompilerPlugin, CompletionItem, CompletionKind } from "@mochi/compiler/extensions";
import {
  type CompilerGraphCache,
  type CompilerInferResult,
  type CompilerTypeAt,
  inferEntryGraphTypes,
  inferTypesRecoveringSync,
  loadGraph,
  resolveImport,
} from "@mochi/compiler/graph";
import type { Stmt, Ty } from "@mochi/compiler/infer/types";
import { isPreludePath } from "@mochi/compiler/prelude-virtual";
import {
  type AttrTrigger,
  attrTriggerAt,
  componentItems,
  fieldItems,
  identPrefixAt,
  intrinsicItems,
  type MemberTrigger,
  memberItems,
  memberTriggerAt,
  preludeMemberItems,
  type QueryCompletionItem,
  valueItems,
} from "@mochi/compiler/query";
import { spanContainsClosed, tightestHit } from "@mochi/compiler/span";
import { type FileIndex, indexStmts, parseStmts } from "./file-index";
import { indexModule } from "./module-index";

type ReadFile = (path: string) => Promise<string>;

/** `… = r.` / `… = Task.m` without its `.prefix`, so the receiver typechecks alone. */
const withoutMemberSuffix = (src: string, trigger: MemberTrigger): string =>
  src.slice(0, trigger.dotStart) + src.slice(trigger.dotStart + 1 + trigger.prefix.length);

/**
 * Incomplete JSX open tag → replace from `<Tag` through EOF with the bare tag
 * name so typecheck can resolve the component scheme (drops the broken tail;
 * imports / prior lets remain).
 */
const rewriteJsxTagToRef = (src: string, tagStart: number, tag: string): string =>
  `${src.slice(0, tagStart)}${tag}`;

/** `kind` is an open string in the seed; the item builders only write these. */
const toItem = ({ label, kind, detail }: QueryCompletionItem): CompletionItem => ({
  label,
  kind: kind as CompletionKind,
  detail: detail._tag === "Some" ? detail.value : undefined,
});

const toItems = (items: readonly QueryCompletionItem[]): CompletionItem[] => items.map(toItem);

/** The items that start with `prefix`, the first of each label, by name. */
const answer = (items: readonly CompletionItem[], prefix: string): CompletionItem[] => {
  const byLabel = new Map<string, CompletionItem>();
  for (const item of items)
    if (item.label.startsWith(prefix) && !byLabel.has(item.label)) byLabel.set(item.label, item);
  return [...byLabel.values()].toSorted((a, b) => a.label.localeCompare(b.label));
};

/** A recorded type, as the seed builds it. */
const tyOf = (at: CompilerTypeAt): Ty => at.ty as Ty;

/** The tightest recorded type containing `offset`. */
const typeAt = (types: readonly CompilerTypeAt[], offset: number): Ty | null => {
  const hit = tightestHit(types, offset, spanContainsClosed);
  return hit._tag === "Some" ? tyOf(hit.value) : null;
};

/** Namespace members from the prelude table, else null. */
const preludeMembers = (receiver: string): CompletionItem[] | null => {
  const members = preludeMemberItems(receiver);
  return members._tag === "Some" ? toItems(members.value) : null;
};

/** `import * as Alias` members from the frozen graph's export origins. */
const importedNamespaceMembers = async (
  path: string,
  src: string,
  receiver: string,
  readFile: ReadFile,
): Promise<CompletionItem[] | null> => {
  const imported = parseStmts(src)?.find(
    (stmt): stmt is Extract<Stmt, { _tag: "SImportNs" }> =>
      stmt._tag === "SImportNs" && stmt.alias.name === receiver,
  );
  if (!imported) return null;
  const graph = await loadGraph(path, src, readFile);
  if (graph._tag === "Err") return null;
  const targetPath = await resolveImport(path, imported.from);
  const target = graph.value.find((module) => module.path === targetPath);
  return !target
    ? null
    : toItems(
        memberItems(receiver, [...target.origins.values.keys(), ...target.origins.ctors.keys()]),
      );
};

/** A component's props, or the values one accepts; null when `ty` is not a component. */
const propItems = (trigger: AttrTrigger, ty: Ty | null): CompletionItem[] | null => {
  const items = ty && componentItems(trigger, ty);
  return items?._tag === "Some" ? toItems(items.value) : null;
};

/** One file's typed query, recovering past holes; imports bind nothing. */
const inferSingle = (src: string, plugins?: readonly CompilerPlugin[]) => {
  const inferred = inferTypesRecoveringSync(src, plugins);
  return inferred._tag === "Ok" ? inferred.value : null;
};

/** The type at `offset` in `src` typed alone, recovering past holes. */
const singleTypeAt = (src: string, offset: number, plugins?: readonly CompilerPlugin[]) => {
  const inferred = inferSingle(src, plugins);
  return inferred ? typeAt(inferred.types, offset) : null;
};

/** The component's declared type in a typed buffer: its binding's scheme. */
const componentTypeIn = (inferred: CompilerInferResult, tag: string): Ty | null => {
  const scheme = inferred.env.get(tag) as { ty: Ty } | undefined;
  return scheme?.ty ?? null;
};

/** Options for the bootstrap completion path. */
export type CompilerCompleteOptions = {
  /** Caller-owned bootstrap graph memo, valid for one `plugins` list. */
  cache?: CompilerGraphCache;
  /** Self-hosted-core plugins (ADR 0109); omitted means the builtins. */
  plugins?: readonly CompilerPlugin[];
};

/** The first plugin `completeMembers` answer for an opaque receiver (`tw.`). */
const pluginMembers = (
  trigger: MemberTrigger,
  plugins: readonly CompilerPlugin[] | undefined,
): CompletionItem[] => {
  const api = { receiver: trigger.receiver, prefix: trigger.prefix };
  for (const plugin of plugins ?? []) {
    const items = plugin.completeMembers?.(api);
    if (items) return items;
  }
  return [];
};

/**
 * Namespace, then the receiver's record fields (typed with `.prefix` cut),
 * then plugin members when the receiver has no fields.
 */
const membersOf = (
  trigger: MemberTrigger,
  namespace: CompletionItem[] | null,
  receiver: () => Ty | null,
  plugins: readonly CompilerPlugin[] | undefined,
): CompletionItem[] => {
  if (namespace) return namespace;
  const ty = receiver();
  const fields = ty ? toItems(fieldItems(ty)) : [];
  return fields.length > 0 ? fields : pluginMembers(trigger, plugins);
};

/**
 * Props for a component tag: the first candidate type that is a component.
 * Callers order them as `propsRowForTag` in complete.ts does: the tag's use
 * site in the intact buffer, its binding's scheme, then the bare tag reference
 * the incomplete open tag is cut back to. Candidates run lazily, in order.
 */
const jsxItems = (
  trigger: AttrTrigger,
  candidates: readonly (() => Ty | null)[],
): CompletionItem[] => {
  const intrinsic = intrinsicItems(trigger);
  if (intrinsic._tag === "Some") return toItems(intrinsic.value);
  for (const candidate of candidates) {
    const items = propItems(trigger, candidate());
    if (items) return items;
  }
  return [];
};

/** The single-file candidates for a tag's type, in `jsxItems` order. */
const singleTagTypes = (
  src: string,
  trigger: AttrTrigger,
  plugins: readonly CompilerPlugin[] | undefined,
): (() => Ty | null)[] => {
  let direct: CompilerInferResult | null | undefined;
  const typed = () => {
    if (direct === undefined) direct = inferSingle(src, plugins);
    return direct;
  };
  return [
    () => {
      const inferred = typed();
      return inferred && typeAt(inferred.types, trigger.tagStart + 1);
    },
    () => {
      const inferred = typed();
      return inferred && componentTypeIn(inferred, trigger.tag);
    },
    () =>
      singleTypeAt(
        rewriteJsxTagToRef(src, trigger.tagStart, trigger.tag),
        trigger.tagStart + 1,
        plugins,
      ),
  ];
};

const valuesAt = (
  src: string,
  offset: number,
  idx: (stmts: readonly Stmt[]) => FileIndex | null,
): CompletionItem[] => {
  const stmts = parseStmts(src);
  const index = stmts && idx(stmts);
  if (!stmts || !index) return [];
  const locals = index
    .bindingsAt(offset)
    .filter((b) => !isPreludePath(b.def.path))
    .map((b) => b.name);
  return answer(toItems(valueItems([...stmts], locals)), identPrefixAt(src, offset));
};

/** Single-file completion at `offset`; imports resolve nothing. */
export const completeAt = (
  src: string,
  offset: number,
  opts: CompilerCompleteOptions = {},
): CompletionItem[] => {
  const memberHit = memberTriggerAt(src, offset);
  if (memberHit._tag === "Some") {
    const member = memberHit.value;
    return answer(
      membersOf(
        member,
        preludeMembers(member.receiver),
        () => singleTypeAt(withoutMemberSuffix(src, member), member.recvStart, opts.plugins),
        opts.plugins,
      ),
      member.prefix,
    );
  }
  const jsxHit = attrTriggerAt(src, offset);
  if (jsxHit._tag === "Some") {
    const jsx = jsxHit.value;
    return answer(jsxItems(jsx, singleTagTypes(src, jsx, opts.plugins)), jsx.prefix);
  }
  return valuesAt(src, offset, (stmts) => indexStmts("<complete>", stmts));
};

/**
 * The type at `offset` in `src` as the entry of `path`'s import graph. A graph
 * that fails to load or typecheck degrades to the single-file answer.
 */
const graphTypeAt = async (
  path: string,
  src: string,
  offset: number,
  readFile: ReadFile,
  opts: CompilerCompleteOptions,
): Promise<Ty | null> => {
  const inferred = await inferEntryGraphTypes(path, src, readFile, opts.cache, opts.plugins);
  if (inferred._tag === "Err") return singleTypeAt(src, offset, opts.plugins);
  const entryPath = resolve(path);
  const entry = inferred.value.find((module) => module.path === entryPath);
  return entry ? typeAt(entry.types, offset) : null;
};

/**
 * Module-aware completion: imported bindings resolve through the dependency
 * graph, `import * as` members come from its export origins, and record /
 * JSX-prop types from the graph's inference.
 */
export const moduleCompleteAt = async (
  path: string,
  src: string,
  offset: number,
  readFile: ReadFile,
  opts: CompilerCompleteOptions = {},
): Promise<CompletionItem[]> => {
  const memberHit = memberTriggerAt(src, offset);
  if (memberHit._tag === "Some") {
    const member = memberHit.value;
    const namespace =
      preludeMembers(member.receiver) ??
      (await importedNamespaceMembers(path, src, member.receiver, readFile));
    const receiver = namespace
      ? null
      : await graphTypeAt(path, withoutMemberSuffix(src, member), member.recvStart, readFile, opts);
    return answer(
      membersOf(member, namespace, () => receiver, opts.plugins),
      member.prefix,
    );
  }
  const jsxHit = attrTriggerAt(src, offset);
  if (jsxHit._tag === "Some") {
    const jsx = jsxHit.value;
    // An imported component only types through the graph: its use site, then
    // the bare tag reference. The single-file answers cover a graph that
    // cannot type the buffer at all.
    const atUse = await graphTypeAt(path, src, jsx.tagStart + 1, readFile, opts);
    const atRef = propItems(jsx, atUse)
      ? null
      : await graphTypeAt(
          path,
          rewriteJsxTagToRef(src, jsx.tagStart, jsx.tag),
          jsx.tagStart + 1,
          readFile,
          opts,
        );
    return answer(
      jsxItems(jsx, [() => atUse, () => atRef, ...singleTagTypes(src, jsx, opts.plugins)]),
      jsx.prefix,
    );
  }
  const idx = await indexModule(path, src, readFile);
  return valuesAt(src, offset, () => idx);
};

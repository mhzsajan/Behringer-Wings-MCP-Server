import type { ClientPolicy } from "./wing-bridge-safes.js";
import { type NativeNodeDef, type NativeToken } from "./wing-native-codec.js";
export interface NativeNodeEntry {
    id: number;
    parent: number;
    name: string;
    index: number;
    type: NativeNodeDef["type"];
    readOnly: boolean;
}
/**
 * A node's path segment. Seen on a WING Rack (fw 3.1.1): numbered strips (`ch`'s 40 children, `bus`'s
 * 16, a strip's `main` 1..4) have an EMPTY name and are told apart by their index, while sends
 * (`send/1`, `send/MX1`) and everything else are named, with index 0.
 */
export declare function nodeSegment(entry: {
    name: string;
    index: number;
}): string;
export declare class NativeNodeMap {
    private readonly nodes;
    private readonly children;
    private readonly pathCache;
    /** The id the console reports as the parent of the root's children; null until a root listing is seen. */
    rootId: number | null;
    get size(): number;
    clear(): void;
    learn(def: NativeNodeDef): void;
    /** Records that `parentId`'s children were listed in full (a definition request ended). */
    markComplete(parentId: number, isRoot?: boolean): void;
    isComplete(parentId: number): boolean;
    get(id: number): NativeNodeEntry | undefined;
    childrenOf(parentId: number): NativeNodeEntry[];
    child(parentId: number, step: {
        name: string;
    } | {
        index: number;
    }): number | null;
    /** "/ch/5/fdr", or null when the chain up to the root is not known. */
    pathOf(id: number): string | null;
    idOf(path: string): number | null;
    /** Drops what is known under `id` (not `id` itself): its children get listed again on the next walk. */
    forgetBelow(id: number): void;
    private childList;
}
/** Thrown when a walk target names a node the console does not have: the safes cannot be placed. */
export declare class NodeMapTargetError extends Error {
}
/**
 * Lists a node's children: `"root"` is the tree root (0xda 0xdd), otherwise 0xd7 id 0xdd. Resolves
 * only once the listing really ended (the console's 0xde); a listing cut short (timeout, dropped
 * connection) must reject: the walk marks a resolved list complete, and a partial list marked complete
 * would let writes to the nodes it misses through as "unmapped".
 */
export type DefinitionRequester = (target: number | "root") => Promise<NativeNodeDef[]>;
/**
 * Walks just enough of the tree to resolve every node matching `patterns` ("/ch/5/**",
 * "/ch/*\/send/3/**", "/io/in/LCL/4/**"): the child lists of every node on the way down, complete,
 * and the whole subtree under a trailing "**". Already-complete lists are not asked for again.
 * Returns how many definition requests it sent.
 *
 * Fails closed: a literal segment that matches nothing (after a `*`, at least one branch must match)
 * throws NodeMapTargetError rather than leaving a protected subtree unmapped — an unmapped node
 * counts as "outside every safe", so a naming mismatch would otherwise let writes through.
 */
export declare function walkNodeMap(map: NativeNodeMap, request: DefinitionRequester, patterns: string[]): Promise<number>;
/**
 * Where a tablet's "current node" is. Anchored by `0xd7 id` or `0xda` (root); relative steps
 * (index, name, up) are resolved through the map when it can, and otherwise kept as the exact bytes
 * the tablet sent, so the position can always be replayed upstream even when it cannot be named.
 */
export declare class NativePosition {
    private readonly map;
    private anchor;
    private steps;
    /** The node id, when known. */
    id: number | null;
    /** True once a relative step could not be resolved: `id` is then unknown. */
    unresolved: boolean;
    constructor(map: NativeNodeMap);
    /** Applies a navigation token; returns false for any other token. */
    apply(token: NativeToken): boolean;
    /** Bytes that put another connection on the same node. */
    replay(): Buffer;
    /** A stable key for comparing positions. */
    key(): string;
}
export type NativeWriteVerdict = {
    allow: true;
    path: string | null;
} | {
    allow: false;
    reason: string;
    path: string | null;
};
/**
 * Whether a write on `position` may reach the console, under the writing client's policy. Fail-closed:
 * - the client is still being identified (`policy` null) -> blocked;
 * - anything is restricted but the map of the relevant subtrees is not complete yet -> blocked;
 * - the position could not be resolved (relative steps the map cannot follow) -> blocked;
 * - the node is known: the policy decides on its path;
 * - the node is unknown: under safes, the protected subtrees and every node above them are fully
 *   listed, so an unknown id is outside them -> allowed, unless part of the map is stale (a model
 *   change renumbered nodes and the re-walk has not finished); under an allow-list -> blocked.
 */
export declare function nativeWriteVerdict(opts: {
    map: NativeNodeMap;
    position: NativePosition;
    policy: ClientPolicy | null;
    mapReady: boolean;
    mapStale: boolean;
}): NativeWriteVerdict;

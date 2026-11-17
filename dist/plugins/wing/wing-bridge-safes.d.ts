import type { BridgeProfile, BridgeSafes } from "./wing-config.js";
/**
 * Which console paths a bridged client may not write, given the strips marked safe. Pure: the
 * input sources come in through `sourceLookup`, so this file never talks to the console.
 *
 * Sends belong to their destination. A channel safe protects the strip and the physical input it
 * is patched from, but not its sends or main assigns: those are the mix of whoever owns the bus. A
 * bus, main or matrix safe protects what comes *into* it from every strip, and not its own outgoing
 * sends, for the same reason. Each row below is one declarative rule; changing a default is a
 * one-line change here.
 *
 * Every ambiguity resolves toward protecting: a path the rules cannot place (an unknown source, a
 * write on a branch above a protected node, a relative bulk-set key) is refused.
 */
export declare const SAFE_KINDS: readonly ["ch", "aux", "bus", "main", "mtx", "dca"];
export type SafeKind = (typeof SAFE_KINDS)[number];
export interface SourceRef {
    group: string;
    index: number;
}
/** A channel or aux's Main and Alt input. `null` for a slot patched to nothing. */
export interface StripSources {
    main: SourceRef | null;
    alt: SourceRef | null;
}
/** `undefined` while a strip's patch is not known yet: every input source is then protected. */
export type SourceLookup = (kind: "ch" | "aux", index: number) => StripSources | undefined;
export interface SafeRulesOptions {
    /** While any strip is safe, also protect scene recall (`/$ctl/lib`) and `/cfg`. */
    protectGlobal?: boolean;
}
export interface SafeRules {
    /** The safe that protects `path` ("ch 5", "bus 16 (incoming send)", ...), or null when writable. */
    protectedBy(path: string): string | null;
    isProtectedPath(path: string): boolean;
    /**
     * The roots of every protected subtree, as OSC paths with `*` for any index — what the native
     * proxy's node map covers (see walkPatterns for what it actually walks).
     */
    walkTargets(): string[];
    /**
     * The same subtrees spelled for `walkNodeMap`: alternatives expanded ("/*\/*\/send/16" becomes
     * "/ch/*\/send/16/**", "/aux/*\/send/16/**", "/bus/*\/send/16/**"), so the walk lists only the
     * branches a rule can reach.
     */
    walkPatterns(): string[];
    /** False while a safe channel/aux's input patch is unknown (so all of `/io/in` is protected). */
    readonly sourcesReady: boolean;
    /** True when nothing is safe: every write passes. */
    readonly empty: boolean;
}
/**
 * `/%9000/CH/01//$fdr` -> ["ch", "1", "fdr"]: the reply-port prefix and empty segments dropped,
 * lowercased, a leading `$` (shadow address) dropped, and leading zeros of a number removed. The
 * console is lenient about some of these, so treating them as the same node errs toward protecting.
 */
export declare function normalizeBridgePath(path: string): string[];
export declare function buildSafeRules(safes: BridgeSafes, sourceLookup: SourceLookup, opts?: SafeRulesOptions): SafeRules;
export declare function countSafes(safes: BridgeSafes): number;
/** What one client may write. Reads always pass. */
export interface ClientPolicy {
    /** The matching profile's name, or null for the global safes. */
    readonly profile: string | null;
    /** True when nothing is restricted for this client: every write passes. */
    readonly empty: boolean;
    /** Why a write to `path` is refused, or null when it may pass. */
    refusalFor(path: string): string | null;
    /**
     * May a node the native map does not know be written? Yes under safes (every protected subtree is
     * mapped, so an unknown node is outside them); no under an allow-list (only mapped, allowed nodes
     * are writable).
     */
    readonly allowsUnmapped: boolean;
    /** Subtrees the native node map must cover for this policy (see SafeRules.walkPatterns). */
    walkPatterns(): string[];
}
export declare function policyFromRules(rules: SafeRules, profile?: string | null): ClientPolicy;
/**
 * The FX slots inserted in a bus/main/matrix (`/bus/N/preins/ins` = "FX3" -> 3), or undefined while
 * not known: then none of its FX is writable.
 */
export type InsertLookup = (kind: "bus" | "main" | "mtx", index: number) => number[] | undefined;
export interface GlobalSafesOptions extends SafeRulesOptions {
    /** "blacklist" (default): the strips listed are protected. "whitelist": only they are writable. */
    mode?: "blacklist" | "whitelist";
    /** Reach of a whitelist, as for a profile: "mix" (default) or "full". */
    scope?: "mix" | "full";
}
/**
 * What a device no profile matches may write. As a blacklist, the safe rules above; as a whitelist,
 * everything is read-only except the strips listed (under `scope`, like an "allow" profile).
 */
export declare function buildGlobalPolicy(safes: BridgeSafes, sourceLookup: SourceLookup, opts?: GlobalSafesOptions, insertLookup?: InsertLookup): ClientPolicy;
/**
 * The policy for a client a device profile matched.
 * - "safes": the global policy, plus the profile's own safe strips.
 * - "allow": everything is read-only for the device except what the profile lists. With
 *   `applyGlobal` (default) the global policy must allow a write too; without it, the profile's list
 *   wins — the setup where every bus is safe for unknown devices and each musician's tablet is given
 *   its own. Nothing outside the list is writable either way, global protection (scenes, /cfg)
 *   included, so the device is never freer than an unknown one except on what it was given.
 */
export declare function buildClientPolicy(profile: BridgeProfile, global: ClientPolicy, sourceLookup: SourceLookup, opts?: SafeRulesOptions, insertLookup?: InsertLookup): ClientPolicy;

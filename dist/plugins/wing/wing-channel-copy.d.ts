import type { WingPluginContext } from "./wing-plugin.js";
export declare const CHANNEL_SCOPES: readonly ["source", "preamp", "name", "color", "icon", "filters", "gate", "eq", "dyn", "inserts", "fader", "pan", "mute", "sends", "mains", "dcaTags", "muteGroups", "all"];
export type ChannelScope = (typeof CHANNEL_SCOPES)[number];
type Dump = Record<string, string | number>;
/** What `target` becomes when it takes `source`'s values for `scopes`, in dump (= wire) order. */
export declare function planTransfer(source: Dump, target: Dump, scopes: readonly ChannelScope[]): Record<string, number | string>;
export interface KeyDiff {
    key: string;
    current: number | string | null;
    next: number | string;
}
export interface Reference {
    path: string;
    current: string | number;
    next: string | number;
    what: string;
}
/**
 * Everything elsewhere on the console that names channel `a` or `b`, and what it becomes once the
 * two trade places: user signals 1-24 tapping either strip, and every channel's gate/dyn sidechain
 * source (`CH.n`).
 */
export declare function findSwapReferences(ctx: WingPluginContext, kind: "ch" | "aux", a: number, b: number): Promise<Reference[]>;
export interface TransferResult {
    strip: string;
    planned: number;
    changed: KeyDiff[];
    mismatches: {
        key: string;
        expected: number | string;
        stored: number | string | null;
    }[];
    status: string;
}
export interface TransferOptions {
    scopes: readonly ChannelScope[];
    dryRun?: boolean;
    /** Mute both strips while writing, then restore. */
    muteDuring?: boolean;
    /** Swap only: re-point user signals and sidechains that named either strip. Default true. */
    updateReferences?: boolean;
}
export interface TransferReport {
    mode: "copy" | "swap";
    dryRun: boolean;
    ok: boolean;
    strips: TransferResult[];
    references: Reference[];
    referencesUpdated: boolean;
    /** Present on a dry run: per strip, the keys that would change. */
    diffs?: Record<string, KeyDiff[]>;
    warnings: string[];
}
export declare function transferChannel(ctx: WingPluginContext, kind: "ch" | "aux", mode: "copy" | "swap", a: number, b: number, opts: TransferOptions): Promise<TransferReport>;
export {};

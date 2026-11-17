import type { WingPluginContext } from "./wing-plugin.js";
/**
 * The console I/O groups that are real, addressable input sources (`/io/in/<group>/<n>`, each with
 * a name/color/icon/mode). A strip's `in/conn/grp` can also be OFF or an internal BUS/MAIN/MTX tap,
 * which have no such node.
 */
export declare const SOURCE_GROUPS: readonly ["LCL", "AUX", "A", "B", "C", "SC", "USB", "CRD", "MOD", "PLAY", "AES", "USR", "OSC"];
export declare function isSourceGroup(group: string): boolean;
/** Strip families that carry a name/color/icon, as addressed on the wire. */
export declare const STRIP_KINDS: readonly ["ch", "aux", "bus", "main", "mtx", "dca", "mgrp"];
export type StripKind = (typeof STRIP_KINDS)[number];
export declare const STRIP_KIND_COUNTS: Record<StripKind, number>;
/** Only these have an input connection (`in/conn/*`) and a `clink` to it. */
export declare const KINDS_WITH_INPUT: readonly StripKind[];
export declare function stripPath(kind: StripKind, index: number, suffix?: string): string;
/**
 * Where a strip's input is patched, decoded the way the console shows it.
 *
 * Stereo, verified against real hardware (2026-09-25): a stereo source is one of an odd/even pair
 * whose two members are both `mode=ST` (A9 and A10 on the test console). A strip can be patched to
 * either member — `in/conn/in` stores whichever was written (10, say) and the strip is stereo
 * (`in/set/$mode=ST`) either way — while the console shows the pair, "9/10". So `index` here is the
 * pair's first member, as displayed, and the stored value is kept separately as `storedIndex`
 * (which is what to write back to reproduce the exact same patch).
 */
export interface SourceRef {
    group: string;
    /** As the console displays it: the first member of a stereo pair. */
    index: number;
    /** What `in/conn/in` actually holds. Differs from `index` only for the even member of a pair. */
    storedIndex: number;
    stereo: boolean;
    /** "M", "ST" or "M/S" — the source's own mode. */
    mode: string | null;
    pair?: [number, number];
    /** "A9-10", "LCL5", "USR14". */
    label: string;
}
export declare function describeSourceRef(group: string, storedIndex: number, mode: string | null): SourceRef;
export interface Identity {
    name: string;
    col: number;
    colorName: string | undefined;
    icon: number;
    iconName: string | undefined;
}
export interface SourceIdentity extends Identity {
    group: string;
    index: number;
    mode: string | null;
    gain: number | null;
    phantom48v: boolean | null;
    mute: boolean | null;
    polarityInverted: boolean | null;
}
/** One dump of `/io/in/<group>/<n>` — about a dozen keys, one round trip. */
export declare function readSourceIdentity(ctx: WingPluginContext, group: string, index: number): Promise<SourceIdentity>;
export interface StripIdentity {
    kind: StripKind;
    index: number;
    /** The strip's own name/col/icon leaves. */
    own: Identity;
    /**
     * What the console surface shows: the strip's `$name`/`$col`/`$icon` shadows, which the console
     * itself resolves — verified against real hardware that with `clink=1` they switch to the
     * connected source's name/color/icon (and follow a rename or re-patch of it), and back to the
     * strip's own with `clink=0`. DCAs and mute groups have no shadows; theirs is their own.
     */
    effective: Identity;
    /**
     * `clink` — "link customization to source". Not `in/set/srcauto`: per the protocol reference that
     * is the "input auto source switch", unrelated to naming, and a strip can have srcauto=1 while
     * showing its own name.
     */
    nameLinkedToSource: boolean;
    source: (SourceRef & {
        identity: SourceIdentity | null;
    }) | null;
    altSource: SourceRef | null;
}
export interface FlatStripIdentity {
    effectiveName: string;
    ownName: string;
    sourceName: string | null;
    effectiveCol: number;
    effectiveColorName: string | undefined;
    ownCol: number;
    sourceCol: number | null;
    effectiveIcon: number;
    effectiveIconName: string | undefined;
    ownIcon: number;
    sourceIcon: number | null;
    nameLinkedToSource: boolean;
    source: {
        group: string;
        index: number;
        storedIndex: number;
        stereo: boolean;
        pair: [number, number] | undefined;
        label: string;
    } | null;
}
/** Compact, flat form for summaries: own/source/effective side by side. */
export declare function flattenIdentity(id: StripIdentity): FlatStripIdentity;
/**
 * Everything about a strip's identity in one place: own vs effective name/color/icon, whether it is
 * linked to its source, and where its input comes from (with the source's own identity). One dump
 * of the strip, three shadow reads, and one dump of the source.
 */
export declare function readStripIdentity(ctx: WingPluginContext, kind: StripKind, index: number, 
/** The strip's dump, when the caller already has it. */
dump?: Record<string, string | number>): Promise<StripIdentity>;

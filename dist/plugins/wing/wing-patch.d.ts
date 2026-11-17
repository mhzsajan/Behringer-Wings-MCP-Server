import type { WingBoxMap } from "./wing-config.js";
import { type SourceIdentity, type SourceRef } from "./wing-identity.js";
import type { WingPluginContext } from "./wing-plugin.js";
/**
 * Internal taps a strip input or an output can be fed from. Verified against real hardware
 * (2026-09-25): each is numbered in L/R pairs — `/io/in/$BUS/7` and `/8` both carry bus 4's name
 * ("Karina"), `$BUS/1`-`2` bus 1's — so tap n is strip ⌈n/2⌉, left when n is odd. `$SEND` pairs are
 * the FX sends ("FX SEND 1" on 1-2), `$MON` pairs the monitor outs (1-2 PHONES, 3-4 SPEAKERS).
 */
export declare const TAP_GROUPS: Record<string, {
    strip: string;
    count: number;
}>;
export interface TapSignal {
    strip: string;
    stripIndex: number;
    side: "L" | "R";
}
export declare function decodeTap(group: string, rawIn: number): TapSignal | null;
/** Memoizes source/tap name lookups for the duration of one listing. */
declare class NameLookup {
    private readonly ctx;
    private readonly sources;
    private readonly taps;
    private readonly stripColors;
    constructor(ctx: WingPluginContext);
    source(group: string, index: number): Promise<SourceIdentity | null>;
    /** `/io/in/$BUS/7` etc. carry the tapped strip's name — cheaper than resolving the strip. */
    tap(group: string, index: number): Promise<string | null>;
    /** The tapped strip's own colour index (1-18): the console shows an output in it. Bus, main and matrix only. */
    stripColor(strip: string, index: number): Promise<number | null>;
}
/** Number of ports/entries in an I/O group, discovered live (it varies by model: LCL is 24 on a Rack). */
export declare function ioGroupCount(ctx: WingPluginContext, direction: "in" | "out", group: string): Promise<number>;
/** Which physical box connector a port of an I/O group is, per the configured box map. */
export declare function boxPortFor(boxMap: WingBoxMap, group: string, port: number): {
    device: string;
    devicePort: number;
    model?: string;
} | null;
export interface SourceListEntry extends SourceIdentity {
    /** "M", "ST" or "M/S"; for a stereo pair, the pair it belongs to. */
    pair?: [number, number];
    box?: {
        device: string;
        devicePort: number;
        model?: string;
    } | null;
}
export declare function listSources(ctx: WingPluginContext, group: string, from?: number, to?: number): Promise<SourceListEntry[]>;
export interface UserSignalLink {
    /** "strip" for user signals 1-24, "source" for user patches 25-56, "off" when unassigned. */
    kind: "strip" | "source" | "off";
    group?: string;
    index?: number;
    /** Strip links only. */
    tap?: string;
    lr?: string;
    /** The linked strip's effective name, or the linked source's name. */
    targetName?: string;
    /** "CH7", "LCL5". */
    label?: string;
}
export interface UserSignal {
    index: number;
    /** User signals (1-24) take a strip; user patches (25-56) take a physical source. */
    range: "signal" | "patch";
    name: string;
    col: number;
    colorName: string | undefined;
    icon: number;
    iconName: string | undefined;
    mode: string;
    mute: boolean;
    polarityInverted: boolean;
    link: UserSignalLink;
}
export declare const USER_SIGNAL_COUNT = 56;
/** Protocol reference: "1-24 are User Signals, 25-56 are User Patches". */
export declare const USER_SIGNAL_STRIP_RANGE_MAX = 24;
export declare function readUserSignal(ctx: WingPluginContext, index: number, lookup?: NameLookup): Promise<UserSignal>;
export declare function listUserSignals(ctx: WingPluginContext, from?: number, to?: number): Promise<UserSignal[]>;
export interface InputPatchRow {
    strip: "ch" | "aux";
    index: number;
    effectiveName: string;
    ownName: string;
    nameLinkedToSource: boolean;
    source: (SourceRef & {
        sourceName: string | null;
        phantom48v: boolean | null;
        gain: number | null;
        box?: {
            device: string;
            devicePort: number;
            model?: string;
        } | null;
    }) | {
        group: string;
        index: number;
        label: string;
        tap: TapSignal | null;
        tapName: string | null;
    } | null;
    altSource: SourceRef | null;
}
export declare function readInputPatch(ctx: WingPluginContext, strips: "ch" | "aux" | "all"): Promise<InputPatchRow[]>;
export interface OutputPatchRow {
    group: string;
    port: number;
    box: {
        device: string;
        devicePort: number;
        model?: string;
    } | null;
    signal: {
        kind: "off";
    } | {
        kind: "tap";
        group: string;
        rawIn: number;
        strip: string;
        stripIndex: number;
        side: "L" | "R";
        stripName: string | null;
        col?: number | null;
    } | {
        kind: "source";
        group: string;
        rawIn: number;
        sourceName: string | null;
        mode: string | null;
        label: string;
        col?: number | null;
    };
}
export declare function readOutputPatch(ctx: WingPluginContext, group: string, from?: number, to?: number): Promise<OutputPatchRow[]>;
export declare function describeOutputSignal(signal: OutputPatchRow["signal"]): string;
export interface PatchData {
    inputs: InputPatchRow[];
    outputs: OutputPatchRow[];
    userSignals: UserSignal[];
    sources: SourceListEntry[];
    boxMap: WingBoxMap;
}
export interface CollectPatchOptions {
    /** Merged over the saved box map for this call only. */
    boxes?: WingBoxMap;
    /** Default: every output group on the console. */
    outputGroups?: string[];
    /** Keep unpatched outputs, unused user signals/channels and unnamed sources. */
    includeUnused?: boolean;
    /** Source groups to list in full even if no channel uses them (a stage box's whole port range). */
    extraSourceGroups?: string[];
}
export declare function collectPatch(ctx: WingPluginContext, opts?: CollectPatchOptions): Promise<PatchData>;
export {};

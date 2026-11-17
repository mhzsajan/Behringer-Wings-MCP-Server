import type { WingBoxMap } from "../wing-config.js";
import { type DeviceSpec } from "./device-catalog.js";
/** `AES50-A` -> `A`, `StageConnect` -> `SC`, upper case: one spelling per console group. */
export declare function normalizeGroupKey(key: string): string;
/** The same map with canonical group keys (two spellings of one group are merged) and feed groups. */
export declare function normalizeBoxMap(map: WingBoxMap): WingBoxMap;
/** JSON with sorted keys: two maps that differ only in key order compare equal. */
export declare function stableStringify(value: unknown): string;
/** How many ports each console group has: what a box range may not go beyond. */
export declare const GROUP_PORT_LIMIT: Record<string, number>;
/** Channels a box of this kind takes on the console (0: it takes none, a personal mixer plays a feed). */
export declare function specSize(spec: DeviceSpec): number;
/** What the box-map editor needs to size a box: the catalogue without its code. */
export declare function catalogForEditor(catalog: readonly DeviceSpec[]): {
    id: string;
    label: string;
    kind: DeviceSpec["kind"];
    size: number;
    ins: number;
    outs: number;
    fixedStart?: number;
    outModes: boolean;
    match: {
        source: string;
        flags: string;
    };
}[];
/**
 * The reasons a box map cannot be right: a range beyond the ports of its group (A/B/C have 48, StageConnect
 * 32, an expansion card 64, the local ports 24), a box with more channels than its model has (a DL8 on
 * eight ports at most), a personal mixer playing more than 16 tracks. Shorter ranges are allowed: the
 * sheet draws a known box whole. Empty when the map is sound.
 */
export declare function validateBoxMap(map: WingBoxMap): string[];

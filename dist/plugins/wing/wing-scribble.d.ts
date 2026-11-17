import type { WingBulkSetResult } from "./wing-osc-client.js";
import { type StripType } from "./wing-node-paths.js";
import type { WingPluginContext } from "./wing-plugin.js";
/**
 * Scribble strip identity — `led` (scribble light on/off), `col` (palette color), and `icon` — is
 * already catalogued in wing-param-catalog.ts as individual leaves for wing_get/wing_set, but never
 * exposed as one validated call. Verified against docs/WING_Remote-Protocols-3.1-03.pdf that every
 * strip type carries all three EXCEPT mutegroup, which only has `name`/`mute` — no scribble light,
 * color, or icon field at all.
 */
export type ScribbleStripType = Exclude<StripType, "mutegroup">;
export declare const SCRIBBLE_STRIP_TYPES: readonly ScribbleStripType[];
export interface ScribbleStatus {
    type: ScribbleStripType;
    index: number;
    led: number;
    col: number;
    colorName: string | undefined;
    icon: number;
    iconName: string | undefined;
}
/** Reads a strip's scribble light on/off, color, and icon in one call. */
export declare function getScribble(ctx: WingPluginContext, type: ScribbleStripType, index: number): Promise<ScribbleStatus>;
/**
 * Shared 1..18 `col` / 0..999 `icon` range guard. Used by `setScribble` (strips) and
 * `setSourceProps` (physical inputs, wing-source.ts) so the two paths reject the same
 * out-of-range values with the same message.
 */
export declare function assertColIconInRange(col?: number, icon?: number): void;
export interface SetScribbleOptions {
    type: ScribbleStripType;
    index: number;
    led?: number;
    col?: number;
    icon?: number;
}
export interface ScribbleAck {
    type: ScribbleStripType;
    index: number;
    ack: WingBulkSetResult;
}
/** Sets any subset of a strip's scribble light on/off, color, and icon in a single bulk-set call. */
export declare function setScribble(ctx: WingPluginContext, opts: SetScribbleOptions): Promise<ScribbleAck>;

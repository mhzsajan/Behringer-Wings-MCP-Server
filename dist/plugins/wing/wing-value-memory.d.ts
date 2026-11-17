import type { WingPluginContext } from "./wing-plugin.js";
interface WingAck {
    status: string;
    ok: boolean;
    raw: string;
}
export interface StoredValue {
    path: string;
    value: number | string;
}
/** Reads a leaf's current value and remembers it as this path's checkpoint. */
export declare function storeValue(ctx: WingPluginContext, path: string): Promise<StoredValue>;
export interface RestoreValueResult {
    path: string;
    value: number | string;
    ack: WingAck;
}
/** Writes back the value last remembered for this path via `storeValue`. */
export declare function restoreValue(ctx: WingPluginContext, path: string): Promise<RestoreValueResult>;
export interface AdjustValueResult {
    path: string;
    oldValue: number;
    newValue: number;
    clamped: boolean;
    ack: WingAck;
}
/**
 * Nudges a numeric leaf by `delta`, clamped to the console's own describe()-reported min/max for
 * that node when available — a leaf whose describe() reply doesn't parse (or has no range) is
 * written unclamped, relying on the console's own ack to reject a genuinely invalid value.
 * Remembers the pre-adjust value so `undoLastAdjust` can revert exactly this one step.
 *
 * describe() is called on the leaf's PARENT block (e.g. `/ch/1` for `/ch/1/fdr`), not the bare leaf
 * itself — describe() on a bare leaf genuinely fails on real hardware (confirmed live), the same
 * quirk wing-auto-compress.ts/wing-auto-gate.ts already work around by describing a block path and
 * picking out the one param they need by key. Describing the leaf itself here would make `param`
 * always undefined on real hardware and silently disable clamping entirely.
 */
export declare function adjustValueByDelta(ctx: WingPluginContext, path: string, delta: number): Promise<AdjustValueResult>;
export interface UndoAdjustResult {
    path: string;
    value: number | string;
    ack: WingAck;
}
/** Reverts the single most recent `adjustValueByDelta` call for this path. */
export declare function undoLastAdjust(ctx: WingPluginContext, path: string): Promise<UndoAdjustResult>;
export {};

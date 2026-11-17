import { type StripType } from "./wing-node-paths.js";
import type { WingPluginContext } from "./wing-plugin.js";
/**
 * Channel/aux delay lives under `in/set/dly*` (it's part of the input stage), while bus/main/matrix
 * delay is its own `dly/*` node on the output — genuinely two different node shapes in the protocol
 * reference, not one builder with an optional suffix. `delayBaseNode`/`delayFieldKeys` below pick
 * the right one per type.
 */
export type DelayStripType = Extract<StripType, "channel" | "aux" | "bus" | "main" | "matrix">;
export declare const DELAY_STRIP_TYPES: readonly DelayStripType[];
/** M(eters), FT(feet), MS(milliseconds), SMP(samples) — the unit `value` below is expressed in. */
export declare const DELAY_MODES: readonly ["M", "FT", "MS", "SMP"];
export type DelayMode = (typeof DELAY_MODES)[number];
export interface DelayStatus {
    type: DelayStripType;
    index: number;
    on: boolean;
    mode: DelayMode;
    value: number;
}
/**
 * Reads a strip's delay on/off, unit (mode), and value. `value`'s valid range depends on `mode` —
 * the protocol reference documents 0..150 for M(eters), 0.5..500 for FT/MS, 16..500 for SMP — this
 * doesn't clamp client-side, the console's own ack on `setDelay` reports rejection.
 */
export declare function getDelay(ctx: WingPluginContext, type: DelayStripType, index: number): Promise<DelayStatus>;
export interface SetDelayOptions {
    type: DelayStripType;
    index: number;
    on?: boolean;
    mode?: DelayMode;
    /** Raw delay amount in whatever unit `mode` selects (or the strip's current mode if omitted). */
    value?: number;
}
export interface DelayAck {
    type: DelayStripType;
    index: number;
    ack: {
        status: string;
        ok: boolean;
        raw: string;
    };
}
/** Sets a strip's delay on/off, unit (mode), and/or value — any subset of the three. */
export declare function setDelay(ctx: WingPluginContext, opts: SetDelayOptions): Promise<DelayAck>;

import type { WingPluginContext } from "./wing-plugin.js";
/**
 * Auto Gate: measures a dynamics-processing slot's own detector ("key") level against real program
 * material to work out a sensible gate threshold automatically, instead of the caller having to guess
 * one — the console has no such "auto" mode of its own (same gap `wing-autogain.ts`/
 * `wing-auto-compress.ts` fill for other dynamics controls). Samples the slot's "key" field — what
 * THIS gate's own detector sees, post-sidechain-filter if any, the same reference a person tuning a
 * gate by watching its meter would use — over a window, splits the resulting distribution into a
 * "noise floor" (a low percentile — the quiet moments: room tone, bleed, breath) and a "signal peak"
 * (a high percentile — the loud moments: the actual wanted signal), and sets the threshold
 * `marginDb` above the noise floor so the gate opens for real signal and stays shut during
 * quiet/bleed. "gate" and "dyn" are both generic dynamics-processing slots on this console (see
 * wing-auto-compress.ts's header for why) — `block` picks which to drive, defaulting to "gate" (the
 * conventional placement), but a gate/ducker-type model loaded into "dyn" works identically. Not
 * every model has a settable "thr" field (see wing-auto-compress.ts's same check) — this fails
 * clearly, naming the model and listing its real parameters, rather than guessing.
 */
export type AutoGateType = "channel" | "aux" | "bus" | "main" | "matrix";
export type AutoGateBlock = "gate" | "dyn";
/** Gives the console a moment to start applying the new threshold before any caller re-samples. */
export declare const AUTO_GATE_SETTLE_MS = 200;
export interface AutoGateOptions {
    type: AutoGateType;
    index: number;
    /** Which dynamics-processing slot to drive — defaults to "gate", the conventional placement, but
     * "dyn" is equally valid if that's where a gate/ducker-type model is loaded. */
    block?: AutoGateBlock;
    /** dB above the measured noise floor to place the new threshold. Defaults to 6dB. */
    marginDb?: number;
    sampleMs?: number;
    /** Cancels the run during the sampling window — see long-running.ts. Without it a cancelled
     * request keeps measuring for the rest of a window up to 20s long. */
    signal?: AbortSignal;
}
export interface AutoGateResult {
    type: AutoGateType;
    index: number;
    block: AutoGateBlock;
    model: string | undefined;
    wasOn: boolean;
    measured: {
        noiseFloorDb: number;
        signalPeakDb: number;
        marginDb: number;
        sampleCount: number;
        sampleMs: number;
    };
    threshold: {
        old: number;
        new: number;
        clamped: boolean;
    };
    ack: {
        status: string;
        ok: boolean;
        raw: string;
    };
}
/**
 * Throws `WingUnavailableError`/`WingValueError` on failure — nothing is changed on the console
 * unless a confident threshold was actually computed and successfully written.
 */
export declare function runAutoGate(ctx: WingPluginContext, opts: AutoGateOptions): Promise<AutoGateResult>;

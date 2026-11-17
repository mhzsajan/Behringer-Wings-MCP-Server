import { type ProgressReporter } from "./long-running.js";
import { type CurvePoint, type CutSlope, type PeqBand } from "./wing-eq-math.js";
import { type InsertSlot } from "./wing-insert.js";
import { type MicOrientation } from "./wing-mic-calibration-store.js";
import type { WingPluginContext } from "./wing-plugin.js";
import { type WingDescribeParam } from "./wing-value-codec.js";
/**
 * Auto-EQ balance: pink noise is played through the system, a measurement mic sits on a channel, and
 * the console's single RTA is pointed first at a zone strip's input (the electrical noise — the
 * reference) and then at the mic. Their difference is the speaker+room transfer function, so the
 * noise source's own colour and the RTA's weighting cancel out. Each zone (a matrix, bus or main
 * feeding FOH, SUB, fills, wedges...) receives the part of the correction inside its own frequency
 * range, written to a 31-band GEQ insert when one exists or can be installed, else fitted onto the
 * strip's 8-band native EQ (L, 1-6, H — L/H as shelf, bell or cut). Optional low/high cuts go on L/H.
 * A measurement-mic calibration (a saved mic or a one-off curve) is subtracted from the mic readings.
 */
export declare const AUTO_EQ_STRIP_TYPES: readonly ["bus", "main", "matrix"];
export type AutoEqStripType = (typeof AUTO_EQ_STRIP_TYPES)[number];
export type AutoEqKind = "auto" | "geq" | "peq";
export type AutoEqStopReason = "converged" | "limits-reached" | "max-iterations" | "preview";
export interface AutoEqCut {
    hz: number;
    slope: CutSlope;
}
export interface AutoEqZone {
    type: AutoEqStripType;
    index: number;
    /** Inclusive lower bound, compared against the ISO nominal band label. */
    fromHz: number;
    /** Exclusive upper bound. */
    toHz: number;
    eq?: AutoEqKind;
    fxSlot?: number;
    /** Written to the strip's native low band (e.g. a wedge's LR24 at 100 Hz); bands it cuts are left uncorrected. */
    lowCut?: AutoEqCut;
    highCut?: AutoEqCut;
}
export interface AutoEqBalanceOptions {
    micChannel: number;
    zones: AutoEqZone[];
    targetCurve?: CurvePoint[];
    maxBoostDb?: number;
    maxCutDb?: number;
    iterations?: number;
    sampleMs?: number;
    settleMs?: number;
    apply?: boolean;
    /** Cancels the run between rounds and during each capture — see long-running.ts. */
    signal?: AbortSignal;
    /** Called once per measure-then-correct round. */
    onProgress?: ProgressReporter;
    /** A saved mic (wing_mic_calibration_save): its curve is subtracted from what the mic measures. */
    micCalibration?: {
        name: string;
        orientation?: MicOrientation;
    };
    /** A one-off mic calibration curve ({hz, db} = the mic's own deviation), instead of a saved mic. */
    micCalibrationCurve?: CurvePoint[];
}
/** The mic calibration applied to the mic readings (name/orientation null for a one-off curve). */
export interface AutoEqMicCalibrationInfo {
    name: string | null;
    orientation: MicOrientation | null;
    pointCount: number;
    minHz: number;
    maxHz: number;
}
export interface AutoEqGeqBandChange {
    hz: number;
    old: number;
    new: number;
    clamped: boolean;
}
/** A native EQ low/high band: `type` is the console's leq/heq value (PEQ, SHV, or a cut slope). */
export interface AutoEqNativeSide {
    type: string;
    f: number;
    g: number;
    q: number;
}
export interface AutoEqNativeEq {
    bands: PeqBand[];
    low: AutoEqNativeSide;
    high: AutoEqNativeSide;
}
export interface AutoEqZoneResult {
    type: AutoEqStripType;
    index: number;
    fromHz: number;
    toHz: number;
    eqKind: "geq" | "peq";
    fallbackReason?: string;
    fxSlot?: number;
    insert?: {
        slot: InsertSlot;
        installed: boolean;
        turnedOn: boolean;
    };
    geqBands?: AutoEqGeqBandChange[];
    peq?: {
        old: AutoEqNativeEq;
        new: AutoEqNativeEq;
    };
    /** Cuts in effect on the strip's native EQ (requested, or already set on the console). */
    cuts: {
        low: AutoEqCut | null;
        high: AutoEqCut | null;
    };
    nativeEqTurnedOn: boolean;
}
export interface AutoEqBalanceResult {
    micChannel: number;
    applied: boolean;
    frequenciesHz: number[];
    target: number[];
    /** Normalised mic-minus-reference response per third octave (null = not measured / outside the zones). */
    before: (number | null)[];
    after: (number | null)[];
    reference: {
        type: AutoEqStripType;
        index: number;
        sampleCount: number;
        sampleMs: number;
    };
    zones: AutoEqZoneResult[];
    iterations: number;
    stopReason: AutoEqStopReason;
    residualMaxDb: number;
    residualRmsDb: number;
    micCalibration: AutoEqMicCalibrationInfo | null;
}
export declare const AUTO_EQ_MAX_ITERATIONS = 5;
/**
 * The 31 GEQ gain keys in ISO band order. Verified on hardware: the GEQ names its bands by frequency
 * ("20", "25", "31", ..., "1k", "1k25", ..., "20k") next to a same-range "TRIM", so bands are matched by
 * the frequency in their name rather than by position. Null if any band is missing.
 */
export declare function resolveGeqBandKeys(params: readonly WingDescribeParam[]): {
    keys: string[];
    min: number;
    max: number;
} | null;
export declare function runAutoEqBalance(ctx: WingPluginContext, opts: AutoEqBalanceOptions): Promise<AutoEqBalanceResult>;
export interface AutoEqUndoResult {
    restoredWrites: number;
}
/** Replays the last run's writes in reverse, restoring every EQ gain, insert and FX model it changed. */
/**
 * Upper bound on a run, from the same constants the run uses. One reference capture, one initial
 * measurement and up to `iterations` more, each capture being a settle plus a sampling window.
 */
export declare function estimateAutoEqMs(opts: Pick<AutoEqBalanceOptions, "iterations" | "sampleMs" | "settleMs">): number;
export declare function undoAutoEqBalance(ctx: WingPluginContext): Promise<AutoEqUndoResult>;

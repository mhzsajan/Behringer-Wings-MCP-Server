import { type ProgressReporter } from "./long-running.js";
import type { WingPluginContext } from "./wing-plugin.js";
/**
 * Auto Compress: a client-side control loop for a dynamics-processing slot — the console has no
 * "auto" mode of its own for either slot (see wing-autogain.ts's header note on why gate/dyn fields
 * are off-limits to that tool). "gate" and "dyn" are both generic dynamics-processing slots on this
 * console, not fixed algorithms: each one's `mdl` field independently selects what actually runs
 * there, so a compressor-type model can be loaded into the "gate" slot (and a gate/ducker-type model
 * into the "dyn" slot) just as easily as the conventional pairing — `block` picks which OSC slot to
 * drive, and callers should check wing_dynamics_status's `mdl` first if they're not sure which slot
 * actually has a compressor loaded on a given strip.
 *
 * `resolveCompressionControl` (wing-dynamics-models.ts) picks, from THIS model's actual live
 * describe() keys, the ONE control that changes how hard it compresses: a threshold (`thr` on most
 * models; `cthr` on ECL33's split comp/limiter; `1-thr` on a Dual Dynamic EQ's band 1), or, on a
 * model with no threshold, a drive/amount knob — `in` (76LA "LE1176", NSTR), `peak` (LA-2A "LA"),
 * `gr` (ONEC, and L100 "LTA100 Leveler" — whose own `ingain` is just make-up trim and never
 * touched), `comp` (LMT). Models with none of these (DS902 de-esser, WAVE transient designer, WARM
 * saturation) are rejected. Three mutually exclusive ways to move it:
 *  - `thresholdDb`: set this exact threshold (`thr`/`cthr`/`1-thr`), once. Rejected for an input-gain model.
 *  - `inputGainDb`: set the drive/amount control (`in`/`ingain`/`gr`/`comp`) to this exact value,
 *    once. Rejected for a model that has a threshold.
 *  - `targetReductionDb` (+ optional `targetMode`, "average" (default) or "peak"): don't ask the
 *    caller for a setting at all — search for one. Each round samples the slot's own live
 *    gain-reduction field against real program material and compares the measured average (or peak)
 *    reduction to the requested target. Which way to nudge the control depends on which kind of
 *    processing is actually loaded — a downward compressor reduces MORE as its threshold drops, a
 *    gate/expander reduces MORE as its threshold RISES, and an 1176-style model reduces MORE as its
 *    input drive RISES — so this seeds the direction from the resolved control's `initialPolarity`,
 *    then empirically checks whether the move helped: two consecutive rounds where the error got
 *    worse instead of better (one alone is treated as possible noise from real, non-stationary
 *    program material) flips polarity once and keeps going in the corrected direction; two
 *    consecutive rounds with no measurable change either way does the same (a switch-like model in a
 *    "dead zone" nowhere near its transition point) — and once both directions have been tried and
 *    neither responds, it stops. A run of consecutive non-improving rounds also grows the step size
 *    (doubling each round, capped). The step is scaled by the control's own native span when its
 *    describe() unit isn't dB (NSTR/L100/LA drive knobs, F670/2250 unitless `thr`) so a few dB of
 *    error doesn't slam a 0..10 knob; a dB-native control keeps a scale of exactly 1. Repeats until
 *    the measurement lands within ~0.75dB of the target, the model's own control range is exhausted,
 *    no measurable response is found in either direction, or `maxIterations` rounds have run —
 *    `target.stopReason` says which. If the current setting already produces the requested reduction,
 *    nothing is touched beyond turning the slot on.
 *
 * Whichever way the control ends up set (or left alone, if no option is given): samples the live
 * meter's own gain-reduction field for that slot against real program material to measure the actual
 * average reduction now happening, and raises/lowers that slot's own makeup gain field by that same
 * amount (plus, for a dB-native input-drive control, the dB it was just pushed by) so the strip's
 * overall loudness stays roughly put. A model with no makeup-gain field at all (LA-2A "LA") reports
 * `makeupGain.applied: false` and nothing is written there.
 */
export type AutoCompressType = "channel" | "aux" | "bus" | "main" | "matrix";
export type AutoCompressBlock = "gate" | "dyn";
export type AutoCompressTargetMode = "average" | "peak";
export type AutoCompressTargetStopReason = "converged" | "unresponsive" | "range-exhausted" | "max-iterations";
/** Gives the console a moment to start applying a new threshold before sampling begins. */
export declare const AUTO_COMPRESS_SETTLE_MS = 200;
/**
 * Overrides AUTO_COMPRESS_SETTLE_MS process-wide — for test suites, which drive a fake console
 * that applies writes instantly and would otherwise spend most of their wall time in this pause.
 */
export declare const AUTO_COMPRESS_SETTLE_MS_ENV = "WING_AUTO_COMPRESS_SETTLE_MS";
/** The settle pause a run uses: the explicit option, else the env override, else the default. */
export declare function resolveAutoCompressSettleMs(settleMs?: number): number;
export declare const AUTO_COMPRESS_GAIN_FALLBACK_RANGE: readonly [number, number];
export declare const AUTO_COMPRESS_THRESHOLD_FALLBACK_RANGE: readonly [number, number];
export interface AutoCompressOptions {
    type: AutoCompressType;
    index: number;
    /** Which dynamics-processing slot to drive — defaults to "dyn", the conventional placement for a
     * compressor, but "gate" is equally valid if that's where a compressor-type model is loaded. */
    block?: AutoCompressBlock;
    /** New threshold in dB for the targeted slot, set once and left alone. On a split comp/limiter
     * model (ECL33) this drives the compressor threshold `cthr`. Mutually exclusive with
     * `targetReductionDb`/`inputGainDb`, and rejected for a model that has no threshold at all (an
     * 1176-style model — use `inputGainDb`/`targetReductionDb` there). Omit all three to leave the
     * current setting as-is and just re-balance makeup gain against it (e.g. after moving it by hand
     * on the console). */
    thresholdDb?: number;
    /** Desired average (or peak, see `targetMode`) gain-reduction amount in dB (e.g. -5) to search for
     * a control setting that produces, by iteratively sampling real program material and nudging the
     * model's own reduction control (threshold `thr`/`cthr`, or input-drive `in`/`ingain` for an
     * 1176-style model) toward the requested figure. Mutually exclusive with `thresholdDb`/`inputGainDb`. */
    targetReductionDb?: number;
    /** Which measured statistic `targetReductionDb` tracks — "average" (default) aims for that mean
     * reduction across the sampling window; "peak" aims for the single deepest reduction sampled. */
    targetMode?: AutoCompressTargetMode;
    /** Caps the number of measure-then-adjust rounds `targetReductionDb` will run — default 5. */
    maxIterations?: number;
    /** Directly set the input-drive control (`in`/`ingain`) to this value, once, on a model that has
     * NO threshold (76LA "LE1176", NSTR, L100, LA). The number is in that control's own units — dB for
     * 76LA, an unitless 0..N knob for the others — and is clamped to the control's live range. Mutually
     * exclusive with `thresholdDb`/`targetReductionDb`, and rejected for a model that does have a
     * threshold (use `thresholdDb` there). */
    inputGainDb?: number;
    /** Optional ratio to set alongside the threshold (e.g. 4, "NUKE", or "1:3").
     * Passed straight to the console rather than locally validated, since the accepted values
     * and enum/numeric shape depend on the loaded model. */
    ratio?: number | string;
    sampleMs?: number;
    /** Pause after each write before sampling, in ms — defaults to AUTO_COMPRESS_SETTLE_MS (or the
     * AUTO_COMPRESS_SETTLE_MS_ENV override). Tests against an instant fake console pass 0. */
    settleMs?: number;
    /** Cancels the run between rounds and during each sampling window — see long-running.ts. Without
     * it a cancelled request keeps measuring and writing to a live desk until it finishes. */
    signal?: AbortSignal;
    /** Called once per measure-then-adjust round, so a client that extends its timeout on progress
     * gets the chance to, and a human watching sees something other than a stalled call. */
    onProgress?: ProgressReporter;
}
export interface AutoCompressResult {
    type: AutoCompressType;
    index: number;
    block: AutoCompressBlock;
    model: string | undefined;
    wasOn: boolean;
    /** The one live parameter the search/set actually drove to change the reduction amount. For a
     * normal compressor `kind: "threshold"`, `key: "thr"`, mirroring `threshold` below; for a split
     * comp/limiter `key: "cthr"`; for a Dual Dynamic EQ `key: "1-thr"`; for an 1176-style model
     * `kind: "input-gain"`, `key: "in"`/`"ingain"`; for a one-knob model `key: "gr"`/`"comp"`. Exactly
     * one control is ever driven — never both. `unit` is `"dB"` for a dB-scaled control, `""` for a
     * unitless knob (NSTR/L100/F670/... — see the step-scale note in the search loop). */
    control: {
        kind: "threshold" | "input-gain";
        key: string;
        old: number;
        new: number;
        unit: string;
    };
    /** Back-compat: still the `thr` field specifically. Mirrors `control` for any threshold-kind model
     * (including `cthr`); for an input-gain model `thr` is never touched, so both read the dumped `thr`
     * (0 when absent) — read `control` for those. */
    threshold: {
        old: number;
        new: number;
    };
    ratio: {
        new: number | string;
    } | null;
    /** Present only when `targetReductionDb` was requested — reports how the search went. */
    target: {
        reductionDb: number;
        mode: AutoCompressTargetMode;
        converged: boolean;
        iterations: number;
        stopReason: AutoCompressTargetStopReason;
    } | null;
    measured: {
        meanGainReductionDb: number;
        peakGainReductionDb: number;
        sampleCount: number;
        sampleMs: number;
        gainReductionFullScaleDb: number;
    };
    /** `applied: false` when the model has no makeup-gain (`gain`) field at all (LA-2A "LA") — nothing
     * was written and `new` equals `old`. */
    makeupGain: {
        old: number;
        new: number;
        clamped: boolean;
        applied: boolean;
    };
    ack: {
        status: string;
        ok: boolean;
        raw: string;
    };
}
/**
 * Throws `WingUnavailableError`/`WingValueError` on failure. If a new threshold was requested, it
 * has already been applied to the console by the time any measurement-stage error is thrown (that
 * part of the request is real and permanent even if audio happened to be quiet during the sampling
 * window) — the error message says so, and only the makeup-gain step is left undone.
 */
/**
 * Upper bound on how long a run will take, derived from the same constants the run itself uses
 * rather than restated. The tool layer refuses a request whose estimate exceeds what a client will
 * wait for — see long-running.ts.
 */
export declare function estimateAutoCompressMs(opts: Pick<AutoCompressOptions, "maxIterations" | "sampleMs" | "targetReductionDb" | "settleMs">): number;
export declare function runAutoCompress(ctx: WingPluginContext, opts: AutoCompressOptions): Promise<AutoCompressResult>;

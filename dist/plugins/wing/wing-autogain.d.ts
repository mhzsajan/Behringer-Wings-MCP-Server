import type { WingPluginContext } from "./wing-plugin.js";
/**
 * Auto Gain: samples a channel/aux's own live meter (the only meter type/index verified against
 * real hardware to be reliable — see the abandoned "source" meter investigation in the session
 * notes for why a physical input isn't sampled directly) and adjusts a trim/gain field so its peak
 * lands on `targetDb`. Used for a channel/aux's own digital input trim (`in/set.trim`, range
 * ±18dB) and, via a physical input's own node path, for its analog preamp gain (`io/in/<group>/
 * <n>.g`, range -2.5..45dB) — same sampling/safety logic either way, just a different field and a
 * caller-supplied meter to watch.
 *
 * This is NOT the channel's gate/dynamics/compressor block (thr/depth/fast/cmode etc.) — those are
 * a separate processing stage with no "auto" mode of their own on this console. Auto Gain only ever
 * touches the input trim/preamp gain stage, which is what "automatic gain" means for this console.
 *
 * Originally lived inline in http-routes/ (the dashboard's Auto Gain button); extracted so the
 * `wing_auto_gain` MCP tool can share the exact same algorithm instead of an AI having to
 * reconstruct it (or worse, guess at gate/dyn fields — verified to produce STACK EMPTY/NODE NOT
 * FOUND acks, since those fields don't do what "automatic gain" implies).
 */
export declare const AUTOGAIN_DEFAULT_TARGET_DB = -18;
/**
 * Pause between a write (the trim reset, the preamp gain) and the next sampling window, so the
 * meters reflect the new setting instead of the old one — same reasoning as AUTO_COMPRESS_SETTLE_MS.
 */
export declare const AUTOGAIN_SETTLE_MS = 200;
/** Overrides AUTOGAIN_SETTLE_MS process-wide — for test suites driving an instant fake console. */
export declare const AUTOGAIN_SETTLE_MS_ENV = "WING_AUTOGAIN_SETTLE_MS";
export declare function resolveAutoGainSettleMs(settleMs?: number): number;
export declare const TRIM_FALLBACK_RANGE: readonly [number, number];
export declare const GAIN_FALLBACK_RANGE: readonly [number, number];
export interface AutoGainOptions {
    targetNodePath: string;
    fieldKey: string;
    fieldFallbackRange: readonly [number, number];
    meterType: "channel" | "aux";
    meterIndex: number;
    targetDb?: number;
    /** Cancels the run during the sampling window — see long-running.ts. */
    signal?: AbortSignal;
}
export interface AutoGainResult {
    measuredPeakDb: number;
    targetDb: number;
    oldValue: number;
    newValue: number;
    clamped: boolean;
    ack: {
        status: string;
        ok: boolean;
        raw: string;
    };
}
/** Throws `WingUnavailableError`/`WingValueError` on failure — never returns a partial/error result. */
export declare function runAutoGain(ctx: WingPluginContext, opts: AutoGainOptions): Promise<AutoGainResult>;
export type AutoGainMode = "gain" | "trim" | "both";
export interface CombinedAutoGainOptions {
    type: "channel" | "aux";
    index: number;
    targetDb?: number;
    mode?: AutoGainMode;
    /** Pause after each write before the next sampling window, in ms — defaults to AUTOGAIN_SETTLE_MS
     * (or the AUTOGAIN_SETTLE_MS_ENV override). */
    settleMs?: number;
    /** Cancels the run during settle pauses and sampling windows — see long-running.ts. A gain pass
     * cancelled mid-window restores the strip's original trim, like any other failed gain pass. */
    signal?: AbortSignal;
}
export interface CombinedAutoGainResult {
    mode: AutoGainMode;
    physicalSource: {
        group: string;
        index: number;
    } | null;
    gain: AutoGainResult | null;
    trim: AutoGainResult | null;
    /** True once gain has done its work and reached the target without help — trim was zeroed and left there. */
    trimLeftAtZero: boolean;
}
/**
 * The full Auto Gain behavior: gain-staging first, trim only "as needed". Shared by the
 * `wing_auto_gain` MCP tool and the dashboard's channel/aux Auto Gain button so both surfaces
 * behave identically — see `runAutoGain()` above for the single-field algorithm this orchestrates
 * twice (once for the connected physical input's preamp gain, once for the strip's own trim).
 *
 * Default mode "both": if a physical input is routed, zero the strip's digital trim first (so it
 * doesn't bias the gain measurement), then adjust that input's preamp gain (-2.5..45dB) alone to
 * get as close to `targetDb` as that range allows. Trim only steps in afterward if gain came back
 * clamped (couldn't fully reach target) or there's no physical input to run a gain pass on at all
 * — in both cases trim raises or lowers to make up the remainder. A failed gain pass (no/low
 * signal) restores the strip's original trim rather than leaving it quieter than before the
 * attempt. mode "gain"/"trim" restrict it to just that one stage; mode "gain" never touches trim
 * (not even a reset) and errors if no physical input is routed.
 */
export declare function runCombinedAutoGain(ctx: WingPluginContext, opts: CombinedAutoGainOptions): Promise<CombinedAutoGainResult>;

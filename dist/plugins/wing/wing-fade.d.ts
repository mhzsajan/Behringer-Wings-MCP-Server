import { type EasingName } from "./wing-easing.js";
import type { WingPluginContext } from "./wing-plugin.js";
/**
 * Software fade engine shared by the dashboard's `/fade` HTTP route and the `wing_fade`/
 * `wing_fade_cancel` MCP tools. There is no native "fade" concept in the WING OSC protocol — this
 * ramps a fader-shaped leaf by issuing a burst of fire-and-forget `set()` writes on a timer, so
 * both surfaces must share one `activeFades` map: starting a fade on a path from either surface
 * must cancel whatever is already running there, rather than the two fighting over the same fader.
 */
export declare const FADE_STEP_MS = 50;
export declare const FADE_MIN_DURATION_MS = 100;
export declare const FADE_MAX_DURATION_MS = 60000;
export declare const FADE_FLOOR_DB = -144;
export interface FadeOptions {
    path: string;
    durationMs: number;
    direction: "in" | "out";
    /** Absolute target in dB — takes precedence over `deltaDb` if both are somehow sent. */
    to?: number;
    /** Relative target: resolves to (value read at fade start) + deltaDb. */
    deltaDb?: number;
    /** Progress-shaping curve applied to each intermediate step. Defaults to "linear" (constant rate). */
    easing?: EasingName;
}
export interface FadeStartResult {
    path: string;
    from: number;
    to: number;
    durationMs: number;
    steps: number;
    easing: EasingName;
}
/**
 * The console treats `/ch/03/fdr`, `/ch/3/fdr` and `/CH/3//fdr` as the same fader, so the map must
 * too — keyed on the raw string, two spellings would start two fades fighting over one fader, and a
 * cancel spelled differently from its start would miss. Same normalisation as the bridge's safes.
 */
export declare function fadeKey(path: string): string;
/**
 * Ramps a fader-shaped leaf from its current value to a resolved target over `durationMs`, taking
 * one of three forms depending on what the caller supplied — an absolute target ("fade in to
 * 0dB"), a relative one ("fade out by -6dB"), or, when neither is given, a sensible default per
 * direction (0dB for "in", -oo for "out"). Intermediate steps use the fire-and-forget `set()`
 * primitive (not `bulkSet`) so a smooth ~20 steps/sec ramp doesn't monopolize the client's single
 * in-flight request queue while other controls are in use; the final step is a proper ACK'd
 * `bulkSet` so the resting value is guaranteed to have actually landed. Resolves as soon as the
 * ramp has started — callers get `{from, to, durationMs, steps, easing}` immediately, not once it
 * finishes. `easing` (default "linear") reshapes each step's progress fraction via wing-easing.ts
 * before interpolating from/to — there's no protocol-level notion of a curve, this is purely
 * client-side timing of the same set() bursts.
 */
export declare function startFade(ctx: WingPluginContext, opts: FadeOptions): Promise<FadeStartResult>;
/**
 * Stops an in-progress fade on `path`, leaving the fader wherever it currently is rather than
 * snapping to either end. Returns whether a fade was actually running (a no-op cancel on an idle
 * path isn't an error — both call sites treat it as a successful, if unremarkable, cancellation).
 */
export declare function cancelFade(path: string): boolean;

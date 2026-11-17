/**
 * Easing curves for `wing-fade.ts`'s software ramp. The WING protocol has no notion of a fade
 * curve — this is a pure client-side reshaping of the 0..1 progress fraction before it's applied
 * to the from/to interpolation, so the ramp's perceived speed can front-load, back-load, or
 * ease through the middle of the fade instead of moving at a constant rate.
 */
export type EasingName = "linear" | "quad-in" | "quad-out" | "quad-in-out" | "cubic-in" | "cubic-out" | "cubic-in-out" | "sine-in" | "sine-out" | "sine-in-out" | "expo-in" | "expo-out" | "expo-in-out";
export declare const EASING_NAMES: readonly EasingName[];
export declare function requireEasingName(name: string): asserts name is EasingName;
/** Reshapes a 0..1 progress fraction through `name`'s curve. `t` is clamped to 0..1 first. */
export declare function applyEasing(name: EasingName, t: number): number;

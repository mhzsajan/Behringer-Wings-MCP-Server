/**
 * Pure spectrum/EQ math behind the auto-EQ balance (wing-auto-eq.ts) — no console I/O here, so every
 * step can be unit-tested against known curves.
 */
export declare const RTA_BAND_COUNT = 120;
/**
 * 1/12-octave bands whose lower edge starts at 20 Hz (120 bands = 10 octaves x 12). The protocol
 * reference doesn't document band frequencies; verified on hardware by sweeping the internal
 * oscillator's sine (31.5 Hz..16 kHz) — each peak landed in exactly the band this predicts.
 */
export declare function rtaBandCenterHz(index: number): number;
/** ISO 266 nominal third-octave labels, 20 Hz..20 kHz — the 31 bands of the console's GEQ model. */
export declare const ISO_THIRD_OCTAVE_NOMINAL_HZ: readonly number[];
/** Exact base-2 centers (1 kHz * 2^(k/3)) behind the nominal labels above. */
export declare const ISO_THIRD_OCTAVE_EXACT_HZ: readonly number[];
/** Accumulates RTA frames and returns their per-band power average in dB. */
export declare class RtaAverager {
    private readonly sums;
    count: number;
    add(bandsDb: readonly number[]): void;
    averageDb(): number[];
}
/**
 * Power-averages (mean of linear power, back to dB — not a power sum) the RTA bands whose center
 * falls inside each third-octave band's edges (center * 2^±1/6), so the result is a per-band level
 * independent of how many RTA bands happen to land in it. A third-octave band that no RTA band
 * lands in comes back NaN.
 */
export declare function rtaToThirdOctaves(bandsDb: readonly number[]): number[];
export interface CurvePoint {
    hz: number;
    db: number;
}
/** Linear-in-log-frequency interpolation, holding the end values flat beyond the first/last point. */
export declare function interpolateCurveDb(points: readonly CurvePoint[], hz: number): number;
/** [1/4 1/2 1/4] smoothing across neighbouring bands; NaN bands stay NaN and are skipped as neighbours. */
export declare function smoothBands(values: readonly number[]): number[];
/** Magnitude response in dB of an RBJ-cookbook peaking EQ at `hz`. */
export declare function peakingResponseDb(hz: number, centerHz: number, gainDb: number, q: number): number;
export type ShelfSide = "low" | "high";
/** RBJ-cookbook shelf. Verified on hardware: the WING's SHV bands reach half their gain at the set frequency. */
export declare function shelfResponseDb(hz: number, side: ShelfSide, cornerHz: number, gainDb: number, q: number): number;
/** The WING's low/high band cut types (leq/heq values other than PEQ and SHV). */
export declare const CUT_SLOPES: readonly ["CUT", "BW6", "BW12", "BS12", "LR12", "BW18", "BW24", "BS24", "LR24", "BW48", "LR48"];
export type CutSlope = (typeof CUT_SLOPES)[number];
export declare function isCutSlope(type: string): type is CutSlope;
/**
 * Low cut (side "low", a high-pass) or high cut response in dB. Butterworth order n is -10*log10(1 + r^2n);
 * a Linkwitz-Riley of 2n is two Butterworths of n. Bessel is approximated as the Butterworth of the same
 * order. Measured on hardware: BW12 is -3.8 dB at the corner and 12 dB/oct; "CUT" matches LR24.
 */
export declare function cutResponseDb(hz: number, side: ShelfSide, cornerHz: number, slope: CutSlope): number;
export interface PeqBand {
    f: number;
    g: number;
    q: number;
}
/** Q of a peaking band whose half-gain points are `octaves` apart (RBJ bandwidth definition). */
export declare function qFromBandwidthOctaves(octaves: number): number;
export interface NativeEqShape {
    bells: readonly PeqBand[];
    lowShelf: PeqBand | null;
    highShelf: PeqBand | null;
}
export declare function nativeEqResponseDb(shape: NativeEqShape, hz: number): number;
export interface NativeEqFitOptions {
    /** Bands that can only be bells (the WING's bands 1-6). */
    bellCount: number;
    /** Whether the L / H band is free (not a cut) to become a shelf or an extra bell. */
    lowBand: boolean;
    highBand: boolean;
    gMin: number;
    gMax: number;
    qMin: number;
    qMax: number;
    fMin: number;
    fMax: number;
    /** Stop once the largest remaining deviation is below this. */
    minGainDb: number;
}
/** Gentle shelf slope (no overshoot bump); the measure-correct loop absorbs any modelling error. */
export declare const FIT_SHELF_Q = 0.7;
/**
 * Greedy fit of the strip's 8-band native EQ (bells 1-6 plus L/H, each a shelf or a bell when not a cut)
 * to `desiredDb` (sampled at `freqsHz`, one per third octave; NaN = don't care). Each step considers the
 * best low shelf, the best high shelf and the best bell — sized from the run of same-signed neighbours
 * above half the largest deviation, so a broad bump gets a wide Q and a narrow peak a tight one — and
 * keeps whichever removes the most squared error, until the deviation is small or no band is left.
 * Returned bells beyond `bellCount` belong on whichever of L/H didn't take a shelf.
 */
export declare function fitNativeEq(freqsHz: readonly number[], desiredDb: readonly number[], opts: NativeEqFitOptions): NativeEqShape;

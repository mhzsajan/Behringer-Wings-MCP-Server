import { WingValueError } from "./wing-errors.js";
import { AUX_COUNT, BUS_COUNT, CHANNEL_COUNT, MAIN_COUNT, MATRIX_COUNT } from "./wing-node-paths.js";
export const RTA_SOURCE_TYPES = ["channel", "aux", "bus", "main", "matrix"];
export const RTA_SOURCE_PATH = "/cfg/rta/rtasrc";
export const RTA_TAP_PATH = "/cfg/rta/rtatap";
const RTA_SOURCE_RANGES = [
    { type: "channel", count: CHANNEL_COUNT },
    { type: "aux", count: AUX_COUNT },
    { type: "bus", count: BUS_COUNT },
    { type: "main", count: MAIN_COUNT },
    { type: "matrix", count: MATRIX_COUNT },
];
export const RTA_SOURCE_INDEX_MAX = RTA_SOURCE_RANGES.reduce((sum, r) => sum + r.count, 0);
/** The console's documented tap-point enum for `/cfg/rta/rtatap` — verified live against real
 * hardware (matches `wing_describe` output exactly). */
export const RTA_TAP_VALUES = [
    "IN", "POST", "FILT", "PREEQ", "POSTEQ", "PREFDR", "GATEK", "DYNK", "DYNXO", "PRETAP", "SOLO",
    "MON.PH", "MON.SPK", "FXIN", "FXOUT",
];
/** Decodes a raw `rtasrc` value into a `{type, index}` pair. Returns `null` for 0 or any value
 * outside 1..RTA_SOURCE_INDEX_MAX — the console accepts 0 as a value (its meaning isn't documented;
 * possibly "none") but it doesn't decode to any real strip. */
export function decodeRtaSourceIndex(rawIndex) {
    let offset = 0;
    for (const range of RTA_SOURCE_RANGES) {
        if (rawIndex > offset && rawIndex <= offset + range.count) {
            return { type: range.type, index: rawIndex - offset };
        }
        offset += range.count;
    }
    return null;
}
/** Encodes a `{type, index}` pair into the raw `rtasrc` value. Throws `WingValueError` if `index`
 * is out of range for `type`. */
export function encodeRtaSource(source) {
    let offset = 0;
    for (const range of RTA_SOURCE_RANGES) {
        if (range.type === source.type) {
            if (!Number.isInteger(source.index) || source.index < 1 || source.index > range.count) {
                throw new WingValueError(`${source.type} index out of range for RTA source: ${source.index} (expected 1..${range.count})`);
            }
            return offset + source.index;
        }
        offset += range.count;
    }
    throw new WingValueError(`Unknown RTA source type: ${String(source.type)}`);
}
export async function getRtaSource(ctx) {
    const [srcResult, tapResult] = await Promise.all([ctx.client.get(RTA_SOURCE_PATH), ctx.client.get(RTA_TAP_PATH)]);
    const rawIndex = srcResult.kind === "leaf" ? Number(srcResult.value) : NaN;
    const tap = tapResult.kind === "leaf" ? String(tapResult.value) : null;
    return { rawIndex, source: Number.isFinite(rawIndex) ? decodeRtaSourceIndex(rawIndex) : null, tap };
}
/** Sets the RTA's source and, if given, its tap point in a single bulk-set. Throws `WingValueError`
 * (via `encodeRtaSource`) for an out-of-range index. */
export async function setRtaSource(ctx, source, tap) {
    const rawIndex = encodeRtaSource(source);
    const assignments = { rtasrc: rawIndex };
    if (tap)
        assignments.rtatap = tap;
    const ack = await ctx.client.bulkSet("/cfg/rta", assignments);
    return { type: source.type, index: source.index, rawIndex, tap: tap ?? null, ...ack };
}
//# sourceMappingURL=wing-rta-source.js.map
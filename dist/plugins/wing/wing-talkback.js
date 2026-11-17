import { WingValueError } from "./wing-errors.js";
import { BUS_COUNT, MAIN_COUNT, MATRIX_COUNT } from "./wing-node-paths.js";
/**
 * Talkback config node (`/cfg/talk`): a global assignment mode plus two independent talk sources
 * (A/B, e.g. a console mic vs. a footswitch-triggered one), each with its own on/off, trigger mode,
 * monitor/bus dim amount, and a per-destination (bus/matrix/main) assignment bit. Verified against
 * `docs/WING_Remote-Protocols-3.1-03.pdf` — `/cfg/talk/$lvl` is the only field marked `[RO]` in the
 * reference; `/cfg/talk/{A,B}/$on` has no such marker despite the `$` prefix, so it is writable.
 *
 * Verified live against real hardware: `{A,B}/$on` is silently omitted from a `dump()` reply on this
 * node (same class of firmware behavior already documented for `/cfg/solo`'s `$`-prefixed fields in
 * wing-solo-monitor.ts) even though it reads fine individually — read via `get()` instead. The PDF's
 * `$lvl` is more than just RO: it isn't an addressable leaf on this hardware at all (a `get()` for it
 * times out rather than replying); the actual live talk level is the plain, unprefixed `lvl` field,
 * which appears in `dump()` normally, same shape/failure mode already documented for the monitor
 * bus's level field in wing-solo-monitor.ts.
 */
export const TALKBACK_ASSIGN_VALUES = ["OFF", "CH40", "AUX8"];
export const TALKBACK_SOURCES = ["A", "B"];
export const TALKBACK_MODE_VALUES = ["AUTO", "PUSH", "LATCH"];
export const TALKBACK_DESTINATION_TYPES = ["bus", "mtx", "main"];
const DESTINATION_COUNTS = { bus: BUS_COUNT, mtx: MATRIX_COUNT, main: MAIN_COUNT };
const DESTINATION_PREFIXES = { bus: "B", mtx: "MX", main: "M" };
function requireTalkbackSource(source) {
    if (!TALKBACK_SOURCES.includes(source)) {
        throw new WingValueError(`source must be one of ${TALKBACK_SOURCES.join(", ")} (got ${source}).`);
    }
}
function destinationKey(type, index) {
    if (!TALKBACK_DESTINATION_TYPES.includes(type)) {
        throw new WingValueError(`type must be one of ${TALKBACK_DESTINATION_TYPES.join(", ")} (got ${type}).`);
    }
    const max = DESTINATION_COUNTS[type];
    if (!Number.isInteger(index) || index < 1 || index > max) {
        throw new WingValueError(`${type} index out of range: ${index} (expected 1..${max})`);
    }
    return `${DESTINATION_PREFIXES[type]}${index}`;
}
function asString(value, fallback = "") {
    return value === undefined ? fallback : String(value);
}
function asNumber(value, fallback = 0) {
    if (value === undefined)
        return fallback;
    const n = Number(value);
    return Number.isFinite(n) ? n : fallback;
}
async function getLeafOrNull(ctx, path) {
    try {
        const result = await ctx.client.get(path);
        return result.kind === "leaf" ? result.value : null;
    }
    catch {
        return null;
    }
}
function parseSourceStatus(flat, onValue) {
    return {
        on: onValue !== null && asNumber(onValue) === 1,
        mode: asString(flat.mode, "AUTO"),
        mondim: asNumber(flat.mondim),
        busdim: asNumber(flat.busdim),
        indiv: asNumber(flat.indiv) === 1,
        destinations: {
            bus: Array.from({ length: BUS_COUNT }, (_, i) => asNumber(flat[`B${i + 1}`]) === 1),
            mtx: Array.from({ length: MATRIX_COUNT }, (_, i) => asNumber(flat[`MX${i + 1}`]) === 1),
            main: Array.from({ length: MAIN_COUNT }, (_, i) => asNumber(flat[`M${i + 1}`]) === 1),
        },
    };
}
/** Reads the full talkback config: global assign/level, plus source A and B status. */
export async function getTalkbackStatus(ctx) {
    const [base, a, b, onA, onB] = await Promise.all([
        ctx.client.dump("/cfg/talk"),
        ctx.client.dump("/cfg/talk/A"),
        ctx.client.dump("/cfg/talk/B"),
        getLeafOrNull(ctx, "/cfg/talk/A/$on"),
        getLeafOrNull(ctx, "/cfg/talk/B/$on"),
    ]);
    return {
        assign: asString(base.assign, "OFF"),
        levelDb: asNumber(base.lvl),
        a: parseSourceStatus(a, onA),
        b: parseSourceStatus(b, onB),
    };
}
/** Sets the global talkback assignment mode (OFF, or which channel/aux the two talk sources feed). */
export async function setTalkbackAssign(ctx, assign) {
    if (!TALKBACK_ASSIGN_VALUES.includes(assign)) {
        throw new WingValueError(`assign must be one of ${TALKBACK_ASSIGN_VALUES.join(", ")} (got ${assign}).`);
    }
    const ack = await ctx.client.bulkSet("/cfg/talk", { assign });
    return { ack };
}
/** Sets one talk source's (A or B) on/off, trigger mode, monitor/bus dim, and/or individual-send flag. */
export async function setTalkbackSource(ctx, opts) {
    const { source, on, mode, mondim, busdim, indiv } = opts;
    requireTalkbackSource(source);
    if (on === undefined && mode === undefined && mondim === undefined && busdim === undefined && indiv === undefined) {
        throw new WingValueError("At least one of on, mode, mondim, busdim, or indiv must be provided.");
    }
    if (mode !== undefined && !TALKBACK_MODE_VALUES.includes(mode)) {
        throw new WingValueError(`mode must be one of ${TALKBACK_MODE_VALUES.join(", ")} (got ${mode}).`);
    }
    if (mondim !== undefined && (!Number.isInteger(mondim) || mondim < 0 || mondim > 40)) {
        throw new WingValueError(`mondim must be an integer between 0 and 40 (got ${mondim}).`);
    }
    if (busdim !== undefined && (busdim < 0 || busdim > 40)) {
        throw new WingValueError(`busdim must be between 0 and 40 (got ${busdim}).`);
    }
    const assignments = {};
    if (on !== undefined)
        assignments.$on = on ? 1 : 0;
    if (mode !== undefined)
        assignments.mode = mode;
    if (mondim !== undefined)
        assignments.mondim = mondim;
    if (busdim !== undefined)
        assignments.busdim = busdim;
    if (indiv !== undefined)
        assignments.indiv = indiv ? 1 : 0;
    const ack = await ctx.client.bulkSet(`/cfg/talk/${source}`, assignments);
    return { ack };
}
/** Turns one talk source's assignment to a single bus/matrix/main destination on or off. */
export async function setTalkbackDestination(ctx, opts) {
    const { source, type, index, on } = opts;
    requireTalkbackSource(source);
    const key = destinationKey(type, index);
    const ack = await ctx.client.bulkSet(`/cfg/talk/${source}`, { [key]: on ? 1 : 0 });
    return { ack };
}
//# sourceMappingURL=wing-talkback.js.map
import { WingValueError } from "./wing-errors.js";
import { resolveStripPath } from "./wing-node-paths.js";
export const DELAY_STRIP_TYPES = ["channel", "aux", "bus", "main", "matrix"];
/** M(eters), FT(feet), MS(milliseconds), SMP(samples) — the unit `value` below is expressed in. */
export const DELAY_MODES = ["M", "FT", "MS", "SMP"];
const CHANNEL_AUX_TYPES = new Set(["channel", "aux"]);
function delayBaseNode(type, index) {
    const stripPath = resolveStripPath(type, index);
    return CHANNEL_AUX_TYPES.has(type) ? `${stripPath}/in/set` : `${stripPath}/dly`;
}
function delayFieldKeys(type) {
    return CHANNEL_AUX_TYPES.has(type) ? { on: "dlyon", mode: "dlymode", value: "dly" } : { on: "on", mode: "mode", value: "dly" };
}
function asMode(value) {
    return DELAY_MODES.includes(String(value)) ? value : "M";
}
/**
 * Reads a strip's delay on/off, unit (mode), and value. `value`'s valid range depends on `mode` —
 * the protocol reference documents 0..150 for M(eters), 0.5..500 for FT/MS, 16..500 for SMP — this
 * doesn't clamp client-side, the console's own ack on `setDelay` reports rejection.
 */
export async function getDelay(ctx, type, index) {
    const baseNode = delayBaseNode(type, index);
    const keys = delayFieldKeys(type);
    const [onResult, modeResult, valueResult] = await Promise.all([
        ctx.client.get(`${baseNode}/${keys.on}`),
        ctx.client.get(`${baseNode}/${keys.mode}`),
        ctx.client.get(`${baseNode}/${keys.value}`),
    ]);
    const on = onResult.kind === "leaf" ? Number(onResult.value) === 1 : false;
    const mode = modeResult.kind === "leaf" ? asMode(modeResult.value) : "M";
    const value = valueResult.kind === "leaf" ? Number(valueResult.value) : 0;
    return { type, index, on, mode, value };
}
/** Sets a strip's delay on/off, unit (mode), and/or value — any subset of the three. */
export async function setDelay(ctx, opts) {
    const { type, index, on, mode, value } = opts;
    if (on === undefined && mode === undefined && value === undefined) {
        throw new WingValueError("At least one of on, mode, or value must be provided.");
    }
    const baseNode = delayBaseNode(type, index);
    const keys = delayFieldKeys(type);
    const assignments = {};
    if (on !== undefined)
        assignments[keys.on] = on ? 1 : 0;
    if (mode !== undefined)
        assignments[keys.mode] = mode;
    if (value !== undefined)
        assignments[keys.value] = value;
    const ack = await ctx.client.bulkSet(baseNode, assignments);
    return { type, index, ack };
}
//# sourceMappingURL=wing-delay.js.map
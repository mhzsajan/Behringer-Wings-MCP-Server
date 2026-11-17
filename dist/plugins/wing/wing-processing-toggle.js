import { WingValueError } from "./wing-errors.js";
import { resolveStripPath } from "./wing-node-paths.js";
export const PROCESSING_TOGGLE_TYPES = ["channel", "aux", "bus", "main", "matrix"];
export const PROCESSING_BLOCKS = ["eq", "gate", "dyn"];
function requireBlockAvailable(type, block) {
    if (block === "gate" && type !== "channel") {
        throw new WingValueError(`The "gate" block only exists on channel strips — ${type} strips have no gate stage (only "eq"/"dyn" ` +
            `are available). Use type: "channel", or block: "eq"/"dyn".`);
    }
}
function blockPath(type, index, block) {
    requireBlockAvailable(type, block);
    return `${resolveStripPath(type, index)}/${block}`;
}
function asNumber(value, fallback) {
    if (value === undefined)
        return fallback;
    const n = Number(value);
    return Number.isFinite(n) ? n : fallback;
}
export async function getProcessingBlockOn(ctx, opts) {
    const path = `${blockPath(opts.type, opts.index, opts.block)}/on`;
    const result = await ctx.client.get(path);
    const on = result.kind === "leaf" ? asNumber(result.value, 0) === 1 : false;
    return { ...opts, on };
}
export async function setProcessingBlockOn(ctx, opts) {
    const { type, index, block, on } = opts;
    const base = blockPath(type, index, block);
    const ack = await ctx.client.bulkSet(base, { on: on ? 1 : 0 });
    return { type, index, block, on, ack };
}
//# sourceMappingURL=wing-processing-toggle.js.map
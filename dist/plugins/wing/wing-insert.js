import { WingValueError } from "./wing-errors.js";
import { FX_COUNT, resolveStripPath } from "./wing-node-paths.js";
export const INSERT_STRIP_TYPES = ["channel", "aux", "bus", "main", "matrix"];
export const INSERT_SLOTS = ["pre", "post"];
/** "NONE" (bypassed) or one of the console's 16 FX engine slots. */
export const INSERT_FX_OPTIONS = ["NONE", ...Array.from({ length: FX_COUNT }, (_, i) => `FX${i + 1}`)];
/** Post-insert routing mode — pre-insert has no equivalent field. */
export const POST_INSERT_MODES = ["FX", "AUTO_X", "AUTO_Y"];
function requirePostInsertAvailable(type, slot) {
    if (slot === "post" && type === "aux") {
        throw new WingValueError('Aux strips have no post-insert stage — only "pre" insert exists on aux. Use slot: "pre".');
    }
}
function insertBasePath(type, index, slot) {
    requirePostInsertAvailable(type, slot);
    return `${resolveStripPath(type, index)}/${slot === "pre" ? "preins" : "postins"}`;
}
function asNumber(value, fallback) {
    if (value === undefined)
        return fallback;
    const n = Number(value);
    return Number.isFinite(n) ? n : fallback;
}
export async function getInsertStatus(ctx, opts) {
    const basePath = insertBasePath(opts.type, opts.index, opts.slot);
    const [values, statResult] = await Promise.all([
        ctx.client.dump(basePath),
        ctx.client.get(`${basePath}/$stat`).catch(() => null),
    ]);
    const status = {
        ...opts,
        on: asNumber(values.on, 0) === 1,
        fx: typeof values.ins === "string" ? values.ins : "NONE",
        status: statResult && statResult.kind === "leaf" ? String(statResult.value) : null,
    };
    if (opts.slot === "post") {
        status.mode = typeof values.mode === "string" ? values.mode : undefined;
        status.w = asNumber(values.w, 0);
    }
    return status;
}
export async function setInsert(ctx, opts) {
    const { type, index, slot, on, fx, mode, w } = opts;
    const basePath = insertBasePath(type, index, slot);
    if (slot === "pre" && (mode !== undefined || w !== undefined)) {
        throw new WingValueError('Pre-insert has no "mode"/"w" fields — those only apply to slot: "post".');
    }
    const assignments = {};
    if (on !== undefined)
        assignments.on = on ? 1 : 0;
    if (fx !== undefined)
        assignments.ins = fx;
    if (mode !== undefined)
        assignments.mode = mode;
    if (w !== undefined)
        assignments.w = w;
    if (Object.keys(assignments).length === 0) {
        throw new WingValueError("Nothing to set — pass at least one of on/fx/mode/w.");
    }
    const ack = await ctx.client.bulkSet(basePath, assignments);
    return { type, index, slot, ack };
}
//# sourceMappingURL=wing-insert.js.map
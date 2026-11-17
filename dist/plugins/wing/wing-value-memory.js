import { WingValueError } from "./wing-errors.js";
import { splitLeafPath } from "./tools/generic.js";
import { parseWingDescribeParams } from "./wing-value-codec.js";
const memory = new Map();
/** Reads a leaf's current value and remembers it as this path's checkpoint. */
export async function storeValue(ctx, path) {
    const result = await ctx.client.get(path);
    if (result.kind !== "leaf") {
        throw new WingValueError(`${path} is a branch, not a leaf — nothing to store.`);
    }
    memory.set(path, { ...memory.get(path), checkpoint: result.value });
    return { path, value: result.value };
}
/** Writes back the value last remembered for this path via `storeValue`. */
export async function restoreValue(ctx, path) {
    const entry = memory.get(path);
    if (entry?.checkpoint === undefined) {
        throw new WingValueError(`No stored value for ${path} — call storeValue first.`);
    }
    const { baseNode, key } = splitLeafPath(path);
    const ack = await ctx.client.bulkSet(baseNode, { [key]: entry.checkpoint });
    return { path, value: entry.checkpoint, ack };
}
/**
 * Nudges a numeric leaf by `delta`, clamped to the console's own describe()-reported min/max for
 * that node when available — a leaf whose describe() reply doesn't parse (or has no range) is
 * written unclamped, relying on the console's own ack to reject a genuinely invalid value.
 * Remembers the pre-adjust value so `undoLastAdjust` can revert exactly this one step.
 *
 * describe() is called on the leaf's PARENT block (e.g. `/ch/1` for `/ch/1/fdr`), not the bare leaf
 * itself — describe() on a bare leaf genuinely fails on real hardware (confirmed live), the same
 * quirk wing-auto-compress.ts/wing-auto-gate.ts already work around by describing a block path and
 * picking out the one param they need by key. Describing the leaf itself here would make `param`
 * always undefined on real hardware and silently disable clamping entirely.
 */
export async function adjustValueByDelta(ctx, path, delta) {
    const { baseNode, key } = splitLeafPath(path);
    const [description, current] = await Promise.all([ctx.client.describe(baseNode).catch(() => null), ctx.client.get(path)]);
    if (current.kind !== "leaf" || typeof current.value !== "number") {
        throw new WingValueError(`${path} is not a numeric leaf — adjustValueByDelta only works on numeric values.`);
    }
    const param = description ? parseWingDescribeParams(description.lines).find((p) => p.key === key) : undefined;
    const oldValue = current.value;
    let newValue = oldValue + delta;
    let clamped = false;
    if (param?.min !== undefined && newValue < param.min) {
        newValue = param.min;
        clamped = true;
    }
    if (param?.max !== undefined && newValue > param.max) {
        newValue = param.max;
        clamped = true;
    }
    const ack = await ctx.client.bulkSet(baseNode, { [key]: newValue });
    memory.set(path, { ...memory.get(path), lastAdjust: { oldValue, newValue } });
    return { path, oldValue, newValue, clamped, ack };
}
/** Reverts the single most recent `adjustValueByDelta` call for this path. */
export async function undoLastAdjust(ctx, path) {
    const entry = memory.get(path);
    if (!entry?.lastAdjust) {
        throw new WingValueError(`No adjustment recorded for ${path} — call adjustValueByDelta first.`);
    }
    const { oldValue } = entry.lastAdjust;
    const { baseNode, key } = splitLeafPath(path);
    const ack = await ctx.client.bulkSet(baseNode, { [key]: oldValue });
    memory.set(path, { ...entry, lastAdjust: undefined });
    return { path, value: oldValue, ack };
}
//# sourceMappingURL=wing-value-memory.js.map
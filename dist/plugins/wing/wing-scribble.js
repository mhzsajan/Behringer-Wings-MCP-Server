import { WingValueError } from "./wing-errors.js";
import { resolveStripPath } from "./wing-node-paths.js";
import { wingColorName, wingIconName } from "./wing-param-catalog.js";
export const SCRIBBLE_STRIP_TYPES = ["channel", "aux", "bus", "main", "matrix", "dca"];
/** Reads a strip's scribble light on/off, color, and icon in one call. */
export async function getScribble(ctx, type, index) {
    const basePath = resolveStripPath(type, index);
    const [ledResult, colResult, iconResult] = await Promise.all([
        ctx.client.get(`${basePath}/led`),
        ctx.client.get(`${basePath}/col`),
        ctx.client.get(`${basePath}/icon`),
    ]);
    const led = ledResult.kind === "leaf" ? Number(ledResult.display ?? ledResult.value) : 0;
    // 1-based, as displayed: `value` is decoded from the display string (decodeIntReply).
    const col = colResult.kind === "leaf" ? Number(colResult.value) : 1;
    const icon = iconResult.kind === "leaf" ? Number(iconResult.display ?? iconResult.value) : 0;
    return { type, index, led, col, colorName: wingColorName(col), icon, iconName: wingIconName(icon) };
}
/**
 * Shared 1..18 `col` / 0..999 `icon` range guard. Used by `setScribble` (strips) and
 * `setSourceProps` (physical inputs, wing-source.ts) so the two paths reject the same
 * out-of-range values with the same message.
 */
export function assertColIconInRange(col, icon) {
    if (col !== undefined && (!Number.isInteger(col) || col < 1 || col > 18)) {
        throw new WingValueError(`col must be an integer between 1 and 18 (got ${col}).`);
    }
    if (icon !== undefined && (!Number.isInteger(icon) || icon < 0 || icon > 999)) {
        throw new WingValueError(`icon must be an integer between 0 and 999 (got ${icon}).`);
    }
}
/** Sets any subset of a strip's scribble light on/off, color, and icon in a single bulk-set call. */
export async function setScribble(ctx, opts) {
    const { type, index, led, col, icon } = opts;
    if (led === undefined && col === undefined && icon === undefined) {
        throw new WingValueError("At least one of led, col, or icon must be provided.");
    }
    if (led !== undefined && (!Number.isInteger(led) || led < 0 || led > 1)) {
        throw new WingValueError(`led must be 0 or 1 (got ${led}).`);
    }
    assertColIconInRange(col, icon);
    const basePath = resolveStripPath(type, index);
    const assignments = {};
    if (led !== undefined)
        assignments.led = led;
    if (col !== undefined)
        assignments.col = col;
    if (icon !== undefined)
        assignments.icon = icon;
    const ack = await ctx.client.bulkSet(basePath, assignments);
    return { type, index, ack };
}
//# sourceMappingURL=wing-scribble.js.map
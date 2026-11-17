import { WingValueError } from "./wing-errors.js";
/**
 * Console lighting node (`/$ctl/cfg/lights`): 11 independent backlight/intensity zones, each an
 * integer percentage. Verified against `docs/WING_Remote-Protocols-3.1-03.pdf` — most zones accept
 * 0..100, but `leds`, `chlcds`, `chedit`, and `main` have a firmware-enforced floor of 5 (they can't
 * be switched fully off). No field in this node is marked `[RO]`.
 */
export const LIGHTING_ZONE_RANGES = {
    btns: { min: 0, max: 100 },
    leds: { min: 5, max: 100 },
    meters: { min: 0, max: 100 },
    rgbleds: { min: 0, max: 100 },
    chlcds: { min: 5, max: 100 },
    chlcdctr: { min: 0, max: 100 },
    chedit: { min: 5, max: 100 },
    main: { min: 5, max: 100 },
    glow: { min: 0, max: 100 },
    patch: { min: 0, max: 100 },
    lamp: { min: 0, max: 100 },
};
export const LIGHTING_ZONES = Object.keys(LIGHTING_ZONE_RANGES);
function asNumber(value, fallback = 0) {
    if (value === undefined)
        return fallback;
    const n = Number(value);
    return Number.isFinite(n) ? n : fallback;
}
/** Reads the current intensity of all 11 lighting zones. */
export async function getLightingStatus(ctx) {
    const flat = await ctx.client.dump("/$ctl/cfg/lights");
    const status = {};
    for (const zone of LIGHTING_ZONES) {
        status[zone] = asNumber(flat[zone]);
    }
    return status;
}
/** Sets any subset of the 11 lighting zones' intensities in a single bulk-set call. */
export async function setLighting(ctx, opts) {
    const entries = Object.entries(opts).filter(([, value]) => value !== undefined);
    if (entries.length === 0) {
        throw new WingValueError(`At least one lighting zone must be provided (${LIGHTING_ZONES.join(", ")}).`);
    }
    const assignments = {};
    for (const [zone, value] of entries) {
        const range = LIGHTING_ZONE_RANGES[zone];
        if (!range) {
            throw new WingValueError(`Unknown lighting zone: ${zone} (expected one of ${LIGHTING_ZONES.join(", ")}).`);
        }
        if (!Number.isInteger(value) || value < range.min || value > range.max) {
            throw new WingValueError(`${zone} must be an integer between ${range.min} and ${range.max} (got ${value}).`);
        }
        assignments[zone] = value;
    }
    const ack = await ctx.client.bulkSet("/$ctl/cfg/lights", assignments);
    return { ack };
}
//# sourceMappingURL=wing-lighting.js.map
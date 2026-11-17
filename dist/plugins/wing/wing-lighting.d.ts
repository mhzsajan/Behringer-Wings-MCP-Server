import type { WingBulkSetResult } from "./wing-osc-client.js";
import type { WingPluginContext } from "./wing-plugin.js";
/**
 * Console lighting node (`/$ctl/cfg/lights`): 11 independent backlight/intensity zones, each an
 * integer percentage. Verified against `docs/WING_Remote-Protocols-3.1-03.pdf` — most zones accept
 * 0..100, but `leds`, `chlcds`, `chedit`, and `main` have a firmware-enforced floor of 5 (they can't
 * be switched fully off). No field in this node is marked `[RO]`.
 */
export declare const LIGHTING_ZONE_RANGES: {
    readonly btns: {
        readonly min: 0;
        readonly max: 100;
    };
    readonly leds: {
        readonly min: 5;
        readonly max: 100;
    };
    readonly meters: {
        readonly min: 0;
        readonly max: 100;
    };
    readonly rgbleds: {
        readonly min: 0;
        readonly max: 100;
    };
    readonly chlcds: {
        readonly min: 5;
        readonly max: 100;
    };
    readonly chlcdctr: {
        readonly min: 0;
        readonly max: 100;
    };
    readonly chedit: {
        readonly min: 5;
        readonly max: 100;
    };
    readonly main: {
        readonly min: 5;
        readonly max: 100;
    };
    readonly glow: {
        readonly min: 0;
        readonly max: 100;
    };
    readonly patch: {
        readonly min: 0;
        readonly max: 100;
    };
    readonly lamp: {
        readonly min: 0;
        readonly max: 100;
    };
};
export declare const LIGHTING_ZONES: LightingZone[];
export type LightingZone = keyof typeof LIGHTING_ZONE_RANGES;
export type LightingStatus = Record<LightingZone, number>;
/** Reads the current intensity of all 11 lighting zones. */
export declare function getLightingStatus(ctx: WingPluginContext): Promise<LightingStatus>;
export interface LightingAck {
    ack: WingBulkSetResult;
}
export type SetLightingOptions = Partial<Record<LightingZone, number>>;
/** Sets any subset of the 11 lighting zones' intensities in a single bulk-set call. */
export declare function setLighting(ctx: WingPluginContext, opts: SetLightingOptions): Promise<LightingAck>;

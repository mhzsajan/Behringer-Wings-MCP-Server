import { z } from "zod";
import type { WingBulkSetResult } from "./wing-osc-client.js";
import type { WingPluginContext } from "./wing-plugin.js";
/**
 * A physical input source's own console-surface identity + preamp settings, carried on
 * `/io/in/<GROUP>/<n>` (verified against real hardware — see the `/io/in/:group/:index` route doc
 * in http-routes/): `name` / `col` / `icon`, plus preamp `g` (gain trim, dB), `vph` (48V phantom),
 * `pol` (polarity invert), and `mute`.
 *
 * This is the same name/color/icon you assign to a channel/bus strip via `wing_set_scribble`, but on
 * the physical socket itself — and it is exactly what a channel/aux shows when its
 * name/customization is linked to its source (`clink`, see wing-input-patch.ts). Unlike a strip's
 * scribble there is NO `led`: a physical input has no scribble light.
 *
 * `gain` / `phantom48v` / `polarityInverted` / `mute` come back as `null` when the leaf does not
 * exist for that group (e.g. a digital input has no 48V) rather than being invented as a value.
 */
export interface SourceProps {
    group: string;
    index: number;
    name: string;
    col: number;
    colorName: string | undefined;
    icon: number;
    iconName: string | undefined;
    gain: number | null;
    phantom48v: boolean | null;
    polarityInverted: boolean | null;
    mute: boolean | null;
}
export interface SetSourcePropsOptions {
    group: string;
    index: number;
    name?: string;
    col?: number;
    icon?: number;
    gain?: number;
    phantom48v?: boolean;
    polarityInverted?: boolean;
    mute?: boolean;
}
/**
 * The fields of a source write, with the same bounds the `wing_set_source` tool takes
 * (tools/source.ts). The dashboard's `POST /io/in/:group/:index/props` parses its body with this,
 * so a JSON `"false"` is refused instead of reaching `phantom48v ? 1 : 0` as a truthy string and
 * switching 48V on.
 */
export declare const SET_SOURCE_BODY_SHAPE: {
    name: z.ZodOptional<z.ZodString>;
    col: z.ZodOptional<z.ZodNumber>;
    icon: z.ZodOptional<z.ZodNumber>;
    gain: z.ZodOptional<z.ZodNumber>;
    phantom48v: z.ZodOptional<z.ZodBoolean>;
    polarityInverted: z.ZodOptional<z.ZodBoolean>;
    mute: z.ZodOptional<z.ZodBoolean>;
};
export interface SourcePropsAck {
    group: string;
    index: number;
    ack: WingBulkSetResult;
}
/**
 * Reads a physical input source's identity + preamp settings in one shot. Each leaf is fetched
 * independently and a missing/unreadable one degrades to a null-ish default rather than failing the
 * whole call (a given group may simply not expose `vph`/`pol`/etc.).
 */
export declare function getSourceProps(ctx: WingPluginContext, group: string, index: number): Promise<SourceProps>;
/**
 * Sets any subset of a physical input source's name/color/icon/gain/48V/polarity/mute in one
 * ACK'd bulk-set on `/io/in/<group>/<n>`.
 *
 * The `group` is deliberately NOT validated against a fixed list — group names and counts vary by
 * console model and are discovered live, exactly like `setInputConnection` in wing-input-patch.ts.
 * An unknown group, or a `vph` write on a group with no phantom power, is rejected by the console
 * itself (`ack.ok === false`), not here.
 */
export declare function setSourceProps(ctx: WingPluginContext, opts: SetSourcePropsOptions): Promise<SourcePropsAck>;

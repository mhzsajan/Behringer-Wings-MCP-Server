import { type StripType } from "./wing-node-paths.js";
import type { WingPluginContext } from "./wing-plugin.js";
/** Only channel/aux strips have a physical input to patch — bus/main/matrix/dca/mutegroup don't. */
export type InputPatchStripType = Extract<StripType, "channel" | "aux">;
export declare const INPUT_PATCH_STRIP_TYPES: readonly InputPatchStripType[];
export type InputSlot = "main" | "alt";
export declare const INPUT_SLOTS: readonly InputSlot[];
export interface InputPatchOptions {
    type: InputPatchStripType;
    index: number;
}
export interface PhysicalSource {
    group: string;
    index: number;
}
export interface InputPatchStatus extends InputPatchOptions {
    main: PhysicalSource | null;
    alt: PhysicalSource | null;
    /** true = the Alt source is currently active, false = Main is active. */
    altActive: boolean;
    /**
     * `clink` — true = the strip's name (and, per the console UI, its other identity customization)
     * is linked to its connected physical source rather than kept independently; see
     * `resolveInputNameTarget()` in tools/physical-source.ts for the name-mirroring behavior. An
     * earlier pass wrongly assumed this was `in/set/srcauto` (a real, distinct OSC node whose actual
     * purpose is unrelated) — corrected 2026-08-28 from a live packet capture of the console app's
     * own "link customization to source" toggle, which sends `{path: "/ch/{n}/clink", value: "1"}`.
     * Kept the field/tool name `srcAuto` for API stability rather than renaming call sites.
     */
    srcAuto: boolean;
}
export interface InputPatchAck extends InputPatchOptions {
    ack: {
        status: string;
        ok: boolean;
        raw: string;
    };
}
export interface SetInputConnectionOptions extends InputPatchOptions {
    slot: InputSlot;
    grp: string;
    in: number;
}
export interface SetAltSourceActiveOptions extends InputPatchOptions {
    active: boolean;
}
export interface SetSrcAutoOptions extends InputPatchOptions {
    linked: boolean;
}
export declare function getInputPatch(ctx: WingPluginContext, opts: InputPatchOptions): Promise<InputPatchStatus>;
/**
 * Patches a channel/aux's Main or Alt physical input source. `grp` is one of the console's physical
 * source groups (LCL, AUX, A/B/C AES50, SC, USB, CRD, MOD, PLAY, AES, USR, OSC, ...) — deliberately
 * not validated against a fixed enum here since, like `ioInPath`, group names and counts vary by
 * console model and are discovered live rather than hardcoded; an invalid group is rejected by the
 * console itself (ack.ok === false) rather than by this function. `in` is the 1-based physical input
 * index within that group, matching what `getInputPatch`/`resolvePhysicalSource` report back (they
 * decode the console's 0-based wire value via its `display` field) — confirm this round-trips
 * correctly during the feature's live test, since the Alt slot's encoding hasn't been independently
 * verified against real hardware the way Main's has.
 */
export declare function setInputConnection(ctx: WingPluginContext, opts: SetInputConnectionOptions): Promise<InputPatchAck>;
/**
 * Verified live against real hardware: `in/set/altsrc` only has any effect while the console-wide
 * `/io/altsw` switch is on — while it's off, every strip reads/behaves as Main regardless of its
 * own stored `altsrc` bit (a per-strip selection made while the global switch was off stays stored
 * but dormant, and re-surfaces once the global switch turns back on). Also verified live: writing
 * `active: true` (Main→Alt) reliably sticks, but on this firmware writing `active: false` back
 * (Alt→Main) did NOT take effect via any OSC write method tried (bulkSet, fire-and-forget set, or
 * the `toggle`/-1 convention) once a strip had already been switched to Alt — the console
 * acknowledges the write as OK without applying it. The only confirmed-reliable way to force Main
 * behavior console-wide is turning the global `/io/altsw` switch off via `setGlobalAltSwitch`.
 */
export declare function setAltSourceActive(ctx: WingPluginContext, opts: SetAltSourceActiveOptions): Promise<InputPatchAck>;
/**
 * Sets `clink` — whether a channel/aux's name (and, per the console UI, its other identity
 * customization) is linked to its connected physical source. Linking it (true) means a future rename
 * via `wing_channel_set_name` silently redirects to renaming the source instead — see
 * `resolveInputNameTarget()` in tools/physical-source.ts, which already reads this same node for that
 * purpose but never writes it.
 */
export declare function setSrcAuto(ctx: WingPluginContext, opts: SetSrcAutoOptions): Promise<InputPatchAck>;
export interface GlobalAltSwitchStatus {
    on: boolean;
    autoOverride: boolean;
}
export interface GlobalAltSwitchAck {
    ack: {
        status: string;
        ok: boolean;
        raw: string;
    };
}
export interface SetGlobalAltSwitchOptions {
    on?: boolean;
    autoOverride?: boolean;
}
/** Console-wide Alt switch — independent of any single channel/aux's own Main/Alt selector. */
export declare function getGlobalAltSwitch(ctx: WingPluginContext): Promise<GlobalAltSwitchStatus>;
export declare function setGlobalAltSwitch(ctx: WingPluginContext, opts: SetGlobalAltSwitchOptions): Promise<GlobalAltSwitchAck>;

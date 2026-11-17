import { type StripType } from "./wing-node-paths.js";
import type { WingBulkSetResult } from "./wing-osc-client.js";
import type { WingPluginContext } from "./wing-plugin.js";
import type { ReportedValue } from "./wing-value-codec.js";
/**
 * "Control room" solo & monitoring: the per-strip solo switch, the global solo-behavior config node
 * (`/cfg/solo`), and the two control-room monitor buses (`/cfg/mon/1` = Monitor A, `/cfg/mon/2` =
 * Monitor B). Verified against `docs/WING_Remote-Protocols-3.1-03.pdf` (p.33-35).
 *
 * Monitor bus EQ (`/cfg/mon/{1,2}/eq/*`, 23 leaves) is deliberately NOT modeled here — it's a plain
 * parametric EQ, readable/writable via the generic `wing_get`/`wing_set`/`wing_dump` tools, so a
 * dedicated wrapper would add validation/UX value nowhere near what the per-strip and config-node
 * fields below need. Its shape is its own, though (confirmed live 2026-09-16): `on`, six full bands
 * (`1g/1f/1q` .. `6g/6f/6q`) and two TRUE shelves — `lsg`/`lsf` (20 Hz - 2 kHz) and `hsg`/`hsf`
 * (200 Hz - 20 kHz), with no Q and no band-type selector, plus no `mdl`, `mix` or `tilt`. So it is
 * NOT the same node shape as a channel EQ (`lg/lf/lq/leq` .. `hg/hf/hq/heq`) or a bus/main/matrix
 * EQ (that plus bands 5-6 and `tilt`) — don't reuse either one's field names against it.
 *
 * The monitor bus level field carries a documented footnote: it is READ-ONLY (as `$lvl`) when a
 * physical monitor level knob drives it, and settable (as plain `lvl`, no `$`) when it doesn't —
 * confirmed live to vary PER BUS on the same console (this unit's Monitor A/bus 1 has a knob, its
 * Monitor B/bus 2 doesn't). getMonitorBus() detects which shape applies per read; this module exposes
 * it for reading only — no setter — since a per-bus-conditional writer is more machinery than this
 * one field is worth. Use the generic `wing_set` tool for the rare case of writing bus 2's plain
 * `lvl` directly (`levelReadOnly: false` in the read result signals that it's settable).
 */
export type SoloStripType = Exclude<StripType, "mutegroup">;
export declare const SOLO_STRIP_TYPES: readonly SoloStripType[];
export interface StripSoloStatus {
    type: SoloStripType;
    index: number;
    solo: boolean;
    soloLed: number;
    soloSafe?: boolean;
    preSolo?: boolean;
}
/** Reads a strip's solo switch, solo LED state, and (channel/aux only) solo-safe and presolo. */
export declare function getStripSolo(ctx: WingPluginContext, type: SoloStripType, index: number): Promise<StripSoloStatus>;
export interface SetStripSoloOptions {
    type: SoloStripType;
    index: number;
    solo?: boolean;
    soloSafe?: boolean;
}
export interface StripSoloAck {
    type: SoloStripType;
    index: number;
    ack: WingBulkSetResult;
}
/** Sets a strip's solo switch and/or (channel/aux only) solo-safe flag in a single bulk-set call. */
export declare function setStripSolo(ctx: WingPluginContext, opts: SetStripSoloOptions): Promise<StripSoloAck>;
export declare const SOLO_MODE_VALUES: readonly ["LIVE", "STUDIO", "SIP"];
export type SoloMode = (typeof SOLO_MODE_VALUES)[number];
export declare const SOLO_MONITOR_DEST_VALUES: readonly ["PH", "SPK", "PH+SPK"];
export type SoloMonitorDest = (typeof SOLO_MONITOR_DEST_VALUES)[number];
export declare const SOLO_TAP_VALUES: readonly ["PFL", "AFL"];
export type SoloTap = (typeof SOLO_TAP_VALUES)[number];
export declare const SOURCE_SOLO_ASSIGN_VALUES: readonly ["OFF", "CH39", "AUX7"];
export type SourceSoloAssign = (typeof SOURCE_SOLO_ASSIGN_VALUES)[number];
export interface SoloConfig {
    mode: ReportedValue<SoloMode>;
    monitor: ReportedValue<SoloMonitorDest>;
    mute: boolean;
    dim: boolean;
    mono: boolean;
    flip: boolean;
    channelTap: ReportedValue<SoloTap>;
    busTap: ReportedValue<SoloTap>;
    mainTap: ReportedValue<SoloTap>;
    matrixTap: ReportedValue<SoloTap>;
    sourceSoloAssign: ReportedValue<SourceSoloAssign>;
    sourceSoloOn: boolean;
    sourceSoloGroup: number;
    sourceSoloIn: number;
}
/**
 * Reads the global solo-behavior config node: mode, monitor destination, dim/mono/flip, tap points,
 * and source-solo assignment. Verified live against real hardware: `/cfg/solo`'s six `$`-prefixed
 * fields ($dim, $mono, $flip, $srcsolo, $srcsgrp, $srcsin) are silently omitted from a `dump()` reply
 * (same class of firmware behavior already documented for the USB player's `$`-prefixed status
 * fields in wing-usb-player.ts) even though they read and write fine individually — dump() alone
 * would make every one of them look permanently stuck at its fallback default. Read individually via
 * `get()` instead, alongside the single `dump()` for the other eight (non-`$`) fields.
 */
export declare function getSoloConfig(ctx: WingPluginContext): Promise<SoloConfig>;
export interface SetSoloConfigOptions {
    mode?: SoloMode;
    monitor?: SoloMonitorDest;
    mute?: boolean;
    dim?: boolean;
    mono?: boolean;
    flip?: boolean;
    channelTap?: SoloTap;
    busTap?: SoloTap;
    mainTap?: SoloTap;
    matrixTap?: SoloTap;
    sourceSoloAssign?: SourceSoloAssign;
    sourceSoloOn?: boolean;
    sourceSoloGroup?: number;
    sourceSoloIn?: number;
}
export interface SoloConfigAck {
    ack: WingBulkSetResult;
}
/** Sets any subset of the global solo-behavior config node in a single bulk-set call. */
export declare function setSoloConfig(ctx: WingPluginContext, opts: SetSoloConfigOptions): Promise<SoloConfigAck>;
/** Valid `/cfg/mon/{n}/src` tokens: "OFF" or "<TYPE>.<N>" for MAIN/MTX/BUS/AUX. */
export declare const MONITOR_BUS_SRC_VALUES: readonly ["OFF", ...string[]];
/** Valid `/cfg/mon/{n}/dirin` tokens: "OFF" or "<TYPE>.<N>" for CH/AUX/BUS/MAIN/MTX. */
export declare const MONITOR_BUS_DIRIN_VALUES: readonly ["OFF", ...string[]];
export type MonitorBusIndex = 1 | 2;
export interface MonitorBusStatus {
    bus: MonitorBusIndex;
    levelDb: number;
    levelReadOnly: boolean;
    invert: boolean;
    pan: number;
    width: number;
    limiterDb: number;
    delayOn: boolean;
    delayMeters: number;
    dimLevelDb: number;
    pflDimDb: number;
    bandSoloTrimDb: number;
    sourceLevelDb: number;
    sourceMixDb: number;
    source: string;
    directIn: string;
    faderLevelDb: number;
    tags: string;
}
/**
 * Reads a control-room monitor bus's core routing/level/dynamics fields (Monitor A = 1, Monitor B =
 * 2). Does not include the EQ node — see this module's header comment. Verified live against real
 * hardware: like `/cfg/solo`'s `$`-prefixed fields (see getSoloConfig's doc comment), `$lvlact` is
 * silently omitted from a `dump()` reply on this node — read individually via `get()`.
 *
 * The level field itself is even more inconsistent than that: on this console, Monitor A (bus 1) has
 * a dedicated physical knob, so its level field is `$lvl` — `$`-prefixed (dropped from dump(), same
 * as above) AND documented+confirmed read-only (per the PDF's `$lvl` footnote: "considered RO on the
 * full-size WING... settable for other devices where the actual surface control potentiometer is not
 * present"). Monitor B (bus 2) apparently has no such dedicated knob on this unit, so its level field
 * is instead the plain, settable `lvl` (no `$`, appears in dump() normally, no RO marker in
 * describe()). A hardcoded assumption of one shape for both buses made bus 2 reads either silently
 * wrong (reading the nonexistent `$lvl` returns nothing) or, worse, hang for a full request timeout
 * (a GET for an address the console has nothing bound to on that bus never gets a reply at all) —
 * confirmed both live. Detecting which shape applies from dump()'s own reply (whether `lvl` shows up
 * there or not) avoids ever guessing wrong or eating that timeout.
 */
export declare function getMonitorBus(ctx: WingPluginContext, bus: MonitorBusIndex): Promise<MonitorBusStatus>;
export interface SetMonitorBusOptions {
    bus: MonitorBusIndex;
    invert?: boolean;
    pan?: number;
    width?: number;
    limiterDb?: number;
    delayOn?: boolean;
    delayMeters?: number;
    dimLevelDb?: number;
    pflDimDb?: number;
    bandSoloTrimDb?: number;
    sourceLevelDb?: number;
    sourceMixDb?: number;
    source?: string;
    directIn?: string;
    tags?: string;
}
export interface MonitorBusAck {
    bus: MonitorBusIndex;
    ack: WingBulkSetResult;
}
/**
 * Sets any subset of a control-room monitor bus's core fields in a single bulk-set call.
 * `$lvl`/`$lvlact` have no setter here — `$lvl` is documented read-only on the full-size WING (see
 * this module's header comment); adjust it from the physical monitor knob instead.
 */
export declare function setMonitorBus(ctx: WingPluginContext, opts: SetMonitorBusOptions): Promise<MonitorBusAck>;

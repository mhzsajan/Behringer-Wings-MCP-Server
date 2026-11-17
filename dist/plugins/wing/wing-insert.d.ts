import { type StripType } from "./wing-node-paths.js";
import type { WingPluginContext } from "./wing-plugin.js";
/**
 * Pre-insert exists on every strip type that has processing at all (channel/aux/bus/main/matrix).
 * Post-insert is verified against the protocol reference to NOT exist on aux (aux has no
 * post-processing insert stage) — every other type has both.
 */
export type InsertStripType = Extract<StripType, "channel" | "aux" | "bus" | "main" | "matrix">;
export declare const INSERT_STRIP_TYPES: readonly InsertStripType[];
export type InsertSlot = "pre" | "post";
export declare const INSERT_SLOTS: readonly InsertSlot[];
/** "NONE" (bypassed) or one of the console's 16 FX engine slots. */
export declare const INSERT_FX_OPTIONS: readonly ["NONE", ...string[]];
export type InsertFx = (typeof INSERT_FX_OPTIONS)[number];
/** Post-insert routing mode — pre-insert has no equivalent field. */
export declare const POST_INSERT_MODES: readonly ["FX", "AUTO_X", "AUTO_Y"];
export type PostInsertMode = (typeof POST_INSERT_MODES)[number];
export interface InsertOptions {
    type: InsertStripType;
    index: number;
    slot: InsertSlot;
}
export interface InsertStatus extends InsertOptions {
    on: boolean;
    fx: InsertFx;
    /** Only present for slot "post" — pre-insert has no mode field. */
    mode?: string;
    /** Wet/dry mix in dB, -12..12 — only present for slot "post". */
    w?: number;
    /** Read-only link/routing status reported by the console, if it replied. */
    status: string | null;
}
export interface SetInsertOptions extends InsertOptions {
    on?: boolean;
    fx?: InsertFx;
    mode?: PostInsertMode;
    w?: number;
}
export interface InsertAck extends InsertOptions {
    ack: {
        status: string;
        ok: boolean;
        raw: string;
    };
}
export declare function getInsertStatus(ctx: WingPluginContext, opts: InsertOptions): Promise<InsertStatus>;
export declare function setInsert(ctx: WingPluginContext, opts: SetInsertOptions): Promise<InsertAck>;

import type { WingPluginContext } from "./wing-plugin.js";
/** What happened to one key of a verified write. */
export interface WingWriteKeyResult {
    key: string;
    path: string;
    /** What the caller asked for. */
    requested: number | string;
    /** What was actually sent, after catalog validation/clamping. */
    sent: number | string;
    /** The value before the write (`null` if it could not be read). */
    previous: number | string | null;
    /** Read back after the write; absent on a dry run or with `verify: false`. */
    stored?: number | string | null;
    /** `stored` equals `sent` (numbers within the console's quantization). Absent when not verified. */
    match?: boolean;
    audible: boolean;
}
export interface WingWriteResult {
    /** "OK", "MISMATCH", "DRY RUN", or the console's own error ack ("NODE NOT FOUND", ...). */
    status: string;
    ok: boolean;
    dryRun: boolean;
    /** True if any written key changes the sound (see `isAudibleWrite`). */
    audible: boolean;
    /** Journal batch the write was recorded in — pass it to `wing_undo`. */
    batchId?: string;
    /**
     * On a write the console rejected: the paths it stored anyway, read back and journaled. A rejected
     * bulk-set is not all-or-nothing (see `writeAssignments`).
     */
    applied?: string[];
    results: WingWriteKeyResult[];
    raw?: string;
}
export interface WingWriteOptions {
    /** Read every key back after writing and compare. Default true. */
    verify?: boolean;
    /** Report current vs target for every key without writing anything. */
    dryRun?: boolean;
    /** Required for an audible write while `showMode` is on. */
    confirm?: boolean;
}
/**
 * Whether a value read back matches what was sent. Strings must match exactly (that is the whole
 * point: "TBSamuel" is not "TB Samuel"). Numbers are compared within the console's quantization —
 * a low-cut sent as 100 Hz is stored as 100.2, a fader as the nearest of its 1024 steps — so the
 * tolerance is 2% of the value or 0.06 absolute, whichever is larger. A numeric string ("1", "1k50",
 * "-oo") and the number it stands for are the same value.
 *
 * With a `path` the catalog types, an integer parameter (an input number, a mute, a color, an icon)
 * must match exactly: 2% of 50 is a whole step, so input 50 stored as 51 used to pass.
 */
export declare function valuesMatch(sent: number | string, stored: number | string | null | undefined, path?: string): boolean;
export declare function assertShowModeAllows(ctx: WingPluginContext, audiblePaths: string[], confirm: boolean | undefined): void;
/**
 * The verified write every generic and identity tool goes through: validate, refuse an unconfirmed
 * audible write in show mode, read the current values, write in one ACK'd bulk-set, then read every
 * key back. The console's "OK" ack is not trusted on its own — verified against real hardware that
 * it acks values it then stores differently (see `encodeBulkSetValue`).
 */
export declare function writeAssignments(ctx: WingPluginContext, baseNode: string, assignments: Record<string, number | string>, opts?: WingWriteOptions): Promise<WingWriteResult>;
/** One line per key, for a tool's text content. */
export declare function describeWriteResult(result: WingWriteResult): string;

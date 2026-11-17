import type { WingBulkSetResult } from "./wing-osc-client.js";
import type { WingPluginContext } from "./wing-plugin.js";
/**
 * The USB media player/recorder module: verified against real hardware that WING (at least this
 * Rack unit's firmware) exposes exactly one combined `/play` + `/rec` module operating on
 * whatever's plugged into its single USB port — there is no separate SD-card module. Its live
 * status fields (song/artist/position/recording state, etc.) are all "$"-prefixed and are *not*
 * included in a `dump()` (unlike every other node in this file) — dump() only returns the
 * writable config (repeat/resolution/channels), so each status field needs its own GET.
 *
 * Shared by the `wing_usb_*` MCP tools and the `/media*` REST routes — both call these same
 * functions rather than each re-implementing the OSC calls.
 */
export declare const USB_PLAY_ACTIONS: readonly ["IDLE", "STOP", "PLAY", "PAUSE", "NEXT", "PREV", "PLAYFILE"];
export type UsbPlayAction = (typeof USB_PLAY_ACTIONS)[number];
export declare const USB_REC_ACTIONS: readonly ["IDLE", "STOP", "REC", "PAUSE", "NEWFILE"];
export type UsbRecAction = (typeof USB_REC_ACTIONS)[number];
export interface UsbMediaState {
    usb: {
        state: string;
        volumeName: string;
    };
    play: {
        state: string;
        currentIndex: number | null;
        songs: {
            index: number;
            name: string;
        }[];
        file: string;
        song: string;
        album: string;
        artist: string;
        pos: {
            display: string;
            seconds: number;
        };
        total: {
            display: string;
            seconds: number;
        };
        resolution: string;
        channels: string;
        rate: string;
        format: string;
        repeat: boolean;
    };
    rec: {
        state: string;
        file: string;
        path: string;
        time: {
            display: string;
            seconds: number;
        };
        resolution: string;
        channels: string;
    };
}
/** Reads the full USB player/recorder state in one batch, bounded by a timeout budget so a slow
 * console degrades to a clear error instead of hanging the caller indefinitely. */
export declare function getUsbPlayerState(ctx: WingPluginContext): Promise<UsbMediaState>;
export interface UsbPlayOptions {
    action: UsbPlayAction;
    /** Required for PLAYFILE — an arbitrary path, distinct from selecting a track by index. */
    file?: string;
    /** For PLAY only — 1-based index into the `$songs` list returned by `getUsbPlayerState`. */
    index?: number;
}
/** Selecting a track from the browsable `$songs` list and playing it is a single combined write,
 * verified against real hardware: `{$actionidx: N, $action: "PLAY"}`. PLAYFILE instead plays an
 * arbitrary path via `$playfile` rather than an index into `$songs`. */
export declare function runUsbPlayAction(ctx: WingPluginContext, opts: UsbPlayOptions): Promise<WingBulkSetResult>;
export interface UsbRecordOptions {
    action: UsbRecAction;
}
export declare function runUsbRecordAction(ctx: WingPluginContext, opts: UsbRecordOptions): Promise<WingBulkSetResult>;
/** `/play/repeat` was previously only ever read (via `getUsbPlayerState`'s `dump("/play")`), never
 * written — this is the first write path for it. */
export declare function setUsbRepeat(ctx: WingPluginContext, on: boolean): Promise<WingBulkSetResult>;

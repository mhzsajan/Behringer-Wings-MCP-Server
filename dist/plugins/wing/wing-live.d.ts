import type { WingBulkSetResult } from "./wing-osc-client.js";
import type { WingPluginContext } from "./wing-plugin.js";
/**
 * The WING Live expansion card: one physical card with two independent SD card slots (numbered 1
 * and 2 in the protocol reference — "2x 32 inputs from one or two SD cards"), each recording/
 * playing its own session. `/cards/$type` reports which expansion card (if any) is installed —
 * checked first so a console with no WING Live card (or a different card, e.g. WDANTE/WMADI)
 * never touches `/cards/wlive/*` at all, rather than risking a timeout on a subtree that may not
 * exist. Not verified against real WING Live hardware (none was available at implementation time)
 * — every field/path below is transcribed directly from the protocol reference's "Cards Settings"
 * section, and getWLiveStatus() degrades a per-slot read failure to `reachable: false` rather than
 * throwing, so a slot without an SD card inserted (or without the card physically installed) is
 * reported, not crashed on.
 */
export declare const WLIVE_CARD_SLOTS: readonly [1, 2];
export type WLiveCardSlot = (typeof WLIVE_CARD_SLOTS)[number];
export declare const WLIVE_TRANSPORT_ACTIONS: readonly ["STOP", "PPAUSE", "PLAY", "REC"];
export type WLiveTransportAction = (typeof WLIVE_TRANSPORT_ACTIONS)[number];
export declare const WLIVE_SESSION_ACTIONS: readonly ["open", "delete", "rename"];
export type WLiveSessionAction = (typeof WLIVE_SESSION_ACTIONS)[number];
export declare const WLIVE_MARKER_ACTIONS: readonly ["set", "edit", "goto", "delete", "seek"];
export type WLiveMarkerAction = (typeof WLIVE_MARKER_ACTIONS)[number];
export interface WLiveGlobalSettings {
    sdlink: string;
    actLink: string;
    battState: string;
    autoIn: string;
    meters: boolean;
    autoStop: string;
    autoPlay: string;
    autoRec: string;
}
export interface WLiveCardStatus {
    card: WLiveCardSlot;
    /** false if this slot's status couldn't be read (no card installed, no SD inserted, timeout). */
    reachable: boolean;
    state: string;
    etimeMs: number;
    sdFreeMs: number;
    sdSizeGb: number;
    sdState: string;
    sessions: number;
    markers: number;
    sessionLenMs: number;
    sessionPos: number;
    markerPos: number;
    tracks: string;
    rate: string;
    linkedPos: number;
    startMs: number;
    stopMs: number;
    errorMessage: string;
    errorCode: number;
    recTracks: string;
    playMode: string;
}
export interface WLiveOverview {
    installed: boolean;
    cardType: string;
    global: WLiveGlobalSettings | null;
    cards: WLiveCardStatus[];
}
/**
 * Full WING Live status: which expansion card (if any) is installed, its global settings, and
 * per-slot (1/2) session/recording status. Returns `installed: false` with no per-slot reads at
 * all when `/cards/$type` isn't "WLIVE" — safe to call on a console with no WING Live card.
 */
export declare function getWLiveStatus(ctx: WingPluginContext): Promise<WLiveOverview>;
export interface WLiveTransportOptions {
    card: number;
    action: WLiveTransportAction;
}
/** Transport control (stop/pause/play/record) for one WING Live SD slot. */
export declare function runWLiveTransport(ctx: WingPluginContext, opts: WLiveTransportOptions): Promise<WingBulkSetResult>;
export interface WLiveSessionOptions {
    card: number;
    action: WLiveSessionAction;
    /** Required for "open"/"delete" — session # (0..100). */
    sessionIndex?: number;
    /** Required for "rename". The console only applies this while the slot is stopped. */
    name?: string;
}
/**
 * Opens, deletes, or renames a session on one WING Live SD slot. Validated here (not just in the
 * MCP tool's Zod schema) so a REST caller gets the same rejection as an MCP caller, instead of an
 * out-of-range sessionIndex or an overlong name reaching the console unchecked.
 */
export declare function manageWLiveSession(ctx: WingPluginContext, opts: WLiveSessionOptions): Promise<WingBulkSetResult>;
export interface WLiveMarkerOptions {
    card: number;
    action: WLiveMarkerAction;
    /** Required for "edit"/"goto"/"delete" — marker # (0..100). */
    markerIndex?: number;
    /** Required for "seek" — target time in milliseconds; the console requires this to be followed
     * by gotomarker=101 to take effect, which this sends in the same bulk-set. 101 is an internal
     * commit signal for THIS action only, never a real marker index — see "goto" below. */
    timeMs?: number;
}
/**
 * Sets, edits, deletes, or jumps to a marker on one WING Live SD slot.
 *
 * "goto" intentionally rejects markerIndex 101: per the protocol reference, `gotomarker=101` isn't a
 * 101st marker — it's a "commit the currently-set stime" signal, meaningful only when paired with a
 * `stime` write in the SAME bulk-set (exactly what "seek" below does). Accepting 101 here would jump
 * to whatever stale `stime` happens to be on the console rather than anywhere the caller intended.
 */
export declare function manageWLiveMarker(ctx: WingPluginContext, opts: WLiveMarkerOptions): Promise<WingBulkSetResult>;
/**
 * Formats the SD card in one WING Live slot — DESTRUCTIVE, erases all sessions on that card.
 * Mirrors wing_save_to_flash's caution: never call this from a loop or without explicit user
 * confirmation of which card and that its contents are expendable.
 */
export declare function formatWLiveCard(ctx: WingPluginContext, card: number): Promise<WingBulkSetResult>;

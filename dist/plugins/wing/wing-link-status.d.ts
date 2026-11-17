import type { WingPluginContext } from "./wing-plugin.js";
/** AES50 link ports, per the protocol reference's `/$stat/{A,B,C}` status nodes. */
export declare const AES_PORTS: readonly ["A", "B", "C"];
export type AesPort = (typeof AES_PORTS)[number];
export interface AesPortStatus {
    port: AesPort;
    /** "-" (nothing connected), "OK", "ERR", or "UPD" (firmware mismatch/updating) — per the protocol reference. */
    state: string;
    device: string;
    errorsCorrected: number;
    errorsUncorrected: number;
    /** Name of the console connected on this port, empty if none. */
    remoteName: string;
}
export interface StageConnectStatus {
    status: string;
    devices: string;
    upstreamCount: number;
    downstreamCount: number;
}
export interface AesLinkStatus {
    ports: AesPortStatus[];
    stageConnect: StageConnectStatus;
}
/**
 * Reads AES50 A/B/C link status plus StageConnect status via a single `dump("/$stat")` call.
 * `dump()`'s flat-assignment parser is known to mis-key entries (a stray leading ".") on nodes with
 * enough nested sub-sections — verified live elsewhere for a channel's many nested groups (see
 * `getTags()` in http-routes/) — but `/$stat` itself is shallow (three flat A/B/C branches, no
 * further nesting within them, plus a dozen root-level leaves) and was verified live against real
 * hardware to dump with clean "A.stat"/"sc_upcnt"/etc. keys, no mis-keying. An earlier version of
 * this function issued 15 individual `get()` calls instead to sidestep that risk entirely, but that
 * was verified live to occasionally time out (502) when the console's single-request OSC queue was
 * also busy with other tab traffic (e.g. the Mixer tab's own polling) — a single `dump()` call is
 * both simpler and more reliable under load. Safe to call when a port has nothing connected —
 * `state` simply reads "-", it doesn't reject or throw.
 */
export declare function getAesLinkStatus(ctx: WingPluginContext): Promise<AesLinkStatus>;
export interface ClearAesErrorsResult {
    port: AesPort;
    ack: {
        status: string;
        ok: boolean;
        raw: string;
    };
}
/** Resets the corrected/uncorrected error counters for one AES50 port. */
export declare function clearAesErrors(ctx: WingPluginContext, port: string): Promise<ClearAesErrorsResult>;

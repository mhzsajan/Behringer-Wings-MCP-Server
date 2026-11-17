import type { WingPluginContext } from "./wing-plugin.js";
/**
 * Channel processing order (Gate/EQ/Dynamics/Insert reordering) — channel-exclusive, verified
 * against real hardware: aux/bus/main/matrix branch listings have no "proc" field at all
 * (consistent with them lacking a Gate stage in the first place). The console reports one of the
 * 24 permutations of the four fixed letters G/E/D/I — that fixed set is pure combinatorics, not
 * something that varies by firmware, so it's generated here once rather than sourced from the
 * console (describe() on this address never replies, the same "list []"-typed dead end as
 * $scenes/$songs — a plain GET/SET works fine).
 *
 * The letter order IS the signal-flow order on the console, left to right = first to last:
 *   G = Gate
 *   E = Equalisation (EQ)
 *   D = Dynamics (compressor)
 *   I = Insert
 * E.g. the default "GEDI" processes Gate, then EQ, then Dynamics, then Insert; "EDGI" processes
 * EQ, then Dynamics, then Gate, then Insert.
 */
export declare const GEDI_PERMUTATIONS: readonly ["GEDI", "GEID", "GIED", "IGED", "GDEI", "GDIE", "GIDE", "IGDE", "EGDI", "EGID", "EIGD", "IEGD", "EDGI", "EDIG", "EIDG", "IEDG", "DEGI", "DEIG", "DIEG", "IDEG", "DGEI", "DGIE", "DIGE", "IDGE"];
export type ProcOrder = (typeof GEDI_PERMUTATIONS)[number];
export declare function isProcOrder(value: string): value is ProcOrder;
export interface ProcOrderStatus {
    channel: number;
    order: ProcOrder;
}
export interface ProcOrderAck extends ProcOrderStatus {
    ack: {
        status: string;
        ok: boolean;
        raw: string;
    };
}
export declare function getProcOrder(ctx: WingPluginContext, channel: number): Promise<ProcOrderStatus>;
export declare function setProcOrder(ctx: WingPluginContext, channel: number, order: string): Promise<ProcOrderAck>;

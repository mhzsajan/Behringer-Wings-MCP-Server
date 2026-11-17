export declare const CHANNEL_COUNT = 40;
export declare const AUX_COUNT = 8;
export declare const BUS_COUNT = 16;
export declare const MAIN_COUNT = 4;
export declare const MATRIX_COUNT = 8;
export declare const DCA_COUNT = 16;
export declare const MUTEGROUP_COUNT = 8;
export declare const FX_COUNT = 16;
/**
 * Fader travel in dB, as the parameter catalog defines it for every `fdr` leaf
 * (wing-param-catalog.ts: channel/bus/main/matrix and DCA all share -144..10, where -144 is the
 * console's "-oo"). Kept here so the tool schemas can advertise the same bounds the console
 * enforces, rather than restating them in prose only.
 */
export declare const FADER_DB_MIN = -144;
export declare const FADER_DB_MAX = 10;
export declare function channelPath(n: number, suffix?: string): string;
export declare function auxPath(n: number, suffix?: string): string;
export declare function busPath(n: number, suffix?: string): string;
export declare function mainPath(n: number, suffix?: string): string;
export declare function matrixPath(n: number, suffix?: string): string;
export declare function dcaPath(n: number, suffix?: string): string;
export declare function mutegroupPath(n: number, suffix?: string): string;
export declare function fxPath(n: number, suffix?: string): string;
/**
 * The plan groups bus/main/matrix under a single discriminated tool family
 * ("type": "bus" | "main" | "mtx") since they share almost the same node
 * shape (fader/mute/pan/EQ/dyn). This resolves that discriminant to the
 * right path builder.
 */
export declare function resolveBusMainMatrixPath(type: "bus" | "main" | "mtx", index: number, suffix?: string): string;
/**
 * The full set of "strip" object types a preset can be captured from/restored to. Spelled out
 * (e.g. "matrix" rather than "mtx") to match the already-public discriminant used by
 * wing_get_group_membership/wing_set_group_membership (tools/groups.ts) rather than the internal
 * "mtx" abbreviation used by resolveBusMainMatrixPath()/wing_set_send — the two conventions already
 * disagree elsewhere in this codebase, so this picks the more explicit, LLM-facing one.
 */
export declare const STRIP_TYPES: readonly ["channel", "aux", "bus", "main", "matrix", "dca", "mutegroup"];
export type StripType = (typeof STRIP_TYPES)[number];
export declare const STRIP_TYPE_COUNTS: Record<StripType, number>;
/** Resolves any of the seven strip types to its node path — the generalized sibling of resolveBusMainMatrixPath(). */
export declare function resolveStripPath(type: StripType, index: number, suffix?: string): string;
/** Path for a channel's send to a bus, e.g. channelPath(3, "send/5/lvl"). */
export declare function sendToBusPath(channel: number, busIndex: number, suffix?: string): string;
/** Path for a channel's send to a matrix, e.g. channelPath(3, "send/MX2/lvl"). */
export declare function sendToMatrixPath(channel: number, mtxIndex: number, suffix?: string): string;
/** Path for a channel's send to a main, e.g. channelPath(3, "main/1/lvl"). */
export declare function sendToMainPath(channel: number, mainIndex: number, suffix?: string): string;
/**
 * Aux sends — verified against real hardware to share the exact same node shape as a channel's
 * sends (on/lvl/pon/mode/plink/pan for bus/matrix, on/lvl/pre for main).
 */
export declare function sendToAuxBusPath(aux: number, busIndex: number, suffix?: string): string;
export declare function sendToAuxMatrixPath(aux: number, mtxIndex: number, suffix?: string): string;
export declare function sendToAuxMainPath(aux: number, mainIndex: number, suffix?: string): string;
/**
 * Bus → bus/matrix/main internal routing — verified against real hardware to exist as regular
 * send nodes (bus.md's send/1..16, send/MX1..8, main/1..4). A bus's send to itself is a real node
 * too, but comes back with a reduced {on,lvl,pre} shape (no mode/pon/plink/pan) and is ignored by
 * the console's signal path — callers should skip index === bus.
 */
export declare function sendBusToBusPath(bus: number, targetBus: number, suffix?: string): string;
export declare function sendBusToMatrixPath(bus: number, mtxIndex: number, suffix?: string): string;
export declare function sendBusToMainPath(bus: number, mainIndex: number, suffix?: string): string;
/**
 * Main → matrix internal routing — verified against real hardware: main.md only has send/MX1..8,
 * no send to other mains or to buses.
 */
export declare function sendMainToMatrixPath(main: number, mtxIndex: number, suffix?: string): string;
/**
 * Physical I/O node paths — verified against real hardware (`/io/in/<GROUP>/<n>`,
 * `/io/out/<GROUP>/<n>`). Group names (LCL, AUX, A, B, C, SC, USB, CRD, MOD, PLAY, AES, USR, OSC,
 * ...) and their per-group channel counts vary by console model and are discovered live from the
 * console itself (`GET /io/in`, `GET /io/out`), not hardcoded here — so unlike the fixed-count
 * builders above, these deliberately don't range-check the index: an out-of-range index simply
 * gets a VALUE ERROR ack or a timeout from the console, same as any other invalid write.
 */
export declare function ioInPath(group: string, index: number, suffix?: string): string;
export declare function ioOutPath(group: string, index: number, suffix?: string): string;

import type { MeterGroupType, MeterRequest, MeterSnapshot } from "./wing-meter-types.js";
export declare const ESCAPE = 223;
export declare const TOKEN_UDP_PORT = 211;
export declare const TOKEN_REPORT_ID = 212;
export declare const TOKEN_COLLECTION_START = 220;
export declare const TOKEN_COLLECTION_END = 222;
/** Builds the `0xdf, (0xd0 + chId)` channel-select sequence for the outer multiplex layer. */
export declare function encodeChannelSelect(chId: number): Buffer;
/**
 * Escapes any literal 0xdf byte in `payload` as the two-byte sequence `0xdf 0xde`, per the
 * multiplex layer's escaping rule. Apply this to any payload written to the TCP stream on an
 * already-selected channel (never to the channel-select sequence itself).
 */
export declare function escapeBytes(payload: number[] | Buffer): Buffer;
/**
 * Streaming de-escaper / channel demultiplexer for the outer multiplex layer described above.
 * Feed it raw TCP bytes as they arrive (in any chunk boundary) and it will call `onByte` once per
 * logical (post-escape) data byte, tagged with the channel it belongs to.
 *
 * Follows the receive routine in the WING Remote Protocols spec ("Sample receive routine"): a 0xdf
 * is data unless the byte after it is 0xde (swallowed) or a channel selector 0xd0..0xdd. So
 * `0xdf 0xaf` is the two data bytes 0xdf 0xaf — which is what the console sends inside node ids and
 * floats on the control channel, where escaping only happens when it would be ambiguous.
 */
export declare class WingChannelDemuxer {
    private currentChannel;
    private pendingEscape;
    /**
     * Drops the state carried between `feed()` calls. Must be called whenever the underlying stream
     * is replaced: a connection that drops mid-escape-sequence leaves `pendingEscape` set, and the
     * first byte of the *next* connection would then be read as a channel selector rather than data.
     */
    reset(): void;
    /**
     * `onSelect` sees every channel select, including a re-select of the current channel: that is
     * the native protocol's keepalive (libwing re-sends `0xdf 0xd1` every few seconds), which a relay
     * must pass on even though it carries no data.
     */
    feed(chunk: Buffer, onByte: (chId: number, byte: number) => void, onSelect?: (chId: number) => void): void;
}
interface MeterGroupMeta {
    token: number;
    hasIndex: boolean;
    wordCount: number;
}
export declare const METER_GROUP_TABLE: Record<MeterGroupType, MeterGroupMeta>;
/**
 * Encodes a meter subscription collection:
 * `[TOKEN_COLLECTION_START, ...for each request: token, ...(0-based index bytes if hasIndex)..., TOKEN_COLLECTION_END]`.
 */
export declare function encodeMeterCollection(requests: MeterRequest[]): Buffer;
/**
 * How many inputs / outputs each I/O group has, in the console's order (`/io/in`, `/io/out`):
 * `source[0]` is the size of the first input group. Varies by model and setup (LCL is 24 on a Rack).
 */
export interface MeterIoSizes {
    source: readonly number[];
    output: readonly number[];
}
/**
 * Words a group occupies in a meter packet. The table's figure, except for `source` and `output`:
 * there an index is a whole I/O group (LCL, AUX, A, ...) and returns one word per input/output of it
 * — verified on a WING Rack against packet sizes (sources 1,2,3,4,5,8,9 = 24+8+48+48+48+64+64 words).
 * Null when that size is not known yet.
 */
export declare function meterGroupWordCount(group: {
    type: MeterGroupType;
    index?: number;
}, io: MeterIoSizes | null): number | null;
/** One meter group of a subscription, in the order the console sends its words. */
export interface FlattenedGroup {
    type: MeterGroupType;
    index?: number;
}
export declare function flattenRequests(requests: MeterRequest[]): FlattenedGroup[];
/** Builds a meter UDP packet: the 4-byte report id, then signed 16-bit words, big endian. */
export declare function encodeMeterPacket(reportId: number, words: readonly number[]): Buffer;
export type MeterRequestEvent = {
    kind: "udpPort";
    port: number;
} | {
    kind: "reportId";
    id: number;
} | {
    kind: "collection";
    groups: FlattenedGroup[];
    raw: Buffer;
    unknownTokens: number[];
}
/** A byte outside any known token — reported so a relay can pass it on and a log can show it. */
 | {
    kind: "stray";
    byte: number;
};
/**
 * Reads what a client sends on the meter channel (ChID 3, logical bytes): its UDP port (0xd3 word),
 * report id / keepalive (0xd4 long) and meter collection (0xdc ...groups... 0xde). The server side of
 * WingMeterClient — used by the fake console, the capture tool and the bridge.
 */
export declare class MeterRequestParser {
    private readonly onEvent;
    private pending;
    private collection;
    constructor(onEvent: (event: MeterRequestEvent) => void);
    reset(): void;
    feedByte(byte: number): void;
}
/** Encodes the report-id / keepalive token: `[TOKEN_REPORT_ID, ...4 bytes big-endian of id>>>0]`. */
export declare function encodeReportId(id: number): Buffer;
/** Encodes the UDP port announcement: `[TOKEN_UDP_PORT, hi byte, lo byte]`. */
export declare function encodeUdpPortAnnouncement(port: number): Buffer;
/**
 * Gate/dyn gain-reduction words are NOT plain 1/256 dB like level words, despite the protocol doc's
 * general statement that "level values are in 1/256 dB" — its dedicated "Channel 3: Metering" section
 * calls out gate/dyn gain specifically: "Most data are returned in 1/256 steps. This is typically the
 * case for Gate gain and Dyn gain values. The returned value is multiplied/adjusted with a fixed
 * value to cover for the plugin model data range in use. For most of them 1.0 (256) maps to 20 dB
 * gain reduction. Standard Wing gate is 60 dB." (WING_Remote-Protocols-3.1-03.pdf, p.98) — i.e.
 * `word / 256` is a normalized ratio (1.0 = full scale for whatever range this slot's model uses), not
 * dB directly; this applies the documented DEFAULT 20dB range. The one documented exception (the
 * "GATE" model's 60dB range) can't be corrected here — this parsing layer has no way to know which
 * model occupies a given slot (that's OSC-side info, from an entirely separate connection) — see
 * `gainReductionScaleCorrection()` in wing-dynamics-models.ts for callers that do know the model.
 *
 * Sign: unlike level words (negative = quieter), a positive raw word here means *more* reduction —
 * confirmed live by forcing an unambiguous, extreme gate+compressor setup (threshold/ratio chosen so
 * substantial real reduction was mathematically guaranteed) and observing a large *positive* raw word
 * in exactly that case, never negative. Negated here so the rest of this codebase's existing "negative
 * dB = actively reducing" convention (matching a hardware GR meter) is correct at the source, instead
 * of every caller having to remember to flip it.
 */
export declare const DEFAULT_GAIN_REDUCTION_FULL_SCALE_DB = 20;
/**
 * Parses a UDP meter datagram: `<report id 4 bytes BE><int16 BE words...>`, given the ordered,
 * flattened list of groups that were requested (one entry per (type, index) pair, in request order —
 * "monitor"/"rta" have no index).
 *
 * Never throws: returns `null` for a buffer shorter than the expected total length, since malformed
 * or truncated packets must never crash a socket handler.
 */
export declare function parseMeterUdpPacket(buf: Buffer, groups: {
    type: MeterGroupType;
    index?: number;
}[]): MeterSnapshot | null;
/**
 * Folds several snapshots (all parsed from the same fixed, ordered subscription — see
 * `flattenedGroups` in wing-meter-client.ts — so their `frames` arrays are always the same length,
 * in the same (type, index) order) into one, field-by-field peak-preserving (see `mergeFrame`).
 *
 * Exists because the console streams meter UDP packets far more often than the ~100ms rate the
 * dashboard's live channel publishes at (`METER_PUBLISH_THROTTLE_MS` in wing-plugin.ts) — naively
 * forwarding only the single latest snapshot per publish window silently drops every fast transient
 * that happened in between, e.g. a compressor's gain-reduction meter dipping several dB for a few
 * ms then releasing well within one throttle window. Folding the whole window's worth of raw
 * snapshots together instead means the deepest reduction (or loudest peak) that actually occurred is
 * never lost, even though only one merged snapshot per window is ever published downstream.
 */
export declare function mergeMeterSnapshots(snapshots: MeterSnapshot[]): MeterSnapshot;
export {};

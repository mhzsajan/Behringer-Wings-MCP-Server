import { EventEmitter } from "node:events";
import { type MeterIoSizes, type FlattenedGroup } from "./wing-meter-protocol.js";
import type { MeterRequest } from "./wing-meter-types.js";
export type WingMeterClientStatus = "connected" | "disconnected" | "reconnecting";
/**
 * Read-only snapshot of what the metering transport is actually doing. Consumed by tools such as
 * `wing_level_watch` so a "no samples" result can report the real state (connected-but-deaf,
 * UDP port not bound, no subscription, ...) instead of guessing "is the meter client connected?".
 *
 * Counters are since client construction; timestamps are epoch ms or null if the event never happened.
 */
export interface WingMeterDiagnostics {
    status: WingMeterClientStatus;
    host: string;
    tcpPort: number;
    udpPort: number;
    /** TCP control connection currently established (does NOT imply a working UDP meter stream). */
    tcpConnected: boolean;
    /** Local UDP listen socket currently bound. */
    udpListening: boolean;
    /** Number of groups in the current base + extra subscription. */
    subscribedGroupCount: number;
    /** Current report id, or null when not subscribed. */
    reportId: number | null;
    /** Every UDP datagram received, before report-id filtering or parsing. */
    rawPacketsReceived: number;
    /** Snapshots actually emitted (parsed AND report-id matched). */
    snapshotsEmitted: number;
    lastRawPacketAt: number | null;
    lastSnapshotAt: number | null;
    lastError: string | null;
}
export interface WingMeterClientOptions {
    host: string;
    /** default 2222 */
    tcpPort?: number;
    /** default 14135 — fixed (not ephemeral) so it can be published in docker-compose */
    udpListenPort?: number;
    /** default 3000 — must stay comfortably under the console's ~5s subscription window */
    keepaliveIntervalMs?: number;
}
/**
 * Client for the WING binary metering protocol: opens a TCP control connection on port 2222,
 * selects the meter channel (ChID 3), announces a local UDP port for the level-meter stream, and
 * keeps a report-id "subscription" alive via periodic keepalive writes.
 *
 * Events: "snapshot" (MeterSnapshot), "status" ("connected"|"disconnected"|"reconnecting"), "error" (Error),
 * "raw" (Buffer — every UDP packet received, verbatim, before parsing/report-id filtering; tapped by
 * wing-osc-mirror.ts), "frame" (MeterFrameEvent — every packet of the current subscription with the
 * word offset of each group, base and extra; only built while someone listens).
 */
/** Where one group's words sit in a packet of the current subscription (offsets in words, after the id). */
export interface MeterGroupSlot {
    offset: number;
    wordCount: number;
}
export interface MeterFrameEvent {
    reportId: number;
    receivedAt: number;
    packet: Buffer;
    /** Keyed by `meterGroupKey()`: "channel:3", "rta", ... */
    layout: ReadonlyMap<string, MeterGroupSlot>;
}
export declare function meterGroupKey(group: FlattenedGroup): string;
export declare class WingMeterClient extends EventEmitter {
    private readonly host;
    private readonly tcpPort;
    private readonly udpListenPort;
    private readonly keepaliveIntervalMs;
    private tcpSocket;
    private udpSocket;
    private readonly demuxer;
    private reportId;
    private flattenedGroups;
    private lastRequests;
    /** Requested on top of the base subscription for someone else (the tablet bridge's meter fan-out). */
    private extraGroups;
    /** What was asked for, kept so groups waiting on `ioSizes` join once the sizes are known. */
    private requestedExtras;
    private ioSizes;
    private layout;
    private keepaliveTimer;
    private reconnectTimer;
    private reconnectStableTimer;
    private reconnectAttempts;
    private status;
    private diagRawPackets;
    private diagSnapshots;
    private diagLastRawAt;
    private diagLastSnapshotAt;
    private diagLastError;
    private explicitlyDisconnected;
    private connecting;
    constructor(opts: WingMeterClientOptions);
    connect(): Promise<void>;
    private doConnect;
    private noteError;
    private setStatus;
    /** See `WingMeterDiagnostics`. Read-only; safe to call at any time, including before connect(). */
    getDiagnostics(): WingMeterDiagnostics;
    private clearReconnectStableTimer;
    private connectTcp;
    private bindUdpSocket;
    /**
     * An error on the UDP socket *after* a successful bind used to be emitted and then ignored. That
     * left a dead socket in place — and `bindUdpSocket()` short-circuits whenever `udpSocket` is
     * non-null (deliberately, so a reconnect doesn't hit EADDRINUSE on the fixed listen port), so it
     * was treated as valid forever: the TCP side stayed up, the status stayed "connected",
     * getHealth() kept reporting HEALTHY, and not one further meter frame ever arrived. Dropping the
     * socket and tearing down TCP routes recovery through the reconnect path, which re-binds.
     */
    private handleUdpFailure;
    private handleUdpMessage;
    subscribe(requests: MeterRequest[]): Promise<void>;
    /**
     * Adds meter groups to the subscription on behalf of someone else, after the base groups given to
     * subscribe(). Groups the base already has are not requested twice. A change resubscribes (new
     * report id), so callers should debounce; an unchanged set is a no-op. Kept across reconnects.
     */
    setExtraRequests(extra: MeterRequest[]): void;
    /** Sizes of the I/O groups, which `source` and `output` meters depend on (see meterGroupWordCount). */
    setIoSizes(sizes: MeterIoSizes): void;
    getIoSizes(): MeterIoSizes | null;
    /** Every group on the wire, in packet order: the base subscription, then the extras. */
    getSubscribedGroups(): FlattenedGroup[];
    private writeSubscription;
    private writeChannelPayload;
    private startKeepalive;
    private stopKeepalive;
    unsubscribe(): Promise<void>;
    disconnect(): Promise<void>;
    private closeSockets;
    private handleTcpClosed;
    private clearReconnectTimer;
    private scheduleReconnect;
    private reconnectNow;
}

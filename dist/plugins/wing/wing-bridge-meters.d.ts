import type { WingMeterClient } from "./wing-meter-client.js";
import type { NativeMeterSession } from "./wing-bridge-native.js";
export interface BridgeMeterSubscriptionStatus {
    reportId: number;
    /** "channelV2 1-40, busV2 6, rta" */
    groups: string;
    words: number;
    live: boolean;
    ageMs: number;
}
export interface BridgeMeterStatus {
    /** What each tablet asked for, by report id: the first thing to look at when an app's meters look wrong. */
    perTablet: {
        address: string;
        udpPort: number | null;
        subscriptions: BridgeMeterSubscriptionStatus[];
        unknownTokens: number[];
    }[];
    tablets: number;
    streaming: number;
    extraGroups: number;
    packetsSent: number;
    lastError: string | null;
}
export declare class WingBridgeMeters {
    private readonly tablets;
    private meterClient;
    private socket;
    private unionTimer;
    private appliedUnion;
    private packetsSent;
    private lastError;
    private readonly timing;
    private readonly onFrame;
    /**
     * Sends from another socket when set: the discovery responder's, bound to UDP 2222 — the port the
     * console itself sends meters from, in case an app checks. Returns false when it cannot.
     */
    private sender;
    /** Called when a tablet asks for `source`/`output` meters and the I/O group sizes are not known. */
    onNeedIoSizes: ((client: WingMeterClient) => void) | null;
    constructor(timing?: Partial<WingBridgeMeters["timing"]>);
    /** The plugin's current meter client (null while disconnected). */
    attachMeterClient(client: WingMeterClient | null): void;
    setSender(sender: ((packet: Buffer, port: number, address: string) => boolean) | null): void;
    /** One per tablet that uses channel 3 (the native proxy calls this on its first meter byte). */
    createSession(peer: {
        address: string;
        port: number;
    }): NativeMeterSession;
    getStatus(): BridgeMeterStatus;
    close(): void;
    private isLive;
    private scheduleUnion;
    /** Every group any tablet asked for, as requests; the meter client skips what it already has. */
    private applyUnion;
    private fanOut;
    private send;
}

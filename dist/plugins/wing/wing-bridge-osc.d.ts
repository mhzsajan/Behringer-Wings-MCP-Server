import type { OscArgument } from "osc";
import { type ClientPolicy } from "./wing-bridge-safes.js";
export type BridgeSubscriptionMode = "/*s" | "/*S";
/** One OSC app talking to the bridge, keyed by where its replies go (`ip:port`). */
export interface BridgeOscClientInfo {
    address: string;
    port: number;
    firstSeenAt: number;
    lastSeenAt: number;
    messages: number;
    writesForwarded: number;
    writesBlocked: number;
    subscription: BridgeSubscriptionMode | null;
}
export interface BridgeBlockedWrite {
    at: number;
    transport: "osc" | "native";
    client: string;
    path: string;
    reason: string;
}
export interface WingBridgeOscOptions {
    port: number;
    /** Empty or omitted: every interface. */
    bindAddress?: string;
    consoleHost: string;
    consolePort: number;
    /**
     * The policy of the client writing, read on every write so a change applies to the next datagram;
     * null while the client is being identified (its writes are refused meanwhile).
     */
    getPolicy: (client: {
        address: string;
    }) => ClientPolicy | null;
    onBlocked?: (blocked: BridgeBlockedWrite) => void;
    /** An upstream socket (and a client without a subscription) is dropped after this long unused. */
    idleTimeoutMs?: number;
    /** Like the console: a subscription not renewed within this window ends. */
    subscriptionTimeoutMs?: number;
    /** How long after a refused write the bridge reads the real value back to the client. */
    snapBackDelayMs?: number;
    /**
     * Clients (`ip:port` reply targets, each with its own upstream socket) one IP may hold at once. A
     * `/%port/` prefix picks the reply port freely, so without a cap one host could open sockets
     * without end; past it, that IP's least recently seen client is let go.
     */
    maxClientsPerAddress?: number;
    /** Clients held at once in all; past it, messages from new clients are dropped until one idles out. */
    maxClients?: number;
}
export interface WingBridgeOscStats {
    listening: boolean;
    port: number;
    upstreamSockets: number;
    messagesIn: number;
    forwarded: number;
    blocked: number;
    pushesSent: number;
    dropped: number;
    lastError: string | null;
}
/** What a client datagram asks for. */
export type OscRequestKind = {
    kind: "subscribe";
    mode: BridgeSubscriptionMode;
} | {
    kind: "ignore";
} | {
    kind: "read";
} | {
    kind: "write";
    /** Every node the write touches; a bulk-set's keys joined onto its base node. */
    paths: string[];
    bulk: boolean;
    /** A key the bridge cannot place (relative `..key`, or a `/#hash` node id). */
    unresolved: boolean;
};
/**
 * Sorts a client message into what the bridge must do with it. A bulk-set is a single string
 * argument holding `key=value` pairs; a plain SET or toggle (`-1`) is any other argument.
 */
export declare function classifyOscRequest(address: string, args: OscArgument[]): OscRequestKind;
/** `/%9000/ch/1/fdr` -> port 9000 and `/ch/1/fdr`: the console's "reply to this port instead". */
export declare function splitReplyPortPrefix(address: string): {
    replyPort: number | null;
    address: string;
};
/**
 * The OSC side of the bridge (UDP, 2223 by default): apps talk to this server as if it were the
 * console.
 *
 * Requests go upstream on one socket per client, so the console's replies (which carry no request
 * id) route back to exactly the app that asked: the bridge never has to match them itself. The
 * console takes a single subscriber, which the plugin already holds, so `/*s` and `/*S` are never
 * forwarded: the bridge records them and fans the plugin's own pushes out (`handleConsolePush`).
 *
 * Writes are judged against the safe rules first. A refused one never reaches the console: a
 * bulk-set gets `PROTECTED` on `/*` as its ack, and a moment later the real value is read back to
 * the app (and pushed, if it subscribes) so its control snaps back to where the console is.
 */
export declare class WingBridgeOsc {
    private readonly opts;
    private socket;
    private boundPort;
    private consoleSources;
    private readonly reportDrop;
    private readonly clients;
    private sweepTimer;
    private readonly timers;
    private stats;
    private lastError;
    constructor(opts: WingBridgeOscOptions);
    start(): Promise<void>;
    close(): Promise<void>;
    get port(): number;
    getClients(): BridgeOscClientInfo[];
    getStats(): WingBridgeOscStats;
    /** One push from the plugin's own subscription, fanned out to every subscribed client. */
    handleConsolePush(address: string, args: OscArgument[]): void;
    private onClientMessage;
    private refusal;
    private block;
    /** The client replying to `address:port`, created if new; null when the client caps are reached. */
    private clientFor;
    /** Sends `raw` as is when it can, otherwise re-encodes `message` (a `/%port/` prefix was removed). */
    private forward;
    private upstreamFor;
    /** The answer to a snap-back read, also delivered as a push to a client that subscribes. */
    private pushSnapBack;
    private sendToClient;
    private closeUpstream;
    private sweep;
}

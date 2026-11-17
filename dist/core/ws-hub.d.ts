import type { IncomingMessage } from "node:http";
import type { Duplex } from "node:stream";
import type { AuthMiddleware } from "./auth.js";
import type { EventBus } from "./event-bus.js";
import type { LiveChannel, McpPlugin } from "./plugin.js";
import { type WsCodecName } from "./ws-codec.js";
/**
 * The dashboard's live channel: a WebSocket endpoint at `/api/ws` whose subprotocol declares what a
 * connection may do. Its wire contract is docs/websocket-protocol.md — keep the two in step.
 *
 * This runs in the same process as the console's OSC and meter clients, so nothing here may throw
 * into a caller or wait on a client: EventBus fan-out is synchronous and isolated per socket,
 * every async handler is caught, every table and queue is bounded, and every wait has a timeout.
 */
export declare const WS_PATH = "/api/ws";
export declare const WS_PROTOCOL_VERSION = 1;
interface ProtocolSpec {
    channel: LiveChannel;
    codec: WsCodecName;
}
/** `wing.<channel>.v<version>.<codec>` — every subprotocol this server speaks. */
export declare const WS_SUBPROTOCOLS: Record<string, ProtocolSpec>;
/** Application close codes (docs/websocket-protocol.md). */
export declare const WS_CLOSE: {
    readonly goingAway: 1001;
    readonly internalError: 1011;
    readonly invalidMessage: 4400;
    readonly credentialRevoked: 4401;
    readonly tooManyMessages: 4429;
};
/**
 * A client that stops reading (a laptop lid closed on a dashboard tab, a stalled proxy) must not
 * make this process hold its backlog. Past the soft limit a stream connection's frames are skipped
 * — the next one supersedes them anyway — and if it stays there for the stall timeout it is
 * terminated. Past the hard limit any connection is terminated; only control traffic (which is
 * never skipped) can get there.
 */
export declare const WS_SOFT_LIMIT_BYTES: number;
export declare const WS_HARD_LIMIT_BYTES: number;
/**
 * REST over WebSocket: a `req` is replayed through the server's own REST routes (see
 * `WsHubOptions.handleRequest`), so every route keeps its auth, validation and write semantics. Only
 * `/api/` is reachable, never the WebSocket endpoint itself nor the auth routes (tickets, passkeys,
 * OAuth clients): none of those belong on an already-authenticated socket.
 */
declare const REQUEST_METHODS: readonly ["GET", "POST", "PUT", "PATCH", "DELETE"];
/** What `err` carries in its `error` field. */
export type WsErrorCode = "invalid-message" | "forbidden" | "unknown-topic" | "invalid-params" | "too-many-subscriptions" | "busy" | "timeout" | "internal";
/** A `req`, as handed to `WsHubOptions.handleRequest`. */
export interface WsRestRequest {
    method: (typeof REQUEST_METHODS)[number];
    path: string;
    query?: Record<string, string | string[]>;
    body?: unknown;
    /** The bearer credential the connection authenticated with — never sent back over the wire. */
    credential: string;
    remoteAddress: string | undefined;
    /** From the upgrade request, so a replayed request sees the same client as an HTTP one would. */
    headers: Record<string, string>;
    /** Aborted when the hub gives up on the request (timeout) or the client goes away. */
    signal: AbortSignal;
}
export interface WsRestResponse {
    status: number;
    body: unknown;
}
export interface WsHubOptions {
    plugins: McpPlugin[];
    eventBus: EventBus;
    auth: AuthMiddleware;
    /** Origins accepted besides the request's own host and the public URL's (security.allowedOrigins). */
    allowedOrigins?: string[];
    publicUrl?: URL;
    /**
     * Serves REST-over-WS `req`s on control connections. Absent: `req` is answered `forbidden`.
     * Must resolve (never reject) with the route's status and body; the hub bounds it with a timeout.
     */
    handleRequest?: (req: WsRestRequest) => Promise<WsRestResponse>;
    /** Test seams. */
    requestTimeoutMs?: number;
    heartbeatIntervalMs?: number;
    streamStallTimeoutMs?: number;
}
export declare class WsHub {
    private readonly opts;
    private readonly servers;
    private readonly connections;
    private readonly topics;
    /** `${pluginId}:${eventType}` → the topics built from that event */
    private readonly topicsBySource;
    private readonly unsubscribeBus;
    private readonly heartbeatTimer;
    private closed;
    constructor(opts: WsHubOptions);
    get connectionCount(): number;
    /** The `upgrade` listener for the HTTP server. Never throws; every refusal is an HTTP status. */
    handleUpgrade(req: IncomingMessage, socket: Duplex, head: Buffer): void;
    /** Closes every connection (1001) and stops listening to the bus. Idempotent. */
    close(): Promise<void>;
    private createServer;
    private upgrade;
    /**
     * Cross-site WebSocket hijacking: a browser lets any page open a WebSocket to any host, sending
     * its own Origin. The ticket already stops a third-party page (it cannot mint one without the
     * token), so this is a second layer. A request without an Origin is not from a browser page.
     */
    private originAllowed;
    private onConnection;
    private dropConnection;
    private closeConnection;
    private takeToken;
    private onMessage;
    /**
     * Requests run concurrently: dispatched in arrival order, but a slow one (an auto-EQ run, a dump)
     * never holds up the next. Each is bounded by a timeout, and its reply is dropped if the client
     * left meanwhile.
     */
    private request;
    private subscribe;
    private unsubscribe;
    private leaveGroup;
    /**
     * Runs on the publisher's stack — the WING plugin's OSC and meter handlers. It must never throw
     * back into them and never wait: each group's frame is built once, serialized once per codec,
     * then handed to each socket inside its own try/catch.
     */
    private onBusEvent;
    /** True when a stream frame should be skipped for this connection; terminates it once stalled. */
    private congested;
    private heartbeat;
    private terminate;
    private sendError;
    private send;
    /** Never throws for a socket that went away meanwhile; a reply to a departed client is dropped. */
    private sendRaw;
}
export {};

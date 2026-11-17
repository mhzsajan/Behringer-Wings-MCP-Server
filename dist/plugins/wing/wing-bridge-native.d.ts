import { EventEmitter } from "node:events";
import { type NativeToken } from "./wing-native-codec.js";
import { NativeNodeMap, NativePosition } from "./wing-native-node-map.js";
import type { ClientPolicy } from "./wing-bridge-safes.js";
/** A connected tablet as the policy sees it. */
export interface NativeClientInfo {
    address: string;
    port: number;
    /** WING-Q's WebView sends one (it names the device model); a raw TCP client none. */
    userAgent?: string;
}
/** What decides which writes are refused. Owned by the bridge; may change at any time. */
export interface NativeSafety {
    /** Anything restricted for anyone (global safes or device profiles): writes then wait for the map. */
    hasSafes(): boolean;
    /** This tablet's policy, or null while it is being identified (its writes are refused meanwhile). */
    policyFor(client: NativeClientInfo): ClientPolicy | null;
    /** Node patterns to map before writes are allowed: "/ch/5/**", "/ch/*\/send/3/**", ... */
    walkTargets(): string[];
}
/** Per-tablet meter handling (channel 3); the bridge's meter fan-out provides it. */
export interface NativeMeterSession {
    feedByte(byte: number): void;
    close(): void;
}
export interface NativeProxyOptions {
    consoleHost: () => string;
    consolePort: () => number;
    listenPort: number;
    bindAddress?: string;
    safety: NativeSafety;
    createMeterSession?: (peer: {
        address: string;
        port: number;
    }) => NativeMeterSession;
    /** Test hooks. */
    timing?: Partial<{
        keepaliveMs: number;
        requestTimeoutMs: number;
        readbackDelayMs: number;
        snapbackDelayMs: number;
        upstreamLingerMs: number;
        sessionIdleMs: number;
    }>;
}
export interface NativeBlockedWrite {
    at: number;
    client: string;
    path: string | null;
    /** The node id written, when the position was resolved (useful when `path` is not known). */
    id: number | null;
    reason: string;
}
export interface NativeSessionStatus {
    id: number;
    address: string;
    transport: "tcp" | "websocket";
    userAgent: string | null;
    since: number;
    requests: number;
    writesForwarded: number;
    writesBlocked: number;
    metering: boolean;
}
export interface NativeProxyStatus {
    listening: boolean;
    listenPort: number;
    upstream: "connected" | "connecting" | "disconnected";
    sessions: NativeSessionStatus[];
    map: {
        state: "idle" | "walking" | "ready" | "error";
        nodes: number;
        stale: boolean;
        lastError: string | null;
    };
    lastError: string | null;
}
/**
 * How a tablet is connected. The console serves the native stream two ways on the same port, and so
 * does the bridge: raw over TCP (WING Edit, libwing), or as binary messages of a WebSocket opened on
 * "/" (WING-Q, a WebView app — found by capture). The bytes inside are the same.
 */
interface TabletLink {
    kind: "tcp" | "websocket";
    peer: {
        address: string;
        port: number;
    };
    userAgent?: string;
    send(bytes: Buffer): void;
    /** Bytes queued and not yet sent. */
    backlog(): number;
    destroy(): void;
    onData(listener: (chunk: Buffer) => void): void;
    onClose(listener: () => void): void;
}
/** One connected tablet. */
declare class NativeSession {
    readonly link: TabletLink;
    private readonly proxy;
    private readonly idleMs;
    readonly id: number;
    readonly address: string;
    readonly peer: {
        address: string;
        port: number;
    };
    readonly since: number;
    private readonly demuxer;
    private readonly tokenizer;
    readonly position: NativePosition;
    private meters;
    private idleTimer;
    requests: number;
    writesForwarded: number;
    writesBlocked: number;
    closed: boolean;
    constructor(id: number, link: TabletLink, proxy: WingNativeProxy, map: NativeNodeMap, idleMs: number);
    get metering(): boolean;
    private touch;
    private onData;
    /** Sends logical control-channel bytes to the tablet. */
    deliver(logical: Buffer): void;
    deliverEnd(): void;
    close(): void;
}
export declare class WingNativeProxy extends EventEmitter {
    private readonly opts;
    private server;
    /** Upgrades the connections that open with an HTTP GET (WING-Q) to WebSockets. */
    private readonly upgrades;
    private readonly webSockets;
    private readonly sessions;
    private nextSessionId;
    private readonly upstream;
    readonly map: NativeNodeMap;
    private mapState;
    private mapStale;
    private mapError;
    private walking;
    private lastError;
    private lingerTimer;
    private readonly readbacks;
    private readonly snapbacks;
    readonly blocked: NativeBlockedWrite[];
    private readonly timing;
    constructor(opts: NativeProxyOptions);
    start(): Promise<void>;
    get port(): number;
    stop(): Promise<void>;
    getStatus(): NativeProxyStatus;
    /**
     * The safes changed, or something under them did (a model change renumbers nodes; a re-patch moves
     * a channel's source): writes wait until the targets are mapped again.
     */
    markMapStale(): void;
    /** Called when the console's node tree under `path` changed shape (e.g. `/ch/5/dyn/mdl` was set). */
    forgetSubtree(path: string): void;
    /** Maps the safe targets; resolves when done (or failed — writes then stay blocked). */
    ensureMap(): Promise<void>;
    private requestDefinitions;
    private accept;
    /** @internal */
    sessionClosed(session: NativeSession): void;
    /** @internal */
    createMeters(session: NativeSession): NativeMeterSession | null;
    private broadcast;
    /** @internal Every control-channel token a tablet sends. */
    handleToken(session: NativeSession, token: NativeToken): void;
    private handleWrite;
    /** A trailing read of `id`: its reply reaches every tablet, so they all settle on the console's value. */
    private scheduleRead;
}
export {};

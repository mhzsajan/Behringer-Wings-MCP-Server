import { EventEmitter } from "node:events";
import { type WingDiscoveryResult } from "./wing-discovery.js";
import { type WingWriteJournal } from "./wing-write-journal.js";
export interface WingOscClientOptions {
    host: string;
    port?: number;
    discoveryPort?: number;
    requestTimeoutMs?: number;
    subscriptionMode?: "/*S" | "/*s";
    subscriptionRenewalIntervalMs?: number;
    maxQueueLength?: number;
    /**
     * How long a request may sit in the queue before it is even sent. `requestTimeoutMs` only starts
     * counting once an entry reaches the head, so without this a queued request has no deadline of
     * its own at all: behind a full queue against an unresponsive console it could wait
     * `maxQueueLength * requestTimeoutMs` — a minute and a half at the defaults — before its own
     * clock so much as started. Defaults to 10x `requestTimeoutMs`.
     */
    maxQueueWaitMs?: number;
    /**
     * The console's own inactivity timeout, used only to recognize a renewal that came too late.
     * Defaults to the documented 10s (docs/wing-protocol/02-osc-protocol.md); tests shorten it.
     */
    subscriptionInactivityTimeoutMs?: number;
}
export interface WingGetResult {
    path: string;
    kind: "leaf";
    valueKind: "float" | "int" | "string";
    display?: string;
    raw?: number;
    value: number | string;
}
export interface WingBranchResult {
    path: string;
    kind: "branch";
    children: string[];
}
export interface WingBulkSetResult {
    status: string;
    ok: boolean;
    raw: string;
    /**
     * Present only when `status` is "MISMATCH": text keys the console acked but stored differently.
     * See `bulkSet`.
     */
    mismatches?: {
        key: string;
        requested: string;
        stored: string | null;
    }[];
}
export interface WingBulkSetOptions {
    /** Read written name/tags keys back and report MISMATCH if they differ. Default true. */
    verifyText?: boolean;
    /** Previous values the caller already read, so journaling does not read them again. */
    knownPrevious?: Record<string, number | string | null>;
}
export interface WingNodeDescription {
    path: string;
    raw: string;
    lines: string[];
}
export interface WingParamChange {
    path: string;
    shadow: boolean;
    raw?: number;
    value: number | string;
    valueKind: "float" | "int" | "string";
    receivedAt: number;
}
/**
 * Emitted when two consecutive renewals were further apart than the console's inactivity timeout,
 * meaning the subscription was dead for part of the gap and any change made during it was never
 * pushed. See `subscribe()`.
 */
export interface WingSubscriptionGap {
    gapMs: number;
    inactivityTimeoutMs: number;
}
export interface WingSubscriptionHandle {
    close(): void;
    on(event: "change", cb: (c: WingParamChange) => void): void;
    on(event: "renewal-gap", cb: (gap: WingSubscriptionGap) => void): void;
    off(event: "change", cb: (c: WingParamChange) => void): void;
    off(event: "renewal-gap", cb: (gap: WingSubscriptionGap) => void): void;
}
/** "/ch/1" + "eq.on" -> "/ch/1/eq/on"; "/" + "ch.1.fdr" -> "/ch/1/fdr". */
export declare function joinNodePath(baseNode: string, key: string): string;
/**
 * OSC control-plane client for a WING console (UDP, default port 2223).
 *
 * Implements a single FIFO in-flight-request queue: the WING OSC protocol
 * carries no request id, so a reply can only be correlated to a request by
 * its address. Only one request is ever "awaiting a reply" at a time; every
 * other call queues behind it. This also means an invalid address (which
 * gets no reply at all from the console) is indistinguishable from a slow
 * one until `requestTimeoutMs` elapses — same as the console's own
 * documented behavior, not a limitation introduced here.
 *
 * Known race (documented, not fixed): because unsolicited subscription
 * pushes share the same address space as GET replies, a value received
 * immediately after issuing a `get()` on the same path could theoretically
 * be a push rather than "the" reply. In practice this is harmless — the
 * value is correct either way — so v1 accepts the ambiguity rather than
 * adding request tagging the console protocol doesn't support.
 *
 * A second, sharper race *is* handled here, for `bulkSet` only: a request that times out is
 * rejected and its successor promoted immediately, but the console's reply may simply have been
 * slow rather than lost. Since correlation is by address alone, that late ack would otherwise
 * satisfy the new head's matcher — and `bulkSet`'s matcher is the catch-all `"/*"`, so *any* late
 * ack matches *any* pending bulk-set, letting a write report another write's status as its own.
 * A timed-out bulk-set therefore leaves its matcher in `abandoned` for a grace period, and an ack
 * claimed there is swallowed rather than offered to the queue. The cost is that a genuinely lost
 * ack makes the *next* write time out too; that is the safe direction to fail, unlike a wrong
 * `ok: true`. Reads opt out of this — see `enqueue`.
 *
 * Extends EventEmitter solely to expose a "raw" event — every message received from the console,
 * verbatim, before any queue-matching/subscription-dispatch logic below runs — for wing-osc-mirror.ts
 * to tap, and a "push" event — each unsolicited message, i.e. what the subscription delivers — for
 * wing-bridge-osc.ts. Purely additive: nothing else here is event-driven.
 */
export declare class WingOscClient extends EventEmitter {
    private readonly host;
    private readonly remotePort;
    private readonly discoveryPort;
    private readonly requestTimeoutMs;
    private readonly defaultSubscriptionMode;
    private readonly subscriptionRenewalIntervalMs;
    private readonly subscriptionInactivityTimeoutMs;
    private readonly maxQueueLength;
    private readonly maxQueueWaitMs;
    private udpPort;
    /** Who may answer: see wing-source-filter.ts. Resolved in connect(). */
    private consoleSources;
    private readonly reportDrop;
    private journal;
    private readonly queue;
    /** Matchers of timed-out requests whose reply may still arrive. See the class doc. */
    private readonly abandoned;
    private readonly activeHandles;
    private lastSuccessAt;
    /**
     * Distinct from `lastSuccessAt`: also updated by unsolicited subscription pushes, not just
     * request/response round trips. Verified against real hardware that a live Mixer session can go
     * many seconds without issuing a single GET/dump/bulkSet (it loads once, then relies entirely on
     * `/*S` pushes) — using `lastSuccessAt` alone for a health/staleness check would report a
     * perfectly healthy connection as an error just because nobody happened to ask it anything.
     */
    private lastActivityAt;
    constructor(opts: WingOscClientOptions);
    connect(): Promise<void>;
    close(): Promise<void>;
    static discover(opts?: {
        timeoutMs?: number;
        broadcastAddress?: string;
    }): Promise<WingDiscoveryResult[]>;
    get(path: string): Promise<WingGetResult | WingBranchResult>;
    dump(path: string): Promise<Record<string, string | number>>;
    /**
     * Best-effort parse of the "?"/"#" description text. Verified against real hardware: parameter
     * nodes (e.g. "/ch/1/eq", "/fx/1") separate records with newlines, not "~" as the protocol
     * reference could be read to suggest — split on either so a firmware/node type that does use
     * "~" is still handled.
     */
    describe(path: string, includeValues?: boolean): Promise<WingNodeDescription>;
    /**
     * An "OK" ack only says the console parsed the assignment, not that it stored what was asked:
     * verified against real hardware that an unquoted "TB Samuel" was acked OK and stored "TBSamuel",
     * and an over-long name is acked OK and truncated. So free-text keys (`name`, `tags`) are read
     * back after an OK ack, and a difference turns the result into `status: "MISMATCH"`, `ok: false`.
     * Numeric and enum keys are not re-read here — they cost a round trip each on hot paths (fades,
     * auto-compress) and have no comparable failure mode; `wing_set`/`wing_bulk_set` verify every key.
     */
    bulkSet(baseNode: string, assignments: Record<string, number | string>, opts?: WingBulkSetOptions): Promise<WingBulkSetResult>;
    /** Attaches the journal `bulkSet` records into (see wing-write-journal.ts). */
    setJournal(journal: WingWriteJournal | null): void;
    private readPreviousValues;
    private sendBulkSet;
    /**
     * Fire-and-forget primitive SET (no ack, no queueing). Prefer `bulkSet()`
     * for anything that matters — it's the only way to know whether the
     * console actually accepted the value. This exists mainly to back
     * `toggle()`, and as an escape hatch documented in the plan for hardware
     * verification of the `mute=-1` bulk-set toggle behavior.
     *
     * Since this client has no catalog knowledge of the target node's real
     * OSC type, numeric values are sent as an int ("i") tag when they are
     * integers and a float ("f") tag otherwise — this is a heuristic, not a
     * guarantee of correctness for every node. A caller that knows the node's
     * type passes it: a fader ramp from -20 to 0 dB lands on whole numbers at
     * every other step, and a float parameter must not get an int then.
     */
    set(path: string, value: number | string, opts?: {
        type?: "f" | "i";
    }): Promise<void>;
    toggle(path: string): Promise<void>;
    /**
     * Opens a `/*S` (or `/*s`) subscription and keeps it alive by re-sending that same command on a
     * timer — the command *is* the renewal, which is why a missed one repairs itself on the next tick.
     *
     * What does not repair itself is the state. Node coalesces the ticks an interval misses, so a
     * stall longer than the console's 10s inactivity timeout — plausible during the heavy synchronous
     * DSP work in wing-auto-eq.ts / wing-auto-compress.ts — leaves the console-side subscription dead
     * for part of the gap. Every change made in that window is never pushed and is simply lost, while
     * the heartbeat keeps `lastActivityAt` fresh so health still reads green. Name fields are the
     * worst of it: they are only re-pushed on an actual rename, so nothing ever naturally overwrites
     * a value that went stale in the dark (the same poisoning mode wing-plugin.ts documents for a
     * different cause). Rather than guess, the handle reports the gap and lets the owner of the cache
     * decide — see `renewal-gap`.
     */
    subscribe(mode?: "/*S" | "/*s"): WingSubscriptionHandle;
    getQueueDepth(): number;
    getLastSuccessAt(): number | null;
    /** See the field doc on `lastActivityAt` — use this (not `getLastSuccessAt`) for staleness/health checks. */
    getLastActivityAt(): number | null;
    private sendRaw;
    /**
     * `trackLateReply` marks a request whose reply carries request-specific information, so that a
     * reply arriving after the request timed out must not be handed to whatever is now at the head.
     * Only `bulkSet` sets it: its ack reports the status of *that* write, so a stale one misreports.
     *
     * A GET deliberately does not, even though its address matches just as loosely: a GET reply is
     * the parameter's current value whoever asked for it, so swallowing it would trade the harmless
     * ambiguity the class doc already accepts for a request that fails outright — which is exactly
     * what happens to the first read after a console restart, where the reply to a new GET arrives
     * while the timed-out one's grace period is still open.
     */
    private enqueue;
    /** Removes a still-unsent entry from wherever it sits in the queue and rejects it. */
    private dropQueuedEntry;
    private activateHead;
    private resolveHead;
    private failHead;
    private rememberAbandonedReply;
    /**
     * Claims `msg` for at most one timed-out request, and prunes expired entries in the same pass.
     * Returns true when the message was a late reply and must not reach the queue.
     */
    private consumeAbandonedReply;
    private parseGetReply;
    private handleMessage;
    private dispatchSubscriptionPush;
}

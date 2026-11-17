import type { BridgeProfile } from "./wing-config.js";
export interface ClientIdentity {
    ip: string;
    mac: string | null;
    model: string | null;
}
/** "SM-X700" from an Android WebView user agent; "iPad"/"iPhone" from an Apple one; else null. */
export declare function parseDeviceModel(userAgent: string | undefined): string | null;
/** "A:b:C:1:2:3" or "0a-0b-0c-01-02-03" -> "0a:0b:0c:01:02:03"; null when it is not a MAC address. */
export declare function normalizeMac(text: string | null | undefined): string | null;
/** The MAC address in one line of `arp -n <ip>` output (macOS and Linux formats), or null. */
export declare function parseArpOutput(output: string): string | null;
export type ArpLookup = (ip: string) => Promise<string>;
/** Entries kept per identity cache: far more than a stage's devices, small enough that a flood of clients can't grow it. */
export declare const IDENTITY_CACHE_LIMIT = 256;
/**
 * A Map holding at most `limit` entries: setting one more drops the least recently used (read or
 * set). For caches keyed by what clients send (IP, user agent), which must not grow without end.
 */
export declare class LruMap<K, V> {
    readonly limit: number;
    private readonly map;
    constructor(limit: number);
    get size(): number;
    has(key: K): boolean;
    get(key: K): V | undefined;
    set(key: K, value: V): this;
    delete(key: K): boolean;
    clear(): void;
}
/** Looks MAC addresses up in the ARP table, with a short cache. Never throws: unknown is null. */
export declare class MacResolver {
    private readonly arp;
    private readonly cache;
    /** Lookups running, by IP; each is removed when it settles (arp runs with a 2 s timeout). */
    private readonly inFlight;
    constructor(arp?: ArpLookup, cacheLimit?: number);
    /** IPs cached (tests). */
    get cacheSize(): number;
    lookup(ip: string): Promise<string | null>;
}
/**
 * The profile for a client: among those whose every given criterion matches (IP exactly, MAC after
 * normalising, model case-insensitively), the most specific — the one giving the most criteria; the
 * first listed on a tie. A profile giving none matches every device, so it only applies when no
 * other does: a default for every device. A criterion the client cannot provide (no MAC known, no
 * model sent) does not match.
 */
export declare function matchProfile(profiles: readonly BridgeProfile[], identity: ClientIdentity): BridgeProfile | null;

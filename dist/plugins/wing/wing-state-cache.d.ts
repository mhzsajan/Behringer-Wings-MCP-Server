export interface CacheEntry {
    value: number | string;
    raw?: number;
    updatedAt: number;
}
export interface ChannelSummary {
    index: number;
    name: string;
    muted: boolean;
    db: number;
}
export interface WingStateCacheOptions {
    /** How long a value stays trustworthy before reads treat it as a miss. Default 30s. */
    ttlMs?: number;
    /** Injectable clock so TTL expiry can be tested deterministically. Defaults to `Date.now`. */
    now?: () => number;
}
/**
 * In-memory last-known-value cache, fed by the OSC subscription's change
 * events. Backed by a flat `Map<path, entry>` — no attempt is made to model
 * the node tree's shape, since the only consumers are point lookups by exact
 * path and a best-effort channel-strip summary.
 *
 * Entries carry a timestamp and expire after a TTL: a value pushed once is not
 * trusted forever just because an idle console produces no further pushes to
 * overwrite it (a renamed strip, or a console that went away and came back,
 * would otherwise be served yesterday's truth indefinitely).
 */
export declare class WingStateCache {
    private readonly entries;
    /** Channel -> time of its last fader push, so `isWarm()` expires channels too, not just entries. */
    private readonly faderUpdatedAt;
    private clearedAt;
    private readonly ttlMs;
    private readonly now;
    constructor(opts?: WingStateCacheOptions);
    private isExpired;
    /** Returns the entry only while it is within the TTL; expired entries read as a miss. */
    private fresh;
    applyChange(change: {
        path: string;
        value: number | string;
        raw?: number;
    }): void;
    /** A fresh value, or `undefined` if the path is unknown or its value has expired. */
    get(path: string): CacheEntry | undefined;
    /** Read-only inspection with the same TTL rule as `get()` (no lazy eviction happens here). */
    peek(path: string): CacheEntry | undefined;
    /** TTL-aware existence check: an expired entry is no longer considered present. */
    has(path: string): boolean;
    /**
     * Best-effort channel strip summary for the overview snapshot. A channel
     * is only included once its name, mute, and fader are all known (rather
     * than guessing at a placeholder for a field we haven't received yet) and
     * none of those three values has expired.
     */
    snapshotChannels(): ChannelSummary[];
    /** True once a fresh fader value has been observed for every channel. */
    isWarm(): boolean;
    /**
     * Drops every cached value. Must be called when switching to a different console (e.g. a host
     * change from the Config tab) — otherwise names/mutes/faders read as cache-first (see
     * `readEffectiveName` in tools/names.ts) would keep serving the previous console's stale values
     * forever, since an idle console produces no subscription traffic to naturally overwrite them.
     */
    clear(): void;
    stats(): {
        entries: number;
        oldestAt: number | null;
        clearedAt: number | null;
        stale: number;
    };
}

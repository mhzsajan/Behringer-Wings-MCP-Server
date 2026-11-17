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
/**
 * In-memory last-known-value cache, fed by the OSC subscription's change
 * events. Backed by a flat `Map<path, entry>` — no attempt is made to model
 * the node tree's shape, since the only consumers are point lookups by exact
 * path and a best-effort channel-strip summary.
 */
export declare class WingStateCache {
    private readonly entries;
    /** Channel indices for which we've seen at least one fdr push — used as the "warm" heuristic. */
    private readonly seenChannelFader;
    private clearedAt;
    applyChange(change: {
        path: string;
        value: number | string;
        raw?: number;
    }): void;
    get(path: string): CacheEntry | undefined;
    /**
     * Best-effort channel strip summary for the overview snapshot. A channel
     * is only included once its name, mute, and fader are all known (rather
     * than guessing at a placeholder for a field we haven't received yet).
     */
    snapshotChannels(): ChannelSummary[];
    /** True once at least one fader value has been observed for every channel. */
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
    };
}

import { CHANNEL_COUNT } from "./wing-node-paths.js";
const DEFAULT_TTL_MS = 30_000;
const CHANNEL_FIELD_RE = /^\/ch\/(\d+)\/(fdr|mute|name)$/;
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
export class WingStateCache {
    entries = new Map();
    /** Channel -> time of its last fader push, so `isWarm()` expires channels too, not just entries. */
    faderUpdatedAt = new Map();
    clearedAt = null;
    ttlMs;
    now;
    constructor(opts = {}) {
        this.ttlMs = opts.ttlMs ?? DEFAULT_TTL_MS;
        this.now = opts.now ?? Date.now;
    }
    isExpired(entry, now) {
        return now - entry.updatedAt > this.ttlMs;
    }
    /** Returns the entry only while it is within the TTL; expired entries read as a miss. */
    fresh(path, now = this.now()) {
        const entry = this.entries.get(path);
        return entry && !this.isExpired(entry, now) ? entry : undefined;
    }
    applyChange(change) {
        const at = this.now();
        this.entries.set(change.path, { value: change.value, raw: change.raw, updatedAt: at });
        const m = CHANNEL_FIELD_RE.exec(change.path);
        if (m && m[2] === "fdr") {
            this.faderUpdatedAt.set(Number(m[1]), at);
        }
    }
    /** A fresh value, or `undefined` if the path is unknown or its value has expired. */
    get(path) {
        return this.fresh(path);
    }
    /** Read-only inspection with the same TTL rule as `get()` (no lazy eviction happens here). */
    peek(path) {
        return this.fresh(path);
    }
    /** TTL-aware existence check: an expired entry is no longer considered present. */
    has(path) {
        return this.get(path) !== undefined;
    }
    /**
     * Best-effort channel strip summary for the overview snapshot. A channel
     * is only included once its name, mute, and fader are all known (rather
     * than guessing at a placeholder for a field we haven't received yet) and
     * none of those three values has expired.
     */
    snapshotChannels() {
        const summaries = [];
        const now = this.now();
        for (let n = 1; n <= CHANNEL_COUNT; n++) {
            const nameEntry = this.fresh(`/ch/${n}/name`, now);
            const muteEntry = this.fresh(`/ch/${n}/mute`, now);
            const fdrEntry = this.fresh(`/ch/${n}/fdr`, now);
            if (!nameEntry || !muteEntry || !fdrEntry) {
                continue;
            }
            summaries.push({
                index: n,
                name: String(nameEntry.value),
                muted: Number(muteEntry.value) === 1,
                db: Number(fdrEntry.value),
            });
        }
        return summaries;
    }
    /** True once a fresh fader value has been observed for every channel. */
    isWarm() {
        const now = this.now();
        let warm = 0;
        for (const updatedAt of this.faderUpdatedAt.values()) {
            if (now - updatedAt <= this.ttlMs) {
                warm++;
            }
        }
        return warm >= CHANNEL_COUNT;
    }
    /**
     * Drops every cached value. Must be called when switching to a different console (e.g. a host
     * change from the Config tab) — otherwise names/mutes/faders read as cache-first (see
     * `readEffectiveName` in tools/names.ts) would keep serving the previous console's stale values
     * forever, since an idle console produces no subscription traffic to naturally overwrite them.
     */
    clear() {
        this.entries.clear();
        this.faderUpdatedAt.clear();
        this.clearedAt = this.now();
    }
    stats() {
        const now = this.now();
        let oldestAt = null;
        let stale = 0;
        for (const entry of this.entries.values()) {
            if (oldestAt === null || entry.updatedAt < oldestAt)
                oldestAt = entry.updatedAt;
            if (this.isExpired(entry, now)) {
                stale++;
            }
        }
        return { entries: this.entries.size, oldestAt, clearedAt: this.clearedAt, stale };
    }
}
//# sourceMappingURL=wing-state-cache.js.map
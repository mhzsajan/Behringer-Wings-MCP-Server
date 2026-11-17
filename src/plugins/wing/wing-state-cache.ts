import { CHANNEL_COUNT } from "./wing-node-paths.js";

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
  private readonly entries = new Map<string, CacheEntry>();
  /** Channel -> time of its last fader push, so `isWarm()` expires channels too, not just entries. */
  private readonly faderUpdatedAt = new Map<number, number>();
  private clearedAt: number | null = null;
  private readonly ttlMs: number;
  private readonly now: () => number;

  constructor(opts: WingStateCacheOptions = {}) {
    this.ttlMs = opts.ttlMs ?? DEFAULT_TTL_MS;
    this.now = opts.now ?? Date.now;
  }

  private isExpired(entry: CacheEntry, now: number): boolean {
    return now - entry.updatedAt > this.ttlMs;
  }

  /** Returns the entry only while it is within the TTL; expired entries read as a miss. */
  private fresh(path: string, now: number = this.now()): CacheEntry | undefined {
    const entry = this.entries.get(path);
    return entry && !this.isExpired(entry, now) ? entry : undefined;
  }

  applyChange(change: { path: string; value: number | string; raw?: number }): void {
    const at = this.now();
    this.entries.set(change.path, { value: change.value, raw: change.raw, updatedAt: at });

    const m = CHANNEL_FIELD_RE.exec(change.path);
    if (m && m[2] === "fdr") {
      this.faderUpdatedAt.set(Number(m[1]), at);
    }
  }

  /** A fresh value, or `undefined` if the path is unknown or its value has expired. */
  get(path: string): CacheEntry | undefined {
    return this.fresh(path);
  }

  /** Read-only inspection with the same TTL rule as `get()` (no lazy eviction happens here). */
  peek(path: string): CacheEntry | undefined {
    return this.fresh(path);
  }

  /** TTL-aware existence check: an expired entry is no longer considered present. */
  has(path: string): boolean {
    return this.get(path) !== undefined;
  }

  /**
   * Best-effort channel strip summary for the overview snapshot. A channel
   * is only included once its name, mute, and fader are all known (rather
   * than guessing at a placeholder for a field we haven't received yet) and
   * none of those three values has expired.
   */
  snapshotChannels(): ChannelSummary[] {
    const summaries: ChannelSummary[] = [];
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
  isWarm(): boolean {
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
  clear(): void {
    this.entries.clear();
    this.faderUpdatedAt.clear();
    this.clearedAt = this.now();
  }

  stats(): { entries: number; oldestAt: number | null; clearedAt: number | null; stale: number } {
    const now = this.now();
    let oldestAt: number | null = null;
    let stale = 0;
    for (const entry of this.entries.values()) {
      if (oldestAt === null || entry.updatedAt < oldestAt) oldestAt = entry.updatedAt;
      if (this.isExpired(entry, now)) {
        stale++;
      }
    }
    return { entries: this.entries.size, oldestAt, clearedAt: this.clearedAt, stale };
  }
}

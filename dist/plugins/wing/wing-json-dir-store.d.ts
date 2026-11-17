import type { z } from "zod";
/**
 * Filesystem-safe, human-readable slug for a display name, e.g. "Morgane Micro KSM9" ->
 * "morgane-micro-ksm9". Accented characters are normalized away rather than dropped, so names like
 * "Basse Réverbe" still produce a stable ASCII filename.
 */
export declare function slugifyStoreName(name: string, what?: string): string;
/**
 * JSON-file-backed store: one file per named item under `dir`. Writes are atomic (temp file in the
 * same directory, fsync, then rename) — the same technique as `ConfigStore` (src/core/config-store.ts),
 * adapted for "many independently-writable files" instead of one shared blob. A per-slug write queue
 * keeps concurrent writes to the SAME item serialized without blocking writes to a DIFFERENT one. A
 * corrupt/invalid file is quarantined individually (renamed aside) rather than resetting the whole
 * store — there is no sensible default to fall back to, and one bad file should never take down every
 * other saved item.
 */
export declare class JsonDirectoryStore<T> {
    private readonly dir;
    private readonly schema;
    private readonly logName;
    private readonly what;
    private readonly writeQueues;
    constructor(opts: {
        dir: string;
        schema: z.ZodType<T, unknown>;
        logName: string;
        what?: string;
    });
    slugify(name: string): string;
    /** Every valid item, in directory order (invalid files are quarantined and skipped). */
    readAll(): Promise<T[]>;
    get(name: string): Promise<T | null>;
    /**
     * Builds the new item from the existing one (null if none) and writes it, serialized per slug.
     * `build` may throw (e.g. to refuse an overwrite) — nothing is written then.
     */
    save(name: string, build: (existing: T | null, slug: string) => T): Promise<T>;
    delete(name: string): Promise<boolean>;
    /**
     * Reads+validates one file. Quarantines it (renamed aside with a `.corrupt-<timestamp>` suffix) and
     * returns null if unparseable or schema-invalid, without affecting any other item.
     */
    private readFile;
    private quarantine;
    private writeFile;
    /** Serializes concurrent operations on the same slug; different slugs never block each other. */
    private runQueued;
}

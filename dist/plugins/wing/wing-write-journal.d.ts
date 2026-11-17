/** One key a batch wrote: what it held before, and what was asked of it. */
export interface WingJournalEntry {
    path: string;
    /** `null` when the previous value could not be read (the write still happened). */
    previous: number | string | null;
    next: number | string;
    audible: boolean;
    /**
     * Not written by the batch, but lost by it: the parameters of a plugin whose model (`mdl`) the
     * batch changed. Recorded so an undo can put the old model back *with* its settings.
     */
    context?: boolean;
}
export interface WingJournalBatch {
    batchId: string;
    /** The MCP tool (or other origin) that made the writes. */
    origin: string;
    startedAt: number;
    entries: WingJournalEntry[];
    /** Set once `wing_undo` has restored this batch, so it is never restored twice. */
    undoneAt?: number;
    /** The batch an undo wrote, when this batch *is* an undo. */
    undoOf?: string;
}
/** Whether writing `path` can change the sound, not knowing the values involved. */
export declare function isAudiblePath(path: string): boolean;
/**
 * Like `isAudiblePath`, refined with the values: a `tags` write is audible only when it changes the
 * strip's DCA/mute-group tokens (free-form tags are cosmetic). An unknown previous value is audible.
 */
export declare function isAudibleWrite(path: string, previous: number | string | null | undefined, next: number | string): boolean;
/**
 * Journal of console writes, grouped into one batch per tool call, so any of them can be undone and
 * so the server can tell whether the console's current state has moved since the last scene
 * load/save (the console exposes no such flag over OSC — checked against the protocol reference).
 *
 * Recording is ambient rather than threaded through every call site: `runBatch` opens a batch in
 * an AsyncLocalStorage scope, and `WingOscClient.bulkSet` records into whichever batch is current.
 * Writes made outside any batch (the dashboard's REST routes, fades, the auto-* engines, which have
 * their own undo) are not journaled — but they still count towards `unsavedChanges`.
 *
 * `unsavedChanges` counts distinct parameters, not events. Counting events used to report three
 * "changes" for one fader write — the write itself, then the console's push of it on the plain
 * address and again on its `$` shadow — and dozens for one DCA move or fade.
 */
export declare class WingWriteJournal {
    private readonly batches;
    /** Cleared when the file turns out to be in a newer format, so this process never overwrites it. */
    private file;
    /**
     * The batches this process made. Only these are `wing_undo`'s default target: one loaded from the
     * file comes from an earlier session or another process, maybe days old or from another show.
     */
    private readonly ownBatchIds;
    /**
     * The file as this process last wrote or read it, so an unchanged file is not parsed again. Every
     * save replaces the file by a rename, so its inode alone tells another process's save apart.
     */
    private seen;
    private readonly scope;
    private readonly changedSinceScene;
    private lastSceneEvent;
    /**
     * With a `file`, the batches survive a restart of the server: they are loaded here and the file
     * is rewritten whenever they change. A stdio server restarts with every client session, so a
     * memory-only journal would make `wing_undo` useless the next day. The unsaved-changes tracking
     * is not persisted — it is relative to the scene loaded in *this* connection.
     *
     * Several processes may share the file (two stdio client sessions, say): each save first folds in
     * what the others wrote, so none of them drops the others' batches.
     */
    constructor(opts?: {
        file?: string;
    });
    /** Runs `fn` with a fresh batch open; the batch is kept only if something was written. */
    runBatch<T>(origin: string, fn: () => Promise<T>, opts?: {
        undoOf?: string;
    }): Promise<T>;
    /** The batch open in the current async scope, if any. */
    currentBatch(): WingJournalBatch | undefined;
    record(entries: WingJournalEntry[]): void;
    /**
     * Parameters that now differ from the loaded scene, whether or not the journal can undo them.
     * Pass canonical paths (no `$` shadow segment), so a write and its pushes count once.
     */
    noteChanged(paths: readonly string[]): void;
    noteSceneEvent(kind: "load" | "save", detail?: string): void;
    /** `count` is the number of distinct parameters changed since `since`, from any client or the surface. */
    unsavedChanges(): {
        count: number;
        since: {
            kind: string;
            at: string;
            detail?: string;
        };
    };
    history(limit?: number): WingJournalBatch[];
    find(batchId: string): WingJournalBatch | undefined;
    /**
     * The most recent batch that has not been undone and is not itself an undo, among the batches this
     * process made unless `includeOtherSessions` — another session's can still be undone, by its id.
     */
    lastUndoable(opts?: {
        includeOtherSessions?: boolean;
    }): WingJournalBatch | undefined;
    /** Whether this process made the batch, rather than an earlier run or another process. */
    isFromThisSession(batchId: string): boolean;
    /**
     * Folds in what other processes sharing the file recorded since: their batches, and undos of
     * batches this process holds too. A stat when nothing changed. Never throws.
     */
    refresh(): void;
    /** Marks a batch as restored by `wing_undo`, so it is never restored twice, even after a restart. */
    markUndone(batchId: string): void;
    clear(): void;
    /**
     * Best effort: a journal that cannot be saved must never fail the write it describes. Folds in
     * the file first (unless `merge: false`), so a save never drops what another process recorded;
     * two saves at the very same moment can still race, and the later one wins.
     */
    private persist;
    /** New batches are added in start order, and an undo another process recorded is kept. */
    private merge;
    /** The file's JSON, dropping the oldest batches (here too) until it fits `MAX_FILE_BYTES`. */
    private serialize;
    private readIfChanged;
    /**
     * A file that is not a journal is moved aside rather than overwritten by the next save. One in a
     * newer format is left alone, and this process keeps its journal in memory only.
     */
    private load;
}

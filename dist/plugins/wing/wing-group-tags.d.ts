/**
 * DCA and mute group membership isn't a separate node in the WING protocol — verified against real
 * hardware (a live console's channels/buses already using this in production): a channel/aux/
 * bus/main/matrix is added to DCA N or Mute Group N by adding a reserved `#DN` / `#MN` token to its
 * own `tags` string (comma-separated, alongside any free-form user tags — e.g. a real channel was
 * found with `tags=#D7,#D9`, and a real aux with `tags=TALKA.ON,TALKB.ON`). `#D1..#D16` is
 * documented in the official WING Remote Protocols reference; `#M1..#M8` for mute groups is not
 * documented there but was confirmed live (tagging a channel `#M1` and muting `/mgrp/1` flipped the
 * channel's `$mute` to 2, the same "muted via group" value `#D`-tagging + a DCA mute produces).
 */
import type { WingPluginContext } from "./wing-plugin.js";
/** The console's `tags` budget, in UTF-8 bytes (an accented letter counts 2) — see wing-value-codec.ts. */
export declare const TAGS_MAX_LENGTH = 80;
export declare function tagsFit(tags: string): boolean;
export interface ParsedGroupTags {
    dca: number[];
    mutegroups: number[];
    /** Every other tag (free-form user tags, TALKA.ON/TALKB.ON, "*", ...), preserved verbatim. */
    other: string[];
}
export declare function parseGroupTags(tags: string): ParsedGroupTags;
export declare function buildGroupTags(parsed: ParsedGroupTags): string;
/** Returns the new `tags` string with `kind`/`index` added or removed, or null if it would exceed the console's 80-byte field. */
export declare function toggleGroupTag(currentTags: string, kind: "dca" | "mutegroup", index: number, on: boolean): string | null;
/**
 * Reads `tags` with a direct leaf `get()`, never `dump()` on the parent node — verified live that
 * `dump()`'s flat-assignment parser mis-keys entries (a stray leading ".") on nodes with enough
 * nested sub-sections, which a full channel/bus/etc. node very much is.
 */
export declare function getTags(ctx: WingPluginContext, basePath: string): Promise<string>;
export declare function getGroupMembership(ctx: WingPluginContext, basePath: string): Promise<ParsedGroupTags>;
/**
 * Writes `nextTags` to `basePath`'s tags and reads it back; returns what the console holds afterwards.
 * `set()` goes around `bulkSet`, which is where writes are normally journaled, so the change is
 * recorded here: wing_undo can put it back, it counts towards `unsavedChanges`, and it is flagged
 * audible when a #D/#M token changed.
 */
export declare function writeTagsVerified(ctx: WingPluginContext, basePath: string, currentTags: string, nextTags: string): Promise<string>;
/**
 * Adds or removes `basePath`'s membership in DCA/mute-group `index`, verifying the change by
 * reading `tags` back afterward (the underlying `set()` has no ack of its own — see `getTags` for
 * why this uses `set()`/`get()` rather than `bulkSet()`). Throws `WingValueError` for an
 * out-of-range group index, an overflowing tags field, or a write the console didn't apply.
 */
export declare function setGroupMembership(ctx: WingPluginContext, basePath: string, kind: "dca" | "mutegroup", index: number, on: boolean): Promise<ParsedGroupTags>;

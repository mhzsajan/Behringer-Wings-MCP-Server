import { type WingParamMeta } from "./wing-param-catalog.js";
/**
 * Validates a value against a catalog entry before it is sent to the
 * console. A number outside [min, max] is refused with `WingValueError` —
 * a send level of 100 used to go out as +10 dB and a mute of -1 as 0 (unmuted)
 * while the write reported OK. Two exceptions are clamped: rounding noise
 * within a millionth of the span, and a level below its -oo floor (-144 dB),
 * which means "all the way down" (as in the fade engine). Numbers wildly
 * outside the range are refused even then. Enum values must be an exact
 * member of `enumValues`; free-form strings are passed through unchanged.
 */
export declare function clampAndValidate(meta: WingParamMeta, value: number | string): number | string;
/**
 * Validates/clamps a value against the catalog entry for `path` (via `pathToTemplate` +
 * `findParamMeta`) before it reaches `bulkSet`. Shared by the `wing_set`/`wing_bulk_set` MCP tools
 * and the mirrored `/set`/`/bulk-set` REST routes — same "one function, no MCP/REST duplication"
 * rule as the rest of this project. A path the catalog doesn't cover (e.g. "/aux/...", not yet
 * transcribed) has no meta to validate against and passes through unchanged — the catalog is a
 * best-effort subset of the full protocol, not exhaustive, so an uncovered path getting no
 * additional validation preserves today's behavior for it rather than inventing a stricter one.
 */
export declare function validateNodeValue(path: string, value: number | string): number | string;
export declare function stringLeafMaxBytes(path: string): number | undefined;
export declare function assertStringFits(path: string, value: string): void;
interface OscMetadataArg {
    type: string;
    value: unknown;
}
export interface ParsedOscValue {
    valueKind: "float" | "int" | "string";
    display?: string;
    raw?: number;
    value: number | string;
}
/**
 * Parses the args of a WING OSC GET reply (read with osc.js `metadata: true`,
 * so each arg is `{type, value}`) into a normalized shape:
 *  - ",sff" -> float leaf: [display string, raw 0..1, real dB float]
 *  - ",sfi" -> int leaf:   [display string, raw 0..1, real integer]
 *  - ",s"   -> string/enum leaf: [value]
 * Any other shape is handled best-effort from the last argument, since the
 * protocol reference does not exhaustively document every leaf's tag combo.
 */
export declare function parseOscGetReply(args: OscMetadataArg[]): ParsedOscValue;
/**
 * Splits a flat assignment string on top-level commas only — a comma inside a single-quoted value
 * (e.g. `tags='#D1,#M1'`, observed on real hardware) must not split the entry in two.
 */
export declare function splitTopLevelAssignments(raw: string): string[];
/**
 * Parses the flat assignment string returned by a `dump()` ('*') request.
 *
 * Verified against real hardware: nested keys are NOT simply dot-joined full paths from root — the
 * console emits a stateful, indentation-like delta encoding to keep the reply compact. Each entry's
 * key may carry zero or more leading dots; N leading dots means "pop N segments off the path context
 * built by the preceding entries, then descend via this entry's own (dot-separated) segments — all
 * but the last become the new context, the last is this entry's leaf name." A key with zero leading
 * dots and no internal dots is simply a sibling leaf of the current context.
 *
 * Confirmed end-to-end against a real channel's full dump (every nested section: in.set.*,
 * in.conn.*, flt.*, peq.*, gate.*, gatesc.*, eq.*, dyn.*, dynxo.*, dynsc.*, preins.*, main.N.*,
 * send.N.*, send.MXN.*, postins.*, tags) — e.g. the real wire sequence
 * `in.set.srcauto=1,altsrc=0,...,.conn.grp=A,in=1,...,..flt.lc=1,lcf=...,...,.clink=0,col=12,...`
 * expands correctly to in.set.srcauto, in.set.altsrc, ..., in.conn.grp, in.conn.in, ..., flt.lc,
 * flt.lcf, ..., clink, col, .... This same mechanism, not a `tags`-specific quirk, is also why a
 * lone `.tags=...` entry previously appeared mis-keyed — it is simply this general scheme's ordinary
 * "pop 1, no further segments" case, now handled correctly here rather than worked around per-caller.
 *
 * A value may be single-quoted when it contains a literal comma (observed for `tags`); quotes are
 * stripped from the stored value.
 */
export declare function parseFlatAssignmentString(raw: string): Record<string, string | number>;
/**
 * Rejects a free-text value the console cannot store faithfully. Verified against real hardware: a
 * control character (tab, newline, ...) is dropped even inside a quoted value, so a name containing
 * one would be written as something else while the console still acks OK. Everything else — spaces,
 * commas, "=", quotes, backslashes, UTF-8 — round-trips once `encodeBulkSetValue` quotes it.
 */
export declare function requireSafeBulkSetValue(value: string, label: string): string;
/**
 * Encodes one value of a bulk-set assignment. Verified against real hardware (2026-09-25, on a user
 * signal's name): the console strips every whitespace character from an unquoted value — "TB Samuel"
 * was stored as "TBSamuel" while the console acked OK — and a comma or "=" splits the assignment.
 * Inside single quotes all of those survive, which is also how the console writes such a value in its
 * own dumps (`name='DM Karina'`). Within the quotes, `\` escapes the next character: `\'` for a quote,
 * `\\` for a backslash (an unescaped backslash swallows what follows it). The empty string is sent as
 * `''`, which stores an empty value.
 */
export declare function encodeBulkSetValue(value: number | string): string;
/**
 * Builds the compact assignment string used by the bulk-set command, applying the same
 * context-relative path encoding the console itself uses (see parseFlatAssignmentString's doc for
 * the read-side mirror of this). Verified against real hardware: repeating a shared prefix on every
 * sibling key (e.g. "eq.on=1,eq.mdl=STD") is NOT accepted — the console interprets the second
 * entry's leading "eq." as a *further* descent from the context the first entry already set to
 * "eq", resolving it to the nonsensical nested path "eq.eq.mdl" and acking NODE NOT FOUND. Each
 * key's leaf name is instead written with the minimal pop-count/descend delta relative to the
 * previous key: identical to how a plain, single flat key (no dots) has always been sent (0 pops,
 * no descend segments — this case is unchanged from before), multi-key nested assignments now
 * additionally reuse as much of the previous key's path as possible.
 *
 * Values go through `encodeBulkSetValue`, which quotes anything that is not a bare token.
 */
export declare function buildBulkSetString(assignments: Record<string, number | string>): string;
/**
 * A value the console reports back: one of the documented ones, or whatever else a firmware sends.
 * Spelled `T | string` this collapsed to plain `string` (the documented values were lost to editors
 * and to the reader); the empty intersection keeps them listed while still accepting any string.
 */
export type ReportedValue<T extends string> = T | (string & Record<never, never>);
/**
 * Values are quoted by `encodeBulkSetValue`, keys are not — and in the compact bulk-set format a
 * `,` or `=` inside a key starts another assignment. `{"fdr=10,x.name": "a"}` would therefore write
 * `fdr=10` unvalidated and unjournaled, and look like a cosmetic `name` write to show mode. So a key
 * that is not a plain node path is refused before anything is read or sent.
 */
export declare function assertBulkSetKey(key: string): void;
declare const KNOWN_BULK_SET_ACK_STATUSES: readonly ["OK", "NODE NOT FOUND", "VALUE ERROR", "BUFFER OVERFLOW", "NODE IS NOT PAR", "INCOMPLETE DATA", "STACK EMPTY"];
export declare function parseBulkSetAck(raw: string): {
    status: string;
    ok: boolean;
};
/** Exposed for callers that want to validate/display the known ack vocabulary. */
export { KNOWN_BULK_SET_ACK_STATUSES };
export interface WingDescribeParam {
    key: string;
    kind: "int" | "lin" | "log" | "list" | "string" | "fader" | "unknown";
    min?: number;
    max?: number;
    unit?: string;
    steps?: number;
    options?: string[];
    maxLength?: number;
}
/**
 * A numeric value as it appears in a dump or describe reply: plain ("-6.0"), "k" shorthand ("1k50",
 * "20k00"), or the fader floor "-oo" (-144 dB, the floor used everywhere in this project). `null` for
 * anything that is not a number (an enum member, a name).
 */
export declare function parseDumpNumber(value: string | number): number | null;
/**
 * WING renders large frequency bounds in a "k" shorthand (e.g. "7k0" = 7000,
 * "20k00" = 20000) instead of plain decimal — verified against real hardware
 * describe() output for EQ frequency parameters. Returns `null` for the
 * "-oo"/"oo" infinity sentinel, which callers handle themselves (only the
 * "fader" kind uses it, and always as a lower bound).
 */
export declare function parseWingDescribeNumber(token: string): number | null;
/**
 * Parses one line of a "?"/"#" describe reply into a typed parameter
 * descriptor. Verified against real hardware for all five observed kinds:
 *   "on             int [0 .. 1]"
 *   "lg             lin [-15.0 .. +15.0 dB], 301 steps"
 *   "lf             log [20.0 .. 20k00 Hz], 961 steps"
 *   "mdl            list [STD, SOUL, E88, ...]"
 *   "name           string [16]"
 *   "fdr            fader [-oo .. 10.0 dB], 1024 steps"
 * Unrecognized lines are dropped rather than surfaced as parse errors, since
 * this drives an optional UI affordance, not a protocol-correctness check.
 */
export declare function parseWingDescribeParams(lines: string[]): WingDescribeParam[];

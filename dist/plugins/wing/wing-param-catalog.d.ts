/**
 * Metadata for a WING OSC node template. `pathTemplate` uses the literal
 * token "{n}" to mark the position of the per-index dimension that the
 * owning object is enumerated over (e.g. "/ch/{n}/fdr" applies to channels
 * 1..40, "/bus/{n}/fdr" to buses 1..16). Secondary index dimensions that are
 * a small fixed set (EQ band number, send target bus/matrix/main number)
 * are enumerated as literal, separate catalog entries instead of a second
 * placeholder token, so every entry has at most one "{n}".
 *
 * Exact node names/ranges below are transcribed from the WING Remote
 * Protocols 3.1 reference used to write this plugin. Where the reference
 * did not give an authoritative range or enum list (e.g. gate/dyn model
 * names, several ms/dB ranges), a reasonable engineering estimate is used
 * and flagged in `description`. Treat those as best-effort defaults for
 * client-side validation/docs, not a certified hardware spec — clamp
 * behavior should stay forgiving where precision is uncertain.
 */
export interface WingParamMeta {
    pathTemplate: string;
    label: string;
    type: "float" | "int" | "string" | "enum";
    unit?: string;
    min?: number;
    max?: number;
    step?: number;
    enumValues?: readonly string[];
    readOnly?: boolean;
    models?: ("ngc-full" | "wing-rack" | "wing-compact")[];
    description?: string;
}
/**
 * Why gate/dyn `ratio` has no entry in this catalog: what it accepts follows the model loaded in the
 * slot (verified on a WING Rack: 1.1..100 steps for COMP, "1:1.5".."gate" for GATE, "NUKE" and "ALL"
 * labels for NSTR and 76LA, negative steps for B560 and BLISS, a continuous range for 2250 and E88C),
 * so only the console can check it. The catalog is not shown to MCP clients, so the tools that write
 * a ratio carry this text themselves.
 */
export declare const RATIO_DESCRIPTION: string;
/**
 * The console's describe() gives `col` no names either — just `col int [1..18]` — but unlike
 * `icon`, the 18 slots correspond to the console's fixed color palette (visible on the physical
 * strip's LED and the WING app's color picker). Names/hex below are transcribed from the actual
 * hex values read off a real console session (an earlier hand-guessed pass had several indices
 * wrong — e.g. 12 was guessed "Brown" but is actually purple). Mirrors the web UI's WING_COLORS
 * list (web/src/components/ParamPanel.tsx) — kept in sync by hand since the two packages don't
 * share a module. Baked into every `col` entry's `description` below so it reaches the MCP tool
 * docs (and thus the calling LLM), not just the human-facing web UI.
 */
export declare const WING_COLOR_NAMES: readonly ["Blue", "Azure", "Indigo", "Turquoise", "Green", "Lime", "Yellow", "Brown", "Red", "Salmon", "Magenta", "Purple", "Amber", "Sky Blue", "Orange Red", "Mint Green", "Gray", "White"];
export declare const COLOR_DESCRIPTION: string;
/** 1-based `col` index -> palette name, or `undefined` if out of the console's [1, 18] range. */
export declare function wingColorName(index: number): string | undefined;
/**
 * The console's describe() gives `icon` no names either — just `icon int [0..999]` — and the
 * official WING OSC protocol reference's own icon appendix doesn't publish per-icon names: it's a
 * picture grid, with only these category number ranges printed next to it. Names below are a
 * hand-authored transcription of that picture grid (not from the protocol reference text), grouped
 * into the same category ranges the console/app group them into. Re-checked cell by cell against
 * the appendix grid ("Appendix: WING Icons", WING_Remote-Protocols-3.1-03.pdf p. 247–248): the
 * first transcription had 31 names that did not match their picture (e.g. 201 is the kick drum's
 * front head, not a snare; 221 a handpan, not a splash; 603/604 the talkback A/B faces). Mirrors the web UI's
 * WING_ICON_CATEGORIES list (web/src/components/ParamPanel.tsx) — kept in sync by hand since the
 * two packages don't share a module. Baked into every `icon` entry's `description` below so it
 * reaches the MCP tool docs (and thus the calling LLM), not just the human-facing web UI.
 */
export interface WingIconCategory {
    label: string;
    min: number;
    max: number;
    names: readonly string[];
}
export declare const WING_ICON_CATEGORIES: readonly WingIconCategory[];
export declare const ICON_DESCRIPTION: string;
/** `icon` index -> name, or `undefined` if out of the console's known category ranges. */
export declare function wingIconName(index: number): string | undefined;
export declare const WING_PARAM_CATALOG: WingParamMeta[];
export declare function findParamMeta(pathTemplate: string): WingParamMeta | undefined;
/**
 * Converts a real OSC leaf path (e.g. "/ch/5/fdr", "/ch/5/main/2/on") into the `pathTemplate` form
 * `findParamMeta` looks up by (e.g. "/ch/{n}/fdr", "/ch/{n}/main/2/on") — replaces only the primary
 * per-object index immediately after one of `TEMPLATED_ROOTS` with "{n}"; any further index in the
 * path (EQ band, send target, main-assign target, ...) is left untouched since the catalog bakes
 * those in as literal, separate entries rather than a second placeholder. A path whose root isn't in
 * `TEMPLATED_ROOTS` (e.g. "/fx/...", "/$ctl/...") is returned unchanged — `/$ctl/...` catalog
 * entries are already literal (no per-index dimension at all), and a root the catalog doesn't cover
 * is expected to fail the subsequent `findParamMeta` lookup, which callers treat as "no
 * catalog-based validation for this node" rather than an error. The same is true of a templated
 * root the catalog covers only partially: "aux" is in the list, but only `/aux/{n}/eq/*` resolves
 * to an entry, so `/aux/3/fdr` templates cleanly and then simply isn't found — the catalog is an
 * admittedly incomplete, best-effort transcription (see `WingParamMeta`'s doc), not an exhaustive
 * protocol spec.
 */
export declare function pathToTemplate(path: string): string;

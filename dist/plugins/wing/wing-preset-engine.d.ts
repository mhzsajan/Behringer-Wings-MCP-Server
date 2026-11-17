import { type StripType } from "./wing-node-paths.js";
import type { PresetSlot } from "./wing-preset-store.js";
import type { WingPluginContext } from "./wing-plugin.js";
export declare const PRESET_SECTION_KEYS: readonly ["name", "gain", "trim", "pan", "fader", "mute", "eq", "gate", "dyn", "sends", "groups"];
export type PresetSectionKey = (typeof PRESET_SECTION_KEYS)[number];
type RawSection = PresetSectionKey | "uncategorized";
/**
 * Classifies one `dump()`-derived dotted key into the section it belongs to, for load-time
 * filtering. `flt`/`peq` exist on real hardware (per http-routes/) but are undocumented anywhere
 * in this repo — folded into "eq" as a best guess. Safe if wrong: these prefixes then simply never
 * match a real dump() key, so nothing is silently mis-restored. Anything not recognized here falls
 * into "uncategorized" (console-surface cosmetics like col/icon/led) and is only ever restored on a
 * full, unfiltered load — see restoreSlot(). Type-agnostic by design: the same classification applies
 * whether the key came from a channel, a bus, or a DCA's dump() — each type's dump() simply never
 * contains keys for sections it doesn't support.
 */
export declare function classifyRawKey(key: string): RawSection;
/**
 * Strips from a raw `dump()` map everything that must never be trusted/restored via a generic
 * bulk-set: read-only "$"-shadow mirrors (e.g. "$fdr" — see wing-osc-client.ts's isShadowAddress()
 * doc; defensive even though it's unconfirmed whether dump() itself ever surfaces one), `tags`
 * (dump() mis-keys this on deeply nested nodes — verified live, see tools/groups.ts), `name`
 * (source-linked restore needs resolveInputNameTarget(), never a blind write), and anything under
 * `in.*` (digital trim / physical-input routing, handled separately via `corrected`/`preampGain`).
 */
export declare function filterRawDumpForCapture(dump: Record<string, string | number>): Record<string, string | number>;
/** Captures one strip's full restorable state. Throws on any read failure — a partial capture is never saved. */
export declare function captureStripSlot(ctx: WingPluginContext, type: StripType, sourceIndex: number): Promise<PresetSlot>;
/**
 * Resolves which absolute index each preset slot should be applied to:
 * - `targetIndices` given: an explicit 1:1 mapping (must match the slot count exactly).
 * - `targetIndex` given: shifts every slot by the offset from the preset's lowest source index to
 *   `targetIndex` (e.g. a preset saved from channels 17-24 with targetIndex 9 applies to 9-16).
 * - neither given: re-applies to the exact indices the preset was saved from.
 */
export declare function resolveLoadTargets(type: StripType, slots: PresetSlot[], args: {
    targetIndex?: number;
    targetIndices?: number[];
}): number[];
export interface SectionOutcome {
    section: RawSection;
    status: "applied" | "skipped" | "error";
    detail?: string;
}
export interface SlotRestoreOutcome {
    sourceIndex: number;
    targetIndex: number;
    sections: SectionOutcome[];
    status: "ok" | "partial" | "failed";
    /** Set only when an unexpected/transport-level error (timeout, console unavailable) aborted this slot entirely. */
    error?: string;
}
/**
 * Applies one captured slot onto `targetIndex` of the given strip `type`, optionally restricted to
 * `sections`. Never throws for a per-section ack failure — every section's result (applied/skipped/
 * error) is reported in the returned outcome so a caller can tell exactly what did and didn't land.
 * Issues one bulk-set call PER section (rather than one combined call) because neither this repo nor
 * the WING protocol reference documents whether a multi-key bulk-set is atomic or applies in key
 * order until the first bad key — isolating each section keeps that ambiguity from smearing across
 * unrelated parameters and gives an accurate per-section report.
 *
 * `gain`/`trim` are skipped with a clear reason for strip types with no physical input (bus/main/
 * matrix/dca/mutegroup); `groups` is skipped the same way for types with no `tags` leaf (dca,
 * mutegroup). These are the only two type-dependent gates — every other section is naturally absent
 * for a type that doesn't support it, since that type's own `dump()` never produced a matching key.
 *
 * May still throw a `WingError` from an underlying transport failure (timeout, console
 * unavailable, queue overflow) — callers restoring multiple slots should catch this per slot.
 */
export declare function restoreSlot(ctx: WingPluginContext, type: StripType, slot: PresetSlot, targetIndex: number, sections?: PresetSectionKey[]): Promise<SlotRestoreOutcome>;
export interface PresetSlotSummary {
    sourceIndex: number;
    name: string | null;
    fader: number | null;
    mute: boolean | null;
    pan: number | null;
    trim: number | null;
    gain: number | null;
    eqOn: boolean | null;
    gateOn: boolean | null;
    dynOn: boolean | null;
    physicalSourceAtCapture: {
        group: string;
        index: number;
    } | null;
}
/**
 * Curated, human-scale view of one captured slot — avoids handing a caller (LLM or dashboard) ~200
 * raw dump keys just to answer "what's in this preset". Shared by wing_preset_get (tools/presets.ts)
 * and the dashboard's GET /api/plugins/wing/presets/:name route (http-routes/).
 */
export declare function summarizeSlot(slot: PresetSlot): PresetSlotSummary;
export interface PresetSaveArgs {
    name: string;
    type: StripType;
    indices: number[];
    overwrite?: boolean;
}
export interface PresetSaveResult {
    name: string;
    type: StripType;
    indices: number[];
    createdAt: string;
    updatedAt: string;
}
/**
 * Orchestrates a full preset save (capture every requested strip, then persist). Shared by
 * wing_preset_save (tools/presets.ts) and POST /api/plugins/wing/presets (http-routes/) so both
 * surfaces behave identically — the same split already used by wing-autogain.ts's
 * runCombinedAutoGain for the MCP tool vs. the dashboard's Auto Gain button.
 */
export declare function performPresetSave(ctx: WingPluginContext, args: PresetSaveArgs): Promise<PresetSaveResult>;
export interface PresetLoadArgs {
    name: string;
    targetIndex?: number;
    targetIndices?: number[];
    sections?: PresetSectionKey[];
}
export interface PresetLoadResult {
    name: string;
    type: StripType;
    sections: PresetSectionKey[] | null;
    results: SlotRestoreOutcome[];
    summary: {
        total: number;
        ok: number;
        partial: number;
        failed: number;
    };
}
/**
 * Orchestrates a full preset load: resolves targets, restores each slot (best-effort, fast-failing
 * remaining slots on a console-unavailable error), and aggregates a summary. Shared by
 * wing_preset_load (tools/presets.ts) and POST /api/plugins/wing/presets/:name/load
 * (http-routes/).
 */
export declare function performPresetLoad(ctx: WingPluginContext, args: PresetLoadArgs): Promise<PresetLoadResult>;
/** Shared by wing_preset_delete (tools/presets.ts) and DELETE /api/plugins/wing/presets/:name (http-routes/). */
export declare function performPresetDelete(ctx: WingPluginContext, name: string): Promise<{
    name: string;
    deleted: true;
}>;
export {};

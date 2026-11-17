/**
 * Static introspection catalog for the gate/dyn/EQ/FX processing models WING can load into a
 * channel's (or bus/main/matrix's) processing chain, or into one of the 16 `fx.n` insert-effect
 * engine slots. `wing-param-catalog.ts` deliberately types `gate/mdl`, `dyn/mdl`, and `eq/mdl` as
 * free-form strings — "30+ models in firmware; not individually enumerated" — because the OSC
 * protocol reference never names them beyond a `describe()` enum of short codes (e.g. "76LA",
 * "SBUS", "DEQ2"). This file transcribes that enum against the plugin name list in
 * docs/WING_Remote-Protocols-3.1-03.pdf ("Effects and Plugins" section, p.129 — the `mdl` short-code
 * enum and the human-readable plugin name list are given in the same order, so position-matched 1:1)
 * plus the per-model appendix (p.150-170) for a one-line description and a few "good for" usage
 * tags. This is a pure data/lookup layer — no OSC calls, nothing console-side to get out of sync —
 * so it never needs a live test, only that lookups return what's written here.
 *
 * Gate and Dyn slots share the exact same 32-model enum (confirmed identical in the PDF for
 * `/ch/1/gate/mdl` and `/ch/1/dyn/mdl`) and are already treated as interchangeable elsewhere in this
 * codebase (see wing-dynamics-models.ts's header) — so this catalogs them once as category
 * "dynamics" rather than splitting into separate "gate"/"dyn" lists that would just duplicate every
 * entry. EQ models (category "eq") are a separate, disjoint 7-model enum for `eq/mdl`.
 *
 * FX models (category "fx", `fx.n/mdl` — see tools/insert.ts for the slot on/off/patch side of
 * this) come in three enums the PDF calls Premium/Standard/Channel (p.131), tracked here as
 * `fxTier`: Premium effects (mostly reverbs/delays/modulation) only load into FX engine slots 1-8;
 * Standard and Channel effects load into any of FX1-16 (p.169/footnote). Six of the "eq" category's
 * models (SOUL, E88, E84, F110, PULSAR, MACH4) double as Channel-tier FX models too — same
 * underlying engine, reused as a standalone insert rather than a strip's own EQ block — plus five
 * Channel-tier-only "full channel strip" composites (*EVEN*, *SOUL*, *VINTAGE*, *BUS*, *MASTER* —
 * the asterisks are literally part of the OSC value, confirmed against a real captured
 * `describe()` trace in the PDF at p.24/931). That same trace also caught a transcription error in
 * the printed appendix table: it lists Stereo Flanger's `mdl` as "CHORUS", identical to Stereo
 * Chorus's — the live-captured enum at p.24 shows them as two distinct codes, "CHORUS" and
 * "FLANGER"; this catalog uses the live-confirmed "FLANGER".
 */
export type WingPluginCategory = "dynamics" | "eq" | "fx";
/** Only meaningful for category "fx" — which of the three insert-effect engine enums a model
 * belongs to. Premium effects load only into FX engine slots 1-8; Standard and Channel effects
 * load into any of FX1-16 (PDF p.131/169). */
export type WingFxTier = "premium" | "standard" | "channel";
export interface WingPluginModel {
    /** Exact OSC `mdl` short code, e.g. "76LA". Not globally unique across categories (both the gate/dyn
     * and EQ enums separately define an "E88" model, and several EQ models double as Channel-tier FX
     * models under the same code), so lookups must be scoped by category when exact. */
    id: string;
    category: WingPluginCategory;
    /** Full human-readable plugin name as shown in the WING app, e.g. "76 Limiter Amp". */
    name: string;
    /** Real-world hardware/plugin this model emulates, when the console's own docs say so. */
    emulates?: string;
    shortDescription: string;
    goodFor: readonly string[];
    /** Set only for category "fx" — see WingFxTier. */
    fxTier?: WingFxTier;
}
/**
 * The 32 gate/dyn models, in the exact order both `/ch/1/gate/mdl` and `/ch/1/dyn/mdl` enumerate
 * them (PDF p.48-49), position-matched against the plugin name list (p.129).
 */
export declare const WING_DYNAMICS_MODELS: readonly WingPluginModel[];
/** The 7 EQ models `/ch/1/eq/mdl` (and bus/main/matrix equivalents) can be set to, PDF p.129/189-193. */
export declare const WING_EQ_MODELS: readonly WingPluginModel[];
/**
 * The 63 insert-effect models loadable into one of the 16 `fx.n` engine slots (PDF p.131-134
 * authorized-values overview, p.150-169 per-model appendix, cross-checked against the live
 * `describe()` trace at p.24). Excludes "NONE"/"EXTERNAL", which are slot states rather than models
 * (mirroring WING_DYNAMICS_MODELS/WING_EQ_MODELS, which likewise don't list an "off" entry).
 */
export declare const WING_FX_MODELS: readonly WingPluginModel[];
export declare const WING_PLUGIN_MODELS: readonly WingPluginModel[];
/** All models whose `id` matches (case-insensitive) — usually one, except codes like "E88" that are
 * reused across the disjoint dynamics and eq enums; callers should also check `category` when it matters. */
export declare function findPluginModelsById(id: string): WingPluginModel[];
/** All models in a category, or the full catalog if `category` is omitted. */
export declare function listPluginModels(category?: WingPluginCategory): readonly WingPluginModel[];
/** Models whose `goodFor` tags (or name/emulates, as a fallback) mention `usage` as a substring, case-insensitive. */
export declare function listPluginModelsByUsage(usage: string): WingPluginModel[];

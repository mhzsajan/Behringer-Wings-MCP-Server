import type { WingPluginContext } from "../wing-plugin.js";
export declare function resolvePhysicalSource(ctx: WingPluginContext, stripPath: string): Promise<{
    group: string;
    index: number;
} | null>;
/**
 * Same as resolvePhysicalSource but for the Alt source slot (in/conn/altgrp + altin) rather than
 * Main — used by the input-patch feature (wing-input-patch.ts) to show/restore both slots. Same
 * field pair shape under different leaf names, decoded the same way (every integer read goes
 * through decodeIntReply).
 */
export declare function resolveAltSource(ctx: WingPluginContext, stripPath: string): Promise<{
    group: string;
    index: number;
} | null>;
/** The only two strip types wired to a physical input (and therefore capable of "auto-name-from-source" linking). */
export type PhysicallyRoutableStripType = "channel" | "aux";
/**
 * Where a rename of this channel/aux should actually be written. With `clink=1` the console mirrors
 * the connected physical input's own name as the strip's effective `$name`, ignoring the strip's own
 * `name` leaf entirely — so writing `name` on a linked strip is silently invisible (for channels;
 * assumed identical for aux, which wing-autogain.ts already treats as sharing the exact same
 * in/conn/in/set node shape as a channel, though aux isn't independently documented — there is no
 * aux.md in docs/wing-protocol at all). In that state the only way to change what's actually shown
 * is to rename the source itself, which is also what every other channel/aux linked to the same
 * input will then display — an inherent consequence of the console's own design, not something to
 * special-case. Falls back to renaming the strip directly if the link state can't be determined
 * (timeout) or it isn't linked (same as today).
 *
 * `clink` corrected 2026-08-28 from a live packet capture of the console app's "link customization
 * to source" toggle (`{path: "/ch/{n}/clink", value: "1"}`) — an earlier pass had wrongly assumed
 * this was `in/set/srcauto` (a real, distinct, undocumented OSC node unrelated to this feature).
 *
 * Shared by `wing_channel_set_name` (channel.ts) and the channel-preset engine (wing-preset-engine.ts)
 * for both channel and aux, rather than duplicating this logic per strip type.
 */
export declare function resolveInputNameTarget(ctx: WingPluginContext, type: PhysicallyRoutableStripType, index: number): Promise<{
    baseNode: string;
    cachePaths: string[];
    viaSource: boolean;
}>;

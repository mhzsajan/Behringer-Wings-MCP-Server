import { type StripType } from "./wing-node-paths.js";
import type { WingPluginContext } from "./wing-plugin.js";
/**
 * EQ/Gate/Dyn processing-block on/off. The generic wing_get/wing_set tools already cover the raw
 * {prefix}/{block}/on path, but a dedicated tool is worth having: it names the three real blocks
 * explicitly for an LLM caller, and rejects "gate" on a strip type that doesn't have one with a
 * clear message instead of writing to (or timing out on) a path that doesn't exist. Aux has EQ and
 * Dyn like a channel, but no Gate slot at all — verified against real hardware (same restriction
 * already enforced by wing-auto-gate.ts/wing-dynamics-models.ts's identical check).
 */
export type ProcessingToggleType = Extract<StripType, "channel" | "aux" | "bus" | "main" | "matrix">;
export declare const PROCESSING_TOGGLE_TYPES: readonly ProcessingToggleType[];
export type ProcessingBlock = "eq" | "gate" | "dyn";
export declare const PROCESSING_BLOCKS: readonly ProcessingBlock[];
export interface ProcessingBlockOptions {
    type: ProcessingToggleType;
    index: number;
    block: ProcessingBlock;
}
export interface ProcessingBlockStatus extends ProcessingBlockOptions {
    on: boolean;
}
export interface SetProcessingBlockOptions extends ProcessingBlockOptions {
    on: boolean;
}
export interface ProcessingBlockAck extends ProcessingBlockOptions {
    on: boolean;
    ack: {
        status: string;
        ok: boolean;
        raw: string;
    };
}
export declare function getProcessingBlockOn(ctx: WingPluginContext, opts: ProcessingBlockOptions): Promise<ProcessingBlockStatus>;
export declare function setProcessingBlockOn(ctx: WingPluginContext, opts: SetProcessingBlockOptions): Promise<ProcessingBlockAck>;

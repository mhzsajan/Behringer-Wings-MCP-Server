import { type CollectPatchOptions } from "../wing-patch.js";
import type { WingPluginContext } from "../wing-plugin.js";
import { type Lang } from "./strings.js";
import { type NamingMode } from "./patch-model.js";
export type PatchSheetRender = "table" | "visual";
export interface PatchSheetOptions extends Pick<CollectPatchOptions, "boxes" | "includeUnused"> {
    render?: PatchSheetRender;
    naming?: NamingMode;
    title?: string;
    /** Words printed on the sheet: French (default) or English. */
    lang?: Lang;
    /** false = leave out the page of the console's own ports (default true). */
    consolePage?: boolean;
}
export interface PatchSheetResult {
    pdf: Buffer;
    pages: number;
    boxes: string[];
}
/** Reads the console and renders the patch sheet PDF (one at a time for the same map and options). */
export declare function generatePatchSheet(ctx: WingPluginContext, opts?: PatchSheetOptions): Promise<PatchSheetResult>;

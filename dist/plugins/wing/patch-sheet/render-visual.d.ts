import { type Lang } from "./strings.js";
import { type NamingMode, type PatchSheetModel } from "./patch-model.js";
/** Renders the sheet in the reference layout: overview, then one page per box with its drawn front. */
export declare function writeVisualPdf(model: PatchSheetModel, naming: NamingMode, opts: {
    date: Date;
    title: string;
    footer: string;
    lang?: Lang;
    consolePage?: boolean;
    onPageCount?: (n: number) => void;
}): Promise<Buffer>;

import { type Lang, type Strings } from "./strings.js";
import { type BoxPage, type NamingMode, type PatchSheetModel } from "./patch-model.js";
/** A page of the sheet as plain tables — what the PDF writer draws and what the tests read. */
export interface TablePage {
    title: string;
    subtitle: string;
    sections: {
        heading: string;
        columns: string[];
        rows: string[][]; /** One colour per row (hex): drawn as a bar and a tinted background. */
        rowColors?: (string | undefined)[]; /** Relative column widths; default by header. */
        weights?: number[];
    }[];
}
/** What a box's subtitle adds about its modes: where its XLR outputs come from, a splitter Ultranet. */
export declare function modeNotes(box: BoxPage, t: Strings): string[];
export declare function buildTablePages(model: PatchSheetModel, naming: NamingMode, title?: string, lang?: Lang, consolePage?: boolean): TablePage[];

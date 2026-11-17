import type { TablePage } from "./render-table.js";
import { type Lang } from "./strings.js";
/**
 * Helvetica is WinAnsi (Windows-1252): keep what that set has, replace the rest. Text is composed
 * first (NFC) so "e" + combining accent becomes "é"; oe ligatures, š ž ÿ, ™ ‰ and the guillemets
 * are in the set too.
 */
export declare function pdfSafe(text: string): string;
/** Renders table pages to an A4-landscape PDF. `date` is fixed by the caller so output is stable. */
export declare function writeTablePdf(pages: TablePage[], opts: {
    date: Date;
    footer: string;
    lang?: Lang;
}): Promise<Buffer>;
/** As writeTablePdf, with the number of physical pages written (a long table flows onto several). */
export declare function renderTablePdf(pages: TablePage[], opts: {
    date: Date;
    footer: string;
    lang?: Lang;
}): Promise<{
    pdf: Buffer;
    pageCount: number;
}>;

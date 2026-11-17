import { type CurvePoint } from "./wing-eq-math.js";
/**
 * Measurement-mic calibration files: a mic's own frequency response as "frequency dB [phase]" rows,
 * subtracted from what the mic measures. Manufacturers ship them in whatever format was at hand —
 * REW/ARTA/Smaart-style `.txt`/`.cal`/`.frd`, CSV, and e.g. Behringer's ECM8000.zip, which holds the
 * same curve as a LibreOffice `.ods` sheet and as an `.rtf` document. Everything is decoded here
 * without dependencies (zip via zlib, RTF/ODS/XLSX by pattern), keeping only rows whose first two
 * values are a plausible frequency and dB deviation. Sensitivity headers are ignored: the auto-EQ
 * normalises the level, only the shape matters.
 */
export interface CalibrationCandidate {
    /** Where the curve was read from (several files when they hold the same curve). */
    files: string[];
    points: CurvePoint[];
    minHz: number;
    maxHz: number;
    maxAbsDb: number;
}
/** Rows of "frequency dB [anything]"; headers, comments and other lines are skipped. */
export declare function parseCalibrationText(text: string): CurvePoint[] | null;
/** Plain text out of an RTF document: `\line`/`\par` become line breaks, everything else is dropped. */
export declare function rtfToText(rtf: string): string;
/** One tab-separated text per sheet of an OpenDocument spreadsheet's content.xml. */
export declare function odsSheetsToText(contentXml: string): {
    sheet: string;
    text: string;
}[];
/** Tab-separated text of one XLSX worksheet (shared strings resolved, cells ordered by column). */
export declare function xlsxSheetToText(sheetXml: string, sharedStringsXml: string | undefined): string;
interface ZipEntry {
    name: string;
    read(): Buffer;
}
/** Minimal zip reader (central directory; stored or deflated entries). */
export declare function readZipEntries(bytes: Buffer): ZipEntry[];
/**
 * Every distinct calibration curve found in an uploaded file (identical curves from several files of
 * the same archive are merged). Throws a WingValueError naming what was tried when none is found.
 */
export declare function parseCalibrationFile(fileName: string, bytes: Buffer): CalibrationCandidate[];
/** Checks hand-entered points the same way file rows are checked, and sorts them. */
export declare function validateCalibrationPoints(points: readonly CurvePoint[], label?: string): CurvePoint[];
/**
 * The mic's deviation at each of the console's 120 RTA band centers, interpolated in log frequency
 * and held flat beyond the file's first/last point. Subtract it from the mic's RTA reading.
 */
export declare function calibrationRtaOffsetsDb(points: readonly CurvePoint[]): number[];
/** A calibration curve as given to the save tool/route: explicit points, or an uploaded file's content. */
export type MicCurveInput = {
    points: CurvePoint[];
    sourceFiles?: string[];
} | {
    fileName: string;
    content: string;
    encoding?: "text" | "base64";
    candidate?: number;
};
/** Turns a curve input into stored form, parsing file content and picking `candidate` when a file holds several curves. */
export declare function resolveMicCurveInput(input: MicCurveInput, label: string): {
    sourceFiles: string[];
    points: CurvePoint[];
};
export {};

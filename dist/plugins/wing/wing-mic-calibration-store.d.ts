import { z } from "zod";
/** Saved measurement mics ("presets par micro"): a name, serial/notes, and a 0° and/or 90° calibration curve. */
export declare const MIC_CALIBRATION_FORMAT_VERSION: 1;
export declare const MIC_ORIENTATIONS: readonly [0, 90];
export type MicOrientation = (typeof MIC_ORIENTATIONS)[number];
declare const CurveSchema: z.ZodObject<{
    sourceFiles: z.ZodArray<z.ZodString>;
    points: z.ZodArray<z.ZodObject<{
        hz: z.ZodNumber;
        db: z.ZodNumber;
    }, z.core.$strip>>;
}, z.core.$strip>;
export declare const MicCalibrationFileSchema: z.ZodObject<{
    formatVersion: z.ZodLiteral<1>;
    name: z.ZodString;
    serial: z.ZodString;
    notes: z.ZodString;
    createdAt: z.ZodString;
    updatedAt: z.ZodString;
    curves: z.ZodObject<{
        deg0: z.ZodNullable<z.ZodObject<{
            sourceFiles: z.ZodArray<z.ZodString>;
            points: z.ZodArray<z.ZodObject<{
                hz: z.ZodNumber;
                db: z.ZodNumber;
            }, z.core.$strip>>;
        }, z.core.$strip>>;
        deg90: z.ZodNullable<z.ZodObject<{
            sourceFiles: z.ZodArray<z.ZodString>;
            points: z.ZodArray<z.ZodObject<{
                hz: z.ZodNumber;
                db: z.ZodNumber;
            }, z.core.$strip>>;
        }, z.core.$strip>>;
    }, z.core.$strip>;
}, z.core.$strip>;
export type MicCalibrationCurve = z.infer<typeof CurveSchema>;
export type MicCalibrationFile = z.infer<typeof MicCalibrationFileSchema>;
export interface MicCalibrationSummary {
    name: string;
    serial: string;
    notes: string;
    createdAt: string;
    updatedAt: string;
    orientations: MicOrientation[];
    /** Covered frequency range of each available curve. */
    ranges: Partial<Record<"deg0" | "deg90", {
        minHz: number;
        maxHz: number;
        pointCount: number;
    }>>;
}
export declare function curveKey(orientation: MicOrientation): "deg0" | "deg90";
export declare function summarizeMicCalibration(file: MicCalibrationFile): MicCalibrationSummary;
export declare class WingMicCalibrationStore {
    private readonly files;
    constructor(opts: {
        dir: string;
    });
    list(): Promise<MicCalibrationSummary[]>;
    get(name: string): Promise<MicCalibrationFile | null>;
    save(input: {
        name: string;
        serial?: string;
        notes?: string;
        curves: {
            deg0: MicCalibrationCurve | null;
            deg90: MicCalibrationCurve | null;
        };
    }, opts?: {
        overwrite?: boolean;
    }): Promise<MicCalibrationFile>;
    delete(name: string): Promise<boolean>;
}
export {};

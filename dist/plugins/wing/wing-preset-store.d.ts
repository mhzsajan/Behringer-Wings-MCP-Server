import { z } from "zod";
export declare const PRESET_FILE_FORMAT_VERSION: 1;
declare const PresetSlotSchema: z.ZodObject<{
    sourceIndex: z.ZodNumber;
    raw: z.ZodRecord<z.ZodString, z.ZodUnion<readonly [z.ZodNumber, z.ZodString]>>;
    corrected: z.ZodObject<{
        tags: z.ZodString;
        inConnGrp: z.ZodNullable<z.ZodString>;
        inConnIn: z.ZodNullable<z.ZodNumber>;
        inSetTrim: z.ZodNullable<z.ZodNumber>;
        inSetSrcauto: z.ZodNullable<z.ZodBoolean>;
        ownName: z.ZodString;
        effectiveName: z.ZodString;
    }, z.core.$strip>;
    preampGain: z.ZodNullable<z.ZodObject<{
        value: z.ZodNumber;
        capturedFromSource: z.ZodObject<{
            group: z.ZodString;
            index: z.ZodNumber;
        }, z.core.$strip>;
    }, z.core.$strip>>;
}, z.core.$strip>;
export declare const PresetFileSchema: z.ZodObject<{
    formatVersion: z.ZodLiteral<1>;
    name: z.ZodString;
    type: z.ZodEnum<{
        aux: "aux";
        bus: "bus";
        channel: "channel";
        dca: "dca";
        main: "main";
        matrix: "matrix";
        mutegroup: "mutegroup";
    }>;
    createdAt: z.ZodString;
    updatedAt: z.ZodString;
    slots: z.ZodArray<z.ZodObject<{
        sourceIndex: z.ZodNumber;
        raw: z.ZodRecord<z.ZodString, z.ZodUnion<readonly [z.ZodNumber, z.ZodString]>>;
        corrected: z.ZodObject<{
            tags: z.ZodString;
            inConnGrp: z.ZodNullable<z.ZodString>;
            inConnIn: z.ZodNullable<z.ZodNumber>;
            inSetTrim: z.ZodNullable<z.ZodNumber>;
            inSetSrcauto: z.ZodNullable<z.ZodBoolean>;
            ownName: z.ZodString;
            effectiveName: z.ZodString;
        }, z.core.$strip>;
        preampGain: z.ZodNullable<z.ZodObject<{
            value: z.ZodNumber;
            capturedFromSource: z.ZodObject<{
                group: z.ZodString;
                index: z.ZodNumber;
            }, z.core.$strip>;
        }, z.core.$strip>>;
    }, z.core.$strip>>;
}, z.core.$strip>;
export type PresetSlot = z.infer<typeof PresetSlotSchema>;
export type PresetFile = z.infer<typeof PresetFileSchema>;
export interface PresetSummary {
    name: string;
    type: PresetFile["type"];
    createdAt: string;
    updatedAt: string;
    slotCount: number;
    sourceIndices: number[];
}
/**
 * Filesystem-safe, human-readable slug for a preset's display name, e.g. "Morgane Micro KSM9" ->
 * "morgane-micro-ksm9" (see `slugifyStoreName`).
 */
export declare function slugifyPresetName(name: string): string;
/**
 * JSON-file-backed preset store: one file per named preset under `dir`, with atomic writes, per-preset
 * write serialization and per-file quarantine of corrupt files — see `JsonDirectoryStore`.
 */
export declare class WingPresetStore {
    private readonly files;
    constructor(opts: {
        dir: string;
    });
    list(): Promise<PresetSummary[]>;
    get(name: string): Promise<PresetFile | null>;
    save(input: {
        name: string;
        type: PresetFile["type"];
        slots: PresetSlot[];
    }, opts?: {
        overwrite?: boolean;
    }): Promise<PresetFile>;
    delete(name: string): Promise<boolean>;
}
export {};

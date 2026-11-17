import { z } from "zod";
import { WingValueError } from "./wing-errors.js";
import { JsonDirectoryStore } from "./wing-json-dir-store.js";
/** Saved measurement mics ("presets par micro"): a name, serial/notes, and a 0° and/or 90° calibration curve. */
export const MIC_CALIBRATION_FORMAT_VERSION = 1;
export const MIC_ORIENTATIONS = [0, 90];
const CurveSchema = z.object({
    sourceFiles: z.array(z.string()),
    points: z.array(z.object({ hz: z.number(), db: z.number() })).min(1),
});
export const MicCalibrationFileSchema = z
    .object({
    formatVersion: z.literal(1),
    name: z.string().min(1),
    serial: z.string(),
    notes: z.string(),
    createdAt: z.string(),
    updatedAt: z.string(),
    curves: z.object({ deg0: CurveSchema.nullable(), deg90: CurveSchema.nullable() }),
})
    .refine((f) => f.curves.deg0 !== null || f.curves.deg90 !== null, { message: "at least one curve is required" });
export function curveKey(orientation) {
    return orientation === 90 ? "deg90" : "deg0";
}
export function summarizeMicCalibration(file) {
    const ranges = {};
    for (const orientation of MIC_ORIENTATIONS) {
        const curve = file.curves[curveKey(orientation)];
        if (curve)
            ranges[curveKey(orientation)] = { minHz: curve.points[0].hz, maxHz: curve.points[curve.points.length - 1].hz, pointCount: curve.points.length };
    }
    return {
        name: file.name,
        serial: file.serial,
        notes: file.notes,
        createdAt: file.createdAt,
        updatedAt: file.updatedAt,
        orientations: MIC_ORIENTATIONS.filter((o) => file.curves[curveKey(o)] !== null),
        ranges,
    };
}
export class WingMicCalibrationStore {
    files;
    constructor(opts) {
        this.files = new JsonDirectoryStore({
            dir: opts.dir,
            schema: MicCalibrationFileSchema,
            logName: "wing-mic-calibration-store",
            what: "Mic",
        });
    }
    async list() {
        return (await this.files.readAll()).map(summarizeMicCalibration).sort((a, b) => a.name.localeCompare(b.name));
    }
    async get(name) {
        return this.files.get(name);
    }
    async save(input, opts = {}) {
        if (!input.name.trim())
            throw new WingValueError("A mic needs a name.");
        if (!input.curves.deg0 && !input.curves.deg90) {
            throw new WingValueError(`Mic "${input.name}" needs at least one calibration curve (0° or 90°).`);
        }
        return this.files.save(input.name, (existing, slug) => {
            if (existing && !opts.overwrite) {
                throw new WingValueError(`A mic named "${existing.name}" already exists (${slug}.json) — pass overwrite: true to replace it.`);
            }
            const now = new Date().toISOString();
            return {
                formatVersion: MIC_CALIBRATION_FORMAT_VERSION,
                name: input.name.trim(),
                serial: input.serial?.trim() ?? "",
                notes: input.notes?.trim() ?? "",
                createdAt: existing?.createdAt ?? now,
                updatedAt: now,
                curves: input.curves,
            };
        });
    }
    async delete(name) {
        return this.files.delete(name);
    }
}
//# sourceMappingURL=wing-mic-calibration-store.js.map
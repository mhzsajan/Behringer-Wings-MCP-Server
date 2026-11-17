import type { WingPluginContext } from "./wing-plugin.js";
import type { ReportedValue } from "./wing-value-codec.js";
/** Matrix-exclusive "Direct Input" sub-mixer: taps a signal (AES or a monitor bus/phones/speaker
 * feed) directly into the matrix, ahead of its normal bus/main sends. */
export declare const MATRIX_DIR_IN_VALUES: readonly ["OFF", "AES", "MON.PH", "MON.SPK", "MON.BUS"];
export type MatrixDirIn = (typeof MATRIX_DIR_IN_VALUES)[number];
export interface MatrixDirectInputStatus {
    index: number;
    on: boolean;
    levelDb: number;
    invert: boolean;
    input: ReportedValue<MatrixDirIn>;
}
/** Reads a matrix's Direct Input status: on/off, level (dB), invert, and source. */
export declare function getMatrixDirectInput(ctx: WingPluginContext, index: number): Promise<MatrixDirectInputStatus>;
export interface SetMatrixDirectInputOptions {
    index: number;
    on?: boolean;
    levelDb?: number;
    invert?: boolean;
    input?: MatrixDirIn;
}
export interface MatrixDirectInputAck {
    index: number;
    ack: {
        status: string;
        ok: boolean;
        raw: string;
    };
}
/** Sets a matrix's Direct Input on/off, level, invert, and/or source — any subset of the four. */
export declare function setMatrixDirectInput(ctx: WingPluginContext, opts: SetMatrixDirectInputOptions): Promise<MatrixDirectInputAck>;

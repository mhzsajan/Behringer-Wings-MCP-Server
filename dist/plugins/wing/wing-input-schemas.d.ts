import { z } from "zod";
/** wing_auto_gain, POST /channels/:index/autogain and /aux/:index/autogain. */
export declare const autoGainOptionsShape: {
    targetDb: z.ZodOptional<z.ZodNumber>;
    mode: z.ZodOptional<z.ZodEnum<{
        both: "both";
        gain: "gain";
        trim: "trim";
    }>>;
};
/** wing_auto_compress and the POST …/auto-compress routes. */
export declare const autoCompressOptionsShape: {
    thresholdDb: z.ZodOptional<z.ZodNumber>;
    targetReductionDb: z.ZodOptional<z.ZodNumber>;
    targetMode: z.ZodOptional<z.ZodEnum<{
        average: "average";
        peak: "peak";
    }>>;
    maxIterations: z.ZodOptional<z.ZodNumber>;
    inputGainDb: z.ZodOptional<z.ZodNumber>;
    ratio: z.ZodOptional<z.ZodUnion<readonly [z.ZodNumber, z.ZodString]>>;
    sampleMs: z.ZodOptional<z.ZodNumber>;
};
/** wing_auto_gate and the POST …/auto-gate routes. */
export declare const autoGateOptionsShape: {
    marginDb: z.ZodOptional<z.ZodNumber>;
    sampleMs: z.ZodOptional<z.ZodNumber>;
};
/** wing_auto_eq_balance and POST /auto-eq-balance. */
export declare const autoEqBalanceShape: {
    micChannel: z.ZodNumber;
    zones: z.ZodArray<z.ZodObject<{
        type: z.ZodEnum<{
            bus: "bus";
            main: "main";
            matrix: "matrix";
        }>;
        index: z.ZodNumber;
        fromHz: z.ZodNumber;
        toHz: z.ZodNumber;
        eq: z.ZodOptional<z.ZodEnum<{
            auto: "auto";
            geq: "geq";
            peq: "peq";
        }>>;
        fxSlot: z.ZodOptional<z.ZodNumber>;
        lowCut: z.ZodOptional<z.ZodObject<{
            hz: z.ZodNumber;
            slope: z.ZodEnum<{
                BS12: "BS12";
                BS24: "BS24";
                BW12: "BW12";
                BW18: "BW18";
                BW24: "BW24";
                BW48: "BW48";
                BW6: "BW6";
                CUT: "CUT";
                LR12: "LR12";
                LR24: "LR24";
                LR48: "LR48";
            }>;
        }, z.core.$strip>>;
        highCut: z.ZodOptional<z.ZodObject<{
            hz: z.ZodNumber;
            slope: z.ZodEnum<{
                BS12: "BS12";
                BS24: "BS24";
                BW12: "BW12";
                BW18: "BW18";
                BW24: "BW24";
                BW48: "BW48";
                BW6: "BW6";
                CUT: "CUT";
                LR12: "LR12";
                LR24: "LR24";
                LR48: "LR48";
            }>;
        }, z.core.$strip>>;
    }, z.core.$strip>>;
    targetCurve: z.ZodOptional<z.ZodArray<z.ZodObject<{
        hz: z.ZodNumber;
        db: z.ZodNumber;
    }, z.core.$strip>>>;
    maxBoostDb: z.ZodOptional<z.ZodNumber>;
    maxCutDb: z.ZodOptional<z.ZodNumber>;
    iterations: z.ZodOptional<z.ZodNumber>;
    sampleMs: z.ZodOptional<z.ZodNumber>;
    apply: z.ZodOptional<z.ZodBoolean>;
    micCalibration: z.ZodOptional<z.ZodObject<{
        name: z.ZodString;
        orientation: z.ZodOptional<z.ZodUnion<readonly [z.ZodLiteral<0>, z.ZodLiteral<90>]>>;
    }, z.core.$strip>>;
    micCalibrationCurve: z.ZodOptional<z.ZodArray<z.ZodObject<{
        hz: z.ZodNumber;
        db: z.ZodNumber;
    }, z.core.$strip>>>;
};
/** wing_fade and POST /fade. */
export declare const fadeShape: {
    path: z.ZodString;
    durationMs: z.ZodNumber;
    direction: z.ZodEnum<{
        in: "in";
        out: "out";
    }>;
    to: z.ZodOptional<z.ZodNumber>;
    deltaDb: z.ZodOptional<z.ZodNumber>;
    easing: z.ZodOptional<z.ZodEnum<{
        "cubic-in": "cubic-in";
        "cubic-in-out": "cubic-in-out";
        "cubic-out": "cubic-out";
        "expo-in": "expo-in";
        "expo-in-out": "expo-in-out";
        "expo-out": "expo-out";
        linear: "linear";
        "quad-in": "quad-in";
        "quad-in-out": "quad-in-out";
        "quad-out": "quad-out";
        "sine-in": "sine-in";
        "sine-in-out": "sine-in-out";
        "sine-out": "sine-out";
    }>>;
};

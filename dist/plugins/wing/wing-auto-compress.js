import { gainReductionFullScaleDb, gainReductionScaleCorrection, isBidirectionalDynModel, resolveCompressionControl, } from "./wing-dynamics-models.js";
import { WingUnavailableError, WingValueError } from "./wing-errors.js";
import { abortableDelay, throwIfAborted } from "./long-running.js";
import { resolveStripPath } from "./wing-node-paths.js";
import { parseWingDescribeParams } from "./wing-value-codec.js";
const AUTO_COMPRESS_DEFAULT_SAMPLE_MS = 3000;
/** Names this operation in cancellation messages and progress updates. */
const AUTO_COMPRESS_LABEL = "Auto-compress";
/** Gives the console a moment to start applying a new threshold before sampling begins. */
export const AUTO_COMPRESS_SETTLE_MS = 200;
/**
 * Overrides AUTO_COMPRESS_SETTLE_MS process-wide — for test suites, which drive a fake console
 * that applies writes instantly and would otherwise spend most of their wall time in this pause.
 */
export const AUTO_COMPRESS_SETTLE_MS_ENV = "WING_AUTO_COMPRESS_SETTLE_MS";
/** The settle pause a run uses: the explicit option, else the env override, else the default. */
export function resolveAutoCompressSettleMs(settleMs) {
    if (settleMs !== undefined) {
        if (!Number.isFinite(settleMs) || settleMs < 0) {
            throw new WingValueError(`settleMs must be a non-negative number (got ${settleMs}).`);
        }
        return settleMs;
    }
    const fromEnv = process.env[AUTO_COMPRESS_SETTLE_MS_ENV];
    if (fromEnv !== undefined && fromEnv.trim() !== "") {
        const n = Number(fromEnv);
        if (Number.isFinite(n) && n >= 0)
            return n;
    }
    return AUTO_COMPRESS_SETTLE_MS;
}
/**
 * Below this, treat the input as "nothing to compress" rather than compute a meaningless near-zero
 * makeup adjustment — mirrors AUTOGAIN_NO_SIGNAL_FLOOR_DB's reasoning (wing-autogain.ts). This is a
 * check on the actual audio level (peak input), not on the slot's own threshold parameter, so the
 * same floor applies regardless of which slot ("gate" or "dyn") is being driven.
 */
const AUTO_COMPRESS_NO_SIGNAL_FLOOR_DB = -60;
export const AUTO_COMPRESS_GAIN_FALLBACK_RANGE = [-20, 20];
export const AUTO_COMPRESS_THRESHOLD_FALLBACK_RANGE = [-80, 0];
/** Stop the target-reduction search once the measured value is this close to the request. */
const AUTO_COMPRESS_TARGET_TOLERANCE_DB = 0.75;
const AUTO_COMPRESS_TARGET_MAX_ITERATIONS = 5;
/**
 * Damping factor applied to each round's error before moving the threshold — the actual
 * error-per-dB-of-threshold-move isn't linear (knee, ratio, and the input's own level distribution
 * all affect it), so a full 1:1 correction would tend to overshoot and oscillate; a fraction
 * converges over a few rounds instead without needing to model the compressor's real transfer curve.
 */
const AUTO_COMPRESS_TARGET_STEP_FACTOR = 0.7;
/**
 * Below this much change in |error| between two rounds, treat the last threshold move as having had
 * no measurable effect (rather than as "still converging slowly") — see the polarity note below.
 */
const AUTO_COMPRESS_TARGET_FLAT_EPS = 0.2;
/**
 * How many consecutive flat rounds to require before giving up as "unresponsive" — live program
 * material is noisy enough (verified against a real console: two back-to-back ~1.5s windows on the
 * same steady pink-noise source differed by more than FLAT_EPS purely from sampling variance, with
 * the search still genuinely trending toward the target) that bailing out on a single flat reading
 * risks mistaking normal noise for "nothing is happening" and stopping just short of convergence.
 */
const AUTO_COMPRESS_TARGET_UNRESPONSIVE_STREAK = 2;
/**
 * Each consecutive non-improving round (see deadZoneStreak above) multiplies the step by this much,
 * so a search stuck in a wide dead zone accelerates instead of crawling through it at a fixed rate —
 * capped at AUTO_COMPRESS_TARGET_STEP_GROWTH_CAP_ROUNDS applications so it can't blow up indefinitely
 * against a very long run of non-improving rounds.
 */
const AUTO_COMPRESS_TARGET_STEP_GROWTH = 2;
const AUTO_COMPRESS_TARGET_STEP_GROWTH_CAP_ROUNDS = 3;
/**
 * A dB of reduction error moves a dB-native control (a threshold, or an 1176-style "in" drive whose
 * describe() unit is "dB") roughly 1:1 before STEP_FACTOR damping. A drive knob with NO dB unit
 * (NSTR "in" 0..10, LA-2A "ingain" 0..100, and the unitless "thr" on F670/2250) has no dB scale at
 * all, so its proportional step is remapped: this many dB of useful travel is taken to span the
 * knob's whole native range, keeping the search from slamming a 0..10 knob for a few dB of error.
 * dB-native controls resolve to a scale of exactly 1, so every existing threshold search is
 * bit-for-bit unchanged.
 */
const AUTO_COMPRESS_CTRL_REFERENCE_SPAN_DB = 40;
const BLOCK_METER_FIELDS = {
    gate: { gainField: "gateGain_dB" },
    dyn: { gainField: "dynGain_dB" },
};
function asNumber(value, fallback) {
    if (value === undefined)
        return fallback;
    const n = Number(value);
    return Number.isFinite(n) ? n : fallback;
}
/**
 * Throws `WingUnavailableError`/`WingValueError` on failure. If a new threshold was requested, it
 * has already been applied to the console by the time any measurement-stage error is thrown (that
 * part of the request is real and permanent even if audio happened to be quiet during the sampling
 * window) — the error message says so, and only the makeup-gain step is left undone.
 */
/**
 * Upper bound on how long a run will take, derived from the same constants the run itself uses
 * rather than restated. The tool layer refuses a request whose estimate exceeds what a client will
 * wait for — see long-running.ts.
 */
export function estimateAutoCompressMs(opts) {
    const sampleMs = opts.sampleMs ?? AUTO_COMPRESS_DEFAULT_SAMPLE_MS;
    const settleMs = resolveAutoCompressSettleMs(opts.settleMs);
    // Without a target there is a single measurement; with one, up to maxIterations measure-then-
    // adjust rounds (each a sampling window plus a settle), and a final verification sample.
    const rounds = opts.targetReductionDb === undefined ? 0 : (opts.maxIterations ?? AUTO_COMPRESS_TARGET_MAX_ITERATIONS);
    return rounds * (sampleMs + settleMs) + sampleMs;
}
export async function runAutoCompress(ctx, opts) {
    const block = opts.block ?? "dyn";
    if (block === "gate" && opts.type !== "channel") {
        throw new WingValueError(`The "gate" slot only exists on channel strips — ${opts.type} strips only have the "dyn" slot. Use ` +
            `block: "dyn" (or omit block), or type: "channel".`);
    }
    const setModes = [];
    if (opts.thresholdDb !== undefined)
        setModes.push("thresholdDb");
    if (opts.targetReductionDb !== undefined)
        setModes.push("targetReductionDb");
    if (opts.inputGainDb !== undefined)
        setModes.push("inputGainDb");
    if (setModes.length > 1) {
        throw new WingValueError("Pass at most one of thresholdDb (set an exact threshold), targetReductionDb (search for the control " +
            "setting that produces a given reduction), or inputGainDb (set an exact input-drive value) — got " +
            `${setModes.join(" + ")}.`);
    }
    if (opts.maxIterations !== undefined && (!Number.isInteger(opts.maxIterations) || opts.maxIterations < 1)) {
        throw new WingValueError(`maxIterations must be a positive integer (got ${opts.maxIterations}).`);
    }
    const blockPath = `${resolveStripPath(opts.type, opts.index)}/${block}`;
    const gainField = BLOCK_METER_FIELDS[block].gainField;
    const sampleMs = opts.sampleMs ?? AUTO_COMPRESS_DEFAULT_SAMPLE_MS;
    const settleMs = resolveAutoCompressSettleMs(opts.settleMs);
    const [description, values] = await Promise.all([ctx.client.describe(blockPath), ctx.client.dump(blockPath)]);
    const describeParams = parseWingDescribeParams(description.lines);
    const gainParam = describeParams.find((p) => p.key === "gain");
    let [gainMin, gainMax] = AUTO_COMPRESS_GAIN_FALLBACK_RANGE;
    if (gainParam?.min !== undefined)
        gainMin = gainParam.min;
    if (gainParam?.max !== undefined)
        gainMax = gainParam.max;
    // Which one control this model uses to change its reduction amount, resolved from its ACTUAL live
    // describe() keys (thr -> cthr -> in -> ingain -> none) — never a hand-maintained model->field
    // table. See resolveCompressionControl in wing-dynamics-models.ts for the per-model reasoning.
    const control = resolveCompressionControl(describeParams.map((p) => p.key));
    const ctrlParam = control ? describeParams.find((p) => p.key === control.key) : undefined;
    let [ctrlMin, ctrlMax] = AUTO_COMPRESS_THRESHOLD_FALLBACK_RANGE;
    if (ctrlParam?.min !== undefined)
        ctrlMin = ctrlParam.min;
    if (ctrlParam?.max !== undefined)
        ctrlMax = ctrlParam.max;
    // Some describe()/appendix lines print the bounds reversed (e.g. D241's `thr` as "[0 .. -60]") —
    // normalise so the clamp math below always has min <= max.
    if (ctrlMin > ctrlMax)
        [ctrlMin, ctrlMax] = [ctrlMax, ctrlMin];
    // A dB of reduction error maps ~1:1 onto a dB-native control; a knob with no dB unit (NSTR/L100/LA
    // drive, or the unitless `thr` on F670/2250) is remapped to its own native span — see the const.
    const ctrlIsDb = ctrlParam?.unit?.toLowerCase() === "db" || (ctrlParam?.unit === undefined && ctrlMin < 0);
    const ctrlUnitScale = ctrlIsDb ? 1 : (ctrlMax - ctrlMin) / AUTO_COMPRESS_CTRL_REFERENCE_SPAN_DB;
    const ctrlUnitSuffix = ctrlIsDb ? "dB" : "";
    const model = values.mdl !== undefined ? String(values.mdl) : undefined;
    const wasOn = asNumber(values.on, 0) === 1;
    const oldThresholdRaw = asNumber(values.thr, 0);
    const oldMakeupGain = asNumber(values.gain, 0);
    const oldControl = control ? asNumber(values[control.key], NaN) : oldThresholdRaw;
    // Every gate/dyn model has its own, often wildly different parameter set (see the "Gate/Compressor
    // plugins" appendix in WING_Remote-Protocols-3.1-03.pdf) — most expose "thr", but ECL33 splits it
    // into "cthr"/"lthr", a Dual Dynamic EQ uses per-band "1-thr"/"2-thr", 76LA/NSTR drive off an "in"
    // knob, L100/LA off "ingain", and one-knob models (ONEC/LMT) off a "gr"/"comp" amount knob. A few
    // (DS902 de-esser, WAVE transient designer, WARM saturation) have no reduction-amount control at
    // all. `resolveCompressionControl` above picks the ONE control this model actually uses, from the
    // live describe() — never a hand-maintained table.
    const anySet = opts.thresholdDb !== undefined || opts.targetReductionDb !== undefined || opts.inputGainDb !== undefined;
    if (anySet && !control) {
        throw new WingValueError(`Model ${model ?? "(unknown)"} on ${opts.type} ${opts.index} ${block} has no threshold or drive/amount ` +
            "control to move — this model uses different controls. Available parameters: " +
            `${describeParams.map((p) => p.key).join(", ")}. Omit thresholdDb/targetReductionDb/inputGainDb to just ` +
            "re-balance makeup gain against this model's current settings instead.");
    }
    if (opts.thresholdDb !== undefined && control?.kind === "input-gain") {
        throw new WingValueError(`Model ${model ?? "(unknown)"} on ${opts.type} ${opts.index} ${block} has no threshold — it is driven by ` +
            `its "${control.key}" control instead. Use inputGainDb to set it directly, or targetReductionDb to ` +
            "search for the value that produces the reduction you want.");
    }
    if (opts.inputGainDb !== undefined && control?.kind === "threshold") {
        throw new WingValueError(`Model ${model ?? "(unknown)"} on ${opts.type} ${opts.index} ${block} has a threshold ("${control.key}") — ` +
            "use thresholdDb (or targetReductionDb), not inputGainDb.");
    }
    if (control?.kind === "input-gain" &&
        (opts.targetReductionDb !== undefined || opts.inputGainDb !== undefined) &&
        (ctrlParam?.min === undefined || ctrlParam?.max === undefined)) {
        throw new WingValueError(`Model ${model ?? "(unknown)"} on ${opts.type} ${opts.index} ${block} exposes "${control.key}" but the ` +
            "console didn't report its range — an input-gain control can't be driven safely without its bounds.");
    }
    // Either kind: a search steps from oldControl (NaN + step = NaN, which would be written to the
    // console), and an input-gain makeup compensates by currentControl - oldControl.
    if (control && anySet && !Number.isFinite(oldControl)) {
        throw new WingUnavailableError(`Couldn't read the current "${control.key}" value for ${opts.type} ${opts.index} ${block} from the console ` +
            "dump — can't move it from an unknown starting point. Nothing was changed.");
    }
    if (opts.ratio !== undefined && !describeParams.some((p) => p.key === "ratio")) {
        throw new WingValueError(`Model ${model ?? "(unknown)"} on ${opts.type} ${opts.index} ${block} has no "ratio" field to set — ` +
            `this model uses different controls. Available parameters: ${describeParams.map((p) => p.key).join(", ")}.`);
    }
    // The meter protocol's gate/dyn gain words only carry the DEFAULT 20dB-full-scale scaling (it has
    // no way to know which model is loaded — see wing-meter-protocol.ts's toGainReductionDb) — correct
    // for the one documented exception (the "GATE" model, whose true full-scale is its own live `range`
    // knob) using the settings just freshly dumped above, before any sampling happens.
    const gainScaleCorrection = gainReductionScaleCorrection(values);
    const bidirectional = isBidirectionalDynModel(model);
    async function sampleReduction(ms) {
        let peakInputDb = -Infinity;
        const gainSamples = [];
        const onSnapshot = (snapshot) => {
            for (const frame of snapshot.frames) {
                if (frame.type === opts.type && frame.index === opts.index) {
                    gainSamples.push(Number(frame[gainField]) * gainScaleCorrection);
                    peakInputDb = Math.max(peakInputDb, Number(frame.inputL_dB), Number(frame.inputR_dB));
                }
            }
        };
        // Captured once: ctx.meterClient is a live getter that can re-resolve to a new instance across
        // this await (a host/config change mid-sample) — attaching on one instance and detaching from
        // a different one would silently leave the listener stuck on the old, discarded client.
        const meterClient = ctx.meterClient;
        meterClient.on("snapshot", onSnapshot);
        try {
            await abortableDelay(ms, opts.signal, AUTO_COMPRESS_LABEL);
        }
        finally {
            // In a finally because the delay now rejects on cancellation: an early return would otherwise
            // leave this listener attached to the meter client for the life of the process.
            meterClient.off("snapshot", onSnapshot);
        }
        if (gainSamples.length === 0) {
            return { mean: NaN, peak: NaN, count: 0, peakInputDb };
        }
        // Verified against real hardware: some cut-only models idle with a slight positive wobble in
        // their own gain-reduction reading (detector ripple, not an actual gain boost) — clamp each raw
        // sample to <=0 before averaging, so idle noise never computes a small makeup-gain nudge in the
        // wrong direction (or dilutes a real reduction average) when nothing is actually being
        // compressed. A Dynamic EQ model is the one exception: it can legitimately boost as well as cut,
        // so a positive sample there is real activity, not idle noise, and must NOT be clamped away — the
        // makeup-gain formula compensates correctly in either direction regardless.
        const reductionSamples = bidirectional ? gainSamples : gainSamples.map((v) => Math.min(v, 0));
        const mean = reductionSamples.reduce((sum, v) => sum + v, 0) / reductionSamples.length;
        const peak = reductionSamples.reduce((p, v) => (Math.abs(v) > Math.abs(p) ? v : p), 0);
        return { mean, peak, count: gainSamples.length, peakInputDb };
    }
    function ensureSample(sample, note, context) {
        if (sample.count === 0) {
            throw new WingUnavailableError(`${note}no live meter data was received for ${opts.type} ${opts.index} — is the meter client ` +
                "connected? Makeup gain was left unchanged.");
        }
        if (sample.peakInputDb <= AUTO_COMPRESS_NO_SIGNAL_FLOOR_DB) {
            throw new WingValueError(`${note || "No "}real signal was detected on ${opts.type} ${opts.index} while ${context} (peak input ` +
                `${sample.peakInputDb.toFixed(1)}dB) — send real program material through it, then run this again to ` +
                "compute and apply makeup gain. Makeup gain was left unchanged.");
        }
    }
    let currentControl = oldControl;
    let target = null;
    let lastSample;
    if (opts.targetReductionDb !== undefined) {
        const targetMode = opts.targetMode ?? "average";
        const maxIterations = opts.maxIterations ?? AUTO_COMPRESS_TARGET_MAX_ITERATIONS;
        let controlTouched = false;
        // Turn the slot on if it wasn't, without touching its reduction control yet — the loop below only
        // moves the control once an actual measurement says it should (and not at all if the current
        // setting already produces the requested reduction).
        if (!wasOn) {
            const onAck = await ctx.client.bulkSet(blockPath, { on: 1 });
            if (!onAck.ok) {
                throw new WingValueError(`Console rejected turning ${block} on (${onAck.status}) — nothing was changed.`);
            }
            await abortableDelay(settleMs, opts.signal, AUTO_COMPRESS_LABEL);
        }
        if (opts.ratio !== undefined) {
            const ratioAck = await ctx.client.bulkSet(blockPath, { ratio: opts.ratio });
            if (!ratioAck.ok) {
                throw new WingValueError(`Console rejected the new ratio (${ratioAck.status}) — nothing else was changed.`);
            }
        }
        let converged = false;
        let stopReason = "max-iterations";
        let iterations = 0;
        let sample = null;
        // Seed the search direction from the resolved control's `initialPolarity` (+1 for a threshold:
        // lower -> more reduction; -1 for an input-drive knob: push harder -> more reduction). That's
        // only the first guess — a gate/expander loaded into this slot inverts the threshold rule, and
        // the model list is too large (and its documentation too "best-effort/unconfirmed") to hand-
        // classify — so this still checks empirically: if a move made the error worse instead of better,
        // flip once and keep going in the corrected direction.
        let polarity = control ? control.initialPolarity : 1;
        let hasFlipped = false;
        let flatStreak = 0;
        // Counts consecutive non-improving rounds regardless of a polarity flip in between (unlike
        // flatStreak, which resets on flip so each direction gets its own fair give-up window) — used
        // only to grow the step size. A model can have a wide "dead zone" (e.g. a gate whose threshold
        // starts far below the key level, so nothing measurable happens until the threshold gets close)
        // that AUTO_COMPRESS_TARGET_STEP_FACTOR's small fixed fraction would take many rounds to cross —
        // more than the unresponsive-streak tolerance allows before giving up. Doubling the step each
        // additional non-improving round lets the search escape a dead zone in a couple of rounds instead
        // of crawling through it at a fixed rate.
        let deadZoneStreak = 0;
        // Consecutive worsened rounds seen before the one-time flip is actually committed. Verified live
        // against real (non-stationary) music: a single worsened reading isn't reliable proof the assumed
        // polarity is backwards, because the program material's OWN loudness can drift between two ~1-2s
        // sampling windows by more than AUTO_COMPRESS_TARGET_FLAT_EPS regardless of which way the
        // threshold just moved — on a genuinely correctly-guessed compressor this masqueraded as a
        // "worsened" round and triggered a spurious flip that then fought the correct direction for the
        // rest of the search. Requiring AUTO_COMPRESS_TARGET_UNRESPONSIVE_STREAK worsened rounds in a row
        // (same tolerance already used for the flat/give-up case) before committing to the flip is enough
        // to tell a genuine polarity mismatch (worsens repeatedly, since every move is backwards) apart
        // from one noisy/content-driven blip (usually followed by an improving round once the real,
        // correctly-signed error reasserts itself).
        let worsenStreak = 0;
        let prevError = null;
        // True when the round that just ended moved the control: `sample` was then measured BEFORE that
        // move and no longer describes what the console is doing.
        let movedSinceSample = false;
        for (; iterations < maxIterations; iterations++) {
            throwIfAborted(opts.signal, AUTO_COMPRESS_LABEL);
            opts.onProgress?.({
                progress: iterations,
                total: maxIterations,
                message: `measuring round ${iterations + 1} of ${maxIterations}`,
            });
            sample = await sampleReduction(sampleMs);
            movedSinceSample = false;
            const note = controlTouched
                ? `${control.kind === "input-gain" ? "Input-gain" : "Threshold"} search moved ${control.key} to ` +
                    `${currentControl}${ctrlUnitSuffix}, but `
                : "";
            ensureSample(sample, note, control.kind === "input-gain" ? "searching for an input-gain setting" : "searching for a threshold");
            const measuredValue = targetMode === "peak" ? sample.peak : sample.mean;
            const error = opts.targetReductionDb - measuredValue;
            if (Math.abs(error) <= AUTO_COMPRESS_TARGET_TOLERANCE_DB) {
                converged = true;
                stopReason = "converged";
                iterations++;
                break;
            }
            if (prevError !== null) {
                const worsened = Math.abs(error) > Math.abs(prevError) + AUTO_COMPRESS_TARGET_FLAT_EPS;
                const improved = Math.abs(error) < Math.abs(prevError) - AUTO_COMPRESS_TARGET_FLAT_EPS;
                if (improved) {
                    flatStreak = 0;
                    deadZoneStreak = 0;
                    worsenStreak = 0;
                }
                else if (worsened) {
                    // A "worsened" reading means the last move DID change something — that's real information,
                    // just possibly an overshoot (e.g. a proportional step crossing a steep, near switch-like
                    // transfer curve typical of a gate near its threshold), or on real (non-stationary) program
                    // material, just the content itself getting momentarily louder/softer between windows,
                    // independent of the threshold move. Unlike a flat round, this doesn't count against the
                    // give-up streak. Before the flip has happened, require two worsened rounds in a row before
                    // committing to it — a single one is exactly as likely to be content-driven noise as a real
                    // polarity mismatch, and this mirrors the same reasoning already used for flat rounds.
                    if (!hasFlipped) {
                        worsenStreak++;
                        if (worsenStreak >= AUTO_COMPRESS_TARGET_UNRESPONSIVE_STREAK) {
                            polarity = polarity === 1 ? -1 : 1;
                            hasFlipped = true;
                            worsenStreak = 0;
                        }
                    }
                    // After the flip, a worsened round is most likely a step-size overshoot, and the next
                    // round's freshly signed error naturally corrects back the other way — reset both give-up
                    // streaks either way so this fresh information gets its own full grace period rather than
                    // inheriting a count built up from earlier, unrelated flat (no-response) rounds.
                    flatStreak = 0;
                    deadZoneStreak = 0;
                }
                else {
                    // Flat: no measurable change either way. Real program material is noisy enough that a
                    // single flat round can just be sampling variance rather than genuine non-response, so
                    // this only gives up after AUTO_COMPRESS_TARGET_UNRESPONSIVE_STREAK consecutive flat
                    // rounds — otherwise it keeps trying the same direction (with a growing step, see
                    // deadZoneStreak above) in case the next round clears.
                    flatStreak++;
                    deadZoneStreak++;
                    if (flatStreak >= AUTO_COMPRESS_TARGET_UNRESPONSIVE_STREAK) {
                        if (!hasFlipped) {
                            // Every round so far, in the assumed compressor direction, produced no measurable
                            // response at all (e.g. already fully open/closed and pushing further that way can
                            // never change anything) — try the opposite polarity once before concluding neither
                            // direction responds, same reasoning as the boundary-probe case below.
                            polarity = polarity === 1 ? -1 : 1;
                            hasFlipped = true;
                            flatStreak = 0;
                        }
                        else {
                            stopReason = "unresponsive";
                            iterations++;
                            break;
                        }
                    }
                }
            }
            prevError = error;
            const stepScale = AUTO_COMPRESS_TARGET_STEP_GROWTH ** Math.min(deadZoneStreak, AUTO_COMPRESS_TARGET_STEP_GROWTH_CAP_ROUNDS);
            const clampedStep = (dir) => Number(Math.min(ctrlMax, Math.max(ctrlMin, currentControl + dir * error * AUTO_COMPRESS_TARGET_STEP_FACTOR * stepScale * ctrlUnitScale)).toFixed(1));
            let nextControl = clampedStep(polarity);
            if (nextControl === currentControl && !controlTouched && !hasFlipped) {
                // The very first move, in the seeded direction, is already blocked by the model's own control
                // range — e.g. the control is already sitting at that boundary. Rather than give up having
                // never taken a single real measurement to learn from, try the opposite polarity once before
                // concluding the range is genuinely exhausted: if the seed was backwards for this slot, this
                // often recovers a search that would otherwise never get the data point it needs to self-correct.
                polarity = polarity === 1 ? -1 : 1;
                hasFlipped = true;
                nextControl = clampedStep(polarity);
            }
            if (nextControl === currentControl) {
                // Already at the edge of this model's own control range (in whichever direction) and still
                // not there — no further iteration can help, so stop instead of burning the rest of the budget.
                stopReason = "range-exhausted";
                iterations++;
                break;
            }
            currentControl = nextControl;
            const setAck = await ctx.client.bulkSet(blockPath, { [control.key]: currentControl });
            if (!setAck.ok) {
                throw new WingValueError(`Console rejected ${control.key} ${currentControl}${ctrlUnitSuffix} while searching (${setAck.status}) — ` +
                    "nothing more was changed.");
            }
            controlTouched = true;
            movedSinceSample = true;
            await abortableDelay(settleMs, opts.signal, AUTO_COMPRESS_LABEL);
        }
        if (movedSinceSample) {
            // The budget ran out right after a move (stopReason "max-iterations"): measure the setting
            // actually left on the console, so makeup gain compensates for it rather than for the one
            // before. estimateAutoCompressMs already counts this final window.
            throwIfAborted(opts.signal, AUTO_COMPRESS_LABEL);
            opts.onProgress?.({ progress: maxIterations, total: maxIterations, message: "measuring the final setting" });
            sample = await sampleReduction(sampleMs);
            ensureSample(sample, `${control.kind === "input-gain" ? "Input-gain" : "Threshold"} search moved ${control.key} to ` +
                `${currentControl}${ctrlUnitSuffix}, but `, "measuring the final setting");
        }
        target = { reductionDb: opts.targetReductionDb, mode: targetMode, converged, iterations, stopReason };
        lastSample = sample;
    }
    else {
        const assignments = {};
        if (opts.thresholdDb !== undefined) {
            // control is guaranteed non-null here (a set was requested and !control already threw) and,
            // for thresholdDb specifically, kind === "threshold" (input-gain models were rejected above).
            // Clamp to the control's own live range, same as inputGainDb below — a threshold isn't always
            // negative dB (E88C/B560 have positive headroom; B160/F670/2250 have a unitless `thr`).
            assignments[control.key] = Number(Math.min(ctrlMax, Math.max(ctrlMin, opts.thresholdDb)).toFixed(1));
            assignments.on = 1;
        }
        else if (opts.inputGainDb !== undefined) {
            assignments[control.key] = Number(Math.min(ctrlMax, Math.max(ctrlMin, opts.inputGainDb)).toFixed(1));
            assignments.on = 1;
        }
        if (opts.ratio !== undefined) {
            assignments.ratio = opts.ratio;
        }
        if (Object.keys(assignments).length > 0) {
            const setAck = await ctx.client.bulkSet(blockPath, assignments);
            if (!setAck.ok) {
                throw new WingValueError(`Console rejected the new ${control?.key ?? "control"}/ratio (${setAck.status}) — nothing was changed.`);
            }
            await abortableDelay(settleMs, opts.signal, AUTO_COMPRESS_LABEL);
        }
        currentControl = control && assignments[control.key] !== undefined ? Number(assignments[control.key]) : oldControl;
        const appliedNote = opts.thresholdDb !== undefined
            ? `${control?.key === "cthr" ? "Compressor threshold" : "Threshold"} was set to ${currentControl}${ctrlUnitSuffix}, but `
            : opts.inputGainDb !== undefined
                ? `Input gain was set to ${currentControl}${ctrlUnitSuffix}, but `
                : "";
        lastSample = await sampleReduction(sampleMs);
        ensureSample(lastSample, appliedNote, "sampling");
    }
    // A dB-native input-drive control we just pushed also makes the signal that much hotter going into
    // the compressor, on top of the measured reduction — subtract both so the block stays ~unity. A
    // unitless drive knob has no dB delta to compensate (and currentControl === oldControl on a no-op
    // rebalance), so that term is 0.
    const controlDeltaDb = control?.kind === "input-gain" && ctrlIsDb ? currentControl - oldControl : 0;
    const rawNewMakeupGain = oldMakeupGain - lastSample.mean - controlDeltaDb;
    let makeupGain;
    let ack;
    if (gainParam) {
        const newMakeupGain = Math.min(gainMax, Math.max(gainMin, rawNewMakeupGain));
        const roundedMakeupGain = Number(newMakeupGain.toFixed(1));
        ack = await ctx.client.bulkSet(blockPath, { gain: roundedMakeupGain });
        makeupGain = { old: oldMakeupGain, new: roundedMakeupGain, clamped: newMakeupGain !== rawNewMakeupGain, applied: true };
    }
    else {
        // LA-2A ("LA") has no makeup-gain field at all — nothing to write, nothing to compensate.
        ack = { status: "OK", ok: true, raw: "OK (model has no makeup-gain field)" };
        makeupGain = { old: oldMakeupGain, new: oldMakeupGain, clamped: false, applied: false };
    }
    const controlOld = Number.isFinite(oldControl) ? oldControl : oldThresholdRaw;
    const controlNew = Number.isFinite(currentControl) ? currentControl : oldThresholdRaw;
    return {
        type: opts.type,
        index: opts.index,
        block,
        model,
        wasOn,
        control: {
            kind: control ? control.kind : "threshold",
            key: control ? control.key : "thr",
            old: controlOld,
            new: controlNew,
            unit: ctrlUnitSuffix,
        },
        threshold: {
            old: control?.kind === "threshold" ? controlOld : oldThresholdRaw,
            new: control?.kind === "threshold" ? controlNew : oldThresholdRaw,
        },
        ratio: opts.ratio !== undefined ? { new: opts.ratio } : null,
        target,
        measured: {
            meanGainReductionDb: lastSample.mean,
            peakGainReductionDb: lastSample.peak,
            sampleCount: lastSample.count,
            sampleMs,
            gainReductionFullScaleDb: gainReductionFullScaleDb(values),
        },
        makeupGain,
        ack,
    };
}
//# sourceMappingURL=wing-auto-compress.js.map
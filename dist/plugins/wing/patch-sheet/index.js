import { WingTimeoutError, WingValueError } from "../wing-errors.js";
import { collectPatch } from "../wing-patch.js";
import { normalizeBoxMap, stableStringify, validateBoxMap } from "./box-map-validation.js";
import { strings } from "./strings.js";
import { buildPatchSheet } from "./patch-model.js";
import { renderTablePdf } from "./pdf-writer.js";
import { writeVisualPdf } from "./render-visual.js";
import { buildTablePages } from "./render-table.js";
/** How long one sheet may take: it is several hundred sequential reads of the console. */
const SHEET_TIMEOUT_MS = 180_000;
/** Sheets being made, by what they depend on: a second click while one runs shares it instead of queueing hundreds of reads again. */
const inFlight = new Map();
/** Reads the console and renders the patch sheet PDF (one at a time for the same map and options). */
export function generatePatchSheet(ctx, opts = {}) {
    const key = stableStringify({ opts, saved: ctx.getConfig().boxMap ?? {} });
    const running = inFlight.get(key);
    if (running)
        return running;
    // The slot is freed when the real work settles (not at the timeout), so a retry cannot pile a second
    // collection onto the console while the first is still reading.
    const real = makePatchSheet(ctx, opts);
    const free = () => void inFlight.delete(key);
    real.then(free, free);
    let timer;
    const work = Promise.race([
        real,
        new Promise((_, reject) => {
            timer = setTimeout(() => {
                reject(new WingTimeoutError("The patch sheet took too long to build: the console did not answer in time."));
                // Until the reads stop, a retry gets this explicit answer instead of the same timeout replayed.
                if (inFlight.get(key) === work) {
                    const busy = Promise.reject(new WingTimeoutError("The previous patch sheet is still reading the console: try again in a moment."));
                    busy.catch(() => undefined);
                    inFlight.set(key, busy);
                }
            }, SHEET_TIMEOUT_MS);
            timer.unref();
        }),
    ]).finally(() => clearTimeout(timer));
    inFlight.set(key, work);
    return work;
}
async function makePatchSheet(ctx, opts) {
    const naming = opts.naming ?? "channel";
    // One spelling per group (AES50-A, StageConnect...) whatever way the map came in.
    const boxMap = normalizeBoxMap({ ...normalizeBoxMap(ctx.getConfig().boxMap ?? {}), ...normalizeBoxMap(opts.boxes ?? {}) });
    {
        const problems = validateBoxMap(boxMap);
        if (problems.length > 0)
            throw new WingValueError(`The box map cannot be drawn (fix it in the Patch tab or with wing_set_box_map): ${problems.join(" ")}`);
    }
    const data = await collectPatch(ctx, {
        boxes: boxMap,
        includeUnused: true,
        // Only the groups a box hangs on: a full output read is several hundred sequential dumps.
        outputGroups: [...new Set([...Object.keys(boxMap), ...Object.values(boxMap).flatMap((l) => l.map((b) => b.feed?.group).filter((g) => !!g))])],
        extraSourceGroups: Object.keys(boxMap),
    });
    const built = buildPatchSheet({ ...data, boxMap });
    // A box marked `pdf: false` stays in the map (and in the links) but has no page on the sheet.
    const all = Object.values(boxMap).flat();
    const hidden = new Set(all.filter((b) => b.pdf === false).map((b) => b.device));
    // What hangs under a box left out of the sheet is left out with it.
    for (let grew = true; grew;) {
        grew = false;
        for (const b of all) {
            const parent = b.via ?? b.hub;
            if (parent && hidden.has(parent) && !hidden.has(b.device)) {
                hidden.add(b.device);
                grew = true;
            }
        }
    }
    const model = hidden.size > 0 ? { ...built, boxes: built.boxes.map((b) => (hidden.has(b.device) ? { ...b, hidden: true } : b)) } : built;
    const date = new Date();
    const t = strings(opts.lang);
    const title = opts.title ?? t.title;
    const footer = `${title} · Behringer WING · ${date.toLocaleDateString(t.locale, { day: "numeric", month: "short", year: "numeric" })}`;
    if (opts.render !== "table") {
        let visualPages = 2 + model.boxes.length;
        const visual = await writeVisualPdf(model, naming, { date, title, footer, lang: opts.lang, consolePage: opts.consolePage, onPageCount: (n) => (visualPages = n) });
        return { pdf: visual, pages: visualPages, boxes: model.boxes.map((b) => b.device) };
    }
    const pages = buildTablePages(model, naming, opts.title, opts.lang, opts.consolePage !== false);
    const { pdf, pageCount } = await renderTablePdf(pages, { date, footer, lang: opts.lang });
    return { pdf, pages: pageCount, boxes: model.boxes.map((b) => b.device) };
}
//# sourceMappingURL=index.js.map
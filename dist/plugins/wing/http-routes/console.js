// Console administration and surface: flash/autosave, selected strip, talkback, GPIO, lighting, scribble strips, OSC mirror.
// Part of the dashboard's REST API — see ./index.ts for how the modules are mounted.
import express from "express";
import { z } from "zod";
import { WingValueError } from "../wing-errors.js";
import { getAutoSaveConfig, saveToFlash, setAutoSaveConfig } from "../wing-console-admin.js";
import { getSelectedStrip, setSelectedStrip } from "../wing-selected-strip.js";
import { configureOscMirror, getOscMirrorStatus } from "../wing-osc-mirror.js";
import { getTalkbackStatus, setTalkbackAssign, setTalkbackDestination, setTalkbackSource, } from "../wing-talkback.js";
import { getAllGpioStatus, getGpioStatus, setGpioMode, setGpioState } from "../wing-gpio.js";
import { getLightingStatus, setLighting } from "../wing-lighting.js";
import { getScribble, setScribble, } from "../wing-scribble.js";
import { RTA_SOURCE_TYPES } from "../wing-rta-source.js";
import { channelIndexOrNull, auxIndexOrNull, parseBodyOr400 } from "./shared.js";
/** Same bounds as the `wing_set_scribble` tool (tools/scribble.ts). */
const SCRIBBLE_BODY_SHAPE = {
    led: z.number().int().min(0).max(1).optional(),
    col: z.number().int().min(1).max(18).optional(),
    icon: z.number().int().min(0).max(999).optional(),
};
/** Same bounds as the `wing_set_osc_mirror` tool (tools/osc-mirror.ts). */
const OSC_MIRROR_BODY_SHAPE = {
    enabled: z.boolean().optional(),
    host: z.string().min(1).optional(),
    port: z.number().int().min(1).max(65535).optional(),
};
export function registerConsoleRoutes(router, ctx) {
    router.post("/console/save-flash", async (_req, res) => {
        try {
            res.json(await saveToFlash(ctx));
        }
        catch (err) {
            res.status(502).json({ error: err instanceof Error ? err.message : String(err) });
        }
    });
    router.get("/console/autosave", async (_req, res) => {
        try {
            res.json(await getAutoSaveConfig(ctx));
        }
        catch (err) {
            res.status(502).json({ error: err instanceof Error ? err.message : String(err) });
        }
    });
    router.post("/console/autosave", express.json(), async (req, res) => {
        const { enabled } = (req.body ?? {});
        if (typeof enabled !== "boolean") {
            res.status(400).json({ error: "`enabled` must be a boolean" });
            return;
        }
        try {
            res.json(await setAutoSaveConfig(ctx, enabled));
        }
        catch (err) {
            res.status(502).json({ error: err instanceof Error ? err.message : String(err) });
        }
    });
    /** Mirrors the `wing_get_selected_strip`/`wing_set_selected_strip` MCP tools — see
     * wing-selected-strip.ts for the 0-based selidx this wraps (the protocol PDF's SET footnote is wrong). */
    router.get("/selected-strip", async (_req, res) => {
        try {
            res.json(await getSelectedStrip(ctx));
        }
        catch (err) {
            res.status(502).json({ error: err instanceof Error ? err.message : String(err) });
        }
    });
    router.post("/selected-strip", express.json(), async (req, res) => {
        const { type, index } = (req.body ?? {});
        if (!RTA_SOURCE_TYPES.includes(type) || typeof index !== "number") {
            res.status(400).json({ error: `expected { type: one of ${RTA_SOURCE_TYPES.join(", ")}, index: number }` });
            return;
        }
        try {
            res.json(await setSelectedStrip(ctx, { type: type, index }));
        }
        catch (err) {
            if (err instanceof WingValueError) {
                res.status(422).json({ error: err.message });
                return;
            }
            res.status(502).json({ error: err instanceof Error ? err.message : String(err) });
        }
    });
    /**
     * Talkback config — business logic lives in wing-talkback.ts, shared with the `wing_*talkback*`
     * MCP tools (see tools/talkback.ts).
     */
    router.get("/talkback", async (_req, res) => {
        try {
            res.json(await getTalkbackStatus(ctx));
        }
        catch (err) {
            res.status(502).json({ error: err instanceof Error ? err.message : String(err) });
        }
    });
    router.post("/talkback/assign", express.json(), async (req, res) => {
        const { assign } = (req.body ?? {});
        if (!assign) {
            res.status(400).json({ error: "body must include `assign`" });
            return;
        }
        try {
            res.json(await setTalkbackAssign(ctx, assign));
        }
        catch (err) {
            if (err instanceof WingValueError) {
                res.status(422).json({ error: err.message });
                return;
            }
            res.status(502).json({ error: err instanceof Error ? err.message : String(err) });
        }
    });
    router.post("/talkback/:source", express.json(), async (req, res) => {
        const { source } = req.params;
        const { on, mode, mondim, busdim, indiv } = (req.body ?? {});
        try {
            res.json(await setTalkbackSource(ctx, { source: source, on, mode, mondim, busdim, indiv }));
        }
        catch (err) {
            if (err instanceof WingValueError) {
                res.status(422).json({ error: err.message });
                return;
            }
            res.status(502).json({ error: err instanceof Error ? err.message : String(err) });
        }
    });
    router.post("/talkback/:source/destination", express.json(), async (req, res) => {
        const { source } = req.params;
        const { type, index, on } = (req.body ?? {});
        if (type === undefined || index === undefined || on === undefined) {
            res.status(400).json({ error: "body must include `type`, `index`, and `on`" });
            return;
        }
        try {
            res.json(await setTalkbackDestination(ctx, { source: source, type, index, on }));
        }
        catch (err) {
            if (err instanceof WingValueError) {
                res.status(422).json({ error: err.message });
                return;
            }
            res.status(502).json({ error: err instanceof Error ? err.message : String(err) });
        }
    });
    /**
     * Hardware GPIO — business logic lives in wing-gpio.ts, shared with the `wing_*gpio*` MCP tools
     * (see tools/gpio.ts).
     */
    router.get("/gpio", async (_req, res) => {
        try {
            res.json(await getAllGpioStatus(ctx));
        }
        catch (err) {
            res.status(502).json({ error: err instanceof Error ? err.message : String(err) });
        }
    });
    router.get("/gpio/:index", async (req, res) => {
        const index = Number(req.params.index);
        try {
            res.json(await getGpioStatus(ctx, index));
        }
        catch (err) {
            if (err instanceof WingValueError) {
                res.status(422).json({ error: err.message });
                return;
            }
            res.status(502).json({ error: err instanceof Error ? err.message : String(err) });
        }
    });
    router.post("/gpio/:index/mode", express.json(), async (req, res) => {
        const index = Number(req.params.index);
        const { mode } = (req.body ?? {});
        if (!mode) {
            res.status(400).json({ error: "body must include `mode`" });
            return;
        }
        try {
            res.json(await setGpioMode(ctx, { index, mode }));
        }
        catch (err) {
            if (err instanceof WingValueError) {
                res.status(422).json({ error: err.message });
                return;
            }
            res.status(502).json({ error: err instanceof Error ? err.message : String(err) });
        }
    });
    router.post("/gpio/:index/state", express.json(), async (req, res) => {
        const index = Number(req.params.index);
        const { on } = (req.body ?? {});
        if (on === undefined) {
            res.status(400).json({ error: "body must include `on`" });
            return;
        }
        try {
            res.json(await setGpioState(ctx, { index, on }));
        }
        catch (err) {
            if (err instanceof WingValueError) {
                res.status(422).json({ error: err.message });
                return;
            }
            res.status(502).json({ error: err instanceof Error ? err.message : String(err) });
        }
    });
    /**
     * Console lighting — business logic lives in wing-lighting.ts, shared with the `wing_*lighting`
     * MCP tools (see tools/lighting.ts).
     */
    router.get("/lighting", async (_req, res) => {
        try {
            res.json(await getLightingStatus(ctx));
        }
        catch (err) {
            res.status(502).json({ error: err instanceof Error ? err.message : String(err) });
        }
    });
    router.post("/lighting", express.json(), async (req, res) => {
        const opts = (req.body ?? {});
        try {
            res.json(await setLighting(ctx, opts));
        }
        catch (err) {
            if (err instanceof WingValueError) {
                res.status(422).json({ error: err.message });
                return;
            }
            res.status(502).json({ error: err instanceof Error ? err.message : String(err) });
        }
    });
    /**
     * Scribble strip identity (led/color/icon) — business logic lives in wing-scribble.ts, shared
     * with the `wing_get_scribble`/`wing_set_scribble` MCP tools (see tools/scribble.ts). `type` is
     * fixed by which route matched rather than accepted as a body field. Mutegroup has no
     * scribble/color/icon field at all, so unlike `/strips/:type/:index/delay` this pattern accepts
     * "dca" as a fourth type alongside bus/main/mtx, but still never "mgrp".
     */
    function scribbleRoute(routePath, resolve) {
        router.get(`${routePath}/scribble`, async (req, res) => {
            const resolved = resolve(req);
            if (resolved === null) {
                res.status(400).json({ error: `invalid path parameters for ${routePath}/scribble` });
                return;
            }
            try {
                res.json(await getScribble(ctx, resolved.type, resolved.index));
            }
            catch (err) {
                if (err instanceof WingValueError) {
                    res.status(422).json({ error: err.message });
                    return;
                }
                res.status(502).json({ error: err instanceof Error ? err.message : String(err) });
            }
        });
        router.post(`${routePath}/scribble`, express.json(), async (req, res) => {
            const resolved = resolve(req);
            if (resolved === null) {
                res.status(400).json({ error: `invalid path parameters for ${routePath}/scribble` });
                return;
            }
            const body = parseBodyOr400(SCRIBBLE_BODY_SHAPE, req, res);
            if (!body)
                return;
            const { led, col, icon } = body;
            try {
                res.json(await setScribble(ctx, { ...resolved, led, col, icon }));
            }
            catch (err) {
                if (err instanceof WingValueError) {
                    res.status(422).json({ error: err.message });
                    return;
                }
                res.status(502).json({ error: err instanceof Error ? err.message : String(err) });
            }
        });
    }
    scribbleRoute("/channels/:index", (req) => {
        const n = channelIndexOrNull(req);
        return n === null ? null : { type: "channel", index: n };
    });
    scribbleRoute("/aux/:index", (req) => {
        const n = auxIndexOrNull(req);
        return n === null ? null : { type: "aux", index: n };
    });
    scribbleRoute("/strips/:type/:index", (req) => {
        const type = req.params.type;
        if (type !== "bus" && type !== "main" && type !== "mtx" && type !== "dca")
            return null;
        const n = Number(req.params.index);
        if (!Number.isInteger(n))
            return null;
        return { type: type === "mtx" ? "matrix" : type, index: n };
    });
    /**
     * Raw OSC/meter mirror — business logic lives in wing-osc-mirror.ts, shared with the
     * `wing_get_osc_mirror_status`/`wing_set_osc_mirror` MCP tools (see tools/osc-mirror.ts).
     */
    router.get("/osc-mirror", (_req, res) => {
        res.json(getOscMirrorStatus(ctx));
    });
    router.post("/osc-mirror", express.json(), async (req, res) => {
        const body = parseBodyOr400(OSC_MIRROR_BODY_SHAPE, req, res);
        if (!body)
            return;
        const { enabled, host, port } = body;
        try {
            res.json(await configureOscMirror(ctx, { enabled, host, port }));
        }
        catch (err) {
            if (err instanceof WingValueError) {
                res.status(422).json({ error: err.message });
                return;
            }
            res.status(502).json({ error: err instanceof Error ? err.message : String(err) });
        }
    });
}
//# sourceMappingURL=console.js.map
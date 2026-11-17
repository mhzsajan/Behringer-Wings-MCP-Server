// Discovery, the cached state snapshot and the RTA.
// Part of the dashboard's REST API — see ./index.ts for how the modules are mounted.
import express from "express";
import { discoverWingConsoles } from "../wing-discovery.js";
import { WingValueError } from "../wing-errors.js";
import { getRtaSource, RTA_SOURCE_TYPES, setRtaSource, } from "../wing-rta-source.js";
export function registerOverviewRoutes(router, ctx) {
    router.get("/discover", async (_req, res) => {
        try {
            const config = ctx.getConfig();
            const results = (await discoverWingConsoles({ port: config.discoveryPort })).filter((r) => !ctx.bridge.isOwnDiscoveryReply(r));
            res.json(results);
        }
        catch (err) {
            res.status(502).json({ error: String(err) });
        }
    });
    router.get("/state", (_req, res) => {
        try {
            res.json(ctx.cache.snapshotChannels());
        }
        catch (err) {
            res.status(502).json({ error: String(err) });
        }
    });
    /** One-shot snapshot mirroring the `wing_get_rta` MCP tool — the live view (Meters tab) instead
     * reads RTA frames off the `wing:rta` WebSocket topic, since RTA is a push-only feed with no
     * request/response primitive to poll on demand. */
    router.get("/rta", (_req, res) => {
        const snapshot = ctx.getLastRta();
        if (!snapshot) {
            res.json({ available: false });
            return;
        }
        res.json({ available: true, bandsDb: snapshot.bandsDb, receivedAt: snapshot.receivedAt, ageMs: Date.now() - snapshot.receivedAt });
    });
    /** Mirrors the `wing_get_rta_source`/`wing_set_rta_source` MCP tools — see wing-rta-source.ts for
     * the (inferred, not officially documented) rtasrc index mapping. */
    router.get("/rta/source", async (_req, res) => {
        try {
            res.json(await getRtaSource(ctx));
        }
        catch (err) {
            res.status(502).json({ error: String(err) });
        }
    });
    router.post("/rta/source", express.json(), async (req, res) => {
        const { type, index, tap } = (req.body ?? {});
        if (!RTA_SOURCE_TYPES.includes(type) || typeof index !== "number") {
            res.status(400).json({ error: `expected { type: one of ${RTA_SOURCE_TYPES.join(", ")}, index: number, tap?: string }` });
            return;
        }
        try {
            res.json(await setRtaSource(ctx, { type: type, index }, tap));
        }
        catch (err) {
            if (err instanceof WingValueError) {
                res.status(422).json({ error: err.message });
                return;
            }
            res.status(502).json({ error: String(err) });
        }
    });
}
//# sourceMappingURL=overview.js.map
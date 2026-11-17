// Generic and memory-backed writes: group membership, value memory, fades, set and bulk-set.
// Part of the dashboard's REST API — see ./index.ts for how the modules are mounted.
import express from "express";
import { AUX_COUNT, BUS_COUNT, CHANNEL_COUNT, MAIN_COUNT, MATRIX_COUNT, auxPath, busPath, channelPath, mainPath, matrixPath, } from "../wing-node-paths.js";
import { splitLeafPath } from "../tools/generic.js";
import { WingValueError } from "../wing-errors.js";
import { adjustValueByDelta, restoreValue, storeValue, undoLastAdjust } from "../wing-value-memory.js";
import { cancelFade, startFade } from "../wing-fade.js";
import { getGroupMembership, getTags, parseGroupTags, setGroupMembership } from "../wing-group-tags.js";
import { boundedReads } from "../wing-read-budget.js";
import { fadeShape } from "../wing-input-schemas.js";
import { assertBulkSetKey, validateNodeValue } from "../wing-value-codec.js";
import { writeAssignments } from "../wing-write.js";
import { isAudibleWrite } from "../wing-write-journal.js";
import { auxIndexOrNull, channelIndexOrNull, confirmFromRequest, parseBodyOr400, refuseShowModeWrite, showModeAllows, } from "./shared.js";
/** Best-effort previous value, used only to decide whether a write is audible (the write itself
 * re-reads it for the journal). The console answering `get` with a non-leaf is treated as unknown,
 * which is the audible direction. */
async function previousLeaf(ctx, path) {
    try {
        const result = await ctx.client.get(path);
        return result.kind === "leaf" ? result.value : null;
    }
    catch {
        return null;
    }
}
export function registerWritesRoutes(router, ctx) {
    /**
     * DCA/mute group membership — verified against real hardware to NOT be a separate node
     * (`/ch/N`, `/dca/N`, and `/mgrp/N` were all fully describe()'d and none expose a membership
     * field). It's encoded instead as reserved `#D<n>`/`#M<n>` tokens inside the node's own `tags`
     * string, confirmed both from the official protocol reference (`#D1..#D16` for DCA) and live
     * against this console (a channel already tagged `#D7,#D9` in production; tagging a test channel
     * `#M1` and muting `/mgrp/1` flipped its `$mute` to 2, the same value a `#D`-tagged channel gets
     * when its DCA is muted) — see wing-group-tags.ts. Registered for every node type verified to
     * have a `tags` field: channel, aux, bus, main, matrix.
     *
     * Two hardware/protocol quirks shaped how this reads and writes, both found live while testing:
     *  - Reads use `get()` on the `tags` leaf directly, never `dump()` on the whole parent node:
     *    `dump()`'s flat-assignment parser mis-keys some entries (a stray leading "." — e.g. "tags"
     *    comes back as ".tags") on nodes with enough nested sub-sections, which a full `/ch/N`
     *    (in/set, in/conn, flt, peq, gate, eq, dyn, send/1..16, send/MX1..8, main/1..4, ...) very
     *    much is. A single leaf `get()` has no such ambiguity.
     *  - Writes use `set()` on the `tags` leaf directly, never `bulkSet()`: bulkSet's compact
     *    "key=val,key2=val2" format uses comma as the assignment separator, which is ambiguous with
     *    a multi-tag value like "#D3,#D9" — confirmed live, the console reported "NODE NOT FOUND"
     *    (parsing "#D9" as a second, invalid assignment) when a two-tag value was bulk-set this way.
     *    `set()` sends the whole string as a single OSC argument with no such delimiter collision,
     *    at the cost of no ack — so the write is verified here by reading the value back.
     */
    function registerGroupsRoutes(routePath, resolvePath) {
        router.get(routePath, async (req, res) => {
            const path = resolvePath(req);
            if (path === null) {
                res.status(400).json({ error: `invalid path parameters for ${routePath}` });
                return;
            }
            try {
                const parsed = await getGroupMembership(ctx, path);
                res.json({ dca: parsed.dca, mutegroups: parsed.mutegroups });
            }
            catch (err) {
                res.status(502).json({ error: String(err) });
            }
        });
        router.post(`${routePath}/toggle`, express.json(), async (req, res) => {
            const path = resolvePath(req);
            if (path === null) {
                res.status(400).json({ error: `invalid path parameters for ${routePath}` });
                return;
            }
            const { kind, index, on } = (req.body ?? {});
            if (kind !== "dca" && kind !== "mutegroup") {
                res.status(400).json({ error: "kind must be 'dca' or 'mutegroup'" });
                return;
            }
            // This route only toggles #Dn/#Mn tokens — the audible part of a strip's tags.
            if (!showModeAllows(ctx, true, confirmFromRequest(req))) {
                refuseShowModeWrite(res);
                return;
            }
            try {
                const parsed = await setGroupMembership(ctx, path, kind, Number(index), Boolean(on));
                res.json({ dca: parsed.dca, mutegroups: parsed.mutegroups, ack: { status: "OK", ok: true, raw: "OK" } });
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
    /**
     * Every DCA's and mute group's members at once, for the dashboard's group lists: the `tags` leaf of
     * each channel, aux, bus, main and matrix (76 reads, bounded like /mixer-state's), inverted into
     * `{ dca: { "3": [{ type: "channel", index: 1 }, …] }, mutegroups: { … } }`. A strip whose tags
     * could not be read is left out rather than failing the whole answer.
     */
    router.get("/group-members", async (_req, res) => {
        const GROUP_MEMBERS_BUDGET_MS = 8000;
        const reads = boundedReads(GROUP_MEMBERS_BUDGET_MS);
        const strips = [
            { type: "channel", count: CHANNEL_COUNT, path: channelPath },
            { type: "aux", count: AUX_COUNT, path: auxPath },
            { type: "bus", count: BUS_COUNT, path: busPath },
            { type: "main", count: MAIN_COUNT, path: mainPath },
            { type: "mtx", count: MATRIX_COUNT, path: matrixPath },
        ];
        const loadAll = Promise.all(strips.flatMap(({ type, count, path }) => Array.from({ length: count }, (_, i) => i + 1).map(async (index) => {
            try {
                return { type, index, groups: parseGroupTags(await reads.run(() => getTags(ctx, path(index)))) };
            }
            catch {
                return null;
            }
        })));
        const result = await reads.within(loadAll);
        if (result === "timeout") {
            res.status(504).json({ error: "Timed out reading group membership from the console." });
            return;
        }
        const dca = {};
        const mutegroups = {};
        for (const entry of result) {
            if (!entry)
                continue;
            for (const n of entry.groups.dca)
                (dca[n] ??= []).push({ type: entry.type, index: entry.index });
            for (const n of entry.groups.mutegroups)
                (mutegroups[n] ??= []).push({ type: entry.type, index: entry.index });
        }
        res.json({ dca, mutegroups });
    });
    registerGroupsRoutes("/channels/:index/groups", (req) => {
        const n = channelIndexOrNull(req);
        return n === null ? null : channelPath(n);
    });
    registerGroupsRoutes("/aux/:index/groups", (req) => {
        const n = auxIndexOrNull(req);
        return n === null ? null : auxPath(n);
    });
    registerGroupsRoutes("/bus/:index/groups", (req) => {
        const n = Number(req.params.index);
        return Number.isInteger(n) && n >= 1 && n <= BUS_COUNT ? busPath(n) : null;
    });
    registerGroupsRoutes("/main/:index/groups", (req) => {
        const n = Number(req.params.index);
        return Number.isInteger(n) && n >= 1 && n <= MAIN_COUNT ? mainPath(n) : null;
    });
    registerGroupsRoutes("/mtx/:index/groups", (req) => {
        const n = Number(req.params.index);
        return Number.isInteger(n) && n >= 1 && n <= MATRIX_COUNT ? matrixPath(n) : null;
    });
    /**
     * Generic path-based value memory — business logic lives in wing-value-memory.ts, shared with the
     * `wing_store_value`/`wing_restore_value`/`wing_adjust_value_by_delta`/`wing_undo_last_adjust` MCP
     * tools (see tools/value-memory.ts). No new OSC capability — a pure client-side layer over
     * already-readable/writable leaves, same "arbitrary path" shape as `wing_get`/`wing_set`.
     */
    router.post("/value-memory/store", express.json(), async (req, res) => {
        const { path } = (req.body ?? {});
        if (typeof path !== "string") {
            res.status(400).json({ error: "`path` must be a string" });
            return;
        }
        try {
            res.json(await storeValue(ctx, path));
        }
        catch (err) {
            if (err instanceof WingValueError) {
                res.status(422).json({ error: err.message });
                return;
            }
            res.status(502).json({ error: err instanceof Error ? err.message : String(err) });
        }
    });
    router.post("/value-memory/restore", express.json(), async (req, res) => {
        const { path } = (req.body ?? {});
        if (typeof path !== "string") {
            res.status(400).json({ error: "`path` must be a string" });
            return;
        }
        if (!showModeAllows(ctx, true, confirmFromRequest(req))) {
            refuseShowModeWrite(res);
            return;
        }
        try {
            res.json(await ctx.journal.runBatch("http:value-memory-restore", () => restoreValue(ctx, path)));
        }
        catch (err) {
            if (err instanceof WingValueError) {
                res.status(422).json({ error: err.message });
                return;
            }
            res.status(502).json({ error: err instanceof Error ? err.message : String(err) });
        }
    });
    router.post("/value-memory/adjust", express.json(), async (req, res) => {
        const { path, delta } = (req.body ?? {});
        if (typeof path !== "string" || typeof delta !== "number") {
            res.status(400).json({ error: "body must include `path` (string) and `delta` (number)" });
            return;
        }
        if (!showModeAllows(ctx, true, confirmFromRequest(req))) {
            refuseShowModeWrite(res);
            return;
        }
        try {
            res.json(await ctx.journal.runBatch("http:value-memory-adjust", () => adjustValueByDelta(ctx, path, delta)));
        }
        catch (err) {
            if (err instanceof WingValueError) {
                res.status(422).json({ error: err.message });
                return;
            }
            res.status(502).json({ error: err instanceof Error ? err.message : String(err) });
        }
    });
    router.post("/value-memory/undo", express.json(), async (req, res) => {
        const { path } = (req.body ?? {});
        if (typeof path !== "string") {
            res.status(400).json({ error: "`path` must be a string" });
            return;
        }
        if (!showModeAllows(ctx, true, confirmFromRequest(req))) {
            refuseShowModeWrite(res);
            return;
        }
        try {
            res.json(await ctx.journal.runBatch("http:value-memory-undo", () => undoLastAdjust(ctx, path)));
        }
        catch (err) {
            if (err instanceof WingValueError) {
                res.status(422).json({ error: err.message });
                return;
            }
            res.status(502).json({ error: err instanceof Error ? err.message : String(err) });
        }
    });
    /** Thin HTTP wrapper around the shared fade engine (also used by the `wing_fade` MCP tool, whose
     * schema parses the body here too) — see wing-fade.ts for the actual ramp logic. */
    router.post("/fade", express.json(), async (req, res) => {
        const body = parseBodyOr400(fadeShape, req, res);
        if (body === null)
            return;
        if (!showModeAllows(ctx, true, confirmFromRequest(req))) {
            refuseShowModeWrite(res);
            return;
        }
        try {
            const result = await startFade(ctx, body);
            res.json({ status: "started", ...result });
        }
        catch (err) {
            if (err instanceof WingValueError) {
                res.status(422).json({ error: err.message });
                return;
            }
            res.status(502).json({ error: `Failed to start fade on ${body.path}: ${String(err)}` });
        }
    });
    /** Stops an in-progress fade on `path`, leaving the fader wherever it currently is rather than
     * snapping to either end. No-op (still 200) if nothing is fading on that path. */
    router.post("/fade/cancel", express.json(), (req, res) => {
        const { path } = (req.body ?? {});
        if (typeof path !== "string") {
            res.status(400).json({ error: "expected { path: string }" });
            return;
        }
        cancelFade(path);
        res.json({ status: "cancelled", path });
    });
    /**
     * Generic single-leaf set (mirrors the `wing_set` MCP tool) — the write
     * primitive behind every fader/mute/pan control in the Mixer tab. `splitLeafPath`
     * is imported (not duplicated) from the tools layer since it's a tiny pure
     * string helper, not business logic — unlike the scene-list parser above,
     * keeping two copies of this in sync would be pure downside with no
     * decoupling benefit.
     */
    router.post("/set", express.json(), async (req, res) => {
        const { path, value } = (req.body ?? {});
        if (typeof path !== "string" || !path.startsWith("/")) {
            res.status(400).json({ error: "path must be a string starting with /" });
            return;
        }
        if (typeof value !== "number" && typeof value !== "string") {
            res.status(400).json({ error: "value must be a number or a string" });
            return;
        }
        try {
            const validatedValue = validateNodeValue(path, value);
            const { baseNode, key } = splitLeafPath(path);
            // Audibility is decided per leaf, exactly as for `wing_set`: a name/colour/icon write stays
            // legal in show mode, a fader/mute/send write does not. `previousLeaf` supplies the value
            // needed to narrow a `tags` write to its #D/#M tokens.
            const previous = await previousLeaf(ctx, path);
            if (!showModeAllows(ctx, isAudibleWrite(path, previous, validatedValue), confirmFromRequest(req))) {
                refuseShowModeWrite(res);
                return;
            }
            // Full parity with the MCP path: validate, write in one ACK'd bulk-set, read every key back
            // and compare, and journal it. runBatch opens the journal scope so this dashboard write is
            // visible to wing_history / wing_undo instead of only bumping the unsaved-changes count.
            const result = await ctx.journal.runBatch("http:set", () => writeAssignments(ctx, baseNode, { [key]: validatedValue }, { confirm: true }));
            res.json({
                ok: result.ok,
                status: result.status,
                ...(result.raw !== undefined ? { raw: result.raw } : {}),
                ...(result.batchId ? { batchId: result.batchId } : {}),
            });
        }
        catch (err) {
            if (err instanceof WingValueError) {
                res.status(422).json({ error: err.message });
                return;
            }
            res.status(502).json({ error: String(err) });
        }
    });
    /** Generic multi-key set on one node (mirrors `wing_bulk_set`) — used by the Routing sub-tab (on/lvl/pan in one ACK'd call). */
    router.post("/bulk-set", express.json(), async (req, res) => {
        const { baseNode, assignments } = (req.body ?? {});
        if (typeof baseNode !== "string" || !baseNode.startsWith("/")) {
            res.status(400).json({ error: "baseNode must be a string starting with /" });
            return;
        }
        if (typeof assignments !== "object" || assignments === null || Array.isArray(assignments)) {
            res.status(400).json({ error: "assignments must be an object of key -> number|string" });
            return;
        }
        const badKey = Object.entries(assignments).find(([, v]) => typeof v !== "number" && typeof v !== "string");
        if (badKey) {
            res.status(400).json({ error: `assignments.${badKey[0]} must be a number or a string` });
            return;
        }
        try {
            const validatedAssignments = Object.fromEntries(Object.entries(assignments).map(([key, value]) => {
                // Before the key is spliced into a node path for validation — a key such as "../x" or
                // "a=1,b" is not a node name, whatever value comes with it.
                assertBulkSetKey(key);
                return [key, validateNodeValue(`${baseNode}/${key.replace(/\./g, "/")}`, value)];
            }));
            // A bulk-set is audible if any one of its keys is. Read each leaf once to decide (the write
            // itself re-reads them for the journal), so a cosmetic-only bulk-set passes show mode.
            let audible = false;
            for (const [key, value] of Object.entries(validatedAssignments)) {
                const leafPath = `${baseNode}/${key.replace(/\./g, "/")}`;
                if (isAudibleWrite(leafPath, await previousLeaf(ctx, leafPath), value)) {
                    audible = true;
                    break;
                }
            }
            if (!showModeAllows(ctx, audible, confirmFromRequest(req))) {
                refuseShowModeWrite(res);
                return;
            }
            const result = await ctx.journal.runBatch("http:bulk-set", () => writeAssignments(ctx, baseNode, validatedAssignments, { confirm: true }));
            res.json({
                ok: result.ok,
                status: result.status,
                ...(result.raw !== undefined ? { raw: result.raw } : {}),
                ...(result.batchId ? { batchId: result.batchId } : {}),
            });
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
//# sourceMappingURL=writes.js.map
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import nodePath from "node:path";
import { z } from "zod";
import { getEnvString } from "../../../core/env.js";
import { BUS_COUNT, CHANNEL_COUNT, DCA_COUNT, MAIN_COUNT } from "../wing-node-paths.js";
import { WingValueError } from "../wing-errors.js";
import { JsonDirectoryStore } from "../wing-json-dir-store.js";
import type { WingPluginContext } from "../wing-plugin.js";
import { getCurrentScene } from "../wing-scenes.js";
import { describeWriteResult, valuesMatch, writeAssignments, type WingWriteResult } from "../wing-write.js";
import { textResult, wrapWingTool } from "./generic.js";

/**
 * Live-show safety helpers: an emergency mute-all with a reversible snapshot, a read-only diff of a
 * saved show state against the console right now, and a one-call engineer handoff report.
 *
 * HONEST SCOPE: `wing_panic` mutes OUTPUTS/strips ON THE CONSOLE ONLY. It does not stop Ableton
 * playback, AbleSet, or any other playback source — that stays the operator's job. On a real show,
 * get the operator's sign-off before calling the audible tools (or pass confirm: true once you have).
 *
 * These tools are deliberately independent of show-state.ts's private store: they re-create the exact
 * same on-disk format, so `_panic_last` (and any other snapshot) is readable by wing_show_state_list /
 * wing_show_state_restore / wing_show_state_diff and vice versa. Nothing here is a console scene —
 * the WING has no OSC command to save one.
 */

const FORMAT_VERSION = 1 as const;
/** This show's five named DCAs (DRUMS / INSTRUMENTS / BCK TRACKS / CLICK TRACKS / REC TRACKS). */
const PANIC_DCA_COUNT = Math.min(5, DCA_COUNT);
export const PANIC_SNAPSHOT_NAME = "_panic_last";
const REPORT_HISTORY_BATCHES = 10;
const DIFF_CONCURRENCY = 8;

const SnapshotNodeSchema = z.object({
  path: z.string(),
  value: z.union([z.number(), z.string()]).nullable(),
  error: z.string().optional(),
  restorable: z.boolean(),
});
const ShowStateFileSchema = z.object({
  formatVersion: z.literal(FORMAT_VERSION),
  name: z.string().min(1),
  createdAt: z.string(),
  updatedAt: z.string(),
  nodes: z.array(SnapshotNodeSchema).min(1),
});
type SnapshotNode = z.infer<typeof SnapshotNodeSchema>;
type ShowStateFile = z.infer<typeof ShowStateFileSchema>;

/**
 * The `wing_panic` dry-run plan deliberately names BOTH values. The old `plan` reused SnapshotNode,
 * whose `value` is the CURRENT mute state captured for the restore snapshot — easy to misread as the
 * mute target while the tool text says "(mute=1)". Nothing was functionally wrong, but the field
 * name was ambiguous. `value` is kept as a backwards-compatible alias of `currentValue`; the value
 * panic actually writes is `targetValue: 1` (muted) for every node.
 */
interface PanicPlanNode {
  path: string;
  /** Captured from the console right now — what wing_panic_restore would put back. */
  currentValue: number | string | null;
  /** Backwards-compatible alias of currentValue (the old `plan[].value` field). */
  value: number | string | null;
  /** What wing_panic writes for this node: always 1 (mute on). */
  targetValue: 1;
  error?: string;
}

interface MacroFileForNames {
  name: string;
}

let stateStore: JsonDirectoryStore<ShowStateFile> | undefined;
let macroStore: JsonDirectoryStore<MacroFileForNames> | undefined;

function getStateStore(): JsonDirectoryStore<ShowStateFile> {
  // Same directory and schema as show-state.ts, so the files are interchangeable.
  stateStore ??= new JsonDirectoryStore<ShowStateFile>({
    dir:
      getEnvString("WING_SHOW_STATES_DIR", "") ||
      nodePath.join(nodePath.dirname(getEnvString("MCP_CONFIG_PATH", "./data/config.json")), "show-states"),
    schema: ShowStateFileSchema,
    logName: "wing-show-state-store",
    what: "Show state",
  });
  return stateStore;
}

function getMacroStore(): JsonDirectoryStore<MacroFileForNames> {
  macroStore ??= new JsonDirectoryStore<MacroFileForNames>({
    dir:
      getEnvString("WING_OSC_MACROS_DIR", "") ||
      nodePath.join(nodePath.dirname(getEnvString("MCP_CONFIG_PATH", "./data/config.json")), "osc-macros"),
    // Only the name is needed for a handoff report; the rest of the macro file is ignored.
    schema: z.object({ name: z.string().min(1), formatVersion: z.literal(1) }).passthrough() as unknown as z.ZodType<MacroFileForNames, unknown>,
    logName: "wing-osc-macro-store",
    what: "OSC macro",
  });
  return macroStore;
}

function sanitizeName(name: string): string {
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(name)) {
    throw new WingValueError(
      `Snapshot name "${name}" is invalid — use 1–64 letters, digits, dashes or underscores (no paths or spaces).`,
    );
  }
  return name;
}

/** "/ch/1/mute" -> "ch.1.mute" — the dotted key form the console's compact bulk-set expects. */
function pathToBulkKey(path: string): string {
  return path.replace(/^\//, "").replace(/\//g, ".");
}

/** Runs `fn` over `items` with at most `limit` in flight — bounded, but still much faster than serial on a real console. */
async function mapWithConcurrency<T, R>(items: readonly T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, Math.max(items.length, 1)) }, async () => {
    for (;;) {
      const index = next++;
      if (index >= items.length) break;
      results[index] = await fn(items[index] as T);
    }
  });
  await Promise.all(workers);
  return results;
}

async function readNodeValue(ctx: WingPluginContext, path: string): Promise<{ value: number | string | null; error?: string }> {
  try {
    const result = await ctx.client.get(path);
    if (result.kind === "leaf") return { value: result.value };
    return { value: null, error: "path is a branch, not a leaf" };
  } catch (err) {
    return { value: null, error: err instanceof Error ? err.message : String(err) };
  }
}

function toSnapshotNode(path: string, read: { value: number | string | null; error?: string }): SnapshotNode {
  return {
    path,
    value: read.value,
    ...(read.error ? { error: read.error } : {}),
    restorable: true, // panic captures only mute leaves, all of which are safe to write back.
  };
}

function mutePathsForScope(scope: "bands" | "dcas" | "all"): string[] {
  const paths: string[] = [];
  if (scope === "bands" || scope === "all") {
    for (let i = 1; i <= CHANNEL_COUNT; i++) paths.push(`/ch/${i}/mute`);
    for (let i = 1; i <= BUS_COUNT; i++) paths.push(`/bus/${i}/mute`);
    for (let i = 1; i <= MAIN_COUNT; i++) paths.push(`/main/${i}/mute`);
  }
  if (scope === "dcas" || scope === "all") {
    for (let i = 1; i <= PANIC_DCA_COUNT; i++) paths.push(`/dca/${i}/mute`);
  }
  return paths;
}

function summarizeWrite(result: WingWriteResult): string {
  const lines = describeWriteResult(result).split("\n");
  if (lines.length <= 14) return lines.join("\n");
  return [...lines.slice(0, 14), `  … ${lines.length - 14} more line(s)`].join("\n");
}

function countWrite(result: WingWriteResult): { ok: number; mismatch: number; total: number } {
  const verified = result.results.filter((r) => r.match !== undefined);
  return {
    ok: verified.filter((r) => r.match === true).length,
    mismatch: verified.filter((r) => r.match === false).length,
    total: result.results.length,
  };
}

export function registerShowSafetyTools(server: McpServer, ctx: WingPluginContext): void {
  server.registerTool(
    "wing_panic",
    {
      annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: true,
        openWorldHint: true,
      },
      title: "Wing: Panic — mute all outputs (reversible)",
      description:
        "EMERGENCY mute-all on the console. Captures the current mute state of every in-scope strip " +
        `into the server-side snapshot "${PANIC_SNAPSHOT_NAME}" first (so wing_panic_restore can put it ` +
        "back), then mutes everything in ONE verified bulk set — channels, buses and mains for scope " +
        '"bands" (default; up to 40+16+4 strips), the five named DCAs for scope "dcas", or both for ' +
        '"all". Per-index paths only; never a namespace dump. Read-back is checked, MISMATCH is ' +
        "reported, and the write is journaled for wing_undo. `dryRun: true` shows the plan and captures " +
        "nothing. Respects show mode: pass `confirm: true` after operator sign-off. " +
        "HONEST LIMIT: this mutes OUTPUTS on the console only — it does NOT stop Ableton playback or " +
        "AbleSet. Silencing the playback source is the operator's job. On a real show, get sign-off first.",
      inputSchema: {
        dryRun: z.boolean().optional().describe("Preview the plan without writing or saving a snapshot."),
        confirm: z.boolean().optional().describe("Required for this audible write when show mode is on."),
        scope: z
          .enum(["bands", "dcas", "all"])
          .optional()
          .describe('"bands" (default): channels+buses+mains; "dcas": the 5 show DCAs; "all": both.'),
      },
    },
    ({ dryRun, confirm, scope }) =>
      wrapWingTool(async () => {
        const chosen = scope ?? "bands";
        const paths = mutePathsForScope(chosen);
        const assignments = Object.fromEntries(paths.map((path) => [pathToBulkKey(path), 1]));
        const captures = await mapWithConcurrency(paths, DIFF_CONCURRENCY, (path) => readNodeValue(ctx, path));
        const nodes = paths.map((path, i) => toSnapshotNode(path, captures[i] as { value: number | string | null; error?: string }));

        if (dryRun) {
          const plan: PanicPlanNode[] = nodes.map((n) => ({
            path: n.path,
            currentValue: n.value,
            value: n.value, // backwards-compatible alias of currentValue
            targetValue: 1,
            ...(n.error ? { error: n.error } : {}),
          }));
          const dryRunText = [
            "DRY RUN — no console write and no snapshot saved.",
            `Scope "${chosen}": would mute ${paths.length} node(s) on the console (mute=1).`,
            `Would capture these mute states into "${PANIC_SNAPSHOT_NAME}" first.`,
            "Plan: the value on the left is the captured CURRENT mute state (restored by wing_panic_restore); '-> 1' is the mute write.",
            ...plan.slice(0, 12).map((n) => `  ${n.path} = ${n.error ? `UNREADABLE (${n.error})` : JSON.stringify(n.currentValue)} -> ${n.targetValue}`),
            ...(plan.length > 12 ? [`  … ${plan.length - 12} more`] : []),
          ].join("\n");
          return {
            content: [textResult(dryRunText)],
            structuredContent: {
              dryRun: true,
              scope: chosen,
              snapshotName: PANIC_SNAPSHOT_NAME,
              nodeCount: paths.length,
              mutedCount: paths.length,
              snapshotSaved: false,
              plan,
              valueMeaning:
                "currentValue (alias: value) = the node's captured pre-panic mute state, which " +
                "wing_panic_restore puts back. targetValue = 1, the value wing_panic writes " +
                "(on WING mute leaves: 1 = muted/OFF, 0 = unmuted/ON).",
            },
          };
        }

        // Capture first, best-effort: in a real emergency silence is the priority, so a disk failure
        // must not block the mute — but it is reported honestly and restore will be unavailable.
        let snapshotSaved = false;
        let snapshotError: string | undefined;
        try {
          const now = new Date().toISOString();
          await getStateStore().save(PANIC_SNAPSHOT_NAME, () => ({
            formatVersion: FORMAT_VERSION,
            name: PANIC_SNAPSHOT_NAME,
            createdAt: now,
            updatedAt: now,
            nodes,
          }));
          snapshotSaved = true;
        } catch (err) {
          snapshotError = err instanceof Error ? err.message : String(err);
        }

        // ONE verified bulk set, rooted at "/" with dotted per-index keys (the console's own compact
        // bulk-set format descends into /ch/N, /bus/N, /main/N, /dca/N in order).
        const write = await writeAssignments(ctx, "/", assignments, { dryRun: false, confirm, verify: true });
        const counts = countWrite(write);
        const text = [
          `PANIC scope "${chosen}": ${paths.length} node(s) muted on the console (mute=1).`,
          `Emergency snapshot "${PANIC_SNAPSHOT_NAME}": ${snapshotSaved ? `saved (${nodes.length} mute states)` : `NOT SAVED (${snapshotError ?? "unknown error"}) — wing_panic_restore cannot restore this panic`}.`,
          `Verified write: ${write.status}, ${counts.ok}/${counts.total} node(s) matched${counts.mismatch ? `, ${counts.mismatch} MISMATCH` : ""}.`,
          "Console outputs only — Ableton/AbleSet playback was NOT stopped. Confirm with the operator.",
          summarizeWrite(write),
        ].join("\n");
        return {
          content: [textResult(text)],
          structuredContent: {
            dryRun: false,
            scope: chosen,
            snapshotName: PANIC_SNAPSHOT_NAME,
            nodeCount: paths.length,
            mutedCount: paths.length,
            snapshotSaved,
            ...(snapshotError ? { snapshotError } : {}),
            write,
          },
          isError: write.ok ? undefined : true,
        };
      }),
  );

  server.registerTool(
    "wing_panic_restore",
    {
      annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: true,
        openWorldHint: true,
      },
      title: "Wing: Restore the state captured by the last panic",
      description:
        `Restores the mute states captured by wing_panic into "${PANIC_SNAPSHOT_NAME}" through the ` +
        "verified write path (previous -> sent -> read-back, MISMATCH reported, journaled for " +
        "wing_undo), in ONE bulk set. Nodes that were unreadable at capture time are skipped and " +
        "reported. `dryRun: true` previews every write without sending it. This is a mute restore, " +
        "not a scene recall and not playback control. Respects show mode: pass `confirm: true` after " +
        "operator sign-off.",
      inputSchema: {
        dryRun: z.boolean().optional().describe("Preview every write without sending it."),
        confirm: z.boolean().optional().describe("Required for these audible writes when show mode is on."),
      },
    },
    ({ dryRun, confirm }) =>
      wrapWingTool(async () => {
        const file = await getStateStore().get(PANIC_SNAPSHOT_NAME);
        if (!file) {
          const known = (await getStateStore().readAll()).map((f) => f.name);
          throw new WingValueError(
            `No emergency snapshot "${PANIC_SNAPSHOT_NAME}" exists (run wing_panic first). Known snapshots: ${known.join(", ") || "(none)"}`,
          );
        }
        const skipped: string[] = [];
        const assignments: Record<string, number | string> = {};
        for (const node of file.nodes) {
          if (!node.restorable) {
            skipped.push(`${node.path} (reference only)`);
            continue;
          }
          if (node.value === null) {
            skipped.push(`${node.path} (unreadable at capture time)`);
            continue;
          }
          assignments[pathToBulkKey(node.path)] = node.value;
        }
        const keys = Object.keys(assignments);
        if (keys.length === 0) {
          throw new WingValueError(`"${PANIC_SNAPSHOT_NAME}" holds no restorable values; nothing to restore.`);
        }
        const write = await writeAssignments(ctx, "/", assignments, { dryRun: Boolean(dryRun), confirm, verify: true });
        const counts = countWrite(write);
        const text = [
          `${dryRun ? "DRY RUN — would restore" : "Restored"} "${file.name}" (${keys.length} node(s)): ${write.status}, ` +
            `${counts.ok}/${counts.total} matched${counts.mismatch ? `, ${counts.mismatch} MISMATCH` : ""}.`,
          ...(skipped.length ? [`Skipped ${skipped.length} node(s): ${skipped.join(", ")}`] : []),
          summarizeWrite(write),
        ].join("\n");
        return {
          content: [textResult(text)],
          structuredContent: {
            name: file.name,
            dryRun: Boolean(dryRun),
            write,
            summary: {
              total: file.nodes.length,
              restored: keys.length,
              ok: counts.ok,
              mismatch: counts.mismatch,
              verified: counts.total,
              skipped: skipped.length,
            },
            skipped,
          },
          isError: write.ok ? undefined : true,
        };
      }),
  );

  server.registerTool(
    "wing_show_state_diff",
    {
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: true,
      },
      title: "Wing: Diff a saved show state against the console now",
      description:
        "READ-ONLY. Loads a saved show-state snapshot (from wing_show_state_snapshot) and reads each " +
        "of its leaves on the console right now (per-index gets, bounded concurrency — never a " +
        "namespace dump) and returns a structured diff: every node is same / changed / unreadable, " +
        "with its previous (snapshot) and current value, plus summary counts. Writes nothing. " +
        "`detailed: false` (default) shows only changed and unreadable nodes in the text; " +
        "`detailed: true` lists every node. The structured result always contains all nodes.",
      inputSchema: {
        name: z.string().min(1).max(64).describe("Name of a saved show-state snapshot."),
        detailed: z.boolean().optional().describe("List same-value nodes in the text too. Default false."),
      },
    },
    ({ name, detailed }) =>
      wrapWingTool(async () => {
        const cleanName = sanitizeName(name);
        const file = await getStateStore().get(cleanName);
        if (!file) {
          const known = (await getStateStore().readAll()).map((f) => f.name);
          throw new WingValueError(`No snapshot named "${cleanName}" exists. Known snapshots: ${known.join(", ") || "(none)"}`);
        }
        const reads = await mapWithConcurrency(file.nodes, DIFF_CONCURRENCY, (node) => readNodeValue(ctx, node.path));
        const nodes = file.nodes.map((node, i) => {
          const read = reads[i] as { value: number | string | null; error?: string };
          if (node.value === null) {
            return {
              path: node.path,
              status: "unreadable" as const,
              previous: null,
              current: read.value,
              ...(node.error ? { captureError: node.error } : {}),
            };
          }
          if (read.value === null || read.error) {
            return {
              path: node.path,
              status: "unreadable" as const,
              previous: node.value,
              current: null,
              error: read.error ?? "no leaf value returned",
            };
          }
          const same = valuesMatch(node.value, read.value, node.path);
          return {
            path: node.path,
            status: same ? ("same" as const) : ("changed" as const),
            previous: node.value,
            current: read.value,
          };
        });
        const summary = {
          total: nodes.length,
          same: nodes.filter((n) => n.status === "same").length,
          changed: nodes.filter((n) => n.status === "changed").length,
          unreadable: nodes.filter((n) => n.status === "unreadable").length,
        };
        const shown = detailed ? nodes : nodes.filter((n) => n.status !== "same");
        const text = [
          `Diff "${file.name}" vs console now: ${summary.total} node(s) — ${summary.same} same, ${summary.changed} changed, ${summary.unreadable} unreadable.`,
          ...shown.map((n) => {
            const value = (v: number | string | null) => (v === null ? "null" : JSON.stringify(v));
            const detail = "error" in n && n.error ? ` (${(n as { error: string }).error})` : "";
            return `  ${n.status.toUpperCase()} ${n.path}: ${value(n.previous)} -> ${value(n.current)}${detail}`;
          }),
          ...(!detailed && summary.same ? [`  (${summary.same} unchanged node(s) hidden — pass detailed: true to list them)`] : []),
        ].join("\n");
        return { content: [textResult(text)], structuredContent: { name: file.name, summary, nodes } };
      }),
  );

  server.registerTool(
    "wing_console_report",
    {
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: true,
      },
      title: "Wing: Engineer handoff report",
      description:
        "READ-ONLY. One batched, no-root-dump snapshot for an engineer handoff: connection status " +
        "(reachable, host, console model/name/firmware, current scene, unsaved-change count, cache " +
        "stats, OSC queue depth, show mode), a write-history summary, the names of saved show-state " +
        "snapshots and OSC macros, and a short 'show criticals' section (FX bus 11/12 mutes, the " +
        "global Main/Alt switch and the current scene). Only values actually returned by the console " +
        "or the local stores appear — failed reads are reported as null/unreadable, never invented. " +
        'Returns a clean string: `format: "markdown"` (default) or `format: "json"`.',
      inputSchema: {
        format: z.enum(["json", "markdown"]).optional().describe("Output format. Default markdown."),
      },
    },
    ({ format }) =>
      wrapWingTool(async () => {
        const fmt = format ?? "markdown";
        const config = ctx.getConfig();
        const errors: string[] = [];

        // Console identity — the same three cheap leaves wing_status reads.
        const info: Record<string, string | null> = { model: null, name: null, firmware: null };
        let reachable = false;
        let latencyMs: number | null = null;
        const started = Date.now();
        for (const [key, path] of [
          ["model", "/$syscfg/$cnsmdl"],
          ["name", "/$syscfg/consolename"],
          ["firmware", "/$syscfg/$firmware"],
        ] as const) {
          try {
            const result = await ctx.client.get(path);
            if (latencyMs === null) latencyMs = Date.now() - started;
            if (result.kind === "leaf") {
              info[key] = String(result.value);
              reachable = true;
            }
          } catch (err) {
            errors.push(`${path}: ${err instanceof Error ? err.message : String(err)}`);
          }
        }

        let scene: { index: number; name: string; show: string; tagId: number } | null = null;
        try {
          scene = await getCurrentScene(ctx);
        } catch (err) {
          errors.push(`current scene: ${err instanceof Error ? err.message : String(err)}`);
        }

        // "Show criticals" — per-index reads only, no dumps.
        const criticalPaths = ["/bus/11/mute", "/bus/12/mute", "/io/altsw"] as const;
        const criticalReads = await mapWithConcurrency(criticalPaths, DIFF_CONCURRENCY, (path) => readNodeValue(ctx, path));
        const criticals: Record<string, number | string | null> = {};
        criticalPaths.forEach((path, i) => {
          const read = criticalReads[i] as { value: number | string | null; error?: string };
          criticals[path] = read.value;
          if (read.error) errors.push(`${path}: ${read.error}`);
        });

        ctx.journal.refresh();
        const batches = ctx.journal.history(REPORT_HISTORY_BATCHES);
        const history = {
          window: REPORT_HISTORY_BATCHES,
          batchCount: batches.length,
          batches: batches.map((b) => ({
            batchId: b.batchId,
            origin: b.origin,
            at: new Date(b.startedAt).toISOString(),
            writes: b.entries.length,
            undone: Boolean(b.undoneAt),
          })),
        };
        const unsaved = ctx.journal.unsavedChanges();
        const cache = ctx.cache.stats();
        let snapshotNames: string[] = [];
        try {
          snapshotNames = (await getStateStore().readAll()).map((f) => f.name);
        } catch (err) {
          errors.push(`show-state snapshots: ${err instanceof Error ? err.message : String(err)}`);
        }
        let macroNames: string[] = [];
        try {
          macroNames = (await getMacroStore().readAll()).map((f) => f.name);
        } catch (err) {
          errors.push(`OSC macros: ${err instanceof Error ? err.message : String(err)}`);
        }

        const report = {
          generatedAt: new Date().toISOString(),
          status: {
            reachable,
            host: config.host,
            latencyMs,
            console: info,
            scene,
            unsavedChanges: unsaved.count,
            unsavedSince: unsaved.since,
            cache: { entries: cache.entries, oldestAgeMs: cache.oldestAt === null ? null : Date.now() - cache.oldestAt, stale: cache.stale },
            queueDepth: ctx.client.getQueueDepth(),
            showMode: config.showMode,
          },
          history,
          saved: { showStateSnapshots: snapshotNames, oscMacros: macroNames },
          showCriticals: {
            values: criticals,
            legend: "Bus mute: 0 = bus ON, 1 = bus OFF. /io/altsw: 0 = Main, 1 = ALT. (Legend only — values above are the raw console reads.)",
          },
          ...(errors.length ? { errors } : {}),
        };

        const markdown = () => {
          const s = report.status;
          const cv = s.console;
          const sceneText = scene
            ? `#${scene.index} ${scene.name || "(unnamed)"} (show ${scene.show || "?"}, tag ${scene.tagId})`
            : "unreadable";
          const crit = (path: string, legend: string) => {
            const value = criticals[path];
            return `  - ${path}: ${value === null ? "unreadable" : JSON.stringify(value)} — ${legend}`;
          };
          return [
            "# WING console report",
            `Generated: ${report.generatedAt}`,
            "",
            "## Status",
            `- Reachable: ${s.reachable ? "yes" : "no"}${s.latencyMs !== null ? ` (${s.latencyMs} ms)` : ""}`,
            `- Host: ${s.host || "(none configured)"}`,
            `- Console: ${cv.name ?? "?"} — ${cv.model ?? "?"}, firmware ${cv.firmware ?? "?"}`,
            `- Current scene: ${sceneText}`,
            `- Unsaved changes: ${s.unsavedChanges} since last ${s.unsavedSince.kind} (${s.unsavedSince.at})`,
            `- Cache: ${s.cache.entries} entries, ${s.cache.stale} stale${s.cache.oldestAgeMs === null ? "" : `, oldest ${s.cache.oldestAgeMs} ms`}`,
            `- OSC queue depth: ${s.queueDepth}; show mode: ${s.showMode ? "ON" : "off"}`,
            "",
            "## Write history",
            `- Last ${history.window} batch(es): ${history.batchCount} recorded`,
            ...history.batches.map((b) => `  - ${b.at} ${b.origin}: ${b.writes} write(s)${b.undone ? " [undone]" : ""}`),
            "",
            "## Saved state",
            `- Show-state snapshots: ${snapshotNames.length ? snapshotNames.join(", ") : "(none)"}`,
            `- OSC macros: ${macroNames.length ? macroNames.join(", ") : "(none)"}`,
            "",
            "## Show criticals",
            crit("/bus/11/mute", "REVERB — 0 = on, 1 = off"),
            crit("/bus/12/mute", "DELAY — 0 = on, 1 = off"),
            crit("/io/altsw", "0 = Main, 1 = ALT"),
            `  - Current scene: ${sceneText}`,
            "",
            ...(errors.length ? ["## Read errors", ...errors.map((e) => `  - ${e}`)] : []),
          ]
            .filter((line, i, arr) => !(line === "" && arr[i - 1] === ""))
            .join("\n");
        };
        const text = fmt === "json" ? JSON.stringify(report, null, 2) : markdown();
        return { content: [textResult(text)], structuredContent: { format: fmt, report } };
      }),
  );
}

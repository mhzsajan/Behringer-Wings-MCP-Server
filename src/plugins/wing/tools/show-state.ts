import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import nodePath from "node:path";
import { z } from "zod";
import { getEnvString } from "../../../core/env.js";
import { WingValueError } from "../wing-errors.js";
import { JsonDirectoryStore } from "../wing-json-dir-store.js";
import type { WingPluginContext } from "../wing-plugin.js";
import { describeWriteResult, writeAssignments } from "../wing-write.js";
import { splitLeafPath, textResult, wrapWingTool } from "./generic.js";

/**
 * IMPORTANT: this is a SERVER-SIDE snapshot of a curated list of OSC leaves. It is NOT a WING console
 * scene. The console has no OSC command to save a scene, and this server deliberately does not try to
 * become a second owner of show state (AbleSet/AbleBridgePlus own the setlist and song state). Use it
 * for "put these faders/mutes/ALT back where they were a minute ago", not as a setlist mechanism.
 */

const FORMAT_VERSION = 1 as const;
const MAX_NODES = 100;

const SnapshotNodeSchema = z.object({
  path: z.string(),
  /** `null` means the console did not answer when the snapshot was taken; restore skips it. */
  value: z.union([z.number(), z.string()]).nullable(),
  error: z.string().optional(),
  /** Scene-control leaves are captured for reference but never written back. */
  restorable: z.boolean(),
});

const ShowStateFileSchema = z.object({
  formatVersion: z.literal(FORMAT_VERSION),
  name: z.string().min(1),
  createdAt: z.string(),
  updatedAt: z.string(),
  nodes: z.array(SnapshotNodeSchema).min(1),
});

type ShowStateFile = z.infer<typeof ShowStateFileSchema>;
type SnapshotNode = z.infer<typeof SnapshotNodeSchema>;

let store: JsonDirectoryStore<ShowStateFile> | undefined;

function getStore(): JsonDirectoryStore<ShowStateFile> {
  store ??= new JsonDirectoryStore<ShowStateFile>({
    dir:
      getEnvString("WING_SHOW_STATES_DIR", "") ||
      nodePath.join(nodePath.dirname(getEnvString("MCP_CONFIG_PATH", "./data/config.json")), "show-states"),
    schema: ShowStateFileSchema,
    logName: "wing-show-state-store",
    what: "Show state",
  });
  return store;
}

/** Strict allow-list: no spaces, dots, slashes or path traversal — only letters/digits/dash/underscore. */
function sanitizeName(name: string): string {
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(name)) {
    throw new WingValueError(
      `Snapshot name "${name}" is invalid — use 1–64 letters, digits, dashes or underscores (no paths or spaces).`,
    );
  }
  return name;
}

/** A small, fixed, show-useful set: the two FX buses, the global ALT switch, the current scene, four channels and four DCAs. */
export function defaultShowNodes(): string[] {
  const nodes = ["/bus/11/mute", "/bus/12/mute", "/io/altsw"];
  for (const leaf of ["$actidx", "$active", "$actshow", "$activeid"]) {
    nodes.push(`/$ctl/lib/${leaf}`);
  }
  for (let ch = 1; ch <= 4; ch++) {
    nodes.push(`/ch/${ch}/fdr`, `/ch/${ch}/mute`);
  }
  for (let dca = 1; dca <= 4; dca++) {
    nodes.push(`/dca/${dca}/fdr`, `/dca/${dca}/mute`);
  }
  return nodes;
}

function validateNodeList(paths: string[]): string[] {
  if (paths.length < 1 || paths.length > MAX_NODES) {
    throw new WingValueError(`A snapshot must hold between 1 and ${MAX_NODES} nodes.`);
  }
  for (const path of paths) {
    if (!path.startsWith("/") || /[\s*?#\x00-\x1f]/.test(path)) {
      throw new WingValueError(`Invalid snapshot node path "${path}" — expected a plain OSC leaf starting with "/".`);
    }
  }
  return [...new Set(paths)];
}

function isRestorable(path: string): boolean {
  // The console's scene-control namespace is a read-only mirror of its own state; writing it back
  // would be both wrong and a second source of show-state truth.
  return !path.startsWith("/$ctl/");
}

function nodeSummary(node: SnapshotNode): string {
  return `  ${node.path} = ${node.error ? `UNREADABLE (${node.error})` : JSON.stringify(node.value)}${node.restorable ? "" : " [reference only]"}`;
}

function restoreOutcomeText(file: ShowStateFile, results: Array<{ path: string; text: string; ok: boolean }>, skipped: string[]): string {
  const lines = [
    ...results.map((r) => `${r.ok ? "OK" : "FAILED"} ${r.path}\n${r.text}`),
    ...(skipped.length ? [`Skipped ${skipped.length} node(s): ${skipped.join(", ")}`] : []),
  ];
  return `${file.name}: ${results.filter((r) => r.ok).length}/${results.length} node(s) verified${lines.length ? "\n" + lines.join("\n") : ""}`;
}

export function registerShowStateTools(server: McpServer, ctx: WingPluginContext): void {
  server.registerTool(
    "wing_show_state_snapshot",
    {
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: false,
        openWorldHint: true,
      },
      title: "Wing: Save a show-state snapshot",
      description:
        "Reads a curated set of show-critical OSC leaves — the two FX buses' mutes, the global ALT " +
        "switch, the current scene (reference only), four channel faders/mutes and four DCA faders/mutes — " +
        "and stores their values under a name for later restoration with wing_show_state_restore. Pass " +
        "`nodes` to override the curated list (plain leaf paths, never a namespace dump). This is a " +
        "SERVER-SIDE SNAPSHOT, not a WING console scene: there is no OSC command to save a scene, and " +
        "this server does not own setlist/song state (AbleSet does). Only captured leaves are restorable; " +
        "a node the console did not answer is recorded as null and skipped on restore. Snapshot names " +
        "may contain only letters, digits, dashes and underscores.",
      inputSchema: {
        name: z.string().min(1).max(64).describe("Snapshot name: letters, digits, dashes and underscores only."),
        nodes: z
          .array(z.string().regex(/^\//))
          .min(1)
          .max(MAX_NODES)
          .optional()
          .describe(`Override the curated node list with up to ${MAX_NODES} plain OSC leaf paths.`),
        overwrite: z.boolean().optional().describe("Replace a snapshot of the same name. Default false."),
      },
    },
    ({ name, nodes, overwrite }) =>
      wrapWingTool(async () => {
        const cleanName = sanitizeName(name);
        const paths = validateNodeList(nodes ?? defaultShowNodes());
        const captured: SnapshotNode[] = [];
        for (const path of paths) {
          try {
            const result = await ctx.client.get(path);
            if (result.kind === "leaf") {
              captured.push({ path, value: result.value, restorable: isRestorable(path) });
            } else {
              captured.push({
                path,
                value: null,
                error: "path is a branch, not a leaf",
                restorable: isRestorable(path),
              });
            }
          } catch (err) {
            captured.push({
              path,
              value: null,
              error: err instanceof Error ? err.message : String(err),
              restorable: isRestorable(path),
            });
          }
        }
        // The store's own slugify is a second, independent guard against path traversal.
        const file = await getStore().save(cleanName, (existing, slug) => {
          if (existing && !overwrite) {
            throw new WingValueError(`A snapshot named "${cleanName}" already exists (${slug}.json) — pass overwrite: true to replace it.`);
          }
          const now = new Date().toISOString();
          return {
            formatVersion: FORMAT_VERSION,
            name: cleanName,
            createdAt: existing?.createdAt ?? now,
            updatedAt: now,
            nodes: captured,
          };
        });
        const readOk = captured.filter((n) => n.value !== null).length;
        const text = [
          `Snapshot "${file.name}" saved (${captured.length} node(s), ${readOk} read OK, ${captured.length - readOk} unreadable).`,
          "Server-side snapshot — NOT a console scene. Reference-only nodes are never written back.",
          ...captured.map(nodeSummary),
        ].join("\n");
        return {
          content: [textResult(text)],
          structuredContent: {
            name: file.name,
            nodeCount: captured.length,
            readOk,
            readFailed: captured.length - readOk,
            restorableCount: captured.filter((n) => n.restorable && n.value !== null).length,
            createdAt: file.createdAt,
            updatedAt: file.updatedAt,
            nodes: captured,
          },
        };
      }),
  );

  server.registerTool(
    "wing_show_state_list",
    {
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: true,
      },
      title: "Wing: List show-state snapshots",
      description:
        "Lists the server-side show-state snapshots saved by wing_show_state_snapshot. Reads only " +
        "local files; touches no console. Pass detailed: true to include every captured node path/value.",
      inputSchema: {
        detailed: z.boolean().optional().describe("Include each snapshot's captured nodes in the result."),
      },
    },
    ({ detailed }) =>
      wrapWingTool(async () => {
        const files = await getStore().readAll();
        const list = files.map((f) => ({
          name: f.name,
          createdAt: f.createdAt,
          updatedAt: f.updatedAt,
          nodeCount: f.nodes.length,
          restorableCount: f.nodes.filter((n) => n.restorable && n.value !== null).length,
          ...(detailed ? { nodes: f.nodes } : {}),
        }));
        const text = list.length
          ? [`${list.length} show-state snapshot(s):`, ...list.map((s) => `  ${s.name}: ${s.nodeCount} node(s), ${s.restorableCount} restorable, saved ${s.updatedAt}`)].join("\n")
          : "No show-state snapshots saved yet.";
        return { content: [textResult(text)], structuredContent: { snapshots: list } };
      }),
  );

  server.registerTool(
    "wing_show_state_restore",
    {
      annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: true,
        openWorldHint: true,
      },
      title: "Wing: Restore a show-state snapshot",
      description:
        "Restores the restorable leaves of a server-side snapshot through the same verified write path " +
        "as wing_set (previous -> sent -> read-back, MISMATCH reporting, journaled for wing_undo). " +
        "dryRun previews every write without sending it. Scene-control leaves are reference-only and " +
        "are never written; nodes that were unreadable when the snapshot was taken are skipped. " +
        "This is NOT a console scene recall: it writes only the captured OSC leaves, does not restore " +
        "fades or anything outside the snapshot, and does not duplicate AbleSet's setlist state. " +
        "While show mode is on, pass confirm: true after checking with the operator.",
      inputSchema: {
        name: z.string().min(1).max(64),
        dryRun: z.boolean().optional().describe("Preview each write without sending it."),
        confirm: z.boolean().optional().describe("Required for these audible writes when show mode is on."),
      },
    },
    ({ name, dryRun, confirm }) =>
      wrapWingTool(async () => {
        const cleanName = sanitizeName(name);
        const file = await getStore().get(cleanName);
        if (!file) {
          const known = (await getStore().readAll()).map((f) => f.name);
          throw new WingValueError(`No snapshot named "${cleanName}" exists. Known snapshots: ${known.join(", ") || "(none)"}`);
        }
        const skipped: string[] = [];
        const results: Array<{ path: string; text: string; ok: boolean }> = [];
        for (const node of file.nodes) {
          if (!node.restorable) {
            skipped.push(`${node.path} (reference only)`);
            continue;
          }
          if (node.value === null) {
            skipped.push(`${node.path} (unreadable at capture time)`);
            continue;
          }
          const { baseNode, key } = splitLeafPath(node.path);
          const result = await writeAssignments(ctx, baseNode, { [key]: node.value }, { dryRun, confirm });
          results.push({ path: node.path, text: describeWriteResult(result), ok: result.ok });
        }
        const allOk = results.every((r) => r.ok);
        const text = `${dryRun ? "DRY RUN — " : ""}${restoreOutcomeText(file, results, skipped)}`;
        return {
          content: [textResult(text)],
          structuredContent: {
            name: file.name,
            dryRun: Boolean(dryRun),
            results,
            skipped,
            summary: { total: file.nodes.length, restored: results.length, ok: results.filter((r) => r.ok).length },
          },
          isError: allOk ? undefined : true,
        };
      }),
  );
}

import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { WingValueError } from "../wing-errors.js";
import { getCurrentScene, getSceneList, recallScene, type CurrentScene } from "../wing-scenes.js";
import type { WingPluginContext } from "../wing-plugin.js";
import { textResult, wrapWingTool } from "./generic.js";

/** Hard cap on one batch call — a longer sequence belongs in a setlist owner (AbleSet), not here. */
export const MAX_BATCH_SCENES = 20;

interface ResolvedScene {
  /** What is sent to the console's recall action. */
  target: number;
  byTag: boolean;
  label: string;
  /** Used to confirm the recall really landed, by whichever identity we recalled with. */
  expectedIndex?: number;
  expectedTag?: number;
  expectedName?: string;
}

/**
 * Resolves a caller's "name or tag" against the console's scene list. A non-numeric string is a
 * scene name (case-insensitive exact match); a number, or an all-digits string that is not a name,
 * is a scene tag. `byIndex` exists for the rare caller that wants the list position instead (the
 * original wing_scene_recall's default).
 */
async function resolveSceneTarget(
  ctx: WingPluginContext,
  input: number | string,
  byIndex = false,
): Promise<ResolvedScene> {
  if (typeof input === "number") {
    if (!Number.isInteger(input) || input < 0) throw new WingValueError("Scene target must be a non-negative integer.");
    return byIndex
      ? { target: input, byTag: false, label: `index ${input}`, expectedIndex: input }
      : { target: input, byTag: true, label: `tag #${input}`, expectedTag: input };
  }
  const trimmed = input.trim();
  if (!trimmed) throw new WingValueError("Scene name or tag is required.");
  const scenes = await getSceneList(ctx);
  const match = scenes.find((s) => s.name.toLowerCase() === trimmed.toLowerCase());
  if (match) {
    return {
      target: match.index,
      byTag: false,
      label: `"${match.name}" (index ${match.index})`,
      expectedIndex: match.index,
      expectedName: match.name,
    };
  }
  if (/^\d+$/.test(trimmed)) {
    const tag = Number(trimmed);
    return byIndex
      ? { target: tag, byTag: false, label: `index ${tag}`, expectedIndex: tag }
      : { target: tag, byTag: true, label: `tag #${tag}`, expectedTag: tag };
  }
  const known = scenes.map((s) => `${s.index}: ${s.name}`).join(", ");
  throw new WingValueError(`No scene named "${input}" on the console. Known scenes: ${known || "(none)"}`);
}

/** Did the current-scene read-back agree with what we asked the console to load? */
function recallConfirmed(before: CurrentScene, after: CurrentScene, resolved: ResolvedScene): boolean {
  if (resolved.expectedTag !== undefined) return after.tagId === resolved.expectedTag;
  if (resolved.expectedIndex !== undefined && after.index === resolved.expectedIndex) return true;
  if (resolved.expectedName) return after.name.toLowerCase() === resolved.expectedName.toLowerCase();
  // A tag/index-only recall can still be seen as a change from the scene that was loaded before.
  return after.index !== before.index || after.tagId !== before.tagId || after.name !== before.name;
}

function describeBeforeAfter(before: CurrentScene, after: CurrentScene): string {
  const fmt = (s: CurrentScene): string => `#${s.index} "${s.name}" (tag ${s.tagId}, show ${s.show || "-"})`;
  return `before: ${fmt(before)}\nafter:  ${fmt(after)}`;
}

export function registerShowScenesTools(server: McpServer, ctx: WingPluginContext): void {
  server.registerTool(
    "wing_scene_recall_verified",
    {
      annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: true,
        openWorldHint: true,
      },
      title: "Wing: Recall scene, verified",
      description:
        "Resolves a scene by name or tag against wing_scene_list, recalls it with the same OSC action " +
        "wing_scene_recall uses, then reads the current scene back and reports before -> after with an " +
        "explicit success/confirmed result. A number (or an all-digits string) is a scene TAG (#1..#16384); " +
        "a non-numeric string is a scene NAME (case-insensitive). Set byIndex: true to treat a number as a " +
        "list position instead. Recalling replaces the console's entire live state: changes since the last " +
        "scene load are lost (there is no OSC command to save a scene). Read-back is immediate and may lag " +
        "on some firmware — the result reports both the console's recall ack and the read-back confirmation. " +
        "While the server's show mode is on, pass confirm: true after checking with the operator.",
      inputSchema: {
        name_or_tag: z.union([z.number().int(), z.string()]).describe("Scene name, or a numeric scene tag."),
        byIndex: z.boolean().optional().describe("Treat a number as a list index instead of a tag."),
        confirm: z.boolean().optional().describe("Required for this audible write when show mode is on."),
      },
    },
    ({ name_or_tag, byIndex, confirm }) =>
      wrapWingTool(async () => {
        const resolved = await resolveSceneTarget(ctx, name_or_tag, byIndex ?? false);
        const before = await getCurrentScene(ctx);
        const ack = await recallScene(ctx, resolved.target, resolved.byTag);
        const after = await getCurrentScene(ctx);
        const confirmed = recallConfirmed(before, after, resolved);
        const success = ack.ok && confirmed;
        const text = [
          `Scene recall (${resolved.label}): ${ack.status}`,
          describeBeforeAfter(before, after),
          `recall ack: ${ack.ok ? "OK" : "FAILED"}; read-back confirmed: ${confirmed ? "yes" : "no"}`,
          success ? "SUCCESS" : "FAILURE",
        ].join("\n");
        return {
          content: [textResult(text)],
          structuredContent: {
            name_or_tag,
            resolved,
            before,
            after,
            ack,
            confirmed,
            success,
          },
          isError: success ? undefined : true,
        };
      }),
  );

  server.registerTool(
    "wing_scene_recall_batch",
    {
      annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: false,
        openWorldHint: true,
      },
      title: "Wing: Recall a sequence of scenes, verified",
      description:
        "Resolves up to 20 scene names/tags up front, shows the planned sequence with dryRun: true, then " +
        "recalls them in order, reading the current scene back after each step. Stops at the first failure " +
        "and reports the remaining steps as skipped. This is a convenience for a short, fixed cue stack — " +
        "it is NOT a setlist store. Our AbleSet/AbleBridgePlus continues to own setlist and song state; " +
        "keep longer or stateful sequences there. Every recall replaces the console's live state, and " +
        "there is no OSC command to save a scene. While show mode is on, pass confirm: true.",
      inputSchema: {
        scenes: z
          .array(z.union([z.number().int(), z.string()]))
          .min(1)
          .max(MAX_BATCH_SCENES)
          .describe(`Scene names or numeric tags, in order (max ${MAX_BATCH_SCENES}).`),
        dryRun: z.boolean().optional().describe("Show the resolved sequence without recalling anything."),
        confirm: z.boolean().optional().describe("Required for these audible writes when show mode is on."),
      },
    },
    ({ scenes, dryRun, confirm }) =>
      wrapWingTool(async () => {
        // Resolve the whole sequence before writing anything: a typo in step 10 must not leave the
        // console sitting on step 9 with no way to back out.
        const resolved: ResolvedScene[] = [];
        for (const input of scenes) {
          resolved.push(await resolveSceneTarget(ctx, input));
        }
        const plan = resolved.map((r, i) => ({ step: i + 1, input: scenes[i], ...r }));

        if (dryRun) {
          const text = [
            `DRY RUN — ${plan.length} scene recall(s) planned, nothing sent:`,
            ...plan.map((p) => `  ${p.step}. ${p.label} ${p.byTag ? "(tag)" : "(index)"}`),
            "Call again without dryRun (and with confirm: true while show mode is on) to apply.",
          ].join("\n");
          return {
            content: [textResult(text)],
            structuredContent: { dryRun: true, plan, results: [] },
          };
        }

        const results: Array<Record<string, unknown>> = [];
        let stop = false;
        for (let i = 0; i < resolved.length; i++) {
          const r = resolved[i];
          if (stop) {
            results.push({ step: i + 1, input: scenes[i], resolved: r, skipped: true, success: false });
            continue;
          }
          const before = await getCurrentScene(ctx);
          const ack = await recallScene(ctx, r.target, r.byTag);
          const after = await getCurrentScene(ctx);
          const confirmed = recallConfirmed(before, after, r);
          const success = ack.ok && confirmed;
          results.push({
            step: i + 1,
            input: scenes[i],
            resolved: r,
            before,
            after,
            ack,
            confirmed,
            success,
            skipped: false,
          });
          if (!success) stop = true;
        }
        const succeeded = results.filter((x) => x.success === true).length;
        const failed = results.filter((x) => x.success === false && x.skipped !== true).length;
        const skipped = results.filter((x) => x.skipped === true).length;
        const text = [
          `Scene recall batch: ${succeeded} succeeded, ${failed} failed, ${skipped} skipped of ${results.length}`,
          ...results.map((x) => {
            const r = x.resolved as ResolvedScene;
            if (x.skipped) return `  ${x.step}. ${r.label}: SKIPPED (stopped after an earlier failure)`;
            const b = x.before as CurrentScene;
            const a = x.after as CurrentScene;
            return `  ${x.step}. ${r.label}: ${x.success ? "SUCCESS" : "FAILURE"} — ${describeBeforeAfter(b, a).replace(/\n/g, "; ")}`;
          }),
        ].join("\n");
        return {
          content: [textResult(text)],
          structuredContent: {
            dryRun: false,
            plan,
            results,
            summary: { total: results.length, succeeded, failed, skipped },
          },
          isError: failed > 0 ? true : undefined,
        };
      }),
  );
}

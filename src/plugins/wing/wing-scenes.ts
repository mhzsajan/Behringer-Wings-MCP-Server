import { WingValueError } from "./wing-errors.js";
import { parseWingDescribeParams } from "./wing-value-codec.js";
import type { WingPluginContext } from "./wing-plugin.js";

/**
 * Verified against real hardware: describing the *leaf* "/$ctl/lib/$scenes" directly never replies
 * (neither "?" nor "#") — describing the *parent branch* "/$ctl/lib" instead works, and its reply's
 * inline enum for the $scenes field IS the full scene list in order (e.g. "$scenes list [entree-
 * epoux, AMI REPET, AMI INSTALL, AMI]"), with array position matching $actidx.
 *
 * BUT this is not universal: on this rig (WING Rack, firmware 3.1.2) the enum is EMPTY
 * (`$scenes list []`, `$actidx int [0 .. 0]`) even while `/$ctl/lib/$active` reads back a real
 * loaded snapshot (`I:/FOR RECORDING.snap`). So `getSceneList()` treats a populated enum as the
 * authoritative full list, and otherwise falls back to REAL leaf reads — never invented names:
 *   - GET `/$ctl/lib/$scenes` returns the first scene name (the "bare GET" behavior in the docs);
 *   - GET `/$ctl/lib/$active` returns the currently loaded scene's full name.
 * If the enum is empty and neither leaf answers, it returns [] (or rethrows the describe failure
 * when describe itself failed), so a failure is never disguised as an empty show.
 */
export const SCENES_LIB_BASE = "/$ctl/lib";

export interface SceneListEntry {
  index: number;
  name: string;
}

export async function getSceneList(ctx: WingPluginContext): Promise<SceneListEntry[]> {
  let enumNames: string[] = [];
  let describeError: unknown;
  try {
    const description = await ctx.client.describe(SCENES_LIB_BASE);
    enumNames = parseWingDescribeParams(description.lines).find((p) => p.key === "$scenes")?.options ?? [];
  } catch (err) {
    describeError = err;
  }
  if (enumNames.length > 0) {
    return enumNames.map((name, index) => ({ index, name }));
  }

  // Firmware 3.1.2 reports "$scenes list []" here. Recover whatever real names the leaves expose.
  const [scenesLeaf, current] = await Promise.all([
    ctx.client.get(`${SCENES_LIB_BASE}/$scenes`).catch(() => null),
    getCurrentScene(ctx).catch(() => null),
  ]);
  const first = scenesLeaf?.kind === "leaf" ? String(scenesLeaf.value).trim() : "";
  const active = current?.name.trim() ?? "";
  const names = [...new Set([first, active].filter((n) => n.length > 0))];
  if (names.length > 0) {
    const activeIndex = current && Number.isFinite(current.index) ? current.index : 0;
    return names.map((name, i) => ({ index: name === active ? activeIndex : i, name }));
  }

  // Describe failed and the leaves gave nothing — surface the real reason rather than claiming
  // the console has no scenes. An empty list here means "the console reported an empty $scenes
  // enum and no active scene", which is an honest answer for a console with no show open.
  if (describeError) throw describeError;
  return [];
}

export interface CurrentScene {
  index: number;
  name: string;
  show: string;
  tagId: number;
}

export async function getCurrentScene(ctx: WingPluginContext): Promise<CurrentScene> {
  const [actIdx, active, actShow, activeId] = await Promise.all([
    ctx.client.get(`${SCENES_LIB_BASE}/$actidx`),
    ctx.client.get(`${SCENES_LIB_BASE}/$active`),
    ctx.client.get(`${SCENES_LIB_BASE}/$actshow`),
    ctx.client.get(`${SCENES_LIB_BASE}/$activeid`),
  ]);
  return {
    index: actIdx.kind === "leaf" ? Number(actIdx.value) : NaN,
    name: active.kind === "leaf" ? String(active.value) : "",
    show: actShow.kind === "leaf" ? String(actShow.value) : "",
    tagId: activeId.kind === "leaf" ? Number(activeId.value) : NaN,
  };
}

export interface SceneAck {
  status: string;
  ok: boolean;
  raw: string;
}

/**
 * Recalls a scene by list index or by numeric tag. Throws `WingValueError` for a missing/empty
 * `target` — an unvalidated REST body used to silently send the literal OSC string
 * "$actionidx=undefined,$action=GO" to the console.
 */
export async function recallScene(ctx: WingPluginContext, target: number | string, byTag: boolean): Promise<SceneAck> {
  if (target === undefined || target === null || (typeof target === "string" && target.trim() === "")) {
    throw new WingValueError("target is required to recall a scene (a scene index, or a tag number when byTag is true)");
  }
  return afterSceneLoad(ctx, await ctx.client.bulkSet(SCENES_LIB_BASE, { $actionidx: target, $action: byTag ? "GOTAG" : "GO" }), `${byTag ? "tag" : "index"} ${target}`);
}

export async function stepScene(ctx: WingPluginContext, direction: "next" | "prev"): Promise<SceneAck> {
  return afterSceneLoad(ctx, await ctx.client.bulkSet(SCENES_LIB_BASE, { $action: direction === "next" ? "NEXT" : "PREV" }), direction);
}

/**
 * A scene load rewrites most of the console at once. The plugin also reacts to the console's own
 * scene-change pushes (which cover a load from the surface), but a load this server asked for is
 * handled here directly rather than trusting a push to arrive: the cache is dropped, and the
 * unsaved-changes count restarts from this scene.
 */
function afterSceneLoad(ctx: WingPluginContext, ack: SceneAck, detail: string): SceneAck {
  if (ack.ok) {
    ctx.cache.clear();
    ctx.journal.noteSceneEvent("load", detail);
  }
  return ack;
}

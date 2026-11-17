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
export declare const SCENES_LIB_BASE = "/$ctl/lib";
export interface SceneListEntry {
    index: number;
    name: string;
}
export declare function getSceneList(ctx: WingPluginContext): Promise<SceneListEntry[]>;
export interface CurrentScene {
    index: number;
    name: string;
    show: string;
    tagId: number;
}
export declare function getCurrentScene(ctx: WingPluginContext): Promise<CurrentScene>;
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
export declare function recallScene(ctx: WingPluginContext, target: number | string, byTag: boolean): Promise<SceneAck>;
export declare function stepScene(ctx: WingPluginContext, direction: "next" | "prev"): Promise<SceneAck>;

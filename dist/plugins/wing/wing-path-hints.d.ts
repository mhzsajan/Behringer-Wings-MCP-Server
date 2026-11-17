import type { WingPluginContext } from "./wing-plugin.js";
/**
 * The closest existing paths to one the console did not recognize. The console gives no error for
 * an unknown path — a GET simply never gets a reply, a bulk-set acks NODE NOT FOUND — so this walks
 * up to the deepest ancestor that answers as a branch, then ranks its children against the first
 * segment that failed. Best effort: returns [] when nothing above the path answers either.
 */
export declare function suggestPaths(ctx: WingPluginContext, path: string, limit?: number): Promise<string[]>;
export declare function pathHint(ctx: WingPluginContext, path: string): Promise<string>;

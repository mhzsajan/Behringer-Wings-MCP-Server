import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { WingPluginContext } from "../wing-plugin.js";
/**
 * Cache-first name read: the state cache is fed live by every OSC subscription push (a rename, a
 * source re-patch, a `clink` link/unlink, a rename of the linked source all push a fresh `$name` —
 * each verified against real hardware), so once warm this rarely touches the network. A miss, an
 * entry older than `NAME_CACHE_TTL_MS`, or `fresh` falls back to a live GET and re-seeds the cache.
 * Exported so per-index tools (e.g. a channel summary) share the exact same behavior.
 */
export declare function readEffectiveNameEntry(ctx: WingPluginContext, cachePath: string, livePath: string, opts?: {
    fresh?: boolean;
}): Promise<{
    name: string;
    source: "cache" | "live";
    cachedAt: number;
}>;
export declare function readEffectiveName(ctx: WingPluginContext, cachePath: string, livePath: string): Promise<string>;
/**
 * Eagerly warms the name cache for every category right after connecting, so the first real
 * `wing_list_names` call (or any per-strip name lookup) doesn't have to pay for ~100 sequential OSC
 * round trips itself. Meant to be fired in the background (not awaited by `start()`) — a slow or
 * partially-completed warm-up never produces a wrong answer, only a slower first read for whichever
 * indices it didn't get to in time, since the read path falls back to a live fetch and self-heals
 * the cache for anything still missing.
 */
export declare function warmNames(ctx: WingPluginContext): Promise<void>;
export declare function registerNameListTools(server: McpServer, ctx: WingPluginContext): void;

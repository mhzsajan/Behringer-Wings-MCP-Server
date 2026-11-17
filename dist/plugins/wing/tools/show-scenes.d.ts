import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { WingPluginContext } from "../wing-plugin.js";
/** Hard cap on one batch call — a longer sequence belongs in a setlist owner (AbleSet), not here. */
export declare const MAX_BATCH_SCENES = 20;
export declare function registerShowScenesTools(server: McpServer, ctx: WingPluginContext): void;

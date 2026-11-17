import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { WingPluginContext } from "../wing-plugin.js";
export declare const PANIC_SNAPSHOT_NAME = "_panic_last";
export declare function registerShowSafetyTools(server: McpServer, ctx: WingPluginContext): void;

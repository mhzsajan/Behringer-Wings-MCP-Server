import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { WingPluginContext } from "../wing-plugin.js";
/** This show's two FX return buses. Parameters, not hidden constants — another show can override them. */
export declare const DEFAULT_REVERB_BUS = 11;
export declare const DEFAULT_DELAY_BUS = 12;
export declare function registerShowFxTools(server: McpServer, ctx: WingPluginContext): void;

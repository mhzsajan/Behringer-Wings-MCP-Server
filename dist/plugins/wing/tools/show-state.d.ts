import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { WingPluginContext } from "../wing-plugin.js";
/** A small, fixed, show-useful set: the two FX buses, the global ALT switch, the current scene, four channels and four DCAs. */
export declare function defaultShowNodes(): string[];
export declare function registerShowStateTools(server: McpServer, ctx: WingPluginContext): void;

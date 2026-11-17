import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { WingPluginContext } from "../wing-plugin.js";
/**
 * One entry per `register*Tools` module. This table is the single place that says which tools
 * exist as a *unit* for visibility purposes (`server.tools` in data/config.json, and the
 * dashboard's Tools page) — `test/plugins/wing/wing-tool-groups.test.ts` fails the build if a
 * module is added here without being wired up, so a new tool cannot silently escape grouping.
 *
 * `id` is persisted verbatim wherever an operator names a group (a profile's `groups` list, or
 * `server.tools.enable`/`disable`). Treat it as a compatibility surface: renaming one silently
 * re-enables that group on every existing install.
 */
export interface WingToolGroup {
    id: string;
    label: string;
    description: string;
    /** Presentational bucket for the dashboard; has no effect on resolution. */
    category: "core" | "automation" | "processing" | "io" | "show";
    register: (server: McpServer, ctx: WingPluginContext) => void;
}
export declare const WING_TOOL_GROUPS: readonly WingToolGroup[];
/**
 * Registers the whole WING MCP tool surface (generic escape hatch + convenience families) on
 * `server`. `onGroupTool`, when given, is told which group each registered tool belongs to — used
 * only when building the tool catalogue (tool-catalogue.ts) for the dashboard and `GET
 * /api/tools`. A real MCP session never passes it: nothing here wraps `server` in that case, so
 * per-session registration costs exactly what it always has.
 */
export declare function registerWingTools(server: McpServer, ctx: WingPluginContext, onGroupTool?: (groupId: string, name: string) => void): void;

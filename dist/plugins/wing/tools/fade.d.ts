import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { WingPluginContext } from "../wing-plugin.js";
/** `wing_fade`/`wing_fade_cancel` — the same software fade engine behind the dashboard's fade
 * button (see wing-fade.ts), exposed as tools so an agent can ramp a fader in/out too. There is no
 * native "fade" in the WING protocol: this starts a background ramp and returns immediately, it
 * does not block the tool call until the fade finishes. */
export declare function registerFadeTools(server: McpServer, ctx: WingPluginContext): void;

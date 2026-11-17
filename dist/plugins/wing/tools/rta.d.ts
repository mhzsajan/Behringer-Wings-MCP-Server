import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { WingPluginContext } from "../wing-plugin.js";
/**
 * The RTA (real-time spectrum analyzer) is a push-only stream on the binary metering protocol
 * (TCP:2222), not a request/response OSC leaf — there is no "ask the console for the RTA right
 * now" primitive to wrap. Instead the plugin keeps subscribed to it continuously (see
 * buildDefaultMeterRequests in wing-plugin.ts) and caches whatever snapshot arrived most recently;
 * this tool just returns that cache, the same way a live dashboard would.
 */
export declare function registerRtaTools(server: McpServer, ctx: WingPluginContext): void;

import type { ConfigStore } from "./config-store.js";
import type { EventBus } from "./event-bus.js";
import type { McpPlugin } from "./plugin.js";
import { type SecurityConfig } from "./security-config.js";
import { ToolVisibilityController } from "./tool-visibility-controller.js";
export interface McpGatewayServerOptions {
    port: number;
    authToken: string;
    configStore: ConfigStore;
    eventBus: EventBus;
    dashboardDistPath?: string;
    publicUrl?: URL;
    security?: SecurityConfig;
    /**
     * False when something else owns the plugins' lifecycle — McpRuntime does, whenever they are
     * shared with the stdio endpoint. Default true, which is this gateway started on its own.
     */
    managePlugins?: boolean;
    /** False when something else owns SIGINT/SIGTERM for the whole process. Default true. */
    manageSignals?: boolean;
    /**
     * Which tools are hidden. Shared with the stdio endpoint when both transports run (McpRuntime
     * owns it then), so one `server.tools` choice — and one live change from the Tools page — covers
     * both. Default: a controller of this gateway's own.
     */
    toolVisibility?: ToolVisibilityController;
    /**
     * Where the startup banner goes. Default `console.log`. A stdio transport needs it on stderr,
     * because stdout there carries newline-delimited JSON-RPC and nothing else.
     */
    log?: (line: string) => void;
}
export declare class McpGatewayServer {
    private readonly plugins;
    private readonly opts;
    private readonly auth;
    private readonly publicUrl;
    private readonly passkeys;
    private readonly oauth;
    private readonly startedAt;
    private readonly transports;
    private sessionSweepTimer;
    private readonly toolVisibility;
    private httpServer;
    private wsHub;
    private readonly stoppedPromise;
    private resolveStopped;
    private signalHandlersRegistered;
    private readonly onSignal;
    constructor(plugins: McpPlugin[], opts: McpGatewayServerOptions);
    get port(): number | undefined;
    init(): Promise<void>;
    /**
     * Binds the HTTP server and, unlike the bare `app.listen(port, cb)` this replaces, actually
     * reports a failure. With no 'error' listener a listen failure surfaced as an uncaughtException,
     * which runServer()'s handler logged as "server continuing" while this promise never settled — so
     * `wing-mcp-server` on an occupied port was a silent zombie: no dashboard, no /mcp, still holding
     * the console's OSC connection, and still alive because the OSC renewal interval is not unref'd.
     *
     * Rejecting rather than handling it here is what lets McpRuntime carry on with stdio alone when
     * that transport is up, and keep failing loudly when it is not.
     */
    private listen;
    /**
     * The dashboard's live channel (core/ws-hub.ts, docs/websocket-protocol.md). Upgrades bypass
     * Express entirely, so the hub authenticates them itself, with a stream ticket.
     */
    private attachWebSocketHub;
    /**
     * Closing the transport fires its `onclose`, which removes the entry — so this both releases the
     * session and lets the per-session McpServer be collected.
     */
    private closeSession;
    private sweepIdleSessions;
    /**
     * The sweep runs on a timer, so a fast enough burst of initializes could still outgrow the map
     * between two passes. Evicting the least recently used one keeps that bounded; it is a last
     * resort, not the normal path.
     */
    private evictOldestSessionIfFull;
    /**
     * Pushes the current visibility to every open HTTP session. A session being created right now
     * never reaches here — createMcpServer's `isToolHidden` covers it, and a disconnected McpServer
     * never sends the notification anyway. This is only for sessions that were already open when a
     * `PUT /api/tools` changed the answer; the stdio session subscribes to the controller itself.
     */
    private applyToolVisibilityToLiveSessions;
    private dnsRebindingOptions;
    private printStartupBanner;
    private mountMcpRoutes;
    private mountPluginHttpRoutes;
    private findPlugin;
    /**
     * The full answer to `GET /api/tools`, and what a `PUT` echoes back. Merges every plugin's
     * catalogue (today, only the WING plugin has one) so the dashboard sees one flat list rather
     * than a table per plugin — group ids only need to be unique within a plugin, not globally.
     */
    private buildToolsResponse;
    private mountCoreRoutes;
    private mountDashboard;
    private registerSignalHandlers;
    private unregisterSignalHandlers;
    stop(): Promise<void>;
    waitUntilStop(): Promise<void>;
    [Symbol.asyncDispose](): Promise<void>;
}

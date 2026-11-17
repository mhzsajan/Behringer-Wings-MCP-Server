import type { McpGatewayServer } from "./mcp-gateway-server.js";
import type { McpPlugin } from "./plugin.js";
import type { ToolVisibilityController } from "./tool-visibility-controller.js";
import { type ResolvedTransports } from "./transport-config.js";
export interface McpRuntimeOptions {
    plugins: McpPlugin[];
    transports: ResolvedTransports;
    /** Constructed by bootstrap() only when `transports.http` — absent means HTTP is not being served. */
    gateway?: McpGatewayServer;
    /** Shared with the gateway, so both transports hide the same tools. Absent: stdio exposes all. */
    toolVisibility?: ToolVisibilityController;
}
/**
 * Owns everything a `wing-mcp-server` process needs regardless of which transports it serves:
 * starting and stopping the plugins (so the console's single OSC connection is shared rather than
 * duplicated when both transports run), the process's SIGINT/SIGTERM handling, and the decision of
 * what to do when the HTTP listen fails while stdio is still up.
 *
 * `McpGatewayServer` stays exactly what its name says — the HTTP gateway — rather than growing
 * nullable auth/OAuth/passkey fields to express "no web server was started". When HTTP is off there
 * is simply no `McpGatewayServer` instance at all.
 */
export declare class McpRuntime {
    private readonly plugins;
    private readonly transports;
    private readonly toolVisibility;
    private gateway;
    private stdioEndpoint;
    private readonly stoppedPromise;
    private resolveStopped;
    private stopping;
    private signalHandlersRegistered;
    private readonly onSignal;
    constructor(opts: McpRuntimeOptions);
    /** The gateway's bound port, once started — undefined when HTTP is disabled or not yet bound. */
    get httpPort(): number | undefined;
    start(): Promise<void>;
    private registerSignalHandlers;
    private unregisterSignalHandlers;
    /**
     * Flushes stdout before exiting: `process.exit()` truncates a pending write when stdout is a
     * pipe, which — on the way out of a stdio session — would be the final JSON-RPC response the
     * client is waiting to read.
     */
    private exitAfterFlush;
    /**
     * Memoised: reachable from a signal, from the stdio client disconnecting, and from a caller (a
     * test, or `runServer()`'s own cleanup) — none of which should run `WingPlugin.stop()` or
     * `oauth.provider.close()` more than once.
     */
    stop(): Promise<void>;
    private doStop;
    waitUntilStop(): Promise<void>;
    [Symbol.asyncDispose](): Promise<void>;
}

import type { Readable, Writable } from "node:stream";
import type { McpPlugin } from "./plugin.js";
import type { ToolVisibilityController } from "./tool-visibility-controller.js";
export interface StdioEndpointOptions {
    plugins: readonly McpPlugin[];
    /**
     * Called at most once, when the client that owns this process goes away — stdin EOF, or the
     * transport closing for any other reason. Not called for a shutdown this endpoint started itself.
     */
    onClientDisconnect: () => void;
    /**
     * Which tools to hide — the same controller the HTTP gateway uses, so `server.tools` (the `safe`
     * profile included) applies to a stdio client exactly as to an HTTP one, and a change made on the
     * dashboard's Tools page reaches this session live. Absent means every tool is exposed.
     */
    toolVisibility?: ToolVisibilityController;
    /**
     * Default `process.stdin`/`process.stdout`. Injectable because the SDK's transport takes them as
     * constructor arguments, which is what makes the EOF wiring below testable in-process.
     */
    stdin?: Readable;
    stdout?: Writable;
}
/**
 * Sends everything that would have gone to stdout to stderr instead, for the life of the process.
 *
 * On a stdio transport, stdout carries newline-delimited JSON-RPC and nothing else: one stray line
 * lands in the client's read buffer, fails to parse, and — if it had no trailing newline — corrupts
 * the *next* real message too. This server's own banner is already routed through
 * `McpGatewayServerOptions.log`, so this is the guard for everything else: `osc`, `express`,
 * `@simplewebauthn/server`, a future plugin, any transitive dependency that decides to log. A
 * redirect rather than a silencer, so nothing is actually lost.
 *
 * Deliberately leaves `process.stdout.write` alone — that is how the transport itself replies.
 */
export declare function redirectConsoleToStderr(): void;
/**
 * Serves MCP over stdin/stdout, for the case where the client spawns this process itself
 * (`npx @bawaaaaah/wing-mcp-server --stdio`) rather than connecting to it over HTTP.
 *
 * Shares the plugins — and so the console's single OSC connection — with the HTTP gateway when both
 * transports are enabled. Owns neither the plugins' lifecycle nor the process's; McpRuntime does.
 */
export declare class StdioEndpoint {
    private readonly opts;
    private readonly stdin;
    private readonly stdout;
    private mcpServer;
    private unsubscribeVisibility;
    private stopping;
    private notifiedDisconnect;
    constructor(opts: StdioEndpointOptions);
    start(): Promise<void>;
    private readonly onStdinClosed;
    private notifyDisconnect;
    /**
     * Memoised: `stop()` is reachable from the runtime's own shutdown *and* from the disconnect it
     * triggers, and closing the server fires `onclose` — so this would otherwise re-enter itself.
     */
    stop(): Promise<void>;
    private doStop;
}

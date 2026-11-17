/** The MCP SDK client's default per-request timeout (`shared/protocol.js`). */
export declare const MCP_DEFAULT_CLIENT_TIMEOUT_MS = 60000;
/**
 * What a single tool call may plan to spend. Deliberately well under the client timeout: the
 * estimate covers the sampling windows this server controls, not the console's own latency, the
 * OSC round trips around them or the transport.
 */
export declare const LONG_TOOL_BUDGET_MS = 45000;
/**
 * Rejects a request whose own parameters put it past the budget, before a single value is written.
 *
 * `howToShorten` is not decoration: the caller is usually a model that picked these numbers from
 * the schema's stated maximums, so the error has to say which knob to turn back rather than just
 * refusing.
 */
export declare function assertWithinCallBudget(opts: {
    estimateMs: number;
    what: string;
    howToShorten: string;
}): void;
/**
 * Checked between rounds and around each sampling window. Without it, `notifications/cancelled`
 * aborts the SDK's request but the handler carries on measuring and writing — so a cancelled
 * auto-compress keeps moving a live desk for minutes.
 */
export declare function throwIfAborted(signal: AbortSignal | undefined, what: string): void;
/** Reports how far along a long run is. Mapped onto MCP progress notifications by the tool layer. */
export type ProgressReporter = (update: {
    progress: number;
    total: number;
    message?: string;
}) => void;
/** The part of the SDK's tool-handler `extra` this layer uses. */
export interface ToolProgressContext {
    _meta?: {
        progressToken?: string | number;
    };
    sendNotification: (notification: {
        method: "notifications/progress";
        params: {
            progressToken: string | number;
            progress: number;
            total?: number;
            message?: string;
        };
    }) => Promise<void>;
}
/**
 * Turns a tool call's `extra` into a progress reporter, or `undefined` when the caller did not ask
 * for progress — the MCP spec only allows progress notifications for a request that supplied a
 * `progressToken`, so sending them unasked would be protocol noise.
 *
 * Failures are swallowed: a progress update that cannot be delivered (the stream already closed
 * because the client gave up) must not take down the operation reporting it.
 */
export declare function progressReporterFor(extra: ToolProgressContext): ProgressReporter | undefined;
/**
 * An interruptible sleep: resolves after `ms`, or rejects as soon as the caller cancels.
 *
 * A plain `setTimeout` would hold a cancelled call for the rest of its sampling window — up to 20
 * seconds of a desk being driven by a request nobody is waiting for any more.
 */
export declare function abortableDelay(ms: number, signal: AbortSignal | undefined, what: string): Promise<void>;

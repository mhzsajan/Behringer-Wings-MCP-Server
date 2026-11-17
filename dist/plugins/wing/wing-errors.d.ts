/**
 * Error hierarchy for the WING plugin. Every error thrown from the OSC/meter
 * control-plane code should be (or wrap into) one of these so the MCP tools
 * layer can catch a single base class and turn it into a tool-visible
 * `{isError: true, content: [...]}` result instead of a JSON-RPC error.
 */
export declare class WingError extends Error {
    constructor(message: string);
}
/** The console is unreachable (connect failed, socket closed, no network path). */
export declare class WingUnavailableError extends WingError {
}
/** A request to the console did not receive a matching reply in time. */
export declare class WingTimeoutError extends WingError {
}
/** A value failed local validation (range, enum membership, type) before send. */
export declare class WingValueError extends WingError {
}
/**
 * The console replied to a bulk-set with a non-OK ack status. Carries the
 * raw ack string (e.g. "NODE NOT FOUND", "VALUE ERROR") for diagnostics.
 */
export declare class WingProtocolError extends WingError {
    readonly ackStatus: string;
    constructor(ackStatus: string, message?: string);
}
/** The client's outbound request queue is full; the request was rejected without being sent. */
export declare class WingQueueOverflowError extends WingError {
}
/**
 * The caller cancelled a long-running operation. Raised at the loop boundaries of the automation
 * tools (see long-running.ts) so a cancelled request actually stops driving the console, instead of
 * running to completion with nobody listening.
 */
export declare class WingCancelledError extends WingError {
    constructor(what: string);
}

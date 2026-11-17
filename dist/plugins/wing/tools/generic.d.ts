import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult, TextContent } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import type { WingPluginContext } from "../wing-plugin.js";
/**
 * Shared by every `*_set_fader` tool. These setters call `bulkSet` directly rather than going
 * through `validateNodeValue`, so without bounds here nothing between the model and the console
 * checks the value at all — the range lived only in one tool's description text.
 */
export declare const faderDbSchema: z.ZodNumber;
/**
 * Wraps a tool handler so any thrown `WingError` (timeout, protocol ack
 * failure, out-of-range value, queue overflow, unreachable console, ...)
 * turns into a normal tool-visible failure (`{isError: true, content: [...]}`)
 * instead of propagating as a JSON-RPC error — per the plan, tool failures
 * must be visible to the calling LLM as a tool result, not a transport-level
 * error. Anything that is *not* a `WingError` (a programmer bug, e.g. a bad
 * zod schema) is rethrown so it surfaces loudly instead of being silently
 * absorbed here.
 */
export declare function wrapWingTool(fn: () => Promise<CallToolResult>): Promise<CallToolResult>;
export declare function textResult(text: string): TextContent;
/**
 * `isError` for a typed setter's result: the console's error ack (NODE NOT FOUND, VALUE ERROR, ...)
 * must reach the caller as a failed tool call, not as a success whose text happens to say so.
 */
export declare function ackIsError(ack: {
    ok: boolean;
}): true | undefined;
export interface FallbackToggleResult {
    previous: number | string | null;
    stored: number | string | null;
    /** The value read back differs from the one read before: the toggle took effect. */
    toggled: boolean;
}
/**
 * The primitive `SET -1` toggle has no ack and goes around `bulkSet`, where writes are journaled.
 * So the leaf is read before and after: the caller learns whether it took effect, and the change is
 * journaled (wing_undo, `unsavedChanges`) like any other write.
 */
export declare function fallbackToggle(ctx: WingPluginContext, path: string): Promise<FallbackToggleResult>;
/** The text and `isError` of a toggle tool that had to use `fallbackToggle`. */
export declare function describeFallbackToggle(label: string, ackStatus: string, result: FallbackToggleResult): {
    text: string;
    isError?: true;
};
export declare function assertDumpPathAllowed(path: string): void;
/**
 * Splits a leaf OSC path into the `{baseNode, key}` pair expected by
 * `bulkSet()`. E.g. "/ch/1/fdr" -> {baseNode: "/ch/1", key: "fdr"};
 * "/ch/1/eq/on" -> {baseNode: "/ch/1/eq", key: "on"} — the compact bulk-set
 * format lets `baseNode` be any node (not just a top-level indexed one), so
 * a simple "split at the last slash" is sufficient and correct.
 */
export declare function splitLeafPath(path: string): {
    baseNode: string;
    key: string;
};
export declare function registerGenericTools(server: McpServer, ctx: WingPluginContext): void;

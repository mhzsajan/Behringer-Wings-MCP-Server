import { type McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { WingPluginContext } from "./wing-plugin.js";
interface WingDocManifestEntry {
    id: string;
    path: string;
    title: string;
}
/**
 * Mirrors the doc manifest in docs/wing-protocol/README.md. Kept in sync by
 * hand — both sides are small and reviewed as normal code (per the plan),
 * rather than generated, since this list changes rarely.
 */
export declare const WING_DOC_MANIFEST: WingDocManifestEntry[];
export declare function registerWingResources(server: McpServer, ctx: WingPluginContext): void;
export {};

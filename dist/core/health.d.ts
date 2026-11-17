import type { RequestHandler } from "express";
import type { AuthMiddleware } from "./auth.js";
import type { McpPlugin, PluginHealth } from "./plugin.js";
export type AggregateStatus = "HEALTHY" | "DEGRADED" | "ERROR";
export declare function aggregateHealth(plugins: McpPlugin[]): Promise<{
    status: AggregateStatus;
    plugins: Record<string, PluginHealth>;
}>;
export declare function getPackageVersion(): string;
export declare function createHealthRoute(plugins: McpPlugin[], auth: AuthMiddleware): RequestHandler;
export declare function createStatusRoute(plugins: McpPlugin[], startedAt: number): RequestHandler;

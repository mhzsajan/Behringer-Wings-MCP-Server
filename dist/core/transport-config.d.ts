import { z } from "zod";
import type { ConfigStore } from "./config-store.js";
/**
 * Which transports this process serves MCP over.
 *
 * Both are plain booleans rather than `{ enabled: boolean }` blocks. `server.security` nests
 * because `rateLimit` carries two related numbers; neither transport here has a second field to
 * gain — HTTP's port and interface already live in `PORT` and `server.security.bindHost`, and stdio
 * has nothing to configure at all. If one ever does,
 * `z.union([z.boolean(), z.object({ enabled: z.boolean() })])` widens this without invalidating a
 * file written today.
 */
export declare const TransportConfigSchema: z.ZodObject<{
    http: z.ZodOptional<z.ZodBoolean>;
    stdio: z.ZodOptional<z.ZodBoolean>;
}, z.core.$strip>;
export type TransportConfig = z.infer<typeof TransportConfigSchema>;
export interface ResolvedTransports {
    readonly http: boolean;
    readonly stdio: boolean;
}
/**
 * Both transports off, which would leave the process holding an OSC connection and answering
 * nothing. Carries its own type so the entry points can print the message and exit 2 (the
 * convention in cli.ts's `fail()`) instead of dumping a stack trace at the operator.
 */
export declare class NoTransportEnabledError extends Error {
    constructor(message: string);
}
/**
 * Resolves which transports to serve: the environment (which is where cli.ts's `--stdio` and
 * `--no-http` land) wins, then a persisted `server.transports` block, then the defaults — HTTP on,
 * stdio off, i.e. exactly what this server did before stdio existed.
 *
 * Two deliberate differences from `resolveSecurityConfig`, both the opposite of what it does:
 *
 * - **The environment wins, not the file.** Which transports an invocation serves is a property of
 *   that invocation, not of the deployment: `wing-mcp-server --stdio --no-http` is being launched
 *   by a client right now, and a line in a config file must not override what the command line
 *   just asked for. The hardening block is the other way round because the dashboard writes it and
 *   a stale origin allowlist must not be silently ignored.
 * - **Resolved key by key, not block by block.** A persisted `{ "stdio": true }` must not also
 *   decide HTTP, or `--no-http` alongside it would be dropped without a word.
 *
 * Nothing is written from here, and nothing else writes `server.transports` either — see
 * ConfigStore.getServerTransports() for why there is no setter.
 */
export declare function resolveTransportConfig(configStore: ConfigStore): ResolvedTransports;
/** One line for the startup banner, so which transports are live is never a guess. */
export declare function describeTransportConfig(transports: ResolvedTransports): string;
export declare function assertAtLeastOneTransport(transports: ResolvedTransports): void;

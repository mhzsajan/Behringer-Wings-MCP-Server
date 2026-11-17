import { z } from "zod";
import type { ConfigStore } from "./config-store.js";
/**
 * Opt-in hardening for a server that is reachable from somewhere other than the machine it runs
 * on. Every field is optional and every one of them is inert when absent: with no `security` block
 * at all the server behaves exactly as it did before this existed. That is deliberate — a
 * misconfigured origin allowlist locks the operator out of their own console, so none of this is
 * imposed on a LAN install that never asked for it.
 *
 * The exceptions, which are not configurable, are the ones that cannot lock anyone out: frame
 * protection (see mcp-gateway-server.ts) and the 0600 mode on the config file (config-store.ts).
 */
export declare const SecurityConfigSchema: z.ZodObject<{
    allowedOrigins: z.ZodOptional<z.ZodArray<z.ZodString>>;
    allowedHosts: z.ZodOptional<z.ZodArray<z.ZodString>>;
    bindHost: z.ZodOptional<z.ZodString>;
    rateLimit: z.ZodOptional<z.ZodObject<{
        windowMs: z.ZodDefault<z.ZodNumber>;
        max: z.ZodDefault<z.ZodNumber>;
    }, z.core.$strip>>;
    trustProxy: z.ZodOptional<z.ZodUnion<readonly [z.ZodNumber, z.ZodBoolean]>>;
    quietToken: z.ZodOptional<z.ZodBoolean>;
}, z.core.$strip>;
export type SecurityConfig = z.infer<typeof SecurityConfigSchema>;
/**
 * Resolves the effective hardening settings: a persisted `server.security` block wins outright,
 * otherwise the environment is read.
 *
 * Note the difference from `resolveAuthToken`/`resolvePublicUrl`, which persist their environment
 * value on first use and ignore it forever after. That would be wrong here. These are properties
 * of where the server is deployed, not preferences someone picked once, so an operator editing
 * MCP_ALLOWED_ORIGINS in a compose file must see it take effect — silently ignoring a changed
 * security setting because an older value was written to disk is exactly the failure mode worth
 * avoiding. Nothing is written to the config file from here; the dashboard remains the only thing
 * that persists a block, and once it has, that block is authoritative.
 */
export declare function resolveSecurityConfig(configStore: ConfigStore): SecurityConfig;
/** One line for the startup banner, so what is and is not switched on is never a guess. */
export declare function describeSecurityConfig(config: SecurityConfig): string;

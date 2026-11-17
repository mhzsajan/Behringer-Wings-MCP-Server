import { z } from "zod";
import type { ConfigStore } from "./config-store.js";
import type { PluginToolCatalogue } from "./tool-catalogue.js";
/**
 * What the operator chose to hide from `tools/list`, layered exactly like `server.security`
 * (security-config.ts): a persisted block wins outright over the environment, a block that
 * fails its own validation is reported on stderr and skipped rather than taking the whole
 * config file — and the auth token in it — down with it, and this module never writes
 * anything back. Absent means every tool is advertised, which is today's behaviour.
 *
 * `profile`, and every entry of `enable`/`disable`, is either a tool-group id or an exact tool
 * name — this module has no idea what either of those mean; that only exists once a plugin's
 * `PluginToolCatalogue` is available (see `resolveEnabledTools` below), which happens once at
 * boot, not on every request.
 */
export declare const ToolVisibilitySchema: z.ZodObject<{
    profile: z.ZodOptional<z.ZodString>;
    enable: z.ZodOptional<z.ZodArray<z.ZodString>>;
    disable: z.ZodOptional<z.ZodArray<z.ZodString>>;
}, z.core.$strip>;
export type ToolVisibility = z.infer<typeof ToolVisibilitySchema>;
/**
 * Resolves the raw, plugin-agnostic visibility choice. Same layering note as
 * `resolveSecurityConfig`: this describes where and how the operator wants the server to
 * behave, not a preference persisted once and then ignored — so unlike the auth token, the
 * environment is re-read on every boot, and a stored block always wins over it rather than the
 * other way around.
 */
export declare function resolveToolVisibility(configStore: ConfigStore): ToolVisibility;
/** Trims, dedupes and sorts before persisting, so the file stays a stable, minimal diff to read. */
export declare function normalizeToolVisibility(visibility: ToolVisibility): ToolVisibility;
export interface ResolvedToolVisibility {
    /** Exact tool names advertised to clients. */
    enabledNames: Set<string>;
    /** Group ids forced off by `disable`, for the startup banner and the REST response. */
    hiddenGroups: string[];
    /** Tool names not in `enabledNames`, listed individually (includes ones hidden via their group). */
    hiddenTools: string[];
    /** Ids named in `profile`/`enable`/`disable` that match no known group or tool — reported, never rejected. */
    unknown: string[];
}
/** Built in: every group, whatever profiles a catalogue declares. */
export declare const ALL_GROUPS_PROFILE_ID = "all";
/**
 * Resolves a plugin-agnostic `ToolVisibility` choice against one plugin's actual tool surface.
 * Only meaningful once a catalogue exists, so this runs once at boot (and again on a `PUT
 * /api/tools`) — never per MCP session, and never per `tools/list` request.
 *
 * Resolution order, each step overriding the last: profile → enable(group) → disable(group) →
 * enable(tool) → disable(tool). A profile with `readOnlyOnly` set computes its baseline from each
 * tool's own `readOnly` flag instead of group membership — group/tool overrides still apply on top
 * of that baseline exactly as they would for a group-based profile.
 *
 * A profile id that names nothing (a typo, or a profile an upgrade removed) falls back to that
 * read-only baseline and is reported under `unknown`. It used to fall back to "every group", which
 * turned `MCP_TOOL_PROFILE=readonly` — a slip for `safe` — into every write tool being exposed to
 * a client that was meant to have none. Reads stay available, so the server is still useful while
 * the operator notices. No profile at all is still `all`.
 */
export declare function resolveEnabledTools(visibility: ToolVisibility, catalogue: Pick<PluginToolCatalogue, "groups" | "tools" | "profiles">): ResolvedToolVisibility;
/** One line for the startup banner. */
export declare function describeToolVisibility(total: number, enabled: number): string;

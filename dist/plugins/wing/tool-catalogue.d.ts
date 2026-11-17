import type { PluginToolCatalogue } from "../../core/tool-catalogue.js";
/**
 * Registers the whole WING tool surface into a throwaway, never-connected `McpServer` and
 * measures what a real client actually receives over `tools/list` — byte-exact, and immune to
 * SDK versions changing what gets attached to a registered tool (execution metadata, title
 * defaults, …) the way hand-rebuilding the JSON Schema would not be.
 *
 * Touches no console, no socket, no persisted config: `{} as WingPluginContext` is safe here
 * because `registerWingTools` only ever reads `ctx` from inside a tool *handler*, never at
 * registration time — already pinned by `wing-tool-annotations.test.ts`, which registers the
 * same surface the same way.
 *
 * Memoized: the catalogue describes the code, not a running instance, so it is built once per
 * process and reused for the dashboard, `GET /api/tools`, and every session's visibility check.
 */
export declare function buildWingToolCatalogue(): Promise<PluginToolCatalogue>;
/** Test-only: forces the next `buildWingToolCatalogue()` call to rebuild instead of reusing the cache. */
export declare function resetWingToolCatalogueCacheForTests(): void;

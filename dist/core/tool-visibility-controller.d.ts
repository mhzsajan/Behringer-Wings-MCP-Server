import type { RegisteredTool } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { ConfigStore } from "./config-store.js";
import type { McpPlugin } from "./plugin.js";
import type { PluginToolCatalogue } from "./tool-catalogue.js";
import { type ToolVisibility } from "./tool-visibility.js";
/** Called after every change; returns whether it changed anything on its side (one live session). */
export type ToolVisibilityListener = () => boolean;
/**
 * The one place that knows which tools are hidden, shared by every transport a process serves.
 *
 * It used to live inside the HTTP gateway, which meant a stdio session — the usual way a desktop
 * client runs this server — got every tool whatever `server.tools` said: a client handed the
 * read-only `safe` profile could still move faders. Owning it here, and handing the same instance
 * to the gateway and the stdio endpoint, makes the choice apply to both, and makes a live change
 * from the dashboard reach both.
 *
 * Holds the operator's raw choice (`resolveToolVisibility`), the plugins' static catalogues that
 * give it meaning, and the flat hidden-name set derived from the two — recomputed on a change,
 * never per session or per `tools/list`.
 */
export declare class ToolVisibilityController {
    private readonly plugins;
    private readonly configStore;
    private visibility;
    private catalogues;
    private hidden;
    private unknown;
    private loading;
    private readonly listeners;
    constructor(plugins: readonly McpPlugin[], configStore: ConfigStore);
    /**
     * Builds each plugin's catalogue once — idempotent, so whichever transport starts first pays for
     * it. A catalogue describes the code, not a console: nothing here touches a device. Fails open per
     * plugin: one whose catalogue cannot be built keeps its tools visible (there is nothing to hide
     * them against) rather than taking the server down over a dashboard convenience.
     */
    load(): Promise<void>;
    private doLoad;
    private recompute;
    isHidden(name: string): boolean;
    get hiddenCount(): number;
    getVisibility(): ToolVisibility;
    getCatalogues(): readonly PluginToolCatalogue[];
    getUnknown(): string[];
    /** `all` is built in; anything else must be declared by at least one plugin's catalogue. */
    isKnownProfile(id: string): boolean;
    /**
     * Appended to the plugins' own instructions whenever something is hidden. A plugin's instructions
     * are written assuming its whole surface is visible, and hiding part of it would otherwise leave
     * `initialize` contradicting `tools/list` with no way for a model to notice on its own.
     */
    instructionsAddendum(): string | undefined;
    /**
     * Applies the hidden set to one session's registered handles, writing `enabled` directly rather
     * than through `enable()`/`disable()`: those fire one `tools/list_changed` per tool, well over a
     * hundred for one config change. Returns whether anything changed, so the caller notifies once.
     */
    applyTo(toolHandles: ReadonlyMap<string, RegisteredTool>): boolean;
    /**
     * Persists, then applies. Persisting first means a failed write never leaves live sessions ahead of
     * the file, which a restart would otherwise silently roll back. Returns how many subscribed
     * sessions actually changed.
     */
    update(next: ToolVisibility): Promise<number>;
    /** Subscribes a live session to changes; returns the unsubscribe function. */
    onChange(listener: ToolVisibilityListener): () => void;
}

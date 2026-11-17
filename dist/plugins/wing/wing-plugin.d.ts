import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { Router } from "express";
import type { ScopedConfigStore } from "../../core/config-store.js";
import type { EventBus } from "../../core/event-bus.js";
import type { LiveTopic, McpPlugin, PluginHealth } from "../../core/plugin.js";
import type { PluginToolCatalogue } from "../../core/tool-catalogue.js";
import { WingMicCalibrationStore } from "./wing-mic-calibration-store.js";
import { WingPresetStore } from "./wing-preset-store.js";
import { type WingConfig } from "./wing-config.js";
import { WingMeterClient } from "./wing-meter-client.js";
import { WingOscMirror } from "./wing-osc-mirror.js";
import { WingBridge } from "./wing-bridge.js";
import { WingOscClient } from "./wing-osc-client.js";
import { WingStateCache } from "./wing-state-cache.js";
import { WingWriteJournal } from "./wing-write-journal.js";
/**
 * Where the files this plugin keeps live by default: next to the config file, so they follow
 * `--config` / `MCP_CONFIG_PATH` instead of the working directory of whichever process launched the
 * server (a desktop client's cwd is not the repository's).
 */
export declare function besideConfig(name: string): string;
/**
 * `envName` when set, else `besideConfig(name)`. These directories used to be `./data/<name>` under
 * the working directory: when that one still holds files and the new one does not, say so, rather
 * than let saved presets or calibrations look lost after an upgrade.
 */
export declare function dataDir(envName: string, name: string): string;
/**
 * The seam handed to the tools/resources/HTTP-routes layer (owned by another
 * module): everything it needs to read/write console state, subscribe to
 * live updates, and report a snapshot, without reaching back into
 * `WingPlugin`'s private lifecycle/config-resolution logic.
 */
export interface WingPluginContext {
    client: WingOscClient;
    meterClient: WingMeterClient;
    cache: WingStateCache;
    eventBus: EventBus;
    getConfig(): WingConfig;
    /** Merges `patch` into the plugin config and persists it (same path as the dashboard's Config tab). */
    updateConfig(patch: Partial<WingConfig>): Promise<WingConfig>;
    /** Undo journal and unsaved-changes tracker — see wing-write-journal.ts. */
    journal: WingWriteJournal;
    buildOverviewSnapshot(): Promise<unknown>;
    getLastRta(): RtaSnapshot | null;
    presetStore: WingPresetStore;
    /** Saved measurement mics and their calibration curves (auto-EQ). */
    micCalibrationStore: WingMicCalibrationStore;
    oscMirror: WingOscMirror;
    /** Tablets and OSC apps connected through this server, and the strips they may not change. */
    bridge: WingBridge;
}
/** The RTA (real-time spectrum analyzer) is a singleton, index-less meter group (token 0xaa) — see
 * `04-metering.md`. The console's protocol reference documents the 120-band word count but not each
 * band's center frequency, so bands are kept in their raw wire order (ascending frequency) rather
 * than labeled in Hz. */
export interface RtaSnapshot {
    bandsDb: number[];
    receivedAt: number;
}
export declare class WingPlugin implements McpPlugin {
    private readonly configStore;
    private readonly eventBus;
    readonly id = "wing";
    readonly name = "Behringer WING";
    private config;
    private client;
    private meterClient;
    private readonly cache;
    private readonly journal;
    /** True while the heartbeat is failing — see `onHeartbeat`. */
    private heartbeatFailing;
    private readonly presetStore;
    private readonly micCalibrationStore;
    private readonly oscMirror;
    private readonly bridge;
    private subscriptionHandle;
    /**
     * Serializes start() and every setConfig(). Each of them tears the clients down and builds new
     * ones across several awaits (the OSC connect, up to 3s of cache warm-up); two of them interleaved
     * — two host changes saved in quick succession — used to leave the loser's subscription renewal
     * and heartbeat running forever against a closed client, and could overwrite the winner's handle.
     */
    private configChain;
    private meterStatus;
    private heartbeatTimer;
    private readonly onParamChange;
    /**
     * The subscription went quiet for longer than the console tolerates, so it was dead for part of
     * that window and every change made meanwhile was never pushed. The subscription itself repairs
     * itself on the next renewal; the cache does not, and nothing would ever reveal the divergence —
     * the heartbeat keeps health green, and a name only gets re-pushed on an actual rename.
     *
     * So the cache is dropped rather than trusted. Reads fall back to the console until it refills,
     * and the names are warmed again in the background exactly as on connect, so this costs a
     * slightly slower next read instead of an answer that is quietly wrong.
     */
    private readonly onSubscriptionGap;
    /**
     * The heartbeat is the only thing that notices the *console* going away: renewals are
     * fire-and-forget, so while a console is switched off (or unplugged, or rebooting into a scene)
     * the server keeps renewing into the void and the cache keeps yesterday's names. Observed in real
     * use: after the console was power-cycled overnight, wing_list_names served the previous day's
     * names until something else happened to clear them. Everything the console did while unreachable
     * was never pushed, so the cache is dropped at the first failed heartbeat instead of being served
     * until a successful one happens along (which may be never). The recovery heartbeat still drops
     * and re-warms it as before.
     */
    private onHeartbeat;
    private invalidateCache;
    private lastRtaSnapshot;
    private readonly publishMeters;
    private readonly onMeterSnapshot;
    private readonly onMeterStatus;
    private readonly onMeterError;
    private readonly onRawOscMessage;
    private readonly onRawMeterPacket;
    constructor(configStore: ScopedConfigStore, eventBus: EventBus);
    start(): Promise<void>;
    private serialized;
    stop(): Promise<void>;
    getHealth(): Promise<PluginHealth>;
    /**
     * Returned to the client in `initialize`, so a model has this before its first call rather than
     * having to infer it from 130-odd tool names. Kept to what changes what a caller does — the split
     * between the generic escape hatch and the typed families, the batch reads worth preferring, and
     * the fact that every write lands on real hardware, often mid-show.
     */
    getInstructions(): string;
    registerTools(server: McpServer): void;
    getToolCatalogue(): Promise<PluginToolCatalogue>;
    liveTopics(): Record<string, LiveTopic>;
    getConfigSchema(): object;
    getConfig(): unknown;
    setConfig(config: unknown): Promise<void>;
    registerHttpRoutes(router: Router): void;
    /**
     * Best-effort overview: channel strips from whatever the cache has warmed
     * up so far, plus a couple of scene reads. Never throws — a console that's
     * unreachable or slow just yields a sparser snapshot.
     */
    buildOverviewSnapshot(): Promise<unknown>;
    /**
     * Resolves the plugin's config from the store, falling back to
     * environment-derived defaults (and persisting them) on first boot or if
     * the persisted value is missing/invalid. Never throws.
     */
    private resolveConfig;
    private connectionSettingsChanged;
    /**
     * Applies the persisted mirror settings (dashboard Config tab / config file / WING_OSC_MIRROR_*
     * env vars — see wing-config.ts) to the live oscMirror singleton. Deliberately independent of
     * connectionSettingsChanged()/connectClients(): the mirror has nothing to do with the console
     * connection, so a mirror-only config change never drops the cache or reconnects the clients.
     * WingConfigSchema's superRefine already rejects enabled=true with a missing/invalid host/port at
     * parse time, so `configure()` here should never actually throw — the try/catch is defense in
     * depth, consistent with the rest of this file's "config application never crashes start()" rule.
     */
    private applyOscMirrorConfig;
    /**
     * Same independence as the mirror: the bridge listens for its own clients and forwards on its own
     * sockets, so a bridge-only change (safes, ports, on/off) never reconnects the console clients.
     * It does follow the console address, which it forwards to. Never throws: a port already in use
     * is reported in the bridge's status, not as a failed start().
     */
    private applyBridgeConfig;
    private bridgeHealth;
    /**
     * Constructs and connects both clients, warms the cache (if configured),
     * and wires subscriptions/events. Never throws — every I/O step is
     * best-effort so a temporarily (or permanently) unreachable console never
     * prevents the plugin from starting/registering its tools.
     *
     * If `host` is empty (not configured yet — e.g. first boot with no
     * WING_HOST env var and nothing saved via the dashboard yet), skip
     * connecting entirely rather than pointlessly hammering an empty address;
     * `setConfig()` will call this again once a real host is saved.
     */
    private connectClients;
    private disconnectClients;
    /**
     * Best-effort: dumps a small, fixed sample of channels into the state
     * cache so `buildOverviewSnapshot()`/tools have something useful
     * immediately, without waiting on the (change-driven) OSC subscription to
     * naturally observe every channel. Bounded by `WARM_CACHE_BUDGET_MS` so a
     * slow or unreachable console never blocks `start()` for long — any dumps
     * still in flight past the budget keep running in the background and
     * populate the cache whenever (if ever) they resolve.
     */
    private warmCache;
    private ensureClients;
    /**
     * `registerHttpRoutes()` builds its context exactly once, at gateway startup, and closes over it
     * for the lifetime of the process — unlike `registerTools()`, which is called fresh per MCP
     * session. `client`/`meterClient` must therefore be live getters, not a one-time snapshot: a
     * `setConfig()` call replaces both fields with brand-new instances (see `connectClients()`), and
     * an HTTP route holding onto the original (by-then-disconnected) client would silently fail every
     * request afterward — verified live, this is exactly what made the dashboard go blank after
     * changing the console's host from the Config tab.
     */
    private buildContext;
}

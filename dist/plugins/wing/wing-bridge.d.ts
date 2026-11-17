import { z } from "zod";
import { type BridgeBlockedWrite, type BridgeOscClientInfo, type WingBridgeOscStats } from "./wing-bridge-osc.js";
import { type ClientPolicy, type SafeRules } from "./wing-bridge-safes.js";
import { type BridgeMeterStatus } from "./wing-bridge-meters.js";
import { type NativeProxyStatus } from "./wing-bridge-native.js";
import { type DiscoveryResponderStatus } from "./wing-bridge-discovery.js";
import type { WingDiscoveryResult } from "./wing-discovery.js";
import type { WingMeterClient } from "./wing-meter-client.js";
import { type BridgeProfile, type BridgeSafes, type WingConfig } from "./wing-config.js";
import type { WingPluginContext } from "./wing-plugin.js";
import type { WingOscClient, WingParamChange } from "./wing-osc-client.js";
import type { WingStateCache } from "./wing-state-cache.js";
/** The bridge settings in force, plus where the console is (the OSC proxy forwards there). */
export interface BridgeSettings {
    enabled: boolean;
    osc: boolean;
    native: boolean;
    oscPort: number;
    nativePort: number;
    discovery: boolean;
    bindAddress: string;
    name: string;
    advertiseHost: string;
    serialMode: "derived" | "real";
    protectGlobal: boolean;
    safes: BridgeSafes;
    safesMode: "blacklist" | "whitelist";
    safesScope: "mix" | "full";
    profiles: BridgeProfile[];
    consoleHost: string;
    consoleOscPort: number;
    /** The console's native TCP port (the server's meter connection uses it too). */
    consoleNativePort: number;
    consoleDiscoveryPort: number;
}
export interface BridgeStatus {
    enabled: boolean;
    osc: (WingBridgeOscStats & {
        enabled: boolean;
    }) | null;
    native: {
        enabled: boolean;
        available: true;
        proxy: NativeProxyStatus | null;
        meters: BridgeMeterStatus;
    };
    /** `name` is the configured one; empty means the default, "<console name>-BR". */
    discovery: {
        enabled: boolean;
        available: true;
        name: string;
        responder: DiscoveryResponderStatus | null;
    };
    bindAddress: string;
    protectGlobal: boolean;
    safes: BridgeSafes;
    /** How `safes` reads: protected strips (blacklist) or the only writable ones (whitelist). */
    safesMode: "blacklist" | "whitelist";
    safesScope: "mix" | "full";
    safeCount: number;
    /** "ready" once every safe channel/aux's input patch is known; until then all of /io/in is refused. */
    safesState: "none" | "resolving" | "ready";
    protectedRoots: string[];
    profiles: BridgeProfile[];
    clients: (BridgeOscClientInfo & {
        transport: "osc" | "native";
        identity: BridgeClientIdentityStatus;
    })[];
    recentBlocks: BridgeBlockedWrite[];
    lastError: string | null;
}
/** Who a client is, as far as the bridge can tell, and which profile that gives it. */
export interface BridgeClientIdentityStatus {
    mac: string | null;
    model: string | null;
    /** The matching profile's id, or null for the global safes; undefined while still identifying. */
    profile: string | null | undefined;
}
export declare function bridgeSettingsFromConfig(config: WingConfig): BridgeSettings;
/**
 * Tablets and OSC apps connect to this server instead of the console, so the console sees one
 * connection, and strips marked safe cannot be changed from them. Owned by WingPlugin for the
 * process lifetime like the OSC mirror, and wired to whichever OSC client is current
 * (`attachClient`). Safes bind only bridged clients: MCP tools and the dashboard are not affected.
 *
 * Three listeners, each started and stopped on its own: `osc` (OSC apps), `native` (WING-Q,
 * Co-Pilot, WING Edit: all of them on one console connection, meters served from the server's own
 * subscription by `meters`) and `discovery` (answers WING? so those apps list the bridge).
 */
export declare class WingBridge {
    private readonly cache;
    private settings;
    private osc;
    private oscKey;
    private native;
    private nativeKeyInUse;
    private discovery;
    private discoveryKeyInUse;
    private readonly meters;
    private ioSizesReading;
    private client;
    private rules;
    private globalPolicy;
    private readonly profilePolicies;
    private readonly macResolver;
    /**
     * Identities by "ip|user agent", looked up once (MAC from ARP) and refreshed after a minute. Capped
     * (least recently used dropped): the key is client-supplied, so a flood of user agents can't grow it.
     */
    private readonly identities;
    private readonly sources;
    /** FX slots inserted in each bus/main/matrix a mix profile allows ("bus:6" -> [3]). */
    private readonly inserts;
    private insertGeneration;
    private resolveGeneration;
    private readonly recentBlocks;
    private lastError;
    /** Serializes listener restarts: two quick config saves must not race to bind the same port. */
    private chain;
    private readonly onPush;
    constructor(cache: WingStateCache);
    /**
     * Reads how many inputs/outputs each I/O group has (`/io/in`, `/io/out`, in the console's order):
     * a tablet's `source`/`output` meters are that long, and are held back until it is known.
     */
    private readIoSizes;
    /** Applies `next`; restarts the OSC listener only when its port, interface or console changed. Never throws. */
    configure(next: BridgeSettings): Promise<void>;
    /** The plugin's current meter client (null while disconnected): tablets' meters come from it. */
    attachMeterClient(client: WingMeterClient | null): void;
    /** True when a discovery result is this bridge answering, so a console search can leave it out. */
    isOwnDiscoveryReply(result: WingDiscoveryResult): boolean;
    /** The plugin's current OSC client (or null while disconnected): its pushes feed subscribed clients. */
    attachClient(client: WingOscClient | null): void;
    /** Every subscription push, so a re-patch of a safe strip moves its protected source with it. */
    onParamChange(change: WingParamChange): void;
    /** Anything restricted for anyone: global safes, or a device profile. */
    private hasRestrictions;
    /** Buses/mains/matrices a "mix" profile allows: the FX inserted in them is followed (resolveInserts). */
    private mixStrips;
    /**
     * Reads which FX slot each insert of those strips holds — state cache first, then the console. A
     * strip that cannot be read keeps no FX writable rather than guessing.
     */
    private resolveInserts;
    /** Channels/auxes made safe globally or by a profile: their input patch decides what /io/in protects. */
    private safeStrips;
    /**
     * The policy for one client. With no device profile, everyone gets the global safes. Otherwise the
     * client is identified first — IP, model from its user agent, and MAC from the ARP table when a
     * profile asks for one — and gets its profile's policy, or the global one when none matches. Null
     * while that first lookup runs (a few ms): its writes are refused meanwhile, never let through.
     */
    policyFor(client: {
        address: string;
        userAgent?: string;
    }): ClientPolicy | null;
    /**
     * The client's identity. Its MAC is looked up (ARP, cached a minute) the first time it is seen,
     * profiles or not, so the Bridge tab can show it and a profile can be keyed on it. Returns null only
     * while a profile needs the MAC and the first lookup has not answered yet.
     */
    private identify;
    private identityStatus;
    getRules(): SafeRules;
    getStatus(): BridgeStatus;
    close(): Promise<void>;
    private restartNative;
    private stopNative;
    private restartDiscovery;
    private stopDiscovery;
    private restartOsc;
    private stopOsc;
    private noteBlocked;
    private rebuildRules;
    /**
     * Reads the input patch of every safe channel/aux: from the state cache when it holds it,
     * otherwise from the console. A strip that cannot be read stays unknown, which keeps all of
     * `/io/in` protected rather than guessing.
     */
    private resolveSources;
    private readSources;
}
/** What `wing_bridge_configure` and `POST /bridge` accept. */
export declare const BRIDGE_CONFIGURE_SHAPE: {
    enabled: z.ZodOptional<z.ZodBoolean>;
    osc: z.ZodOptional<z.ZodBoolean>;
    oscPort: z.ZodOptional<z.ZodNumber>;
    native: z.ZodOptional<z.ZodBoolean>;
    nativePort: z.ZodOptional<z.ZodNumber>;
    discovery: z.ZodOptional<z.ZodBoolean>;
    name: z.ZodOptional<z.ZodString>;
    advertiseHost: z.ZodOptional<z.ZodString>;
    serialMode: z.ZodOptional<z.ZodEnum<{
        derived: "derived";
        real: "real";
    }>>;
    bindAddress: z.ZodOptional<z.ZodString>;
    safesMode: z.ZodOptional<z.ZodEnum<{
        blacklist: "blacklist";
        whitelist: "whitelist";
    }>>;
    safesScope: z.ZodOptional<z.ZodEnum<{
        full: "full";
        mix: "mix";
    }>>;
    protectGlobal: z.ZodOptional<z.ZodBoolean>;
};
/** What `wing_bridge_set_safes` and `PUT|POST /bridge/safes` accept. */
export declare const BRIDGE_SAFES_SHAPE: {
    mode: z.ZodOptional<z.ZodEnum<{
        add: "add";
        remove: "remove";
        replace: "replace";
    }>>;
    ch: z.ZodOptional<z.ZodArray<z.ZodNumber>>;
    aux: z.ZodOptional<z.ZodArray<z.ZodNumber>>;
    bus: z.ZodOptional<z.ZodArray<z.ZodNumber>>;
    main: z.ZodOptional<z.ZodArray<z.ZodNumber>>;
    mtx: z.ZodOptional<z.ZodArray<z.ZodNumber>>;
    dca: z.ZodOptional<z.ZodArray<z.ZodNumber>>;
};
export type BridgeConfigureInput = {
    [K in keyof typeof BRIDGE_CONFIGURE_SHAPE]?: z.infer<(typeof BRIDGE_CONFIGURE_SHAPE)[K]>;
};
export type BridgeSafesMode = "replace" | "add" | "remove";
export type BridgeSafesChange = Partial<BridgeSafes>;
export declare function applySafesChange(current: BridgeSafes, mode: BridgeSafesMode, change: BridgeSafesChange): BridgeSafes;
export declare function configureBridge(ctx: WingPluginContext, input: BridgeConfigureInput): Promise<BridgeStatus>;
/** What `wing_bridge_set_profiles` and the profile routes accept. */
export declare const BRIDGE_PROFILES_SHAPE: {
    mode: z.ZodOptional<z.ZodEnum<{
        remove: "remove";
        replace: "replace";
        upsert: "upsert";
    }>>;
    profiles: z.ZodOptional<z.ZodArray<z.ZodObject<{
        id: z.ZodString;
        name: z.ZodString;
        match: z.ZodDefault<z.ZodObject<{
            ip: z.ZodOptional<z.ZodString>;
            mac: z.ZodOptional<z.ZodString>;
            model: z.ZodOptional<z.ZodString>;
        }, z.core.$strip>>;
        mode: z.ZodEnum<{
            allow: "allow";
            safes: "safes";
        }>;
        scope: z.ZodDefault<z.ZodEnum<{
            full: "full";
            mix: "mix";
        }>>;
        applyGlobal: z.ZodDefault<z.ZodBoolean>;
        allow: z.ZodDefault<z.ZodObject<{
            ch: z.ZodDefault<z.ZodArray<z.ZodNumber>>;
            aux: z.ZodDefault<z.ZodArray<z.ZodNumber>>;
            bus: z.ZodDefault<z.ZodArray<z.ZodNumber>>;
            main: z.ZodDefault<z.ZodArray<z.ZodNumber>>;
            mtx: z.ZodDefault<z.ZodArray<z.ZodNumber>>;
            dca: z.ZodDefault<z.ZodArray<z.ZodNumber>>;
        }, z.core.$strip>>;
        safes: z.ZodDefault<z.ZodObject<{
            ch: z.ZodDefault<z.ZodArray<z.ZodNumber>>;
            aux: z.ZodDefault<z.ZodArray<z.ZodNumber>>;
            bus: z.ZodDefault<z.ZodArray<z.ZodNumber>>;
            main: z.ZodDefault<z.ZodArray<z.ZodNumber>>;
            mtx: z.ZodDefault<z.ZodArray<z.ZodNumber>>;
            dca: z.ZodDefault<z.ZodArray<z.ZodNumber>>;
        }, z.core.$strip>>;
    }, z.core.$strip>>>;
    ids: z.ZodOptional<z.ZodArray<z.ZodString>>;
};
export type BridgeProfilesMode = "replace" | "upsert" | "remove";
export declare function applyProfilesChange(current: BridgeProfile[], mode: BridgeProfilesMode, profiles?: BridgeProfile[], ids?: string[]): BridgeProfile[];
export declare function setBridgeProfiles(ctx: WingPluginContext, mode: BridgeProfilesMode, profiles?: BridgeProfile[], ids?: string[]): Promise<BridgeStatus>;
export declare function setBridgeSafes(ctx: WingPluginContext, mode: BridgeSafesMode, change: BridgeSafesChange): Promise<BridgeStatus>;

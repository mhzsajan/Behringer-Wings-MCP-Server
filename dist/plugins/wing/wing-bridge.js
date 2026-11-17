import { z } from "zod";
import { WingBridgeOsc } from "./wing-bridge-osc.js";
import { buildClientPolicy, buildGlobalPolicy, buildSafeRules, countSafes, policyFromRules } from "./wing-bridge-safes.js";
import { IDENTITY_CACHE_LIMIT, LruMap, MacResolver, matchProfile, parseDeviceModel } from "./wing-bridge-identity.js";
import { WingBridgeMeters } from "./wing-bridge-meters.js";
import { WingNativeProxy } from "./wing-bridge-native.js";
import { WingDiscoveryResponder } from "./wing-bridge-discovery.js";
import { BridgeProfileSchema, emptyBridgeSafes } from "./wing-config.js";
import { WingValueError } from "./wing-errors.js";
import { AUX_COUNT, BUS_COUNT, CHANNEL_COUNT, DCA_COUNT, MAIN_COUNT, MATRIX_COUNT } from "./wing-node-paths.js";
export function bridgeSettingsFromConfig(config) {
    return {
        enabled: config.bridgeEnabled,
        osc: config.bridgeOsc,
        native: config.bridgeNative,
        oscPort: config.bridgeOscPort,
        nativePort: config.bridgeNativePort,
        discovery: config.bridgeDiscovery,
        bindAddress: config.bridgeBindAddress,
        name: config.bridgeName,
        advertiseHost: config.bridgeAdvertiseHost,
        serialMode: config.bridgeSerialMode,
        protectGlobal: config.bridgeProtectGlobal,
        safes: config.bridgeSafes,
        safesMode: config.bridgeSafesMode,
        safesScope: config.bridgeSafesScope,
        profiles: config.bridgeProfiles,
        consoleHost: config.host,
        consoleOscPort: config.oscPort,
        consoleNativePort: config.meterTcpPort,
        consoleDiscoveryPort: config.discoveryPort,
    };
}
const MAX_RECENT_BLOCKS = 50;
/** A push on one of these, for a safe strip, means its input patch changed: resolve it again. */
const CONN_PATH_RE = /^\/(ch|aux)\/(\d+)\/in\/conn\/(grp|in|altgrp|altin)$/;
/** Only these change what the OSC listener is: the rest (safes, protection) apply in place. */
function listenerKey(s) {
    return JSON.stringify([s.enabled && s.osc, s.oscPort, s.bindAddress, s.consoleHost, s.consoleOscPort]);
}
function nativeKey(s) {
    return JSON.stringify([s.enabled && s.native, s.nativePort, s.bindAddress, s.consoleHost, s.consoleNativePort]);
}
function discoveryKey(s) {
    return JSON.stringify([s.enabled && s.native && s.discovery, s.nativePort, s.consoleHost, s.consoleDiscoveryPort, s.name, s.advertiseHost, s.serialMode]);
}
/** Which FX an insert holds: a mix profile may set that FX's parameters, so the bridge follows it. */
const INSERT_PATH_RE = /^\/(bus|main|mtx)\/(\d+)\/(preins|postins)\/ins$/;
/** A processing model leaf: changing it gives the nodes below its parent new ids (assumed, A15). */
const MODEL_PATH_RE = /^(.*)\/\$?mdl$/i;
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
export class WingBridge {
    cache;
    settings = null;
    osc = null;
    oscKey = "";
    native = null;
    nativeKeyInUse = "";
    discovery = null;
    discoveryKeyInUse = "";
    meters = new WingBridgeMeters();
    ioSizesReading = null;
    client = null;
    rules = buildSafeRules(emptyBridgeSafes(), () => undefined);
    globalPolicy = policyFromRules(this.rules);
    profilePolicies = new Map();
    macResolver = new MacResolver();
    /**
     * Identities by "ip|user agent", looked up once (MAC from ARP) and refreshed after a minute. Capped
     * (least recently used dropped): the key is client-supplied, so a flood of user agents can't grow it.
     */
    identities = new LruMap(IDENTITY_CACHE_LIMIT);
    sources = new Map();
    /** FX slots inserted in each bus/main/matrix a mix profile allows ("bus:6" -> [3]). */
    inserts = new Map();
    insertGeneration = 0;
    resolveGeneration = 0;
    recentBlocks = [];
    lastError = null;
    /** Serializes listener restarts: two quick config saves must not race to bind the same port. */
    chain = Promise.resolve();
    onPush = (msg) => {
        this.osc?.handleConsolePush(msg.address, msg.args);
    };
    constructor(cache) {
        this.cache = cache;
        this.meters.onNeedIoSizes = (meterClient) => {
            this.ioSizesReading ??= this.readIoSizes(meterClient).finally(() => (this.ioSizesReading = null));
        };
    }
    /**
     * Reads how many inputs/outputs each I/O group has (`/io/in`, `/io/out`, in the console's order):
     * a tablet's `source`/`output` meters are that long, and are held back until it is known.
     */
    async readIoSizes(meterClient) {
        const client = this.client;
        if (!client)
            return;
        try {
            const sizesOf = async (direction) => {
                const groups = await client.get(`/io/${direction}`);
                if (groups.kind !== "branch")
                    throw new Error(`/io/${direction} is not a branch`);
                const sizes = [];
                for (const group of groups.children) {
                    const entries = await client.get(`/io/${direction}/${group}`);
                    sizes.push(entries.kind === "branch" ? entries.children.length : 0);
                }
                return sizes;
            };
            meterClient.setIoSizes({ source: await sizesOf("in"), output: await sizesOf("out") });
        }
        catch (err) {
            this.lastError = `could not read the I/O group sizes for tablet meters: ${err instanceof Error ? err.message : String(err)}`;
        }
    }
    /** Applies `next`; restarts the OSC listener only when its port, interface or console changed. Never throws. */
    configure(next) {
        const previous = this.settings;
        this.settings = next;
        if (!previous ||
            JSON.stringify(previous.safes) !== JSON.stringify(next.safes) ||
            previous.protectGlobal !== next.protectGlobal ||
            previous.safesMode !== next.safesMode ||
            previous.safesScope !== next.safesScope ||
            JSON.stringify(previous.profiles) !== JSON.stringify(next.profiles)) {
            this.rebuildRules();
            void this.resolveSources();
            void this.resolveInserts();
        }
        const steps = [];
        const key = listenerKey(next);
        if (key !== this.oscKey) {
            this.oscKey = key;
            steps.push(() => this.restartOsc(next));
        }
        const nKey = nativeKey(next);
        if (nKey !== this.nativeKeyInUse) {
            this.nativeKeyInUse = nKey;
            steps.push(() => this.restartNative(next));
        }
        const dKey = discoveryKey(next);
        if (dKey !== this.discoveryKeyInUse) {
            this.discoveryKeyInUse = dKey;
            steps.push(() => this.restartDiscovery(next));
        }
        for (const step of steps) {
            const run = this.chain.then(step);
            this.chain = run.catch(() => undefined);
        }
        return this.chain;
    }
    /** The plugin's current meter client (null while disconnected): tablets' meters come from it. */
    attachMeterClient(client) {
        this.meters.attachMeterClient(client);
    }
    /** True when a discovery result is this bridge answering, so a console search can leave it out. */
    isOwnDiscoveryReply(result) {
        return this.discovery?.isOwnReply(result) ?? false;
    }
    /** The plugin's current OSC client (or null while disconnected): its pushes feed subscribed clients. */
    attachClient(client) {
        if (this.client === client)
            return;
        this.client?.off("push", this.onPush);
        this.client = client;
        client?.on("push", this.onPush);
        if (client) {
            void this.resolveSources();
            void this.resolveInserts();
        }
    }
    /** Every subscription push, so a re-patch of a safe strip moves its protected source with it. */
    onParamChange(change) {
        const model = MODEL_PATH_RE.exec(change.path);
        if (model && this.native && this.hasRestrictions()) {
            this.native.forgetSubtree(model[1]);
        }
        const insert = INSERT_PATH_RE.exec(change.path);
        if (insert && this.mixStrips().some((strip) => strip.kind === insert[1] && strip.index === Number(insert[2]))) {
            void this.resolveInserts();
        }
        const match = CONN_PATH_RE.exec(change.path);
        if (!match || !this.settings)
            return;
        const kind = match[1];
        if (!this.safeStrips(kind).includes(Number(match[2])))
            return;
        void this.resolveSources();
    }
    /** Anything restricted for anyone: global safes, or a device profile. */
    hasRestrictions() {
        return !this.globalPolicy.empty || (this.settings?.profiles.length ?? 0) > 0;
    }
    /** Buses/mains/matrices a "mix" profile allows: the FX inserted in them is followed (resolveInserts). */
    mixStrips() {
        const strips = new Map();
        const s = this.settings;
        if (s?.safesMode === "whitelist" && s.safesScope === "mix") {
            for (const kind of ["bus", "main", "mtx"]) {
                for (const index of s.safes[kind])
                    strips.set(`${kind}:${index}`, { kind, index });
            }
        }
        for (const profile of this.settings?.profiles ?? []) {
            if (profile.mode !== "allow" || profile.scope !== "mix")
                continue;
            for (const kind of ["bus", "main", "mtx"]) {
                for (const index of profile.allow[kind])
                    strips.set(`${kind}:${index}`, { kind, index });
            }
        }
        return [...strips.values()];
    }
    /**
     * Reads which FX slot each insert of those strips holds — state cache first, then the console. A
     * strip that cannot be read keeps no FX writable rather than guessing.
     */
    async resolveInserts() {
        const generation = ++this.insertGeneration;
        const resolved = new Map();
        for (const { kind, index } of this.mixStrips()) {
            const slots = [];
            let known = true;
            for (const insert of ["preins", "postins"]) {
                const path = `/${kind}/${index}/${insert}/ins`;
                let value = this.cache.get(path)?.value;
                if (value === undefined && this.client) {
                    try {
                        const result = await this.client.get(path);
                        if (result.kind === "leaf")
                            value = result.value;
                    }
                    catch {
                        // Unknown: no FX writable for this strip.
                    }
                }
                if (value === undefined)
                    known = false;
                const slot = /^FX(\d+)$/i.exec(String(value ?? ""));
                if (slot)
                    slots.push(Number(slot[1]));
            }
            if (generation !== this.insertGeneration)
                return;
            if (known)
                resolved.set(`${kind}:${index}`, slots);
        }
        this.inserts.clear();
        for (const [key, value] of resolved)
            this.inserts.set(key, value);
        this.rebuildRules();
    }
    /** Channels/auxes made safe globally or by a profile: their input patch decides what /io/in protects. */
    safeStrips(kind) {
        const s = this.settings;
        if (!s)
            return [];
        // A whitelist lists writable strips, not safe ones: no input to protect for them.
        const global = s.safesMode === "blacklist" ? s.safes[kind] : [];
        return [...new Set([...global, ...s.profiles.flatMap((p) => (p.mode === "safes" ? p.safes[kind] : []))])];
    }
    /**
     * The policy for one client. With no device profile, everyone gets the global safes. Otherwise the
     * client is identified first — IP, model from its user agent, and MAC from the ARP table when a
     * profile asks for one — and gets its profile's policy, or the global one when none matches. Null
     * while that first lookup runs (a few ms): its writes are refused meanwhile, never let through.
     */
    policyFor(client) {
        const profiles = this.settings?.profiles ?? [];
        if (profiles.length === 0)
            return this.globalPolicy;
        const identity = this.identify(client);
        if (!identity)
            return null;
        const profile = matchProfile(profiles, identity);
        return profile ? (this.profilePolicies.get(profile.id) ?? null) : this.globalPolicy;
    }
    /**
     * The client's identity. Its MAC is looked up (ARP, cached a minute) the first time it is seen,
     * profiles or not, so the Bridge tab can show it and a profile can be keyed on it. Returns null only
     * while a profile needs the MAC and the first lookup has not answered yet.
     */
    identify(client) {
        const model = parseDeviceModel(client.userAgent);
        const key = `${client.address}|${client.userAgent ?? ""}`;
        const entry = this.identities.get(key);
        if ((!entry || Date.now() - entry.at > 60_000) && !entry?.looking) {
            this.identities.set(key, { identity: entry?.identity ?? null, at: entry?.at ?? 0, looking: true });
            void this.macResolver.lookup(client.address).then((mac) => {
                this.identities.set(key, { identity: { ip: client.address, mac, model }, at: Date.now(), looking: false });
            });
        }
        const known = this.identities.get(key)?.identity;
        if (known)
            return known;
        const needsMac = (this.settings?.profiles ?? []).some((p) => p.match.mac);
        return needsMac ? null : { ip: client.address, mac: null, model };
    }
    identityStatus(client) {
        const profiles = this.settings?.profiles ?? [];
        const identity = this.identify(client);
        if (!identity)
            return { mac: null, model: parseDeviceModel(client.userAgent), profile: undefined };
        return { mac: identity.mac, model: identity.model, profile: matchProfile(profiles, identity)?.id ?? null };
    }
    getRules() {
        return this.rules;
    }
    getStatus() {
        const s = this.settings;
        const safes = s?.safes ?? emptyBridgeSafes();
        const safeCount = countSafes(safes);
        return {
            enabled: s?.enabled ?? false,
            osc: this.osc ? { enabled: true, ...this.osc.getStats() } : s ? { enabled: false, ...idleOscStats(s.oscPort) } : null,
            native: { enabled: s?.native ?? false, available: true, proxy: this.native?.getStatus() ?? null, meters: this.meters.getStatus() },
            discovery: { enabled: s?.discovery ?? false, available: true, name: s?.name ?? "", responder: this.discovery?.getStatus() ?? null },
            bindAddress: s?.bindAddress ?? "",
            protectGlobal: s?.protectGlobal ?? true,
            safes,
            safesMode: s?.safesMode ?? "blacklist",
            safesScope: s?.safesScope ?? "mix",
            safeCount,
            safesState: safeCount === 0 ? "none" : this.rules.sourcesReady ? "ready" : "resolving",
            protectedRoots: this.rules.walkTargets(),
            profiles: s?.profiles ?? [],
            clients: [
                ...(this.osc?.getClients() ?? []).map((client) => ({ ...client, transport: "osc", identity: this.identityStatus(client) })),
                ...(this.native?.getStatus().sessions ?? []).map((session) => ({
                    address: session.address.replace(/:\d+$/, ""),
                    port: Number(session.address.split(":").pop()),
                    firstSeenAt: session.since,
                    lastSeenAt: Date.now(),
                    messages: session.requests + session.writesForwarded + session.writesBlocked,
                    writesForwarded: session.writesForwarded,
                    writesBlocked: session.writesBlocked,
                    subscription: null,
                    transport: "native",
                    identity: this.identityStatus({ address: session.address.replace(/:\d+$/, ""), userAgent: session.userAgent ?? undefined }),
                })),
            ],
            recentBlocks: [...this.recentBlocks].reverse(),
            lastError: this.lastError,
        };
    }
    async close() {
        this.attachClient(null);
        this.oscKey = "";
        this.nativeKeyInUse = "";
        this.discoveryKeyInUse = "";
        const run = this.chain.then(async () => {
            await this.stopOsc();
            await this.stopNative();
            await this.stopDiscovery();
        });
        this.chain = run.catch(() => undefined);
        await this.chain;
        this.meters.close();
    }
    async restartNative(settings) {
        await this.stopNative();
        if (!settings.enabled || !settings.native || !settings.consoleHost)
            return;
        const native = new WingNativeProxy({
            consoleHost: () => settings.consoleHost,
            consolePort: () => settings.consoleNativePort,
            listenPort: settings.nativePort,
            bindAddress: settings.bindAddress || "0.0.0.0",
            safety: {
                hasSafes: () => this.hasRestrictions(),
                policyFor: (client) => this.policyFor(client),
                walkTargets: () => [...new Set([this.globalPolicy, ...this.profilePolicies.values()].flatMap((policy) => policy.walkPatterns()))],
            },
            createMeterSession: (peer) => this.meters.createSession(peer),
        });
        native.on("blocked", (entry) => this.noteBlocked({ at: entry.at, transport: "native", client: entry.client, path: entry.path ?? (entry.id !== null ? `(node 0x${entry.id.toString(16)}, not mapped)` : "(position unknown)"), reason: entry.reason }));
        try {
            await native.start();
            this.native = native;
        }
        catch (err) {
            await native.stop().catch(() => undefined);
            this.lastError = `native bridge could not listen on port ${settings.nativePort}: ${err instanceof Error ? err.message : String(err)}`;
            console.error(`[wing-bridge] ${this.lastError}`);
        }
    }
    async stopNative() {
        const native = this.native;
        this.native = null;
        if (native)
            await native.stop();
    }
    async restartDiscovery(settings) {
        await this.stopDiscovery();
        if (!settings.enabled || !settings.native || !settings.discovery || !settings.consoleHost)
            return;
        const discovery = new WingDiscoveryResponder({
            port: settings.nativePort,
            consoleHost: settings.consoleHost,
            consoleDiscoveryPort: settings.consoleDiscoveryPort,
            name: settings.name,
            advertiseHost: settings.advertiseHost,
            serialMode: settings.serialMode,
        });
        try {
            await discovery.start();
            this.discovery = discovery;
            this.meters.setSender((packet, port, address) => discovery.send(packet, port, address));
        }
        catch (err) {
            await discovery.close().catch(() => undefined);
            this.lastError = `discovery could not listen on UDP ${settings.nativePort}: ${err instanceof Error ? err.message : String(err)}`;
            console.error(`[wing-bridge] ${this.lastError}`);
        }
    }
    async stopDiscovery() {
        const discovery = this.discovery;
        this.discovery = null;
        this.meters.setSender(null);
        if (discovery)
            await discovery.close();
    }
    async restartOsc(settings) {
        await this.stopOsc();
        if (!settings.enabled || !settings.osc)
            return;
        const osc = new WingBridgeOsc({
            port: settings.oscPort,
            bindAddress: settings.bindAddress,
            consoleHost: settings.consoleHost,
            consolePort: settings.consoleOscPort,
            getPolicy: (client) => this.policyFor(client),
            onBlocked: (blocked) => this.noteBlocked(blocked),
        });
        try {
            await osc.start();
            this.osc = osc;
            this.lastError = null;
        }
        catch (err) {
            await osc.close().catch(() => undefined);
            this.lastError = `OSC bridge could not listen on port ${settings.oscPort}: ${err instanceof Error ? err.message : String(err)}`;
            console.error(`[wing-bridge] ${this.lastError}`);
        }
    }
    async stopOsc() {
        const osc = this.osc;
        this.osc = null;
        if (osc)
            await osc.close();
    }
    noteBlocked(blocked) {
        this.recentBlocks.push(blocked);
        if (this.recentBlocks.length > MAX_RECENT_BLOCKS)
            this.recentBlocks.shift();
    }
    rebuildRules() {
        const s = this.settings;
        if (!s)
            return;
        const lookup = (kind, index) => this.sources.get(`${kind}:${index}`);
        const inserts = (kind, index) => this.inserts.get(`${kind}:${index}`);
        const opts = { protectGlobal: s.protectGlobal, mode: s.safesMode, scope: s.safesScope };
        this.rules = s.safesMode === "blacklist" ? buildSafeRules(s.safes, lookup, opts) : buildSafeRules(emptyBridgeSafes(), lookup, opts);
        this.globalPolicy = buildGlobalPolicy(s.safes, lookup, opts, inserts);
        this.profilePolicies.clear();
        for (const profile of s.profiles) {
            this.profilePolicies.set(profile.id, buildClientPolicy(profile, this.globalPolicy, lookup, opts, inserts));
        }
        // What is protected moved: native writes wait until the node map covers it again.
        this.native?.markMapStale();
    }
    /**
     * Reads the input patch of every safe channel/aux: from the state cache when it holds it,
     * otherwise from the console. A strip that cannot be read stays unknown, which keeps all of
     * `/io/in` protected rather than guessing.
     */
    async resolveSources() {
        const s = this.settings;
        if (!s)
            return;
        const generation = ++this.resolveGeneration;
        const wanted = ["ch", "aux"].flatMap((kind) => this.safeStrips(kind).map((index) => ({ kind, index })));
        const resolved = new Map();
        for (const { kind, index } of wanted) {
            const sources = await this.readSources(kind, index);
            if (generation !== this.resolveGeneration)
                return;
            if (sources)
                resolved.set(`${kind}:${index}`, sources);
        }
        this.sources.clear();
        for (const [key, value] of resolved)
            this.sources.set(key, value);
        this.rebuildRules();
    }
    async readSources(kind, index) {
        const base = `/${kind}/${index}/in/conn`;
        const values = {};
        for (const leaf of ["grp", "in", "altgrp", "altin"]) {
            const cached = this.cache.get(`${base}/${leaf}`);
            if (cached) {
                values[leaf] = cached.value;
                continue;
            }
            if (!this.client)
                return undefined;
            try {
                const result = await this.client.get(`${base}/${leaf}`);
                if (result.kind !== "leaf")
                    return undefined;
                values[leaf] = result.value;
            }
            catch {
                return undefined;
            }
        }
        const ref = (group, input) => {
            const g = String(group ?? "");
            const n = Number(input);
            return !g || g === "OFF" || !Number.isInteger(n) ? null : { group: g, index: n };
        };
        return { main: ref(values.grp, values.in), alt: ref(values.altgrp, values.altin) };
    }
}
function idleOscStats(port) {
    return { listening: false, port, upstreamSockets: 0, messagesIn: 0, forwarded: 0, blocked: 0, pushesSent: 0, dropped: 0, lastError: null };
}
// ---------------------------------------------------------------------------------------------
// Changing the bridge from a tool or the dashboard. Both persist through ctx.updateConfig, the same
// path as the Config tab, so the change survives a restart and the next config save keeps it.
/** What `wing_bridge_configure` and `POST /bridge` accept. */
export const BRIDGE_CONFIGURE_SHAPE = {
    enabled: z.boolean().optional().describe("Turn the bridge on or off."),
    osc: z.boolean().optional().describe("Serve OSC apps (TouchOSC, Companion...)."),
    oscPort: z.number().int().min(1).max(65535).optional().describe("UDP port OSC apps connect to (2223 by default, like the console)."),
    native: z.boolean().optional().describe("Serve the console's own apps (WING-Q, Co-Pilot, WING Edit), all on one console connection."),
    nativePort: z.number().int().min(1).max(65535).optional().describe("TCP port native apps connect to (2222 by default, like the console)."),
    discovery: z.boolean().optional().describe("Answer WING? discovery (UDP, native port) so native apps list the bridge."),
    name: z.string().max(16).optional().describe('Name native apps see. Empty: the console\'s name followed by "-BR".'),
    advertiseHost: z.string().optional().describe("Address put in discovery replies. Empty: the interface facing each app."),
    serialMode: z.enum(["derived", "real"]).optional().describe('"derived" (default) advertises "<serial>-BR" so apps keep the bridge and the console apart; "real" the console\'s own.'),
    bindAddress: z.string().optional().describe("Interface to listen on, e.g. the tablet-side NIC. Empty: every interface."),
    safesMode: z
        .enum(["blacklist", "whitelist"])
        .optional()
        .describe('How the safe strips list reads for devices no profile matches: "blacklist" (default), those strips are protected; "whitelist", only those may be changed.'),
    safesScope: z.enum(["mix", "full"]).optional().describe('Reach of a whitelist, as for a profile: "mix" (default) or "full".'),
    protectGlobal: z
        .boolean()
        .optional()
        .describe("While any strip is safe, also refuse scene recall (/$ctl/lib) and /cfg writes from bridged clients."),
};
const indexList = (max) => z.array(z.number().int().min(1).max(max)).optional();
/** What `wing_bridge_set_safes` and `PUT|POST /bridge/safes` accept. */
export const BRIDGE_SAFES_SHAPE = {
    mode: z
        .enum(["replace", "add", "remove"])
        .optional()
        .describe("replace (default): the lists given become the whole set, kinds left out are cleared. add/remove: change only what is listed."),
    ch: indexList(CHANNEL_COUNT),
    aux: indexList(AUX_COUNT),
    bus: indexList(BUS_COUNT),
    main: indexList(MAIN_COUNT),
    mtx: indexList(MATRIX_COUNT),
    dca: indexList(DCA_COUNT),
};
export function applySafesChange(current, mode, change) {
    const next = emptyBridgeSafes();
    for (const kind of Object.keys(next)) {
        const given = change[kind];
        const have = current[kind] ?? [];
        let values;
        if (mode === "replace")
            values = given ?? [];
        else if (mode === "add")
            values = [...have, ...(given ?? [])];
        else
            values = have.filter((n) => !(given ?? []).includes(n));
        next[kind] = [...new Set(values)].sort((a, b) => a - b);
    }
    return next;
}
async function persist(ctx, patch) {
    try {
        await ctx.updateConfig(patch);
    }
    catch (err) {
        if (err instanceof z.ZodError) {
            throw new WingValueError(err.issues.map((issue) => `${issue.path.join(".") || "config"}: ${issue.message}`).join("; "));
        }
        throw err;
    }
    return ctx.bridge.getStatus();
}
export function configureBridge(ctx, input) {
    const patch = {};
    if (input.enabled !== undefined)
        patch.bridgeEnabled = input.enabled;
    if (input.osc !== undefined)
        patch.bridgeOsc = input.osc;
    if (input.oscPort !== undefined)
        patch.bridgeOscPort = input.oscPort;
    if (input.native !== undefined)
        patch.bridgeNative = input.native;
    if (input.nativePort !== undefined)
        patch.bridgeNativePort = input.nativePort;
    if (input.discovery !== undefined)
        patch.bridgeDiscovery = input.discovery;
    if (input.name !== undefined)
        patch.bridgeName = input.name.trim();
    if (input.advertiseHost !== undefined)
        patch.bridgeAdvertiseHost = input.advertiseHost.trim();
    if (input.serialMode !== undefined)
        patch.bridgeSerialMode = input.serialMode;
    if (input.bindAddress !== undefined)
        patch.bridgeBindAddress = input.bindAddress.trim();
    if (input.protectGlobal !== undefined)
        patch.bridgeProtectGlobal = input.protectGlobal;
    if (input.safesMode !== undefined)
        patch.bridgeSafesMode = input.safesMode;
    if (input.safesScope !== undefined)
        patch.bridgeSafesScope = input.safesScope;
    if (Object.keys(patch).length === 0) {
        throw new WingValueError(`Nothing to change: pass at least one of ${Object.keys(BRIDGE_CONFIGURE_SHAPE).join(", ")}.`);
    }
    return persist(ctx, patch);
}
/** What `wing_bridge_set_profiles` and the profile routes accept. */
export const BRIDGE_PROFILES_SHAPE = {
    mode: z
        .enum(["replace", "upsert", "remove"])
        .optional()
        .describe("replace (default): `profiles` becomes the whole list. upsert: add or update `profiles` by id. remove: delete the profiles whose id is in `ids`."),
    profiles: z.array(BridgeProfileSchema).optional(),
    ids: z.array(z.string()).optional(),
};
export function applyProfilesChange(current, mode, profiles = [], ids = []) {
    if (mode === "replace")
        return profiles;
    if (mode === "remove")
        return current.filter((p) => !ids.includes(p.id));
    const next = [...current];
    for (const profile of profiles) {
        const at = next.findIndex((p) => p.id === profile.id);
        if (at >= 0)
            next[at] = profile;
        else
            next.push(profile);
    }
    return next;
}
export function setBridgeProfiles(ctx, mode, profiles, ids) {
    if (mode === "remove" && !ids?.length)
        throw new WingValueError("remove needs `ids`.");
    if (mode !== "remove" && !profiles)
        throw new WingValueError(`${mode} needs \`profiles\`.`);
    return persist(ctx, { bridgeProfiles: applyProfilesChange(ctx.getConfig().bridgeProfiles, mode, profiles, ids) });
}
export function setBridgeSafes(ctx, mode, change) {
    const next = applySafesChange(ctx.getConfig().bridgeSafes, mode, change);
    return persist(ctx, { bridgeSafes: next });
}
//# sourceMappingURL=wing-bridge.js.map
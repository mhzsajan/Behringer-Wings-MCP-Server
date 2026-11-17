import { z } from "zod";
/**
 * One stage box plugged into a range of an AES50/StageConnect port, e.g. ports 9..16 of AES50-A are
 * a DL8's local inputs 1..8. Used to label patch exports with the physical connector a source is.
 */
export declare const WingBoxSchema: z.ZodObject<{
    range: z.ZodTuple<[z.ZodNumber, z.ZodNumber], null>;
    device: z.ZodString;
    model: z.ZodOptional<z.ZodString>;
    localPorts: z.ZodOptional<z.ZodTuple<[z.ZodNumber, z.ZodNumber], null>>;
    via: z.ZodOptional<z.ZodString>;
    hub: z.ZodOptional<z.ZodString>;
    pdf: z.ZodOptional<z.ZodBoolean>;
    outOffset: z.ZodOptional<z.ZodUnion<readonly [z.ZodLiteral<0>, z.ZodLiteral<8>, z.ZodLiteral<16>]>>;
    splitter: z.ZodOptional<z.ZodBoolean>;
    feed: z.ZodOptional<z.ZodObject<{
        group: z.ZodOptional<z.ZodString>;
        range: z.ZodTuple<[z.ZodNumber, z.ZodNumber], null>;
    }, z.core.$strip>>;
}, z.core.$strip>;
export type WingBox = z.infer<typeof WingBoxSchema>;
/** Keyed by console I/O group: "A", "B", "C" (AES50), "SC" (StageConnect), "LCL", ... */
export declare const WingBoxMapSchema: z.ZodRecord<z.ZodString, z.ZodArray<z.ZodObject<{
    range: z.ZodTuple<[z.ZodNumber, z.ZodNumber], null>;
    device: z.ZodString;
    model: z.ZodOptional<z.ZodString>;
    localPorts: z.ZodOptional<z.ZodTuple<[z.ZodNumber, z.ZodNumber], null>>;
    via: z.ZodOptional<z.ZodString>;
    hub: z.ZodOptional<z.ZodString>;
    pdf: z.ZodOptional<z.ZodBoolean>;
    outOffset: z.ZodOptional<z.ZodUnion<readonly [z.ZodLiteral<0>, z.ZodLiteral<8>, z.ZodLiteral<16>]>>;
    splitter: z.ZodOptional<z.ZodBoolean>;
    feed: z.ZodOptional<z.ZodObject<{
        group: z.ZodOptional<z.ZodString>;
        range: z.ZodTuple<[z.ZodNumber, z.ZodNumber], null>;
    }, z.core.$strip>>;
}, z.core.$strip>>>;
/** What a tool or route accepts when it writes a box map: bounded, while the persisted schema above stays lenient so an older saved map still loads. */
export declare const WingBoxMapInputSchema: z.ZodRecord<z.ZodString, z.ZodArray<z.ZodObject<{
    range: z.ZodTuple<[z.ZodNumber, z.ZodNumber], null>;
    model: z.ZodOptional<z.ZodString>;
    localPorts: z.ZodOptional<z.ZodTuple<[z.ZodNumber, z.ZodNumber], null>>;
    via: z.ZodOptional<z.ZodString>;
    hub: z.ZodOptional<z.ZodString>;
    pdf: z.ZodOptional<z.ZodBoolean>;
    outOffset: z.ZodOptional<z.ZodUnion<readonly [z.ZodLiteral<0>, z.ZodLiteral<8>, z.ZodLiteral<16>]>>;
    splitter: z.ZodOptional<z.ZodBoolean>;
    feed: z.ZodOptional<z.ZodObject<{
        group: z.ZodOptional<z.ZodString>;
        range: z.ZodTuple<[z.ZodNumber, z.ZodNumber], null>;
    }, z.core.$strip>>;
    device: z.ZodString;
}, z.core.$strip>>>;
export type WingBoxMap = z.infer<typeof WingBoxMapSchema>;
/** Strips a bridged client may not change — see wing-bridge-safes.ts. 1-based, as the console shows them. */
export declare const BridgeSafesSchema: z.ZodObject<{
    ch: z.ZodDefault<z.ZodArray<z.ZodNumber>>;
    aux: z.ZodDefault<z.ZodArray<z.ZodNumber>>;
    bus: z.ZodDefault<z.ZodArray<z.ZodNumber>>;
    main: z.ZodDefault<z.ZodArray<z.ZodNumber>>;
    mtx: z.ZodDefault<z.ZodArray<z.ZodNumber>>;
    dca: z.ZodDefault<z.ZodArray<z.ZodNumber>>;
}, z.core.$strip>;
export type BridgeSafes = z.infer<typeof BridgeSafesSchema>;
export declare function emptyBridgeSafes(): BridgeSafes;
/**
 * Rights for one device on the bridge (see wing-bridge-safes.ts, buildClientPolicy). Recognised by
 * every criterion given in `match` (IP, MAC from the server's ARP table, model from WING-Q's user
 * agent); with none given, every device — the most specific matching profile wins. Global safes
 * apply too, unless an "allow" profile turns `applyGlobal` off.
 * - mode "allow": only the strips listed in `allow` may be changed; everything else is read-only.
 *   `scope` "mix": an allowed bus/main/matrix entirely (it is the device's own mix) — its inserts may
 *   be switched and their FX's parameters set, not which FX is loaded nor its model, nor its own
 *   outgoing sends to matrices/buses/mains — only the mixing
 *   controls of the sends into it (level, on, pan, pre/post, pan links), and only fader/mute/pan of an
 *   allowed channel/aux/DCA, whose processing reaches every mix. "full": everything about them.
 * - mode "safes": `safes` are added to the global safes for this device.
 */
export declare const BridgeProfileSchema: z.ZodObject<{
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
}, z.core.$strip>;
export type BridgeProfile = z.infer<typeof BridgeProfileSchema>;
export declare const WingConfigSchema: z.ZodObject<{
    host: z.ZodString;
    oscPort: z.ZodDefault<z.ZodNumber>;
    discoveryPort: z.ZodDefault<z.ZodNumber>;
    meterTcpPort: z.ZodDefault<z.ZodNumber>;
    meterUdpPort: z.ZodDefault<z.ZodNumber>;
    warmCacheOnConnect: z.ZodDefault<z.ZodBoolean>;
    oscMirrorEnabled: z.ZodDefault<z.ZodBoolean>;
    oscMirrorHost: z.ZodDefault<z.ZodString>;
    oscMirrorPort: z.ZodDefault<z.ZodNumber>;
    showMode: z.ZodDefault<z.ZodBoolean>;
    boxMap: z.ZodDefault<z.ZodRecord<z.ZodString, z.ZodArray<z.ZodObject<{
        range: z.ZodTuple<[z.ZodNumber, z.ZodNumber], null>;
        device: z.ZodString;
        model: z.ZodOptional<z.ZodString>;
        localPorts: z.ZodOptional<z.ZodTuple<[z.ZodNumber, z.ZodNumber], null>>;
        via: z.ZodOptional<z.ZodString>;
        hub: z.ZodOptional<z.ZodString>;
        pdf: z.ZodOptional<z.ZodBoolean>;
        outOffset: z.ZodOptional<z.ZodUnion<readonly [z.ZodLiteral<0>, z.ZodLiteral<8>, z.ZodLiteral<16>]>>;
        splitter: z.ZodOptional<z.ZodBoolean>;
        feed: z.ZodOptional<z.ZodObject<{
            group: z.ZodOptional<z.ZodString>;
            range: z.ZodTuple<[z.ZodNumber, z.ZodNumber], null>;
        }, z.core.$strip>>;
    }, z.core.$strip>>>>;
    boxPresets: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodRecord<z.ZodString, z.ZodArray<z.ZodObject<{
        range: z.ZodTuple<[z.ZodNumber, z.ZodNumber], null>;
        device: z.ZodString;
        model: z.ZodOptional<z.ZodString>;
        localPorts: z.ZodOptional<z.ZodTuple<[z.ZodNumber, z.ZodNumber], null>>;
        via: z.ZodOptional<z.ZodString>;
        hub: z.ZodOptional<z.ZodString>;
        pdf: z.ZodOptional<z.ZodBoolean>;
        outOffset: z.ZodOptional<z.ZodUnion<readonly [z.ZodLiteral<0>, z.ZodLiteral<8>, z.ZodLiteral<16>]>>;
        splitter: z.ZodOptional<z.ZodBoolean>;
        feed: z.ZodOptional<z.ZodObject<{
            group: z.ZodOptional<z.ZodString>;
            range: z.ZodTuple<[z.ZodNumber, z.ZodNumber], null>;
        }, z.core.$strip>>;
    }, z.core.$strip>>>>>;
    bridgeEnabled: z.ZodDefault<z.ZodBoolean>;
    bridgeOsc: z.ZodDefault<z.ZodBoolean>;
    bridgeNative: z.ZodDefault<z.ZodBoolean>;
    bridgeOscPort: z.ZodDefault<z.ZodNumber>;
    bridgeNativePort: z.ZodDefault<z.ZodNumber>;
    bridgeDiscovery: z.ZodDefault<z.ZodBoolean>;
    bridgeBindAddress: z.ZodDefault<z.ZodString>;
    bridgeName: z.ZodDefault<z.ZodString>;
    bridgeAdvertiseHost: z.ZodDefault<z.ZodString>;
    bridgeSerialMode: z.ZodDefault<z.ZodEnum<{
        derived: "derived";
        real: "real";
    }>>;
    bridgeProtectGlobal: z.ZodDefault<z.ZodBoolean>;
    bridgeSafes: z.ZodDefault<z.ZodObject<{
        ch: z.ZodDefault<z.ZodArray<z.ZodNumber>>;
        aux: z.ZodDefault<z.ZodArray<z.ZodNumber>>;
        bus: z.ZodDefault<z.ZodArray<z.ZodNumber>>;
        main: z.ZodDefault<z.ZodArray<z.ZodNumber>>;
        mtx: z.ZodDefault<z.ZodArray<z.ZodNumber>>;
        dca: z.ZodDefault<z.ZodArray<z.ZodNumber>>;
    }, z.core.$strip>>;
    bridgeSafesMode: z.ZodDefault<z.ZodEnum<{
        blacklist: "blacklist";
        whitelist: "whitelist";
    }>>;
    bridgeSafesScope: z.ZodDefault<z.ZodEnum<{
        full: "full";
        mix: "mix";
    }>>;
    bridgeProfiles: z.ZodDefault<z.ZodArray<z.ZodObject<{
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
}, z.core.$strip>;
export type WingConfig = z.infer<typeof WingConfigSchema>;
export declare function wingConfigJsonSchema(): object;
/**
 * Builds the default config from process.env, used only:
 * - on first boot (nothing persisted yet in the config store), and
 * - as a fallback if `configStore.get()` returns nothing.
 * Once persisted, the dashboard/config store is the source of truth.
 */
export declare function defaultWingConfigFromEnv(): WingConfig;
/** The bridge fields at their defaults — for building a full WingConfig by hand (tests, fixtures). */
export declare function bridgeConfigDefaults(): Pick<WingConfig, Extract<keyof WingConfig, `bridge${string}`>>;

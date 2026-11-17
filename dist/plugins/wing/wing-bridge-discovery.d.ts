import { type NetworkInterfaceInfo } from "node:os";
import { type WingDiscoveryResult } from "./wing-discovery.js";
export declare const DISCOVERY_QUERY = "WING?";
/** Strips an IPv4-mapped IPv6 prefix ("::ffff:192.168.1.5"), as sockets report peers on a dual stack. */
export declare function plainIpv4(address: string): string;
/**
 * The local address to put in a reply to `requesterIp`: the IPv4 address of the interface whose
 * subnet contains the requester (the one it can reach us on), else the first external IPv4 address.
 * The console replies with its own address; a tablet connects to whatever address the reply names.
 */
export declare function pickAdvertiseAddress(requesterIp: string, interfaces: NodeJS.Dict<NetworkInterfaceInfo[]>): string | null;
/**
 * The discovery reply `WING,<ip>,<name>,<model>,<serial>,<firmware>`. Fields are comma-separated with
 * no quoting, so commas are removed from every field — a parser that splits on "," (ours does, see
 * wing-discovery.ts) would otherwise drop the reply.
 */
export declare function formatDiscoveryReply(identity: WingDiscoveryResult): string;
/**
 * A serial that is not the console's own: apps may merge two discovery entries with the same serial
 * (libwing dedupes on ip + serial) and then connect to the wrong one.
 */
export declare function deriveSerial(serial: string, suffix: string): string;
export declare function isDiscoveryQuery(datagram: Buffer): boolean;
export interface DiscoveryResponderOptions {
    /** UDP port to answer on: the console's own (2222), since apps broadcast there. */
    port: number;
    consoleHost: string;
    consoleDiscoveryPort: number;
    /** Advertised name; empty means "<console name>-BR". */
    name: string;
    /** Address put in the reply; empty means the interface facing each requester. */
    advertiseHost: string;
    serialMode: "derived" | "real";
}
export interface DiscoveryResponderStatus {
    listening: boolean;
    port: number;
    queries: number;
    lastQueryFrom: string | null;
    identity: WingDiscoveryResult | null;
    advertised: {
        name: string;
        serial: string;
    } | null;
    lastError: string | null;
}
/**
 * Answers `WING?` on UDP as the console would, with this server's address, so tablet apps list the
 * bridge. Model and firmware are the real console's (read with a unicast WING? to it, refreshed
 * every few minutes); name and serial are the bridge's own, so an app keeps the two entries apart.
 * Binds every interface: a socket bound to one address does not receive broadcasts on Linux.
 */
export declare class WingDiscoveryResponder {
    private readonly opts;
    private socket;
    private identity;
    private refreshTimer;
    private queries;
    private lastQueryFrom;
    private lastError;
    constructor(opts: DiscoveryResponderOptions);
    start(): Promise<void>;
    get port(): number;
    close(): Promise<void>;
    /** Sends from the responder's socket (UDP 2222, the console's own source port). False if closed. */
    send(packet: Buffer, port: number, address: string): boolean;
    /** What this responder answers with, or null until the console's identity is known. */
    advertised(): {
        name: string;
        serial: string;
    } | null;
    /**
     * True for a discovery result that is this bridge answering, not a console. The name is compared
     * too: with serialMode "real" the serial alone would also match the console itself.
     */
    isOwnReply(result: WingDiscoveryResult): boolean;
    getStatus(): DiscoveryResponderStatus;
    private refreshIdentity;
    private onMessage;
}

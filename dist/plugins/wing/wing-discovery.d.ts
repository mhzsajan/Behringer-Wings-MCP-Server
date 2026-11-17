export interface WingDiscoveryResult {
    ip: string;
    name: string;
    model: string;
    serial: string;
    firmware: string;
}
export interface WingDiscoveryOptions {
    timeoutMs?: number;
    broadcastAddress?: string;
    port?: number;
}
/**
 * Broadcasts a WING discovery query and collects replies for `opts.timeoutMs`. Always resolves
 * (never rejects) — zero consoles responding (e.g. broadcast blocked on this LAN) is a normal
 * outcome, not an error.
 */
export declare function discoverWingConsoles(opts?: WingDiscoveryOptions): Promise<WingDiscoveryResult[]>;

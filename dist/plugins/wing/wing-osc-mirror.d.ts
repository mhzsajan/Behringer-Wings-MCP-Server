import type { OscArgument } from "osc";
import type { WingPluginContext } from "./wing-plugin.js";
export interface OscMirrorConfig {
    enabled: boolean;
    host: string;
    port: number;
}
export interface OscMirrorStatus extends OscMirrorConfig {
    messagesSent: number;
    bytesSent: number;
    lastError: string | null;
}
/**
 * Raw UDP tap for the WING control plane and meter stream: when enabled, re-sends every OSC
 * message `WingOscClient` receives from the console (re-encoded from its parsed form) and every
 * binary packet `WingMeterClient` receives (forwarded as the exact bytes received) to a configured
 * host:port — byte-for-byte, unfiltered. Lets a second app (another OSC-aware tool, a protocol
 * logger, a bridge into a different control surface) observe live console traffic without opening
 * its own connection to the console. Deliberately one-directional (console -> mirror target only,
 * see wing-plugin.ts's connectClients/disconnectClients for the "receives" side this hooks into) —
 * nothing this server sends to the console is mirrored, since the roadmap scope is limited to what
 * ctx.client/ctx.meterClient *receive*.
 *
 * One instance is owned by WingPlugin for the whole process lifetime (see WingPluginContext.oscMirror)
 * and stays wired to whichever client/meterClient instance is currently connected, so it survives a
 * host change / reconnect without needing to be reconfigured. A send failure is recorded in
 * `lastError` and dropped — never thrown into the console-traffic callback path that calls
 * mirrorOscMessage/mirrorRawBuffer.
 */
export declare class WingOscMirror {
    private config;
    private socket;
    private messagesSent;
    private bytesSent;
    private lastError;
    getStatus(): OscMirrorStatus;
    configure(next: Partial<OscMirrorConfig>): OscMirrorStatus;
    /** Re-encodes and forwards one OSC message received from the console. No-op while disabled. */
    mirrorOscMessage(address: string, args: OscArgument[]): void;
    /** Forwards one raw meter-stream UDP packet exactly as received. No-op while disabled. */
    mirrorRawBuffer(buf: Buffer): void;
    /** Releases the mirror's own outbound socket — call on plugin shutdown. */
    close(): void;
    private send;
    private ensureSocket;
    private closeSocket;
}
export declare function getOscMirrorStatus(ctx: WingPluginContext): OscMirrorStatus;
/**
 * Applies a change to the running mirror and saves it into the plugin config. Saving matters: the
 * next setConfig() from anywhere (the dashboard, another tool) re-applies the persisted mirror
 * fields, so a change made only on the live instance was silently reverted then, and lost on restart.
 */
export declare function configureOscMirror(ctx: WingPluginContext, opts: Partial<OscMirrorConfig>): Promise<OscMirrorStatus>;

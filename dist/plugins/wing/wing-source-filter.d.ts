/**
 * Which source addresses may speak for the console on the OSC socket.
 *
 * It is bound on every interface and used to accept a datagram from anyone: a host on the same LAN
 * could inject a fake "OK" ack for a write or poison the state cache with invented values. OSC has
 * no request ids or authentication to lean on, so the source address is the one thing to check —
 * and a reliable one here, since every datagram it expects answers a request this server sent, and
 * so comes back through the same NAT mapping with the console's address. (The meter socket checks a
 * random report id instead; see wing-meter-client.ts.)
 */
export type ConsoleSources = ReadonlySet<string> | null;
/** "::ffff:192.168.1.50" and "192.168.1.50" are the same IPv4 sender. */
export declare function normalizeAddress(address: string): string;
/**
 * The console's IPv4 addresses (the socket is udp4). `null` — no filtering — when a hostname does
 * not resolve right now: being unable to resolve must not make the server deaf to a console that
 * is answering. The warning says so.
 */
export declare function resolveConsoleSources(host: string): Promise<ConsoleSources>;
export declare function isFromConsole(sources: ConsoleSources, address: string | undefined): boolean;
/** Logs the first datagram dropped from each foreign source, so a NAT/multi-homing setup is diagnosable. */
export declare function createDropReporter(label: string, host: string): (address: string | undefined) => void;

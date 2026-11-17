import dns from "node:dns";
import net from "node:net";
/** "::ffff:192.168.1.50" and "192.168.1.50" are the same IPv4 sender. */
export function normalizeAddress(address) {
    return address.startsWith("::ffff:") ? address.slice("::ffff:".length) : address;
}
/**
 * The console's IPv4 addresses (the socket is udp4). `null` — no filtering — when a hostname does
 * not resolve right now: being unable to resolve must not make the server deaf to a console that
 * is answering. The warning says so.
 */
export async function resolveConsoleSources(host) {
    if (!host)
        return null;
    if (net.isIP(host))
        return new Set([normalizeAddress(host)]);
    try {
        const addresses = await dns.promises.lookup(host, { all: true, family: 4 });
        return new Set(addresses.map((entry) => normalizeAddress(entry.address)));
    }
    catch (err) {
        console.warn(`[wing] could not resolve ${host}; accepting UDP from any source until it does:`, err);
        return null;
    }
}
export function isFromConsole(sources, address) {
    if (sources === null)
        return true;
    return address !== undefined && sources.has(normalizeAddress(address));
}
/** Logs the first datagram dropped from each foreign source, so a NAT/multi-homing setup is diagnosable. */
export function createDropReporter(label, host) {
    const reported = new Set();
    return (address) => {
        const key = address ?? "unknown";
        if (reported.has(key) || reported.size >= 20)
            return;
        reported.add(key);
        console.warn(`[${label}] ignoring UDP from ${key}: not the console (${host})`);
    };
}
//# sourceMappingURL=wing-source-filter.js.map
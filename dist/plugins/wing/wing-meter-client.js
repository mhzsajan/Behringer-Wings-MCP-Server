// TCP:2222 control + UDP level-meter stream client for a WING console's binary metering protocol.
// Completely separate from the OSC control plane (see wing-osc-client.ts, owned by another module).
import { EventEmitter } from "node:events";
import net from "node:net";
import dgram from "node:dgram";
import crypto from "node:crypto";
import { encodeChannelSelect, encodeMeterCollection, encodeReportId, encodeUdpPortAnnouncement, escapeBytes, flattenRequests, meterGroupWordCount, parseMeterUdpPacket, WingChannelDemuxer, } from "./wing-meter-protocol.js";
const METER_CHANNEL_ID = 3;
const DEFAULT_TCP_PORT = 2222;
const DEFAULT_UDP_LISTEN_PORT = 14135;
const DEFAULT_KEEPALIVE_INTERVAL_MS = 3000;
const RECONNECT_CAP_MS = 10000;
const RECONNECT_JITTER_MS = 250;
// A connection that gets torn down again within this window doesn't count as "recovered" — the
// backoff keeps escalating instead of resetting to zero on every fresh TCP connect. Without this,
// a console that accepts the TCP connection but immediately resets it (observed in practice after
// the console was left holding several stale metering sessions from prior ungraceful disconnects)
// causes an unthrottled ~1s reconnect storm instead of backing off.
const RECONNECT_STABLE_AFTER_MS = 3000;
export function meterGroupKey(group) {
    return group.index === undefined ? group.type : `${group.type}:${group.index}`;
}
/**
 * Groups whose word count the spec gives but nothing here has verified on hardware go last, so a
 * wrong count can only shift what follows them — never the server's own (base) groups.
 */
const UNVERIFIED_SIZE_GROUPS = new Set(["source", "output", "monitor", "fx"]);
export class WingMeterClient extends EventEmitter {
    host;
    tcpPort;
    udpListenPort;
    keepaliveIntervalMs;
    tcpSocket = null;
    udpSocket = null;
    demuxer = new WingChannelDemuxer();
    reportId = null;
    flattenedGroups = [];
    lastRequests = null;
    /** Requested on top of the base subscription for someone else (the tablet bridge's meter fan-out). */
    extraGroups = [];
    /** What was asked for, kept so groups waiting on `ioSizes` join once the sizes are known. */
    requestedExtras = [];
    ioSizes = null;
    layout = new Map();
    keepaliveTimer = null;
    reconnectTimer = null;
    reconnectStableTimer = null;
    reconnectAttempts = 0;
    status = "disconnected";
    // Diagnostic counters (see WingMeterDiagnostics). Deliberately simple and allocation-free: they
    // are read only on demand, never per-frame (metering runs at ~20 Hz per group).
    diagRawPackets = 0;
    diagSnapshots = 0;
    diagLastRawAt = null;
    diagLastSnapshotAt = null;
    diagLastError = null;
    explicitlyDisconnected = false;
    connecting = null;
    constructor(opts) {
        super();
        this.host = opts.host;
        this.tcpPort = opts.tcpPort ?? DEFAULT_TCP_PORT;
        this.udpListenPort = opts.udpListenPort ?? DEFAULT_UDP_LISTEN_PORT;
        this.keepaliveIntervalMs = opts.keepaliveIntervalMs ?? DEFAULT_KEEPALIVE_INTERVAL_MS;
    }
    async connect() {
        if (this.connecting) {
            return this.connecting;
        }
        this.explicitlyDisconnected = false;
        const promise = this.doConnect();
        this.connecting = promise.finally(() => {
            this.connecting = null;
        });
        return this.connecting;
    }
    async doConnect() {
        // Carries no state across connections: a stream that dropped mid-escape-sequence would
        // otherwise make the first byte of this one look like a channel selector.
        this.demuxer.reset();
        // Bind the local UDP listen port FIRST. The console only has a small pool of metering sessions
        // (see RECONNECT_STABLE_AFTER_MS), and every TCP connect selects meter channel 3. If the UDP
        // port is already taken — the live failure was two identical server instances both launched
        // against the same config, one of which could never bind :14135 — the old order opened a fresh
        // TCP session before discovering that, then leaked it on bind failure. Each retry leaked
        // another session until the console started resetting new connections, and the instance that
        // DID bind the port stopped receiving frames. Failing here means a port conflict never costs a
        // console session at all; bindUdpSocket() short-circuits on subsequent reconnects while the
        // socket is still valid, so this is only paid once.
        await this.bindUdpSocket();
        await this.connectTcp();
        const socket = this.tcpSocket;
        if (!socket) {
            // connectTcp() resolves on "connect", but handleTcpClosed() nulls tcpSocket on "close" — and
            // a console that accepts the connection then immediately resets it is the documented case
            // (see RECONNECT_STABLE_AFTER_MS above). Asserting non-null here surfaced that as an opaque
            // TypeError; reconnectNow() catches this and backs off like any other connection failure.
            this.noteError("WING meter TCP connection closed before the metering channel could be selected");
            throw new Error("WING meter TCP connection closed before the metering channel could be selected");
        }
        socket.write(encodeChannelSelect(METER_CHANNEL_ID));
        this.writeChannelPayload(encodeUdpPortAnnouncement(this.udpListenPort));
        this.clearReconnectStableTimer();
        this.reconnectStableTimer = setTimeout(() => {
            this.reconnectStableTimer = null;
            this.reconnectAttempts = 0;
        }, RECONNECT_STABLE_AFTER_MS);
        this.setStatus("connected");
    }
    noteError(err) {
        this.diagLastError = err instanceof Error ? err.message : String(err);
    }
    setStatus(status) {
        if (this.status === status)
            return;
        this.status = status;
        this.emit("status", status);
    }
    /** See `WingMeterDiagnostics`. Read-only; safe to call at any time, including before connect(). */
    getDiagnostics() {
        return {
            status: this.status,
            host: this.host,
            tcpPort: this.tcpPort,
            udpPort: this.udpListenPort,
            tcpConnected: this.tcpSocket !== null,
            udpListening: this.udpSocket !== null,
            subscribedGroupCount: this.getSubscribedGroups().length,
            reportId: this.reportId,
            rawPacketsReceived: this.diagRawPackets,
            snapshotsEmitted: this.diagSnapshots,
            lastRawPacketAt: this.diagLastRawAt,
            lastSnapshotAt: this.diagLastSnapshotAt,
            lastError: this.diagLastError,
        };
    }
    clearReconnectStableTimer() {
        if (this.reconnectStableTimer) {
            clearTimeout(this.reconnectStableTimer);
            this.reconnectStableTimer = null;
        }
    }
    connectTcp() {
        return new Promise((resolve, reject) => {
            const socket = new net.Socket();
            let settled = false;
            socket.once("connect", () => {
                settled = true;
                this.tcpSocket = socket;
                resolve();
            });
            socket.on("error", (err) => {
                this.noteError(err);
                this.emit("error", err instanceof Error ? err : new Error(String(err)));
                if (!settled) {
                    settled = true;
                    reject(err);
                }
            });
            socket.on("close", () => {
                this.handleTcpClosed();
            });
            socket.on("data", (chunk) => {
                // Nothing meaningful is expected back on the meter control channel today, but the stream
                // must still be consumed (and correctly de-escaped/demuxed) to avoid backpressure stalls.
                this.demuxer.feed(chunk, () => {
                    /* no-op */
                });
            });
            socket.connect(this.tcpPort, this.host);
        });
    }
    bindUdpSocket() {
        if (this.udpSocket) {
            return Promise.resolve();
        }
        return new Promise((resolve, reject) => {
            const socket = dgram.createSocket("udp4");
            let settled = false;
            socket.on("error", (err) => {
                this.noteError(err);
                this.emit("error", err instanceof Error ? err : new Error(String(err)));
                if (!settled) {
                    settled = true;
                    // A socket that failed to bind holds a handle until closed. Without this, every failed
                    // bind on a fixed port leaked a dgram socket as well as the TCP session (the latter now
                    // never opened until the bind succeeds — see doConnect()).
                    try {
                        socket.close();
                    }
                    catch {
                        // Never bound (or already closing): nothing to release.
                    }
                    reject(err);
                    return;
                }
                this.handleUdpFailure(socket);
            });
            // Deliberately not filtered by source address, unlike the OSC socket: frames arrive on a port
            // the console pushes to, which under Docker Desktop's port forwarding shows up as coming from
            // the VM's gateway rather than the console. A frame is only accepted when it carries the random
            // 32-bit report id of the current subscription (handleUdpMessage), which already rules out
            // blind injection from elsewhere on the network.
            socket.on("message", (msg) => {
                this.handleUdpMessage(msg);
            });
            socket.bind(this.udpListenPort, () => {
                settled = true;
                this.udpSocket = socket;
                resolve();
            });
        });
    }
    /**
     * An error on the UDP socket *after* a successful bind used to be emitted and then ignored. That
     * left a dead socket in place — and `bindUdpSocket()` short-circuits whenever `udpSocket` is
     * non-null (deliberately, so a reconnect doesn't hit EADDRINUSE on the fixed listen port), so it
     * was treated as valid forever: the TCP side stayed up, the status stayed "connected",
     * getHealth() kept reporting HEALTHY, and not one further meter frame ever arrived. Dropping the
     * socket and tearing down TCP routes recovery through the reconnect path, which re-binds.
     */
    handleUdpFailure(socket) {
        if (this.udpSocket !== socket) {
            return;
        }
        this.udpSocket = null;
        try {
            socket.close();
        }
        catch {
            // Already closing or never bound — nothing left to release.
        }
        if (this.explicitlyDisconnected) {
            return;
        }
        const tcp = this.tcpSocket;
        if (tcp) {
            // "close" -> handleTcpClosed(), which emits the status change and schedules the reconnect.
            tcp.destroy();
        }
        else {
            this.scheduleReconnect();
        }
    }
    handleUdpMessage(msg) {
        this.diagRawPackets++;
        this.diagLastRawAt = Date.now();
        this.emit("raw", msg);
        try {
            // Extra groups only ever follow the base ones, so the base parse reads the same words either way.
            const snapshot = parseMeterUdpPacket(msg, this.flattenedGroups);
            if (snapshot !== null && this.reportId !== null && snapshot.reportId === this.reportId) {
                this.diagSnapshots++;
                this.diagLastSnapshotAt = snapshot.receivedAt;
                this.emit("snapshot", snapshot);
                if (this.listenerCount("frame") > 0) {
                    this.emit("frame", { reportId: this.reportId, receivedAt: snapshot.receivedAt, packet: msg, layout: this.layout });
                }
            }
            // Non-null snapshots with a stale reportId (leftover from a previous subscription) are
            // silently dropped — expected during resubscribe races, not worth logging.
        }
        catch (err) {
            this.noteError(err);
            console.error("wing-meter-client: error handling UDP meter message:", err);
        }
    }
    async subscribe(requests) {
        this.lastRequests = requests;
        this.flattenedGroups = flattenRequests(requests);
        // A new id every time, deliberately. handleUdpMessage() drops packets whose report id is not
        // the current one, which is the only guard against decoding an in-flight packet from the
        // previous subscription against the new `flattenedGroups` — positional decoding would turn it
        // into plausible-looking levels attributed to the wrong strips. Reusing the id made that guard
        // dead code: the id never changed, so a stale packet always matched.
        this.reportId = crypto.randomInt(0, 2 ** 32);
        this.writeSubscription();
        this.startKeepalive();
    }
    /**
     * Adds meter groups to the subscription on behalf of someone else, after the base groups given to
     * subscribe(). Groups the base already has are not requested twice. A change resubscribes (new
     * report id), so callers should debounce; an unchanged set is a no-op. Kept across reconnects.
     */
    setExtraRequests(extra) {
        this.requestedExtras = extra;
        const base = new Set(this.flattenedGroups.map(meterGroupKey));
        const seen = new Set();
        const next = flattenRequests(extra)
            .filter((group) => {
            const key = meterGroupKey(group);
            if (base.has(key) || seen.has(key))
                return false;
            // A group whose size is unknown would shift every word after it: wait for setIoSizes().
            if (meterGroupWordCount(group, this.ioSizes) === null)
                return false;
            seen.add(key);
            return true;
        })
            .sort((a, b) => Number(UNVERIFIED_SIZE_GROUPS.has(a.type)) - Number(UNVERIFIED_SIZE_GROUPS.has(b.type)));
        if (next.map(meterGroupKey).join(" ") === this.extraGroups.map(meterGroupKey).join(" ")) {
            return;
        }
        this.extraGroups = next;
        if (this.lastRequests) {
            void this.subscribe(this.lastRequests);
        }
    }
    /** Sizes of the I/O groups, which `source` and `output` meters depend on (see meterGroupWordCount). */
    setIoSizes(sizes) {
        this.ioSizes = sizes;
        // Recomputed from what was asked: groups that waited on the sizes join, and a resubscribe
        // rebuilds the layout with the new sizes.
        this.extraGroups = [];
        this.setExtraRequests(this.requestedExtras);
    }
    getIoSizes() {
        return this.ioSizes;
    }
    /** Every group on the wire, in packet order: the base subscription, then the extras. */
    getSubscribedGroups() {
        return [...this.flattenedGroups, ...this.extraGroups];
    }
    writeSubscription() {
        const groups = this.getSubscribedGroups();
        this.layout = new Map();
        let offset = 0;
        for (const group of groups) {
            const wordCount = meterGroupWordCount(group, this.ioSizes) ?? 0;
            this.layout.set(meterGroupKey(group), { offset, wordCount });
            offset += wordCount;
        }
        if (!this.tcpSocket || this.reportId === null) {
            return;
        }
        this.writeChannelPayload(encodeReportId(this.reportId));
        this.writeChannelPayload(encodeMeterCollection(regroup(groups)));
    }
    writeChannelPayload(payload) {
        if (!this.tcpSocket) {
            return;
        }
        this.tcpSocket.write(escapeBytes(payload));
    }
    startKeepalive() {
        this.stopKeepalive();
        this.keepaliveTimer = setInterval(() => {
            if (this.reportId !== null) {
                this.writeChannelPayload(encodeReportId(this.reportId));
            }
        }, this.keepaliveIntervalMs);
    }
    stopKeepalive() {
        if (this.keepaliveTimer) {
            clearInterval(this.keepaliveTimer);
            this.keepaliveTimer = null;
        }
    }
    async unsubscribe() {
        this.stopKeepalive();
        this.lastRequests = null;
        this.flattenedGroups = [];
        this.reportId = null;
    }
    async disconnect() {
        this.explicitlyDisconnected = true;
        this.clearReconnectTimer();
        this.clearReconnectStableTimer();
        this.stopKeepalive();
        this.setStatus("disconnected");
        this.lastRequests = null;
        this.flattenedGroups = [];
        this.reportId = null;
        await this.closeSockets();
    }
    async closeSockets() {
        const tcp = this.tcpSocket;
        this.tcpSocket = null;
        if (tcp) {
            await new Promise((resolve) => {
                tcp.once("close", () => resolve());
                tcp.destroy();
            });
        }
        const udp = this.udpSocket;
        this.udpSocket = null;
        if (udp) {
            await new Promise((resolve) => {
                udp.close(() => resolve());
            });
        }
    }
    handleTcpClosed() {
        // Node never re-emits "close" for a socket that's already closed/destroyed — closeSockets()
        // awaits exactly that event, so leaving `tcpSocket` pointing at this now-dead socket would make
        // a disconnect() called during the "disconnected"/reconnecting window hang forever.
        this.tcpSocket = null;
        if (this.explicitlyDisconnected) {
            return;
        }
        this.clearReconnectStableTimer();
        this.stopKeepalive();
        this.setStatus("disconnected");
        this.scheduleReconnect();
    }
    clearReconnectTimer() {
        if (this.reconnectTimer) {
            clearTimeout(this.reconnectTimer);
            this.reconnectTimer = null;
        }
    }
    scheduleReconnect() {
        if (this.explicitlyDisconnected || this.reconnectTimer) {
            return;
        }
        const attempt = this.reconnectAttempts++;
        const delay = Math.min(RECONNECT_CAP_MS, 1000 * 2 ** attempt) + Math.random() * RECONNECT_JITTER_MS;
        this.reconnectTimer = setTimeout(() => {
            this.reconnectTimer = null;
            void this.reconnectNow();
        }, delay);
    }
    async reconnectNow() {
        if (this.explicitlyDisconnected) {
            return;
        }
        this.setStatus("reconnecting");
        try {
            await this.connect();
            if (this.lastRequests) {
                await this.subscribe(this.lastRequests);
            }
        }
        catch (err) {
            this.noteError(err);
            this.emit("error", err instanceof Error ? err : new Error(String(err)));
            this.scheduleReconnect();
        }
    }
}
/** Back to requests, merging runs of one type, so the base collection encodes exactly as it always has. */
function regroup(groups) {
    const requests = [];
    for (const group of groups) {
        const last = requests[requests.length - 1];
        if (group.index === undefined) {
            requests.push({ type: group.type });
        }
        else if (last && last.type === group.type && last.indices) {
            last.indices.push(group.index);
        }
        else {
            requests.push({ type: group.type, indices: [group.index] });
        }
    }
    return requests;
}
//# sourceMappingURL=wing-meter-client.js.map
// Regressions for the live "meter client connected but no frames" diagnosis.
//
// 1. getDiagnostics() must describe the transport truthfully so wing_level_watch can fail with the
//    real state instead of a guessed "is the meter client connected?".
// 2. A local UDP listen-port conflict (two identical server instances both using :14135) must fail
//    BEFORE opening a TCP meter session — otherwise each reconnect leaks a console metering session
//    until the console starts resetting new connections.
import { expect } from "chai";
import dgram from "node:dgram";
import net from "node:net";
import { WingMeterClient } from "../../../src/plugins/wing/wing-meter-client.js";
import { WingMeterSimulator } from "./wing-meter-simulator.js";

async function waitFor(condition: () => boolean, timeoutMs = 3000, intervalMs = 20): Promise<void> {
  const start = Date.now();
  while (!condition()) {
    if (Date.now() - start > timeoutMs) throw new Error(`waitFor: condition not met within ${timeoutMs}ms`);
    await new Promise((resolve) => setTimeout(resolve, intervalMs));
  }
}

let nextUdpPort = 27800 + Math.floor(Math.random() * 1500);

describe("WingMeterClient diagnostics", () => {
  let simulator: WingMeterSimulator;
  let client: WingMeterClient | null = null;

  afterEach(async () => {
    if (client) {
      await client.disconnect();
      client = null;
    }
    await simulator?.stop();
  });

  it("reports connected state, subscription size and real packet counters", async () => {
    simulator = new WingMeterSimulator({ keepaliveTimeoutMs: 5000, meterIntervalMs: 30 });
    const { tcpPort } = await simulator.start();
    const c = new WingMeterClient({ host: "127.0.0.1", tcpPort, udpListenPort: nextUdpPort++, keepaliveIntervalMs: 200 });
    c.on("error", () => undefined);
    client = c;

    expect(c.getDiagnostics().status).to.equal("disconnected");

    await c.connect();
    await c.subscribe([{ type: "main", indices: [1] }]);
    await waitFor(() => c.getDiagnostics().snapshotsEmitted > 0);

    const d = c.getDiagnostics();
    expect(d.status).to.equal("connected");
    expect(d.tcpConnected).to.equal(true);
    expect(d.udpListening).to.equal(true);
    expect(d.subscribedGroupCount).to.equal(1);
    expect(d.reportId).to.be.a("number");
    expect(d.rawPacketsReceived).to.be.greaterThan(0);
    expect(d.snapshotsEmitted).to.be.greaterThan(0);
    expect(d.lastRawPacketAt).to.be.a("number");
    expect(d.lastSnapshotAt).to.be.a("number");
    expect(d.lastError).to.equal(null);

    await c.disconnect();
    client = null;
    const after = c.getDiagnostics();
    expect(after.status).to.equal("disconnected");
    expect(after.tcpConnected).to.equal(false);
    expect(after.udpListening).to.equal(false);
  });

  it("fails a UDP port conflict before consuming a console meter session", async () => {
    const conflictPort = nextUdpPort++;
    // Another instance already owns the fixed UDP listen port. Bind the blocker on the wildcard
    // address: on Windows a socket on 127.0.0.1:port does NOT conflict with a wildcard bind to the
    // same port, while a second wildcard bind does (EADDRINUSE) — which is exactly the real case of
    // two server instances both announcing :14135.
    const blocker = dgram.createSocket("udp4");
    await new Promise<void>((resolve) => blocker.bind(conflictPort, resolve));

    // A fake console that records whether a meter TCP session was ever opened.
    let consoleConnections = 0;
    const fakeConsole = net.createServer(() => {
      consoleConnections++;
    });
    await new Promise<void>((resolve) => fakeConsole.listen(0, "127.0.0.1", resolve));
    const fakePort = (fakeConsole.address() as { port: number }).port;

    const c = new WingMeterClient({ host: "127.0.0.1", tcpPort: fakePort, udpListenPort: conflictPort });
    c.on("error", () => undefined);
    client = c;

    try {
      let rejected = false;
      try {
        await c.connect();
      } catch {
        rejected = true;
      }
      expect(rejected, "connect() should reject when the UDP listen port is taken").to.equal(true);
      expect(consoleConnections, "a port conflict must not open a console metering session").to.equal(0);
      const d = c.getDiagnostics();
      expect(d.status).to.equal("disconnected");
      expect(d.udpListening).to.equal(false);
      expect(d.tcpConnected).to.equal(false);
      expect(String(d.lastError)).to.match(/EADDRINUSE|already in use/i);
    } finally {
      await c.disconnect();
      client = null;
      await new Promise<void>((resolve) => fakeConsole.close(() => resolve()));
      await new Promise<void>((resolve) => blocker.close(() => resolve()));
    }
  });
});

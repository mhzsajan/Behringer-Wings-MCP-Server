// WING silently ignores integer (",i")-tagged numeric OSC arguments. `set()` and, through it,
// `toggle()` must therefore always send numbers with an explicit "f" tag — whole numbers included,
// such as the `-1` a toggle writes. These tests capture the actual datagram the client emits, so
// they fail if the type tag ever regresses to the old Number.isInteger heuristic.

import { expect } from "chai";
import osc from "osc";
import type { OscArgument, UDPPort } from "osc";
import { WingOscClient } from "../../../src/plugins/wing/wing-osc-client.js";

interface Received {
  address: string;
  args: { type: string; value: unknown }[];
}

/** Polls `condition` instead of sleeping a fixed amount — UDP delivery is async. */
async function waitFor(condition: () => boolean, timeoutMs = 1500): Promise<void> {
  const start = Date.now();
  while (!condition()) {
    if (Date.now() - start > timeoutMs) {
      throw new Error(`waitFor: condition not met within ${timeoutMs}ms`);
    }
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
}

/** A bare OSC listener to observe exactly what the client puts on the wire. */
async function startReceiver(): Promise<{ port: UDPPort; received: Received[]; oscPort: number }> {
  const received: Received[] = [];
  const port = new osc.UDPPort({ localAddress: "127.0.0.1", localPort: 0, metadata: true });
  await new Promise<void>((resolve, reject) => {
    port.once("ready", resolve);
    port.once("error", reject);
    port.on("message", (msg) => {
      const args = (Array.isArray(msg.args) ? msg.args : msg.args == null ? [] : [msg.args]) as OscArgument[];
      received.push({ address: msg.address, args: args.map((a) => ({ type: a.type, value: a.value })) });
    });
    port.open();
  });
  return { port, received, oscPort: port.socket?.address().port ?? 0 };
}

describe("WingOscClient numeric SET type tags", () => {
  let receiver: UDPPort;
  let received: Received[];
  let client: WingOscClient;

  beforeEach(async () => {
    const started = await startReceiver();
    receiver = started.port;
    received = started.received;
    client = new WingOscClient({ host: "127.0.0.1", port: started.oscPort });
    await client.connect();
  });

  afterEach(async () => {
    await client.close();
    receiver.close();
  });

  it("sends a whole number with an explicit float (,f) tag", async () => {
    await client.set("/ch/1/fdr", -20);
    await waitFor(() => received.length === 1);
    expect(received[0].address).to.equal("/ch/1/fdr");
    expect(received[0].args).to.have.length(1);
    expect(received[0].args[0]).to.deep.equal({ type: "f", value: -20 });
  });

  it("sends a fractional number with a float (,f) tag too", async () => {
    await client.set("/ch/1/fdr", -6.5);
    await waitFor(() => received.length === 1);
    expect(received[0].args[0]).to.deep.equal({ type: "f", value: -6.5 });
  });

  it("sends the toggle's -1 as a float (,f), never an integer (,i)", async () => {
    await client.toggle("/ch/1/mute");
    await waitFor(() => received.length === 1);
    expect(received[0].address).to.equal("/ch/1/mute");
    expect(received[0].args[0]).to.deep.equal({ type: "f", value: -1 });
  });

  it("keeps string writes as strings and still honours an explicitly requested type", async () => {
    await client.set("/ch/1/mute", 1, { type: "i" });
    await client.set("/ch/1/tags", "#D3,#M9");
    await waitFor(() => received.length === 2);
    const mute = received.find((m) => m.address === "/ch/1/mute");
    const tags = received.find((m) => m.address === "/ch/1/tags");
    expect(mute?.args[0]).to.deep.equal({ type: "i", value: 1 });
    expect(tags?.args[0]).to.deep.equal({ type: "s", value: "#D3,#M9" });
  });
});

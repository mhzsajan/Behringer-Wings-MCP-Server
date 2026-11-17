// Show-mode gating for the dashboard's REST write surface (and, by replay, REST-over-WebSocket).
// The same router as production is mounted over a real Express server talking to the loopback mock
// console, so these assert the actual HTTP status and that a refused write never reached the desk.

import { expect } from "chai";
import express from "express";
import fs from "node:fs";
import type { Server } from "node:http";
import os from "node:os";
import path from "node:path";
import { EventBus } from "../../../src/core/event-bus.js";
import { registerWingHttpRoutes } from "../../../src/plugins/wing/http-routes/index.js";
import { SHOW_MODE_MESSAGE } from "../../../src/plugins/wing/http-routes/shared.js";
import { bridgeConfigDefaults, type WingConfig } from "../../../src/plugins/wing/wing-config.js";
import type { WingMeterClient } from "../../../src/plugins/wing/wing-meter-client.js";
import { WingMicCalibrationStore } from "../../../src/plugins/wing/wing-mic-calibration-store.js";
import { WingOscClient } from "../../../src/plugins/wing/wing-osc-client.js";
import { WingOscMirror } from "../../../src/plugins/wing/wing-osc-mirror.js";
import { WingBridge } from "../../../src/plugins/wing/wing-bridge.js";
import type { WingPluginContext } from "../../../src/plugins/wing/wing-plugin.js";
import { WingPresetStore } from "../../../src/plugins/wing/wing-preset-store.js";
import { WingStateCache } from "../../../src/plugins/wing/wing-state-cache.js";
import { WingWriteJournal } from "../../../src/plugins/wing/wing-write-journal.js";
import { WingMockServer } from "./wing-mock-server.js";

function baseConfig(): WingConfig {
  return {
    host: "127.0.0.1",
    oscPort: 2223,
    discoveryPort: 2222,
    meterTcpPort: 2222,
    meterUdpPort: 14135,
    warmCacheOnConnect: false,
    oscMirrorEnabled: false,
    oscMirrorHost: "",
    oscMirrorPort: 0,
    showMode: false,
    boxMap: {},
    ...bridgeConfigDefaults(),
  };
}

describe("dashboard writes honour show mode", () => {
  let mock: WingMockServer;
  let oscClient: WingOscClient;
  let httpServer: Server;
  let base: string;
  let tmp: string;
  let config: WingConfig;
  let journal: WingWriteJournal;

  async function post(route: string, body: unknown): Promise<{ status: number; body: Record<string, unknown> }> {
    const res = await fetch(base + route, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    return { status: res.status, body: (await res.json()) as Record<string, unknown> };
  }

  beforeEach(async () => {
    mock = new WingMockServer();
    const { oscPort } = await mock.start();
    mock.setParam("/ch/1/fdr", -10);
    mock.setParam("/ch/1/mute", 0);
    mock.setParam("/ch/1/name", "Ch 1");
    oscClient = new WingOscClient({ host: "127.0.0.1", port: oscPort, requestTimeoutMs: 500 });
    await oscClient.connect();
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), "wing-http-show-mode-"));
    config = baseConfig();
    journal = new WingWriteJournal();
    // Production wiring: WingPlugin calls client.setJournal(this.journal) at boot.
    oscClient.setJournal(journal);
    const ctx: WingPluginContext = {
      client: oscClient,
      meterClient: {} as WingMeterClient,
      cache: new WingStateCache(),
      eventBus: new EventBus(),
      getConfig: () => config,
      updateConfig: async (patch) => (config = { ...config, ...patch }),
      journal,
      buildOverviewSnapshot: async () => ({}),
      getLastRta: () => null,
      presetStore: new WingPresetStore({ dir: path.join(tmp, "presets") }),
      micCalibrationStore: new WingMicCalibrationStore({ dir: path.join(tmp, "mics") }),
      oscMirror: new WingOscMirror(),
      bridge: new WingBridge(new WingStateCache()),
    };
    const app = express();
    const router = express.Router();
    registerWingHttpRoutes(router, ctx);
    app.use(router);
    httpServer = await new Promise<Server>((resolve) => {
      const server = app.listen(0, "127.0.0.1", () => resolve(server));
    });
    const address = httpServer.address();
    base = "http://127.0.0.1:" + (typeof address === "object" && address ? address.port : 0);
  });

  afterEach(async () => {
    await new Promise<void>((resolve) => httpServer.close(() => resolve()));
    await oscClient.close();
    await mock.stop();
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  it("writes normally when show mode is off", async () => {
    const res = await post("/set", { path: "/ch/1/fdr", value: -6 });
    expect(res.status).to.equal(200);
    expect(res.body).to.include({ ok: true, status: "OK" });
    expect(mock.getParam("/ch/1/fdr")).to.equal(-6);
  });

  it("refuses an unconfirmed audible /set in show mode, without touching the console", async () => {
    config = { ...config, showMode: true };
    const res = await post("/set", { path: "/ch/1/fdr", value: -6 });
    expect(res.status).to.equal(409);
    expect(String(res.body.error)).to.equal(SHOW_MODE_MESSAGE);
    expect(mock.getParam("/ch/1/fdr")).to.equal(-10);
  });

  it("allows the same /set when confirm is in the body, and journals it with a verified read-back", async () => {
    config = { ...config, showMode: true };
    const res = await post("/set", { path: "/ch/1/fdr", value: -6, confirm: true });
    expect(res.status).to.equal(200);
    expect(res.body).to.include({ ok: true, status: "OK" });
    expect(mock.getParam("/ch/1/fdr")).to.equal(-6);
    const batch = journal.history(1)[0];
    expect(batch?.origin).to.equal("http:set");
    expect(batch?.entries).to.deep.include({ path: "/ch/1/fdr", previous: -10, next: -6, audible: true });
  });

  it("accepts confirm in the query string (how REST-over-WebSocket carries it)", async () => {
    config = { ...config, showMode: true };
    const res = await fetch(base + "/set?confirm=true", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ path: "/ch/1/fdr", value: -5 }),
    });
    expect(res.status).to.equal(200);
    expect(mock.getParam("/ch/1/fdr")).to.equal(-5);
  });

  it("does not require confirm for a cosmetic write", async () => {
    config = { ...config, showMode: true };
    const res = await post("/set", { path: "/ch/1/name", value: "Bass Amp" });
    expect(res.status).to.equal(200);
    expect(mock.getParam("/ch/1/name")).to.equal("Bass Amp");
  });

  it("gates /bulk-set when any of its keys is audible", async () => {
    config = { ...config, showMode: true };
    const refused = await post("/bulk-set", { baseNode: "/ch/1", assignments: { name: "Kick", mute: 1 } });
    expect(refused.status).to.equal(409);
    expect(mock.getParam("/ch/1/mute")).to.equal(0);

    const allowed = await post("/bulk-set", {
      baseNode: "/ch/1",
      assignments: { name: "Kick", mute: 1 },
      confirm: true,
    });
    expect(allowed.status).to.equal(200);
    expect(mock.getParam("/ch/1/mute")).to.equal(1);
  });

  it("gates high-level write routes, and the query confirm releases them", async () => {
    config = { ...config, showMode: true };
    expect((await post("/channels/1/solo", { solo: true })).status).to.equal(409);
    const res = await fetch(base + "/channels/1/solo?confirm=true", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ solo: true }),
    });
    expect(res.status).to.not.equal(409);
  });

  it("leaves reads and cosmetic-only routes usable in show mode", async () => {
    config = { ...config, showMode: true };
    const state = await fetch(base + "/channels/1/sends");
    expect(state.status).to.equal(200);
    expect((await post("/channels/1/scribble", { col: 3 })).status).to.not.equal(409);
  });
});

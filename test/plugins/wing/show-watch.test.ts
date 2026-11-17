// Tests for the three new show-watch tools. They register the module's tools directly on a
// stand-in server (the wiring agent owns tools/index.ts) and drive the captured handlers with a
// small fake console client + an EventEmitter standing in for the live meter client.
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { expect } from "chai";
import dgram from "node:dgram";
import { EventEmitter } from "node:events";
import fs from "node:fs";
import os from "node:os";
import nodePath from "node:path";
import osc from "osc";
import { registerShowWatchTools } from "../../../src/plugins/wing/tools/show-watch.js";
import { bridgeConfigDefaults, type WingConfig } from "../../../src/plugins/wing/wing-config.js";
import type { WingPluginContext } from "../../../src/plugins/wing/wing-plugin.js";
import type {
  WingBranchResult,
  WingBulkSetResult,
  WingGetResult,
  WingNodeDescription,
  WingOscClient,
} from "../../../src/plugins/wing/wing-osc-client.js";
import type { WingMeterClient } from "../../../src/plugins/wing/wing-meter-client.js";
import type { MeterSnapshot } from "../../../src/plugins/wing/wing-meter-types.js";
import { WingStateCache } from "../../../src/plugins/wing/wing-state-cache.js";
import { WingWriteJournal } from "../../../src/plugins/wing/wing-write-journal.js";

type Handler = (args: Record<string, unknown>, extra?: { signal?: AbortSignal }) => Promise<ToolResult>;
interface ToolResult {
  isError?: boolean;
  content?: { type: string; text: string }[];
  structuredContent?: Record<string, any>;
}
interface CapturedTool {
  config: { annotations?: Record<string, boolean>; inputSchema?: Record<string, any> };
  handler: Handler;
}

function resultText(result: ToolResult): string {
  return (result.content ?? []).map((c) => c.text).join("\n");
}

// ---------------------------------------------------------------------------
// Fake console
// ---------------------------------------------------------------------------

const SCENES = ["Intro", "Verse", "Chorus"];

interface FakeState {
  showMode: boolean;
  rejectRecall: boolean;
  mismatchAfterRecall: boolean;
  current: { index: number; name: string; show: string; tagId: number };
  sceneRecallCalls: Array<{ baseNode: string; assignments: Record<string, unknown> }>;
  bulkSetCalls: Array<{ baseNode: string; assignments: Record<string, unknown> }>;
  values: Map<string, number | string>;
}

function makeFakeState(): FakeState {
  const values = new Map<string, number | string>();
  values.set("/bus/11/mute", 1);
  values.set("/bus/12/mute", 1);
  values.set("/io/altsw", 0);
  for (let ch = 1; ch <= 4; ch++) {
    values.set(`/ch/${ch}/fdr`, -6);
    values.set(`/ch/${ch}/mute`, 0);
  }
  for (let dca = 1; dca <= 4; dca++) {
    values.set(`/dca/${dca}/fdr`, 0);
    values.set(`/dca/${dca}/mute`, 0);
  }
  return {
    showMode: false,
    rejectRecall: false,
    mismatchAfterRecall: false,
    current: { index: 0, name: "Intro", show: "Show", tagId: 10 },
    sceneRecallCalls: [],
    bulkSetCalls: [],
    values,
  };
}

function makeFakeClient(state: FakeState): WingOscClient {
  const leaf = (path: string, value: number | string): WingGetResult => ({
    path,
    kind: "leaf",
    valueKind: typeof value === "number" ? "float" : "string",
    value,
  });
  const fake = {
    async get(path: string): Promise<WingGetResult | WingBranchResult> {
      if (path.startsWith("/$ctl/lib/")) {
        const bad = state.mismatchAfterRecall;
        if (path.endsWith("/$actidx")) return leaf(path, bad ? 99 : state.current.index);
        if (path.endsWith("/$active")) return leaf(path, bad ? "MISMATCH" : state.current.name);
        if (path.endsWith("/$actshow")) return leaf(path, state.current.show);
        if (path.endsWith("/$activeid")) return leaf(path, bad ? 999 : state.current.tagId);
      }
      const v = state.values.get(path);
      if (v !== undefined) return leaf(path, v);
      return leaf(path, 0);
    },
    async describe(path: string): Promise<WingNodeDescription> {
      if (path === "/$ctl/lib") {
        const lines = [`$scenes list [${SCENES.join(", ")}]`, "$actidx int [0 .. 2]"];
        return { path, raw: lines.join("~"), lines };
      }
      return { path, raw: "", lines: [] };
    },
    async dump(): Promise<Record<string, string | number>> {
      return {};
    },
    async bulkSet(baseNode: string, assignments: Record<string, unknown>): Promise<WingBulkSetResult> {
      if (baseNode === "/$ctl/lib" && typeof assignments.$action === "string") {
        state.sceneRecallCalls.push({ baseNode, assignments });
        if (state.rejectRecall) return { status: "FAILED", ok: false, raw: "FAILED" };
        const idx = Number(assignments.$actionidx);
        if (!state.mismatchAfterRecall) {
          if (assignments.$action === "GOTAG") {
            state.current = { ...state.current, tagId: idx };
          } else {
            state.current = { ...state.current, index: idx, name: SCENES[idx] ?? state.current.name };
          }
        }
        return { status: "OK", ok: true, raw: "OK" };
      }
      state.bulkSetCalls.push({ baseNode, assignments });
      for (const [key, value] of Object.entries(assignments)) {
        state.values.set(`${baseNode}/${key.replace(/\./g, "/")}`, value as number | string);
      }
      return { status: "OK", ok: true, raw: "OK" };
    },
  };
  return fake as unknown as WingOscClient;
}

function makeContext(state: FakeState, meter: EventEmitter, configPath: string): WingPluginContext {
  const config: WingConfig = {
    host: "127.0.0.1",
    oscPort: 2223,
    discoveryPort: 2222,
    meterTcpPort: 2222,
    meterUdpPort: 14135,
    warmCacheOnConnect: false,
    oscMirrorEnabled: false,
    oscMirrorHost: "",
    oscMirrorPort: 0,
    showMode: state.showMode,
    boxMap: {},
    ...bridgeConfigDefaults(),
  };
  return {
    client: makeFakeClient(state),
    meterClient: meter as unknown as WingMeterClient,
    cache: new WingStateCache(),
    eventBus: {} as any,
    getConfig: () => config,
    updateConfig: async () => config,
    journal: new WingWriteJournal(),
    buildOverviewSnapshot: async () => ({}),
    getLastRta: () => null,
    presetStore: {} as any,
    micCalibrationStore: {} as any,
    oscMirror: {} as any,
    bridge: {} as any,
  };
}

function captureTools(ctx: WingPluginContext): Map<string, CapturedTool> {
  const tools = new Map<string, CapturedTool>();
  const server = {
    registerTool(name: string, config: CapturedTool["config"], handler: Handler) {
      tools.set(name, { config, handler });
      return { enable() {}, disable() {}, remove() {}, update() {} };
    },
  } as unknown as McpServer;
  registerShowWatchTools(server, ctx);
  return tools;
}

async function call(tools: Map<string, CapturedTool>, name: string, args: Record<string, unknown>): Promise<ToolResult> {
  const tool = tools.get(name);
  expect(tool, `${name} should be registered`).to.not.equal(undefined);
  return tool!.handler(args, {});
}

/** Emit main-meter snapshots on an interval for the duration of a watch call. */
function emitMainMeters(meter: EventEmitter, values: number[]): () => void {
  const timer = setInterval(() => {
    const frames = values.map((v) => ({
      type: "main" as const,
      index: 1,
      inputL_dB: -60,
      inputR_dB: -60,
      outputL_dB: v,
      outputR_dB: v - 1,
      gateKey_dB: 0,
      gateGain_dB: 0,
      dynKey_dB: 0,
      dynGain_dB: 0,
    }));
    const snapshot: MeterSnapshot = { reportId: 1, receivedAt: Date.now(), frames };
    meter.emit("snapshot", snapshot);
  }, 10);
  return () => clearInterval(timer);
}

/** Bind a local UDP socket and return its port plus a promise for the first OSC message. */
async function listenForOsc(): Promise<{ port: number; message: Promise<any>; close: () => void }> {
  const socket = dgram.createSocket("udp4");
  await new Promise<void>((resolve) => socket.bind(0, "127.0.0.1", resolve));
  const port = (socket.address() as { port: number }).port;
  let timer: NodeJS.Timeout;
  const message = new Promise<any>((resolve, reject) => {
    timer = setTimeout(() => reject(new Error("no OSC message received")), 4000);
    socket.once("message", (buf) => {
      clearTimeout(timer);
      resolve(osc.readMessage(buf));
    });
  });
  return { port, message, close: () => { clearTimeout(timer); socket.close(); } };
}

// ---------------------------------------------------------------------------

describe("show-watch tools", () => {
  let state: FakeState;
  let meter: EventEmitter;
  let tools: Map<string, CapturedTool>;
  let statesDir: string;
  let savedStatesDir: string | undefined;

  beforeEach(() => {
    state = makeFakeState();
    meter = new EventEmitter();
    // A meter-like emitter now also exposes the read-only diagnostics that wing_level_watch uses
    // to report *why* no frames arrived. Default = a healthy connected/streaming transport.
    (meter as any).diagnostics = {
      status: "connected",
      host: "192.168.1.3",
      tcpPort: 2222,
      udpPort: 14135,
      tcpConnected: true,
      udpListening: true,
      subscribedGroupCount: 93,
      reportId: 12345,
      rawPacketsReceived: 42,
      snapshotsEmitted: 42,
      lastRawPacketAt: Date.now(),
      lastSnapshotAt: Date.now(),
      lastError: null,
    };
    (meter as any).getDiagnostics = () => (meter as any).diagnostics;
    statesDir = fs.mkdtempSync(nodePath.join(os.tmpdir(), "wing-show-watch-"));
    savedStatesDir = process.env.WING_SHOW_STATES_DIR;
    process.env.WING_SHOW_STATES_DIR = statesDir;
    tools = captureTools(makeContext(state, meter, statesDir));
  });

  afterEach(() => {
    if (savedStatesDir === undefined) delete process.env.WING_SHOW_STATES_DIR;
    else process.env.WING_SHOW_STATES_DIR = savedStatesDir;
    fs.rmSync(statesDir, { recursive: true, force: true });
  });

  describe("wing_level_watch", () => {
    it("is annotated read-only and reports peak dBFS from main meters without sending", async () => {
      expect(tools.get("wing_level_watch")!.config.annotations).to.include({ readOnlyHint: true });
      const stop = emitMainMeters(meter, [-12, -3.5, -20]);
      const result = await call(tools, "wing_level_watch", { durationMs: 150, peakDb: -6 });
      stop();
      expect(result.isError).to.not.equal(true);
      const sc = result.structuredContent!;
      expect(sc.reading.peakDb).to.be.closeTo(-3.5, 0.001);
      expect(sc.reading.minDb).to.be.closeTo(-21, 0.001);
      expect(sc.reading.sampleCount).to.be.greaterThan(0);
      expect(sc.reading.sampleCount % 2).to.equal(0);
      expect(sc.scale).to.include("dBFS");
      expect(sc.alerted).to.equal(false);
      expect(sc.sent).to.equal(false);
      expect(sc.meterStatus).to.equal("connected");
      expect(sc.meterState).to.include("UDP listen bound on :14135");
      expect(sc.meterState).to.include("42 valid snapshot(s)");
      expect(resultText(result)).to.include("No OSC address given");
      expect(resultText(result)).to.include("Meter stream: status connected");
    });

    it("sends exactly one OSC alert when the peak exceeds the threshold and an address is given", async () => {
      const listener = await listenForOsc();
      try {
        const stop = emitMainMeters(meter, [-1, -2]);
        const result = await call(tools, "wing_level_watch", {
          durationMs: 150,
          peakDb: -6,
          address: "/alert/peak",
          host: "127.0.0.1",
          port: listener.port,
        });
        stop();
        const msg = await listener.message;
        expect(msg.address).to.equal("/alert/peak");
        const arg0 = typeof msg.args[0] === "number" ? msg.args[0] : msg.args[0].value;
        const arg1 = typeof msg.args[1] === "number" ? msg.args[1] : msg.args[1].value;
        expect(arg0).to.be.closeTo(-1, 0.01);
        expect(arg1).to.equal(-6);
        expect(result.structuredContent!.alerted).to.equal(true);
        expect(result.structuredContent!.sent).to.equal(true);
        expect(resultText(result)).to.include("Fire-and-forget");
      } finally {
        listener.close();
      }
    });

    it("does not send when below threshold", async () => {
      const listener = await listenForOsc();
      try {
        const stop = emitMainMeters(meter, [-30, -25]);
        const result = await call(tools, "wing_level_watch", {
          durationMs: 150,
          peakDb: -6,
          address: "/alert/peak",
          host: "127.0.0.1",
          port: listener.port,
        });
        stop();
        expect(result.structuredContent!.alerted).to.equal(false);
        expect(result.structuredContent!.sent).to.equal(false);
        expect(resultText(result)).to.include("Below threshold");
      } finally {
        listener.close();
      }
    });

    it("dryRun reports the alert but sends nothing", async () => {
      const stop = emitMainMeters(meter, [-1]);
      const result = await call(tools, "wing_level_watch", {
        durationMs: 150,
        peakDb: -6,
        address: "/alert/peak",
        dryRun: true,
      });
      stop();
      expect(result.structuredContent!.alerted).to.equal(true);
      expect(result.structuredContent!.sent).to.equal(false);
      expect(resultText(result)).to.include("DRY RUN");
    });

    it("fails clearly with the real meter state and config hints when no samples arrive", async () => {
      const result = await call(tools, "wing_level_watch", { durationMs: 120 });
      expect(result.isError).to.equal(true);
      const text = resultText(result);
      expect(text).to.include("Meter stream unavailable");
      expect(text).to.include("WING_METER_TCP_PORT");
      expect(text).to.include("WING_METER_UDP_PORT");
      // It must report what was actually observed, not a guessed "is the meter client connected?".
      expect(text).to.include("TCP connected to 192.168.1.3:2222");
      expect(text).to.include("UDP listen bound on :14135");
      expect(text).to.not.include("0 raw UDP packet(s)"); // default diagnostics saw packets
    });

    it("reports a connected-but-deaf stream (no UDP packets) honestly", async () => {
      (meter as any).diagnostics = {
        ...(meter as any).diagnostics,
        rawPacketsReceived: 0,
        snapshotsEmitted: 0,
        lastRawPacketAt: null,
        lastSnapshotAt: null,
      };
      const result = await call(tools, "wing_level_watch", { durationMs: 120 });
      const text = resultText(result);
      expect(text).to.include("0 raw UDP packet(s), last never");
      expect(text).to.include("0 valid snapshot(s), last never");
      expect(text).to.include("TCP connected"); // connected is not the same as streaming
    });

    it("surfaces the last meter error in the failure message", async () => {
      (meter as any).diagnostics = {
        ...(meter as any).diagnostics,
        udpListening: false,
        lastError: "bind EADDRINUSE 0.0.0.0:14135",
      };
      const text = resultText(await call(tools, "wing_level_watch", { durationMs: 120 }));
      expect(text).to.include("UDP listen NOT bound on :14135");
      expect(text).to.include("last error: bind EADDRINUSE 0.0.0.0:14135");
    });

    it("still fails clearly when the meter emitter has no diagnostics method", async () => {
      delete (meter as any).getDiagnostics;
      const text = resultText(await call(tools, "wing_level_watch", { durationMs: 120 }));
      expect(text).to.include("Meter stream unavailable");
      expect(text).to.include("meter diagnostics unavailable");
    });
  });

  describe("wing_show_cue", () => {
    const scene = { kind: "scene", name_or_tag: "Verse" };
    const fx = { kind: "fx", reverb_on: true, delay_on: false };
    const alt = { kind: "alt", channel: 1, on: true };
    const osc = { kind: "osc", messages: [{ host: "127.0.0.1", port: 9000, address: "/cue/go" }] };

    it("is annotated destructive and dryRun prints the full plan without writing or sending", async () => {
      expect(tools.get("wing_show_cue")!.config.annotations).to.include({ destructiveHint: true });
      const result = await call(tools, "wing_show_cue", { steps: [scene, fx, alt, osc], dryRun: true });
      expect(result.structuredContent!.dryRun).to.equal(true);
      expect(result.structuredContent!.plan).to.have.length(4);
      expect(state.sceneRecallCalls).to.have.length(0);
      expect(state.bulkSetCalls).to.have.length(0);
      expect(resultText(result)).to.include("4 cue step(s) planned");
    });

    it("runs scene + FX + ALT in order with verification", async () => {
      const result = await call(tools, "wing_show_cue", { steps: [scene, fx, alt], confirm: true });
      expect(result.isError).to.not.equal(true);
      expect(result.structuredContent!.summary).to.include({ total: 3, succeeded: 3, failed: 0, skipped: 0 });
      expect(state.sceneRecallCalls).to.have.length(1);
      expect((result.structuredContent!.results as any[])[0].confirmed).to.equal(true);
      // FX mute is inverted on WING: reverb ON -> 0, delay OFF -> 1.
      expect(state.values.get("/bus/11/mute")).to.equal(0);
      expect(state.values.get("/bus/12/mute")).to.equal(1);
      expect(state.values.get("/ch/1/in/set/altsrc")).to.equal(1);
    });

    it("sends OSC steps fire-and-forget as part of a cue", async () => {
      const listener = await listenForOsc();
      try {
        const oscStep = {
          kind: "osc",
          messages: [{ host: "127.0.0.1", port: listener.port, address: "/cue/go", args: [1, "go"] }],
        };
        const result = await call(tools, "wing_show_cue", { steps: [oscStep], confirm: true });
        const msg = await listener.message;
        expect(msg.address).to.equal("/cue/go");
        expect(result.structuredContent!.summary.succeeded).to.equal(1);
      } finally {
        listener.close();
      }
    });

    it("stops at the first failure and skips the rest", async () => {
      state.rejectRecall = true;
      const result = await call(tools, "wing_show_cue", { steps: [scene, fx, alt], confirm: true });
      expect(result.isError).to.equal(true);
      expect(result.structuredContent!.summary).to.include({ total: 3, succeeded: 0, failed: 1, skipped: 2 });
      expect(state.bulkSetCalls).to.have.length(0);
      const results = result.structuredContent!.results as any[];
      expect(results[1].skipped).to.equal(true);
      expect(results[2].skipped).to.equal(true);
    });

    it("caps the step list at 10 via the schema", () => {
      const stepsSchema = tools.get("wing_show_cue")!.config.inputSchema!.steps as {
        safeParse: (v: unknown) => { success: boolean };
      };
      const eleven = Array.from({ length: 11 }, () => ({ kind: "alt", channel: 1, on: true }));
      expect(stepsSchema.safeParse(eleven).success).to.equal(false);
      expect(stepsSchema.safeParse(eleven.slice(0, 10)).success).to.equal(true);
    });

    it("refuses an audible cue in show mode without confirm", async () => {
      state.showMode = true;
      // Rebuild the context so getConfig() reports show mode.
      tools = captureTools(makeContext(state, meter, statesDir));
      const result = await call(tools, "wing_show_cue", { steps: [fx] });
      expect(result.isError).to.equal(true);
      expect(resultText(result)).to.include("Show mode is on");
    });
  });

  describe("wing_scene_recall_safe", () => {
    it("is annotated destructive and leaves the snapshot for manual undo on success", async () => {
      expect(tools.get("wing_scene_recall_safe")!.config.annotations).to.include({ destructiveHint: true });
      const result = await call(tools, "wing_scene_recall_safe", { name_or_tag: "Chorus", confirm: true });
      expect(result.isError).to.not.equal(true);
      const sc = result.structuredContent!;
      expect(sc.success).to.equal(true);
      expect(sc.restored).to.equal(false);
      expect(sc.snapshotName).to.equal("_safe_recall_last");
      expect(fs.readdirSync(statesDir).filter((f) => f.endsWith(".json"))).to.include("safe-recall-last.json");
      expect(resultText(result)).to.include("wing_show_state_restore");
    });

    it("auto-restores the snapshot when the recall ack fails", async () => {
      state.rejectRecall = true;
      const result = await call(tools, "wing_scene_recall_safe", { name_or_tag: "Chorus", confirm: true });
      expect(result.isError).to.equal(true);
      const sc = result.structuredContent!;
      expect(sc.success).to.equal(false);
      expect(sc.restored).to.equal(true);
      expect(sc.restore.results.length).to.be.greaterThan(0);
      expect(sc.restore.results.every((r: any) => r.ok)).to.equal(true);
      expect(resultText(result)).to.include("Restored snapshot automatically");
    });

    it("auto-restores when the read-back disagrees with the requested tag", async () => {
      state.mismatchAfterRecall = true;
      const result = await call(tools, "wing_scene_recall_safe", { name_or_tag: 10, confirm: true });
      expect(result.isError).to.equal(true);
      const sc = result.structuredContent!;
      expect(sc.confirmed).to.equal(false);
      expect(sc.success).to.equal(false);
      expect(sc.restored).to.equal(true);
    });

    it("dryRun previews without creating a snapshot or recalling", async () => {
      const result = await call(tools, "wing_scene_recall_safe", { name_or_tag: "Verse", dryRun: true });
      expect(result.structuredContent!.dryRun).to.equal(true);
      expect(result.structuredContent!.restored).to.equal(false);
      expect(state.sceneRecallCalls).to.have.length(0);
      expect(state.bulkSetCalls).to.have.length(0);
      expect(fs.readdirSync(statesDir)).to.have.length(0);
    });

    it("refuses an audible recall in show mode without confirm", async () => {
      state.showMode = true;
      tools = captureTools(makeContext(state, meter, statesDir));
      const result = await call(tools, "wing_scene_recall_safe", { name_or_tag: "Verse" });
      expect(result.isError).to.equal(true);
      expect(resultText(result)).to.include("Show mode is on");
      expect(state.sceneRecallCalls).to.have.length(0);
    });
  });
});

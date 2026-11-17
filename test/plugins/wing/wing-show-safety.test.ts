// Tests for the live-show safety tools. The three read-only tools (diff/report) are exercised against
// a small fake console client; panic/panic_restore run the REAL writeAssignments verified-write path
// against a fake client that models the console's per-index leaves and dotted bulk-set keys, so the
// "one verified bulk set, per-index paths" contract is asserted directly (baseNode "/", every key,
// read-back match). No real console and no 32KB root dump involved.
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { expect } from "chai";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { registerShowSafetyTools, PANIC_SNAPSHOT_NAME } from "../../../src/plugins/wing/tools/show-safety.js";
import { bridgeConfigDefaults, type WingConfig } from "../../../src/plugins/wing/wing-config.js";
import type { WingMeterClient } from "../../../src/plugins/wing/wing-meter-client.js";
import type { WingOscClient } from "../../../src/plugins/wing/wing-osc-client.js";
import { WingOscMirror } from "../../../src/plugins/wing/wing-osc-mirror.js";
import { WingBridge } from "../../../src/plugins/wing/wing-bridge.js";
import type { WingPluginContext } from "../../../src/plugins/wing/wing-plugin.js";
import { WingPresetStore } from "../../../src/plugins/wing/wing-preset-store.js";
import { WingStateCache } from "../../../src/plugins/wing/wing-state-cache.js";
import { WingWriteJournal } from "../../../src/plugins/wing/wing-write-journal.js";

type TextContent = { type: string; text: string };
type Handler = (args: Record<string, unknown>, extra?: unknown) => Promise<{ content: TextContent[]; structuredContent?: any; isError?: boolean }>;

class FakeClient {
  readonly values = new Map<string, number | string>();
  readonly branches = new Set<string>();
  readonly failures = new Set<string>();
  readonly bulkCalls: Array<{ baseNode: string; assignments: Record<string, number | string> }> = [];
  readonly getCalls: string[] = [];
  queueDepth = 0;

  async get(p: string) {
    this.getCalls.push(p);
    if (this.failures.has(p)) throw new Error(`no answer for ${p}`);
    if (this.branches.has(p)) return { path: p, kind: "branch", children: [] };
    if (this.values.has(p)) return { path: p, kind: "leaf", valueKind: "i", value: this.values.get(p) };
    throw new Error(`unknown path ${p}`);
  }

  async bulkSet(baseNode: string, assignments: Record<string, number | string>) {
    this.bulkCalls.push({ baseNode, assignments });
    for (const [key, value] of Object.entries(assignments)) {
      const full = `${baseNode === "/" ? "" : baseNode}/${key.replace(/\./g, "/")}`;
      if (!this.values.has(full)) return { status: "NODE NOT FOUND", ok: false, raw: "NODE NOT FOUND" };
      this.values.set(full, value);
    }
    return { status: "OK", ok: true, raw: "OK" };
  }

  getQueueDepth() {
    return this.queueDepth;
  }

  getLastActivityAt() {
    return Date.now();
  }
}

function seedConsole(client: FakeClient): void {
  // Every mute leaf panic can touch, with a mix of 0/1 so a capture is meaningful.
  for (let i = 1; i <= 40; i++) client.values.set(`/ch/${i}/mute`, i % 2 === 0 ? 1 : 0);
  for (let i = 1; i <= 16; i++) client.values.set(`/bus/${i}/mute`, i % 3 === 0 ? 1 : 0);
  for (let i = 1; i <= 4; i++) client.values.set(`/main/${i}/mute`, 0);
  for (let i = 1; i <= 5; i++) client.values.set(`/dca/${i}/mute`, 0);
  // Identity + scene leaves used by wing_console_report (the same ones wing_status reads).
  client.values.set("/$syscfg/$cnsmdl", "WING Rack");
  client.values.set("/$syscfg/consolename", "FOH WING");
  client.values.set("/$syscfg/$firmware", "3.1.1");
  client.values.set("/$ctl/lib/$actidx", 3);
  client.values.set("/$ctl/lib/$active", "Soundcheck");
  client.values.set("/$ctl/lib/$actshow", "Show A");
  client.values.set("/$ctl/lib/$activeid", 7);
  client.values.set("/bus/11/mute", 1);
  client.values.set("/bus/12/mute", 0);
  client.values.set("/io/altsw", 0);
}

function baseConfig(): WingConfig {
  return {
    host: "192.168.1.3",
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

function writeSnapshot(dir: string, name: string, nodes: Array<{ path: string; value: number | string | null; error?: string; restorable?: boolean }>): void {
  const now = new Date().toISOString();
  fs.writeFileSync(
    path.join(dir, `${name}.json`),
    JSON.stringify({
      formatVersion: 1,
      name,
      createdAt: now,
      updatedAt: now,
      nodes: nodes.map((n) => ({ path: n.path, value: n.value, ...(n.error ? { error: n.error } : {}), restorable: n.restorable ?? true })),
    }),
  );
}

describe("show-safety tools", () => {
  const savedStateDir = process.env.WING_SHOW_STATES_DIR;
  const savedMacroDir = process.env.WING_OSC_MACROS_DIR;
  let root: string;
  let stateDir: string;
  let macroDir: string;
  let client: FakeClient;
  let config: WingConfig;
  let journal: WingWriteJournal;
  let tools: Map<string, Handler>;

  before(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), "wing-show-safety-"));
    stateDir = path.join(root, "show-states");
    macroDir = path.join(root, "osc-macros");
    process.env.WING_SHOW_STATES_DIR = stateDir;
    process.env.WING_OSC_MACROS_DIR = macroDir;
  });

  after(() => {
    if (savedStateDir === undefined) delete process.env.WING_SHOW_STATES_DIR;
    else process.env.WING_SHOW_STATES_DIR = savedStateDir;
    if (savedMacroDir === undefined) delete process.env.WING_OSC_MACROS_DIR;
    else process.env.WING_OSC_MACROS_DIR = savedMacroDir;
    fs.rmSync(root, { recursive: true, force: true });
  });

  beforeEach(() => {
    fs.rmSync(stateDir, { recursive: true, force: true });
    fs.rmSync(macroDir, { recursive: true, force: true });
    fs.mkdirSync(stateDir, { recursive: true });
    fs.mkdirSync(macroDir, { recursive: true });
    client = new FakeClient();
    seedConsole(client);
    config = baseConfig();
    journal = new WingWriteJournal();
    const ctx: WingPluginContext = {
      client: client as unknown as WingOscClient,
      meterClient: {} as WingMeterClient,
      cache: {
        stats: () => ({ entries: 12, oldestAt: Date.now() - 5000, clearedAt: null, stale: 1 }),
      } as unknown as WingStateCache,
      eventBus: {} as WingPluginContext["eventBus"],
      getConfig: () => config,
      updateConfig: async (patch) => (config = { ...config, ...patch }),
      journal,
      buildOverviewSnapshot: async () => ({}),
      getLastRta: () => null,
      presetStore: new WingPresetStore({ dir: path.join(root, "presets") }),
      micCalibrationStore: {} as WingPluginContext["micCalibrationStore"],
      oscMirror: new WingOscMirror(),
      bridge: new WingBridge(new WingStateCache()),
    };
    tools = new Map<string, Handler>();
    const server = {
      registerTool(name: string, _config: unknown, handler: Handler) {
        tools.set(name, handler);
        return { enable() {}, disable() {}, remove() {}, update() {} };
      },
    } as unknown as McpServer;
    registerShowSafetyTools(server, ctx);
  });

  const text = (r: { content: TextContent[] }) => r.content[0]?.text ?? "";

  it("registers all four tools", () => {
    expect([...tools.keys()].sort()).to.deep.equal([
      "wing_console_report",
      "wing_panic",
      "wing_panic_restore",
      "wing_show_state_diff",
    ]);
  });

  // --- wing_panic ---------------------------------------------------------

  it("panic dryRun shows the plan, writes no console state and saves no snapshot", async () => {
    const r = await tools.get("wing_panic")!({ dryRun: true });
    expect(r.isError, text(r)).to.equal(undefined);
    expect(client.bulkCalls).to.have.length(0);
    expect(fs.existsSync(path.join(stateDir, `${PANIC_SNAPSHOT_NAME}.json`))).to.equal(false);
    expect(text(r)).to.match(/DRY RUN/);
    expect(r.structuredContent.nodeCount).to.equal(60); // 40 channels + 16 buses + 4 mains

    // The plan must distinguish the captured CURRENT value (for restore) from the value panic
    // writes (1 = muted). `value` stays as a backwards-compatible alias of currentValue.
    const plan = r.structuredContent.plan;
    expect(plan).to.have.length(60);
    expect(plan[0]).to.include({ path: "/ch/1/mute", currentValue: 0, value: 0, targetValue: 1 });
    expect(plan[1]).to.include({ path: "/ch/2/mute", currentValue: 1, value: 1, targetValue: 1 });
    expect(plan.every((n: any) => n.targetValue === 1 && n.currentValue === n.value)).to.equal(true);
    expect(r.structuredContent.valueMeaning).to.match(/currentValue.*targetValue/);
    expect(text(r)).to.match(/CURRENT mute state/);
  });

  it("panic (bands) mutes all 60 strips in ONE verified bulk set at root and snapshots their old values", async () => {
    const beforeMute = client.values.get("/ch/2/mute");
    const r = await tools.get("wing_panic")!({});
    expect(r.isError, text(r)).to.equal(undefined);

    expect(client.bulkCalls).to.have.length(1);
    const call = client.bulkCalls[0]!;
    expect(call.baseNode).to.equal("/");
    expect(Object.keys(call.assignments)).to.have.length(60);
    expect(call.assignments["ch.1.mute"]).to.equal(1);
    expect(call.assignments["ch.40.mute"]).to.equal(1);
    expect(call.assignments["bus.11.mute"]).to.equal(1);
    expect(call.assignments["main.4.mute"]).to.equal(1);
    expect(call.assignments).to.not.have.property("dca.1.mute");
    expect(Object.values(call.assignments).every((v) => v === 1)).to.equal(true);

    // Read-back was verified through the real writeAssignments path.
    expect(r.structuredContent.write.status).to.equal("OK");
    expect(r.structuredContent.write.results.every((x: any) => x.match === true)).to.equal(true);
    expect(client.values.get("/ch/1/mute")).to.equal(1);

    // The snapshot holds the pre-mute values.
    // The store slugifies names: "_panic_last" -> "panic-last.json" (underscores become dashes).
    const snap = JSON.parse(fs.readFileSync(path.join(stateDir, "panic-last.json"), "utf8"));
    expect(snap.name).to.equal(PANIC_SNAPSHOT_NAME);
    expect(snap.nodes).to.have.length(60);
    expect(snap.nodes.find((n: any) => n.path === "/ch/2/mute").value).to.equal(beforeMute);
    expect(text(r)).to.match(/saved/);
  });

  it("panic scope dcas writes only the five named DCAs; scope all writes 65", async () => {
    await tools.get("wing_panic")!({ scope: "dcas" });
    expect(client.bulkCalls).to.have.length(1);
    expect(Object.keys(client.bulkCalls[0]!.assignments)).to.deep.equal([
      "dca.1.mute", "dca.2.mute", "dca.3.mute", "dca.4.mute", "dca.5.mute",
    ]);

    client.bulkCalls.length = 0;
    await tools.get("wing_panic")!({ scope: "all" });
    expect(client.bulkCalls).to.have.length(1);
    expect(Object.keys(client.bulkCalls[0]!.assignments)).to.have.length(65);
  });

  it("panic refuses an audible write in show mode without confirm", async () => {
    config.showMode = true;
    const r = await tools.get("wing_panic")!({});
    expect(r.isError).to.equal(true);
    expect(text(r)).to.match(/Show mode is on/);
    expect(client.bulkCalls).to.have.length(0);
  });

  // --- wing_panic_restore -------------------------------------------------

  it("panic_restore refuses when no emergency snapshot exists", async () => {
    const r = await tools.get("wing_panic_restore")!({});
    expect(r.isError).to.equal(true);
    expect(text(r)).to.match(/run wing_panic first/);
    expect(client.bulkCalls).to.have.length(0);
  });

  it("panic_restore dryRun previews the restore without writing", async () => {
    await tools.get("wing_panic")!({ scope: "dcas" });
    client.bulkCalls.length = 0;
    const r = await tools.get("wing_panic_restore")!({ dryRun: true });
    expect(r.isError, text(r)).to.equal(undefined);
    expect(text(r)).to.match(/DRY RUN/);
    expect(client.bulkCalls).to.have.length(0);
    expect(r.structuredContent.summary.restored).to.equal(5);
  });

  it("panic_restore writes the captured values back in ONE verified bulk set", async () => {
    await tools.get("wing_panic")!({ scope: "dcas" }); // captured dca mutes were all 0
    expect(client.values.get("/dca/1/mute")).to.equal(1); // panic muted it
    client.bulkCalls.length = 0;
    const r = await tools.get("wing_panic_restore")!({});
    expect(r.isError, text(r)).to.equal(undefined);
    expect(client.bulkCalls).to.have.length(1);
    expect(client.bulkCalls[0]!.baseNode).to.equal("/");
    expect(client.bulkCalls[0]!.assignments["dca.1.mute"]).to.equal(0);
    expect(client.values.get("/dca/1/mute")).to.equal(0);
    expect(r.structuredContent.write.status).to.equal("OK");
  });

  // --- wing_show_state_diff -----------------------------------------------

  it("diff reports same/changed/unreadable with previous -> current and writes nothing", async () => {
    writeSnapshot(stateDir, "diffcase", [
      { path: "/ch/1/mute", value: 0 }, // console ch1 mute = 0 -> same
      { path: "/ch/2/mute", value: 0 }, // console ch2 mute = 1 -> changed
      { path: "/ch/3/mute", value: null, error: "timeout" }, // capture was unreadable
      { path: "/io/altsw", value: 0 }, // console 0 -> same
    ]);
    client.branches.add("/ch/3/mute"); // also unreadable now

    const r = await tools.get("wing_show_state_diff")!({ name: "diffcase", detailed: true });
    expect(r.isError, text(r)).to.equal(undefined);
    expect(client.bulkCalls).to.have.length(0); // read-only
    expect(r.structuredContent.summary).to.deep.equal({ total: 4, same: 2, changed: 1, unreadable: 1 });
    const byPath = Object.fromEntries(r.structuredContent.nodes.map((n: any) => [n.path, n]));
    expect(byPath["/ch/1/mute"].status).to.equal("same");
    expect(byPath["/ch/2/mute"]).to.deep.include({ status: "changed", previous: 0, current: 1 });
    expect(byPath["/ch/3/mute"].status).to.equal("unreadable");
    expect(text(r)).to.match(/2 same, 1 changed, 1 unreadable/);
  });

  it("diff (non-detailed) hides same nodes from text but keeps them in structuredContent", async () => {
    writeSnapshot(stateDir, "diffcase2", [
      { path: "/ch/1/mute", value: 0 },
      { path: "/ch/2/mute", value: 0 },
    ]);
    const r = await tools.get("wing_show_state_diff")!({ name: "diffcase2" });
    expect(r.structuredContent.nodes).to.have.length(2);
    expect(text(r)).to.match(/1 unchanged node\(s\) hidden/);
    expect(text(r)).to.not.match(/SAME \/ch\/1\/mute/);
  });

  it("diff refuses an unknown snapshot name", async () => {
    const r = await tools.get("wing_show_state_diff")!({ name: "nope" });
    expect(r.isError).to.equal(true);
    expect(text(r)).to.match(/No snapshot named "nope" exists/);
  });

  // --- wing_console_report ------------------------------------------------

  it("console report (markdown) combines status, history, saved names and show criticals", async () => {
    await tools.get("wing_panic")!({ scope: "dcas" }); // creates the _panic_last snapshot
    fs.writeFileSync(
      path.join(macroDir, "lights-go.json"),
      JSON.stringify({ formatVersion: 1, name: "lights-go", createdAt: "x", updatedAt: "x", messages: [{ host: "1.2.3.4", port: 1, address: "/go", args: [] }] }),
    );

    const r = await tools.get("wing_console_report")!({});
    expect(r.isError, text(r)).to.equal(undefined);
    expect(client.bulkCalls.length).to.be.greaterThan(0); // from the earlier panic, not the report
    const callsBefore = client.bulkCalls.length;
    const r2 = await tools.get("wing_console_report")!({ format: "markdown" });
    expect(client.bulkCalls).to.have.length(callsBefore); // report writes nothing

    const t = text(r2);
    for (const section of ["# WING console report", "## Status", "## Write history", "## Saved state", "## Show criticals"]) {
      expect(t, section).to.contain(section);
    }
    expect(t).to.contain("FOH WING");
    expect(t).to.contain("WING Rack");
    expect(t).to.contain("Soundcheck");
    expect(t).to.contain(PANIC_SNAPSHOT_NAME);
    expect(t).to.contain("lights-go");
    expect(t).to.contain("/bus/11/mute");
    expect(t).to.contain("show mode: off");
  });

  it("console report (json) returns structured data with only real reads", async () => {
    await tools.get("wing_panic")!({ scope: "dcas" });
    const r = await tools.get("wing_console_report")!({ format: "json" });
    const report = r.structuredContent.report;
    expect(report.status.reachable).to.equal(true);
    expect(report.status.host).to.equal("192.168.1.3");
    expect(report.status.console).to.deep.equal({ model: "WING Rack", name: "FOH WING", firmware: "3.1.1" });
    expect(report.status.scene.name).to.equal("Soundcheck");
    expect(report.status.showMode).to.equal(false);
    expect(report.status.queueDepth).to.equal(0);
    expect(report.saved.showStateSnapshots).to.include(PANIC_SNAPSHOT_NAME);
    expect(report.showCriticals.values["/bus/11/mute"]).to.equal(1);
    expect(() => JSON.parse(text(r))).to.not.throw();
  });
});

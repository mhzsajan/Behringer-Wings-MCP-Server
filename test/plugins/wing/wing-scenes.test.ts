// getSceneList() enumeration: the describe('?') enum on the parent branch is the authoritative
// full scene list when populated, but firmware 3.1.2 reports "$scenes list []" even with a real
// scene loaded. These tests pin both paths and the honest-failure behavior when nothing answers.
import { expect } from "chai";
import { getSceneList } from "../../../src/plugins/wing/wing-scenes.js";
import type { WingPluginContext } from "../../../src/plugins/wing/wing-plugin.js";

class FakeClient {
  describeLines: string[] = [];
  describeThrows = false;
  getThrows = false;
  readonly leaves = new Map<string, number | string>();
  readonly getPaths: string[] = [];

  async describe(path: string): Promise<{ path: string; raw: string; lines: string[] }> {
    if (this.describeThrows) throw new Error(`describe failed for ${path}`);
    return { path, raw: this.describeLines.join("~"), lines: this.describeLines };
  }

  async get(path: string): Promise<unknown> {
    this.getPaths.push(path);
    if (this.getThrows || !this.leaves.has(path)) throw new Error(`no answer for ${path}`);
    const value = this.leaves.get(path)!;
    return { path, kind: "leaf", valueKind: typeof value === "number" ? "int" : "string", value };
  }
}

function ctxFor(client: FakeClient): WingPluginContext {
  return { client } as unknown as WingPluginContext;
}

/** The four leaves getCurrentScene reads, plus an empty $scenes leaf (the real rig case). */
function seedActiveScene(client: FakeClient, active: string, index: number): void {
  client.leaves.set("/$ctl/lib/$scenes", "");
  client.leaves.set("/$ctl/lib/$actidx", index);
  client.leaves.set("/$ctl/lib/$active", active);
  client.leaves.set("/$ctl/lib/$actshow", "");
  client.leaves.set("/$ctl/lib/$activeid", 0);
}

describe("getSceneList", () => {
  it("uses the populated $scenes enum and needs no leaf GETs", async () => {
    const client = new FakeClient();
    client.describeLines = ["$scenes list [entree-epoux, AMI REPET, AMI INSTALL, AMI]", "$actidx int [0 .. 3]"];
    const scenes = await getSceneList(ctxFor(client));
    expect(scenes).to.deep.equal([
      { index: 0, name: "entree-epoux" },
      { index: 1, name: "AMI REPET" },
      { index: 2, name: "AMI INSTALL" },
      { index: 3, name: "AMI" },
    ]);
    expect(client.getPaths).to.have.length(0);
  });

  it("falls back to the real $active leaf when the enum is empty (firmware 3.1.2 rig)", async () => {
    const client = new FakeClient();
    client.describeLines = ["$scenes list []", "$actidx int [0 .. 0]"];
    seedActiveScene(client, "I:/FOR RECORDING.snap", 4);
    const scenes = await getSceneList(ctxFor(client));
    expect(scenes).to.deep.equal([{ index: 4, name: "I:/FOR RECORDING.snap" }]);
  });

  it("combines the first-scene GET with the active scene, deduped, at their real indices", async () => {
    const client = new FakeClient();
    client.describeLines = ["$scenes list []"];
    seedActiveScene(client, "I:/FOR RECORDING.snap", 2);
    client.leaves.set("/$ctl/lib/$scenes", "First Scene");
    const scenes = await getSceneList(ctxFor(client));
    expect(scenes).to.deep.equal([
      { index: 0, name: "First Scene" },
      { index: 2, name: "I:/FOR RECORDING.snap" },
    ]);
  });

  it("does not double-list when the first-scene GET equals the active scene", async () => {
    const client = new FakeClient();
    client.describeLines = ["$scenes list []"];
    seedActiveScene(client, "I:/FOR RECORDING.snap", 0);
    client.leaves.set("/$ctl/lib/$scenes", "I:/FOR RECORDING.snap");
    expect(await getSceneList(ctxFor(client))).to.deep.equal([{ index: 0, name: "I:/FOR RECORDING.snap" }]);
  });

  it("recovers the active scene even when describe itself fails", async () => {
    const client = new FakeClient();
    client.describeThrows = true;
    seedActiveScene(client, "I:/FOR RECORDING.snap", 0);
    expect(await getSceneList(ctxFor(client))).to.deep.equal([{ index: 0, name: "I:/FOR RECORDING.snap" }]);
  });

  it("rethrows the describe failure when no leaf can supply a name", async () => {
    const client = new FakeClient();
    client.describeThrows = true;
    client.getThrows = true;
    let error: Error | undefined;
    try {
      await getSceneList(ctxFor(client));
    } catch (err) {
      error = err as Error;
    }
    expect(error, "expected the describe failure to surface").to.be.instanceOf(Error);
    expect(error!.message).to.match(/describe failed/);
  });

  it("returns an honest empty list when the console reports no scene name at all", async () => {
    const client = new FakeClient();
    client.describeLines = ["$scenes list []"];
    client.getThrows = true;
    expect(await getSceneList(ctxFor(client))).to.deep.equal([]);
  });
});

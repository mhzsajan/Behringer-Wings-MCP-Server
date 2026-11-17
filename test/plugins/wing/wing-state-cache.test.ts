import { expect } from "chai";
import { CHANNEL_COUNT } from "../../../src/plugins/wing/wing-node-paths.js";
import { WingStateCache } from "../../../src/plugins/wing/wing-state-cache.js";

describe("WingStateCache TTL", () => {
  it("reads a value while it is fresh and treats it as a miss once it expires", () => {
    let now = 1_000;
    const cache = new WingStateCache({ ttlMs: 1_000, now: () => now });
    cache.applyChange({ path: "/ch/1/name", value: "Kick" });

    expect(cache.get("/ch/1/name")?.value).to.equal("Kick");
    expect(cache.peek("/ch/1/name")?.value).to.equal("Kick");
    expect(cache.has("/ch/1/name")).to.equal(true);

    now += 1_001;
    expect(cache.get("/ch/1/name"), "expired values must not be served").to.equal(undefined);
    expect(cache.peek("/ch/1/name")).to.equal(undefined);
    expect(cache.has("/ch/1/name")).to.equal(false);
    expect(cache.stats().stale).to.equal(1);
  });

  it("a fresh push refreshes that path's TTL", () => {
    let now = 0;
    const cache = new WingStateCache({ ttlMs: 100, now: () => now });
    cache.applyChange({ path: "/ch/1/name", value: "Kick" });
    now = 90;
    cache.applyChange({ path: "/ch/1/name", value: "Snare" });
    now = 150; // 60ms since the refresh, 150ms since the original push
    expect(cache.get("/ch/1/name")?.value).to.equal("Snare");
    expect(cache.stats().stale).to.equal(0);
  });

  it("stops including a channel in snapshots once any of its three fields expires", () => {
    let now = 0;
    const cache = new WingStateCache({ ttlMs: 100, now: () => now });
    cache.applyChange({ path: "/ch/1/name", value: "Kick" });
    cache.applyChange({ path: "/ch/1/mute", value: 0 });
    cache.applyChange({ path: "/ch/1/fdr", value: -6 });
    expect(cache.snapshotChannels()).to.have.length(1);

    now = 101;
    expect(cache.snapshotChannels()).to.have.length(0);
    expect(cache.stats().stale).to.equal(3);
  });

  it("isWarm() expires channels whose fader pushes went stale, and recovers on fresh pushes", () => {
    let now = 0;
    const cache = new WingStateCache({ ttlMs: 100, now: () => now });
    for (let n = 1; n <= CHANNEL_COUNT; n++) {
      cache.applyChange({ path: `/ch/${n}/fdr`, value: 0 });
    }
    expect(cache.isWarm()).to.equal(true);

    now = 101;
    expect(cache.isWarm()).to.equal(false);

    // Refreshing a single channel is not enough — every channel needs a fresh fader.
    cache.applyChange({ path: "/ch/1/fdr", value: -3 });
    expect(cache.isWarm()).to.equal(false);
    for (let n = 2; n <= CHANNEL_COUNT; n++) {
      cache.applyChange({ path: `/ch/${n}/fdr`, value: 0 });
    }
    expect(cache.isWarm()).to.equal(true);
  });

  it("clear() drops entries and their stale count", () => {
    let now = 0;
    const cache = new WingStateCache({ ttlMs: 10, now: () => now });
    cache.applyChange({ path: "/ch/1/name", value: "Kick" });
    now = 50;
    expect(cache.stats().stale).to.equal(1);
    cache.clear();
    expect(cache.get("/ch/1/name")).to.equal(undefined);
    expect(cache.stats()).to.include({ entries: 0, stale: 0, clearedAt: 50 });
  });
});

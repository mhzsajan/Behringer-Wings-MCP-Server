// The default config path must be anchored at the install, not at the working directory: a desktop
// MCP client's cwd is its own, and on macOS it can be almost anywhere.

import { expect } from "chai";
import fs from "node:fs";
import os from "node:os";
import nodePath from "node:path";
import { INSTALL_ROOT, resolveConfigPath } from "../../src/index.js";

describe("absolute config path resolution", () => {
  it("anchors the default relative path at the install root", () => {
    const resolved = resolveConfigPath("./data/config.json");
    expect(nodePath.isAbsolute(resolved)).to.equal(true);
    expect(resolved).to.equal(nodePath.join(INSTALL_ROOT, "data", "config.json"));
  });

  it("resolves .. segments against the install root, not the process cwd", () => {
    expect(resolveConfigPath("./a/../data/config.json")).to.equal(nodePath.join(INSTALL_ROOT, "data", "config.json"));
  });

  it("leaves an absolute path unchanged", () => {
    const abs = nodePath.join(os.tmpdir(), "wing-config", "config.json");
    expect(resolveConfigPath(abs)).to.equal(abs);
  });

  it("points at a real directory holding the package (proves it is the repo/install root)", () => {
    expect(fs.existsSync(nodePath.join(INSTALL_ROOT, "package.json"))).to.equal(true);
  });
});

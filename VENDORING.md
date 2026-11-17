# Vendored WING MCP server — provenance & setup

This repository is a **vendored copy** of the WING OSC/MIDI MCP server used by the StageCraft live show rig. It exists so a fresh Mac can obtain the exact server version the show depends on without relying on the upstream author's private npm package or chat history.

## Provenance (read this before changing anything)

| Field | Value |
|---|---|
| Upstream project | [`bawaaaaah/wing-mcp-server`](https://github.com/bawaaaaah/wing-mcp-server) |
| Upstream package | `@bawaaaaah/wing-mcp-server`, version `0.3.0` in `package.json` (the running rig was provisioned as **v0.3.18** — see `VERSION` file if present) |
| License | **MIT** — full text in [LICENSE](LICENSE); third-party notices in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) |
| Vendored on | 2026-11-17 |
| Why vendored | The npm package needs a `read:packages` token, and the original Windows install hit a `docs/.../aux.md` clone failure. This copy lets the show rig be rebuilt from a repo the band controls. |

**Do not** remove `LICENSE` or `THIRD_PARTY_NOTICES.md`. If you improve the server here, keep the MIT attribution and consider sending fixes upstream.

## What is deliberately NOT included

- `.env` — real values (`MCP_AUTH_TOKEN`, `WING_HOST`, paths) are **per-install secrets**. Only `.env.sample` is tracked.
- `data/config.json` and `data/journal.json` — runtime state (auth token, OAuth clients, passkeys, presets, calibrations). Only `data/config.sample.json` is tracked.
- `node_modules/` — install with `npm ci`.
- `docs/WING_Remote-Protocols-3.1-03.pdf` — copyrighted Music Tribe manual, not redistributable.

**Never commit secrets.** Use `.env.sample` / `data/config.sample.json` as templates; the engineer fills them in on each machine.

## Fresh Mac setup

```bash
# 1. Prereqs: Node (check `node --version`; Node >= 22.6 recommended), npm, git
# 2. Clone THIS repo (not upstream)
git clone https://github.com/mhzsajan/wing-mcp-server.git
cd wing-mcp-server

# 3. Install dependencies (dist/cli.js is already vendored, so no build is required)
npm ci

# 4. Create local config from samples — then EDIT with the engineer's values
cp .env.sample .env
cp data/config.sample.json data/config.json
#    .env: WING_HOST=192.168.1.3, PORT, MCP_AUTH_TOKEN (generate your own), paths
#    data/config.json: adjust presets/calibrations as needed

# 5. Verify the CLI exists
ls -l dist/cli.js
```

Then register the MCP server in OpenCode using the fragment in StageCraft-Graphified
`docs/live-pipeline/OPENCODE-MCP-TEMPLATE.md` (server name **`wing`**, stdio transport,
`--stdio --env <abs>/.env --config <abs>/data/config.json`). Restart OpenCode fully — editing the config alone does not reload MCP in-session.

**HTTP is now opt-in (2026-11-17 rework):** the dashboard only starts when `--http` is passed (or
`MCP_HTTP_ENABLED=1` / persisted `server.transports.http: true`). The show rig uses stdio MCP, so no
extra flag is needed — the dashboard stays off and the console is not exposed over HTTP. Add `--http`
only if an operator explicitly needs the web dashboard; the writable REST/WS surface is then gated by
show mode exactly like MCP tools.

## Verify

- `get_server_capabilities` on the `ablebridge` server → version 0.9.1+, tools 495.
- `wing_status` on the `wing` server → `reachable: true`, host `192.168.1.3`, 140 tools.
- WING console itself: STATIC IP `192.168.1.3` (see StageCraft `NETWORK-SETUP.md`).

## Version / release policy

Tags follow the upstream version (`v0.3.x`). Each release ships an archive of this vendored tree (excluding `node_modules`, `.env`, runtime `data/*.json`) so a Mac can download a known-good snapshot. When the rig updates the server, bump the tag here and document why in the release notes.

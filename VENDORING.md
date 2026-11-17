# Vendored WING MCP server — provenance & setup

This repository is a **vendored, reworked copy** of the WING OSC/MIDI MCP server used by the
StageCraft live show rig. It exists so a fresh Mac can obtain the exact server version the show
depends on without relying on the upstream author's private npm package or chat history.

> **Repo rename (2026-11-17):** this repository was renamed from `mhzsajan/wing-mcp-server` to
> **`mhzsajan/Behringer-Wings-MCP-Server`**. Old GitHub URLs redirect, but all documentation uses
> the new name and URL: `https://github.com/mhzsajan/Behringer-Wings-MCP-Server`.

## Provenance (read this before changing anything)

| Field | Value |
|---|---|
| Upstream project | [`bawaaaaah/wing-mcp-server`](https://github.com/bawaaaaah/wing-mcp-server) |
| Upstream origin | Began from upstream **v0.3.18** (the version first provisioned on the rig). |
| This repo | **v0.4.1** — a reworked derivative, **158 tools** (catalog reports 159), `show` profile, prebuilt `dist/cli.js`, Node >= 22.6. |
| License | **MIT** — full text in [LICENSE](LICENSE); third-party notices in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) |
| Vendored / reworked on | 2026-11-17 |
| Why vendored | The npm package needs a `read:packages` token, and the original Windows install hit a `docs/.../aux.md` clone failure. This copy lets the show rig be rebuilt from a repo the band controls. |

This is a community derivative, **not** a fork endorsed by or affiliated with the upstream author.
**Do not** remove `LICENSE` or `THIRD_PARTY_NOTICES.md`. If you improve the server here, keep the MIT
attribution and consider sending fixes upstream.

## What is deliberately NOT included

- `.env` — real values (`MCP_AUTH_TOKEN`, `WING_HOST`, paths) are **per-install secrets**. Only `.env.sample` is tracked.
- `data/config.json` and `data/journal.json` — runtime state (auth token, OAuth clients, passkeys, presets, calibrations). Only `data/config.sample.json` is tracked.
- `node_modules/` — install with `npm ci`.
- `docs/WING_Remote-Protocols-3.1-03.pdf` — copyrighted Music Tribe manual, not redistributable.

**Never commit secrets.** Use `.env.sample` / `data/config.sample.json` as templates; the engineer
fills them in on each machine. Never document real `.env` or config values in docs — use
placeholders or environment references only.

## Fresh Mac setup

```bash
# 1. Prereqs: Node (check `node --version`; Node >= 22.6 recommended), npm, git
# 2. Clone THIS repo (not upstream)
git clone https://github.com/mhzsajan/Behringer-Wings-MCP-Server.git
cd Behringer-Wings-MCP-Server

# 3. Install dependencies (dist/cli.js is already vendored, so no build is required)
npm ci

# 4. Create local config from samples — then EDIT with the engineer's own values
cp .env.sample .env
cp data/config.sample.json data/config.json
#    .env: WING_HOST, PORT, MCP_AUTH_TOKEN (generate your own), paths — never commit real values
#    data/config.json: adjust presets/calibrations as needed

# 5. Verify the CLI exists
ls -l dist/cli.js
```

Then register the MCP server in OpenCode using the fragment in StageCraft-Graphified
`docs/live-pipeline/OPENCODE-MCP-TEMPLATE.md` (server name **`wing`**, stdio transport,
`--stdio --env <abs>/.env --config <abs>/data/config.json`). Use **absolute** paths: the client's
working directory is not this repo. **Restart OpenCode fully** — editing the config alone does not
reload MCP in-session, and killing stale processes is not a reliable reload.

**HTTP is opt-in (2026-11-17 rework):** the dashboard only starts when `--http` is passed (or
`MCP_HTTP_ENABLED=1` / persisted `server.transports.http: true`). The show rig uses stdio MCP, so no
extra flag is needed — the dashboard stays off and the console is not exposed over HTTP. Add `--http`
only if an operator explicitly needs the web dashboard; the writable REST/WS surface is then gated by
show mode exactly like MCP tools.

See the [README](README.md) for tool profiles, show-critical facts, safety, verification and the
known limits (scene SAVE is impossible; meter stream and scene list are under investigation).

## Verify

- `wing_status` on the `wing` server → `reachable: true`, host `192.168.1.3`, model `wing-rack`, 158 tools.
- `wing_get_many(['/$syscfg/ipmode','/bus/11/mute','/bus/12/mute','/fx/5/time'])` → `STATIC / 1 / 1 / 499`.
- WING console itself: STATIC IP `192.168.1.3` (see StageCraft `NETWORK-SETUP.md`).
- For the rest of the stack (AbleSet / AbleBridgePlus), see the StageCraft-Graphified live-pipeline docs.

## Version / release policy

Tags are this repo's own (`v0.4.1` and later; upstream tags were `v0.3.x`). Each release ships an
archive of this vendored tree (excluding `node_modules`, `.env`, runtime `data/*.json`) so a Mac can
download a known-good snapshot. When the rig updates the server, bump the tag here and document why
in the release notes. The vendored fork diverges from upstream, so track versions against this
repo, not the upstream release history.

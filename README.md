# Behringer Wings MCP Server

A vendored, reworked MCP server that lets an AI assistant — or the bundled web dashboard —
control a Behringer WING mixing console over its own OSC protocol. This repo is the WING control
layer for the StageCraft live-show rig, pinned to a known-good version so a fresh Mac can rebuild
the exact setup the show depends on.

> **Current state (v0.4.2, verified 2026-11-17):** 158 tools (the MCP tool catalog currently reports
> 159 — a small count discrepancy that is being checked), `show` profile available, prebuilt
> `dist/cli.js`, Node >= 22.6. The console is a WING Rack at **192.168.1.3:2223** (OSC over UDP).

> **👋 Brand new here? [See the show in 5 simple pictures](docs/EASY-PICTURE.md)** — no technical words, just what you press.![Illustration of the Behringer WING Compact-class desk](docs/images/wing-compact.svg)

![Illustration of how the desk connects to AI, laptop, phone and router](docs/images/mcp-ai-mix.svg)

> *Both are illustrations (not product photos). The show uses a WING Rack; the Compact picture shows
> the same control surface in a smaller format. If you're here to run the show rather than configure
> it, start with [docs/FOR-HUMANS.md](docs/FOR-HUMANS.md).*

## Credits

This is a vendored, reworked copy of [bawaaaaah/wing-mcp-server](https://github.com/bawaaaaah/wing-mcp-server)
(MIT, © 2026 Bawaaaaah), adapted for the StageCraft live rig. All credit for the original design
and code goes to its author. This repository is a community derivative maintained by the band — it
is **not** endorsed by, affiliated with, or supported by the upstream author. This repo was renamed
from `mhzsajan/wing-mcp-server` to `mhzsajan/Behringer-Wings-MCP-Server` on 2026-11-17; old GitHub
URLs redirect. The upstream copyright and licence are retained in [LICENSE](LICENSE), with
attributions in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) and full provenance in
[VENDORING.md](VENDORING.md).

## What it does

- **Mixing** — faders, mutes, pan, sends, main assigns, DCAs and mute groups across channels, auxes,
  buses, mains and matrices, over the console's OSC control port.
- **Processing** — EQ, gate and dynamics, including the per-model controls of the console's
  compressor and gate emulations.
- **Automatic setup** — auto-gain / auto-compress / auto-gate driven by live meter readings, and a
  pink-noise auto-EQ for matrix/bus/main strips with measurement-mic calibration.
- **Presets and snapshots** — save/load/delete node-tree presets; curated, verified **server-side**
  show-state snapshots. (These are not console scenes — see [Limits](#limits).)
- **Console features** — input patching, inserts, processing order, solo/monitor, talkback, scribble
  strips, GPIO, USB player, RTA and metering, OSC mirroring.
- **Show tooling** — the `show` profile bundles the show-critical tools: verified scene recall,
  FX/ALT helpers, one-call emergency mute with restore (`wing_panic` / `wing_panic_restore`),
  state diff, engineer handoff report, level watch, composed cues and outbound OSC macros.
- **Safe, auditable writes** — writes are verified by reading back, can be dry-run, are journaled
  for undo, and can be gated behind an explicit-confirm show mode.

It exposes all of this as MCP tools to a stdio client (e.g. OpenCode / Claude) and, optionally,
through a React dashboard.

## Quick start (Mac)

This is the show-rig path: run from a checkout, over stdio, with the dashboard off.

```bash
# 1. Clone THIS repo (not upstream), then install dependencies.
git clone https://github.com/mhzsajan/Behringer-Wings-MCP-Server.git
cd Behringer-Wings-MCP-Server
npm ci                         # dist/cli.js is prebuilt — no build step needed

# 2. Create local config from the samples, then fill in values on THIS machine.
cp .env.sample .env
cp data/config.sample.json data/config.json
#    Use placeholders / the engineer's own values only — never commit real tokens or paths.

# 3. Confirm the console is reachable, then register the `wing` MCP client (stdio).
#    Use ABSOLUTE paths for --env and --config; the client's cwd is not this folder.
node dist/cli.js --stdio --env /abs/path/.env --config /abs/path/data/config.json
```

Register the MCP server in OpenCode using the fragment in StageCraft-Graphified
`docs/live-pipeline/OPENCODE-MCP-TEMPLATE.md` (name **`wing`**, stdio, with
`--stdio --env <abs>/.env --config <abs>/data/config.json`). **Fully restart OpenCode** after
editing the config — editing it alone does not reload MCP in-session. A full app restart is the
only reliable reload; do not kill stale MCP processes to force one.

HTTP is opt-in: the dashboard only starts with `--http` (or `MCP_HTTP_ENABLED=1` / a persisted
`server.transports.http: true`). The rig uses stdio only, so the dashboard stays off and the
console is not exposed over HTTP.

For the upstream package / container installers and all configuration knobs, see the docs index
below. Most `WING_*` variables only **seed** `data/config.json` on first boot; afterwards the file
is the source of truth.

## Tools & profiles

Every tool is advertised on each `tools/list` (the full surface is ~26,000 tokens), so a profile
selects a subset without changing what any tool does. The WING plugin ships five:

| Profile | What it exposes |
| --- | --- |
| `all` | Every group (default). |
| `core` | Day-to-day live-show families — channels, buses, DCAs, scenes, sends, fades, names, history/undo/status and the generic escape hatch. |
| `show` | The show-critical subset: generic + journal, channel, bus/main, DCA, names, selected strip, meters, scenes, verified scene recall, show-state snapshot, FX/ALT helpers and OSC macros. **Recommended for the rig.** |
| `safe` | Read-only tools only — no fader move, scene recall or other write is possible. Computed per tool, not per group. |
| `none` | Nothing; a blank slate for `enable`. |

Select with `MCP_TOOL_PROFILE=show`, `tools.profile` in `data/config.json`, or the dashboard's
Tools page. `enable` / `disable` accept group ids or exact tool names and override the profile.
Hiding a tool hides it from `tools/list` and refuses `tools/call` on every transport. An unknown
profile name falls back to read-only tools (never to full access).

## Show-critical facts

Verified live on the rig **2026-11-17**. Treat these as observed facts with that date, not as rules
that bind future work — re-verify after firmware, network or console changes.

- **Address:** WING Rack at `192.168.1.3`, OSC control on **UDP 2223**. The IP is **static** (set
  from the console front panel); a router DHCP reservation for its MAC is kept only as a guard
  against another device taking `.3`. See StageCraft `NETWORK-SETUP.md`.
- **FX buses:** `/bus/11` = **REVERB**, `/bus/12` = **DELAY**. Mute value **0 = ON (FX on), 1 = OFF**
  (stopped / FX off). Both were restored to `1` after testing.
- **ALT input:** `/ch/N/in/set/altsrc` — **0 = main/live, 1 = ALT/backing**. AbleSet Canvas buttons
  drive this directly with raw OSC; no named connection or MIDI port is required.
- **Numeric OSC params require `,f` type tags** — the WING silently ignores `,i`-tagged numbers.
  Fixed in v0.4.0; keep this in mind for any new outbound OSC code.
- **Metering is a separate TCP stream**, not the UDP OSC control path (see [Limits](#limits)).
- Delay-follows-tempo fallback: bus 12 FX5 `ST-DL`, `/fx/5/time` in ms (1/8 note = 30000/BPM);
  MIDI clock sync does not work on this console.

## Safety

Writes take effect immediately and are audible during a show. The safety levers the rig relies on:

- **`showMode`** (`WING_SHOW_MODE` / `plugins.wing.showMode`) — when on, refuses any audible write
  from an MCP tool **or** dashboard REST/WebSocket route unless the call passes `confirm: true`.
  Cosmetic changes (name, colour, icon, LED, tags) stay available.
- **`dryRun: true`** — previews a supported write without changing the console. Use it before
  applying anything on a live desk, especially scene recall and the composed show cues.
- **Verified writes** — generic and identity writes are read back and report
  `previous / sent / stored / match`; `MISMATCH` means the console stored something else, not `OK`.
- **Journal & audit** — every write batch is journaled with its previous value; `wing_history`
  lists batches and `wing_undo` restores one. The journal keeps the last 200 batches / 4 MB.
- **Secrets** — `data/config.json` and `.env` are per-install secrets and are never committed.
  The auth token is never logged; read it with `wing-mcp-server --print-token`. Only `.env.sample`
  and `data/config.sample.json` are tracked. Never put real tokens, passwords or paths in docs.

These are defaults worth knowing, not a rulebook — use judgement for the situation in front of you.

## Verification

A known-good rig answers like this (2026-11-17):

- `wing_status` → `reachable: true`, host `192.168.1.3`, model `wing-rack`, a scene loaded,
  0 unsaved changes.
- `wing_list_names` → real strip names (KICK REC, HANDSONIC REC, MODULE - L/R, SNARE DRM, …).
- `wing_get_many(['/$syscfg/ipmode', '/bus/11/mute', '/bus/12/mute', '/fx/5/time'])`
  → `STATIC / 1 / 1 / 499`.
- `npm test` — Mocha against an in-process mock console, no hardware needed. `npm run lint` and
  `npm run typecheck` are the other local checks.

After any code or MCP-config change, **fully restart OpenCode** and re-run `wing_status`; a client
that was not restarted keeps serving the old tool set. If a read looks wrong, re-verify it live
before assuming the server is broken — two features below are genuinely under investigation.

## Integration with the show stack

This repo is one layer of a larger rig. The boundaries matter more than the wiring:

- **AbleSet** — the show brain and single source of truth for setlist, songs, sections and timing.
- **AbleBridgePlus** — the Ableton Live bridge (transport, clips, meters, show macros, OSC helpers).
- **This server** — the WING console control layer only.
- **AI / OpenCode** — build-time authoring and diagnosis; **never** in the runtime show path.

Do **not** duplicate show state here. Setlist/song/section state stays in AbleSet and
AbleBridgePlus. This server's show-state snapshots are small, curated, verified **OSC snapshots** —
explicitly not console scenes and not a second source of show truth. A second show-state truth is
deferred by design.

## Limits

Be explicit about these; they are not fixed by this repo:

- **Console scene SAVE over OSC is impossible.** `$ctl/lib/$action` supports GO / GOTAG / NEXT /
  PREV only — there is no save command. Author and save scenes on the console itself; use the
  server-side snapshots as the honest substitute.
- **Under investigation (live 2026-11-17; another agent owns these — do not claim they are fixed):**
  - The **meter stream** (TCP, separate from OSC) is not delivering samples on the rig.
  - The **console scene list** returns empty via a plain GET.
- Expect rough edges on WING models/firmware this build has never met.

## Docs index

| Topic | Doc |
| --- | --- |
| **Start here if you're not technical** — plain-language guide, the three buttons, troubleshooting | [docs/FOR-HUMANS.md](docs/FOR-HUMANS.md) |
| **Pictures of how it all fits** — 6 diagrams (big picture, Play, ALT, profiles, safety, IP map) | [docs/DIAGRAMS.md](docs/DIAGRAMS.md) |
| Provenance, no-secrets rule, fresh-Mac setup | [VENDORING.md](VENDORING.md) |
| Completed / open / impossible work | [ROADMAP.md](ROADMAP.md) |
| `data/config.json`, transports, tool profiles, security | [docs/configuration.md](docs/configuration.md) |
| Upstream npm package install | [docs/install-npm.md](docs/install-npm.md) |
| Upstream Docker image install | [docs/install-docker.md](docs/install-docker.md) |
| Remote access, OAuth, hardening | [docs/remote-access.md](docs/remote-access.md) |
| Tablet / app bridge and safes | [docs/bridge.md](docs/bridge.md) |
| Dashboard live channel (`/api/ws`) | [docs/websocket-protocol.md](docs/websocket-protocol.md) |
| WING OSC node tree and protocol notes | [docs/wing-protocol/](docs/wing-protocol/) |
| macOS menu-bar launcher | [macos/README.md](macos/README.md) |
| Licence and attribution | [LICENSE](LICENSE), [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) |

The npm/Docker/remote-access pages describe the **upstream** published package and image; the
vendoring and setup details for this repo are in [VENDORING.md](VENDORING.md).

## License

MIT — see [LICENSE](LICENSE). The upstream work is MIT © 2026 Bawaaaaah; keep that copyright notice
and the notices in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) intact. Music Tribe's
`docs/WING_Remote-Protocols-3.1-03.pdf` protocol manual is **not** redistributed here and is not
covered by this licence — get it from Behringer's WING product page.

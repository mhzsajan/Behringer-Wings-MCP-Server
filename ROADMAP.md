# Roadmap

Planned and decided work. Short on purpose; long design notes live under `docs/`.

## Completed (live-show console layer)

- **Second batch (v0.4.1, 2026-11-17)** — `wing_panic` / `wing_panic_restore` (one-call emergency
  mute + snapshot/restore), `wing_show_state_diff` (read-only snapshot comparison),
  `wing_console_report` (engineer handoff report), `wing_level_watch` (meter over-level → OSC alert),
  `wing_show_cue` (composed scene + FX + ALT + OSC cue, dry-run + stop-on-failure), and
  `wing_scene_recall_safe` (auto-snapshot → recall → auto-restore on failure). Tool surface: 158.
- **Verified scene recall** — `wing_scene_recall_verified` resolves by name/tag and reports before→after
  with an explicit success flag; `wing_scene_recall_batch` previews, applies in order, stops on the
  first failure and caps at 20 steps. Still no console scene SAVE (see Deferred).
- **Show-state snapshots** — `wing_show_state_snapshot` / `_list` / `_restore` capture and verify a
  small, curated set of OSC leaves. These are **server-side snapshots, not console scenes**, and do
  not duplicate AbleSet/AbleBridgePlus's ownership of setlist and song state.
- **FX/ALT convenience** — one-call REVERB/DELAY bus set (`/bus/11`, `/bus/12`, 0=ON/1=OFF) and a
  per-channel Main/Alt wrapper, both through the verified-write path with the firmware caveat about
  Alt→Main documented on the tool.
- **Outbound OSC macros** — `wing_osc_burst` and named save/list/run/delete send plain UDP OSC to
  *external* targets (lighting/TD). This is new outbound plumbing, not the one-way console→target
  mirror; fire-and-forget, with a per-message size budget and no delivery guarantee.
- **`show` tool profile** — selects the show-critical groups plus the new tools. `all` stays the
  default. Select via `MCP_TOOL_PROFILE=show`, `tools.profile` in `data/config.json`, or the
  dashboard's Tools page. Dashboard gating for the profile was implemented by another agent.

## Open

- **Native control channel** (`docs/bridge.md` A1/A9): the console's native TCP 2222 / WING-Q
  WebSocket stream is mapped and read-only exploration works; a writable control channel that could
  replace the OSC request/reply path is still to be designed and needs hardware time.
- **Console probe list** — A6 (does the console echo a write to the connection that made it?), A7
  (are OSC `/#<hash>` addresses native node ids? `/#` writes stay refused while anything is safe),
  A15 (does changing a processing model renumber its child nodes?). Each needs a scratch parameter
  and operator go-ahead — they are writes on a live desk.
- **GET reply race** — a subscription push can satisfy a pending GET for the same address; the
  post-subscribe burst is waited out on connect, but a general request/reply correlation fix belongs
  to the native-channel work above.

## Recently diagnosed & fixed in source (2026-11-17 — v0.4.2)

Two live bugs were root-caused and code-fixed; **both need a rebuild + single-process MCP restart**
to take effect on the rig (the running process still serves the old `dist/`):

- **Meter stream** — root cause was **two identical MCP server processes** launched together: only
  one could bind the UDP meter port, and the losing instance's reconnect loop leaked console
  metering sessions until both were deaf. Fix: bind UDP before opening the TCP meter session, close
  the socket on failure, expose `getDiagnostics()`, and make `wing_level_watch` report the real
  transport state with actionable config hints. Verified: TCP 192.168.1.3:2222 is open — this was
  **not** a network/port problem. After restart, run exactly **one** MCP process.
- **Console scene list** — firmware 3.1.2 quirk: the `$scenes` enum is empty even with a snapshot
  loaded (a plain GET returns nothing). Fix: when the enum is empty, recover the scene name from
  real leaf reads (`/$ctl/lib/$active`), deduped and placed at its `$actidx`. Live-verified:
  `{"scenes":[{"index":0,"name":"I:/FOR RECORDING.snap"}]}`. No names are ever fabricated.

These were observed facts with the above date, not permanent limitations. Re-verify live after the
restart before assuming either is still broken.

## Deferred / impossible

- **Scene SAVE over OSC** — impossible; `$ctl/lib/$action` supports GO/GOTAG/NEXT/PREV only. There is
  no save command — author and save scenes on the console itself. Snapshots above are the honest
  substitute and are explicitly not console scenes.
- **Second source of show-state truth** — deferred by design. Setlist/song state stays in
  AbleSet/AbleBridgePlus; this server only owns the console layer.
- **OSC bundles and root/namespace dumps** — no WING bundles; a root dump exceeds the 32KB UDP
  datagram cap. Use per-index reads and single-datagram macros instead.

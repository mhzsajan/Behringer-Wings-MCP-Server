import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import dgram from "node:dgram";
import nodePath from "node:path";
import osc from "osc";
import type { OscArgument } from "osc";
import { z } from "zod";
import { getEnvString } from "../../../core/env.js";
import { WingUnavailableError, WingValueError } from "../wing-errors.js";
import { abortableDelay } from "../long-running.js";
import { JsonDirectoryStore } from "../wing-json-dir-store.js";
import { BUS_COUNT, CHANNEL_COUNT } from "../wing-node-paths.js";
import type { WingMeterClient, WingMeterDiagnostics } from "../wing-meter-client.js";
import type { MeterSnapshot } from "../wing-meter-types.js";
import {
  getCurrentScene,
  getSceneList,
  recallScene,
  type CurrentScene,
} from "../wing-scenes.js";
import type { WingPluginContext } from "../wing-plugin.js";
import {
  assertShowModeAllows,
  describeWriteResult,
  writeAssignments,
  type WingWriteResult,
} from "../wing-write.js";
import { splitLeafPath, textResult, wrapWingTool } from "./generic.js";
import { DEFAULT_DELAY_BUS, DEFAULT_REVERB_BUS } from "./show-fx.js";

/**
 * Show-watch tools: read-only level listening with an optional external OSC alert, a one-press
 * multi-step cue, and a snapshot-guarded scene recall.
 *
 * These compose the existing primitives (verified writes, scene recall, the show-state snapshot
 * file format, plain OSC UDP) rather than owning a second copy of show state. Nothing here saves a
 * WING console scene — the console has no OSC command for that.
 */

// ---------------------------------------------------------------------------
// Level watch (read-only on the console; optional fire-and-forget OSC alert)
// ---------------------------------------------------------------------------

const LEVEL_WATCH_MIN_DURATION_MS = 100;
const LEVEL_WATCH_MAX_DURATION_MS = 10_000;
const LEVEL_WATCH_DEFAULT_DURATION_MS = 2_000;
const LEVEL_WATCH_DEFAULT_PEAK_DB = -3;
const LEVEL_WATCH_DEFAULT_HOST = "127.0.0.1";
const LEVEL_WATCH_DEFAULT_PORT = 9000;

/**
 * Meter values from wing-meter-protocol.ts are already dBFS: toDb(word) = word / 256, i.e. the
 * console sends 1/256 dB steps and the parser converts them to dB before they reach a snapshot.
 * `outputL_dB`/`outputR_dB` are therefore real dBFS numbers, NOT a 0..1 normalized scale. The peak
 * reported here is in that same dBFS unit, directly comparable to `peakDb`.
 */
interface LevelReading {
  /** Highest single-channel sample seen, in dBFS. */
  peakDb: number;
  /** Lowest single-channel sample seen, in dBFS. */
  minDb: number;
  /** Number of L/R samples collected from main (master) output meters. */
  sampleCount: number;
  /** Snapshot frames that contained a main-strip meter. */
  frameCount: number;
}

function emptyReading(): LevelReading {
  return { peakDb: -Infinity, minDb: Infinity, sampleCount: 0, frameCount: 0 };
}

/**
 * Read the meter transport's real state. The guard keeps this tool working against meter-like
 * EventEmitters (tests, older builds) that do not expose diagnostics — in that case the failure
 * message says so rather than crashing with a TypeError.
 */
function readMeterState(client: WingMeterClient): WingMeterDiagnostics | null {
  return typeof client.getDiagnostics === "function" ? client.getDiagnostics() : null;
}

/** One-line, honest meter-stream state for the result and for the "no samples" error. */
function describeMeterState(d: WingMeterDiagnostics | null): string {
  if (d === null) return "meter diagnostics unavailable (this build has no getDiagnostics())";
  const ago = (t: number | null): string => (t === null ? "never" : `${Math.max(0, Date.now() - t)}ms ago`);
  const parts = [
    `status ${d.status}`,
    `TCP ${d.tcpConnected ? "connected" : "not connected"} to ${d.host}:${d.tcpPort}`,
    `UDP listen ${d.udpListening ? "bound" : "NOT bound"} on :${d.udpPort}`,
    `${d.subscribedGroupCount} group(s) subscribed (report id ${d.reportId ?? "none"})`,
    `${d.rawPacketsReceived} raw UDP packet(s), last ${ago(d.lastRawPacketAt)}`,
    `${d.snapshotsEmitted} valid snapshot(s), last ${ago(d.lastSnapshotAt)}`,
  ];
  if (d.lastError) parts.push(`last error: ${d.lastError}`);
  return parts.join("; ");
}

/** The shared, unref'd UDP socket used for every outbound OSC datagram from these tools. */
let alertSocket: dgram.Socket | undefined;

function getAlertSocket(): dgram.Socket {
  if (!alertSocket) {
    alertSocket = dgram.createSocket("udp4");
    // An unhandled socket error must not take down the server; a failed send is reported per message.
    alertSocket.on("error", () => {});
    alertSocket.unref();
  }
  return alertSocket;
}

function toOscArgs(args: ReadonlyArray<number | string | boolean>): OscArgument[] {
  return args.map((a) => {
    if (typeof a === "boolean") return { type: a ? "T" : "F", value: true };
    if (typeof a === "number") return { type: Number.isInteger(a) ? "i" : "f", value: a };
    return { type: "s", value: a };
  });
}

interface OscOutcome {
  host: string;
  port: number;
  address: string;
  bytes: number;
  /** The OS accepted the datagram — NOT proof the target received it. */
  sent: boolean;
  error?: string;
}

/** Fire-and-forget plain OSC UDP. `sent` only means the OS accepted the packet. */
function sendOscMessage(target: {
  host: string;
  port: number;
  address: string;
  args: ReadonlyArray<number | string | boolean>;
}): Promise<OscOutcome> {
  let bytes = 0;
  return new Promise<OscOutcome>((resolve) => {
    const outcome: OscOutcome = { host: target.host, port: target.port, address: target.address, bytes: 0, sent: false };
    try {
      const buf = osc.writeMessage({ address: target.address, args: toOscArgs(target.args) });
      bytes = buf.byteLength;
      outcome.bytes = bytes;
      if (bytes > 8192) {
        outcome.error = `encoded packet is ${bytes} bytes, over the 8192-byte budget`;
        resolve(outcome);
        return;
      }
      getAlertSocket().send(buf, target.port, target.host, (err) => {
        if (err) outcome.error = err.message;
        else outcome.sent = true;
        resolve(outcome);
      });
    } catch (err) {
      outcome.error = err instanceof Error ? err.message : String(err);
      resolve(outcome);
    }
  });
}

// ---------------------------------------------------------------------------
// Shared scene resolution (mirrors show-scenes.ts's private helpers)
// ---------------------------------------------------------------------------

interface ResolvedScene {
  target: number;
  byTag: boolean;
  label: string;
  expectedIndex?: number;
  expectedTag?: number;
  expectedName?: string;
}

async function resolveSceneTarget(
  ctx: WingPluginContext,
  input: number | string,
  byIndex = false,
): Promise<ResolvedScene> {
  if (typeof input === "number") {
    if (!Number.isInteger(input) || input < 0) {
      throw new WingValueError("Scene target must be a non-negative integer.");
    }
    return byIndex
      ? { target: input, byTag: false, label: `index ${input}`, expectedIndex: input }
      : { target: input, byTag: true, label: `tag #${input}`, expectedTag: input };
  }
  const trimmed = input.trim();
  if (!trimmed) throw new WingValueError("Scene name or tag is required.");
  const scenes = await getSceneList(ctx);
  const match = scenes.find((s) => s.name.toLowerCase() === trimmed.toLowerCase());
  if (match) {
    return {
      target: match.index,
      byTag: false,
      label: `"${match.name}" (index ${match.index})`,
      expectedIndex: match.index,
      expectedName: match.name,
    };
  }
  if (/^\d+$/.test(trimmed)) {
    const tag = Number(trimmed);
    return byIndex
      ? { target: tag, byTag: false, label: `index ${tag}`, expectedIndex: tag }
      : { target: tag, byTag: true, label: `tag #${tag}`, expectedTag: tag };
  }
  const known = scenes.map((s) => `${s.index}: ${s.name}`).join(", ");
  throw new WingValueError(`No scene named "${input}" on the console. Known scenes: ${known || "(none)"}`);
}

function recallConfirmed(before: CurrentScene, after: CurrentScene, resolved: ResolvedScene): boolean {
  if (resolved.expectedTag !== undefined) return after.tagId === resolved.expectedTag;
  if (resolved.expectedIndex !== undefined && after.index === resolved.expectedIndex) return true;
  if (resolved.expectedName) return after.name.toLowerCase() === resolved.expectedName.toLowerCase();
  return after.index !== before.index || after.tagId !== before.tagId || after.name !== before.name;
}

function describeSceneChange(before: CurrentScene, after: CurrentScene): string {
  const fmt = (s: CurrentScene): string => `#${s.index} "${s.name}" (tag ${s.tagId})`;
  return `${fmt(before)} -> ${fmt(after)}`;
}

// ---------------------------------------------------------------------------
// Shared snapshot logic (mirrors show-state.ts's curated snapshot format)
// ---------------------------------------------------------------------------

const SAFE_SNAPSHOT_NAME = "_safe_recall_last";
const SNAPSHOT_FORMAT_VERSION = 1 as const;

const SnapshotNodeSchema = z.object({
  path: z.string(),
  value: z.union([z.number(), z.string()]).nullable(),
  error: z.string().optional(),
  restorable: z.boolean(),
});

/** Kept byte-compatible with show-state.ts so wing_show_state_restore can read what we save. */
const ShowStateFileSchema = z.object({
  formatVersion: z.literal(SNAPSHOT_FORMAT_VERSION),
  name: z.string().min(1),
  createdAt: z.string(),
  updatedAt: z.string(),
  nodes: z.array(SnapshotNodeSchema).min(1),
});

type SnapshotNode = z.infer<typeof SnapshotNodeSchema>;
type ShowStateFile = z.infer<typeof ShowStateFileSchema>;

interface SnapshotCapture {
  file: ShowStateFile;
  readOk: number;
  readFailed: number;
}

interface SnapshotRestore {
  results: Array<{ path: string; text: string; ok: boolean }>;
  skipped: string[];
  ok: boolean;
}

function safeStateStore(): JsonDirectoryStore<ShowStateFile> {
  return new JsonDirectoryStore<ShowStateFile>({
    dir:
      getEnvString("WING_SHOW_STATES_DIR", "") ||
      nodePath.join(nodePath.dirname(getEnvString("MCP_CONFIG_PATH", "./data/config.json")), "show-states"),
    schema: ShowStateFileSchema,
    logName: "wing-show-watch-state-store",
    what: "Show state",
  });
}

/** The same curated, show-useful leaves as wing_show_state_snapshot's default set. */
function defaultNodes(): string[] {
  const nodes = ["/bus/11/mute", "/bus/12/mute", "/io/altsw"];
  for (const leaf of ["$actidx", "$active", "$actshow", "$activeid"]) {
    nodes.push(`/$ctl/lib/${leaf}`);
  }
  for (let ch = 1; ch <= 4; ch++) {
    nodes.push(`/ch/${ch}/fdr`, `/ch/${ch}/mute`);
  }
  for (let dca = 1; dca <= 4; dca++) {
    nodes.push(`/dca/${dca}/fdr`, `/dca/${dca}/mute`);
  }
  return nodes;
}

function isRestorable(path: string): boolean {
  // Scene-control leaves are a read-only mirror of console state; never written back.
  return !path.startsWith("/$ctl/");
}

async function captureSnapshot(ctx: WingPluginContext, name: string): Promise<SnapshotCapture> {
  const paths = [...new Set(defaultNodes())];
  const captured: SnapshotNode[] = [];
  for (const path of paths) {
    try {
      const result = await ctx.client.get(path);
      if (result.kind === "leaf") {
        captured.push({ path, value: result.value, restorable: isRestorable(path) });
      } else {
        captured.push({ path, value: null, error: "path is a branch, not a leaf", restorable: isRestorable(path) });
      }
    } catch (err) {
      captured.push({ path, value: null, error: err instanceof Error ? err.message : String(err), restorable: isRestorable(path) });
    }
  }
  // The safe-recall snapshot is deliberately overwritten each time: it always means "the state
  // immediately before the most recent guarded recall", so it is safe to use as a manual undo point.
  const file = await safeStateStore().save(name, (existing, slug) => {
    const now = new Date().toISOString();
    return {
      formatVersion: SNAPSHOT_FORMAT_VERSION,
      name,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
      nodes: captured,
    } satisfies ShowStateFile;
  });
  return {
    file,
    readOk: captured.filter((n) => n.value !== null).length,
    readFailed: captured.filter((n) => n.value === null).length,
  };
}

async function restoreSnapshot(
  ctx: WingPluginContext,
  file: ShowStateFile,
  opts: { dryRun?: boolean; confirm?: boolean },
): Promise<SnapshotRestore> {
  const skipped: string[] = [];
  const results: Array<{ path: string; text: string; ok: boolean }> = [];
  for (const node of file.nodes) {
    if (!node.restorable) {
      skipped.push(`${node.path} (reference only)`);
      continue;
    }
    if (node.value === null) {
      skipped.push(`${node.path} (unreadable at capture time)`);
      continue;
    }
    const { baseNode, key } = splitLeafPath(node.path);
    const result: WingWriteResult = await writeAssignments(ctx, baseNode, { [key]: node.value }, opts);
    results.push({ path: node.path, text: describeWriteResult(result), ok: result.ok });
  }
  return { results, skipped, ok: results.every((r) => r.ok) };
}

// ---------------------------------------------------------------------------
// Cue step schemas
// ---------------------------------------------------------------------------

export const MAX_CUE_STEPS = 10;

const SceneStepSchema = z.object({
  kind: z.literal("scene"),
  name_or_tag: z.union([z.number().int(), z.string()]).describe("Scene name or numeric tag."),
  byIndex: z.boolean().optional().describe("Treat a number as a list index instead of a tag."),
});

const FxStepSchema = z.object({
  kind: z.literal("fx"),
  reverb_on: z.boolean(),
  delay_on: z.boolean(),
  reverb_bus: z.number().int().min(1).max(BUS_COUNT).optional().describe(`Default ${DEFAULT_REVERB_BUS}.`),
  delay_bus: z.number().int().min(1).max(BUS_COUNT).optional().describe(`Default ${DEFAULT_DELAY_BUS}.`),
});

const AltStepSchema = z.object({
  kind: z.literal("alt"),
  channel: z.number().int().min(1).max(CHANNEL_COUNT).describe("1-based input channel number."),
  on: z.boolean().describe("true = ALT source, false = Main."),
});

const OscMessageSchema = z.object({
  host: z.string().min(1).describe("External target host/IP (plain OSC UDP, NOT the console)."),
  port: z.number().int().min(1).max(65535),
  address: z.string().regex(/^\//).describe("OSC address pattern, starting with '/'."),
  args: z.array(z.union([z.number(), z.string(), z.boolean()])).max(64).default([]),
});

const OscStepSchema = z.object({
  kind: z.literal("osc"),
  messages: z.array(OscMessageSchema).min(1).max(50).describe("One or more plain OSC datagrams to external targets."),
});

const CueStepSchema = z.discriminatedUnion("kind", [SceneStepSchema, FxStepSchema, AltStepSchema, OscStepSchema]);

type CueStep = z.infer<typeof CueStepSchema>;

function describeStep(step: CueStep, index: number, resolved?: ResolvedScene): string {
  const n = `${index}.`;
  switch (step.kind) {
    case "scene":
      return `${n} scene: ${resolved?.label ?? String(step.name_or_tag)} recall, verified`;
    case "fx":
      return `${n} fx: reverb ${step.reverb_on ? "ON" : "OFF"} (bus ${step.reverb_bus ?? DEFAULT_REVERB_BUS}), ` +
        `delay ${step.delay_on ? "ON" : "OFF"} (bus ${step.delay_bus ?? DEFAULT_DELAY_BUS})`;
    case "alt":
      return `${n} alt: channel ${step.channel} -> ${step.on ? "ALT" : "Main"}`;
    case "osc":
      return `${n} osc: ${step.messages.length} datagram(s) -> ` +
        step.messages.map((m) => `${m.host}:${m.port}${m.address}`).join(", ");
  }
}

export function registerShowWatchTools(server: McpServer, ctx: WingPluginContext): void {
  server.registerTool(
    "wing_level_watch",
    {
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: true,
      },
      title: "Wing: Watch master level and optionally send one OSC alert",
      description:
        "Listens to the console's main (master) output meters for a short window (default 2000ms, capped " +
        "at 10000ms) and reports the peak level in dBFS. Requires a live meter stream (TCP:2222 " +
        "control plus UDP meter frames on the configured listen port): if no frames arrive the tool " +
        "fails clearly and reports the meter transport's actual state rather than a fabricated reading. " +
        "The meter protocol's level words are already " +
        "converted to dBFS by the meter client (1/256 dB steps, then word/256) — these are real dBFS " +
        "values, NOT a 0..1 scale, so `peakDb` is directly comparable. Read-only on the console: no " +
        "show mode gate, no console writes. If a peak exceeds `peakDb` and an OSC `address` is given, " +
        "ONE plain OSC UDP message is sent to `host:port` with two float args [peakDbFS, thresholdDbFS] " +
        `(defaults ${LEVEL_WATCH_DEFAULT_HOST}:${LEVEL_WATCH_DEFAULT_PORT}). With no address, or with ` +
        "dryRun: true, nothing is sent — the reading is just reported. The OSC alert is FIRE-AND-FORGET: " +
        "`sent` only means the OS accepted the datagram, with no delivery guarantee — verify on the target.",
      inputSchema: {
        durationMs: z.number().int().min(LEVEL_WATCH_MIN_DURATION_MS).max(LEVEL_WATCH_MAX_DURATION_MS).default(LEVEL_WATCH_DEFAULT_DURATION_MS),
        peakDb: z.number().default(LEVEL_WATCH_DEFAULT_PEAK_DB).describe("Alert threshold in dBFS (default -3)."),
        address: z.string().regex(/^\//).optional().describe("OSC address for the alert. Omit to only report (no send)."),
        host: z.string().optional().describe(`Alert target host (default ${LEVEL_WATCH_DEFAULT_HOST}).`),
        port: z.number().int().min(1).max(65535).optional().describe(`Alert target port (default ${LEVEL_WATCH_DEFAULT_PORT}).`),
        dryRun: z.boolean().optional().describe("Sample and report, but never send the OSC alert."),
      },
    },
    ({ durationMs, peakDb, address, host, port, dryRun }, extra) =>
      wrapWingTool(async () => {
        const meterClient = ctx.meterClient; // capture once: a live getter can re-resolve across the await
        const reading = emptyReading();
        let frames = 0;
        const onSnapshot = (snapshot: MeterSnapshot): void => {
          for (const frame of snapshot.frames) {
            if (frame.type !== "main") continue;
            frames++;
            for (const v of [frame.outputL_dB, frame.outputR_dB]) {
              if (!Number.isFinite(v)) continue;
              reading.sampleCount++;
              reading.peakDb = Math.max(reading.peakDb, v);
              reading.minDb = Math.min(reading.minDb, v);
            }
          }
        };
        meterClient.on("snapshot", onSnapshot);
        try {
          await abortableDelay(durationMs, extra?.signal, "Level watch");
        } finally {
          meterClient.off("snapshot", onSnapshot);
        }
        reading.frameCount = frames;
        const meterState = readMeterState(meterClient);
        const meterStateText = describeMeterState(meterState);
        if (reading.sampleCount === 0) {
          // Honest failure: the TCP control connection can be up while the UDP meter stream is
          // deaf (wrong UDP port, a competing server instance holding the port, a subscription the
          // console never accepted, a parse mismatch). Report what was actually observed and name
          // the knobs to check — never imply a reading was taken when none was.
          throw new WingUnavailableError(
            `Meter stream unavailable — no main (master) meter samples received over ${durationMs}ms. ` +
              `Meter state: ${meterStateText}. ` +
              "Check WING_METER_TCP_PORT (console TCP:2222) / WING_METER_UDP_PORT (local UDP listen) " +
              "and network reachability; make sure no second server instance is competing for the same UDP port.",
          );
        }

        const alerted = reading.peakDb > peakDb && address !== undefined;
        let sent = false;
        let outcome: OscOutcome | undefined;
        if (alerted && !dryRun) {
          outcome = await sendOscMessage({
            host: host ?? LEVEL_WATCH_DEFAULT_HOST,
            port: port ?? LEVEL_WATCH_DEFAULT_PORT,
            address,
            args: [reading.peakDb, peakDb],
          });
          sent = outcome.sent;
        }
        const text = [
          `Master level over ${durationMs}ms: peak ${reading.peakDb.toFixed(1)} dBFS, ` +
            `min ${reading.minDb.toFixed(1)} dBFS (${reading.sampleCount} L/R samples from ${reading.frameCount} frames).`,
          `Threshold ${peakDb} dBFS: ${reading.peakDb > peakDb ? "EXCEEDED" : "not exceeded"}.`,
          `Meter stream: ${meterStateText}.`,
          address === undefined
            ? "No OSC address given — reading only, nothing sent."
            : dryRun
              ? "DRY RUN — alert would be sent on a real call; nothing sent."
              : alerted
                ? `Alert ${sent ? "handed to OS" : "FAILED"} at ${host ?? LEVEL_WATCH_DEFAULT_HOST}:${port ?? LEVEL_WATCH_DEFAULT_PORT}${address}` +
                  (outcome?.error ? ` (${outcome.error})` : "") +
                  ". Fire-and-forget: no delivery guarantee."
                : "Below threshold — no alert sent.",
        ].join("\n");
        return {
          content: [textResult(text)],
          structuredContent: {
            durationMs,
            peakDbThreshold: peakDb,
            address: address ?? null,
            host: address === undefined ? null : host ?? LEVEL_WATCH_DEFAULT_HOST,
            port: address === undefined ? null : port ?? LEVEL_WATCH_DEFAULT_PORT,
            dryRun: Boolean(dryRun),
            reading,
            alerted,
            sent,
            outcome: outcome ?? null,
            meterStatus: meterState?.status ?? null,
            meterState: meterStateText,
            scale: "dBFS (meter words are 1/256 dB steps, converted to dB by the meter client)",
          },
          isError: alerted && !dryRun && !sent ? true : undefined,
        };
      }),
  );

  server.registerTool(
    "wing_show_cue",
    {
      annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: false,
        openWorldHint: true,
      },
      title: "Wing: One-press show cue (scene + FX + ALT + OSC)",
      description:
        "A single button for a band member: up to 10 steps, run IN ORDER, stopping at the first " +
        "failure. Each step is verified — scene recall reads the current scene back, FX/ALT go " +
        "through the verified bulk-set path (previous -> sent -> read-back, MISMATCH reported, " +
        "journaled), and OSC sends plain fire-and-forget UDP to external targets. `dryRun: true` " +
        "prints the full plan without writing or sending anything. This is a SYNCHRONOUS sequence: " +
        "there is no timing or scheduling between steps. Scene recall replaces the console's live " +
        "state (there is no OSC command to save a scene). While show mode is on, pass confirm: true " +
        "after checking with the operator.",
      inputSchema: {
        steps: z.array(CueStepSchema).min(1).max(MAX_CUE_STEPS)
          .describe(`Ordered steps to run (max ${MAX_CUE_STEPS}): scene / fx / alt / osc.`),
        dryRun: z.boolean().optional().describe("Print the full plan without writing or sending."),
        confirm: z.boolean().optional().describe("Required for audible steps while show mode is on."),
      },
    },
    ({ steps, dryRun, confirm }) =>
      wrapWingTool(async () => {
        assertShowModeAllows(ctx, ["/$ctl/lib/$action"], confirm);

        // Resolve every scene up front so a typo in a later step cannot leave the console half-cued.
        const resolvedScenes: Array<ResolvedScene | undefined> = [];
        for (const step of steps) {
          if (step.kind === "scene") resolvedScenes.push(await resolveSceneTarget(ctx, step.name_or_tag, step.byIndex ?? false));
          else resolvedScenes.push(undefined);
        }
        const plan = steps.map((step, i) => describeStep(step, i + 1, resolvedScenes[i]));

        if (dryRun) {
          return {
            content: [textResult(
              [`DRY RUN — ${steps.length} cue step(s) planned, nothing written or sent:`, ...plan,
                "Call again without dryRun (and with confirm: true while show mode is on) to apply."].join("\n"),
            )],
            structuredContent: { dryRun: true, plan, results: [] },
          };
        }

        interface StepResult {
          step: number;
          kind: CueStep["kind"];
          description: string;
          success: boolean;
          skipped?: boolean;
          [key: string]: unknown;
        }
        const results: StepResult[] = [];
        let stop = false;

        for (let i = 0; i < steps.length; i++) {
          const step = steps[i];
          const base: StepResult = { step: i + 1, kind: step.kind, description: plan[i], success: false };
          if (stop) {
            results.push({ ...base, skipped: true });
            continue;
          }
          try {
            if (step.kind === "scene") {
              const resolved = resolvedScenes[i]!;
              const before = await getCurrentScene(ctx);
              const ack = await recallScene(ctx, resolved.target, resolved.byTag);
              const after = await getCurrentScene(ctx);
              const confirmed = recallConfirmed(before, after, resolved);
              const success = ack.ok && confirmed;
              results.push({
                ...base,
                resolved,
                before,
                after,
                ack,
                confirmed,
                success,
                detail: `${ack.status}; ${describeSceneChange(before, after)}; confirmed: ${confirmed ? "yes" : "no"}`,
              });
              if (!success) stop = true;
            } else if (step.kind === "fx") {
              const writes: WingWriteResult[] = [];
              const rev = step.reverb_bus ?? DEFAULT_REVERB_BUS;
              const dly = step.delay_bus ?? DEFAULT_DELAY_BUS;
              if (rev === dly) throw new WingValueError("Reverb and delay cannot be the same bus.");
              for (const target of [
                { label: "reverb", bus: rev, on: step.reverb_on },
                { label: "delay", bus: dly, on: step.delay_on },
              ]) {
                writes.push(await writeAssignments(ctx, `/bus/${target.bus}`, { mute: target.on ? 0 : 1 }, { confirm }));
              }
              const success = writes.every((w) => w.ok);
              results.push({
                ...base,
                reverbBus: rev,
                delayBus: dly,
                writes,
                success,
                detail: writes.map((w, j) => `${j === 0 ? "reverb" : "delay"}: ${w.status}`).join("; "),
              });
              if (!success) stop = true;
            } else if (step.kind === "alt") {
              const write = await writeAssignments(
                ctx,
                `/ch/${step.channel}/in/set`,
                { altsrc: step.on ? 1 : 0 },
                { confirm },
              );
              results.push({
                ...base,
                channel: step.channel,
                on: step.on,
                write,
                detail: describeWriteResult(write),
                success: write.ok,
              });
              if (!write.ok) stop = true;
            } else {
              // OSC is external fire-and-forget: it cannot be "verified" beyond the OS accepting it.
              const outcomes: OscOutcome[] = [];
              for (const m of step.messages) {
                outcomes.push(await sendOscMessage({ host: m.host, port: m.port, address: m.address, args: m.args }));
              }
              const success = outcomes.every((o) => o.sent);
              results.push({
                ...base,
                outcomes,
                success,
                detail: `${outcomes.filter((o) => o.sent).length}/${outcomes.length} datagram(s) handed to OS (no delivery guarantee)`,
              });
              if (!success) stop = true;
            }
          } catch (err) {
            // A validation/transport failure in one step is itself a failure: stop, report it, skip the rest.
            results.push({ ...base, success: false, error: err instanceof Error ? err.message : String(err) });
            stop = true;
          }
        }

        const succeeded = results.filter((r) => r.success === true).length;
        const failed = results.filter((r) => r.success === false && r.skipped !== true).length;
        const skipped = results.filter((r) => r.skipped === true).length;
        const text = [
          `Show cue: ${succeeded} succeeded, ${failed} failed, ${skipped} skipped of ${results.length}`,
          ...results.map((r) =>
            `  ${r.step}. ${r.description}: ${r.skipped ? "SKIPPED (stopped after an earlier failure)" : r.success ? "OK" : "FAILURE"}` +
            (r.skipped ? "" : ` — ${String(r.detail ?? r.error ?? "")}`),
          ),
        ].join("\n");
        return {
          content: [textResult(text)],
          structuredContent: {
            dryRun: false,
            plan,
            results,
            summary: { total: results.length, succeeded, failed, skipped },
          },
          isError: failed > 0 ? true : undefined,
        };
      }),
  );

  server.registerTool(
    "wing_scene_recall_safe",
    {
      annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: true,
        openWorldHint: true,
      },
      title: "Wing: Recall a scene with an automatic undo snapshot",
      description:
        "Before recalling, captures the show-critical leaves into a server-side snapshot named " +
        '"' + SAFE_SNAPSHOT_NAME + '" (the same file format as wing_show_state_snapshot, so ' +
        "wing_show_state_restore can undo it manually). Then recalls the scene by name or numeric " +
        "tag with read-back verification. If the recall fails OR the read-back disagrees, the " +
        "snapshot is restored automatically and `restored: true` is reported; on success the " +
        "snapshot is LEFT in place for a manual undo and its name is reported. This is a snapshot of " +
        "curated OSC leaves, NOT a console scene — it cannot restore fades or anything outside those " +
        "leaves, and a scene recall still replaces the console's live state. `dryRun: true` previews " +
        "the snapshot and recall without writing anything. While show mode is on, pass confirm: true " +
        "after checking with the operator.",
      inputSchema: {
        name_or_tag: z.union([z.number().int(), z.string()]).describe("Scene name or numeric tag."),
        dryRun: z.boolean().optional().describe("Preview the snapshot + recall without writing."),
        confirm: z.boolean().optional().describe("Required for this audible write while show mode is on."),
      },
    },
    ({ name_or_tag, dryRun, confirm }) =>
      wrapWingTool(async () => {
        assertShowModeAllows(ctx, ["/$ctl/lib/$action"], confirm);
        const resolved = await resolveSceneTarget(ctx, name_or_tag);

        if (dryRun) {
          const before = await getCurrentScene(ctx);
          return {
            content: [textResult(
              `DRY RUN — would capture ${defaultNodes().length} leaves into snapshot "${SAFE_SNAPSHOT_NAME}", ` +
              `then recall ${resolved.label}. Current scene: #${before.index} "${before.name}" (tag ${before.tagId}). ` +
              "On failure it would restore the snapshot automatically.",
            )],
            structuredContent: {
              dryRun: true,
              name_or_tag,
              resolved,
              snapshotName: SAFE_SNAPSHOT_NAME,
              recallPlanned: true,
              restored: false,
            },
          };
        }

        const capture = await captureSnapshot(ctx, SAFE_SNAPSHOT_NAME);
        const before = await getCurrentScene(ctx);
        const ack = await recallScene(ctx, resolved.target, resolved.byTag);
        const after = await getCurrentScene(ctx);
        const confirmed = recallConfirmed(before, after, resolved);
        const success = ack.ok && confirmed;

        let restored = false;
        let restore: SnapshotRestore | undefined;
        if (!success) {
          // Recall failed or read-back disagreed: put the captured leaves back through the same
          // verified write path. This is itself an audible write; confirm was checked at the top.
          restore = await restoreSnapshot(ctx, capture.file, { confirm });
          restored = true;
        }

        const text = [
          `${dryRun ? "DRY RUN — " : ""}Safe scene recall (${resolved.label}): ${success ? "SUCCESS" : "FAILURE"}`,
          `  recall ack: ${ack.status} (${ack.ok ? "OK" : "FAILED"}); read-back confirmed: ${confirmed ? "yes" : "no"}`,
          `  ${describeSceneChange(before, after)}`,
          `  snapshot "${capture.file.name}" saved (${capture.readOk} read OK, ${capture.readFailed} unreadable).`,
          restored
            ? `  Restored snapshot automatically: ${restore?.results.filter((r) => r.ok).length ?? 0}/${restore?.results.length ?? 0} leaves OK.`
            : `  Snapshot left in place for manual undo: wing_show_state_restore { name: "${capture.file.name}" }.`,
        ].join("\n");
        return {
          content: [textResult(text)],
          structuredContent: {
            dryRun: false,
            name_or_tag,
            resolved,
            before,
            after,
            ack,
            confirmed,
            success,
            snapshotName: capture.file.name,
            snapshot: {
              nodeCount: capture.file.nodes.length,
              readOk: capture.readOk,
              readFailed: capture.readFailed,
            },
            restored,
            restore: restore ?? null,
          },
          isError: success ? undefined : true,
        };
      }),
  );
}

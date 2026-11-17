import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { BUS_COUNT, CHANNEL_COUNT } from "../wing-node-paths.js";
import { WingValueError } from "../wing-errors.js";
import type { WingPluginContext } from "../wing-plugin.js";
import { describeWriteResult, writeAssignments, type WingWriteResult } from "../wing-write.js";
import { textResult, wrapWingTool } from "./generic.js";

/** This show's two FX return buses. Parameters, not hidden constants — another show can override them. */
export const DEFAULT_REVERB_BUS = 11;
export const DEFAULT_DELAY_BUS = 12;

function assertBus(bus: number, label: string): void {
  if (!Number.isInteger(bus) || bus < 1 || bus > BUS_COUNT) {
    throw new WingValueError(`${label} bus ${bus} is out of range (1..${BUS_COUNT}).`);
  }
}

function assertChannel(channel: number): void {
  if (!Number.isInteger(channel) || channel < 1 || channel > CHANNEL_COUNT) {
    throw new WingValueError(`Channel ${channel} is out of range (1..${CHANNEL_COUNT}).`);
  }
}

export function registerShowFxTools(server: McpServer, ctx: WingPluginContext): void {
  server.registerTool(
    "wing_show_fx_set",
    {
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: true,
      },
      title: "Wing: Set show FX sends (reverb + delay)",
      description:
        "One call for this show's two FX return buses: sets REVERB (bus 11 by default) and DELAY " +
        "(bus 12 by default) on or off. The console's mute is inverted on these buses — 0 means ON, " +
        "1 means OFF — which this tool handles for you. Both writes go through the verified path " +
        "(previous -> sent -> read-back, MISMATCH reported, journaled for wing_undo); dryRun previews " +
        "both without sending. Pass reverbBus/delayBus if your show uses different buses. " +
        "While show mode is on, pass confirm: true after checking with the operator.",
      inputSchema: {
        reverb_on: z.boolean().describe("true = reverb bus ON (mute 0), false = OFF (mute 1)."),
        delay_on: z.boolean().describe("true = delay bus ON (mute 0), false = OFF (mute 1)."),
        reverb_bus: z.number().int().min(1).max(BUS_COUNT).optional().describe(`Default ${DEFAULT_REVERB_BUS}.`),
        delay_bus: z.number().int().min(1).max(BUS_COUNT).optional().describe(`Default ${DEFAULT_DELAY_BUS}.`),
        dryRun: z.boolean().optional(),
        confirm: z.boolean().optional().describe("Required for this audible write when show mode is on."),
      },
    },
    ({ reverb_on, delay_on, reverb_bus, delay_bus, dryRun, confirm }) =>
      wrapWingTool(async () => {
        const rev = reverb_bus ?? DEFAULT_REVERB_BUS;
        const dly = delay_bus ?? DEFAULT_DELAY_BUS;
        assertBus(rev, "Reverb");
        assertBus(dly, "Delay");
        if (rev === dly) throw new WingValueError("Reverb and delay cannot be the same bus.");

        const writes = [
          { label: "reverb", bus: rev, on: reverb_on },
          { label: "delay", bus: dly, on: delay_on },
        ];
        const results: Array<{ label: string; bus: number; on: boolean; result: WingWriteResult }> = [];
        for (const w of writes) {
          const result = await writeAssignments(ctx, `/bus/${w.bus}`, { mute: w.on ? 0 : 1 }, { dryRun, confirm });
          results.push({ label: w.label, bus: w.bus, on: w.on, result });
        }
        const allOk = results.every((r) => r.result.ok === true);
        const text = [
          `${dryRun ? "DRY RUN — " : ""}Show FX: reverb ${reverb_on ? "ON" : "OFF"} (bus ${rev}), delay ${delay_on ? "ON" : "OFF"} (bus ${dly})`,
          ...results.flatMap((r) => [`${r.label} (bus ${r.bus}):`, describeWriteResult(r.result)]),
        ].join("\n");
        return {
          content: [textResult(text)],
          structuredContent: { reverbBus: rev, delayBus: dly, reverbOn: reverb_on, delayOn: delay_on, dryRun: Boolean(dryRun), results },
          isError: allOk ? undefined : true,
        };
      }),
  );

  server.registerTool(
    "wing_show_alt_set",
    {
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: true,
      },
      title: "Wing: Set a channel's Main/Alt source",
      description:
        "Thin wrapper over the verified write to /ch/N/in/set/altsrc (1 = ALT, 0 = Main), with " +
        "read-back and MISMATCH reporting; dryRun previews it. FIRMWARE CAVEAT, verified live on this " +
        "console: Main -> Alt reliably sticks, but Alt -> Main was ACKed OK without being applied once a " +
        "strip had already been switched to Alt. ALWAYS check `results[0].match` in the result. For a " +
        "reliable return to Main behaviour, turn the console-wide Alt switch off with " +
        "wing_set_global_alt_switch (on: false) — that forces Main everywhere regardless of any stored " +
        "per-strip selection. Do not assume this write worked just because the console said OK. " +
        "While show mode is on, pass confirm: true.",
      inputSchema: {
        channel: z.number().int().min(1).max(CHANNEL_COUNT).describe("1-based input channel number."),
        on: z.boolean().describe("true = select ALT source, false = return to Main."),
        dryRun: z.boolean().optional(),
        confirm: z.boolean().optional().describe("Required for this audible write when show mode is on."),
      },
    },
    ({ channel, on, dryRun, confirm }) =>
      wrapWingTool(async () => {
        assertChannel(channel);
        const result = await writeAssignments(
          ctx,
          `/ch/${channel}/in/set`,
          { altsrc: on ? 1 : 0 },
          { dryRun, confirm },
        );
        const text = [
          `${dryRun ? "DRY RUN — " : ""}Channel ${channel} source -> ${on ? "ALT" : "Main"}:`,
          describeWriteResult(result),
          result.results.some((r) => r.match === false)
            ? "WARNING: the console did not store the requested value. See the ALT/Main firmware caveat in this tool's description."
            : "",
        ]
          .filter(Boolean)
          .join("\n");
        return {
          content: [textResult(text)],
          structuredContent: { channel, on, ...result },
          isError: result.ok ? undefined : true,
        };
      }),
  );
}

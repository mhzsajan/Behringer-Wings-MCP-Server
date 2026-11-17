import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import dgram from "node:dgram";
import nodePath from "node:path";
import osc from "osc";
import type { OscArgument } from "osc";
import { z } from "zod";
import { getEnvString } from "../../../core/env.js";
import { WingValueError } from "../wing-errors.js";
import { JsonDirectoryStore } from "../wing-json-dir-store.js";
import type { WingPluginContext } from "../wing-plugin.js";
import { textResult, wrapWingTool } from "./generic.js";

/**
 * NEW outbound plumbing, NOT the OSC mirror. The mirror (wing-osc-mirror.ts) forwards what the
 * console SENDS US, console -> target only. These tools emit our own plain OSC UDP datagrams to
 * arbitrary EXTERNAL targets (lighting desks, TouchDesigner, another app). The WING protocol has no
 * OSC bundles and a 32KB datagram cap; we enforce a much smaller per-message budget and send each
 * message as its own datagram. There is NO delivery guarantee and NO acknowledgement — the send
 * callback only proves the OS accepted the packet. Verify the effect on the target.
 */

const MAX_MESSAGES = 50;
const MAX_PACKET_BYTES = 8192;
const MAX_ARGS = 64;

const ArgTypeSchema = z.enum(["int", "float", "string", "boolean"]);
type ArgType = z.infer<typeof ArgTypeSchema>;

const StoredArgSchema = z.object({ type: ArgTypeSchema, value: z.union([z.number(), z.string(), z.boolean()]) });
type StoredArg = z.infer<typeof StoredArgSchema>;

const ArgInputSchema = z.union([
  StoredArgSchema,
  z.number(),
  z.string(),
  z.boolean(),
]);
type ArgInput = z.infer<typeof ArgInputSchema>;

const MessageInputSchema = z.object({
  host: z.string().describe("Target hostname or IP address (plain OSC UDP, not the console)."),
  port: z.number().int().min(1).max(65535),
  address: z.string().describe("OSC address pattern, starting with '/'."),
  args: z.array(ArgInputSchema).max(MAX_ARGS).default([]),
});
type MessageInput = z.infer<typeof MessageInputSchema>;

const StoredMessageSchema = z.object({
  host: z.string(),
  port: z.number().int(),
  address: z.string(),
  args: z.array(StoredArgSchema),
});
type StoredMessage = z.infer<typeof StoredMessageSchema>;

const MacroFileSchema = z.object({
  formatVersion: z.literal(1),
  name: z.string().min(1),
  createdAt: z.string(),
  updatedAt: z.string(),
  messages: z.array(StoredMessageSchema).min(1).max(MAX_MESSAGES),
});
type MacroFile = z.infer<typeof MacroFileSchema>;

let macroStore: JsonDirectoryStore<MacroFile> | undefined;

function getStore(): JsonDirectoryStore<MacroFile> {
  macroStore ??= new JsonDirectoryStore<MacroFile>({
    dir:
      getEnvString("WING_OSC_MACROS_DIR", "") ||
      nodePath.join(nodePath.dirname(getEnvString("MCP_CONFIG_PATH", "./data/config.json")), "osc-macros"),
    schema: MacroFileSchema,
    logName: "wing-osc-macro-store",
    what: "OSC macro",
  });
  return macroStore;
}

function sanitizeName(name: string): string {
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(name)) {
    throw new WingValueError(`Macro name "${name}" is invalid — use 1–64 letters, digits, dashes or underscores (no paths or spaces).`);
  }
  return name;
}

function toStoredArgs(args: ArgInput[]): StoredArg[] {
  return args.map((a) => {
    if (typeof a === "number") return { type: Number.isInteger(a) ? "int" : "float", value: a };
    if (typeof a === "boolean") return { type: "boolean", value: a };
    if (typeof a === "string") return { type: "string", value: a };
    // Explicit type tag: check that the value is compatible so osc.js cannot emit a malformed packet.
    if ((a.type === "int" || a.type === "float") && typeof a.value !== "number") {
      throw new WingValueError(`OSC argument ${a.type} needs a numeric value, got ${JSON.stringify(a.value)}.`);
    }
    if (a.type === "int" && !Number.isInteger(a.value)) {
      throw new WingValueError(`OSC argument type "int" needs an integer, got ${a.value}.`);
    }
    if (a.type === "string" && typeof a.value !== "string") {
      throw new WingValueError(`OSC argument type "string" needs a string, got ${JSON.stringify(a.value)}.`);
    }
    if (a.type === "boolean" && typeof a.value !== "boolean") {
      throw new WingValueError(`OSC argument type "boolean" needs a boolean, got ${JSON.stringify(a.value)}.`);
    }
    return a;
  });
}

function toOscArguments(args: StoredArg[]): OscArgument[] {
  return args.map((a) => {
    if (a.type === "boolean") return { type: a.value ? "T" : "F", value: true };
    return { type: a.type === "int" ? "i" : a.type === "float" ? "f" : "s", value: a.value };
  });
}

function encode(msg: StoredMessage): Uint8Array {
  try {
    return osc.writeMessage({ address: msg.address, args: toOscArguments(msg.args) });
  } catch (err) {
    throw new WingValueError(`Could not encode OSC message to ${msg.address}: ${err instanceof Error ? err.message : String(err)}`);
  }
}

/** Validates targets and pre-encodes so a dry run reports the real byte budget. */
function validateMessages(messages: MessageInput[]): Array<StoredMessage & { bytes: number }> {
  if (messages.length < 1 || messages.length > MAX_MESSAGES) {
    throw new WingValueError(`An OSC burst must hold between 1 and ${MAX_MESSAGES} messages.`);
  }
  return messages.map((m, i) => {
    const where = `message ${i + 1}`;
    const host = m.host.trim();
    if (!host || host.length > 253 || !/^[A-Za-z0-9._:-]+$/.test(host)) {
      throw new WingValueError(`${where}: invalid host "${m.host}" — use an IP address or hostname, no URL/scheme/spaces.`);
    }
    if (!Number.isInteger(m.port) || m.port < 1 || m.port > 65535) {
      throw new WingValueError(`${where}: port ${m.port} is out of range (1..65535).`);
    }
    if (!m.address.startsWith("/") || m.address.length > 512 || /[\s\x00-\x1f]/.test(m.address)) {
      throw new WingValueError(`${where}: invalid OSC address "${m.address}" — must start with "/", no spaces or control characters.`);
    }
    const msg: StoredMessage = { host, port: m.port, address: m.address, args: toStoredArgs(m.args) };
    const bytes = encode(msg).byteLength;
    if (bytes > MAX_PACKET_BYTES) {
      throw new WingValueError(
        `${where}: encoded packet is ${bytes} bytes, over the ${MAX_PACKET_BYTES}-byte budget ` +
          `(WING OSC caps a datagram at 32KB). Shorten the address/arguments or split the message.`,
      );
    }
    return { ...msg, bytes };
  });
}

let socket: dgram.Socket | undefined;

function getSocket(): dgram.Socket {
  if (!socket) {
    socket = dgram.createSocket("udp4");
    // An unhandled socket error would take down the process; a failed send is reported per message.
    socket.on("error", () => {});
    socket.unref();
  }
  return socket;
}

interface SendOutcome {
  host: string;
  port: number;
  address: string;
  bytes: number;
  sent: boolean;
  error?: string;
}

/** Fire-and-forget UDP. `sent` means the OS accepted the datagram, NOT that the target received it. */
async function sendMessages(messages: Array<StoredMessage & { bytes: number }>): Promise<SendOutcome[]> {
  const udp = getSocket();
  return Promise.all(
    messages.map(
      (m) =>
        new Promise<SendOutcome>((resolve) => {
          const outcome: SendOutcome = { host: m.host, port: m.port, address: m.address, bytes: m.bytes, sent: false };
          try {
            udp.send(encode(m), m.port, m.host, (err) => {
              if (err) outcome.error = err.message;
              else outcome.sent = true;
              resolve(outcome);
            });
          } catch (err) {
            outcome.error = err instanceof Error ? err.message : String(err);
            resolve(outcome);
          }
        }),
    ),
  );
}

function summarize(outcomes: SendOutcome[]): string {
  const lines = outcomes.map(
    (o) => `  ${o.host}:${o.port} ${o.address} (${o.bytes} B): ${o.sent ? "handed to OS" : `FAILED (${o.error})`}`,
  );
  return [
    `${outcomes.filter((o) => o.sent).length}/${outcomes.length} datagram(s) handed to the OS.`,
    "Fire-and-forget: no acknowledgement or delivery guarantee. Verify the effect on the target.",
    ...lines,
  ].join("\n");
}

export function registerOscMacroTools(server: McpServer, _ctx: WingPluginContext): void {
  server.registerTool(
    "wing_osc_burst",
    {
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
        openWorldHint: true,
      },
      title: "Wing: Send a burst of plain OSC to external targets",
      description:
        "Sends plain OSC UDP datagrams to EXTERNAL targets (lighting, TouchDesigner, another app) — " +
        "each message is independent (WING OSC has no bundles), capped at 8192 encoded bytes and 50 " +
        "messages per call. This is NEW outbound plumbing, NOT the console->target OSC mirror, and it " +
        "does not touch the WING console. Args may be bare numbers/strings/booleans (type inferred) or " +
        "explicit {type: 'int'|'float'|'string'|'boolean', value}. FIRE-AND-FORGET: success means only " +
        "that the OS accepted the datagram — there is no delivery guarantee, so verify on the target. " +
        "dryRun pre-encodes and prints the full plan (including byte sizes) without sending anything. " +
        "Do not put secrets in OSC messages: they travel unencrypted over UDP and saved macros are " +
        "stored as plain JSON on the server.",
      inputSchema: {
        messages: z.array(MessageInputSchema).min(1).max(MAX_MESSAGES),
        dryRun: z.boolean().optional(),
      },
    },
    ({ messages, dryRun }) =>
      wrapWingTool(async () => {
        const planned = validateMessages(messages);
        if (dryRun) {
          const text = [
            `DRY RUN — ${planned.length} OSC datagram(s) planned, nothing sent:`,
            ...planned.map((m, i) => `  ${i + 1}. ${m.host}:${m.port} ${m.address} ${JSON.stringify(m.args)} (${m.bytes} B)`),
            "Fire-and-forget: verify the effect on the target after a real send.",
          ].join("\n");
          return {
            content: [textResult(text)],
            structuredContent: { dryRun: true, planned },
          };
        }
        const outcomes = await sendMessages(planned);
        return {
          content: [textResult(summarize(outcomes))],
          structuredContent: { dryRun: false, planned, outcomes },
          isError: outcomes.some((o) => !o.sent) ? true : undefined,
        };
      }),
  );

  server.registerTool(
    "wing_osc_burst_save",
    {
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
        openWorldHint: true,
      },
      title: "Wing: Save a named OSC macro",
      description:
        "Saves a validated OSC burst under a name (letters, digits, dashes and underscores only) for " +
        "reuse with wing_osc_burst_run. Stored as plain JSON on the server — DO NOT put passwords, " +
        "tokens or other secrets in OSC arguments; they are also unencrypted on the wire. " +
        "The target's effect is not tested at save time; only encoding and the size budget are checked.",
      inputSchema: {
        name: z.string().min(1).max(64),
        messages: z.array(MessageInputSchema).min(1).max(MAX_MESSAGES),
        overwrite: z.boolean().optional(),
      },
    },
    ({ name, messages, overwrite }) =>
      wrapWingTool(async () => {
        const cleanName = sanitizeName(name);
        const planned = validateMessages(messages);
        const stored: StoredMessage[] = planned.map(({ bytes: _bytes, ...msg }) => msg);
        const file = await getStore().save(cleanName, (existing, slug) => {
          if (existing && !overwrite) {
            throw new WingValueError(`An OSC macro named "${cleanName}" already exists (${slug}.json) — pass overwrite: true to replace it.`);
          }
          const now = new Date().toISOString();
          return { formatVersion: 1, name: cleanName, createdAt: existing?.createdAt ?? now, updatedAt: now, messages: stored };
        });
        return {
          content: [textResult(`OSC macro "${file.name}" saved (${file.messages.length} message(s)). Named macros are plain JSON on the server — no secrets.`)],
          structuredContent: { name: file.name, messageCount: file.messages.length, createdAt: file.createdAt, updatedAt: file.updatedAt },
        };
      }),
  );

  server.registerTool(
    "wing_osc_burst_list",
    {
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: true,
      },
      title: "Wing: List saved OSC macros",
      description:
        "Lists saved OSC macro names, message counts and targets. Reads only local files; sends " +
        "nothing. Pass detailed: true to include every message (address, args, target).",
      inputSchema: {
        detailed: z.boolean().optional().describe("Include each macro's messages in the result."),
      },
    },
    ({ detailed }) =>
      wrapWingTool(async () => {
        const files = await getStore().readAll();
        const macros = files.map((f) => ({
          name: f.name,
          messageCount: f.messages.length,
          targets: [...new Set(f.messages.map((m) => `${m.host}:${m.port}`))],
          updatedAt: f.updatedAt,
          ...(detailed ? { messages: f.messages } : {}),
        }));
        const text = macros.length
          ? [`${macros.length} OSC macro(s):`, ...macros.map((m) => `  ${m.name}: ${m.messageCount} message(s) -> ${m.targets.join(", ")}`)].join("\n")
          : "No OSC macros saved yet.";
        return { content: [textResult(text)], structuredContent: { macros } };
      }),
  );

  server.registerTool(
    "wing_osc_burst_run",
    {
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
        openWorldHint: true,
      },
      title: "Wing: Run a saved OSC macro",
      description:
        "Sends a previously saved named OSC macro with the same fire-and-forget semantics and size " +
        "budget as wing_osc_burst. dryRun previews it without sending.",
      inputSchema: {
        name: z.string().min(1).max(64),
        dryRun: z.boolean().optional(),
      },
    },
    ({ name, dryRun }) =>
      wrapWingTool(async () => {
        const cleanName = sanitizeName(name);
        const file = await getStore().get(cleanName);
        if (!file) {
          const known = (await getStore().readAll()).map((f) => f.name);
          throw new WingValueError(`No OSC macro named "${cleanName}" exists. Known macros: ${known.join(", ") || "(none)"}`);
        }
        const planned = validateMessages(file.messages);
        if (dryRun) {
          return {
            content: [textResult(`DRY RUN — macro "${cleanName}":\n` + planned.map((m, i) => `  ${i + 1}. ${m.host}:${m.port} ${m.address} (${m.bytes} B)`).join("\n"))],
            structuredContent: { name: cleanName, dryRun: true, planned },
          };
        }
        const outcomes = await sendMessages(planned);
        return {
          content: [textResult(`Macro "${cleanName}":\n${summarize(outcomes)}`)],
          structuredContent: { name: cleanName, dryRun: false, planned, outcomes },
          isError: outcomes.some((o) => !o.sent) ? true : undefined,
        };
      }),
  );

  server.registerTool(
    "wing_osc_burst_delete",
    {
      annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: false,
        openWorldHint: true,
      },
      title: "Wing: Delete a saved OSC macro",
      description: "Deletes a saved OSC macro file from the server. Does not touch the console or any external target.",
      inputSchema: { name: z.string().min(1).max(64) },
    },
    ({ name }) =>
      wrapWingTool(async () => {
        const cleanName = sanitizeName(name);
        const deleted = await getStore().delete(cleanName);
        if (!deleted) throw new WingValueError(`No OSC macro named "${cleanName}" exists.`);
        return {
          content: [textResult(`OSC macro "${cleanName}" deleted.`)],
          structuredContent: { name: cleanName, deleted: true },
        };
      }),
  );
}

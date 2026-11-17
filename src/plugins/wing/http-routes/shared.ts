// Request-parsing helpers shared by several route modules. None of them touches the console.
// Part of the dashboard's REST API — see ./index.ts for how the modules are mounted.

import type { NextFunction, Request, Response, Router } from "express";
import { z } from "zod";
import type { WingPluginContext } from "../wing-plugin.js";
import { AUX_COUNT, CHANNEL_COUNT, resolveBusMainMatrixPath } from "../wing-node-paths.js";

/**
 * The reason an audible write is refused in show mode. Worded for an operator at the desk, not a
 * developer reading a stack trace — the same promise the MCP gate in wing-write.ts makes, so a
 * refusal over the dashboard reads the same as a refusal from a tool call.
 */
export const SHOW_MODE_MESSAGE =
  "Show mode is on and this changes the sound. Confirm with the operator, then send confirm: true.";

/** `confirm` may travel in the query (also how REST-over-WebSocket carries it) or in a JSON body. */
export function confirmFromRequest(req: Request): boolean {
  const query = req.query?.confirm;
  if (Array.isArray(query)) return query.some((v) => v === "true" || v === "1");
  if (query === "true" || query === "1") return true;
  return (req.body as { confirm?: unknown } | undefined)?.confirm === true;
}

/** The single check every audible dashboard write goes through. */
export function showModeAllows(ctx: WingPluginContext, audible: boolean, confirm: boolean): boolean {
  return !audible || !ctx.getConfig().showMode || confirm;
}

/** Sends the refusal the operator sees. Kept here so every route words it identically. */
export function refuseShowModeWrite(res: Response): void {
  res.status(409).json({ error: SHOW_MODE_MESSAGE });
}

/**
 * Routes that never change the sound and so must stay usable in show mode without a confirmation:
 * cosmetics (name, colour, icon, LED, clink, scribbles), local/server state (config, bridge rights,
 * presets on disk, mic-calibration files, selected strip, journal/link error lists) and the RTA's
 * analysis source. Everything else that mutates is gated — the safe direction to be wrong in.
 *
 * The generic `/set` and `/bulk-set` primitives are deliberately NOT exempt: they decide audibility
 * per leaf (see isAudibleWrite) inside their own handlers, so a cosmetic name write still passes
 * while a fader write is refused. The value-memory/group/fade routes in writes.ts are gated there
 * too, for the same reason (their audibility depends on the path and the previous value).
 */
const SHOW_MODE_EXEMPT: { method: string; pattern: RegExp }[] = [
  { method: "POST", pattern: /^\/(?:set|bulk-set)$/ }, // handled in writes.ts at leaf granularity
  { method: "POST", pattern: /^\/value-memory\/(?:store|restore|adjust|undo)$/ }, // handled in writes.ts
  { method: "POST", pattern: /^\/fade(?:\/cancel)?$/ }, // handled in writes.ts
  { method: "POST", pattern: /^\/(?:channels|aux|bus|main|mtx)\/[^/]+\/groups\/toggle$/ }, // handled in writes.ts
  // Server/plugin configuration and files — no console audio is changed by these.
  { method: "POST", pattern: /^\/bridge(?:\/|$)/ },
  { method: "PUT", pattern: /^\/bridge(?:\/|$)/ },
  { method: "DELETE", pattern: /^\/bridge(?:\/|$)/ },
  { method: "POST", pattern: /^\/mic-calibrations(?:\/|$)/ },
  { method: "DELETE", pattern: /^\/mic-calibrations(?:\/|$)/ },
  { method: "POST", pattern: /^\/presets$/ }, // save to disk (load is gated)
  { method: "DELETE", pattern: /^\/presets\/[^/]+$/ },
  { method: "POST", pattern: /^\/(?:channels|aux|bus|main|mtx|dca|mutegroup)\/[^/]+\/scribble$/ },
  { method: "POST", pattern: /^\/lighting$/ },
  { method: "POST", pattern: /^\/osc-mirror$/ },
  { method: "POST", pattern: /^\/selected-strip$/ },
  { method: "POST", pattern: /^\/console\/autosave$/ },
  { method: "POST", pattern: /^\/link-status\/clear-errors$/ },
  { method: "POST", pattern: /^\/rta\/source$/ },
];

function exemptFromShowMode(method: string, path: string): boolean {
  return SHOW_MODE_EXEMPT.some((entry) => entry.method === method && entry.pattern.test(path));
}

/**
 * The show-mode gate for the dashboard's high-level write routes that do not go through
 * `writeAssignments` (scenes, processing, patch, mutes, media, automation, ...). Mounted on the WING
 * router ahead of every route, it fails closed: in show mode a mutating request needs `confirm=true`
 * in its query unless its route is in the cosmetic/local allowlist above. Reads are never touched,
 * and with show mode off it is a no-op — so normal (rehearsal) dashboard use is unchanged.
 *
 * REST-over-WebSocket writes are covered for free: ws-rest.ts replays them through this same Express
 * stack, with `query` becoming the request's query string. There is no second, ungated WS path.
 */
export function registerShowModeGate(router: Router, ctx: WingPluginContext): void {
  router.use((req: Request, res: Response, next: NextFunction) => {
    if (req.method === "GET" || req.method === "HEAD" || req.method === "OPTIONS") {
      next();
      return;
    }
    if (!ctx.getConfig().showMode) {
      next();
      return;
    }
    if (confirmFromRequest(req) || exemptFromShowMode(req.method, req.path)) {
      next();
      return;
    }
    refuseShowModeWrite(res);
  });
}

/** Number formatting helper for values pulled out of a `dump()` flat map. */
export function asNumber(value: string | number | undefined, fallback: number): number {
  if (value === undefined) return fallback;
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

export function auxIndexOrNull(req: Request): number | null {
  const n = Number(req.params.index);
  return Number.isInteger(n) && n >= 1 && n <= AUX_COUNT ? n : null;
}

/**
 * Physical I/O group name, as returned live by `GET /io/in` / `GET /io/out` (LCL, AUX, A, B, C,
 * SC, USB, CRD, MOD, PLAY, AES, USR, OSC, or a "$"-prefixed internal tap group). Validated against
 * a permissive charset rather than a hardcoded list, since group availability varies by console
 * model — an unknown group simply gets a timeout/VALUE ERROR from the console itself.
 */
export function ioGroupOrNull(req: Request): string | null {
  const group = req.params.group;
  return typeof group === "string" && /^\$?[A-Za-z0-9]+$/.test(group) ? group : null;
}

export function ioIndexOrNull(req: Request): number | null {
  const n = Number(req.params.index);
  return Number.isInteger(n) && n >= 1 ? n : null;
}

export function channelIndexOrNull(req: Request): number | null {
  const n = Number(req.params.index);
  return Number.isInteger(n) && n >= 1 && n <= CHANNEL_COUNT ? n : null;
}

export function stripPathOrNull(req: Request, suffix: string): string | null {
  const type = req.params.type;
  if (type !== "bus" && type !== "main" && type !== "mtx") {
    return null;
  }
  const n = Number(req.params.index);
  if (!Number.isInteger(n)) {
    return null;
  }
  try {
    return resolveBusMainMatrixPath(type, n, suffix);
  } catch {
    return null;
  }
}

/**
 * Parses a JSON body with the same zod shape the matching MCP tool uses (see wing-input-schemas.ts),
 * so the dashboard and the tools refuse the same values. A body that doesn't fit gets a 400 naming
 * each offending field, and `null` comes back; the route just returns. No body at all is `{}`, so a
 * route whose fields are all optional still runs with its defaults.
 */
export function parseBodyOr400<Shape extends z.ZodRawShape>(
  shape: Shape,
  req: Request,
  res: Response,
): z.infer<z.ZodObject<Shape>> | null {
  const parsed = z.object(shape).safeParse(req.body ?? {});
  if (parsed.success) return parsed.data;
  const error = parsed.error.issues.map((issue) => `${issue.path.join(".") || "body"}: ${issue.message}`).join("; ");
  res.status(400).json({ error });
  return null;
}

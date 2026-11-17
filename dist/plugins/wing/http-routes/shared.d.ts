import type { Request, Response, Router } from "express";
import { z } from "zod";
import type { WingPluginContext } from "../wing-plugin.js";
/**
 * The reason an audible write is refused in show mode. Worded for an operator at the desk, not a
 * developer reading a stack trace — the same promise the MCP gate in wing-write.ts makes, so a
 * refusal over the dashboard reads the same as a refusal from a tool call.
 */
export declare const SHOW_MODE_MESSAGE = "Show mode is on and this changes the sound. Confirm with the operator, then send confirm: true.";
/** `confirm` may travel in the query (also how REST-over-WebSocket carries it) or in a JSON body. */
export declare function confirmFromRequest(req: Request): boolean;
/** The single check every audible dashboard write goes through. */
export declare function showModeAllows(ctx: WingPluginContext, audible: boolean, confirm: boolean): boolean;
/** Sends the refusal the operator sees. Kept here so every route words it identically. */
export declare function refuseShowModeWrite(res: Response): void;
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
export declare function registerShowModeGate(router: Router, ctx: WingPluginContext): void;
/** Number formatting helper for values pulled out of a `dump()` flat map. */
export declare function asNumber(value: string | number | undefined, fallback: number): number;
export declare function auxIndexOrNull(req: Request): number | null;
/**
 * Physical I/O group name, as returned live by `GET /io/in` / `GET /io/out` (LCL, AUX, A, B, C,
 * SC, USB, CRD, MOD, PLAY, AES, USR, OSC, or a "$"-prefixed internal tap group). Validated against
 * a permissive charset rather than a hardcoded list, since group availability varies by console
 * model — an unknown group simply gets a timeout/VALUE ERROR from the console itself.
 */
export declare function ioGroupOrNull(req: Request): string | null;
export declare function ioIndexOrNull(req: Request): number | null;
export declare function channelIndexOrNull(req: Request): number | null;
export declare function stripPathOrNull(req: Request, suffix: string): string | null;
/**
 * Parses a JSON body with the same zod shape the matching MCP tool uses (see wing-input-schemas.ts),
 * so the dashboard and the tools refuse the same values. A body that doesn't fit gets a 400 naming
 * each offending field, and `null` comes back; the route just returns. No body at all is `{}`, so a
 * route whose fields are all optional still runs with its defaults.
 */
export declare function parseBodyOr400<Shape extends z.ZodRawShape>(shape: Shape, req: Request, res: Response): z.infer<z.ZodObject<Shape>> | null;

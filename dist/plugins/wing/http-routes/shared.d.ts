import type { Request, Response } from "express";
import { z } from "zod";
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

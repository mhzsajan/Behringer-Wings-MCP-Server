import type { LiveTopic } from "../../core/plugin.js";
import type { MeterFrame } from "./wing-meter-types.js";
/**
 * The WING plugin's topics on the WebSocket hub (core/ws-hub.ts). Their wire format is part of the
 * documented protocol — docs/websocket-protocol.md — so a change here is a change there.
 */
/** RTA bands travel as Int16LE in 1/128 dB — the console's own word resolution, so lossless. */
export declare const RTA_WIRE_SCALE = 128;
/** Meter values travel as integers in tenths of a dB (booleans as 0/1), per these columns. */
export declare const METER_WIRE_SCALE = 10;
type MeterFrameType = Exclude<MeterFrame["type"], "rta">;
/**
 * Column order of each frame type's tuple. Sent to every `meters` subscriber in its ack, so the
 * dashboard never hardcodes a layout. fx's `state` array is not a level and is left out.
 */
export declare const METER_COLUMNS: Record<MeterFrameType, readonly string[]>;
/** Int16LE bands in 1/RTA_WIRE_SCALE dB, clamped to the int16 range. */
export declare function encodeRtaBands(bandsDb: readonly number[]): Uint8Array;
export declare function wingLiveTopics(): Record<string, LiveTopic>;
export {};

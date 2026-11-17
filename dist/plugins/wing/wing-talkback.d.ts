import type { WingBulkSetResult } from "./wing-osc-client.js";
import type { WingPluginContext } from "./wing-plugin.js";
import type { ReportedValue } from "./wing-value-codec.js";
/**
 * Talkback config node (`/cfg/talk`): a global assignment mode plus two independent talk sources
 * (A/B, e.g. a console mic vs. a footswitch-triggered one), each with its own on/off, trigger mode,
 * monitor/bus dim amount, and a per-destination (bus/matrix/main) assignment bit. Verified against
 * `docs/WING_Remote-Protocols-3.1-03.pdf` — `/cfg/talk/$lvl` is the only field marked `[RO]` in the
 * reference; `/cfg/talk/{A,B}/$on` has no such marker despite the `$` prefix, so it is writable.
 *
 * Verified live against real hardware: `{A,B}/$on` is silently omitted from a `dump()` reply on this
 * node (same class of firmware behavior already documented for `/cfg/solo`'s `$`-prefixed fields in
 * wing-solo-monitor.ts) even though it reads fine individually — read via `get()` instead. The PDF's
 * `$lvl` is more than just RO: it isn't an addressable leaf on this hardware at all (a `get()` for it
 * times out rather than replying); the actual live talk level is the plain, unprefixed `lvl` field,
 * which appears in `dump()` normally, same shape/failure mode already documented for the monitor
 * bus's level field in wing-solo-monitor.ts.
 */
export declare const TALKBACK_ASSIGN_VALUES: readonly ["OFF", "CH40", "AUX8"];
export type TalkbackAssign = (typeof TALKBACK_ASSIGN_VALUES)[number];
export declare const TALKBACK_SOURCES: readonly ["A", "B"];
export type TalkbackSource = (typeof TALKBACK_SOURCES)[number];
export declare const TALKBACK_MODE_VALUES: readonly ["AUTO", "PUSH", "LATCH"];
export type TalkbackMode = (typeof TALKBACK_MODE_VALUES)[number];
export declare const TALKBACK_DESTINATION_TYPES: readonly ["bus", "mtx", "main"];
export type TalkbackDestinationType = (typeof TALKBACK_DESTINATION_TYPES)[number];
export interface TalkbackDestinationStatus {
    bus: boolean[];
    mtx: boolean[];
    main: boolean[];
}
export interface TalkbackSourceStatus {
    on: boolean;
    mode: ReportedValue<TalkbackMode>;
    mondim: number;
    busdim: number;
    indiv: boolean;
    destinations: TalkbackDestinationStatus;
}
export interface TalkbackStatus {
    assign: ReportedValue<TalkbackAssign>;
    levelDb: number;
    a: TalkbackSourceStatus;
    b: TalkbackSourceStatus;
}
/** Reads the full talkback config: global assign/level, plus source A and B status. */
export declare function getTalkbackStatus(ctx: WingPluginContext): Promise<TalkbackStatus>;
export interface TalkbackAck {
    ack: WingBulkSetResult;
}
/** Sets the global talkback assignment mode (OFF, or which channel/aux the two talk sources feed). */
export declare function setTalkbackAssign(ctx: WingPluginContext, assign: TalkbackAssign): Promise<TalkbackAck>;
export interface SetTalkbackSourceOptions {
    source: TalkbackSource;
    on?: boolean;
    mode?: TalkbackMode;
    mondim?: number;
    busdim?: number;
    indiv?: boolean;
}
/** Sets one talk source's (A or B) on/off, trigger mode, monitor/bus dim, and/or individual-send flag. */
export declare function setTalkbackSource(ctx: WingPluginContext, opts: SetTalkbackSourceOptions): Promise<TalkbackAck>;
export interface SetTalkbackDestinationOptions {
    source: TalkbackSource;
    type: TalkbackDestinationType;
    index: number;
    on: boolean;
}
/** Turns one talk source's assignment to a single bus/matrix/main destination on or off. */
export declare function setTalkbackDestination(ctx: WingPluginContext, opts: SetTalkbackDestinationOptions): Promise<TalkbackAck>;

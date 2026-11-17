import type { WingBulkSetResult } from "./wing-osc-client.js";
import type { WingPluginContext } from "./wing-plugin.js";
import type { ReportedValue } from "./wing-value-codec.js";
/**
 * Hardware GPIO node (`/$ctl/gpio/1..4`): each of the console's 4 GPIOs has a mode (toggle or
 * momentary, normally-open or normally-closed), a read-only electrical state, and a writable
 * `gpstate` used to drive it as an output. Verified against `docs/WING_Remote-Protocols-3.1-03.pdf` —
 * only `$state` is marked `[RO]`; `gpstate` has no such marker and is writable.
 *
 * Verified live against real hardware: `$state` is silently omitted from a `dump()` reply on this
 * node (same class of firmware behavior already documented for `/cfg/solo`'s `$`-prefixed fields in
 * wing-solo-monitor.ts and the USB player's status fields in wing-usb-player.ts) even though it
 * reads fine individually — read it via `get()` instead, alongside the single `dump()` for `mode`
 * and `gpstate`.
 */
export declare const GPIO_COUNT = 4;
export declare const GPIO_MODE_VALUES: readonly ["TGLNO", "TGLNC", "INNO", "INNC", "OUTNO", "OUTNC"];
export type GpioMode = (typeof GPIO_MODE_VALUES)[number];
export interface GpioStatus {
    index: number;
    mode: ReportedValue<GpioMode>;
    state: boolean;
    gpstate: boolean;
}
/** Reads one GPIO's mode, read-only electrical state, and output drive state. */
export declare function getGpioStatus(ctx: WingPluginContext, index: number): Promise<GpioStatus>;
/** Reads all 4 GPIOs' status. */
export declare function getAllGpioStatus(ctx: WingPluginContext): Promise<GpioStatus[]>;
export interface GpioAck {
    ack: WingBulkSetResult;
}
export interface SetGpioModeOptions {
    index: number;
    mode: GpioMode;
}
/** Sets one GPIO's mode (toggle/momentary, normally-open/normally-closed). */
export declare function setGpioMode(ctx: WingPluginContext, opts: SetGpioModeOptions): Promise<GpioAck>;
export interface SetGpioStateOptions {
    index: number;
    on: boolean;
}
/** Drives one GPIO's output state (only meaningful when its mode is OUTNO/OUTNC). */
export declare function setGpioState(ctx: WingPluginContext, opts: SetGpioStateOptions): Promise<GpioAck>;

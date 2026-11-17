import type { WingPluginContext } from "./wing-plugin.js";
export interface WingAck {
    status: string;
    ok: boolean;
    raw: string;
}
export interface SaveToFlashResult {
    ack: WingAck;
}
/**
 * Triggers an immediate save of console data to flash (`$savenow`). The protocol reference
 * explicitly warns this must never be called in a program loop — repeated writes wear the flash
 * storage — so this issues exactly one bulkSet per call, with no retry on failure.
 */
export declare function saveToFlash(ctx: WingPluginContext): Promise<SaveToFlashResult>;
export interface AutoSaveConfig {
    /** true = console autosaves on every change (the default); false = only `saveToFlash()` persists. */
    enabled: boolean;
}
/** Reads the console's autosave switch. Wire field is `$noautosave` (inverted sense). */
export declare function getAutoSaveConfig(ctx: WingPluginContext): Promise<AutoSaveConfig>;
export interface SetAutoSaveResult extends AutoSaveConfig {
    ack: WingAck;
}
/** Sets the console's autosave switch. `enabled: false` stops the console from persisting every change on its own — `saveToFlash()` becomes the only way to write to flash. */
export declare function setAutoSaveConfig(ctx: WingPluginContext, enabled: boolean): Promise<SetAutoSaveResult>;

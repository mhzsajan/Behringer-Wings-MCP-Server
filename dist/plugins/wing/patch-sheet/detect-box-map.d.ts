import type { WingBox, WingBoxMap } from "../wing-config.js";
import { type AesLinkStatus } from "../wing-link-status.js";
import type { WingPluginContext } from "../wing-plugin.js";
export interface DetectedBoxMap {
    /** The console model as it reports it ("wing-rack", "wing-compact", "ngc-full"...). */
    consoleModel: string;
    boxMap: WingBoxMap;
    /** What was guessed and what could not be known: shown next to the suggestion. */
    notes: string[];
    links: AesLinkStatus;
}
/**
 * Lays out the devices a link reports on one port (a comma-separated model list such as "HUB4,DL8"):
 * boxes follow each other from channel 1 by their number of inputs, a hub serves 33-48 and the
 * boxes after it sit on its ports. Pure: tested without a console.
 */
export declare function layoutLinkDevices(group: string, devices: string, notes: string[], shared?: {
    totals: Map<string, number>;
    seen: Map<string, number>;
}): WingBox[];
/** Builds a box map from what the console reports about itself and its AES50 / StageConnect links. */
export declare function buildBoxMapFromLinks(consoleModel: string, links: AesLinkStatus): {
    boxMap: WingBoxMap;
    notes: string[];
};
export declare function detectBoxMap(ctx: WingPluginContext): Promise<DetectedBoxMap>;

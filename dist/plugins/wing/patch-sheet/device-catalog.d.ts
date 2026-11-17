/**
 * What the patch sheet knows about the hardware plugged into the console. Data, not code: adding a
 * device is adding an entry. A box whose model matches nothing gets `genericSpec`, sized from its
 * box-map range.
 */
/** What the connector looks like from the front: XLR female (holes), XLR male (pins), jack socket, a combo of both, or an etherCON (RJ45 in a round XLR-style shell: AES50, StageConnect-less). */
export type Connector = "xlr-f" | "xlr-m" | "jack" | "combo" | "ethercon";
export interface DeviceSpec {
    id: string;
    /** "Midas DL8". */
    label: string;
    kind: "stagebox" | "converter" | "personal-mixer" | "hub" | "card" | "generic";
    /** Physical inputs / outputs the box offers to the console (the box-map range is clipped to these). */
    ins: number;
    outs: number;
    /** Input / output connectors as drawn on the front. Default: XLR female in, XLR male out. */
    inConn?: Connector;
    outConn?: Connector;
    /** Has an Ultranet port (RJ45, on the back panel) a P16-M plugs into. */
    ultranet?: boolean;
    /** Has output modes (DL16, S16): XLR outputs on AES50 ch 1-8 / 9-16 / 17-24, and a splitter mode. */
    outModes?: boolean;
    /** Connector wording of the sheet's subtitle. */
    connectors: string;
    /** Matched against `"<model> <device>"` of the box-map entry. */
    match: RegExp;
}
export declare const DEVICE_CATALOG: readonly DeviceSpec[];
export declare function genericSpec(device: string, model: string | undefined, rangeLength: number, kind?: DeviceSpec["kind"]): DeviceSpec;
export declare function findDeviceSpec(device: string, model: string | undefined, rangeLength: number, group?: string): DeviceSpec;
/**
 * The console output ports a box hung off another one plays. The box's own `feed` wins; otherwise a
 * DL16/DL32 host plays tracks 33-48 of its group and any other host its first 16 ports.
 */
export declare function resolveFeed(box: {
    range: [number, number];
    feed?: {
        group?: string;
        range: [number, number];
    };
}, group: string, host: {
    range: [number, number];
    spec: DeviceSpec;
    group?: string;
} | undefined): {
    group: string;
    range: [number, number];
};
export declare function connectorsText(spec: DeviceSpec, lang: "fr" | "en" | undefined): string;

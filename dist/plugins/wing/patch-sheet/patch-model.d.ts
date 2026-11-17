import type { PatchData } from "../wing-patch.js";
import { type DeviceSpec } from "./device-catalog.js";
/** How a port is labelled: the I/O's own name, the channel's name first, or all of them. */
export type NamingMode = "io" | "channel" | "full";
export interface PortCell {
    /** The box's own connector number (first one if the cell spans a stereo pair). */
    port: number;
    /** 1 for a mono connector, 2 for a stereo pair or an L/R output pair. */
    span: number;
    /** The physical input's name / the output's signal name. Undefined when the console has none. */
    inputName?: string;
    /** Names of the channels fed by this input, or the strip/channel an output carries. */
    channelNames: string[];
    outputName?: string;
    mode?: string;
    colorName?: string;
    /** Hex colour of the cell (WING colour of the source/user signal, or the output's role). */
    color?: string;
    phantom48v?: boolean;
    /** Technical label of what is patched ("A9-10", "Bus 4 · L/R", "USR 3"). */
    patch?: string;
    used: boolean;
}
export interface BoxPage {
    /** Left out of the sheet (no page of its own) but still part of the wiring: links and counts keep it. */
    hidden?: boolean;
    device: string;
    spec: DeviceSpec;
    group: string;
    /** Console ports the box covers, "A 33-48". */
    link: string;
    range: [number, number];
    via?: string;
    /** The hub (HUB4) this box is plugged into. */
    hub?: string;
    inputs: PortCell[];
    outputs: PortCell[];
    /** DL16 / S16: the AES50 ports its eight XLR outputs follow, and whether its Ultranet carries its own inputs. */
    outRange?: [number, number];
    splitter?: boolean;
}
export interface ConsoleSourceRow {
    label: string;
    name: string;
    channelNames: string[];
    color?: string;
}
/** One line of a console port's contents: a device, indented under the one it hangs off. */
export interface PortLine {
    name: string;
    /** "A 1-8", "port 2", "Ultranet": where it sits. */
    detail: string;
    indent: 0 | 1 | 2;
    kind: DeviceSpec["kind"];
}
/** A port of the console and what is plugged into it. */
export interface ConsolePort {
    group: string;
    /** As WING Edit names it: "AES50 A", "ST CONNECT"... */
    label: string;
    lines: PortLine[];
}
export interface PatchSheetModel {
    /** What is plugged into each port of the console, for the "ports" page. */
    consolePorts: ConsolePort[];
    boxes: BoxPage[];
    /** Used sources that are not on a stage box: Local, USB, card... */
    consoleSources: ConsoleSourceRow[];
}
/** What the four outputs of a HUB4 port are called on its back panel (A 33-36 = port 1, 37-40 = port 2...). */
export declare const HUB_OUT_NAMES: readonly ["MIX A-L", "MIX A-R", "MIX B-L", "MIX B-R"];
/** Source groups as WING Edit names them. */
export declare const SOURCE_GROUP_LABEL: Record<string, string>;
export declare function groupLabel(group: string): string;
/** `${group}${index}` -> channel names using that physical source, through user patches too. */
export declare function channelsBySource(data: Pick<PatchData, "inputs" | "userSignals">): Map<string, string[]>;
export declare function buildPatchSheet(data: PatchData): PatchSheetModel;
/** The cell that covers a connector: a stereo pair or an L/R bus pair is one cell spanning two ports. */
export declare function coveringCell(cells: PortCell[], port: number): PortCell | undefined;
/** Lines shown in a cell, per naming mode. */
export declare function cellLines(cell: PortCell, naming: NamingMode, free?: string): string[];

import { WingValueError } from "./wing-errors.js";
import { ioInPath } from "./wing-node-paths.js";
import { wingColorName, wingIconName } from "./wing-param-catalog.js";
/**
 * The console I/O groups that are real, addressable input sources (`/io/in/<group>/<n>`, each with
 * a name/color/icon/mode). A strip's `in/conn/grp` can also be OFF or an internal BUS/MAIN/MTX tap,
 * which have no such node.
 */
export const SOURCE_GROUPS = ["LCL", "AUX", "A", "B", "C", "SC", "USB", "CRD", "MOD", "PLAY", "AES", "USR", "OSC"];
export function isSourceGroup(group) {
    return SOURCE_GROUPS.includes(group);
}
/** Strip families that carry a name/color/icon, as addressed on the wire. */
export const STRIP_KINDS = ["ch", "aux", "bus", "main", "mtx", "dca", "mgrp"];
export const STRIP_KIND_COUNTS = { ch: 40, aux: 8, bus: 16, main: 4, mtx: 8, dca: 16, mgrp: 8 };
/** Only these have a `$name`/`$col`/`$icon` shadow reflecting a linked source (see readStripIdentity). */
const KINDS_WITH_SHADOW = ["ch", "aux", "bus", "main", "mtx"];
/** Only these have an input connection (`in/conn/*`) and a `clink` to it. */
export const KINDS_WITH_INPUT = ["ch", "aux"];
export function stripPath(kind, index, suffix) {
    const max = STRIP_KIND_COUNTS[kind];
    if (!Number.isInteger(index) || index < 1 || index > max) {
        throw new WingValueError(`${kind} index must be an integer 1..${max} — got ${index}.`);
    }
    return suffix ? `/${kind}/${index}/${suffix}` : `/${kind}/${index}`;
}
export function describeSourceRef(group, storedIndex, mode) {
    const stereo = mode !== null && mode !== "M";
    if (!stereo) {
        return { group, index: storedIndex, storedIndex, stereo: false, mode, label: `${group}${storedIndex}` };
    }
    const first = storedIndex % 2 === 1 ? storedIndex : storedIndex - 1;
    const pair = [first, first + 1];
    return { group, index: first, storedIndex, stereo: true, mode, pair, label: `${group}${first}-${first + 1}` };
}
/** A console value as text: dumps and GETs only ever hold strings and numbers. */
function asText(value) {
    return typeof value === "string" ? value : typeof value === "number" || typeof value === "boolean" ? String(value) : "";
}
function identity(name, col, icon) {
    const c = Number(col);
    const i = Number(icon);
    return {
        name: asText(name),
        col: c,
        colorName: wingColorName(c),
        icon: i,
        iconName: wingIconName(i),
    };
}
function numOrNull(v) {
    if (v === undefined || v === "")
        return null;
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
}
function boolOrNull(v) {
    const n = numOrNull(v);
    return n === null ? null : n === 1;
}
/** One dump of `/io/in/<group>/<n>` — about a dozen keys, one round trip. */
export async function readSourceIdentity(ctx, group, index) {
    const d = await ctx.client.dump(ioInPath(group, index));
    return {
        group,
        index,
        ...identity(d.name, d.col ?? 1, d.icon ?? 0),
        mode: d.mode === undefined ? null : String(d.mode),
        gain: numOrNull(d.g),
        phantom48v: boolOrNull(d.vph),
        mute: boolOrNull(d.mute),
        polarityInverted: boolOrNull(d.pol),
    };
}
function connRef(group, idx, mode) {
    if (group === undefined || asText(group) === "OFF")
        return null;
    const n = Number(idx);
    if (!Number.isFinite(n))
        return null;
    return describeSourceRef(asText(group), n, mode);
}
/** Compact, flat form for summaries: own/source/effective side by side. */
export function flattenIdentity(id) {
    const src = id.source?.identity ?? null;
    return {
        effectiveName: id.effective.name,
        ownName: id.own.name,
        sourceName: src ? src.name : null,
        effectiveCol: id.effective.col,
        effectiveColorName: id.effective.colorName,
        ownCol: id.own.col,
        sourceCol: src ? src.col : null,
        effectiveIcon: id.effective.icon,
        effectiveIconName: id.effective.iconName,
        ownIcon: id.own.icon,
        sourceIcon: src ? src.icon : null,
        nameLinkedToSource: id.nameLinkedToSource,
        source: id.source
            ? {
                group: id.source.group,
                index: id.source.index,
                storedIndex: id.source.storedIndex,
                stereo: id.source.stereo,
                pair: id.source.pair,
                label: id.source.label,
            }
            : null,
    };
}
/**
 * Everything about a strip's identity in one place: own vs effective name/color/icon, whether it is
 * linked to its source, and where its input comes from (with the source's own identity). One dump
 * of the strip, three shadow reads, and one dump of the source.
 */
export async function readStripIdentity(ctx, kind, index, 
/** The strip's dump, when the caller already has it. */
dump) {
    const base = stripPath(kind, index);
    const d = dump ?? (await ctx.client.dump(base));
    const own = identity(d.name, d.col ?? 1, d.icon ?? 0);
    let effective = own;
    if (KINDS_WITH_SHADOW.includes(kind)) {
        const [name, col, icon] = await Promise.all(["$name", "$col", "$icon"].map((leaf) => ctx.client.get(`${base}/${leaf}`).catch(() => null)));
        const v = (r, fallback) => (r && r.kind === "leaf" ? r.value : fallback);
        effective = identity(v(name, own.name), v(col, own.col), v(icon, own.icon));
    }
    let source = null;
    let altSource = null;
    if (KINDS_WITH_INPUT.includes(kind)) {
        const group = d["in.conn.grp"];
        let sourceIdentity = null;
        if (group !== undefined && isSourceGroup(String(group))) {
            sourceIdentity = await readSourceIdentity(ctx, String(group), Number(d["in.conn.in"])).catch(() => null);
        }
        const ref = connRef(group, d["in.conn.in"], sourceIdentity?.mode ?? null);
        source = ref ? { ...ref, identity: sourceIdentity } : null;
        // The alt source's mode would cost another dump; its pair is only reported once it is read.
        altSource = connRef(d["in.conn.altgrp"], d["in.conn.altin"], null);
    }
    return {
        kind,
        index,
        own,
        effective,
        nameLinkedToSource: Number(d.clink) === 1,
        source,
        altSource,
    };
}
//# sourceMappingURL=wing-identity.js.map
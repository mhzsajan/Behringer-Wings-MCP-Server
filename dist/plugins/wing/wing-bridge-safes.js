/**
 * Which console paths a bridged client may not write, given the strips marked safe. Pure: the
 * input sources come in through `sourceLookup`, so this file never talks to the console.
 *
 * Sends belong to their destination. A channel safe protects the strip and the physical input it
 * is patched from, but not its sends or main assigns: those are the mix of whoever owns the bus. A
 * bus, main or matrix safe protects what comes *into* it from every strip, and not its own outgoing
 * sends, for the same reason. Each row below is one declarative rule; changing a default is a
 * one-line change here.
 *
 * Every ambiguity resolves toward protecting: a path the rules cannot place (an unknown source, a
 * write on a branch above a protected node, a relative bulk-set key) is refused.
 */
export const SAFE_KINDS = ["ch", "aux", "bus", "main", "mtx", "dca"];
/**
 * `/%9000/CH/01//$fdr` -> ["ch", "1", "fdr"]: the reply-port prefix and empty segments dropped,
 * lowercased, a leading `$` (shadow address) dropped, and leading zeros of a number removed. The
 * console is lenient about some of these, so treating them as the same node errs toward protecting.
 */
export function normalizeBridgePath(path) {
    const segments = path.split("/").filter((segment) => segment.length > 0);
    if (segments[0]?.startsWith("%"))
        segments.shift();
    return segments.map((segment) => {
        let s = segment.toLowerCase();
        while (s.startsWith("$"))
            s = s.slice(1);
        if (/^\d+$/.test(s))
            return String(Number(s));
        const mx = /^mx0*(\d+)$/.exec(s);
        if (mx)
            return `mx${Number(mx[1])}`;
        return s;
    });
}
const is = (...values) => Object.assign((segment) => values.includes(segment), { values });
const anyIndex = () => true;
/** Outgoing sends and main assigns: "belongs to the destination". */
const OUTGOING = (rest) => rest[0] === "send" || rest[0] === "main";
const OUTGOING_SENDS = (rest) => rest[0] === "send";
function matchRule(rule, segments) {
    const n = Math.min(rule.pattern.length, segments.length);
    for (let i = 0; i < n; i += 1) {
        if (!rule.pattern[i](segments[i]))
            return false;
    }
    // Shorter than the pattern: a write on a branch above the protected node. Never meaningful from a
    // client, and a bulk-set on it has its keys judged one by one, so refusing it costs nothing.
    if (segments.length < rule.pattern.length)
        return true;
    return !rule.except?.(segments.slice(rule.pattern.length));
}
/** A stereo source is addressed by either half: protect both of an odd/even pair, whatever the mode. */
function pairOf(index) {
    return index % 2 === 1 ? index + 1 : index - 1;
}
function sourceRules(owner, sources) {
    const rules = [];
    for (const [slot, ref] of [
        ["main", sources.main],
        ["alt", sources.alt],
    ]) {
        if (!ref)
            continue;
        const group = ref.group.toLowerCase();
        for (const index of [ref.index, pairOf(ref.index)]) {
            if (index < 1)
                continue;
            rules.push({
                label: `${owner} (${slot} source ${ref.group}${ref.index})`,
                pattern: [is("io"), is("in"), is(group), is(String(index))],
                display: `/io/in/${ref.group}/${index}`,
            });
        }
    }
    return rules;
}
function expandPattern(rule) {
    let paths = [""];
    for (const test of rule.pattern) {
        const options = test.values ?? ["*"];
        paths = paths.flatMap((path) => options.map((option) => `${path}/${option}`));
    }
    return paths.map((path) => `${path}/**`);
}
function uniqueSorted(values) {
    return [...new Set(values.filter((n) => Number.isInteger(n) && n >= 1))].sort((a, b) => a - b);
}
export function buildSafeRules(safes, sourceLookup, opts = {}) {
    const rules = [];
    let sourcesReady = true;
    let unknownSourceOwner = null;
    for (const kind of ["ch", "aux"]) {
        for (const n of uniqueSorted(safes[kind] ?? [])) {
            const owner = `${kind} ${n}`;
            rules.push({ label: owner, pattern: [is(kind), is(String(n))], display: `/${kind}/${n}`, except: OUTGOING });
            const sources = sourceLookup(kind, n);
            if (sources === undefined) {
                sourcesReady = false;
                unknownSourceOwner ??= owner;
            }
            else {
                rules.push(...sourceRules(owner, sources));
            }
        }
    }
    if (unknownSourceOwner !== null) {
        rules.push({ label: `${unknownSourceOwner} (input patch not known yet)`, pattern: [is("io"), is("in")], display: "/io/in" });
    }
    for (const n of uniqueSorted(safes.bus ?? [])) {
        rules.push({ label: `bus ${n}`, pattern: [is("bus"), is(String(n))], display: `/bus/${n}`, except: OUTGOING });
        rules.push({
            label: `bus ${n} (incoming send)`,
            pattern: [is("ch", "aux", "bus"), anyIndex, is("send"), is(String(n))],
            display: `/*/*/send/${n}`,
        });
    }
    for (const n of uniqueSorted(safes.main ?? [])) {
        rules.push({ label: `main ${n}`, pattern: [is("main"), is(String(n))], display: `/main/${n}`, except: OUTGOING_SENDS });
        rules.push({
            label: `main ${n} (incoming assign)`,
            pattern: [is("ch", "aux", "bus"), anyIndex, is("main"), is(String(n))],
            display: `/*/*/main/${n}`,
        });
    }
    for (const n of uniqueSorted(safes.mtx ?? [])) {
        rules.push({ label: `mtx ${n}`, pattern: [is("mtx"), is(String(n))], display: `/mtx/${n}`, except: OUTGOING_SENDS });
        rules.push({
            label: `mtx ${n} (incoming send)`,
            pattern: [is("ch", "aux", "bus", "main"), anyIndex, is("send"), is(`mx${n}`)],
            display: `/*/*/send/MX${n}`,
        });
    }
    for (const n of uniqueSorted(safes.dca ?? [])) {
        rules.push({ label: `dca ${n}`, pattern: [is("dca"), is(String(n))], display: `/dca/${n}` });
    }
    const empty = rules.length === 0;
    if (!empty && (opts.protectGlobal ?? true)) {
        rules.push({ label: "scenes (global protection)", pattern: [is("ctl"), is("lib")], display: "/$ctl/lib" });
        // Except the RTA settings: picking what the RTA shows changes no sound, and WING-Q writes
        // /cfg/rta/rtasrc to show a strip's spectrum (seen on hardware; refusing it broke its RTA view).
        rules.push({ label: "config (global protection)", pattern: [is("cfg")], display: "/cfg", except: (rest) => rest[0] === "rta" });
    }
    const protectedBy = (path) => {
        if (empty)
            return null;
        const segments = normalizeBridgePath(path);
        // The root itself: a bulk-set on it is judged key by key (its keys joined onto "/"), so a write
        // that still names the root is one nobody could classify — refused rather than let through.
        if (segments.length === 0)
            return "the root (unclassified write)";
        for (const rule of rules) {
            if (matchRule(rule, segments))
                return rule.label;
        }
        return null;
    };
    return {
        protectedBy,
        isProtectedPath: (path) => protectedBy(path) !== null,
        walkTargets: () => [...new Set(rules.map((rule) => rule.display))],
        walkPatterns: () => [...new Set(rules.flatMap(expandPattern))],
        sourcesReady,
        empty,
    };
}
export function countSafes(safes) {
    return SAFE_KINDS.reduce((sum, kind) => sum + uniqueSorted(safes[kind] ?? []).length, 0);
}
export function policyFromRules(rules, profile = null) {
    return {
        profile,
        empty: rules.empty,
        refusalFor: (path) => rules.protectedBy(path),
        allowsUnmapped: true,
        walkPatterns: () => rules.walkPatterns(),
    };
}
/** A strip's own mixing controls, under `scope: "mix"`. */
/** Destinations: under "mix", allowing one gives its whole strip (it is the device's own mix). */
const OWN_MIX_KINDS = new Set(["bus", "main", "mtx"]);
/** A source strip's own mixing controls, under `scope: "mix"`. */
const STRIP_MIX_LEAVES = {
    ch: ["fdr", "mute", "pan"],
    aux: ["fdr", "mute", "pan"],
    bus: ["fdr", "mute", "pan"],
    main: ["fdr", "mute", "pan"],
    mtx: ["fdr", "mute", "pan"],
    dca: ["fdr", "mute"],
};
/**
 * A send's mixing controls (`send/N` and `main/N` nodes): level, on, pan, pre/post (`mode`), pan link
 * and pan on — all of them belong to that one bus. The channel's own `tapwid` (stereo width of the
 * tap) is not here: it is a channel setting, felt in every bus it sends to.
 */
const SEND_MIX_LEAVES = ["lvl", "on", "pan", "mode", "plink", "pon"];
/**
 * Under "mix", refused on the device's own bus/main/matrix: which FX is loaded in an insert (switching
 * it on/off stays allowed), and the strip's own outgoing sends — to matrices, other buses and mains
 * (`send/*`, `main/*`) — which feed other people's mixes.
 */
const INSERT_NODES = new Set(["preins", "postins"]);
const denyOwnMix = (rest) => (INSERT_NODES.has(rest[0]) && rest[1] === "ins") || rest[0] === "send" || rest[0] === "main";
/** ...and so does the model of the FX loaded there: only its parameters are the device's. */
const denyFxModel = (rest) => rest[0] === "mdl";
function allowRules(allow, scope, insertLookup) {
    const rules = [];
    // Under "mix", an allowed bus/main/matrix is the device's own mix: all of its processing (EQ,
    // dynamics...) is its own to set, and so are the parameters of the FX inserted in it — but not
    // which FX is inserted, nor that FX's model. An allowed channel/aux/DCA feeds everyone, so only
    // its mixing controls.
    const strip = (kind, n) => {
        const ownMix = OWN_MIX_KINDS.has(kind);
        if (scope === "full") {
            rules.push({ pattern: [is(kind), is(String(n))] });
            return;
        }
        if (!ownMix) {
            rules.push({ pattern: [is(kind), is(String(n))], leaves: STRIP_MIX_LEAVES[kind] });
            return;
        }
        rules.push({ pattern: [is(kind), is(String(n))], deny: denyOwnMix });
        for (const slot of insertLookup(kind, n) ?? []) {
            rules.push({ pattern: [is("fx"), is(String(slot))], deny: denyFxModel });
        }
    };
    const incoming = (from, via, target) => rules.push({ pattern: [is(...from), anyIndex, is(via), is(target)], leaves: scope === "mix" ? SEND_MIX_LEAVES : undefined });
    for (const n of uniqueSorted(allow.ch ?? []))
        strip("ch", n);
    for (const n of uniqueSorted(allow.aux ?? []))
        strip("aux", n);
    for (const n of uniqueSorted(allow.dca ?? []))
        strip("dca", n);
    for (const n of uniqueSorted(allow.bus ?? [])) {
        strip("bus", n);
        incoming(["ch", "aux", "bus"], "send", String(n));
    }
    for (const n of uniqueSorted(allow.main ?? [])) {
        strip("main", n);
        incoming(["ch", "aux", "bus"], "main", String(n));
    }
    for (const n of uniqueSorted(allow.mtx ?? [])) {
        strip("mtx", n);
        incoming(["ch", "aux", "bus", "main"], "send", `mx${n}`);
    }
    return rules;
}
function allowedBy(rules, segments) {
    return rules.some((rule) => {
        if (segments.length <= rule.pattern.length)
            return false;
        for (let i = 0; i < rule.pattern.length; i += 1) {
            if (!rule.pattern[i](segments[i]))
                return false;
        }
        const rest = segments.slice(rule.pattern.length);
        if (rule.deny?.(rest))
            return false;
        return rule.leaves === undefined || (rest.length === 1 && rule.leaves.includes(rest[0]));
    });
}
/** An allow-list as a policy: only what `allow` grants, under `scope`, is writable. */
function allowListPolicy(allow, scope, insertLookup, profile, denied) {
    const allowed = allowRules(allow, scope, insertLookup);
    return {
        profile,
        empty: false,
        refusalFor: (path) => (allowedBy(allowed, normalizeBridgePath(path)) ? null : denied),
        allowsUnmapped: false,
        walkPatterns: () => [...new Set(allowed.flatMap((rule) => expandPattern({ label: "", display: "", pattern: rule.pattern })))],
    };
}
/** Both policies must let a write through; an unmapped node only if both allow those. */
function bothPolicies(a, b, profile) {
    return {
        profile,
        empty: a.empty && b.empty,
        refusalFor: (path) => a.refusalFor(path) ?? b.refusalFor(path),
        allowsUnmapped: a.allowsUnmapped && b.allowsUnmapped,
        walkPatterns: () => [...new Set([...a.walkPatterns(), ...b.walkPatterns()])],
    };
}
/**
 * What a device no profile matches may write. As a blacklist, the safe rules above; as a whitelist,
 * everything is read-only except the strips listed (under `scope`, like an "allow" profile).
 */
export function buildGlobalPolicy(safes, sourceLookup, opts = {}, insertLookup = () => undefined) {
    if (opts.mode === "whitelist")
        return allowListPolicy(safes, opts.scope ?? "mix", insertLookup, null, "not in the allowed strips");
    return policyFromRules(buildSafeRules(safes, sourceLookup, opts));
}
/**
 * The policy for a client a device profile matched.
 * - "safes": the global policy, plus the profile's own safe strips.
 * - "allow": everything is read-only for the device except what the profile lists. With
 *   `applyGlobal` (default) the global policy must allow a write too; without it, the profile's list
 *   wins — the setup where every bus is safe for unknown devices and each musician's tablet is given
 *   its own. Nothing outside the list is writable either way, global protection (scenes, /cfg)
 *   included, so the device is never freer than an unknown one except on what it was given.
 */
export function buildClientPolicy(profile, global, sourceLookup, opts = {}, insertLookup = () => undefined) {
    if (profile.mode === "safes") {
        return bothPolicies(global, policyFromRules(buildSafeRules(profile.safes, sourceLookup, opts)), profile.name);
    }
    const own = allowListPolicy(profile.allow, profile.scope, insertLookup, profile.name, `not allowed for "${profile.name}"`);
    return profile.applyGlobal ? bothPolicies(global, own, profile.name) : own;
}
//# sourceMappingURL=wing-bridge-safes.js.map
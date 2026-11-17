function editDistance(a, b) {
    const dp = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
    for (let j = 1; j <= b.length; j++)
        dp[0][j] = j;
    for (let i = 1; i <= a.length; i++) {
        for (let j = 1; j <= b.length; j++) {
            const row = dp[i];
            const prev = dp[i - 1];
            row[j] = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
        }
    }
    return dp[a.length][b.length];
}
/**
 * The closest existing paths to one the console did not recognize. The console gives no error for
 * an unknown path — a GET simply never gets a reply, a bulk-set acks NODE NOT FOUND — so this walks
 * up to the deepest ancestor that answers as a branch, then ranks its children against the first
 * segment that failed. Best effort: returns [] when nothing above the path answers either.
 */
export async function suggestPaths(ctx, path, limit = 5) {
    const segments = path.split("/").filter(Boolean);
    for (let depth = segments.length - 1; depth >= 0 && depth >= segments.length - 3; depth--) {
        const parent = `/${segments.slice(0, depth).join("/")}`;
        const result = await ctx.client.get(parent).catch(() => null);
        if (!result || result.kind !== "branch")
            continue;
        const wanted = (segments[depth] ?? "").toLowerCase();
        const rest = segments.slice(depth + 1).join("/");
        const prefix = parent === "/" ? "" : parent;
        return result.children
            .map((child) => ({ child, score: editDistance(wanted, child.toLowerCase()) - (child.toLowerCase().startsWith(wanted.slice(0, 2)) ? 1 : 0) }))
            .sort((x, y) => x.score - y.score)
            .slice(0, limit)
            .map(({ child }) => `${prefix}/${child}${rest ? `/${rest}` : ""}`);
    }
    return [];
}
export async function pathHint(ctx, path) {
    const suggestions = await suggestPaths(ctx, path).catch(() => []);
    return suggestions.length ? ` Did you mean: ${suggestions.join(", ")}? (wing_get on a branch lists its children.)` : "";
}
//# sourceMappingURL=wing-path-hints.js.map
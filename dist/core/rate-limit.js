/** Above this many tracked IPs the oldest windows are dropped, so a spray of source addresses
 * cannot turn the limiter itself into the memory leak. */
const MAX_TRACKED_CLIENTS = 10_000;
export function createRateLimit(options) {
    const buckets = new Map();
    const sweep = (now) => {
        for (const [key, bucket] of buckets) {
            if (bucket.resetAt <= now)
                buckets.delete(key);
        }
        if (buckets.size <= MAX_TRACKED_CLIENTS)
            return;
        // Map preserves insertion order, so the front is the least recently created window.
        const excess = buckets.size - MAX_TRACKED_CLIENTS;
        let dropped = 0;
        for (const key of buckets.keys()) {
            buckets.delete(key);
            if (++dropped >= excess)
                break;
        }
    };
    const countResponse = options.countResponse ?? (() => true);
    return (req, res, next) => {
        const now = Date.now();
        const key = req.ip ?? req.socket.remoteAddress ?? "unknown";
        let bucket = buckets.get(key);
        if (!bucket || bucket.resetAt <= now) {
            sweep(now);
            bucket = { count: 0, resetAt: now + options.windowMs };
            buckets.set(key, bucket);
        }
        const retryAfterSeconds = Math.ceil((bucket.resetAt - now) / 1000);
        if (bucket.count >= options.max) {
            res.setHeader("Retry-After", String(retryAfterSeconds));
            res.status(429).json({ error: options.message ?? "Too many failed attempts; try again later" });
            return;
        }
        // Charged on the way out, not the way in, so the predicate can see the outcome.
        const spent = bucket;
        res.once("finish", () => {
            if (countResponse(res))
                spent.count += 1;
        });
        next();
    };
}
//# sourceMappingURL=rate-limit.js.map
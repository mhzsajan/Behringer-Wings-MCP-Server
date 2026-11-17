import type { RequestHandler, Response } from "express";
/**
 * A fixed-window per-IP request limiter.
 *
 * Deliberately hand-rolled rather than pulling in express-rate-limit: the whole of it is the forty
 * lines below, and this server's reason for wanting a limiter at all is that it may be exposed to
 * the internet — which is also the worst moment to widen the production dependency surface.
 *
 * Fixed windows let through up to 2x `max` across a window boundary. That is fine for what this
 * defends against: slowing down online guessing of the bearer token, not metering an API. For the
 * same reason it charges responses rather than requests — see `countResponse`.
 *
 * Note this is per source IP, so it does not stop a distributed attempt. It is one layer, and the
 * reason the generated default token is 192 bits of randomness rather than something memorable.
 */
export interface RateLimitOptions {
    windowMs: number;
    max: number;
    /**
     * Which responses count against the budget, inspected once the response is finished. Defaults to
     * all of them.
     *
     * The caller passes a failed-authentication predicate, which is what makes this safe to mount
     * app-wide: the threat is unlimited online guessing of the bearer token, not volume. Counting
     * every request instead would throttle a dashboard mid-show — meter polling, a fader drag, the
     * SPA's own asset loads — to defend against something none of those are.
     */
    countResponse?: (res: Response) => boolean;
    /** The 429's error message. Defaults to the failed-authentication wording. */
    message?: string;
}
export declare function createRateLimit(options: RateLimitOptions): RequestHandler;

import crypto from "node:crypto";
import { HttpError } from "./http-errors.js";
/**
 * The shortest MCP_AUTH_TOKEN accepted. The token is the one secret between the internet and the
 * console, and the rate limiter only slows guessing per IP; a generated token is 32 characters of
 * base64url (192 bits). 16 random characters is still ~96 bits — anything shorter is a password.
 */
export const MIN_AUTH_TOKEN_LENGTH = 16;
export class WeakAuthTokenError extends Error {
    constructor(length) {
        super(`MCP_AUTH_TOKEN is ${length} characters long; at least ${MIN_AUTH_TOKEN_LENGTH} are required. ` +
            "Use a long random string (e.g. `openssl rand -base64 24`), or unset it to have one generated.");
        this.name = "WeakAuthTokenError";
    }
}
// Resolves the server's auth token, persisting it on first use so it survives
// restarts: an existing persisted token wins, then MCP_AUTH_TOKEN from the
// environment, then a freshly generated random token.
//
// "Persisted wins" is the documented rule (docs/configuration.md), and it is kept: silently
// switching the master token because an environment variable changed would lock the dashboard and
// every token-holding client out on a routine restart. But an operator who changed MCP_AUTH_TOKEN
// to rotate a leaked token must not be left believing it worked, so a differing value is reported
// on every boot — without printing either token.
export async function resolveAuthToken(configStore) {
    const fromEnv = process.env.MCP_AUTH_TOKEN;
    const existing = configStore.getServerAuthToken();
    if (existing) {
        if (fromEnv && !tokensMatch(fromEnv, existing)) {
            console.warn(`Warning: MCP_AUTH_TOKEN is set but differs from the token stored in ${configStore.filePath}, ` +
                "which stays in force — the environment value is IGNORED. To rotate the token, stop the server " +
                'and replace (or delete) "server.authToken" in that file; to silence this, unset MCP_AUTH_TOKEN.');
        }
        if (existing.length < MIN_AUTH_TOKEN_LENGTH) {
            console.warn(`Warning: the stored auth token is shorter than ${MIN_AUTH_TOKEN_LENGTH} characters. Replace it ` +
                `with a long random string in ${configStore.filePath}.`);
        }
        return existing;
    }
    if (fromEnv) {
        if (fromEnv.length < MIN_AUTH_TOKEN_LENGTH)
            throw new WeakAuthTokenError(fromEnv.length);
        await configStore.setServerAuthToken(fromEnv);
        return fromEnv;
    }
    const generated = crypto.randomBytes(24).toString("base64url");
    await configStore.setServerAuthToken(generated);
    return generated;
}
// Resolves the server's externally-reachable base URL (used as the OAuth issuer — see
// core/oauth.ts): an existing persisted URL wins, then PUBLIC_URL from the environment
// (persisted on first use so it survives restarts even if the env var is later unset), then a
// localhost fallback derived from the listen port. That fallback is intentionally never
// persisted — it must keep tracking `port` if that changes, unlike a real public URL or a
// generated auth token, which need to stay stable.
export async function resolvePublicUrl(configStore, port) {
    const existing = configStore.getServerPublicUrl();
    if (existing)
        return new URL(existing);
    const fromEnv = process.env.PUBLIC_URL;
    if (fromEnv) {
        await configStore.setServerPublicUrl(fromEnv);
        return new URL(fromEnv);
    }
    return new URL("http://localhost:" + port);
}
// Constant-time comparison against the server's auth token, shared by the direct Bearer-token
// middleware below and the OAuth provider (core/oauth.ts), which hands out this same token as its
// access_token — the two are just two different ways of presenting the same secret.
export function tokensMatch(candidate, token) {
    if (!candidate)
        return false;
    const candidateBuffer = Buffer.from(candidate, "utf8");
    const tokenBuffer = Buffer.from(token, "utf8");
    if (candidateBuffer.length !== tokenBuffer.length)
        return false;
    return crypto.timingSafeEqual(candidateBuffer, tokenBuffer);
}
// The browser's WebSocket cannot set custom headers, so the dashboard has no way to authenticate a
// WebSocket with the real bearer token except by putting it in the URL — which
// lands in server/proxy access logs and browser history. Instead it exchanges the real token (via a
// normal header-authenticated request) for one of these: a random, single-use, seconds-scale-lived
// ticket that's only ever good for opening one WebSocket. Swept lazily (on every issue), and there's
// nothing long-lived to leak even if a ticket does end up somewhere it shouldn't.
//
// A ticket remembers the credential that minted it. The WebSocket hub keeps it for the life of the
// connection — in this process only, it never goes back over the wire — to re-check it on every
// heartbeat (a passkey session revoked or expired closes the socket) and to authenticate the
// requests it replays through the REST routes on the client's behalf.
const STREAM_TICKET_TTL_MS = 30 * 1000;
class StreamTicketStore {
    tickets = new Map();
    issue(credential) {
        this.sweep();
        const ticket = crypto.randomBytes(24).toString("base64url");
        this.tickets.set(ticket, { expiresAt: Date.now() + STREAM_TICKET_TTL_MS, credential });
        return ticket;
    }
    /** Single-use: the ticket is removed whether or not it was valid. */
    consume(ticket) {
        const entry = this.tickets.get(ticket);
        this.tickets.delete(ticket);
        return entry !== undefined && Date.now() <= entry.expiresAt ? entry.credential : undefined;
    }
    sweep() {
        const now = Date.now();
        for (const [ticket, entry] of this.tickets) {
            if (now > entry.expiresAt)
                this.tickets.delete(ticket);
        }
    }
}
export function createAuthMiddleware(token, middlewareOpts = {}) {
    const ticketStore = new StreamTicketStore();
    function bearerOf(req) {
        const header = req.headers.authorization;
        if (!header || !header.startsWith("Bearer "))
            return undefined;
        return header.slice("Bearer ".length);
    }
    function credentialKind(candidate) {
        if (!candidate)
            return undefined;
        if (tokensMatch(candidate, token))
            return "static";
        if (middlewareOpts.isValidSessionToken?.(candidate))
            return "session";
        return undefined;
    }
    function kindOf(req) {
        return credentialKind(bearerOf(req));
    }
    function authorized(req) {
        return kindOf(req) !== undefined;
    }
    return {
        isAuthorized(req) {
            return authorized(req);
        },
        authKind: kindOf,
        requireAuth() {
            return (req, _res, next) => {
                if (authorized(req)) {
                    next();
                    return;
                }
                next(new HttpError(401, "Unauthorized"));
            };
        },
        issueStreamTicket(credential) {
            return ticketStore.issue(credential);
        },
        consumeStreamTicket(ticket) {
            return ticketStore.consume(ticket);
        },
        bearerOf,
        isValidCredential(candidate) {
            return credentialKind(candidate) !== undefined;
        },
    };
}
//# sourceMappingURL=auth.js.map
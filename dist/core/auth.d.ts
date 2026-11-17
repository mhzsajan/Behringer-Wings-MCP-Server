import type { Request, RequestHandler } from "express";
import type { ConfigStore } from "./config-store.js";
/**
 * The shortest MCP_AUTH_TOKEN accepted. The token is the one secret between the internet and the
 * console, and the rate limiter only slows guessing per IP; a generated token is 32 characters of
 * base64url (192 bits). 16 random characters is still ~96 bits — anything shorter is a password.
 */
export declare const MIN_AUTH_TOKEN_LENGTH = 16;
export declare class WeakAuthTokenError extends Error {
    constructor(length: number);
}
export declare function resolveAuthToken(configStore: ConfigStore): Promise<string>;
export declare function resolvePublicUrl(configStore: ConfigStore, port: number): Promise<URL>;
/** Which credential authenticated a request: the master token, or a passkey web session. */
export type AuthKind = "static" | "session";
export interface AuthMiddleware {
    requireAuth(): RequestHandler;
    isAuthorized(req: Request): boolean;
    /** The credential in the Authorization header, if it is a valid one. Never consults tickets. */
    authKind(req: Request): AuthKind | undefined;
    /** Mints a short-lived, single-use ticket a caller can exchange (once), when opening a WebSocket,
     * for the same access the given credential gives. `credential` is the bearer value the minting
     * request authenticated with. */
    issueStreamTicket(credential: string): string;
    /** Spends a ticket; returns the credential that minted it, or undefined if it is unknown/expired. */
    consumeStreamTicket(ticket: string): string | undefined;
    /** The bearer value from an Authorization header, whether or not it is valid. */
    bearerOf(req: Pick<Request, "headers">): string | undefined;
    /** Whether a bearer value (static token or live passkey session) is valid right now. */
    isValidCredential(candidate: string): boolean;
}
export declare function tokensMatch(candidate: string | undefined, token: string): boolean;
export interface AuthMiddlewareOptions {
    /** Extra bearer credentials accepted alongside the static token — the dashboard web sessions a
     * passkey login opens (core/passkeys.ts). Never consulted for /mcp, which only takes the static token. */
    isValidSessionToken?: (candidate: string) => boolean;
}
export declare function createAuthMiddleware(token: string, middlewareOpts?: AuthMiddlewareOptions): AuthMiddleware;

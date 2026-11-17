import express, { type Request } from "express";
import { type AuthenticationResponseJSON, type PublicKeyCredentialCreationOptionsJSON, type PublicKeyCredentialRequestOptionsJSON, type RegistrationResponseJSON } from "@simplewebauthn/server";
import type { AuthMiddleware } from "./auth.js";
import type { ConfigStore } from "./config-store.js";
export interface PasskeySummary {
    id: string;
    name: string;
    rpId: string;
    createdAt: string;
    lastUsedAt?: string;
}
/**
 * The WebAuthn relying party a request is talking to: its RP ID (a bare hostname) and the origins a
 * ceremony for it may come from. `origins` is always the server's own fixed list for that RP ID —
 * never the request's Origin header, which only *selects* the RP and which any non-browser client
 * can set to whatever it likes.
 */
export interface RelyingParty {
    id: string;
    origins: string[];
}
/** The Vite dev server (`npm run dev`), which proxies /api to this server from its own origin. */
export declare const VITE_DEV_ORIGIN = "http://localhost:5173";
export interface PasskeyServiceOptions {
    /** The port this server actually listens on, for its own `http://localhost:<port>` origin. Can be
     * given later with setListeningPort() when it is only known once bound (port 0). */
    listeningPort?: number;
    /** Further origins allowed to run a ceremony — the Vite dev server, a remapped Docker port.
     * Each must be a localhost origin or an HTTPS one; anything else is ignored with a warning. */
    extraOrigins?: readonly string[];
}
/** A ceremony failure caused by the caller (bad/expired/replayed response, unknown passkey…). */
export declare class PasskeyError extends Error {
    constructor(message: string);
}
/** A posted registration response, checked for shape before the WebAuthn library sees it. */
export declare function parseRegistrationResponse(raw: unknown): RegistrationResponseJSON;
/** A posted login assertion, checked for shape before the WebAuthn library sees it. */
export declare function parseAuthenticationResponse(raw: unknown): AuthenticationResponseJSON;
/**
 * Passkey (WebAuthn) sign-in for the dashboard and the OAuth approval page, as an alternative to
 * pasting the static server token. A successful passkey login never hands out that static token:
 * it opens a separate, revocable, expiring web session instead, so what ends up in a browser's
 * localStorage is not the master secret MCP clients use. The static token keeps working everywhere,
 * and stays the only option where WebAuthn can't run (plain-http LAN addresses aren't a secure
 * context, and an IP address can't be a WebAuthn RP ID).
 *
 * Passkeys and sessions are persisted through the config store, so neither a registered passkey nor
 * an open dashboard session is lost on restart.
 */
export declare class PasskeyService {
    private readonly configStore;
    private readonly publicUrl;
    private readonly passkeys;
    private readonly sessions;
    private readonly challenges;
    private listeningPort;
    private readonly extraOrigins;
    constructor(configStore: ConfigStore, publicUrl: URL, options?: PasskeyServiceOptions);
    /** The port the server is actually bound to — known only after listen() when it was 0. */
    setListeningPort(port: number): void;
    /**
     * Every origin a ceremony may come from: the configured public URL when it is HTTPS (WebAuthn
     * requires a secure context), this server's own `http://localhost:<listening port>`, and the
     * explicit extra origins (the Vite dev server…). Fixed server-side: nothing here comes from a
     * request.
     */
    allowedOrigins(): string[];
    /**
     * Passkeys are bound to a hostname, so they only work on origins we deliberately recognize (see
     * allowedOrigins). Anything else — a LAN IP, localhost on some other port where another local
     * program might be listening — is refused rather than guessed at. The Origin given only picks the
     * RP; the origins the ceremony is then verified against are the allowed ones for that RP ID.
     */
    resolveRelyingParty(origin: string | undefined): RelyingParty | undefined;
    /** Ceremonies are always POSTs, on which browsers always send Origin — deliberately not guessed
     * from Host, which a reverse proxy may well have rewritten. */
    relyingPartyFor(req: Request): RelyingParty | undefined;
    /** Any passkey at all, or only those bound to `rpId` when given. */
    hasPasskeys(rpId?: string): boolean;
    list(): PasskeySummary[];
    registrationOptions(rp: RelyingParty): Promise<PublicKeyCredentialCreationOptionsJSON>;
    register(rp: RelyingParty, rawResponse: unknown, name: string): Promise<PasskeySummary>;
    authenticationOptions(rp: RelyingParty): Promise<PublicKeyCredentialRequestOptionsJSON>;
    /** Verifies a login assertion and returns the passkey it was made with (its counter bumped). */
    authenticate(rp: RelyingParty, rawResponse: unknown): Promise<PasskeySummary>;
    /** Removes a passkey and closes every web session that was opened with it. */
    remove(id: string): Promise<boolean>;
    createSession(passkeyId: string): Promise<{
        token: string;
        expiresAt: string;
    }>;
    /** Synchronous, so the regular Bearer middleware can accept a session token alongside the static one. */
    isValidSession(token: string): boolean;
    revokeSession(token: string): Promise<boolean>;
    private sweepSessions;
    private rememberChallenge;
    private challengeChecker;
    private persist;
}
/**
 * /api/auth/passkeys/* — login is public (it's how you get in), everything that lists or changes the
 * registered passkeys requires being signed in already, with either the static token or a session.
 */
export declare function createPasskeyRouter(passkeys: PasskeyService, auth: AuthMiddleware): express.Router;

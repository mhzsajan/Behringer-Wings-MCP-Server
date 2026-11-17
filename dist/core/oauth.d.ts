import type { Response } from "express";
import express from "express";
import type { OAuthRegisteredClientsStore } from "@modelcontextprotocol/sdk/server/auth/clients.js";
import type { AuthorizationParams, OAuthServerProvider } from "@modelcontextprotocol/sdk/server/auth/provider.js";
import type { AuthInfo } from "@modelcontextprotocol/sdk/server/auth/types.js";
import { type OAuthClientInformationFull, type OAuthTokenRevocationRequest, type OAuthTokens } from "@modelcontextprotocol/sdk/shared/auth.js";
import type { ConfigStore } from "./config-store.js";
import { type PasskeyService } from "./passkeys.js";
declare class InMemoryClientsStore implements OAuthRegisteredClientsStore {
    private readonly configStore?;
    /** Whether a registration may be dropped to make room: only one nothing depends on. */
    private readonly isEvictable;
    /** Told about a registration evicted to make room, so anything left of it dies with it. */
    private readonly onEvicted?;
    /** Kept in least-recently-used-first order (in memory; a restart falls back to registration order). */
    private readonly clients;
    constructor(configStore?: ConfigStore | undefined, 
    /** Whether a registration may be dropped to make room: only one nothing depends on. */
    isEvictable?: (clientId: string) => boolean, 
    /** Told about a registration evicted to make room, so anything left of it dies with it. */
    onEvicted?: ((clientId: string) => void) | undefined);
    getClient(clientId: string): OAuthClientInformationFull | undefined;
    /** Read without counting as a use. */
    peekClient(clientId: string): OAuthClientInformationFull | undefined;
    list(): OAuthClientInformationFull[];
    registerClient(client: OAuthClientInformationFull): Promise<OAuthClientInformationFull>;
    remove(clientId: string): Promise<boolean>;
    private persist;
}
interface PendingAuthorization {
    client: OAuthClientInformationFull;
    params: AuthorizationParams;
    createdAt: number;
}
/** What the dashboard shows for one registered client. Never includes a secret or a token. */
export interface OAuthClientSummary {
    clientId: string;
    clientName?: string;
    redirectUris: string[];
    registeredAt: string | null;
    activeGrants: number;
    lastTokenIssuedAt: string | null;
}
/**
 * A minimal OAuth 2.1 authorization server in front of /mcp, for the clients (most remote "web AI"
 * connectors) that require an OAuth flow and refuse to let a user paste a token. The user approves
 * a client once, with the master token or a passkey, on the approval page below; the client then
 * holds tokens of its own, good for /mcp only. The master token itself keeps working as a direct
 * Bearer credential, exactly as before.
 */
export declare class WingOAuthProvider implements OAuthServerProvider {
    private readonly authToken;
    /** The protected resource (this server's /mcp URL). When given, an authorization request naming
     * another resource is refused, and a token bound to another resource is not accepted. */
    private readonly resourceServerUrl?;
    readonly clientsStore: InMemoryClientsStore;
    private readonly tokens;
    private readonly pending;
    private readonly codes;
    private readonly sweepTimer;
    constructor(authToken: string, configStore?: ConfigStore, 
    /** The protected resource (this server's /mcp URL). When given, an authorization request naming
     * another resource is refused, and a token bound to another resource is not accepted. */
    resourceServerUrl?: URL | undefined);
    /** Stops the background sweep — call on shutdown. */
    close(): void;
    private sweepExpired;
    /** A registration with no live grant and no authorization in flight: nothing depends on it. */
    private isEvictable;
    private forgetInFlight;
    /** RFC 8707: a token is only ever minted for (and accepted on) this server's own MCP endpoint. */
    private resourceAllowed;
    authorize(client: OAuthClientInformationFull, params: AuthorizationParams, res: Response): Promise<void>;
    private findCode;
    challengeForAuthorizationCode(client: OAuthClientInformationFull, authorizationCode: string): Promise<string>;
    exchangeAuthorizationCode(client: OAuthClientInformationFull, authorizationCode: string, _codeVerifier?: string, redirectUri?: string): Promise<OAuthTokens>;
    /** Rotating: the refresh token presented is spent, and the whole grant is replaced. */
    exchangeRefreshToken(client: OAuthClientInformationFull, refreshToken: string, scopes?: string[]): Promise<OAuthTokens>;
    verifyAccessToken(token: string): Promise<AuthInfo>;
    /** RFC 7009. Unknown or foreign tokens are ignored, as the RFC requires, rather than reported. */
    revokeToken(client: OAuthClientInformationFull, request: OAuthTokenRevocationRequest): Promise<void>;
    listClients(): OAuthClientSummary[];
    /** Forgets the client and every token it holds; it has to register and be approved again. */
    revokeClient(clientId: string): Promise<boolean>;
    resolvePending(requestId: string): PendingAuthorization | undefined;
    approve(requestId: string): string | undefined;
}
export interface OAuthIntegration {
    provider: WingOAuthProvider;
    router: express.Router;
    resourceMetadataUrl: string;
}
export declare function createOAuthIntegration(authToken: string, publicUrl: URL, configStore?: ConfigStore, passkeys?: PasskeyService): OAuthIntegration;
export {};

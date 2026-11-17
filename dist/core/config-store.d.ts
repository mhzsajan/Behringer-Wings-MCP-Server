export interface ScopedConfigStore {
    get(): unknown;
    set(config: unknown): Promise<void>;
}
export interface PersistedConfigFile {
    version: 1;
    server: {
        authToken?: string;
        publicUrl?: string;
        oauthClients?: Record<string, unknown>;
        oauthTokens?: unknown;
        passkeys?: unknown;
        security?: unknown;
        transports?: unknown;
        tools?: unknown;
    };
    plugins: Record<string, unknown>;
}
/**
 * The config file exists but cannot be read (permissions, a directory in its place, an I/O error).
 * Refusing to start is the only safe answer: carrying on with defaults would generate a new token
 * and then write it over the unreadable file — silently discarding the real token, every OAuth
 * client and every passkey the moment the underlying problem is fixed.
 */
export declare class ConfigFileUnreadableError extends Error {
    constructor(filePath: string, cause: unknown);
}
export declare class ConfigStore {
    /** Where this store persists — named in messages that send an operator to the file. */
    readonly filePath: string;
    private data;
    private writeQueue;
    constructor(opts: {
        filePath: string;
    });
    load(): Promise<void>;
    /**
     * Tightens the permissions of a config file written before this server enforced them, so an
     * upgrade actually protects existing installs rather than only new ones. Best-effort: a
     * filesystem that does not support chmod (a Windows share, some bind mounts) must not stop the
     * server from starting over a permission bit.
     */
    private restrictExistingFileMode;
    getServerAuthToken(): string | undefined;
    setServerAuthToken(token: string): Promise<void>;
    getServerPublicUrl(): string | undefined;
    setServerPublicUrl(url: string): Promise<void>;
    getOAuthClients(): Record<string, unknown>;
    setOAuthClients(clients: Record<string, unknown>): Promise<void>;
    getOAuthTokens(): unknown;
    setOAuthTokens(tokens: unknown): Promise<void>;
    getServerSecurity(): unknown;
    setServerSecurity(security: unknown): Promise<void>;
    /**
     * Read-only on purpose: nothing in this server writes `server.transports`, and a setter would
     * invite persisting a choice that belongs to a single invocation. A stored `stdio: true` would
     * make every later `node dist/index.js` — the container's CMD — start reading stdin, which is the
     * failure `resolveTransportConfig`'s environment-wins precedence exists to prevent. Editing the
     * file by hand is the supported way to set a default, and a flag still overrides it.
     */
    getServerTransports(): unknown;
    getServerTools(): unknown;
    setServerTools(tools: unknown): Promise<void>;
    getPasskeyState(): unknown;
    setPasskeyState(state: unknown): Promise<void>;
    getPluginConfig(id: string): unknown;
    setPluginConfig(id: string, config: unknown): Promise<void>;
    scoped(id: string): ScopedConfigStore;
    private persist;
    private writeNow;
}

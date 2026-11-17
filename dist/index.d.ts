import { McpRuntime } from "./core/mcp-runtime.js";
/**
 * The auth token this install uses, generated and persisted first when there is none yet — exactly
 * what the server does on boot, so running this before the first start is fine. Backs
 * `wing-mcp-server --print-token`, the sanctioned way to see the token: the startup banner never
 * prints it (see SecurityConfigSchema.quietToken).
 */
export declare function readAuthToken(): Promise<string>;
export declare function bootstrap(): Promise<McpRuntime>;
/**
 * Boots the runtime and blocks until it stops. Shared by the two ways the server gets started:
 * `node dist/index.js` (the container's CMD) and the `wing-mcp-server` CLI (cli.ts).
 */
export declare function runServer(): Promise<void>;
/**
 * Whether `entry` (process.argv[1]) is the module at `moduleUrl`. Comparing against
 * `"file://" + entry` broke on any path a URL has to escape (a space, an accented letter) and on
 * Windows paths, and `node dist/index.js` then exited silently without starting anything. The
 * realpath matches what Node itself resolved `import.meta.url` from, symlinks included.
 */
export declare function isMainModule(entry: string | undefined, moduleUrl: string): boolean;

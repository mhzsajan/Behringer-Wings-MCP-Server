import { McpRuntime } from "./core/mcp-runtime.js";
/**
 * The directory this server is installed in — the parent of `src/` (or of `dist/` when compiled).
 * A config path written as `./data/config.json` is resolved against this, not the working directory
 * of whichever process launched us: a desktop MCP client's cwd is its own, and on macOS an app can
 * be started from almost anywhere. Anchoring at the install keeps the config — and the preset,
 * calibration and journal directories derived beside it (see `besideConfig` in wing-plugin.ts) —
 * in one predictable place regardless of where the process was spawned.
 */
export declare const INSTALL_ROOT: string;
/** Pure form, exported for tests: relative paths anchor at the install root, absolute ones pass through. */
export declare function resolveConfigPath(raw: string): string;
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

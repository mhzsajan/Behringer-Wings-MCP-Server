import { resolveAuthToken, resolvePublicUrl } from "./core/auth.js";
import fs from "node:fs";
import nodePath from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { ConfigFileUnreadableError, ConfigStore } from "./core/config-store.js";
import { getEnvInt, getEnvString } from "./core/env.js";
import { EventBus } from "./core/event-bus.js";
import { McpGatewayServer } from "./core/mcp-gateway-server.js";
import { McpRuntime } from "./core/mcp-runtime.js";
import { resolveSecurityConfig } from "./core/security-config.js";
import { ToolVisibilityController } from "./core/tool-visibility-controller.js";
import { assertAtLeastOneTransport, NoTransportEnabledError, resolveTransportConfig } from "./core/transport-config.js";
import { WingPlugin } from "./plugins/wing/wing-plugin.js";
/**
 * The directory this server is installed in — the parent of `src/` (or of `dist/` when compiled).
 * A config path written as `./data/config.json` is resolved against this, not the working directory
 * of whichever process launched us: a desktop MCP client's cwd is its own, and on macOS an app can
 * be started from almost anywhere. Anchoring at the install keeps the config — and the preset,
 * calibration and journal directories derived beside it (see `besideConfig` in wing-plugin.ts) —
 * in one predictable place regardless of where the process was spawned.
 */
export const INSTALL_ROOT = nodePath.dirname(nodePath.dirname(fileURLToPath(import.meta.url)));
/** Pure form, exported for tests: relative paths anchor at the install root, absolute ones pass through. */
export function resolveConfigPath(raw) {
    return nodePath.isAbsolute(raw) ? raw : nodePath.resolve(INSTALL_ROOT, raw);
}
/**
 * Where the persisted state lives — shared by the server and `--print-token`, so they never
 * disagree. Writing the resolved absolute path back to the env var matters: `besideConfig()` in the
 * WING plugin reads `MCP_CONFIG_PATH` directly to locate presets, calibrations and the journal, and
 * must see the same absolute root the ConfigStore uses.
 */
function configPathFromEnv() {
    const resolved = resolveConfigPath(getEnvString("MCP_CONFIG_PATH", "./data/config.json"));
    process.env.MCP_CONFIG_PATH = resolved;
    return resolved;
}
/**
 * Security default: the dashboard / REST API / /mcp are OFF unless this launch opts in. A single
 * bearer token grants the whole console, so an HTTP listener must be a deliberate choice, not a
 * side effect of starting the process. The opt-in is `--http` / `MCP_HTTP_ENABLED=1`, or a standing
 * `server.transports.http: true` in the config file. `--no-http` keeps working as an explicit off.
 *
 * The env/flag wins (see transport-config.ts); a persisted transport choice is honoured only when
 * no env flag was given. Stdio is enabled as a fallback when neither side has picked a transport,
 * because an all-off process refuses to start — a local stdio MCP path is the safe default, never a
 * network listener.
 */
function applyTransportDefaults(configStore) {
    const httpRaw = process.env.MCP_HTTP_ENABLED;
    const stdioRaw = process.env.MCP_STDIO_ENABLED;
    if (httpRaw !== undefined && httpRaw.trim() !== "")
        return; // explicit --http/--no-http/env wins
    const persisted = configStore.getServerTransports();
    process.env.MCP_HTTP_ENABLED = persisted?.http === true ? "1" : "0";
    if ((stdioRaw === undefined || stdioRaw.trim() === "") && persisted?.stdio !== true) {
        process.env.MCP_STDIO_ENABLED = "1";
    }
}
/**
 * The auth token this install uses, generated and persisted first when there is none yet — exactly
 * what the server does on boot, so running this before the first start is fine. Backs
 * `wing-mcp-server --print-token`, the sanctioned way to see the token: the startup banner never
 * prints it (see SecurityConfigSchema.quietToken).
 */
export async function readAuthToken() {
    const configStore = new ConfigStore({ filePath: configPathFromEnv() });
    await configStore.load();
    return resolveAuthToken(configStore);
}
export async function bootstrap() {
    const configStore = new ConfigStore({ filePath: configPathFromEnv() });
    await configStore.load();
    applyTransportDefaults(configStore);
    const transports = resolveTransportConfig(configStore);
    assertAtLeastOneTransport(transports);
    const eventBus = new EventBus();
    const plugins = [new WingPlugin(configStore.scoped("wing"), eventBus)];
    // One instance for both transports: `server.tools` must mean the same thing over stdio as over
    // HTTP, and a live change from the dashboard must reach a stdio session too.
    const toolVisibility = new ToolVisibilityController(plugins, configStore);
    // Resolved unconditionally, even for a stdio-only run: `--stdio --no-http` is normally pointed at
    // an install whose config.json already exists (so nothing is written here), and on a fresh
    // install it means the *next* plain `wing-mcp-server` gets a stable token instead of a surprise
    // one. Making first-boot persistence depend on which flags happened to be present on the first
    // boot would be one more rule in a doc table (configuration.md) that already catches everyone.
    const authToken = await resolveAuthToken(configStore);
    const port = getEnvInt("PORT", 8787);
    const publicUrl = await resolvePublicUrl(configStore, port);
    // Empty means "work it out from the module path" (../../web/dist), which is right for both a
    // repo checkout and an installed npm package. It only needs setting when the dashboard bundle
    // lives somewhere else — a container that mounts it, or a packaging layout that splits the two.
    const dashboardDist = getEnvString("MCP_DASHBOARD_DIST", "");
    // Only when HTTP is being served: with it off there is no reason to build a PasskeyService or an
    // OAuth integration (with its own sweep interval) for a web server that never starts.
    const gateway = transports.http
        ? new McpGatewayServer(plugins, {
            port,
            authToken,
            configStore,
            eventBus,
            publicUrl,
            dashboardDistPath: dashboardDist || undefined,
            security: resolveSecurityConfig(configStore),
            // McpRuntime owns the plugins and the process's signal handlers so they can be shared with
            // the stdio endpoint; this gateway only ever manages the HTTP transport itself.
            managePlugins: false,
            manageSignals: false,
            toolVisibility,
        })
        : undefined;
    const runtime = new McpRuntime({ plugins, transports, gateway, toolVisibility });
    await runtime.start();
    return runtime;
}
/**
 * Boots the runtime and blocks until it stops. Shared by the two ways the server gets started:
 * `node dist/index.js` (the container's CMD) and the `wing-mcp-server` CLI (cli.ts).
 */
export async function runServer() {
    // Without these, one unhandled rejection anywhere in the process (a plugin, a route handler, a
    // timer callback) takes the entire gateway down — including the OSC control connection that has
    // nothing to do with the failure. Log and keep running instead.
    process.on("uncaughtException", (err) => {
        console.error("Uncaught exception (server continuing):", err);
    });
    process.on("unhandledRejection", (reason) => {
        console.error("Unhandled rejection (server continuing):", reason);
    });
    let runtime;
    try {
        runtime = await bootstrap();
    }
    catch (err) {
        if (err instanceof NoTransportEnabledError || err instanceof ConfigFileUnreadableError) {
            console.error("wing-mcp-server: " + err.message);
            process.exit(2);
        }
        throw err;
    }
    await runtime.waitUntilStop();
}
/**
 * Whether `entry` (process.argv[1]) is the module at `moduleUrl`. Comparing against
 * `"file://" + entry` broke on any path a URL has to escape (a space, an accented letter) and on
 * Windows paths, and `node dist/index.js` then exited silently without starting anything. The
 * realpath matches what Node itself resolved `import.meta.url` from, symlinks included.
 */
export function isMainModule(entry, moduleUrl) {
    if (!entry)
        return false;
    try {
        return pathToFileURL(fs.realpathSync(entry)).href === moduleUrl;
    }
    catch {
        return false;
    }
}
if (isMainModule(process.argv[1], import.meta.url)) {
    await runServer();
}
//# sourceMappingURL=index.js.map
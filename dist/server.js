import { tool } from "@opencode-ai/plugin";
import { loadConfig, saveConfig } from "./storage.js";
import { buildProxyUrl, computeNoProxy, getActiveProxyUrl, getStatusSummary, redactProxyUrl, } from "./proxy.js";
import { defaultConfig, knownProviders } from "./types.js";
import { startLocalProxy } from "./local-proxy.js";
// -- Module-level state --
let config = defaultConfig();
let directory = "";
let proxyServer = null;
function log(msg) {
    if (config.debug) {
        console.log("[Proxy Manager]", msg);
    }
}
// -- Apply local proxy to the main process environment --
async function applyToProcessEnv() {
    const lp = config.localPort ?? 0;
    if (lp < 0) {
        log("Local proxy disabled (localPort < 0)");
        return;
    }
    // Close previous proxy on hot reload
    if (proxyServer) {
        proxyServer.close();
        proxyServer = null;
    }
    try {
        proxyServer = await startLocalProxy(config, lp);
        const localUrl = "http://127.0.0.1:" + proxyServer.port;
        process.env.HTTP_PROXY = localUrl;
        process.env.HTTPS_PROXY = localUrl;
        process.env.http_proxy = localUrl;
        process.env.https_proxy = localUrl;
        log("Local proxy started on " + localUrl);
    }
    catch (err) {
        console.error("[Proxy Manager] Failed to start local proxy:", err);
        proxyServer = null;
    }
}
// -- Main plugin export --
export const ApiProxyManagerServer = async (input) => {
    directory = input.directory;
    // Load config
    config = await loadConfig(directory);
    log(`Config loaded. Active: ${config.activeProfile || "(auto)"}`);
    // Apply proxy to main process immediately
    await applyToProcessEnv();
    return {
        // ---------- shell.env hook ----------
        // Injects proxy env vars into every shell/subprocess execution
        "shell.env": async (_shellInput, output) => {
            if (proxyServer) {
                const localUrl = "http://127.0.0.1:" + proxyServer.port;
                output.env.HTTP_PROXY = localUrl;
                output.env.HTTPS_PROXY = localUrl;
                output.env.http_proxy = localUrl;
                output.env.https_proxy = localUrl;
            }
        },
        // ---------- chat.headers hook ----------
        // Passes proxy info via headers so the LLM knows its connection context
        "chat.headers": async (chatInput, output) => {
            const providerId = chatInput.provider.info.id;
            const noProxy = computeNoProxy(config);
            output.headers["X-OpenCode-Proxy-Mode"] = config.activeProfile
                ? `profile:${config.activeProfile}`
                : "auto";
            if (noProxy) {
                output.headers["X-OpenCode-No-Proxy"] = noProxy;
            }
            log(`Provider "${providerId}" using profile: ${config.activeProfile || "auto"}`);
        },
        // ---------- command hook for /proxy ----------
        "command.execute.before": async (cmdInput, output) => {
            if (cmdInput.command === "/proxy") {
                const status = getStatusSummary(config);
                output.parts = [
                    { type: "text", text: status },
                ];
            }
        },
        // ---------- Custom Tools ----------
        tool: {
            // --- proxy_status: Show current proxy status ---
            proxy_status: tool({
                description: "Show the current proxy manager status 鈥?active profile, proxy URL, NO_PROXY domains, available profiles, and routing rules count.",
                args: {},
                async execute(_args, _ctx) {
                    const proxyUrl = getActiveProxyUrl(config);
                    const displayProxyUrl = redactProxyUrl(proxyUrl);
                    const noProxy = computeNoProxy(config);
                    const localPort = proxyServer ? String(proxyServer.port) : "disabled";
                    const profiles = Object.entries(config.profiles).map(([name, p]) => `${name} (${p.type}${p.host ? " \u2192 " + p.host + ":" + (p.port || "") : ""})`);
                    const rules = config.rules.map((r, i) => `  ${i + 1}. ${r.pattern} \u2192 ${r.action.type === "direct" ? "DIRECT" : "proxy:" + r.action.profile}`);
                    return {
                        output: [
                            `Local proxy: ${proxyServer ? "http://127.0.0.1:" + proxyServer.port : "DISABLED"}`,
                            `Active profile: ${config.activeProfile || "(none)"}`,
                            `Default upstream: ${displayProxyUrl || "(direct)"}`,
                            ``,
                            `Profiles (${Object.keys(config.profiles).length}):`,
                            ...profiles.map((p) => `  - ${p}`),
                            ``,
                            `Routing rules (${config.rules.length}):`,
                            ...rules,
                        ].join("\n"),
                        metadata: {
                            activeProfile: config.activeProfile,
                            proxyUrl: displayProxyUrl,
                            noProxy,
                            localPort,
                            profileCount: Object.keys(config.profiles).length,
                            ruleCount: config.rules.length,
                        },
                    };
                },
            }),
            // --- proxy_switch: Switch active profile ---
            proxy_switch: tool({
                description: "Switch the active proxy profile. Pass 'direct' to disable proxy entirely. After switching, the change takes effect for new shell sessions and subprocesses. The main LLM connection may require a session restart.",
                args: {
                    profile: tool.schema.string().describe("Profile name to activate (or 'direct' to disable)"),
                },
                async execute(args) {
                    const name = args.profile;
                    if (name === "direct") {
                        config.activeProfile = "direct";
                        await saveConfig(directory, config);
                        return {
                            output: "Switched to direct mode. All connections will bypass the upstream proxy (local proxy still routes traffic).",
                            metadata: { activeProfile: "direct" },
                        };
                    }
                    const profile = config.profiles[name];
                    if (!profile) {
                        const available = Object.keys(config.profiles).join(", ");
                        return {
                            output: `Unknown profile "${name}". Available: ${available}`,
                            metadata: { error: "unknown_profile", available: Object.keys(config.profiles) },
                        };
                    }
                    config.activeProfile = name;
                    await applyToProcessEnv();
                    await saveConfig(directory, config);
                    const url = buildProxyUrl(profile);
                    const displayUrl = redactProxyUrl(url);
                    return {
                        output: `Switched to profile "${name}" (${profile.type}${displayUrl ? " -> " + displayUrl : "direct"}).`,
                        metadata: { activeProfile: name, proxyUrl: displayUrl },
                    };
                },
            }),
            // --- proxy_profiles: List available profiles ---
            proxy_profiles: tool({
                description: "List all available proxy profiles with their details (type, host, port, auth status).",
                args: {},
                async execute() {
                    const entries = Object.entries(config.profiles);
                    if (entries.length === 0) {
                        return {
                            output: "No proxy profiles configured. Add profiles to .opencode/api-proxy-config.json",
                            metadata: { count: 0 },
                        };
                    }
                    const lines = entries.map(([name, p]) => {
                        const active = name === config.activeProfile ? " [ACTIVE]" : "";
                        const url = buildProxyUrl(p);
                        const auth = p.auth ? " (auth configured)" : "";
                    });
                    return {
                        output: `Profiles (${entries.length}):\n${lines.join("\n")}`,
                        metadata: {
                            count: entries.length,
                            profiles: entries.map(([name, p]) => ({
                                name,
                                type: p.type,
                                host: p.host,
                                port: p.port,
                                hasAuth: !!p.auth,
                                active: name === config.activeProfile,
                            })),
                        },
                    };
                },
            }),
            // --- proxy_rules: List routing rules ---
            proxy_rules: tool({
                description: "List all routing rules in order (first match wins). Shows pattern, action type, and target profile.",
                args: {},
                async execute() {
                    const rules = config.rules;
                    if (rules.length === 0) {
                        return {
                            output: "No routing rules configured.",
                            metadata: { count: 0 },
                        };
                    }
                    const lines = rules.map((r, i) => `  ${i + 1}. pattern="${r.pattern}" 鈫?${r.action.type === "direct" ? "DIRECT" : r.action.profile}`);
                    return {
                        output: `Routing rules (${rules.length}, first match wins):\n${lines.join("\n")}`,
                        metadata: {
                            count: rules.length,
                            rules: rules.map((r, i) => ({
                                index: i,
                                pattern: r.pattern,
                                action: r.action.type,
                                profile: r.action.type === "proxy" ? r.action.profile : null,
                            })),
                        },
                    };
                },
            }),
            // --- proxy_test: Test proxy connection to a known provider ---
            proxy_test: tool({
                description: "Test proxy connectivity by attempting to reach a known API provider. Use this to verify the proxy works before using it for LLM API calls.",
                args: {
                    provider: tool.schema
                        .string()
                        .optional()
                        .describe("Provider ID to test against (e.g., 'openai', 'anthropic'). Defaults to 'openai'."),
                },
                async execute(args) {
                    const providerId = args.provider || "openai";
                    const providerInfo = knownProviders[providerId];
                    const testUrl = providerInfo?.baseUrl?.replace("*.", "api.") || "https://api.openai.com";
                    const proxyUrl = getActiveProxyUrl(config);
                    if (!proxyUrl) {
                        const result = await testConnection(testUrl);
                        return formatTestResult(providerId, testUrl, result, "direct");
                    }
                    const result = await testConnection(testUrl);
                    return formatTestResult(providerId, testUrl, result, redactProxyUrl(proxyUrl) || "direct");
                },
            }),
        },
    };
};
// -- Helpers --
async function testConnection(url) {
    const start = Date.now();
    try {
        const res = await fetch(url, {
            method: "HEAD",
            signal: AbortSignal.timeout(15000),
        });
        return { ok: res.ok, status: res.status, time: Date.now() - start };
    }
    catch (e) {
        return {
            ok: false,
            status: 0,
            time: Date.now() - start,
            error: e instanceof Error ? e.message : String(e),
        };
    }
}
function formatTestResult(providerId, url, result, via) {
    const icon = result.ok ? "OK" : "FAIL";
    const status = result.ok ? `HTTP ${result.status}` : result.error || "Unknown error";
    return {
        output: [
            `Proxy test for "${providerId}" (${url})`,
            `Via: ${via}`,
            `Result: ${icon} 鈥?${status} (${result.time}ms)`,
        ].join("\n"),
        metadata: {
            provider: providerId,
            url,
            via,
            ok: result.ok,
            status: result.status,
            time: result.time,
            error: result.error,
        },
    };
}
export default ApiProxyManagerServer;
//# sourceMappingURL=server.js.map
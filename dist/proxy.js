/**
 * Build a proxy URL string from a profile.
 * Handles auth injection from environment variables.
 */
export function buildProxyUrl(profile) {
    if (profile.type === "direct")
        return null;
    const host = profile.host || "127.0.0.1";
    const port = profile.port ? `:${profile.port}` : "";
    let auth = "";
    if (profile.auth) {
        const user = profile.auth.usernameEnv
            ? process.env[profile.auth.usernameEnv] || ""
            : "";
        const pass = profile.auth.passwordEnv
            ? process.env[profile.auth.passwordEnv] || ""
            : "";
        if (user || pass) {
            auth = `${encodeURIComponent(user)}:${encodeURIComponent(pass)}@`;
        }
    }
    return `${profile.type}://${auth}${host}${port}`;
}
export function redactProxyUrl(proxyUrl) {
    if (!proxyUrl)
        return null;
    try {
        const url = new URL(proxyUrl);
        if (url.username || url.password) {
            url.username = "***";
            url.password = "***";
        }
        return url.toString();
    }
    catch {
        return proxyUrl.replace(/\/\/[^/@\s]+@/, "//***:***@");
    }
}
/**
 * Match a hostname against a single pattern string.
 */
export function matchPattern(hostname, pattern) {
    if (pattern.startsWith("~")) {
        try {
            const re = new RegExp(pattern.slice(1), "i");
            return re.test(hostname);
        }
        catch {
            return false;
        }
    }
    const subPatterns = pattern.split("|");
    for (const sub of subPatterns) {
        const trimmed = sub.trim().toLowerCase();
        if (!trimmed)
            continue;
        if (hostname === trimmed)
            return true;
        if (trimmed.startsWith("*.")) {
            const suffix = trimmed.slice(1);
            if (hostname.endsWith(suffix) || hostname === trimmed.slice(2)) {
                return true;
            }
        }
        if (trimmed.endsWith("*") && !trimmed.startsWith("*")) {
            const prefix = trimmed.slice(0, -1);
            if (hostname.startsWith(prefix))
                return true;
        }
        if (trimmed.includes("/") && isIP(hostname)) {
            if (isIpInCidr(hostname, trimmed))
                return true;
        }
    }
    return false;
}
export function findMatchingRule(hostname, rules) {
    for (const rule of rules) {
        if (matchPattern(hostname, rule.pattern))
            return rule;
    }
    return undefined;
}
export function computeNoProxy(config) {
    const entries = [];
    for (const rule of config.rules) {
        if (rule.action.type === "direct") {
            entries.push(...rule.pattern.split("|").map((s) => s.trim()).filter(Boolean));
        }
    }
    if (config.noProxyExtra)
        entries.push(...config.noProxyExtra);
    return [...new Set(entries)].join(",");
}
export function getActiveProxyUrl(config) {
    if (config.activeProfile) {
        const profile = config.profiles[config.activeProfile];
        if (profile)
            return buildProxyUrl(profile);
    }
    for (const rule of config.rules) {
        if (rule.action.type === "proxy") {
            const profile = config.profiles[rule.action.profile];
            if (profile)
                return buildProxyUrl(profile);
        }
    }
    return null;
}
export function buildProxyEnv(config) {
    const env = {};
    const proxyUrl = getActiveProxyUrl(config);
    const noProxy = computeNoProxy(config);
    if (proxyUrl) {
        env.HTTP_PROXY = proxyUrl;
        env.HTTPS_PROXY = proxyUrl;
        env.http_proxy = proxyUrl;
        env.https_proxy = proxyUrl;
    }
    if (noProxy) {
        env.NO_PROXY = noProxy;
        env.no_proxy = noProxy;
    }
    return env;
}
export function getStatusSummary(config) {
    const proxyUrl = getActiveProxyUrl(config);
    const noProxy = computeNoProxy(config);
    return [
        `Active profile: ${config.activeProfile || "(none)"}`,
        `Default proxy: ${redactProxyUrl(proxyUrl) || "(direct - no proxy)"}`,
        `NO_PROXY: ${noProxy || "(none)"}`,
        `Profiles: ${Object.keys(config.profiles).join(", ")}`,
        `Rules: ${config.rules.length}`,
    ].join("\n");
}
function isIP(hostname) {
    return /^[\d.]+$/.test(hostname) || /^[\da-f:]+$/i.test(hostname);
}
function isIpInCidr(ip, cidr) {
    try {
        const [cidrIp, maskStr] = cidr.split("/");
        const mask = parseInt(maskStr, 10);
        if (isNaN(mask))
            return false;
        if (ip.includes(":")) {
            return ip.toLowerCase().startsWith(cidrIp.toLowerCase());
        }
        const ipNum = ipToNumber(ip);
        const cidrNum = ipToNumber(cidrIp);
        const maskBits = ~(0xffffffff >>> mask);
        return (ipNum & maskBits) === (cidrNum & maskBits);
    }
    catch {
        return false;
    }
}
function ipToNumber(ip) {
    const parts = ip.split(".").map(Number);
    if (parts.length !== 4 || parts.some((p) => isNaN(p) || p < 0 || p > 255)) {
        throw new Error("Invalid IP");
    }
    return ((parts[0] << 24) | (parts[1] << 16) | (parts[2] << 8) | parts[3]) >>> 0;
}
//# sourceMappingURL=proxy.js.map
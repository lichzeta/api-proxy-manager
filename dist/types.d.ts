/**
 * Proxy profile types for the API proxy manager plugin.
 * Supports profile-based proxy configuration with routing rules.
 */
/** Proxy type: http, https, socks5, or direct (no proxy) */
export type ProxyType = "http" | "https" | "socks5" | "direct";
/** Authentication config — references environment variables to avoid hardcoding */
export interface ProxyAuth {
    /** Environment variable name holding the username */
    usernameEnv?: string;
    /** Environment variable name holding the password */
    passwordEnv?: string;
}
/** A named proxy profile */
export interface ProxyProfile {
    type: ProxyType;
    host?: string;
    port?: number;
    auth?: ProxyAuth;
}
/** Action in a routing rule */
export type RuleAction = {
    type: "proxy";
    profile: string;
} | {
    type: "direct";
};
/** A routing rule — matched against request hostnames (first-match wins) */
export interface RouteRule {
    /**
     * Pattern to match hostnames.
     * Supports:
     *   - Exact: "api.openai.com"
     *   - Wildcard prefix: "*.company.com"
     *   - Multiple OR: "host1|host2|*.example.com"
     *   - Regex (prefixed with ~): "~^api\..*\.com$"
     */
    pattern: string;
    /** Action — "direct" to bypass proxy, or "proxy" with a profile name */
    action: RuleAction;
}
/** Full plugin configuration */
export interface ApiProxyManagerConfig {
    /** Currently active proxy profile name */
    activeProfile?: string;
    /** Named proxy profiles */
    profiles: Record<string, ProxyProfile>;
    /** Routing rules (ordered list, first-match wins) */
    rules: RouteRule[];
    /** Additional hosts/patterns to always bypass proxy (merged with direct rules) */
    noProxyExtra?: string[];
    /** Enable debug logging */
    debug?: boolean;
    /** Local proxy server port (0 = auto). Set to -1 to disable local proxy. */
    localPort?: number;
}
/** OpenCode known provider IDs to their API bases */
export declare const knownProviders: Record<string, {
    name: string;
    baseUrl: string;
}>;
/** Default configuration */
export declare function defaultConfig(): ApiProxyManagerConfig;
//# sourceMappingURL=types.d.ts.map
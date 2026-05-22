import type { ApiProxyManagerConfig, ProxyProfile, RouteRule } from "./types.js";
/**
 * Build a proxy URL string from a profile.
 * Handles auth injection from environment variables.
 */
export declare function buildProxyUrl(profile: ProxyProfile): string | null;
export declare function redactProxyUrl(proxyUrl: string | null): string | null;
/**
 * Match a hostname against a single pattern string.
 */
export declare function matchPattern(hostname: string, pattern: string): boolean;
export declare function findMatchingRule(hostname: string, rules: RouteRule[]): RouteRule | undefined;
export declare function computeNoProxy(config: ApiProxyManagerConfig): string;
export declare function getActiveProxyUrl(config: ApiProxyManagerConfig): string | null;
export declare function buildProxyEnv(config: ApiProxyManagerConfig): Record<string, string>;
export declare function getStatusSummary(config: ApiProxyManagerConfig): string;
//# sourceMappingURL=proxy.d.ts.map
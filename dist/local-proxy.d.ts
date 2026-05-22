import type { ApiProxyManagerConfig } from "./types.js";
export interface LocalProxyServer {
    port: number;
    close(): void;
}
export declare function startLocalProxy(config: ApiProxyManagerConfig, port: number): Promise<LocalProxyServer>;
//# sourceMappingURL=local-proxy.d.ts.map
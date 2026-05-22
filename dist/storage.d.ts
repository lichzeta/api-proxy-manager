import type { ApiProxyManagerConfig } from "./types.js";
export declare function loadConfig(directory: string): Promise<ApiProxyManagerConfig>;
export declare function saveConfig(directory: string, config: ApiProxyManagerConfig): Promise<void>;
export declare function resolveActiveProfile(config: ApiProxyManagerConfig): string | null;
//# sourceMappingURL=storage.d.ts.map
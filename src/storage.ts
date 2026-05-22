import { readFile, writeFile, mkdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import { join } from "node:path";
import type { ApiProxyManagerConfig } from "./types.js";
import { defaultConfig } from "./types.js";

const CONFIG_FILE = "api-proxy-config.json";

function configPath(directory: string): string {
  return join(directory, ".opencode", CONFIG_FILE);
}

export async function loadConfig(directory: string): Promise<ApiProxyManagerConfig> {
  const path = configPath(directory);
  try {
    if (!existsSync(path)) return defaultConfig();
    const raw = await readFile(path, "utf-8");
    const parsed = JSON.parse(raw) as Partial<ApiProxyManagerConfig>;
    const merged = { ...defaultConfig(), ...parsed };
    merged.profiles = { ...defaultConfig().profiles, ...parsed.profiles };
    merged.rules = parsed.rules || defaultConfig().rules;
    return merged;
  } catch (e) {
    console.error("[Proxy Manager] Failed to load config:", e);
    return defaultConfig();
  }
}

export async function saveConfig(directory: string, config: ApiProxyManagerConfig): Promise<void> {
  const path = configPath(directory);
  const dir = join(directory, ".opencode");
  try {
    if (!existsSync(dir)) await mkdir(dir, { recursive: true });
    await writeFile(path, JSON.stringify(config, null, 2), "utf-8");
  } catch (e) {
    console.error("[Proxy Manager] Failed to save config:", e);
    throw e;
  }
}

export function resolveActiveProfile(config: ApiProxyManagerConfig): string | null {
  if (config.activeProfile && config.profiles[config.activeProfile]) {
    return config.activeProfile;
  }
  const keys = Object.keys(config.profiles);
  return keys.length > 0 ? keys[0] : null;
}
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
export type RuleAction =
  | { type: "proxy"; profile: string }
  | { type: "direct" };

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
export const knownProviders: Record<string, { name: string; baseUrl: string }> = {
  openai: { name: "OpenAI", baseUrl: "https://api.openai.com" },
  anthropic: { name: "Anthropic", baseUrl: "https://api.anthropic.com" },
  google: { name: "Google (Gemini)", baseUrl: "https://generativelanguage.googleapis.com" },
  azure: { name: "Azure OpenAI", baseUrl: "https://*.openai.azure.com" },
  groq: { name: "Groq", baseUrl: "https://api.groq.com" },
  cohere: { name: "Cohere", baseUrl: "https://api.cohere.ai" },
  mistral: { name: "Mistral AI", baseUrl: "https://api.mistral.ai" },
  perplexity: { name: "Perplexity", baseUrl: "https://api.perplexity.ai" },
  together: { name: "Together AI", baseUrl: "https://api.together.xyz" },
  fireworks: { name: "Fireworks AI", baseUrl: "https://api.fireworks.ai" },
  deepseek: { name: "DeepSeek", baseUrl: "https://api.deepseek.com" },
  openrouter: { name: "OpenRouter", baseUrl: "https://openrouter.ai" },
  xai: { name: "xAI (Grok)", baseUrl: "https://api.x.ai" },
  ollama: { name: "Ollama", baseUrl: "http://localhost:11434" },
  "openai-compatible": { name: "OpenAI Compatible", baseUrl: "https://api.example.com" },
  opencode: { name: "OpenCode Zen", baseUrl: "https://opencode.ai" },
};

/** Default configuration */
export function defaultConfig(): ApiProxyManagerConfig {
  return {
    profiles: {
      direct: { type: "direct" },
    },
    rules: [
      { pattern: "localhost|127.0.0.1|::1|[::1]", action: { type: "direct" } },
      { pattern: "*.local", action: { type: "direct" } },
      { pattern: "*", action: { type: "direct" } },
    ],
  };
}
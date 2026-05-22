/**
 * Proxy profile types for the API proxy manager plugin.
 * Supports profile-based proxy configuration with routing rules.
 */
/** OpenCode known provider IDs to their API bases */
export const knownProviders = {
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
export function defaultConfig() {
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
//# sourceMappingURL=types.js.map
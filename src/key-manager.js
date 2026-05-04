const { logger } = require('./utils/logger');

/**
 * KeyManager handles API key rotation, health checking,
 * and intelligent routing across multiple LLM providers.
 */
class KeyManager {
  constructor(config) {
    this.providers = new Map();
    this.keyIndex = new Map();
    this.failedKeys = new Map();

    // Initialize providers from config/env
    this._initProvider('mimo', process.env.MIMO_API_KEYS, [
      { id: 'MiMo-V2.5-Pro', context: 1000000 },
      { id: 'MiMo-V2.5-Mini', context: 128000 },
      { id: 'MiMo-V2.5-Lite', context: 32000 },
    ]);

    this._initProvider('claude', process.env.CLAUDE_API_KEYS, [
      { id: 'claude-sonnet-4-20250514', context: 200000 },
      { id: 'claude-haiku-3', context: 200000 },
    ]);

    this._initProvider('deepseek', process.env.DEEPSEEK_API_KEYS, [
      { id: 'deepseek-chat', context: 128000 },
      { id: 'deepseek-coder', context: 128000 },
    ]);

    this._initProvider('openai', process.env.OPENAI_API_KEYS, [
      { id: 'gpt-4o', context: 128000 },
      { id: 'gpt-4o-mini', context: 128000 },
    ]);

    // Model alias map for convenient routing
    this.aliases = {
      'mimo': 'MiMo-V2.5-Pro',
      'mimo-pro': 'MiMo-V2.5-Pro',
      'mimo-mini': 'MiMo-V2.5-Mini',
      'mimo-lite': 'MiMo-V2.5-Lite',
      'claude': 'claude-sonnet-4-20250514',
      'deepseek': 'deepseek-chat',
      'gpt4': 'gpt-4o',
      ...(config?.aliases || {}),
    };

    // Routing priority (default: MiMo first)
    this.priority = config?.priority || ['mimo', 'deepseek', 'claude', 'openai'];

    logger.info(`KeyManager initialized with ${this.providers.size} providers`);
  }

  _initProvider(name, keysEnv, models) {
    if (!keysEnv) return;

    const keys = keysEnv
      .split(',')
      .map((k) => k.trim())
      .filter(Boolean);

    if (keys.length === 0) return;

    this.providers.set(name, { keys, models, healthy: true });
    this.keyIndex.set(name, 0);

    logger.info(`  ✓ ${name}: ${keys.length} key(s), ${models.length} model(s)`);
  }

  /**
   * Get next available API key using weighted round-robin
   */
  getNextKey(provider) {
    const prov = this.providers.get(provider);
    if (!prov || prov.keys.length === 0) return null;

    // Find next non-failed key
    const totalKeys = prov.keys.length;
    let attempts = 0;

    while (attempts < totalKeys) {
      const idx = this.keyIndex.get(provider);
      const key = prov.keys[idx];

      // Advance index (round-robin)
      this.keyIndex.set(provider, (idx + 1) % totalKeys);

      // Check if key is in cooldown
      const failInfo = this.failedKeys.get(key);
      if (failInfo && Date.now() - failInfo.time < 60000) {
        attempts++;
        continue;
      }

      // Clear old failure if cooldown expired
      if (failInfo) this.failedKeys.delete(key);

      return key;
    }

    logger.warn(`All keys exhausted for provider: ${provider}`);
    return null;
  }

  /**
   * Mark a key as temporarily failed
   */
  markKeyFailed(provider, key) {
    this.failedKeys.set(key, { time: Date.now(), provider });
    logger.warn(`Key marked failed for ${provider}: ${key.slice(0, 8)}...`);
  }

  /**
   * Resolve a model name to a provider and actual model ID
   */
  resolveRoute(modelInput) {
    if (!modelInput) {
      const defaultProvider = process.env.DEFAULT_PROVIDER || 'mimo';
      const defaultModel = process.env.DEFAULT_MODEL || 'MiMo-V2.5-Pro';
      return { provider: defaultProvider, model: defaultModel };
    }

    // Check aliases
    const aliased = this.aliases[modelInput.toLowerCase()];
    if (aliased) {
      const provider = this._findProviderForModel(aliased);
      return { provider, model: aliased };
    }

    // Direct model name match
    const provider = this._findProviderForModel(modelInput);
    if (provider) {
      return { provider, model: modelInput };
    }

    // Prefix match (e.g., "mimo-" -> mimo provider)
    for (const [name] of this.providers) {
      if (modelInput.toLowerCase().startsWith(name)) {
        return { provider: name, model: modelInput };
      }
    }

    // Default to MiMo
    const defaultProvider = process.env.DEFAULT_PROVIDER || 'mimo';
    return { provider: defaultProvider, model: modelInput };
  }

  /**
   * Get a failover route when the primary provider fails
   */
  getFailoverRoute(failedProvider, model) {
    for (const provider of this.priority) {
      if (provider === failedProvider) continue;
      if (!this.providers.has(provider)) continue;

      const prov = this.providers.get(provider);
      if (prov.keys.length === 0) continue;

      // Return first available model from this provider
      return {
        provider,
        model: prov.models[0]?.id || model,
      };
    }
    return null;
  }

  _findProviderForModel(modelId) {
    for (const [name, prov] of this.providers) {
      if (prov.models.some((m) => m.id === modelId)) {
        return name;
      }
    }
    return null;
  }

  /**
   * Get status of all providers
   */
  getProviderStatus() {
    const status = {};
    for (const [name, prov] of this.providers) {
      const activeKeys = prov.keys.filter(
        (k) => !this.failedKeys.has(k)
      ).length;
      status[name] = {
        healthy: activeKeys > 0,
        totalKeys: prov.keys.length,
        activeKeys,
        models: prov.models.map((m) => m.id),
      };
    }
    return status;
  }

  getProviderNames() {
    return [...this.providers.keys()];
  }

  getAvailableModels() {
    const models = [];
    for (const [provider, prov] of this.providers) {
      for (const model of prov.models) {
        models.push({ id: model.id, provider, context: model.context });
      }
    }
    return models;
  }
}

module.exports = { KeyManager };

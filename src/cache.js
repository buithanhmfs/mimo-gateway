const NodeCache = require('node-cache');
const crypto = require('crypto');
const { logger } = require('./utils/logger');

/**
 * CacheLayer provides semantic caching for LLM responses
 * to reduce redundant API calls and save tokens.
 */
class CacheLayer {
  constructor(options = {}) {
    this.enabled = options.enabled !== false;
    this.cache = new NodeCache({
      stdTTL: options.ttl || 3600,
      checkperiod: 120,
      maxKeys: options.maxKeys || 10000,
    });
    this.stats = { hits: 0, misses: 0, sets: 0 };

    if (this.enabled) {
      logger.info(`Cache enabled (TTL: ${options.ttl || 3600}s)`);
    }
  }

  /**
   * Generate a cache key from model + messages
   */
  generateKey(model, messages) {
    const content = JSON.stringify({ model, messages });
    return crypto.createHash('sha256').update(content).digest('hex');
  }

  /**
   * Get cached response
   */
  get(key) {
    if (!this.enabled) return null;

    const value = this.cache.get(key);
    if (value) {
      this.stats.hits++;
      return value;
    }
    this.stats.misses++;
    return null;
  }

  /**
   * Cache a response
   */
  set(key, value, ttl) {
    if (!this.enabled) return;
    this.cache.set(key, value, ttl);
    this.stats.sets++;
  }

  /**
   * Get cache statistics
   */
  getStats() {
    const total = this.stats.hits + this.stats.misses;
    return {
      enabled: this.enabled,
      entries: this.cache.keys().length,
      hits: this.stats.hits,
      misses: this.stats.misses,
      hitRate: total > 0 ? ((this.stats.hits / total) * 100).toFixed(1) + '%' : '0%',
    };
  }

  /**
   * Clear all cached entries
   */
  flush() {
    this.cache.flushAll();
    this.stats = { hits: 0, misses: 0, sets: 0 };
    logger.info('Cache flushed');
  }
}

module.exports = { CacheLayer };

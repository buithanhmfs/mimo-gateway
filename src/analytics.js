const { logger } = require('./utils/logger');

/**
 * Analytics module for tracking token usage, costs,
 * latency, and other metrics across all providers.
 */
class Analytics {
  constructor() {
    this.requests = [];
    this.dailyStats = new Map();
    this.providerStats = new Map();
    this.startTime = Date.now();

    // Cleanup old entries every hour
    setInterval(() => this._cleanup(), 3600000);
  }

  /**
   * Record a request metric
   */
  record(data) {
    const entry = {
      ...data,
      timestamp: Date.now(),
      date: new Date().toISOString().split('T')[0],
    };

    this.requests.push(entry);
    this._updateDailyStats(entry);
    this._updateProviderStats(entry);

    if (!data.cached) {
      logger.debug(
        `[Analytics] ${data.provider}/${data.model} - ${data.tokens} tokens, ${data.latency}ms${data.failover ? ' (failover)' : ''}`
      );
    }
  }

  _updateDailyStats(entry) {
    const date = entry.date;
    if (!this.dailyStats.has(date)) {
      this.dailyStats.set(date, {
        requests: 0,
        tokens: 0,
        cacheHits: 0,
        errors: 0,
        totalLatency: 0,
      });
    }

    const stats = this.dailyStats.get(date);
    stats.requests++;
    stats.tokens += entry.tokens || 0;
    stats.totalLatency += entry.latency || 0;
    if (entry.cached) stats.cacheHits++;
    if (entry.error) stats.errors++;
  }

  _updateProviderStats(entry) {
    const key = entry.provider;
    if (!key) return;

    if (!this.providerStats.has(key)) {
      this.providerStats.set(key, {
        requests: 0,
        tokens: 0,
        errors: 0,
        totalLatency: 0,
        failovers: 0,
      });
    }

    const stats = this.providerStats.get(key);
    stats.requests++;
    stats.tokens += entry.tokens || 0;
    stats.totalLatency += entry.latency || 0;
    if (entry.error) stats.errors++;
    if (entry.failover) stats.failovers++;
  }

  /**
   * Get summary statistics
   */
  getSummary() {
    const now = Date.now();
    const today = new Date().toISOString().split('T')[0];
    const todayStats = this.dailyStats.get(today) || {
      requests: 0, tokens: 0, cacheHits: 0, errors: 0, totalLatency: 0,
    };

    // Last 24h requests
    const last24h = this.requests.filter((r) => now - r.timestamp < 86400000);

    // Provider breakdown
    const providers = {};
    for (const [name, stats] of this.providerStats) {
      providers[name] = {
        ...stats,
        avgLatency: stats.requests > 0
          ? Math.round(stats.totalLatency / stats.requests)
          : 0,
      };
    }

    return {
      uptime: Math.floor((now - this.startTime) / 1000),
      today: {
        ...todayStats,
        avgLatency: todayStats.requests > 0
          ? Math.round(todayStats.totalLatency / todayStats.requests)
          : 0,
        cacheHitRate: todayStats.requests > 0
          ? ((todayStats.cacheHits / todayStats.requests) * 100).toFixed(1) + '%'
          : '0%',
      },
      last24h: {
        totalRequests: last24h.length,
        totalTokens: last24h.reduce((sum, r) => sum + (r.tokens || 0), 0),
      },
      providers,
      daily: Object.fromEntries(this.dailyStats),
    };
  }

  /**
   * Remove entries older than 7 days
   */
  _cleanup() {
    const cutoff = Date.now() - 7 * 86400000;
    this.requests = this.requests.filter((r) => r.timestamp > cutoff);

    for (const [date] of this.dailyStats) {
      if (new Date(date).getTime() < cutoff) {
        this.dailyStats.delete(date);
      }
    }
    logger.debug('Analytics cleanup completed');
  }
}

module.exports = { Analytics };

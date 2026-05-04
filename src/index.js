require('dotenv').config();
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const { createProxyRouter } = require('./router');
const { KeyManager } = require('./key-manager');
const { CacheLayer } = require('./cache');
const { Analytics } = require('./analytics');
const { logger } = require('./utils/logger');
const { loadConfig } = require('./utils/config');

const app = express();
const PORT = process.env.PORT || 3700;

// Middleware
app.use(helmet());
app.use(cors());
app.use(express.json({ limit: '10mb' }));

// Initialize core services
const config = loadConfig();
const keyManager = new KeyManager(config);
const cache = new CacheLayer({
  enabled: process.env.CACHE_ENABLED !== 'false',
  ttl: parseInt(process.env.CACHE_TTL) || 3600,
});
const analytics = new Analytics();

// Health check
app.get('/health', (req, res) => {
  const providers = keyManager.getProviderStatus();
  res.json({
    status: 'healthy',
    version: '1.2.0',
    uptime: process.uptime(),
    providers,
    cache: cache.getStats(),
  });
});

// Analytics dashboard data
app.get('/api/stats', (req, res) => {
  res.json(analytics.getSummary());
});

// Dashboard UI
app.get('/dashboard', (req, res) => {
  res.sendFile(__dirname + '/dashboard/index.html');
});
app.use('/dashboard/assets', express.static(__dirname + '/dashboard/assets'));

// OpenAI-compatible API routes
const proxyRouter = createProxyRouter({ keyManager, cache, analytics, config });
app.use('/v1', proxyRouter);

// List available models
app.get('/v1/models', (req, res) => {
  const models = keyManager.getAvailableModels();
  res.json({
    object: 'list',
    data: models.map((m) => ({
      id: m.id,
      object: 'model',
      created: Math.floor(Date.now() / 1000),
      owned_by: m.provider,
      permission: [],
    })),
  });
});

// Error handling
app.use((err, req, res, next) => {
  logger.error('Unhandled error:', err);
  res.status(500).json({
    error: {
      message: 'Internal gateway error',
      type: 'gateway_error',
      code: 500,
    },
  });
});

// Start server
app.listen(PORT, () => {
  logger.info(`🚀 MiMo Gateway v1.2.0 running on port ${PORT}`);
  logger.info(`📊 Dashboard: http://localhost:${PORT}/dashboard`);
  logger.info(`🔗 API Endpoint: http://localhost:${PORT}/v1`);
  logger.info(`Providers loaded: ${keyManager.getProviderNames().join(', ')}`);
});

module.exports = app;

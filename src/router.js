const express = require('express');
const { logger } = require('./utils/logger');

/**
 * Creates the proxy router that handles OpenAI-compatible API requests
 * and routes them to the appropriate LLM provider.
 */
function createProxyRouter({ keyManager, cache, analytics, config }) {
  const router = express.Router();

  // Chat completions endpoint (OpenAI compatible)
  router.post('/chat/completions', async (req, res) => {
    const startTime = Date.now();
    const requestId = require('uuid').v4();
    const { model, messages, stream = false, ...restParams } = req.body;

    try {
      // Resolve provider and model
      const route = keyManager.resolveRoute(model);
      const apiKey = keyManager.getNextKey(route.provider);

      if (!apiKey) {
        logger.warn(`No available keys for provider: ${route.provider}`);
        return res.status(429).json({
          error: {
            message: `No available API keys for provider: ${route.provider}`,
            type: 'rate_limit_error',
            code: 429,
          },
        });
      }

      // Check cache for non-streaming requests
      if (!stream && cache.enabled) {
        const cacheKey = cache.generateKey(route.model, messages);
        const cached = cache.get(cacheKey);
        if (cached) {
          analytics.record({
            requestId,
            provider: route.provider,
            model: route.model,
            cached: true,
            tokens: cached.usage?.total_tokens || 0,
            latency: Date.now() - startTime,
          });
          logger.debug(`Cache hit for ${route.model} [${requestId}]`);
          return res.json(cached);
        }
      }

      // Build provider-specific request
      const providerUrl = getProviderUrl(route.provider);
      const headers = buildHeaders(route.provider, apiKey);
      const body = {
        model: route.model,
        messages,
        stream,
        ...restParams,
      };

      logger.info(
        `[${requestId}] Routing to ${route.provider}/${route.model} (stream: ${stream})`
      );

      // Make the upstream request
      const upstream = await fetch(`${providerUrl}/chat/completions`, {
        method: 'POST',
        headers,
        body: JSON.stringify(body),
      });

      if (!upstream.ok) {
        const errorBody = await upstream.text();
        logger.error(
          `[${requestId}] Upstream error ${upstream.status}: ${errorBody}`
        );

        // Try failover to next provider
        const fallback = keyManager.getFailoverRoute(route.provider, model);
        if (fallback) {
          logger.info(
            `[${requestId}] Failing over to ${fallback.provider}/${fallback.model}`
          );
          return handleFailover(req, res, fallback, { keyManager, cache, analytics, startTime, requestId });
        }

        return res.status(upstream.status).json({
          error: {
            message: `Upstream provider error: ${upstream.status}`,
            type: 'upstream_error',
            code: upstream.status,
          },
        });
      }

      // Handle streaming response
      if (stream) {
        res.setHeader('Content-Type', 'text/event-stream');
        res.setHeader('Cache-Control', 'no-cache');
        res.setHeader('Connection', 'keep-alive');
        res.setHeader('X-Request-Id', requestId);

        let totalTokens = 0;
        const reader = upstream.body.getReader();
        const decoder = new TextDecoder();

        try {
          while (true) {
            const { done, value } = await reader.read();
            if (done) break;

            const chunk = decoder.decode(value, { stream: true });
            res.write(chunk);

            // Estimate tokens from chunk
            totalTokens += estimateTokens(chunk);
          }
        } catch (streamErr) {
          logger.error(`[${requestId}] Stream error:`, streamErr);
        } finally {
          res.end();
          analytics.record({
            requestId,
            provider: route.provider,
            model: route.model,
            cached: false,
            tokens: totalTokens,
            latency: Date.now() - startTime,
            stream: true,
          });
        }
      } else {
        // Handle non-streaming response
        const data = await upstream.json();

        // Cache the response
        if (cache.enabled) {
          const cacheKey = cache.generateKey(route.model, messages);
          cache.set(cacheKey, data);
        }

        // Record analytics
        analytics.record({
          requestId,
          provider: route.provider,
          model: route.model,
          cached: false,
          tokens: data.usage?.total_tokens || 0,
          promptTokens: data.usage?.prompt_tokens || 0,
          completionTokens: data.usage?.completion_tokens || 0,
          latency: Date.now() - startTime,
          stream: false,
        });

        res.setHeader('X-Request-Id', requestId);
        res.json(data);
      }
    } catch (err) {
      logger.error(`[${requestId}] Request failed:`, err);
      analytics.record({
        requestId,
        provider: 'unknown',
        model: model || 'unknown',
        error: err.message,
        latency: Date.now() - startTime,
      });
      res.status(500).json({
        error: {
          message: 'Gateway routing error',
          type: 'gateway_error',
          code: 500,
        },
      });
    }
  });

  // Embeddings endpoint
  router.post('/embeddings', async (req, res) => {
    const { model, input } = req.body;
    const route = keyManager.resolveRoute(model || 'text-embedding');
    const apiKey = keyManager.getNextKey(route.provider);

    if (!apiKey) {
      return res.status(429).json({ error: { message: 'No available keys', code: 429 } });
    }

    try {
      const providerUrl = getProviderUrl(route.provider);
      const upstream = await fetch(`${providerUrl}/embeddings`, {
        method: 'POST',
        headers: buildHeaders(route.provider, apiKey),
        body: JSON.stringify({ model: route.model, input }),
      });

      const data = await upstream.json();
      res.json(data);
    } catch (err) {
      logger.error('Embeddings error:', err);
      res.status(500).json({ error: { message: 'Embeddings request failed', code: 500 } });
    }
  });

  return router;
}

/**
 * Handle failover to an alternative provider
 */
async function handleFailover(req, res, fallback, ctx) {
  const apiKey = ctx.keyManager.getNextKey(fallback.provider);
  if (!apiKey) {
    return res.status(503).json({
      error: { message: 'All providers exhausted', type: 'service_unavailable', code: 503 },
    });
  }

  const providerUrl = getProviderUrl(fallback.provider);
  const headers = buildHeaders(fallback.provider, apiKey);
  const body = { ...req.body, model: fallback.model };

  const upstream = await fetch(`${providerUrl}/chat/completions`, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  });

  if (!upstream.ok) {
    return res.status(upstream.status).json({
      error: { message: 'Failover also failed', type: 'upstream_error', code: upstream.status },
    });
  }

  const data = await upstream.json();
  ctx.analytics.record({
    requestId: ctx.requestId,
    provider: fallback.provider,
    model: fallback.model,
    cached: false,
    tokens: data.usage?.total_tokens || 0,
    latency: Date.now() - ctx.startTime,
    failover: true,
  });

  res.json(data);
}

/**
 * Get the base URL for a given provider
 */
function getProviderUrl(provider) {
  const urls = {
    mimo: process.env.MIMO_BASE_URL || 'https://api.xiaomimimo.com/v1',
    claude: process.env.CLAUDE_BASE_URL || 'https://api.anthropic.com/v1',
    openai: process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1',
    deepseek: process.env.DEEPSEEK_BASE_URL || 'https://api.deepseek.com/v1',
  };
  return urls[provider] || urls.mimo;
}

/**
 * Build headers for a specific provider
 */
function buildHeaders(provider, apiKey) {
  const base = { 'Content-Type': 'application/json' };

  switch (provider) {
    case 'claude':
      return { ...base, 'x-api-key': apiKey, 'anthropic-version': '2024-01-01' };
    default:
      return { ...base, Authorization: `Bearer ${apiKey}` };
  }
}

/**
 * Rough token estimation from SSE chunks
 */
function estimateTokens(chunk) {
  const matches = chunk.match(/\"content\":\"([^\"]*)\"/g);
  if (!matches) return 0;
  return matches.reduce((sum, m) => sum + Math.ceil(m.length / 4), 0);
}

module.exports = { createProxyRouter };

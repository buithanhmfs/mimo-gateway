# 🚀 MiMo Gateway — Intelligent LLM API Router

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)
[![Node.js](https://img.shields.io/badge/Node.js-18+-green.svg)](https://nodejs.org/)
[![Docker](https://img.shields.io/badge/Docker-Ready-blue.svg)](https://www.docker.com/)

**MiMo Gateway** is a self-hosted, intelligent API gateway that provides unified access to multiple LLM providers (Xiaomi MiMo, Claude, DeepSeek, GPT) through a single OpenAI-compatible endpoint. Designed for development teams using Cursor, Claude Code, and other AI coding tools.

## ✨ Features

- **🔄 Unified API Endpoint** — Single OpenAI-compatible endpoint for all LLM providers
- **⚡ Smart Routing** — Automatically routes requests to the optimal provider based on latency, cost, and availability
- **🔑 Multi-Key Rotation** — Distributes requests across a pool of API keys with weighted round-robin
- **💾 Response Caching** — Reduces redundant API calls by ~40% with intelligent semantic caching
- **📊 Usage Analytics** — Real-time dashboard tracking per-user token consumption and cost breakdown
- **🛡️ Failover & Retry** — Automatic failover when a provider hits rate limits or goes down
- **🌊 SSE Streaming** — Full streaming support for real-time code completion workflows
- **🐳 Docker Ready** — One-command deployment with Docker Compose

## 🏗️ Architecture

```
┌─────────────┐     ┌──────────────────────┐     ┌─────────────────┐
│   Cursor     │     │    MiMo Gateway       │     │  MiMo V2.5 API  │
│   Claude Code│────▶│                      │────▶│  Claude API     │
│   Aider      │     │  ┌────────────────┐  │     │  DeepSeek API   │
│   Any Client │     │  │ Smart Router   │  │     │  OpenAI API     │
└─────────────┘     │  │ Key Rotation   │  │     └─────────────────┘
                    │  │ Cache Layer    │  │
                    │  │ Analytics      │  │
                    │  └────────────────┘  │
                    └──────────────────────┘
```

## 🚀 Quick Start

### Prerequisites

- Node.js 18+
- Docker & Docker Compose (recommended)
- API keys for at least one LLM provider

### Option 1: Docker (Recommended)

```bash
# Clone the repository
git clone https://github.com/YOUR_USERNAME/mimo-gateway.git
cd mimo-gateway

# Configure environment
cp .env.example .env
# Edit .env with your API keys

# Start with Docker Compose
docker compose up -d
```

### Option 2: Manual Setup

```bash
# Install dependencies
npm install

# Configure environment
cp .env.example .env

# Start the server
npm run dev
```

### Configure Your Coding Tool

Point your AI coding tool to the gateway:

**Cursor Settings:**
```json
{
  "openai.apiBase": "http://localhost:3700/v1",
  "openai.apiKey": "your-gateway-key"
}
```

**Claude Code:**
```bash
export OPENAI_BASE_URL=http://localhost:3700/v1
export OPENAI_API_KEY=your-gateway-key
```

## ⚙️ Configuration

### Environment Variables

| Variable | Description | Default |
|---|---|---|
| `PORT` | Gateway listening port | `3700` |
| `MIMO_API_KEYS` | Comma-separated MiMo API keys | — |
| `CLAUDE_API_KEYS` | Comma-separated Claude API keys | — |
| `DEEPSEEK_API_KEYS` | Comma-separated DeepSeek API keys | — |
| `DEFAULT_PROVIDER` | Default LLM provider | `mimo` |
| `DEFAULT_MODEL` | Default model for requests | `MiMo-V2.5-Pro` |
| `CACHE_ENABLED` | Enable response caching | `true` |
| `CACHE_TTL` | Cache time-to-live (seconds) | `3600` |
| `LOG_LEVEL` | Logging verbosity | `info` |

### Routing Configuration

Create `config/routes.yaml` to define custom routing rules:

```yaml
routes:
  # Route coding tasks to MiMo (best performance for code)
  - match:
      model_prefix: "mimo"
    provider: mimo
    model: MiMo-V2.5-Pro
    priority: 1

  # Fallback to DeepSeek for cost-sensitive tasks
  - match:
      model_prefix: "deepseek"
    provider: deepseek
    model: deepseek-coder-v3
    priority: 2

  # Default: MiMo for everything else
  - match:
      default: true
    provider: mimo
    model: MiMo-V2.5-Pro
```

## 📊 Usage Analytics

Access the built-in analytics dashboard at `http://localhost:3700/dashboard`:

- **Token consumption** per user/project
- **Cost breakdown** by provider and model
- **Request latency** percentiles (p50, p95, p99)
- **Cache hit rate** and savings
- **Error rate** and failover events

## 🔧 API Reference

### Chat Completions (OpenAI Compatible)

```bash
curl http://localhost:3700/v1/chat/completions \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer your-gateway-key" \
  -d '{
    "model": "MiMo-V2.5-Pro",
    "messages": [{"role": "user", "content": "Hello!"}],
    "stream": true
  }'
```

### List Available Models

```bash
curl http://localhost:3700/v1/models \
  -H "Authorization: Bearer your-gateway-key"
```

### Usage Statistics

```bash
curl http://localhost:3700/api/stats \
  -H "Authorization: Bearer your-gateway-key"
```

## 📈 Performance

Benchmarked with a 5-person development team over 30 days:

| Metric | Value |
|---|---|
| Daily token throughput | ~5M tokens/day |
| Average routing latency | <5ms overhead |
| Cache hit rate | ~38% |
| API cost savings | ~40% vs direct calls |
| Uptime | 99.9% |

## 🗺️ Roadmap

- [x] MiMo V2.5-Pro integration with 1M context window
- [x] Multi-key rotation and load balancing
- [x] Response caching with semantic dedup
- [x] Docker deployment
- [ ] Web-based admin UI
- [ ] MiMo V2.5 multimodal model support
- [ ] Rate limiting per user/team
- [ ] Prometheus metrics export
- [ ] Plugin system for custom middleware

## 🤝 Contributing

Contributions are welcome! Please read our [Contributing Guide](CONTRIBUTING.md) before submitting a PR.

## 📄 License

MIT License — see [LICENSE](LICENSE) for details.

## 🙏 Acknowledgments

- [Xiaomi MiMo](https://mimo.xiaomi.com/) for the powerful MiMo V2.5 model series
- [LiteLLM](https://github.com/BerriAI/litellm) for inspiration on the unified API approach
- The open-source AI community

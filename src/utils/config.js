const fs = require('fs');
const path = require('path');
const yaml = require('yaml');
const { logger } = require('./logger');

/**
 * Load configuration from config/routes.yaml and environment
 */
function loadConfig() {
  const config = {
    aliases: {},
    priority: ['mimo', 'deepseek', 'claude', 'openai'],
    routes: [],
  };

  // Try to load routes.yaml
  const configPath = path.join(process.cwd(), 'config', 'routes.yaml');
  if (fs.existsSync(configPath)) {
    try {
      const raw = fs.readFileSync(configPath, 'utf8');
      const parsed = yaml.parse(raw);
      if (parsed.routes) config.routes = parsed.routes;
      if (parsed.aliases) config.aliases = parsed.aliases;
      if (parsed.priority) config.priority = parsed.priority;
      logger.info(`Loaded config from ${configPath}`);
    } catch (err) {
      logger.warn(`Failed to parse config: ${err.message}`);
    }
  } else {
    logger.info('No config/routes.yaml found, using defaults');
  }

  return config;
}

module.exports = { loadConfig };
